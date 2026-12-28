// Zero-dependency Node.js Dedicated Tick-Based WebSocket Relay Server for Badminton Pro 3D
// Deploy in Singapore (Fly.io `sin` / Render `singapore` / Railway `ap-southeast-1`) for ~20-45ms VN ping!
// Usage: node server/tick_server.mjs  (listens on PORT || 8080)

import http from 'node:http';
import crypto from 'node:crypto';

const PORT = +(process.env.PORT || 8080);
const TICK_HZ = 30;
const clients = new Map(); // wsObj -> { id, room }
const userSockets = new Map(); // uid -> Set(wsObj)
const rooms = new Map(); // roomCode -> Set(wsObj)

function wsFrame(str) {
  const payload = Buffer.from(str, 'utf8');
  const len = payload.length;
  let hdr;
  if (len < 126) {
    hdr = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    hdr = Buffer.alloc(4);
    hdr[0] = 0x81; hdr[1] = 126; hdr.writeUInt16BE(len, 2);
  } else {
    hdr = Buffer.alloc(10);
    hdr[0] = 0x81; hdr[1] = 127; hdr.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([hdr, payload]);
}

function sendJson(c, obj) {
  if (!c || c.closed || !c.socket.writable) return;
  try { c.socket.write(wsFrame(JSON.stringify(obj))); } catch {}
}

function parseFrames(state, chunk) {
  state.buf = Buffer.concat([state.buf, chunk]);
  while (state.buf.length >= 2) {
    const b0 = state.buf[0];
    const b1 = state.buf[1];
    const op = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let off = 2;
    if (len === 126) {
      if (state.buf.length < 4) return;
      len = state.buf.readUInt16BE(2); off = 4;
    } else if (len === 127) {
      if (state.buf.length < 10) return;
      len = Number(state.buf.readBigUInt64BE(2)); off = 10;
    }
    const total = off + (masked ? 4 : 0) + len;
    if (state.buf.length < total) return;
    const mask = masked ? state.buf.subarray(off, off + 4) : null;
    if (masked) off += 4;
    const data = Buffer.from(state.buf.subarray(off, off + len));
    if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
    state.buf = state.buf.subarray(total);
    if (op === 8) { state.close(); return; }
    if (op === 9) { try { state.socket.write(Buffer.from([0x8a, 0x00])); } catch {} continue; }
    if (op === 1) {
      try { handleMessage(state, JSON.parse(data.toString('utf8'))); } catch {}
    }
  }
}

function handleMessage(c, msg) {
  if (!msg || !msg.op) return;
  if (msg.op === 'HELLO' && msg.uid) {
    if (c.uid && userSockets.has(c.uid)) userSockets.get(c.uid).delete(c);
    c.uid = String(msg.uid);
    if (!userSockets.has(c.uid)) userSockets.set(c.uid, new Set());
    userSockets.get(c.uid).add(c);
    return;
  }
  if (msg.op === 'PING') {
    sendJson(c, { op: 'PONG', t0: msg.t0, tick: serverTick });
    return;
  }
  if (msg.op === 'SUB' && msg.room) {
    if (c.room && rooms.has(c.room)) rooms.get(c.room).delete(c);
    c.room = String(msg.room);
    if (!rooms.has(c.room)) rooms.set(c.room, new Set());
    rooms.get(c.room).add(c);
    return;
  }
  if (msg.op === 'UNSUB') {
    if (c.room && rooms.has(c.room)) rooms.get(c.room).delete(c);
    c.room = null;
    return;
  }
  if (msg.op === 'PUB' && msg.payload) {
    const topic = String(msg.topic || '');
    const out = { op: 'MSG', topic, payload: msg.payload, tick: serverTick };
    const toId = msg.payload.toId;
    if (topic.startsWith('bp3d/v4/u/') && toId && toId !== '*') {
      const set = userSockets.get(toId);
      if (set) set.forEach(peer => { if (peer !== c) sendJson(peer, out); });
      return;
    }
    if (topic.startsWith('bp3d/v4/r/')) {
      const code = topic.split('/')[3];
      const set = rooms.get(code);
      if (set) set.forEach(peer => { if (peer !== c) sendJson(peer, out); });
      return;
    }
    // Global presence broadcast to all connected lobby clients
    clients.forEach(peer => { if (peer !== c) sendJson(peer, out); });
  }
}

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, tick: serverTick, tickHz: TICK_HZ, users: clients.size, rooms: rooms.size }));
});

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  socket.setNoDelay(true);
  const c = {
    socket,
    uid: null,
    room: null,
    buf: Buffer.alloc(0),
    closed: false,
    close() {
      if (this.closed) return;
      this.closed = true;
      clients.delete(this);
      if (this.uid && userSockets.has(this.uid)) {
        userSockets.get(this.uid).delete(this);
        if (userSockets.get(this.uid).size === 0) userSockets.delete(this.uid);
      }
      if (this.room && rooms.has(this.room)) {
        rooms.get(this.room).delete(this);
        if (rooms.get(this.room).size === 0) rooms.delete(this.room);
      }
      try { socket.end(); } catch {}
    }
  };
  clients.set(c, true);
  socket.on('data', chunk => parseFrames(c, chunk));
  socket.on('close', () => c.close());
  socket.on('error', () => c.close());
});

let serverTick = 0;
setInterval(() => { serverTick++; }, Math.round(1000 / TICK_HZ));

server.listen(PORT, () => {
  console.log(`[BP3D Tick Server] Running at ws://0.0.0.0:${PORT} (${TICK_HZ} Hz)`);
});
