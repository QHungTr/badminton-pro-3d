# Badminton Pro 3D — BWF World Tour

Game cầu lông 3D cho điện thoại và trình duyệt với **tư thế đánh cầu chuẩn kỹ thuật**, **đường cầu khí động học chuẩn xác**, **Đấu đơn 1v1**, **Đánh đôi 2v2**, **Sự nghiệp BWF (8 giải đấu)**, **Luyện tập với máy bắn cầu**, **Hawk-Eye Challenge**, và **nâng cấp VĐV**.

## Chơi trực tiếp (Live Web & Mobile)
- **Live URL**: https://QHungTr.github.io/badminton-pro-3d/

### Điều khiển
- **Điện thoại (Touch)**: Joystick bên trái để di chuyển • 4 nút bên phải: **PHÔNG (Clear)**, **ĐẬP CẦU (Smash)**, **BỎ NHỎ (Drop)**, **TẠT CẦU (Drive)**.
- **Máy tính (Keyboard)**: `W A S D` hoặc phím mũi tên để di chuyển • `J / 1` Phông • `K / 2` Bỏ nhỏ • `L / 3` Đập cầu • `I / 4` Tạt cầu.

## Cấu trúc dự án
- `docs/`: Phiên bản WebGL / Three.js 3D (native ES Modules trong `docs/js/`, không cần bundler) chơi trực tiếp trên điện thoại & trình duyệt (GitHub Pages).
- `BadmintonPro3D_Unity/`: Project **Unity 6.3 LTS (URP Mobile)** hoàn chỉnh với toàn bộ C# scripts (`Assets/Scripts/`), Editor Auto-Builder (`Assets/Editor/BadmintonProjectSetup.cs`), nhân vật 3D rigged, 12 animation kỹ thuật cầu lông, sân đấu BWF, và hiệu ứng âm thanh.
- `tools/`: Pipeline tự động bằng Blender 4.5 & Python:
  - `tools/blender/`: `build_blender_models.py`, `build_badminton_anims.py`, `build_officials_and_crowd.py`, `export_web_glb.py`.
  - `tools/mocap/`: `extract_badminton_mocap.py`, `fetch_100_badminton_clips.py`, `fetch_1000_badminton_clips.py`.
  - `tools/media/`: `gen_textures.py`, `gen_audio.py`, `extract_real_audio.py`.
  - `tools/bump_version.py`: Đồng bộ version cache-busting `?v=<N>` cho `docs/index.html` và `docs/js/*.js`.
- `data/`: Dữ liệu mocap (`data/mocap/`) và danh sách clip tham chiếu (`data/clips/`).
