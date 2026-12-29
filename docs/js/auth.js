// ============================================================================
// BADMINTON PRO 3D — ACCOUNT AUTH & CLOUD SAVE (Supabase Auth + Postgres RLS)
// Styled after PokéSurvivor: Name + Password (Log in / Sign up), Recovery Code,
// Sign in with Google (OAuth), and Play as Guest!
// ============================================================================

export const SUPABASE_URL = 'https://beohdqooppgstvijzhmk.supabase.co';
export const SUPABASE_PROJECT_REF = 'beohdqooppgstvijzhmk';
export const GOOGLE_CALLBACK_URL = `${SUPABASE_URL}/auth/v1/callback`;
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_tOfcCXFoTOHnGTuOlMHUtg_Eppk2dm2';
const SYNTH_DOMAIN = 'accounts.badmintonpro3d.app';
const EDGE_AUTH_URL = `${SUPABASE_URL}/functions/v1/auth-account`;
const GUEST_KEY = 'bp_guest_session';

const SAVE_KEYS = [
  'bp_coins', 'bp_rpts', 'bp_tour', 'bp_ath',
  'bp_rkt', 'bp_owned_rkts', 'bp_shoe', 'bp_owned_shoes',
  'bp_custom_ath',
  'bp_stat_speed', 'bp_stat_smash', 'bp_stat_net', 'bp_stat_stamina', 'bp_stat_control',
  'bp_gacha_stats', 'bp_tut_done', 'bp_diff', 'bp_arena',
  'bp_friends', 'bp_friend_code', 'bp_player_name'
];

export function normalizeUserKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 16);
}

export class AuthCloudManager {
  constructor() {
    this.sb = null;
    this.session = null;
    this.user = null;
    this.profile = null; // { username, displayName, provider, updatedAt }
    this.isGuest = false;
    this.syncState = 'idle'; // 'idle' | 'syncing' | 'synced' | 'error' | 'offline'
    this.lastSyncAt = null;
    this._syncTimer = null;
    this._listeners = new Set();
    this._initPromise = null;
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    for (const fn of this._listeners) {
      try { fn(this.getStatus()); } catch {}
    }
  }

  getStatus() {
    return {
      ready: !!this.sb,
      loggedIn: !!this.user,
      isGuest: this.isGuest && !this.user,
      username: this.profile?.username || '',
      displayName: this.profile?.displayName || this.user?.user_metadata?.full_name || this.user?.user_metadata?.display_name || this.user?.email?.split('@')[0] || '',
      provider: this.profile?.provider || this.user?.app_metadata?.provider || 'password',
      syncState: this.syncState,
      lastSyncAt: this.lastSyncAt
    };
  }

