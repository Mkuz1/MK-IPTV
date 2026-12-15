"""Microsoft Store screenshots for MK IPTV (2880 x 1800 PNG, captions in EN/AR/FR).

Takes the real app screens captured on Windows by the app itself (MKIPTV_SHOTS=<folder>, see
.github/workflows/windows-store.yml: the app opens the built-in demo playlist and tours its screens at 2x) and puts
each one in a Windows 11 style window on the MK IPTV backdrop, with a headline and a sub-line.
Writes store/winstore/screenshots/<lang>/NN-<screen>.png.

    python3 tools/winstore_screens.py

Fonts (Inter, IBM Plex Sans Arabic; SIL Open Font License) are in tools/fonts/.
"""
import math
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(ROOT, "tools", "fonts")
SRC = os.environ.get("WINSTORE_RAW") or os.path.join(ROOT, "store", "winstore", "raw")
OUT = os.path.join(ROOT, "store", "winstore", "screenshots")
W, H = 2880, 1800

GOLD = (124, 196, 255)        # MK IPTV sky blue (accent lines and second headline line)
GOLD_LIGHT = (178, 141, 255)
WHITE = (246, 247, 252)
TOP = (34, 40, 110)           # deep indigo to night
BOTTOM = (6, 7, 14)

SLIDES = [
    ("home", {
        "en": ("Your TV, movies and series,\nbeautifully organized", "Bring your own Xtream Codes playlist from your provider"),
        "ar": ("قنواتك وأفلامك ومسلسلاتك\nمرتبة بأناقة", "أضف قائمة Xtream Codes الخاصة بك من مزوّد الخدمة"),
        "fr": ("Votre TV, vos films et séries,\njoliment organisés", "Ajoutez votre propre playlist Xtream Codes de votre fournisseur"),
    }),
    ("live", {
        "en": ("Live TV with\ninstant preview", "Browse channels and watch while you choose"),
        "ar": ("بث مباشر\nمع معاينة فورية", "تصفّح القنوات وشاهد أثناء الاختيار"),
        "fr": ("La TV en direct\navec aperçu instantané", "Parcourez les chaînes et regardez pendant que vous choisissez"),
    }),
    ("movie", {
        "en": ("Every movie,\nwith the full story", "Plot, rating and details, and resume where you stopped"),
        "ar": ("كل فيلم\nبكامل تفاصيله", "القصة والتقييم والتفاصيل، وتابع من حيث توقفت"),
        "fr": ("Chaque film,\navec toute l'histoire", "Résumé, note et détails, et reprise là où vous étiez"),
    }),
    ("series", {
        "en": ("Series, season\nby season", "Episode lists, progress bars and the next episode plays by itself"),
        "ar": ("المسلسلات\nموسمًا بموسم", "قوائم الحلقات وأشرطة التقدم، والحلقة التالية تبدأ تلقائيًا"),
        "fr": ("Les séries,\nsaison par saison", "Épisodes, progression, et l'épisode suivant démarre tout seul"),
    }),
    ("player", {
        "en": ("A clean, smooth\nfull-screen player", "HLS and MPEG-TS streams, with keyboard shortcuts"),
        "ar": ("مشغّل أنيق\nبملء الشاشة", "يدعم بث HLS وMPEG-TS مع اختصارات لوحة المفاتيح"),
        "fr": ("Un lecteur plein écran\nfluide et épuré", "Flux HLS et MPEG-TS, avec raccourcis clavier"),
    }),
    ("playlists", {
        "en": ("Your playlists,\nsafely kept", "Passwords encrypted with Windows' own data protection"),
        "ar": ("قوائمك\nفي أمان", "كلمات المرور مشفّرة بحماية بيانات Windows نفسها"),
        "fr": ("Vos playlists,\nen sécurité", "Mots de passe chiffrés par la protection des données de Windows"),
    }),
]


def font(lang, bold, size):
    if lang == "ar":
        name = "ibmplexsansarabic_semibold.ttf" if bold else "ibmplexsansarabic_medium.ttf"
        return ImageFont.truetype(os.path.join(FONTS, name), size)
    f = ImageFont.truetype(os.path.join(FONTS, "inter.ttf"), size)
    try:
        f.set_variation_by_axes([32, 800 if bold else 450])   # optical size, weight
    except Exception:
        pass
    return f


def star(cx, cy, r, inner=0.62):
    pts = []
    for i in range(16):
        a = math.pi / 8 * i - math.pi / 2
        rr = r if i % 2 == 0 else r * inner
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    return pts


