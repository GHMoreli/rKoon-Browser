import base64
import ctypes
import io
import os
import re
import struct
import zipfile
import zlib
from PIL import Image
try:
    import numpy as np
except ImportError:
    np = None

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INSTALL_ROOT = os.environ["LOCALAPPDATA"] + r"\rKoon Browser"
APP_DIR = os.path.join(INSTALL_ROOT, "app")
ASSETS = os.path.join(REPO, "assets")
ILLUST_DIR = os.path.join(REPO, "branding", "rkoon", "illustrations")
NANO_BANANA_DIR = os.path.join(REPO, "branding", "rkoon", "nano_banana")
ICONS_DIR = os.path.join(REPO, "branding", "rkoon", "icons")

_NANO_IMG_CACHE = {}


def read_ico_entries(ico_path):
    data = open(ico_path, "rb").read()
    reserved, itype, count = struct.unpack_from("<HHH", data, 0)
    if reserved != 0 or itype != 1:
        raise ValueError("Invalid ICO header")
    entries = []
    for i in range(count):
        off = 6 + i * 16
        bw, bh, cc, res, planes, bc, size, img_off = struct.unpack_from("<BBBBHHII", data, off)
        entries.append((bw, bh, cc, res, planes, bc, data[img_off : img_off + size]))
    return entries


def make_png_bytes(icon_img, size):
    buf = io.BytesIO()
    icon_img.resize((size, size), Image.LANCZOS).save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def make_svg_wrapper(png_bytes, width, height):
    b64 = base64.b64encode(png_bytes).decode("ascii")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{width}" height="{height}">'
        f'<image href="data:image/png;base64,{b64}" width="{width}" height="{height}" '
        f'preserveAspectRatio="xMidYMid meet"/></svg>'
    ).encode("utf-8")


def load_illust(filename, fallback_bytes=b""):
    p = os.path.join(ILLUST_DIR, filename)
    if os.path.exists(p):
        return open(p, "rb").read()
    return fallback_bytes


def _strip_white_bg_if_opaque(img: Image.Image) -> Image.Image:
    """Auto-strip solid near-white background ONLY if image lacks alpha transparency and corners are near-white (R,G,B > 245)."""
    has_alpha_channel = img.mode in ("RGBA", "LA", "PA") or ("transparency" in img.info)
    rgba = img.convert("RGBA")
    if has_alpha_channel:
        min_a, _ = rgba.getchannel("A").getextrema()
        if min_a < 250:
            return rgba

    w, h = rgba.size
    if w < 2 or h < 2:
        return rgba

    corners = [
        rgba.getpixel((0, 0)),
        rgba.getpixel((w - 1, 0)),
        rgba.getpixel((0, h - 1)),
        rgba.getpixel((w - 1, h - 1)),
    ]
    if not all(r > 245 and g > 245 and b > 245 for r, g, b, _ in corners):
        return rgba

    if np is not None:
        arr = np.array(rgba, dtype=np.float32)
        rgb = arr[:, :, :3]
        cmin = rgb.min(axis=2)
        cmax = rgb.max(axis=2)
        is_near_white = (cmin > 235.0) & ((cmax - cmin) < 28.0)

        # Flood-fill exterior background from all 4 borders so interior white fur/eyes stay opaque
        from collections import deque
        bg = np.zeros((h, w), dtype=bool)
        q = deque()
        for x in range(w):
            if is_near_white[0, x] and not bg[0, x]:
                bg[0, x] = True
                q.append((0, x))
            if is_near_white[h - 1, x] and not bg[h - 1, x]:
                bg[h - 1, x] = True
                q.append((h - 1, x))
        for y in range(1, h - 1):
            if is_near_white[y, 0] and not bg[y, 0]:
                bg[y, 0] = True
                q.append((y, 0))
            if is_near_white[y, w - 1] and not bg[y, w - 1]:
                bg[y, w - 1] = True
                q.append((y, w - 1))

        while q:
            cy, cx = q.popleft()
            if cy > 0 and not bg[cy - 1, cx] and is_near_white[cy - 1, cx]:
                bg[cy - 1, cx] = True
                q.append((cy - 1, cx))
            if cy + 1 < h and not bg[cy + 1, cx] and is_near_white[cy + 1, cx]:
                bg[cy + 1, cx] = True
                q.append((cy + 1, cx))
            if cx > 0 and not bg[cy, cx - 1] and is_near_white[cy, cx - 1]:
                bg[cy, cx - 1] = True
                q.append((cy, cx - 1))
            if cx + 1 < w and not bg[cy, cx + 1] and is_near_white[cy, cx + 1]:
                bg[cy, cx + 1] = True
                q.append((cy, cx + 1))

        # Identify 2px anti-aliased fringe adjacent to exterior background
        fringe = np.zeros((h, w), dtype=bool)
        dil = bg.copy()
        for _ in range(2):
            nxt = dil.copy()
            nxt[1:, :] |= dil[:-1, :]
            nxt[:-1, :] |= dil[1:, :]
            nxt[:, 1:] |= dil[:, :-1]
            nxt[:, :-1] |= dil[:, 1:]
            dil = nxt
        fringe = dil & (~bg) & (cmin > 180.0) & ((cmax - cmin) < 38.0)

        arr[bg, 3] = 0.0
        if np.any(fringe):
            lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
            a_frac = np.clip((250.0 - lum) / (250.0 - 175.0), 0.0, 1.0)
            a_safe = np.maximum(a_frac, 0.03)
            for ch in range(3):
                decontam = np.clip((rgb[:, :, ch] - 255.0 * (1.0 - a_frac)) / a_safe, 0.0, 255.0)
                arr[:, :, ch] = np.where(fringe, decontam, arr[:, :, ch])
            arr[:, :, 3] = np.where(fringe, np.round(a_frac * 255.0), arr[:, :, 3])

        return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")

    # Pure-PIL fallback if numpy unavailable
    px = rgba.load()
    from collections import deque
    bg_set = set()
    q = deque()

    def _near_white(x, y):
        r, g, b, _ = px[x, y]
        return min(r, g, b) > 235 and (max(r, g, b) - min(r, g, b)) < 28

    for x in range(w):
        for y in (0, h - 1):
            if (x, y) not in bg_set and _near_white(x, y):
                bg_set.add((x, y))
                q.append((x, y))
    for y in range(1, h - 1):
        for x in (0, w - 1):
            if (x, y) not in bg_set and _near_white(x, y):
                bg_set.add((x, y))
                q.append((x, y))
    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in bg_set and _near_white(nx, ny):
                bg_set.add((nx, ny))
                q.append((nx, ny))
    for x, y in bg_set:
        r, g, b, _ = px[x, y]
        px[x, y] = (r, g, b, 0)
    return rgba


