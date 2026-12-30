"""Download and extract official Tor Expert Bundle (windows-x86_64) into assets/tor/."""
import io
import os
import shutil
import tarfile
from pathlib import Path
import requests

REPO = Path(__file__).resolve().parent.parent
OUT_DIR = REPO / "assets" / "tor"
DOWNLOADS_JSON = "https://aus1.torproject.org/torbrowser/update_3/release/downloads.json"


def main() -> None:
    print("Checking latest Tor Expert Bundle version...")
    meta = requests.get(DOWNLOADS_JSON, timeout=20).json()
    ver = meta.get("version")
    if not ver:
        raise RuntimeError("Could not determine Tor version from downloads.json")
    print(f"Latest Tor release: {ver}")

    url = f"https://dist.torproject.org/torbrowser/{ver}/tor-expert-bundle-windows-x86_64-{ver}.tar.gz"
    print(f"Downloading {url} ...")
    resp = requests.get(url, timeout=120, stream=True)
    resp.raise_for_status()
    buf = io.BytesIO()
    total = 0
    for chunk in resp.iter_content(chunk_size=1024 * 256):
        buf.write(chunk)
        total += len(chunk)
    print(f"Downloaded {total / (1024 * 1024):.1f} MB")
    buf.seek(0)

    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    data_out = OUT_DIR / "data"
    data_out.mkdir(parents=True, exist_ok=True)

    extracted = 0
    with tarfile.open(fileobj=buf, mode="r:gz") as tf:
        for m in tf.getmembers():
            if not m.isfile():
                continue
            name = m.name.replace("\\", "/")
            if name.startswith("tor/") and (name.endswith(".exe") or name.endswith(".dll")):
                dest = OUT_DIR / Path(name).name
                with tf.extractfile(m) as src, open(dest, "wb") as dst:
                    shutil.copyfileobj(src, dst)
                extracted += 1
            elif name.startswith("data/") and Path(name).name in ("geoip", "geoip6"):
                dest = data_out / Path(name).name
                with tf.extractfile(m) as src, open(dest, "wb") as dst:
                    shutil.copyfileobj(src, dst)
                extracted += 1

    tor_exe = OUT_DIR / "tor.exe"
    if not tor_exe.exists():
        raise RuntimeError("tor.exe missing after extraction!")
    print(f"Extracted {extracted} files into {OUT_DIR} (tor.exe = {tor_exe.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
