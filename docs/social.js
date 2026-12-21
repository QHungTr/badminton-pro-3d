// ============================================================================
// BADMINTON PRO 3D — REAL ADD-FRIEND & MULTIPLAYER / CO-OP (1v1 & 2v2) ENGINE
// Dual-transport: PeerJS WebRTC P2P (cross-device internet) + BroadcastChannel
// (instant zero-latency same-device cross-tab sync & automated testing).
// ============================================================================

import { t } from './i18n.js?v=37';

const PEER_PREFIX = 'bp3d-u-';
const ROOM_PREFIX = 'bp3d-r-';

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

export class SocialMultiManager {
  constructor(game) {
    this.game = game;
    const params = new URLSearchParams(window.location.search);
    const forcedUid = normalizeFriendId(params.get('uid'));
    this.storagePrefix = forcedUid ? `bp_u_${forcedUid}_` : 'bp_';

    // Persistent identity
    let myId = forcedUid || localStorage.getItem(this.storagePrefix + 'my_id');
    if (!myId || !/^BP-[A-Z0-9]{4}$/.test(myId)) {
      myId = genCode('BP-');
      localStorage.setItem(this.storagePrefix + 'my_id', myId);
    }
    this.myId = myId;
    this.myName = params.get('uname') || localStorage.getItem(this.storagePrefix + 'my_name') || ('VĐV-' + myId.slice(3));

    // Persistent Friends & Requests
    this.friends = this._loadJson('friends_v1', []);     // [{ id, name, status: 'accepted'|'pending', online: bool, addedAt }]
    this.incomingReqs = this._loadJson('inreqs_v1', []); // [{ id, name, ts }]
    this.incomingInvites = [];                           // [{ roomCode, mode, fromId, fromName, ts }]

    // Active Room / Match State
    this.room = null;      // { code, mode: '1v1'|'coop2v2'|'pvp2v2', hostId, isHost, slots: [p1, p2, p3, p4] }
    this.netRole = null;   // null | 'HOST' | 'GUEST'
    this.mySlot = 0;       // 0=P1(-Z), 1=P2(-Z partner), 2=P3(+Z opp1), 3=P4(+Z opp2)
    this.guestInputs = {}; // slotIdx -> { mx, mz, shotCmd, ts }
    this.latestState = null;
    this.lastSendTime = 0;

    // Transport layers
    this.peer = null;
    this.peerReady = false;
    this.conns = new Map(); // remotePeerId -> DataConnection
    this.bc = null;

    this._initBroadcastChannel();
    this._initPeerAsync();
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

  // ---- DUAL TRANSPORT: BroadcastChannel (instant same-origin) + PeerJS (internet P2P) ----
  _initBroadcastChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel('bp3d_social_v1');
      this.bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.fromId === this.myId) return;
        if (msg.toId && msg.toId !== this.myId && msg.toId !== '*') return;
        this._handleMessage(msg, 'bc');
      };
      // Announce presence on open
      setTimeout(() => this.broadcastPresence(), 250);
    } catch (e) { console.warn('BC unavailable:', e); }
  }

  _initPeerAsync() {
    if (typeof window === 'undefined') return;
    const boot = () => {
      if (typeof window.Peer !== 'function' || this.peer) return;
      try {
        this.peer = new window.Peer(PEER_PREFIX + this.myId, { debug: 0 });
        this.peer.on('open', () => {
          this.peerReady = true;
          this.renderUI();
          this.pingAllFriends();
        });
        this.peer.on('connection', (conn) => this._wireConn(conn));
        this.peer.on('error', () => { /* Graceful fallback to BroadcastChannel/offline queue */ });
      } catch {}
    };
    if (typeof window.Peer === 'function') {
      boot();
    } else {
      const sc = document.createElement('script');
      sc.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
      sc.async = true;
      sc.onload = boot;
      document.head.appendChild(sc);
    }
  }

  _wireConn(conn) {
    conn.on('open', () => {
      this.conns.set(conn.peer, conn);
      conn.send({ type: 'HELLO', fromId: this.myId, fromName: this.myName, toId: conn.peer.replace(PEER_PREFIX, '') });
    });
    conn.on('data', (msg) => {
      if (msg && msg.fromId !== this.myId) this._handleMessage(msg, 'peer');
    });
    conn.on('close', () => {
      this.conns.delete(conn.peer);
      const fid = conn.peer.replace(PEER_PREFIX, '');
      const f = this.friends.find(x => x.id === fid);
      if (f) { f.online = false; this.renderUI(); }
    });
  }

  _sendTo(targetId, payload) {
    const msg = { ...payload, fromId: this.myId, fromName: this.myName, toId: targetId, ts: Date.now() };
    // 1. Instant local BroadcastChannel (same-browser tabs / local testing)
    if (this.bc) {
      try { this.bc.postMessage(msg); } catch {}
    }
    // 2. PeerJS WebRTC P2P (cross-device internet)
    if (this.peer && this.peerReady && targetId && targetId !== '*') {
      const pid = PEER_PREFIX + targetId;
      const existing = this.conns.get(pid);
      if (existing && existing.open) {
        try { existing.send(msg); } catch {}
      } else {
        try {
          const c = this.peer.connect(pid, { reliable: true });
          c.on('open', () => {
            this.conns.set(pid, c);
            try { c.send(msg); } catch {}
          });
          c.on('data', (d) => { if (d && d.fromId !== this.myId) this._handleMessage(d, 'peer'); });
          c.on('close', () => this.conns.delete(pid));
        } catch {}
      }
    }
  }

  broadcastPresence() {
    this._sendTo('*', { type: 'PRESENCE' });
    this.pingAllFriends();
  }

  pingAllFriends() {
    this.friends.forEach(f => this._sendTo(f.id, { type: 'PING' }));
  }

  // ---- FRIEND ACTIONS ----
  addFriend(rawCode, customName = '') {
    const id = normalizeFriendId(rawCode);
    if (!id || !/^BP-[A-Z0-9]{4}$/.test(id)) {
      this.game.showToast('Mã bạn bè không hợp lệ! Nhập dạng BP-XXXX (VD: BP-4821)');
      return { ok: false, reason: 'invalid_id' };
    }
    if (id === this.myId) {
      this.game.showToast('Không thể tự kết bạn với mã của chính mình!');
      return { ok: false, reason: 'self_add' };
    }
    const existing = this.friends.find(f => f.id === id);
    if (existing) {
      if (existing.status === 'accepted') {
        this.game.showToast(`${existing.name} (${id}) đã có trong danh sách bạn bè!`);
        return { ok: true, already: true, friend: existing };
      }
      // Re-send pending friend request
      this._sendTo(id, { type: 'FRIEND_REQ' });
      this.game.showToast(`Đã gửi lại lời mời kết bạn tới ${id}!`);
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
    this._sendTo(id, { type: 'FRIEND_REQ' });
    this.game.showToast(`Đã gửi lời mời kết bạn tới ${id}!`);
    return { ok: true, friend };
  }

  acceptFriendRequest(fromId) {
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
    this._sendTo(fromId, { type: 'FRIEND_ACCEPT' });
    this.game.showToast(`Đã kết bạn thành công với ${f.name} (${fromId})!`);
    return true;
  }

  rejectFriendRequest(fromId) {
    this.incomingReqs = this.incomingReqs.filter(r => r.id !== fromId);
    this.saveFriends();
    this._sendTo(fromId, { type: 'FRIEND_REJECT' });
    this.game.showToast(`Đã từ chối lời mời từ ${fromId}`);
  }

  removeFriend(id) {
    this.friends = this.friends.filter(f => f.id !== id);
    this.saveFriends();
    this.game.showToast(`Đã xóa bạn ${id}`);
  }

  // ---- ROOM & CO-OP / MULTIPLAYER LOBBY ----
  createRoom(mode = '1v1') {
    const code = genCode('RM-');
    const maxSlots = mode === '1v1' ? 2 : 4;
    const slots = [
      { slot: 0, id: this.myId, name: this.myName, team: -1, isAI: false, ready: true },
      mode === '1v1'
        ? { slot: 2, id: null, name: 'Đang chờ bạn bè (hoặc AI)', team: 1, isAI: true, ready: false }
        : { slot: 1, id: null, name: 'Đồng đội Co-op (hoặc AI)', team: -1, isAI: true, ready: false }
    ];
    if (mode !== '1v1') {
      slots.push({ slot: 2, id: null, name: mode === 'coop2v2' ? 'BWF AI #1' : 'Đối thủ 1 (hoặc AI)', team: 1, isAI: true, ready: true });
      slots.push({ slot: 3, id: null, name: mode === 'coop2v2' ? 'BWF AI #2' : 'Đối thủ 2 (hoặc AI)', team: 1, isAI: true, ready: true });
    }
    this.room = { code, mode, maxSlots, hostId: this.myId, isHost: true, slots };
    this.netRole = 'HOST';
    this.mySlot = 0;
    this.guestInputs = {};
    this.renderUI();
    this.game.showToast(`Đã tạo phòng ${code} (${this._modeLabel(mode)})!`);
    return this.room;
  }

  inviteFriend(friendId, mode = '1v1') {
    if (!this.room || !this.room.isHost || this.room.mode !== mode) {
      this.createRoom(mode);
    }
    this._sendTo(friendId, {
      type: 'MATCH_INVITE',
      roomCode: this.room.code,
      mode: this.room.mode,
      hostId: this.myId
    });
    const f = this.friends.find(x => x.id === friendId);
    this.game.showToast(`Đã gửi lời mời ${this._modeLabel(mode)} tới ${f ? f.name : friendId}!`);
    return this.room.code;
  }

  joinRoom(rawCode, hostId = null) {
    const code = normalizeRoomCode(rawCode);
    if (!code || !/^RM-[A-Z0-9]{4}$/.test(code)) {
      this.game.showToast('Mã phòng không hợp lệ! Nhập dạng RM-XXXX');
      return false;
    }
    const target = hostId || '*';
    this._sendTo(target, { type: 'ROOM_JOIN', roomCode: code });
    this.incomingInvites = this.incomingInvites.filter(iv => iv.roomCode !== code);
    this.renderUI();
    this.game.showToast(`Đang vào phòng ${code}...`);
    return true;
  }

  leaveRoom() {
    if (!this.room) return;
    if (this.room.isHost) {
      this._broadcastRoom({ type: 'ROOM_CLOSED', roomCode: this.room.code });
    } else {
      this._sendTo(this.room.hostId, { type: 'ROOM_LEAVE', roomCode: this.room.code });
    }
    this.room = null;
    this.netRole = null;
    this.mySlot = 0;
    this.guestInputs = {};
    this.renderUI();
  }

  _broadcastRoom(payload) {
    if (!this.room) return;
    this.room.slots.forEach(s => {
      if (s.id && s.id !== this.myId) this._sendTo(s.id, payload);
    });
  }

  startNetMatch() {
    if (!this.room || !this.room.isHost) return false;
    const mode = this.room.mode;
    const isDoubles = mode !== '1v1';
    this._broadcastRoom({ type: 'MATCH_START', roomCode: this.room.code, room: this.room });
    this.game.startOnlineMatch(this.room, this.mySlot, true);
    return true;
  }

  // ---- REAL-TIME 30Hz GAME SYNC ----
  sendGuestInput(mx, mz, shotCmd = null) {
    if (this.netRole !== 'GUEST' || !this.room) return;
    const now = performance.now();
    if (!shotCmd && now - this.lastSendTime < 32) return;
    this.lastSendTime = now;
    this._sendTo(this.room.hostId, {
      type: 'NET_INPUT',
      roomCode: this.room.code,
      slot: this.mySlot,
      mx: +mx.toFixed(3),
      mz: +mz.toFixed(3),
      shotCmd
    });
  }

  sendHostSnapshot(snap) {
    if (this.netRole !== 'HOST' || !this.room) return;
    const now = performance.now();
    if (!snap.ev && now - this.lastSendTime < 33) return;
    this.lastSendTime = now;
    this._broadcastRoom({ type: 'NET_STATE', roomCode: this.room.code, snap });
  }

  // ---- INCOMING MESSAGE ROUTER ----
  _handleMessage(msg) {
    const { type, fromId, fromName } = msg;
    if (type === 'HELLO' || type === 'PRESENCE' || type === 'PING') {
      const f = this.friends.find(x => x.id === fromId);
      if (f) {
        f.online = true;
        if (fromName) f.name = fromName;
        this.renderUI();
      }
      if (type === 'PING' || type === 'PRESENCE') {
        this._sendTo(fromId, { type: 'PONG' });
      }
      return;
    }
    if (type === 'PONG') {
      const f = this.friends.find(x => x.id === fromId);
      if (f) { f.online = true; if (fromName) f.name = fromName; this.renderUI(); }
      return;
    }
    if (type === 'FRIEND_REQ') {
      // Auto-accept if we already sent them a request!
      const out = this.friends.find(x => x.id === fromId);
      if (out) {
        out.status = 'accepted';
        out.online = true;
        if (fromName) out.name = fromName;
        this.saveFriends();
        this._sendTo(fromId, { type: 'FRIEND_ACCEPT' });
        this.game.showToast(`🎉 ${out.name} (${fromId}) đã trở thành bạn bè!`);
        return;
      }
      if (!this.incomingReqs.some(r => r.id === fromId)) {
        this.incomingReqs.unshift({ id: fromId, name: fromName || ('VĐV-' + fromId.slice(3)), ts: Date.now() });
        this.saveFriends();
        this.game.showToast(`🔔 ${fromName || fromId} muốn kết bạn với bạn!`);
      }
      return;
    }
    if (type === 'FRIEND_ACCEPT') {
      let f = this.friends.find(x => x.id === fromId);
      if (!f) {
        f = { id: fromId, name: fromName || ('VĐV-' + fromId.slice(3)), status: 'accepted', online: true, addedAt: Date.now() };
        this.friends.unshift(f);
      } else {
        f.status = 'accepted';
        f.online = true;
        if (fromName) f.name = fromName;
      }
      this.saveFriends();
      this.game.showToast(`🎉 ${f.name} (${fromId}) đã chấp nhận kết bạn!`);
      return;
    }
    if (type === 'FRIEND_REJECT') {
      this.friends = this.friends.filter(x => !(x.id === fromId && x.status === 'pending'));
      this.saveFriends();
      return;
    }
    if (type === 'MATCH_INVITE') {
      this.incomingInvites = this.incomingInvites.filter(i => i.roomCode !== msg.roomCode);
      this.incomingInvites.unshift({
        roomCode: msg.roomCode,
        mode: msg.mode,
        fromId,
        fromName: fromName || fromId,
        ts: Date.now()
      });
      this.renderUI();
      this.game.showToast(`🏸 ${fromName || fromId} mời bạn chơi ${this._modeLabel(msg.mode)} (${msg.roomCode})!`);
      return;
    }
    if (type === 'ROOM_JOIN') {
      if (!this.room || !this.room.isHost || this.room.code !== msg.roomCode) return;
      // Assign guest to best open human slot (Co-op 2v2 fills Partner slot 1 first!)
      let assigned = this.room.slots.find(s => s.id === fromId);
      if (!assigned) {
        if (this.room.mode === 'coop2v2') {
          assigned = this.room.slots.find(s => s.slot === 1 && !s.id);
        } else {
          assigned = this.room.slots.find(s => !s.id);
        }
      }
      if (!assigned) {
        this._sendTo(fromId, { type: 'ROOM_FULL', roomCode: this.room.code });
        return;
      }
      assigned.id = fromId;
      assigned.name = fromName || ('VĐV-' + fromId.slice(3));
      assigned.isAI = false;
      assigned.ready = true;
      this.renderUI();
      this._broadcastRoom({ type: 'ROOM_SYNC', room: this.room });
      this.game.showToast(`✓ ${assigned.name} đã vào phòng ${this.room.code}!`);
      return;
    }
    if (type === 'ROOM_SYNC') {
      this.room = { ...msg.room, isHost: msg.room.hostId === this.myId };
      const myEntry = this.room.slots.find(s => s.id === this.myId);
      this.mySlot = myEntry ? myEntry.slot : 0;
      this.netRole = this.room.isHost ? 'HOST' : 'GUEST';
      this.renderUI();
      return;
    }
    if (type === 'ROOM_LEAVE') {
      if (!this.room || !this.room.isHost) return;
      const sl = this.room.slots.find(s => s.id === fromId);
      if (sl) {
        sl.id = null;
        sl.isAI = true;
        sl.name = 'Đã rời phòng (AI thay)';
        sl.ready = false;
        this._broadcastRoom({ type: 'ROOM_SYNC', room: this.room });
        this.renderUI();
      }
      return;
    }
    if (type === 'ROOM_CLOSED') {
      if (this.room && this.room.code === msg.roomCode) {
        this.room = null;
        this.netRole = null;
        this.renderUI();
        this.game.showToast('Chủ phòng đã đóng phòng.');
      }
      return;
    }
    if (type === 'MATCH_START') {
      this.room = { ...msg.room, isHost: false };
      const myEntry = this.room.slots.find(s => s.id === this.myId);
      this.mySlot = myEntry ? myEntry.slot : 2;
      this.netRole = 'GUEST';
      this.game.startOnlineMatch(this.room, this.mySlot, false);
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
      this.latestState = msg.snap;
      if (this.game.applyOnlineSnapshot) this.game.applyOnlineSnapshot(msg.snap);
    }
  }

  _modeLabel(mode) {
    if (mode === 'coop2v2') return 'CO-OP 2v2 (Cùng đội vs AI)';
    if (mode === 'pvp2v2') return 'ĐÁNH ĐÔI 2v2 (4 Người)';
    return 'ĐẤU 1v1 PvP';
  }

  // ---- UI RENDERER FOR SOCIAL / FRIENDS / ROOM MODAL ----
  renderUI() {
    const idEl = document.getElementById('my-friend-id');
    if (idEl) idEl.textContent = this.myId;
    const nameInp = document.getElementById('my-nickname-input');
    if (nameInp && document.activeElement !== nameInp) nameInp.value = this.myName;
    const netEl = document.getElementById('social-net-status');
    if (netEl) {
      netEl.textContent = this.peerReady ? t('p2pOnline') : t('p2pConnecting');
    }

    // Menu badge count (friend requests + match invites)
    const totalNotif = this.incomingReqs.length + this.incomingInvites.length;
    const badge = document.getElementById('menu-friend-badge');
    if (badge) {
      badge.textContent = totalNotif > 0 ? `${totalNotif}` : '';
      badge.style.display = totalNotif > 0 ? 'inline-flex' : 'none';
    }

    // Incoming Friend Requests + Match Invites
    const reqWrap = document.getElementById('friend-requests-list');
    if (reqWrap) {
      let html = '';
      this.incomingInvites.forEach(iv => {
        html += `<div class="friend-row invite-row">
          <div class="fr-info">
            <div class="fr-name">🏸 Mời ${this._modeLabel(iv.mode)}</div>
            <div class="fr-id">Từ ${iv.fromName} (${iv.fromId}) • Phòng <b>${iv.roomCode}</b></div>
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
            <div class="fr-id">Mã: <b>${r.id}</b> muốn kết bạn</div>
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

    // Friends List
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
              <button class="btn-mini dark" data-del-friend="${f.id}" title="Xóa bạn">✕</button>
            </div>
          </div>`;
        }).join('');
      }
    }

    // Active Room Lobby Panel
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
