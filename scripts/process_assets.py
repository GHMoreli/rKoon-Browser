import os
import shutil
from collections import deque
from PIL import Image

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(REPO, "assets", "raw")
OUT_DIR = os.path.join(REPO, "assets")
os.makedirs(RAW_DIR, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)

UPLOAD_WORDMARK = os.environ.get("RKOON_UPLOAD_WORDMARK", os.path.join(RAW_DIR, "rkoon-wordmark.png"))
UPLOAD_WALLPAPER = os.environ.get("RKOON_UPLOAD_WALLPAPER", os.path.join(RAW_DIR, "wallpaper.jpg"))
UPLOAD_ICON = os.environ.get("RKOON_UPLOAD_ICON", os.path.join(RAW_DIR, "rkoon-icon.png"))
UPLOAD_DARKOON_ICON = os.environ.get("RKOON_UPLOAD_DARKOON_ICON", os.path.join(RAW_DIR, "darkoon-icon.png"))
UPLOAD_DARKOON_WORDMARK = os.environ.get("RKOON_UPLOAD_DARKOON_WORDMARK", os.path.join(RAW_DIR, "darkoon-wordmark.png"))
UPLOAD_WALLPAPER_ALT = os.environ.get("RKOON_UPLOAD_WALLPAPER_ALT", os.path.join(RAW_DIR, "wallpaper-alt.jpg"))


