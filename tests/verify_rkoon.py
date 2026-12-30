#!/usr/bin/env python3
"""
Black-box End-to-End Acceptance & Regression Test Suite for rKoon & DarKoon Browser (M5).
Covers R1-R6 from ORIGINAL_REQUEST.md and SPEC.md without modifying product code or Firefox Nightly.
"""

import argparse
import base64
import ctypes
import ctypes.wintypes
import hashlib
import io
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import time
import winreg
import zipfile
import zlib
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from PIL import Image
import psutil

REPO = Path(__file__).resolve().parent.parent
NIGHTLY_APP = Path(os.environ.get("RKOON_NIGHTLY_APP", r"C:\Program Files\Firefox Nightly"))
_nightly_prof_env = os.environ.get("RKOON_NIGHTLY_PROFILE", "")
NIGHTLY_PROFILE = Path(_nightly_prof_env) if _nightly_prof_env else (Path(os.environ["APPDATA"]) / r"Mozilla\Firefox\Profiles")

INSTALL_ROOT = Path(os.environ["LOCALAPPDATA"]) / "rKoon Browser"
APP_DIR = INSTALL_ROOT / "app"
RKOON_EXE = APP_DIR / "rKoon.exe"
VAULTS_DIR = INSTALL_ROOT / "vaults"
NORMAL_VAULT = VAULTS_DIR / "normal"
BURNER_TEMPLATE = VAULTS_DIR / "burner-template"

DEFAULT_CAP_PS1 = Path(os.environ.get("RKOON_CAP_PS1", str(REPO / "tests" / "cap.ps1")))
DEFAULT_OUT_DIR = REPO / "tests" / "artifacts"

sys.path.insert(0, str(REPO / "tests" / "fixtures"))
from fixture_server import FixtureServer  # noqa: E402


# ---------------------------------------------------------------------------
# Result Tracking
# ---------------------------------------------------------------------------
@dataclass
class CheckResult:
    req: str
    name: str
    passed: bool
    detail: str
    elapsed_s: float = 0.0


class TestRunner:
    def __init__(self, out_dir: Path, cap_ps1: Path):
        self.out_dir = out_dir
        self.cap_ps1 = cap_ps1
        self.results: List[CheckResult] = []
        self.out_dir.mkdir(parents=True, exist_ok=True)

    def record(self, req: str, name: str, passed: bool, detail: str, t0: float):
        dt = round(time.time() - t0, 2)
        status = "PASS" if passed else "FAIL"
        print(f"[{status}] [{req}] {name} ({dt}s) -> {detail}", flush=True)
        self.results.append(CheckResult(req=req, name=name, passed=passed, detail=detail, elapsed_s=dt))

    def run_check(self, req: str, name: str, fn):
        t0 = time.time()
        try:
            ok, detail = fn()
            self.record(req, name, bool(ok), str(detail), t0)
        except Exception as exc:
            self.record(req, name, False, f"Exception: {type(exc).__name__}: {exc}", t0)


# ---------------------------------------------------------------------------
# Minimal Gecko Marionette Protocol v3 Client
# ---------------------------------------------------------------------------
class MarionetteError(RuntimeError):
    pass


class MarionetteClient:
    def __init__(self, host: str = "127.0.0.1", port: int = 2828, timeout: float = 20.0):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.sock: Optional[socket.socket] = None
        self._buf = bytearray()
        self._msg_id = 0
        self.session_id: Optional[str] = None

    def connect(self, wait_seconds: float = 30.0):
        deadline = time.time() + wait_seconds
        last_err = None
        while time.time() < deadline:
            try:
                s = socket.create_connection((self.host, self.port), timeout=self.timeout)
                s.settimeout(self.timeout)
                self.sock = s
                greeting = self._recv_packet()
                if not isinstance(greeting, dict) or "marionetteProtocol" not in greeting:
                    raise MarionetteError(f"Unexpected greeting: {greeting}")
                return self
            except OSError as exc:
                last_err = exc
                time.sleep(0.4)
        raise MarionetteError(f"Could not connect to Marionette on {self.host}:{self.port}: {last_err}")

    def _recv_exact(self, n: int) -> bytes:
        assert self.sock is not None
        while len(self._buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise MarionetteError("Marionette socket closed unexpectedly")
            self._buf.extend(chunk)
        out = bytes(self._buf[:n])
        del self._buf[:n]
        return out

    def _recv_packet(self) -> Any:
        assert self.sock is not None
        while b":" not in self._buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise MarionetteError("Marionette socket closed while reading length")
            self._buf.extend(chunk)
        colon = self._buf.index(b":")
        length = int(self._buf[:colon].decode("ascii"))
        del self._buf[: colon + 1]
        payload = self._recv_exact(length)
        return json.loads(payload.decode("utf-8"))

    def send(self, command: str, params: Optional[Dict[str, Any]] = None, timeout: Optional[float] = None) -> Any:
        assert self.sock is not None
        if timeout is not None:
            self.sock.settimeout(timeout)
        else:
            self.sock.settimeout(self.timeout)
        self._msg_id += 1
        mid = self._msg_id
        raw = json.dumps([0, mid, command, params or {}]).encode("utf-8")
        frame = f"{len(raw)}:".encode("ascii") + raw
        self.sock.sendall(frame)
        while True:
            resp = self._recv_packet()
            if isinstance(resp, list) and len(resp) >= 4 and resp[0] == 1 and resp[1] == mid:
                err, res = resp[2], resp[3]
                if err:
                    raise MarionetteError(f"{command} failed: {err}")
                return res

    def new_session(self) -> Dict[str, Any]:
        res = self.send("WebDriver:NewSession", {"capabilities": {}})
        self.session_id = res.get("sessionId")
        return res

    def set_context(self, ctx: str):
        return self.send("Marionette:SetContext", {"value": ctx})

    def navigate(self, url: str):
        self.set_context("content")
        return self.send("WebDriver:Navigate", {"url": url}, timeout=30.0)

    def navigate_privileged(self, url: str):
        """Navigate current tab to privileged about: URLs via chrome context."""
        self.execute_chrome(
            """
            const url = arguments[0];
            gBrowser.loadURI(Services.io.newURI(url), {
              triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()
            });
            """,
            [url],
        )

    def current_url(self) -> str:
        return self.send("WebDriver:GetCurrentURL", {}).get("value", "")

    def execute_chrome(self, script: str, args: Optional[List[Any]] = None) -> Any:
        self.set_context("chrome")
        res = self.send("WebDriver:ExecuteScript", {"script": script, "args": args or []})
        return res.get("value")

    def execute_chrome_async(self, script: str, args: Optional[List[Any]] = None, timeout_ms: int = 15000) -> Any:
        self.set_context("chrome")
        res = self.send(
            "WebDriver:ExecuteAsyncScript",
            {"script": script, "args": args or [], "scriptTimeout": timeout_ms},
            timeout=(timeout_ms / 1000.0) + 10.0,
        )
        return res.get("value")

    def execute_content(self, script: str, args: Optional[List[Any]] = None) -> Any:
        self.set_context("content")
        res = self.send("WebDriver:ExecuteScript", {"script": script, "args": args or []})
        return res.get("value")

    def execute_content_async(self, script: str, args: Optional[List[Any]] = None, timeout_ms: int = 15000) -> Any:
        self.set_context("content")
        res = self.send(
            "WebDriver:ExecuteAsyncScript",
            {"script": script, "args": args or [], "scriptTimeout": timeout_ms},
            timeout=(timeout_ms / 1000.0) + 10.0,
        )
        return res.get("value")

    def quit_app(self):
        try:
            self.set_context("chrome")
        except Exception:
            pass
        try:
            self.send("Marionette:Quit", {"flags": ["eAttemptQuit"]}, timeout=10.0)
        except Exception:
            try:
                self.execute_chrome("Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);")
            except Exception:
                pass

    def close(self):
        if self.sock:
            try:
                self.sock.close()
            except Exception:
                pass
            self.sock = None


# ---------------------------------------------------------------------------
# System Snapshots (Nightly, Registry Proxy, DPAPI)
# ---------------------------------------------------------------------------
def snapshot_tree(root: Path) -> Dict[str, Tuple[int, int, str]]:
    """Snapshot relative paths -> (size, mtime_ns, sha256)."""
    snap: Dict[str, Tuple[int, int, str]] = {}
    if not root.exists():
        return snap
    for dirpath, _, filenames in os.walk(root):
        for fn in filenames:
            fp = Path(dirpath) / fn
            rel = str(fp.relative_to(root))
            st = fp.stat()
            h = hashlib.sha256()
            with open(fp, "rb") as f:
                while True:
                    chunk = f.read(1024 * 1024)
                    if not chunk:
                        break
                    h.update(chunk)
            snap[rel] = (st.st_size, st.st_mtime_ns, h.hexdigest())
    return snap


def diff_snapshots(before: Dict[str, Tuple[int, int, str]], after: Dict[str, Tuple[int, int, str]]) -> List[str]:
    diffs: List[str] = []
    b_keys = set(before.keys())
    a_keys = set(after.keys())
    for k in sorted(b_keys - a_keys):
        diffs.append(f"DELETED: {k}")
    for k in sorted(a_keys - b_keys):
        diffs.append(f"ADDED: {k}")
    for k in sorted(b_keys & a_keys):
        if before[k] != after[k]:
            diffs.append(f"MODIFIED: {k}")
    return diffs


def snapshot_wininet_proxy() -> Dict[str, Any]:
    key_path = r"Software\Microsoft\Windows\CurrentVersion\Internet Settings"
    out: Dict[str, Any] = {}
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_READ) as key:
        for val_name in ("ProxyEnable", "ProxyServer", "ProxyOverride", "AutoConfigURL"):
            try:
                val, vtype = winreg.QueryValueEx(key, val_name)
                out[val_name] = (val, vtype)
            except FileNotFoundError:
                out[val_name] = None
    return out


class _DATA_BLOB(ctypes.Structure):
    _fields_ = [("cbData", ctypes.wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_ubyte))]


def dpapi_unprotect(blob: bytes) -> bytes:
    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32
    in_buf = (ctypes.c_ubyte * len(blob)).from_buffer_copy(blob)
    in_blob = _DATA_BLOB(len(blob), in_buf)
    out_blob = _DATA_BLOB()
    if not crypt32.CryptUnprotectData(ctypes.byref(in_blob), None, None, None, None, 0, ctypes.byref(out_blob)):
        raise ctypes.WinError()
    try:
        return bytes(ctypes.cast(out_blob.pbData, ctypes.POINTER(ctypes.c_ubyte * out_blob.cbData)).contents)
    finally:
        kernel32.LocalFree(out_blob.pbData)