def backdrop():
    grad = Image.new("RGB", (1, H))
    for y in range(H):
        t = y / H
        grad.putpixel((0, y), tuple(int(TOP[i] * (1 - t) + BOTTOM[i] * t) for i in range(3)))
    img = grad.resize((W, H))
    glow = Image.new("L", (W // 4, H // 4), 0)
    ImageDraw.Draw(glow).ellipse((W * 0.05 / 4, -H * 0.12 / 4, W * 0.95 / 4, H * 0.34 / 4), fill=120)
    glow = glow.filter(ImageFilter.GaussianBlur(W * 0.03)).resize((W, H))
    img = Image.composite(Image.new("RGB", (W, H), (190, 60, 140)), img, glow.point(lambda v: int(v * 0.55)))
    pat = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(pat)
    step = int(W / 6.5)
    for yy in range(-step, H + step, step):
        for xx in range(-step, W + step, step):
            off = step // 2 if (yy // step) % 2 else 0
            d.polygon(star(xx + off, yy, step * 0.42), outline=GOLD + (22,), width=4)
    return Image.alpha_composite(img.convert("RGBA"), pat)


def window(img, width, radius=20):
    """The screen as a Windows 11 window: small rounded corners, a hairline edge and a soft shadow."""
    h = int(img.height * width / img.width)
    win = img.convert("RGB").resize((width, h), Image.LANCZOS)
    pad = int(width * 0.06)
    out = Image.new("RGBA", (width + 2 * pad, h + 2 * pad), (0, 0, 0, 0))
    sh = Image.new("L", (out.width // 4, out.height // 4), 0)
    ImageDraw.Draw(sh).rounded_rectangle((pad // 4, (pad + pad // 3) // 4, (pad + width) // 4, (pad + h + pad // 3) // 4), radius=radius // 4, fill=165)
    out.paste((0, 0, 0, 255), (0, 0), sh.filter(ImageFilter.GaussianBlur(pad // 8)).resize(out.size))
    mask = Image.new("L", (width, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, width - 1, h - 1), radius=radius, fill=255)
    out.paste(win, (pad, pad), mask)
    ImageDraw.Draw(out).rounded_rectangle((pad, pad, pad + width - 1, pad + h - 1), radius=radius, outline=GOLD + (150,), width=3)
    return out, pad


def wrap(d, text, f, max_w, kw):
    lines, cur = [], ""
    for wd in text.split(" "):
        t = (cur + " " + wd).strip()
        if d.textlength(t, font=f, **kw) <= max_w or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = wd
    return lines + [cur]


def compose(bg, lang, screen, headline, sub, out):
    img = bg.copy()
    d = ImageDraw.Draw(img)
    rtl = lang == "ar"
    kw = {"direction": "rtl", "language": "ar"} if rtl else {}
    margin = int(W * 0.08)
    size_h = 112
    fh = font(lang, True, size_h)
    while max(d.textlength(l, font=fh, **kw) for l in headline.split("\n")) > W - 2 * margin and size_h > 40:
        size_h -= 4
        fh = font(lang, True, size_h)
    y = int(H * 0.045)
    for i, line in enumerate(headline.split("\n")):
        lw = d.textlength(line, font=fh, **kw)
        d.text(((W - lw) / 2, y), line, font=fh, fill=WHITE if i == 0 else GOLD_LIGHT, **kw)
        y += int(size_h * (1.3 if rtl else 1.15))
    fs = font(lang, False, int(size_h * 0.42))
    y += int(size_h * 0.15)
    for line in wrap(d, sub, fs, W - 2 * margin, kw):
        lw = d.textlength(line, font=fs, **kw)
        d.text(((W - lw) / 2, y), line, font=fs, fill=(226, 210, 228), **kw)
        y += int(size_h * 0.58)
    top = y + int(H * 0.03)
    shot = Image.open(os.path.join(SRC, f"{screen}.png"))
    frame, pad = window(shot, int(W * 0.70))
    img.alpha_composite(frame, ((W - frame.width) // 2, top - pad))
    img.convert("RGB").save(out)


def main():
    bg = backdrop()
    for lang in ("en", "ar", "fr"):
        os.makedirs(os.path.join(OUT, lang), exist_ok=True)
        for n, (screen, copy) in enumerate(SLIDES, 1):
            out = os.path.join(OUT, lang, f"{n:02d}-{screen}.png")
            compose(bg, lang, screen, *copy[lang], out)
            print(out)


if __name__ == "__main__":
    main()
