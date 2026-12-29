// ============================================================================
// BADMINTON PRO 3D — LOW-LATENCY MULTIPLAYER, CO-OP & ADD-FRIEND ENGINE v43
// Triple-Layer Transport:
//   1. BroadcastChannel 0ms same-browser cross-tab fast-path
//   2. Direct Native WebRTC Dual DataChannel:
//      - state  : ordered false, maxRetransmits 0 for low-latency snapshots & input
//      - events : ordered true for reliable shots, serve & score events
//   3. Separated-Topic Cloud WSS MQTT 3.1.1 Relay:
//      - bp3d/v4/r/{CODE}   : Lobby control & signaling
//      - bp3d/v4/r/{CODE}/s : Host to Guest state only
//      - bp3d/v4/r/{CODE}/i : Guest to Host input only
//   + Clock offset sync, per-peer RTT tracking & shot deduplication
// ============================================================================

import { t, getLang } from './i18n.js?v=124';

const TOPIC_USER = 'bp3d/v4/u/';
const TOPIC_ROOM = 'bp3d/v4/r/';
const TOPIC_RTT = 'bp3d/v4/rtt/';
const STATE_CHANNEL_LABEL = 'state';
const EVENT_CHANNEL_LABEL = 'events';
const LEGACY_STATE_CHANNEL_LABEL = 'bp3d_udp';
// Fixed Tick-Based Rates (Fusion-style): 30 Hz P2P/Dedicated, 16 Hz Cloud fallback
const TICK_RATE_FAST_MS = 33;
const RTC_HIGH_PING_INTERVAL_MS = 50;
const WSS_STATE_INTERVAL_MS = 62;
const WSS_HIGH_PING_INTERVAL_MS = 90;
const RTC_INPUT_INTERVAL_MS = 33;
const WSS_INPUT_INTERVAL_MS = 62;
const INPUT_KEEPALIVE_MS = 160;
const INPUT_CHANGE_EPS = 0.03;
const PING_PROBE_INTERVAL_MS = 1000;
const PRESENCE_HEARTBEAT_MS = 8000;
const PRESENCE_TIMEOUT_MS = 22000;
const RTC_MAX_STATE_BUFFER = 8192;
const WSS_MAX_NONCRIT_BUFFER = 6144;
const WSS_MAX_PUB_BUFFER = 8192;
const WSS_MAX_CRIT_BUFFER = 65536;
const MAX_SEEN_SHOT_IDS = 128;
const WSS_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt'
];
const RTC_ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.relay.metered.ca:80' },
  {
    urls: [
      'turn:global.relay.metered.ca:80',
      'turn:global.relay.metered.ca:80?transport=tcp',
      'turn:global.relay.metered.ca:443',
      'turns:global.relay.metered.ca:443?transport=tcp'
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject'
  }
];
const RTC_CONFIG = { iceServers: RTC_ICE, iceCandidatePoolSize: 6, iceTransportPolicy: 'all' };

function genCode(prefix) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return prefix + s;
}

export function normalizeFriendId(raw) {
  const clean = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!clean) return '';
  if (clean.startsWith('BP-')) return clean.slice(0, 7);
  if (clean.startsWith('BP') && clean.length >= 6) return 'BP-' + clean.slice(2, 6);
  if (clean.length === 4) return 'BP-' + clean;
  return clean;
}

export function normalizeRoomCode(raw) {
  const clean = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!clean) return '';
  if (clean.startsWith('RM-')) return clean.slice(0, 7);
  if (clean.startsWith('RM') && clean.length >= 6) return 'RM-' + clean.slice(2, 6);
  if (clean.length === 4) return 'RM-' + clean;
  return clean;
}

// ---- Minimal Zero-Dependency MQTT 3.1.1 over WSS Client ----
const _enc = new TextEncoder();
const _dec = new TextDecoder();

function encodeRemLen(n) {
  const out = [];
  do {
    let d = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) d |= 0x80;
    out.push(d);
  } while (n > 0);
  return out;
}

function encodeStr(str) {
  const b = _enc.encode(str);
  const out = new Uint8Array(2 + b.length);
  out[0] = (b.length >> 8) & 0xff;
  out[1] = b.length & 0xff;
  out.set(b, 2);
  return out;
}

function concatBytes(...arrs) {
  let len = 0;
  for (const a of arrs) len += a.length;
  const out = new Uint8Array(len);
  let off = 0;
  for (const a of arrs) { out.set(a, off); off += a.length; }
  return out;
}

// ---- Optional Dedicated Regional Tick-Based WebSocket Server Client ----
// Connects to a user-hosted Singapore/Tokyo/LAN server (e.g. server/tick_server.mjs) for 20-45ms fixed-tick ping.
class DedicatedTickClient {
  constructor(url, myId, onMessage, onStatus) {
    this.url = url;
    this.myId = myId;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.ws = null;
    this.connected = false;
    this.destroyed = false;
    this.rttMs = null;
    this.roomCode = null;
    this._pingTimer = null;
    this._reconnTimer = null;
    this._connect();
  }

  _connect() {
    if (this.destroyed || !this.url || typeof WebSocket === 'undefined') return;
    if (this.ws) { try { this.ws.close(); } catch {} this.ws = null; }
    try {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      ws.onopen = () => {
        this.connected = true;
        this._rawSend({ op: 'HELLO', uid: this.myId });
        if (this.roomCode) this._rawSend({ op: 'SUB', room: this.roomCode });
        this.probeRtt();
        if (this._pingTimer) clearInterval(this._pingTimer);
        this._pingTimer = setInterval(() => this.probeRtt(), 2500);
        this.onStatus(true);
      };
      ws.onmessage = (ev) => {
        try {
          const d = JSON.parse(ev.data);
          if (!d) return;
          if (d.op === 'PONG' && typeof d.t0 === 'number') {
            const rtt = Math.max(1, performance.now() - d.t0);
            if (rtt < 4000) {
              this.rttMs = this.rttMs == null ? rtt : (this.rttMs * 0.65 + rtt * 0.35);
              this.onStatus(true, true);
            }
            return;
          }
          if (d.op === 'MSG' && d.payload) {
            this.onMessage(d.topic || '', d.payload);
          }
        } catch {}
      };
      ws.onclose = () => {
        if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
        const was = this.connected;
        this.connected = false;
        if (was) this.onStatus(false);
        this._scheduleReconnect();
      };
      ws.onerror = () => {};
    } catch {
      this._scheduleReconnect();
    }
  }

  _scheduleReconnect() {
    if (this.destroyed || this._reconnTimer) return;
    this._reconnTimer = setTimeout(() => {
      this._reconnTimer = null;
      this._connect();
    }, 3000);
  }

  _rawSend(obj) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try { this.ws.send(JSON.stringify(obj)); return true; } catch { return false; }
  }

  probeRtt() {
    if (this.connected) this._rawSend({ op: 'PING', t0: performance.now() });
  }

  setRoom(code) {
    this.roomCode = code || null;
    if (this.connected) this._rawSend({ op: code ? 'SUB' : 'UNSUB', room: code || '' });
  }

  publish(topic, payload, critical = false) {
    if (!this.connected || !this.ws) return false;
    if (!critical && this.ws.bufferedAmount > WSS_MAX_NONCRIT_BUFFER) return false;
    return this._rawSend({ op: 'PUB', topic, payload });
  }

  destroy() {
    this.destroyed = true;
    if (this._pingTimer) clearInterval(this._pingTimer);
    if (this._reconnTimer) clearTimeout(this._reconnTimer);
    if (this.ws) { try { this.ws.close(); } catch {} this.ws = null; }
    this.connected = false;
  }
}

