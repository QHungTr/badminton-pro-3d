# AGENTS.md — Badminton Pro 3D (BWF World Tour)

## 1. Repository Architecture (3 Targets in One Repo)
- **Web Game (`docs/`)**: Pure vanilla ES Modules + Three.js (no npm/bundler). Served directly via GitHub Pages.
  - Entry: `docs/index.html` → `docs/js/main.js`, `constants.js`, `physics.js`, `rules.js`, `audio.js`, `vfx.js`, `athlete.js`, `multiplayer.js`, `i18n.js`, `rackets.js`, `shoes.js`, and `docs/style.css`.
  - Rule: Never add `package.json`, Vite, or build steps inside `docs/`. Keep all imports browser-native ES modules.
- **Unity Mobile (`BadmintonPro3D_Unity/`)**: Unity 6.3 LTS (URP Mobile).
  - C# gameplay scripts live in `BadmintonPro3D_Unity/Assets/Scripts/`.
  - Auto-builder editor script: `BadmintonPro3D_Unity/Assets/Editor/BadmintonProjectSetup.cs`.
  - Rule: Never manually edit or delete Unity `.meta` files, `.fbx`, `.controller`, or `.mat` files unless explicitly requested.
- **Asset & Mocap Pipeline (`tools/` & `data/`)**: Blender 4.5 + Python scripts generating `.fbx`, `.glb`, textures, mocap JSON (`data/mocap/`), clips catalogs (`data/clips/`), and `.wav` audio.
  - Scripts are organized under `tools/blender/`, `tools/mocap/`, `tools/media/`, plus `tools/bump_version.py`.
  - Use relative paths from repo root (`Path(__file__).resolve()...`); do not introduce hardcoded local Windows paths.

## 2. Shared Physics & Coordinate Conventions (Critical)
- **Feather Shuttle Aerodynamics (Web & Unity must stay aligned)**:
  - Quadratic drag: `a(t) = g - (g / vt^2) * |v| * v`
  - `GRAVITY = 9.81`, `BASE_VT = 6.55` (Yonex AS-50), `SHUTTLE_RADIUS = 0.032`
  - Web: `stepShuttle()` / `solveShotVelocity()` in `docs/js/physics.js` and constants in `docs/js/constants.js`.
  - Unity: `BadmintonPro3D_Unity/Assets/Scripts/ShuttlePhysics.cs`.
- **Three.js World Axes (`docs/js/`)**:
  - Camera at `Z < 0` looking toward `+Z`.
  - `+Z` = Forward (toward net/opponent), `-Z` = Backward (player baseline).
  - `-X` = Screen RIGHT (player forehand / right service box), `+X` = Screen LEFT (backhand / left service box).
- **Mocap Coordinate Spaces (`tools/blender/export_web_glb.py`)**:
  - `space == "smplx_rh_yup"` (GVHMR) is already right-handed Y-up; legacy MediaPipe JSONs require X unmirroring.

## 3. Web Multiplayer & Cache-Busting
- `docs/js/multiplayer.js` uses a 3-layer transport: BroadcastChannel (same-browser) → WebRTC Dual DataChannel (`state` unordered / `events` ordered) → WSS MQTT relay (`bp3d/v4/r/{CODE}`).
- Keep host-authoritative snapshot/input intervals and shot deduplication intact when editing netcode in `docs/js/main.js` (`_buildOnlineSnapshot`, `applyOnlineSnapshot`, `handleRemoteShotCommand`).
- **Cache-busting**: All ES module imports, script/style tags, and `ASSET_VERSION` use `?v=<N>` (currently `?v=128`). Whenever editing JS/CSS in `docs/`, run `python tools/bump_version.py <N>` to bump `?v=` consistently across `docs/index.html` and `docs/js/*.js`.

## 4. Files to Ignore by Default (Context & Safety)
- Do not read or bulk-scan `data/clips/badminton_1000_clips.md`, `data/mocap/*.json`, `UnityAssets/`, `*.fbx`, `*.glb`, `*.wav`, or `*.meta` unless the task specifically involves mocap or asset generation.
- When asked to fix a bug, clarify or inspect which target (`docs/` Web vs `BadmintonPro3D_Unity/` Unity) is affected before editing both.

## 5. Periodic Cleanup Rule (Every 3 Code Pushes)
- **Cadence**: After **every 3 pushes** to `origin main`, audit the repo for redundant files, stale caches, unused assets, and leftover debug/QA artifacts, then clean safe items immediately.
- **Last cleanup**: `v=128` (reset counter to `0/3`, `docs/` verified 0 unused assets & 0 temp/cache files).
- **What to check each cycle**:
  1. `docs/` — verify 0 unused images, audio WAVs, icons, or GLBs (keep dynamically referenced `assets/arenas/*.jpg` and `assets/audio/*.wav`).
  2. `tools/` & `mocap_tools/` — remove `__pycache__/`, `.pyc`, stale `*.log`, and one-off `qa_render_*.py` / `tmp_*` scripts.
  3. `mocap_data/` — remove superseded intermediate inference dumps once final JSONs are in `data/mocap/` and baked into `docs/assets/*.glb`.
  4. Never touch `BadmintonPro3D_Unity/` `.meta`/assets, `.venv_mocap/`, or model weights without asking first.
  5. Check `git status` to ensure no untracked junk gets committed.
