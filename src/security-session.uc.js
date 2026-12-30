// rKoon Browser — Session-Only vs Permanent Security Controls Journal (Crash-Safe)
(function () {
  "use strict";

  const shared = Cu.getGlobalForObject(Services);

  function log(msg) {
    try {
      if (window.__rkoonLog) window.__rkoonLog(msg);
    } catch (_) {}
  }

  function getOverridesFile() {
    const prof = Services.dirsvc.get("ProfD", Ci.nsIFile);
    const f = prof.clone();
    f.append("session-overrides.json");
    return f;
  }

  function readFileSync(file) {
    try {
      if (!file.exists()) return [];
      const fis = Cc["@mozilla.org/network/file-input-stream;1"].createInstance(Ci.nsIFileInputStream);
      fis.init(file, -1, 0, 0);
      const cis = Cc["@mozilla.org/intl/converter-input-stream;1"].createInstance(Ci.nsIConverterInputStream);
      cis.init(fis, "UTF-8", 4096, 0xFFFD);
      let str = "";
      const out = {};
      while (cis.readString(4096, out) !== 0) {
        str += out.value;
      }
      cis.close();
      const parsed = JSON.parse(str);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      log("WARN security-session readFileSync: " + e);
      return [];
    }
  }

  function writeFileSync(file, entries) {
    try {
      if (!entries || entries.length === 0) {
        if (file.exists()) file.remove(false);
        return;
      }
      const tmp = file.parent.clone();
      tmp.append("session-overrides.json.tmp");
      const fos = Cc["@mozilla.org/network/file-output-stream;1"].createInstance(Ci.nsIFileOutputStream);
      fos.init(tmp, 0x02 | 0x08 | 0x20, 0o600, 0);
      const cos = Cc["@mozilla.org/intl/converter-output-stream;1"].createInstance(Ci.nsIConverterOutputStream);
      cos.init(fos, "UTF-8");
      cos.writeString(JSON.stringify(entries, null, 2));
      cos.close();
      tmp.moveTo(file.parent, file.leafName);
    } catch (e) {
      log("ERROR security-session writeFileSync: " + e);
    }
  }

  function detectPrefType(pref, fallbackVal) {
    try {
      const pt = Services.prefs.getPrefType(pref);
      if (pt === Services.prefs.PREF_BOOL) return "bool";
      if (pt === Services.prefs.PREF_INT) return "int";
      if (pt === Services.prefs.PREF_STRING) return "string";
    } catch (_) {}
    if (typeof fallbackVal === "boolean") return "bool";
    if (typeof fallbackVal === "number") return "int";
    return "string";
  }

  function readPrefValue(pref, type) {
    try {
      if (type === "bool") return Services.prefs.getBoolPref(pref, false);
      if (type === "int") return Services.prefs.getIntPref(pref, 0);
      return Services.prefs.getStringPref(pref, "");
    } catch (_) {
      return type === "bool" ? false : type === "int" ? 0 : "";
    }
  }

  function writePrefValue(pref, value, type) {
    try {
      if (type === "bool") Services.prefs.setBoolPref(pref, Boolean(value));
      else if (type === "int") Services.prefs.setIntPref(pref, parseInt(value, 10) || 0);
      else Services.prefs.setStringPref(pref, String(value ?? ""));
      return true;
    } catch (e) {
      log("ERROR writePrefValue(" + pref + "): " + e);
      return false;
    }
  }

  function broadcastUpdate() {
    try {
      const en = Services.wm.getEnumerator("navigator:browser");
      while (en.hasMoreElements()) {
        const w = en.getNext();
        try {
          w.dispatchEvent(new w.CustomEvent("rkoon-security-state-changed"));
          w.dispatchEvent(new w.CustomEvent("rkoon-session-overrides-changed"));
          if (w.rKoonStatusStrip && typeof w.rKoonStatusStrip.refresh === "function") {
            w.rKoonStatusStrip.refresh();
          }
        } catch (_) {}
      }
    } catch (_) {}
  }

  function getManager() {
    if (shared.__rkoonSecuritySessionMgr) return shared.__rkoonSecuritySessionMgr;

    let cache = readFileSync(getOverridesFile());
    let reverted = false;

    const mgr = {
      getOverrides() {
        cache = readFileSync(getOverridesFile());
        return cache.slice();
      },

      isSessionOverridden(pref) {
        return cache.some((e) => e && e.pref === pref);
      },

      getOriginalValue(pref) {
        const hit = cache.find((e) => e && e.pref === pref);
        return hit ? hit.originalValue : undefined;
      },

      applySessionOverride(pref, value) {
        reverted = false;
        const type = detectPrefType(pref, value);
        cache = readFileSync(getOverridesFile());
        const existing = cache.find((e) => e && e.pref === pref);
        if (!existing) {
          // Record originalValue ONLY if pref is not already present (preserves initial pre-session value across repeated toggles)
          const originalValue = readPrefValue(pref, type);
          cache.push({ pref, originalValue, type });
          writeFileSync(getOverridesFile(), cache);
        }
        const ok = writePrefValue(pref, value, type);
        broadcastUpdate();
        return ok;
      },

      applyPermanent(pref, value) {
        const type = detectPrefType(pref, value);
        cache = readFileSync(getOverridesFile());
        const next = cache.filter((e) => e && e.pref !== pref);
        if (next.length !== cache.length) {
          cache = next;
          writeFileSync(getOverridesFile(), cache);
        }
        const ok = writePrefValue(pref, value, type);
        broadcastUpdate();
        return ok;
      },

      revertPref(pref) {
        cache = readFileSync(getOverridesFile());
        const idx = cache.findIndex((e) => e && e.pref === pref);
        if (idx === -1) return false;
        const entry = cache[idx];
        writePrefValue(entry.pref, entry.originalValue, entry.type || detectPrefType(entry.pref, entry.originalValue));
        cache.splice(idx, 1);
        writeFileSync(getOverridesFile(), cache);
        broadcastUpdate();
        return true;
      },

      revertAll() {
        if (reverted) return 0;
        reverted = true;
        const file = getOverridesFile();
        const entries = readFileSync(file);
        let count = 0;
        for (const entry of entries) {
          if (!entry || !entry.pref) continue;
          const t = entry.type || detectPrefType(entry.pref, entry.originalValue);
          if (writePrefValue(entry.pref, entry.originalValue, t)) count++;
        }
        cache = [];
        try {
          if (file.exists()) file.remove(false);
        } catch (e) {
          log("WARN removing session-overrides.json: " + e);
        }
        if (count > 0) log(`OK: Reverted ${count} session-only security override(s)`);
        return count;
      },
    };

    try {
      Services.obs.addObserver(
        {
          observe(_sub, topic) {
            if (topic === "quit-application") {
              mgr.revertAll();
            }
          },
        },
        "quit-application",
        false
      );
    } catch (e) {
      log("WARN security-session quit observer: " + e);
    }

    try {
      const { AsyncShutdown } = ChromeUtils.importESModule("resource://gre/modules/AsyncShutdown.sys.mjs");
      AsyncShutdown.profileBeforeChange.addBlocker(
        "rKoonSecuritySession: revert session overrides",
        () => {
          mgr.revertAll();
        }
      );
    } catch (e) {
      log("WARN security-session AsyncShutdown blocker: " + e);
    }

    shared.__rkoonSecuritySessionMgr = mgr;
    log("OK: security-session manager initialized (" + cache.length + " active override(s))");
    return mgr;
  }

  const mgr = getManager();
  window.rKoonSecuritySession = {
    applySessionOverride: (pref, val) => mgr.applySessionOverride(pref, val),
    applyPermanent: (pref, val) => mgr.applyPermanent(pref, val),
    revertPref: (pref) => mgr.revertPref(pref),
    revertAll: () => mgr.revertAll(),
    getOverrides: () => mgr.getOverrides(),
    isSessionOverridden: (pref) => mgr.isSessionOverridden(pref),
    getOriginalValue: (pref) => mgr.getOriginalValue(pref),
  };
})();