def _load_nano_image(filename: str):
    if not filename:
        return None
    if filename in _NANO_IMG_CACHE:
        return _NANO_IMG_CACHE[filename]
    p = os.path.join(NANO_BANANA_DIR, filename)
    if not os.path.isfile(p) or os.path.getsize(p) == 0:
        _NANO_IMG_CACHE[filename] = None
        return None
    with Image.open(p) as im:
        im.load()
        processed = _strip_white_bg_if_opaque(im)
    _NANO_IMG_CACHE[filename] = processed
    return processed


def _nano_png_bytes(filename: str, max_w: int = 384, max_h: int = 384):
    im = _load_nano_image(filename)
    if im is None:
        return None
    work = im.copy()
    if work.width > max_w or work.height > max_h:
        work.thumbnail((max_w, max_h), Image.LANCZOS)
    buf = io.BytesIO()
    work.save(buf, format="PNG", optimize=True)
    return buf.getvalue(), work.width, work.height


def _nb_pick_svg(*filenames, svg_w=None, svg_h=None, max_w=384, max_h=384, fallback=b""):
    for fname in filenames:
        res = _nano_png_bytes(fname, max_w=max_w, max_h=max_h)
        if res is not None:
            png_bytes, w, h = res
            return make_svg_wrapper(png_bytes, svg_w or w, svg_h or h)
    return fallback


def _nb_pick_png(*filenames, max_w=256, max_h=256, fallback=b""):
    for fname in filenames:
        res = _nano_png_bytes(fname, max_w=max_w, max_h=max_h)
        if res is not None:
            return res[0]
    return fallback


def _png_to_gif_bytes(rgba_img: Image.Image) -> bytes:
    work = rgba_img.copy()
    work.thumbnail((256, 256), Image.LANCZOS)
    alpha = work.getchannel("A")
    pal = work.convert("RGB").quantize(colors=255, method=Image.Quantize.MEDIANCUT)
    mask = alpha.point(lambda a: 255 if a < 128 else 0)
    pal.paste(255, mask=mask)
    buf = io.BytesIO()
    pal.save(buf, format="GIF", transparency=255, disposal=2, optimize=True)
    return buf.getvalue()


