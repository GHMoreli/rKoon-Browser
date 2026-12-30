"""DarKoon Burner Launcher & Ephemeral Vault Wipe Manager."""

from __future__ import annotations

import argparse
import ctypes
from ctypes import wintypes
import json
import os
import shutil
import subprocess
import sys
import time
import uuid

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from vault_crypto import secure_wipe_dir

INSTALL_ROOT = os.path.join(os.environ["LOCALAPPDATA"], "rKoon Browser")
APP_DIR = os.path.join(INSTALL_ROOT, "app")
RK_EXE = os.path.join(APP_DIR, "rKoon.exe")
VAULTS_DIR = os.path.join(INSTALL_ROOT, "vaults")
BURNER_TEMPLATE = os.path.join(VAULTS_DIR, "burner-template")

SYNCHRONIZE = 0x00100000
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
WAIT_OBJECT_0 = 0x00000000
WAIT_TIMEOUT = 0x00000102
INFINITE = 0xFFFFFFFF

_kernel32 = ctypes.windll.kernel32
_kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
_kernel32.OpenProcess.restype = wintypes.HANDLE
_kernel32.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
_kernel32.WaitForSingleObject.restype = wintypes.DWORD
_kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
_kernel32.CloseHandle.restype = wintypes.BOOL


def is_pid_running(pid: int) -> bool:
    if pid <= 0:
        return False
    h = _kernel32.OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not h:
        return False
    try:
        res = _kernel32.WaitForSingleObject(h, 0)
        return res == WAIT_TIMEOUT
    finally:
        _kernel32.CloseHandle(h)


def wait_for_pid_exit(pid: int) -> None:
    if pid <= 0:
        return
    h = _kernel32.OpenProcess(SYNCHRONIZE, False, pid)
    if not h:
        return
    try:
        while True:
            res = _kernel32.WaitForSingleObject(h, 1000)
            if res != WAIT_TIMEOUT:
                break
    finally:
        _kernel32.CloseHandle(h)


def is_safe_burner_dir(target_dir: str) -> bool:
    vaults_abs = os.path.abspath(VAULTS_DIR)
    target_abs = os.path.abspath(target_dir)
    parent = os.path.dirname(target_abs)
    base = os.path.basename(target_abs)
    return os.path.normcase(parent) == os.path.normcase(vaults_abs) and base.startswith("burner-live-")


def sweep_stale_burners() -> list[str]:
    cleaned: list[str] = []
    if not os.path.isdir(VAULTS_DIR):
        return cleaned
    for entry in os.listdir(VAULTS_DIR):
        if not entry.startswith("burner-live-"):
            continue
        full = os.path.join(VAULTS_DIR, entry)
        if not os.path.isdir(full) or not is_safe_burner_dir(full):
            continue
        pid_file = os.path.join(full, "burner.pid")
        alive = False
        if os.path.exists(pid_file):
            try:
                pid = int(open(pid_file, "r", encoding="utf-8").read().strip())
                alive = is_pid_running(pid)
            except Exception:
                alive = False
        if not alive:
            if secure_wipe_dir(full, retries=3):
                cleaned.append(full)
    return cleaned


def _pythonw_executable() -> str:
    exe = sys.executable
    if exe.lower().endswith("python.exe"):
        cand = exe[:-10] + "pythonw.exe"
        if os.path.exists(cand):
            return cand
    return exe


def spawn_cleanup_watcher(pid: int, burner_dir: str) -> None:
    py = _pythonw_executable()
    flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
    subprocess.Popen(
        [py, os.path.abspath(__file__), "--cleanup", str(pid), os.path.abspath(burner_dir)],
        close_fds=True,
        creationflags=flags,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def launch_burner(wait: bool = False, url: str | None = None, as_json: bool = False) -> int:
    if not os.path.isdir(BURNER_TEMPLATE):
        raise FileNotFoundError(
            f"DarKoon burner-template not found at {BURNER_TEMPLATE}. Run build.py first."
        )
    if not os.path.exists(RK_EXE):
        raise FileNotFoundError(f"rKoon.exe not found at {RK_EXE}. Run build.py first.")

    swept = sweep_stale_burners()
    live_dir = os.path.join(VAULTS_DIR, f"burner-live-{uuid.uuid4().hex[:12]}")
    shutil.copytree(
        BURNER_TEMPLATE,
        live_dir,
        ignore=shutil.ignore_patterns(
            "parent.lock",
            "lock",
            "startupCache",
            "cache2",
            "rkoon.log",
            "burner.pid",
            "vault.key.dpapi",
            "vault.rkenc",
            "session-overrides.json",
        ),
    )

    target_url = url or "about:privatebrowsing"
    cmd = [RK_EXE, "--no-remote", "--profile", live_dir, "-new-window", target_url]
    proc = subprocess.Popen(
        cmd,
        cwd=APP_DIR,
        close_fds=True,
        creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
    )
    with open(os.path.join(live_dir, "burner.pid"), "w", encoding="utf-8") as f:
        f.write(str(proc.pid))

    if wait:
        proc.wait()
        time.sleep(0.5)
        secure_wipe_dir(live_dir, retries=8)
    else:
        spawn_cleanup_watcher(proc.pid, live_dir)

    if as_json:
        print(json.dumps({"pid": proc.pid, "profile_dir": live_dir, "swept": swept}))
    else:
        print(f"DarKoon Burner launched (PID={proc.pid}, dir={live_dir})")
    return 0


def cleanup_burner(pid: int, burner_dir: str) -> int:
    if not is_safe_burner_dir(burner_dir):
        sys.stderr.write(f"Refusing to wipe non-burner directory: {burner_dir}\n")
        return 2
    wait_for_pid_exit(pid)
    time.sleep(0.5)
    ok = secure_wipe_dir(burner_dir, retries=10)
    return 0 if ok else 1


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Launch or clean up DarKoon Burner vault")
    ap.add_argument("--cleanup", nargs=2, metavar=("PID", "DIR"), help="Wait for PID exit and securely wipe burner dir")
    ap.add_argument("--sweep", action="store_true", help="Sweep stale dead burner-live-* dirs only")
    ap.add_argument("--wait", action="store_true", help="Block until DarKoon exits and wipe synchronously")
    ap.add_argument("--url", default=None, help="Optional initial URL")
    ap.add_argument("--json", action="store_true", help="Output JSON launch info")
    args = ap.parse_args(argv)

    if args.cleanup:
        return cleanup_burner(int(args.cleanup[0]), args.cleanup[1])
    if args.sweep:
        cleaned = sweep_stale_burners()
        if args.json:
            print(json.dumps({"swept": cleaned}))
        else:
            print(f"Swept {len(cleaned)} stale burner vault(s).")
        return 0
    return launch_burner(wait=args.wait, url=args.url, as_json=args.json)


if __name__ == "__main__":
    raise SystemExit(main())
