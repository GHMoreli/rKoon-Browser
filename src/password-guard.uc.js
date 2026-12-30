// rKoon Browser — Password Vault Hardening (Primary Password Gate, Idle Auto-Lock & Export UI Guard)
(function () {
  "use strict";

  const PREF_IDLE_MINUTES = "extensions.rkoon.password.idleLockMinutes";
  const shared = Cu.getGlobalForObject(Services);

  function log(msg) {
    try { if (window.__rkoonLog) window.__rkoonLog(msg); } catch (_) {}
  }

  function isBurnerVault() {
    try {
      const v = window.rKoonVault;
      if (v && v.isBurner !== undefined) {
        return typeof v.isBurner === "function" ? !!v.isBurner() : Boolean(v.isBurner);
      }
      if (Services.prefs.getStringPref("extensions.rkoon.vaultMode", "normal") === "burner") return true;
      return Services.prefs.getBoolPref("browser.privatebrowsing.autostart", false);
    } catch (_) {
      return false;
    }
  }

  function getLoginHelper() {
    try {
      const mod = ChromeUtils.importESModule("resource://gre/modules/LoginHelper.sys.mjs");
      return mod.LoginHelper;
    } catch (_) {
      return null;
    }
  }

  function isPrimaryPasswordSet() {
    try {
      const lh = getLoginHelper();
      if (lh && typeof lh.isPrimaryPasswordSet === "function") {
        return !!lh.isPrimaryPasswordSet();
      }
    } catch (_) {}
    try {
      const token = Cc["@mozilla.org/security/internalkeytoken;1"].getService(Ci.nsIPKCS11Token);
      return token && !token.needsUserInit;
    } catch (_) {
      return false;
    }
  }

  function getIdleMinutes() {
    try {
      const m = Services.prefs.getIntPref(PREF_IDLE_MINUTES, 5);
      return Math.max(0, Math.min(120, m));
    } catch (_) {
      return 5;
    }
  }

  function getEngine() {
    if (shared.__rkoonPasswordGuardEngine) return shared.__rkoonPasswordGuardEngine;

    let idleObserverRegistered = false;
    let idleSvcObserver = null;
    let lastActivityMs = Date.now();
    let fallbackTimer = null;
    let promptOpen = false;
    let lockedCount = 0;

    const engine = {
      isPrimaryPasswordSet,
      getIdleMinutes,

      syncRememberSignonsPref() {
        try {
          if (isBurnerVault()) {
            Services.prefs.setBoolPref("signon.rememberSignons", false);
            Services.prefs.setBoolPref("signon.autofillForms", false);
            Services.prefs.setBoolPref("signon.generation.enabled", false);
            return;
          }
          const hasPrimary = isPrimaryPasswordSet();
          if (!hasPrimary) {
            Services.prefs.setBoolPref("signon.rememberSignons", false);
          } else {
            // Allow saving once Primary Password is set (unless user disabled permanently)
            if (!Services.prefs.prefHasUserValue("signon.rememberSignons")) {
              Services.prefs.setBoolPref("signon.rememberSignons", true);
            }
          }
        } catch (e) {
          log("WARN syncRememberSignonsPref: " + e);
        }
      },

      promptPrimaryPassword(win) {
        if (promptOpen || isBurnerVault()) return false;
        if (isPrimaryPasswordSet()) return true;
        promptOpen = true;
        try {
          const targetWin = win || Services.wm.getMostRecentWindow("navigator:browser");
          if (targetWin && typeof targetWin.openDialog === "function") {
            targetWin.openDialog(
              "chrome://mozapps/content/preferences/changemp.xhtml",
              "",
              "centerscreen,chrome,modal,titlebar"
            );
          }
        } catch (e) {
          log("ERROR opening changemp.xhtml: " + e);
        } finally {
          promptOpen = false;
        }
        const ok = isPrimaryPasswordSet();
        if (ok) {
          try { Services.prefs.setBoolPref("signon.rememberSignons", true); } catch (_) {}
          engine.reloadLoginsTabs();
        }
        return ok;
      },

      sendToLoginsTabs(msgName, data) {
        let sent = 0;
        try {
          const en = Services.wm.getEnumerator("navigator:browser");
          while (en.hasMoreElements()) {
            const w = en.getNext();
            if (!w.gBrowser) continue;
            for (const tab of w.gBrowser.tabs) {
              try {
                const b = tab.linkedBrowser;
                const spec = b && b.currentURI ? b.currentURI.spec.toLowerCase() : "";
                if (!spec.startsWith("about:logins")) continue;
                const actor = b.browsingContext?.currentWindowGlobal?.getActor("RKoonAboutLoginsGuard");
                if (actor) {
                  actor.sendAsyncMessage(msgName, data || {});
                  sent++;
                }
              } catch (_) {}
            }
          }
        } catch (_) {}
        return sent;
      },

      reloadLoginsTabs() {
        try {
          const en = Services.wm.getEnumerator("navigator:browser");
          while (en.hasMoreElements()) {
            const w = en.getNext();
            if (!w.gBrowser) continue;
            for (const tab of w.gBrowser.tabs) {
              try {
                const b = tab.linkedBrowser;
                const spec = b && b.currentURI ? b.currentURI.spec.toLowerCase() : "";
                if (spec.startsWith("about:logins")) {
                  b.reload();
                }
              } catch (_) {}
            }
          }
        } catch (_) {}
      },

      lockVault(reason) {
        const hasPrimary = isPrimaryPasswordSet();
        if (reason !== "manual" && !hasPrimary) {
          return;
        }
        try {
          if (hasPrimary) {
            const token = Cc["@mozilla.org/security/internalkeytoken;1"].getService(Ci.nsIPKCS11Token);
            if (token && typeof token.logoutSimple === "function") {
              token.logoutSimple();
            }
          }
        } catch (e) {
          log("WARN token.logoutSimple: " + e);
        }

        const msg =
          reason === "manual"
            ? "Cofre de senhas trancado manualmente."
            : `Cofre trancado automaticamente após ${getIdleMinutes()} min de inatividade.`;
        const affected = engine.sendToLoginsTabs("RKoonAboutLoginsGuard:Lock", { reason: msg, reload: true });
        lockedCount += 1;
        log(`OK: Password vault locked (${reason || "auto"}), obscured ${affected} about:logins tab(s)`);
        try {
          const en = Services.wm.getEnumerator("navigator:browser");
          while (en.hasMoreElements()) {
            const w = en.getNext();
            w.dispatchEvent(new w.CustomEvent("rkoon-security-state-changed"));
          }
        } catch (_) {}
      },

      markActivity() {
        lastActivityMs = Date.now();
      },

      configureIdleWatch() {
        try {
          const idleSvc = Cc["@mozilla.org/widget/idleservice;1"].getService(Ci.nsIIdleService);
          if (idleObserverRegistered && idleSvcObserver) {
            try { idleSvc.removeIdleObserver(idleSvcObserver, idleSvcObserver._seconds); } catch (_) {}
            idleObserverRegistered = false;
          }
          const mins = getIdleMinutes();
          if (mins > 0) {
            const secs = mins * 60;
            idleSvcObserver = {
              _seconds: secs,
              observe(_subject, topic) {
                if (topic === "idle") {
                  engine.lockVault("inactivity");
                }
              },
            };
            idleSvc.addIdleObserver(idleSvcObserver, secs);
            idleObserverRegistered = true;
          }
        } catch (e) {
          log("WARN nsIIdleService unavailable, relying on DOM fallback: " + e);
        }

        if (fallbackTimer) {
          try { clearInterval(fallbackTimer); } catch (_) {}
          fallbackTimer = null;
        }
        fallbackTimer = setInterval(() => {
          const mins = getIdleMinutes();
          if (mins <= 0) return;
          if (Date.now() - lastActivityMs >= mins * 60 * 1000) {
            lastActivityMs = Date.now();
            engine.lockVault("inactivity");
          }
        }, 15000);
      },

      setIdleMinutes(mins) {
        const val = Math.max(0, Math.min(120, parseInt(mins, 10) || 5));
        try { Services.prefs.setIntPref(PREF_IDLE_MINUTES, val); } catch (_) {}
        engine.configureIdleWatch();
      },

      enforceOnBrowser(browser, win) {
        try {
          if (!browser || !browser.currentURI) return;
          const spec = browser.currentURI.spec.toLowerCase();
          if (!spec.startsWith("about:logins")) return;

          const actor = browser.browsingContext?.currentWindowGlobal?.getActor("RKoonAboutLoginsGuard");
          if (actor) {
            actor.sendAsyncMessage("RKoonAboutLoginsGuard:StripExport", {});
          }

          if (isBurnerVault()) {
            if (actor) {
              actor.sendAsyncMessage("RKoonAboutLoginsGuard:Lock", {
                reason: "Cofre de senhas desativado no modo DarKoon Burner.",
                reload: false,
              });
            }
            return;
          }

          if (!isPrimaryPasswordSet()) {
            if (actor) {
              actor.sendAsyncMessage("RKoonAboutLoginsGuard:GatePrimaryPassword", {});
            }
            setTimeout(() => {
              if (!isPrimaryPasswordSet()) {
                engine.promptPrimaryPassword(win);
              }
            }, 120);
          }
        } catch (_) {}
      },

      getState() {
        return {
          burner: isBurnerVault(),
          primaryPasswordSet: isPrimaryPasswordSet(),
          idleMinutes: getIdleMinutes(),
          exportBlocked: true,
          lockedCount,
        };
      },
    };

    // Register separate RKoonAboutLoginsGuard actor (NEVER re-register "AboutLogins")
    try {
      if (!shared.__rkoonLoginsGuardActorRegistered) {
        shared.__rkoonLoginsGuardActorRegistered = true;
        ChromeUtils.registerWindowActor("RKoonAboutLoginsGuard", {
          child: {
            esModuleURI: "resource://rkoon/RKoonShieldChild.sys.mjs",
            events: {
              DOMContentLoaded: {},
              load: {},
              unload: {},
            },
          },
          matches: ["about:logins*"],
        });
        log("OK: Registered JSWindowActor RKoonAboutLoginsGuard");
      }
    } catch (ae) {
      log("NOTE: RKoonAboutLoginsGuard actor register: " + ae);
    }

    engine.syncRememberSignonsPref();
    engine.configureIdleWatch();

    try {
      Services.obs.addObserver(
        {
          observe(_s, topic) {
            if (topic === "passwordmgr-crypto-login" || topic === "passwordmgr-storage-changed") {
              engine.syncRememberSignonsPref();
            }
          },
        },
        "passwordmgr-crypto-login",
        false
      );
    } catch (_) {}

    shared.__rkoonPasswordGuardEngine = engine;
    return engine;
  }

  function initWindow() {
    const engine = getEngine();

    for (const evName of ["mousemove", "keydown", "mousedown", "touchstart"]) {
      window.addEventListener(evName, () => engine.markActivity(), { passive: true, capture: true });
    }

    if (typeof gBrowser !== "undefined") {
      gBrowser.addTabsProgressListener({
        onLocationChange(browser, _wp, _req, uri) {
          if (uri && uri.spec.toLowerCase().startsWith("about:logins")) {
            setTimeout(() => engine.enforceOnBrowser(browser, window), 90);
          }
        },
        onStateChange(browser, webProgress, _req, stateFlags) {
          if (
            webProgress &&
            webProgress.isTopLevel &&
            (stateFlags & Ci.nsIWebProgressListener.STATE_STOP) &&
            browser.currentURI &&
            browser.currentURI.spec.toLowerCase().startsWith("about:logins")
          ) {
            engine.enforceOnBrowser(browser, window);
          }
        },
      });
    }

    window.rKoonPasswordGuard = {
      getState: () => engine.getState(),
      isPrimaryPasswordSet: () => engine.isPrimaryPasswordSet(),
      promptPrimaryPassword: () => engine.promptPrimaryPassword(window),
      lockNow: () => engine.lockVault("manual"),
      setIdleMinutes: (m) => engine.setIdleMinutes(m),
    };
  }

  initWindow();
})();
