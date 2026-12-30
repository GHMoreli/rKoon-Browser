"""Official patch-based source-fork build helper for rKoon & DarKoon Browser (LibreWolf/Zen pattern)."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
BRANDING_SRC = REPO / "branding" / "rkoon"
CONFIGS_DIR = REPO / "configs"
PATCHES_DIR = REPO / "patches"


def apply_branding(gecko_dir: Path) -> None:
    dst = gecko_dir / "browser" / "branding" / "rkoon"
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(BRANDING_SRC, dst, ignore=shutil.ignore_patterns("fox_sources", "fox_sources_png"))
    print(f"Copied branding/rkoon -> {dst}")


def write_mozconfig(gecko_dir: Path, target: str) -> Path:
    common = (CONFIGS_DIR / "mozconfig.common").read_text(encoding="utf-8")
    platform_cfg = CONFIGS_DIR / f"mozconfig.{target}"
    extra = platform_cfg.read_text(encoding="utf-8") if platform_cfg.exists() else ""
    out = gecko_dir / "mozconfig"
    out.write_text(common.strip() + "\n\n" + extra.strip() + "\n", encoding="utf-8")
    print(f"Wrote {out} ({target})")
    return out


def apply_patches(gecko_dir: Path) -> None:
    if not PATCHES_DIR.is_dir():
        return
    for patch_file in sorted(PATCHES_DIR.glob("*.patch")):
        print(f"Applying patch: {patch_file.name}")
        subprocess.run(["git", "apply", "--check", str(patch_file)], cwd=gecko_dir, check=True)
        subprocess.run(["git", "apply", str(patch_file)], cwd=gecko_dir, check=True)


def main() -> None:
    ap = argparse.ArgumentParser(description="Prepare and build a full Gecko source fork of rKoon Browser.")
    ap.add_argument("--gecko-dir", required=True, help="Path to extracted Firefox ESR/Release source tree")
    ap.add_argument("--target", choices=("windows", "linux"), default="windows" if os.name == "nt" else "linux")
    ap.add_argument("--build", action="store_true", help="Run ./mach build and ./mach package after staging")
    args = ap.parse_args()

    gecko_dir = Path(args.gecko_dir).resolve()
    if not (gecko_dir / "mach").exists():
        print(f"ERROR: {gecko_dir} does not look like a Gecko source tree (missing mach).", file=sys.stderr)
        sys.exit(1)

    apply_branding(gecko_dir)
    write_mozconfig(gecko_dir, args.target)
    apply_patches(gecko_dir)

    if args.build:
        subprocess.run([sys.executable, "mach", "build"], cwd=gecko_dir, check=True)
        subprocess.run([sys.executable, "mach", "package"], cwd=gecko_dir, check=True)
    else:
        print("Source tree staged. Run `python mach build && python mach package` inside", gecko_dir)


if __name__ == "__main__":
    main()