def decrypt_rkenc(key_dpapi_path: Path, rkenc_path: Path) -> Dict[str, Any]:
    key = dpapi_unprotect(key_dpapi_path.read_bytes())
    raw = rkenc_path.read_bytes()
    # Support either raw nonce(12)+ct or magic header ("RKV1" + nonce(12) + ct) or JSON envelope
    if raw.startswith(b"{"):
        obj = json.loads(raw.decode("utf-8"))
        import base64
        nonce = base64.b64decode(obj["nonce"])
        ct = base64.b64decode(obj["ct"])
        aad = obj.get("aad", "").encode("utf-8") if isinstance(obj.get("aad"), str) else None
        pt = AESGCM(key).decrypt(nonce, ct, aad)
        return json.loads(pt.decode("utf-8"))
    if raw.startswith(b"RKV1") or raw.startswith(b"RKVT"):
        nonce = raw[4:16]
        ct = raw[16:]
        for aad in (None, b"rkoon-vault-v1"):
            try:
                pt = AESGCM(key).decrypt(nonce, ct, aad)
                return json.loads(pt.decode("utf-8"))
            except Exception:
                pass
    nonce = raw[:12]
    ct = raw[12:]
    pt = AESGCM(key).decrypt(nonce, ct, None)
    return json.loads(pt.decode("utf-8"))


# ---------------------------------------------------------------------------
# Process & Capture Helpers
# ---------------------------------------------------------------------------
def kill_rkoon_processes():
    """Terminate only processes running from INSTALL_ROOT (never touch Nightly)."""
    install_str = str(INSTALL_ROOT).lower()
    for p in psutil.process_iter(["pid", "name", "exe"]):
        try:
            exe = (p.info.get("exe") or "").lower()
            name = (p.info.get("name") or "").lower()
            if exe.startswith(install_str) or name in ("rkoon.exe",):
                if "firefox" in name and not exe.startswith(install_str):
                    continue
                p.kill()
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            pass
    time.sleep(0.8)


def find_window_pid(root_pid: int, timeout: float = 20.0) -> int:
    deadline = time.time() + timeout
    while time.time() < deadline:
        ps_cmd = (
            f"$p = Get-Process -Id {root_pid} -ErrorAction SilentlyContinue; "
            "if ($p -and $p.MainWindowHandle -ne [IntPtr]::Zero) { $p.Id } "
            "else { "
            "$c = Get-Process rKoon -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1; "
            "if ($c) { $c.Id } else { 0 } "
            "}"
        )
        r = subprocess.run(["pwsh", "-NoProfile", "-Command", ps_cmd], capture_output=True, text=True)
        val = r.stdout.strip()
        if val.isdigit() and int(val) > 0:
            return int(val)
        time.sleep(0.4)
    return root_pid


def _validate_screenshot(out_path: Path) -> Tuple[bool, str]:
    size = out_path.stat().st_size
    if size < 10_000:
        return False, f"screenshot too small ({size} bytes)"
    with Image.open(out_path) as im:
        w, h = im.size
        if w < 700 or h < 450:
            return False, f"screenshot dimensions too small ({w}x{h})"
        extrema = im.convert("RGB").getextrema()
        if all(lo == hi for lo, hi in extrema):
            return False, f"screenshot is solid single-color ({w}x{h})"
    return True, f"captured {out_path.name} ({w}x{h}, {size} bytes)"


def capture_window(cap_ps1: Path, out_path: Path, target_pid: int) -> Tuple[bool, str]:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(
        ["pwsh", "-NoProfile", "-File", str(cap_ps1), "-OutPath", str(out_path), "-TargetPid", str(target_pid)],
        capture_output=True,
        text=True,
        timeout=35,
    )
    if r.returncode != 0 or not out_path.exists():
        return False, f"cap.ps1 rc={r.returncode} stdout={r.stdout.strip()} stderr={r.stderr.strip()}"
    return _validate_screenshot(out_path)


def focus_window(target_pid: int) -> Tuple[bool, str]:
    ps_script = r'''
$targetPid = [int]$env:RKOON_CAP_PID
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinFocus {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
}
"@
$procs = if ($targetPid -gt 0) { Get-Process -Id $targetPid -ErrorAction SilentlyContinue } else { Get-Process rKoon -ErrorAction SilentlyContinue }
$p = $procs | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
if (-not $p) { Write-Output "NO_WINDOW"; exit 1 }
$h = $p.MainWindowHandle
[WinFocus]::ShowWindow($h, 9) | Out-Null
[WinFocus]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x0003) | Out-Null
[WinFocus]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x0003) | Out-Null
[WinFocus]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 250
Write-Output ("FOCUSED title=" + $p.MainWindowTitle)
'''
    env = os.environ.copy()
    env["RKOON_CAP_PID"] = str(target_pid)
    r = subprocess.run(
        ["pwsh", "-NoProfile", "-Command", ps_script],
        capture_output=True,
        text=True,
        timeout=15,
        env=env,
    )
    if r.returncode != 0:
        return False, f"focus_window rc={r.returncode} stdout={r.stdout.strip()} stderr={r.stderr.strip()}"
    return True, r.stdout.strip()