def build_replacements():
    icon_src = Image.open(os.path.join(ASSETS, "rkoon-icon.png")).convert("RGBA")
    darkoon_path = os.path.join(ASSETS, "darkoon-icon.png")
    darkoon_src = Image.open(darkoon_path).convert("RGBA") if os.path.exists(darkoon_path) else icon_src
    wm_src = Image.open(os.path.join(ASSETS, "rkoon-wordmark.png")).convert("RGBA")
    rk_ico_path = os.path.join(ICONS_DIR, "rkoon.ico")
    ico_bytes = open(rk_ico_path if os.path.exists(rk_ico_path) else os.path.join(ASSETS, "rkoon.ico"), "rb").read()

    brand_ftl = (
        "\n"
        "-brand-shorter-name = rKoon\n"
        "-brand-short-name = rKoon\n"
        "-brand-shortcut-name = rKoon\n"
        "-brand-full-name = rKoon Browser\n"
        "-brand-product-name = rKoon\n"
        "-vendor-short-name = rKoon\n"
        'trademarkInfo = { " " }\n'
    ).encode("utf-8")

    brand_props = (
        "\n"
        "brandShorterName=rKoon\n"
        "brandShortName=rKoon\n"
        "brandFullName=rKoon Browser\n"
    ).encode("utf-8")

    logo_192 = make_png_bytes(icon_src, 192)
    logo_384 = make_png_bytes(icon_src, 384)
    dk_192 = make_png_bytes(darkoon_src, 192)
    dk_384 = make_png_bytes(darkoon_src, 384)
    dk_32 = make_png_bytes(darkoon_src, 32)
    wm_buf = io.BytesIO()
    wm_src.save(wm_buf, format="PNG", optimize=True)
    wm_bytes = wm_buf.getvalue()

    wm_svg = make_svg_wrapper(wm_bytes, wm_src.width, wm_src.height)
    logo_svg = make_svg_wrapper(logo_384, 384, 384)
    dk_svg = make_svg_wrapper(dk_32, 32, 32)

    tab_groups_svg = _nb_pick_svg(
        "tab_groups.png",
        svg_w=213,
        svg_h=145,
        max_w=426,
        max_h=290,
        fallback=load_illust("tab-groups.svg", logo_svg),
    )
    avatar_svg = _nb_pick_svg("avatar.png", "portrait.png", fallback=load_illust("raccoon-avatar.svg", logo_svg))
    avatar_circle_svg = _nb_pick_svg("avatar.png", "portrait.png", fallback=load_illust("raccoon-avatar-circle.svg", logo_svg))
    concern_svg = _nb_pick_svg("concern.png", "portrait.png", fallback=load_illust("raccoon-concern.svg", logo_svg))
    ai_svg = _nb_pick_svg("ai.png", "portrait.png", fallback=load_illust("raccoon-ai.svg", logo_svg))
    lock_svg = _nb_pick_svg("lock.png", "portrait.png", fallback=load_illust("raccoon-lock.svg", logo_svg))
    doodle_tail_png = _nb_pick_png("doodle_tail.png", "portrait.png", max_w=256, max_h=256, fallback=load_illust("fox-doodle-tail.png", logo_192))
    doodle_wave_png = _nb_pick_png("doodle_wave.png", "portrait.png", max_w=256, max_h=256, fallback=load_illust("fox-doodle-waving-static.png", logo_192))
    nb_wave_gif_path = os.path.join(NANO_BANANA_DIR, "doodle_wave.gif")
    if os.path.isfile(nb_wave_gif_path) and os.path.getsize(nb_wave_gif_path) > 0:
        doodle_wave_gif = open(nb_wave_gif_path, "rb").read()
    else:
        nb_wave_img = _load_nano_image("doodle_wave.png")
        if nb_wave_img is not None:
            doodle_wave_gif = _png_to_gif_bytes(nb_wave_img)
        else:
            doodle_wave_gif = load_illust("fox-doodle-waving.gif", logo_192)

    return {
        "chrome/pt-BR/locale/branding/brand.properties": brand_props,
        "chrome/en-US/locale/branding/brand.properties": brand_props,
        "localization/pt-BR/branding/brand.ftl": brand_ftl,
        "localization/en-US/branding/brand.ftl": brand_ftl,
        "chrome/browser/content/branding/icon16.png": make_png_bytes(icon_src, 16),
        "chrome/browser/content/branding/icon32.png": make_png_bytes(icon_src, 32),
        "chrome/browser/content/branding/icon48.png": make_png_bytes(icon_src, 48),
        "chrome/browser/content/branding/icon64.png": make_png_bytes(icon_src, 64),
        "chrome/browser/content/branding/icon128.png": make_png_bytes(icon_src, 128),
        "chrome/browser/content/branding/about-logo.png": logo_192,
        "chrome/browser/content/branding/about-logo@2x.png": logo_384,
        "chrome/browser/content/branding/about-logo-private.png": dk_192,
        "chrome/browser/content/branding/about-logo-private@2x.png": dk_384,
        "chrome/browser/content/branding/about.png": logo_192,
        "chrome/browser/content/branding/about-logo.svg": logo_svg,
        "chrome/browser/content/branding/about-wordmark.svg": wm_svg,
        "chrome/browser/content/branding/firefox-wordmark.svg": wm_svg,
        "chrome/browser/content/branding/document.ico": ico_bytes,
        "chrome/browser/content/browser/icons/kit.ico": ico_bytes,
        "chrome/browser/skin/classic/browser/privatebrowsing/favicon.svg": dk_svg,
        "chrome/devtools/skin/images/aboutdebugging-firefox-logo.svg": logo_svg,
        "chrome/browser/skin/classic/browser/illustrations/tab-groups.svg": tab_groups_svg,
        "chrome/browser/skin/classic/browser/fxa/avatar-fox.svg": avatar_svg,
        "chrome/browser/skin/classic/browser/fxa/avatar-fox-circle.svg": avatar_circle_svg,
        "chrome/browser/content/browser/controlcenter/assets/fox-concern.svg": concern_svg,
        "chrome/browser/skin/classic/browser/preferences/fox-ai.svg": ai_svg,
        "chrome/browser/content/browser/asrouter/assets/fox-with-locked-box.svg": lock_svg,
        "chrome/browser/content/activity-stream/data/content/assets/fox-doodle-tail.png": doodle_tail_png,
        "chrome/browser/content/activity-stream/data/content/assets/fox-doodle-waving-static.png": doodle_wave_png,
        "chrome/browser/content/activity-stream/data/content/assets/fox-doodle-waving.gif": doodle_wave_gif,
        "chrome/browser/content/browser/profiles/assets/16_default-favicon.svg": make_svg_wrapper(make_png_bytes(icon_src, 16), 16, 16),
        "chrome/browser/content/browser/profiles/assets/20_default-favicon.svg": make_svg_wrapper(make_png_bytes(icon_src, 20), 20, 20),
        "chrome/browser/content/browser/profiles/assets/48_default-favicon.svg": make_svg_wrapper(make_png_bytes(icon_src, 48), 48, 48),
        "chrome/browser/content/browser/profiles/assets/80_default-favicon.svg": make_svg_wrapper(make_png_bytes(icon_src, 80), 80, 80),
    }


def iter_omni_entries(data):
    """Iterate entries from Mozilla omni.ja (central directory at file start)."""
    # Find end of central directory record from the end
    eocd = data.rfind(b"PK\x05\x06", max(0, len(data) - 65558))
    if eocd != -1:
        cd_offset = struct.unpack_from("<I", data, eocd + 16)[0]
        total_entries = struct.unpack_from("<H", data, eocd + 10)[0]
        pos = cd_offset
        for _ in range(total_entries):
            if data[pos : pos + 4] != b"PK\x01\x02":
                break
            fields = struct.unpack_from("<HHHHHHIIIHHHHHII", data, pos + 4)
            comp, csize, nlen, elen, clen, lhoff = fields[3], fields[7], fields[9], fields[10], fields[11], fields[15]
            name = data[pos + 46 : pos + 46 + nlen].decode("utf-8", errors="replace")
            lh_nlen, lh_elen = struct.unpack_from("<HH", data, lhoff + 26)
            raw = data[lhoff + 30 + lh_nlen + lh_elen : lhoff + 30 + lh_nlen + lh_elen + csize]
            content = zlib.decompress(raw, -15) if comp == 8 else raw
            yield name, content
            pos += 46 + nlen + elen + clen
        return
    raise ValueError("Could not locate EOCD in omni.ja")


