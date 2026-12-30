// rKoon Browser — Free Layout Engine + Presets + Export/Import rkoon-setup.json
(function () {
  "use strict";

  const PREF_LAYOUT = "extensions.rkoon.layout";

  const DEFAULT_LAYOUT = {
    preset: "classic-rkoon",
    dockPos: "left", // "left" | "right" | "top" | "bottom" | "hidden"
    tabsPos: "top", // "top" | "bottom"
    urlbarPos: "top", // "top" | "bottom"
    bookmarksPos: "top", // "top" | "bottom" | "hidden"
  };

  const PRESETS = {
    "classic-rkoon": { label: "rKoon Padrão", dockPos: "left", tabsPos: "top", urlbarPos: "top", bookmarksPos: "top" },
    "top-dock-bottom-bars": { label: "Dock Topo / Barras Embaixo", dockPos: "top", tabsPos: "bottom", urlbarPos: "bottom", bookmarksPos: "bottom" },
    "bottom-os-dock": { label: "Dock Inferior (OS)", dockPos: "bottom", tabsPos: "top", urlbarPos: "top", bookmarksPos: "top" },
    "ergonomic-bottom": { label: "Ergonômico Direita + Base", dockPos: "right", tabsPos: "bottom", urlbarPos: "bottom", bookmarksPos: "hidden" },
    "zen-minimal": { label: "Minimalista Limpo", dockPos: "left", tabsPos: "top", urlbarPos: "top", bookmarksPos: "hidden" },
  };

  function load() {
    try {
      const raw = Services.prefs.getStringPref(PREF_LAYOUT, "");
      if (raw) return Object.assign({}, DEFAULT_LAYOUT, JSON.parse(raw));
    } catch (_) {}
    return Object.assign({}, DEFAULT_LAYOUT);
  }

  let current = load();

  function applyToWindow(win, cfg) {
    try {
      const root = win.document.documentElement;
      root.setAttribute("rkoon-layout-preset", cfg.preset || "custom");
      root.setAttribute("rkoon-dock-pos", cfg.dockPos || "left");
      root.setAttribute("rkoon-tabs-pos", cfg.tabsPos || "top");
      root.setAttribute("rkoon-urlbar-pos", cfg.urlbarPos || "top");
      root.setAttribute("rkoon-bookmarks-pos", cfg.bookmarksPos || "top");
      if (win.rKoonDock && typeof win.rKoonDock.setBehavior === "function") {
        if (cfg.dockPos === "bottom") win.rKoonDock.setBehavior({ mode: "bottom", enabled: true });
        else if (cfg.dockPos === "right") win.rKoonDock.setBehavior({ side: "right", enabled: true });
        else if (cfg.dockPos === "left") win.rKoonDock.setBehavior({ side: "left", enabled: true });
        else if (cfg.dockPos === "hidden") win.rKoonDock.setBehavior({ enabled: false });
      }
    } catch (_) {}
  }

  function apply(patch, persist) {
    current = Object.assign({}, current, patch || {});
    if (persist !== false) {
      try { Services.prefs.setStringPref(PREF_LAYOUT, JSON.stringify(current)); } catch (_) {}
    }
    try {
      const en = Services.wm.getEnumerator("navigator:browser");
      while (en.hasMoreElements()) applyToWindow(en.getNext(), current);
    } catch (_) {
      applyToWindow(window, current);
    }
    return current;
  }

  function applyPreset(name) {
    const p = PRESETS[name];
    if (!p) return current;
    return apply({
      preset: name,
      dockPos: p.dockPos,
      tabsPos: p.tabsPos,
      urlbarPos: p.urlbarPos,
      bookmarksPos: p.bookmarksPos,
    }, true);
  }

  function exportSetup() {
    const setup = {
      version: 6,
      brand: "rKoon",
      layout: current,
      theme: window.rKoonTheme ? window.rKoonTheme.get() : null,
      forceDark: window.rKoonForceDark ? {
        enabled: window.rKoonForceDark.isEnabled(),
        blacklist: window.rKoonForceDark.getBlacklist(),
        whitelist: window.rKoonForceDark.getWhitelist(),
      } : null,
      shieldAllowlist: window.rKoonShield ? window.rKoonShield.getAllowlist() : [],
      autoSleepMinutes: window.rKoonQoL ? window.rKoonQoL.getSleepMinutes() : 20,
    };
    return JSON.stringify(setup, null, 2);
  }

  function importSetup(raw) {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") throw new Error("rkoon-setup.json inválido");
    if (data.layout) apply(data.layout, true);
    if (data.theme && window.rKoonTheme) window.rKoonTheme.apply(data.theme, true);
    if (data.forceDark && window.rKoonForceDark) {
      window.rKoonForceDark.setEnabled(!!data.forceDark.enabled);
      if (Array.isArray(data.forceDark.blacklist)) {
        data.forceDark.blacklist.forEach((d) => window.rKoonForceDark.addBlack(d));
      }
    }
    if (Array.isArray(data.shieldAllowlist) && window.rKoonShield) {
      data.shieldAllowlist.forEach((d) => window.rKoonShield.addAllow(d));
    }
    if (typeof data.autoSleepMinutes === "number" && window.rKoonQoL) {
      window.rKoonQoL.setSleepMinutes(data.autoSleepMinutes);
    }
    return true;
  }

  applyToWindow(window, current);

  window.rKoonLayout = {
    presets: PRESETS,
    get: () => Object.assign({}, current),
    apply,
    applyPreset,
    exportSetup,
    importSetup,
  };
})();
