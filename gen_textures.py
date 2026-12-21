import os
from PIL import Image, ImageDraw, ImageFont
import numpy as np

OUT_TEX = r"d:\Linh tinh\BadmintonPro3D\UnityAssets\Textures"
os.makedirs(OUT_TEX, exist_ok=True)

def make_court_texture():
    """
    2048x2048 exact BWF court texture covering a 10m (X) x 18m (Z) arena mat plane.
    Court itself is 6.10m wide (X: -3.05 to +3.05) x 13.40m long (Z: -6.70 to +6.70).
    """
    W, H = 2048, 2048
    img = Image.new("RGB", (W, H), (14, 48, 78))  # Outer pro tournament blue surround
    draw = ImageDraw.Draw(img)

    # Subtle wood-to-blue border outer apron
    # Map world (x in [-5.5, 5.5], z in [-9.5, 9.5]) -> pixels
    WORLD_W = 11.0
    WORLD_L = 19.0

    def wx(x): return int(round((x + WORLD_W / 2.0) / WORLD_W * W))
    def wz(z): return int(round((z + WORLD_L / 2.0) / WORLD_L * H))

    # Outer wooden stadium border outside the 9.6m x 17.4m tournament rubber mat
    draw.rectangle([0, 0, W, H], fill=(162, 114, 68))
    # Subtle wood plank lines
    for i in range(0, W, 32):
        draw.line([(i, 0), (i, H)], fill=(142, 98, 56), width=2)

    # Outer dark-navy tournament mat apron
    draw.rectangle([wx(-4.6), wz(-8.5), wx(4.6), wz(8.5)], fill=(17, 56, 88))

    # Inner BWF emerald-green playing surface (slightly larger than 6.1x13.4)
    draw.rectangle([wx(-3.25), wz(-6.90), wx(3.25), wz(6.90)], fill=(13, 122, 91))

    # Subtle realistic court mat grain
    arr = np.array(img, dtype=np.int16)
    rng = np.random.default_rng(42)
    noise = rng.integers(-4, 5, size=(H, W, 1))
    arr = np.clip(arr + noise, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr)
    draw = ImageDraw.Draw(img)

    # White BWF 40mm boundary lines (~8px wide in X, ~5px in Z)
    lc = (245, 248, 250)
    def hline(z, x0=-3.05, x1=3.05, thick=0.04):
        draw.rectangle([wx(x0), wz(z - thick/2), wx(x1), wz(z + thick/2)], fill=lc)
    def vline(x, z0=-6.70, z1=6.70, thick=0.04):
        draw.rectangle([wx(x - thick/2), wz(z0), wx(x + thick/2), wz(z1)], fill=lc)

    # Outer doubles sidelines & baselines
    hline(-6.70); hline(6.70)
    vline(-3.05); vline(3.05)
    # Singles sidelines (2.59m from center)
    vline(-2.59); vline(2.59)
    # Doubles long service lines (0.76m from baselines = ±5.94m)
    hline(-5.94); hline(5.94)
    # Short service lines (1.98m from net)
    hline(-1.98); hline(1.98)
    # Center lines (from short service line to baseline)
    vline(0.0, -6.70, -1.98)
    vline(0.0, 1.98, 6.70)

    # Subtle center net line shadow on mat
    draw.rectangle([wx(-3.2), wz(-0.03), wx(3.2), wz(0.03)], fill=(10, 90, 68))

    # Crisp court branding text in outer blue apron (rotate 180 on far apron so it reads upright from player cam)
    try:
        font = ImageFont.truetype("arialbd.ttf", 48)
    except Exception:
        font = ImageFont.load_default()
    txt_img = Image.new("RGBA", (950, 90), (0, 0, 0, 0))
    tdraw = ImageDraw.Draw(txt_img)
    tdraw.text((10, 15), "BADMINTON PRO  •  WORLD TOUR", fill=(230, 242, 255, 255), font=font)
    img.paste(txt_img, (wx(-2.2), wz(-8.0)), txt_img)
    img.paste(txt_img.rotate(180), (wx(-2.2), wz(7.2)), txt_img.rotate(180))

    img.save(os.path.join(OUT_TEX, "court_albedo.png"))
    print("Saved court_albedo.png")

def make_net_texture():
    """512x512 RGBA diamond badminton net mesh texture."""
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    step = 32
    cord = (25, 28, 32, 215)
    for k in range(-S, S * 2, step):
        draw.line([(k, 0), (k + S, S)], fill=cord, width=3)
        draw.line([(k, S), (k + S, 0)], fill=cord, width=3)
    img.save(os.path.join(OUT_TEX, "net_mesh.png"))
    print("Saved net_mesh.png")

def make_adboard_texture():
    """2048x256 LED perimeter board texture."""
    W, H = 2048, 256
    img = Image.new("RGB", (W, H), (12, 22, 46))
    draw = ImageDraw.Draw(img)
    # Gradient accent stripes
    draw.rectangle([0, 0, W, 18], fill=(0, 210, 170))
    draw.rectangle([0, H-18, W, H], fill=(255, 195, 20))
    try:
        f_big = ImageFont.truetype("arialbd.ttf", 86)
        f_sm = ImageFont.truetype("arialbd.ttf", 44)
    except Exception:
        f_big = f_sm = ImageFont.load_default()
    draw.text((70, 75), "BADMINTON PRO", fill=(255, 255, 255), font=f_big)
    draw.text((840, 95), "SUPER SERIES 1000", fill=(0, 230, 185), font=f_sm)
    draw.text((1420, 75), "VIETNAM OPEN", fill=(255, 210, 50), font=f_big)
    img.save(os.path.join(OUT_TEX, "adboard_tex.png"))
    print("Saved adboard_tex.png")

if __name__ == "__main__":
    make_court_texture()
    make_net_texture()
    make_adboard_texture()
