import os
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT_TEX = str(ROOT / "BadmintonPro3D_Unity" / "Assets" / "Textures")
os.makedirs(OUT_TEX, exist_ok=True)

def make_court_texture():
    """2048x2048 realistic BWF Super 1000 court mat + polished maple parquet surround."""
    W, H = 2048, 2048
    img = Image.new("RGB", (W, H), (168, 122, 74))
    draw = ImageDraw.Draw(img)

    WORLD_W = 12.0
    WORLD_L = 20.0
    def wx(x): return int(round((x + WORLD_W / 2.0) / WORLD_W * W))
    def wz(z): return int(round((z + WORLD_L / 2.0) / WORLD_L * H))

    # Realistic multi-tone maple wood parquet planks
    rng = np.random.default_rng(77)
    plank_w = 24
    for i in range(0, W, plank_w):
        for j in range(0, H, 128):
            shade = int(rng.integers(-14, 15))
            c = (max(0, min(255, 174 + shade)), max(0, min(255, 126 + shade)), max(0, min(255, 76 + shade)))
            draw.rectangle([i, j, i + plank_w - 2, j + 126], fill=c)

    # Outer BWF Championship royal-navy rubber surround
    draw.rectangle([wx(-4.8), wz(-8.7), wx(4.8), wz(8.7)], fill=(15, 52, 92))
    # Subtle stadium spotlight pool brightness in center
    arr = np.array(img, dtype=np.float32)
    yy, xx = np.mgrid[0:H, 0:W]
    dist_c = np.sqrt(((xx - W * 0.5) / (W * 0.42)) ** 2 + ((yy - H * 0.5) / (H * 0.42)) ** 2)
    spot = np.clip(1.12 - dist_c * 0.24, 0.82, 1.12)[:, :, None]
    arr = np.clip(arr * spot, 0, 255)
    img = Image.fromarray(arr.astype(np.uint8))
    draw = ImageDraw.Draw(img)

    # BWF Emerald Tournament Mat
    draw.rectangle([wx(-3.28), wz(-6.92), wx(3.28), wz(6.92)], fill=(12, 134, 96))

    # Subtle realistic PVC mat texture grain
    arr = np.array(img, dtype=np.int16)
    noise = rng.integers(-4, 5, size=(H, W, 1))
    arr = np.clip(arr + noise, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr)
    draw = ImageDraw.Draw(img)

    # Crisp 40mm white BWF lines
    lc = (248, 250, 252)
    def hline(z, x0=-3.05, x1=3.05, thick=0.042):
        draw.rectangle([wx(x0), wz(z - thick/2), wx(x1), wz(z + thick/2)], fill=lc)
    def vline(x, z0=-6.70, z1=6.70, thick=0.042):
        draw.rectangle([wx(x - thick/2), wz(z0), wx(x + thick/2), wz(z1)], fill=lc)

    hline(-6.70); hline(6.70)
    vline(-3.05); vline(3.05)
    vline(-2.59); vline(2.59)
    hline(-5.94); hline(5.94)
    hline(-1.98); hline(1.98)
    vline(0.0, -6.70, -1.98)
    vline(0.0, 1.98, 6.70)

    # Subtle net ground shadow strip
    draw.rectangle([wx(-3.2), wz(-0.03), wx(3.2), wz(0.03)], fill=(8, 92, 66))

    # Crisp upright BWF court branding on far & near aprons
    try:
        font = ImageFont.truetype("arialbd.ttf", 46)
    except Exception:
        font = ImageFont.load_default()
    txt_img = Image.new("RGBA", (960, 86), (0, 0, 0, 0))
    tdraw = ImageDraw.Draw(txt_img)
    tdraw.text((15, 16), "BWF WORLD TOUR  •  BADMINTON PRO", fill=(235, 245, 255, 255), font=font)
    img.paste(txt_img, (wx(-2.6), wz(-8.1)), txt_img)
    img.paste(txt_img.rotate(180), (wx(-2.6), wz(7.35)), txt_img.rotate(180))

    img.save(os.path.join(OUT_TEX, "court_albedo.png"))
    print("Saved court_albedo.png")

def make_net_texture():
    """512x512 crisp dark diamond badminton net mesh with clean alpha."""
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    step = 24
    cord = (30, 34, 40, 235)
    for k in range(-S, S * 2, step):
        draw.line([(k, 0), (k + S, S)], fill=cord, width=3)
        draw.line([(k, S), (k + S, 0)], fill=cord, width=3)
    img.save(os.path.join(OUT_TEX, "net_mesh.png"))
    print("Saved net_mesh.png")

