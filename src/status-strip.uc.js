// rKoon & DarKoon Browser — Persistent Discreet Out-of-Page Status Strip (#browser-bottombox, zero innerHTML)
(function () {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const NS_PER_MS = 1000000;

  function ensureStylesheetFallback(bottomBox, strip) {
    try {
      const bcs = bottomBox ? window.getComputedStyle(bottomBox) : null;
      const scs = strip ? window.getComputedStyle(strip) : null;
      if (bcs && bcs.order === "9999" && scs && scs.minHeight === "24px") return;
      const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
      const uri = Services.io.newURI("resource://rkoon/status-strip.css");
      if (!sss.sheetRegistered(uri, sss.USER_SHEET)) {
        sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
      }
    } catch (_) {}
  }

  function ensureBottomBox() {
    let bottomBox = document.getElementById("browser-bottombox");
    if (bottomBox) return bottomBox;

    const browserEl = document.getElementById("browser");
    const mainCol = (browserEl && browserEl.parentNode) || document.documentElement;
    bottomBox = typeof document.createXULElement === "function"
      ? document.createXULElement("vbox")
      : document.createElementNS(HTML_NS, "div");
    bottomBox.id = "browser-bottombox";

    if (browserEl && browserEl.parentNode === mainCol) {
      if (browserEl.nextSibling) {
        mainCol.insertBefore(bottomBox, browserEl.nextSibling);
      } else {
        mainCol.appendChild(bottomBox);
      }
    } else {
      mainCol.appendChild(bottomBox);
    }
    return bottomBox;
  }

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

  function openPreferencesRkoon() {
    try {
      if (typeof openPreferences === "function") {
        openPreferences("paneRkoon");
        return;
      }
    } catch (_) {}
    try {
      const principal = Services.scriptSecurityManager.getSystemPrincipal();
      const tab = gBrowser.addTab("about:preferences#rkoon", { triggeringPrincipal: principal, relatedToCurrent: true });
      gBrowser.selectedTab = tab;
    } catch (_) {}
  }

  function clickToolbarButton(id) {
    const btn = document.getElementById(id);
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  }

  function detectBurnerMode() {
    try {
      if (window.rKoonVault) {
        if (typeof window.rKoonVault.isBurner === "function") return !!window.rKoonVault.isBurner();
        if (typeof window.rKoonVault.isBurner === "boolean") return window.rKoonVault.isBurner;
        if (window.rKoonVault.mode) return window.rKoonVault.mode === "burner";
      }
      const attr = document.documentElement.getAttribute("rkoon-vault");
      if (attr) return attr === "burner";
      const pref = Services.prefs.getStringPref("extensions.rkoon.vaultMode", "");
      if (pref) return pref === "burner";
      const profPath = Services.dirsvc.get("ProfD", Ci.nsIFile).path.toLowerCase();
      if (profPath.includes("burner-live-") || profPath.includes("burner-template")) return true;
    } catch (_) {}
    return false;
  }

  function init() {
    if (document.getElementById("rkoon-status-strip")) return;

    const host = ensureBottomBox();
    if (!host) return;
    host.hidden = false;
    host.removeAttribute("hidden");
    host.removeAttribute("collapsed");

    const initBurner = detectBurnerMode();

    const strip = el("div", { id: "rkoon-status-strip", role: "status" }, host);
    ensureStylesheetFallback(host, strip);

    const leftGroup = el("div", { className: "rkoon-ss-group" }, strip);
    const centerGroup = el("div", { className: "rkoon-ss-group" }, strip);
    const rightGroup = el("div", { className: "rkoon-ss-group" }, strip);

    const vaultBadge = el("button", {
      id: "rkoon-ss-vault",
      className: "rkoon-ss-vault",
      type: "button",
      title: initBurner ? "Active vault (click to open rKoon settings)" : "Cofre ativo (clique para abrir configurações rKoon)",
    }, leftGroup);
    vaultBadge.addEventListener("click", openPreferencesRkoon);

    const ipLabel = el("span", {
      id: "rkoon-ss-ip",
      className: "rkoon-ss-ip",
      title: initBurner ? "Tor status & connected IP (click to open Tor/VPN panel)" : "Estado Tor & IP conectado (clique para abrir painel Tor/VPN)",
      text: initBurner ? "Tor: Connecting..." : "Tor: Conectando...",
    }, leftGroup);
    ipLabel.addEventListener("click", () => clickToolbarButton("rkoon-tor-btn"));

    const pillTor = el("button", { id: "rkoon-ss-tor", className: "rkoon-ss-pill", type: "button", text: "TOR" }, centerGroup);
    pillTor.title = initBurner ? "Toggle internal Tor routing" : "Alternar roteamento Tor interno";
    pillTor.addEventListener("click", () => {
      if (window.rKoonTor) {
        const st = window.rKoonTor.getState();
        if (st.sessionActive) window.rKoonTor.deactivateTorSession();
        else window.rKoonTor.activateTorSession("status-strip");
      } else {
        clickToolbarButton("rkoon-tor-btn");
      }
      refresh();
    });

    const pillVpn = el("button", { id: "rkoon-ss-vpn", className: "rkoon-ss-pill", type: "button", text: "VPN" }, centerGroup);
    pillVpn.title = initBurner ? "Configure Auto-VPN / upstream proxy" : "Configurar Auto-VPN / proxy upstream";
    pillVpn.addEventListener("click", () => clickToolbarButton("rkoon-tor-btn"));

    const pillLevel = el("button", { id: "rkoon-ss-level", className: "rkoon-ss-pill", type: "button", text: "BALANCED" }, centerGroup);
    pillLevel.title = initBurner ? "Security level (click to open Shield panel)" : "Nível de segurança (clique para abrir painel Shield)";
    pillLevel.addEventListener("click", () => {
      if (!clickToolbarButton("rkoon-shield-btn")) openPreferencesRkoon();
    });

    const pillShield = el("button", { id: "rkoon-ss-shield", className: "rkoon-ss-pill", type: "button", text: "SHIELD (0)" }, centerGroup);
    pillShield.title = initBurner ? "AdGuard / Tracker blocker" : "Bloqueador AdGuard / Rastreadores";
    pillShield.addEventListener("click", () => {
      if (!clickToolbarButton("rkoon-shield-btn")) openPreferencesRkoon();
    });

    const pillPhish = el("button", { id: "rkoon-ss-phish", className: "rkoon-ss-pill", type: "button", text: "PHISH" }, centerGroup);
    pillPhish.title = initBurner ? "Local Phishing detector (click to toggle)" : "Detector local de Phishing (clique para alternar)";
    pillPhish.addEventListener("click", () => {
      const det = window.rKoonDetectors;
      const setFn = det && (det.setPhishingEnabled || det.setEnabled);
      if (det && typeof setFn === "function" && typeof det.getState === "function") {
        const st = det.getState();
        const cur = typeof st.phishingEnabled === "boolean" ? st.phishingEnabled : !!st.enabled;
        setFn(!cur);
      } else {
        try {
          const cur = Services.prefs.getBoolPref("extensions.rkoon.phishing.enabled", true);
          Services.prefs.setBoolPref("extensions.rkoon.phishing.enabled", !cur);
        } catch (_) {}
      }
      refresh();
    });

    const pillDl = el("button", { id: "rkoon-ss-dl", className: "rkoon-ss-pill", type: "button", text: "DL GUARD" }, centerGroup);
    pillDl.title = initBurner ? "Download Protection" : "Proteção de Downloads";
    pillDl.addEventListener("click", openPreferencesRkoon);

    const perfLabel = el("span", {
      id: "rkoon-ss-perf",
      className: "rkoon-ss-perf",
      text: "CPU --.-% · RAM --- MB",
    }, rightGroup);

    let prevSample = null;
    let sampling = false;

    async function samplePerf() {
      if (sampling || typeof ChromeUtils === "undefined" || typeof ChromeUtils.requestProcInfo !== "function") {
        return;
      }
      sampling = true;
      try {
        const nowMs = typeof ChromeUtils.now === "function" ? ChromeUtils.now() : performance.now();
        const main = await ChromeUtils.requestProcInfo();
        const procs = [main, ...(Array.isArray(main.children) ? main.children : [])];
        let totalMemBytes = 0;
        const nextCpuByPid = new Map();
        let deltaCpuNs = 0;

        for (const p of procs) {
          if (!p) continue;
          if (typeof p.memory === "number" && Number.isFinite(p.memory)) {
            totalMemBytes += p.memory;
          }
          if (typeof p.pid === "number" && typeof p.cpuTime === "number") {
            nextCpuByPid.set(p.pid, p.cpuTime);
            if (prevSample && prevSample.cpuByPid.has(p.pid)) {
              const d = p.cpuTime - prevSample.cpuByPid.get(p.pid);
              if (d > 0) deltaCpuNs += d;
            }
          }
        }

        const ramMB = Math.round(totalMemBytes / (1024 * 1024));
        let cpuText = "--.-%";
        if (prevSample) {
          const deltaTNs = (nowMs - prevSample.ts) * NS_PER_MS;
          if (deltaTNs > 0) {
            const pct = Math.min(999.9, (deltaCpuNs / deltaTNs) * 100);
            cpuText = pct.toFixed(1) + "%";
          }
        }
        prevSample = { ts: nowMs, cpuByPid: nextCpuByPid };
        perfLabel.textContent = `CPU ${cpuText} · RAM ${ramMB} MB`;
      } catch (_) {
      } finally {
        sampling = false;
      }
    }

    function applyLocaleTooltips(isBurner) {
      vaultBadge.title = isBurner ? "Active vault (click to open rKoon settings)" : "Cofre ativo (clique para abrir configurações rKoon)";
      ipLabel.title = isBurner ? "Tor status & connected IP (click to open Tor/VPN panel)" : "Estado Tor & IP conectado (clique para abrir painel Tor/VPN)";
      pillTor.title = isBurner ? "Toggle internal Tor routing" : "Alternar roteamento Tor interno";
      pillVpn.title = isBurner ? "Configure Auto-VPN / upstream proxy" : "Configurar Auto-VPN / proxy upstream";
      pillLevel.title = isBurner ? "Security level (click to open Shield panel)" : "Nível de segurança (clique para abrir painel Shield)";
      pillShield.title = isBurner ? "AdGuard / Tracker blocker" : "Bloqueador AdGuard / Rastreadores";
      pillPhish.title = isBurner ? "Local Phishing detector (click to toggle)" : "Detector local de Phishing (clique para alternar)";
      pillDl.title = isBurner ? "Download Protection" : "Proteção de Downloads";
    }

    function formatTorStripText(torSt, isBurner) {
      if (torSt.exitIp) {
        return isBurner
          ? `IP: ${torSt.exitIp} · ${torSt.isTorExit ? "TOR ACTIVE" : "DIRECT"}`
          : `IP: ${torSt.exitIp} · ${torSt.isTorExit ? "TOR ATIVO" : "DIRETO"}`;
      }
      if (torSt.status === "ready") return isBurner ? "Tor: Ready" : "Tor: Pronto";
      if (torSt.status === "connecting") return isBurner ? "Tor: Connecting..." : "Tor: Conectando...";
      if (torSt.status === "error") return isBurner ? "Tor: Timed out opening port" : "Tor: Tempo esgotado ao abrir porta";
      if (torSt.status === "off") return isBurner ? "Tor: Off" : "Tor: Desligado";
      if (torSt.statusLabel) return torSt.statusLabel;
      return torSt.sessionActive
        ? (isBurner ? "Tor: Connecting..." : "Tor: Conectando...")
        : (isBurner ? "Tor: Off" : "Tor: Desligado");
    }

    function refresh() {
      const isBurner = detectBurnerMode();

      applyLocaleTooltips(isBurner);
      vaultBadge.textContent = isBurner ? "DarKoon BURNER" : "rKoon";

      // Tor & IP state
      const torSt = window.rKoonTor && window.rKoonTor.getState ? window.rKoonTor.getState() : null;
      if (torSt) {
        ipLabel.textContent = formatTorStripText(torSt, isBurner);

        if (torSt.sessionActive && torSt.online) {
          pillTor.setAttribute("data-state", "on");
          pillTor.textContent = `TOR :${torSt.port}`;
        } else if (torSt.sessionActive && torSt.connecting) {
          pillTor.setAttribute("data-state", "warn");
          pillTor.textContent = "TOR…";
        } else if (torSt.sessionActive) {
          pillTor.setAttribute("data-state", "warn");
          pillTor.textContent = "TOR";
        } else {
          pillTor.setAttribute("data-state", "off");
          pillTor.textContent = "TOR OFF";
        }

        if (torSt.vpnActive) {
          pillVpn.setAttribute("data-state", "on");
          pillVpn.textContent = torSt.upstreamProxy ? "VPN·UP" : "VPN";
        } else {
          pillVpn.setAttribute("data-state", "off");
          pillVpn.textContent = "VPN OFF";
        }
      }

      // Security level
      let secLevel = "balanced";
      try {
        if (window.rKoonShield && typeof window.rKoonShield.getSecurityLevel === "function") {
          secLevel = String(window.rKoonShield.getSecurityLevel() || "balanced");
        } else {
          secLevel = Services.prefs.getStringPref("extensions.rkoon.securityLevel", isBurner ? "ghost" : "balanced");
        }
      } catch (_) {}
      const lvlUpper = secLevel.toUpperCase();
      pillLevel.textContent = lvlUpper;
      pillLevel.setAttribute("data-state", lvlUpper === "GHOST" ? "alert" : lvlUpper === "SHIELDED" ? "on" : "warn");

      // Shield / AdGuard blocked counter
      const shSt = window.rKoonShield && window.rKoonShield.getState ? window.rKoonShield.getState() : null;
      if (shSt) {
        const count = Number(shSt.totalBlocked || shSt.blockedCount || 0);
        pillShield.textContent = `SHIELD (${count})`;
        pillShield.setAttribute("data-state", shSt.enabled ? "on" : "off");
      } else {
        let shOn = true;
        try { shOn = Services.prefs.getBoolPref("privacy.trackingprotection.enabled", true); } catch (_) {}
        pillShield.textContent = shOn ? "SHIELD" : "SHIELD OFF";
        pillShield.setAttribute("data-state", shOn ? "on" : "off");
      }

      // Phishing detector
      const phSt = window.rKoonDetectors && window.rKoonDetectors.getState ? window.rKoonDetectors.getState() : null;
      let phOn = true;
      if (phSt) {
        phOn = typeof phSt.phishingEnabled === "boolean" ? phSt.phishingEnabled : !!phSt.enabled;
      } else {
        try { phOn = Services.prefs.getBoolPref("extensions.rkoon.phishing.enabled", true); } catch (_) {}
      }
      pillPhish.textContent = phOn ? "PHISH" : "PHISH OFF";
      pillPhish.setAttribute("data-state", phOn ? "on" : "off");

      // Downloads guard
      const dlApi = window.rKoonDownloadGuard || window.rKoonDownloads;
      const dlSt = dlApi && dlApi.getState ? dlApi.getState() : null;
      let dlBlockAll = isBurner;
      if (dlSt && typeof dlSt.burnerBlockAll === "boolean") {
        dlBlockAll = dlSt.burnerBlockAll;
      } else if (dlSt && typeof dlSt.blockAll === "boolean") {
        dlBlockAll = dlSt.blockAll;
      } else {
        try { dlBlockAll = Services.prefs.getBoolPref("extensions.rkoon.downloads.blockAll", isBurner); } catch (_) {}
      }
      pillDl.textContent = dlBlockAll ? "DL BLOCK" : "DL GUARD";
      pillDl.setAttribute("data-state", dlBlockAll ? "alert" : "on");
    }

    window.addEventListener("rkoon-security-state-changed", refresh);
    if (typeof gBrowser !== "undefined" && gBrowser.tabContainer) {
      gBrowser.tabContainer.addEventListener("TabSelect", refresh);
    }

    refresh();
    samplePerf();
    const perfTimer = setInterval(samplePerf, 2000);
    window.addEventListener("unload", () => clearInterval(perfTimer), { once: true });

    window.rKoonStatusStrip = {
      refresh,
      samplePerf,
    };
  }

  init();
})();