  async init() {
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      try {
        const mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
        this.sb = mod.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            storageKey: 'bp3d_supabase_auth'
          }
        });
        this.sb.auth.onAuthStateChange((event, session) => {
          this.session = session || null;
          this.user = session?.user || null;
          if (this.user) {
            this.isGuest = false;
            try { sessionStorage.removeItem(GUEST_KEY); } catch {}
            const meta = this.user.user_metadata || {};
            const provider = this.user.app_metadata?.provider || 'password';
            this.profile = {
              username: meta.username || normalizeUserKey(meta.full_name || this.user.email?.split('@')[0] || 'player'),
              displayName: meta.display_name || meta.full_name || meta.name || meta.username || 'Player',
              provider
            };
          } else {
            this.profile = null;
          }
          this._emit();
        });

        const { data } = await this.sb.auth.getSession();
        this.session = data?.session || null;
        this.user = this.session?.user || null;
        if (this.user) {
          this.isGuest = false;
          // Clean OAuth hash/query tokens from URL bar after redirect return
          if (window.location.hash.includes('access_token=') || window.location.search.includes('code=')) {
            try { window.history.replaceState({}, document.title, window.location.origin + window.location.pathname); } catch {}
          }
          const meta = this.user.user_metadata || {};
          const display = meta.display_name || meta.full_name || meta.name || meta.username || (this.user.email ? this.user.email.split('@')[0] : 'Player');
          this.profile = {
            username: meta.username || normalizeUserKey(display || 'player'),
            displayName: display,
            provider: this.user.app_metadata?.provider || 'password'
          };
          if (this.profile.provider === 'google' && display && !localStorage.getItem('bp_player_name')) {
            try { localStorage.setItem('bp_player_name', String(display).slice(0, 14)); } catch {}
          }
          // Ensure row exists & pull latest cloud save on startup (important right after Google OAuth return!)
          await this.syncOnLogin(false);
        } else if (sessionStorage.getItem(GUEST_KEY) === '1') {
          this.isGuest = true;
        }
      } catch (err) {
        this.syncState = 'offline';
        console.warn('[AuthCloud] Offline or Supabase load failed:', err);
      }
      this._emit();
      return this.getStatus();
    })();
    return this._initPromise;
  }

  collectLocalSave() {
    const data = {};
    for (const k of SAVE_KEYS) {
      const v = localStorage.getItem(k);
      if (v !== null) data[k] = v;
    }
    data.coins = +(localStorage.getItem('bp_coins') ?? 500);
    data.rankPts = +(localStorage.getItem('bp_rpts') ?? 0);
    data.friendCode = localStorage.getItem('bp_friend_code') || null;
    data._savedAt = Date.now();
    return data;
  }

  applyCloudSaveToLocal(saveData) {
    if (!saveData || typeof saveData !== 'object') return false;
    let applied = 0;
    for (const k of SAVE_KEYS) {
      if (Object.prototype.hasOwnProperty.call(saveData, k) && saveData[k] !== null && saveData[k] !== undefined) {
        localStorage.setItem(k, String(saveData[k]));
        applied++;
      }
    }
    return applied > 0;
  }

  async _callAuthEdge(payload) {
    const resp = await fetch(EDGE_AUTH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_PUBLISHABLE_KEY
      },
      body: JSON.stringify(payload)
    });
    let json = {};
    try { json = await resp.json(); } catch {}
    if (!resp.ok || !json.ok) {
      return { ok: false, error: json.error || `HTTP_${resp.status}` };
    }
    return json;
  }

  async signUp(rawUsername, password) {
    await this.init();
    if (!this.sb) return { ok: false, error: 'OFFLINE' };
    const cleanName = String(rawUsername || '').trim().slice(0, 16);
    const key = normalizeUserKey(cleanName);
    if (key.length < 3) return { ok: false, error: 'INVALID_USERNAME' };
    if (String(password || '').length < 6) return { ok: false, error: 'INVALID_PASSWORD' };

    const initialSave = this.collectLocalSave();
    const res = await this._callAuthEdge({
      action: 'signup',
      username: cleanName,
      password: String(password),
      initialSave
    });
    if (!res.ok) return res;

    const { data, error } = await this.sb.auth.signInWithPassword({
      email: res.email,
      password: String(password)
    });
    if (error || !data?.session) {
      return { ok: false, error: error?.message || 'LOGIN_AFTER_SIGNUP_FAILED' };
    }
    this.session = data.session;
    this.user = data.user;
    this.isGuest = false;
    try { sessionStorage.removeItem(GUEST_KEY); } catch {}
    this.profile = { username: res.username, displayName: res.displayName || cleanName, provider: 'password' };
    this.syncState = 'synced';
    this.lastSyncAt = Date.now();
    this._emit();
    return { ok: true, user: this.user, username: res.username, displayName: res.displayName || cleanName, recoveryCode: res.recoveryCode };
  }

  async signIn(rawUsername, password) {
    await this.init();
    if (!this.sb) return { ok: false, error: 'OFFLINE' };
    const key = normalizeUserKey(rawUsername);
    if (key.length < 3) return { ok: false, error: 'INVALID_USERNAME' };
    if (String(password || '').length < 1) return { ok: false, error: 'INVALID_PASSWORD' };

    const email = `${key}@${SYNTH_DOMAIN}`;
    const { data, error } = await this.sb.auth.signInWithPassword({
      email,
      password: String(password)
    });
    if (error || !data?.session) {
      return { ok: false, error: 'INVALID_CREDENTIALS' };
    }
    this.session = data.session;
    this.user = data.user;
    this.isGuest = false;
    try { sessionStorage.removeItem(GUEST_KEY); } catch {}
    const meta = this.user.user_metadata || {};
    this.profile = {
      username: meta.username || key,
      displayName: meta.display_name || String(rawUsername).trim(),
      provider: 'password'
    };
    const syncRes = await this.syncOnLogin(true);
    this._emit();
    return { ok: true, user: this.user, profile: this.profile, restored: syncRes.restored };
  }

  async resetPasswordWithCode(rawUsername, recoveryCode, newPassword) {
    await this.init();
    if (!this.sb) return { ok: false, error: 'OFFLINE' };
    const key = normalizeUserKey(rawUsername);
    if (key.length < 3) return { ok: false, error: 'INVALID_USERNAME' };
    if (String(newPassword || '').length < 6) return { ok: false, error: 'INVALID_PASSWORD' };

    const res = await this._callAuthEdge({
      action: 'reset_with_code',
      username: String(rawUsername).trim(),
      recoveryCode: String(recoveryCode || '').trim(),
      newPassword: String(newPassword)
    });
    if (!res.ok) return res;

    const { data, error } = await this.sb.auth.signInWithPassword({
      email: res.email,
      password: String(newPassword)
    });
    if (error || !data?.session) return { ok: true, signedIn: false, recoveryCode: res.recoveryCode };
    this.session = data.session;
    this.user = data.user;
    this.isGuest = false;
    await this.syncOnLogin(true);
    this._emit();
    return { ok: true, signedIn: true, recoveryCode: res.recoveryCode };
  }

  async checkGoogleEnabled() {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
        signal: ctrl.signal
      });
      clearTimeout(timer);
      if (!r.ok) return false;
      const j = await r.json();
      return !!(j && j.external && j.external.google);
    } catch {
      return false;
    }
  }

  async sendEmailOtp(rawEmail) {
    await this.init();
    if (!this.sb) return { ok: false, error: 'OFFLINE' };
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, error: 'INVALID_EMAIL' };
    }
    const emailRedirectTo = window.location.origin + window.location.pathname;
    const { error } = await this.sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo, shouldCreateUser: true }
    });
    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (msg.includes('rate') || msg.includes('limit') || msg.includes('seconds')) {
        return { ok: false, error: 'OTP_RATE_LIMIT' };
      }
      return { ok: false, error: error.message || 'OTP_SEND_FAILED' };
    }
    return { ok: true, email };
  }

  async verifyEmailOtp(rawEmail, rawToken) {
    await this.init();
    if (!this.sb) return { ok: false, error: 'OFFLINE' };
    const email = String(rawEmail || '').trim().toLowerCase();
    const token = String(rawToken || '').replace(/\s+/g, '');
    if (!email || token.length < 6) return { ok: false, error: 'INVALID_OTP' };
    const { data, error } = await this.sb.auth.verifyOtp({ email, token, type: 'email' });
    if (error || !data?.session) {
      return { ok: false, error: 'INVALID_OTP' };
    }
    this.session = data.session;
    this.user = data.user;
    this.isGuest = false;
    try { sessionStorage.removeItem(GUEST_KEY); } catch {}
    const display = email.split('@')[0].slice(0, 14);
    this.profile = {
      username: normalizeUserKey(display) || `g_${this.user.id.slice(0, 6)}`,
      displayName: display,
      provider: 'email'
    };
    const syncRes = await this.syncOnLogin(true);
    this._emit();
    return { ok: true, user: this.user, profile: this.profile, restored: syncRes.restored };
  }

  async signInWithGoogle() {
    await this.init();
    if (!this.sb) return { ok: false, error: 'OFFLINE' };
    // Pre-check provider status so user NEVER lands on raw Supabase HTTP 400 JSON page!
    const enabled = await this.checkGoogleEnabled();
    if (!enabled) {
      return { ok: false, error: 'GOOGLE_NOT_ENABLED' };
    }
    const redirectTo = window.location.origin + window.location.pathname;
    const { data, error } = await this.sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: { access_type: 'offline', prompt: 'select_account' }
      }
    });
    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (msg.includes('provider') || msg.includes('not enabled') || msg.includes('unsupported')) {
        return { ok: false, error: 'GOOGLE_NOT_ENABLED' };
      }
      return { ok: false, error: error.message || 'GOOGLE_FAILED' };
    }
    return { ok: true, url: data?.url || null };
  }

  playAsGuest() {
    this.isGuest = true;
    try { sessionStorage.setItem(GUEST_KEY, '1'); } catch {}
    this._emit();
    return this.getStatus();
  }

  async signOut() {
    if (this.sb && this.user) {
      try { await this.pushSaveNow(); } catch {}
      try { await this.sb.auth.signOut(); } catch {}
    }
    this.session = null;
    this.user = null;
    this.profile = null;
    this.isGuest = false;
    this.syncState = 'idle';
    try { sessionStorage.removeItem(GUEST_KEY); } catch {}
    this._emit();
  }

  async syncOnLogin(preferCloud = true) {
    if (!this.sb || !this.user) return { ok: false, restored: false };
    this.syncState = 'syncing';
    this._emit();
    try {
      const { data: row, error } = await this.sb
        .from('player_saves')
        .select('username, display_name, provider, save_data, updated_at')
        .eq('user_id', this.user.id)
        .maybeSingle();

      if (error) throw error;

      const hasCloudData = row && row.save_data && Object.keys(row.save_data).filter(k => k.startsWith('bp_')).length > 0;
      if (row) {
        this.profile = {
          username: row.username || this.profile?.username || 'player',
          displayName: row.display_name || this.profile?.displayName || row.username,
          provider: row.provider || this.profile?.provider || 'password'
        };
        if (this.profile.displayName && !localStorage.getItem('bp_player_name')) {
          try { localStorage.setItem('bp_player_name', String(this.profile.displayName).slice(0, 16)); } catch {}
        }
      }

      if (hasCloudData && preferCloud) {
        this.applyCloudSaveToLocal(row.save_data);
        this.syncState = 'synced';
        this.lastSyncAt = Date.now();
        this._emit();
        return { ok: true, restored: true };
      } else if (hasCloudData && !preferCloud) {
        // Returning from OAuth/existing session: adopt cloud save if newer than local
        const localAt = +(localStorage.getItem('bp_last_local_write') || 0);
        const cloudAt = +(row.save_data._savedAt || Date.parse(row.updated_at || '') || 0);
        if (cloudAt > localAt) {
          this.applyCloudSaveToLocal(row.save_data);
          this.syncState = 'synced';
          this.lastSyncAt = Date.now();
          this._emit();
          return { ok: true, restored: true };
        }
      }

      // First-time Google user or empty cloud save -> upload current device save!
      await this.pushSaveNow();
      return { ok: true, restored: false };
    } catch (err) {
      this.syncState = 'error';
      console.warn('[AuthCloud] syncOnLogin error:', err);
      this._emit();
      return { ok: false, restored: false, error: err?.message };
    }
  }

  scheduleSync(delayMs = 1500) {
    try { localStorage.setItem('bp_last_local_write', String(Date.now())); } catch {}
    if (!this.sb || !this.user) return;
    if (this._syncTimer) clearTimeout(this._syncTimer);
    this._syncTimer = setTimeout(() => {
      this._syncTimer = null;
      this.pushSaveNow();
    }, delayMs);
  }

  async setDisplayName(rawName) {
    const clean = String(rawName || '').trim().slice(0, 16);
    if (clean.length < 2) return { ok: false, error: 'INVALID_NAME' };
    try { localStorage.setItem('bp_player_name', clean); } catch {}
    if (this.profile) this.profile.displayName = clean;
    else this.profile = { username: normalizeUserKey(clean) || 'player', displayName: clean, provider: 'local' };
    this._emit();
    if (this.sb && this.user) {
      try { await this.sb.auth.updateUser({ data: { display_name: clean } }); } catch {}
      const res = await this.pushSaveNow();
      return { ok: true, name: clean, synced: !!res.ok };
    }
    return { ok: true, name: clean, synced: false };
  }

  async pushSaveNow() {
    if (!this.sb || !this.user) return { ok: false };
    this.syncState = 'syncing';
    this._emit();
    try {
      const saveData = this.collectLocalSave();
      const baseUsername = this.profile?.username || normalizeUserKey(this.user.email?.split('@')[0] || 'player') || `p_${this.user.id.slice(0, 6)}`;
      const uniqueFallback = `${baseUsername.slice(0, 11)}_${this.user.id.slice(0, 4)}`;
      const safeCoins = Math.min(9000000000000000, Math.max(0, Math.round(Number(saveData.coins) || 0)));
      const safeRankPts = Math.min(9000000000000000, Math.max(0, Math.round(Number(saveData.rankPts) || 0)));
      const payload = {
        user_id: this.user.id,
        display_name: this.profile?.displayName || baseUsername,
        provider: this.profile?.provider || this.user.app_metadata?.provider || 'password',
        friend_code: saveData.friendCode || null,
        coins: safeCoins,
        rank_pts: safeRankPts,
        save_data: saveData
      };
      let { error } = await this.sb.from('player_saves').upsert({ ...payload, username: baseUsername }, { onConflict: 'user_id' });
      if (error && String(error.message || '').toLowerCase().includes('unique')) {
        ({ error } = await this.sb.from('player_saves').upsert({ ...payload, username: uniqueFallback }, { onConflict: 'user_id' }));
      }
      if (error) throw error;
      this.syncState = 'synced';
      this.lastSyncAt = Date.now();
      this._emit();
      return { ok: true };
    } catch (err) {
      this.syncState = 'error';
      this.lastSyncError = String(err?.message || err || 'ERROR');
      console.warn('[AuthCloud] pushSaveNow error:', err);
      this._emit();
      return { ok: false, error: this.lastSyncError };
    }
  }
}

export const AuthCloud = new AuthCloudManager();
