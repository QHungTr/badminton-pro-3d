# Badminton Pro 3D — BWF World Tour

Game cầu lông 3D cho điện thoại và trình duyệt với **tư thế đánh cầu chuẩn kỹ thuật**, **đường cầu khí động học chuẩn xác**, **Đấu đơn 1v1**, **Đánh đôi 2v2**, **Sự nghiệp BWF (8 giải đấu)**, **Luyện tập với máy bắn cầu**, **Hawk-Eye Challenge**, và **nâng cấp VĐV**.

## Chơi trực tiếp (Live Web & Mobile)
- **Live URL**: https://QHungTr.github.io/badminton-pro-3d/

### Điều khiển
- **Điện thoại (Touch)**: Joystick bên trái để di chuyển • 4 nút bên phải: **PHÔNG (Clear)**, **ĐẬP CẦU (Smash)**, **BỎ NHỎ (Drop)**, **TẠT CẦU (Drive)**.
- **Máy tính (Keyboard)**: `W A S D` hoặc phím mũi tên để di chuyển • `J / 1` Phông • `K / 2` Bỏ nhỏ • `L / 3` Đập cầu • `I / 4` Tạt cầu.

## Cấu trúc dự án
- `docs/`: Phiên bản WebGL / Three.js 3D chơi trực tiếp trên điện thoại & trình duyệt (GitHub Pages).
- `BadmintonPro3D_Unity/`: Project **Unity 6.3 LTS (URP Mobile)** hoàn chỉnh với toàn bộ C# scripts (`Assets/Scripts/`), Editor Auto-Builder (`Assets/Editor/BadmintonProjectSetup.cs`), nhân vật 3D rigged, 12 animation kỹ thuật cầu lông, sân đấu BWF, và hiệu ứng âm thanh.
- `gen_textures.py`, `build_blender_models.py`, `build_badminton_anims.py`, `export_web_glb.py`, `gen_audio.py`: Pipeline tự động tạo toàn bộ 3D assets và âm thanh bằng Blender 4.5 & Python.