def make_adboard_texture():
    """2048x256 rich glowing BWF Super Series LED perimeter banner."""
    W, H = 2048, 256
    img = Image.new("RGB", (W, H), (10, 18, 38))
    draw = ImageDraw.Draw(img)
    # Gradient stripe bars
    draw.rectangle([0, 0, W, 16], fill=(0, 225, 180))
    draw.rectangle([0, H-16, W, H], fill=(255, 196, 28))
    # Subtle tech diagonal accents
    for x in range(0, W, 512):
        draw.polygon([(x, 16), (x+90, 16), (x+30, H-16), (x-60, H-16)], fill=(18, 36, 72))
    try:
        f_big = ImageFont.truetype("arialbd.ttf", 84)
        f_sm = ImageFont.truetype("arialbd.ttf", 46)
    except Exception:
        f_big = f_sm = ImageFont.load_default()
    draw.text((65, 76), "BADMINTON PRO", fill=(255, 255, 255), font=f_big)
    draw.text((820, 94), "BWF SUPER 1000", fill=(0, 238, 192), font=f_sm)
    draw.text((1340, 76), "VIETNAM OPEN", fill=(255, 212, 52), font=f_big)
    img.save(os.path.join(OUT_TEX, "adboard_tex.png"))
    print("Saved adboard_tex.png")

def make_crowd_texture():
    """1024x512 stylized packed stadium audience texture for realistic arena atmosphere."""
    W, H = 1024, 512
    img = Image.new("RGB", (W, H), (14, 20, 34))
    draw = ImageDraw.Draw(img)
    rng = np.random.default_rng(2026)

    shirt_palette = [
        (195, 42, 48), (42, 108, 210), (230, 185, 45), (220, 228, 238),
        (38, 165, 130), (140, 62, 180), (45, 56, 78), (225, 115, 42)
    ]
    skin_palette = [(218, 174, 142), (195, 148, 115), (234, 195, 165), (156, 112, 86)]

    rows = 8
    row_h = H // rows
    for r in range(rows):
        y_base = r * row_h
        # Bleacher concrete step
        step_c = (18 + r * 2, 26 + r * 3, 44 + r * 4)
        draw.rectangle([0, y_base, W, y_base + row_h], fill=step_c)
        # Draw spectator silhouettes/heads/shirts along row
        x = int(rng.integers(4, 18))
        while x < W - 24:
            if rng.random() > 0.14:
                sc = shirt_palette[int(rng.integers(0, len(shirt_palette)))]
                # Darken slightly for realistic stadium ambient falloff
                dim = 0.58 + 0.05 * (rows - r)
                sc = tuple(int(c * dim) for c in sc)
                sk = tuple(int(c * dim) for c in skin_palette[int(rng.integers(0, len(skin_palette)))])
                # Torso
                draw.rounded_rectangle([x, y_base + 22, x + 22, y_base + row_h - 4], radius=7, fill=sc)
                # Head
                draw.ellipse([x + 4, y_base + 6, x + 18, y_base + 22], fill=sk)
            x += int(rng.integers(24, 34))

    img.save(os.path.join(OUT_TEX, "stadium_crowd.png"))
    print("Saved stadium_crowd.png")

def make_racket_string_texture():
    """512x512 RGBA ultra-fine badminton string bed with crisp red pro stencil logo."""
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    # 22 vertical mains & 21 horizontal crosses
    sc = (242, 246, 255, 225)
    for i in range(1, 23):
        x = int(S * i / 23)
        draw.line([(x, 0), (x, S)], fill=sc, width=2)
    for j in range(1, 22):
        y = int(S * j / 22)
        draw.line([(0, y), (S, y)], fill=sc, width=2)
    # Pro stencil V-emblem in center (painted only over string lines!)
    stencil = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(stencil)
    sdraw.polygon([(190, 175), (222, 175), (256, 275), (290, 175), (322, 175), (272, 325), (240, 325)], fill=(235, 32, 42, 255))
    sdraw.ellipse([236, 335, 276, 365], fill=(235, 32, 42, 255))
    arr_str = np.array(img)
    arr_st = np.array(stencil)
    mask = (arr_str[:, :, 3] > 60) & (arr_st[:, :, 3] > 60)
    arr_str[mask] = arr_st[mask]
    Image.fromarray(arr_str).save(os.path.join(OUT_TEX, "racket_strings.png"))
    print("Saved racket_strings.png")

if __name__ == "__main__":
    make_court_texture()
    make_net_texture()
    make_adboard_texture()
    make_crowd_texture()
    make_racket_string_texture()