class CloudRelayClient {
  constructor(onMessage, onStatus) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.subs = new Set();
    this.outQueue = [];
    this.pktId = 1;
    this.destroyed = false;
    this.preferredBrokerIdx = 0;
    this.conns = WSS_BROKERS.map((url, idx) => ({
      idx,
      url,
      cid: 'bp3d_' + idx + '_' + Math.random().toString(16).slice(2, 9) + '_' + (Date.now() % 9999),
      ws: null,
      connected: false,
      rttMs: null,
      pingTimer: null,
      rttTimer: null,
      reconnTimer: null
    }));
    this.conns.forEach(c => this._connectOne(c));
  }

  get connected() {
    return this.conns.some(c => c.connected);
  }

  getBestRtt() {
    const pref = this.conns[this.preferredBrokerIdx];
    if (pref && pref.connected && pref.rttMs != null) return Math.round(pref.rttMs);
    let best = null;
    this.conns.forEach(c => {
      if (c.connected && c.rttMs != null && (best == null || c.rttMs < best)) best = c.rttMs;
    });
    return best != null ? Math.round(best) : null;
  }

  _electBestBroker() {
    let bestIdx = -1;
    let bestRtt = Infinity;
    for (const c of this.conns) {
      if (!c.connected) continue;
      const score = c.rttMs != null ? c.rttMs : 9999;
      if (score < bestRtt) {
        bestRtt = score;
        bestIdx = c.idx;
      }
    }
    if (bestIdx >= 0) this.preferredBrokerIdx = bestIdx;
  }

  _probeBrokerRtt(conn) {
    if (!conn || !conn.connected || !conn.ws || conn.ws.readyState !== 1) return;
    this._sendPub(conn, TOPIC_RTT + conn.cid, JSON.stringify({ t0: performance.now() }), false);
  }

  ensureConnected() {
    this.conns.forEach(c => {
      if (!c.connected && (!c.ws || c.ws.readyState === 3)) {
        if (c.reconnTimer) { clearTimeout(c.reconnTimer); c.reconnTimer = null; }
        this._connectOne(c);
      } else if (c.connected) {
        this._probeBrokerRtt(c);
      }
    });
  }

  get brokerIdx() {
    this._electBestBroker();
    const pref = this.conns[this.preferredBrokerIdx];
    if (pref && pref.connected) return pref.idx;
    const any = this.conns.find(c => c.connected);
    return any ? any.idx : 0;
  }

  _updateGlobalStatus() {
    this._electBestBroker();
    this.onStatus(this.connected);
  }

  _connectOne(conn) {
    if (this.destroyed || typeof WebSocket === 'undefined') return;
    if (conn.ws) { try { conn.ws.close(); } catch {} conn.ws = null; }
    let settled = false;
    try {
      const ws = new WebSocket(conn.url, 'mqtt');
      ws.binaryType = 'arraybuffer';
      conn.ws = ws;

      const connTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch {}
          this._scheduleReconnect(conn);
        }
      }, 9000);

      ws.onopen = () => {
        const vh = new Uint8Array([0, 4, 77, 81, 84, 84, 4, 2, 0, 50]);
        const pl = encodeStr(conn.cid);
        const rem = encodeRemLen(vh.length + pl.length);
        ws.send(concatBytes(new Uint8Array([0x10, ...rem]), vh, pl));
      };

      ws.onmessage = (ev) => {
        const buf = new Uint8Array(ev.data);
        let pos = 0;
        while (pos < buf.length) {
          const hdr = buf[pos++];
          const type = hdr >> 4;
          let mul = 1, rem = 0, byte = 0;
          do {
            if (pos >= buf.length) return;
            byte = buf[pos++];
            rem += (byte & 0x7f) * mul;
            mul *= 128;
          } while ((byte & 0x80) !== 0);
          const end = pos + rem;
          if (end > buf.length) return;

          if (type === 2 && rem >= 2 && buf[pos + 1] === 0) {
            settled = true;
            clearTimeout(connTimeout);
            conn.connected = true;
            this._sendSub(conn, TOPIC_RTT + conn.cid);
            this.subs.forEach(tp => this._sendSub(conn, tp));
            if (this.outQueue.length > 0) {
              const pending = this.outQueue.splice(0, this.outQueue.length);
              pending.forEach(q => this._sendPub(conn, q.topic, q.payload, true));
            }
            if (conn.pingTimer) clearInterval(conn.pingTimer);
            conn.pingTimer = setInterval(() => {
              if (conn.ws && conn.ws.readyState === 1) {
                try { conn.ws.send(new Uint8Array([0xc0, 0x00])); } catch {}
              }
            }, 25000);
            if (conn.rttTimer) clearInterval(conn.rttTimer);
            setTimeout(() => this._probeBrokerRtt(conn), 180);
            conn.rttTimer = setInterval(() => this._probeBrokerRtt(conn), 6000);
            this._updateGlobalStatus();
          } else if (type === 3) {
            const qos = (hdr >> 1) & 0x03;
            const tLen = (buf[pos] << 8) | buf[pos + 1];
            const topic = _dec.decode(buf.subarray(pos + 2, pos + 2 + tLen));
            let pStart = pos + 2 + tLen;
            if (qos > 0) pStart += 2;
            const raw = _dec.decode(buf.subarray(pStart, end));
            if (topic === TOPIC_RTT + conn.cid) {
              try {
                const probe = JSON.parse(raw);
                const rtt = Math.max(1, performance.now() - (probe.t0 || 0));
                if (rtt < 4000) {
                  conn.rttMs = conn.rttMs == null ? rtt : (conn.rttMs * 0.65 + rtt * 0.35);
                  this._electBestBroker();
                  this.onStatus(this.connected, true);
                }
              } catch {}
            } else {
              try {
                const parsed = JSON.parse(raw);
                this.onMessage(topic, parsed, conn.idx);
              } catch {}
            }
          }
          pos = end;
        }
      };

      ws.onclose = () => {
        clearTimeout(connTimeout);
        if (conn.pingTimer) { clearInterval(conn.pingTimer); conn.pingTimer = null; }
        if (conn.rttTimer) { clearInterval(conn.rttTimer); conn.rttTimer = null; }
        if (conn.connected) {
          conn.connected = false;
          conn.rttMs = null;
          this._updateGlobalStatus();
        }
        this._scheduleReconnect(conn);
        settled = true;
      };

      ws.onerror = () => {};
    } catch {
      this._scheduleReconnect(conn);
    }
  }

  _scheduleReconnect(conn) {
    if (this.destroyed || conn.reconnTimer) return;
    conn.reconnTimer = setTimeout(() => {
      conn.reconnTimer = null;
      this._connectOne(conn);
    }, 3000);
  }

  _sendSub(conn, topic) {
    if (!conn.ws || conn.ws.readyState !== 1) return;
    const pid = (this.pktId = (this.pktId % 65530) + 1);
    const body = concatBytes(new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]), encodeStr(topic), new Uint8Array([0]));
    const pkt = concatBytes(new Uint8Array([0x82, ...encodeRemLen(body.length)]), body);
    try { conn.ws.send(pkt); } catch {}
  }

  _sendUnsub(conn, topic) {
    if (!conn.ws || conn.ws.readyState !== 1) return;
    const pid = (this.pktId = (this.pktId % 65530) + 1);
    const body = concatBytes(new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]), encodeStr(topic));
    const pkt = concatBytes(new Uint8Array([0xa2, ...encodeRemLen(body.length)]), body);
    try { conn.ws.send(pkt); } catch {}
  }

  _sendPub(conn, topic, payloadStr, critical = false) {
    if (!conn.ws || conn.ws.readyState !== 1) return false;
    // Allow critical events through a larger buffer so shots and scores are not dropped
    const cap = critical ? WSS_MAX_CRIT_BUFFER : WSS_MAX_PUB_BUFFER;
    if (conn.ws.bufferedAmount > cap) return false;
    const tBytes = encodeStr(topic);
    const pBytes = _enc.encode(payloadStr);
    const body = concatBytes(tBytes, pBytes);
    const pkt = concatBytes(new Uint8Array([0x30, ...encodeRemLen(body.length)]), body);
    try { conn.ws.send(pkt); return true; } catch { return false; }
  }

  subscribe(topic) {
    if (this.subs.has(topic)) return;
    this.subs.add(topic);
    this.conns.forEach(c => { if (c.connected) this._sendSub(c, topic); });
  }

  unsubscribe(topic) {
    if (!this.subs.has(topic)) return;
    this.subs.delete(topic);
    this.conns.forEach(c => { if (c.connected) this._sendUnsub(c, topic); });
  }

  publish(topic, obj, critical = true) {
    const payload = JSON.stringify(obj);
    if (this.connected) {
      if (critical) {
        let sent = false;
        this.conns.forEach(c => {
          if (c.connected && this._sendPub(c, topic, payload, true)) sent = true;
        });
        return sent;
      }
      const pref = this.conns[this.preferredBrokerIdx];
      const target = (pref && pref.connected) ? pref : this.conns.find(c => c.connected);
      if (!target || !target.ws || target.ws.bufferedAmount > WSS_MAX_NONCRIT_BUFFER) return false;
      return this._sendPub(target, topic, payload, false);
    }
    if (critical) {
      if (this.outQueue.length > 40) this.outQueue.shift();
      this.outQueue.push({ topic, payload });
    }
    return false;
  }
}

export class SocialMultiManager {
  constructor(game) {
    this.game = game;
    const params = new URLSearchParams(window.location.search);
    const forcedUid = normalizeFriendId(params.get('uid'));
    this.storagePrefix = forcedUid ? `bp_u_${forcedUid}_` : 'bp_';

    let myId = forcedUid || localStorage.getItem(this.storagePrefix + 'my_id');
    if (!myId || !/^BP-[A-Z0-9]{4}$/.test(myId)) {
      myId = genCode('BP-');
      localStorage.setItem(this.storagePrefix + 'my_id', myId);
    }
    this.myId = myId;
    this.myName = params.get('uname') || localStorage.getItem(this.storagePrefix + 'my_name') || ('VĐV-' + myId.slice(3));

    this.friends = this._loadJson('friends_v1', []);
    this.incomingReqs = this._loadJson('inreqs_v1', []);
    this.incomingGifts = this._loadJson('ingifts_v1', []);
    this.giftHistory = this._loadJson('gifthist_v1', []);
    this.incomingInvites = [];

    this.room = null;
    this.netRole = null;
    this.mySlot = 0;
    this.guestInputs = {};
    this.guestInputSeqs = {};
    this.latestState = null;
    this.lastSendTime = 0;
    this._lastGuestVec = { mx: 0, mz: 0, ts: 0 };
    this._inputSeqOut = 0;
    this._shotSeqOut = 0;
    this._seenShotIds = new Set();
    this._seenShotQueue = [];
    this._seenEventIds = new Set();
    this._seenEventQueue = [];
    this._stateSeqOut = 0;
    this._stateSeqIn = -1;
    this._tickOut = 0;
    this._eventSeqOut = 0;
    this._activeRoomTopics = [];
    this._joinRetryTimers = [];
    this._seenMsgIds = new Set();
    this._msgSeq = 0;

    // Live Ping monitor, per-peer RTT, clock sync & Dedicated/WebRTC/Cloud transports
    this.pingMs = null;
    this.peerPings = new Map();
    this._peerRttSamples = new Map();
    this.clockOffsetMs = 0;
    this._bestPingForClock = Infinity;
    this._clockSynced = false;
    this.transportMode = 'CLOUD';
    this.rtcPeers = new Map();
    this.cloudReady = false;
    this.dedicatedReady = false;
    this.dedicatedUrl = params.get('server') || localStorage.getItem('bp_dedicated_srv') || '';
    this.dedicatedClient = null;
    this.peerReady = false;
    this.bc = null;
    this.relay = null;
    this._lobbyOpen = false;
    this._presenceTimer = null;

    this._initBroadcastChannel();
    this._initCloudRelay();
    if (this.dedicatedUrl) this.setDedicatedServer(this.dedicatedUrl, true);

    this._lastRtcRetryMs = 0;

    // Periodic ping probe + safe stuck-CLOUD P2P upgrade retry during live online match
    setInterval(() => {
      if (this.room && this.game && this.game.isOnlineMatch) {
        this._sendPingProbe();
        if (this.room.isHost && !this.dedicatedReady) {
          const now = performance.now();
          if (now - this._lastRtcRetryMs >= 6000) {
            this._lastRtcRetryMs = now;
            this._getRemoteRoomPeerIds().forEach(rid => {
              if (this._hasOpenRTC(rid)) return;
              const entry = this.rtcPeers.get(rid);
              const pc = entry && entry.pc;
              const st = pc ? (pc.connectionState || pc.iceConnectionState) : null;
              const iceSt = pc ? pc.iceConnectionState : null;
              const age = now - ((entry && entry.createdAt) || 0);
              // NEVER kill healthy connecting ICE negotiations at 9s — only restart failed/closed or truly stalled >18s!
              const shouldRetry = !entry || !pc || st === 'failed' || st === 'closed' || (iceSt === 'disconnected' && age > 6000) || age > 18000;
              if (shouldRetry) this._initiateRTC(rid, true);
            });
          }
        }
      }
    }, PING_PROBE_INTERVAL_MS);

    // Expire stale friend online status if no presence heartbeat received within 22s
    setInterval(() => {
      const now = Date.now();
      let changed = false;
      this.friends.forEach(f => {
        if (f.online && f.lastSeen && (now - f.lastSeen) > PRESENCE_TIMEOUT_MS) {
          f.online = false;
          f.inRoom = null;
          f.inMatch = false;
          changed = true;
        }
      });
      if (changed && this._lobbyOpen) this.renderUI();
    }, 5000);

    setInterval(() => {
      if (!this.cloudReady && !this.bc) return;
      const lobby = document.getElementById('mp-lobby-screen');
      if (lobby && lobby.classList.contains('active')) {
        this.friends.forEach(f => {
          if (f.status === 'pending') this._sendToUser(f.id, { type: 'FRIEND_REQ' });
        });
      }
    }, 6000);
  }

  _loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(this.storagePrefix + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  }

  _saveJson(key, val) {
    try { localStorage.setItem(this.storagePrefix + key, JSON.stringify(val)); } catch {}
  }

  saveFriends() {
    this._saveJson('friends_v1', this.friends.map(f => ({ id: f.id, name: f.name, status: f.status, addedAt: f.addedAt })));
    this._saveJson('inreqs_v1', this.incomingReqs);
    this.renderUI();
  }

  setMyName(name) {
    const clean = String(name || '').trim().slice(0, 18);
    if (!clean) return;
    this.myName = clean;
    localStorage.setItem(this.storagePrefix + 'my_name', clean);
    this.broadcastPresence();
    this.renderUI();
  }

  _nextMsgId() {
    this._msgSeq = (this._msgSeq + 1) % 1000000;
    return `${this.myId}_${this._msgSeq}`;
  }

  _dedupe(msg) {
    if (!msg || !msg.mid) return false;
    if (this._seenMsgIds.has(msg.mid)) return true;
    this._seenMsgIds.add(msg.mid);
    if (this._seenMsgIds.size > 300) {
      const first = this._seenMsgIds.values().next().value;
      this._seenMsgIds.delete(first);
    }
    return false;
  }

