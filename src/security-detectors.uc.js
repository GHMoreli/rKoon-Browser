// rKoon Browser — 100% Local Phishing Detector, Tracker Detector & Query-Param Stripper (safe DOM only, zero remote lookups)
(function () {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const PREF_STATE = "extensions.rkoon.detectors.state";
  const shared = Cu.getGlobalForObject(Services);

  const DEFAULT_TRACKING_PARAMS = [
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id", "utm_name",
    "fbclid", "gclid", "dclid", "gbraid", "wbraid",
    "mc_cid", "mc_eid", "igshid", "yclid", "_hsenc", "_hsmi", "mkt_tok", "si",
  ];

  const PROTECTED_BRANDS = [
    "paypal.com", "google.com", "microsoft.com", "apple.com", "amazon.com",
    "github.com", "binance.com", "coinbase.com", "metamask.io", "blockchain.com",
    "facebook.com", "instagram.com", "netflix.com", "proton.me", "protonmail.com",
    "itau.com.br", "bradesco.com.br", "nubank.com.br", "mercadolivre.com.br", "gov.br",
  ];

  const BUILTIN_PHISHING_DOMAINS = [
    "phish-test.rkoon.invalid",
    "rkoon-phish-demo.invalid",
    "login-verify-wallet-security.invalid",
    "paypal-security-update-login.example",
  ];

  const TRACKER_RULES = [
    { id: "trk-gtag", label: "Google Analytics / GTM", test: (u, _h, is3p) => is3p && /\/(?:gtag\/js|analytics\.js|gtm\.js)/i.test(u) },
    { id: "trk-fbpixel", label: "Meta / Facebook Pixel", test: (u, _h, is3p) => is3p && /\/fbevents\.js|connect\.facebook\.net\/.*\/fbevents/i.test(u) },
    { id: "trk-beacon", label: "Third-Party Telemetry / Beacon", test: (u, h, is3p) => is3p && (/^(?:telemetry|metrics|tracker|pixel|beacon)\./i.test(h) || /\/(?:collect|beacon|telemetry)(?:\?|$)/i.test(u)) },
  ];

  const CONFUSABLE_MAP = {
    "\u0430": "a", "\u0435": "e", "\u043e": "o", "\u0440": "p", "\u0441": "c",
    "\u0445": "x", "\u0443": "y", "\u0456": "i", "\u0458": "j", "\u04bb": "h",
    "\u03b1": "a", "\u03bf": "o", "\u03c1": "p", "\u03b5": "e", "\u03ba": "k",
  };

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

  function clearNode(n) {
    while (n.firstChild) n.removeChild(n.firstChild);
  }

  function log(msg) {
    try { if (window.__rkoonLog) window.__rkoonLog(msg); } catch (_) {}
  }

  function dispatchChanged() {
    try {
      const en = Services.wm.getEnumerator("navigator:browser");
      while (en.hasMoreElements()) {
        const w = en.getNext();
        try {
          w.dispatchEvent(new w.CustomEvent("rkoon-security-state-changed"));
          if (w.rKoonStatusStrip && typeof w.rKoonStatusStrip.refresh === "function") {
            w.rKoonStatusStrip.refresh();
          }
        } catch (_) {}
      }
    } catch (_) {}
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    const al = a.length;
    const bl = b.length;
    if (Math.abs(al - bl) > 3) return 99;
    const dp = Array.from({ length: al + 1 }, () => new Array(bl + 1).fill(0));
    for (let i = 0; i <= al; i++) dp[i][0] = i;
    for (let j = 0; j <= bl; j++) dp[0][j] = j;
    for (let i = 1; i <= al; i++) {
      for (let j = 1; j <= bl; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[al][bl];
  }

  function normalizeLookalike(s) {
    let out = "";
    for (const ch of s.toLowerCase()) {
      out += CONFUSABLE_MAP[ch] || ch;
    }
    return out.replace(/rn/g, "m").replace(/vv/g, "w").replace(/0/g, "o").replace(/1/g, "l");
  }

  function normalizeHost(host) {
    return String(host || "").toLowerCase().trim().replace(/\.+$/, "");
  }

  function isOfficialBrandDomain(host, brand) {
    const h = normalizeHost(host);
    const b = normalizeHost(brand);
    return h === b || h.endsWith("." + b);
  }

  function getBaseDomain(host) {
    const parts = normalizeHost(host).split(".").filter(Boolean);
    if (parts.length <= 2) return parts.join(".");
    const sld = parts[parts.length - 2];
    if (sld.length <= 3 && parts[parts.length - 1].length === 2 && parts.length >= 3) {
      return parts.slice(-3).join(".");
    }
    return parts.slice(-2).join(".");
  }

  function hasMixedScripts(str) {
    let hasLatin = false;
    let hasCyrillic = false;
    let hasGreek = false;
    for (const ch of str) {
      const cp = ch.codePointAt(0);
      if ((cp >= 0x0041 && cp <= 0x007A) || (cp >= 0x00C0 && cp <= 0x024F)) hasLatin = true;
      else if (cp >= 0x0400 && cp <= 0x04FF) hasCyrillic = true;
      else if (cp >= 0x0370 && cp <= 0x03FF) hasGreek = true;
    }
    const count = (hasLatin ? 1 : 0) + (hasCyrillic ? 1 : 0) + (hasGreek ? 1 : 0);
    return count > 1 || hasCyrillic || hasGreek;
  }

  function matchSuffix(host, setObj) {
    if (!host || !setObj || setObj.size === 0) return null;
    let h = normalizeHost(host);
    while (h) {
      if (setObj.has(h)) return h;
      const idx = h.indexOf(".");
      if (idx === -1) return null;
      h = h.slice(idx + 1);
      if (!h.includes(".")) return null;
    }
    return null;
  }

  function getEngine() {
    if (shared.__rkoonDetectorsEngine) return shared.__rkoonDetectorsEngine;

    const engine = {
      phishingEnabled: true,
      detectors: {
        homograph: true,
        heuristic: true,
        blocklist: true,
        onionGuard: true,
        trackerDetector: true,
        queryStrip: true,
      },
      allowedSites: new Set(),
      sessionBypassed: new Set(),
      disabledRules: new Set(), // e.g., "param:fbclid", "trk-gtag", "brand:paypal.com"
      customPhishDomains: new Set(BUILTIN_PHISHING_DOMAINS),
      blockedPhishCount: 0,
      blockedTrackerCount: 0,
      strippedParamCount: 0,
      tabWarnings: new WeakMap(), // browser -> { url, host, detector, reason, detail }

      loadState() {
        try {
          const raw = Services.prefs.getStringPref(PREF_STATE, "");
          if (raw) {
            const d = JSON.parse(raw);
            if (typeof d.phishingEnabled === "boolean") engine.phishingEnabled = d.phishingEnabled;
            if (d.detectors && typeof d.detectors === "object") {
              Object.assign(engine.detectors, d.detectors);
            }
            if (Array.isArray(d.allowedSites)) {
              engine.allowedSites = new Set(d.allowedSites.map((x) => String(x).toLowerCase()).filter(Boolean));
            }
            if (Array.isArray(d.disabledRules)) {
              engine.disabledRules = new Set(d.disabledRules.map((x) => String(x)).filter(Boolean));
            }
            if (Array.isArray(d.customPhishDomains)) {
              for (const dm of d.customPhishDomains) engine.customPhishDomains.add(String(dm).toLowerCase());
            }
          }
        } catch (_) {}
        engine.loadPhishingJson();
      },

      async loadPhishingJson() {
        try {
          const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
          const f = chrm.clone();
          f.append("filters");
          f.append("phishing-domains.json");
          const raw = await IOUtils.readUTF8(f.path);
          const parsed = JSON.parse(raw);
          const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.domains) ? parsed.domains : [];
          for (const d of list) {
            const clean = String(d || "").toLowerCase().trim();
            if (clean) engine.customPhishDomains.add(clean);
          }
          log(`OK: Detectors loaded ${engine.customPhishDomains.size} local phishing entries`);
        } catch (_) {
          // Optional file; built-in list already active
        }
      },

      saveState() {
        try {
          const payload = {
            phishingEnabled: engine.phishingEnabled,
            detectors: engine.detectors,
            allowedSites: Array.from(engine.allowedSites).sort(),
            disabledRules: Array.from(engine.disabledRules).sort(),
            customPhishDomains: Array.from(engine.customPhishDomains).sort(),
          };
          Services.prefs.setStringPref(PREF_STATE, JSON.stringify(payload));
        } catch (_) {}
        dispatchChanged();
      },

      evaluateUrl(rawUrl) {
        if (!engine.phishingEnabled) return { safe: true };
        let urlObj;
        try { urlObj = new URL(rawUrl); } catch (_) { return { safe: true }; }
        const scheme = urlObj.protocol.replace(":", "").toLowerCase();
        if (scheme !== "http" && scheme !== "https") return { safe: true };

        const host = normalizeHost(urlObj.hostname);
        if (!host) return { safe: true };
        if (engine.sessionBypassed.has(host)) return { safe: true };
        if (matchSuffix(host, engine.allowedSites)) return { safe: true };

        // 1. Local Blocklist
        if (engine.detectors.blocklist) {
          const hit = matchSuffix(host, engine.customPhishDomains);
          if (hit && !engine.disabledRules.has("phish:" + hit)) {
            return {
              safe: false,
              detector: "blocklist",
              host,
              url: rawUrl,
              reason: "Domínio presente na lista local de phishing",
              detail: `Regra local correspondente: ${hit}`,
            };
          }
        }

        // 2. .onion Guard (100% local, zero external lookup)
        if (engine.detectors.onionGuard && host.endsWith(".onion")) {
          const label = host.slice(0, -6).split(".").pop() || "";
          if (urlObj.username || urlObj.password) {
            return {
              safe: false,
              detector: "onionGuard",
              host,
              url: rawUrl,
              reason: "Ofuscação com credenciais (@) em endereço .onion",
              detail: "URLs com userinfo@ antes de .onion frequentemente ocultam clones maliciosos.",
            };
          }
          if (label.length !== 56 && label.length !== 16) {
            return {
              safe: false,
              detector: "onionGuard",
              host,
              url: rawUrl,
              reason: "Endereço .onion malformado ou truncado",
              detail: `Tamanho do identificador onion (${label.length}) não corresponde a v3 (56 chars).`,
            };
          }
          const sub = host.slice(0, -6);
          for (const brand of PROTECTED_BRANDS) {
            const bCore = brand.split(".")[0];
            if (bCore.length >= 5 && sub.includes(bCore) && /(login|auth|wallet|verify|secure)/i.test(rawUrl)) {
              return {
                safe: false,
                detector: "onionGuard",
                host,
                url: rawUrl,
                reason: `Possível clone .onion imitando marca (${bCore})`,
                detail: "Página .onion combina nome de marca comercial com rota de login/carteira.",
              };
            }
          }
        }

        // 3. Homograph / IDN / Mixed-script
        if (engine.detectors.homograph) {
          let unicodeHost = host;
          try {
            const idnSvc = Cc["@mozilla.org/network/idn-service;1"].getService(Ci.nsIIDNService);
            unicodeHost = idnSvc.convertACEtoUTF8(host);
          } catch (_) {}
          if (host.includes("xn--") && hasMixedScripts(unicodeHost)) {
            return {
              safe: false,
              detector: "homograph",
              host,
              url: rawUrl,
              reason: "Ataque de homógrafo IDN (alfabetos mistos)",
              detail: `Host Punycode "${host}" exibe caracteres mistos (${unicodeHost}) para imitar outro domínio.`,
            };
          }
          if (hasMixedScripts(unicodeHost)) {
            return {
              safe: false,
              detector: "homograph",
              host,
              url: rawUrl,
              reason: "Caracteres Unicode suspeitos no domínio",
              detail: `Domínio contém caracteres de outro alfabeto (${unicodeHost}).`,
            };
          }
        }

        // 4. Heuristic (@ userinfo, raw IP login, brand typosquatting)
        if (engine.detectors.heuristic) {
          if (urlObj.username || urlObj.password) {
            return {
              safe: false,
              detector: "heuristic",
              host,
              url: rawUrl,
              reason: "URL com símbolo '@' (Userinfo Spoofing)",
              detail: `O trecho "${urlObj.username || urlObj.password}@" tenta simular outro domínio antes do host real "${host}".`,
            };
          }
          const isIp = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.startsWith("[");
          const isLocal = host === "127.0.0.1" || host === "localhost" || host.startsWith("192.168.") || host.startsWith("10.");
          if (isIp && !isLocal && /(login|signin|auth|verify|wallet|bank|password|sso)/i.test(urlObj.pathname + urlObj.search)) {
            return {
              safe: false,
              detector: "heuristic",
              host,
              url: rawUrl,
              reason: "Página de login hospedada diretamente em endereço IP",
              detail: `Requisição de credenciais em IP público (${host}) sem domínio verificado.`,
            };
          }
          const base = getBaseDomain(host);
          const baseLabel = base.split(".")[0] || "";
          const normHost = normalizeLookalike(baseLabel);
          const labels = host.split(".").filter(Boolean);
          const partsCount = labels.length;
          const nonTldLabels = labels.length > 1 ? labels.slice(0, -1) : labels;
          const tokens = [];
          for (const lbl of nonTldLabels) {
            for (const tk of lbl.split(/[-_]+/)) {
              if (tk) tokens.push(tk);
            }
          }
          const hasAuthToken = tokens.some((tk) =>
            /^(login|signin|sign|auth|verify|secure|security|account|update|wallet|bank|support|billing|password|sso|recover|confirm)$/.test(tk)
          );

          for (const brand of PROTECTED_BRANDS) {
            if (isOfficialBrandDomain(host, brand)) continue;
            if (engine.disabledRules.has("brand:" + brand)) continue;
            if (brand === "github.com" && (host === "github.io" || host.endsWith(".github.io"))) continue;
            const brandLabel = brand.split(".")[0];
            if (partsCount >= 4 && host.includes(brandLabel) && /(login|secure|account|signin|verify)/i.test(host)) {
              return {
                safe: false,
                detector: "heuristic",
                host,
                url: rawUrl,
                reason: `Subdomínio suspeito imitando ${brand}`,
                detail: `O domínio real "${base}" usa o nome "${brandLabel}" nos subdomínios.`,
              };
            }
            const lookalikeChanged = normHost !== baseLabel;
            const dist = levenshtein(normHost, brandLabel);
            if ((lookalikeChanged && normHost === brandLabel) || (brandLabel.length >= 5 && dist <= 1 && (dist > 0 || lookalikeChanged))) {
              return {
                safe: false,
                detector: "heuristic",
                host,
                url: rawUrl,
                reason: `Typosquatting provável de ${brand}`,
                detail: `Domínio "${base}" é visualmente quase idêntico a "${brand}".`,
              };
            }
            if (brandLabel.length >= 4) {
              for (const tok of tokens) {
                const normTok = normalizeLookalike(tok);
                const tokLookalike = normTok !== tok;
                const tokDist = tok.length >= 4 ? levenshtein(normTok, brandLabel) : 99;
                if (
                  (normTok === brandLabel && (tokLookalike || hasAuthToken || baseLabel.includes("-") || partsCount >= 3)) ||
                  (brandLabel.length >= 5 && tokDist <= 1 && (tokLookalike || hasAuthToken))
                ) {
                  return {
                    safe: false,
                    detector: "heuristic",
                    host,
                    url: rawUrl,
                    reason: `Domínio suspeito imitando ${brand}`,
                    detail: `O token "${tok}" em "${host}" tenta se passar por "${brand}".`,
                  };
                }
              }
            }
          }
        }

        return { safe: true };
      },

      stripTrackingParams(rawUrl) {
        if (!engine.detectors.queryStrip) return { changed: false, url: rawUrl, removed: [] };
        let u;
        try { u = new URL(rawUrl); } catch (_) { return { changed: false, url: rawUrl, removed: [] }; }
        const host = normalizeHost(u.hostname);
        if (matchSuffix(host, engine.allowedSites)) return { changed: false, url: rawUrl, removed: [] };
        if (!u.search || u.search.length <= 1) return { changed: false, url: rawUrl, removed: [] };

        const removed = [];
        for (const p of DEFAULT_TRACKING_PARAMS) {
          if (engine.disabledRules.has("param:" + p)) continue;
          if (u.searchParams.has(p)) {
            u.searchParams.delete(p);
            removed.push(p);
          }
        }
        if (removed.length === 0) return { changed: false, url: rawUrl, removed: [] };
        return { changed: true, url: u.toString(), removed };
      },

      resolveBrowserWindow(browser) {
        if (!browser) return null;
        try {
          if (browser.ownerGlobal && typeof browser.ownerGlobal.__rkoonRenderPhishingInterstitial === "function") {
            return browser.ownerGlobal;
          }
        } catch (_) {}
        try {
          const dv = browser.ownerDocument && browser.ownerDocument.defaultView;
          if (dv && typeof dv.__rkoonRenderPhishingInterstitial === "function") {
            return dv;
          }
        } catch (_) {}
        try {
          const en = Services.wm.getEnumerator("navigator:browser");
          while (en.hasMoreElements()) {
            const w = en.getNext();
            if (w && w.gBrowser) {
              const tab = typeof w.gBrowser.getTabForBrowser === "function" ? w.gBrowser.getTabForBrowser(browser) : null;
              if (tab || w.gBrowser.selectedBrowser === browser) return w;
            }
          }
        } catch (_) {}
        try {
          return Services.wm.getMostRecentWindow("navigator:browser");
        } catch (_) {
          return null;
        }
      },

      showInterstitialInBrowser(browser, info) {
        if (!browser) return;
        engine.tabWarnings.set(browser, info);
        try {
          const win = engine.resolveBrowserWindow(browser);
          if (win && typeof win.__rkoonRenderPhishingInterstitial === "function") {
            win.__rkoonRenderPhishingInterstitial(browser, info);
          }
        } catch (e) {
          log("ERROR showInterstitialInBrowser: " + e);
        }
      },

      observe(subject, topic) {
        if (topic !== "http-on-modify-request") return;
        let channel;
        try { channel = subject.QueryInterface(Ci.nsIHttpChannel); } catch (_) { return; }
        const loadInfo = channel.loadInfo;
        if (!loadInfo) return;

        const extType = loadInfo.externalContentPolicyType;
        if (extType !== Ci.nsIContentPolicy.TYPE_DOCUMENT) {
          if (loadInfo.triggeringPrincipal && loadInfo.triggeringPrincipal.isSystemPrincipal) return;
        }

        let url = "";
        let reqHost = "";
        let scheme = "";
        try {
          url = channel.URI.spec || "";
          reqHost = normalizeHost(channel.URI.host);
          scheme = String(channel.URI.scheme || "").toLowerCase();
        } catch (_) {
          return;
        }
        if (!url || !reqHost || (scheme !== "http" && scheme !== "https")) return;

        let topBrowser = null;
        try {
          const bc = loadInfo.browsingContext || loadInfo.targetBrowsingContext;
          if (bc && bc.top && bc.top.embedderElement) {
            topBrowser = bc.top.embedderElement;
          }
        } catch (_) {}
        if (!topBrowser) {
          try {
            const lc =
              channel.notificationCallbacks?.getInterface(Ci.nsILoadContext) ||
              channel.loadGroup?.notificationCallbacks?.getInterface(Ci.nsILoadContext);
            if (lc) {
              topBrowser = lc.topFrameElement || null;
              if (!topBrowser && lc.associatedWindow) {
                const topWin = lc.associatedWindow.top;
                if (topWin?.docShell?.chromeEventHandler) {
                  topBrowser = topWin.docShell.chromeEventHandler;
                }
              }
            }
          } catch (_) {}
        }

        // Top-level document checks: Phishing + Tracking query-param strip
        if (extType === Ci.nsIContentPolicy.TYPE_DOCUMENT) {
          let evalUrl = url;
          try {
            const up = channel.URI.userPass || channel.originalURI?.userPass || "";
            if (up) {
              const uCheck = new URL(url);
              if (!uCheck.username && !uCheck.password) {
                const [uPart, ...pParts] = up.split(":");
                uCheck.username = uPart || "user";
                if (pParts.length) uCheck.password = pParts.join(":");
                evalUrl = uCheck.toString();
              }
            }
          } catch (_) {}

          const verdict = engine.evaluateUrl(evalUrl);
          if (!verdict.safe) {
            verdict.createdAt = Date.now();
            try { channel.cancel(Cr.NS_ERROR_ABORT); } catch (_) {}
            engine.blockedPhishCount += 1;
            log(`PHISHING BLOCKED [${verdict.detector}]: ${evalUrl} (${verdict.reason})`);
            if (!topBrowser) {
              try {
                const win = Services.wm.getMostRecentWindow("navigator:browser");
                if (win && win.gBrowser) topBrowser = win.gBrowser.selectedBrowser;
              } catch (_) {}
            }
            if (topBrowser) {
              Services.tm.dispatchToMainThread(() => {
                engine.showInterstitialInBrowser(topBrowser, verdict);
                try {
                  const win = engine.resolveBrowserWindow(topBrowser);
                  const blankUri = Services.io.newURI("about:blank");
                  const loadOpts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
                  if (typeof topBrowser.loadURI === "function") topBrowser.loadURI(blankUri, loadOpts);
                  else win?.gBrowser?.loadURI(blankUri, loadOpts);
                } catch (_) {}
              });
            }
            dispatchChanged();
            return;
          }

          const stripped = engine.stripTrackingParams(url);
          if (stripped.changed) {
            try {
              const newUri = Services.io.newURI(stripped.url);
              channel.redirectTo(newUri);
              engine.strippedParamCount += stripped.removed.length;
              log(`QUERY STRIP (${stripped.removed.join(",")}): ${reqHost}`);
              dispatchChanged();
            } catch (_) {}
          }
          return;
        }

        // Subresource Tracker Detector
        if (engine.detectors.trackerDetector) {
          let pageHost = "";
          try {
            if (loadInfo.loadingPrincipal && loadInfo.loadingPrincipal.URI) {
              pageHost = normalizeHost(loadInfo.loadingPrincipal.URI.host);
            } else if (loadInfo.triggeringPrincipal && loadInfo.triggeringPrincipal.URI) {
              pageHost = normalizeHost(loadInfo.triggeringPrincipal.URI.host);
            }
          } catch (_) {}
          if (pageHost && matchSuffix(pageHost, engine.allowedSites)) return;

          const is3p = !!(pageHost && getBaseDomain(pageHost) !== getBaseDomain(reqHost));
          for (const rule of TRACKER_RULES) {
            if (engine.disabledRules.has(rule.id)) continue;
            if (rule.test(url, reqHost, is3p)) {
              try {
                channel.cancel(Cr.NS_ERROR_ABORT);
                engine.blockedTrackerCount += 1;
                log(`TRACKER BLOCKED [${rule.id}]: ${reqHost} on ${pageHost || "n/a"}`);
                dispatchChanged();
              } catch (_) {}
              return;
            }
          }
        }
      },
    };

    engine.loadState();
    try {
      Services.obs.addObserver(engine, "http-on-modify-request", false);
      log("OK: Security detectors (Phishing + Tracker + QueryStrip) registered");
    } catch (e) {
      log("ERROR registering security-detectors observer: " + e);
    }

    shared.__rkoonDetectorsEngine = engine;
    return engine;
  }

  function initWindow() {
    const engine = getEngine();
    const tabbox = document.getElementById("tabbrowser-tabbox") || document.getElementById("browser");
    if (!tabbox || document.getElementById("rkoon-phishing-interstitial")) return;

    const overlay = el("div", { id: "rkoon-phishing-interstitial", hidden: "true" });
    tabbox.appendChild(overlay);

    function hideOverlay() {
      overlay.setAttribute("hidden", "true");
      clearNode(overlay);
    }

    function renderOverlayForBrowser(browser) {
      const info = engine.tabWarnings.get(browser);
      if (!info) {
        hideOverlay();
        return;
      }
      clearNode(overlay);
      const card = el("div", { className: "rkph-card" }, overlay);
      el("div", { className: "rkph-badge", text: `rKoon Anti-Phishing · ${info.detector}` }, card);
      el("h2", { className: "rkph-title", text: info.reason || "Navegação suspeita bloqueada localmente" }, card);
      el("p", { className: "rkph-url", text: info.url || "" }, card);
      el("p", { className: "rkph-desc", text: info.detail || "Esta página acionou os detectores locais de segurança sem enviar sua URL a nenhum servidor remoto." }, card);

      const actions = el("div", { className: "rkph-actions" }, card);

      const loadInBrowser = (targetUrl) => {
        const uri = Services.io.newURI(targetUrl);
        const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
        if (typeof browser.loadURI === "function") browser.loadURI(uri, opts);
        else gBrowser.loadURI(uri, opts);
      };

      const backBtn = el("button", {
        className: "rkph-btn rkph-btn-primary",
        type: "button",
        text: "Voltar em Segurança",
      }, actions);
      backBtn.addEventListener("click", () => {
        engine.tabWarnings.delete(browser);
        hideOverlay();
        try {
          if (browser.canGoBack) browser.goBack();
          else loadInBrowser("about:newtab");
        } catch (_) {}
      });

      const allowSiteBtn = el("button", {
        className: "rkph-btn",
        type: "button",
        text: "Desabilitar para este site",
      }, actions);
      allowSiteBtn.addEventListener("click", () => {
        if (info.host) {
          engine.allowedSites.add(info.host);
          engine.saveState();
        }
        engine.tabWarnings.delete(browser);
        hideOverlay();
        try {
          loadInBrowser(info.url);
        } catch (_) {}
      });

      const disableDetBtn = el("button", {
        className: "rkph-btn",
        type: "button",
        text: `Desabilitar este detector (${info.detector})`,
      }, actions);
      disableDetBtn.addEventListener("click", () => {
        if (info.detector && info.detector in engine.detectors) {
          engine.detectors[info.detector] = false;
          engine.saveState();
        }
        engine.tabWarnings.delete(browser);
        hideOverlay();
        try {
          loadInBrowser(info.url);
        } catch (_) {}
      });

      const proceedBtn = el("button", {
        className: "rkph-btn rkph-btn-danger",
        type: "button",
        text: "Prosseguir (Só nesta sessão)",
      }, actions);
      proceedBtn.addEventListener("click", () => {
        if (info.host) engine.sessionBypassed.add(info.host);
        engine.tabWarnings.delete(browser);
        hideOverlay();
        try {
          loadInBrowser(info.url);
        } catch (_) {}
      });

      overlay.removeAttribute("hidden");
    }

    window.__rkoonRenderPhishingInterstitial = (browser, info) => {
      engine.tabWarnings.set(browser, info);
      if (gBrowser && gBrowser.selectedBrowser === browser) {
        renderOverlayForBrowser(browser);
      }
    };

    if (typeof gBrowser !== "undefined") {
      gBrowser.tabContainer.addEventListener("TabSelect", () => {
        renderOverlayForBrowser(gBrowser.selectedBrowser);
      });
      gBrowser.addTabsProgressListener({
        onLocationChange(browser, _wp, request, uri, flags) {
          if (uri && uri.spec && uri.spec !== "about:blank") {
            const existing = engine.tabWarnings.get(browser);
            if (existing) {
              let reqStatus = 0;
              try { reqStatus = request ? request.status : 0; } catch (_) {}
              const isErrPage =
                !!(flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_ERROR_PAGE) ||
                uri.spec.startsWith("about:neterror") ||
                reqStatus === Cr.NS_ERROR_ABORT;
              let sameTarget = existing.url === uri.spec;
              if (!sameTarget && isErrPage) {
                try {
                  const u1 = new URL(existing.url);
                  const u2 = new URL(uri.spec);
                  if (u1.hostname === u2.hostname && u1.port === u2.port && u1.pathname === u2.pathname) {
                    sameTarget = true;
                  }
                } catch (_) {}
              }
              if (!isErrPage && !sameTarget && Date.now() - (existing.createdAt || 0) > 400) {
                engine.tabWarnings.delete(browser);
                if (browser === gBrowser.selectedBrowser) hideOverlay();
              } else if (browser === gBrowser.selectedBrowser) {
                renderOverlayForBrowser(browser);
              }
            }
          }
        },
      });
    }

    window.rKoonDetectors = {
      get enabled() { return engine.phishingEnabled; },
      evaluateUrl: (u) => engine.evaluateUrl(u),
      stripTrackingParams: (u) => engine.stripTrackingParams(u),
      getState: () => ({
        phishingEnabled: engine.phishingEnabled,
        detectors: { ...engine.detectors },
        allowedSites: Array.from(engine.allowedSites).sort(),
        sessionBypassed: Array.from(engine.sessionBypassed).sort(),
        disabledRules: Array.from(engine.disabledRules).sort(),
        customPhishDomains: Array.from(engine.customPhishDomains).sort(),
        blockedPhishCount: engine.blockedPhishCount,
        blockedTrackerCount: engine.blockedTrackerCount,
        strippedParamCount: engine.strippedParamCount,
        trackingParams: DEFAULT_TRACKING_PARAMS.slice(),
        trackerRules: TRACKER_RULES.map((r) => ({ id: r.id, label: r.label, enabled: !engine.disabledRules.has(r.id) })),
      }),
      setEnabled: (v) => {
        engine.phishingEnabled = !!v;
        engine.saveState();
      },
      setPhishingEnabled: (v) => {
        engine.phishingEnabled = !!v;
        engine.saveState();
      },
      setDetectorEnabled: (id, v) => {
        if (id in engine.detectors) {
          engine.detectors[id] = !!v;
          engine.saveState();
        }
      },
      isSiteAllowed: (host) => !!matchSuffix(normalizeHost(host), engine.allowedSites),
      allowSite: (host) => {
        const h = normalizeHost(host);
        if (!h) return;
        engine.allowedSites.add(h);
        engine.saveState();
      },
      removeAllowedSite: (host) => {
        engine.allowedSites.delete(normalizeHost(host));
        engine.saveState();
      },
      bypassSession: (host) => {
        const h = normalizeHost(host);
        if (h) engine.sessionBypassed.add(h);
        dispatchChanged();
      },
      disableRule: (ruleKey) => {
        if (!ruleKey) return;
        engine.disabledRules.add(String(ruleKey));
        engine.saveState();
      },
      enableRule: (ruleKey) => {
        engine.disabledRules.delete(String(ruleKey));
        engine.saveState();
      },
      addPhishDomain: (dom) => {
        const d = normalizeHost(dom);
        if (d) {
          engine.customPhishDomains.add(d);
          engine.saveState();
        }
      },
      removePhishDomain: (dom) => {
        engine.customPhishDomains.delete(normalizeHost(dom));
        engine.saveState();
      },
    };
  }

  initWindow();
})();