def build_fox_replacer_assets():
    icon_src = Image.open(os.path.join(ASSETS, "rkoon-icon.png")).convert("RGBA")
    darkoon_path = os.path.join(ASSETS, "darkoon-icon.png")
    darkoon_src = Image.open(darkoon_path).convert("RGBA") if os.path.exists(darkoon_path) else icon_src
    fallback_rk_png = make_png_bytes(icon_src, 128)
    fallback_dk_png = make_png_bytes(darkoon_src, 128)

    rk_svg_fallback = load_illust("raccoon-portrait.svg", make_svg_wrapper(fallback_rk_png, 128, 128))
    dk_svg_fallback = load_illust("raccoon-dark.svg", make_svg_wrapper(fallback_dk_png, 128, 128))
    lock_svg_fallback = load_illust("raccoon-lock.svg", rk_svg_fallback)
    concern_svg_fallback = load_illust("raccoon-concern.svg", rk_svg_fallback)
    ai_svg_fallback = load_illust("raccoon-ai.svg", rk_svg_fallback)
    avatar_svg_fallback = load_illust("raccoon-avatar.svg", rk_svg_fallback)
    avatar_circle_svg_fallback = load_illust("raccoon-avatar-circle.svg", rk_svg_fallback)

    rk_svg = _nb_pick_svg("portrait.png", fallback=rk_svg_fallback)
    dk_svg = _nb_pick_svg("dark.png", "portrait.png", fallback=dk_svg_fallback)
    lock_svg = _nb_pick_svg("lock.png", "portrait.png", fallback=lock_svg_fallback)
    concern_svg = _nb_pick_svg("concern.png", "portrait.png", fallback=concern_svg_fallback)
    ai_svg = _nb_pick_svg("ai.png", "portrait.png", fallback=ai_svg_fallback)
    avatar_svg = _nb_pick_svg("avatar.png", "portrait.png", fallback=avatar_svg_fallback)
    avatar_circle_svg = _nb_pick_svg("avatar.png", "portrait.png", fallback=avatar_circle_svg_fallback)
    happy_svg = _nb_pick_svg("happy.png", "portrait.png", fallback=rk_svg_fallback)
    sleep_svg = _nb_pick_svg("sleep.png", "portrait.png", fallback=rk_svg_fallback)
    tab_groups_svg = _nb_pick_svg("tab_groups.png", svg_w=213, svg_h=145, max_w=426, max_h=290, fallback=load_illust("tab-groups.svg", rk_svg_fallback))

    rk_png = _nb_pick_png("portrait.png", max_w=128, max_h=128, fallback=fallback_rk_png)
    doodle_tail_png = _nb_pick_png("doodle_tail.png", "portrait.png", max_w=256, max_h=256, fallback=load_illust("fox-doodle-tail.png", fallback_rk_png))
    doodle_wave_png = _nb_pick_png("doodle_wave.png", "portrait.png", max_w=256, max_h=256, fallback=load_illust("fox-doodle-waving-static.png", fallback_rk_png))
    nb_wave_gif_path = os.path.join(NANO_BANANA_DIR, "doodle_wave.gif")
    if os.path.isfile(nb_wave_gif_path) and os.path.getsize(nb_wave_gif_path) > 0:
        doodle_wave_gif = open(nb_wave_gif_path, "rb").read()
    else:
        nb_wave_img = _load_nano_image("doodle_wave.png")
        doodle_wave_gif = _png_to_gif_bytes(nb_wave_img) if nb_wave_img is not None else load_illust("fox-doodle-waving.gif", fallback_rk_png)

    webp_bytes = load_illust("mozilla-logo.webp", rk_png)
    return {
        "rk_svg": rk_svg,
        "dk_svg": dk_svg,
        "lock_svg": lock_svg,
        "concern_svg": concern_svg,
        "ai_svg": ai_svg,
        "avatar_svg": avatar_svg,
        "avatar_circle_svg": avatar_circle_svg,
        "happy_svg": happy_svg,
        "sleep_svg": sleep_svg,
        "tab_groups_svg": tab_groups_svg,
        "rk_png": rk_png,
        "doodle_tail_png": doodle_tail_png,
        "doodle_wave_png": doodle_wave_png,
        "doodle_wave_gif": doodle_wave_gif,
        "webp_bytes": webp_bytes,
    }


def dynamic_browser_replacement(name, assets, root_omni=False):
    nl = name.lower()
    # HARD R1 constraint: Never touch builtin-addons/newtab/
    if "builtin-addons/newtab/" in nl:
        return None
    if nl == "chrome/toolkit/content/global/ml/mozilla-logo.webp":
        return assets["webp_bytes"]
    if nl.endswith((".png", ".gif", ".webp", ".jpg", ".avif")):
        if nl.endswith("fox-doodle-tail.png"):
            return assets["doodle_tail_png"]
        if nl.endswith("fox-doodle-waving-static.png"):
            return assets["doodle_wave_png"]
        if nl.endswith("fox-doodle-waving.gif"):
            return assets["doodle_wave_gif"]
        if any(k in nl for k in ("fox", "kit", "mascot", "doodle", "addons-mozilla")):
            if nl.endswith(".png"):
                return assets["rk_png"]
            if nl.endswith(".webp"):
                return assets["webp_bytes"]
            if nl.endswith(".gif") and "doodle" in nl:
                return assets["doodle_wave_gif"]
        return None
    if not nl.endswith(".svg"):
        return None
    if nl.endswith("illustrations/tab-groups.svg"):
        return assets["tab_groups_svg"]
    if any(k in nl for k in (
        "privatebrowsing/pbm-logo",
        "privatebrowsing/kit-pbw",
        "kit-pbw.svg",
        "pbm-logo.svg",
        "privatebrowsing/fox-tail",
        "privatebrowsing.svg",
        "private-promo-asset.svg",
        "kit-profiles-dark.svg",
    )):
        return assets["dk_svg"]
    if any(k in nl for k in (
        "fox-concern.svg",
        "kit-concerned.svg",
        "kit-unplug-error.svg",
        "aitab-error-kit.svg",
        "kit-tabs-devices-error.svg",
        "sync-illustration-issue.svg",
    )):
        return assets["concern_svg"]
    if any(k in nl for k in (
        "fox-ai.svg",
        "kit-sparkle-ai.svg",
        "kit-meditating.svg",
        "agent-watch-kit.svg",
        "mr-kit-smart-window.svg",
    )):
        return assets["ai_svg"]
    if any(k in nl for k in (
        "fox-with-locked-box.svg",
        "kit-holding-lock.svg",
        "cpm-fox-illustration.svg",
        "br-backup-fox-in-box.svg",
    )):
        return assets["lock_svg"]
    if nl.endswith("avatar-fox-circle.svg"):
        return assets["avatar_circle_svg"]
    if "avatar-fox" in nl:
        return assets["avatar_svg"]
    if any(k in nl for k in (
        "kit-happy.svg",
        "kit-confetti.svg",
        "kit-checkmark",
        "fox-with-checkmark.svg",
        "smiling-fox-icon.svg",
        "br-gratitude-fox-rock.svg",
        "br-kit-with-heart.svg",
        "br-set-default-fox-heart.svg",
    )):
        return assets["happy_svg"]
    if "kit-sleep-inactive.svg" in nl:
        return assets["sleep_svg"]

    if root_omni:
        if any(k in nl for k in ("kit-", "fox-", "default-browser-notification-privacy-image")):
            return assets["rk_svg"]
        return None

    if any(k in nl for k in (
        "kit-", "-kit.", "/kit.", "fox-", "-fox", "fox_", "avatar-fox",
        "sidebar/firefox.svg", "window-firefox.svg", "share-firefox.svg",
        "firefox-enterprise.svg", "logos/firefox.svg", "browsers/firefox.svg",
        "firefox-view.svg",
        "aboutdebugging-firefox", "aboutdebugging-fenix",
        "puzzle-fox.svg", "firefox-mascot", "firefox-motion-head",
        "splash-logo.svg",
        "fxa/sync-illustration", "fxa/sync-promo-",
        "illustrations/market-opt-in.svg",
        "set-default-onboarding.svg", "smart-window-promo-default.svg",
        "extensions-panel-empty-onboarding.svg",
        "onboarding-link-preview-image-longpress.svg",
        "relay-promo.svg", "etp-toggle-promo.svg", "spell-check-promo.svg",
        "mozilla-16.svg", "mozilla-logo.svg", "mozilla-vpn-promo.svg",
        "more-from-mozilla", "cfr-mozilla-vpn-", "vpn-promo-logo.svg",
        "default-browser-notification-privacy-image.svg",
        "kit-signed-out.svg",
    )):
        return assets["rk_svg"]
    return None


