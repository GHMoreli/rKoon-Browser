// rKoon Browser — QoL Suite: Workspaces (Alt+1..4), Auto-Sleep Tabs, Easy Files Drawer & Snapshot
(function () {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const PREF_SLEEP_MIN = "extensions.rkoon.autoSleepMinutes";
  const WORKSPACES = [
    { id: 1, name: "Principal" },
    { id: 2, name: "Trabalho" },
    { id: 3, name: "Estudos" },
    { id: 4, name: "Mídia" },
  ];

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

  function clearNode(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  function init() {
    if (document.getElementById("rkoon-easyfiles")) return;

    let currentWs = 1;
    const tabLastActive = new WeakMap();
    tabLastActive.set(gBrowser.selectedTab, Date.now());

    function switchWorkspace(wsId) {
      currentWs = wsId;
      let visibleFirst = null;
      for (const tab of gBrowser.tabs) {
        if (tab.pinned) continue;
        const tws = parseInt(tab.getAttribute("rkoon-ws") || "1", 10);
        if (tws === wsId) {
          gBrowser.showTab(tab);
          if (!visibleFirst) visibleFirst = tab;
        } else {
          gBrowser.hideTab(tab);
        }
      }
      if (!visibleFirst) {
        const nt = gBrowser.addTab("about:newtab", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
        nt.setAttribute("rkoon-ws", String(wsId));
        visibleFirst = nt;
      }
      if (gBrowser.selectedTab.hidden && visibleFirst) gBrowser.selectedTab = visibleFirst;
    }

    gBrowser.tabContainer.addEventListener("TabOpen", (ev) => {
      try {
        ev.target.setAttribute("rkoon-ws", String(currentWs));
        tabLastActive.set(ev.target, Date.now());
      } catch (_) {}
    });
    gBrowser.tabContainer.addEventListener("TabSelect", (ev) => {
      try { tabLastActive.set(ev.target, Date.now()); } catch (_) {}
    });

    // Auto-Sleep idle tabs (never sleeps selected, pinned, audio, or split view tabs)
    setInterval(() => {
      let mins = 20;
      try { mins = Services.prefs.getIntPref(PREF_SLEEP_MIN, 20); } catch (_) {}
      if (mins <= 0) return;
      const limit = Date.now() - mins * 60000;
      for (const tab of gBrowser.tabs) {
        if (tab.selected || tab.pinned || tab.soundplaying || tab.hasAttribute("rkoon-in-split")) continue;
        const last = tabLastActive.get(tab) || Date.now();
        if (last < limit && typeof gBrowser.discardBrowser === "function") {
          try { gBrowser.discardBrowser(tab); } catch (_) {}
        }
      }
    }, 60000);

    // Easy Files Drawer (Recent Downloads + Clipboard preview)
    const drawer = el("div", { id: "rkoon-easyfiles", hidden: "true" }, document.documentElement);

    async function renderEasyFiles() {
      clearNode(drawer);
      const head = el("div", { style: "display:flex;align-items:center;justify-content:space-between;" }, drawer);
      el("span", { style: "font-weight:700;font-size:13px;", text: "Easy Files — Downloads & Área de Transferência" }, head);
      const closeBtn = el("button", { className: "rkoon-mini-btn", type: "button", text: "×" }, head);
      closeBtn.addEventListener("click", () => drawer.setAttribute("hidden", "true"));

      // Clipboard preview
      try {
        const clip = Services.clipboard;
        const trans = Cc["@mozilla.org/widget/transferable;1"].createInstance(Ci.nsITransferable);
        trans.init(null);
        trans.addDataFlavor("text/plain");
        clip.getData(trans, clip.kGlobalClipboard);
        const data = {};
        trans.getTransferData("text/plain", data);
        if (data.value && data.value instanceof Ci.nsISupportsString && data.value.data.trim()) {
          const clipBox = el("div", { className: "rkef-item" }, drawer);
          el("span", { style: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:290px;", text: "Clipboard: " + data.value.data.trim().slice(0, 70) }, clipBox);
          const cp = el("button", { className: "rkoon-mini-btn", type: "button", text: "Usar" }, clipBox);
          cp.addEventListener("click", () => {
            try { navigator.clipboard.writeText(data.value.data); } catch (_) {}
          });
        }
      } catch (_) {}

      // Recent Downloads
      try {
        const mod = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
        const list = await mod.Downloads.getList(mod.Downloads.ALL);
        const all = await list.getAll();
        const recent = all.slice(-8).reverse();
        if (recent.length === 0) {
          el("div", { className: "rkoon-hint", text: "Nenhum download recente." }, drawer);
        }
        for (const dl of recent) {
          const targetPath = dl.target && dl.target.path ? dl.target.path : "";
          const name = targetPath.split(/[\\/]/).pop() || (dl.source ? dl.source.url : "Arquivo");
          const row = el("div", { className: "rkef-item" }, drawer);
          el("span", { style: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:290px;", text: name }, row);
          const btns = el("div", { style: "display:flex;gap:4px;" }, row);
          if (targetPath) {
            const bDir = el("button", { className: "rkoon-mini-btn", type: "button", title: "Mostrar na pasta", text: "📁" }, btns);
            bDir.addEventListener("click", () => {
              try {
                const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
                f.initWithPath(targetPath);
                if (f.exists()) f.reveal();
              } catch (_) {}
            });
            const bCopy = el("button", { className: "rkoon-mini-btn", type: "button", title: "Copiar caminho", text: "Copiar" }, btns);
            bCopy.addEventListener("click", () => {
              try {
                const helper = Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper);
                helper.copyString(targetPath);
              } catch (_) {}
            });
          }
        }
      } catch (e) {
        el("div", { className: "rkoon-hint", text: "Downloads indisponíveis: " + e }, drawer);
      }
    }

    function toggleEasyFiles() {
      if (!drawer.hasAttribute("hidden")) {
        drawer.setAttribute("hidden", "true");
        return;
      }
      renderEasyFiles();
      drawer.removeAttribute("hidden");
    }

    function takeSnapshot() {
      try {
        const cmd = document.getElementById("Tools:Screenshots") || document.getElementById("key_screenshot");
        if (cmd) { cmd.doCommand(); return; }
        const btn = document.getElementById("screenshot-button");
        if (btn) btn.click();
      } catch (_) {}
    }

    window.addEventListener("keydown", (ev) => {
      if (ev.altKey && !ev.ctrlKey && !ev.shiftKey && ["1", "2", "3", "4"].includes(ev.key)) {
        ev.preventDefault();
        switchWorkspace(parseInt(ev.key, 10));
      } else if (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === "e") {
        ev.preventDefault();
        toggleEasyFiles();
      } else if (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === "s") {
        ev.preventDefault();
        takeSnapshot();
      } else if (ev.key === "Escape" && !drawer.hasAttribute("hidden")) {
        drawer.setAttribute("hidden", "true");
      }
    }, true);

    window.rKoonQoL = {
      workspaces: WORKSPACES,
      getCurrentWorkspace: () => currentWs,
      switchWorkspace,
      toggleEasyFiles,
      takeSnapshot,
      getSleepMinutes: () => { try { return Services.prefs.getIntPref(PREF_SLEEP_MIN, 20); } catch (_) { return 20; } },
      setSleepMinutes: (m) => { try { Services.prefs.setIntPref(PREF_SLEEP_MIN, Math.max(0, parseInt(m, 10) || 0)); } catch (_) {} },
    };
  }

  init();
})();
