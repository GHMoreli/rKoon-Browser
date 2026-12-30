"""Package rKoon & DarKoon Browser v1.2.0 source bundle, GUI Setup installer, launchers & SHA256SUMS.txt."""
import hashlib
import os
import subprocess
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DIST = REPO / "dist"
DIST.mkdir(parents=True, exist_ok=True)

VERSION = "1.2.0"
ZIP_NAME = f"rKoon-Browser-v{VERSION}-source-bundle.zip"
ZIP_PATH = DIST / ZIP_NAME
SETUP_NAME = f"rKoon-Setup-v{VERSION}-x64.exe"
SETUP_PATH = DIST / SETUP_NAME
CSC_EXE = Path(r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe")

INCLUDE_DIRS = ("branding", "configs", "docs", "installer", "launcher", "policies", "scripts", "src", "assets")
INCLUDE_FILES = ("build.py", "README.md", "CHANGELOG.md", "LICENSE", "NOTICE", "CONTRIBUTING.md", "CODE_OF_CONDUCT.md", "SECURITY.md")
SKIP_PARTS = ("raw", "tor", "fox_sources", "fox_sources_png", "__pycache__")


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def compile_windows_binaries() -> list[Path]:
    built: list[Path] = []
    if os.name != "nt" or not CSC_EXE.exists():
        print("NOTE: csc.exe not available; skipping Windows launcher/installer compilation")
        return built

    rk_ico = REPO / "assets" / "rkoon.ico"
    dk_ico = REPO / "assets" / "pbmode.ico"
    launchers_dir = DIST / "launchers"
    launchers_dir.mkdir(parents=True, exist_ok=True)

    for cs_name, out_path, ico, refs in (
        ("rKoonLauncher.cs", launchers_dir / "rKoonLauncher.exe", rk_ico, ("System.Windows.Forms.dll",)),
        ("DarKoonLauncher.cs", launchers_dir / "DarKoonLauncher.exe", dk_ico if dk_ico.exists() else rk_ico, ("System.Windows.Forms.dll",)),
    ):
        cs_path = REPO / "launcher" / cs_name
        if cs_path.exists():
            cmd = [str(CSC_EXE), "/nologo", "/optimize+", "/target:winexe", f"/out:{out_path}"]
            if ico.exists():
                cmd.append(f"/win32icon:{ico}")
            for r in refs:
                cmd.append(f"/r:{r}")
            cmd.append(str(cs_path))
            subprocess.run(cmd, check=True)
            print(f"Compiled {out_path.name} ({out_path.stat().st_size} bytes)")
            built.append(out_path)

    setup_cs = REPO / "installer" / "rKoonSetup.cs"
    if setup_cs.exists():
        cmd = [str(CSC_EXE), "/nologo", "/optimize+", "/target:winexe", f"/out:{SETUP_PATH}"]
        if rk_ico.exists():
            cmd.append(f"/win32icon:{rk_ico}")
        cmd.extend(["/r:System.Windows.Forms.dll", "/r:System.Drawing.dll", str(setup_cs)])
        subprocess.run(cmd, check=True)
        print(f"Compiled {SETUP_PATH.name} ({SETUP_PATH.stat().st_size} bytes)")
        built.append(SETUP_PATH)

    return built


def main() -> None:
    count = 0
    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for fname in INCLUDE_FILES:
            fp = REPO / fname
            if fp.exists():
                zf.write(fp, fp.relative_to(REPO))
                count += 1
        for dname in INCLUDE_DIRS:
            dp = REPO / dname
            if not dp.exists():
                continue
            for fp in dp.rglob("*"):
                if not fp.is_file():
                    continue
                if any(part in SKIP_PARTS for part in fp.relative_to(REPO).parts):
                    continue
                if fp.name == "preview_assets.png":
                    continue
                zf.write(fp, fp.relative_to(REPO))
                count += 1

    print(f"Packaged {count} files -> {ZIP_PATH} ({ZIP_PATH.stat().st_size / (1024*1024):.2f} MB)")

    built = compile_windows_binaries()
    checksum_targets = [ZIP_PATH]
    if SETUP_PATH in built or SETUP_PATH.exists():
        checksum_targets.append(SETUP_PATH)

    sums_lines = []
    for t in checksum_targets:
        h = sha256_file(t)
        sums_lines.append(f"{h}  {t.name}")
        print(f"SHA256 {t.name}: {h}")

    sums_path = DIST / "SHA256SUMS.txt"
    sums_path.write_text("\n".join(sums_lines) + "\n", encoding="ascii")


if __name__ == "__main__":
    main()