def patch_brandings_ftl(content: bytes) -> bytes:
    txt = content.decode("utf-8", errors="replace")
    replacements = {
        "Firefox Monitor": "rKoon Monitor",
        "Mozilla Monitor": "rKoon Monitor",
        "Mozilla VPN": "rKoon VPN",
        "Firefox Profiler": "rKoon Profiler",
        "Firefox Relay": "rKoon Relay",
        "Firefox Enterprise": "rKoon Enterprise",
        "Mozilla Thunderbird": "rKoon Mail",
        "Sugestões Firefox": "Sugestões rKoon",
        "Firefox Suggest": "rKoon Suggest",
        "Página inicial do Firefox": "Página inicial do rKoon",
        "Firefox Home": "rKoon Home",
        "Firefox View": "rKoon View",
        "Firefox Labs": "rKoon Labs",
        "Conta Mozilla": "Conta rKoon",
        "Mozilla account": "rKoon account",
        "Mozilla Account": "rKoon Account",
    }
    for old, new in replacements.items():
        txt = txt.replace(old, new)
    return txt.encode("utf-8")


def _scrub_ftl_rhs(rhs: str) -> str:
    rhs = re.sub(r"https?://[^\s\"'<>]*(?:mozilla\.org|connect\.mozilla\.org|firefoxusercontent\.com)[^\s\"'<>]*", "", rhs, flags=re.IGNORECASE)
    rhs = re.sub(r"\bda\s+Mozilla\b", "do rKoon", rhs, flags=re.IGNORECASE)
    rhs = re.sub(r"(?<!-)\bMozilla\b", "rKoon", rhs)
    rhs = re.sub(r"(?<!-)\bFirefox\b(?![A-Za-z-])", "{ -brand-short-name }", rhs)
    return rhs


def patch_features_ftl(content: bytes) -> bytes:
    txt = content.decode("utf-8", errors="replace")
    # Strip Mozilla Connect / learn-more external links from Labs feature descriptions
    txt = re.sub(r'\s*(?:<br\s*/?>\s*)?<a\s+data-l10n-name="(?:connect|learn-more)"[^>]*>.*?</a>', "", txt, flags=re.IGNORECASE | re.DOTALL)
    txt = _scrub_ftl_rhs(txt)
    return txt.encode("utf-8")


def patch_preferences_ftl(content: bytes) -> bytes:
    txt = content.decode("utf-8", errors="replace")
    txt = txt.replace("Retrieve suggestions from Mozilla as you type", "Retrieve suggestions from rKoon as you type")
    txt = txt.replace("Obter sugestões da Mozilla à medida que você digita", "Obter sugestões do rKoon à medida que você digita")
    txt = re.sub(
        r"pane-experimental-description4\s*=.*?(?=\n[a-zA-Z0-9_-]+\s*=|\Z)",
        (
            "pane-experimental-description4 = Try { -brand-short-name } experimental features. "
            "They are local capabilities that can be toggled at any time.\n"
            if "Give our experimental features a try" in txt
            else "pane-experimental-description4 = Experimente os recursos experimentais do { -brand-short-name }. "
            "Eles são recursos locais que podem ser ativados ou desativados a qualquer momento.\n"
        ),
        txt,
        flags=re.DOTALL,
    )
    # Replace remaining visible Mozilla/Firefox brand text while preserving FTL IDs and -brand-/-firefox* variables
    out_lines = []
    for line in txt.splitlines(keepends=True):
        stripped = line.lstrip()
        if stripped.startswith("#"):
            out_lines.append(line)
        elif "=" in line and not line.startswith((" ", "\t", ".")):
            lhs, rhs = line.split("=", 1)
            out_lines.append(lhs + "=" + _scrub_ftl_rhs(rhs))
        elif stripped.startswith(".") and "=" in line:
            lhs, rhs = line.split("=", 1)
            out_lines.append(lhs + "=" + _scrub_ftl_rhs(rhs))
        elif line.startswith((" ", "\t")) and not stripped.startswith((".", "{", "*", "[")):
            out_lines.append(_scrub_ftl_rhs(line))
        else:
            out_lines.append(line)
    return "".join(out_lines).encode("utf-8")


def patch_generic_ftl(content: bytes) -> bytes:
    txt = content.decode("utf-8", errors="replace")
    out_lines = []
    for line in txt.splitlines(keepends=True):
        stripped = line.lstrip()
        if stripped.startswith("#"):
            out_lines.append(line)
        elif "=" in line and not line.startswith((" ", "\t", ".")):
            lhs, rhs = line.split("=", 1)
            out_lines.append(lhs + "=" + _scrub_ftl_rhs(rhs))
        elif stripped.startswith(".") and "=" in line:
            lhs, rhs = line.split("=", 1)
            out_lines.append(lhs + "=" + _scrub_ftl_rhs(rhs))
        elif line.startswith((" ", "\t")) and not stripped.startswith((".", "{", "*", "[")):
            out_lines.append(_scrub_ftl_rhs(line))
        else:
            out_lines.append(line)
    return "".join(out_lines).encode("utf-8")


