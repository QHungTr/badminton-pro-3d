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
        public CameraPreset Preset = CameraPreset.ProBroadcast;
        public bool IsMenuCinematic = true;

        private Camera _cam;
        private Vector3 _hawkEyeFocus;
        private bool _hawkEyeActive;
        private float _shakeTimer;
        private float _shakeAmp;

        private void Awake()
        {
            _cam = GetComponent<Camera>();
        }

        public void TriggerShake(float amplitude = 0.08f, float duration = 0.16f)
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

        private void LateUpdate()
        {
            float dt = Time.deltaTime;
            float aspect = (float)Screen.width / Mathf.Max(1, Screen.height);

            // Adaptive FOV so full badminton court width fits cleanly on Portrait, 16:9, 20:9 & Tablets!
            if (_cam != null)
            {
                float targetFov;
                if (aspect < 1.35f)
                {
                    float hFovRad = 60f * Mathf.Deg2Rad;
                    float vFovRad = 2f * Mathf.Atan(Mathf.Tan(hFovRad * 0.5f) / Mathf.Max(0.45f, aspect));
                    targetFov = Mathf.Clamp(vFovRad * Mathf.Rad2Deg, 46f, 74f);
                }
                else if (aspect > 2.05f)
                {
                    targetFov = 42f;
                }
                else
                {
                    targetFov = 45f;
                }
                _cam.fieldOfView = Mathf.Lerp(_cam.fieldOfView, targetFov, 10f * dt);
            }

            if (IsMenuCinematic)
            {
                float t = Time.time * 0.24f;
                float pull = aspect < 1.0f ? 2.2f : 0f;
                Vector3 desiredMenu = new Vector3(Mathf.Sin(t) * 6.2f + 1.2f, 4.9f + Mathf.Sin(t * 1.3f) * 0.6f, -10.8f - pull + Mathf.Cos(t) * 1.5f);
                transform.position = Vector3.Lerp(transform.position, desiredMenu, 3.5f * dt);
                transform.LookAt(new Vector3(-0.3f, 1.05f, 0.2f));
                return;
            }

            if (_hawkEyeActive)
            {
                Vector3 sideDir = new Vector3(_hawkEyeFocus.x >= 0 ? 1.4f : -1.4f, 0.95f, _hawkEyeFocus.z >= 0 ? 1.4f : -1.4f);
                Vector3 camPos = _hawkEyeFocus + sideDir;
                transform.position = Vector3.Lerp(transform.position, camPos, 6f * dt);
                transform.LookAt(_hawkEyeFocus + Vector3.up * 0.06f);
                return;
            }

            float portraitPull = aspect < 1.1f ? (1.1f - aspect) * 2.6f : 0f;
            Vector3 desiredPos;
            Vector3 lookTarget;

            if (Preset == CameraPreset.ProBroadcast)
            {
                // Full-court BWF Broadcast POV (slight angled behind-player perspective for crisp 3D depth reading!)
                float px = FollowTarget != null ? FollowTarget.position.x * 0.24f : 0f;
                float sx = Shuttle != null && Shuttle.IsInFlight ? Shuttle.transform.position.x * 0.10f : 0f;
                float deepBackPull = FollowTarget != null ? Mathf.Max(0f, (-FollowTarget.position.z - 5.5f) * 0.55f) : 0f;
                desiredPos = new Vector3(px + sx + 0.45f, 6.8f + portraitPull * 0.45f, -13.6f - portraitPull - deepBackPull);
                lookTarget = new Vector3((px + sx) * 0.35f, 0.75f, -0.55f - deepBackPull * 0.25f);
            }
            else if (Preset == CameraPreset.PureAction)
            {
                // Pure Badminton behind-player dynamic view — never cuts off rear baseline!
                Vector3 p = FollowTarget != null ? FollowTarget.position : new Vector3(0f, 0f, -4f);
                float cz = Mathf.Min(-10.8f, p.z - 5.6f) - portraitPull * 0.8f;
                desiredPos = new Vector3(p.x * 0.52f, 4.35f + portraitPull * 0.35f, cz);
                lookTarget = new Vector3(p.x * 0.30f, 1.25f, 1.15f);
            }
            else
            {
                // High Tactical (Badminton 27 steep full-court view!)
                float px = FollowTarget != null ? FollowTarget.position.x * 0.15f : 0f;
                desiredPos = new Vector3(px, 8.7f + portraitPull * 0.5f, -12.6f - portraitPull);
                lookTarget = new Vector3(px * 0.30f, 0.35f, -0.35f);
            }

            transform.position = Vector3.Lerp(transform.position, desiredPos, 7.5f * dt);
            Quaternion targetRot = Quaternion.LookRotation((lookTarget - transform.position).normalized, Vector3.up);
            transform.rotation = Quaternion.Slerp(transform.rotation, targetRot, 8.5f * dt);

            if (_shakeTimer > 0f)
            {
                _shakeTimer -= dt;
                transform.position += Random.insideUnitSphere * _shakeAmp;
            }
        }
    }
}
