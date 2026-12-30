"""rKoon & DarKoon Encrypted Vault Cryptography (Windows DPAPI + AES-256-GCM)."""

from __future__ import annotations

import argparse
import ctypes
from ctypes import wintypes
import json
import os
import shutil
import stat
import sys
import time
from typing import Any

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MAGIC = b"RKV1"
AAD = b"rkoon-vault-v1"
KEY_BYTES = 32
NONCE_BYTES = 12
CRYPTPROTECT_UI_FORBIDDEN = 0x1


class _DATA_BLOB(ctypes.Structure):
    _fields_ = [
        ("cbData", wintypes.DWORD),
        ("pbData", ctypes.POINTER(ctypes.c_ubyte)),
    ]


_crypt32 = ctypes.windll.crypt32
_kernel32 = ctypes.windll.kernel32

_crypt32.CryptProtectData.argtypes = [
    ctypes.POINTER(_DATA_BLOB),
    wintypes.LPCWSTR,
    ctypes.POINTER(_DATA_BLOB),
    ctypes.c_void_p,
    ctypes.c_void_p,
    wintypes.DWORD,
    ctypes.POINTER(_DATA_BLOB),
]
_crypt32.CryptProtectData.restype = wintypes.BOOL

_crypt32.CryptUnprotectData.argtypes = [
    ctypes.POINTER(_DATA_BLOB),
    ctypes.POINTER(wintypes.LPWSTR),
    ctypes.POINTER(_DATA_BLOB),
    ctypes.c_void_p,
    ctypes.c_void_p,
    wintypes.DWORD,
    ctypes.POINTER(_DATA_BLOB),
]
_crypt32.CryptUnprotectData.restype = wintypes.BOOL

_kernel32.LocalFree.argtypes = [ctypes.c_void_p]
_kernel32.LocalFree.restype = ctypes.c_void_p


def dpapi_protect(raw_bytes: bytes, description: str = "rKoon Vault Key") -> bytes:
    if not raw_bytes:
        raise ValueError("Cannot DPAPI-protect empty payload")
    buf = (ctypes.c_ubyte * len(raw_bytes)).from_buffer_copy(raw_bytes)
    blob_in = _DATA_BLOB(len(raw_bytes), buf)
    blob_out = _DATA_BLOB()
    ok = _crypt32.CryptProtectData(
        ctypes.byref(blob_in),
        description,
        None,
        None,
        None,
        CRYPTPROTECT_UI_FORBIDDEN,
        ctypes.byref(blob_out),
    )
    if not ok:
        raise ctypes.WinError(ctypes.get_last_error() or None)
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        if blob_out.pbData:
            _kernel32.LocalFree(blob_out.pbData)


def dpapi_unprotect(protected_bytes: bytes) -> bytes:
    if not protected_bytes:
        raise ValueError("Empty DPAPI blob")
    buf = (ctypes.c_ubyte * len(protected_bytes)).from_buffer_copy(protected_bytes)
    blob_in = _DATA_BLOB(len(protected_bytes), buf)
    blob_out = _DATA_BLOB()
    ok = _crypt32.CryptUnprotectData(
        ctypes.byref(blob_in),
        None,
        None,
        None,
        None,
        CRYPTPROTECT_UI_FORBIDDEN,
        ctypes.byref(blob_out),
    )
    if not ok:
        raise ctypes.WinError(ctypes.get_last_error() or None)
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        if blob_out.pbData:
            _kernel32.LocalFree(blob_out.pbData)


def generate_key() -> bytes:
    return os.urandom(KEY_BYTES)


def encrypt_bytes(key: bytes, plaintext: bytes, aad: bytes = AAD) -> bytes:
    if len(key) != KEY_BYTES:
        raise ValueError(f"Expected {KEY_BYTES}-byte AES-256 key, got {len(key)}")
    nonce = os.urandom(NONCE_BYTES)
    ct = AESGCM(key).encrypt(nonce, plaintext, aad)
    return MAGIC + nonce + ct


def decrypt_bytes(key: bytes, blob: bytes, aad: bytes = AAD) -> bytes:
    if len(key) != KEY_BYTES:
        raise ValueError(f"Expected {KEY_BYTES}-byte AES-256 key, got {len(key)}")
    min_len = len(MAGIC) + NONCE_BYTES + 16
    if len(blob) < min_len or blob[: len(MAGIC)] != MAGIC:
        raise ValueError("Invalid vault.rkenc header or length")
    nonce = blob[len(MAGIC) : len(MAGIC) + NONCE_BYTES]
    ct = blob[len(MAGIC) + NONCE_BYTES :]
    return AESGCM(key).decrypt(nonce, ct, aad)


def encrypt_json(key: bytes, data: dict[str, Any]) -> bytes:
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return encrypt_bytes(key, raw)


def decrypt_json(key: bytes, blob: bytes) -> dict[str, Any]:
    raw = decrypt_bytes(key, blob)
    parsed = json.loads(raw.decode("utf-8"))
    if not isinstance(parsed, dict):
        raise ValueError("Vault JSON root must be an object")
    return parsed


def load_or_create_dpapi_key(key_path: str) -> bytes:
    if os.path.exists(key_path):
        raw_key = dpapi_unprotect(open(key_path, "rb").read())
        if len(raw_key) != KEY_BYTES:
            raise ValueError(f"Corrupt DPAPI key length in {key_path}")
        return raw_key
    os.makedirs(os.path.dirname(key_path), exist_ok=True)
    raw_key = generate_key()
    sealed = dpapi_protect(raw_key)
    tmp = key_path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(sealed)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, key_path)
    return raw_key


