// rKoon & DarKoon Browser — Isolated Encrypted Vaults (Windows DPAPI + AES-256-GCM + Burner Wipe)
(function () {
  "use strict";

  const MAGIC = new Uint8Array([0x52, 0x4b, 0x56, 0x31]); // "RKV1"
  const AAD = new TextEncoder().encode("rkoon-vault-v1");
  const CRYPTPROTECT_UI_FORBIDDEN = 0x1;
  const shared = Cu.getGlobalForObject(Services);

  function log(msg) {
    try { if (window.__rkoonLog) window.__rkoonLog(msg); } catch (_) {}
  }

  function getProfDir() {
    return Services.dirsvc.get("ProfD", Ci.nsIFile);
  }

  function detectVaultMode() {
    try {
      const prefMode = Services.prefs.getStringPref("extensions.rkoon.vaultMode", "").toLowerCase();
      if (prefMode === "burner") return "burner";
      const profPath = getProfDir().path.toLowerCase();
      if (profPath.includes("burner-live-") || profPath.includes("burner-template")) {
        return "burner";
      }
      if (prefMode === "normal") return "normal";
    } catch (_) {}
    return "normal";
  }

  function isWindowPrivateSafe(win) {
    try {
      if (typeof PrivateBrowsingUtils !== "undefined" && PrivateBrowsingUtils.isWindowPrivate) {
        return PrivateBrowsingUtils.isWindowPrivate(win);
      }
      const mod = ChromeUtils.importESModule("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");
      return mod.PrivateBrowsingUtils.isWindowPrivate(win);
    } catch (_) {
      return false;
    }
  }

  const vaultMode = detectVaultMode();
  const isBurner = vaultMode === "burner";
  const isPriv = isBurner || isWindowPrivateSafe(window);

  try {
    document.documentElement.setAttribute("rkoon-vault", vaultMode);
    if (isPriv) {
      document.documentElement.setAttribute("rkoon-private", "true");
    } else {
      document.documentElement.removeAttribute("rkoon-private");
    }
  } catch (_) {}

  function getCrypto() {
    if (typeof crypto !== "undefined" && crypto.subtle) return crypto;
    try {
      return Services.appShell.hiddenDOMWindow.crypto;
    } catch (_) {
      return null;
    }
  }

  function getCtypes() {
    try {
      return ChromeUtils.importESModule("moz-src:///toolkit/components/ctypes/ctypes.sys.mjs").ctypes;
    } catch (_) {
      const init = Cc["@mozilla.org/jsctypes;1"].createInstance();
      const scope = {};
      init(scope);
      return scope.ctypes;
    }
  }

  function createDpapiBridge() {
    const ctypes = getCtypes();
    const crypt32 = ctypes.open("Crypt32.dll");
    const kernel32 = ctypes.open("Kernel32.dll");

    const DATA_BLOB = new ctypes.StructType("DATA_BLOB", [
      { cbData: ctypes.uint32_t },
      { pbData: ctypes.uint8_t.ptr },
    ]);

    const CryptProtectData = crypt32.declare(
      "CryptProtectData",
      ctypes.winapi_abi,
      ctypes.bool,
      DATA_BLOB.ptr,
      ctypes.jschar.ptr,
      DATA_BLOB.ptr,
      ctypes.voidptr_t,
      ctypes.voidptr_t,
      ctypes.uint32_t,
      DATA_BLOB.ptr
    );

    const CryptUnprotectData = crypt32.declare(
      "CryptUnprotectData",
      ctypes.winapi_abi,
      ctypes.bool,
      DATA_BLOB.ptr,
      ctypes.jschar.ptr.ptr,
      DATA_BLOB.ptr,
      ctypes.voidptr_t,
      ctypes.voidptr_t,
      ctypes.uint32_t,
      DATA_BLOB.ptr
    );

    const LocalFree = kernel32.declare(
      "LocalFree",
      ctypes.winapi_abi,
      ctypes.voidptr_t,
      ctypes.voidptr_t
    );

    function protect(rawUint8) {
      const lenIn = rawUint8.length;
      const inArr = new (ctypes.uint8_t.array(lenIn))();
      for (let i = 0; i < lenIn; i++) inArr[i] = rawUint8[i];
      const blobIn = new DATA_BLOB(lenIn, inArr.addressOfElement(0));
      const blobOut = new DATA_BLOB();
      const ok = CryptProtectData(
        blobIn.address(),
        "rKoon Vault Key",
        null,
        null,
        null,
        CRYPTPROTECT_UI_FORBIDDEN,
        blobOut.address()
      );
      if (!ok) {
        throw new Error("CryptProtectData failed (winErr=" + ctypes.winLastError + ")");
      }
      try {
        const len = Number(blobOut.cbData);
        const view = ctypes.cast(blobOut.pbData, ctypes.uint8_t.array(len).ptr).contents;
        const out = new Uint8Array(len);
        for (let i = 0; i < len; i++) out[i] = view[i];
        return out;
      } finally {
        if (!blobOut.pbData.isNull()) LocalFree(blobOut.pbData);
      }
    }

    function unprotect(encUint8) {
      const lenIn = encUint8.length;
      const inArr = new (ctypes.uint8_t.array(lenIn))();
      for (let i = 0; i < lenIn; i++) inArr[i] = encUint8[i];
      const blobIn = new DATA_BLOB(lenIn, inArr.addressOfElement(0));
      const blobOut = new DATA_BLOB();
      const ok = CryptUnprotectData(
        blobIn.address(),
        null,
        null,
        null,
        null,
        CRYPTPROTECT_UI_FORBIDDEN,
        blobOut.address()
      );
      if (!ok) {
        throw new Error("CryptUnprotectData failed (winErr=" + ctypes.winLastError + ")");
      }
      try {
        const len = Number(blobOut.cbData);
        const view = ctypes.cast(blobOut.pbData, ctypes.uint8_t.array(len).ptr).contents;
        const out = new Uint8Array(len);
        for (let i = 0; i < len; i++) out[i] = view[i];
        return out;
      } finally {
        if (!blobOut.pbData.isNull()) LocalFree(blobOut.pbData);
      }
    }

    return { protect, unprotect };
  }

  function findNativeLauncher() {
    try {
      const greDir = Services.dirsvc.get("GreD", Ci.nsIFile);
      const installRoot = greDir.parent;
      if (installRoot) {
        const exe = installRoot.clone();
        exe.append("DarKoonLauncher.exe");
        if (exe.exists() && exe.isExecutable()) return exe;
      }
    } catch (_) {}
    return null;
  }

  function findLauncherScript() {
    try {
      const greDir = Services.dirsvc.get("GreD", Ci.nsIFile);
      const installRoot = greDir.parent;
      if (installRoot) {
        const cand = installRoot.clone();
        cand.append("scripts");
        cand.append("launch_darkoon.py");
        if (cand.exists()) return cand.path;
      }
    } catch (_) {}
    return null;
  }

  function findPythonExecutable() {
    const candidates = [];
    try {
      const pathEnv = Services.env.get("PATH") || "";
      for (const dir of pathEnv.split(";")) {
        const d = dir.trim();
        if (!d) continue;
        candidates.push(d + "\\pythonw.exe");
        candidates.push(d + "\\python.exe");
      }
    } catch (_) {}
    try {
      const localApp = Services.env.get("LOCALAPPDATA") || "";
      if (localApp) {
        for (const ver of ["Python313", "Python312", "Python311", "Python310"]) {
          candidates.push(`${localApp}\\Programs\\Python\\${ver}\\pythonw.exe`);
          candidates.push(`${localApp}\\Programs\\Python\\${ver}\\python.exe`);
        }
      }
    } catch (_) {}
    candidates.push("C:\\Windows\\pyw.exe");
    candidates.push("C:\\Windows\\py.exe");

    for (const p of candidates) {
      try {
        const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        f.initWithPath(p);
        if (f.exists() && f.isExecutable()) return f;
      } catch (_) {}
    }
    return null;
  }

  function spawnLauncherArgs(extraArgs) {
    const nativeExe = findNativeLauncher();
    if (nativeExe) {
      const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
      proc.init(nativeExe);
      proc.runAsync(extraArgs, extraArgs.length);
      return true;
    }
    const scriptPath = findLauncherScript();
    const pyFile = findPythonExecutable();
    if (!scriptPath || !pyFile) {
      log("WARN: Unable to locate DarKoonLauncher.exe or python/launch_darkoon.py");
      return false;
    }
    const args = [scriptPath, ...extraArgs];
    const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
    proc.init(pyFile);
    proc.runAsync(args, args.length);
    return true;
  }

  function getOrInitState() {
    if (shared.__rkoonVaultState) return shared.__rkoonVaultState;

    const DELETE_SENTINEL = Symbol("delete");
    const st = {
      mode: vaultMode,
      isBurner,
      profPath: getProfDir().path,
      cache: null,
      pendingMutations: new Map(),
      cryptoKey: null,
      burnerCipherBlob: null,
      writeQueue: Promise.resolve(),
      readyPromise: null,
      cleanupTriggered: false,
    };

    async function ensureCryptoKey() {
      if (st.cryptoKey) return st.cryptoKey;
      const c = getCrypto();
      if (!c || !c.subtle) throw new Error("WebCrypto subtle unavailable");

      if (st.isBurner) {
        st.cryptoKey = await c.subtle.generateKey(
          { name: "AES-GCM", length: 256 },
          false,
          ["encrypt", "decrypt"]
        );
        return st.cryptoKey;
      }

      const dpapi = createDpapiBridge();
      const keyFile = getProfDir().clone();
      keyFile.append("vault.key.dpapi");
      let rawKey;
      if (keyFile.exists()) {
        const encKey = await IOUtils.read(keyFile.path);
        rawKey = dpapi.unprotect(encKey);
      } else {
        rawKey = c.getRandomValues(new Uint8Array(32));
        const sealed = dpapi.protect(rawKey);
        await IOUtils.write(keyFile.path, sealed, { tmpPath: keyFile.path + ".tmp" });
      }
      st.cryptoKey = await c.subtle.importKey(
        "raw",
        rawKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
      );
      return st.cryptoKey;
    }

    async function encryptObject(obj) {
      const c = getCrypto();
      const key = await ensureCryptoKey();
      const nonce = c.getRandomValues(new Uint8Array(12));
      const plain = new TextEncoder().encode(JSON.stringify(obj));
      const ct = new Uint8Array(
        await c.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: AAD }, key, plain)
      );
      const out = new Uint8Array(MAGIC.length + nonce.length + ct.length);
      out.set(MAGIC, 0);
      out.set(nonce, MAGIC.length);
      out.set(ct, MAGIC.length + nonce.length);
      return out;
    }

    async function decryptObject(blob) {
      if (!blob || blob.length < MAGIC.length + 12 + 16) {
        throw new Error("Invalid vault.rkenc size");
      }
      for (let i = 0; i < MAGIC.length; i++) {
        if (blob[i] !== MAGIC[i]) throw new Error("Invalid vault.rkenc magic");
      }
      const c = getCrypto();
      const key = await ensureCryptoKey();
      const nonce = blob.slice(MAGIC.length, MAGIC.length + 12);
      const ct = blob.slice(MAGIC.length + 12);
      const plainBuf = await c.subtle.decrypt(
        { name: "AES-GCM", iv: nonce, additionalData: AAD },
        key,
        ct
      );
      const parsed = JSON.parse(new TextDecoder().decode(plainBuf));
      return parsed && typeof parsed === "object" ? parsed : {};
    }

    function applyPendingMutations() {
      if (!st.cache || st.pendingMutations.size === 0) return;
      for (const [k, v] of st.pendingMutations.entries()) {
        if (v === DELETE_SENTINEL) delete st.cache[k];
        else st.cache[k] = v;
      }
      st.pendingMutations.clear();
    }

    async function init() {
      if (st.cache !== null) return st.cache;
      if (st.isBurner) {
        await ensureCryptoKey();
        st.cache = { _version: 1, vaultMode: "burner" };
        applyPendingMutations();
        st.burnerCipherBlob = await encryptObject(st.cache);
        log("OK: DarKoon Burner ephemeral AES-256-GCM vault initialized in memory");
        return st.cache;
      }

      const encFile = getProfDir().clone();
      encFile.append("vault.rkenc");
      if (encFile.exists()) {
        try {
          const blob = await IOUtils.read(encFile.path);
          st.cache = await decryptObject(blob);
          applyPendingMutations();
          log("OK: Normal Vault decrypted via DPAPI + AES-256-GCM");
          return st.cache;
        } catch (e) {
          log("WARN: Failed decrypting vault.rkenc (" + e + "), re-initializing");
        }
      }
      st.cache = { _version: 1, vaultMode: "normal" };
      applyPendingMutations();
      const initialBlob = await encryptObject(st.cache);
      await IOUtils.write(encFile.path, initialBlob, { tmpPath: encFile.path + ".tmp" });
      log("OK: Initialized encrypted Normal Vault (vault.rkenc)");
      return st.cache;
    }

    async function flushLocked() {
      await init();
      applyPendingMutations();
      const blob = await encryptObject(st.cache);
      if (st.isBurner) {
        st.burnerCipherBlob = blob;
        return;
      }
      const encFile = getProfDir().clone();
      encFile.append("vault.rkenc");
      await IOUtils.write(encFile.path, blob, { tmpPath: encFile.path + ".tmp" });
    }

    function triggerBurnerCleanupSpawn() {
      if (!st.isBurner || st.cleanupTriggered) return;
      if (!st.profPath.toLowerCase().includes("burner-live-")) return;
      st.cleanupTriggered = true;
      try {
        const pid = Services.appinfo.processID;
        spawnLauncherArgs(["--cleanup", String(pid), st.profPath]);
      } catch (e) {
        log("WARN: triggerBurnerCleanupSpawn failed: " + e);
      }
    }

    function clearBurnerDataSyncOrPromise() {
      return new Promise((resolve) => {
        try {
          const CD = Ci.nsIClearDataService;
          Services.clearData.deleteData(
            CD.CLEAR_ALL || (
              CD.CLEAR_COOKIES |
              CD.CLEAR_ALL_CACHES |
              CD.CLEAR_DOM_STORAGES |
              CD.CLEAR_AUTH_TOKENS |
              CD.CLEAR_HSTS |
              CD.CLEAR_HISTORY
            ),
            {
              onDataDeleted() {
                log("OK: DarKoon Burner clearData completed");
                resolve();
              },
            }
          );
        } catch (_) {
          resolve();
        }
      });
    }

    st.init = init;
    st.flush = () => {
      st.writeQueue = st.writeQueue.then(() => flushLocked()).catch((e) => {
        log("ERROR flushing vault: " + e);
      });
      return st.writeQueue;
    };
    st.triggerBurnerCleanupSpawn = triggerBurnerCleanupSpawn;
    st.clearBurnerData = clearBurnerDataSyncOrPromise;
    st.readyPromise = init().catch((e) => {
      log("ERROR initializing vault: " + e);
      st.cache = { _version: 1, vaultMode: st.mode };
      return st.cache;
    });

    st.setKey = (key, clonedVal) => {
      if (st.cache !== null) {
        if (clonedVal === undefined) delete st.cache[key];
        else st.cache[key] = clonedVal;
      } else {
        st.pendingMutations.set(key, clonedVal === undefined ? DELETE_SENTINEL : clonedVal);
      }
      return st.flush();
    };

    try {
      const { AsyncShutdown } = ChromeUtils.importESModule("resource://gre/modules/AsyncShutdown.sys.mjs");
      const shutdownBarrier = (typeof IOUtils !== "undefined" && IOUtils.profileBeforeChange)
        ? IOUtils.profileBeforeChange
        : AsyncShutdown.profileBeforeChange;
      shutdownBarrier.addBlocker(
        "rKoonVault: flush & burner cleanup",
        async () => {
          await st.flush();
          if (st.isBurner) {
            st.cache = null;
            st.burnerCipherBlob = null;
            st.cryptoKey = null;
            await clearBurnerDataSyncOrPromise();
            triggerBurnerCleanupSpawn();
          }
        }
      );
    } catch (e) {
      log("WARN: AsyncShutdown blocker registration failed: " + e);
    }

    Services.obs.addObserver(
      {
        observe(_subject, topic) {
          if (topic === "quit-application-granted") {
            st.flush();
          } else if (topic === "quit-application") {
            st.flush();
            if (st.isBurner) triggerBurnerCleanupSpawn();
          }
        },
      },
      "quit-application-granted",
      false
    );
    Services.obs.addObserver(
      {
        observe() {
          st.flush();
          if (st.isBurner) triggerBurnerCleanupSpawn();
        },
      },
      "quit-application",
      false
    );

    shared.__rkoonVaultState = st;
    return st;
  }

  const st = getOrInitState();

  function cloneValue(val) {
    if (val === undefined) return undefined;
    try {
      return structuredClone(val);
    } catch (_) {
      return JSON.parse(JSON.stringify(val));
    }
  }

  window.rKoonVault = {
    mode: st.mode,
    isBurner: () => st.isBurner,
    profilePath: st.profPath,
    ready: st.readyPromise,
    async getJson(key, fallback = null) {
      await st.readyPromise;
      if (!st.cache || !Object.prototype.hasOwnProperty.call(st.cache, key)) {
        return cloneValue(fallback);
      }
      return cloneValue(st.cache[key]);
    },
    getCachedJson(key, fallback = null) {
      if (st.pendingMutations.has(key)) {
        const v = st.pendingMutations.get(key);
        return v === DELETE_SENTINEL ? cloneValue(fallback) : cloneValue(v);
      }
      if (!st.cache || !Object.prototype.hasOwnProperty.call(st.cache, key)) {
        return cloneValue(fallback);
      }
      return cloneValue(st.cache[key]);
    },
    async setJson(key, value) {
      const cloned = value === undefined ? undefined : cloneValue(value);
      await st.setKey(key, cloned);
      return true;
    },
    async flush() {
      return st.flush();
    },
    openBurner(url) {
      const extra = url ? ["--url", String(url)] : [];
      return spawnLauncherArgs(extra);
    },
    async wipeAndClose() {
      await st.flush();
      if (st.isBurner) {
        st.cache = null;
        st.burnerCipherBlob = null;
        st.cryptoKey = null;
        await st.clearBurnerData();
        st.triggerBurnerCleanupSpawn();
      }
      try {
        Services.startup.quit(Ci.nsIAppStartup.eForceQuit);
      } catch (_) {
        window.close();
      }
    },
  };
})();