def border_flood_alpha(img, thresh=236, feather_thresh=210):
    """Remove ONLY exterior near-white background connected to the outer edges."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    visited = bytearray(w * h)
    q = deque()

    def is_bg(r, g, b):
        return r >= thresh and g >= thresh and b >= thresh and abs(r - g) < 18 and abs(g - b) < 18

    # Seed from all 4 outer borders
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not visited[idx]:
                r, g, b, a = px[x, y]
                if is_bg(r, g, b) or a < 10:
                    visited[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx]:
                r, g, b, a = px[x, y]
                if is_bg(r, g, b) or a < 10:
                    visited[idx] = 1
                    q.append((x, y))

    # BFS exterior flood-fill
    while q:
        cx, cy = q.popleft()
        px[cx, cy] = (0, 0, 0, 0)
        if cx > 0:
            i = cy * w + (cx - 1)
            if not visited[i]:
                r, g, b, a = px[cx - 1, cy]
                if is_bg(r, g, b) or a < 10:
                    visited[i] = 1
                    q.append((cx - 1, cy))
        if cx + 1 < w:
            i = cy * w + (cx + 1)
            if not visited[i]:
                r, g, b, a = px[cx + 1, cy]
                if is_bg(r, g, b) or a < 10:
                    visited[i] = 1
                    q.append((cx + 1, cy))
        if cy > 0:
            i = (cy - 1) * w + cx
            if not visited[i]:
                r, g, b, a = px[cx, cy - 1]
                if is_bg(r, g, b) or a < 10:
                    visited[i] = 1
                    q.append((cx, cy - 1))
        if cy + 1 < h:
            i = (cy + 1) * w + cx
            if not visited[i]:
                r, g, b, a = px[cx, cy + 1]
                if is_bg(r, g, b) or a < 10:
                    visited[i] = 1
                    q.append((cx, cy + 1))

    # Gentle 1px anti-alias feather on pixels directly touching exterior transparency
    to_feather = []
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            idx = y * w + x
            if visited[idx]:
                continue
            touches = (
                visited[idx - 1] or visited[idx + 1]
                or visited[idx - w] or visited[idx + w]
            )
            if touches:
                r, g, b, a = px[x, y]
                lum = (r + g + b) / 3.0
                if lum >= feather_thresh:
                    # Fade out residual white fringe smoothly
                    new_a = int(max(0, min(255, (255 - lum) / max(1, 255 - feather_thresh) * 255)))
                    to_feather.append((x, y, r, g, b, new_a))
    for x, y, r, g, b, new_a in to_feather:
        px[x, y] = (r, g, b, new_a)

    return rgba


def trim_transparent(img, pad=6):
    bbox = img.getbbox()
    if not bbox:
        return img
    x0, y0, x1, y1 = bbox
    w, h = img.size
    return img.crop((max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad)))


def make_square_pad(img, pad_ratio=0.04):
    w, h = img.size
    side = max(w, h)
    pad = int(side * pad_ratio)
    canvas = Image.new("RGBA", (side + 2 * pad, side + 2 * pad), (0, 0, 0, 0))
    canvas.paste(img, ((canvas.width - w) // 2, (canvas.height - h) // 2), img)
    return canvas


def main():
    # Copy originals to assets/raw
    shutil.copy2(UPLOAD_WORDMARK, os.path.join(RAW_DIR, "wordmark.png"))
    shutil.copy2(UPLOAD_WALLPAPER, os.path.join(RAW_DIR, "wallpaper.jpg"))
    shutil.copy2(UPLOAD_ICON, os.path.join(RAW_DIR, "icon.png"))

    # 1. Process Wordmark (exterior flood-fill preserves white letters!)
    wm = Image.open(UPLOAD_WORDMARK)
    wm_rgba = border_flood_alpha(wm, thresh=236, feather_thresh=210)
    wm_trim = trim_transparent(wm_rgba, pad=8)
    # Resize cleanly to max width 960px for crisp lightweight rendering
    if wm_trim.width > 960:
        nh = int(wm_trim.height * (960 / wm_trim.width))
        wm_trim = wm_trim.resize((960, nh), Image.LANCZOS)
    wm_out = os.path.join(OUT_DIR, "rkoon-wordmark.png")
    wm_trim.save(wm_out, "PNG", optimize=True)
    print(f"Wordmark saved: {wm_out} ({wm_trim.size})")

    # 2. Process Icon (exterior flood-fill preserves white raccoon fur!)
    ic = Image.open(UPLOAD_ICON)
    ic_rgba = border_flood_alpha(ic, thresh=236, feather_thresh=210)
    ic_trim = trim_transparent(ic_rgba, pad=4)
    ic_sq = make_square_pad(ic_trim, pad_ratio=0.04)
    ic_512 = ic_sq.resize((512, 512), Image.LANCZOS)
    ic_out = os.path.join(OUT_DIR, "rkoon-icon.png")
    ic_512.save(ic_out, "PNG", optimize=True)
    print(f"Icon PNG saved: {ic_out} ({ic_512.size})")

    # Generate multi-resolution Windows .ico
    ico_out = os.path.join(OUT_DIR, "rkoon.ico")
    sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    ic_512.save(ico_out, format="ICO", sizes=sizes)
    print(f"Icon ICO saved: {ico_out} ({os.path.getsize(ico_out)} bytes)")

    # 3. Wallpaper copy
    wp_out = os.path.join(OUT_DIR, "wallpaper.jpg")
    shutil.copy2(UPLOAD_WALLPAPER, wp_out)
    wp_img = Image.open(wp_out)
    print(f"Wallpaper saved: {wp_out} ({wp_img.size})")

    # 4. Process DarKoon Icon (detective raccoon in fedora, monochrome)
    shutil.copy2(UPLOAD_DARKOON_ICON, os.path.join(RAW_DIR, "darkoon-icon.png"))
    shutil.copy2(UPLOAD_DARKOON_WORDMARK, os.path.join(RAW_DIR, "darkoon-wordmark.png"))
    shutil.copy2(UPLOAD_WALLPAPER_ALT, os.path.join(RAW_DIR, "wallpaper-ref.jpg"))

    dk_ic = Image.open(UPLOAD_DARKOON_ICON)
    dk_rgba = border_flood_alpha(dk_ic, thresh=236, feather_thresh=210)
    dk_trim = trim_transparent(dk_rgba, pad=4)
    dk_sq = make_square_pad(dk_trim, pad_ratio=0.04)
    dk_512 = dk_sq.resize((512, 512), Image.LANCZOS)
    dk_out = os.path.join(OUT_DIR, "darkoon-icon.png")
    dk_512.save(dk_out, "PNG", optimize=True)
    print(f"DarKoon icon PNG saved: {dk_out} ({dk_512.size})")

    pb_ico_out = os.path.join(OUT_DIR, "pbmode.ico")
    dk_512.save(pb_ico_out, format="ICO", sizes=sizes)
    print(f"DarKoon pbmode ICO saved: {pb_ico_out} ({os.path.getsize(pb_ico_out)} bytes)")

    # 5. Process DarKoon Wordmark
    dk_wm = Image.open(UPLOAD_DARKOON_WORDMARK)
    dk_wm_rgba = border_flood_alpha(dk_wm, thresh=236, feather_thresh=210)
    dk_wm_trim = trim_transparent(dk_wm_rgba, pad=8)
    if dk_wm_trim.width > 960:
        nh = int(dk_wm_trim.height * (960 / dk_wm_trim.width))
        dk_wm_trim = dk_wm_trim.resize((960, nh), Image.LANCZOS)
    dk_wm_out = os.path.join(OUT_DIR, "darkoon-wordmark.png")
    dk_wm_trim.save(dk_wm_out, "PNG", optimize=True)
    print(f"DarKoon wordmark saved: {dk_wm_out} ({dk_wm_trim.size})")


if __name__ == "__main__":
    main()