def patch_custom_widgets_ftl(content: bytes) -> bytes:
    return patch_generic_ftl(content)


def patch_firefox_labs_mjs(content: bytes) -> bytes:
    txt = content.decode("utf-8", errors="replace")
    # Remove moz-support-link creation in createDescriptionAndReset
    txt = re.sub(
        r'let link = document\.createElement\("a", \{ is: "moz-support-link" \}\);.*?description\.append\(link\);',
        '/* rKoon: support link removed */',
        txt,
        flags=re.DOTALL,
    )
    # Strip external description links (connect.mozilla.org / firefoxusercontent.com / mozilla.org)
    txt = re.sub(
        r'for \(let \[key, value\] of Object\.entries\(\s*optIn\.firefoxLabsDescriptionLinks \?\? \{\}\s*\)\) \{.*?\}',
        '/* rKoon: external Labs links removed */',
        txt,
        flags=re.DOTALL,
    )
    return txt.encode("utf-8")


def patch_about_firefox_mjs(content: bytes) -> bytes:
    txt = content.decode("utf-8", errors="replace")
    txt = txt.replace("https://connect.mozilla.org/", "about:preferences#rkoon")
    txt = re.sub(r"`https://www\.firefox\.com/newsletter/\?[^`]+`", '"about:preferences#rkoon"', txt, flags=re.DOTALL)
    return txt.encode("utf-8")


def patch_sidebar_widget_studio(content: bytes) -> bytes:
    txt = content.decode("utf-8", errors="replace")
    txt = re.sub(
        r'const CUSTOM_WIDGETS_SUPPORT_PAGE\s*=\s*"[^"]*";',
        'const CUSTOM_WIDGETS_SUPPORT_PAGE = "";',
        txt,
    )
    txt = re.sub(
        r'const CUSTOM_WIDGETS_FEEDBACK_URL\s*=\s*\n?\s*"https://connect\.mozilla\.org[^"]*";',
        'const CUSTOM_WIDGETS_FEEDBACK_URL = "";',
        txt,
    )
    txt = txt.replace("https://connect.mozilla.org", "")
    txt = txt.replace(
        "this.menu.append(shareFeedback, about);",
        "/* rKoon: Mozilla feedback/support links removed */",
    )
    return txt.encode("utf-8")


