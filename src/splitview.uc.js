// rKoon Browser — Brave-Inspired Responsive Split View (2–4 live tabs, tab pickers, link context menu) (zero innerHTML)
(function () {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const SVG_NS = "http://www.w3.org/2000/svg";

  function el(tag, attrs, parent) {
    const n = document.createElementNS(HTML_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (k === "text") n.textContent = v;
        else if (k === "className") n.className = v;
        else if (v !== null && v !== undefined) n.setAttribute(k, String(v));
      }
    }
    if (parent) parent.appendChild(n);
    return n;
  }

  function svg(paths, size) {
    const s = document.createElementNS(SVG_NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("width", String(size || 15));
    s.setAttribute("height", String(size || 15));
    s.setAttribute("fill", "none");
    s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "1.9");
    s.setAttribute("stroke-linecap", "round");
    s.setAttribute("stroke-linejoin", "round");
    for (const d of paths) {
      const p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("d", d);
      s.appendChild(p);
    }
    return s;
  }

  function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function init() {
    const tabbox = document.getElementById("tabbrowser-tabbox");
    const tabpanels = document.getElementById("tabbrowser-tabpanels");
    if (!tabbox || !tabpanels || document.getElementById("rkoon-split-bar")) return;

    let splitTabs = []; // ordered array of <tab>
    let mode = "horizontal"; // "horizontal" | "vertical" | "grid"
    let ratio = 50;
    let suspended = false;
    let isNarrow = false;
    let splitFixTimer = null;

    // Floating monochrome Split Control Pill with tab pickers
    const bar = el("div", { id: "rkoon-split-bar", hidden: "true" });

    const selPane1 = el("select", { className: "rkoon-sb-select", title: "Escolher aba do Painel 1" }, bar);
    const selPane2 = el("select", { className: "rkoon-sb-select", title: "Escolher aba do Painel 2" }, bar);
    el("span", { className: "rkoon-sb-sep" }, bar);

    const btnHoriz = el("button", { className: "rkoon-sb-btn", title: "Lado a lado (Ctrl+Alt+S)", type: "button" }, bar);
    btnHoriz.appendChild(svg(["M3 4h18v16H3z", "M12 4v16"]));

    const btnVert = el("button", { className: "rkoon-sb-btn", title: "Empilhado (Ctrl+Alt+V)", type: "button" }, bar);
    btnVert.appendChild(svg(["M3 4h18v16H3z", "M3 12h18"]));

    const btnGrid = el("button", { className: "rkoon-sb-btn", title: "Grade 2×2 / 3+ Abas (Ctrl+Alt+G)", type: "button" }, bar);
    btnGrid.appendChild(svg(["M3 4h18v16H3z", "M12 4v16", "M3 12h18"]));

    el("span", { className: "rkoon-sb-sep" }, bar);

    const btnAdd = el("button", { className: "rkoon-sb-btn", title: "Adicionar aba à divisão (máx. 4)", type: "button", text: "+" }, bar);
    const btnSwap = el("button", { className: "rkoon-sb-btn", title: "Trocar lados", type: "button" }, bar);
    btnSwap.appendChild(svg(["M7 7h11l-3-3", "M17 17H6l3 3"]));

    const btnCloseActive = el("button", { className: "rkoon-sb-btn", title: "Fechar apenas painel ativo", type: "button" }, bar);
    btnCloseActive.appendChild(svg(["M4 5h6v14H4z", "M14 5h6v14h-6z", "M15 10l4 4", "M19 10l-4 4"]));

    const btnExit = el("button", { className: "rkoon-sb-btn rkoon-sb-close", title: "Desvincular abas (Ctrl+Alt+X)", type: "button" }, bar);
    btnExit.appendChild(svg(["M18 6L6 18", "M6 6l12 12"]));

    const resizer = el("div", { id: "rkoon-split-resizer", hidden: "true" });
    const divPill = el("div", { className: "rkoon-div-pill" }, resizer);
    const divSwap = el("button", { className: "rkoon-div-btn", type: "button", title: "Inverter lados", text: "⇄" }, divPill);
    const divExit = el("button", { className: "rkoon-div-btn", type: "button", title: "Sair do Split View (1 clique)", text: "×" }, divPill);
    divSwap.addEventListener("mousedown", (ev) => { ev.stopPropagation(); ev.preventDefault(); });
    divSwap.addEventListener("click", (ev) => { ev.stopPropagation(); swapPanes(); });
    divExit.addEventListener("mousedown", (ev) => { ev.stopPropagation(); ev.preventDefault(); });
    divExit.addEventListener("click", (ev) => { ev.stopPropagation(); exitSplit(); });

    // Viewport Drag-to-Split Overlay (Opera/Brave style!) anchored inside #tabbrowser-tabpanels
    const dropOverlay = el("div", { id: "rkoon-split-drop-overlay", hidden: "true" });
    const dropPreview = el("div", { id: "rkoon-split-drop-preview" }, dropOverlay);
    const dropLabel = el("span", { id: "rkoon-split-drop-label", text: "Soltar para dividir" }, dropPreview);

    tabbox.appendChild(bar);
    tabpanels.appendChild(resizer);
    tabpanels.appendChild(dropOverlay);

    function syncIndicators(active) {
      if (window.__rkoonDockSyncSplit) {
        try { window.__rkoonDockSyncSplit(active); } catch (_) {}
      }
      if (window.__rkoonNavSyncSplit) {
        try { window.__rkoonNavSyncSplit(active); } catch (_) {}
      }
    }

    function cleanupPanelClasses() {
      if (splitFixTimer) {
        clearTimeout(splitFixTimer);
        splitFixTimer = null;
      }
      try {
        if (gBrowser && gBrowser.tabpanels && typeof gBrowser.tabpanels.removeTabsFromSplitview === "function") {
          gBrowser.tabpanels.removeTabsFromSplitview(Array.from(gBrowser.tabs));
        }
      } catch (_) {}
      try {
        tabpanels.removeAttribute("splitview");
        document.documentElement.removeAttribute("splitview-selected-column");
        if (tabpanels.splitViewPanels && tabpanels.splitViewPanels.length) {
          tabpanels.splitViewPanels = [];
        }
        for (const s of tabpanels.querySelectorAll(".split-view-splitter")) {
          s.hidden = true;
          s.style.display = "none";
        }
      } catch (_) {}
      const selectedPanelId = gBrowser.selectedTab ? gBrowser.selectedTab.linkedPanel : null;
      for (const child of tabpanels.children) {
        if (child === resizer || child === dropOverlay) continue;
        if (child.classList.contains("split-view-splitter")) continue;
        const isSelectedPanel = !!selectedPanelId && child.id === selectedPanelId;
        if (isSelectedPanel) {
          child.classList.add("deck-selected");
          child.hidden = false;
          child.collapsed = false;
          child.removeAttribute("hidden");
          child.removeAttribute("collapsed");
        } else {
          child.classList.remove("deck-selected");
        }
        child.classList.remove("rkoon-split-pane");
        child.classList.remove("split-view-panel-active");
        child.classList.remove("split-view-panel");
        child.removeAttribute("rkoon-split-active");
        child.removeAttribute("rkoon-pane-idx");
        child.removeAttribute("column");
        child.removeAttribute("width");
        child.style.removeProperty("--rkoon-pane-order");
        child.style.removeProperty("grid-area");
        child.style.removeProperty("grid-row");
        child.style.removeProperty("grid-column");
        child.style.removeProperty("width");
        child.style.removeProperty("max-width");
        child.style.removeProperty("min-width");
        child.style.removeProperty("flex");
        child.style.removeProperty("inset");
        child.style.removeProperty("margin");
        child.style.removeProperty("position");
        const oldX = child.querySelector(".rkoon-pane-close-x");
        if (oldX) oldX.remove();
      }
      for (const tab of gBrowser.tabs) {
        try {
          const b = tab.linkedBrowser;
          if (b && b.preserveLayers && !splitTabs.includes(tab)) b.preserveLayers(false);
        } catch (_) {}
      }
    }

    function clearTabBadges() {
      for (const t of gBrowser.tabs) {
        t.removeAttribute("rkoon-in-split");
      }
    }

    function refreshPickers() {
      const openTabs = Array.from(gBrowser.tabs).filter((t) => !t.closing);
      const fillSelect = (sel, slotIdx) => {
        clearNode(sel);
        const curSlot = splitTabs[slotIdx];
        openTabs.forEach((t, idx) => {
          const opt = el("option", {
            value: String(idx),
            text: ((t.label || "Aba").trim()).slice(0, 22),
          }, sel);
          if (t === curSlot) opt.selected = true;
        });
      };
      fillSelect(selPane1, 0);
      fillSelect(selPane2, 1);
    }

    function assignSlot(slotIdx, tabIdx) {
      const openTabs = Array.from(gBrowser.tabs).filter((t) => !t.closing);
      const chosen = openTabs[tabIdx];
      if (!chosen) return;
      const existingIdx = splitTabs.indexOf(chosen);
      if (existingIdx !== -1 && existingIdx !== slotIdx) {
        // Swap positions cleanly instead of duplicating
        const prev = splitTabs[slotIdx];
        splitTabs[slotIdx] = chosen;
        splitTabs[existingIdx] = prev;
      } else {
        splitTabs[slotIdx] = chosen;
      }
      gBrowser.selectedTab = chosen;
      applyLayout();
    }

    selPane1.addEventListener("change", () => assignSlot(0, parseInt(selPane1.value, 10)));
    selPane2.addEventListener("change", () => assignSlot(1, parseInt(selPane2.value, 10)));

    function effectiveMode() {
      try {
        const w = tabpanels.getBoundingClientRect().width;
        if (w >= 900) isNarrow = false;
      } catch (_) {}
      if (mode === "horizontal" && isNarrow && splitTabs.length === 2) return "vertical";
      return mode;
    }

    function applyLayout() {
      splitTabs = splitTabs.filter((t) => t && t.parentNode && !t.closing);

      if (splitTabs.length < 2) {
        exitSplit(true);
        return;
      }

      clearTabBadges();
      splitTabs.forEach((t) => t.setAttribute("rkoon-in-split", "true"));

      const activeTab = gBrowser.selectedTab;
      if (!splitTabs.includes(activeTab)) {
        suspended = true;
        tabpanels.removeAttribute("rkoon-split");
        tabpanels.removeAttribute("rkoon-split-mode");
        tabpanels.removeAttribute("rkoon-split-count");
        tabpanels.removeAttribute("rkoon-split-responsive");
        cleanupPanelClasses();
        bar.setAttribute("hidden", "true");
        resizer.setAttribute("hidden", "true");
        tabbox.removeAttribute("rkoon-split-active");
        document.documentElement.removeAttribute("rkoon-split-active");
        syncIndicators(false);
        return;
      }

      suspended = false;
      cleanupPanelClasses();

      const effMode = effectiveMode();
      tabpanels.setAttribute("rkoon-split", "true");
      tabpanels.setAttribute("rkoon-split-mode", effMode);
      tabpanels.setAttribute("rkoon-split-count", String(splitTabs.length));
      if (mode === "horizontal" && effMode === "vertical") {
        tabpanels.setAttribute("rkoon-split-responsive", "stacked");
      } else {
        tabpanels.removeAttribute("rkoon-split-responsive");
      }
      tabpanels.style.setProperty("--rkoon-split-ratio", ratio + "%");
      tabpanels.style.setProperty("--rkoon-split-r1", ratio + "fr");
      tabpanels.style.setProperty("--rkoon-split-r2", (100 - ratio) + "fr");
      tabbox.setAttribute("rkoon-split-active", "true");
      document.documentElement.setAttribute("rkoon-split-active", "true");

      function applyPaneGridPos(panel, idx, effMode, count) {
        panel.setAttribute("rkoon-pane-idx", String(idx));
        panel.removeAttribute("column");
        panel.removeAttribute("width");
        panel.style.removeProperty("width");
        panel.style.removeProperty("max-width");
        panel.style.removeProperty("min-width");
        panel.style.removeProperty("flex");
        panel.style.removeProperty("inset");
        panel.style.removeProperty("grid-area");
        // Explicitly assign gridColumn & gridRow with !important to override Gecko xul.css grid-area: 1/1
        let colSpec = "1";
        let rowSpec = "1";
        if (effMode === "horizontal") {
          colSpec = String(idx + 1);
          rowSpec = "1";
        } else if (effMode === "vertical") {
          colSpec = "1";
          rowSpec = String(idx + 1);
        } else if (effMode === "grid") {
          if (count === 3) {
            if (idx === 0) { colSpec = "1"; rowSpec = "1 / span 2"; }
            else if (idx === 1) { colSpec = "2"; rowSpec = "1"; }
            else { colSpec = "2"; rowSpec = "2"; }
          } else {
            colSpec = String((idx % 2) + 1);
            rowSpec = String(Math.floor(idx / 2) + 1);
          }
        }
        panel.style.setProperty("grid-column", colSpec, "important");
        panel.style.setProperty("grid-row", rowSpec, "important");
      }

      splitTabs.forEach((tab, idx) => {
        const panel = tab.linkedPanel ? document.getElementById(tab.linkedPanel) : null;
        if (!panel) return;
        panel.classList.add("rkoon-split-pane");
        // Crucial: Firefox marks non-selected tabpanels with deck-selected/hidden/collapsed.
        // Force docShellIsActive + renderLayers on EVERY split pane so all 2-4 pages paint simultaneously!
        panel.hidden = false;
        panel.collapsed = false;
        panel.classList.add("deck-selected");
        panel.removeAttribute("hidden");
        panel.removeAttribute("collapsed");
        applyPaneGridPos(panel, idx, effMode, splitTabs.length);
        if (tab === activeTab) {
          panel.setAttribute("rkoon-split-active", "true");
        }
        const closeX = el("button", { className: "rkoon-pane-close-x", type: "button", title: "Fechar este painel", text: "×" }, panel);
        closeX.addEventListener("mousedown", (ev) => { ev.stopPropagation(); ev.preventDefault(); });
        closeX.addEventListener("click", (ev) => {
          ev.stopPropagation();
          splitTabs = splitTabs.filter((t) => t !== tab);
          applyLayout();
        });
        try {
          // Ensure lazy browser is actually inserted into the DOM & active (Gecko 164 native API!)
          if (typeof gBrowser._insertBrowser === "function") gBrowser._insertBrowser(tab);
          const b = tab.linkedBrowser;
          if (b) {
            // Un-suspend lazy tabs (SessionStore keeps restored background tabs unloaded until selected!)
            try {
              if (tab.hasAttribute("pending") && typeof SessionStore !== "undefined" && SessionStore.restoreTabContent) {
                SessionStore.restoreTabContent(tab);
                if (typeof gBrowser.warmupTab === 'function') gBrowser.warmupTab(tab);
              }
            } catch (_) {}
            b.docShellIsActive = true;
            if (typeof b.renderLayers === "boolean") b.renderLayers = true;
            if (b.preserveLayers) b.preserveLayers(true);
            if (gBrowser._getTabSwitcher) {
              const sw = gBrowser._getTabSwitcher();
              if (sw && typeof sw.requestTab === "function") sw.requestTab(tab);
            }
          }
        } catch (_) {}
      });

      // Notify Gecko 164 tabpanels about ALL active splitViewPanels so AsyncTabSwitcher keeps EVERY pane painted!
      try {
        const panelIds = splitTabs.map((t) => t.linkedPanel).filter(Boolean);
        if (typeof gBrowser.showSplitViewPanels === "function") {
          gBrowser.showSplitViewPanels(splitTabs);
        } else {
          gBrowser.tabpanels.splitViewPanels = panelIds;
        }
        // Re-assert grid placement & strip any Gecko-injected inline sizing immediately and after 80ms
        const reapplySplitLayout = () => {
          if (suspended || splitTabs.length < 2) return;
          const curEffMode = effectiveMode();
          splitTabs.forEach((t, idx) => {
            try {
              const p = t.linkedPanel ? document.getElementById(t.linkedPanel) : null;
              if (p) {
                applyPaneGridPos(p, idx, curEffMode, splitTabs.length);
              }
              if (t.linkedBrowser) {
                t.linkedBrowser.docShellIsActive = true;
                if (typeof t.linkedBrowser.renderLayers === "boolean") t.linkedBrowser.renderLayers = true;
              }
            } catch (_) {}
          });
          for (const s of tabpanels.querySelectorAll(".split-view-splitter")) {
            s.hidden = true;
            s.style.display = "none";
          }
        };
        reapplySplitLayout();
        splitFixTimer = setTimeout(reapplySplitLayout, 80);
      } catch (_) {}

      bar.removeAttribute("hidden");
      bar.classList.remove("rkoon-split-ui-idle");
      refreshPickers();
      btnHoriz.classList.toggle("active", mode === "horizontal");
      btnVert.classList.toggle("active", mode === "vertical");
      btnGrid.classList.toggle("active", mode === "grid");
      btnAdd.disabled = splitTabs.length >= 4;

      if (splitTabs.length === 2 && (effMode === "horizontal" || effMode === "vertical")) {
        resizer.removeAttribute("hidden");
        resizer.setAttribute("data-mode", effMode);
        if (effMode === "horizontal") {
          resizer.style.left = `calc(${ratio}% - 3px)`;
          resizer.style.top = "4px";
          resizer.style.bottom = "4px";
          resizer.style.right = "auto";
          resizer.style.width = "6px";
          resizer.style.height = "auto";
        } else {
          resizer.style.top = `calc(${ratio}% - 3px)`;
          resizer.style.left = "4px";
          resizer.style.right = "4px";
          resizer.style.bottom = "auto";
          resizer.style.height = "6px";
          resizer.style.width = "auto";
        }
      } else {
        resizer.setAttribute("hidden", "true");
      }

      syncIndicators(true);
    }

    // Responsive auto-stacking for smaller window widths (< 900px)
    try {
      const ro = new ResizeObserver((entries) => {
        const w = entries[0] && entries[0].contentRect ? entries[0].contentRect.width : 1200;
        const nextNarrow = w > 0 && w < 900;
        if (nextNarrow !== isNarrow) {
          isNarrow = nextNarrow;
          if (splitTabs.length >= 2 && !suspended) applyLayout();
        }
      });
      ro.observe(tabpanels);
    } catch (_) {}

    function ensurePartnerTab() {
      const cur = gBrowser.selectedTab;
      const all = Array.from(gBrowser.tabs).filter((t) => !t.closing && !splitTabs.includes(t) && t !== cur);
      if (all.length > 0) {
        const curIdx = Array.from(gBrowser.tabs).indexOf(cur);
        const right = all.find((t) => Array.from(gBrowser.tabs).indexOf(t) > curIdx);
        return right || all[all.length - 1];
      }
      try {
        return gBrowser.addTrustedTab("about:newtab", { inBackground: true });
      } catch (_) {
        return gBrowser.addTab("about:newtab", {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
          inBackground: true,
        });
      }
    }

    function openLinkInSplit(url) {
      if (!url) return;
      const cur = gBrowser.selectedTab;
      const newTab = gBrowser.addTab(url, {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        inBackground: true,
      });
      splitTabs = [cur, newTab];
      mode = "horizontal";
      applyLayout();
    }

    function startSplit(targetMode, partnerTab) {
      const cur = gBrowser.selectedTab;
      if (targetMode) mode = targetMode;
      if (splitTabs.length < 2) {
        const second = partnerTab && partnerTab !== cur ? partnerTab : ensurePartnerTab();
        splitTabs = [cur, second];
      } else if (partnerTab && !splitTabs.includes(partnerTab) && splitTabs.length < 4) {
        splitTabs.push(partnerTab);
      }
      if (splitTabs.length >= 3 && targetMode === "grid") mode = "grid";
      applyLayout();
    }

    function addPane() {
      if (splitTabs.length >= 4) return;
      if (splitTabs.length < 2) {
        startSplit("horizontal");
        return;
      }
      const next = ensurePartnerTab();
      if (next && !splitTabs.includes(next)) {
        splitTabs.push(next);
        if (splitTabs.length >= 3) mode = "grid";
        applyLayout();
      }
    }

    function toggleSplit(targetMode) {
      if (splitTabs.length >= 2 && !suspended && (!targetMode || mode === targetMode)) {
        exitSplit(true);
      } else {
        startSplit(targetMode || "horizontal");
      }
    }

    function swapPanes() {
      if (splitTabs.length < 2) return;
      splitTabs.reverse();
      applyLayout();
    }

    function closeActivePane() {
      if (splitTabs.length < 2) return;
      const active = gBrowser.selectedTab;
      const remaining = splitTabs.filter((t) => t !== active);
      splitTabs = remaining;
      try { gBrowser.removeTab(active); } catch (_) {}
      if (remaining.length >= 1) gBrowser.selectedTab = remaining[0];
      setTimeout(applyLayout, 20);
    }

    function exitSplit(clear) {
      if (clear) splitTabs = [];
      suspended = false;
      tabpanels.removeAttribute("rkoon-split");
      tabpanels.removeAttribute("rkoon-split-mode");
      tabpanels.removeAttribute("rkoon-split-count");
      tabpanels.removeAttribute("rkoon-split-responsive");
      tabpanels.style.removeProperty("--rkoon-split-ratio");
      tabpanels.style.removeProperty("--rkoon-split-r1");
      tabpanels.style.removeProperty("--rkoon-split-r2");
      tabbox.removeAttribute("rkoon-split-active");
      document.documentElement.removeAttribute("rkoon-split-active");
      cleanupPanelClasses();
      clearTabBadges();
      bar.setAttribute("hidden", "true");
      resizer.setAttribute("hidden", "true");
      syncIndicators(false);
    }

    btnHoriz.addEventListener("click", () => { mode = "horizontal"; applyLayout(); });
    btnVert.addEventListener("click", () => { mode = "vertical"; applyLayout(); });
    btnGrid.addEventListener("click", () => {
      if (splitTabs.length < 3) addPane();
      mode = "grid";
      applyLayout();
    });
    btnAdd.addEventListener("click", () => addPane());
    btnSwap.addEventListener("click", () => swapPanes());
    btnCloseActive.addEventListener("click", () => closeActivePane());
    btnExit.addEventListener("click", () => exitSplit(true));

    // Drag-to-resize handler
    let dragging = false;
    resizer.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      dragging = true;
      document.documentElement.setAttribute("rkoon-split-dragging", "true");
    });

    window.addEventListener("mousemove", (ev) => {
      if (!dragging) return;
      const rect = tabpanels.getBoundingClientRect();
      const effMode = effectiveMode();
      if (effMode === "horizontal" && rect.width > 0) {
        ratio = Math.max(20, Math.min(80, Math.round(((ev.clientX - rect.left) / rect.width) * 100)));
        tabpanels.style.setProperty("--rkoon-split-ratio", ratio + "%");
        tabpanels.style.setProperty("--rkoon-split-r1", ratio + "fr");
        tabpanels.style.setProperty("--rkoon-split-r2", (100 - ratio) + "fr");
        resizer.style.left = `calc(${ratio}% - 3px)`;
      } else if (effMode === "vertical" && rect.height > 0) {
        ratio = Math.max(20, Math.min(80, Math.round(((ev.clientY - rect.top) / rect.height) * 100)));
        tabpanels.style.setProperty("--rkoon-split-ratio", ratio + "%");
        tabpanels.style.setProperty("--rkoon-split-r1", ratio + "fr");
        tabpanels.style.setProperty("--rkoon-split-r2", (100 - ratio) + "fr");
        resizer.style.top = `calc(${ratio}% - 3px)`;
      }
    });

    window.addEventListener("mouseup", () => {
      if (!dragging) return;
      dragging = false;
      document.documentElement.removeAttribute("rkoon-split-dragging");
    });

    tabpanels.addEventListener("mousedown", (ev) => {
      if (splitTabs.length < 2 || suspended) return;
      const pane = ev.target.closest ? ev.target.closest(".rkoon-split-pane") : null;
      if (!pane) return;
      const tab = splitTabs.find((t) => t.linkedPanel === pane.id);
      if (tab && gBrowser.selectedTab !== tab) gBrowser.selectedTab = tab;
    }, true);

    gBrowser.tabContainer.addEventListener("TabSelect", () => {
      if (splitTabs.length >= 2) applyLayout();
    });
    gBrowser.tabContainer.addEventListener("TabClose", (ev) => {
      if (splitTabs.includes(ev.target)) {
        splitTabs = splitTabs.filter((t) => t !== ev.target);
        setTimeout(applyLayout, 20);
      }
    });

    // Tab Context Menu items
    const tabMenu = document.getElementById("tabContextMenu");
    if (tabMenu && !document.getElementById("rkoon-ctx-split")) {
      tabMenu.appendChild(document.createXULElement("menuseparator"));

      const miOpen = document.createXULElement("menuitem");
      miOpen.id = "rkoon-ctx-split";
      miOpen.setAttribute("label", "Abrir em Split View (rKoon)");
      miOpen.addEventListener("command", () => {
        const ctxTab = TabContextMenu && TabContextMenu.contextTab ? TabContextMenu.contextTab : null;
        if (!ctxTab) return;
        if (splitTabs.length >= 2 && !splitTabs.includes(ctxTab) && splitTabs.length < 4) {
          splitTabs.push(ctxTab);
          if (splitTabs.length >= 3) mode = "grid";
          gBrowser.selectedTab = ctxTab;
          applyLayout();
        } else {
          startSplit("horizontal", ctxTab);
        }
      });
      tabMenu.appendChild(miOpen);

      const miSwap = document.createXULElement("menuitem");
      miSwap.id = "rkoon-ctx-split-swap";
      miSwap.setAttribute("label", "Trocar lados do Split View");
      miSwap.addEventListener("command", () => swapPanes());
      tabMenu.appendChild(miSwap);

      const miExit = document.createXULElement("menuitem");
      miExit.id = "rkoon-ctx-split-exit";
      miExit.setAttribute("label", "Desvincular abas do Split View");
      miExit.addEventListener("command", () => exitSplit(true));
      tabMenu.appendChild(miExit);

      tabMenu.addEventListener("popupshowing", () => {
        const active = splitTabs.length >= 2;
        miSwap.hidden = !active;
        miExit.hidden = !active;
      });
    }

    // Webpage Link Context Menu ("Abrir link em Split View")
    const contentMenu = document.getElementById("contentAreaContextMenu");
    if (contentMenu && !document.getElementById("rkoon-ctx-link-split")) {
      const miLink = document.createXULElement("menuitem");
      miLink.id = "rkoon-ctx-link-split";
      miLink.setAttribute("label", "Abrir link em Split View (rKoon)");
      miLink.addEventListener("command", () => {
        try {
          const url = typeof gContextMenu !== "undefined" && gContextMenu && gContextMenu.linkURL ? gContextMenu.linkURL : "";
          if (url) openLinkInSplit(url);
        } catch (_) {}
      });
      contentMenu.addEventListener("popupshowing", () => {
        try {
          miLink.hidden = !(typeof gContextMenu !== "undefined" && gContextMenu && gContextMenu.onLink && gContextMenu.linkURL);
        } catch (_) {
          miLink.hidden = true;
        }
      });
      const openLinkRef = document.getElementById("context-openlinkintab");
      if (openLinkRef && openLinkRef.nextSibling) contentMenu.insertBefore(miLink, openLinkRef.nextSibling);
      else contentMenu.appendChild(miLink);
    }

    // Keyboard shortcuts
    window.addEventListener("keydown", (ev) => {
      if (!ev.ctrlKey || !ev.altKey || ev.shiftKey) return;
      const k = (ev.key || "").toLowerCase();
      if (k === "s") { ev.preventDefault(); toggleSplit("horizontal"); }
      else if (k === "v") { ev.preventDefault(); toggleSplit("vertical"); }
      else if (k === "g") { ev.preventDefault(); addPane(); }
      else if (k === "x" && splitTabs.length >= 2) { ev.preventDefault(); exitSplit(true); }
    }, true);

    // 1. Popover Menu from Topbar Split Button (#rkoon-split-menu)
    const splitMenu = el("div", { id: "rkoon-split-menu", hidden: "true" }, document.documentElement);
    let menuAnchor = null;

    function closeSplitMenu() {
      splitMenu.setAttribute("hidden", "true");
    }

    function applyMultiCount(count, targetMode) {
      const openTabs = Array.from(gBrowser.tabs).filter((t) => !t.closing);
      const cur = gBrowser.selectedTab;
      const ordered = [cur, ...openTabs.filter((t) => t !== cur)];
      while (ordered.length < count && ordered.length < 4) {
        try {
          const nt = gBrowser.addTrustedTab("about:newtab", { inBackground: true });
          ordered.push(nt);
        } catch (_) {
          const nt = gBrowser.addTab("about:newtab", {
            triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
            inBackground: true,
          });
          ordered.push(nt);
        }
      }
      splitTabs = ordered.slice(0, Math.min(4, count));
      mode = count >= 3 ? "grid" : (targetMode || "horizontal");
      ratio = 50;
      applyLayout();
      closeSplitMenu();
    }

    function renderSplitMenu() {
      clearNode(splitMenu);
      const head = el("div", { style: "display:flex;align-items:center;justify-content:space-between;gap:8px;" }, splitMenu);
      el("span", { style: "font-weight:700;font-size:13px;", text: "Split View (até 4 páginas)" }, head);
      const cls = el("button", { className: "rkoon-mini-btn", type: "button", text: "×" }, head);
      cls.addEventListener("click", closeSplitMenu);

      el("div", { style: "font-size:11px;color:var(--rk-text-muted);", text: "Dica: arraste uma aba sobre o centro de outra aba para dividir." }, splitMenu);

      const grid = el("div", { className: "rksp-layout-grid" }, splitMenu);
      const layouts = [
        { label: "2 Lateral (50/50)", ico: ["M3 4h18v16H3z", "M12 4v16"], fn: () => applyMultiCount(2, "horizontal") },
        { label: "2 Cima / Baixo", ico: ["M3 4h18v16H3z", "M3 12h18"], fn: () => applyMultiCount(2, "vertical") },
        { label: "3 Páginas (1+2)", ico: ["M3 4h18v16H3z", "M12 4v16", "M12 12h9"], fn: () => applyMultiCount(3, "grid") },
        { label: "4 Páginas (2×2)", ico: ["M3 4h18v16H3z", "M12 4v16", "M3 12h18"], fn: () => applyMultiCount(4, "grid") },
      ];
      for (const l of layouts) {
        const b = el("button", { className: "rksp-layout-btn", type: "button" }, grid);
        b.appendChild(svg(l.ico, 18));
        el("span", { text: l.label }, b);
        b.addEventListener("click", l.fn);
      }

      if (splitTabs.length >= 2) {
        const actRow = el("div", { style: "display:flex;gap:6px;flex-wrap:wrap;padding-top:4px;" }, splitMenu);
        const sw = el("button", { className: "rkoon-mgr-btn", type: "button", text: "Inverter Lados" }, actRow);
        sw.addEventListener("click", () => { swapPanes(); renderSplitMenu(); });
        const ex = el("button", { className: "rkoon-mgr-btn rkoon-mgr-btn-primary", type: "button", text: "Sair do Split View" }, actRow);
        ex.addEventListener("click", () => { exitSplit(true); closeSplitMenu(); });
      }
    }

    function toggleMenu(anchorEl) {
      menuAnchor = anchorEl || menuAnchor;
      if (!splitMenu.hasAttribute("hidden")) {
        closeSplitMenu();
        return;
      }
      renderSplitMenu();
      if (menuAnchor && menuAnchor.getBoundingClientRect) {
        const r = menuAnchor.getBoundingClientRect();
        splitMenu.style.top = Math.round(r.bottom + 6) + "px";
        splitMenu.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + "px";
        splitMenu.style.left = "auto";
      }
      splitMenu.removeAttribute("hidden");
    }

    // 2. Drag-Tab-Onto-Tab Drop Chooser (#rkoon-split-drop-chooser)
    const dropChooser = el("div", { id: "rkoon-split-drop-chooser", hidden: "true" }, document.documentElement);
    let draggedTab = null;
    let hoverTargetTab = null;

    function clearDropHighlight() {
      if (hoverTargetTab) {
        hoverTargetTab.removeAttribute("rkoon-drop-target");
        hoverTargetTab = null;
      }
    }

    function closeDropChooser() {
      dropChooser.setAttribute("hidden", "true");
    }

    function showDropChooser(srcTab, dstTab) {
      clearNode(dropChooser);
      const head = el("div", { style: "display:flex;align-items:center;justify-content:space-between;gap:8px;" }, dropChooser);
      el("span", { style: "font-weight:700;font-size:12px;", text: "Como deseja dividir?" }, head);
      const cx = el("button", { className: "rkoon-mini-btn", type: "button", text: "×" }, head);
      cx.addEventListener("click", closeDropChooser);

      const mkOpt = (labelTxt, icoPaths, onPick) => {
        const btn = el("button", { className: "rksp-drop-opt", type: "button" }, dropChooser);
        btn.appendChild(svg(icoPaths, 16));
        el("span", { text: labelTxt }, btn);
        btn.addEventListener("click", () => {
          closeDropChooser();
          onPick();
        });
      };

      mkOpt("Meio a meio lateral (Esquerda | Direita)", ["M3 4h18v16H3z", "M12 4v16"], () => {
        splitTabs = [dstTab, srcTab];
        mode = "horizontal";
        ratio = 50;
        gBrowser.selectedTab = dstTab;
        applyLayout();
      });
      mkOpt("Meio a meio cima / baixo (Topo | Base)", ["M3 4h18v16H3z", "M3 12h18"], () => {
        splitTabs = [dstTab, srcTab];
        mode = "vertical";
        ratio = 50;
        gBrowser.selectedTab = dstTab;
        applyLayout();
      });
      if (splitTabs.length >= 2 && splitTabs.length < 4 && !splitTabs.includes(srcTab)) {
        mkOpt(`Adicionar como ${splitTabs.length + 1}ª página (Grade)`, ["M3 4h18v16H3z", "M12 4v16", "M3 12h18"], () => {
          splitTabs.push(srcTab);
          mode = "grid";
          gBrowser.selectedTab = srcTab;
          applyLayout();
        });
      } else if (splitTabs.length < 2) {
        const others = Array.from(gBrowser.tabs).filter((t) => !t.closing && t !== dstTab && t !== srcTab);
        if (others.length >= 1) {
          mkOpt("3 Páginas (Grade 1+2)", ["M3 4h18v16H3z", "M12 4v16", "M12 12h9"], () => {
            splitTabs = [dstTab, srcTab, others[0]];
            mode = "grid";
            gBrowser.selectedTab = dstTab;
            applyLayout();
          });
        }
        if (others.length >= 2) {
          mkOpt("4 Páginas (Grade 2×2)", ["M3 4h18v16H3z", "M12 4v16", "M3 12h18"], () => {
            splitTabs = [dstTab, srcTab, others[0], others[1]];
            mode = "grid";
            gBrowser.selectedTab = dstTab;
            applyLayout();
          });
        }
      }

      const r = dstTab.getBoundingClientRect();
      dropChooser.style.left = Math.max(10, Math.min(window.innerWidth - 290, Math.round(r.left))) + "px";
      dropChooser.style.top = Math.round(r.bottom + 6) + "px";
      dropChooser.removeAttribute("hidden");
    }

    const tabContainer = gBrowser.tabContainer;
    let currentDropZone = null; // "left" | "right" | "top" | "bottom" | "add"
    let droppedInOverlay = false;
    let currentActiveTab = gBrowser.selectedTab;
    let lastSelectedTab = null;
    let dragPartnerTab = null;

    tabContainer.addEventListener("TabSelect", () => {
      const next = gBrowser.selectedTab;
      if (next && next !== currentActiveTab) {
        lastSelectedTab = currentActiveTab;
        currentActiveTab = next;
      }
    }, true);

    function findPartnerExcluding(tab) {
      if (lastSelectedTab && lastSelectedTab !== tab && !lastSelectedTab.closing) return lastSelectedTab;
      if (currentActiveTab && currentActiveTab !== tab && !currentActiveTab.closing) return currentActiveTab;
      const others = Array.from(gBrowser.tabs).filter((t) => !t.closing && t !== tab);
      if (others.length > 0) return others[0];
      return null;
    }

    function updateDropPreview(zone) {
      currentDropZone = zone;
      dropPreview.setAttribute("data-zone", zone || "");
      if (zone === "left") {
        dropPreview.style.cssText = "left:6px;top:6px;bottom:6px;right:50%;";
        dropLabel.textContent = "Dividir à Esquerda (50/50)";
      } else if (zone === "right") {
        dropPreview.style.cssText = "left:50%;top:6px;bottom:6px;right:6px;";
        dropLabel.textContent = "Dividir à Direita (50/50)";
      } else if (zone === "top") {
        dropPreview.style.cssText = "left:6px;right:6px;top:6px;bottom:50%;";
        dropLabel.textContent = "Dividir no Topo (50/50)";
      } else if (zone === "bottom") {
        dropPreview.style.cssText = "left:6px;right:6px;top:50%;bottom:6px;";
        dropLabel.textContent = "Dividir na Base (50/50)";
      } else if (zone === "add") {
        dropPreview.style.cssText = "left:12%;right:12%;top:12%;bottom:12%;";
        dropLabel.textContent = `Adicionar como ${splitTabs.length + 1}ª página (Grade${splitTabs.length + 1 === 4 ? " 2×2" : ""})`;
      } else {
        dropPreview.style.cssText = "display:none;";
      }
    }

    function hideDropOverlay() {
      dropOverlay.setAttribute("hidden", "true");
      dropOverlay.classList.remove("active");
      currentDropZone = null;
    }

    tabContainer.addEventListener("dragstart", (ev) => {
      const tab = ev.target && ev.target.closest ? ev.target.closest(".tabbrowser-tab") : null;
      if (tab) {
        draggedTab = tab;
        dragPartnerTab = findPartnerExcluding(tab);
        droppedInOverlay = false;
        dropOverlay.removeAttribute("hidden");
        dropOverlay.classList.remove("active");
      }
    }, true);

    dropOverlay.addEventListener("dragover", (ev) => {
      if (!draggedTab) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move";
      dropOverlay.classList.add("active");
      if (splitTabs.length >= 2 && splitTabs.length < 4 && !splitTabs.includes(draggedTab)) {
        updateDropPreview("add");
        return;
      }
      const r = dropOverlay.getBoundingClientRect();
      const relX = r.width > 0 ? (ev.clientX - r.left) / r.width : 0.5;
      const relY = r.height > 0 ? (ev.clientY - r.top) / r.height : 0.5;
      if (relX < 0.35) updateDropPreview("left");
      else if (relX > 0.65) updateDropPreview("right");
      else if (relY < 0.5) updateDropPreview("top");
      else updateDropPreview("bottom");
    }, true);

    dropOverlay.addEventListener("dragleave", (ev) => {
      if (ev.target === dropOverlay) {
        dropOverlay.classList.remove("active");
        currentDropZone = null;
      }
    });

    dropOverlay.addEventListener("drop", (ev) => {
      if (!draggedTab || !currentDropZone) {
        hideDropOverlay();
        return;
      }
      ev.preventDefault();
      ev.stopImmediatePropagation();
      droppedInOverlay = true;
      const src = draggedTab;
      const partner = (dragPartnerTab && dragPartnerTab !== src && !dragPartnerTab.closing)
        ? dragPartnerTab
        : findPartnerExcluding(src);
      const zone = currentDropZone;
      hideDropOverlay();
      draggedTab = null;
      dragPartnerTab = null;

      if (zone === "add") {
        if (!splitTabs.includes(src) && splitTabs.length < 4) {
          splitTabs.push(src);
          mode = "grid";
          gBrowser.selectedTab = src;
          applyLayout();
        }
        return;
      }
      if (!partner || src === partner) return;
      if (zone === "left") { splitTabs = [src, partner]; mode = "horizontal"; }
      else if (zone === "right") { splitTabs = [partner, src]; mode = "horizontal"; }
      else if (zone === "top") { splitTabs = [src, partner]; mode = "vertical"; }
      else if (zone === "bottom") { splitTabs = [partner, src]; mode = "vertical"; }
      ratio = 50;
      gBrowser.selectedTab = src;
      applyLayout();
    }, true);

    tabContainer.addEventListener("dragover", (ev) => {
      if (!draggedTab) return;
      const targetTab = ev.target && ev.target.closest ? ev.target.closest(".tabbrowser-tab") : null;
      if (!targetTab || targetTab === draggedTab) {
        clearDropHighlight();
        return;
      }
      const rect = targetTab.getBoundingClientRect();
      const relX = rect.width > 0 ? (ev.clientX - rect.left) / rect.width : 0.5;
      // Only activate Split Drop Zone in center 15%..85% so normal tab reordering still works on edges!
      if (relX >= 0.15 && relX <= 0.85) {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = "link";
        if (hoverTargetTab !== targetTab) {
          clearDropHighlight();
          hoverTargetTab = targetTab;
          targetTab.setAttribute("rkoon-drop-target", "true");
        }
      } else {
        clearDropHighlight();
      }
    }, true);

    tabContainer.addEventListener("drop", (ev) => {
      if (!draggedTab || !hoverTargetTab) {
        clearDropHighlight();
        hideDropOverlay();
        draggedTab = null;
        return;
      }
      const src = draggedTab;
      const dst = hoverTargetTab;
      ev.preventDefault();
      ev.stopPropagation();
      droppedInOverlay = true;
      clearDropHighlight();
      hideDropOverlay();
      draggedTab = null;
      if (src !== dst) {
        setTimeout(() => showDropChooser(src, dst), 10);
      }
    }, true);

    const onDragEndCapture = (ev) => {
      clearDropHighlight();
      hideDropOverlay();
      if (droppedInOverlay) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      }
      droppedInOverlay = false;
      draggedTab = null;
      dragPartnerTab = null;
    };
    tabContainer.addEventListener("dragend", onDragEndCapture, true);
    window.addEventListener("dragend", onDragEndCapture, true);

    document.addEventListener("mousedown", (ev) => {
      const t = ev.target;
      if (!t || t.isConnected === false) return;
      if (!splitMenu.hasAttribute("hidden") && !splitMenu.contains(t) && (!menuAnchor || !menuAnchor.contains(t))) {
        closeSplitMenu();
      }
      if (!dropChooser.hasAttribute("hidden") && !dropChooser.contains(t)) {
        closeDropChooser();
      }
    }, true);

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        closeSplitMenu();
        closeDropChooser();
      }
    }, true);

    window.rKoonSplit = {
      toggle: toggleSplit,
      toggleMenu,
      start: startSplit,
      openLink: openLinkInSplit,
      add: addPane,
      swap: swapPanes,
      closeActive: closeActivePane,
      exit: () => exitSplit(true),
      isActive: () => splitTabs.length >= 2 && !suspended,
      getTabs: () => splitTabs.slice(),
      applyMultiCount,
    };
  }

  init();
})();