  // ---- LAYER 1: BroadcastChannel (0ms same-browser) ----
  _initBroadcastChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel('bp3d_mp_v4');
      this.bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.fromId === this.myId) return;
        if (msg.toId && msg.toId !== this.myId && msg.toId !== '*') return;
        if (msg.type !== 'NET_STATE' && msg.type !== 'NET_INPUT' && this._dedupe(msg)) return;
        this._handleMessage(msg, 'bc');
      };
      setTimeout(() => this.broadcastPresence(), 250);
    } catch {}
  }

  // ---- LAYER 2: Cloud WSS MQTT 3.1.1 Relay ----
  _initCloudRelay() {
    this.relay = new CloudRelayClient(
      (topic, msg) => {
        if (!msg || msg.fromId === this.myId) return;
        if (msg.toId && msg.toId !== this.myId && msg.toId !== '*') return;
        if (msg.type !== 'NET_STATE' && msg.type !== 'NET_INPUT' && this._dedupe(msg)) return;
        this._handleMessage(msg, 'wss');
      },
      (isUp, rttOnly = false) => {
        const changed = (this.cloudReady !== isUp);
        this.cloudReady = isUp;
        this.peerReady = isUp;
        if (rttOnly && !changed) {
          this.updateNetBadge();
          return;
        }
        this.renderUI();
        if (isUp && changed) {
          this.pingAllFriends();
          this.friends.forEach(f => {
            if (f.status === 'pending') this._sendToUser(f.id, { type: 'FRIEND_REQ' });
          });
        }
      }
    );
    this.relay.subscribe(TOPIC_USER + this.myId);
  }

  _resetMatchNetState() {
    this.guestInputs = {};
    this.guestInputSeqs = {};
    this.latestState = null;
    this._lastGuestVec = { mx: 0, mz: 0, ts: 0 };
    this._inputSeqOut = 0;
    this._shotSeqOut = 0;
    this._stateSeqOut = 0;
    this._stateSeqIn = -1;
    this._eventSeqOut = 0;
    this._seenShotIds.clear();
    this._seenShotQueue = [];
    this._seenEventIds.clear();
    this._seenEventQueue = [];
    this.peerPings.clear();
    if (this._peerRttSamples) this._peerRttSamples.clear();
    this.clockOffsetMs = 0;
    this._bestPingForClock = Infinity;
    this._clockSynced = false;
  }

  _rememberId(setObj, queueArr, id) {
    if (!id) return false;
    if (setObj.has(id)) return true;
    setObj.add(id);
    queueArr.push(id);
    if (queueArr.length > MAX_SEEN_SHOT_IDS) {
      const oldest = queueArr.shift();
      setObj.delete(oldest);
    }
    return false;
  }

  isClockSynced() {
    return this._clockSynced;
  }

  getHostTimeNow() {
    if (this.netRole === 'HOST') return performance.now();
    return performance.now() + this.clockOffsetMs;
  }

  getSlotRTT(slot) {
    if (this.room && this.room.slots) {
      const entry = this.room.slots.find(s => s.slot === slot);
      if (entry && entry.id && this.peerPings.has(entry.id)) {
        return this.peerPings.get(entry.id);
      }
    }
    return this.pingMs != null ? this.pingMs : 80;
  }

  getCurrentInputSeq() {
    return this._inputSeqOut;
  }

  nextInputSeq() {
    this._inputSeqOut += 1;
    return this._inputSeqOut;
  }

  nextShotId() {
    this._shotSeqOut += 1;
    return `${this.myId}_${this._shotSeqOut}`;
  }

  _getAdaptiveIntervalMs(hasFastLink) {
    const rtt = this.pingMs != null ? this.pingMs : 60;
    if (this.dedicatedReady || hasFastLink) {
      if (rtt > 180) return WSS_STATE_INTERVAL_MS;
      if (rtt > 95) return RTC_HIGH_PING_INTERVAL_MS;
      return TICK_RATE_FAST_MS; // 30 Hz Fixed Tick (Fusion-style)
    }
    return rtt >= 180 ? WSS_HIGH_PING_INTERVAL_MS : WSS_STATE_INTERVAL_MS;
  }

  setDedicatedServer(rawUrl, silent = false) {
    const en = getLang() === 'en';
    const url = String(rawUrl || '').trim();
    if (this.dedicatedClient) {
      this.dedicatedClient.destroy();
      this.dedicatedClient = null;
      this.dedicatedReady = false;
    }
    this.dedicatedUrl = url;
    if (!url) {
      localStorage.removeItem('bp_dedicated_srv');
      if (!this._hasOpenRTC()) this.transportMode = 'CLOUD';
      this._updatePingHUD();
      this.renderUI();
      if (!silent) this.game.showToast(en ? 'Switched to Auto (P2P UDP / Lowest-RTT Cloud)' : 'Đã chuyển về Auto (P2P UDP / Cloud ping thấp nhất)');
      return;
    }
    if (!/^wss?:\/\//i.test(url)) {
      if (!silent) this.game.showToast(en ? 'Server URL must start with wss:// or ws://' : 'URL Server phải bắt đầu bằng wss:// hoặc ws://');
      return;
    }
    localStorage.setItem('bp_dedicated_srv', url);
    this.dedicatedClient = new DedicatedTickClient(
      url,
      this.myId,
      (topic, msg) => {
        if (!msg || msg.fromId === this.myId) return;
        if (msg.toId && msg.toId !== this.myId && msg.toId !== '*') return;
        if (msg.type !== 'NET_STATE' && msg.type !== 'NET_INPUT' && this._dedupe(msg)) return;
        this._handleMessage(msg, 'dedicated');
      },
      (isUp, rttOnly = false) => {
        const changed = (this.dedicatedReady !== isUp);
        this.dedicatedReady = isUp;
        if (isUp) {
          this.transportMode = 'DEDICATED';
          this.peerReady = true;
          if (!rttOnly && this.room) this.dedicatedClient.setRoom(this.room.code);
          if (changed) this.broadcastPresence();
        } else if (!this._hasOpenRTC()) {
          this.transportMode = 'CLOUD';
        }
        this._updatePingHUD();
        if (rttOnly && !changed) this.updateNetBadge();
        else this.renderUI();
      }
    );
    if (!silent) this.game.showToast(en ? `Connecting to Tick Server...` : `Đang kết nối Server Tick-Based...`);
    this.renderUI();
  }

  onOpenLobby() {
    this._lobbyOpen = true;
    if (this.relay) this.relay.ensureConnected();
    if (this.dedicatedClient) this.dedicatedClient.probeRtt();
    this.broadcastPresence();
    if (this._presenceTimer) clearInterval(this._presenceTimer);
    this._presenceTimer = setInterval(() => {
      if (!this._lobbyOpen) return;
      this.broadcastPresence();
    }, PRESENCE_HEARTBEAT_MS);
    this.renderUI();
  }

  onCloseLobby() {
    this._lobbyOpen = false;
    if (this._presenceTimer) { clearInterval(this._presenceTimer); this._presenceTimer = null; }
  }

  _getRemoteRoomPeerIds() {
    if (!this.room || !Array.isArray(this.room.slots)) return [];
    const seen = new Set();
    const ids = [];
    for (const s of this.room.slots) {
      if (!s || !s.id || s.isAI || s.id === this.myId || seen.has(s.id)) continue;
      seen.add(s.id);
      ids.push(s.id);
    }
    return ids;
  }

  // ---- LAYER 3: Direct Native WebRTC Dual DataChannel ----
  _closeAllRTC() {
    this.rtcPeers.forEach(entry => {
      try { if (entry.stateDc) entry.stateDc.close(); } catch {}
      try { if (entry.eventDc) entry.eventDc.close(); } catch {}
      try { if (entry.pc) entry.pc.close(); } catch {}
    });
    this.rtcPeers.clear();
    this.transportMode = 'CLOUD';
  }

  _isChannelOpen(dc) {
    return !!(dc && dc.readyState === 'open');
  }

  _hasOpenRTC(targetId = null) {
    if (targetId) {
      const e = this.rtcPeers.get(targetId);
      return !!(e && this._isChannelOpen(e.stateDc));
    }
    for (const e of this.rtcPeers.values()) {
      if (this._isChannelOpen(e.stateDc)) return true;
    }
    return false;
  }

  _hasOpenEventRTC(targetId = null) {
    if (targetId) {
      const e = this.rtcPeers.get(targetId);
      return !!(e && this._isChannelOpen(e.eventDc));
    }
    for (const e of this.rtcPeers.values()) {
      if (this._isChannelOpen(e.eventDc)) return true;
    }
    return false;
  }

  _wireRTCChannel(remoteId, dc, kind = 'state') {
    dc.onopen = () => {
      if (kind === 'state') {
        this.transportMode = 'P2P';
        this._sendPingProbe();
      }
      this._updatePingHUD();
    };
    dc.onclose = () => {
      if (!this._hasOpenRTC()) this.transportMode = 'CLOUD';
      this._updatePingHUD();
    };
    dc.onerror = () => {};
    dc.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg && msg.fromId !== this.myId) this._handleMessage(msg, 'rtc');
      } catch {}
    };
  }

  async _flushPendingIce(entry) {
    if (!entry || !entry.pc || !entry.pc.remoteDescription || !entry.pendingIce || entry.pendingIce.length === 0) return;
    const queued = entry.pendingIce.splice(0, entry.pendingIce.length);
    for (const cand of queued) {
      try { await entry.pc.addIceCandidate(cand); } catch {}
    }
  }

  _wireRTCPeerState(remoteId, pc) {
    const onState = () => {
      const st = pc.connectionState || pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        if (this._hasOpenRTC()) {
          this.transportMode = 'P2P';
          this._sendPingProbe();
        }
        this._updatePingHUD();
      } else if (st === 'failed' || st === 'closed' || st === 'disconnected') {
        if (!this._hasOpenRTC()) this.transportMode = 'CLOUD';
        this._updatePingHUD();
      }
    };
    pc.onconnectionstatechange = onState;
    pc.oniceconnectionstatechange = onState;
  }

  async _initiateRTC(remoteId, forceRestart = false) {
    if (typeof RTCPeerConnection === 'undefined' || !remoteId || remoteId === this.myId) return;
    const existing = this.rtcPeers.get(remoteId);
    if (existing && existing.pc && !forceRestart) {
      const st = existing.pc.connectionState || existing.pc.iceConnectionState;
      if (st !== 'failed' && st !== 'closed' && st !== 'disconnected') return;
    }
    const earlyIce = (existing && existing.pendingIce) ? existing.pendingIce.slice() : [];
    if (existing && existing.pc) {
      try { if (existing.stateDc) existing.stateDc.close(); } catch {}
      try { if (existing.eventDc) existing.eventDc.close(); } catch {}
      try { existing.pc.close(); } catch {}
    }
    try {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      // Unreliable unordered channel for continuous state and input streams
      const stateDc = pc.createDataChannel(STATE_CHANNEL_LABEL, { ordered: false, maxRetransmits: 0 });
      // Reliable ordered channel for critical match events and backup shot commands
      const eventDc = pc.createDataChannel(EVENT_CHANNEL_LABEL, { ordered: true });
      const entry = { pc, stateDc, eventDc, pendingIce: earlyIce, createdAt: performance.now() };
      this.rtcPeers.set(remoteId, entry);
      this._wireRTCPeerState(remoteId, pc);
      this._wireRTCChannel(remoteId, stateDc, 'state');
      this._wireRTCChannel(remoteId, eventDc, 'events');
      pc.onicecandidate = (e) => {
        if (e.candidate) this._sendToUser(remoteId, { type: 'RTC_ICE', cand: e.candidate.toJSON() });
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this._sendToUser(remoteId, { type: 'RTC_OFFER', sdp: offer.sdp });
    } catch {}
  }

  async _handleRTCOffer(fromId, sdp) {
    if (typeof RTCPeerConnection === 'undefined') return;
    try {
      const prev = this.rtcPeers.get(fromId);
      const earlyIce = prev && prev.pendingIce ? prev.pendingIce.slice() : [];
      if (prev && prev.pc) {
        try { if (prev.stateDc) prev.stateDc.close(); } catch {}
        try { if (prev.eventDc) prev.eventDc.close(); } catch {}
        try { prev.pc.close(); } catch {}
      }
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const entry = { pc, stateDc: null, eventDc: null, pendingIce: earlyIce, createdAt: performance.now() };
      this.rtcPeers.set(fromId, entry);
      this._wireRTCPeerState(fromId, pc);
      pc.ondatachannel = (ev) => {
        const ch = ev.channel;
        if (ch.label === EVENT_CHANNEL_LABEL) {
          entry.eventDc = ch;
          this._wireRTCChannel(fromId, ch, 'events');
        } else if (ch.label === STATE_CHANNEL_LABEL || ch.label === LEGACY_STATE_CHANNEL_LABEL) {
          entry.stateDc = ch;
          this._wireRTCChannel(fromId, ch, 'state');
        }
      };
      pc.onicecandidate = (e) => {
        if (e.candidate) this._sendToUser(fromId, { type: 'RTC_ICE', cand: e.candidate.toJSON() });
      };
      await pc.setRemoteDescription({ type: 'offer', sdp });
      await this._flushPendingIce(entry);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this._sendToUser(fromId, { type: 'RTC_ANSWER', sdp: answer.sdp });
    } catch {}
  }

  async _handleRTCAnswer(fromId, sdp) {
    const entry = this.rtcPeers.get(fromId);
    if (!entry || !entry.pc) return;
    try {
      await entry.pc.setRemoteDescription({ type: 'answer', sdp });
      await this._flushPendingIce(entry);
    } catch {}
  }

  async _handleRTCIce(fromId, cand) {
    if (!cand) return;
    let entry = this.rtcPeers.get(fromId);
    if (!entry) {
      entry = { pc: null, stateDc: null, eventDc: null, pendingIce: [cand], createdAt: performance.now() };
      this.rtcPeers.set(fromId, entry);
      return;
    }
    if (entry.pc && entry.pc.signalingState === 'closed') return;
    if (!entry.pc || !entry.pc.remoteDescription) {
      if (!entry.pendingIce) entry.pendingIce = [];
      if (entry.pendingIce.length < 40) entry.pendingIce.push(cand);
      return;
    }
    try { await entry.pc.addIceCandidate(cand); } catch {}
  }

  _sendOnChannelSet(targetId, msg, channelKey) {
    const raw = JSON.stringify(msg);
    const isState = channelKey === 'stateDc';
    if (targetId && targetId !== '*') {
      const e = this.rtcPeers.get(targetId);
      const dc = e ? e[channelKey] : null;
      if (this._isChannelOpen(dc)) {
        if (isState && dc.bufferedAmount > RTC_MAX_STATE_BUFFER) {
          return { anySent: false, allCovered: true };
        }
        try {
          dc.send(raw);
          return { anySent: true, allCovered: true };
        } catch {
          return { anySent: false, allCovered: false };
        }
      }
      return { anySent: false, allCovered: false };
    }
    const expectedIds = this._getRemoteRoomPeerIds();
    const sentSet = new Set();
    let anySent = false;
    this.rtcPeers.forEach((e, remoteId) => {
      const dc = e ? e[channelKey] : null;
      if (!this._isChannelOpen(dc)) return;
      if (isState && dc.bufferedAmount > RTC_MAX_STATE_BUFFER) {
        sentSet.add(remoteId);
        return;
      }
      try {
        dc.send(raw);
        sentSet.add(remoteId);
        anySent = true;
      } catch {}
    });
    if (expectedIds.length === 0) {
      return { anySent, allCovered: anySent && sentSet.size >= this.rtcPeers.size };
    }
    let allCovered = true;
    for (const rid of expectedIds) {
      if (!sentSet.has(rid)) {
        allCovered = false;
        break;
      }
    }
    return { anySent, allCovered };
  }

  _sendFast(targetId, topic, msg) {
    if (this.bc) { try { this.bc.postMessage(msg); } catch {} }
    if (this.dedicatedClient && this.dedicatedClient.connected) {
      const crit = (msg.type !== 'NET_STATE' && msg.type !== 'NET_INPUT' && msg.type !== 'NET_PING' && msg.type !== 'NET_PONG');
      if (this.dedicatedClient.publish(topic, msg, crit)) return;
    }
    const rtcRes = this._sendOnChannelSet(targetId, msg, 'stateDc');
    // Skip WSS only when every required recipient was sent over WebRTC
    if (rtcRes.allCovered) return;
    if (this.relay && topic) {
      const crit = (msg.type !== 'NET_STATE' && msg.type !== 'NET_INPUT' && msg.type !== 'NET_PING' && msg.type !== 'NET_PONG');
      this.relay.publish(topic, msg, crit);
    }
  }

  _sendReliable(targetId, topic, msg) {
    if (this.bc) { try { this.bc.postMessage(msg); } catch {} }
    if (this.dedicatedClient && this.dedicatedClient.connected) {
      if (this.dedicatedClient.publish(topic, msg, true)) return;
    }
    const rtcRes = this._sendOnChannelSet(targetId, msg, 'eventDc');
    if (rtcRes.allCovered) return;
    if (this.relay && topic) {
      this.relay.publish(topic, msg, true);
    }
  }

  _subscribeRoomRole(roomCode, role) {
    this._unsubscribeAllRoomTopics();
    if (!roomCode) return;
    if (this.dedicatedClient) this.dedicatedClient.setRoom(roomCode);
    if (!this.relay) return;
    const base = TOPIC_ROOM + roomCode;
    const list = [base];
    // SEPARATED STREAM TOPICS: Host ONLY subscribes to /i (inputs), Guest ONLY subscribes to /s (states)!
    // Eliminates 100% of MQTT self-echo flooding!
    if (role === 'HOST') list.push(base + '/i');
    else if (role === 'GUEST') list.push(base + '/s');
    list.forEach(tp => this.relay.subscribe(tp));
    this._activeRoomTopics = list;
  }

  _unsubscribeAllRoomTopics() {
    if (this.dedicatedClient) this.dedicatedClient.setRoom(null);
    if (this.relay) {
      this._activeRoomTopics.forEach(tp => this.relay.unsubscribe(tp));
    }
    this._activeRoomTopics = [];
  }

  _clearJoinTimers() {
    this._joinRetryTimers.forEach(tid => clearTimeout(tid));
    this._joinRetryTimers = [];
  }

  _sendToUser(targetId, payload) {
    const msg = { ...payload, mid: this._nextMsgId(), fromId: this.myId, fromName: this.myName, toId: targetId, ts: Date.now() };
    if (this.bc) { try { this.bc.postMessage(msg); } catch {} }
    if (this.dedicatedClient && this.dedicatedClient.connected && targetId && targetId !== '*') {
      this.dedicatedClient.publish(TOPIC_USER + targetId, msg, true);
    }
    if (this.relay && targetId && targetId !== '*') {
      this.relay.publish(TOPIC_USER + targetId, msg, true);
    }
  }

  _sendToRoomControl(roomCode, payload) {
    const msg = { ...payload, roomCode, mid: this._nextMsgId(), fromId: this.myId, fromName: this.myName, toId: '*', ts: Date.now() };
    if (this.bc) { try { this.bc.postMessage(msg); } catch {} }
    if (this.dedicatedClient && this.dedicatedClient.connected && roomCode) {
      this.dedicatedClient.publish(TOPIC_ROOM + roomCode, msg, true);
    }
    if (this.relay && roomCode) {
      this.relay.publish(TOPIC_ROOM + roomCode, msg, true);
    }
  }

  // ---- LIVE RTT PING PROBE (PING: XX ms) ----
  _sendPingProbe() {
    if (!this.room) return;
    const t0 = performance.now();
    const msg = { type: 'NET_PING', t0, fromId: this.myId, toId: this.room.isHost ? '*' : this.room.hostId };
    const topic = this.room.isHost ? (TOPIC_ROOM + this.room.code + '/s') : (TOPIC_ROOM + this.room.code + '/i');
    this._sendFast(this.room.isHost ? '*' : this.room.hostId, topic, msg);
  }

  _updatePingHUD() {
    const el = document.getElementById('hud-ping-badge');
    if (!el) return;
    if (!this.game || !this.game.isOnlineMatch) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'inline-flex';
    if (this.pingMs == null) {
      el.textContent = 'PING: ...';
      el.className = 'util-btn ping-pill';
      return;
    }
    const ms = Math.max(1, Math.round(this.pingMs));
    const tag = this.transportMode === 'DEDICATED'
      ? 'TICK'
      : (this.transportMode === 'P2P' ? 'P2P' : (this.transportMode === 'LOCAL' ? 'LAN' : 'CLOUD'));
    el.textContent = `PING: ${ms} ms • ${tag}`;
    el.className = 'util-btn ping-pill ' + (ms < 85 ? 'ping-good' : (ms < 170 ? 'ping-mid' : 'ping-bad'));
  }

  _myPresencePayload() {
    return {
      inRoom: this.room ? this.room.code : null,
      inMatch: !!(this.game && this.game.isOnlineMatch)
    };
  }

  broadcastPresence() {
    this._sendToUser('*', { type: 'PRESENCE', ...this._myPresencePayload() });
    this.pingAllFriends();
  }

  pingAllFriends() {
    const p = this._myPresencePayload();
    this.friends.forEach(f => this._sendToUser(f.id, { type: 'PING', ...p }));
  }

  kickPlayer(targetId) {
    const en = getLang() === 'en';
    if (!this.room || !this.room.isHost || !targetId || targetId === this.myId) return false;
    const sl = this.room.slots.find(s => s.id === targetId);
    if (!sl) return false;
    const kickedName = sl.name || targetId;
    const leftSlot = sl.slot;
    sl.id = null;
    sl.isAI = true;
    sl.name = en ? 'Kicked (AI fill)' : 'Đã bị kick (AI thay)';
    sl.ready = false;
    delete this.guestInputs[leftSlot];
    delete this.guestInputSeqs[leftSlot];
    this.peerPings.delete(targetId);
    const prevRtc = this.rtcPeers.get(targetId);
    if (prevRtc) {
      try { if (prevRtc.stateDc) prevRtc.stateDc.close(); } catch {}
      try { if (prevRtc.eventDc) prevRtc.eventDc.close(); } catch {}
      try { if (prevRtc.pc) prevRtc.pc.close(); } catch {}
      this.rtcPeers.delete(targetId);
    }
    this._sendToUser(targetId, { type: 'ROOM_KICK', roomCode: this.room.code, targetId });
    this._sendToRoomControl(this.room.code, { type: 'ROOM_KICK', targetId });
    this._sendToRoomControl(this.room.code, { type: 'ROOM_SYNC', room: this.room });
    this.renderUI();
    this.game.showToast(en ? `Kicked ${kickedName} from room.` : `Đã mời ${kickedName} ra khỏi phòng.`);
    return true;
  }

  // ---- FRIEND ACTIONS ----
  addFriend(rawCode, customName = '') {
    const en = getLang() === 'en';
    const id = normalizeFriendId(rawCode);
    if (!id || !/^BP-[A-Z0-9]{4}$/.test(id)) {
      this.game.showToast(en ? 'Invalid friend code! Use BP-XXXX (e.g. BP-4821)' : 'Mã bạn bè không hợp lệ! Nhập dạng BP-XXXX (VD: BP-4821)');
      return { ok: false, reason: 'invalid_id' };
    }
    if (id === this.myId) {
      this.game.showToast(en ? 'Cannot add your own friend code!' : 'Không thể tự kết bạn với mã của chính mình!');
      return { ok: false, reason: 'self_add' };
    }
    const existing = this.friends.find(f => f.id === id);
    if (existing) {
      if (existing.status === 'accepted') {
        this.game.showToast(en ? `${existing.name} (${id}) is already your friend!` : `${existing.name} (${id}) đã có trong danh sách bạn bè!`);
        return { ok: true, already: true, friend: existing };
      }
      this._sendToUser(id, { type: 'FRIEND_REQ' });
      this.game.showToast(en ? `Resent friend request to ${id}!` : `Đã gửi lại lời mời kết bạn tới ${id}!`);
      return { ok: true, resent: true, friend: existing };
    }
    const friend = {
      id,
      name: (customName || '').trim() || ('VĐV-' + id.slice(3)),
      status: 'pending',
      online: false,
      addedAt: Date.now()
    };
    this.friends.unshift(friend);
    this.saveFriends();
    this._sendToUser(id, { type: 'FRIEND_REQ' });
    setTimeout(() => {
      const f = this.friends.find(x => x.id === id && x.status === 'pending');
      if (f) this._sendToUser(id, { type: 'FRIEND_REQ' });
    }, 1500);
    this.game.showToast(en ? `Friend request sent to ${id}!` : `Đã gửi lời mời kết bạn tới ${id}!`);
    return { ok: true, friend };
  }

  acceptFriendRequest(fromId) {
    const en = getLang() === 'en';
    const idx = this.incomingReqs.findIndex(r => r.id === fromId);
    const req = idx >= 0 ? this.incomingReqs.splice(idx, 1)[0] : { id: fromId, name: 'VĐV-' + fromId.slice(3) };
    let f = this.friends.find(x => x.id === fromId);
    if (!f) {
      f = { id: fromId, name: req.name, status: 'accepted', online: true, addedAt: Date.now() };
      this.friends.unshift(f);
    } else {
      f.status = 'accepted';
      f.online = true;
      if (req.name) f.name = req.name;
    }
    this.saveFriends();
    this._sendToUser(fromId, { type: 'FRIEND_ACCEPT' });
    this.game.showToast(en ? `Now friends with ${f.name} (${fromId})!` : `Đã kết bạn thành công với ${f.name} (${fromId})!`);
    return true;
  }

  rejectFriendRequest(fromId) {
    const en = getLang() === 'en';
    this.incomingReqs = this.incomingReqs.filter(r => r.id !== fromId);
    this.saveFriends();
    this._sendToUser(fromId, { type: 'FRIEND_REJECT' });
    this.game.showToast(en ? `Declined request from ${fromId}` : `Đã từ chối lời mời từ ${fromId}`);
  }

  removeFriend(id) {
    const en = getLang() === 'en';
    this.friends = this.friends.filter(f => f.id !== id);
    this.saveFriends();
    this.game.showToast(en ? `Removed friend ${id}` : `Đã xóa bạn ${id}`);
  }

  // ---- ROOM & CO-OP / MULTIPLAYER LOBBY ----
  createRoom(mode = '1v1') {
    const en = getLang() === 'en';
    this._clearJoinTimers();
    this._closeAllRTC();
    const code = genCode('RM-');
    const maxSlots = mode === '1v1' ? 2 : 4;
    const myCustom = (this.game && typeof this.game.getLocalCustomMeta === 'function')
      ? this.game.getLocalCustomMeta()
      : null;
    const slots = [
      { slot: 0, id: this.myId, name: this.myName, team: -1, isAI: false, ready: true, custom: myCustom },
      mode === '1v1'
        ? { slot: 2, id: null, name: en ? 'Waiting for player (or AI)' : 'Đang chờ bạn bè (hoặc AI)', team: 1, isAI: true, ready: false }
        : { slot: 1, id: null, name: en ? 'Co-op Partner (or AI)' : 'Đồng đội Co-op (hoặc AI)', team: -1, isAI: true, ready: false }
    ];
    if (mode !== '1v1') {
      slots.push({ slot: 2, id: null, name: mode === 'coop2v2' ? 'BWF AI #1' : (en ? 'Opponent 1 (or AI)' : 'Đối thủ 1 (hoặc AI)'), team: 1, isAI: true, ready: true });
      slots.push({ slot: 3, id: null, name: mode === 'coop2v2' ? 'BWF AI #2' : (en ? 'Opponent 2 (or AI)' : 'Đối thủ 2 (hoặc AI)'), team: 1, isAI: true, ready: true });
    }
    this.room = { code, mode, maxSlots, hostId: this.myId, isHost: true, slots };
    this.netRole = 'HOST';
    this.mySlot = 0;
    this.pingMs = null;
    this._resetMatchNetState();
    this._subscribeRoomRole(code, 'HOST');
    this.renderUI();
    this.game.showToast(en ? `Room ${code} created (${this._modeLabel(mode)})!` : `Đã tạo phòng ${code} (${this._modeLabel(mode)})!`);
    return this.room;
  }

  inviteFriend(friendId, mode = '1v1') {
    const en = getLang() === 'en';
    if (!this.room || !this.room.isHost || this.room.mode !== mode) {
      this.createRoom(mode);
    }
    this._sendToUser(friendId, {
      type: 'MATCH_INVITE',
      roomCode: this.room.code,
      mode: this.room.mode,
      hostId: this.myId
    });
    const f = this.friends.find(x => x.id === friendId);
    this.game.showToast(en ? `Invited ${f ? f.name : friendId} to ${this._modeLabel(mode)}!` : `Đã gửi lời mời ${this._modeLabel(mode)} tới ${f ? f.name : friendId}!`);
    return this.room.code;
  }

  joinRoom(rawCode, hostId = null) {
    const en = getLang() === 'en';
    const code = normalizeRoomCode(rawCode);
    if (!code || !/^RM-[A-Z0-9]{4}$/.test(code)) {
      this.game.showToast(en ? 'Invalid room code! Use RM-XXXX' : 'Mã phòng không hợp lệ! Nhập dạng RM-XXXX');
      return false;
    }
    if (this.room && this.room.code === code) {
      this.game.showToast(en ? `Already in room ${code}` : `Bạn đã ở trong phòng ${code}`);
      return true;
    }
    this._clearJoinTimers();
    this._closeAllRTC();
    this.incomingInvites = this.incomingInvites.filter(iv => iv.roomCode !== code);
    this.renderInvitePopups();
    this._subscribeRoomRole(code, 'GUEST');

      const sendJoin = () => {
      if (this.room && this.room.code === code) return;
      const myCustom = (this.game && typeof this.game.getLocalCustomMeta === 'function')
        ? this.game.getLocalCustomMeta()
        : null;
      this._sendToRoomControl(code, { type: 'ROOM_JOIN', roomCode: code, custom: myCustom });
      if (hostId) this._sendToUser(hostId, { type: 'ROOM_JOIN', roomCode: code, custom: myCustom });
    };
    this._joinRetryTimers.push(setTimeout(sendJoin, 160));
    this._joinRetryTimers.push(setTimeout(sendJoin, 1100));
    this._joinRetryTimers.push(setTimeout(sendJoin, 2400));
    this._joinRetryTimers.push(setTimeout(() => {
      if (!this.room || this.room.code !== code) {
        this._unsubscribeAllRoomTopics();
        this.game.showToast(en
          ? `Room ${code} not found or host is offline!`
          : `Không tìm thấy phòng ${code} (hoặc chủ phòng đã thoát)!`, 3400);
      }
    }, 5500));

    this.renderUI();
    this.game.showToast(en ? `Joining room ${code}...` : `Đang kết nối vào phòng ${code}...`);
    return true;
  }

  leaveRoom() {
    this._clearJoinTimers();
    this._closeAllRTC();
    this.pingMs = null;
    if (!this.room) {
      this._unsubscribeAllRoomTopics();
      return;
    }
    const code = this.room.code;
    if (this.room.isHost) {
      this._sendToRoomControl(code, { type: 'ROOM_CLOSED' });
    } else {
      this._sendToRoomControl(code, { type: 'ROOM_LEAVE' });
      this._sendToUser(this.room.hostId, { type: 'ROOM_LEAVE', roomCode: code });
    }
    this._unsubscribeAllRoomTopics();
    this.room = null;
    this.netRole = null;
    this.mySlot = 0;
    this._resetMatchNetState();
    this._updatePingHUD();
    this.renderUI();
  }

  startNetMatch() {
    if (!this.room || !this.room.isHost) return false;
    this._resetMatchNetState();
    this._lastRtcRetryMs = performance.now();
    if (!this.dedicatedReady) {
      this._getRemoteRoomPeerIds().forEach(rid => {
        if (!this._hasOpenRTC(rid)) this._initiateRTC(rid, false);
      });
    }
    this._sendToRoomControl(this.room.code, { type: 'MATCH_START', room: this.room });
    this.game.startOnlineMatch(this.room, this.mySlot, true);
    this._updatePingHUD();
    setTimeout(() => this._sendPingProbe(), 50);
    setTimeout(() => this._sendPingProbe(), 260);
    return true;
  }

  // ---- REAL-TIME SYNC WITH LOCAL POSITION STATE & RELIABLE SHOT EVENTS ----
  sendGuestInput(mx, mz, shotCmd = null, seqOverride = null, posState = null) {
    if (this.netRole !== 'GUEST' || !this.room) return null;
    const now = performance.now();
    const hasRtc = this._hasOpenRTC(this.room.hostId);
    const minInterval = this._getAdaptiveIntervalMs(hasRtc);
    const isMoving = Math.abs(mx) > 0.01 || Math.abs(mz) > 0.01;
    const wasMoving = Math.abs(this._lastGuestVec.mx) > 0.01 || Math.abs(this._lastGuestVec.mz) > 0.01;
    const stopTransition = wasMoving && !isMoving;
    const startTransition = !wasMoving && isMoving;
    const changed = Math.abs(mx - this._lastGuestVec.mx) > INPUT_CHANGE_EPS || Math.abs(mz - this._lastGuestVec.mz) > INPUT_CHANGE_EPS;
    const posMoved = !!(posState && this._lastGuestVec.x != null && (
      Math.abs(posState.x - this._lastGuestVec.x) > 0.04 ||
      Math.abs(posState.z - this._lastGuestVec.z) > 0.04 ||
      (posState.y != null && Math.abs((posState.y || 0) - (this._lastGuestVec.y || 0)) > 0.05) ||
      (!!posState.jmp !== !!this._lastGuestVec.jmp)
    ));
    const keepAliveDue = (now - this._lastGuestVec.ts) > INPUT_KEEPALIVE_MS;

    if (!shotCmd && !stopTransition && !startTransition) {
      if (!isMoving && !changed && !posMoved && !keepAliveDue) return null;
      if ((now - this.lastSendTime) < minInterval) return null;
    }

    this.lastSendTime = now;
    this._lastGuestVec = {
      mx,
      mz,
      ts: now,
      x: posState ? posState.x : this._lastGuestVec.x,
      y: posState && posState.y != null ? posState.y : (this._lastGuestVec.y || 0),
      z: posState ? posState.z : this._lastGuestVec.z,
      jmp: posState ? !!posState.jmp : !!this._lastGuestVec.jmp
    };
    const seq = seqOverride != null ? seqOverride : this.nextInputSeq();
    const topic = TOPIC_ROOM + this.room.code + '/i';
    const msg = {
      type: 'NET_INPUT',
      fromId: this.myId,
      toId: this.room.hostId,
      slot: this.mySlot,
      seq,
      mx: +mx.toFixed(2),
      mz: +mz.toFixed(2)
    };
    if (posState) {
      msg.x = +posState.x.toFixed(2);
      if (typeof posState.y === 'number') msg.y = +posState.y.toFixed(2);
      msg.z = +posState.z.toFixed(2);
      msg.vx = +posState.vx.toFixed(2);
      msg.vz = +posState.vz.toFixed(2);
      msg.rY = +posState.rotY.toFixed(2);
      if (posState.jmp) msg.jmp = 1;
      if (posState.rid != null) msg.rid = posState.rid;
    }
    if (shotCmd) {
      const enrichedShot = {
        ...shotCmd,
        shotId: shotCmd.shotId || this.nextShotId(),
        hostTime: this.isClockSynced() ? this.getHostTimeNow() : null
      };
      msg.shotCmd = enrichedShot;
      this._sendFast(this.room.hostId, topic, msg);
      this._sendReliable(this.room.hostId, topic, {
        type: 'NET_SHOT',
        fromId: this.myId,
        toId: this.room.hostId,
        slot: this.mySlot,
        seq,
        shotCmd: enrichedShot
      });
      return seq;
    }
    this._sendFast(this.room.hostId, topic, msg);
    return seq;
  }

  sendHostSnapshot(snap, forceNow = false) {
    if (this.netRole !== 'HOST' || !this.room) return;
    const now = performance.now();
    const minInterval = this._getAdaptiveIntervalMs(this._hasOpenRTC());
    if (!forceNow && !snap.ev && (now - this.lastSendTime) < minInterval) return;
    this.lastSendTime = now;
    snap.q = ++this._stateSeqOut;
    snap.t = now;
    const msg = { type: 'NET_STATE', fromId: this.myId, toId: '*', snap };
    this._sendFast('*', TOPIC_ROOM + this.room.code + '/s', msg);
    if (snap.ev && snap.ev.kind !== 'serve') {
      this.sendReliableMatchEvent({
        kind: snap.ev.kind === 'net' ? 'NET_CORD' : 'HIT',
        rid: snap.rid,
        svId: snap.svId,
        lt: snap.lt,
        sp: snap.sp,
        sv: snap.sv,
        vt: snap.vt,
        w: snap.w || null,
        t: snap.t,
        ev: snap.ev,
        sc: snap.sc
      });
    }
  }

  sendReliableMatchEvent(eventData) {
    if (this.netRole !== 'HOST' || !this.room) return;
    const eid = `${this.myId}_e_${++this._eventSeqOut}`;
    const msg = {
      type: 'NET_EVENT',
      eid,
      fromId: this.myId,
      toId: '*',
      eventData
    };
    this._sendReliable('*', TOPIC_ROOM + this.room.code + '/s', msg);
  }

  // ---- INCOMING MESSAGE ROUTER ----
  _recordPeerRTT(peerId, rtt, via) {
    if (!peerId || rtt <= 0 || rtt >= 5000) return;
    // 5-sample windowed min filter eliminates false 300-500ms spikes caused by mobile GPU frame drops!
    let buf = this._peerRttSamples.get(peerId);
    if (!buf) { buf = []; this._peerRttSamples.set(peerId, buf); }
    buf.push(rtt);
    if (buf.length > 5) buf.shift();
    const minSample = Math.min(...buf);
    const prev = this.peerPings.get(peerId);
    const alpha = (prev == null || minSample <= prev) ? 0.45 : 0.20;
    const smooth = prev == null ? minSample : (prev * (1 - alpha) + minSample * alpha);
    this.peerPings.set(peerId, smooth);
    if (this.netRole === 'GUEST' || this.peerPings.size === 1) {
      this.pingMs = smooth;
    } else {
      let maxRtt = 0;
      this.peerPings.forEach(v => { if (v > maxRtt) maxRtt = v; });
      this.pingMs = maxRtt;
    }
    if (via === 'dedicated') this.transportMode = 'DEDICATED';
    else if (via === 'rtc') this.transportMode = 'P2P';
    else if (via === 'bc') this.transportMode = 'LOCAL';
    else if (!this.dedicatedReady && !this._hasOpenRTC()) this.transportMode = 'CLOUD';
    this._updatePingHUD();
    if (this._lobbyOpen && this.room) this._updateSlotPings();
  }

  _updateClockOffset(hostTs, t0, rtt) {
    if (hostTs == null || !Number.isFinite(hostTs)) return;
    const sampleOffset = hostTs - (t0 + rtt * 0.5);
    if (!this._clockSynced) {
      this._clockSynced = true;
      this._bestPingForClock = rtt;
      this.clockOffsetMs = sampleOffset;
      return;
    }
    // Smooth clock offset with EMA so ping jitter never causes frame jumps
    if (rtt <= this._bestPingForClock * 1.25) {
      this._bestPingForClock = Math.min(this._bestPingForClock, rtt);
      this.clockOffsetMs = this.clockOffsetMs * 0.80 + sampleOffset * 0.20;
    } else if (rtt < 250) {
      this.clockOffsetMs = this.clockOffsetMs * 0.92 + sampleOffset * 0.08;
      this._bestPingForClock = this._bestPingForClock * 0.99 + rtt * 0.01;
    }
  }

  _processIncomingShot(slot, shotCmd, fromId) {
    if (!shotCmd || !this.game || !this.game.handleRemoteShotCommand) return;
    if (shotCmd.shotId && this._rememberId(this._seenShotIds, this._seenShotQueue, shotCmd.shotId)) {
      return;
    }
    this.game.handleRemoteShotCommand(slot, shotCmd, fromId);
  }

  _handleMessage(msg, via = 'wss') {
    const en = getLang() === 'en';
    const { type, fromId, fromName } = msg;

    if (type === 'NET_PING') {
      const replyTopic = this.netRole === 'HOST'
        ? (TOPIC_ROOM + (this.room?.code || '') + '/s')
        : (TOPIC_ROOM + (this.room?.code || '') + '/i');
      const pong = {
        type: 'NET_PONG',
        t0: msg.t0,
        fromId: this.myId,
        toId: fromId
      };
      if (this.netRole === 'HOST') pong.hTs = performance.now();
      this._sendFast(fromId, replyTopic, pong);
      return;
    }
    if (type === 'NET_PONG') {
      const rtt = Math.max(1, performance.now() - (msg.t0 || 0));
      if (rtt < 5000) {
        this._recordPeerRTT(fromId, rtt, via);
        if (this.netRole === 'GUEST' && msg.hTs != null) {
          this._updateClockOffset(msg.hTs, msg.t0 || 0, rtt);
        }
      }
      return;
    }
    if (type === 'NET_SHOT' && this.netRole === 'HOST') {
      this._processIncomingShot(msg.slot, msg.shotCmd, fromId);
      return;
    }
    if (type === 'NET_INPUT' && this.netRole === 'HOST') {
      const slot = msg.slot;
      const incomingSeq = typeof msg.seq === 'number' ? msg.seq : 0;
      const lastSeq = this.guestInputSeqs[slot] ?? -1;
      if (!incomingSeq || incomingSeq >= lastSeq) {
        this.guestInputSeqs[slot] = incomingSeq || lastSeq;
        this.guestInputs[slot] = {
          mx: msg.mx,
          mz: msg.mz,
          x: typeof msg.x === 'number' ? msg.x : null,
          y: typeof msg.y === 'number' ? msg.y : 0,
          z: typeof msg.z === 'number' ? msg.z : null,
          vx: typeof msg.vx === 'number' ? msg.vx : 0,
          vz: typeof msg.vz === 'number' ? msg.vz : 0,
          rY: typeof msg.rY === 'number' ? msg.rY : null,
          jmp: !!msg.jmp,
          rid: typeof msg.rid === 'number' ? msg.rid : null,
          seq: incomingSeq,
          ts: performance.now()
        };
      }
      if (msg.shotCmd) {
        this._processIncomingShot(slot, msg.shotCmd, fromId);
      }
      return;
    }
    if (type === 'NET_EVENT' && this.netRole === 'GUEST') {
      if (msg.eid && this._rememberId(this._seenEventIds, this._seenEventQueue, msg.eid)) {
        return;
      }
      if (this.game && this.game.applyReliableNetEvent && msg.eventData) {
        this.game.applyReliableNetEvent(msg.eventData);
      }
      return;
    }
    if (type === 'NET_STATE' && this.netRole === 'GUEST') {
      const q = msg.snap?.q || 0;
      // Drop duplicate and stale out-of-order frames when RTC and WSS overlap
      if (q && q <= this._stateSeqIn && (this._stateSeqIn - q) < 200) return;
      this._stateSeqIn = q;
      this.latestState = msg.snap;
      if (this.game.applyOnlineSnapshot) this.game.applyOnlineSnapshot(msg.snap);
      return;
    }

    // WebRTC direct UDP upgrade signaling
    if (type === 'RTC_OFFER') { this._handleRTCOffer(fromId, msg.sdp); return; }
    if (type === 'RTC_ANSWER') { this._handleRTCAnswer(fromId, msg.sdp); return; }
    if (type === 'RTC_ICE') { this._handleRTCIce(fromId, msg.cand); return; }

    if (type === 'HELLO' || type === 'PRESENCE' || type === 'PING') {
      const f = this.friends.find(x => x.id === fromId);
      if (f) {
        f.online = true;
        f.lastSeen = Date.now();
        f.inRoom = msg.inRoom || null;
        f.inMatch = !!msg.inMatch;
        if (fromName) f.name = fromName;
        this.renderUI();
      }
      if (type === 'PING' || type === 'PRESENCE') {
        this._sendToUser(fromId, { type: 'PONG', ...this._myPresencePayload() });
      }
      return;
    }
    if (type === 'PONG') {
      const f = this.friends.find(x => x.id === fromId);
      if (f) {
        f.online = true;
        f.lastSeen = Date.now();
        f.inRoom = msg.inRoom || null;
        f.inMatch = !!msg.inMatch;
        if (fromName) f.name = fromName;
        this.renderUI();
      }
      return;
    }
    if (type === 'FRIEND_REQ') {
      const out = this.friends.find(x => x.id === fromId);
      if (out) {
        out.status = 'accepted'; out.online = true;
        if (fromName) out.name = fromName;
        this.saveFriends();
        this._sendToUser(fromId, { type: 'FRIEND_ACCEPT' });
        this.game.showToast(en ? `🎉 ${out.name} (${fromId}) is now your friend!` : `🎉 ${out.name} (${fromId}) đã trở thành bạn bè!`);
        return;
      }
      if (!this.incomingReqs.some(r => r.id === fromId)) {
        this.incomingReqs.unshift({ id: fromId, name: fromName || ('VĐV-' + fromId.slice(3)), ts: Date.now() });
        this.saveFriends();
        this.game.showToast(en ? `🔔 ${fromName || fromId} sent you a friend request!` : `🔔 ${fromName || fromId} muốn kết bạn với bạn!`);
      }
      return;
    }
    if (type === 'FRIEND_ACCEPT') {
      let f = this.friends.find(x => x.id === fromId);
      if (!f) {
        f = { id: fromId, name: fromName || ('VĐV-' + fromId.slice(3)), status: 'accepted', online: true, addedAt: Date.now() };
        this.friends.unshift(f);
      } else {
        f.status = 'accepted'; f.online = true;
        if (fromName) f.name = fromName;
      }
      this.saveFriends();
      this.game.showToast(en ? `🎉 ${f.name} (${fromId}) accepted your friend request!` : `🎉 ${f.name} (${fromId}) đã chấp nhận kết bạn!`);
      return;
    }
    if (type === 'FRIEND_REJECT') {
      this.friends = this.friends.filter(x => !(x.id === fromId && x.status === 'pending'));
      this.saveFriends();
      return;
    }
    if (type === 'MATCH_INVITE') {
      this.incomingInvites = this.incomingInvites.filter(i => i.roomCode !== msg.roomCode);
      this.incomingInvites.unshift({ roomCode: msg.roomCode, mode: msg.mode, fromId, fromName: fromName || fromId, ts: Date.now() });
      this.renderUI();
      this.renderInvitePopups();
      if (this.game && this.game.sound && typeof this.game.sound.play === 'function') {
        try { this.game.sound.play('click'); } catch {}
      }
      // Auto-expire popup banner after 25s (invite stays in Friends list if ignored)
      clearTimeout(this._invPopupTimer);
      this._invPopupTimer = setTimeout(() => this.renderInvitePopups(), 25500);
      return;
    }
    if (type === 'ITEM_GIFT') {
      // STRICT: ONLY accept 'racket' or 'shoe' gifts with valid non-starter index!
      const kind = msg.itemKind;
      const idx = Math.floor(Number(msg.itemIdx));
      if ((kind !== 'racket' && kind !== 'shoe') || !Number.isFinite(idx) || idx < 1) return;
      const giftId = String(msg.giftId || `${fromId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      if (this.incomingGifts.some(g => g.giftId === giftId) || this.giftHistory.some(g => g.giftId === giftId)) return;
      const entry = {
        giftId,
        itemKind: kind,
        itemIdx: idx,
        itemName: String(msg.itemName || (kind === 'racket' ? `Racket #${idx}` : `Shoe #${idx}`)).slice(0, 48),
        fromId,
        fromName: fromName || fromId,
        ts: Date.now()
      };
      this.incomingGifts.unshift(entry);
      if (this.incomingGifts.length > 30) this.incomingGifts.length = 30;
      this._saveGifts();
      this.renderUI();
      this.renderInvitePopups();
      if (this.game && this.game.renderFriendsModal && document.getElementById('friends-screen')?.classList.contains('active')) {
        this.game.renderFriendsModal();
      }
      if (this.game && this.game.sound && typeof this.game.sound.play === 'function') {
        try { this.game.sound.play('win'); } catch {}
      }
      clearTimeout(this._invPopupTimer);
      this._invPopupTimer = setTimeout(() => this.renderInvitePopups(), 25500);
      return;
    }
    if (type === 'ROOM_JOIN') {
      if (!this.room || !this.room.isHost || this.room.code !== msg.roomCode) return;
      let assigned = this.room.slots.find(s => s.id === fromId);
      if (!assigned) {
        assigned = this.room.mode === 'coop2v2'
          ? this.room.slots.find(s => s.slot === 1 && !s.id)
          : this.room.slots.find(s => !s.id);
      }
      if (!assigned) {
        this._sendToUser(fromId, { type: 'ROOM_FULL', roomCode: this.room.code });
        return;
      }
      assigned.id = fromId;
      assigned.name = fromName || ('VĐV-' + fromId.slice(3));
      assigned.isAI = false;
      assigned.ready = true;
      if (msg.custom && typeof msg.custom === 'object') assigned.custom = msg.custom;
      this.renderUI();
      this._sendToRoomControl(this.room.code, { type: 'ROOM_SYNC', room: this.room });
      this._sendToUser(fromId, { type: 'ROOM_SYNC', room: this.room });
      // Immediately negotiate direct WebRTC UDP channel with joining guest for 15-45ms gameplay!
      this._initiateRTC(fromId);
      this.game.showToast(en ? `✓ ${assigned.name} joined room ${this.room.code}!` : `✓ ${assigned.name} đã vào phòng ${this.room.code}!`);
      return;
    }
    if (type === 'ROOM_FULL') {
      this._clearJoinTimers();
      this._unsubscribeAllRoomTopics();
      this.game.showToast(en ? `Room ${msg.roomCode} is full!` : `Phòng ${msg.roomCode} đã đầy!`);
      return;
    }
    if (type === 'ROOM_SYNC') {
      this._clearJoinTimers();
      const myEntry = (msg.room && Array.isArray(msg.room.slots)) ? msg.room.slots.find(s => s.id === this.myId) : null;
      if (msg.room && msg.room.hostId !== this.myId && !myEntry) {
        if (this.room && this.room.code === msg.room.code) {
          this._closeAllRTC();
          this._unsubscribeAllRoomTopics();
          this.room = null;
          this.netRole = null;
          this.mySlot = 0;
          this._resetMatchNetState();
          this._updatePingHUD();
          this.renderUI();
        }
        return;
      }
      this.room = { ...msg.room, isHost: msg.room.hostId === this.myId };
      this.mySlot = myEntry ? myEntry.slot : 0;
      this.netRole = this.room.isHost ? 'HOST' : 'GUEST';
      this._subscribeRoomRole(this.room.code, this.netRole);
      this.renderUI();
      return;
    }
    if (type === 'ROOM_LEAVE') {
      if (!this.room || !this.room.isHost) return;
      const sl = this.room.slots.find(s => s.id === fromId);
      if (sl) {
        const leftSlot = sl.slot;
        sl.id = null; sl.isAI = true;
        sl.name = en ? 'Left room (AI fill)' : 'Đã rời phòng (AI thay)';
        sl.ready = false;
        delete this.guestInputs[leftSlot];
        delete this.guestInputSeqs[leftSlot];
        this.peerPings.delete(fromId);
        const prevRtc = this.rtcPeers.get(fromId);
        if (prevRtc) {
          try { if (prevRtc.stateDc) prevRtc.stateDc.close(); } catch {}
          try { if (prevRtc.eventDc) prevRtc.eventDc.close(); } catch {}
          try { if (prevRtc.pc) prevRtc.pc.close(); } catch {}
          this.rtcPeers.delete(fromId);
        }
        this._sendToRoomControl(this.room.code, { type: 'ROOM_SYNC', room: this.room });
        this.renderUI();
      }
      return;
    }
    if (type === 'ROOM_KICK') {
      if (msg.targetId === this.myId && this.room && (!msg.roomCode || this.room.code === msg.roomCode)) {
        this._closeAllRTC();
        this._unsubscribeAllRoomTopics();
        this.room = null;
        this.netRole = null;
        this.mySlot = 0;
        this._resetMatchNetState();
        this._updatePingHUD();
        this.renderUI();
        this.game.showToast(en ? 'You were kicked from the room by the host.' : 'Bạn đã bị chủ phòng mời (kick) ra khỏi phòng!', 3600);
      }
      return;
    }
    if (type === 'ROOM_CLOSED') {
      if (this.room && this.room.code === msg.roomCode) {
        this._closeAllRTC();
        this._unsubscribeAllRoomTopics();
        this.room = null; this.netRole = null;
        this.renderUI();
        this.game.showToast(en ? 'Host closed the room.' : 'Chủ phòng đã đóng phòng.');
      }
      return;
    }
    if (type === 'MATCH_START') {
      if (this.room && this.room.isHost) return;
      this._clearJoinTimers();
      this._resetMatchNetState();
      this.room = { ...msg.room, isHost: false };
      const myEntry = this.room.slots.find(s => s.id === this.myId);
      this.mySlot = myEntry ? myEntry.slot : 2;
      this.netRole = 'GUEST';
      this._subscribeRoomRole(this.room.code, 'GUEST');
      this.game.startOnlineMatch(this.room, this.mySlot, false);
      this._updatePingHUD();
      setTimeout(() => this._sendPingProbe(), 50);
      setTimeout(() => this._sendPingProbe(), 260);
      return;
    }
  }

  _modeLabel(mode) {
    const en = getLang() === 'en';
    if (mode === 'coop2v2') return en ? 'CO-OP 2v2 (Same Team vs AI)' : 'CO-OP 2v2 (Cùng đội vs AI)';
    if (mode === 'pvp2v2') return en ? 'DOUBLES 2v2 (4 Players)' : 'ĐÁNH ĐÔI 2v2 (4 Người)';
    return en ? '1v1 PvP MATCH' : 'ĐẤU 1v1 PvP';
  }

  updateNetBadge() {
    const en = getLang() === 'en';
    const netEl = document.getElementById('mp-net-status');
    if (!netEl) return;
    if (this.dedicatedReady) {
      const dr = this.dedicatedClient && this.dedicatedClient.rttMs != null ? ` • ${Math.round(this.dedicatedClient.rttMs)} ms` : '';
      netEl.textContent = `🟢 Dedicated Tick-Based${dr}`;
    } else if (this._hasOpenRTC()) {
      const pr = this.pingMs != null ? ` • ${Math.round(this.pingMs)} ms` : '';
      netEl.textContent = `🟢 Direct P2P UDP${pr}`;
    } else if (this.cloudReady) {
      const cr = this.relay && this.relay.getBestRtt();
      netEl.textContent = cr != null
        ? `🟢 Cloud Relay • ${cr} ms`
        : '🟢 Cloud Online (4G / Wi-Fi / PC)';
    } else {
      netEl.textContent = en ? '🟡 Connecting Server...' : '🟡 Đang kết nối Server...';
    }
  }

  _updateSlotPings() {
    if (!this.room || !this.room.slots) return;
    this.room.slots.forEach(s => {
      if (!s || !s.id || s.id === this.myId) return;
      const el = document.querySelector(`[data-slot-ping="${s.id}"]`);
      if (el && this.peerPings.has(s.id)) {
        el.textContent = `${Math.round(this.peerPings.get(s.id))}ms`;
        el.style.display = 'inline-block';
      }
    });
  }

  _saveGifts() {
    this._saveJson('ingifts_v1', this.incomingGifts);
    this._saveJson('gifthist_v1', this.giftHistory.slice(0, 25));
  }

  sendItemGift(friendId, itemKind, itemIdx, itemName = '') {
    // STRICT: ONLY allow gifting rackets or shoes (never coins/stats/crates!)
    if (itemKind !== 'racket' && itemKind !== 'shoe') {
      return { ok: false, error: 'ONLY_RACKET_OR_SHOE' };
    }
    const idx = Math.floor(Number(itemIdx));
    if (!Number.isFinite(idx) || idx < 1) {
      return { ok: false, error: 'INVALID_ITEM' };
    }
    const f = this.friends.find(x => x.id === friendId && x.status === 'accepted');
    if (!f) return { ok: false, error: 'NOT_FRIEND' };
    const giftId = `${this.myId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this._sendToUser(friendId, {
      type: 'ITEM_GIFT',
      giftId,
      itemKind,
      itemIdx: idx,
      itemName: String(itemName || '').slice(0, 48)
    });
    this.giftHistory.unshift({
      giftId, dir: 'sent', itemKind, itemIdx: idx,
      itemName: String(itemName || '').slice(0, 48),
      peerId: friendId, peerName: f.name || friendId, ts: Date.now()
    });
    if (this.giftHistory.length > 25) this.giftHistory.length = 25;
    this._saveGifts();
    this.renderUI();
    return { ok: true, giftId };
  }

  claimGift(giftId) {
    const idx = this.incomingGifts.findIndex(g => g.giftId === giftId);
    if (idx < 0) return null;
    const g = this.incomingGifts.splice(idx, 1)[0];
    if (g.itemKind !== 'racket' && g.itemKind !== 'shoe') {
      this._saveGifts();
      return null;
    }
    this.giftHistory.unshift({
      giftId: g.giftId, dir: 'received', itemKind: g.itemKind, itemIdx: g.itemIdx,
      itemName: g.itemName, peerId: g.fromId, peerName: g.fromName, ts: Date.now()
    });
    if (this.giftHistory.length > 25) this.giftHistory.length = 25;
    this._saveGifts();
    this.renderUI();
    this.renderInvitePopups();
    return g;
  }

  declineGift(giftId) {
    this.incomingGifts = this.incomingGifts.filter(g => g.giftId !== giftId);
    this._saveGifts();
    this.renderUI();
    this.renderInvitePopups();
  }

  dismissInvite(roomCode) {
    this.incomingInvites = this.incomingInvites.filter(iv => iv.roomCode !== roomCode);
    this.renderUI();
    this.renderInvitePopups();
  }

  renderInvitePopups() {
    const wrap = document.getElementById('mp-invite-popup');
    if (!wrap) return;
    const en = getLang() === 'en';
    const now = Date.now();
    const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const activeInv = this.incomingInvites.filter(iv => (now - (iv.ts || 0)) < 25000).slice(0, 2);
    const activeGift = this.incomingGifts.filter(g => (now - (g.ts || 0)) < 25000).slice(0, 2);
    const invHtml = activeInv.map(iv => `
      <div class="mp-inv-card">
        <div class="mp-inv-icon">🏸</div>
        <div class="mp-inv-body">
          <div class="mp-inv-title">${esc(iv.fromName || iv.fromId)}</div>
          <div class="mp-inv-sub">${en ? 'Invited you •' : 'Mời chơi'} ${esc(this._modeLabel(iv.mode))} • <b>${esc(iv.roomCode)}</b></div>
        </div>
        <div class="mp-inv-actions">
          <button type="button" class="mp-inv-join" data-join-invite="${esc(iv.roomCode)}" data-host="${esc(iv.fromId)}">${en ? 'JOIN' : 'VÀO'}</button>
          <button type="button" class="mp-inv-close" data-dismiss-invite="${esc(iv.roomCode)}" aria-label="Close">✕</button>
        </div>
      </div>
    `).join('');
    const giftHtml = activeGift.map(g => `
      <div class="mp-inv-card is-gift">
        <div class="mp-inv-icon">🎁</div>
        <div class="mp-inv-body">
          <div class="mp-inv-title">${esc(g.fromName || g.fromId)}</div>
          <div class="mp-inv-sub">${en ? 'Gifted' : 'Tặng bạn'} <b>${esc(g.itemName)}</b></div>
        </div>
        <div class="mp-inv-actions">
          <button type="button" class="mp-inv-join" data-claim-gift="${esc(g.giftId)}">${en ? 'CLAIM' : 'NHẬN'}</button>
          <button type="button" class="mp-inv-close" data-dismiss-gift="${esc(g.giftId)}" aria-label="Close">✕</button>
        </div>
      </div>
    `).join('');
    const html = giftHtml + invHtml;
    if (wrap._lastHtml !== html) {
      wrap.innerHTML = html;
      wrap._lastHtml = html;
    }
  }

  renderUI() {
    this.renderInvitePopups();
    const en = getLang() === 'en';
    const idEl = document.getElementById('my-friend-id');
    if (idEl) idEl.textContent = this.myId;
    const nameInp = document.getElementById('my-nickname-input');
    if (nameInp && document.activeElement !== nameInp) nameInp.value = this.myName;
    const srvInp = document.getElementById('input-server-url');
    if (srvInp && document.activeElement !== srvInp) srvInp.value = this.dedicatedUrl || '';
    this.updateNetBadge();

    const totalNotif = this.incomingReqs.length + this.incomingInvites.length;
    const totalFriendsNotif = totalNotif + this.incomingGifts.length;
    const badge = document.getElementById('menu-friend-badge');
    if (badge) {
      badge.textContent = totalNotif > 0 ? `${totalNotif}` : '';
      badge.style.display = totalNotif > 0 ? 'inline-flex' : 'none';
    }
    const fBadge = document.getElementById('menu-friends-only-badge');
    if (fBadge) {
      fBadge.textContent = totalFriendsNotif > 0 ? `${totalFriendsNotif}` : '';
      fBadge.style.display = totalFriendsNotif > 0 ? 'inline-flex' : 'none';
    }
    const reqCnt = document.getElementById('fr-req-cnt');
    if (reqCnt) {
      reqCnt.textContent = `${totalNotif}`;
      reqCnt.style.display = totalNotif > 0 ? 'inline-flex' : 'none';
    }
    const giftCnt = document.getElementById('fr-gift-cnt');
    if (giftCnt) {
      giftCnt.textContent = `${this.incomingGifts.length}`;
      giftCnt.style.display = this.incomingGifts.length > 0 ? 'inline-flex' : 'none';
    }

    const onlineCount = this.friends.filter(f => f.status === 'accepted' && f.online).length;
    const acceptedCount = this.friends.filter(f => f.status === 'accepted').length;
    const listTitle = document.getElementById('friends-list-title');
    if (listTitle) {
      listTitle.textContent = en
        ? `FRIENDS LIST (${onlineCount}/${acceptedCount} online)`
        : `DANH SÁCH BẠN BÈ (${onlineCount}/${acceptedCount} trực tuyến)`;
    }

    const reqWrap = document.getElementById('friend-requests-list');
    if (reqWrap) {
      let html = '';
      this.incomingInvites.forEach(iv => {
        html += `<div class="friend-row invite-row">
          <div class="fr-info">
            <div class="fr-name">🏸 ${en ? 'Invite' : 'Mời'} ${this._modeLabel(iv.mode)}</div>
            <div class="fr-id">${en ? 'From' : 'Từ'} ${iv.fromName} (${iv.fromId}) • ${en ? 'Room' : 'Phòng'} <b>${iv.roomCode}</b></div>
          </div>
          <div class="fr-actions">
            <button class="btn-mini green" data-join-invite="${iv.roomCode}" data-host="${iv.fromId}">${t('btnJoinNow')}</button>
          </div>
        </div>`;
      });
      this.incomingReqs.forEach(r => {
        html += `<div class="friend-row req-row">
          <div class="fr-info">
            <div class="fr-name">🔔 ${r.name}</div>
            <div class="fr-id">${en ? 'Code' : 'Mã'}: <b>${r.id}</b> ${en ? 'wants to add you' : 'muốn kết bạn'}</div>
          </div>
          <div class="fr-actions">
            <button class="btn-mini green" data-accept-req="${r.id}">${t('btnAccept')}</button>
            <button class="btn-mini red" data-reject-req="${r.id}">✕</button>
          </div>
        </div>`;
      });
      if (reqWrap._lastHtml !== html) {
        reqWrap.innerHTML = html;
        reqWrap._lastHtml = html;
      }
      reqWrap.style.display = html ? 'flex' : 'none';
    }

    const listEl = document.getElementById('friends-list');
    if (listEl) {
      let nextFriendsHtml = '';
      if (this.friends.length === 0) {
        nextFriendsHtml = `<div class="empty-friends">${t('emptyFriends')}</div>`;
      } else {
        const sorted = [...this.friends].sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0));
        nextFriendsHtml = sorted.map(f => {
          let stTxt;
          if (f.status === 'pending') stTxt = t('statusPending');
          else if (!f.online) stTxt = t('statusOffline');
          else if (f.inMatch) stTxt = t('statusInMatch');
          else if (f.inRoom) stTxt = `${t('statusInRoom')} <b>${f.inRoom}</b>`;
          else stTxt = t('statusOnline');

          const joinRoomBtn = (f.status === 'accepted' && f.online && f.inRoom && !f.inMatch && (!this.room || this.room.code !== f.inRoom))
            ? `<button class="btn-mini amber" data-join-invite="${f.inRoom}" data-host="${f.id}">${en ? 'JOIN' : 'VÀO'}</button>`
            : '';
          const inviteBtns = f.status === 'accepted'
            ? `${joinRoomBtn}<button class="btn-mini cyan" data-inv-pvp="${f.id}">⚔ 1v1</button>
               <button class="btn-mini green" data-inv-coop="${f.id}">🤝 2v2</button>`
            : `<button class="btn-mini amber" data-resend-req="${f.id}">${t('btnResend')}</button>`;
          return `<div class="friend-row">
            <div class="fr-info">
              <div class="fr-name">${f.name} <span class="fr-code">${f.id}</span></div>
              <div class="fr-id">${stTxt}</div>
            </div>
            <div class="fr-actions">
              ${inviteBtns}
              <button class="btn-mini dark" data-del-friend="${f.id}" title="Remove">✕</button>
            </div>
          </div>`;
        }).join('');
      }
      if (listEl._lastHtml !== nextFriendsHtml) {
        listEl.innerHTML = nextFriendsHtml;
        listEl._lastHtml = nextFriendsHtml;
      }
    }

    const roomPanel = document.getElementById('active-room-panel');
    const roomCreate = document.getElementById('room-create-panel');
    if (roomPanel && roomCreate) {
      if (!this.room) {
        roomPanel.style.display = 'none';
        roomCreate.style.display = 'flex';
      } else {
        roomPanel.style.display = 'flex';
        roomCreate.style.display = 'none';
        const codeEl = document.getElementById('room-code-display');
        if (codeEl) codeEl.textContent = `${this.room.code} • ${this._modeLabel(this.room.mode)}`;
        const slotsEl = document.getElementById('room-slots-view');
        if (slotsEl) {
          const nextSlotsHtml = this.room.slots.map(s => {
            const teamTag = s.team < 0 ? t('teamYours') : t('teamOpp');
            const isMe = s.id === this.myId;
            const isHumanOther = !!(s.id && !s.isAI && !isMe);
            const cls = s.id ? (isMe ? 'slot-card me' : 'slot-card joined') : 'slot-card ai';
            const peerRtt = isHumanOther && this.peerPings.has(s.id) ? `${Math.round(this.peerPings.get(s.id))}ms` : '';
            const fr = isHumanOther ? this.friends.find(x => x.id === s.id) : null;
            let actionBtns = '';
            if (isHumanOther) {
              const addBtn = !fr
                ? `<button class="btn-mini green" data-room-add-friend="${s.id}" data-friend-name="${s.name}">${t('btnAddInRoom')}</button>`
                : (fr.status === 'pending' ? `<span class="sl-id">⏳</span>` : `<span class="sl-id">✓</span>`);
              const kickBtn = this.room.isHost
                ? `<button class="btn-mini red" data-kick-slot="${s.id}">${t('btnKick')}</button>`
                : '';
              actionBtns = `<div class="sl-actions">${addBtn}${kickBtn}</div>`;
            }
            return `<div class="${cls}">
              <div class="sl-top">
                <span class="sl-team">${teamTag}</span>
                ${isHumanOther ? `<span class="sl-ping" data-slot-ping="${s.id}" style="display:${peerRtt ? 'inline-block' : 'none'}">${peerRtt}</span>` : ''}
              </div>
              <span class="sl-name">${s.name}${s.id === this.room.hostId ? ' 👑' : ''}</span>
              ${isHumanOther ? `<span class="sl-id">${s.id}</span>` : ''}
              ${actionBtns}
            </div>`;
          }).join('');
          if (slotsEl._lastHtml !== nextSlotsHtml) {
            slotsEl.innerHTML = nextSlotsHtml;
            slotsEl._lastHtml = nextSlotsHtml;
          } else {
            this._updateSlotPings();
          }
        }
        const startBtn = document.getElementById('btn-room-start');
        if (startBtn) {
          startBtn.style.display = this.room.isHost ? 'inline-flex' : 'none';
        }
      }
    }
  }
}
