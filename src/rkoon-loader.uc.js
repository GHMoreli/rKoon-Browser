// rKoon Browser — Modular Chrome Loader (zero innerHTML)
(function () {
  "use strict";

  function log(msg) {
    try {
      const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
      const logFile = chrm.clone();
      logFile.append("rkoon.log");
      const line = `[${new Date().toISOString()}] ${msg}\n`;
      const fos = Cc["@mozilla.org/network/file-output-stream;1"].createInstance(Ci.nsIFileOutputStream);
      fos.init(logFile, 0x02 | 0x08 | 0x10, 0o644, 0);
      const cos = Cc["@mozilla.org/intl/converter-output-stream;1"].createInstance(Ci.nsIConverterOutputStream);
      cos.init(fos, "UTF-8");
      cos.writeString(line);
      cos.close();
    } catch (_) {}
  }

  window.__rkoonLog = log;

  function updateNewTabAttr() {
    try {
      const root = document.documentElement;
      const spec = gBrowser && gBrowser.selectedBrowser && gBrowser.selectedBrowser.currentURI
        ? gBrowser.selectedBrowser.currentURI.spec
        : "";
      const isNewTab =
        spec === "about:newtab" ||
        spec === "about:home" ||
        spec.startsWith("about:newtab?") ||
        spec.startsWith("about:home?") ||
        spec === "about:blank";
      if (isNewTab) root.setAttribute("rkoon-newtab", "true");
      else root.removeAttribute("rkoon-newtab");
    } catch (_) {}
  }

  function applySavedAnimPref() {
    try {
      const anim = Services.prefs.getBoolPref("extensions.rkoon.animations", true);
      if (anim) document.documentElement.removeAttribute("rkoon-no-anim");
      else document.documentElement.setAttribute("rkoon-no-anim", "true");
    } catch (_) {}
  }

  function loadModule(name) {
    try {
      const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
      const modFile = chrm.clone();
      modFile.append(name);
      if (!modFile.exists()) {
        log("WARN: optional module missing -> " + name);
        return;
      }
      Services.scriptloader.loadSubScript(
        "resource://rkoon/" + name + "?t=" + Date.now(),
        window,
        "UTF-8"
      );
      log("OK: module loaded -> " + name);
    } catch (err) {
      log("ERROR loading module " + name + ": " + err + "\n" + (err && err.stack ? err.stack : ""));
      try { Cu.reportError(err); } catch (_) {}
    }
  }

  applySavedAnimPref();
  updateNewTabAttr();

  if (typeof gBrowser !== "undefined") {
    gBrowser.tabContainer.addEventListener("TabSelect", () => {
      updateNewTabAttr();
      setTimeout(updateNewTabAttr, 60);
    });
    gBrowser.addTabsProgressListener({
      onLocationChange(browser) {
        if (browser === gBrowser.selectedBrowser) updateNewTabAttr();
      },
      onStateChange(browser) {
        if (browser === gBrowser.selectedBrowser) updateNewTabAttr();
      },
    });
  }

  // Load modular subsystems in canonical SPEC §5.1 dependency order
  const MODULES = [
    "vault.uc.js",
    "security-session.uc.js",
    "theme-engine.uc.js",
    "icons.uc.js",
    "branding.uc.js",
    "layout.uc.js",
    "shield.uc.js",
    "security-detectors.uc.js",
    "tor.uc.js",
    "password-guard.uc.js",
    "download-guard.uc.js",
    "forcedark.uc.js",
    "shortcuts.uc.js",
    "splitview.uc.js",
    "music.uc.js",
    "qol.uc.js",
    "dock.uc.js",
    "status-strip.uc.js",
    "security-prefs.uc.js",
    "prefs-page.uc.js",
  ];

  for (const mod of MODULES) {
    loadModule(mod);
  }

  setTimeout(updateNewTabAttr, 250);
  setTimeout(updateNewTabAttr, 1000);
})();
