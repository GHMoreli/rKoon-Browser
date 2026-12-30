"""Generate complete branding/rkoon/ directory (rKoon + DarKoon) and 6 official wallpapers."""
import base64
import io
import os
import shutil
from pathlib import Path
from PIL import Image, ImageDraw

REPO = Path(__file__).resolve().parent.parent
ASSETS = REPO / "assets"
BRAND = REPO / "branding" / "rkoon"
CONTENT = BRAND / "content"
ICONS = BRAND / "icons"
ILLUST = BRAND / "illustrations"
SOURCE = BRAND / "source"
WALLPAPERS = BRAND / "wallpapers"
LOCALES_PT = BRAND / "locales" / "pt-BR"
LOCALES_EN = BRAND / "locales" / "en-US"

for d in (CONTENT, ICONS, ILLUST, SOURCE, WALLPAPERS, LOCALES_PT, LOCALES_EN):
    d.mkdir(parents=True, exist_ok=True)


def svg_wrap(png_path: Path, width: int, height: int) -> str:
    b64 = base64.b64encode(png_path.read_bytes()).decode("ascii")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{width}" height="{height}">'
        f'<image href="data:image/png;base64,{b64}" width="{width}" height="{height}" '
        f'preserveAspectRatio="xMidYMid meet"/></svg>\n'
    )


def make_nsis_bmp(icon: Image.Image, width: int, height: int, logo_size: int, out_path: Path) -> None:
    canvas = Image.new("RGB", (width, height), (14, 14, 17))
    resized = icon.resize((logo_size, logo_size), Image.Resampling.LANCZOS)
    pos = ((width - logo_size) // 2, (height - logo_size) // 2)
    canvas.paste(resized, pos, resized)
    canvas.save(out_path, format="BMP")


def write_configure_and_locales() -> None:
    (BRAND / "configure.sh").write_text(
        'MOZ_APP_DISPLAYNAME="rKoon"\n'
        'MOZ_APP_REMOTINGNAME="rkoon"\n'
        'MOZ_APP_VENDOR="rKoon Community"\n'
        'MOZ_APP_PROFILE="rKoon"\n'
        'MOZ_APP_ID="{f4a2e6d1-8c3b-4f7a-9b2d-rk00nbrowser}"\n',
        encoding="utf-8",
    )
    brand_ftl = (
        "-brand-shorter-name = rKoon\n"
        "-brand-short-name = rKoon\n"
        "-brand-shortcut-name = rKoon\n"
        "-brand-full-name = rKoon Browser\n"
        "-brand-product-name = rKoon\n"
        "-vendor-short-name = rKoon Community\n"
        'trademarkInfo = { " " }\n'
    )
    brand_dtd = (
        '<!ENTITY brandShorterName "rKoon">\n'
        '<!ENTITY brandShortName "rKoon">\n'
        '<!ENTITY brandFullName "rKoon Browser">\n'
        '<!ENTITY vendorShortName "rKoon Community">\n'
        '<!ENTITY trademarkInfo.part1 " ">\n'
    )
    brand_props = (
        "brandShorterName=rKoon\n"
        "brandShortName=rKoon\n"
        "brandFullName=rKoon Browser\n"
        "vendorShortName=rKoon Community\n"
    )
    for loc_dir in (LOCALES_PT, LOCALES_EN):
        (loc_dir / "brand.ftl").write_text(brand_ftl, encoding="utf-8")
        (loc_dir / "brand.dtd").write_text(brand_dtd, encoding="utf-8")
        (loc_dir / "brand.properties").write_text(brand_props, encoding="utf-8")


def write_small_svgs() -> None:
    rkoon_small = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none">'
        '<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.6"/>'
        '<path d="M6.5 9.5L8 5.2l3 2.1h2l3-2.1 1.5 4.3c.8 1.5.7 3.8-.6 5.2-1.4 1.6-3.1 2.5-4.9 2.5s-3.5-.9-4.9-2.5c-1.3-1.4-1.4-3.7-.6-5.2z" '
        'stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>'
        '<path d="M7.6 11.4c1.3-.8 2.8-.6 3.5.3M16.4 11.4c-1.3-.8-2.8-.6-3.5.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'
        '<circle cx="12" cy="14.2" r="1" fill="currentColor"/>'
        '</svg>\n'
    )
    darkoon_small = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none">'
        '<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.6" fill="#0d0d10"/>'
        '<path d="M5 10.6h14M7.2 10.6l1.3-4.3 3.5 1.1 3.5-1.1 1.3 4.3" stroke="#f4f4f6" stroke-width="1.5" stroke-linejoin="round"/>'
        '<path d="M7.4 12.8c1.5-.9 3.1-.5 3.8.5M16.6 12.8c-1.5-.9-3.1-.5-3.8.5" stroke="#f4f4f6" stroke-width="1.6" stroke-linecap="round"/>'
        '<path d="M12 15.8l-1.1 1.2h2.2z" fill="#f4f4f6"/>'
        '</svg>\n'
    )
    (SOURCE / "rkoon-small.svg").write_text(rkoon_small, encoding="utf-8")
    (SOURCE / "darkoon-small.svg").write_text(darkoon_small, encoding="utf-8")


