using UnityEngine;

namespace BadmintonPro
{
    public enum CameraPreset
    {
        ProBroadcast = 0,
        BehindPlayer = 1
    }

    public class CameraController : MonoBehaviour
    {
        public Transform FollowTarget;
        public ShuttlePhysics Shuttle;
        public CameraPreset Preset = CameraPreset.ProBroadcast;

        private Vector3 _hawkEyeFocus;
        private bool _hawkEyeActive;
        private float _shakeTimer;
        private float _shakeAmp;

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
            if (_hawkEyeActive)
            {
                Vector3 sideDir = new Vector3(_hawkEyeFocus.x >= 0 ? 1.4f : -1.4f, 0.95f, _hawkEyeFocus.z >= 0 ? 1.4f : -1.4f);
                Vector3 camPos = _hawkEyeFocus + sideDir;
                transform.position = Vector3.Lerp(transform.position, camPos, 6f * dt);
                transform.LookAt(_hawkEyeFocus + Vector3.up * 0.06f);
                return;
            }

            Vector3 desiredPos;
            Vector3 lookTarget;

            if (Preset == CameraPreset.ProBroadcast)
            {
                // Crisp elevated behind-court broadcast angle (shows full court & shuttle depth clearly!)
                float px = FollowTarget != null ? FollowTarget.position.x * 0.25f : 0f;
                float sx = Shuttle != null && Shuttle.IsInFlight ? Shuttle.transform.position.x * 0.15f : 0f;
                desiredPos = new Vector3(px + sx, 6.2f, -10.8f);
                lookTarget = new Vector3((px + sx) * 0.5f, 0.9f, 0.4f);
            }
            else
            {
                // Dynamic close behind-player action camera
                Vector3 p = FollowTarget != null ? FollowTarget.position : new Vector3(0f, 0f, -4f);
                desiredPos = new Vector3(p.x * 0.65f, 3.65f, p.z - 4.8f);
                lookTarget = new Vector3(p.x * 0.4f, 1.25f, 1.8f);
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
