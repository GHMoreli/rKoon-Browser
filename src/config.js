// rKoon Browser — AutoConfig Loader + Crash-Safe Session Override Revert
(function () {
  function logLine(msg) {
    try {
      const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
      const logFile = chrm.clone();
      logFile.append("rkoon.log");
      const line = `[${new Date().toISOString()}] ${msg}\n`;
      if (typeof IOUtils !== "undefined" && IOUtils.writeUTF8) {
        IOUtils.readUTF8(logFile.path).then(
          (prev) => IOUtils.writeUTF8(logFile.path, prev + line),
          () => IOUtils.writeUTF8(logFile.path, line)
        );
      } else {
        const fos = Cc["@mozilla.org/network/file-output-stream;1"].createInstance(Ci.nsIFileOutputStream);
        fos.init(logFile, 0x02 | 0x08 | 0x10, 0o644, 0);
        const cos = Cc["@mozilla.org/intl/converter-output-stream;1"].createInstance(Ci.nsIConverterOutputStream);
        cos.init(fos, "UTF-8");
        cos.writeString(line);
        cos.close();
      }
    } catch (e) {
      try { Cu.reportError("rkoon logLine error: " + e); } catch (_) {}
    }
  }

  function readFileSyncUTF8(file) {
    const fis = Cc["@mozilla.org/network/file-input-stream;1"].createInstance(Ci.nsIFileInputStream);
    fis.init(file, 0x01, 0o444, 0);
    const cis = Cc["@mozilla.org/intl/converter-input-stream;1"].createInstance(Ci.nsIConverterInputStream);
    cis.init(fis, "UTF-8", 8192, Ci.nsIConverterInputStream.DEFAULT_REPLACEMENT_CHARACTER);
    let out = "";
    const chunk = {};
    while (cis.readString(8192, chunk) !== 0) {
      out += chunk.value;
    }
    cis.close();
    return out;
  }

  function applyRevertedPref(prefName, entry) {
    if (!prefName) return;
    const orig = entry && Object.prototype.hasOwnProperty.call(entry, "originalValue")
      ? entry.originalValue
      : undefined;
    const typ = entry && entry.type ? String(entry.type).toLowerCase() : "";
    const hadUser = entry && Object.prototype.hasOwnProperty.call(entry, "hadUserValue")
      ? !!entry.hadUserValue
      : true;

    if (!hadUser || orig === undefined || orig === null || typ === "unset" || typ === "clear") {
      if (Services.prefs.prefHasUserValue(prefName)) {
        Services.prefs.clearUserPref(prefName);
      }
      return;
    }

    if (typ === "bool" || typeof orig === "boolean") {
      Services.prefs.setBoolPref(prefName, !!orig);
    } else if (typ === "int" || typeof orig === "number") {
      Services.prefs.setIntPref(prefName, Number(orig) | 0);
    } else {
      Services.prefs.setStringPref(prefName, String(orig));
    }
  }

  let sessionOverridesReverted = false;
  function revertSessionOverridesSync() {
    if (sessionOverridesReverted) return true;
    try {
      const profDir = Services.dirsvc.get("ProfD", Ci.nsIFile);
      const ovFile = profDir.clone();
      ovFile.append("session-overrides.json");
      sessionOverridesReverted = true;
      if (!ovFile.exists()) return true;

      const raw = readFileSyncUTF8(ovFile).trim();
      let count = 0;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && item.pref) {
              applyRevertedPref(item.pref, item);
              count++;
            }
          }
        } else if (parsed && Array.isArray(parsed.overrides)) {
          for (const item of parsed.overrides) {
            if (item && item.pref) {
              applyRevertedPref(item.pref, item);
              count++;
            }
          }
        } else if (parsed && typeof parsed === "object") {
          for (const [key, val] of Object.entries(parsed)) {
            if (val && typeof val === "object") {
              applyRevertedPref(val.pref || key, val);
              count++;
            }
          }
        }
      }
      try { Services.prefs.savePrefFile(null); } catch (_) {}
      try { ovFile.remove(false); } catch (_) {}
      logLine(`OK: Reverted ${count} session-only pref override(s) before session restore`);
      return true;
    } catch (e) {
      logLine("WARN: revertSessionOverridesSync deferred or failed: " + e);
      return false;
    }
  }

  function registerResourceAlias() {
    try {
      const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
      const resProto = Services.io
        .getProtocolHandler("resource")
        .QueryInterface(Ci.nsIResProtocolHandler);
      if (!resProto.hasSubstitution("rkoon")) {
        // ALLOW_CONTENT_ACCESS lets about:newtab / about:home / interstitials load resource://rkoon/*
        const flags = Ci.nsIResProtocolHandler.ALLOW_CONTENT_ACCESS || 1;
        resProto.setSubstitutionWithFlags("rkoon", Services.io.newFileURI(chrm), flags);
        logLine("OK: Registered resource://rkoon/ with ALLOW_CONTENT_ACCESS");
      }
    } catch (e) {
      logLine("WARN: setSubstitutionWithFlags failed (" + e + "), trying setSubstitution");
      try {
        const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
        const resProto = Services.io
          .getProtocolHandler("resource")
          .QueryInterface(Ci.nsIResProtocolHandler);
        resProto.setSubstitution("rkoon", Services.io.newFileURI(chrm));
      } catch (e2) {
        logLine("ERROR: registerResourceAlias failed: " + e2);
      }
    }
  }

  function loadIntoWindow(win) {
    try {
      if (!win || !win.location || win.location.href !== "chrome://browser/content/browser.xhtml") {
        return;
      }
      if (win.__rkoonLoaded) return;
      win.__rkoonLoaded = true;

      revertSessionOverridesSync();
      registerResourceAlias();

      const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
      const loaderFile = chrm.clone();
      loaderFile.append("rkoon-loader.uc.js");
      if (!loaderFile.exists()) {
        logLine("ERROR: rkoon-loader.uc.js not found at " + loaderFile.path);
        return;
      }

      try {
        Services.scriptloader.loadSubScript(
          "resource://rkoon/rkoon-loader.uc.js?t=" + Date.now(),
          win,
          "UTF-8"
        );
        logLine("OK: Loaded rkoon-loader.uc.js via resource://rkoon/");
      } catch (resErr) {
        logLine("WARN: resource:// loadSubScript failed (" + resErr + "), using evalInSandbox");
        IOUtils.readUTF8(loaderFile.path).then(
          (code) => {
            try {
              const sb = new Cu.Sandbox(win, { sandboxPrototype: win, wantXrays: false });
              Cu.evalInSandbox(code, sb, "latest", "resource://rkoon/rkoon-loader.uc.js", 1);
              logLine("OK: Loaded rkoon-loader.uc.js via Cu.evalInSandbox");
            } catch (sbErr) {
              logLine("ERROR: evalInSandbox failed: " + sbErr);
            }
          },
          (re) => logLine("ERROR: readUTF8 failed: " + re)
        );
      }
    } catch (err) {
      logLine("ERROR in loadIntoWindow: " + err + "\n" + (err && err.stack ? err.stack : ""));
    }
  }

  try {
    // Revert session-only security overrides synchronously before session restore
    if (!revertSessionOverridesSync()) {
      Services.obs.addObserver(
        {
          observe() {
            revertSessionOverridesSync();
          },
        },
        "profile-after-change",
        false
      );
    }

    registerResourceAlias();
    if (typeof ChromeUtils !== "undefined" && ChromeUtils.registerWindowActor) {
      try {
        ChromeUtils.registerWindowActor("RKoonForceDark", {
          child: {
            esModuleURI: "resource://rkoon/RKoonForceDarkChild.sys.mjs",
            events: { DOMContentLoaded: {}, mouseup: {} },
          },
          matches: ["http://*/*", "https://*/*"],
        });
        logLine("OK: Registered JSWindowActor RKoonForceDark");
      } catch (ae) {
        logLine("NOTE: RKoonForceDark actor register: " + ae);
      }
    }

    Services.obs.addObserver(
      {
        observe(subject) {
          loadIntoWindow(subject);
        },
      },
      "browser-delayed-startup-finished",
      false
    );
    logLine("OK: rKoon AutoConfig observer registered");
  } catch (err) {
    logLine("ERROR registering rKoon observer: " + err);
  }
})();
