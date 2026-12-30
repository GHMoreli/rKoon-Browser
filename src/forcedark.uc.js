// rKoon Browser — Opera GX-Style Native Force Dark Mode + Right-Click Submenu + Whitelist/Blacklist
(function () {
  "use strict";

  const PREF_ENABLED = "extensions.rkoon.forceDark.enabled";
  const PREF_BLACK = "extensions.rkoon.forceDark.blacklist";
  const PREF_WHITE = "extensions.rkoon.forceDark.whitelist";
  const shared = Cu.getGlobalForObject(Services);

  function normHost(host) {
    return String(host || "").trim().toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  }

  function loadSet(pref) {
    try {
      const raw = Services.prefs.getStringPref(pref, "[]");
      const arr = JSON.parse(raw);
      return new Set(Array.isArray(arr) ? arr.map((x) => normHost(x)).filter(Boolean) : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveSet(pref, set) {
    try { Services.prefs.setStringPref(pref, JSON.stringify(Array.from(set).sort())); } catch (_) {}
  }

  function isEnabled() {
    try { return Services.prefs.getBoolPref(PREF_ENABLED, false); } catch (_) { return false; }
  }

  function resolveState(host) {
    const h = normHost(host);
    if (!h) return { active: false, forced: false, list: "none" };
    const black = loadSet(PREF_BLACK);
    const white = loadSet(PREF_WHITE);
    if (black.has(h)) return { active: false, forced: false, list: "blacklist" };
    if (white.has(h)) return { active: true, forced: true, list: "whitelist" };
    return { active: isEnabled(), forced: false, list: "none" };
  }

  function shouldApply(host) {
    return resolveState(host).active;
  }

  function applyToBrowser(browser, host) {
    try {
      const actor = browser && browser.browsingContext && browser.browsingContext.currentWindowGlobal
        ? browser.browsingContext.currentWindowGlobal.getActor("RKoonForceDark")
        : null;
      if (actor) {
        const st = resolveState(host);
        actor.sendAsyncMessage("RKoonForceDark:Apply", { active: st.active, forced: st.forced });
      }
    } catch (_) {}
  }

  function applyToAllTabs() {
    try {
      const en = Services.wm.getEnumerator("navigator:browser");
      while (en.hasMoreElements()) {
        const w = en.getNext();
        if (!w.gBrowser) continue;
        for (const t of w.gBrowser.tabs) {
          const b = t.linkedBrowser;
          const host = b && b.currentURI && b.currentURI.scheme.startsWith("http") ? b.currentURI.host : "";
          if (host) applyToBrowser(b, host);
        }
      }
    } catch (_) {}
  }

  function addWhite(host) {
    const h = normHost(host);
    if (!h) return;
    const white = loadSet(PREF_WHITE);
    const black = loadSet(PREF_BLACK);
    black.delete(h);
    white.add(h);
    saveSet(PREF_BLACK, black);
    saveSet(PREF_WHITE, white);
    applyToAllTabs();
  }

  function removeWhite(host) {
    const h = normHost(host);
    if (!h) return;
    const white = loadSet(PREF_WHITE);
    white.delete(h);
    saveSet(PREF_WHITE, white);
    applyToAllTabs();
  }

  function addBlack(host) {
    const h = normHost(host);
    if (!h) return;
    const white = loadSet(PREF_WHITE);
    const black = loadSet(PREF_BLACK);
    white.delete(h);
    black.add(h);
    saveSet(PREF_WHITE, white);
    saveSet(PREF_BLACK, black);
    applyToAllTabs();
  }

  function removeBlack(host) {
    const h = normHost(host);
    if (!h) return;
    const black = loadSet(PREF_BLACK);
    black.delete(h);
    saveSet(PREF_BLACK, black);
    applyToAllTabs();
  }

  function toggleHost(host) {
    const h = normHost(host);
    if (!h) return false;
    const st = resolveState(h);
    if (st.active) {
      if (isEnabled()) addBlack(h);
      else removeWhite(h);
    } else {
      if (isEnabled()) removeBlack(h);
      else addWhite(h);
    }
    return shouldApply(h);
  }

  if (!shared.__rkoonForceDarkActorHooked) {
    shared.__rkoonForceDarkActorHooked = true;
    try {
      ChromeUtils.registerWindowActor("RKoonForceDark", {
        parent: {
          esModuleURI: "resource://rkoon/RKoonForceDarkParent.sys.mjs",
        },
        child: {
          esModuleURI: "resource://rkoon/RKoonForceDarkChild.sys.mjs",
          events: {
            DOMContentLoaded: {},
            mouseup: {},
          },
        },
        matches: ["http://*/*", "https://*/*"],
      });
    } catch (_) {}
  }

  function init() {
    const menu = document.getElementById("contentAreaContextMenu");
    if (menu && !document.getElementById("rkoon-forcedark-menu")) {
      const sep = document.createXULElement("menuseparator");
      sep.id = "rkoon-forcedark-sep";
      menu.appendChild(sep);

      const subMenu = document.createXULElement("menu");
      subMenu.id = "rkoon-forcedark-menu";
      subMenu.setAttribute("label", "Modo Escuro Forçado (rKoon)");

      const popup = document.createXULElement("menupopup");
      popup.id = "rkoon-forcedark-popup";

      const itemToggle = document.createXULElement("menuitem");
      itemToggle.id = "rkoon-forcedark-toggle";
      popup.appendChild(itemToggle);

      const itemWhite = document.createXULElement("menuitem");
      itemWhite.id = "rkoon-forcedark-white";
      popup.appendChild(itemWhite);

      const itemBlack = document.createXULElement("menuitem");
      itemBlack.id = "rkoon-forcedark-black";
      popup.appendChild(itemBlack);

      popup.appendChild(document.createXULElement("menuseparator"));

      const itemGlobal = document.createXULElement("menuitem");
      itemGlobal.id = "rkoon-forcedark-global";
      itemGlobal.setAttribute("type", "checkbox");
      itemGlobal.setAttribute("label", "Forçar em todos os sites (Global)");
      popup.appendChild(itemGlobal);

      subMenu.appendChild(popup);
      menu.appendChild(subMenu);

      function getCurrentHost() {
        try {
          const uri = gBrowser.selectedBrowser.currentURI;
          if (uri && (uri.scheme === "http" || uri.scheme === "https") && uri.host) {
            return normHost(uri.host);
          }
        } catch (_) {}
        return "";
      }

      menu.addEventListener("popupshowing", () => {
        const host = getCurrentHost();
        const show = Boolean(host);
        subMenu.hidden = !show;
        sep.hidden = !show;
        if (!show) return;
        const st = resolveState(host);
        itemToggle.setAttribute(
          "label",
          st.active
            ? `Desativar agora em ${host}`
            : `Ativar agora em ${host}`
        );
        itemWhite.setAttribute(
          "label",
          st.list === "whitelist"
            ? `Remover ${host} da Whitelist (Sempre Escuro)`
            : `Adicionar ${host} à Whitelist (Sempre Escuro)`
        );
        itemBlack.setAttribute(
          "label",
          st.list === "blacklist"
            ? `Remover ${host} da Blacklist (Nunca Forçar)`
            : `Adicionar ${host} à Blacklist (Nunca Forçar)`
        );
        itemGlobal.setAttribute("checked", isEnabled() ? "true" : "false");
      });

      itemToggle.addEventListener("command", () => {
        const h = getCurrentHost();
        if (h) toggleHost(h);
      });
      itemWhite.addEventListener("command", () => {
        const h = getCurrentHost();
        if (!h) return;
        if (resolveState(h).list === "whitelist") removeWhite(h);
        else addWhite(h);
      });
      itemBlack.addEventListener("command", () => {
        const h = getCurrentHost();
        if (!h) return;
        if (resolveState(h).list === "blacklist") removeBlack(h);
        else addBlack(h);
      });
      itemGlobal.addEventListener("command", () => {
        const next = !isEnabled();
        try { Services.prefs.setBoolPref(PREF_ENABLED, next); } catch (_) {}
        applyToAllTabs();
      });
    }

    gBrowser.addTabsProgressListener({
      onLocationChange(browser, _wp, _req, uri) {
        if (uri && (uri.scheme === "http" || uri.scheme === "https")) {
          setTimeout(() => applyToBrowser(browser, uri.host), 180);
        }
      },
    });

    window.rKoonForceDark = {
      isEnabled,
      setEnabled: (v) => {
        try { Services.prefs.setBoolPref(PREF_ENABLED, !!v); } catch (_) {}
        applyToAllTabs();
      },
      getStatus: resolveState,
      shouldApply,
      toggleHost,
      getBlacklist: () => Array.from(loadSet(PREF_BLACK)).sort(),
      getWhitelist: () => Array.from(loadSet(PREF_WHITE)).sort(),
      addWhite,
      removeWhite,
      addBlack,
      removeBlack,
      applyToAllTabs,
    };
  }

  init();
})();
