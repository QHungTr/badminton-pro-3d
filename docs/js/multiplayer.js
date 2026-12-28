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

import { t, getLang } from './i18n.js?v=66';

const TOPIC_USER = 'bp3d/v4/u/';
const TOPIC_ROOM = 'bp3d/v4/r/';
const STATE_CHANNEL_LABEL = 'state';
const EVENT_CHANNEL_LABEL = 'events';
const LEGACY_STATE_CHANNEL_LABEL = 'bp3d_udp';
const RTC_STATE_INTERVAL_MS = 28;
const RTC_HIGH_PING_INTERVAL_MS = 40;
const WSS_STATE_INTERVAL_MS = 50;
const WSS_HIGH_PING_INTERVAL_MS = 66;
const RTC_INPUT_INTERVAL_MS = 28;
const WSS_INPUT_INTERVAL_MS = 50;
const INPUT_KEEPALIVE_MS = 140;
const INPUT_CHANGE_EPS = 0.03;
const PING_PROBE_INTERVAL_MS = 1000;
const RTC_MAX_STATE_BUFFER = 8192;
const WSS_MAX_NONCRIT_BUFFER = 2048;
const WSS_MAX_PUB_BUFFER = 4096;
const WSS_MAX_CRIT_BUFFER = 65536;
const MAX_SEEN_SHOT_IDS = 128;
const WSS_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt'
];
const RTC_ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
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
const RTC_CONFIG = { iceServers: RTC_ICE, iceCandidatePoolSize: 4 };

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
      ws: null,
      connected: false,
      pingTimer: null,
      reconnTimer: null
    }));
    this.conns.forEach(c => this._connectOne(c));
  }

  get connected() {
    return this.conns.some(c => c.connected);
  }

  get brokerIdx() {
    const pref = this.conns[this.preferredBrokerIdx];
    if (pref && pref.connected) return pref.idx;
    const any = this.conns.find(c => c.connected);
    return any ? any.idx : 0;
  }

  _updateGlobalStatus() {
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
        const cid = 'bp3d_' + conn.idx + '_' + Math.random().toString(16).slice(2, 9) + '_' + (Date.now() % 9999);
        const vh = new Uint8Array([0, 4, 77, 81, 84, 84, 4, 2, 0, 50]);
        const pl = encodeStr(cid);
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
            this._updateGlobalStatus();
          } else if (type === 3) {
            const qos = (hdr >> 1) & 0x03;
            const tLen = (buf[pos] << 8) | buf[pos + 1];
            const topic = _dec.decode(buf.subarray(pos + 2, pos + 2 + tLen));
            let pStart = pos + 2 + tLen;
            if (qos > 0) pStart += 2;
            const raw = _dec.decode(buf.subarray(pStart, end));
            try {
              const parsed = JSON.parse(raw);
              if (parsed && parsed.fromId) this.preferredBrokerIdx = conn.idx;
              this.onMessage(topic, parsed, conn.idx);
            } catch {}
          }
          pos = end;
        }
      };

      ws.onclose = () => {
        clearTimeout(connTimeout);
        if (conn.pingTimer) { clearInterval(conn.pingTimer); conn.pingTimer = null; }
        if (conn.connected) {
          conn.connected = false;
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
    this._eventSeqOut = 0;
    this._activeRoomTopics = [];
    this._joinRetryTimers = [];
    this._seenMsgIds = new Set();
    this._msgSeq = 0;

    // Live Ping monitor, per-peer RTT, clock sync & dual WebRTC DataChannels
    this.pingMs = null;
    this.peerPings = new Map();
    this.clockOffsetMs = 0;
    this._bestPingForClock = Infinity;
    this._clockSynced = false;
    this.transportMode = 'CLOUD';
    this.rtcPeers = new Map();
    this.cloudReady = false;
    this.peerReady = false;
    this.bc = null;
    this.relay = null;

    this._initBroadcastChannel();
    this._initCloudRelay();

    this._lastRtcRetryMs = 0;

    // Periodic ping probe + stuck-CLOUD P2P upgrade retry during live online match
    setInterval(() => {
      if (this.room && this.game && this.game.isOnlineMatch) {
        this._sendPingProbe();
        if (this.room.isHost) {
          const now = performance.now();
          if (now - this._lastRtcRetryMs >= 5000) {
            this._lastRtcRetryMs = now;
            this._getRemoteRoomPeerIds().forEach(rid => {
              if (this._hasOpenRTC(rid)) return;
              const entry = this.rtcPeers.get(rid);
              const st = entry && entry.pc ? (entry.pc.connectionState || entry.pc.iceConnectionState) : null;
              if (!entry || !entry.pc || st === 'failed' || st === 'closed' || (now - (entry.createdAt || 0) > 9000)) {
                this._initiateRTC(rid, true);
              }
            });
          }
        }
      }
    }, PING_PROBE_INTERVAL_MS);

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
      (isUp) => {
        this.cloudReady = isUp;
        this.peerReady = isUp;
        this.renderUI();
        if (isUp) {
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

  _getAdaptiveIntervalMs(hasRtc) {
    const rtt = this.pingMs != null ? this.pingMs : 60;
    if (hasRtc) {
      if (rtt > 180) return WSS_STATE_INTERVAL_MS;
      if (rtt > 95) return RTC_HIGH_PING_INTERVAL_MS;
      return RTC_STATE_INTERVAL_MS;
    }
    return rtt >= 160 ? WSS_HIGH_PING_INTERVAL_MS : WSS_STATE_INTERVAL_MS;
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
    const rtcRes = this._sendOnChannelSet(targetId, msg, 'eventDc');
    if (rtcRes.allCovered) return;
    if (this.relay && topic) {
      this.relay.publish(topic, msg, true);
    }
  }

  _subscribeRoomRole(roomCode, role) {
    this._unsubscribeAllRoomTopics();
    if (!roomCode || !this.relay) return;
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
    if (this.relay && targetId && targetId !== '*') {
      this.relay.publish(TOPIC_USER + targetId, msg, true);
    }
  }

  _sendToRoomControl(roomCode, payload) {
    const msg = { ...payload, roomCode, mid: this._nextMsgId(), fromId: this.myId, fromName: this.myName, toId: '*', ts: Date.now() };
    if (this.bc) { try { this.bc.postMessage(msg); } catch {} }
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
    const tag = this.transportMode === 'P2P' ? 'P2P' : (this.transportMode === 'LOCAL' ? 'LAN' : 'CLOUD');
    el.textContent = `PING: ${ms} ms • ${tag}`;
    el.className = 'util-btn ping-pill ' + (ms < 85 ? 'ping-good' : (ms < 170 ? 'ping-mid' : 'ping-bad'));
  }

  broadcastPresence() {
    this._sendToUser('*', { type: 'PRESENCE' });
    this.pingAllFriends();
  }

  pingAllFriends() {
    this.friends.forEach(f => this._sendToUser(f.id, { type: 'PING' }));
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
    this._getRemoteRoomPeerIds().forEach(rid => {
      if (!this._hasOpenRTC(rid)) this._initiateRTC(rid, true);
    });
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
    const posMoved = !!(posState && this._lastGuestVec.x != null && (Math.abs(posState.x - this._lastGuestVec.x) > 0.04 || Math.abs(posState.z - this._lastGuestVec.z) > 0.04));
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
      z: posState ? posState.z : this._lastGuestVec.z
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
      msg.z = +posState.z.toFixed(2);
      msg.vx = +posState.vx.toFixed(2);
      msg.vz = +posState.vz.toFixed(2);
      msg.rY = +posState.rotY.toFixed(2);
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
      this.sendReliableMatchEvent({ kind: 'HIT', rid: snap.rid, svId: snap.svId, sp: snap.sp, sv: snap.sv, vt: snap.vt, ev: snap.ev, sc: snap.sc });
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
    const prev = this.peerPings.get(peerId);
    const smooth = prev == null ? rtt : (prev * 0.65 + rtt * 0.35);
    this.peerPings.set(peerId, smooth);
    if (this.netRole === 'GUEST' || this.peerPings.size === 1) {
      this.pingMs = this.pingMs == null ? rtt : (this.pingMs * 0.65 + rtt * 0.35);
    } else {
      let maxRtt = 0;
      this.peerPings.forEach(v => { if (v > maxRtt) maxRtt = v; });
      this.pingMs = maxRtt;
    }
    if (via === 'rtc') this.transportMode = 'P2P';
    else if (via === 'bc') this.transportMode = 'LOCAL';
    else if (!this._hasOpenRTC()) this.transportMode = 'CLOUD';
    this._updatePingHUD();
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
          z: typeof msg.z === 'number' ? msg.z : null,
          vx: typeof msg.vx === 'number' ? msg.vx : 0,
          vz: typeof msg.vz === 'number' ? msg.vz : 0,
          rY: typeof msg.rY === 'number' ? msg.rY : null,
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
        if (fromName) f.name = fromName;
        this.renderUI();
      }
      if (type === 'PING' || type === 'PRESENCE') this._sendToUser(fromId, { type: 'PONG' });
      return;
    }
    if (type === 'PONG') {
      const f = this.friends.find(x => x.id === fromId);
      if (f) { f.online = true; if (fromName) f.name = fromName; this.renderUI(); }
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
      this.game.showToast(en
        ? `🏸 ${fromName || fromId} invited you to ${this._modeLabel(msg.mode)} (${msg.roomCode})!`
        : `🏸 ${fromName || fromId} mời bạn chơi ${this._modeLabel(msg.mode)} (${msg.roomCode})!`);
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
      this.room = { ...msg.room, isHost: msg.room.hostId === this.myId };
      const myEntry = this.room.slots.find(s => s.id === this.myId);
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

  renderUI() {
    const en = getLang() === 'en';
    const idEl = document.getElementById('my-friend-id');
    if (idEl) idEl.textContent = this.myId;
    const nameInp = document.getElementById('my-nickname-input');
    if (nameInp && document.activeElement !== nameInp) nameInp.value = this.myName;
    const netEl = document.getElementById('mp-net-status');
    if (netEl) {
      netEl.textContent = this.cloudReady
        ? (this._hasOpenRTC() ? '🟢 Direct P2P UDP (Low Ping)' : '🟢 Cloud Online (4G / Wi-Fi / PC)')
        : (en ? '🟡 Connecting Cloud Relay...' : '🟡 Đang kết nối Cloud...');
    }

    const totalNotif = this.incomingReqs.length + this.incomingInvites.length;
    const badge = document.getElementById('menu-friend-badge');
    if (badge) {
      badge.textContent = totalNotif > 0 ? `${totalNotif}` : '';
      badge.style.display = totalNotif > 0 ? 'inline-flex' : 'none';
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
      reqWrap.innerHTML = html;
      reqWrap.style.display = html ? 'flex' : 'none';
    }

    const listEl = document.getElementById('friends-list');
    if (listEl) {
      if (this.friends.length === 0) {
        listEl.innerHTML = `<div class="empty-friends">${t('emptyFriends')}</div>`;
      } else {
        listEl.innerHTML = this.friends.map(f => {
          const stTxt = f.status === 'pending'
            ? t('statusPending')
            : (f.online ? t('statusOnline') : t('statusOffline'));
          const inviteBtns = f.status === 'accepted'
            ? `<button class="btn-mini cyan" data-inv-pvp="${f.id}">⚔ 1v1</button>
               <button class="btn-mini green" data-inv-coop="${f.id}">🤝 Co-op 2v2</button>`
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
          slotsEl.innerHTML = this.room.slots.map(s => {
            const teamTag = s.team < 0 ? t('teamYours') : t('teamOpp');
            const cls = s.id ? (s.id === this.myId ? 'slot-card me' : 'slot-card joined') : 'slot-card ai';
            return `<div class="${cls}">
              <span class="sl-team">${teamTag}</span>
              <span class="sl-name">${s.name}${s.id === this.room.hostId ? ' 👑' : ''}</span>
            </div>`;
          }).join('');
        }
        const startBtn = document.getElementById('btn-room-start');
        if (startBtn) {
          startBtn.style.display = this.room.isHost ? 'inline-flex' : 'none';
        }
      }
    }
  }
}
