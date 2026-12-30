// rKoon Browser — Branding, Window Title & Unified Top-Bar Account Module
(function () {
  "use strict";

  const BRAND = "rKoon";
  const PRIV_BRAND = "DarKoon";
  const HTML_NS = "http://www.w3.org/1999/xhtml";

  function getVaultMode() {
    try {
      const root = document.documentElement;
      const attr = root && root.getAttribute("rkoon-vault");
      if (attr === "burner" || attr === "normal") return attr;
      if (typeof Services !== "undefined") {
        const prefMode = Services.prefs.getStringPref("extensions.rkoon.vaultMode", "normal");
        if (prefMode === "burner") return "burner";
      }
    } catch (_) {}
    return "normal";
  }

  function isPriv() {
    try {
      const root = document.documentElement;
      if (root && root.getAttribute("rkoon-private") === "true") return true;
      if (getVaultMode() === "burner") return true;
      if (typeof PrivateBrowsingUtils !== "undefined" && PrivateBrowsingUtils.isWindowPrivate(window)) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function rewriteTitle(t) {
    if (isPriv()) {
      if (!t) return PRIV_BRAND;
      let out = t
        .replace(/Firefox Nightly/g, PRIV_BRAND)
        .replace(/Mozilla Firefox/g, PRIV_BRAND)
        .replace(/\bNightly\b/g, PRIV_BRAND)
        .replace(/Navegação privativa/gi, PRIV_BRAND)
        .replace(/Private Browsing/gi, PRIV_BRAND);
      if (!out.includes(PRIV_BRAND)) out = out + " — " + PRIV_BRAND;
      return out;
    }
    if (!t) return BRAND;
    return t
      .replace(/Firefox Nightly/g, BRAND)
      .replace(/Mozilla Firefox/g, BRAND)
      .replace(/\bNightly\b/g, BRAND);
  }

  function injectTopBarStyle() {
    try {
      const root = document.documentElement;
      if (!root || document.getElementById("rkoon-branding-style")) return;
      const st = document.createElementNS(HTML_NS, "style");
      st.id = "rkoon-branding-style";
      st.textContent = [
        "#ai-window-toggle,",
        "#smartwindow-group-tabs-button,",
        "#smartwindow-ask-button,",
        "#smartwindow-ask-button-inner { display: none !important; visibility: collapse !important; }",
        ":root[rkoon-vault='normal'] #fxa-toolbar-menu-button {",
        "  display: flex !important;",
        "  visibility: visible !important;",
        "  -moz-window-dragging: no-drag !important;",
        "  pointer-events: auto !important;",
        "}",
        ":root[rkoon-vault='normal']:not([fxastatus='signedin']) #fxa-toolbar-menu-button {",
        "  list-style-image: url('chrome://browser/skin/fxa/avatar-fox.svg') !important;",
        "}",
        ":root[rkoon-vault='normal']:not([fxastatus='signedin']) #fxa-toolbar-menu-button .toolbarbutton-icon {",
        "  width: 16px !important; height: 16px !important; border-radius: 50% !important;",
        "  color: currentColor !important; -moz-context-properties: fill, fill-opacity !important; fill: currentColor !important;",
        "}",
        ":root[rkoon-vault='burner'] #fxa-toolbar-menu-button,",
        ":root[rkoon-vault='burner'] #appMenu-fxa-label2,",
        ":root[rkoon-vault='burner'] #PanelUI-fxa-menu,",
        ":root[rkoon-vault='burner'] #fxa-manage-account-button,",
        ":root[rkoon-private='true'][rkoon-vault='burner'] #fxa-toolbar-menu-button {",
        "  display: none !important; visibility: collapse !important;",
        "}",
      ].join("\n");
      const target = document.head || root;
      target.appendChild(st);
    } catch (_) {}
  }

  function syncTopBarAccountMode() {
    try {
      const root = document.documentElement;
      if (!root) return;
      const mode = getVaultMode();
      if (!root.getAttribute("rkoon-vault")) {
        root.setAttribute("rkoon-vault", mode);
      }

      try { Services.prefs.setBoolPref("browser.smartwindow.enabled", false); } catch (_) {}

      for (const id of ["ai-window-toggle", "smartwindow-group-tabs-button", "smartwindow-ask-button"]) {
        const node = document.getElementById(id);
        if (node) {
          node.hidden = true;
          node.setAttribute("hidden", "true");
          node.style.setProperty("display", "none", "important");
        }
      }

      const fxaBtn = document.getElementById("fxa-toolbar-menu-button");
      const isBurner = mode === "burner";
      if (isBurner) {
        try { Services.prefs.setBoolPref("identity.fxaccounts.enabled", false); } catch (_) {}
        try { Services.prefs.setBoolPref("services.sync.enabled", false); } catch (_) {}
        for (const id of ["fxa-toolbar-menu-button", "appMenu-fxa-label2", "PanelUI-fxa-menu"]) {
          const el = document.getElementById(id);
          if (el) {
            el.hidden = true;
            el.setAttribute("hidden", "true");
            el.style.setProperty("display", "none", "important");
          }
        }
      } else if (fxaBtn) {
        fxaBtn.hidden = false;
        fxaBtn.removeAttribute("hidden");
        fxaBtn.style.removeProperty("display");
        if (!fxaBtn.getAttribute("tooltiptext")) {
          fxaBtn.setAttribute("tooltiptext", "Conta rKoon");
        }
      }
    } catch (_) {}
  }

  function applyBranding() {
    const root = document.documentElement;
    injectTopBarStyle();
    syncTopBarAccountMode();

    function applyTitleAttrs() {
      if (!root) return;
      const targetBrand = isPriv() ? PRIV_BRAND : BRAND;
      root.setAttribute("data-title-default", targetBrand);
      root.setAttribute("data-content-title-default", targetBrand);
      root.setAttribute("data-title-private", PRIV_BRAND);
      root.setAttribute("data-content-title-private", PRIV_BRAND);
      root.setAttribute("titledefault", targetBrand);
      root.setAttribute("titlemodifier", targetBrand);
    }

    applyTitleAttrs();

    let syncing = false;
    function syncTitle() {
      if (syncing) return;
      syncing = true;
      try {
        const targetBrand = isPriv() ? PRIV_BRAND : BRAND;
        const cur = document.title || "";
        const next = cur ? rewriteTitle(cur) : targetBrand;
        if (next !== cur) {
          document.title = next;
        }
        if (root && root.getAttribute("data-title-default") !== targetBrand) {
          root.setAttribute("data-title-default", targetBrand);
        }
        if (root && root.getAttribute("data-content-title-default") !== targetBrand) {
          root.setAttribute("data-content-title-default", targetBrand);
        }
        if (root && root.getAttribute("titlemodifier") !== targetBrand) {
          root.setAttribute("titlemodifier", targetBrand);
        }
      } catch (_) {}
      syncing = false;
    }

    syncTitle();

    try {
      const titleEl = document.querySelector("title");
      if (titleEl) {
        titleEl.removeAttribute("data-l10n-id");
        titleEl.removeAttribute("data-l10n-args");
        const obs = new MutationObserver(syncTitle);
        obs.observe(titleEl, { childList: true, characterData: true, subtree: true });
      }
      if (root) {
        root.removeAttribute("data-l10n-id");
        const obs2 = new MutationObserver((muts) => {
          for (const m of muts) {
            if (m.attributeName === "rkoon-private" || m.attributeName === "rkoon-vault") {
              applyTitleAttrs();
              syncTopBarAccountMode();
            }
          }
          syncTitle();
        });
        obs2.observe(root, {
          attributes: true,
          attributeFilter: ["data-title-default", "data-content-title-default", "title", "rkoon-private", "rkoon-vault"],
        });
      }
    } catch (_) {}

    try {
      window.addEventListener("rkoon-vault-ready", () => {
        applyTitleAttrs();
        syncTopBarAccountMode();
        syncTitle();
      });
    } catch (_) {}

    try {
      if (gBrowser && typeof gBrowser.updateTitlebar === "function") {
        const orig = gBrowser.updateTitlebar.bind(gBrowser);
        gBrowser.updateTitlebar = function () {
          const r = orig();
          syncTitle();
          return r;
        };
      }
    } catch (_) {}

    try {
      document.addEventListener("TabAttrModified", syncTitle);
      if (gBrowser && gBrowser.tabContainer) {
        gBrowser.tabContainer.addEventListener("TabSelect", () => setTimeout(syncTitle, 15));
      }
    } catch (_) {}

    setTimeout(() => { syncTopBarAccountMode(); syncTitle(); }, 300);
    setTimeout(() => { syncTopBarAccountMode(); syncTitle(); }, 1200);
  }

  applyBranding();
})();