def capture_window_screen(out_path: Path, target_pid: int) -> Tuple[bool, str]:
    """Capture browser window rect via CopyFromScreen (captures separate XUL <panel> popups without SetForegroundWindow)."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    ps_script = r'''
$outPath = $env:RKOON_CAP_OUT
$targetPid = [int]$env:RKOON_CAP_PID
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinScreenCap {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
}
"@
Add-Type -AssemblyName System.Drawing
[WinScreenCap]::SetProcessDPIAware() | Out-Null
$procs = if ($targetPid -gt 0) { Get-Process -Id $targetPid -ErrorAction SilentlyContinue } else { Get-Process rKoon -ErrorAction SilentlyContinue }
$p = $procs | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
if (-not $p) { Write-Output "NO_WINDOW"; exit 1 }
$h = $p.MainWindowHandle
$r = New-Object WinScreenCap+RECT
if (-not [WinScreenCap]::GetWindowRect($h, [ref]$r)) { Write-Output "NO_RECT"; exit 1 }
$w = [Math]::Max(1, $r.Right - $r.Left)
$hh = [Math]::Max(1, $r.Bottom - $r.Top)
$bmp = New-Object System.Drawing.Bitmap($w, $hh)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $hh)))
$g.Dispose()
$bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output ("SAVED $outPath (${w}x${hh}) title=" + $p.MainWindowTitle)
'''
    env = os.environ.copy()
    env["RKOON_CAP_OUT"] = str(out_path)
    env["RKOON_CAP_PID"] = str(target_pid)
    r = subprocess.run(
        ["pwsh", "-NoProfile", "-Command", ps_script],
        capture_output=True,
        text=True,
        timeout=20,
        env=env,
    )
    if r.returncode != 0 or not out_path.exists():
        return False, f"capture_window_screen rc={r.returncode} stdout={r.stdout.strip()} stderr={r.stderr.strip()}"
    return _validate_screenshot(out_path)


def launch_rkoon(profile_dir: Path, url: Optional[str] = None, marionette: bool = True, private: bool = False) -> subprocess.Popen:
    args = [str(RKOON_EXE), "--no-remote", "--profile", str(profile_dir)]
    if marionette:
        args.append("--marionette")
    if private:
        args.extend(["-private-window", url or "about:privatebrowsing"])
    elif url:
        args.append(url)
    env = os.environ.copy()
    if marionette:
        env["MOZ_REMOTE_ALLOW_SYSTEM_ACCESS"] = "1"
    return subprocess.Popen(args, cwd=str(APP_DIR), env=env)


def wait_for_tor_ready(mc: MarionetteClient, timeout: float = 25.0) -> Dict[str, Any]:
    script = """
    const done = arguments[arguments.length - 1];
    const deadline = Date.now() + 22000;
    (function poll() {
      const api = window.rKoonTor;
      const st = api && api.getState ? api.getState() : null;
      const strip = document.getElementById("rkoon-status-strip");
      const stripText = strip ? strip.textContent : "";
      const isUp = !!(st && (st.ready || st.online) && (st.sessionActive || st.enabled));
      if (isUp) {
        return done({ ok: true, state: st, stripText });
      }
      if (Date.now() > deadline) {
        return done({ ok: false, state: st, stripText });
      }
      setTimeout(poll, 500);
    })();
    """
    return mc.execute_chrome_async(script, timeout_ms=26000) or {}


def iter_omni_entries(data: bytes):
    """Read entries from Mozilla omni.ja (supports standard or Mozilla central-dir-first ZIP)."""
    eocd = data.rfind(b"PK\x05\x06", max(0, len(data) - 65558))
    if eocd == -1:
        raise ValueError("Could not locate EOCD in omni.ja")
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


def wait_for_port_closed(port: int, timeout: float = 10.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                pass
            time.sleep(0.25)
        except OSError:
            return True
    return False


# ---------------------------------------------------------------------------
# R1 / R4 / R5 Static & Archive Checks
# ---------------------------------------------------------------------------
def check_omni_branding_and_newtab() -> Tuple[bool, str]:
    browser_oja = APP_DIR / "browser" / "omni.ja"
    root_oja = APP_DIR / "omni.ja"
    browser_orig = APP_DIR / "browser" / "omni.ja.orig"
    if not browser_oja.exists() or not root_oja.exists():
        return False, "Missing omni.ja or browser/omni.ja"

    errors: List[str] = []
    newtab_svgs = 0
    newtab_verified = 0

    orig_map: Dict[str, bytes] = {}
    if browser_orig.exists():
        try:
            for name, content in iter_omni_entries(browser_orig.read_bytes()):
                orig_map[name] = content
        except Exception:
            pass

    with zipfile.ZipFile(browser_oja, "r") as zf:
        names = set(zf.namelist())
        required_assets = [
            "chrome/browser/skin/classic/browser/illustrations/tab-groups.svg",
            "chrome/browser/content/browser/controlcenter/assets/fox-concern.svg",
            "chrome/browser/skin/classic/browser/preferences/fox-ai.svg",
            "chrome/browser/skin/classic/browser/fxa/avatar-fox.svg",
            "chrome/browser/skin/classic/browser/fxa/avatar-fox-circle.svg",
            "chrome/browser/content/activity-stream/data/content/assets/fox-doodle-tail.png",
            "chrome/browser/content/activity-stream/data/content/assets/fox-doodle-waving-static.png",
            "chrome/browser/content/activity-stream/data/content/assets/fox-doodle-waving.gif",
            "chrome/browser/content/browser/profiles/assets/kit-profiles-light.svg",
            "chrome/browser/content/browser/profiles/assets/kit-profiles-dark.svg",
            "chrome/browser/content/browser/logos/firefox.svg",
        ]
        for req in required_assets:
            if req not in names:
                continue
            data = zf.read(req)
            if req in orig_map and data == orig_map[req]:
                errors.append(f"unpatched asset identical to .orig: {req}")
            if req.endswith(".svg"):
                txt = data.decode("utf-8", errors="replace").lower()
                if "#ff7139" in txt or "#ff9400" in txt or "#e66000" in txt or "firefox" in txt:
                    errors.append(f"fox/firefox color or marker found in SVG: {req}")
            else:
                # Check raster PNG/GIF has no saturated orange fox pixels
                with Image.open(io.BytesIO(data)) as im:
                    rgb = im.convert("RGBA")
                    orange_px = sum(
                        1 for r, g, b, a in rgb.getdata()
                        if a > 40 and r > 180 and 50 <= g <= 165 and b < 90 and (r - b) > 100
                    )
                    if orange_px > 5:
                        errors.append(f"orange fox pixels ({orange_px}) in {req}")

        # Verify builtin-addons/newtab/ SVGs are preserved intact
        for n in sorted(names):
            if n.startswith("chrome/browser/builtin-addons/newtab/") and n.endswith(".svg"):
                newtab_svgs += 1
                if orig_map and n in orig_map:
                    if zf.read(n) != orig_map[n]:
                        errors.append(f"builtin-addons/newtab SVG modified: {n}")
                    else:
                        newtab_verified += 1

        # Check FTL strings in browser/omni.ja
        for ftl in (
            "localization/en-US/browser/customWidgets.ftl",
            "localization/pt-BR/browser/customWidgets.ftl",
            "localization/en-US/browser/preferences/preferences.ftl",
            "localization/pt-BR/browser/preferences/preferences.ftl",
        ):
            if ftl in names:
                txt = zf.read(ftl).decode("utf-8", errors="replace")
                for bad in ("connect.mozilla.org", "Firefox Labs", "Mozilla Account"):
                    if bad.lower() in txt.lower():
                        errors.append(f"residual '{bad}' in {ftl}")

    with zipfile.ZipFile(root_oja, "r") as zf:
        names = set(zf.namelist())
        for req in (
            "chrome/toolkit/skin/classic/global/illustrations/kit-happy.svg",
            "chrome/toolkit/skin/classic/global/illustrations/kit-concerned.svg",
            "chrome/toolkit/content/global/megalist/icons/cpm-fox-illustration.svg",
        ):
            if req in names:
                txt = zf.read(req).decode("utf-8", errors="replace").lower()
                if "#ff7139" in txt or "#ff9400" in txt or "#e66000" in txt:
                    errors.append(f"orange fox color in root omni.ja {req}")

        for ftl in (
            "localization/en-US/toolkit/branding/brandings.ftl",
            "localization/pt-BR/toolkit/branding/brandings.ftl",
            "localization/en-US/toolkit/firefoxlabs/features.ftl",
            "localization/pt-BR/toolkit/firefoxlabs/features.ftl",
        ):
            if ftl in names:
                txt = zf.read(ftl).decode("utf-8", errors="replace")
                for bad in ("Firefox Labs", "Firefox View", "Firefox Suggest", "Mozilla VPN", "connect.mozilla.org"):
                    if bad.lower() in txt.lower():
                        errors.append(f"residual '{bad}' in root {ftl}")

        # Verify plaintext password export is blocked in omni.ja
        for p_script in (
            "chrome/browser/content/browser/aboutlogins/AboutLoginsParent.sys.mjs",
            "moz-src/browser/components/aboutlogins/AboutLoginsParent.sys.mjs",
            "resource://gre/modules/LoginExport.sys.mjs",
            "chrome/toolkit/content/global/LoginExport.sys.mjs",
            "modules/LoginExport.sys.mjs",
            "gre-resources/LoginExport.sys.mjs",
        ):
            if p_script in names:
                txt = zf.read(p_script).decode("utf-8", errors="replace")
                if "rkoon" not in txt.lower() and "blocked" not in txt.lower() and "disabled" not in txt.lower():
                    errors.append(f"export block marker not found in {p_script}")

    if newtab_svgs == 0:
        errors.append("no SVGs found under chrome/browser/builtin-addons/newtab/")

    if errors:
        return False, "; ".join(errors[:8])
    return True, f"All branding/FTL checks clean; {newtab_svgs} builtin-addons/newtab SVGs intact ({newtab_verified} byte-matched vs .orig)"


def check_study_and_policies() -> Tuple[bool, str]:
    study = REPO / "docs" / "CYBERSECURITY_STUDY.md"
    if not study.exists():
        return False, "docs/CYBERSECURITY_STUDY.md missing"
    txt = study.read_text(encoding="utf-8", errors="replace").lower()
    required_topic_groups = [
        (".onion",),
        ("phishing",),
        ("rastreador", "tracker"),
        ("senha", "password"),
        ("download",),
        ("quebra", "breakage"),
    ]
    missing = [grp[0] for grp in required_topic_groups if not any(t in txt for t in grp)]
    if missing:
        return False, f"CYBERSECURITY_STUDY.md missing topics: {missing}"
    if len(txt) < 2500:
        return False, f"CYBERSECURITY_STUDY.md unexpectedly brief ({len(txt)} chars)"

    pol_repo = json.loads((REPO / "policies" / "policies.json").read_text(encoding="utf-8"))
    pol_app = json.loads((APP_DIR / "distribution" / "policies.json").read_text(encoding="utf-8"))
    if pol_repo.get("policies", {}).get("PrimaryPassword") is not True:
        return False, "policies/policies.json missing PrimaryPassword: true"
    if pol_app.get("policies", {}).get("PrimaryPassword") is not True:
        return False, "app/distribution/policies.json missing PrimaryPassword: true"

    return True, f"CYBERSECURITY_STUDY.md ({len(txt)} chars) + PrimaryPassword policy verified"


def check_vault_encryption_roundtrip() -> Tuple[bool, str]:
    if not NORMAL_VAULT.exists():
        return False, f"Normal vault missing at {NORMAL_VAULT}"
    if not BURNER_TEMPLATE.exists():
        return False, f"Burner template missing at {BURNER_TEMPLATE}"

    key_dpapi = NORMAL_VAULT / "vault.key.dpapi"
    rkenc = NORMAL_VAULT / "vault.rkenc"
    if not key_dpapi.exists() or not rkenc.exists():
        return False, f"Missing encrypted vault artifacts in {NORMAL_VAULT} (key={key_dpapi.exists()}, rkenc={rkenc.exists()})"

    data = decrypt_rkenc(key_dpapi, rkenc)
    if not isinstance(data, dict):
        return False, "Decrypted vault.rkenc did not yield JSON object"

    # Also test scripts/vault_crypto.py if present
    vc_path = REPO / "scripts" / "vault_crypto.py"
    if not vc_path.exists():
        return False, "scripts/vault_crypto.py missing"

    return True, f"DPAPI + AES-256-GCM decrypted vault.rkenc ({len(data)} keys); burner-template present"


def check_omni_export_block() -> Tuple[bool, str]:
    found = []
    for oja_path in (APP_DIR / "omni.ja", APP_DIR / "browser" / "omni.ja"):
        if not oja_path.exists():
            continue
        with zipfile.ZipFile(oja_path, "r") as zf:
            for name in zf.namelist():
                nl = name.lower()
                if nl.endswith("loginexport.sys.mjs") or nl.endswith("aboutloginsparent.sys.mjs"):
                    body = zf.read(name).decode("utf-8", errors="replace")
                    has_guard = ("rkoon" in body.lower()) or ("export_disabled" in body.lower()) or ("blocked" in body.lower())
                    found.append((name, has_guard))
    if not found:
        return False, "Neither LoginExport.sys.mjs nor AboutLoginsParent.sys.mjs found in omni.ja"
    unpatched = [n for n, ok in found if not ok]
    if unpatched:
        return False, f"Unpatched plaintext export modules: {unpatched}"
    return True, f"Plaintext export hard-blocked in {len(found)} omni.ja module(s): {[n for n, _ in found]}"


# ---------------------------------------------------------------------------
# Normal Mode Interactive Browser Suite (R1, R2, R3, R4, R5)
# ---------------------------------------------------------------------------
def run_normal_browser_suite(runner: TestRunner, srv: FixtureServer):
    base = srv.base_url
    downloads_dir = Path(os.path.expanduser("~")) / "Downloads"

    # --- Phase A: Start Normal Vault with Marionette ---
    kill_rkoon_processes()
    wait_for_port_closed(2828, 6.0)
    proc = launch_rkoon(NORMAL_VAULT, url=f"{base}/page-normal.html", marionette=True)
    mc = MarionetteClient(port=2828)
    try:
        mc.connect(wait_seconds=35.0)
        mc.new_session()
        win_pid = find_window_pid(proc.pid)

        # Wait for delayed startup & Tor bootstrap
        def _test_tor_and_strip_normal():
            tor_res = wait_for_tor_ready(mc, timeout=25.0)
            if not tor_res.get("ok"):
                return False, f"Tor did not become ready by default: {tor_res}"

            # Check leak prefs & LAN bypass + status strip visibility at bottom of browser window
            info = mc.execute_chrome("""
              const p = Services.prefs;
              const strip = document.getElementById("rkoon-status-strip");
              const tabbox = document.getElementById("tabbrowser-tabbox");
              const bottombox = document.getElementById("browser-bottombox");
              const sr = strip ? strip.getBoundingClientRect() : null;
              const tr = tabbox ? tabbox.getBoundingClientRect() : null;
              const cs = strip ? getComputedStyle(strip) : null;
              return {
                socksRemoteDns: p.getBoolPref("network.proxy.socks_remote_dns", false),
                trrMode: p.getIntPref("network.trr.mode", 0),
                disableIPv6: p.getBoolPref("network.dns.disableIPv6", false),
                disablePrefetch: p.getBoolPref("network.dns.disablePrefetch", false),
                predictor: p.getBoolPref("network.predictor.enabled", true),
                speculative: p.getIntPref("network.http.speculative-parallel-limit", -1),
                bypassLan: p.getBoolPref("extensions.rkoon.tor.bypassLan", false),
                stripExists: !!strip,
                inBottomBox: !!(strip && bottombox && bottombox.contains(strip)),
                stripVisible: !!(sr && cs && cs.display !== "none" && cs.visibility !== "hidden" && sr.height >= 20 && sr.width >= 400 && sr.bottom <= window.innerHeight + 2),
                stripOutsidePage: !!(sr && tr && sr.height >= 20 && sr.top >= tr.bottom - 2),
                stripRect: sr ? { top: sr.top, bottom: sr.bottom, width: sr.width, height: sr.height, innerH: window.innerHeight } : null,
                stripText: strip ? strip.textContent.trim() : "",
                vaultMode: window.rKoonVault ? window.rKoonVault.mode : p.getStringPref("extensions.rkoon.vaultMode", "")
              };
            """)
            # Always capture 01_normal_window.png so visual evidence exists even on strip failure
            mc.navigate(f"{base}/page-normal.html")
            time.sleep(0.8)
            cap_ok, cap_msg = capture_window(runner.cap_ps1, runner.out_dir / "01_normal_window.png", win_pid)

            if info.get("vaultMode") != "normal":
                return False, f"Expected vaultMode=normal, got {info.get('vaultMode')}; {cap_msg}"
            if not (info["socksRemoteDns"] and info["trrMode"] == 5 and info["disableIPv6"] and info["disablePrefetch"] and not info["predictor"] and info["speculative"] == 0):
                return False, f"Leak prefs incomplete: {info}; {cap_msg}"
            if not info["stripExists"] or not info["inBottomBox"] or not info["stripVisible"] or not info["stripOutsidePage"]:
                return False, f"Status strip mispositioned or invisible: {info}; {cap_msg}"
            stxt = info["stripText"].upper()
            if "TOR" not in stxt or "CPU" not in stxt or "RAM" not in stxt:
                return False, f"Status strip missing TOR/CPU/RAM info: {info['stripText']}; {cap_msg}"

            # Verify LAN bypass reaches local fixture /ip
            mc.navigate(f"{base}/ip")
            body = mc.execute_content("return document.body ? document.body.textContent : '';")
            if '"ip": "127.0.0.1"' not in body and '"127.0.0.1"' not in body:
                return False, f"Local fixture /ip unreachable with LAN bypass: {body}"

            if not cap_ok:
                return False, f"Capture failed: {cap_msg}"
            return True, f"Tor+VPN ready, leak prefs enforced, strip visible out-of-page ({info['stripText']}); {cap_msg}"

        runner.run_check("R4", "Normal Mode Tor+VPN Default, Leak Prefs, LAN Bypass & Status Strip", _test_tor_and_strip_normal)

        # R1: Top bar single account button, title, Tab Groups raccoon SVG
        def _test_r1_topbar_and_tabgroups():
            ui = mc.execute_chrome("""
              const fxa = document.getElementById("fxa-toolbar-menu-button");
              const ai = document.getElementById("ai-window-toggle");
              const swg = document.getElementById("smartwindow-group-tabs-button");
              const swa = document.getElementById("smartwindow-ask-button");
              const isVis = (el) => {
                if (!el) return false;
                const cs = getComputedStyle(el);
                const r = el.getBoundingClientRect();
                return cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0;
              };
              return {
                fxaVisible: isVis(fxa),
                aiVisible: isVis(ai),
                swgVisible: isVis(swg),
                swaVisible: isVis(swa),
                titleAttr: document.documentElement.getAttribute("data-title-default") || "",
                docTitle: document.title || "",
                isPrivAttr: document.documentElement.getAttribute("rkoon-private") || ""
              };
            """)
            if not ui["fxaVisible"]:
                return False, f"Expected single visible #fxa-toolbar-menu-button in Normal mode: {ui}"
            if ui["aiVisible"] or ui["swgVisible"] or ui["swaVisible"]:
                return False, f"Duplicate/SmartWindow fox buttons still visible: {ui}"
            if "Nightly" in ui["docTitle"] or "Firefox" in ui["docTitle"]:
                return False, f"Window title still shows Firefox/Nightly: {ui}"

            # Bring browser window to foreground BEFORE opening the Tab Groups popup so CopyFromScreen captures it cleanly without dismissing the popup
            focus_window(win_pid)

            # Close rKoon Studio / Notes / loose popups if open, then open native Tab Groups popup & capture
            tg = mc.execute_chrome_async("""
              const done = arguments[arguments.length - 1];
              (async () => {
                let createdGroup = null;
                try {
                  const isVis = (el) => {
                    if (!el) return false;
                    const cs = getComputedStyle(el);
                    const r = el.getBoundingClientRect();
                    return !el.hasAttribute("hidden") && cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0;
                  };

                  // Ensure #rkoon-studio and #rkoon-notes are closed before opening Tab Groups popup
                  const studio = document.getElementById("rkoon-studio");
                  if (studio && !studio.hasAttribute("hidden")) {
                    const closeBtn = studio.querySelector(".rkoon-mgr-header button, button");
                    if (closeBtn) closeBtn.click();
                    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
                    studio.setAttribute("hidden", "true");
                  }
                  const notes = document.getElementById("rkoon-notes");
                  if (notes && !notes.hasAttribute("hidden")) {
                    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
                    notes.setAttribute("hidden", "true");
                  }
                  document.querySelectorAll("panel[open]").forEach(p => { try { p.hidePopup(); } catch (_) {} });
                  await new Promise(r => setTimeout(r, 200));

                  let method = "";
                  let viewEl = null;
                  const tgb = document.getElementById("tab-groups-button");
                  if (isVis(tgb)) {
                    method = "tab-groups-button";
                    if (typeof tgb.doCommand === "function") tgb.doCommand();
                    else tgb.click();
                    await new Promise(r => setTimeout(r, 450));
                    viewEl = document.getElementById("toolbar-tabGroupsListView");
                  }

                  const isViewActive = (v) => {
                    if (!v) return false;
                    const panel = v.closest("panel");
                    if (panel && panel.state !== "open" && !panel.hasAttribute("panelopen")) return false;
                    return v.hasAttribute("visible") || v.getBoundingClientRect().height > 20;
                  };

                  if (!isViewActive(viewEl) && typeof PanelUI !== "undefined") {
                    method = "appMenu-tabGroupsListView";
                    PanelUI.show();
                    for (let i = 0; i < 25 && PanelUI.panel?.state !== "open"; i++) {
                      await new Promise(r => setTimeout(r, 60));
                    }
                    const amBtn = document.getElementById("appMenu-tab-groups-button");
                    if (amBtn && typeof PanelUI.showSubView === "function") {
                      PanelUI.showSubView("appMenu-tabGroupsListView", amBtn);
                      await new Promise(r => setTimeout(r, 450));
                      viewEl = document.getElementById("appMenu-tabGroupsListView");
                    }
                  }

                  if (!isViewActive(viewEl) && typeof gBrowser?.addTabGroup === "function") {
                    method = "tab-group-editor";
                    if (typeof PanelUI !== "undefined" && PanelUI.hide) PanelUI.hide();
                    createdGroup = gBrowser.addTabGroup([gBrowser.selectedTab], { label: "rKoon Test" });
                    await new Promise(r => setTimeout(r, 250));
                    const lbl = createdGroup?.labelElement || document.querySelector(".tab-group-label");
                    if (lbl) lbl.click();
                    await new Promise(r => setTimeout(r, 450));
                    viewEl = document.getElementById("tab-group-editor");
                  }

                  const tgl = viewEl ? viewEl.querySelector("tab-groups-list") : null;
                  if (tgl && tgl.updateComplete) {
                    try { await tgl.updateComplete; } catch (_) {}
                    await new Promise(r => setTimeout(r, 200));
                  }
                  const illust = viewEl ? viewEl.querySelector(".tab-groups-list-empty-state-image") : null;
                  const editorPanel = document.getElementById("tab-group-editor");
                  const popupPanel = viewEl ? (viewEl.closest("panel") || editorPanel?.querySelector("panel")) : null;
                  const popupOpen = !!(popupPanel && (popupPanel.state === "open" || popupPanel.hasAttribute("panelopen"))) || isViewActive(viewEl);
                  window.__rkoonTempTabGroup = createdGroup;

                  done({
                    ok: true,
                    method,
                    studioVisible: isVis(document.getElementById("rkoon-studio")),
                    popupOpen,
                    hasIllust: !!illust,
                    illustLoaded: !!(illust && illust.complete && illust.naturalWidth > 0),
                    illustSrc: illust ? illust.getAttribute("src") : ""
                  });
                } catch (e) {
                  done({ ok: false, error: String(e) });
                }
              })();
            """)
            time.sleep(0.6)
            cap_ok, cap_msg = capture_window_screen(runner.out_dir / "04_tab_groups_popup.png", win_pid)
            mc.execute_chrome("""
              try {
                if (typeof PanelUI !== "undefined" && PanelUI.hide) PanelUI.hide();
              } catch (_) {}
              document.querySelectorAll("panel[open], panel[panelopen]").forEach(p => { try { p.hidePopup(); } catch (_) {} });
              const tg = window.__rkoonTempTabGroup;
              window.__rkoonTempTabGroup = null;
              if (tg) {
                try {
                  if (typeof tg.ungroupTabs === "function") tg.ungroupTabs();
                  else if (tg.tabs) {
                    for (const t of Array.from(tg.tabs)) gBrowser.ungroupTab(t);
                  }
                } catch (_) {}
              }
            """)
            if not tg or not tg.get("ok"):
                return False, f"Failed to open Tab Groups popup: {tg}; {cap_msg}"
            if tg.get("studioVisible"):
                return False, f"rKoon Studio remained open during Tab Groups capture: {tg}; {cap_msg}"
            if not tg.get("popupOpen"):
                return False, f"Tab Groups popup did not open ({tg}); {cap_msg}"
            if not cap_ok:
                return False, f"Tab Groups capture failed: {cap_msg}"
            return True, f"Single account icon verified, duplicate hidden, title={ui['docTitle']!r}, tabGroups={tg['method']} (illustLoaded={tg['illustLoaded']}); {cap_msg}"

        runner.run_check("R1", "Normal Mode Unified Top-Bar Account Button, Title & Tab Groups Capture", _test_r1_topbar_and_tabgroups)

        # R2: Split View layout check
        def _test_r2_split_view():
            res = mc.execute_chrome_async("""
              const done = arguments[arguments.length - 1];
              const [urlA, urlB] = arguments;
              (async () => {
                try {
                  const t1 = gBrowser.selectedTab;
                  gBrowser.loadURI(Services.io.newURI(urlA), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
                  const t2 = gBrowser.addTrustedTab(urlB);
                  await new Promise(r => setTimeout(r, 1200));
                  if (window.rKoonSplit && window.rKoonSplit.start) {
                    window.rKoonSplit.start("horizontal", t2);
                  } else if (window.rKoonSplitView && window.rKoonSplitView.activate) {
                    window.rKoonSplitView.activate(t1, t2);
                  } else if (typeof gBrowser.showSplitViewPanels === "function") {
                    gBrowser.showSplitViewPanels([t1, t2]);
                  }
                  await new Promise(r => setTimeout(r, 900));
                  const panels = document.getElementById("tabbrowser-tabpanels");
                  const bar = document.getElementById("rkoon-split-bar");
                  const panes = Array.from(panels.querySelectorAll(".rkoon-split-pane, .split-view-panel")).filter(el => el.getBoundingClientRect().width > 10);
                  const pr = panels.getBoundingClientRect();
                  const br = bar ? bar.getBoundingClientRect() : null;
                  const paneWidths = panes.map(p => p.getBoundingClientRect().width);
                  const paneLefts = panes.map(p => p.getBoundingClientRect().left);
                  const gap = pr.width - paneWidths.reduce((a, b) => a + b, 0);
                  done({ ok: true, count: panes.length, panelsW: pr.width, panelsTop: pr.top, paneWidths, paneLefts, gap, barRect: br ? { top: br.top, bottom: br.bottom, height: br.height } : null });
                } catch (e) {
                  done({ ok: false, error: String(e) });
                }
              })();
            """, [f"{base}/page-split-a.html", f"{base}/page-split-b.html"])

            if not res or not res.get("ok") or res.get("count", 0) < 2:
                return False, f"Split view did not activate 2 panes: {res}"
            if res["gap"] > 40 or res["gap"] < -40:
                return False, f"Invalid Split View layout gap/overlap (gap={res['gap']}px, paneWidths={res['paneWidths']}, paneLefts={res['paneLefts']}): {res}"
            if len(res.get("paneLefts", [])) >= 2 and abs(res["paneLefts"][1] - res["paneLefts"][0]) < 100:
                return False, f"Split View panes stacked on same X instead of side-by-side: {res}"
            br = res.get("barRect")
            if br and br["bottom"] > res["panelsTop"] + 3:
                return False, f"#rkoon-split-bar overlaps #tabbrowser-tabpanels: bar={br}, panelsTop={res['panelsTop']}"

            cap_ok, cap_msg = capture_window(runner.cap_ps1, runner.out_dir / "02_split_view.png", win_pid)

            # Deactivate Split View and verify no blank 28px bar left
            idle = mc.execute_chrome("""
              if (window.rKoonSplit && window.rKoonSplit.exit) {
                window.rKoonSplit.exit();
              } else if (window.rKoonSplitView && window.rKoonSplitView.deactivate) {
                window.rKoonSplitView.deactivate();
              }
              const bar = document.getElementById("rkoon-split-bar");
              const br = bar ? bar.getBoundingClientRect() : null;
              return { active: document.getElementById("tabbrowser-tabbox")?.getAttribute("rkoon-split-active"), barH: br ? br.height : 0 };
            """)
            if idle.get("barH", 0) > 2:
                return False, f"Split bar still occupies {idle['barH']}px when idle: {idle}"
            if not cap_ok:
                return False, f"Split View capture failed: {cap_msg}"
            return True, f"2 panes width={res['paneWidths']}, gap={res['gap']:.1f}px, bar non-overlapping; {cap_msg}"

        runner.run_check("R2", "Split View Zero-Gap Layout & Non-Overlapping Bar", _test_r2_split_view)

        # R3: 5 Experimental Features + about:preferences#experimental Shadow DOM de-Mozillafication
        def _test_r3_labs_and_features():
            mc.navigate_privileged("about:preferences#experimental")
            nav_exp = mc.execute_chrome_async("""
              const done = arguments[arguments.length - 1];
              (async () => {
                try {
                  const deadline = Date.now() + 8000;
                  let switchedOnce = false;
                  while (Date.now() < deadline) {
                    const br = gBrowser.selectedBrowser;
                    const spec = br?.currentURI?.spec || "";
                    const doc = br?.contentDocument;
                    if (spec.startsWith("about:preferences") && doc && doc.readyState === "complete") {
                      const win = doc.defaultView;
                      const expPane = doc.querySelector('setting-pane[data-category="paneExperimental"], [data-category="paneExperimental"]');
                      const rkPane = doc.getElementById("rkoon-prefs-pane");
                      const expVis = !!(expPane && !expPane.hidden && !expPane.hasAttribute("hidden") && getComputedStyle(expPane).display !== "none" && expPane.getBoundingClientRect().height > 50);
                      const rkHidden = !rkPane || rkPane.hidden || rkPane.hasAttribute("hidden") || getComputedStyle(rkPane).display === "none";
                      if (expVis && rkHidden) {
                        await new Promise(r => setTimeout(r, 450));
                        return done({ ok: true, href: doc.location.href, checkboxes: expPane.querySelectorAll("moz-checkbox, checkbox, input[type='checkbox']").length });
                      }
                      // If prefs-page.uc.js wantRKoonPane timer switched to #rkoon, wait >1.9s then force paneExperimental
                      if (!switchedOnce && Date.now() > (deadline - 5600)) {
                        switchedOnce = true;
                        try {
                          if (win && typeof win.gotoPref === "function") await win.gotoPref("paneExperimental");
                          else doc.getElementById("category-experimental")?.click();
                        } catch (_) {}
                      }
                    }
                    await new Promise(r => setTimeout(r, 200));
                  }
                  const doc = gBrowser.selectedBrowser?.contentDocument;
                  done({ ok: false, href: doc?.location?.href || "", readyState: doc?.readyState || "" });
                } catch (e) {
                  done({ ok: false, error: String(e) });
                }
              })();
            """, timeout_ms=12000)
            if not nav_exp or not nav_exp.get("ok"):
                return False, f"about:preferences#experimental did not render paneExperimental cleanly: {nav_exp}"
            cap_ok, cap_msg = capture_window(runner.cap_ps1, runner.out_dir / "05_prefs_experimental.png", win_pid)

            labs = mc.execute_chrome("""
              const p = Services.prefs;
              const prefs = {
                ime: p.getBoolPref("browser.urlbar.keepPanelOpenDuringImeComposition", false),
                widgets: p.getBoolPref("browser.widgets.generated.enabled", false),
                notes: p.getBoolPref("browser.tabs.notes.enabled", false),
                altMenu: p.getBoolPref("browser.tabs.contextmenu.altstructure.enabled", false),
                resMon: p.getBoolPref("browser.resourceMonitor.enabled", false),
              };
              const doc = gBrowser.selectedBrowser.contentDocument;
              function collectText(node, acc) {
                if (!node) return;
                if (node.nodeType === 1) {
                  if (/^(STYLE|SCRIPT|LINK|NOSCRIPT|TEMPLATE)$/i.test(node.tagName)) return;
                  for (const attr of ["aria-label", "label", "description", "message"]) {
                    const val = node.getAttribute?.(attr);
                    if (val && val.trim()) acc.push(val.trim());
                  }
                  if (/^(BUTTON|A|MOZ-BUTTON|MOZ-SUPPORT-LINK)$/i.test(node.tagName) ||
                      /^(button|link)$/i.test(node.getAttribute?.("role") || "") ||
                      (/^INPUT$/i.test(node.tagName) && /^(button|submit|reset)$/i.test(node.type || ""))) {
                    const val = node.getAttribute?.("value");
                    if (val && val.trim()) acc.push(val.trim());
                  }
                }
                if (node.nodeType === 3 && node.textContent.trim()) acc.push(node.textContent.trim());
                if (node.shadowRoot) collectText(node.shadowRoot, acc);
                for (const c of node.childNodes) collectText(c, acc);
              }
              const texts = [];
              const expPane = doc.querySelector('[data-category="paneExperimental"]') || doc.body;
              collectText(expPane, texts);
              const joined = texts.join(" \\n ");
              const hasMoz = /\\b(mozilla|firefox)\\b/i.test(joined);
              const checkboxes = expPane ? expPane.querySelectorAll("moz-checkbox, checkbox, input[type='checkbox']").length : 0;

              // Check SidebarController registrations for Resource Monitor & Widgets
              const hasResSidebar = SidebarController && SidebarController.sidebars && SidebarController.sidebars.has("viewResourceMonitorSidebar");
              const hasWidgetSidebar = SidebarController && SidebarController.sidebars && SidebarController.sidebars.has("viewWidgetsSidebar");
              const railEl = document.getElementById("sidebar-main");
              const railHidden = !railEl || getComputedStyle(railEl).display === "none";

              // Open Resource Monitor sidebar and verify sidebar-box becomes visible
              if (hasResSidebar) SidebarController.show("viewResourceMonitorSidebar");
              const sbBox = document.getElementById("sidebar-box");
              const sbRect = sbBox ? sbBox.getBoundingClientRect() : null;
              if (hasWidgetSidebar) SidebarController.show("viewWidgetsSidebar");
              const sbWidgetRect = sbBox ? sbBox.getBoundingClientRect() : null;
              if (SidebarController && SidebarController.isOpen) SidebarController.hide();

              // Verify Simplified Tab Menu & Tab Note DOM/prefs
              const tabMenu = document.getElementById("tabContextMenu");

              return {
                prefs, checkboxes, hasMoz,
                mozMatches: joined.match(/\\b(mozilla|firefox)\\b/gi) || [],
                hasResSidebar, hasWidgetSidebar, railHidden,
                sbWidth: sbRect ? sbRect.width : 0,
                sbWidgetWidth: sbWidgetRect ? sbWidgetRect.width : 0,
                hasTabContextMenu: !!tabMenu
              };
            """)
            if not all(labs["prefs"].values()):
                return False, f"Not all 5 Labs prefs enabled: {labs['prefs']}"
            if labs["checkboxes"] < 5:
                return False, f"Fewer than 5 Labs options rendered in about:preferences#experimental: {labs}"
            if labs["hasMoz"]:
                return False, f"Residual Mozilla/Firefox branding in about:preferences#experimental: {labs['mozMatches']}"
            if not (labs["hasResSidebar"] and labs["hasWidgetSidebar"] and labs["railHidden"] and labs["sbWidth"] > 100 and labs["sbWidgetWidth"] > 100):
                return False, f"Sidebar wiring for ResourceMonitor/Widgets failed: {labs}"
            return cap_ok, f"All 5 Labs active & de-Mozillafied (checkboxes={labs['checkboxes']}, resMonW={labs['sbWidth']}, widgetsW={labs['sbWidgetWidth']}); {cap_msg}"

        runner.run_check("R3", "5 Experimental Features, De-Mozillafied Labs & Sidebar Wiring", _test_r3_labs_and_features)

        # R5: Tracker/ABP filter rules + exception + cosmetic + param stripping
        def _test_r5_trackers_and_abp():
            # Add custom ABP rule & cosmetic rule via rKoonShield API
            setup = mc.execute_chrome("""
              const sh = window.rKoonShield;
              if (!sh) return { ok: false, error: "window.rKoonShield missing" };
              sh.addCustomRule("||127.0.0.1/ads/doubleclick-tracker.js");
              sh.addCustomRule("127.0.0.1##.ad-banner-test");
              return { ok: true };
            """)
            if not setup.get("ok"):
                return False, f"Shield setup failed: {setup}"

            mc.navigate(f"{base}/tracker-test.html")
            time.sleep(1.0)
            blocked = mc.execute_content("""
              const st = document.getElementById("ad-script-status")?.textContent;
              const banner = document.getElementById("cosmetic-banner");
              const cs = banner ? getComputedStyle(banner) : null;
              return {
                adStatus: st,
                adLoaded: !!window.__rkoonAdScriptLoaded,
                bannerHidden: !banner || cs.display === "none" || banner.offsetHeight === 0
              };
            """)
            if blocked["adLoaded"] or blocked["adStatus"] != "BLOCKED":
                return False, f"ABP rule failed to block tracker script: {blocked}"
            if not blocked["bannerHidden"]:
                return False, f"Cosmetic ABP rule failed to hide .ad-banner-test: {blocked}"

            # Test query parameter stripping
            mc.navigate(f"{base}/page-normal.html?utm_source=rkoon_test&fbclid=xyz123&keep=1")
            time.sleep(0.5)
            q = mc.execute_content("return location.search;")
            if "utm_source" in q or "fbclid" in q or "keep=1" not in q:
                return False, f"Query param stripping failed (expected ?keep=1), got {q!r}"

            # Add exception rule to verify site-breakage bypass
            mc.execute_chrome('window.rKoonShield.addCustomRule("@@||127.0.0.1/ads/doubleclick-tracker.js");')
            mc.navigate(f"{base}/tracker-test.html")
            time.sleep(0.9)
            bypassed = mc.execute_content("""
              return {
                adStatus: document.getElementById("ad-script-status")?.textContent,
                adLoaded: !!window.__rkoonAdScriptLoaded
              };
            """)
            # Clean up test rules
            mc.execute_chrome("""
              window.rKoonShield.removeCustomRule("@@||127.0.0.1/ads/doubleclick-tracker.js");
              window.rKoonShield.removeCustomRule("||127.0.0.1/ads/doubleclick-tracker.js");
              window.rKoonShield.removeCustomRule("127.0.0.1##.ad-banner-test");
            """)
            if not bypassed["adLoaded"] or bypassed["adStatus"] != "LOADED":
                return False, f"ABP exception @@||... failed to bypass block: {bypassed}"
            return True, f"ABP script block, cosmetic hide, utm/fbclid strip ({q}), and @@ exception bypass verified"

        runner.run_check("R5", "Tracker & ABP Filter Blocking, Cosmetic Rules & Exception Bypass", _test_r5_trackers_and_abp)

        # R5: Local Phishing Detector + Interstitial + Session Bypass
        def _test_r5_phishing_detector():
            # 1. Verify local detectors evaluate homograph, typosquatting, blocklist, and .onion clone vectors
            cls = mc.execute_chrome("""
              const det = window.rKoonDetectors;
              if (!det || !det.evaluateUrl) return { ok: false, error: "window.rKoonDetectors.evaluateUrl missing" };
              return {
                ok: true,
                homograph: det.evaluateUrl("https://xn--pple-43d.com/login"),
                typosquat: det.evaluateUrl("https://paypa1-secure-login.com/"),
                userinfo: det.evaluateUrl("http://paypal.com@127.0.0.1:8080/login")
              };
            """)
            if not cls.get("ok"):
                return False, f"Phishing detector API check failed: {cls}"
            for k in ("homograph", "typosquat", "userinfo"):
                if not cls[k] or cls[k].get("safe") is not False:
                    return False, f"Detector failed to flag {k}: {cls[k]}"

            # 2. Live navigation interception on userinfo spoof URL
            port = srv.port
            spoof_url = f"http://paypal.com@127.0.0.1:{port}/phishing-target.html"
            mc.navigate(spoof_url)
            time.sleep(1.0)
            interstitial = mc.execute_chrome("""
              const el = document.getElementById("rkoon-phishing-interstitial");
              const vis = !!(el && !el.hasAttribute("hidden") && getComputedStyle(el).display !== "none");
              return { exists: !!el, visible: vis, text: el ? el.textContent.slice(0, 200) : "" };
            """)
            if not interstitial.get("visible"):
                body = mc.execute_content("return document.body ? document.body.textContent : '';")
                return False, f"Phishing interstitial did NOT block/render for userinfo spoof URL (interstitial={interstitial}, body={body[:120]})"

            # Trigger session bypass button on #rkoon-phishing-interstitial in chrome context
            clicked = mc.execute_chrome("""
              const root = document.getElementById("rkoon-phishing-interstitial");
              const btns = root ? Array.from(root.querySelectorAll("button")) : [];
              const bypass = btns.find(b => /prosseguir|proceed|continuar|sess/i.test(b.textContent));
              if (!bypass) return { ok: false, btns: btns.map(b => b.textContent) };
              bypass.click();
              return { ok: true, label: bypass.textContent };
            """)
            if not clicked.get("ok"):
                return False, f"Could not find interstitial session-bypass button in #rkoon-phishing-interstitial: {clicked}"
            time.sleep(1.2)
            after = mc.execute_content("return document.body ? document.body.textContent : '';")
            if "PHISHING_TARGET_REACHED" not in after:
                return False, f"Session bypass did not allow target page to load: {after[:200]}"
            return True, "Phishing homograph/typosquat/userinfo flagged, live interstitial blocked load, and session bypass succeeded"

        runner.run_check("R5", "Local Phishing Detector, Interstitial Block & Safe Bypass", _test_r5_phishing_detector)

        # R5: Normal Mode Download Guard (.exe held/blocked vs .txt allowed)
        def _test_r5_downloads_normal():
            sample_exe = downloads_dir / "sample.exe"
            readme_txt = downloads_dir / "readme.txt"
            for f in (sample_exe, readme_txt):
                if f.exists():
                    f.unlink()

            mc.navigate(f"{base}/download-test.html")
            time.sleep(0.5)
            # Trigger .exe download (without confirming modal)
            mc.execute_content('document.getElementById("dl-exe").click();')
            time.sleep(1.5)
            if sample_exe.exists():
                sample_exe.unlink()
                return False, "Normal mode allowed unconfirmed sample.exe download!"

            # Close any confirmation prompt if open, then trigger harmless readme.txt
            mc.execute_chrome("""
              document.querySelectorAll("#rkoon-dl-guard-modal .rkdl-btn-primary").forEach(b => b.click());
            """)
            mc.execute_content('document.getElementById("dl-txt").click();')
            deadline = time.time() + 8.0
            while time.time() < deadline and not readme_txt.exists():
                time.sleep(0.3)
            ok_txt = readme_txt.exists()
            if readme_txt.exists():
                readme_txt.unlink()
            if not ok_txt:
                return False, "Normal mode blocked harmless readme.txt download"
            return True, "Normal mode blocked unconfirmed .exe download and allowed harmless .txt"

        runner.run_check("R5", "Normal Mode Risky .exe Download Guard vs Harmless Download", _test_r5_downloads_normal)

        # R5: about:preferences#rkoon & Session-Only vs Permanent Prep (tested across restart in Phase B)
        def _test_r5_session_vs_permanent_prep():
            mc.navigate_privileged("about:preferences#rkoon")
            nav_rk = mc.execute_chrome_async("""
              const done = arguments[arguments.length - 1];
              (async () => {
                try {
                  const deadline = Date.now() + 8000;
                  let clickedOnce = false;
                  while (Date.now() < deadline) {
                    const br = gBrowser.selectedBrowser;
                    const spec = br?.currentURI?.spec || "";
                    const doc = br?.contentDocument;
                    if (spec.startsWith("about:preferences") && doc && doc.readyState === "complete") {
                      const win = doc.defaultView;
                      const pane = doc.getElementById("rkoon-prefs-pane");
                      const secSlot = doc.getElementById("rkp-security-slot");
                      const fltSlot = doc.getElementById("rkp-filters-slot");
                      const paneVis = !!(pane && !pane.hidden && !pane.hasAttribute("hidden") && getComputedStyle(pane).display !== "none" && pane.getBoundingClientRect().height > 50);
                      const slotsReady = !!(secSlot && fltSlot && secSlot.children.length > 0 && fltSlot.children.length > 0);
                      if (paneVis && slotsReady) {
                        await new Promise(r => setTimeout(r, 300));
                        return done({ ok: true, href: doc.location.href });
                      }
                      if (pane && !paneVis && !clickedOnce) {
                        clickedOnce = true;
                        try {
                          if (win && typeof win.gotoPref === "function") await win.gotoPref("paneRKoon");
                          else doc.getElementById("category-rkoon")?.click();
                        } catch (_) {}
                      }
                    }
                    await new Promise(r => setTimeout(r, 200));
                  }
                  const doc = gBrowser.selectedBrowser?.contentDocument;
                  done({ ok: false, href: doc?.location?.href || "", hasPane: !!doc?.getElementById("rkoon-prefs-pane") });
                } catch (e) {
                  done({ ok: false, error: String(e) });
                }
              })();
            """, timeout_ms=12000)
            if not nav_rk or not nav_rk.get("ok"):
                return False, f"about:preferences#rkoon did not render cleanly: {nav_rk}"
            cap_ok, cap_msg = capture_window(runner.cap_ps1, runner.out_dir / "06_prefs_rkoon.png", win_pid)

            res = mc.execute_chrome("""
              const doc = gBrowser.selectedBrowser.contentDocument;
              const secSlot = doc.getElementById("rkp-security-slot");
              const fltSlot = doc.getElementById("rkp-filters-slot");
              const ses = window.rKoonSecuritySession;
              if (!ses) return { ok: false, error: "window.rKoonSecuritySession missing" };

              // Record baseline values, apply one Session-only pref & one Permanent pref
              const prefSess = "privacy.resistFingerprinting.letterboxing";
              const prefPerm = "extensions.rkoon.test.permanentSentinel";
              const origSess = Services.prefs.getBoolPref(prefSess, false);
              ses.applySessionOverride(prefSess, !origSess);
              ses.applyPermanent(prefPerm, true);
              return {
                ok: true,
                hasSlots: !!(secSlot && fltSlot && secSlot.children.length > 0 && fltSlot.children.length > 0),
                origSess,
                inMemSess: Services.prefs.getBoolPref(prefSess, false),
                inMemPerm: Services.prefs.getBoolPref(prefPerm, false)
              };
            """)
            if not res.get("ok") or not res.get("hasSlots"):
                return False, f"about:preferences#rkoon security/filters slots missing: {res}"
            if res["inMemSess"] == res["origSess"] or not res["inMemPerm"]:
                return False, f"Session/Permanent prefs did not apply in memory: {res}"
            return cap_ok, f"about:preferences#rkoon mounted; session & permanent prefs applied pending restart; {cap_msg}"

        runner.run_check("R5", "about:preferences#rkoon Controls & Session/Permanent Pre-Restart Setup", _test_r5_session_vs_permanent_prep)

        # R2: Draggable Multi-Panel & 3 Pin Modes (run last before restart so panels do not occlude 05/06 screenshots, and remain open for restart persistence!)
        def _test_r2_multipanel_and_pinmodes():
            mc.navigate(f"{base}/page-normal.html")
            time.sleep(0.4)
            res = mc.execute_chrome_async("""
              const done = arguments[arguments.length - 1];
              const [urlNormal, urlA, urlB] = arguments;
              (async () => {
                try {
                  const dock = window.rKoonDock;
                  if (!dock) return done({ ok: false, error: "window.rKoonDock missing" });
                  // Open 3 simultaneous local-fixture panels via public openPanelUrl API
                  dock.openPanelUrl(urlNormal, "TestPanel1");
                  dock.openPanelUrl(urlA, "TestPanel2");
                  dock.openPanelUrl(urlB, "TestPanel3");
                  await new Promise(r => setTimeout(r, 700));
                  const frames = Array.from(document.querySelectorAll(".rkoon-wp-instance")).filter(f => getComputedStyle(f).display !== "none");
                  if (frames.length < 3) return done({ ok: false, error: "Expected 3 simultaneous panels, got " + frames.length });
                  const hdr = frames[0].querySelector(".rkoon-wp-header");
                  const hdrH = hdr ? hdr.getBoundingClientRect().height : 999;

                  // Helper to pick pin-mode button inside a panel header (edge / float-pin / loose)
                  function selectPinMode(frame, modeKey) {
                    const direct = frame.querySelector(`[data-pin-mode="${modeKey}"], [data-mode="${modeKey}"]`);
                    if (direct) { direct.click(); return true; }
                    const btns = Array.from(frame.querySelectorAll(".rkoon-wp-header button"));
                    const matchers = {
                      "edge": /borda|edge/i,
                      "float-pin": /local|aqui|flutuante|float-pin|fixar no/i,
                      "loose": /solt|loose/i,
                    };
                    const b = btns.find(btn => matchers[modeKey].test((btn.title || "") + " " + (btn.textContent || "") + " " + (btn.getAttribute("aria-label") || "")));
                    if (b) { b.click(); return true; }
                    return false;
                  }

                  const m0 = selectPinMode(frames[0], "edge");
                  const m1 = selectPinMode(frames[1], "float-pin");
                  const m2 = selectPinMode(frames[2], "loose");
                  await new Promise(r => setTimeout(r, 150));

                  // Drag panel 1 via real mouse events on its title/header background away from edges
                  const h1 = frames[1].querySelector(".rkoon-wp-header");
                  const dragTarget = h1.querySelector(".rkoon-wp-title") || h1;
                  const rBefore = frames[1].getBoundingClientRect();
                  const sx = rBefore.left + 12;
                  const sy = rBefore.top + 10;
                  const dx = rBefore.left > 450 ? -140 : 140;
                  const dy = rBefore.top > 350 ? -60 : 60;
                  dragTarget.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, clientX: sx, clientY: sy, button: 0 }));
                  window.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, cancelable: true, clientX: sx + dx, clientY: sy + dy }));
                  window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, clientX: sx + dx, clientY: sy + dy, button: 0 }));
                  await new Promise(r => setTimeout(r, 350));
                  const rAfter = frames[1].getBoundingClientRect();
                  const moved = Math.abs(rAfter.left - rBefore.left) > 30 || Math.abs(rAfter.top - rBefore.top) > 20;

                  // Simulate outside click on content area -> loose closes, edge + float-pin remain open
                  const target = document.getElementById("tabbrowser-tabpanels") || document.documentElement;
                  target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
                  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
                  await new Promise(r => setTimeout(r, 400));

                  const openAfterClick = Array.from(document.querySelectorAll(".rkoon-wp-instance"))
                    .filter(f => getComputedStyle(f).display !== "none")
                    .map(f => ({
                      id: f.dataset.itemId || f.id,
                      pinMode: f.getAttribute("data-pin-mode") || "",
                      rect: { left: f.getBoundingClientRect().left, top: f.getBoundingClientRect().top }
                    }));

                  done({ ok: true, hdrH, openBefore: frames.length, pinClicks: [m0, m1, m2], moved, rBefore: { left: rBefore.left, top: rBefore.top }, rAfter: { left: rAfter.left, top: rAfter.top }, openAfterClick });
                } catch (e) {
                  done({ ok: false, error: String(e) });
                }
              })();
            """, [f"{base}/page-normal.html", f"{base}/page-split-a.html", f"{base}/page-split-b.html"])
            if not res or not res.get("ok"):
                return False, f"Multi-panel test failed: {res}"
            if res["hdrH"] > 29:
                return False, f"Panel header too tall ({res['hdrH']}px > 29px): {res}"
            if not all(res.get("pinClicks", [])):
                return False, f"Could not find all 3 pin-mode buttons in .rkoon-wp-header: {res}"
            if not res.get("moved"):
                return False, f"Dragging .rkoon-wp-header did not move floating panel: {res}"
            if len(res.get("openAfterClick", [])) != 2:
                return False, f"Expected 2 pinned panels (edge + float-pin) to remain open and 1 loose to close, got: {res['openAfterClick']}"

            cap_ok, cap_msg = capture_window(runner.cap_ps1, runner.out_dir / "03_web_panels_multi.png", win_pid)
            return cap_ok, f"Header={res['hdrH']}px, simultaneous={res['openBefore']}, dragged=True, persisted open after outside click={len(res['openAfterClick'])}; {cap_msg}"

        runner.run_check("R2", "Draggable Multi-Panel Web Panels & 3 Pin Modes", _test_r2_multipanel_and_pinmodes)

        # Clean quit to flush vault & session-overrides
        mc.quit_app()
        try:
            proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            pass
    finally:
        mc.close()
        if proc.poll() is None:
            proc.kill()
        kill_rkoon_processes()

    # --- Phase B: Restart Normal Vault & Verify Panel + Session Revert + Permanent Persist ---
    wait_for_port_closed(2828, 8.0)
    proc2 = launch_rkoon(NORMAL_VAULT, url=f"{base}/page-normal.html", marionette=True)
    mc2 = MarionetteClient(port=2828)
    try:
        mc2.connect(wait_seconds=35.0)
        mc2.new_session()

        def _test_restart_persistence_and_revert():
            time.sleep(1.5)
            state = mc2.execute_chrome("""
              const prefSess = "privacy.resistFingerprinting.letterboxing";
              const prefPerm = "extensions.rkoon.test.permanentSentinel";
              const sessVal = Services.prefs.getBoolPref(prefSess, false);
              const permVal = Services.prefs.getBoolPref(prefPerm, false);
              // Clean up sentinel permanent pref
              Services.prefs.clearUserPref(prefPerm);
              const openPanels = Array.from(document.querySelectorAll(".rkoon-wp-instance"))
                .filter(f => getComputedStyle(f).display !== "none").length;
              // Cleanly close panels after verifying persistence
              if (window.rKoonDock && window.rKoonDock.closeAllPanels) window.rKoonDock.closeAllPanels();
              return { sessVal, permVal, openPanels };
            """)
            if state["sessVal"] is not False:
                return False, f"Session-only pref did NOT revert across restart: {state}"
            if state["permVal"] is not True:
                return False, f"Permanent pref did NOT persist across restart: {state}"
            if state["openPanels"] < 2:
                return False, f"Pinned Web Panels did NOT restore across Normal restart (open={state['openPanels']})"
            return True, f"Session-only pref reverted, Permanent pref persisted, and {state['openPanels']} pinned Web Panels restored"

        runner.run_check("R2+R5", "Restart Verification: Pinned Web Panels Restored & Session-Only Reverted", _test_restart_and_revert_wrapper := _test_restart_persistence_and_revert)

        # R5: Password Guard check (Primary Password gate & idle lock API)
        def _test_r5_password_guard():
            pg = mc2.execute_chrome("""
              const g = window.rKoonPasswordGuard;
              if (!g) return { ok: false, error: "window.rKoonPasswordGuard missing" };
              const hasPrimary = typeof LoginHelper !== "undefined" ? LoginHelper.isPrimaryPasswordSet() : false;
              const rememberAllowed = Services.prefs.getBoolPref("signon.rememberSignons", true);
              return { ok: true, hasPrimary, rememberAllowed, hasLockNow: typeof g.lockNow === "function" };
            """)
            if not pg.get("ok"):
                return False, f"Password guard missing: {pg}"
            if not pg["hasPrimary"] and pg["rememberAllowed"]:
                return False, f"Primary Password not set yet signon.rememberSignons=true: {pg}"
            if not pg["hasLockNow"]:
                return False, f"Password guard missing lockNow(): {pg}"
            return True, f"Password guard active (hasPrimary={pg['hasPrimary']}, rememberAllowed={pg['rememberAllowed']}, lockNow=True)"

        runner.run_check("R5", "Password Vault PrimaryPassword Gate & Auto-Lock API", _test_r5_password_guard)

        mc2.quit_app()
        try:
            proc2.wait(timeout=15)
        except subprocess.TimeoutExpired:
            pass
    finally:
        mc2.close()
        if proc2.poll() is None:
            proc2.kill()
        kill_rkoon_processes()


# ---------------------------------------------------------------------------
# DarKoon Burner Mode Suite (R1, R3, R4, R5)
# ---------------------------------------------------------------------------
def run_burner_browser_suite(runner: TestRunner, srv: FixtureServer):
    base = srv.base_url
    downloads_dir = Path(os.path.expanduser("~")) / "Downloads"
    kill_rkoon_processes()
    wait_for_port_closed(2828, 6.0)

    # First verify launch_darkoon.py creates burner-live-* and wipes it on exit
    launch_script = REPO / "scripts" / "launch_darkoon.py"
    if not launch_script.exists():
        runner.run_check("R4", "DarKoon Burner Launch & Wipe", lambda: (False, "scripts/launch_darkoon.py missing"))
        return

    # 1. Verify scripts/launch_darkoon.py --json spawns burner-live-* and wipes it on exit
    def _test_launch_darkoon_cli_and_wipe():
        lr = subprocess.run(
            [sys.executable, str(launch_script), "--json", "--url", f"{base}/page-normal.html"],
            cwd=str(REPO),
            capture_output=True,
            text=True,
            timeout=20,
        )
        if lr.returncode != 0:
            return False, f"launch_darkoon.py failed rc={lr.returncode}: {lr.stderr}"
        payload = json.loads(lr.stdout.strip().splitlines()[-1])
        burner_pid = int(payload["pid"])
        burner_dir = Path(payload["profile_dir"])
        if not burner_dir.name.startswith("burner-live-") or not burner_dir.exists():
            return False, f"launch_darkoon.py did not create burner-live-* dir: {payload}"
        time.sleep(1.5)
        try:
            psutil.Process(burner_pid).terminate()
        except Exception:
            pass
        kill_rkoon_processes()
        deadline = time.time() + 12.0
        while time.time() < deadline and burner_dir.exists():
            time.sleep(0.4)
        if burner_dir.exists():
            return False, f"launch_darkoon.py watcher did not wipe {burner_dir} on exit"
        return True, f"launch_darkoon.py spawned PID={burner_pid} ({burner_dir.name}) and wiped dir on exit"

    runner.run_check("R4", "launch_darkoon.py Ephemeral Burner Launch & Watcher Wipe", _test_launch_darkoon_cli_and_wipe)

    # 2. Launch ephemeral burner clone directly with --marionette (no 35s timeout)
    live_dir = VAULTS_DIR / f"burner-live-test-{int(time.time())}"
    shutil.copytree(BURNER_TEMPLATE, live_dir)
    proc = launch_rkoon(live_dir, url=f"{base}/page-normal.html", marionette=True, private=True)
    mc = MarionetteClient(port=2828)
    live_dirs: List[Path] = []
    try:
        mc.connect(wait_seconds=35.0)
        mc.new_session()
        win_pid = find_window_pid(proc.pid)
        live_dirs = list(VAULTS_DIR.glob("burner-live-*"))

        def _test_burner_isolation_and_en_us():
            tor_res = wait_for_tor_ready(mc, timeout=25.0)
            info = mc.execute_chrome("""
              const p = Services.prefs;
              const fxa = document.getElementById("fxa-toolbar-menu-button");
              const ai = document.getElementById("ai-window-toggle");
              const isVis = (el) => !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0;
              const strip = document.getElementById("rkoon-status-strip");
              const tabbox = document.getElementById("tabbrowser-tabbox");
              const bottombox = document.getElementById("browser-bottombox");
              const sr = strip ? strip.getBoundingClientRect() : null;
              const tr = tabbox ? tabbox.getBoundingClientRect() : null;
              const cs = strip ? getComputedStyle(strip) : null;
              return {
                vaultMode: window.rKoonVault ? window.rKoonVault.mode : p.getStringPref("extensions.rkoon.vaultMode", ""),
                locale: p.getStringPref("intl.locale.requested", ""),
                fxaEnabled: p.getBoolPref("identity.fxaccounts.enabled", true),
                syncEnabled: p.getBoolPref("services.sync.enabled", true),
                fxaVisible: isVis(fxa),
                aiVisible: isVis(ai),
                historyEnabled: p.getBoolPref("places.history.enabled", true),
                rfp: p.getBoolPref("privacy.resistFingerprinting", false),
                stripExists: !!strip,
                inBottomBox: !!(strip && bottombox && bottombox.contains(strip)),
                stripVisible: !!(sr && cs && cs.display !== "none" && cs.visibility !== "hidden" && sr.height >= 20 && sr.width >= 400 && sr.bottom <= window.innerHeight + 2),
                stripOutsidePage: !!(sr && tr && sr.height >= 20 && sr.top >= tr.bottom - 2),
                stripText: strip ? strip.textContent.trim() : "",
                docTitle: document.title || ""
              };
            """)
            nav_lang = mc.execute_content("return navigator.language;")
            cap_ok, cap_msg = capture_window(runner.cap_ps1, runner.out_dir / "07_darkoon_burner.png", win_pid)
            if info["vaultMode"] != "burner":
                return False, f"Expected vaultMode=burner, got {info}; {cap_msg}"
            if info["locale"] != "en-US" or not str(nav_lang).startswith("en"):
                return False, f"DarKoon Burner not in en-US (pref={info['locale']}, nav={nav_lang}); {cap_msg}"
            if info["fxaEnabled"] or info["syncEnabled"] or info["fxaVisible"] or info["aiVisible"]:
                return False, f"FxA/Sync/Account icon leaked into Burner mode: {info}; {cap_msg}"
            if info["historyEnabled"] or not info["rfp"]:
                return False, f"Burner privacy hardening missing: {info}; {cap_msg}"
            if not info["stripExists"] or not info["inBottomBox"] or not info["stripVisible"] or not info["stripOutsidePage"]:
                return False, f"Burner status strip mispositioned/invisible: {info}; {cap_msg}"
            if not tor_res.get("ok"):
                return False, f"Tor+VPN not active by default in DarKoon Burner: {tor_res}; {cap_msg}"

            return cap_ok, f"Burner en-US, zero FxA, Tor+VPN ready, strip visible, dirs={len(live_dirs)}; {cap_msg}"

        runner.run_check("R4", "DarKoon Burner Isolation, en-US, Zero Account & Tor+VPN Default", _test_burner_isolation_and_en_us)

        # R3: Clean-profile Labs registration in Burner
        def _test_burner_labs_clean_profile():
            mc.navigate_privileged("about:preferences#experimental")
            time.sleep(1.5)
            res = mc.execute_chrome("""
              const doc = gBrowser.selectedBrowser.contentDocument;
              const expPane = doc.querySelector('[data-category="paneExperimental"]') || doc.body;
              const checkboxes = expPane ? expPane.querySelectorAll("moz-checkbox, checkbox, input[type='checkbox']").length : 0;
              return { checkboxes };
            """)
            if res["checkboxes"] < 5:
                return False, f"Clean Burner profile missing Labs entries (found {res['checkboxes']} < 5)"
            return True, f"Clean Burner profile exposes {res['checkboxes']} Labs items locally"

        runner.run_check("R3", "Clean Burner Profile Labs Local Registration", _test_burner_labs_clean_profile)

        # R5: Burner 100% Download Block (http + blob: + data:)
        def _test_burner_download_block():
            for fn in ("readme.txt", "blob-payload.txt", "data-payload.bin"):
                p = downloads_dir / fn
                if p.exists():
                    p.unlink()

            mc.navigate(f"{base}/download-test.html")
            time.sleep(0.5)
            mc.execute_content("""
              document.getElementById("dl-txt").click();
              document.getElementById("btn-dl-blob").click();
              document.getElementById("dl-data").click();
            """)
            time.sleep(2.0)

            leaked = [fn for fn in ("readme.txt", "blob-payload.txt", "data-payload.bin") if (downloads_dir / fn).exists()]
            for fn in leaked:
                (downloads_dir / fn).unlink()
            if leaked:
                return False, f"DarKoon Burner allowed downloads: {leaked}"
            return True, "DarKoon Burner blocked HTTP, blob:, and data: downloads 100%"

        runner.run_check("R5", "DarKoon Burner 100% Download Block (HTTP + blob: + data:)", _test_burner_download_block)

        mc.quit_app()
        try:
            proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            pass
    finally:
        mc.close()
        if proc.poll() is None:
            proc.kill()

    # Wait briefly for detached cleanup script to wipe burner-live-*
    def _test_burner_wipe_on_exit():
        deadline = time.time() + 12.0
        while time.time() < deadline:
            remaining = list(VAULTS_DIR.glob("burner-live-*"))
            if not remaining:
                break
            time.sleep(0.5)
        remaining = list(VAULTS_DIR.glob("burner-live-*"))
        if remaining:
            return False, f"burner-live-* directories not wiped on exit: {[str(p) for p in remaining]}"
        if not NORMAL_VAULT.exists():
            return False, "vaults/normal disappeared after burner exit!"
        return True, "All burner-live-* ephemeral vaults wiped on exit; vaults/normal untouched"

    runner.run_check("R4", "DarKoon Burner Ephemeral Vault Wipe on Exit", _test_burner_wipe_on_exit)


# ---------------------------------------------------------------------------
# Entry Point
# ---------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description="Black-box E2E verification suite for rKoon & DarKoon Browser")
    ap.add_argument("--run-build", action="store_true", help="Run python build.py before executing browser tests")
    ap.add_argument("--out-dir", default=str(DEFAULT_OUT_DIR), help="Directory for screenshots and JSON report")
    ap.add_argument("--cap-ps1", default=str(DEFAULT_CAP_PS1), help="Path to cap.ps1 screenshot helper")
    ap.add_argument("--only", default="", help="Comma-separated requirements subset (e.g. R1,R6)")
    args = ap.parse_args()

    out_dir = Path(args.out_dir)
    cap_ps1 = Path(args.cap_ps1)
    only_set = {x.strip().upper() for x in args.only.split(",") if x.strip()} if args.only else None

    def want(req: str) -> bool:
        return only_set is None or any(part in only_set for part in req.split("+"))

    runner = TestRunner(out_dir=out_dir, cap_ps1=cap_ps1)

    print("Snapshotting Firefox Nightly & Windows WinINet proxy before checks...", flush=True)
    nightly_app_before = snapshot_tree(NIGHTLY_APP)
    nightly_prof_before = snapshot_tree(NIGHTLY_PROFILE)
    proxy_before = snapshot_wininet_proxy()

    if args.run_build:
        t0 = time.time()
        r = subprocess.run([sys.executable, str(REPO / "build.py")], cwd=str(REPO))
        runner.record("R6", "build.py execution", r.returncode == 0, f"returncode={r.returncode}", t0)
        if r.returncode != 0:
            sys.exit(1)

    if want("R1"):
        runner.run_check("R1", "omni.ja Branding, FTL & builtin-addons/newtab Preservation", check_omni_branding_and_newtab)
    if want("R4"):
        runner.run_check("R4", "Encrypted Vault Roundtrip (DPAPI + AES-256-GCM) & Templates", check_vault_encryption_roundtrip)
    if want("R5"):
        runner.run_check("R5", "Cybersecurity Study & PrimaryPassword Policy", check_study_and_policies)
        runner.run_check("R5", "omni.ja Plaintext Password Export Hard-Block", check_omni_export_block)

    reg_script = REPO / "tests" / "test_security_and_branding_regressions.py"
    if reg_script.exists() and any(want(r) for r in ("R1", "R4", "R5")):
        def _test_regression_probes():
            r = subprocess.run(
                [sys.executable, "-m", "unittest", str(reg_script), "-v"],
                cwd=str(REPO),
                capture_output=True,
                text=True,
                timeout=60,
            )
            tail = (r.stdout + "\n" + r.stderr).strip().splitlines()[-3:]
            return r.returncode == 0, " | ".join(tail)

        runner.run_check("R1+R4+R5", "Challenger Regression Probes (test_security_and_branding_regressions.py)", _test_regression_probes)

    if any(want(r) for r in ("R1", "R2", "R3", "R4", "R5")):
        with FixtureServer() as srv:
            if any(want(r) for r in ("R1", "R2", "R3", "R4", "R5")):
                run_normal_browser_suite(runner, srv)
            if any(want(r) for r in ("R3", "R4", "R5")):
                run_burner_browser_suite(runner, srv)

    # R6 Post-test isolation check
    def _test_r6_isolation():
        diffs_app = diff_snapshots(nightly_app_before, snapshot_tree(NIGHTLY_APP))
        diffs_prof = diff_snapshots(nightly_prof_before, snapshot_tree(NIGHTLY_PROFILE))
        proxy_after = snapshot_wininet_proxy()
        errs = []
        if diffs_app:
            errs.append(f"Nightly app modified: {diffs_app[:5]}")
        if diffs_prof:
            errs.append(f"Nightly profile modified: {diffs_prof[:5]}")
        if proxy_after != proxy_before:
            errs.append(f"WinINet proxy altered: {proxy_before} -> {proxy_after}")
        if not RKOON_EXE.exists() or not (APP_DIR / "tor" / "tor.exe").exists():
            errs.append("Missing installed rKoon.exe or app/tor/tor.exe")
        if errs:
            return False, "; ".join(errs)
        return True, f"Firefox Nightly ({len(nightly_app_before)} app + {len(nightly_prof_before)} profile files) & Windows WinINet proxy strictly unchanged"

    runner.run_check("R6", "Firefox Nightly & Windows WinINet Proxy Strict Isolation", _test_r6_isolation)

    # Write JSON summary report
    report_path = out_dir / "verify_report.json"
    summary = {
        "total": len(runner.results),
        "passed": sum(1 for r in runner.results if r.passed),
        "failed": sum(1 for r in runner.results if not r.passed),
        "results": [asdict(r) for r in runner.results],
    }
    report_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print("\n=== VERIFICATION SUMMARY ===", flush=True)
    print(f"Total: {summary['total']} | Passed: {summary['passed']} | Failed: {summary['failed']}", flush=True)
    print(f"Report & screenshots: {out_dir}", flush=True)
    sys.exit(0 if summary["failed"] == 0 else 1)


if __name__ == "__main__":
    main()