def read_vault_json(vault_dir: str, default: dict[str, Any] | None = None) -> dict[str, Any]:
    key_path = os.path.join(vault_dir, "vault.key.dpapi")
    enc_path = os.path.join(vault_dir, "vault.rkenc")
    if not os.path.exists(enc_path):
        return dict(default) if default is not None else {}
    if not os.path.exists(key_path):
        raise FileNotFoundError(f"Missing DPAPI key file: {key_path}")
    key = load_or_create_dpapi_key(key_path)
    with open(enc_path, "rb") as f:
        return decrypt_json(key, f.read())


def write_vault_json(vault_dir: str, data: dict[str, Any]) -> None:
    os.makedirs(vault_dir, exist_ok=True)
    key_path = os.path.join(vault_dir, "vault.key.dpapi")
    enc_path = os.path.join(vault_dir, "vault.rkenc")
    key = load_or_create_dpapi_key(key_path)
    blob = encrypt_json(key, data)
    tmp = enc_path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(blob)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, enc_path)


class EphemeralVault:
    """In-memory ephemeral 256-bit AES-GCM vault for DarKoon Burner sessions."""

    def __init__(self) -> None:
        self._key = bytearray(generate_key())
        self._wiped = False

    def encrypt_json(self, data: dict[str, Any]) -> bytes:
        if self._wiped:
            raise RuntimeError("EphemeralVault key already wiped")
        return encrypt_json(bytes(self._key), data)

    def decrypt_json(self, blob: bytes) -> dict[str, Any]:
        if self._wiped:
            raise RuntimeError("EphemeralVault key already wiped")
        return decrypt_json(bytes(self._key), blob)

    def wipe(self) -> None:
        for i in range(len(self._key)):
            self._key[i] = 0
        self._wiped = True


def _clear_readonly(path: str) -> None:
    try:
        os.chmod(path, stat.S_IWRITE | stat.S_IREAD)
    except OSError:
        pass


def secure_wipe_file(path: str) -> bool:
    if not os.path.lexists(path):
        return True
    try:
        if os.path.islink(path):
            os.unlink(path)
            return True
        _clear_readonly(path)
        size = os.path.getsize(path)
        if size > 0:
            # Cap single overwrite buffer to 4 MiB chunks for large SQLite/cache files
            chunk = 4 * 1024 * 1024
            with open(path, "r+b", buffering=0) as f:
                for pattern in (None, b"\x00"):
                    f.seek(0)
                    rem = size
                    while rem > 0:
                        n = min(rem, chunk)
                        f.write(os.urandom(n) if pattern is None else pattern * n)
                        rem -= n
                    f.flush()
                    os.fsync(f.fileno())
                f.seek(0)
                f.truncate(0)
        os.unlink(path)
        return True
    except OSError:
        try:
            os.unlink(path)
            return True
        except OSError:
            return False


def secure_wipe_dir(dir_path: str, retries: int = 4) -> bool:
    if not os.path.exists(dir_path):
        return True
    for attempt in range(retries):
        for root, dirs, files in os.walk(dir_path, topdown=False):
            for fname in files:
                secure_wipe_file(os.path.join(root, fname))
            for dname in dirs:
                dp = os.path.join(root, dname)
                _clear_readonly(dp)
                try:
                    os.rmdir(dp)
                except OSError:
                    pass
        _clear_readonly(dir_path)
        try:
            os.rmdir(dir_path)
            return True
        except OSError:
            if attempt + 1 < retries:
                time.sleep(0.35)
    shutil.rmtree(dir_path, ignore_errors=True)
    return not os.path.exists(dir_path)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="rKoon Vault Crypto Utility")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_init = sub.add_parser("init-vault")
    p_init.add_argument("vault_dir")

    p_get = sub.add_parser("get")
    p_get.add_argument("vault_dir")
    p_get.add_argument("key")

    p_set = sub.add_parser("set")
    p_set.add_argument("vault_dir")
    p_set.add_argument("key")
    p_set.add_argument("value_json")

    sub.add_parser("self-test")

    args = ap.parse_args(argv)
    if args.cmd == "init-vault":
        data = read_vault_json(args.vault_dir, default={"_version": 1})
        if not os.path.exists(os.path.join(args.vault_dir, "vault.rkenc")):
            write_vault_json(args.vault_dir, data)
        else:
            load_or_create_dpapi_key(os.path.join(args.vault_dir, "vault.key.dpapi"))
        print(f"Vault ready: {args.vault_dir}")
        return 0
    if args.cmd == "get":
        data = read_vault_json(args.vault_dir)
        print(json.dumps(data.get(args.key), ensure_ascii=False))
        return 0
    if args.cmd == "set":
        data = read_vault_json(args.vault_dir)
        data[args.key] = json.loads(args.value_json)
        write_vault_json(args.vault_dir, data)
        return 0
    if args.cmd == "self-test":
        import tempfile
        with tempfile.TemporaryDirectory() as td:
            write_vault_json(td, {"vaultMode": "normal", "secret": "rkoon-test"})
            got = read_vault_json(td)
            assert got["secret"] == "rkoon-test", got
            ev = EphemeralVault()
            blob = ev.encrypt_json({"burner": True})
            assert ev.decrypt_json(blob)["burner"] is True
            ev.wipe()
            target = os.path.join(td, "wipe_me.bin")
            open(target, "wb").write(b"sensitive" * 100)
            assert secure_wipe_file(target) and not os.path.exists(target)
        print("vault_crypto self-test OK")
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
