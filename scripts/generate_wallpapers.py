"""Generate exclusive original SVG wallpapers for rKoon Browser (Mono + Cozy/Zen Color editions)."""

from __future__ import annotations

from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OUT_DIR = REPO / "branding" / "rkoon" / "wallpapers"

WALLPAPERS: dict[str, str] = {
    "zen-aurora-dusk.svg": """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#070812"/>
      <stop offset="48%" stop-color="#11132a"/>
      <stop offset="100%" stop-color="#090a14"/>
    </linearGradient>
    <radialGradient id="aur1" cx="28%" cy="32%" r="48%">
      <stop offset="0%" stop-color="#7c3aed" stop-opacity="0.46"/>
      <stop offset="55%" stop-color="#3b82f6" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#070812" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="aur2" cx="76%" cy="28%" r="44%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.40"/>
      <stop offset="50%" stop-color="#2dd4bf" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#070812" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="moon" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#f5f3ff" stop-opacity="0.96"/>
      <stop offset="70%" stop-color="#c4b5fd" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#sky)"/>
  <ellipse cx="540" cy="340" rx="880" ry="420" fill="url(#aur1)"/>
  <ellipse cx="1450" cy="290" rx="760" ry="380" fill="url(#aur2)"/>
  <circle cx="1360" cy="270" r="140" fill="url(#moon)" opacity="0.45"/>
  <circle cx="1360" cy="270" r="64" fill="#eef2ff" opacity="0.9"/>
  <g fill="#ffffff" opacity="0.55">
    <circle cx="210" cy="140" r="1.5"/><circle cx="380" cy="90" r="1.1"/><circle cx="640" cy="175" r="1.8"/>
    <circle cx="880" cy="110" r="1.2"/><circle cx="1090" cy="155" r="1.6"/><circle cx="1580" cy="120" r="1.4"/>
    <circle cx="1740" cy="210" r="1.8"/><circle cx="480" cy="240" r="1.0"/><circle cx="960" cy="230" r="1.3"/>
    <circle cx="1220" cy="80" r="1.2"/><circle cx="165" cy="310" r="1.3"/><circle cx="1820" cy="95" r="1.1"/>
  </g>
  <path d="M0,700 Q340,560 720,660 T1480,610 T1920,670 L1920,1080 L0,1080 Z" fill="#131630" opacity="0.72"/>
  <path d="M0,780 C380,660 660,820 1080,720 C1420,640 1680,770 1920,700 L1920,1080 L0,1080 Z" fill="#0d0f22"/>
  <path d="M0,890 C420,820 790,940 1240,860 C1560,805 1760,890 1920,850 L1920,1080 L0,1080 Z" fill="#080914"/>
  <path d="M0,700 Q340,560 720,660 T1480,610 T1920,670" fill="none" stroke="#a78bfa" stroke-opacity="0.22" stroke-width="2"/>
  <path d="M0,780 C380,660 660,820 1080,720 C1420,640 1680,770 1920,700" fill="none" stroke="#38bdf8" stroke-opacity="0.20" stroke-width="2"/>
</svg>
""",
    "cozy-amber-hearth.svg": """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#120c0a"/>
      <stop offset="55%" stop-color="#1f1411"/>
      <stop offset="100%" stop-color="#0d0908"/>
    </linearGradient>
    <radialGradient id="sun" cx="62%" cy="46%" r="36%">
      <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.52"/>
      <stop offset="45%" stop-color="#ea580c" stop-opacity="0.20"/>
      <stop offset="100%" stop-color="#120c0a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="rose" cx="24%" cy="28%" r="42%">
      <stop offset="0%" stop-color="#fb7185" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#120c0a" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <circle cx="1180" cy="500" r="640" fill="url(#sun)"/>
  <circle cx="440" cy="300" r="560" fill="url(#rose)"/>
  <circle cx="1180" cy="490" r="98" fill="#fbbf24" opacity="0.22"/>
  <circle cx="1180" cy="490" r="62" fill="#fde68a" opacity="0.65"/>
  <path d="M0,710 C320,620 620,690 960,590 C1280,495 1600,640 1920,575 L1920,1080 L0,1080 Z" fill="#2c1c16" opacity="0.78"/>
  <path d="M0,800 C360,720 710,835 1100,725 C1460,625 1680,765 1920,715 L1920,1080 L0,1080 Z" fill="#1e1310"/>
  <path d="M0,905 C450,835 860,945 1300,860 C1580,805 1780,880 1920,850 L1920,1080 L0,1080 Z" fill="#120b09"/>
  <path d="M0,710 C320,620 620,690 960,590 C1280,495 1600,640 1920,575" fill="none" stroke="#f59e0b" stroke-opacity="0.26" stroke-width="2"/>
  <g fill="#fde68a" opacity="0.35">
    <circle cx="320" cy="180" r="1.4"/><circle cx="710" cy="130" r="1.2"/><circle cx="1520" cy="160" r="1.6"/>
    <circle cx="1680" cy="280" r="1.1"/><circle cx="960" cy="210" r="1.3"/><circle cx="200" cy="400" r="1.2"/>
  </g>
</svg>
""",
    "cyber-mint-horizon.svg": """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#050b0b"/>
      <stop offset="56%" stop-color="#0b1a19"/>
      <stop offset="100%" stop-color="#050a0a"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="56%" r="48%">
      <stop offset="0%" stop-color="#2dd4bf" stop-opacity="0.38"/>
      <stop offset="50%" stop-color="#10b981" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#050b0b" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="grid" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#34d399" stop-opacity="0.30"/>
      <stop offset="100%" stop-color="#34d399" stop-opacity="0.02"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#sky)"/>
  <ellipse cx="960" cy="610" rx="920" ry="380" fill="url(#glow)"/>
  <path d="M0,620 L260,520 L540,600 L820,460 L1080,585 L1360,480 L1660,590 L1920,515 L1920,1080 L0,1080 Z" fill="#091514"/>
  <path d="M0,620 L260,520 L540,600 L820,460 L1080,585 L1360,480 L1660,590 L1920,515" fill="none" stroke="#34d399" stroke-opacity="0.30" stroke-width="2"/>
  <g stroke="url(#grid)" stroke-width="1.2">
    <line x1="0" y1="680" x2="1920" y2="680"/><line x1="0" y1="735" x2="1920" y2="735"/>
    <line x1="0" y1="805" x2="1920" y2="805"/><line x1="0" y1="895" x2="1920" y2="895"/>
    <line x1="0" y1="1005" x2="1920" y2="1005"/>
    <line x1="960" y1="620" x2="100" y2="1080"/><line x1="960" y1="620" x2="540" y2="1080"/>
    <line x1="960" y1="620" x2="960" y2="1080"/><line x1="960" y1="620" x2="1380" y2="1080"/>
    <line x1="960" y1="620" x2="1820" y2="1080"/>
  </g>
</svg>
""",
    "sakura-midnight.svg": """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0d0810"/>
      <stop offset="52%" stop-color="#1d1122"/>
      <stop offset="100%" stop-color="#0c070f"/>
    </linearGradient>
    <radialGradient id="pink" cx="68%" cy="38%" r="44%">
      <stop offset="0%" stop-color="#f472b6" stop-opacity="0.34"/>
      <stop offset="55%" stop-color="#c084fc" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#0d0810" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orb" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fce7f3" stop-opacity="0.88"/>
      <stop offset="65%" stop-color="#f472b6" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#c084fc" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <circle cx="1310" cy="400" r="680" fill="url(#pink)"/>
  <circle cx="640" cy="330" r="175" fill="url(#orb)" opacity="0.42"/>
  <circle cx="640" cy="330" r="72" fill="#fdf2f8" opacity="0.72"/>
  <path d="M0,740 Q380,610 780,715 T1520,625 T1920,695 L1920,1080 L0,1080 Z" fill="#23142a" opacity="0.82"/>
  <path d="M0,845 Q520,765 1040,855 T1920,805 L1920,1080 L0,1080 Z" fill="#160c1a"/>
  <path d="M0,740 Q380,610 780,715 T1520,625 T1920,695" fill="none" stroke="#f472b6" stroke-opacity="0.24" stroke-width="2"/>
  <g fill="#fbcfe8" opacity="0.52">
    <ellipse cx="290" cy="240" rx="5" ry="2.2" transform="rotate(-24 290 240)"/>
    <ellipse cx="920" cy="180" rx="4" ry="2" transform="rotate(32 920 180)"/>
    <ellipse cx="1480" cy="260" rx="5.5" ry="2.3" transform="rotate(-18 1480 260)"/>
    <ellipse cx="1640" cy="420" rx="4" ry="1.8" transform="rotate(40 1640 420)"/>
    <ellipse cx="430" cy="480" rx="4.5" ry="2" transform="rotate(15 430 480)"/>
  </g>
</svg>
""",
    "nord-fjord-mist.svg": """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#080e18"/>
      <stop offset="50%" stop-color="#132236"/>
      <stop offset="100%" stop-color="#09111c"/>
    </linearGradient>
    <radialGradient id="mist" cx="50%" cy="46%" r="52%">
      <stop offset="0%" stop-color="#60a5fa" stop-opacity="0.30"/>
      <stop offset="58%" stop-color="#38bdf8" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#080e18" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#sky)"/>
  <ellipse cx="960" cy="460" rx="900" ry="390" fill="url(#mist)"/>
  <path d="M0,620 L340,420 L690,590 L980,380 L1320,565 L1640,435 L1920,595 L1920,1080 L0,1080 Z" fill="#17283f" opacity="0.72"/>
  <path d="M0,745 L280,610 L620,730 L960,570 L1340,715 L1700,605 L1920,720 L1920,1080 L0,1080 Z" fill="#101d2f"/>
  <path d="M0,865 C420,820 820,895 1280,840 C1600,805 1780,860 1920,835 L1920,1080 L0,1080 Z" fill="#09121e"/>
  <path d="M0,620 L340,420 L690,590 L980,380 L1320,565 L1640,435 L1920,595" fill="none" stroke="#93c5fd" stroke-opacity="0.22" stroke-width="1.8"/>
</svg>
""",
    "rkoon-noir-constellation.svg": """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#050507"/>
      <stop offset="55%" stop-color="#0d0d11"/>
      <stop offset="100%" stop-color="#040406"/>
    </linearGradient>
    <radialGradient id="halo" cx="50%" cy="42%" r="40%">
      <stop offset="0%" stop-color="#e4e4e7" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#050507" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#sky)"/>
  <circle cx="960" cy="430" r="640" fill="url(#halo)"/>
  <g stroke="#a1a1aa" stroke-opacity="0.28" stroke-width="1.2">
    <line x1="680" y1="260" x2="820" y2="210"/><line x1="820" y1="210" x2="960" y2="255"/>
    <line x1="960" y1="255" x2="1100" y2="210"/><line x1="1100" y1="210" x2="1240" y2="260"/>
    <line x1="680" y1="260" x2="770" y2="340"/><line x1="770" y1="340" x2="960" y2="395"/>
    <line x1="960" y1="395" x2="1150" y2="340"/><line x1="1150" y1="340" x2="1240" y2="260"/>
  </g>
  <g fill="#f4f4f5" opacity="0.72">
    <circle cx="680" cy="260" r="3"/><circle cx="820" cy="210" r="2.5"/><circle cx="960" cy="255" r="2.8"/>
    <circle cx="1100" cy="210" r="2.5"/><circle cx="1240" cy="260" r="3"/><circle cx="770" cy="340" r="2.4"/>
    <circle cx="1150" cy="340" r="2.4"/><circle cx="960" cy="395" r="3.4"/>
    <circle cx="240" cy="180" r="1.4"/><circle cx="430" cy="110" r="1.1"/><circle cx="1510" cy="145" r="1.5"/>
    <circle cx="1710" cy="265" r="1.2"/><circle cx="310" cy="410" r="1.3"/><circle cx="1630" cy="430" r="1.1"/>
  </g>
  <path d="M0,715 L360,575 L710,695 L1040,545 L1420,680 L1720,585 L1920,655 L1920,1080 L0,1080 Z" fill="#101014"/>
  <path d="M0,835 L460,745 L920,865 L1380,750 L1920,845 L1920,1080 L0,1080 Z" fill="#09090c"/>
  <path d="M0,715 L360,575 L710,695 L1040,545 L1420,680 L1720,585 L1920,655" fill="none" stroke="#e4e4e7" stroke-opacity="0.16" stroke-width="1.5"/>
</svg>
""",
}


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    assets_wp = REPO / "assets" / "wallpapers"
    assets_wp.mkdir(parents=True, exist_ok=True)
    for name, svg in WALLPAPERS.items():
        text = svg.strip() + "\n"
        (OUT_DIR / name).write_text(text, encoding="utf-8")
        (assets_wp / name).write_text(text, encoding="utf-8")
        print(f"Wrote {name} ({len(svg)} bytes)")
    print(f"Generated {len(WALLPAPERS)} exclusive rKoon wallpapers in {OUT_DIR} & {assets_wp}")


if __name__ == "__main__":
    main()
