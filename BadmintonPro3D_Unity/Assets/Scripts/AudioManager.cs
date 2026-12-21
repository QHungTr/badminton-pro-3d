using UnityEngine;

namespace BadmintonPro
{
    public class AudioManager : MonoBehaviour
    {
        public static AudioManager Instance { get; private set; }

        public AudioSource sfxSource;
        public AudioSource ambientSource;

        public AudioClip jumpSmashClip;
        public AudioClip smashClip;
        public AudioClip driveClip;
        public AudioClip clearClip;
        public AudioClip backhandClip;
        public AudioClip dropClip;
        public AudioClip netHitClip;
        public AudioClip shoeSqueakClip;
        public AudioClip crowdCheerClip;
        public AudioClip arenaAmbienceClip;
        public AudioClip pointWinClip;
        public AudioClip pointLoseClip;
        public AudioClip uiClickClip;

        [Range(0f, 1f)] public float sfxVolume = 0.9f;
        [Range(0f, 1f)] public float ambientVolume = 0.35f;

        private float _lastSqueakTime;

        private void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;

            if (sfxSource == null)
            {
                sfxSource = gameObject.AddComponent<AudioSource>();
                sfxSource.playOnAwake = false;
                sfxSource.spatialBlend = 0f;
            }
            if (ambientSource == null)
            {
                ambientSource = gameObject.AddComponent<AudioSource>();
                ambientSource.loop = true;
                ambientSource.spatialBlend = 0f;
            }
        }

        private void Start()
        {
            sfxVolume = PlayerPrefs.GetFloat("SFXVolume", 0.9f);
            ambientVolume = PlayerPrefs.GetFloat("AmbientVolume", 0.35f);
            if (arenaAmbienceClip != null)
            {
                ambientSource.clip = arenaAmbienceClip;
                ambientSource.volume = ambientVolume;
                ambientSource.Play();
            }
        }

        public void SetVolumes(float sfx, float amb)
        {
            sfxVolume = sfx;
            ambientVolume = amb;
            if (ambientSource != null) ambientSource.volume = amb;
            PlayerPrefs.SetFloat("SFXVolume", sfx);
            PlayerPrefs.SetFloat("AmbientVolume", amb);
        }

        public void PlayHit(ShotType shot, bool isJumpSmash = false, bool isBackhand = false)
        {
            AudioClip clip;
            if (isJumpSmash && jumpSmashClip != null) clip = jumpSmashClip;
            else if (shot == ShotType.Smash) clip = (isBackhand && backhandClip != null) ? backhandClip : smashClip;
            else if (shot == ShotType.Drive) clip = (isBackhand && backhandClip != null) ? backhandClip : (driveClip != null ? driveClip : clearClip);
            else if (shot == ShotType.Drop || shot == ShotType.NetShot || shot == ShotType.ServeShort) clip = dropClip;
            else clip = (isBackhand && backhandClip != null) ? backhandClip : clearClip;
            if (clip == null) return;
            sfxSource.pitch = Random.Range(0.95f, 1.06f);
            sfxSource.PlayOneShot(clip, sfxVolume);
        }

        public void PlayNetHit()
        {
            if (netHitClip == null) return;
            sfxSource.pitch = Random.Range(0.95f, 1.05f);
            sfxSource.PlayOneShot(netHitClip, sfxVolume * 0.9f);
        }

        public void PlayShoeSqueak()
        {
            if (shoeSqueakClip == null || Time.time - _lastSqueakTime < 0.35f) return;
            _lastSqueakTime = Time.time;
            sfxSource.pitch = Random.Range(0.9f, 1.15f);
            sfxSource.PlayOneShot(shoeSqueakClip, sfxVolume * 0.42f);
        }

        public void PlayPointResult(bool playerWon)
        {
            sfxSource.pitch = 1f;
            if (playerWon)
            {
                if (pointWinClip != null) sfxSource.PlayOneShot(pointWinClip, sfxVolume * 0.85f);
                if (crowdCheerClip != null) sfxSource.PlayOneShot(crowdCheerClip, sfxVolume * 0.7f);
            }
            else
            {
                if (pointLoseClip != null) sfxSource.PlayOneShot(pointLoseClip, sfxVolume * 0.8f);
            }
        }

        public void PlayUIClick()
        {
            if (uiClickClip == null) return;
            sfxSource.pitch = 1f;
            sfxSource.PlayOneShot(uiClickClip, sfxVolume * 0.65f);
        }
    }
}