def patch_firefox_labs_sys_mjs(content: bytes) -> bytes:
    """Guarantee all 5 de-Mozillafied Labs features register even on clean profiles without Remote Settings IDB."""
    txt = content.decode("utf-8", errors="replace")
    injection = '''
const RKOON_LOCAL_LABS = [
  {
    slug: "rkoon-labs-ime-search",
    featureId: "urlbar-ime-search",
    varName: "enabled",
    pref: "browser.urlbar.keepPanelOpenDuringImeComposition",
    title: "experimental-features-ime-search",
    description: "experimental-features-ime-search-description",
    group: "experimental-features-group-customize-browsing",
  },
  {
    slug: "rkoon-labs-custom-widgets",
    featureId: "generatedWidgets",
    varName: "enabled",
    pref: "browser.widgets.generated.enabled",
    title: "experimental-features-custom-widgets",
    description: "experimental-features-custom-widgets-description",
    group: "experimental-features-group-customize-browsing",
  },
  {
    slug: "rkoon-labs-tab-notes",
    featureId: "tabNotes",
    varName: "enabled",
    pref: "browser.tabs.notes.enabled",
    title: "experimental-features-tab-notes",
    description: "experimental-features-tab-notes-description",
    group: "experimental-features-group-productivity",
  },
  {
    slug: "rkoon-labs-tab-context-menu",
    featureId: "tabContextMenu",
    varName: "altStructureEnabled",
    pref: "browser.tabs.contextmenu.altstructure.enabled",
    title: "experimental-features-tab-context-menu",
    description: "experimental-features-tab-context-menu-description",
    group: "experimental-features-group-customize-browsing",
  },
  {
    slug: "rkoon-labs-resource-monitor",
    featureId: "resourceMonitor",
    varName: "enabled",
    pref: "browser.resourceMonitor.enabled",
    title: "experimental-features-resource-monitor",
    description: "experimental-features-resource-monitor-description",
    group: "experimental-features-group-productivity",
  },
];

function _rkoonBuildEntry(spec) {
  return {
    source: "rkoon-labs-local",
    recipe: {
      id: spec.slug,
      slug: spec.slug,
      userFacingName: spec.title,
      userFacingDescription: spec.description,
      isFirefoxLabsOptIn: true,
      firefoxLabsTitle: spec.title,
      firefoxLabsDescription: spec.description,
      firefoxLabsDescriptionLinks: {},
      firefoxLabsGroup: spec.group,
      requiresRestart: false,
      featureIds: [spec.featureId],
      branches: [
        {
          slug: "enabled",
          ratio: 1,
          features: [{ featureId: spec.featureId, value: { [spec.varName]: true } }],
        },
      ],
      bucketConfig: {
        randomizationUnit: "normandy_id",
        namespace: "rkoon-labs",
        start: 0,
        count: 10000,
        total: 10000,
      },
    },
  };
}
'''
    if "RKOON_LOCAL_LABS" not in txt:
        txt = txt.replace("export class FirefoxLabs {", injection + "\nexport class FirefoxLabs {", 1)

    old_create = """    const entries = await lazy.ExperimentAPI.manager.getAvailableOptIns();
    return new FirefoxLabs(entries);"""
    new_create = r"""    let entries = [];
    try {
      entries = await lazy.ExperimentAPI.manager.getAvailableOptIns();
    } catch (_) {
      entries = [];
    }
    for (const entry of entries) {
      if (entry?.recipe) {
        entry.recipe.firefoxLabsDescriptionLinks = {};
        if (typeof entry.recipe.userFacingName === "string") {
          entry.recipe.userFacingName = entry.recipe.userFacingName.replace(/\b(Mozilla|Firefox)\b/gi, "rKoon");
        }
        if (typeof entry.recipe.userFacingDescription === "string") {
          entry.recipe.userFacingDescription = entry.recipe.userFacingDescription.replace(/\b(Mozilla|Firefox)\b/gi, "rKoon");
        }
        if (entry.recipe.localizations && typeof entry.recipe.localizations === "object") {
          for (const loc of Object.values(entry.recipe.localizations)) {
            if (loc && typeof loc === "object") {
              for (const [lk, lv] of Object.entries(loc)) {
                if (typeof lv === "string") {
                  loc[lk] = lv
                    .replace(/https?:\/\/[^\s"'<>]*(?:mozilla\.org|firefoxusercontent\.com)[^\s"'<>]*/gi, "")
                    .replace(/\b(Mozilla|Firefox)\b/gi, "rKoon");
                }
              }
            }
          }
        }
      }
    }
    const existingFeatures = new Set();
    for (const entry of entries) {
      for (const fid of entry?.recipe?.featureIds || []) {
        existingFeatures.add(fid);
      }
    }
    for (const spec of RKOON_LOCAL_LABS) {
      let targetEntry = entries.find(e => (e?.recipe?.featureIds || []).includes(spec.featureId));
      if (!targetEntry) {
        targetEntry = _rkoonBuildEntry(spec);
        try {
          lazy.ExperimentAPI.manager.registerOptIn(targetEntry.recipe, targetEntry.source);
        } catch (_) {}
        entries.push(targetEntry);
        existingFeatures.add(spec.featureId);
      }
      try {
        const slug = targetEntry.recipe.slug;
        const stored = lazy.ExperimentAPI.manager.store.get(slug);
        if (!stored && Services.prefs.getBoolPref(spec.pref, false)) {
          await lazy.ExperimentAPI.manager.enroll(
            targetEntry.recipe,
            targetEntry.source,
            { branchSlug: targetEntry.recipe.branches[0].slug }
          );
        }
      } catch (_) {}
    }
    return new FirefoxLabs(entries);"""
    txt = txt.replace(old_create, new_create, 1)

    # Ensure toggling also updates the underlying pref cleanly (overrides user.js defaults)
    old_enroll_ok = """      await lazy.ExperimentAPI.manager.enroll(recipe, source, {
        branchSlug,
        originalPrefValues,
      });"""
    new_enroll_ok = """      await lazy.ExperimentAPI.manager.enroll(recipe, source, {
        branchSlug,
        originalPrefValues,
      });
      for (const spec of RKOON_LOCAL_LABS) {
        if ((recipe.featureIds || []).includes(spec.featureId)) {
          try { Services.prefs.setBoolPref(spec.pref, true); } catch (_) {}
        }
      }"""
    txt = txt.replace(old_enroll_ok, new_enroll_ok, 1)

    old_unenroll_ok = """      lazy.ExperimentAPI.manager.unenroll(
        slug,
        lazy.UnenrollmentCause.fromReason(
          lazy.NimbusTelemetry.UnenrollReason.LABS_OPT_OUT
        )
      );"""
    new_unenroll_ok = """      lazy.ExperimentAPI.manager.unenroll(
        slug,
        lazy.UnenrollmentCause.fromReason(
          lazy.NimbusTelemetry.UnenrollReason.LABS_OPT_OUT
        )
      );
      const entry = this.#optIns.get(slug);
      for (const spec of RKOON_LOCAL_LABS) {
        if ((entry?.recipe?.featureIds || []).includes(spec.featureId)) {
          try { Services.prefs.setBoolPref(spec.pref, false); } catch (_) {}
        }
      }"""
    txt = txt.replace(old_unenroll_ok, new_unenroll_ok, 1)

    return txt.encode("utf-8")


def patch_omni_ja():
    oja = os.path.join(APP_DIR, "browser", "omni.ja")
    orig = oja + ".orig"
    if not os.path.exists(orig):
        print("Backing up browser/omni.ja -> browser/omni.ja.orig")
        os.rename(oja, orig)
    else:
        print("Using existing browser/omni.ja.orig")

    replacements = build_replacements()
    fox_assets = build_fox_replacer_assets()
    data = open(orig, "rb").read()
    replaced = 0
    kept = 0
    tmp_out = oja + ".tmp"

    with zipfile.ZipFile(tmp_out, "w", compression=zipfile.ZIP_STORED) as zout:
        seen = set()
        for name, content in iter_omni_entries(data):
            if name in seen:
                continue
            seen.add(name)
            zi = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_STORED
            nl = name.lower()
            dyn = dynamic_browser_replacement(name, fox_assets, root_omni=False)
            if name in replacements:
                zout.writestr(zi, replacements[name])
                replaced += 1
            elif dyn is not None:
                zout.writestr(zi, dyn)
                replaced += 1
            elif nl.endswith("/browser/preferences/preferences.ftl"):
                zout.writestr(zi, patch_preferences_ftl(content))
                replaced += 1
            elif nl.endswith("/browser/customwidgets.ftl") or nl.endswith("/browser/aifeatures.ftl") or nl.endswith("/browser/preferences/morefrommozilla.ftl"):
                zout.writestr(zi, patch_generic_ftl(content))
                replaced += 1
            elif name == "chrome/browser/content/browser/preferences/config/firefoxLabs.mjs":
                zout.writestr(zi, patch_firefox_labs_mjs(content))
                replaced += 1
            elif name == "chrome/browser/content/browser/preferences/config/about-firefox.mjs":
                zout.writestr(zi, patch_about_firefox_mjs(content))
                replaced += 1
            elif name == "chrome/browser/content/browser/widgets/sidebar-widget-studio.mjs":
                zout.writestr(zi, patch_sidebar_widget_studio(content))
                replaced += 1
            else:
                zout.writestr(zi, content)
                kept += 1

    os.replace(tmp_out, oja)
    print(f"Patched browser/omni.ja: replaced {replaced} branding/fox/l10n files, kept {kept} files ({os.path.getsize(oja)/(1024**2):.1f} MB)")


