// ============================================================================
// BADMINTON PRO 3D — LOW-LATENCY MULTIPLAYER, CO-OP & ADD-FRIEND ENGINE (v42)
// Triple-Layer Zero-Bloat Transport:
//   1. BroadcastChannel (0ms same-browser cross-tab fast-path)
//   2. Direct Native WebRTC UDP DataChannel (ordered:false, maxRetransmits:0 -> 15-45ms!)
//      signaled automatically over the Cloud WSS room channel (zero PeerJS CDN!).
//   3. Separated-Topic Cloud WSS MQTT 3.1.1 Relay (zero echo-flooding / zero TCP bloat):
//      - bp3d/v4/r/{CODE}   : Lobby control (JOIN/SYNC/START/RTC signaling)
//      - bp3d/v4/r/{CODE}/s : Host -> Guest state ONLY (Host never echoes to self!)
//      - bp3d/v4/r/{CODE}/i : Guest -> Host input ONLY (Guest never echoes to self!)
//   + Live Real-Time RTT Ping Monitor (PING: XX ms)
// ============================================================================

import { t, getLang } from './i18n.js?v=42';

const TOPIC_USER = 'bp3d/v4/u/';
const TOPIC_ROOM = 'bp3d/v4/r/';
const WSS_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt'
];
const RTC_ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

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
    this.ws = null;
    this.connected = false;
    this.brokerIdx = 0;
    this.subs = new Set();
    this.outQueue = [];
    this.pktId = 1;
    this.pingTimer = null;
    this.reconnTimer = null;
    this.destroyed = false;
    this._connect();
  }

  _connect() {
    if (this.destroyed || typeof WebSocket === 'undefined') return;
    if (this.ws) { try { this.ws.close(); } catch {} this.ws = null; }
    const url = WSS_BROKERS[this.brokerIdx % WSS_BROKERS.length];
    let settled = false;
    try {
      const ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      const connTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch {}
          this._scheduleReconnect(true);
        }
      }, 6500);

      ws.onopen = () => {
        const cid = 'bp3d_' + Math.random().toString(16).slice(2, 10) + '_' + (Date.now() % 9999);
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
            this.connected = true;
            this.onStatus(true);
            this.subs.forEach(tp => this._sendSub(tp));
            while (this.outQueue.length > 0) {
              const q = this.outQueue.shift();
              this._sendPub(q.topic, q.payload);
            }
            if (this.pingTimer) clearInterval(this.pingTimer);
            this.pingTimer = setInterval(() => {
              if (this.ws && this.ws.readyState === 1) {
                try { this.ws.send(new Uint8Array([0xc0, 0x00])); } catch {}
              }
            }, 25000);
          } else if (type === 3) {
            const qos = (hdr >> 1) & 0x03;
            const tLen = (buf[pos] << 8) | buf[pos + 1];
            const topic = _dec.decode(buf.subarray(pos + 2, pos + 2 + tLen));
            let pStart = pos + 2 + tLen;
            if (qos > 0) pStart += 2;
            const raw = _dec.decode(buf.subarray(pStart, end));
            try {
              this.onMessage(topic, JSON.parse(raw));
            } catch {}
          }
          pos = end;
        }
      };

      ws.onclose = () => {
        clearTimeout(connTimeout);
        if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
        if (this.connected) {
          this.connected = false;
          this.onStatus(false);
        }
        this._scheduleReconnect(!settled);
        settled = true;
      };

      ws.onerror = () => {};
    } catch {
      this._scheduleReconnect(true);
    }
  }

  _scheduleReconnect(switchBroker) {
    if (this.destroyed || this.reconnTimer) return;
    if (switchBroker) this.brokerIdx = (this.brokerIdx + 1) % WSS_BROKERS.length;
    this.reconnTimer = setTimeout(() => {
      this.reconnTimer = null;
      this._connect();
    }, 2400);
  }

  _sendSub(topic) {
    if (!this.ws || this.ws.readyState !== 1) return;
    const pid = (this.pktId = (this.pktId % 65530) + 1);
    const body = concatBytes(new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]), encodeStr(topic), new Uint8Array([0]));
    const pkt = concatBytes(new Uint8Array([0x82, ...encodeRemLen(body.length)]), body);
    try { this.ws.send(pkt); } catch {}
  }

  _sendUnsub(topic) {
    if (!this.ws || this.ws.readyState !== 1) return;
    const pid = (this.pktId = (this.pktId % 65530) + 1);
    const body = concatBytes(new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]), encodeStr(topic));
    const pkt = concatBytes(new Uint8Array([0xa2, ...encodeRemLen(body.length)]), body);
    try { this.ws.send(pkt); } catch {}
  }

  _sendPub(topic, payloadStr) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    // Drop non-critical frames if WebSocket send buffer backs up (> 4KB) -> ZERO 1000ms TCP bufferbloat!
    if (this.ws.bufferedAmount > 4096) return false;
    const tBytes = encodeStr(topic);
    const pBytes = _enc.encode(payloadStr);
    const body = concatBytes(tBytes, pBytes);
    const pkt = concatBytes(new Uint8Array([0x30, ...encodeRemLen(body.length)]), body);
    try { this.ws.send(pkt); return true; } catch { return false; }
  }

  subscribe(topic) {
    if (this.subs.has(topic)) return;
    this.subs.add(topic);
    if (this.connected) this._sendSub(topic);
  }

  unsubscribe(topic) {
    if (!this.subs.has(topic)) return;
    this.subs.delete(topic);
    if (this.connected) this._sendUnsub(topic);
  }

  publish(topic, obj, critical = true) {
    const payload = JSON.stringify(obj);
    if (this.connected) {
      if (!critical && this.ws && this.ws.bufferedAmount > 2048) return false;
      return this._sendPub(topic, payload);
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
    this.latestState = null;
    this.lastSendTime = 0;
    this._lastGuestVec = { mx: 0, mz: 0, ts: 0 };
    this._stateSeqOut = 0;
    this._stateSeqIn = -1;
    this._activeRoomTopics = [];
    this._joinRetryTimers = [];
    this._seenMsgIds = new Set();
    this._msgSeq = 0;

    // Live Ping Monitor (ms) + Direct WebRTC UDP Fast-Path!
    this.pingMs = null;
    this.transportMode = 'CLOUD'; // 'LOCAL' | 'P2P' | 'CLOUD'
    this.rtcPeers = new Map();    // remoteId -> { pc, dc }
    this.cloudReady = false;
    this.peerReady = false;
    this.bc = null;
    this.relay = null;

    this._initBroadcastChannel();
    this._initCloudRelay();

    // Periodic Ping probe every 1.4s during live online match + pending friend reminder every 6s in lobby
    setInterval(() => {
      if (this.room && this.game && this.game.isOnlineMatch) {
        this._sendPingProbe();
      }
    }, 1400);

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

  // ---- LAYER 3: Direct Native WebRTC UDP DataChannel (15-45ms Zero-Bloat P2P!) ----
  _closeAllRTC() {
    this.rtcPeers.forEach(entry => {
      try { if (entry.dc) entry.dc.close(); } catch {}
      try { if (entry.pc) entry.pc.close(); } catch {}
    });
    this.rtcPeers.clear();
    this.transportMode = 'CLOUD';
  }

  _hasOpenRTC(targetId = null) {
    if (targetId) {
      const e = this.rtcPeers.get(targetId);
      return !!(e && e.dc && e.dc.readyState === 'open');
    }
    for (const e of this.rtcPeers.values()) {
      if (e.dc && e.dc.readyState === 'open') return true;
    }
    return false;
  }

  _wireRTCChannel(remoteId, dc) {
    dc.onopen = () => {
      this.transportMode = 'P2P';
      this._sendPingProbe();
      this._updatePingHUD();
    };
    dc.onclose = () => {
      if (!this._hasOpenRTC()) this.transportMode = 'CLOUD';
      this._updatePingHUD();
    };
    dc.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg && msg.fromId !== this.myId) this._handleMessage(msg, 'rtc');
      } catch {}
    };
  }

  async _initiateRTC(remoteId) {
    if (typeof RTCPeerConnection === 'undefined' || !remoteId || remoteId === this.myId) return;
    if (this.rtcPeers.has(remoteId)) return;
    try {
      const pc = new RTCPeerConnection({ iceServers: RTC_ICE });
      // Unreliable unordered UDP DataChannel -> ZERO TCP head-of-line blocking!
      const dc = pc.createDataChannel('bp3d_udp', { ordered: false, maxRetransmits: 0 });
      this.rtcPeers.set(remoteId, { pc, dc });
      this._wireRTCChannel(remoteId, dc);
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
      if (prev) { try { prev.pc.close(); } catch {} }
      const pc = new RTCPeerConnection({ iceServers: RTC_ICE });
      const entry = { pc, dc: null };
      this.rtcPeers.set(fromId, entry);
      pc.ondatachannel = (ev) => {
        entry.dc = ev.channel;
        this._wireRTCChannel(fromId, ev.channel);
      };
      pc.onicecandidate = (e) => {
        if (e.candidate) this._sendToUser(fromId, { type: 'RTC_ICE', cand: e.candidate.toJSON() });
      };
      await pc.setRemoteDescription({ type: 'offer', sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this._sendToUser(fromId, { type: 'RTC_ANSWER', sdp: answer.sdp });
    } catch {}
  }

  async _handleRTCAnswer(fromId, sdp) {
    const entry = this.rtcPeers.get(fromId);
    if (!entry || !entry.pc) return;
    try { await entry.pc.setRemoteDescription({ type: 'answer', sdp }); } catch {}
  }

  async _handleRTCIce(fromId, cand) {
    const entry = this.rtcPeers.get(fromId);
    if (!entry || !entry.pc || !cand) return;
    try { await entry.pc.addIceCandidate(cand); } catch {}
  }

  _sendFast(targetId, topic, msg) {
    // 1. Local BroadcastChannel (0ms same-browser)
    if (this.bc) { try { this.bc.postMessage(msg); } catch {} }
    // 2. Direct WebRTC UDP DataChannel if open (15-45ms P2P!)
    let sentRTC = false;
    if (targetId && targetId !== '*') {
      const e = this.rtcPeers.get(targetId);
      if (e && e.dc && e.dc.readyState === 'open') {
        try { e.dc.send(JSON.stringify(msg)); sentRTC = true; } catch {}
      }
    } else if (this.rtcPeers.size > 0) {
      let allOpen = true;
      const raw = JSON.stringify(msg);
      this.rtcPeers.forEach(e => {
        if (e.dc && e.dc.readyState === 'open') {
          try { e.dc.send(raw); sentRTC = true; } catch { allOpen = false; }
        } else { allOpen = false; }
      });
      if (sentRTC && allOpen) return; // Skip Cloud WSS completely when all peers are on direct UDP!
    }
    if (sentRTC) return;
    // 3. Fallback: Separated-topic Cloud WSS (non-critical drops if buffered > 2KB -> ZERO lag spike!)
    if (this.relay && topic) {
      const crit = (msg.type !== 'NET_STATE' && msg.type !== 'NET_INPUT' && msg.type !== 'NET_PING');
      this.relay.publish(topic, msg, crit);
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
    const slots = [
      { slot: 0, id: this.myId, name: this.myName, team: -1, isAI: false, ready: true },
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
    this.guestInputs = {};
    this.pingMs = null;
    this._stateSeqOut = 0;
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
      this._sendToRoomControl(code, { type: 'ROOM_JOIN', roomCode: code });
      if (hostId) this._sendToUser(hostId, { type: 'ROOM_JOIN', roomCode: code });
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
    this.guestInputs = {};
    this._updatePingHUD();
    this.renderUI();
  }

  startNetMatch() {
    if (!this.room || !this.room.isHost) return false;
    this._stateSeqOut = 0;
    this._sendToRoomControl(this.room.code, { type: 'MATCH_START', room: this.room });
    this.game.startOnlineMatch(this.room, this.mySlot, true);
    this._updatePingHUD();
    setTimeout(() => this._sendPingProbe(), 350);
    return true;
  }

  // ---- ULTRA-LEAN ZERO-BLOAT REAL-TIME SYNC ----
  sendGuestInput(mx, mz, shotCmd = null) {
    if (this.netRole !== 'GUEST' || !this.room) return;
    const now = performance.now();
    const minInterval = this._hasOpenRTC(this.room.hostId) ? 33 : 66; // 30Hz over UDP P2P, 15Hz over Cloud WSS!
    const changed = Math.abs(mx - this._lastGuestVec.mx) > 0.04 || Math.abs(mz - this._lastGuestVec.mz) > 0.04;
    const keepAliveDue = (now - this._lastGuestVec.ts) > 220;
    if (!shotCmd && !changed && !keepAliveDue) return;
    if (!shotCmd && (now - this.lastSendTime) < minInterval) return;
    this.lastSendTime = now;
    this._lastGuestVec = { mx, mz, ts: now };
    const msg = {
      type: 'NET_INPUT',
      fromId: this.myId,
      toId: this.room.hostId,
      slot: this.mySlot,
      mx: +mx.toFixed(2),
      mz: +mz.toFixed(2),
      shotCmd
    };
    this._sendFast(this.room.hostId, TOPIC_ROOM + this.room.code + '/i', msg);
  }

  sendHostSnapshot(snap, forceNow = false) {
    if (this.netRole !== 'HOST' || !this.room) return;
    const now = performance.now();
    const minInterval = this._hasOpenRTC() ? 33 : 66; // 30Hz UDP P2P, 15Hz Cloud WSS (zero TCP bufferbloat!)
    if (!forceNow && !snap.ev && (now - this.lastSendTime) < minInterval) return;
    this.lastSendTime = now;
    snap.q = ++this._stateSeqOut;
    const msg = { type: 'NET_STATE', fromId: this.myId, toId: '*', snap };
    this._sendFast('*', TOPIC_ROOM + this.room.code + '/s', msg);
  }

  // ---- INCOMING MESSAGE ROUTER ----
  _handleMessage(msg, via = 'wss') {
    const en = getLang() === 'en';
    const { type, fromId, fromName } = msg;

    // Fast-path hot loop packets (NET_PING, NET_PONG, NET_INPUT, NET_STATE)
    if (type === 'NET_PING') {
      const replyTopic = this.netRole === 'HOST'
        ? (TOPIC_ROOM + (this.room?.code || '') + '/s')
        : (TOPIC_ROOM + (this.room?.code || '') + '/i');
      this._sendFast(fromId, replyTopic, { type: 'NET_PONG', t0: msg.t0, fromId: this.myId, toId: fromId });
      return;
    }
    if (type === 'NET_PONG') {
      const rtt = Math.max(1, performance.now() - (msg.t0 || 0));
      if (rtt < 5000) {
        this.pingMs = this.pingMs == null ? rtt : (this.pingMs * 0.65 + rtt * 0.35);
        if (via === 'rtc') this.transportMode = 'P2P';
        else if (via === 'bc') this.transportMode = 'LOCAL';
        else if (!this._hasOpenRTC()) this.transportMode = 'CLOUD';
        this._updatePingHUD();
      }
      return;
    }
    if (type === 'NET_INPUT' && this.netRole === 'HOST') {
      this.guestInputs[msg.slot] = { mx: msg.mx, mz: msg.mz, shotCmd: msg.shotCmd, ts: Date.now() };
      if (msg.shotCmd && this.game.handleRemoteShotCommand) {
        this.game.handleRemoteShotCommand(msg.slot, msg.shotCmd);
      }
      return;
    }
    if (type === 'NET_STATE' && this.netRole === 'GUEST') {
      const q = msg.snap?.q || 0;
      if (q && q < this._stateSeqIn && (this._stateSeqIn - q) < 100) return; // Drop stale out-of-order UDP frames!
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
        sl.id = null; sl.isAI = true;
        sl.name = en ? 'Left room (AI fill)' : 'Đã rời phòng (AI thay)';
        sl.ready = false;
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
      this._stateSeqIn = -1;
      this.room = { ...msg.room, isHost: false };
      const myEntry = this.room.slots.find(s => s.id === this.myId);
      this.mySlot = myEntry ? myEntry.slot : 2;
      this.netRole = 'GUEST';
      this._subscribeRoomRole(this.room.code, 'GUEST');
      this.game.startOnlineMatch(this.room, this.mySlot, false);
      this._updatePingHUD();
      setTimeout(() => this._sendPingProbe(), 350);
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
