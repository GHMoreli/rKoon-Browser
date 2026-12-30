// rKoon Browser — Unified Floating/Fixed/Bottom Dock + Opera sidebarAction Registry + rKoon Studio (zero innerHTML)
(function () {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const PREF_CONFIG = "extensions.rkoon.dockConfig";
  const PREF_BEHAVIOR = "extensions.rkoon.dockBehavior";
  const PREF_WIDTH = "extensions.rkoon.panelWidth";
  const PREF_NOTES = "extensions.rkoon.notes";
  const PREF_ANIM = "extensions.rkoon.animations";
  const PREF_PANEL_STATES = "extensions.rkoon.panelStates";

  const DEFAULT_BEHAVIOR = {
    mode: "floating", // "floating" | "fixed" | "bottom"
    enabled: true,
    side: "left", // "left" | "right"
    showTopPod: true,
    showToolsPod: true,
    showNotch: false,
    hideDelay: 260,
    triggerWidth: 12,
  };

  const DEFAULT_CONFIG = {
    categories: [
      {
        id: "cat_msgs",
        name: "Mensagens",
        items: [
          { id: "it_whatsapp", name: "WhatsApp", url: "https://web.whatsapp.com/", icon: "whatsapp", mode: "panel" },
          { id: "it_discord", name: "Discord", url: "https://discord.com/app", icon: "discord", mode: "panel" },
          { id: "it_telegram", name: "Telegram", url: "https://web.telegram.org/", icon: "telegram", mode: "panel" },
          { id: "it_instagram", name: "Instagram", url: "https://www.instagram.com/", icon: "instagram", mode: "panel" },
        ],
      },
      {
        id: "cat_ia",
        name: "IA",
        items: [
          { id: "it_chatgpt", name: "ChatGPT", url: "https://chatgpt.com/", icon: "chatgpt", mode: "panel" },
          { id: "it_gemini", name: "Gemini", url: "https://gemini.google.com/", icon: "gemini", mode: "panel" },
          { id: "it_claude", name: "Claude", url: "https://claude.ai/", icon: "claude", mode: "panel" },
        ],
      },
      {
        id: "cat_media_work",
        name: "Mídia & Trabalho",
        items: [
          { id: "it_spotify", name: "Spotify", url: "https://open.spotify.com/", icon: "spotify", mode: "panel" },
          { id: "it_youtube", name: "YouTube", url: "https://www.youtube.com/", icon: "youtube", mode: "panel" },
          { id: "it_voalle", name: "Voalle ERP", url: "https://erp.turbonettelecom.com.br/", icon: "server", mode: "tab" },
          { id: "it_matrix", name: "Matrix", url: "https://turbonettelecom.matrixdobrasil.ai/", icon: "inbox", mode: "tab" },
        ],
      },
    ],
  };

  function el(tag, attrs, parent) {
    const node = document.createElementNS(HTML_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (k === "text") node.textContent = v;
        else if (k === "className") node.className = v;
        else if (v !== null && v !== undefined) node.setAttribute(k, String(v));
      }
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function icon(name, size) {
    if (window.rKoonIcons) return window.rKoonIcons.render(name, size || 18);
    return el("span", { text: "•" });
  }

  function loadBehavior() {
    try {
      const raw = Services.prefs.getStringPref(PREF_BEHAVIOR, "");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          const merged = Object.assign({}, DEFAULT_BEHAVIOR, parsed);
          // Migrate legacy mode values cleanly
          if (merged.mode === "autohide") merged.mode = "floating";
          if (merged.mode === "disabled") {
            merged.mode = "floating";
            merged.enabled = false;
          }
          return merged;
        }
      }
    } catch (_) {}
    return Object.assign({}, DEFAULT_BEHAVIOR);
  }

  function saveBehavior(b) {
    try { Services.prefs.setStringPref(PREF_BEHAVIOR, JSON.stringify(b)); } catch (_) {}
  }

  function loadConfig() {
    try {
      const raw = Services.prefs.getStringPref(PREF_CONFIG, "");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.categories)) return parsed;
      }
    } catch (_) {}
    return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  }

  function saveConfig(cfg) {
    try { Services.prefs.setStringPref(PREF_CONFIG, JSON.stringify(cfg)); } catch (_) {}
  }

  function loadPanelWidth() {
    try { return Math.max(280, Math.min(900, Services.prefs.getIntPref(PREF_WIDTH, 440))); }
    catch (_) { return 440; }
  }

  function normalizeUrl(raw) {
    const s = (raw || "").trim();
    if (!s) return "";
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return s;
    return "https://" + s;
  }

  function uid(prefix) {
    return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
  }

  function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function getAssetsDir() {
    const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
    const dir = chrm.clone();
    dir.append("assets");
    if (!dir.exists()) dir.create(Ci.nsIFile.DIRECTORY_TYPE, 0o755);
    return dir;
  }

  function makeIconForItem(item) {
    const lib = window.rKoonIcons;
    if (item.customSvg && lib && lib.renderCustomSvg) {
      const node = lib.renderCustomSvg(item.customSvg, 18, item.monoSvg !== false);
      if (node) {
        node.classList.add("rkoon-custom-svg");
        return node;
      }
    }
    if (item.icon && item.icon !== "auto" && lib && lib.has(item.icon)) {
      return lib.render(item.icon, 18);
    }
    let host = "";
    try { host = new URL(item.url).hostname; } catch (_) {}
    if (host) {
      const img = el("img", {
        className: "rkoon-dock-favicon",
        src: "https://www.google.com/s2/favicons?domain=" + encodeURIComponent(host) + "&sz=64",
        alt: (item.name || "?").charAt(0).toUpperCase(),
      });
      img.addEventListener("error", () => {
        const letter = el("span", {
          className: "rkoon-dock-letter",
          text: (item.name || host || "?").charAt(0).toUpperCase(),
        });
        if (img.parentNode) img.parentNode.replaceChild(letter, img);
      });
      return img;
    }
    return el("span", { className: "rkoon-dock-letter", text: (item.name || "?").charAt(0).toUpperCase() });
  }

  function parseBadgeFromTitle(title) {
    if (!title) return "";
    const m = /^\s*\((\d+)\+?/.exec(title);
    if (m) return parseInt(m[1], 10) > 99 ? "99+" : m[1];
    if (/^[•●*]/.test(title.trim())) return "•";
    return "";
  }

  function init() {
    const browserHbox = document.getElementById("browser");
    if (!browserHbox || document.getElementById("rkoon-dock")) return;

    const isPrivate = document.documentElement.getAttribute("rkoon-private") === "true";

    let config = loadConfig();
    let behavior = loadBehavior();
    const panels = new Map(); // itemId -> PanelInstance
    const savedGeometry = new Map(); // itemId -> last saved state
    const panelBrowsers = new Map(); // itemId -> <browser>
    const moduleBadges = new Map(); // itemId -> { text, color }
    const extModules = new Map(); // Opera sidebarAction-style external modules
    const focusListeners = new Set();
    const blurListeners = new Set();
    let topZ = 52;
    let edgeSeq = 0;
    let focusedItemId = null;

    let studioOpen = false;
    let studioTab = "dock"; // "dock" | "theme" | "look"
    let notesOpen = false;
    let ctxMenu = null;
    let hideTimer = null;
    let toastTimer = null;

    // Form state for adding/editing a dock item
    let editingItemId = null;
    let draftIcon = "globe";
    let draftCustomSvg = "";
    let draftMonoSvg = true;
    let pickerTab = "brands";
    let pickerQuery = "";

    // Toast notification pill
    const toast = el("div", { id: "rkoon-toast", hidden: "true" });
    document.documentElement.appendChild(toast);
    function showToast(msg) {
      toast.textContent = msg;
      toast.removeAttribute("hidden");
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.setAttribute("hidden", "true"), 1500);
    }

    // Edge hover trigger hotspot (for floating lateral mode)
    const hotspot = el("div", { id: "rkoon-dock-hotspot", title: "Mostrar barra lateral rKoon (Ctrl+Alt+D)" });
    el("div", { className: "rkoon-hotspot-grip" }, hotspot);

    // 1. Unified Floating / Fixed / Bottom Dock
    const dock = el("div", { id: "rkoon-dock" });

    // Top Pod: rKoon Icon + Split View + Pin + Reload
    const topPod = el("div", { className: "rkoon-dock-group rkoon-dock-top-pod" }, dock);

    const brandBtn = el("button", { className: "rkoon-dock-btn rkoon-dock-brand", title: "rKoon — Nova Aba", type: "button" }, topPod);
    const brandImg = el("img", { className: "rkoon-brand-img", src: "resource://rkoon/assets/rkoon-icon.png", alt: "rKoon" }, brandBtn);
    brandBtn.addEventListener("click", () => openTrustedLinkIn("about:newtab", "tab"));

    const dockPinBtn = el("button", { className: "rkoon-dock-btn", id: "rkoon-dock-pin-btn", title: "Fixar barra lateral", type: "button" }, topPod);
    const dockPinIco = el("span", { className: "rkoon-ico-wrap" }, dockPinBtn);
    dockPinIco.appendChild(icon("pin", 16));
    dockPinBtn.addEventListener("click", () => {
      const nextMode = behavior.mode === "fixed" ? "floating" : "fixed";
      broadcastBehavior({ mode: nextMode });
      showToast(nextMode === "fixed" ? "Dock: Fixo" : "Dock: Retrátil");
    });

    const reloadBtn = el("button", { className: "rkoon-dock-btn", title: "Recarregar aba ativa", type: "button" }, topPod);
    reloadBtn.appendChild(icon("reload", 16));
    reloadBtn.addEventListener("click", () => { try { gBrowser.reload(); } catch (_) {} });

    // Categorized Site Pods (Single DOM drives both lateral & bottom dock!)
    const groupsContainer = el("div", { id: "rkoon-dock-groups" }, dock);

    // Useful Tools Pod
    const toolsPod = el("div", { className: "rkoon-dock-group rkoon-dock-tools-pod" }, dock);

    const notesBtn = el("button", { className: "rkoon-dock-btn", title: isPrivate ? "Notas Rápidas (Temporário)" : "Notas Rápidas", type: "button" }, toolsPod);
    notesBtn.appendChild(icon("notes", 16));
    notesBtn.addEventListener("click", () => toggleNotes());

    const privDockBtn = el("button", { className: "rkoon-dock-btn", title: "Abrir Janela Privada", type: "button" }, toolsPod);
    privDockBtn.appendChild(icon("incognito", 16));
    privDockBtn.addEventListener("click", () => {
      if (window.rKoonShield) window.rKoonShield.openPrivateWindow();
    });

    const dlBtn = el("button", { className: "rkoon-dock-btn", title: "Downloads", type: "button" }, toolsPod);
    dlBtn.appendChild(icon("downloads", 16));
    dlBtn.addEventListener("click", () => openTrustedLinkIn("about:downloads", "tab"));

    const bmBtn = el("button", { className: "rkoon-dock-btn", title: "Favoritos", type: "button" }, toolsPod);
    bmBtn.appendChild(icon("bookmarks", 16));
    bmBtn.addEventListener("click", () => toggleNativeSidebar("viewBookmarksSidebar"));

    const histBtn = el("button", { className: "rkoon-dock-btn", title: "Histórico", type: "button" }, toolsPod);
    histBtn.appendChild(icon("history", 16));
    histBtn.addEventListener("click", () => toggleNativeSidebar("viewHistorySidebar"));

    const addonsBtn = el("button", { className: "rkoon-dock-btn", title: "Extensões", type: "button" }, toolsPod);
    addonsBtn.appendChild(icon("addons", 16));
    addonsBtn.addEventListener("click", () => openTrustedLinkIn("about:addons", "tab"));

    const prefsBtn = el("button", { className: "rkoon-dock-btn", title: "Configurações da Barra Lateral", type: "button" }, toolsPod);
    prefsBtn.appendChild(icon("settings", 16));
    prefsBtn.addEventListener("click", () => openTrustedLinkIn("about:preferences#rkoon", "tab"));

    const resMonBtn = el("button", {
      id: "rkoon-dock-resmon-btn",
      className: "rkoon-dock-btn",
      title: "Monitor de Recursos (CPU/RAM por aba)",
      "data-tooltip": "Monitor de Recursos",
      type: "button",
    }, toolsPod);
    resMonBtn.appendChild(icon("chart", 16));
    resMonBtn.addEventListener("click", () => launchLabsSidebar("viewResourceMonitorSidebar"));

    const widgetsBtn = el("button", {
      id: "rkoon-dock-widgets-btn",
      className: "rkoon-dock-btn",
      title: "Custom Widgets",
      "data-tooltip": "Custom Widgets",
      type: "button",
    }, toolsPod);
    widgetsBtn.appendChild(icon("sparkles", 16));
    widgetsBtn.addEventListener("click", () => launchLabsSidebar("viewWidgetsSidebar"));

    // Footer: rKoon Studio (•••)
    const footer = el("div", { className: "rkoon-dock-footer" }, dock);
    const studioBtn = el("button", { className: "rkoon-dock-btn rkoon-dock-studio-btn", title: "rKoon Studio — Sites, SVG & Tema", type: "button" }, footer);
    studioBtn.appendChild(icon("more", 19));
    studioBtn.addEventListener("click", () => toggleStudio());

    // 2. Multi-Instance Floating / Edge-Pinned Web Panel Helpers
    const defaultPanelW = Math.max(260, Math.min(720, loadPanelWidth()));

    function isBurnerMode() {
      try {
        if (window.rKoonVault && typeof window.rKoonVault.isBurner === "function") {
          return !!window.rKoonVault.isBurner();
        }
      } catch (_) {}
      const root = document.documentElement;
      if (root && root.getAttribute("rkoon-vault") === "burner") return true;
      try {
        if (Services.prefs.getStringPref("extensions.rkoon.vaultMode", "") === "burner") return true;
      } catch (_) {}
      return isPrivate;
    }

    function getWorkAreaRect() {
      const toolbox = document.getElementById("navigator-toolbox");
      const bottomBox = document.getElementById("browser-bottombox");
      const strip = document.getElementById("rkoon-status-strip");
      const dockRect = dock.getBoundingClientRect();
      const browserRect = browserHbox.getBoundingClientRect();

      let top = toolbox ? Math.max(0, Math.round(toolbox.getBoundingClientRect().bottom)) + 4 : 76;
      let bottom = window.innerHeight - 6;
      if (strip && !strip.hidden && strip.getBoundingClientRect().height > 0) {
        bottom = Math.min(bottom, Math.round(strip.getBoundingClientRect().top) - 4);
      } else if (bottomBox && bottomBox.getBoundingClientRect().height > 0) {
        bottom = Math.min(bottom, Math.round(bottomBox.getBoundingClientRect().top) - 4);
      }

      let left = Math.max(4, Math.round(browserRect.left) + 2);
      let right = Math.min(window.innerWidth - 4, Math.round(browserRect.right) - 2);
      if (behavior.enabled !== false && behavior.mode === "fixed" && dockRect.width > 0) {
        if (behavior.side === "right") {
          right = Math.min(right, Math.round(dockRect.left) - 4);
        } else {
          left = Math.max(left, Math.round(dockRect.right) + 4);
        }
      } else if (behavior.enabled !== false && behavior.mode === "bottom" && dockRect.height > 0) {
        bottom = Math.min(bottom, Math.round(dockRect.top) - 6);
      }

      return {
        left,
        top,
        right: Math.max(left + 260, right),
        bottom: Math.max(top + 220, bottom),
      };
    }

    function normalizeZOrder() {
      const openList = Array.from(panels.values()).sort((a, b) => a.z - b.z);
      let z = 52;
      for (const inst of openList) {
        inst.z = z++;
        inst.el.style.zIndex = String(inst.z);
      }
      topZ = z;
    }

    function bringToFront(inst) {
      if (!inst) return;
      topZ += 1;
      inst.z = topZ;
      inst.el.style.zIndex = String(inst.z);
      focusedItemId = inst.itemId;
      for (const other of panels.values()) {
        other.el.classList.toggle("focused", other === inst);
      }
      if (topZ > 5000) normalizeZOrder();
    }

    function updatePinButtonsUI(inst) {
      for (const [modeKey, btn] of Object.entries(inst.pinButtons)) {
        const active = inst.pinMode === modeKey;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      }
      inst.el.setAttribute("data-pin-mode", inst.pinMode);
    }

    function clampPanelRect(inst, area) {
      const a = area || getWorkAreaRect();
      const maxW = Math.max(260, window.innerWidth - 8);
      const maxH = Math.max(220, a.bottom - a.top);
      inst.w = Math.max(260, Math.min(maxW, Math.round(inst.w || defaultPanelW)));
      inst.h = Math.max(220, Math.min(maxH, Math.round(inst.h || Math.min(540, maxH))));
      inst.x = Math.max(4, Math.min(Math.max(4, window.innerWidth - inst.w - 4), Math.round(inst.x ?? (a.left + 8))));
      inst.y = Math.max(a.top, Math.min(Math.max(a.top, a.bottom - inst.h), Math.round(inst.y ?? (a.top + 8))));
    }

    function applyPanelGeometry(inst) {
      inst.el.style.left = Math.round(inst.x) + "px";
      inst.el.style.top = Math.round(inst.y) + "px";
      inst.el.style.width = Math.round(inst.w) + "px";
      inst.el.style.height = Math.round(inst.h) + "px";
      inst.el.style.zIndex = String(inst.z);
      updatePinButtonsUI(inst);
    }

    function layoutEdgePanels() {
      const area = getWorkAreaRect();
      const availH = Math.max(220, area.bottom - area.top);
      const gap = 4;

      for (const side of ["left", "right"]) {
        const edgeList = Array.from(panels.values())
          .filter((p) => p.open && p.pinMode === "edge" && (p.edgeSide || "left") === side)
          .sort((a, b) => (a.edgeOrder || 0) - (b.edgeOrder || 0));
        if (edgeList.length === 0) continue;

        const maxPerCol = Math.max(1, Math.floor((availH + gap) / (220 + gap)));
        let colOffset = 0;
        for (let start = 0; start < edgeList.length; start += maxPerCol) {
          const colItems = edgeList.slice(start, start + maxPerCol);
          const count = colItems.length;
          const slotH = Math.max(220, Math.floor((availH - gap * (count - 1)) / count));
          let maxColW = 260;

          colItems.forEach((inst, idx) => {
            const w = Math.max(260, Math.min(Math.floor((area.right - area.left) * 0.85), Math.round(inst.w || defaultPanelW)));
            const y = area.top + idx * (slotH + gap);
            const h = idx === count - 1 ? Math.max(220, area.bottom - y) : slotH;
            const x = side === "right"
              ? Math.max(area.left, area.right - w - colOffset)
              : Math.min(area.right - w, area.left + colOffset);
            inst.x = x;
            inst.y = y;
            inst.w = w;
            inst.h = h;
            if (w > maxColW) maxColW = w;
            applyPanelGeometry(inst);
          });

          colOffset += maxColW + gap;
        }
      }
    }

    function buildPanelStatesArray() {
      const merged = new Map();
      for (const [id, st] of savedGeometry.entries()) {
        merged.set(id, Object.assign({}, st, { open: false }));
      }
      for (const inst of panels.values()) {
        const isDynamicClosed = !inst.open && String(inst.itemId || "").startsWith("ext_") && !findItem(inst.itemId);
        if (isDynamicClosed) {
          merged.delete(inst.itemId);
          savedGeometry.delete(inst.itemId);
          continue;
        }
        const prev = savedGeometry.get(inst.itemId);
        const item = inst.item || {};
        const entry = {
          itemId: inst.itemId,
          url: item.url || (prev && prev.url) || "",
          name: item.name || (prev && prev.name) || "",
          icon: item.icon || (prev && prev.icon) || "spotify",
          mode: item.mode || (prev && prev.mode) || "panel",
          open: !!inst.open,
          pinMode: inst.pinMode,
          x: Math.round(inst.x),
          y: Math.round(inst.y),
          w: Math.round(inst.w),
          h: Math.round(inst.h),
          edgeSide: inst.edgeSide || "left",
          z: inst.z,
        };
        merged.set(inst.itemId, entry);
        savedGeometry.set(inst.itemId, entry);
      }
      return Array.from(merged.values());
    }

    function savePanelStates() {
      if (isBurnerMode()) return;
      const arr = buildPanelStatesArray();
      try {
        if (window.rKoonVault && typeof window.rKoonVault.setJson === "function") {
          Promise.resolve(window.rKoonVault.setJson("panelStates", arr)).catch(() => {});
        }
      } catch (_) {}
      try {
        Services.prefs.setStringPref(PREF_PANEL_STATES, JSON.stringify(arr));
      } catch (_) {}
    }

    async function loadPanelStates() {
      if (isBurnerMode()) return [];
      try {
        if (window.rKoonVault && typeof window.rKoonVault.getJson === "function") {
          const res = await window.rKoonVault.getJson("panelStates");
          if (Array.isArray(res) && res.length > 0) return res;
        }
      } catch (_) {}
      try {
        const raw = Services.prefs.getStringPref(PREF_PANEL_STATES, "");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch (_) {}
      return [];
    }

    // 3. Quick Notes Drawer (does NOT persist to disk in Private Windows!)
    const notesDrawer = el("div", { id: "rkoon-notes", hidden: "true" });
    const nHead = el("div", { className: "rkoon-mgr-header" }, notesDrawer);
    el("span", { className: "rkoon-mgr-title", text: isPrivate ? "Notas Rápidas (Sessão Privada)" : "Notas Rápidas" }, nHead);
    const nClose = el("button", { className: "rkoon-wp-btn", title: "Fechar", type: "button" }, nHead);
    nClose.appendChild(icon("close", 15));
    nClose.addEventListener("click", () => closeNotes());

    const nArea = el("textarea", {
      className: "rkoon-notes-area",
      placeholder: isPrivate
        ? "Notas temporárias desta janela privada (não são salvas no disco)..."
        : "Digite rascunhos, IPs, protocolos, comandos... (salvo automaticamente)",
    }, notesDrawer);
    if (!isPrivate) {
      try { nArea.value = Services.prefs.getStringPref(PREF_NOTES, ""); } catch (_) {}
      let nTimer = null;
      nArea.addEventListener("input", () => {
        if (nTimer) clearTimeout(nTimer);
        nTimer = setTimeout(() => {
          try { Services.prefs.setStringPref(PREF_NOTES, nArea.value); } catch (_) {}
        }, 250);
      });
    }

    // 4. rKoon Studio Customizer Drawer
    const studio = el("div", { id: "rkoon-studio", hidden: "true" });

    // Append ONCE to #browser — CSS flex order positions left vs right cleanly with ZERO reloads!
    browserHbox.appendChild(hotspot);
    browserHbox.appendChild(dock);
    document.documentElement.appendChild(notesDrawer);
    document.documentElement.appendChild(studio);

    function broadcastBehavior(patch) {
      const merged = Object.assign({}, behavior, patch || {});
      saveBehavior(merged);
      try {
        const en = Services.wm.getEnumerator("navigator:browser");
        while (en.hasMoreElements()) {
          const w = en.getNext();
          if (w.rKoonDock && w.rKoonDock._applyLocalBehavior) {
            w.rKoonDock._applyLocalBehavior(merged);
          }
        }
      } catch (_) {
        behavior = merged;
        applyBehavior();
      }
    }

    function findItem(itemId) {
      for (const cat of config.categories) {
        const idx = cat.items.findIndex((i) => i.id === itemId);
        if (idx !== -1) return { cat, item: cat.items[idx], idx };
      }
      if (extModules.has(itemId)) {
        return { cat: null, item: extModules.get(itemId), idx: -1 };
      }
      return null;
    }

    function hideNativeSidebar() {
      try {
        if (window.SidebarController && typeof SidebarController.hide === "function") SidebarController.hide();
      } catch (_) {}
      const sb = document.getElementById("sidebar-box");
      if (sb) sb.hidden = true;
    }

    function launchLabsSidebar(cmd) {
      closeStudio();
      closeNotes();
      closeAllLoosePanels();
      try {
        if (window.SidebarController) {
          if (SidebarController.isOpen && SidebarController.currentID === cmd && typeof SidebarController.hide === "function") {
            SidebarController.hide();
          } else if (typeof SidebarController.show === "function") {
            SidebarController.show(cmd);
          } else if (typeof SidebarController.toggle === "function") {
            SidebarController.toggle(cmd);
          }
        }
      } catch (_) {}
    }

    function toggleNativeSidebar(cmd) {
      launchLabsSidebar(cmd);
    }

    function hasOpenLoosePanel() {
      for (const inst of panels.values()) {
        if (inst.open && inst.pinMode === "loose") return true;
      }
      return false;
    }

    function dockPinnedOpen() {
      return studioOpen || notesOpen || !!ctxMenu || hasOpenLoosePanel();
    }

    function openDockHover() {
      if (!behavior.enabled || behavior.mode !== "floating") return;
      if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
      document.documentElement.setAttribute("rkoon-dock-open", "true");
    }

    function scheduleCloseDockHover() {
      if (!behavior.enabled || behavior.mode !== "floating") return;
      if (dockPinnedOpen()) return;
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        if (!dockPinnedOpen() && behavior.mode === "floating") {
          document.documentElement.removeAttribute("rkoon-dock-open");
        }
      }, Math.max(0, Number(behavior.hideDelay ?? 260)));
    }

    hotspot.addEventListener("mouseenter", openDockHover);
    dock.addEventListener("mouseenter", openDockHover);
    dock.addEventListener("mouseleave", scheduleCloseDockHover);
    hotspot.addEventListener("mouseleave", scheduleCloseDockHover);

    function syncPinButtons() {
      const isFixed = behavior.mode === "fixed";
      dockPinBtn.classList.toggle("active", isFixed);
      dockPinBtn.title = isFixed ? "Desafixar barra lateral (voltar para flutuante)" : "Fixar barra lateral";
      clearNode(dockPinIco);
      dockPinIco.appendChild(icon(isFixed ? "pinOff" : "pin", 16));
    }

    function applyBehavior() {
      const root = document.documentElement;
      const enabled = behavior.enabled !== false;
      const mode = behavior.mode || "floating";
      const side = behavior.side === "right" ? "right" : "left";

      root.setAttribute("rkoon-dock-enabled", enabled ? "true" : "false");
      root.setAttribute("rkoon-dock-mode", enabled ? mode : "disabled");
      root.setAttribute("rkoon-dock-side", side);
      root.style.setProperty("--rkoon-trigger-width", Math.max(4, Math.min(28, Number(behavior.triggerWidth ?? 12))) + "px");

      topPod.style.display = behavior.showTopPod === false ? "none" : "";
      toolsPod.style.display = behavior.showToolsPod === false ? "none" : "";

      syncPinButtons();

      if (!enabled) {
        closeAllPanels(true);
        closeStudio();
        closeNotes();
        root.removeAttribute("rkoon-dock-open");
      } else if (mode === "fixed" || mode === "bottom") {
        root.setAttribute("rkoon-dock-open", "true");
      } else {
        if (!dockPinnedOpen()) root.removeAttribute("rkoon-dock-open");
      }

      if (enabled) {
        layoutEdgePanels();
        const area = getWorkAreaRect();
        for (const inst of panels.values()) {
          if (inst.open && inst.pinMode !== "edge") {
            clampPanelRect(inst, area);
            applyPanelGeometry(inst);
          }
        }
      }
    }

    function setBadgeText(itemId, text, color) {
      const prev = moduleBadges.get(itemId) || { text: "", color: "" };
      const next = { text: text ? String(text).slice(0, 4) : "", color: color !== undefined ? color : prev.color };
      moduleBadges.set(itemId, next);
      updateButtonBadge(itemId);
    }

    function updateButtonBadge(itemId) {
      const btn = dock.querySelector(`.rkoon-dock-btn[data-item-id="${itemId}"]`);
      if (!btn) return;
      let badgeEl = btn.querySelector(".rkoon-dock-badge");
      const info = moduleBadges.get(itemId);
      if (!info || !info.text) {
        if (badgeEl) badgeEl.remove();
        return;
      }
      if (!badgeEl) {
        badgeEl = el("span", { className: "rkoon-dock-badge" }, btn);
      }
      badgeEl.textContent = info.text === "•" ? "" : info.text;
      badgeEl.classList.toggle("dot", info.text === "•");
      if (info.color) badgeEl.style.backgroundColor = info.color;
      else badgeEl.style.removeProperty("background-color");
    }

    function closeSinglePanel(itemId, skipSave) {
      const inst = panels.get(itemId);
      if (!inst || !inst.open) return;
      const wasEdge = inst.pinMode === "edge";
      inst.open = false;
      inst.el.setAttribute("hidden", "true");
      inst.el.classList.remove("focused");
      if (focusedItemId === itemId) focusedItemId = null;
      if (String(itemId || "").startsWith("ext_") && !findItem(itemId)) {
        savedGeometry.delete(itemId);
      }
      if (wasEdge) layoutEdgePanels();
      updateActiveButtonStates();
      for (const fn of blurListeners) { try { fn(itemId); } catch (_) {} }
      if (!skipSave) savePanelStates();
      scheduleCloseDockHover();
    }

    function closeAllLoosePanels() {
      let changed = false;
      for (const inst of panels.values()) {
        if (inst.open && inst.pinMode === "loose") {
          closeSinglePanel(inst.itemId, true);
          changed = true;
        }
      }
      if (changed) savePanelStates();
      return changed;
    }

    function closeAllPanels(skipSave) {
      let changed = false;
      for (const inst of Array.from(panels.values())) {
        if (inst.open) {
          closeSinglePanel(inst.itemId, true);
          changed = true;
        }
      }
      if (!skipSave) {
        for (const [id, inst] of Array.from(panels.entries())) {
          if (!inst.open && String(id || "").startsWith("ext_") && !findItem(id)) {
            if (inst.el.parentNode) inst.el.parentNode.removeChild(inst.el);
            panels.delete(id);
            const b = panelBrowsers.get(id);
            if (b && b.parentNode) b.parentNode.removeChild(b);
            panelBrowsers.delete(id);
          }
        }
        for (const id of Array.from(savedGeometry.keys())) {
          const inst = panels.get(id);
          if (!inst || !inst.open) {
            savedGeometry.delete(id);
            changed = true;
          }
        }
        if (changed || savedGeometry.size === 0) savePanelStates();
      }
    }

    function closeWebPanel(itemId) {
      if (itemId) {
        closeSinglePanel(itemId);
        return;
      }
      if (!closeAllLoosePanels()) {
        if (focusedItemId && panels.get(focusedItemId)?.open) {
          closeSinglePanel(focusedItemId);
        }
      }
    }

    function closeNotes() {
      notesOpen = false;
      notesDrawer.setAttribute("hidden", "true");
      updateActiveButtonStates();
      scheduleCloseDockHover();
    }

    function toggleNotes() {
      if (notesOpen) closeNotes();
      else {
        closeStudio();
        notesOpen = true;
        notesDrawer.removeAttribute("hidden");
        document.documentElement.setAttribute("rkoon-dock-open", "true");
        nArea.focus();
        updateActiveButtonStates();
      }
    }

    function ensureBrowserForItem(item, inst) {
      let browser = panelBrowsers.get(item.id);
      if (!browser) {
        browser = document.createXULElement("browser");
        browser.setAttribute("type", "content");
        browser.setAttribute("remote", "true");
        browser.setAttribute("maychangeremoteness", "true");
        browser.setAttribute("messagemanagergroup", "browsers");
        browser.setAttribute("nodefaultsrc", "true");
        browser.setAttribute("disableglobalhistory", "true");
        browser.setAttribute("flex", "1");
        browser.style.width = "100%";
        browser.style.height = "100%";

        // Automatic live unread badge detection via title updates (e.g. "(3) WhatsApp")
        const watchTitle = () => {
          const curInst = panels.get(item.id);
          if (curInst && curInst.open && curInst.itemId === focusedItemId) return;
          const t = browser.contentTitle || "";
          const badge = parseBadgeFromTitle(t);
          if (badge) setBadgeText(item.id, badge);
        };
        browser.addEventListener("pagetitlechanged", watchTitle);

        inst.stack.appendChild(browser);
        panelBrowsers.set(item.id, browser);
        try {
          browser.loadURI(Services.io.newURI(item.url), {
            triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
          });
        } catch (_) {
          try { browser.setAttribute("src", item.url); } catch (__) {}
        }
      } else if (browser.parentNode !== inst.stack) {
        inst.stack.appendChild(browser);
      }
      return browser;
    }

    function setPanelPinMode(itemId, nextMode, skipSave) {
      const inst = panels.get(itemId);
      if (!inst) return;
      if (nextMode !== "edge" && nextMode !== "float-pin" && nextMode !== "loose") return;
      const prevMode = inst.pinMode;
      inst.pinMode = nextMode;
      if (nextMode === "edge") {
        inst.edgeSide = (inst.x + inst.w / 2 > window.innerWidth / 2) ? "right" : "left";
        if (!inst.edgeOrder) inst.edgeOrder = ++edgeSeq;
        layoutEdgePanels();
      } else {
        if (prevMode === "edge") layoutEdgePanels();
        clampPanelRect(inst);
        applyPanelGeometry(inst);
      }
      if (!skipSave) savePanelStates();
      scheduleCloseDockHover();
    }

    function createPanelInstance(item, opts) {
      const area = getWorkAreaRect();
      const saved = savedGeometry.get(item.id);
      const openCount = Array.from(panels.values()).filter((p) => p.open).length;

      const box = document.createXULElement("vbox");
      box.className = "rkoon-wp-instance";
      box.setAttribute("data-item-id", item.id);
      box.setAttribute("hidden", "true");

      const header = el("div", { className: "rkoon-wp-header" }, box);
      const titleEl = el("span", { className: "rkoon-wp-title", text: item.name }, header);

      const pinGroup = el("div", { className: "rkoon-wp-pin-group" }, header);
      const btnEdge = el("button", { className: "rkoon-wp-pin-opt", type: "button", "data-pin-mode": "edge", title: "Fixar na borda da tela (Borda)", text: "Borda" }, pinGroup);
      const btnFloatPin = el("button", { className: "rkoon-wp-pin-opt", type: "button", "data-pin-mode": "float-pin", title: "Fixar neste local flutuante (Fixar Aqui)", text: "Fixar" }, pinGroup);
      const btnLoose = el("button", { className: "rkoon-wp-pin-opt", type: "button", "data-pin-mode": "loose", title: "Painel solto (fecha ao clicar fora)", text: "Solto" }, pinGroup);

      const actions = el("div", { className: "rkoon-wp-actions" }, header);
      const wpBack = el("button", { className: "rkoon-wp-btn", title: "Voltar", type: "button" }, actions);
      wpBack.appendChild(icon("back", 13));
      const wpReload = el("button", { className: "rkoon-wp-btn", title: "Recarregar painel", type: "button" }, actions);
      wpReload.appendChild(icon("reload", 12));
      const wpTab = el("button", { className: "rkoon-wp-btn", title: "Abrir em nova aba", type: "button" }, actions);
      wpTab.appendChild(icon("external", 12));
      const wpClose = el("button", { className: "rkoon-wp-btn", title: "Fechar painel", type: "button" }, actions);
      wpClose.appendChild(icon("close", 13));

      const stack = document.createXULElement("stack");
      stack.className = "rkoon-wp-stack";
      stack.setAttribute("flex", "1");
      box.appendChild(stack);

      const resizeHandle = el("div", { className: "rkoon-wp-resize-handle", title: "Redimensionar painel" }, box);

      const cascade = (openCount % 5) * 28;
      const isDynamic = String(item.id || "").startsWith("ext_");
      const activeSaved = saved && (saved.open || !isDynamic) ? saved : null;
      const maxWorkW = Math.max(260, (area.right - area.left) - 24);
      const maxWorkH = Math.max(220, (area.bottom - area.top) - 24);
      const fallbackW = isDynamic ? Math.min(440, maxWorkW) : defaultPanelW;
      const fallbackH = isDynamic ? Math.min(420, maxWorkH) : Math.min(540, maxWorkH);
      const defaultW = Math.max(260, Number(opts?.w ?? activeSaved?.w ?? fallbackW));
      const defaultH = Math.max(220, Number(opts?.h ?? activeSaved?.h ?? fallbackH));
      const fallbackX = behavior.side === "right"
        ? Math.max(area.left + 16, area.right - defaultW - 160 - cascade)
        : Math.min(Math.max(area.left + 16, area.right - defaultW - 16), area.left + 24 + cascade);
      const fallbackY = Math.min(Math.max(area.top + 12, area.bottom - defaultH - 12), area.top + 16 + cascade);
      const defaultX = opts?.x ?? activeSaved?.x ?? fallbackX;
      const defaultY = opts?.y ?? activeSaved?.y ?? fallbackY;

      const inst = {
        itemId: item.id,
        item,
        el: box,
        titleEl,
        stack,
        pinMode: opts?.pinMode || activeSaved?.pinMode || "loose",
        edgeSide: opts?.edgeSide || activeSaved?.edgeSide || (behavior.side === "right" ? "right" : "left"),
        edgeOrder: ++edgeSeq,
        x: Number(defaultX),
        y: Number(defaultY),
        w: defaultW,
        h: defaultH,
        z: Number(opts?.z || ++topZ),
        open: false,
        pinButtons: {
          edge: btnEdge,
          "float-pin": btnFloatPin,
          loose: btnLoose,
        },
      };

      btnEdge.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setPanelPinMode(inst.itemId, "edge");
        showToast("Fixado na borda");
      });
      btnFloatPin.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setPanelPinMode(inst.itemId, "float-pin");
        showToast("Fixado aqui");
      });
      btnLoose.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setPanelPinMode(inst.itemId, "loose");
        showToast("Modo solto");
      });

      wpBack.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const b = panelBrowsers.get(inst.itemId);
        if (b && b.canGoBack) b.goBack();
      });
      wpReload.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const b = panelBrowsers.get(inst.itemId);
        if (b) b.reload();
      });
      wpTab.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const found = findItem(inst.itemId);
        openTrustedLinkIn((found ? found.item.url : inst.item.url), "tab");
      });
      wpClose.addEventListener("click", (ev) => {
        ev.stopPropagation();
        closeSinglePanel(inst.itemId);
      });

      // Click-to-focus z-index stacking
      box.addEventListener("mousedown", () => {
        bringToFront(inst);
        setBadgeText(inst.itemId, "");
      }, true);

      // Header free-drag (detaches "edge" into "float-pin" immediately on drag)
      header.addEventListener("mousedown", (ev) => {
        if (ev.button !== 0) return;
        const tgt = ev.target && ev.target.nodeType === 3 ? ev.target.parentElement : ev.target;
        if (tgt && tgt.closest && tgt.closest("button, select, input")) return;
        ev.preventDefault();
        bringToFront(inst);

        const startMX = ev.clientX;
        const startMY = ev.clientY;
        const startX = Number.isFinite(inst.x) ? inst.x : 24;
        const startY = Number.isFinite(inst.y) ? inst.y : 96;
        let moved = false;

        const onMove = (mev) => {
          const dx = mev.clientX - startMX;
          const dy = mev.clientY - startMY;
          if (!moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
          if (!moved) {
            moved = true;
            document.documentElement.setAttribute("rkoon-wp-dragging", "true");
            box.classList.add("dragging");
            if (inst.pinMode === "edge") {
              inst.pinMode = "float-pin";
              updatePinButtonsUI(inst);
              layoutEdgePanels();
            }
          }
          const a = getWorkAreaRect();
          const maxX = Math.max(4, window.innerWidth - inst.w - 4);
          const maxY = Math.max(a.top, a.bottom - inst.h);
          inst.x = Math.max(4, Math.min(maxX, Math.round(startX + dx)));
          inst.y = Math.max(a.top, Math.min(maxY, Math.round(startY + dy)));
          applyPanelGeometry(inst);
        };

        const onUp = () => {
          window.removeEventListener("mousemove", onMove, true);
          window.removeEventListener("mouseup", onUp, true);
          window.removeEventListener("blur", onUp, true);
          document.documentElement.removeAttribute("rkoon-wp-dragging");
          box.classList.remove("dragging");
          if (moved) {
            savePanelStates();
          }
        };

        window.addEventListener("mousemove", onMove, true);
        window.addEventListener("mouseup", onUp, true);
        window.addEventListener("blur", onUp, true);
      });

      // Corner resize handle (min 260x220, clamped inside window bounds)
      resizeHandle.addEventListener("mousedown", (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        ev.stopPropagation();
        bringToFront(inst);
        document.documentElement.setAttribute("rkoon-wp-dragging", "true");

        const startMX = ev.clientX;
        const startMY = ev.clientY;
        const startW = inst.w;
        const startH = inst.h;
        const startX = inst.x;

        const onMove = (mev) => {
          const a = getWorkAreaRect();
          const dx = mev.clientX - startMX;
          const dy = mev.clientY - startMY;
          const maxW = inst.pinMode === "edge" && inst.edgeSide === "right"
            ? Math.max(260, (startX + startW) - 4)
            : Math.max(260, window.innerWidth - inst.x - 4);
          const nextW = Math.max(260, Math.min(maxW, Math.round(startW + dx)));
          const nextH = Math.max(220, Math.min(Math.max(220, a.bottom - inst.y), Math.round(startH + dy)));
          if (inst.pinMode === "edge" && inst.edgeSide === "right") {
            inst.x = Math.max(4, (startX + startW) - nextW);
          }
          inst.w = nextW;
          inst.h = nextH;
          applyPanelGeometry(inst);
        };

        const onUp = () => {
          window.removeEventListener("mousemove", onMove, true);
          window.removeEventListener("mouseup", onUp, true);
          document.documentElement.removeAttribute("rkoon-wp-dragging");
          if (inst.pinMode === "edge") layoutEdgePanels();
          savePanelStates();
        };

        window.addEventListener("mousemove", onMove, true);
        window.addEventListener("mouseup", onUp, true);
      });

      document.documentElement.appendChild(box);
      panels.set(item.id, inst);
      return inst;
    }

    function openInWebPanel(item, opts) {
      let inst = panels.get(item.id);
      if (inst && inst.open && !(opts && opts.forceOpen)) {
        closeSinglePanel(item.id);
        return;
      }

      closeStudio();
      closeNotes();

      if (!inst) {
        inst = createPanelInstance(item, opts);
      } else {
        inst.item = item;
        inst.titleEl.textContent = item.name;
        if (opts && opts.pinMode) inst.pinMode = opts.pinMode;
        if (opts && opts.edgeSide) inst.edgeSide = opts.edgeSide;
        if (opts && typeof opts.x === "number") inst.x = opts.x;
        if (opts && typeof opts.y === "number") inst.y = opts.y;
        if (opts && typeof opts.w === "number") inst.w = Math.max(260, opts.w);
        if (opts && typeof opts.h === "number") inst.h = Math.max(220, opts.h);
      }

      inst.open = true;
      inst.el.removeAttribute("hidden");
      if (behavior.mode === "floating" && inst.pinMode === "loose") {
        document.documentElement.setAttribute("rkoon-dock-open", "true");
      }

      setBadgeText(item.id, "");
      ensureBrowserForItem(item, inst);
      bringToFront(inst);

      if (inst.pinMode === "edge") {
        if (!inst.edgeOrder) inst.edgeOrder = ++edgeSeq;
        layoutEdgePanels();
      } else {
        clampPanelRect(inst);
        applyPanelGeometry(inst);
      }

      updateActiveButtonStates();
      for (const fn of focusListeners) { try { fn(item.id); } catch (_) {} }
      if (!(opts && opts.skipSave)) savePanelStates();
    }

    function reloadWebPanel(item) {
      const b = panelBrowsers.get(item.id);
      const inst = panels.get(item.id);
      if (b && inst && inst.open) { try { b.reload(); } catch (_) {} }
      else openInWebPanel(item, { forceOpen: true });
    }

    function updateActiveButtonStates() {
      for (const btn of dock.querySelectorAll(".rkoon-dock-btn[data-item-id]")) {
        const id = btn.getAttribute("data-item-id");
        const inst = panels.get(id);
        const isActive = !!(inst && inst.open);
        const isLoaded = panelBrowsers.has(id);
        btn.classList.toggle("active", isActive);
        btn.classList.toggle("loaded", isLoaded && !isActive);
      }
      studioBtn.classList.toggle("active", studioOpen);
      notesBtn.classList.toggle("active", notesOpen);
    }

    function closeContextMenu() {
      if (ctxMenu && ctxMenu.parentNode) ctxMenu.parentNode.removeChild(ctxMenu);
      ctxMenu = null;
      scheduleCloseDockHover();
    }

    function openEditItem(item) {
      editingItemId = item.id;
      draftIcon = item.icon || "auto";
      draftCustomSvg = item.customSvg || "";
      draftMonoSvg = item.monoSvg !== false;
      pickerTab = draftCustomSvg ? "custom" : "brands";
      studioTab = "dock";
      studioOpen = true;
      closeNotes();
      renderStudio();
      studio.removeAttribute("hidden");
      document.documentElement.setAttribute("rkoon-dock-open", "true");
      updateActiveButtonStates();
    }

    function showContextMenu(ev, item) {
      ev.preventDefault();
      ev.stopPropagation();
      closeContextMenu();
      const menu = el("div", { id: "rkoon-dock-ctxmenu" });
      menu.style.left = Math.min(ev.clientX + 8, window.innerWidth - 200) + "px";
      menu.style.top = Math.min(ev.clientY, window.innerHeight - 200) + "px";

      const actions = [
        { label: "Abrir no Painel", fn: () => openInWebPanel(item) },
        { label: "Abrir em Nova Aba", fn: () => openTrustedLinkIn(item.url, "tab") },
        { label: "Editar Site / Ícone SVG", fn: () => openEditItem(item) },
        { label: "Recarregar Painel", fn: () => reloadWebPanel(item) },
        { label: "Remover do Dock", fn: () => removeItem(item.id) },
      ];
      for (const act of actions) {
        const b = el("button", { className: "rkoon-ctx-item", text: act.label, type: "button" }, menu);
        b.addEventListener("click", () => {
          closeContextMenu();
          act.fn();
        });
      }
      document.documentElement.appendChild(menu);
      ctxMenu = menu;
    }

    // Close loose floating overlays on outside click (never auto-closes "edge" or "float-pin" panels!)
    document.addEventListener("mousedown", (ev) => {
      const target = ev.target;
      if (!target || target.isConnected === false) return;
      if (ctxMenu && !ctxMenu.contains(target)) closeContextMenu();
      if (studioOpen && !studio.contains(target) && !studioBtn.contains(target) && !(target.closest && target.closest("#rkoon-studio"))) closeStudio();
      if (notesOpen && !notesDrawer.contains(target) && !notesBtn.contains(target) && !(target.closest && target.closest("#rkoon-notes"))) closeNotes();

      const insidePanel = !!(target.closest && target.closest(".rkoon-wp-instance"));
      const insideDock = dock.contains(target) || hotspot.contains(target) || !!(target.closest && target.closest("#rkoon-dock"));
      if (!insidePanel && !insideDock) {
        closeAllLoosePanels();
      }
    }, true);

    // Close loose overlays on Esc (leaves "edge" and "float-pin" panels open!)
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        if (ctxMenu) closeContextMenu();
        else if (studioOpen) closeStudio();
        else if (notesOpen) closeNotes();
        else closeAllLoosePanels();
      } else if (ev.ctrlKey && ev.altKey && !ev.shiftKey && (ev.key || "").toLowerCase() === "d") {
        ev.preventDefault();
        cycleDockMode();
      }
    }, true);

    window.addEventListener("resize", () => {
      layoutEdgePanels();
      const area = getWorkAreaRect();
      for (const inst of panels.values()) {
        if (inst.open && inst.pinMode !== "edge") {
          clampPanelRect(inst, area);
          applyPanelGeometry(inst);
        }
      }
    });

    function cycleDockMode() {
      // Cycle: floating -> fixed -> bottom -> disabled -> floating
      if (!behavior.enabled) {
        broadcastBehavior({ enabled: true, mode: "floating" });
        showToast("Barra lateral: Flutuante");
      } else if (behavior.mode === "floating") {
        broadcastBehavior({ enabled: true, mode: "fixed" });
        showToast("Barra lateral: Fixada");
      } else if (behavior.mode === "fixed") {
        broadcastBehavior({ enabled: true, mode: "bottom" });
        showToast("Barra lateral: Dock Inferior");
      } else {
        broadcastBehavior({ enabled: false });
        showToast("Barra lateral: Desativada");
      }
    }

    function removeItem(itemId) {
      for (const cat of config.categories) {
        cat.items = cat.items.filter((i) => i.id !== itemId);
      }
      const inst = panels.get(itemId);
      if (inst) {
        if (inst.open) closeSinglePanel(itemId, true);
        if (inst.el.parentNode) inst.el.parentNode.removeChild(inst.el);
        panels.delete(itemId);
      }
      savedGeometry.delete(itemId);
      const b = panelBrowsers.get(itemId);
      if (b) {
        if (b.parentNode) b.parentNode.removeChild(b);
        panelBrowsers.delete(itemId);
      }
      if (editingItemId === itemId) editingItemId = null;
      saveConfig(config);
      savePanelStates();
      renderGroups();
      if (studioOpen) renderStudio();
    }

    function renderGroups() {
      clearNode(groupsContainer);
      const cats = config.categories.slice();
      if (extModules.size > 0) {
        cats.push({ id: "_ext_modules", name: "Módulos", items: Array.from(extModules.values()) });
      }
      for (const cat of cats) {
        if (!cat.items || cat.items.length === 0) continue;
        const pod = el("div", { className: "rkoon-dock-group", title: cat.name }, groupsContainer);
        for (const item of cat.items) {
          const btn = el("button", {
            className: "rkoon-dock-btn",
            title: `${item.name} (${cat.name})`,
            "data-tooltip": item.name,
            type: "button",
            "data-item-id": item.id,
          }, pod);
          btn.appendChild(makeIconForItem(item));
          btn.addEventListener("click", (ev) => {
            if (ev.button !== 0) return;
            if (item.mode === "tab") openTrustedLinkIn(item.url, "tab");
            else openInWebPanel(item);
          });
          btn.addEventListener("auxclick", (ev) => {
            if (ev.button === 1) {
              ev.preventDefault();
              openTrustedLinkIn(item.url, "tab");
            }
          });
          if (cat.id !== "_ext_modules") {
            btn.addEventListener("contextmenu", (ev) => showContextMenu(ev, item));
          }
          updateButtonBadge(item.id);
        }
      }
      updateActiveButtonStates();
    }

    function closeStudio() {
      studioOpen = false;
      editingItemId = null;
      studio.setAttribute("hidden", "true");
      updateActiveButtonStates();
      scheduleCloseDockHover();
    }

    function toggleStudio() {
      if (studioOpen) closeStudio();
      else {
        closeNotes();
        studioOpen = true;
        renderStudio();
        studio.removeAttribute("hidden");
        document.documentElement.setAttribute("rkoon-dock-open", "true");
        updateActiveButtonStates();
      }
    }

    function pickAndReplaceAsset(targetFilename, statusEl, onDone) {
      const input = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp" });
      input.style.display = "none";
      document.documentElement.appendChild(input);
      input.addEventListener("change", () => {
        const file = input.files && input.files[0];
        if (!file) { input.remove(); return; }
        statusEl.textContent = "Salvando...";
        file.arrayBuffer().then((buf) => {
          const assetsDir = getAssetsDir();
          const dest = assetsDir.clone();
          dest.append(targetFilename);
          return IOUtils.write(dest.path, new Uint8Array(buf)).then(() => {
            statusEl.textContent = "Atualizado! (" + targetFilename + ")";
            if (onDone) onDone();
          });
        }).catch((err) => { statusEl.textContent = "Erro: " + err; })
          .finally(() => input.remove());
      });
      input.click();
    }

    function renderIconPicker(parent, onChanged) {
      const lib = window.rKoonIcons;
      if (!lib) return;

      const wrap = el("div", { className: "rkoon-picker" }, parent);
      const pTabs = el("div", { className: "rkoon-picker-tabs" }, wrap);
      for (const [id, label] of [["brands", "Empresas"], ["ui", "Ícones"], ["emojis", "Emojis SVG"], ["custom", "SVG Próprio"]]) {
        const b = el("button", { className: "rkoon-picker-tab" + (pickerTab === id ? " active" : ""), text: label, type: "button" }, pTabs);
        b.addEventListener("click", () => { pickerTab = id; onChanged(); });
      }

      if (pickerTab === "custom") {
        const autoRow = el("div", { className: "rkoon-mgr-row" }, wrap);
        const autoBtn = el("button", {
          className: "rkoon-mgr-btn" + (draftIcon === "auto" && !draftCustomSvg ? " rkoon-mgr-btn-primary" : ""),
          text: "Favicon Auto",
          type: "button",
        }, autoRow);
        autoBtn.addEventListener("click", () => { draftIcon = "auto"; draftCustomSvg = ""; onChanged(); });
        const upBtn = el("button", { className: "rkoon-mgr-btn", text: "Subir .svg", type: "button" }, autoRow);
        upBtn.addEventListener("click", () => {
          const fi = el("input", { type: "file", accept: ".svg,image/svg+xml" });
          fi.style.display = "none";
          document.documentElement.appendChild(fi);
          fi.addEventListener("change", () => {
            const f = fi.files && fi.files[0];
            if (f) f.text().then((txt) => { draftCustomSvg = txt; draftIcon = "custom"; onChanged(); });
            fi.remove();
          });
          fi.click();
        });
        const svgArea = el("textarea", { className: "rkoon-svg-input", placeholder: 'Cole <svg viewBox="0 0 24 24">...</svg> aqui' }, wrap);
        svgArea.value = draftCustomSvg;
        svgArea.addEventListener("input", () => { draftCustomSvg = svgArea.value; draftIcon = draftCustomSvg.trim() ? "custom" : "auto"; });
        const monoRow = el("label", { className: "rkoon-check-row" }, wrap);
        const monoCb = el("input", { type: "checkbox" }, monoRow);
        monoCb.checked = draftMonoSvg;
        el("span", { text: "Forçar monocromático (cor do tema)" }, monoRow);
        monoCb.addEventListener("change", () => { draftMonoSvg = monoCb.checked; });
        if (draftCustomSvg.trim()) {
          const prevRow = el("div", { className: "rkoon-svg-preview" }, wrap);
          const r = lib.renderCustomSvg(draftCustomSvg, 24, draftMonoSvg);
          if (r) prevRow.appendChild(r);
          else el("span", { className: "rkoon-hint", text: "SVG inválido" }, prevRow);
        }
        return;
      }

      const qIn = el("input", { className: "rkoon-mgr-input", placeholder: "Filtrar ícone...", type: "text", value: pickerQuery }, wrap);
      const grid = el("div", { className: "rkoon-picker-grid" }, wrap);
      function populateGrid() {
        clearNode(grid);
        const q = (pickerQuery || "").trim().toLowerCase();
        for (const nm of (lib.collections[pickerTab] || [])) {
          if (q && !nm.toLowerCase().includes(q)) continue;
          const cell = el("button", {
            className: "rkoon-picker-cell" + (draftIcon === nm && !draftCustomSvg ? " active" : ""),
            title: nm,
            type: "button",
          }, grid);
          cell.appendChild(lib.render(nm, 18));
          cell.addEventListener("click", () => { draftIcon = nm; draftCustomSvg = ""; populateGrid(); });
        }
      }
      qIn.addEventListener("input", () => { pickerQuery = qIn.value; populateGrid(); });
      populateGrid();
    }

    function renderThemeTab(body) {
      const te = window.rKoonTheme;
      if (!te) return;
      const theme = te.get();
      const preSec = el("div", { className: "rkoon-mgr-section" }, body);
      el("div", { className: "rkoon-mgr-label", text: "Presets" }, preSec);
      const preGrid = el("div", { className: "rkoon-preset-grid" }, preSec);
      for (const pname of Object.keys(te.presets)) {
        const pb = el("button", { className: "rkoon-preset-pill", text: pname, type: "button" }, preGrid);
        pb.addEventListener("click", () => { te.applyPreset(pname); renderStudio(); });
      }
      const colSec = el("div", { className: "rkoon-mgr-section" }, body);
      el("div", { className: "rkoon-mgr-label", text: "Cores & Variáveis (--rk-*)" }, colSec);
      for (const [key, label] of [["bg", "Fundo"], ["surface", "Pods / Cards"], ["accent", "Destaque"], ["text", "Texto"], ["icon", "Ícones Dock"]]) {
        const row = el("div", { className: "rkoon-color-row" }, colSec);
        el("span", { className: "rkoon-color-label", text: label }, row);
        const inp = el("input", { className: "rkoon-color-input", type: "color", value: theme[key] || "#e4e4e7" }, row);
        inp.addEventListener("input", () => { const p = {}; p[key] = inp.value; te.apply(p, true); });
      }
      const varSec = el("div", { className: "rkoon-mgr-section" }, body);
      el("div", { className: "rkoon-mgr-label", text: "Geometria & Vidro" }, varSec);
      for (const [key, label, min, max, unit] of [["radius", "Arredondamento", 0, 18, "px"], ["blur", "Glass Blur", 0, 32, "px"], ["opacity", "Opacidade", 40, 100, "%"], ["dockWidth", "Largura Dock", 44, 64, "px"], ["dockGrad", "Degradê Dock", 0, 100, "%"]]) {
        const val = Number(theme[key] ?? min);
        const lbl = el("div", { className: "rkoon-slider-label", text: `${label}: ${val}${unit}` }, varSec);
        const sl = el("input", { className: "rkoon-slider", type: "range", min: String(min), max: String(max), value: String(val) }, varSec);
        sl.addEventListener("input", () => { const nv = parseInt(sl.value, 10); lbl.textContent = `${label}: ${nv}${unit}`; const p = {}; p[key] = nv; te.apply(p, true); });
      }
      const ioSec = el("div", { className: "rkoon-mgr-section" }, body);
      const ioArea = el("textarea", { className: "rkoon-svg-input", placeholder: "JSON do tema..." }, ioSec);
      const status = el("div", { className: "rkoon-hint", text: "" }, ioSec);
      const ioRow = el("div", { className: "rkoon-mgr-row" }, ioSec);
      const expBtn = el("button", { className: "rkoon-mgr-btn", text: "Exportar", type: "button" }, ioRow);
      expBtn.addEventListener("click", () => { ioArea.value = te.exportJson(); try { navigator.clipboard.writeText(ioArea.value); status.textContent = "Copiado!"; } catch (_) {} });
      const impBtn = el("button", { className: "rkoon-mgr-btn rkoon-mgr-btn-primary", text: "Importar", type: "button" }, ioRow);
      impBtn.addEventListener("click", () => { try { te.importJson(ioArea.value); status.textContent = "Importado!"; renderStudio(); } catch (e) { status.textContent = "Erro: " + e.message; } });
      const resetBtn = el("button", { className: "rkoon-mgr-btn", text: "Padrão", type: "button" }, ioRow);
      resetBtn.addEventListener("click", () => { te.reset(); renderStudio(); });
    }

    function renderStudio() {
      clearNode(studio);
      const header = el("div", { className: "rkoon-mgr-header" }, studio);
      el("span", { className: "rkoon-mgr-title", text: "rKoon Studio" }, header);
      const xBtn = el("button", { className: "rkoon-wp-btn", title: "Fechar", type: "button" }, header);
      xBtn.appendChild(icon("close", 16));
      xBtn.addEventListener("click", closeStudio);

      const tabsRow = el("div", { className: "rkoon-studio-tabs" }, studio);
      for (const [tid, tlabel] of [["dock", "Dock & SVG"], ["theme", "Tema & Cores"], ["look", "Aparência"]]) {
        const tb = el("button", { className: "rkoon-studio-tab" + (studioTab === tid ? " active" : ""), text: tlabel, type: "button" }, tabsRow);
        tb.addEventListener("click", () => { studioTab = tid; renderStudio(); });
      }

      const body = el("div", { className: "rkoon-mgr-body" }, studio);

      if (studioTab === "theme") { renderThemeTab(body); return; }

      if (studioTab === "look") {
        const statusEl = el("div", { className: "rkoon-status", text: "Identidade visual e posicionamento." }, body);
        const posSec = el("div", { className: "rkoon-mgr-section" }, body);
        el("div", { className: "rkoon-mgr-label", text: "Modo da Barra Lateral" }, posSec);
        const mRow = el("div", { className: "rkoon-mgr-row" }, posSec);
        for (const [m, lbl] of [["floating", "Retrátil"], ["fixed", "Fixo"], ["bottom", "Inferior"]]) {
          const b = el("button", { className: "rkoon-mgr-btn" + (behavior.mode === m ? " rkoon-mgr-btn-primary" : ""), text: lbl, type: "button" }, mRow);
          b.addEventListener("click", () => { broadcastBehavior({ mode: m, enabled: true }); renderStudio(); });
        }
        const openPrefs = el("button", { className: "rkoon-mgr-btn", text: "Abrir Configs Completas...", type: "button" }, posSec);
        openPrefs.addEventListener("click", () => { closeStudio(); openTrustedLinkIn("about:preferences#rkoon", "tab"); });

        const wallSec = el("div", { className: "rkoon-mgr-section" }, body);
        el("div", { className: "rkoon-mgr-label", text: "Arquivos Visuais" }, wallSec);
        const bW = el("button", { className: "rkoon-mgr-btn", text: "Trocar Papel de Parede...", type: "button" }, wallSec);
        bW.addEventListener("click", () => pickAndReplaceAsset("wallpaper.jpg", statusEl, () => {
          document.documentElement.style.setProperty("--rkoon-wallpaper-url", `url("resource://rkoon/assets/wallpaper.jpg?t=${Date.now()}")`);
        }));
        const bWm = el("button", { className: "rkoon-mgr-btn", text: "Trocar Logo / Texto (rKoon)...", type: "button" }, wallSec);
        bWm.addEventListener("click", () => pickAndReplaceAsset("rkoon-wordmark.png", statusEl));
        const bIc = el("button", { className: "rkoon-mgr-btn", text: "Trocar Ícone...", type: "button" }, wallSec);
        bIc.addEventListener("click", () => pickAndReplaceAsset("rkoon-icon.png", statusEl, () => {
          brandImg.src = "resource://rkoon/assets/rkoon-icon.png?t=" + Date.now();
        }));
        return;
      }

      // Tab: Dock & SVG
      const editingFound = editingItemId ? findItem(editingItemId) : null;
      if (!editingFound) {
        const quickBtn = el("button", { className: "rkoon-mgr-btn rkoon-mgr-btn-primary", text: "+ Adicionar Aba Atual", type: "button" }, body);
        quickBtn.addEventListener("click", () => {
          try {
            const curUrl = gBrowser.selectedBrowser.currentURI.spec;
            const curTitle = gBrowser.selectedTab.label || "";
            if (curUrl && /^https?:/.test(curUrl)) {
              urlIn.value = curUrl;
              nameIn.value = curTitle.slice(0, 32);
              nameIn.focus();
            }
          } catch (_) {}
        });
      }

      const siteSec = el("div", { className: "rkoon-mgr-section" }, body);
      el("div", { className: "rkoon-mgr-label", text: editingFound ? `Editando: ${editingFound.item.name}` : "Adicionar Site" }, siteSec);
      const nameIn = el("input", { className: "rkoon-mgr-input", placeholder: "Nome (ex: GitHub)", type: "text", value: editingFound ? editingFound.item.name : "" }, siteSec);
      const urlIn = el("input", { className: "rkoon-mgr-input", placeholder: "URL (ex: https://github.com)", type: "text", value: editingFound ? editingFound.item.url : "" }, siteSec);
      const rowSel = el("div", { className: "rkoon-mgr-row" }, siteSec);
      const catSel = el("select", { className: "rkoon-mgr-select" }, rowSel);
      for (const cat of config.categories) {
        const opt = el("option", { value: cat.id, text: cat.name }, catSel);
        if (editingFound && editingFound.cat && editingFound.cat.id === cat.id) opt.selected = true;
      }
      const modeSel = el("select", { className: "rkoon-mgr-select" }, rowSel);
      const optP = el("option", { value: "panel", text: "Painel" }, modeSel);
      const optT = el("option", { value: "tab", text: "Aba" }, modeSel);
      if (editingFound && editingFound.item.mode === "tab") optT.selected = true; else optP.selected = true;

      el("div", { className: "rkoon-mgr-label", text: "Ícone SVG Minimalista" }, siteSec);
      renderIconPicker(siteSec, () => {
        const pn = nameIn.value, pu = urlIn.value, pc = catSel.value, pm = modeSel.value;
        renderStudio();
        const ni = studio.querySelector('input[placeholder="Nome (ex: GitHub)"]');
        const ui = studio.querySelector('input[placeholder="URL (ex: https://github.com)"]');
        if (ni) ni.value = pn; if (ui) ui.value = pu;
        const sels = studio.querySelectorAll(".rkoon-mgr-select");
        if (sels[0]) sels[0].value = pc; if (sels[1]) sels[1].value = pm;
      });

      const actRow = el("div", { className: "rkoon-mgr-row" }, siteSec);
      const saveBtn = el("button", { className: "rkoon-mgr-btn rkoon-mgr-btn-primary", text: editingFound ? "Salvar" : "Adicionar ao Dock", type: "button" }, actRow);
      saveBtn.addEventListener("click", () => {
        const u = normalizeUrl(urlIn.value);
        const n = (nameIn.value || "").trim() || u.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
        if (!u) return;
        let targetCat = config.categories.find((c) => c.id === catSel.value) || config.categories[0];
        if (!targetCat) { targetCat = { id: uid("cat"), name: "Geral", items: [] }; config.categories.push(targetCat); }
        const payload = { name: n, url: u, icon: draftCustomSvg.trim() ? "custom" : draftIcon, customSvg: draftCustomSvg.trim() || "", monoSvg: draftMonoSvg, mode: modeSel.value };
        if (editingFound && editingFound.cat) {
          Object.assign(editingFound.item, payload);
          if (editingFound.cat.id !== targetCat.id) { editingFound.cat.items.splice(editingFound.idx, 1); targetCat.items.push(editingFound.item); }
          editingItemId = null;
        } else {
          targetCat.items.push(Object.assign({ id: uid("it") }, payload));
        }
        draftIcon = "globe"; draftCustomSvg = "";
        saveConfig(config); renderGroups(); renderStudio();
      });
      if (editingFound) {
        const cb = el("button", { className: "rkoon-mgr-btn", text: "Cancelar", type: "button" }, actRow);
        cb.addEventListener("click", () => { editingItemId = null; draftIcon = "globe"; draftCustomSvg = ""; renderStudio(); });
      }

      const catSec = el("div", { className: "rkoon-mgr-section" }, body);
      el("div", { className: "rkoon-mgr-label", text: "Nova Categoria" }, catSec);
      const ncRow = el("div", { className: "rkoon-mgr-row" }, catSec);
      const ncIn = el("input", { className: "rkoon-mgr-input", placeholder: "Ex: Mensagens, Trabalho...", type: "text" }, ncRow);
      const ncBtn = el("button", { className: "rkoon-mgr-btn", text: "+ Criar", type: "button" }, ncRow);
      ncBtn.addEventListener("click", () => {
        const cn = (ncIn.value || "").trim(); if (!cn) return;
        config.categories.push({ id: uid("cat"), name: cn, items: [] });
        saveConfig(config); renderGroups(); renderStudio();
      });

      const listSec = el("div", { className: "rkoon-mgr-section" }, body);
      el("div", { className: "rkoon-mgr-label", text: "Categorias & Sites" }, listSec);
      config.categories.forEach((cat, ci) => {
        const card = el("div", { className: "rkoon-mgr-cat" }, listSec);
        const cHead = el("div", { className: "rkoon-mgr-cat-head" }, card);
        const cNameIn = el("input", { className: "rkoon-mgr-cat-name", value: cat.name, type: "text" }, cHead);
        cNameIn.addEventListener("change", () => { const nv = cNameIn.value.trim(); if (nv) { cat.name = nv; saveConfig(config); renderGroups(); } });
        const cBtns = el("div", { className: "rkoon-mgr-mini-btns" }, cHead);
        const upC = el("button", { className: "rkoon-mini-btn", text: "↑", type: "button" }, cBtns); upC.disabled = ci === 0;
        upC.addEventListener("click", () => { [config.categories[ci - 1], config.categories[ci]] = [cat, config.categories[ci - 1]]; saveConfig(config); renderGroups(); renderStudio(); });
        const dnC = el("button", { className: "rkoon-mini-btn", text: "↓", type: "button" }, cBtns); dnC.disabled = ci === config.categories.length - 1;
        dnC.addEventListener("click", () => { [config.categories[ci + 1], config.categories[ci]] = [cat, config.categories[ci + 1]]; saveConfig(config); renderGroups(); renderStudio(); });
        const delC = el("button", { className: "rkoon-mini-btn", text: "×", type: "button" }, cBtns);
        delC.addEventListener("click", () => {
          for (const it of cat.items) {
            const inst = panels.get(it.id);
            if (inst) {
              if (inst.el.parentNode) inst.el.parentNode.removeChild(inst.el);
              panels.delete(it.id);
            }
            savedGeometry.delete(it.id);
            const b = panelBrowsers.get(it.id);
            if (b && b.parentNode) b.parentNode.removeChild(b);
            panelBrowsers.delete(it.id);
          }
          config.categories.splice(ci, 1); saveConfig(config); savePanelStates(); renderGroups(); renderStudio();
        });

        cat.items.forEach((item, ii) => {
          const row = el("div", { className: "rkoon-mgr-item" }, card);
          const mi = el("span", { className: "rkoon-mgr-item-ico" }, row); mi.appendChild(makeIconForItem(item));
          el("span", { className: "rkoon-mgr-item-name", text: item.name, title: item.url }, row);
          const ed = el("button", { className: "rkoon-mini-btn", text: "✎", type: "button" }, row); ed.addEventListener("click", () => openEditItem(item));
          const mt = el("button", { className: "rkoon-mini-btn", text: item.mode === "tab" ? "Aba" : "Pnl", type: "button" }, row);
          mt.addEventListener("click", () => { item.mode = item.mode === "tab" ? "panel" : "tab"; saveConfig(config); renderStudio(); });
          const upI = el("button", { className: "rkoon-mini-btn", text: "↑", type: "button" }, row); upI.disabled = ii === 0;
          upI.addEventListener("click", () => { [cat.items[ii - 1], cat.items[ii]] = [item, cat.items[ii - 1]]; saveConfig(config); renderGroups(); renderStudio(); });
          const dnI = el("button", { className: "rkoon-mini-btn", text: "↓", type: "button" }, row); dnI.disabled = ii === cat.items.length - 1;
          dnI.addEventListener("click", () => { [cat.items[ii + 1], cat.items[ii]] = [item, cat.items[ii + 1]]; saveConfig(config); renderGroups(); renderStudio(); });
          const rmI = el("button", { className: "rkoon-mini-btn", text: "×", type: "button" }, row); rmI.addEventListener("click", () => removeItem(item.id));
        });
      });

      const fMgr = el("div", { className: "rkoon-mgr-footer" }, body);
      const rBtn = el("button", { className: "rkoon-mgr-btn", text: "Restaurar Padrão", type: "button" }, fMgr);
      rBtn.addEventListener("click", () => { config = JSON.parse(JSON.stringify(DEFAULT_CONFIG)); saveConfig(config); renderGroups(); renderStudio(); });
    }

    async function restorePanelStates() {
      if (isBurnerMode() || behavior.enabled === false) return;
      const list = await loadPanelStates();
      if (!Array.isArray(list) || list.length === 0) return;
      for (const st of list) {
        if (st && st.itemId) savedGeometry.set(st.itemId, st);
      }
      const toRestore = list
        .filter((st) => st && st.open === true && (st.pinMode === "edge" || st.pinMode === "float-pin"))
        .sort((a, b) => Number(a.z || 0) - Number(b.z || 0));
      for (const st of toRestore) {
        const found = findItem(st.itemId);
        let item = found ? found.item : null;
        if (!item && st.url) {
          item = {
            id: st.itemId,
            name: st.name || "Painel",
            url: st.url,
            icon: st.icon || "spotify",
            mode: st.mode || "panel",
          };
        }
        if (!item) continue;
        openInWebPanel(item, {
          pinMode: st.pinMode,
          x: st.x,
          y: st.y,
          w: st.w,
          h: st.h,
          edgeSide: st.edgeSide,
          z: st.z,
          forceOpen: true,
          skipSave: true,
        });
      }
      layoutEdgePanels();
    }

    renderGroups();
    applyBehavior();
    setTimeout(() => { restorePanelStates().catch(() => {}); }, 120);
    if (document.readyState !== "complete") {
      window.addEventListener("load", () => { layoutEdgePanels(); }, { once: true });
    }
    window.addEventListener("unload", () => {
      try { if (panels.size > 0) savePanelStates(); } catch (_) {}
    }, { once: true });

    // Public APIs
    window.rKoonDock = {
      getBehavior: () => Object.assign({}, behavior),
      setBehavior: (patch) => broadcastBehavior(patch),
      _applyLocalBehavior: (next) => { behavior = Object.assign({}, DEFAULT_BEHAVIOR, next); applyBehavior(); },
      toggleMode: cycleDockMode,
      openPanelUrl: (url, name, opts) => {
        const safeName = name || "Painel";
        const id = "ext_" + String(name || "panel").toLowerCase().replace(/\W+/g, "_");
        const existing = panels.get(id);
        const saved = savedGeometry.get(id);
        const openOpts = Object.assign({ forceOpen: true }, opts || {});
        if ((!existing || !existing.open) && (!saved || !saved.open)) {
          const area = getWorkAreaRect();
          const openCount = Array.from(panels.values()).filter((p) => p.open).length;
          const cascade = (openCount % 5) * 28;
          const w = Math.min(440, Math.max(260, (area.right - area.left) - 24));
          const h = Math.min(420, Math.max(220, (area.bottom - area.top) - 24));
          const x = behavior.side === "right"
            ? Math.max(area.left + 16, area.right - w - 160 - cascade)
            : Math.min(Math.max(area.left + 16, area.right - w - 16), area.left + 24 + cascade);
          const y = Math.min(Math.max(area.top + 12, area.bottom - h - 12), area.top + 16 + cascade);
          if (openOpts.w === undefined) openOpts.w = w;
          if (openOpts.h === undefined) openOpts.h = h;
          if (openOpts.x === undefined) openOpts.x = x;
          if (openOpts.y === undefined) openOpts.y = y;
          if (openOpts.pinMode === undefined) openOpts.pinMode = "loose";
        }
        return openInWebPanel({ id, name: safeName, url, icon: "spotify", mode: "panel" }, openOpts);
      },
      openStudio: (tab) => {
        if (!behavior.enabled) broadcastBehavior({ enabled: true, mode: "floating" });
        studioTab = tab || "dock";
        studioOpen = true;
        closeNotes();
        renderStudio();
        studio.removeAttribute("hidden");
        document.documentElement.setAttribute("rkoon-dock-open", "true");
        updateActiveButtonStates();
      },
      getPanels: () => buildPanelStatesArray(),
      setPinMode: (id, mode) => setPanelPinMode(id, mode),
      closePanel: (id) => closeWebPanel(id),
      closeAllPanels: () => closeAllPanels(),
      launchLabsSidebar,
      refresh: () => renderGroups(),
    };

    // Opera sidebarAction-inspired extensible module registry
    window.rKoonSidebar = {
      registerModule(mod) {
        if (!mod || !mod.id || !mod.url) return false;
        extModules.set(mod.id, {
          id: mod.id,
          name: mod.title || mod.name || mod.id,
          url: mod.url,
          icon: mod.icon || "globe",
          customSvg: mod.customSvg || "",
          monoSvg: mod.monoSvg !== false,
          mode: mod.mode || "panel",
        });
        renderGroups();
        return true;
      },
      unregisterModule(id) {
        extModules.delete(id);
        const inst = panels.get(id);
        if (inst) {
          if (inst.el.parentNode) inst.el.parentNode.removeChild(inst.el);
          panels.delete(id);
        }
        const b = panelBrowsers.get(id);
        if (b && b.parentNode) b.parentNode.removeChild(b);
        panelBrowsers.delete(id);
        renderGroups();
      },
      setPanel(id, url) {
        const found = findItem(id);
        if (!found) return;
        found.item.url = url;
        const b = panelBrowsers.get(id);
        if (b) {
          try { b.loadURI(Services.io.newURI(url), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); } catch (_) {}
        }
      },
      setBadgeText,
      setBadgeColor(id, color) { setBadgeText(id, (moduleBadges.get(id) || {}).text || "", color); },
      focusPanel(id) { const f = findItem(id); if (f) openInWebPanel(f.item, { forceOpen: true }); },
      closePanel: closeWebPanel,
      onFocus(fn) { if (typeof fn === "function") focusListeners.add(fn); },
      onBlur(fn) { if (typeof fn === "function") blurListeners.add(fn); },
      listModules: () => {
        const out = [];
        for (const c of config.categories) for (const i of c.items) out.push(Object.assign({ category: c.name }, i));
        for (const m of extModules.values()) out.push(Object.assign({ category: "Módulos" }, m));
        return out;
      },
    };
  }

  init();
})();