def patch_root_omni_ja():
    oja = os.path.join(APP_DIR, "omni.ja")
    if not os.path.exists(oja):
        return
    orig = oja + ".orig"
    if not os.path.exists(orig):
        print("Backing up omni.ja -> omni.ja.orig")
        os.rename(oja, orig)
    else:
        print("Using existing omni.ja.orig")

    fox_assets = build_fox_replacer_assets()
    data = open(orig, "rb").read()
    replaced = 0
    kept = 0
    tmp_out = oja + ".tmp"

    with zipfile.ZipFile(tmp_out, "w", compression=zipfile.ZIP_STORED) as zout:
        seen = set()
        for name, content in iter_omni_entries(data):
            if name in seen:
                continue
            seen.add(name)
            zi = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_STORED
            nl = name.lower()
            dyn = dynamic_browser_replacement(name, fox_assets, root_omni=True)
            if dyn is not None:
                zout.writestr(zi, dyn)
                replaced += 1
            elif nl.endswith("/toolkit/branding/brandings.ftl"):
                zout.writestr(zi, patch_brandings_ftl(content))
                replaced += 1
            elif nl.endswith("/toolkit/firefoxlabs/features.ftl"):
                zout.writestr(zi, patch_features_ftl(content))
                replaced += 1
            elif name == "chrome/toolkit/res/nimbus/FirefoxLabs.sys.mjs":
                zout.writestr(zi, patch_firefox_labs_sys_mjs(content))
                replaced += 1
            else:
                zout.writestr(zi, content)
                kept += 1

    os.replace(tmp_out, oja)
    print(f"Patched root omni.ja: replaced {replaced} kit/fox/labs/l10n files, kept {kept} files ({os.path.getsize(oja)/(1024**2):.1f} MB)")


def patch_application_ini():
    ini_path = os.path.join(APP_DIR, "application.ini")
    txt = open(ini_path, "r", encoding="utf-8", errors="replace").read()
    mapping = {
        "Vendor=Mozilla": "Vendor=rKoon",
        "Name=Firefox": "Name=rKoon",
        "RemotingName=firefox-nightly": "RemotingName=rkoon",
        "CodeName=Firefox Nightly": "CodeName=rKoon Browser",
    }
    for old, new in mapping.items():
        txt = txt.replace(old, new)
    txt = re.sub(r"(?m)^Enabled=1$", "Enabled=0", txt)
    txt = re.sub(r"(?m)^ServerURL=.*$", "ServerURL=", txt)
    open(ini_path, "w", encoding="utf-8").write(txt)
    print("Patched application.ini -> rKoon Browser (Crash Reporter disabled)")


def patch_exe_icons():
    exe_path = os.path.join(APP_DIR, "rKoon.exe")
    ico_path = os.path.join(ASSETS, "rkoon.ico")
    entries = read_ico_entries(ico_path)

    # Detect existing language ID for RT_GROUP_ICON 1 and 32512
    lang_map = {1: 1033, 32512: 1033}
    try:
        import pefile
        pe = pefile.PE(exe_path)
        for res_type in pe.DIRECTORY_ENTRY_RESOURCE.entries:
            if res_type.id == 14:  # RT_GROUP_ICON
                for res_id in res_type.directory.entries:
                    if res_id.id in (1, 32512) and res_id.directory.entries:
                        lang_map[res_id.id] = res_id.directory.entries[0].id
        pe.close()
    except Exception as e:
        print("pefile lang inspect warn:", e)

    kernel32 = ctypes.windll.kernel32
    kernel32.BeginUpdateResourceW.argtypes = [ctypes.c_wchar_p, ctypes.c_bool]
    kernel32.BeginUpdateResourceW.restype = ctypes.c_void_p
    kernel32.UpdateResourceW.argtypes = [
        ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
        ctypes.c_ushort, ctypes.c_void_p, ctypes.c_uint,
    ]
    kernel32.UpdateResourceW.restype = ctypes.c_bool
    kernel32.EndUpdateResourceW.argtypes = [ctypes.c_void_p, ctypes.c_bool]
    kernel32.EndUpdateResourceW.restype = ctypes.c_bool

    h_update = kernel32.BeginUpdateResourceW(exe_path, False)
    if not h_update:
        raise OSError(f"BeginUpdateResourceW failed (err={ctypes.GetLastError()})")

    RT_ICON = ctypes.c_void_p(3)
    RT_GROUP_ICON = ctypes.c_void_p(14)

    try:
        base_id = 500
        grp = bytearray(struct.pack("<HHH", 0, 1, len(entries)))
        for idx, (bw, bh, cc, res, planes, bc, img_bytes) in enumerate(entries):
            rid = base_id + idx
            buf = ctypes.create_string_buffer(img_bytes, len(img_bytes))
            for lang in sorted(set(lang_map.values())):
                ok = kernel32.UpdateResourceW(h_update, RT_ICON, ctypes.c_void_p(rid), lang, buf, len(img_bytes))
                if not ok:
                    raise OSError(f"UpdateResourceW RT_ICON {rid} failed (err={ctypes.GetLastError()})")
            grp.extend(struct.pack("<BBBBHHIH", bw, bh, cc, res, planes or 1, bc or 32, len(img_bytes), rid))

        grp_buf = ctypes.create_string_buffer(bytes(grp), len(grp))
        for gid, lang in lang_map.items():
            ok = kernel32.UpdateResourceW(h_update, RT_GROUP_ICON, ctypes.c_void_p(gid), lang, grp_buf, len(grp))
            if not ok:
                raise OSError(f"UpdateResourceW RT_GROUP_ICON {gid} failed (err={ctypes.GetLastError()})")

        if not kernel32.EndUpdateResourceW(h_update, False):
            raise OSError(f"EndUpdateResourceW failed (err={ctypes.GetLastError()})")
        print(f"Patched PE icons in rKoon.exe: {len(entries)} sizes -> group IDs {list(lang_map.keys())}")
    except Exception:
        kernel32.EndUpdateResourceW(h_update, True)
        raise


def main():
    patch_omni_ja()
    patch_root_omni_ja()
    patch_application_ini()
    patch_exe_icons()
    print("Deep branding patch complete.")


if __name__ == "__main__":
    main()