def write_monochrome_illustrations(master: Image.Image, darkoon: Image.Image) -> None:
    """Generate minimalist monochrome raccoon SVGs and raster/animated replacements."""
    # 1. Semantic tab-groups.svg (213x145) — minimalist monochrome raccoon organizing 4 rounded tab cards
    tab_groups_svg = '''<svg xmlns="http://www.w3.org/2000/svg" width="213" height="145" viewBox="0 0 213 145" fill="none">
  <defs>
    <linearGradient id="rk-card-bg" x1="58" y1="18" x2="170" y2="144" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#27272d"/>
      <stop offset="100%" stop-color="#141418"/>
    </linearGradient>
    <linearGradient id="rk-inner-bg" x1="64" y1="38" x2="163" y2="140" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1a1a20"/>
      <stop offset="100%" stop-color="#101014"/>
    </linearGradient>
    <linearGradient id="rk-fur" x1="12" y1="14" x2="62" y2="138" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#d4d4d8"/>
      <stop offset="100%" stop-color="#71717a"/>
    </linearGradient>
    <linearGradient id="rk-tail" x1="168" y1="24" x2="210" y2="128" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#a1a1aa"/>
      <stop offset="100%" stop-color="#3f3f46"/>
    </linearGradient>
  </defs>

  <!-- Ringed monochrome raccoon tail curving around right side of the tab group card -->
  <path d="M167 128c14-1 26-8 34-21 9-15 9-36-2-54-7-11-16-20-16-29 0-5 4-9 8-11-10-2-21 3-26 12-7 11-7 28-1 43 4 10 9 19 9 29v31z" fill="url(#rk-tail)" stroke="#18181b" stroke-width="1.5"/>
  <path d="M174 44c6-2 13 0 18 4M177 62c8-2 16 1 22 6M178 81c9-2 17 1 23 6M174 100c9-1 17 1 22 5" stroke="#18181b" stroke-width="4.5" stroke-linecap="round"/>

  <!-- Raccoon body & head peeking from left side of window frame -->
  <path d="M15 26l3-15c.5-2.6 3.6-3.6 5.6-1.8L34 19l8-9c1.8-2 5-1.2 5.7 1.4l3.5 14c7 4 11 11 11 20v76c0 10-7 18-17 19H23c-11-1-17-9-16-21 1-14 4-23 3-37-1-12-4-23 0-35 1-8 3-15 5-21z" fill="url(#rk-fur)" stroke="#18181b" stroke-width="1.6" stroke-linejoin="round"/>
  <!-- Inner ears -->
  <path d="M20 22l2-9 7 7zM43 21l2-8 4 8z" fill="#18181b"/>
  <!-- Bandit mask -->
  <path d="M14 41c4-4 11-4 16 0 2 1.6 3 3.5 4 5.5 2-2 4-4 7-5 5-2 11 0 14 4 2 3 1 8-3 10-5 2.5-11 2-15-1-1.5-1-2.5-1-4 0-4 3-10 3.5-15 1-4-2-6-6.5-4-10.5z" fill="#18181b"/>
  <!-- Eyes -->
  <circle cx="25" cy="45.5" r="2.3" fill="#f4f4f6"/>
  <circle cx="44" cy="44.5" r="2.3" fill="#f4f4f6"/>
  <circle cx="25.6" cy="45" r="0.8" fill="#18181b"/>
  <circle cx="44.6" cy="44" r="0.8" fill="#18181b"/>
  <!-- Muzzle & nose -->
  <ellipse cx="35" cy="54" rx="8.5" ry="6" fill="#f4f4f6"/>
  <ellipse cx="35" cy="52.5" rx="3" ry="2" fill="#18181b"/>
  <path d="M32 56c1.5 1.5 4.5 1.5 6 0" stroke="#18181b" stroke-width="1.4" stroke-linecap="round"/>

  <!-- Main rounded tab-group window frame -->
  <rect x="59" y="19" width="109" height="124" rx="8" fill="url(#rk-card-bg)" stroke="#52525b" stroke-width="1.5"/>
  <!-- Window header dots -->
  <circle cx="69" cy="29" r="2.2" fill="#71717a"/>
  <circle cx="77" cy="29" r="2.2" fill="#52525b"/>
  <circle cx="85" cy="29" r="2.2" fill="#3f3f46"/>
  <rect x="95" y="26.5" width="46" height="5" rx="2.5" fill="#3f3f46"/>

  <!-- Inner workspace holding 4 rounded tab cards -->
  <rect x="64.5" y="38.5" width="98" height="99" rx="5.5" fill="url(#rk-inner-bg)" stroke="#2e2e36" stroke-width="1"/>

  <!-- Card 1 (top-left) -->
  <rect x="69.5" y="44" width="41.5" height="42.5" rx="5.5" fill="#27272e" stroke="#71717a" stroke-width="1.1"/>
  <rect x="75" y="50" width="16" height="3.5" rx="1.75" fill="#e4e4e7"/>
  <rect x="75" y="57" width="30" height="3" rx="1.5" fill="#52525b"/>
  <rect x="75" y="63" width="24" height="3" rx="1.5" fill="#3f3f46"/>
  <rect x="75" y="71" width="30" height="9" rx="3" fill="#18181c"/>

  <!-- Card 2 (top-right) -->
  <rect x="116" y="44" width="41.5" height="42.5" rx="5.5" fill="#1f1f25" stroke="#52525b" stroke-width="1.1"/>
  <circle cx="125" cy="53" r="3.5" fill="#d4d4d8"/>
  <rect x="132" y="51.2" width="19" height="3.5" rx="1.75" fill="#a1a1aa"/>
  <rect x="121.5" y="61" width="30" height="3" rx="1.5" fill="#52525b"/>
  <rect x="121.5" y="67" width="22" height="3" rx="1.5" fill="#3f3f46"/>
  <rect x="121.5" y="74" width="30" height="6" rx="2.5" fill="#2e2e38"/>

  <!-- Card 3 (bottom-left) -->
  <rect x="69.5" y="91.5" width="41.5" height="42.5" rx="5.5" fill="#1f1f25" stroke="#52525b" stroke-width="1.1"/>
  <rect x="75" y="97.5" width="22" height="3.5" rx="1.75" fill="#d4d4d8"/>
  <rect x="75" y="104.5" width="30" height="12" rx="3" fill="#2c2c34"/>
  <rect x="75" y="120.5" width="18" height="3" rx="1.5" fill="#52525b"/>

  <!-- Card 4 (bottom-right) -->
  <rect x="116" y="91.5" width="41.5" height="42.5" rx="5.5" fill="#2c2c34" stroke="#a1a1aa" stroke-width="1.1"/>
  <rect x="121.5" y="97.5" width="30" height="16" rx="3.5" fill="#141418"/>
  <path d="M127 109l5-6 4 4 4-3 5 5" stroke="#d4d4d8" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="121.5" y="118" width="25" height="3.5" rx="1.75" fill="#e4e4e7"/>
  <rect x="121.5" y="124.5" width="18" height="3" rx="1.5" fill="#71717a"/>

  <!-- Raccoon paws gripping the left side of the tab group card -->
  <rect x="52" y="72" width="13" height="8" rx="4" fill="#d4d4d8" stroke="#18181b" stroke-width="1.4"/>
  <rect x="52" y="103" width="13" height="8" rx="4" fill="#d4d4d8" stroke="#18181b" stroke-width="1.4"/>
</svg>
'''
    (ILLUST / "tab-groups.svg").write_text(tab_groups_svg, encoding="utf-8")

    # 2. 16x16 context-fill monochrome raccoon avatar icons (for FxA toolbar menu button & profile UI)
    avatar_svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" '
        'fill="context-fill" fill-opacity="context-fill-opacity">'
        '<path d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm0 1.4a6.6 6.6 0 0 1 4.8 11.1c-.6-.9-1.7-1.5-2.9-1.7.7-.7 1.2-1.7 1.2-2.9 '
        '0-.8-.2-1.6-.6-2.2l.4-2a.5.5 0 0 0-.8-.5L8.7 4.4a4 4 0 0 0-1.4 0L5.9 3.2a.5.5 0 0 0-.8.5l.4 2c-.4.6-.6 1.4-.6 2.2 '
        '0 1.2.5 2.2 1.2 2.9-1.2.2-2.3.8-2.9 1.7A6.6 6.6 0 0 1 8 1.4zm-1.4 5.9a.7.7 0 1 1 0 1.4.7.7 0 0 1 0-1.4zm2.8 0a.7.7 0 1 1 0 1.4.7.7 0 0 1 0-1.4zm-1.4 2c.5 0 .9.3.9.7s-.4.8-.9.8-.9-.4-.9-.8.4-.7.9-.7z"/>'
        '</svg>\n'
    )
    avatar_circle_svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" '
        'fill="context-fill" fill-opacity="context-fill-opacity">'
        '<path d="M8 1.5c3.584 0 6.5 2.916 6.5 6.5 0 .273-.022.541-.055.806.183-.024.365-.056.555-.056.328 0 .644.046.951.116A8 8 0 1 0 8 16c1.218 0 2.367-.28 3.4-.767a4.226 4.226 0 0 1-.565-1.393A6.455 6.455 0 0 1 8 14.5 6.508 6.508 0 0 1 1.5 8c0-3.584 2.916-6.5 6.5-6.5z"/>'
        '<path d="M5.1 3.4a.45.45 0 0 1 .76-.3l1.3 1.15c.54-.12 1.14-.12 1.68 0l1.3-1.15a.45.45 0 0 1 .76.3l-.35 2.05c.55.75.85 1.65.85 2.55 0 2-1.5 3.6-3.4 3.6S4.6 10 4.6 8c0-.9.3-1.8.85-2.55L5.1 3.4zm1.4 3.9a.7.7 0 1 0 0 1.4.7.7 0 0 0 0-1.4zm3 0a.7.7 0 1 0 0 1.4.7.7 0 0 0 0-1.4zm-1.5 2c-.5 0-.85.3-.85.65s.35.65.85.65.85-.3.85-.65-.35-.65-.85-.65z"/>'
        '</svg>\n'
    )
    (ILLUST / "raccoon-avatar.svg").write_text(avatar_svg, encoding="utf-8")
    (ILLUST / "raccoon-avatar-circle.svg").write_text(avatar_circle_svg, encoding="utf-8")

    # 3. Clean minimalist monochrome vector raccoon illustrations (128x128)
    def make_raccoon_emblem_svg(dark: bool = False, badge: str = "") -> str:
        ring = "#27272a" if not dark else "#3f3f46"
        bg = "#141418" if not dark else "#070709"
        fur = "#d4d4d8" if not dark else "#a1a1aa"
        mask = "#111115"
        eye = "#ffffff"
        badge_svg = ""
        if badge == "lock":
            badge_svg = (
                '<g transform="translate(86 84)">'
                '<circle cx="16" cy="16" r="16" fill="#18181c" stroke="#71717a" stroke-width="1.8"/>'
                '<rect x="9" y="15" width="14" height="10" rx="2.2" fill="#e4e4e7"/>'
                '<path d="M12 15v-3a4 4 0 0 1 8 0v3" stroke="#e4e4e7" stroke-width="2" fill="none"/>'
                '</g>'
            )
        elif badge == "concern":
            badge_svg = (
                '<g transform="translate(86 84)">'
                '<circle cx="16" cy="16" r="16" fill="#18181c" stroke="#a1a1aa" stroke-width="1.8"/>'
                '<path d="M16 9v8" stroke="#f4f4f6" stroke-width="2.4" stroke-linecap="round"/>'
                '<circle cx="16" cy="21.5" r="1.5" fill="#f4f4f6"/>'
                '</g>'
            )
        elif badge == "ai":
            badge_svg = (
                '<g transform="translate(86 14)">'
                '<path d="M14 2l2.6 7.4L24 12l-7.4 2.6L14 22l-2.6-7.4L4 12l7.4-2.6z" fill="#e4e4e7"/>'
                '<path d="M26 20l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="#a1a1aa"/>'
                '</g>'
            )
        return (
            '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" fill="none">'
            f'<circle cx="64" cy="64" r="56" fill="{bg}" stroke="{ring}" stroke-width="2.5"/>'
            f'<circle cx="64" cy="64" r="48" stroke="{ring}" stroke-width="1" stroke-dasharray="4 5"/>'
            # Ears
            f'<path d="M32 50l6-22 18 13h16l18-13 6 22c7 11 5 28-5 38-8 8-18 13-27 13s-19-5-27-13c-10-10-12-27-5-38z" fill="{fur}" stroke="#18181b" stroke-width="2.2" stroke-linejoin="round"/>'
            '<path d="M38 45l3-11 9 7zM90 45l-3-11-9 7z" fill="#18181b"/>'
            # Bandit eye mask
            f'<path d="M33 61c5-7 15-7 23-1 3 2.5 5 5 8 5s5-2.5 8-5c8-6 18-6 23 1 3 5 1 12-5 15-8 4-17 3-22-2-2.5-2-5.5-2-8 0-5 5-14 6-22 2-6-3-8-10-5-15z" fill="{mask}"/>'
            # Eyes
            f'<circle cx="48" cy="65" r="3.6" fill="{eye}"/>'
            f'<circle cx="80" cy="65" r="3.6" fill="{eye}"/>'
            '<circle cx="49" cy="64.5" r="1.3" fill="#111115"/>'
            '<circle cx="81" cy="64.5" r="1.3" fill="#111115"/>'
            # Muzzle + nose
            '<ellipse cx="64" cy="79" rx="14" ry="10" fill="#f4f4f6"/>'
            '<ellipse cx="64" cy="76.5" rx="4.5" ry="3" fill="#111115"/>'
            '<path d="M58.5 82.5c3 2.5 8 2.5 11 0" stroke="#111115" stroke-width="2" stroke-linecap="round"/>'
            f'{badge_svg}'
            '</svg>\n'
        )

    (ILLUST / "raccoon-portrait.svg").write_text(make_raccoon_emblem_svg(dark=False), encoding="utf-8")
    (ILLUST / "raccoon-dark.svg").write_text(make_raccoon_emblem_svg(dark=True), encoding="utf-8")
    (ILLUST / "raccoon-lock.svg").write_text(make_raccoon_emblem_svg(dark=False, badge="lock"), encoding="utf-8")
    (ILLUST / "raccoon-concern.svg").write_text(make_raccoon_emblem_svg(dark=False, badge="concern"), encoding="utf-8")
    (ILLUST / "raccoon-ai.svg").write_text(make_raccoon_emblem_svg(dark=False, badge="ai"), encoding="utf-8")

    # 4. Monochrome raster & animated assets matching Firefox's exact asset dimensions
    def render_monochrome_doodle(w: int, h: int, wave_angle: int = 0) -> Image.Image:
        img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        cx, cy = w // 2, h // 2 + 8
        r = min(w, h) // 3
        # Ringed tail on right
        tx = cx + r - 4
        ty = cy + 6 + (wave_angle // 2)
        d.ellipse((tx, ty - r // 2, tx + r + 8, ty + r // 2), fill=(113, 113, 122, 235), outline=(24, 24, 27, 255), width=2)
        d.line((tx + 8, ty - 6, tx + r, ty + 6), fill=(24, 24, 27, 255), width=3)
        # Ears
        d.polygon([(cx - r + 4, cy - r + 6), (cx - r + 10, cy - r - 14), (cx - 4, cy - r + 2)], fill=(212, 212, 216, 255), outline=(24, 24, 27, 255))
        d.polygon([(cx + r - 4, cy - r + 6), (cx + r - 10, cy - r - 14), (cx + 4, cy - r + 2)], fill=(212, 212, 216, 255), outline=(24, 24, 27, 255))
        # Head
        d.ellipse((cx - r, cy - r, cx + r, cy + r - 4), fill=(212, 212, 216, 255), outline=(24, 24, 27, 255), width=2)
        # Bandit mask
        d.rounded_rectangle((cx - r + 6, cy - 10, cx - 3, cy + 7), radius=6, fill=(20, 20, 24, 255))
        d.rounded_rectangle((cx + 3, cy - 10, cx + r - 6, cy + 7), radius=6, fill=(20, 20, 24, 255))
        # Eyes
        d.ellipse((cx - r // 2 - 3, cy - 5, cx - r // 2 + 3, cy + 1), fill=(250, 250, 250, 255))
        d.ellipse((cx + r // 2 - 3, cy - 5, cx + r // 2 + 3, cy + 1), fill=(250, 250, 250, 255))
        # Muzzle & nose
        d.ellipse((cx - 10, cy + 4, cx + 10, cy + 18), fill=(244, 244, 246, 255))
        d.ellipse((cx - 4, cy + 7, cx + 4, cy + 13), fill=(20, 20, 24, 255))
        # Waving paw on left
        px = cx - r - 10
        py = cy + 2 - wave_angle
        d.ellipse((px, py, px + 14, py + 12), fill=(228, 228, 231, 255), outline=(24, 24, 27, 255), width=2)
        return img

    # fox-doodle-tail.png (308x144)
    tail_img = Image.new("RGBA", (308, 144), (0, 0, 0, 0))
    mini = master.resize((112, 112), Image.Resampling.LANCZOS)
    tail_img.paste(mini, (18, 16), mini)
    d_tail = ImageDraw.Draw(tail_img)
    for idx, (rx, rw, shade) in enumerate([(134, 48, 180), (176, 44, 90), (214, 40, 190), (248, 36, 65)]):
        d_tail.rounded_rectangle((rx, 54 + (idx % 2) * 4, rx + rw, 92 - (idx % 2) * 3), radius=16, fill=(shade, shade, shade + 4, 235), outline=(20, 20, 24, 255), width=2)
    tail_img.save(ILLUST / "fox-doodle-tail.png", format="PNG", optimize=True)

    # fox-doodle-waving-static.png (157x125)
    render_monochrome_doodle(157, 125, wave_angle=4).save(ILLUST / "fox-doodle-waving-static.png", format="PNG", optimize=True)

    # fox-doodle-waving.gif (220x173, 6-frame gentle monochrome wave)
    gif_frames = [
        render_monochrome_doodle(220, 173, wave_angle=ang).convert("P", palette=Image.Palette.ADAPTIVE, colors=64)
        for ang in (0, 4, 8, 10, 8, 4)
    ]
    gif_frames[0].save(
        ILLUST / "fox-doodle-waving.gif",
        save_all=True,
        append_images=gif_frames[1:],
        duration=130,
        loop=0,
        disposal=2,
    )

    # mozilla-logo.webp (200x200) -> monochrome rKoon icon
    master.resize((200, 200), Image.Resampling.LANCZOS).convert("RGB").save(ILLUST / "mozilla-logo.webp", format="WEBP", quality=92)


def write_wallpapers() -> None:
    # 1. Official Noir Mountains (uploaded by user)
    shutil.copy2(ASSETS / "wallpaper.jpg", WALLPAPERS / "noir-mountains.jpg")

    # 2. Obsidian Emblem
    (WALLPAPERS / "obsidian-emblem.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">'
        '<defs><radialGradient id="g" cx="50%" cy="46%" r="65%">'
        '<stop offset="0%" stop-color="#1c1c22"/><stop offset="55%" stop-color="#0d0d10"/>'
        '<stop offset="100%" stop-color="#060608"/></radialGradient></defs>'
        '<rect width="1920" height="1080" fill="url(#g)"/>'
        '<g opacity="0.065" stroke="#f4f4f6" fill="none" stroke-width="3" transform="translate(960 540)">'
        '<circle r="280"/><circle r="220" stroke-dasharray="10 14"/>'
        '<path d="M-125 -55 L-90 -155 L-18 -100 L18 -100 L90 -155 L125 -55 C140 -10 120 65 0 130 C-120 65 -140 -10 -125 -55 Z"/>'
        '<path d="M-95 -12 Q-45 -48 -18 -5 M95 -12 Q45 -48 18 -5" stroke-width="10" stroke-linecap="round"/>'
        '<circle cy="44" r="14" fill="#f4f4f6"/>'
        '</g></svg>\n',
        encoding="utf-8",
    )

    # 3. AMOLED Pure Void
    (WALLPAPERS / "amoled-void.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">'
        '<rect width="1920" height="1080" fill="#000000"/>'
        '<g opacity="0.08" stroke="#ffffff" fill="none" stroke-width="1.5" transform="translate(960 560)">'
        '<circle r="240"/><circle r="310" stroke-dasharray="2 16"/>'
        '</g></svg>\n',
        encoding="utf-8",
    )

    # 4. Topographic Graphite
    lines = []
    for i in range(18):
        y = 110 + i * 52
        amp = 28 + (i % 4) * 14
        op = f"{0.045 + (i % 3) * 0.02:.3f}"
        lines.append(
            f'<path d="M-40 {y} C 380 {y - amp}, 740 {y + amp}, 1120 {y - amp // 2} '
            f'S 1620 {y + amp}, 1960 {y - 12}" stroke="#e4e4e7" stroke-opacity="{op}" '
            f'stroke-width="1.4" fill="none"/>'
        )
    (WALLPAPERS / "topographic-graphite.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">'
        '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0%" stop-color="#0b0b0e"/><stop offset="100%" stop-color="#141418"/>'
        '</linearGradient></defs>'
        '<rect width="1920" height="1080" fill="url(#bg)"/>'
        + "".join(lines)
        + '</svg>\n',
        encoding="utf-8",
    )

    # 5. Night Alley Noir
    (WALLPAPERS / "night-alley-noir.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">'
        '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0%" stop-color="#050507"/><stop offset="65%" stop-color="#121216"/>'
        '<stop offset="100%" stop-color="#09090b"/></linearGradient>'
        '<radialGradient id="fog" cx="50%" cy="62%" r="45%">'
        '<stop offset="0%" stop-color="#ffffff" stop-opacity="0.14"/>'
        '<stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>'
        '<rect width="1920" height="1080" fill="url(#sky)"/>'
        '<rect width="1920" height="1080" fill="url(#fog)"/>'
        '<path d="M0 1080 L0 360 L190 360 L190 250 L360 250 L360 440 L510 440 L510 180 L650 180 L650 560 L780 560 L780 1080 Z" fill="#070709"/>'
        '<path d="M1920 1080 L1920 310 L1720 310 L1720 420 L1560 420 L1560 210 L1380 210 L1380 520 L1140 520 L1140 1080 Z" fill="#070709"/>'
        '<path d="M780 1080 L940 610 L980 610 L1140 1080 Z" fill="#1b1b20" opacity="0.5"/>'
        '<circle cx="960" cy="490" r="3" fill="#ffffff" opacity="0.55"/>'
        '<line x1="960" y1="620" x2="960" y2="1080" stroke="#ffffff" stroke-opacity="0.06" stroke-width="2" stroke-dasharray="18 26"/>'
        '</svg>\n',
        encoding="utf-8",
    )

    # 6. Chalk Minimal
    (WALLPAPERS / "chalk-minimal.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">'
        '<defs><radialGradient id="cg" cx="50%" cy="45%" r="70%">'
        '<stop offset="0%" stop-color="#f7f7f9"/><stop offset="100%" stop-color="#e4e4e7"/>'
        '</radialGradient></defs>'
        '<rect width="1920" height="1080" fill="url(#cg)"/>'
        '<g opacity="0.08" stroke="#111113" fill="none" stroke-width="2.5" transform="translate(960 540)">'
        '<circle r="270"/><circle r="215" stroke-dasharray="8 12"/>'
        '<path d="M-110 -48 L-80 -140 L-15 -90 L15 -90 L80 -140 L110 -48 C124 -8 106 58 0 116 C-106 58 -124 -8 -110 -48 Z"/>'
        '</g></svg>\n',
        encoding="utf-8",
    )


def main() -> None:
    master = Image.open(ASSETS / "rkoon-icon.png").convert("RGBA")
    darkoon = Image.open(ASSETS / "darkoon-icon.png").convert("RGBA")
    wm = Image.open(ASSETS / "rkoon-wordmark.png").convert("RGBA")
    dk_wm = Image.open(ASSETS / "darkoon-wordmark.png").convert("RGBA")

    for size in (16, 32, 48, 64, 128):
        master.resize((size, size), Image.Resampling.LANCZOS).save(ICONS / f"default{size}.png")
    master.resize((128, 128), Image.Resampling.LANCZOS).save(ICONS / "mozicon128.png")
    master.resize((70, 70), Image.Resampling.LANCZOS).save(ICONS / "VisualElements_70.png")
    master.resize((150, 150), Image.Resampling.LANCZOS).save(ICONS / "VisualElements_150.png")

    for size in (16, 32, 48, 64, 128):
        master.resize((size, size), Image.Resampling.LANCZOS).save(CONTENT / f"icon{size}.png")
    master.resize((210, 210), Image.Resampling.LANCZOS).save(CONTENT / "about-logo.png")
    master.resize((420, 420), Image.Resampling.LANCZOS).save(CONTENT / "about-logo@2x.png")
    master.resize((192, 192), Image.Resampling.LANCZOS).save(CONTENT / "about.png")
    darkoon.resize((210, 210), Image.Resampling.LANCZOS).save(CONTENT / "about-logo-private.png")
    darkoon.resize((420, 420), Image.Resampling.LANCZOS).save(CONTENT / "about-logo-private@2x.png")

    (CONTENT / "about-wordmark.svg").write_text(svg_wrap(ASSETS / "rkoon-wordmark.png", wm.width, wm.height), encoding="utf-8")
    (CONTENT / "darkoon-wordmark.svg").write_text(svg_wrap(ASSETS / "darkoon-wordmark.png", dk_wm.width, dk_wm.height), encoding="utf-8")

    ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    for name in ("rkoon.ico", "newwindow.ico", "newtab.ico", "document.ico"):
        master.save(ICONS / name, format="ICO", sizes=ico_sizes)
    darkoon.save(ICONS / "pbmode.ico", format="ICO", sizes=ico_sizes)

    make_nsis_bmp(master, 150, 57, 40, ICONS / "wizHeader.bmp")
    make_nsis_bmp(master, 150, 57, 40, ICONS / "wizHeaderRTL.bmp")
    make_nsis_bmp(master, 164, 314, 96, ICONS / "wizWatermark.bmp")

    write_configure_and_locales()
    write_small_svgs()
    write_monochrome_illustrations(master, darkoon)
    write_wallpapers()

    # Mirror wallpapers into assets/wallpapers for quick local serving
    dst_wp = ASSETS / "wallpapers"
    dst_wp.mkdir(parents=True, exist_ok=True)
    for f in WALLPAPERS.iterdir():
        shutil.copy2(f, dst_wp / f.name)

    print(f"Generated branding/rkoon/ + {len(list(WALLPAPERS.iterdir()))} wallpapers.")


if __name__ == "__main__":
    main()
