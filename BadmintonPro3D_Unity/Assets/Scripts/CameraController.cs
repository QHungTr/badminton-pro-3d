using UnityEngine;

namespace BadmintonPro
{
    public enum CameraPreset
    {
        ProBroadcast = 0,
        PureAction = 1,
        HighTactical = 2
    }

    public class CameraController : MonoBehaviour
    {
        public Transform FollowTarget;
        public ShuttlePhysics Shuttle;
        public BadmintonPlayerController PlayerCtrl;
        public CameraPreset Preset = CameraPreset.ProBroadcast;
        public bool IsMenuCinematic = true;

        private Camera _cam;
        private Vector3 _hawkEyeFocus;
        private bool _hawkEyeActive;
        private bool _replayActive;
        private Transform _replayTarget;
        private float _shakeTimer;
        private float _shakeAmp;

        private void Awake()
        {
            _cam = GetComponent<Camera>();
        }

        public void TriggerShake(float amplitude = 0.08f, float duration = 0.10f)
        {
            _shakeAmp = amplitude;
            _shakeTimer = duration;
        }

        public void EnterHawkEye(Vector3 impactPos)
        {
            _hawkEyeFocus = impactPos;
            _hawkEyeActive = true;
        }

        public void ExitHawkEye()
        {
            _hawkEyeActive = false;
        }

        public void EnterPointReplay(Transform shuttleTarget)
        {
            _replayTarget = shuttleTarget;
            _replayActive = true;
        }

        public void ExitPointReplay()
        {
            _replayActive = false;
            _replayTarget = null;
        }

        private void LateUpdate()
        {
            float dt = Time.unscaledDeltaTime;
            float aspect = (float)Screen.width / Mathf.Max(1, Screen.height);

            // Base FOV = 50 on 16:9, wider on portrait phones so full court width fits!
            float baseFov;
            if (aspect < 1.35f)
            {
                float hFovRad = 62f * Mathf.Deg2Rad;
                float vFovRad = 2f * Mathf.Atan(Mathf.Tan(hFovRad * 0.5f) / Mathf.Max(0.45f, aspect));
                baseFov = Mathf.Clamp(vFovRad * Mathf.Rad2Deg, 50f, 76f);
            }
            else if (aspect > 2.05f)
            {
                baseFov = 46f;
            }
            else
            {
                baseFov = 50f;
            }

            if (IsMenuCinematic)
            {
                if (_cam != null) _cam.fieldOfView = Mathf.Lerp(_cam.fieldOfView, baseFov, 6f * dt);
                float t = Time.time * 0.24f;
                float pull = aspect < 1.0f ? 2.2f : 0f;
                Vector3 desiredMenu = new Vector3(Mathf.Sin(t) * 6.2f + 1.2f, 4.9f + Mathf.Sin(t * 1.3f) * 0.6f, -10.8f - pull + Mathf.Cos(t) * 1.5f);
                transform.position = Vector3.Lerp(transform.position, desiredMenu, 3.5f * dt);
                transform.LookAt(new Vector3(-0.3f, 1.05f, 0.2f));
                return;
            }

            if (_replayActive && _replayTarget != null)
            {
                if (_cam != null) _cam.fieldOfView = Mathf.Lerp(_cam.fieldOfView, 40f, 5f * dt);
                Vector3 sp = _replayTarget.position;
                float sideX = sp.x >= 0f ? -4.8f : 4.8f;
                Vector3 camGoal = new Vector3(sideX, 2.35f, Mathf.Clamp(sp.z - 2.4f, -7.8f, 5.5f));
                transform.position = Vector3.Lerp(transform.position, camGoal, 5f * dt);
                transform.LookAt(new Vector3(sp.x * 0.65f, Mathf.Max(0.45f, sp.y * 0.72f), sp.z * 0.85f));
                return;
            }

            if (_hawkEyeActive)
            {
                if (_cam != null) _cam.fieldOfView = Mathf.Lerp(_cam.fieldOfView, 42f, 6f * dt);
                Vector3 sideDir = new Vector3(_hawkEyeFocus.x >= 0 ? 1.4f : -1.4f, 0.95f, _hawkEyeFocus.z >= 0 ? 1.4f : -1.4f);
                Vector3 camPos = _hawkEyeFocus + sideDir;
                transform.position = Vector3.Lerp(transform.position, camPos, 6f * dt);
                transform.LookAt(_hawkEyeFocus + Vector3.up * 0.06f);
                return;
            }

            // Dynamic Contextual FOV & Zoom:
            // 1) Opponent high deep lob -> widen FOV (50 -> 55) & gently pull back
            // 2) Player Jump Smash -> zoom in slightly (50 -> 45.5) for impact drama!
            bool isHighDeepLob = Shuttle != null && Shuttle.IsInFlight && Shuttle.LastHitterTeam > 0 && Shuttle.transform.position.y > 3.5f;
            bool isJumpSmashing = PlayerCtrl != null && PlayerCtrl.IsJumping;
            float targetFov = baseFov + (isJumpSmashing ? -4.5f : (isHighDeepLob ? 5.0f : 0f));
            if (_cam != null) _cam.fieldOfView = Mathf.Lerp(_cam.fieldOfView, targetFov, 5.5f * dt);
            float zoomZ = isJumpSmashing ? 0.75f : (isHighDeepLob ? -0.90f : 0f);

            float portraitPull = aspect < 1.1f ? (1.1f - aspect) * 2.5f : 0f;
            Vector3 desiredPos;
            Vector3 lookTarget;

            if (Preset == CameraPreset.ProBroadcast)
            {
                // Height 4.25m, 4.75m behind near baseline (-11.45m), Pitch ~21.5°, 35% Smooth X Follow!
                float followX = FollowTarget != null ? FollowTarget.position.x * 0.35f : 0f;
                float deepBackPull = FollowTarget != null ? Mathf.Max(0f, (-FollowTarget.position.z - 5.5f) * 0.65f) : 0f;
                desiredPos = new Vector3(followX, 4.25f + portraitPull * 0.40f, -11.45f - portraitPull - deepBackPull + zoomZ);
                lookTarget = new Vector3(followX * 0.45f, 0.72f, -1.55f - deepBackPull * 0.25f);
            }
            else if (Preset == CameraPreset.PureAction)
            {
                Vector3 p = FollowTarget != null ? FollowTarget.position : new Vector3(0f, 0f, -4f);
                float followX = p.x * 0.40f;
                float cz = Mathf.Min(-10.4f, p.z - 5.2f) - portraitPull * 0.7f + zoomZ;
                desiredPos = new Vector3(followX, 3.65f + portraitPull * 0.35f, cz);
                lookTarget = new Vector3(followX * 0.45f, 1.15f, 0.65f);
            }
            else
            {
                float followX = FollowTarget != null ? FollowTarget.position.x * 0.30f : 0f;
                desiredPos = new Vector3(followX, 7.6f + portraitPull * 0.5f, -12.4f - portraitPull + zoomZ);
                lookTarget = new Vector3(followX * 0.35f, 0.45f, -0.55f);
            }

            transform.position = Vector3.Lerp(transform.position, desiredPos, 6.0f * dt);
            Quaternion targetRot = Quaternion.LookRotation((lookTarget - transform.position).normalized, Vector3.up);
            transform.rotation = Quaternion.Slerp(transform.rotation, targetRot, 7.5f * dt);

            if (_shakeTimer > 0f)
            {
                _shakeTimer -= dt;
                transform.position += Random.insideUnitSphere * _shakeAmp;
            }
        }
    }
}
