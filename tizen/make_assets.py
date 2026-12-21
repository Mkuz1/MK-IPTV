"""Samsung TV images from the app icon (python3 make_assets.py): the package icon (assets/icon-512x423.png) and
the Seller Office images in store/samsung/ (512x423 icon, 1920x1080 logo with transparency + background,
1920x1080 store background with the art in the right 60%). Every file stays under Samsung's 300 KB / 2 MB limits."""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
ICON = os.path.join(ROOT, "ios", "MKIPTV", "Assets.xcassets", "AppIcon.appiconset", "icon.png")
TOP, BOTTOM = (0x1b, 0x1f, 0x45), (0x06, 0x07, 0x0c)   # the app's night blue (Theme.bg)
TITLE = "MK IPTV"
FONT = os.path.join(ROOT, "tools", "fonts", "inter.ttf")
STORE = os.path.join(ROOT, "store", "samsung")


def gradient(w, h):
    g = Image.new("RGB", (1, h))
    for y in range(h):
        t = y / (h - 1)
        g.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(TOP, BOTTOM)))
    return g.resize((w, h))


def rounded(size, radius_frac=0.22):
    art = Image.open(ICON).convert("RGBA").resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), radius=int(size * 4 * radius_frac), fill=255)
    art.putalpha(mask.resize((size, size), Image.LANCZOS))
    return art


def shadowed(canvas, art, x, y, blur=18, alpha=110):
    sh = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    a = art.split()[3].point(lambda v: v * alpha // 255)
    sh.paste((0, 0, 0, 255), (x, y + blur // 2), a)
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    canvas.alpha_composite(sh)
    canvas.alpha_composite(art, (x, y))


def save_png(img, path, limit=300_000):
    img.save(path, "PNG")
    if os.path.getsize(path) > limit:   # quantise big art down under Samsung's limit
        img.convert("RGB").quantize(256, method=Image.Quantize.MEDIANCUT).convert("RGBA" if img.mode == "RGBA" else "RGB").save(path, "PNG")
    if os.path.getsize(path) > limit:
        img.quantize(256).save(path, "PNG")
    assert os.path.getsize(path) <= limit, path


os.makedirs(os.path.join(HERE, "assets"), exist_ok=True)
os.makedirs(STORE, exist_ok=True)

# 512x423, 24-bit: the package icon and the Seller Office icon.
c = gradient(512, 423).convert("RGBA")
art = rounded(330)
shadowed(c, art, (512 - 330) // 2, (423 - 330) // 2 - 4, blur=12)
save_png(c.convert("RGB"), os.path.join(HERE, "assets", "icon-512x423.png"))
save_png(c.convert("RGB"), os.path.join(STORE, "icon-512x423.png"))

# 1920x1080 icon: logo (32-bit, transparent around the art) + background (24-bit).
logo = Image.new("RGBA", (1920, 1080), (0, 0, 0, 0))
art = rounded(700)
logo.alpha_composite(art, ((1920 - 700) // 2, (1080 - 700) // 2))
save_png(logo, os.path.join(STORE, "logo-1920x1080.png"))
save_png(gradient(1920, 1080), os.path.join(STORE, "icon-background-1920x1080.png"))

# Store background, 1920x1080 JPG: the art and the title in the right 60%.
bg = gradient(1920, 1080).convert("RGBA")
art = rounded(560)
shadowed(bg, art, 1920 - 560 - 260, (1080 - 560) // 2 - 50, blur=30, alpha=140)
d = ImageDraw.Draw(bg)
f = ImageFont.truetype(FONT, 64)
w = d.textlength(TITLE, font=f)
d.text((1920 - 260 - 280 - w / 2, (1080 + 560) // 2 - 10), TITLE, font=f, fill=(0xf3, 0xe6, 0xc0))
bg.convert("RGB").save(os.path.join(STORE, "background-1920x1080.jpg"), "JPEG", quality=88)
print("Samsung images ready in", os.path.normpath(STORE))

# The small icon the app shows in its top bar and exit popup.
rounded(128).save(os.path.join(HERE, "assets", "icon.png"))
