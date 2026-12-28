# Dedicated Tick-Based Server (Badminton Pro 3D)

Zero-dependency Node.js WebSocket server (`30 Hz` tick clock, `TCP_NODELAY`) ready for regional deployment in **Singapore** (`~25–45 ms` ping from Vietnam).

## Quick local test (LAN / Wi-Fi)
```bash
node server/tick_server.mjs
```
Then paste `ws://<LAN_IP>:8080` into the **SERVER (TICK-BASED)** bar inside **Multiplayer & Co-op** (or open `?server=ws://<LAN_IP>:8080`).

## Deploy to Singapore (low ping over 4G / Internet)
- **Fly.io** (`--region sin`), **Render** (`Singapore`), or **Railway** (`ap-southeast-1`):
  - Start command: `node server/tick_server.mjs`
  - Port: `8080` (uses `process.env.PORT`)
- Paste the public `wss://<your-app-domain>` URL into the **SERVER (TICK-BASED)** box in the game lobby.

> **Note about Photon Fusion**: Photon Fusion is a Unity / C# SDK (only available for native Unity builds like `BadmintonPro3D_Unity/`). This static web build uses the exact same low-latency concepts: fixed **30 Hz tick rate**, clock-offset sync, client-side prediction & lag compensation, direct **WebRTC P2P UDP** data channels, **lowest-RTT broker auto-election**, and optional **Dedicated Regional Tick Server**.
