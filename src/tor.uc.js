// rKoon & DarKoon Browser — Browser-Internal Always-On Tor + VPN + Upstream SOCKS5/HTTPS + Leak Hardening (zero innerHTML)
(function () {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const PREF_ENABLED_DEFAULT = "extensions.rkoon.tor.enabledByDefault";
  const PREF_PORT = "extensions.rkoon.tor.port";
  const PREF_PRIVATE_TOR = "extensions.rkoon.tor.privateMode";
  const PREF_AUTO_VPN = "extensions.rkoon.tor.autoVpn";
  const PREF_EXIT_COUNTRY = "extensions.rkoon.tor.exitCountry";
  const PREF_UPSTREAM = "extensions.rkoon.tor.upstreamProxy";
  const PREF_FAIL_CLOSED = "extensions.rkoon.tor.failClosed";
  const PREF_BYPASS_LAN = "extensions.rkoon.tor.bypassLan";
  const PREF_STEALTH_LOCALE = "extensions.rkoon.tor.stealthLocale";
  const PREF_SEC_LEVEL = "extensions.rkoon.securityLevel";

  const shared = Cu.getGlobalForObject(Services);

  if (shared.__rkoonTorSessionActive === undefined) shared.__rkoonTorSessionActive = false;
  if (shared.__rkoonVpnLayerActive === undefined) shared.__rkoonVpnLayerActive = false;
  if (shared.__rkoonTorUserDisabled === undefined) shared.__rkoonTorUserDisabled = false;
  function formatTorStatusText(status) {
    const en = isBurnerMode();
    switch (status) {
      case "connecting": return en ? "Tor: Connecting..." : "Tor: Conectando...";
      case "ready": return en ? "Tor: Ready" : "Tor: Pronto";
      case "error": return en ? "Tor: Timed out opening port" : "Tor: Tempo esgotado ao abrir porta";
      case "off":
      default: return en ? "Tor: Off" : "Tor: Desligado";
    }
  }

  if (shared.__rkoonTorStatus === undefined) shared.__rkoonTorStatus = "off"; // off | connecting | ready | error
  if (shared.__rkoonTorStatusText === undefined) shared.__rkoonTorStatusText = formatTorStatusText("off");
  if (shared.__rkoonTorExitIp === undefined) shared.__rkoonTorExitIp = "";
  if (shared.__rkoonTorIsExit === undefined) shared.__rkoonTorIsExit = false;
  if (shared.__rkoonCircuitNonce === undefined) shared.__rkoonCircuitNonce = 1;
  if (!shared.__rkoonTorHosts) shared.__rkoonTorHosts = new Set();

  const EXIT_COUNTRIES = [
    ["auto", "Automático (Melhor rota)"],
    ["us", "Estados Unidos (US)"],
    ["nl", "Holanda (NL)"],
    ["de", "Alemanha (DE)"],
    ["ch", "Suíça (CH)"],
    ["se", "Suécia (SE)"],
    ["gb", "Reino Unido (GB)"],
    ["ca", "Canadá (CA)"],
    ["jp", "Japão (JP)"],
  ];

  const EXIT_COUNTRIES_EN = [
    ["auto", "Automatic (Best route)"],
    ["us", "United States (US)"],
    ["nl", "Netherlands (NL)"],
    ["de", "Germany (DE)"],
    ["ch", "Switzerland (CH)"],
    ["se", "Sweden (SE)"],
    ["gb", "United Kingdom (GB)"],
    ["ca", "Canada (CA)"],
    ["jp", "Japan (JP)"],
  ];

  function getVaultMode() {
    try {
      const attr = document.documentElement.getAttribute("rkoon-vault");
      if (attr) return attr;
      if (window.rKoonVault && window.rKoonVault.mode) return window.rKoonVault.mode;
      const pref = Services.prefs.getStringPref("extensions.rkoon.vaultMode", "");
      if (pref) return pref;
      const profPath = Services.dirsvc.get("ProfD", Ci.nsIFile).path.toLowerCase();
      if (profPath.includes("burner-live-") || profPath.includes("burner-template")) return "burner";
    } catch (_) {}
    return "normal";
  }
  function isBurnerMode() {
    return getVaultMode() === "burner";
  }
  function getPort() {
    const defPort = isBurnerMode() ? 9052 : 9050;
    try { return Services.prefs.getIntPref(PREF_PORT, defPort); } catch (_) { return defPort; }
  }
  function isEnabledByDefault() {
    try { return Services.prefs.getBoolPref(PREF_ENABLED_DEFAULT, isBurnerMode()); } catch (_) { return isBurnerMode(); }
  }
  function isPrivateTorEnabled() {
    try { return Services.prefs.getBoolPref(PREF_PRIVATE_TOR, true); } catch (_) { return true; }
  }
  function isAutoVpnEnabled() {
    try { return Services.prefs.getBoolPref(PREF_AUTO_VPN, true); } catch (_) { return true; }
  }
  function getExitCountry() {
    try { return Services.prefs.getStringPref(PREF_EXIT_COUNTRY, "auto"); } catch (_) { return "auto"; }
  }
  function getUpstreamProxyRaw() {
    try { return Services.prefs.getStringPref(PREF_UPSTREAM, "").trim(); } catch (_) { return ""; }
  }
  function isFailClosed() {
    try { return Services.prefs.getBoolPref(PREF_FAIL_CLOSED, true); } catch (_) { return true; }
  }
  function isBypassLanEnabled() {
    const defVal = !isBurnerMode();
    try { return Services.prefs.getBoolPref(PREF_BYPASS_LAN, defVal); } catch (_) { return defVal; }
  }
  function getSecurityLevel() {
    try {
      return Services.prefs.getStringPref(PREF_SEC_LEVEL, isBurnerMode() ? "ghost" : "balanced").toLowerCase();
    } catch (_) {
      return isBurnerMode() ? "ghost" : "balanced";
    }
  }
  function shouldApplyStealthLocale() {
    if (isBurnerMode()) return true;
    if (getSecurityLevel() === "ghost") return true;
    try { return Services.prefs.getBoolPref(PREF_STEALTH_LOCALE, false); } catch (_) { return false; }
  }

  function parseUpstreamProxy(raw) {
    if (!raw) return null;
    let s = raw.trim();
    let scheme = "socks5";
    const m = s.match(/^(socks5h?|socks|https?):\/\/(.+)$/i);
    if (m) {
      const sc = m[1].toLowerCase();
      scheme = sc.startsWith("http") ? "https" : "socks5";
      s = m[2].trim();
    }
    // Strip optional path/trailing slash
    s = s.split("/")[0];
    let host = "";
    let portStr = "";
    if (s.startsWith("[")) {
      const idx = s.indexOf("]:");
      if (idx > 0) {
        host = s.slice(1, idx);
        portStr = s.slice(idx + 2);
      }
    } else {
      const idx = s.lastIndexOf(":");
      if (idx > 0) {
        host = s.slice(0, idx);
        portStr = s.slice(idx + 1);
      }
    }
    const port = parseInt(portStr, 10);
    if (!host || !Number.isFinite(port) || port <= 0 || port > 65535) return null;
    return { scheme, host, port, hostPort: `${host}:${port}` };
  }

  function isLanOrLocalHost(host) {
    if (!host) return false;
    const h = host.toLowerCase().replace(/^\[|\]$/g, "");
    if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local")) return true;
    if (h === "::1" || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd")) return true;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
      const p = h.split(".").map((n) => parseInt(n, 10));
      if (p[0] === 127) return true;
      if (p[0] === 10) return true;
      if (p[0] === 192 && p[1] === 168) return true;
      if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
      if (p[0] === 169 && p[1] === 254) return true;
    }
    return false;
  }

  function log(msg) {
    try { if (window.__rkoonLog) window.__rkoonLog(msg); } catch (_) {}
  }

  function dispatchStateChanged() {
    try {
      const en = Services.wm.getEnumerator("navigator:browser");
      while (en.hasMoreElements()) {
        const w = en.getNext();
        try { if (w.__rkoonUpdateTorBadge) w.__rkoonUpdateTorBadge(); } catch (_) {}
        try {
          w.dispatchEvent(new w.CustomEvent("rkoon-security-state-changed"));
        } catch (_) {}
      }
    } catch (_) {}
  }

  function checkLocalPort(port) {
    return new Promise((resolve) => {
      try {
        const sts = Cc["@mozilla.org/network/socket-transport-service;1"].getService(Ci.nsISocketTransportService);
        const tr = sts.createTransport([], "127.0.0.1", port, null, null);
        tr.setTimeout(Ci.nsISocketTransport.TIMEOUT_CONNECT, 1);
        const out = tr.openOutputStream(0, 0, 0);
        const inp = tr.openInputStream(0, 0, 0);
        const timer = setTimeout(() => {
          try { out.close(); inp.close(); tr.close(0); } catch (_) {}
          resolve(false);
        }, 450);
        tr.setEventSink({
          onTransportStatus(t, status) {
            if (status === Ci.nsISocketTransport.STATUS_CONNECTED_TO) {
              clearTimeout(timer);
              try { out.close(); inp.close(); t.close(0); } catch (_) {}
              resolve(true);
            }
          },
        }, Services.tm.currentThread);
      } catch (_) {
        resolve(false);
      }
    });
  }

  function sleepMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitForTorPort(targetPort, maxWaitMs = 15000) {
    if (shared.__rkoonTorWaitPromise) return shared.__rkoonTorWaitPromise;
    const p = (async () => {
      const deadline = Date.now() + maxWaitMs;
      let delay = 250;
      while (Date.now() < deadline) {
        if (!shared.__rkoonTorSessionActive) return false;
        if (await checkLocalPort(targetPort)) {
          shared.__rkoonTorActivePort = targetPort;
          return true;
        }
        if (!isBurnerMode() && targetPort === 9050 && (await checkLocalPort(9150))) {
          shared.__rkoonTorActivePort = 9150;
          return true;
        }
        await sleepMs(delay);
        delay = Math.min(750, Math.round(delay * 1.35));
      }
      return false;
    })();
    shared.__rkoonTorWaitPromise = p;
    try {
      return await p;
    } finally {
      shared.__rkoonTorWaitPromise = null;
    }
  }

  function stopBundledTor() {
    try {
      if (shared.__rkoonTorProc && shared.__rkoonTorProc.isRunning) {
        shared.__rkoonTorProc.kill();
      }
    } catch (_) {}
    shared.__rkoonTorProc = null;
  }

  function maybeSpawnBundledTor(forceRestart) {
    try {
      if (forceRestart) stopBundledTor();
      const exeDir = Services.dirsvc.get("GreD", Ci.nsIFile);
      const torExe = exeDir.clone();
      torExe.append("tor");
      torExe.append("tor.exe");
      if (!torExe.exists()) return { spawned: false, reason: "missing_binary", path: torExe.path };

      const prof = Services.dirsvc.get("ProfD", Ci.nsIFile);
      const dataDir = prof.clone();
      dataDir.append("tor-data");
      if (!dataDir.exists()) dataDir.create(Ci.nsIFile.DIRECTORY_TYPE, 0o700);

      if (!shared.__rkoonTorProc || !shared.__rkoonTorProc.isRunning) {
        const port = getPort();
        const cc = getExitCountry();
        const upstream = parseUpstreamProxy(getUpstreamProxyRaw());
        const args = [
          "--SocksPort", `${port} IsolateSOCKSAuth`,
          "--DataDirectory", dataDir.path,
        ];
        const geo = exeDir.clone();
        geo.append("tor");
        geo.append("data");
        const geo4 = geo.clone(); geo4.append("geoip");
        const geo6 = geo.clone(); geo6.append("geoip6");
        if (geo4.exists()) args.push("--GeoIPFile", geo4.path);
        if (geo6.exists()) args.push("--GeoIPv6File", geo6.path);
        if (cc && cc !== "auto") {
          args.push("--ExitNodes", `{${cc}}`, "--StrictNodes", "1");
        }
        if (upstream) {
          if (upstream.scheme === "https") {
            args.push("--HTTPSProxy", upstream.hostPort);
          } else {
            args.push("--Socks5Proxy", upstream.hostPort);
          }
        }

        const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
        proc.init(torExe);
        proc.runAsync(args, args.length);
        shared.__rkoonTorProc = proc;
        shared.__rkoonTorActivePort = port;
        log(`OK: Spawned rKoon Tor on 127.0.0.1:${port} (exit=${cc}${upstream ? ", upstream=" + upstream.scheme + "://" + upstream.hostPort : ""})`);
      }
      return { spawned: true, path: torExe.path };
    } catch (e) {
      log("ERROR spawning tor.exe: " + e);
      return { spawned: false, reason: String(e) };
    }
  }

  function rotateCircuit() {
    shared.__rkoonCircuitNonce = (shared.__rkoonCircuitNonce || 1) + 1;
    log("OK: Rotated Tor/VPN circuit nonce -> " + shared.__rkoonCircuitNonce);
    dispatchStateChanged();
    return shared.__rkoonCircuitNonce;
  }

  function applyLeakHardeningPrefs(enable) {
    try {
      if (enable) {
        if (!shared.__rkoonSavedLeakPrefs) {
          shared.__rkoonSavedLeakPrefs = {
            remoteDns: Services.prefs.getBoolPref("network.proxy.socks_remote_dns", true),
            trrMode: Services.prefs.getIntPref("network.trr.mode", 5),
            disableIPv6: Services.prefs.getBoolPref("network.dns.disableIPv6", false),
            disablePrefetch: Services.prefs.getBoolPref("network.dns.disablePrefetch", false),
            predictor: Services.prefs.getBoolPref("network.predictor.enabled", true),
            speculative: Services.prefs.getIntPref("network.http.speculative-parallel-limit", 6),
            failoverDirect: Services.prefs.getBoolPref("network.proxy.failover_direct", true),
            iceProxyOnly: Services.prefs.getBoolPref("media.peerconnection.ice.proxy_only_if_behind_proxy", false),
          };
        }
        Services.prefs.setBoolPref("network.proxy.socks_remote_dns", true);
        Services.prefs.setIntPref("network.trr.mode", 5);
        Services.prefs.setBoolPref("network.dns.disableIPv6", true);
        Services.prefs.setBoolPref("network.dns.disablePrefetch", true);
        Services.prefs.setBoolPref("network.predictor.enabled", false);
        Services.prefs.setIntPref("network.http.speculative-parallel-limit", 0);
        Services.prefs.setBoolPref("network.proxy.failover_direct", !isFailClosed());
        Services.prefs.setBoolPref("media.peerconnection.ice.proxy_only_if_behind_proxy", true);
      } else if (shared.__rkoonSavedLeakPrefs) {
        const s = shared.__rkoonSavedLeakPrefs;
        Services.prefs.setBoolPref("network.proxy.socks_remote_dns", s.remoteDns);
        Services.prefs.setIntPref("network.trr.mode", s.trrMode);
        Services.prefs.setBoolPref("network.dns.disableIPv6", s.disableIPv6);
        Services.prefs.setBoolPref("network.dns.disablePrefetch", s.disablePrefetch);
        Services.prefs.setBoolPref("network.predictor.enabled", s.predictor);
        Services.prefs.setIntPref("network.http.speculative-parallel-limit", s.speculative);
        Services.prefs.setBoolPref("network.proxy.failover_direct", s.failoverDirect);
        Services.prefs.setBoolPref("media.peerconnection.ice.proxy_only_if_behind_proxy", s.iceProxyOnly);
        shared.__rkoonSavedLeakPrefs = null;
      }
    } catch (_) {}
  }

  function applyEnglishStealthPrefs(enable) {
    // Decoupled from Tor transport in Normal Mode: ONLY active in Burner, Ghost level, or explicit toggle
    const active = !!enable && shouldApplyStealthLocale();
    try {
      if (active) {
        if (!shared.__rkoonSavedLocale) {
          shared.__rkoonSavedLocale = {
            acceptLang: Services.prefs.getStringPref("intl.accept_languages", "pt-BR, pt, en-US, en"),
            useUsLocale: Services.prefs.getBoolPref("javascript.use_us_english_locale", false),
            rfp: Services.prefs.getBoolPref("privacy.resistFingerprinting", false),
            webrtc: Services.prefs.getBoolPref("media.peerconnection.enabled", true),
          };
        }
        Services.prefs.setStringPref("intl.accept_languages", "en-US, en");
        Services.prefs.setBoolPref("javascript.use_us_english_locale", true);
        Services.prefs.setBoolPref("privacy.resistFingerprinting", true);
        Services.prefs.setBoolPref("media.peerconnection.enabled", false);
      } else if (shared.__rkoonSavedLocale && !isBurnerMode()) {
        const s = shared.__rkoonSavedLocale;
        Services.prefs.setStringPref("intl.accept_languages", s.acceptLang);
        Services.prefs.setBoolPref("javascript.use_us_english_locale", s.useUsLocale);
        Services.prefs.setBoolPref("privacy.resistFingerprinting", s.rfp);
        Services.prefs.setBoolPref("media.peerconnection.enabled", s.webrtc);
        shared.__rkoonSavedLocale = null;
      }
    } catch (_) {}
  }

  async function probeExitIpInternal() {
    if (!shared.__rkoonTorSessionActive && !shared.__rkoonVpnLayerActive) return null;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 14000);
      const resp = await fetch("https://check.torproject.org/api/ip", { cache: "no-store", signal: ctrl.signal });
      clearTimeout(t);
      const data = await resp.json();
      shared.__rkoonTorExitIp = data.IP || "";
      shared.__rkoonTorIsExit = !!data.IsTor;
      shared.__rkoonTorStatusText = isBurnerMode()
        ? `IP: ${data.IP} · Tor: ${data.IsTor ? "ACTIVE" : "DIRECT"}`
        : `IP: ${data.IP} · Tor: ${data.IsTor ? "ATIVO" : "DIRETO"}`;
      dispatchStateChanged();
      return data;
    } catch (_) {
      return null;
    }
  }

  function activateTorSession(reason) {
    const already = !!shared.__rkoonTorSessionActive;
    shared.__rkoonTorUserDisabled = false;
    shared.__rkoonTorSessionActive = true;
    if (!already && isAutoVpnEnabled()) {
      shared.__rkoonVpnLayerActive = true;
    }
    try { Services.prefs.setBoolPref(PREF_ENABLED_DEFAULT, true); } catch (_) {}

    applyLeakHardeningPrefs(true);
    applyEnglishStealthPrefs(true);

    const targetPort = getPort();
    shared.__rkoonTorStatus = "connecting";
    shared.__rkoonTorStatusText = formatTorStatusText("connecting");
    const spawnRes = maybeSpawnBundledTor(false);
    log(`OK: rKoon Tor/VPN ACTIVE (${reason || "manual"}) | port=${targetPort} | stealthLocale=${shouldApplyStealthLocale()}`);
    dispatchStateChanged();

    waitForTorPort(targetPort, 15000).then((bound) => {
      if (!shared.__rkoonTorSessionActive) return;
      if (bound) {
        shared.__rkoonTorStatus = "ready";
        shared.__rkoonTorStatusText = formatTorStatusText("ready");
        dispatchStateChanged();
        probeExitIpInternal();
      } else {
        shared.__rkoonTorStatus = "error";
        shared.__rkoonTorStatusText = formatTorStatusText("error");
        dispatchStateChanged();
      }
    });

    return spawnRes;
  }

  function deactivateTorSession() {
    shared.__rkoonTorUserDisabled = true;
    shared.__rkoonTorSessionActive = false;
    shared.__rkoonVpnLayerActive = false;
    shared.__rkoonTorStatus = "off";
    shared.__rkoonTorStatusText = formatTorStatusText("off");
    shared.__rkoonTorExitIp = "";
    shared.__rkoonTorIsExit = false;
    try { Services.prefs.setBoolPref(PREF_ENABLED_DEFAULT, false); } catch (_) {}

    applyEnglishStealthPrefs(false);
    applyLeakHardeningPrefs(false);
    stopBundledTor();
    log("OK: rKoon Tor/VPN deactivated by user");
    dispatchStateChanged();
  }

  function ensureGlobalObservers() {
    if (shared.__rkoonTorObserversReady) return;
    shared.__rkoonTorObserversReady = true;
    shared.__rkoonTorActivePort = getPort();

    try {
      const pps = Cc["@mozilla.org/network/protocol-proxy-service;1"].getService(Ci.nsIProtocolProxyService);
      const filter = {
        QueryInterface: ChromeUtils.generateQI(["nsIProtocolProxyChannelFilter"]),
        applyFilter(channel, defaultProxyInfo, cb) {
          try {
            const uri = channel && channel.URI;
            const scheme = uri && uri.scheme ? uri.scheme.toLowerCase() : "";
            if (scheme !== "http" && scheme !== "https" && scheme !== "ws" && scheme !== "wss") {
              cb.onProxyFilterResult(defaultProxyInfo);
              return;
            }
            const host = uri && uri.host ? uri.host.toLowerCase() : "";
            const isOnion = host.endsWith(".onion");
            if (isOnion && !shared.__rkoonTorSessionActive) {
              activateTorSession("auto:.onion");
            }
            if (!isOnion && isBypassLanEnabled() && isLanOrLocalHost(host)) {
              cb.onProxyFilterResult(defaultProxyInfo);
              return;
            }

            const isPrivate = !!(channel.loadInfo && channel.loadInfo.originAttributes && channel.loadInfo.originAttributes.privateBrowsingId > 0);
            const useTor = isOnion || shared.__rkoonTorSessionActive || shared.__rkoonTorHosts.has(host) || (isPrivate && isPrivateTorEnabled() && !shared.__rkoonTorUserDisabled);
            const upstream = parseUpstreamProxy(getUpstreamProxyRaw());
            const flags = Ci.nsIProxyInfo.TRANSPARENT_PROXY_RESOLVES_HOST;

            if (useTor) {
              const auth = "rk" + (shared.__rkoonCircuitNonce || 1);
              const pi = pps.newProxyInfo(
                "socks",
                "127.0.0.1",
                shared.__rkoonTorActivePort || getPort(),
                auth,
                auth,
                flags,
                10,
                null
              );
              cb.onProxyFilterResult(pi);
              return;
            }

            if (shared.__rkoonVpnLayerActive && upstream) {
              const pType = upstream.scheme === "https" ? "https" : "socks";
              const pi = pps.newProxyInfo(pType, upstream.host, upstream.port, "", "", flags, 10, null);
              cb.onProxyFilterResult(pi);
              return;
            }

            cb.onProxyFilterResult(defaultProxyInfo);
          } catch (_) {
            cb.onProxyFilterResult(defaultProxyInfo);
          }
        },
      };
      pps.registerChannelFilter(filter, 0);
    } catch (e) {
      log("WARN: Tor proxy filter unavailable: " + e);
    }

    Services.obs.addObserver({
      observe(subject, topic) {
        if (topic !== "http-on-modify-request") return;
        try {
          if (!shared.__rkoonTorSessionActive && !shared.__rkoonVpnLayerActive) return;
          if (!shouldApplyStealthLocale()) return;
          const ch = subject.QueryInterface(Ci.nsIHttpChannel);
          ch.setRequestHeader("Accept-Language", "en-US,en;q=0.5", false);
        } catch (_) {}
      },
    }, "http-on-modify-request", false);

    Services.obs.addObserver({
      observe() {
        try {
          const CD = Ci.nsIClearDataService;
          Services.clearData.deleteData(
            CD.CLEAR_COOKIES | CD.CLEAR_ALL_CACHES | CD.CLEAR_DOM_STORAGES | CD.CLEAR_AUTH_TOKENS | CD.CLEAR_HSTS,
            { onDataDeleted() { log("OK: DarKoon private context cleared"); } }
          );
        } catch (_) {}
      },
    }, "last-pb-context-exited", false);

    Services.obs.addObserver({
      observe() { stopBundledTor(); },
    }, "quit-application", false);
  }

  function applyBlackboxPrefs(isPriv) {
    if (!isPriv && !isBurnerMode()) return;
    try {
      Services.prefs.setBoolPref("browser.privatebrowsing.forceMediaMemoryCache", true);
      Services.prefs.setBoolPref("network.protocol-handler.warn-external-default", true);
      Services.prefs.setBoolPref("beacon.enabled", false);
      if (isPrivateTorEnabled()) {
        applyLeakHardeningPrefs(true);
        applyEnglishStealthPrefs(true);
      }
    } catch (_) {}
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

  function clearNode(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  function init() {
    ensureGlobalObservers();
    const isPriv = document.documentElement.getAttribute("rkoon-private") === "true" || isBurnerMode();
    applyBlackboxPrefs(isPriv);

    // Always-on Tor + VPN by default at startup in BOTH Normal & Burner modes until manually disabled
    if (isEnabledByDefault() && !shared.__rkoonTorUserDisabled && !shared.__rkoonTorSessionActive) {
      activateTorSession("always-on-default");
    } else if (shared.__rkoonTorSessionActive) {
      applyLeakHardeningPrefs(true);
      applyEnglishStealthPrefs(true);
    }

    const navTarget = document.getElementById("nav-bar-customization-target");
    if (!navTarget || document.getElementById("rkoon-tor-btn")) return;

    const btn = el("button", {
      id: "rkoon-tor-btn",
      type: "button",
      title: isBurnerMode() ? "DarKoon VPN / Tor Network / .onion" : "rKoon VPN / Rede Tor / .onion",
      "data-active": (shared.__rkoonTorSessionActive || shared.__rkoonVpnLayerActive || isPriv) ? "true" : "false",
    });
    const label = el("span", { text: "VPN" }, btn);
    const shieldBtn = document.getElementById("rkoon-shield-btn");
    if (shieldBtn && shieldBtn.parentNode) shieldBtn.parentNode.insertBefore(btn, shieldBtn);
    else navTarget.appendChild(btn);

    const panel = el("div", { id: "rkoon-tor-panel", hidden: "true" }, document.documentElement);
    panel.style.width = "318px";
    let daemonOnline = false;
    let activePort = getPort();
    let statusMessage = "";

    async function probeDaemon() {
      const p1 = getPort();
      if (await checkLocalPort(p1)) {
        daemonOnline = true;
        activePort = p1;
      } else if (!isBurnerMode() && p1 === 9050 && (await checkLocalPort(9150))) {
        daemonOnline = true;
        activePort = 9150;
      } else {
        daemonOnline = false;
      }
      shared.__rkoonTorActivePort = activePort;
      if (daemonOnline && shared.__rkoonTorSessionActive && shared.__rkoonTorStatus === "connecting") {
        shared.__rkoonTorStatus = "ready";
        shared.__rkoonTorStatusText = formatTorStatusText("ready");
      }
      return daemonOnline;
    }

    function updateBadge() {
      let spec = "";
      try { spec = gBrowser.selectedBrowser.currentURI.spec; } catch (_) {}
      const isOnion = spec.includes(".onion");
      const active = isOnion || shared.__rkoonTorSessionActive || shared.__rkoonVpnLayerActive || isPriv;
      btn.setAttribute("data-active", active ? "true" : "false");
      if (shared.__rkoonTorSessionActive && shared.__rkoonTorStatus === "connecting") {
        label.textContent = "TOR…";
      } else if (shared.__rkoonTorSessionActive && shared.__rkoonVpnLayerActive) {
        label.textContent = "VPN·TOR";
      } else if (shared.__rkoonTorSessionActive) {
        label.textContent = shouldApplyStealthLocale() ? "TOR·EN" : "TOR ON";
      } else if (shared.__rkoonVpnLayerActive) {
        label.textContent = "VPN ON";
      } else if (isOnion) {
        label.textContent = ".onion";
      } else if (isPriv) {
        label.textContent = "DarKoon";
      } else {
        label.textContent = "Tor/VPN";
      }
    }
    window.__rkoonUpdateTorBadge = updateBadge;

    async function checkExitIp() {
      const en = isBurnerMode();
      statusMessage = en ? "Checking exit IP..." : "Consultando IP de saída...";
      renderPanel();
      if (shared.__rkoonTorSessionActive) {
        const bound = await waitForTorPort(getPort(), 15000);
        if (!bound) {
          statusMessage = en ? "Tor tunnel has not opened local port yet." : "Túnel Tor ainda não abriu porta local.";
          renderPanel();
          return;
        }
      }
      const data = await probeExitIpInternal();
      statusMessage = data
        ? (en
            ? `IP: ${data.IP} · Tor: ${data.IsTor ? "ACTIVE" : "DIRECT"}`
            : `IP: ${data.IP} · Tor: ${data.IsTor ? "ATIVO" : "DIRETO"}`)
        : (en
            ? "Could not verify IP (tunnel still connecting?)."
            : "Não foi possível verificar IP (túnel ainda conectando?).");
      renderPanel();
    }

    async function renderPanel() {
      await probeDaemon();
      const en = isBurnerMode();
      clearNode(panel);
      const head = el("div", { style: "display:flex;align-items:center;justify-content:space-between;gap:8px;" }, panel);
      el("div", { style: "font-weight:700;font-size:13px;", text: en ? "DarKoon VPN & Tor Network" : "rKoon VPN & Rede Tor" }, head);
      const closeBtn = el("button", { className: "rkoon-mini-btn", type: "button", text: "×" }, head);
      closeBtn.addEventListener("click", () => panel.setAttribute("hidden", "true"));

      const stealthTag = shouldApplyStealthLocale() ? "EN-US/RFP" : (en ? "Normal Locale" : "Idioma Normal");
      const stateDesc = shared.__rkoonTorSessionActive
        ? (en
            ? `Tunnel ACTIVE (${daemonOnline ? `127.0.0.1:${activePort}` : "Tor: Connecting..."} · Country: ${getExitCountry().toUpperCase()} · ${stealthTag})`
            : `Túnel ATIVO (${daemonOnline ? `127.0.0.1:${activePort}` : "Tor: Conectando..."} · País: ${getExitCountry().toUpperCase()} · ${stealthTag})`)
        : shared.__rkoonVpnLayerActive
          ? (en ? "VPN layer (upstream) ACTIVE without Tor." : "Camada VPN (upstream) ATIVA sem Tor.")
          : (en ? "VPN/Tor manually turned off. Auto-enables on .onion." : "VPN/Tor desligados manualmente. Ligam automaticamente em .onion.");

      el("div", {
        style: "padding:7px 9px;border-radius:8px;background:rgba(255,255,255,0.055);font-size:11.5px;color:var(--rk-text);line-height:1.35;",
        text: stateDesc,
      }, panel);

      const shownStatus = statusMessage || (shared.__rkoonTorExitIp
        ? (en
            ? `IP: ${shared.__rkoonTorExitIp} · Tor: ${shared.__rkoonTorIsExit ? "ACTIVE" : "DIRECT"}`
            : `IP: ${shared.__rkoonTorExitIp} · Tor: ${shared.__rkoonTorIsExit ? "ATIVO" : "DIRETO"}`)
        : formatTorStatusText(shared.__rkoonTorStatus));
      if (shownStatus) {
        el("div", { style: "font-size:11px;color:var(--rk-text-muted);", text: shownStatus }, panel);
      }

      const mainRow = el("div", { style: "display:flex;gap:6px;flex-wrap:wrap;" }, panel);
      const sessionBtn = el("button", {
        className: "rkoon-mgr-btn " + (shared.__rkoonTorSessionActive ? "" : "rkoon-mgr-btn-primary"),
        type: "button",
        text: shared.__rkoonTorSessionActive
          ? (en ? "Turn Off Tor/VPN" : "Desligar Tor/VPN")
          : (en ? "Turn On Tor + VPN" : "Ligar Tor + VPN"),
      }, mainRow);
      sessionBtn.addEventListener("click", () => {
        if (shared.__rkoonTorSessionActive) {
          deactivateTorSession();
          statusMessage = en ? "Tor/VPN session ended." : "Sessão Tor/VPN encerrada.";
        } else {
          const r = activateTorSession("manual");
          statusMessage = r.spawned ? formatTorStatusText("connecting") : ((en ? "Error: " : "Erro: ") + r.reason);
        }
        renderPanel();
        setTimeout(() => { if (!panel.hasAttribute("hidden")) renderPanel(); }, 2200);
      });

      const rotBtn = el("button", { className: "rkoon-mgr-btn", type: "button", text: en ? "New IP" : "Novo IP" }, mainRow);
      rotBtn.addEventListener("click", () => {
        const n = rotateCircuit();
        statusMessage = en ? `New VPN/Tor circuit requested (#${n}).` : `Novo circuito VPN/Tor solicitado (#${n}).`;
        renderPanel();
      });

      const ipBtn = el("button", { className: "rkoon-mgr-btn", type: "button", text: en ? "Check IP" : "Verificar IP" }, mainRow);
      ipBtn.addEventListener("click", checkExitIp);

      const ccRow = el("div", { style: "display:flex;align-items:center;gap:6px;" }, panel);
      el("span", { style: "font-size:11px;color:var(--rk-text-muted);", text: en ? "Exit:" : "Saída:" }, ccRow);
      const ccSel = el("select", { className: "rkp-input", style: "height:26px;flex:1 1 auto;font-size:11.5px;" }, ccRow);
      const curCC = getExitCountry();
      const countries = en ? EXIT_COUNTRIES_EN : EXIT_COUNTRIES;
      for (const [val, lbl] of countries) {
        const o = el("option", { value: val, text: lbl }, ccSel);
        if (val === curCC) o.selected = true;
      }
      ccSel.addEventListener("change", () => {
        try { Services.prefs.setStringPref(PREF_EXIT_COUNTRY, ccSel.value); } catch (_) {}
        if (shared.__rkoonTorSessionActive || shared.__rkoonVpnLayerActive) {
          maybeSpawnBundledTor(true);
          shared.__rkoonTorStatus = "connecting";
          shared.__rkoonTorStatusText = formatTorStatusText("connecting");
          statusMessage = en
            ? ("Exit country changed to " + ccSel.value.toUpperCase() + " (restarting tunnel).")
            : ("País de saída alterado para " + ccSel.value.toUpperCase() + " (reiniciando túnel).");
          waitForTorPort(getPort(), 15000).then((ok) => {
            if (ok && shared.__rkoonTorSessionActive) {
              shared.__rkoonTorStatus = "ready";
              shared.__rkoonTorStatusText = formatTorStatusText("ready");
              dispatchStateChanged();
            }
          });
        } else {
          statusMessage = (en ? "Country saved: " : "País salvo: ") + ccSel.value.toUpperCase();
        }
        renderPanel();
      });

      const upRow = el("div", { style: "display:flex;align-items:center;gap:6px;" }, panel);
      el("span", { style: "font-size:11px;color:var(--rk-text-muted);", text: "Upstream:" }, upRow);
      const upIn = el("input", {
        className: "rkp-input",
        type: "text",
        value: getUpstreamProxyRaw(),
        placeholder: en ? "socks5:// or https:// host:port" : "socks5:// ou https:// host:porta",
        style: "height:26px;flex:1 1 auto;font-size:11px;",
      }, upRow);
      upIn.addEventListener("change", () => {
        try { Services.prefs.setStringPref(PREF_UPSTREAM, upIn.value.trim()); } catch (_) {}
        if (shared.__rkoonTorSessionActive) {
          maybeSpawnBundledTor(true);
        }
        statusMessage = en ? "Upstream proxy saved." : "Proxy upstream salvo.";
        dispatchStateChanged();
        renderPanel();
      });

      const mkToggle = (txt, checked, fn) => {
        const lbl = el("label", { style: "display:flex;align-items:center;gap:7px;font-size:11.5px;cursor:pointer;" }, panel);
        const cb = el("input", { type: "checkbox" }, lbl);
        cb.checked = !!checked;
        el("span", { text: txt }, lbl);
        cb.addEventListener("change", () => fn(cb.checked));
      };
      mkToggle(en ? "Auto-VPN integrated when entering Tor mode" : "Auto-VPN integrada ao entrar em modo Tor", isAutoVpnEnabled(), (v) => {
        try { Services.prefs.setBoolPref(PREF_AUTO_VPN, !!v); } catch (_) {}
        if (!v) shared.__rkoonVpnLayerActive = false;
        else if (shared.__rkoonTorSessionActive) shared.__rkoonVpnLayerActive = true;
        dispatchStateChanged();
      });
      mkToggle(en ? "Fail-Closed (block direct exit if Tor drops)" : "Fail-Closed (bloquear saída direta se Tor cair)", isFailClosed(), (v) => {
        try { Services.prefs.setBoolPref(PREF_FAIL_CLOSED, !!v); } catch (_) {}
        try { Services.prefs.setBoolPref("network.proxy.failover_direct", !v); } catch (_) {}
        dispatchStateChanged();
      });
      mkToggle(en ? "Bypass LAN / localhost (direct local dev)" : "Bypass LAN / localhost (dev local direto)", isBypassLanEnabled(), (v) => {
        try { Services.prefs.setBoolPref(PREF_BYPASS_LAN, !!v); } catch (_) {}
        dispatchStateChanged();
      });
      if (!isBurnerMode()) {
        mkToggle("Forçar idioma EN-US + RFP (stealth) com Tor", shouldApplyStealthLocale(), (v) => {
          try { Services.prefs.setBoolPref(PREF_STEALTH_LOCALE, !!v); } catch (_) {}
          applyEnglishStealthPrefs(shared.__rkoonTorSessionActive && !!v);
          dispatchStateChanged();
          renderPanel();
        });
      }

      const foot = el("div", { style: "display:flex;gap:6px;flex-wrap:wrap;" }, panel);
      const privBtn = el("button", { className: "rkoon-mgr-btn", type: "button", text: en ? "New DarKoon Burner" : "Abrir DarKoon Burner" }, foot);
      privBtn.addEventListener("click", () => {
        panel.setAttribute("hidden", "true");
        if (window.rKoonVault && window.rKoonVault.openBurner) {
          window.rKoonVault.openBurner();
        } else if (window.rKoonShield && window.rKoonShield.openPrivateWindow) {
          window.rKoonShield.openPrivateWindow();
        }
      });
      const ddgBtn = el("button", { className: "rkoon-mgr-btn", type: "button", text: "DuckDuckGo .onion" }, foot);
      ddgBtn.addEventListener("click", () => {
        panel.setAttribute("hidden", "true");
        openTorUrl("https://duckduckgogg42xjoc72x3sjasowoarfbgcmvfimaftt6twagswzczad.onion/");
      });
    }

    function openTorUrl(url) {
      try {
        const uri = Services.io.newURI(url);
        if (uri.host) shared.__rkoonTorHosts.add(uri.host.toLowerCase());
        activateTorSession("openTorUrl:" + (uri.host || "onion"));
        const principal = Services.scriptSecurityManager.getSystemPrincipal();
        const tab = gBrowser.addTab(url, { triggeringPrincipal: principal, relatedToCurrent: true });
        gBrowser.selectedTab = tab;
      } catch (_) {}
      updateBadge();
    }

    btn.addEventListener("mousedown", (ev) => { ev.stopPropagation(); });
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      if (!panel.hasAttribute("hidden")) {
        panel.setAttribute("hidden", "true");
        return;
      }
      statusMessage = "";
      const r = btn.getBoundingClientRect();
      panel.style.top = Math.round(r.bottom + 6) + "px";
      panel.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + "px";
      panel.style.left = "auto";
      panel.removeAttribute("hidden");
      renderPanel();
    });
    document.addEventListener("mousedown", (ev) => {
      if (!panel.hasAttribute("hidden") && ev.target.isConnected && !panel.contains(ev.target) && !btn.contains(ev.target)) {
        panel.setAttribute("hidden", "true");
      }
    }, true);
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && !panel.hasAttribute("hidden")) panel.setAttribute("hidden", "true");
    }, true);

    window.addEventListener("rkoon-security-state-changed", () => {
      applyEnglishStealthPrefs(shared.__rkoonTorSessionActive);
      updateBadge();
    });

    gBrowser.tabContainer.addEventListener("TabSelect", updateBadge);
    gBrowser.addTabsProgressListener({
      onLocationChange(_b, _wp, _req, uri) {
        try {
          if (uri && uri.host && uri.host.toLowerCase().endsWith(".onion")) {
            activateTorSession("nav:.onion");
          }
        } catch (_) {}
        updateBadge();
      },
    });
    updateBadge();

    window.rKoonTor = {
      openTorUrl,
      activateTorSession,
      deactivateTorSession,
      rotateCircuit,
      probeDaemon,
      waitForTorPort,
      checkExitIp,
      stopBundledTor,
      getPort,
      getState: () => ({
        online: daemonOnline || shared.__rkoonTorStatus === "ready",
        connecting: shared.__rkoonTorStatus === "connecting",
        status: shared.__rkoonTorStatus,
        statusLabel: shared.__rkoonTorExitIp
          ? (isBurnerMode()
              ? `IP: ${shared.__rkoonTorExitIp} · Tor: ${shared.__rkoonTorIsExit ? "ACTIVE" : "DIRECT"}`
              : `IP: ${shared.__rkoonTorExitIp} · Tor: ${shared.__rkoonTorIsExit ? "ATIVO" : "DIRETO"}`)
          : formatTorStatusText(shared.__rkoonTorStatus),
        port: shared.__rkoonTorActivePort || activePort,
        sessionActive: !!shared.__rkoonTorSessionActive,
        vpnActive: !!shared.__rkoonVpnLayerActive,
        exitIp: shared.__rkoonTorExitIp || "",
        isTorExit: !!shared.__rkoonTorIsExit,
        exitCountry: getExitCountry(),
        upstreamProxy: getUpstreamProxyRaw(),
        bypassLan: isBypassLanEnabled(),
        failClosed: isFailClosed(),
        stealthLocale: shouldApplyStealthLocale(),
        nonce: shared.__rkoonCircuitNonce,
        isPrivate: isPriv,
        vaultMode: getVaultMode(),
      }),
    };
  }

  init();
})();
