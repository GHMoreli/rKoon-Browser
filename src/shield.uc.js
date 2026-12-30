// rKoon Browser — AdGuard + Full ABP Rule Engine, Progressive Security Levels & Privacy Shield (safe DOM only)
(function () {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const PREF_ENABLED = "extensions.rkoon.shieldEnabled";
  const PREF_ALLOWLIST = "extensions.rkoon.shieldAllowlist";
  const PREF_TOTAL = "extensions.rkoon.shieldTotalBlocked";
  const PREF_LEVEL = "extensions.rkoon.securityLevel";

  const FILTER_SOURCES = [
    { id: "adguard-dns", name: "AdGuard DNS Filter", url: "https://adguardteam.github.io/AdGuardSDNSFilter/Filters/filter.txt" },
    { id: "adguard-tracking", name: "AdGuard Tracking Protection", url: "https://filters.adtidy.org/extension/firefox/filters/3.txt" },
  ];

  const DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
  const SIMPLE_ABP_RE = /^(@@)?\|\|([a-z0-9.-]+)\^?$/;
  const HOSTS_RE = /^(?:0\.0\.0\.0|127\.0\.0\.1)\s+([a-z0-9.-]+)$/;

  const shared = Cu.getGlobalForObject(Services);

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

  function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function icon(name, size) {
    if (window.rKoonIcons) return window.rKoonIcons.render(name, size || 16);
    return el("span", { text: "•" });
  }

  function log(msg) {
    try { if (window.__rkoonLog) window.__rkoonLog(msg); } catch (_) {}
  }

  function normalizeHost(host) {
    return String(host || "").toLowerCase().trim().replace(/\.+$/, "");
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

  function isPrivateWin(win) {
    try {
      if (typeof PrivateBrowsingUtils !== "undefined" && PrivateBrowsingUtils.isWindowPrivate) {
        return PrivateBrowsingUtils.isWindowPrivate(win);
      }
      const mod = ChromeUtils.importESModule("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");
      return mod.PrivateBrowsingUtils.isWindowPrivate(win);
    } catch (_) {
      return false;
    }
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

  function hostMatchesTarget(host, target) {
    const h = normalizeHost(host);
    const t = normalizeHost(target);
    if (!h || !t) return false;
    return h === t || h.endsWith("." + t);
  }

  function getBaseDomain(host) {
    const h = normalizeHost(host);
    if (!h) return "";
    const parts = h.split(".").filter(Boolean);
    if (parts.length <= 2) return h;
    const sld = parts[parts.length - 2];
    if (sld.length <= 3 && parts[parts.length - 1].length === 2 && parts.length >= 3) {
      return parts.slice(-3).join(".");
    }
    return parts.slice(-2).join(".");
  }

  function mapContentType(extType) {
    const CP = Ci.nsIContentPolicy;
    switch (extType) {
      case CP.TYPE_SCRIPT: return "script";
      case CP.TYPE_IMAGE:
      case CP.TYPE_IMAGESET: return "image";
      case CP.TYPE_STYLESHEET: return "stylesheet";
      case CP.TYPE_XMLHTTPREQUEST:
      case CP.TYPE_FETCH:
      case CP.TYPE_BEACON: return "xmlhttprequest";
      case CP.TYPE_SUBDOCUMENT: return "subdocument";
      case CP.TYPE_FONT: return "font";
      case CP.TYPE_MEDIA: return "media";
      case CP.TYPE_WEBSOCKET: return "websocket";
      default: return "other";
    }
  }

  function isAbpSepChar(ch) {
    if (!ch) return true;
    const code = ch.charCodeAt(0);
    // Not [a-zA-Z0-9_.%-]
    if (code >= 97 && code <= 122) return false;
    if (code >= 65 && code <= 90) return false;
    if (code >= 48 && code <= 57) return false;
    if (code === 95 || code === 46 || code === 37 || code === 45) return false;
    return true;
  }

  function matchPartAt(str, idx, part) {
    if (!part) return idx;
    if (!part.includes("^")) {
      return str.startsWith(part, idx) ? idx + part.length : -1;
    }
    const segs = part.split("^");
    let pos = idx;
    if (segs[0]) {
      if (!str.startsWith(segs[0], pos)) return -1;
      pos += segs[0].length;
    }
    for (let i = 1; i < segs.length; i++) {
      if (pos >= str.length) {
        for (let k = i; k < segs.length; k++) {
          if (segs[k]) return -1;
        }
        return str.length;
      }
      if (!isAbpSepChar(str[pos])) return -1;
      pos += 1;
      if (segs[i]) {
        if (!str.startsWith(segs[i], pos)) return -1;
        pos += segs[i].length;
      }
    }
    return pos;
  }

  function matchPartsLinear(str, parts, startAnchored, endAnchored) {
    if (parts.length === 0) return true;
    let pos = 0;
    let startIdx = 0;
    if (startAnchored) {
      const next = matchPartAt(str, 0, parts[0]);
      if (next === -1) return false;
      pos = next;
      startIdx = 1;
      if (parts.length === 1) {
        return endAnchored ? pos === str.length : true;
      }
    }
    for (let i = startIdx; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;
      const isLast = i === parts.length - 1;
      let matchedEnd = -1;
      if (isLast && endAnchored) {
        for (let j = pos; j <= str.length; j++) {
          if (matchPartAt(str, j, part) === str.length) {
            matchedEnd = str.length;
            break;
          }
        }
      } else {
        for (let j = pos; j <= str.length; j++) {
          const res = matchPartAt(str, j, part);
          if (res !== -1) {
            matchedEnd = res;
            break;
          }
        }
      }
      if (matchedEnd === -1) return false;
      pos = matchedEnd;
    }
    return true;
  }

  function compileGlobMatcher(pattern) {
    let p = String(pattern || "").toLowerCase().replace(/\*+/g, "*");
    const isDomainAnchor = p.startsWith("||");
    let startAnchored = false;
    let endAnchored = false;

    if (isDomainAnchor) {
      p = p.slice(2);
      startAnchored = true;
    } else if (p.startsWith("|")) {
      p = p.slice(1);
      startAnchored = true;
    }
    if (p.endsWith("|")) {
      p = p.slice(0, -1);
      endAnchored = true;
    }
    if (!p) return null;

    const parts = p.split("*");
    const hasExplicitPort = isDomainAnchor && /^[^/?^]+:\d+/.test(p);

    return (rawUrl) => {
      const u = String(rawUrl || "").toLowerCase();
      if (!isDomainAnchor) {
        return matchPartsLinear(u, parts, startAnchored, endAnchored);
      }
      const schemeEnd = u.indexOf("://");
      if (schemeEnd === -1) return false;
      const afterScheme = u.slice(schemeEnd + 3);
      const candidates = [afterScheme];
      if (!hasExplicitPort) {
        const noPort = afterScheme.replace(/^([^/?#]+):\d+/, "$1");
        if (noPort !== afterScheme) candidates.push(noPort);
      }
      for (const cand of candidates) {
        const authEnd = cand.search(/[/?#]/);
        const auth = authEnd === -1 ? cand : cand.slice(0, authEnd);
        if (matchPartsLinear(cand, parts, true, endAnchored)) return true;
        let dotIdx = auth.indexOf(".");
        while (dotIdx !== -1) {
          const sub = cand.slice(dotIdx + 1);
          if (matchPartsLinear(sub, parts, true, endAnchored)) return true;
          dotIdx = auth.indexOf(".", dotIdx + 1);
        }
      }
      return false;
    };
  }

  function parseABPRule(rawLine) {
    const raw = String(rawLine || "").trim();
    if (!raw || raw[0] === "!" || raw[0] === "[") return null;

    // Cosmetic rule: domain1,domain2##selector or #@#.selector
    const excCosmIdx = raw.indexOf("#@#");
    const cosmIdx = excCosmIdx === -1 ? raw.indexOf("##") : -1;
    if (excCosmIdx !== -1 || cosmIdx !== -1) {
      const isExc = excCosmIdx !== -1;
      const idx = isExc ? excCosmIdx : cosmIdx;
      const sepLen = isExc ? 3 : 2;
      const domPart = raw.slice(0, idx).trim();
      const selector = raw.slice(idx + sepLen).trim();
      if (!selector || selector.includes("{") || selector.includes("}")) return null;
      const includeDomains = [];
      const excludeDomains = [];
      if (domPart) {
        for (const d of domPart.split(",")) {
          const dt = d.trim().toLowerCase();
          if (!dt) continue;
          if (dt.startsWith("~")) excludeDomains.push(dt.slice(1));
          else includeDomains.push(dt);
        }
      }
      return {
        kind: "cosmetic",
        raw,
        isException: isExc,
        selector,
        includeDomains,
        excludeDomains,
      };
    }

    // Network rule
    let body = raw;
    let isException = false;
    if (body.startsWith("@@")) {
      isException = true;
      body = body.slice(2);
    }

    let pattern = body;
    let optionsStr = "";
    const dollarIdx = body.lastIndexOf("$");
    if (dollarIdx !== -1) {
      const after = body.slice(dollarIdx + 1);
      if (after && !after.includes("/")) {
        pattern = body.slice(0, dollarIdx);
        optionsStr = after;
      }
    }
    // Reject empty or malformed anchor-only rules (e.g. "||", "@@", "$script", "||^")
    const strippedCheck = pattern.replace(/[*^|]/g, "").trim();
    if (!pattern || pattern === "||" || pattern === "|" || pattern === "^" || pattern === "||^" || pattern === "*") {
      return null;
    }
    if (pattern.startsWith("||")) {
      const afterAnchor = pattern.slice(2);
      if (afterAnchor.replace(/[*^/|]/g, "").length < 2) return null;
    } else if (strippedCheck.length < 3) {
      return null;
    }

    const opts = {
      thirdParty: null, // true, false, null
      types: null, // Set of types or null
      negTypes: null,
      includeDomains: [],
      excludeDomains: [],
      important: false,
    };

    if (optionsStr) {
      for (const token of optionsStr.split(",")) {
        const t = token.trim().toLowerCase();
        if (!t) continue;
        if (t === "third-party" || t === "3p") opts.thirdParty = true;
        else if (t === "~third-party" || t === "1p" || t === "first-party") opts.thirdParty = false;
        else if (t === "important") opts.important = true;
        else if (t.startsWith("domain=")) {
          for (const dom of t.slice(7).split("|")) {
            const dt = dom.trim();
            if (!dt) continue;
            if (dt.startsWith("~")) opts.excludeDomains.push(dt.slice(1));
            else opts.includeDomains.push(dt);
          }
        } else {
          const isNeg = t.startsWith("~");
          const clean = isNeg ? t.slice(1) : t;
          const mapped = clean === "xhr" ? "xmlhttprequest" : clean === "frame" ? "subdocument" : clean;
          if (["script", "image", "stylesheet", "xmlhttprequest", "subdocument", "font", "media", "websocket", "other"].includes(mapped)) {
            if (isNeg) {
              if (!opts.negTypes) opts.negTypes = new Set();
              opts.negTypes.add(mapped);
            } else {
              if (!opts.types) opts.types = new Set();
              opts.types.add(mapped);
            }
          }
        }
      }
    }

    // Fast path for pure domain anchor without options
    if (!optionsStr) {
      const m = SIMPLE_ABP_RE.exec(raw);
      if (m) {
        const dom = m[2].toLowerCase().replace(/^\.+|\.+$/g, "");
        if (DOMAIN_RE.test(dom)) {
          return { kind: "domain", raw, isException, domain: dom };
        }
      }
    }

    let domainHint = null;
    if (pattern.startsWith("||")) {
      const rest = pattern.slice(2).split(/[/?^*]/)[0].split(":")[0].toLowerCase().replace(/\.+$/, "");
      if (DOMAIN_RE.test(rest)) domainHint = rest;
    }

    const matcher = compileGlobMatcher(pattern);
    if (!matcher) return null;

    return {
      kind: "network",
      raw,
      isException,
      pattern,
      domainHint,
      matcher,
      opts,
    };
  }

  function matchNetworkRule(rule, ctx) {
    if (rule.domainHint && !hostMatchesTarget(ctx.reqHost, rule.domainHint)) return false;
    const o = rule.opts;
    if (o.thirdParty !== null && o.thirdParty !== ctx.isThirdParty) return false;
    if (o.types && !o.types.has(ctx.reqType)) return false;
    if (o.negTypes && o.negTypes.has(ctx.reqType)) return false;
    if (o.excludeDomains.length && o.excludeDomains.some((d) => hostMatchesTarget(ctx.pageHost, d))) return false;
    if (o.includeDomains.length && !o.includeDomains.some((d) => hostMatchesTarget(ctx.pageHost, d))) return false;
    return rule.matcher(ctx.url);
  }

  function parseFilterText(text, blockedSet, excSet, extraNetworkRules, extraExceptions, cosmeticRules, cosmeticExceptions) {
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const s = lines[i].trim();
      if (!s || s[0] === "!" || s[0] === "[") continue;
      if (s[0] === "#" && !s.startsWith("##") && !s.startsWith("#@#")) continue;
      const m2 = HOSTS_RE.exec(s);
      if (m2) {
        const dom = m2[1].toLowerCase().replace(/^\.+|\.+$/g, "");
        if (dom !== "localhost" && dom !== "localhost.localdomain" && DOMAIN_RE.test(dom)) {
          blockedSet.add(dom);
        }
        continue;
      }
      const parsed = parseABPRule(s);
      if (!parsed) continue;
      if (parsed.kind === "domain") {
        if (parsed.isException) excSet.add(parsed.domain);
        else blockedSet.add(parsed.domain);
      } else if (parsed.kind === "network" && extraNetworkRules) {
        if (parsed.isException) extraExceptions.push(parsed);
        else extraNetworkRules.push(parsed);
      } else if (parsed.kind === "cosmetic" && cosmeticRules) {
        if (parsed.isException) cosmeticExceptions.push(parsed);
        else cosmeticRules.push(parsed);
      }
    }
  }

  function dispatchSecurityChanged() {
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

  const SECURITY_LEVELS = {
    exposed: {
      label: "Exposto",
      desc: "100% aberto: todos os anúncios, cookies e recursos ativos.",
      adguard: false,
      prefs: {
        "privacy.trackingprotection.enabled": false,
        "privacy.trackingprotection.socialtracking.enabled": false,
        "privacy.trackingprotection.cryptomining.enabled": false,
        "privacy.trackingprotection.fingerprinting.enabled": false,
        "network.cookie.cookieBehavior": 0,
        "dom.security.https_first": false,
        "dom.security.https_only_mode": false,
        "privacy.globalprivacycontrol.enabled": false,
        "privacy.resistFingerprinting": false,
        "privacy.resistFingerprinting.letterboxing": false,
        "media.peerconnection.enabled": true,
        "media.peerconnection.ice.proxy_only_if_behind_proxy": false,
        "media.peerconnection.ice.default_address_only": false,
        "network.http.sendRefererHeader": 2,
        "beacon.enabled": true,
        "network.http.referer.XOriginTrimmingPolicy": 0,
      },
    },
    balanced: {
      label: "Equilibrado",
      desc: "AdGuard + ETP padrão preservando compatibilidade e usabilidade diária.",
      adguard: true,
      prefs: {
        "privacy.trackingprotection.enabled": true,
        "privacy.trackingprotection.socialtracking.enabled": true,
        "privacy.trackingprotection.cryptomining.enabled": true,
        "privacy.trackingprotection.fingerprinting.enabled": false,
        "network.cookie.cookieBehavior": 5,
        "dom.security.https_first": true,
        "dom.security.https_only_mode": false,
        "privacy.globalprivacycontrol.enabled": true,
        "privacy.resistFingerprinting": false,
        "privacy.resistFingerprinting.letterboxing": false,
        "media.peerconnection.enabled": true,
        "media.peerconnection.ice.proxy_only_if_behind_proxy": true,
        "media.peerconnection.ice.default_address_only": true,
        "network.http.sendRefererHeader": 2,
        "beacon.enabled": false,
        "network.http.referer.XOriginTrimmingPolicy": 1,
      },
    },
    shielded: {
      label: "Blindado",
      desc: "ETP estrito + WebRTC bloqueado + HTTPS-Only + zero beacons.",
      adguard: true,
      prefs: {
        "privacy.trackingprotection.enabled": true,
        "privacy.trackingprotection.socialtracking.enabled": true,
        "privacy.trackingprotection.cryptomining.enabled": true,
        "privacy.trackingprotection.fingerprinting.enabled": true,
        "network.cookie.cookieBehavior": 5,
        "dom.security.https_first": true,
        "dom.security.https_only_mode": true,
        "privacy.globalprivacycontrol.enabled": true,
        "privacy.resistFingerprinting": false,
        "privacy.resistFingerprinting.letterboxing": false,
        "media.peerconnection.enabled": false,
        "media.peerconnection.ice.proxy_only_if_behind_proxy": true,
        "media.peerconnection.ice.default_address_only": true,
        "network.http.sendRefererHeader": 1,
        "beacon.enabled": false,
        "network.http.referer.XOriginTrimmingPolicy": 2,
      },
    },
    ghost: {
      label: "Fantasma",
      desc: "Stealth máximo: RFP + letterboxing + en-US + WebRTC off + HTTPS-Only.",
      adguard: true,
      prefs: {
        "privacy.trackingprotection.enabled": true,
        "privacy.trackingprotection.socialtracking.enabled": true,
        "privacy.trackingprotection.cryptomining.enabled": true,
        "privacy.trackingprotection.fingerprinting.enabled": true,
        "network.cookie.cookieBehavior": 5,
        "dom.security.https_first": true,
        "dom.security.https_only_mode": true,
        "privacy.globalprivacycontrol.enabled": true,
        "privacy.resistFingerprinting": true,
        "privacy.resistFingerprinting.letterboxing": true,
        "media.peerconnection.enabled": false,
        "media.peerconnection.ice.proxy_only_if_behind_proxy": true,
        "media.peerconnection.ice.default_address_only": true,
        "network.http.sendRefererHeader": 1,
        "beacon.enabled": false,
        "network.http.referer.XOriginTrimmingPolicy": 2,
        "intl.accept_languages": "en-US, en",
        "javascript.use_us_english_locale": true,
      },
    },
  };

  function getEngine() {
    if (shared.__rkoonShieldEngine) return shared.__rkoonShieldEngine;

    const defaultCustomRules = [
      "! Regras e exceções personalizadas do rKoon Shield (sintaxe AdGuard / ABP)",
      "! Exemplos: ||tracker.exemplo^$third-party  |  @@||site-confiavel.com^  |  exemplo.com##.ad-banner",
    ];

    const engine = {
      loaded: false,
      updatedAt: "",
      blocked: new Set(),
      exceptions: new Set(),
      allowlist: new Set(),
      disabledRules: new Set(),
      lists: [
        { id: "adguard-dns", name: "AdGuard DNS Filter", enabled: true, builtIn: true, count: 0 },
        { id: "adguard-tracking", name: "AdGuard Tracking Protection", enabled: true, builtIn: true, count: 0 },
        { id: "custom-rules", name: "Regras Personalizadas & Exceções", enabled: true, builtIn: false, count: 0 },
      ],
      customRawRules: [], // Array<{ raw, enabled }>
      customBlockedDomains: new Set(),
      customExceptionDomains: new Set(),
      customNetworkRules: [],
      customNetworkExceptions: [],
      cosmeticRules: [],
      cosmeticExceptions: [],
      customMutationCount: 0,
      enabled: true,
      totalBlocked: 0,
      loggedSamples: 0,
      tabStats: new WeakMap(),
      listeners: new Set(),

      readPrefs() {
        try { engine.enabled = Services.prefs.getBoolPref(PREF_ENABLED, true); } catch (_) { engine.enabled = true; }
        try { engine.totalBlocked = Services.prefs.getIntPref(PREF_TOTAL, 0); } catch (_) { engine.totalBlocked = 0; }
        try {
          const arr = JSON.parse(Services.prefs.getStringPref(PREF_ALLOWLIST, "[]"));
          engine.allowlist = new Set(Array.isArray(arr) ? arr.map((x) => String(x).toLowerCase().trim()).filter(Boolean) : []);
        } catch (_) {
          engine.allowlist = new Set();
        }
      },

      saveAllowlist() {
        try {
          Services.prefs.setStringPref(PREF_ALLOWLIST, JSON.stringify(Array.from(engine.allowlist).sort()));
        } catch (_) {}
        engine.syncSharedCosmeticData();
      },

      syncSharedCosmeticData() {
        try {
          if (Services.ppmm && Services.ppmm.sharedData) {
            Services.ppmm.sharedData.set("rKoon:cosmeticConfig", {
              enabled: !!engine.enabled,
              allowlist: Array.from(engine.allowlist),
              customExceptions: Array.from(engine.customExceptionDomains),
              rules: engine.cosmeticRules,
              exceptions: engine.cosmeticExceptions,
            });
            Services.ppmm.sharedData.flush();
          }
        } catch (e) {
          log("WARN syncSharedCosmeticData: " + e);
        }
      },

      getFiltersDir() {
        const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
        const dir = chrm.clone();
        dir.append("filters");
        if (!dir.exists()) dir.create(Ci.nsIFile.DIRECTORY_TYPE, 0o755);
        return dir;
      },

      getFiltersFilePath() {
        const f = engine.getFiltersDir();
        f.append("adguard-filters.json");
        return f.path;
      },

      getCustomRulesFilePath() {
        const f = engine.getFiltersDir();
        f.append("custom-rules.json");
        return f.path;
      },

      compileCustomRules() {
        engine.customBlockedDomains = new Set();
        engine.customExceptionDomains = new Set();
        engine.customNetworkRules = [];
        engine.customNetworkExceptions = [];
        engine.cosmeticRules = [];
        engine.cosmeticExceptions = [];

        const customListObj = engine.lists.find((l) => l.id === "custom-rules");
        const customEnabled = !customListObj || customListObj.enabled !== false;
        let activeCount = 0;

        if (customEnabled) {
          for (const item of engine.customRawRules) {
            if (!item || item.enabled === false) continue;
            const raw = String(item.raw || "").trim();
            if (!raw || raw[0] === "!" || raw[0] === "[") continue;
            if (engine.disabledRules.has(raw)) continue;
            const parsed = parseABPRule(raw);
            if (!parsed) continue;
            activeCount++;
            if (parsed.kind === "domain") {
              if (parsed.isException) engine.customExceptionDomains.add(parsed.domain);
              else engine.customBlockedDomains.add(parsed.domain);
            } else if (parsed.kind === "network") {
              if (parsed.isException) engine.customNetworkExceptions.push(parsed);
              else engine.customNetworkRules.push(parsed);
            } else if (parsed.kind === "cosmetic") {
              if (parsed.isException) engine.cosmeticExceptions.push(parsed);
              else engine.cosmeticRules.push(parsed);
            }
          }
        }
        if (customListObj) customListObj.count = activeCount;
        engine.syncSharedCosmeticData();
      },

      async saveCustomConfig() {
        const payload = {
          lists: engine.lists.map((l) => ({ id: l.id, name: l.name, enabled: l.enabled !== false, builtIn: !!l.builtIn })),
          disabledRules: Array.from(engine.disabledRules).sort(),
          rules: engine.customRawRules,
        };
        try {
          await IOUtils.writeUTF8(engine.getCustomRulesFilePath(), JSON.stringify(payload, null, 2));
        } catch (e) {
          log("ERROR saving custom-rules.json: " + e);
        }
      },

      async loadCustomConfig() {
        const preRules = engine.customRawRules.slice();
        const preMutation = engine.customMutationCount;
        try {
          const raw = await IOUtils.readUTF8(engine.getCustomRulesFilePath());
          const data = JSON.parse(raw);
          if (Array.isArray(data.lists)) {
            for (const savedList of data.lists) {
              const target = engine.lists.find((l) => l.id === savedList.id);
              if (target) target.enabled = savedList.enabled !== false;
            }
          }
          for (const dr of Array.isArray(data.disabledRules) ? data.disabledRules : []) {
            engine.disabledRules.add(dr);
          }
          if (Array.isArray(data.rules)) {
            const loaded = data.rules.map((r) =>
              typeof r === "string" ? { raw: r, enabled: true } : { raw: String(r.raw || ""), enabled: r.enabled !== false }
            );
            if (engine.customMutationCount === preMutation) {
              engine.customRawRules = loaded;
            } else {
              const existingSet = new Set(engine.customRawRules.map((r) => r.raw));
              for (const item of loaded) {
                if (item.raw && !existingSet.has(item.raw)) {
                  engine.customRawRules.push(item);
                  existingSet.add(item.raw);
                }
              }
            }
          }
        } catch (_) {
          if (engine.customMutationCount === preMutation && preRules.length === 0) {
            engine.customRawRules = defaultCustomRules.map((raw) => ({ raw, enabled: true }));
          }
        }
        engine.compileCustomRules();
        engine.notifyAll();
      },

      async loadFilters() {
        await engine.loadCustomConfig();
        try {
          const path = engine.getFiltersFilePath();
          const raw = await IOUtils.readUTF8(path);
          const data = JSON.parse(raw);
          engine.blocked = new Set(Array.isArray(data.domains) ? data.domains : []);
          engine.exceptions = new Set(Array.isArray(data.exceptions) ? data.exceptions : []);
          engine.updatedAt = data.updatedAt || "";
          const dnsList = engine.lists.find((l) => l.id === "adguard-dns");
          const trkList = engine.lists.find((l) => l.id === "adguard-tracking");
          if (dnsList) dnsList.count = engine.blocked.size;
          if (trkList) trkList.count = data.trackingCount || Math.round(engine.blocked.size * 0.28);
          engine.loaded = true;
          log(`OK: Shield loaded ${engine.blocked.size} AdGuard domains + ${engine.customRawRules.length} custom entries`);
          engine.notifyAll();
        } catch (e) {
          engine.loaded = false;
          log("WARN: Shield filter file missing/unreadable: " + e);
        }
      },

      async updateFilters() {
        const newBlocked = new Set();
        const newExc = new Set();
        let trackingCount = 0;
        for (const src of FILTER_SOURCES) {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 15000);
          try {
            const resp = await fetch(src.url, { cache: "no-store", signal: ctrl.signal });
            if (!resp.ok) throw new Error(`HTTP ${resp.status} em ${src.url}`);
            const text = await resp.text();
            const before = newBlocked.size;
            parseFilterText(text, newBlocked, newExc);
            if (src.id === "adguard-tracking") trackingCount = Math.max(0, newBlocked.size - before);
          } finally {
            clearTimeout(t);
          }
        }
        const now = new Date().toISOString();
        const payload = {
          updatedAt: now,
          sources: FILTER_SOURCES.map((s) => s.url),
          blockedCount: newBlocked.size,
          exceptionCount: newExc.size,
          trackingCount,
          domains: Array.from(newBlocked).sort(),
          exceptions: Array.from(newExc).sort(),
        };
        await IOUtils.writeUTF8(engine.getFiltersFilePath(), JSON.stringify(payload));
        engine.blocked = newBlocked;
        engine.exceptions = newExc;
        engine.updatedAt = now;
        engine.loaded = true;
        const dnsList = engine.lists.find((l) => l.id === "adguard-dns");
        const trkList = engine.lists.find((l) => l.id === "adguard-tracking");
        if (dnsList) dnsList.count = newBlocked.size;
        if (trkList) trkList.count = trackingCount;
        log(`OK: Shield updated -> ${newBlocked.size} AdGuard domains`);
        engine.notifyAll();
        return { blockedCount: newBlocked.size, exceptionCount: newExc.size, updatedAt: now };
      },

      isBuiltInListsEnabled() {
        const dns = engine.lists.find((l) => l.id === "adguard-dns");
        const trk = engine.lists.find((l) => l.id === "adguard-tracking");
        return (dns ? dns.enabled : true) || (trk ? trk.enabled : true);
      },

      getCosmeticSelectorsForHost(host) {
        if (!engine.enabled || !host) return [];
        const h = normalizeHost(host);
        if (!h) return [];
        if (matchSuffix(h, engine.allowlist)) return [];
        if (matchSuffix(h, engine.customExceptionDomains)) return [];

        const excSelectors = new Set();
        for (const r of engine.cosmeticExceptions) {
          if (r.includeDomains.length === 0 || r.includeDomains.some((d) => hostMatchesTarget(h, d))) {
            if (!r.excludeDomains.some((d) => hostMatchesTarget(h, d))) {
              excSelectors.add(r.selector);
            }
          }
        }
        const out = [];
        for (const r of engine.cosmeticRules) {
          if (excSelectors.has(r.selector)) continue;
          if (r.includeDomains.length === 0 || r.includeDomains.some((d) => hostMatchesTarget(h, d))) {
            if (!r.excludeDomains.some((d) => hostMatchesTarget(h, d))) {
              out.push(r.selector);
            }
          }
        }
        return out;
      },

      pushCosmeticToBrowser(browser, host) {
        try {
          if (!browser || !host) return;
          const actor = browser.browsingContext?.currentWindowGlobal?.getActor("RKoonShield");
          if (!actor) return;
          const selectors = engine.getCosmeticSelectorsForHost(host);
          actor.sendAsyncMessage("RKoonShield:ApplyCosmetic", { selectors });
        } catch (_) {}
      },

      pushCosmeticAllTabs() {
        try {
          const en = Services.wm.getEnumerator("navigator:browser");
          while (en.hasMoreElements()) {
            const w = en.getNext();
            for (const t of w.gBrowser.tabs) {
              const b = t.linkedBrowser;
              const uri = b && b.currentURI;
              if (uri && (uri.scheme === "http" || uri.scheme === "https") && uri.host) {
                engine.pushCosmeticToBrowser(b, uri.host);
              }
            }
          }
        } catch (_) {}
      },

      evaluateRequest(url, reqHost, pageHost, extType) {
        if (!engine.enabled) return { blocked: false, reason: "shield_disabled" };
        if (pageHost && matchSuffix(pageHost, engine.allowlist)) {
          return { blocked: false, reason: "site_allowlist" };
        }
        const reqType = mapContentType(extType);
        const isThirdParty = !!(pageHost && reqHost && getBaseDomain(pageHost) !== getBaseDomain(reqHost));
        const ctx = { url, reqHost, pageHost, reqType, isThirdParty };

        // 1. Custom ABP network exceptions (@@) take top priority
        if (reqHost && matchSuffix(reqHost, engine.customExceptionDomains)) {
          return { blocked: false, reason: "custom_domain_exception" };
        }
        for (const excRule of engine.customNetworkExceptions) {
          if (matchNetworkRule(excRule, ctx)) {
            return { blocked: false, reason: "custom_abp_exception", rule: excRule.raw };
          }
        }

        // 2. Custom ABP network blocking rules
        for (const netRule of engine.customNetworkRules) {
          if (matchNetworkRule(netRule, ctx)) {
            return { blocked: true, rule: netRule.raw, source: "custom-abp" };
          }
        }
        const customDomHit = reqHost ? matchSuffix(reqHost, engine.customBlockedDomains) : null;
        if (customDomHit && !engine.disabledRules.has("||" + customDomHit + "^")) {
          return { blocked: true, rule: "||" + customDomHit + "^", source: "custom-domain" };
        }

        // 3. Built-in AdGuard domain lists
        if (engine.loaded && engine.isBuiltInListsEnabled() && reqHost) {
          if (matchSuffix(reqHost, engine.exceptions)) {
            return { blocked: false, reason: "adguard_exception" };
          }
          const hit = matchSuffix(reqHost, engine.blocked);
          if (hit && !engine.disabledRules.has("||" + hit + "^") && !engine.disabledRules.has(hit)) {
            return { blocked: true, rule: "||" + hit + "^", source: "adguard" };
          }
        }

        return { blocked: false };
      },

      getTabStat(browser) {
        if (!browser) return { count: 0, domains: new Set(), rules: new Map() };
        let st = engine.tabStats.get(browser);
        if (!st) {
          st = { count: 0, domains: new Set(), rules: new Map() };
          engine.tabStats.set(browser, st);
        }
        return st;
      },

      resetTabStat(browser) {
        if (browser) engine.tabStats.set(browser, { count: 0, domains: new Set(), rules: new Map() });
      },

      notifyAll() {
        for (const fn of engine.listeners) {
          try { fn(); } catch (_) {}
        }
        dispatchSecurityChanged();
      },

      observe(subject, topic) {
        if (topic !== "http-on-modify-request") return;
        if (!engine.enabled) return;

        let channel;
        try { channel = subject.QueryInterface(Ci.nsIHttpChannel); } catch (_) { return; }
        const loadInfo = channel.loadInfo;
        if (!loadInfo) return;

        // Never block top-level document navigation in AdGuard Shield (phishing detector handles top-level docs)
        const extType = loadInfo.externalContentPolicyType;
        if (extType === Ci.nsIContentPolicy.TYPE_DOCUMENT) return;

        if (loadInfo.triggeringPrincipal && loadInfo.triggeringPrincipal.isSystemPrincipal) return;

        let reqHost = "";
        let url = "";
        try {
          reqHost = normalizeHost(channel.URI.host);
          url = channel.URI.spec || "";
        } catch (_) {
          return;
        }
        if (!reqHost || !reqHost.includes(".")) return;

        let pageHost = "";
        try {
          if (loadInfo.loadingPrincipal && loadInfo.loadingPrincipal.URI) {
            pageHost = normalizeHost(loadInfo.loadingPrincipal.URI.host);
          } else if (loadInfo.triggeringPrincipal && loadInfo.triggeringPrincipal.URI) {
            pageHost = normalizeHost(loadInfo.triggeringPrincipal.URI.host);
          } else if (channel.referrerInfo && channel.referrerInfo.originalReferrer) {
            pageHost = normalizeHost(channel.referrerInfo.originalReferrer.host);
          }
        } catch (_) {}

        const res = engine.evaluateRequest(url, reqHost, pageHost, extType);
        if (!res.blocked) return;

        try { channel.cancel(Cr.NS_ERROR_ABORT); } catch (_) { return; }

        engine.totalBlocked += 1;
        if (engine.totalBlocked % 5 === 0 || engine.totalBlocked < 25) {
          try { Services.prefs.setIntPref(PREF_TOTAL, engine.totalBlocked); } catch (_) {}
        }

        let topBrowser = null;
        try {
          const bc = loadInfo.browsingContext;
          if (bc && bc.top && bc.top.embedderElement) {
            topBrowser = bc.top.embedderElement;
          }
        } catch (_) {}

        if (topBrowser) {
          const st = engine.getTabStat(topBrowser);
          st.count += 1;
          if (st.domains.size < 40) st.domains.add(reqHost);
          if (st.rules.size < 40) st.rules.set(reqHost, res.rule || reqHost);
        }

        if (engine.loggedSamples < 10) {
          engine.loggedSamples += 1;
          log(`SHIELD BLOCKED: ${reqHost} (rule: ${res.rule}, page: ${pageHost || "n/a"})`);
        }
        engine.notifyAll();
      },
    };

    engine.readPrefs();
    try {
      if (!shared.__rkoonShieldActorRegistered) {
        shared.__rkoonShieldActorRegistered = true;
        ChromeUtils.registerWindowActor("RKoonShield", {
          child: {
            esModuleURI: "resource://rkoon/RKoonShieldChild.sys.mjs",
            events: {
              DOMContentLoaded: { capture: true },
              load: { capture: true },
              pageshow: { capture: true },
            },
          },
          matches: ["http://*/*", "https://*/*"],
          allFrames: true,
          safeForUntrustedWebProcess: true,
        });
        log("OK: Registered JSWindowActor RKoonShield");
      }
    } catch (ae) {
      log("NOTE: RKoonShield actor register: " + ae);
    }

    try {
      Services.obs.addObserver(engine, "http-on-modify-request", false);
      log("OK: Shield http-on-modify-request observer registered");
    } catch (e) {
      log("ERROR registering Shield observer: " + e);
    }
    engine.loadFilters();
    shared.__rkoonShieldEngine = engine;
    return engine;
  }

  function currentHost() {
    try {
      const uri = gBrowser.selectedBrowser.currentURI;
      if (uri && (uri.scheme === "http" || uri.scheme === "https")) {
        return (uri.host || "").toLowerCase();
      }
    } catch (_) {}
    return "";
  }

  function currentPrincipal() {
    try {
      const b = gBrowser.selectedBrowser;
      if (b && b.contentPrincipal && b.currentURI && /^https?:/.test(b.currentURI.spec)) {
        return b.contentPrincipal;
      }
    } catch (_) {}
    return null;
  }

  function clearBrowsingData(kind, host) {
    return new Promise((resolve) => {
      try {
        const CD = Ci.nsIClearDataService;
        if (kind === "site" && host) {
          Services.clearData.deleteDataFromHost(host, true, CD.CLEAR_COOKIES | CD.CLEAR_ALL_CACHES | CD.CLEAR_DOM_STORAGES, {
            onDataDeleted() { resolve("Dados do site limpos!"); },
          });
          return;
        }
        let flags = CD.CLEAR_ALL_CACHES;
        if (kind === "cookies") flags = CD.CLEAR_COOKIES;
        else if (kind === "history") flags = CD.CLEAR_HISTORY;
        else if (kind === "all") flags = CD.CLEAR_COOKIES | CD.CLEAR_HISTORY | CD.CLEAR_ALL_CACHES | CD.CLEAR_FORM_DATA;
        Services.clearData.deleteData(flags, {
          onDataDeleted() { resolve("Limpeza concluída!"); },
        });
      } catch (e) {
        resolve("Erro ao limpar: " + e);
      }
    });
  }

  function getSecurityLevel() {
    const def = isBurnerVault() ? "ghost" : "balanced";
    try {
      const lvl = Services.prefs.getStringPref(PREF_LEVEL, "");
      if (lvl && SECURITY_LEVELS[lvl]) return lvl;
      return def;
    } catch (_) {
      return def;
    }
  }

  function applySecurityLevel(level, engine) {
    const cfg = SECURITY_LEVELS[level];
    if (!cfg) return;
    try { Services.prefs.setStringPref(PREF_LEVEL, level); } catch (_) {}
    if (engine) {
      engine.enabled = !!cfg.adguard;
      try { Services.prefs.setBoolPref(PREF_ENABLED, engine.enabled); } catch (_) {}
    }
    for (const [k, v] of Object.entries(cfg.prefs)) {
      try {
        if (window.rKoonSecuritySession && typeof window.rKoonSecuritySession.applyPermanent === "function") {
          window.rKoonSecuritySession.applyPermanent(k, v);
        } else if (typeof v === "boolean") Services.prefs.setBoolPref(k, v);
        else if (typeof v === "number") Services.prefs.setIntPref(k, v);
        else if (typeof v === "string") Services.prefs.setStringPref(k, v);
      } catch (_) {}
    }
    if (engine) engine.notifyAll();
    else dispatchSecurityChanged();
  }

  function openPrivateWindow() {
    try {
      if (window.rKoonVault && typeof window.rKoonVault.openBurner === "function") {
        window.rKoonVault.openBurner();
        return;
      }
    } catch (e) {
      log("WARN openBurner failed: " + e);
    }
    try {
      if (typeof OpenBrowserWindow === "function") {
        OpenBrowserWindow({ private: true });
        return;
      }
    } catch (_) {}
    try {
      Services.ww.openWindow(
        window,
        "chrome://browser/content/browser.xhtml",
        "_blank",
        "chrome,all,dialog=no,private",
        null
      );
    } catch (e) {
      log("ERROR opening private window: " + e);
    }
  }

  function init() {
    const engine = getEngine();
    const burner = isBurnerVault();
    const isPriv = burner || isPrivateWin(window);

    if (isPriv) {
      document.documentElement.setAttribute("rkoon-private", "true");
      setTimeout(() => {
        try {
          if (window.windowState === window.STATE_NORMAL && (window.screenY < 0 || window.screenX < -20)) {
            window.moveTo(Math.max(40, window.screenX), Math.max(40, window.screenY));
          }
        } catch (_) {}
      }, 250);
    }

    // Ensure initial level defaults cleanly per vault
    if (!shared.__rkoonInitialLevelApplied) {
      shared.__rkoonInitialLevelApplied = true;
      if (burner) {
        applySecurityLevel("ghost", engine);
      } else {
        const cur = getSecurityLevel();
        if (!Services.prefs.prefHasUserValue(PREF_LEVEL)) {
          applySecurityLevel(cur, engine);
        }
      }
    }

    const navBar = document.getElementById("nav-bar");
    if (!navBar || document.getElementById("rkoon-shield-btn")) return;

    const anchor = document.getElementById("unified-extensions-button") || document.getElementById("PanelUI-button");
    const insertParent = anchor ? anchor.parentNode : navBar;

    if (isPriv) {
      const privBadge = el("div", {
        id: "rkoon-private-badge",
        title: "Sessão Burner DarKoon isolada: cofre efêmero em en-US sem conta, histórico ou downloads.",
      });
      const dkImg = el("img", { src: "resource://rkoon/assets/darkoon-icon.png", alt: "DarKoon" }, privBadge);
      dkImg.style.width = "14px";
      dkImg.style.height = "14px";
      el("span", { text: "DARKOON" }, privBadge);
      insertParent.insertBefore(privBadge, anchor);
    }

    const privBtn = el("button", {
      id: "rkoon-private-btn",
      className: "rkoon-nav-btn",
      title: "Abrir DarKoon Burner (Cofre Anônimo Isolado)",
      type: "button",
    });
    privBtn.appendChild(icon("incognito", 16));
    privBtn.addEventListener("mousedown", (ev) => { ev.stopPropagation(); });
    privBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      openPrivateWindow();
    });
    insertParent.insertBefore(privBtn, anchor);

    const shieldBtn = el("button", {
      id: "rkoon-shield-btn",
      className: "rkoon-nav-btn",
      title: "rKoon Shield (AdGuard ABP + Detectores + Privacidade)",
      type: "button",
    });
    const shieldIcoWrap = el("span", { className: "rkoon-shield-ico" }, shieldBtn);
    shieldIcoWrap.appendChild(icon("shield", 16));
    const shieldCountBadge = el("span", { id: "rkoon-shield-count", hidden: "true", text: "0" }, shieldBtn);
    insertParent.insertBefore(shieldBtn, anchor);

    const panel = el("div", { id: "rkoon-shield-panel", hidden: "true" });
    document.documentElement.appendChild(panel);
    let panelOpen = false;

    function updateShieldButton() {
      const host = currentHost();
      const siteAllowed = host && !!matchSuffix(host, engine.allowlist);
      const active = engine.enabled && !siteAllowed;
      shieldBtn.classList.toggle("shield-off", !active);

      clearNode(shieldIcoWrap);
      shieldIcoWrap.appendChild(icon(active ? "shield" : "shieldOff", 16));

      const st = engine.getTabStat(gBrowser.selectedBrowser);
      if (st.count > 0 && active) {
        shieldCountBadge.textContent = st.count > 99 ? "99+" : String(st.count);
        shieldCountBadge.removeAttribute("hidden");
      } else {
        shieldCountBadge.setAttribute("hidden", "true");
      }
    }

    function renderShieldPanel() {
      clearNode(panel);
      const host = currentHost();
      const siteAllowed = host && !!matchSuffix(host, engine.allowlist);
      const active = engine.enabled && !siteAllowed;
      const st = engine.getTabStat(gBrowser.selectedBrowser);

      const head = el("div", { className: "rksh-head" }, panel);
      const titleBox = el("div", {}, head);
      el("div", { className: "rksh-title", text: "rKoon Shield" }, titleBox);
      el("div", { className: "rksh-host", text: host || "Página interna" }, titleBox);
      const closeBtn = el("button", { className: "rkoon-wp-btn", type: "button", title: "Fechar" }, head);
      closeBtn.appendChild(icon("close", 14));
      closeBtn.addEventListener("click", closePanel);

      const toggleRow = el("div", { className: "rksh-toggle-card" }, panel);
      const toggleInfo = el("div", {}, toggleRow);
      el("div", { className: "rksh-state", text: active ? "Proteção ATIVA" : "Proteção PAUSADA" }, toggleInfo);
      el("div", {
        className: "rksh-sub",
        text: `${engine.blocked.size.toLocaleString("pt-BR")} domínios + ${engine.customRawRules.filter((r) => r.enabled).length} regras ABP`,
      }, toggleInfo);

      const siteBtn = el("button", {
        className: "rkoon-mgr-btn" + (active ? " rkoon-mgr-btn-primary" : ""),
        text: host ? (siteAllowed ? "Ativar aqui" : "Pausar aqui") : (engine.enabled ? "Pausar" : "Ativar"),
        type: "button",
      }, toggleRow);
      siteBtn.addEventListener("click", () => {
        if (host) {
          if (siteAllowed) engine.allowlist.delete(matchSuffix(host, engine.allowlist) || host);
          else engine.allowlist.add(host);
          engine.saveAllowlist();
          engine.notifyAll();
          try { gBrowser.reload(); } catch (_) {}
        } else {
          engine.enabled = !engine.enabled;
          try { Services.prefs.setBoolPref(PREF_ENABLED, engine.enabled); } catch (_) {}
          engine.notifyAll();
        }
        renderShieldPanel();
      });

      // Progressive Security Levels
      const lvlSec = el("div", { className: "rksh-sec" }, panel);
      const curLvl = getSecurityLevel();
      el("div", { className: "rkoon-mgr-label", text: "Nível de Segurança" }, lvlSec);
      const lvlRow = el("div", { style: "display:grid;grid-template-columns:repeat(4,1fr);gap:4px;" }, lvlSec);
      for (const [k, cfg] of Object.entries(SECURITY_LEVELS)) {
        const lb = el("button", {
          className: "rksh-perm-btn" + (curLvl === k ? " allow" : ""),
          type: "button",
          text: cfg.label,
          title: cfg.desc,
        }, lvlRow);
        lb.style.textAlign = "center";
        lb.style.fontWeight = curLvl === k ? "700" : "500";
        lb.addEventListener("click", () => {
          applySecurityLevel(k, engine);
          renderShieldPanel();
        });
      }
      el("div", { className: "rksh-sub", text: (SECURITY_LEVELS[curLvl] || SECURITY_LEVELS.balanced).desc }, lvlSec);

      // Quick Detector Toggles (Phishing, Tracker / Query-Strip, Session Quick-Override)
      if (window.rKoonDetectors) {
        const detSec = el("div", { className: "rksh-sec" }, panel);
        el("div", { className: "rkoon-mgr-label", text: "Detectores & Contorno Rápido" }, detSec);
        const detState = window.rKoonDetectors.getState();
        const detGrid = el("div", { className: "rksh-perms" }, detSec);
        const detItems = [
          ["phishing", "Anti-Phishing", detState.phishingEnabled],
          ["onionGuard", "Guarda .onion", detState.detectors?.onionGuard !== false],
          ["queryStrip", "Limpar UTM/IDs", detState.detectors?.queryStrip !== false],
          ["trackerDetector", "Rastreadores", detState.detectors?.trackerDetector !== false],
        ];
        for (const [did, lbl, on] of detItems) {
          const b = el("button", {
            className: "rksh-perm-btn" + (on ? " allow" : " deny"),
            type: "button",
            text: `${lbl}: ${on ? "ON" : "OFF"}`,
          }, detGrid);
          b.addEventListener("click", () => {
            if (did === "phishing") window.rKoonDetectors.setPhishingEnabled(!on);
            else window.rKoonDetectors.setDetectorEnabled(did, !on);
            renderShieldPanel();
          });
        }
        if (host) {
          const isPhishAllowed = window.rKoonDetectors.isSiteAllowed(host);
          const bypassBtn = el("button", {
            className: "rkoon-mgr-btn",
            type: "button",
            text: isPhishAllowed ? `Reativar detectores em ${host}` : `Não alertar neste site (${host})`,
          }, detSec);
          bypassBtn.addEventListener("click", () => {
            if (isPhishAllowed) window.rKoonDetectors.removeAllowedSite(host);
            else window.rKoonDetectors.allowSite(host);
            renderShieldPanel();
          });
        }
      }

      // Stats
      const statsRow = el("div", { className: "rksh-stats" }, panel);
      const s1 = el("div", { className: "rksh-stat" }, statsRow);
      el("span", { className: "rksh-num", text: String(st.count) }, s1);
      el("span", { className: "rksh-lbl", text: "Nesta aba" }, s1);
      const s2 = el("div", { className: "rksh-stat" }, statsRow);
      el("span", { className: "rksh-num", text: String(engine.totalBlocked) }, s2);
      el("span", { className: "rksh-lbl", text: "Total bloqueado" }, s2);

      // Recently blocked domains on this tab with 1-click exception button
      if (st.domains.size > 0) {
        const bSec = el("div", { className: "rksh-sec" }, panel);
        el("div", { className: "rkoon-mgr-label", text: "Bloqueados nesta aba (clique para exceção)" }, bSec);
        const list = el("div", { className: "rksh-list" }, bSec);
        for (const d of Array.from(st.domains).slice(0, 12)) {
          const row = el("div", { className: "rksh-dom-row" }, list);
          el("span", { className: "rksh-dom", text: d }, row);
          const excBtn = el("button", {
            className: "rksh-mini-btn",
            type: "button",
            text: "Exceção @@",
            title: `Adicionar @@||${d}^ às exceções`,
          }, row);
          excBtn.addEventListener("click", () => {
            window.rKoonShield.addCustomRule(`@@||${d}^`);
            renderShieldPanel();
          });
        }
      }

      // Per-site Permissions via Gecko Services.perms
      const prin = currentPrincipal();
      if (prin) {
        const pSec = el("div", { className: "rksh-sec" }, panel);
        el("div", { className: "rkoon-mgr-label", text: "Permissões deste site" }, pSec);
        const pDefs = [
          ["geo", "Localização"],
          ["camera", "Câmera"],
          ["microphone", "Microfone"],
          ["desktop-notification", "Notificações"],
        ];
        const pGrid = el("div", { className: "rksh-perms" }, pSec);
        for (const [ptype, label] of pDefs) {
          let curState = Services.perms.UNKNOWN_ACTION;
          try { curState = Services.perms.testExactPermissionFromPrincipal(prin, ptype); } catch (_) {}
          const stateText =
            curState === Services.perms.ALLOW_ACTION ? "Permitir"
            : curState === Services.perms.DENY_ACTION ? "Bloquear"
            : "Perguntar";
          const btn = el("button", {
            className: "rksh-perm-btn" + (curState === Services.perms.DENY_ACTION ? " deny" : curState === Services.perms.ALLOW_ACTION ? " allow" : ""),
            type: "button",
            text: `${label}: ${stateText}`,
          }, pGrid);
          btn.addEventListener("click", () => {
            try {
              if (curState === Services.perms.UNKNOWN_ACTION) {
                Services.perms.addFromPrincipal(prin, ptype, Services.perms.ALLOW_ACTION);
              } else if (curState === Services.perms.ALLOW_ACTION) {
                Services.perms.addFromPrincipal(prin, ptype, Services.perms.DENY_ACTION);
              } else {
                Services.perms.removeFromPrincipal(prin, ptype);
              }
            } catch (_) {}
            renderShieldPanel();
          });
        }
      }

      // Quick Session vs Permanent Controls & Editor Link
      const cSec = el("div", { className: "rksh-sec" }, panel);
      el("div", { className: "rkoon-mgr-label", text: "Sessão, Filtros & Limpeza" }, cSec);
      const status = el("div", { className: "rkoon-hint", text: engine.updatedAt ? `Listas: ${engine.updatedAt.slice(0, 10)}` : "" }, cSec);
      const cRow = el("div", { className: "rkoon-mgr-row" }, cSec);
      if (host) {
        const bSite = el("button", { className: "rkoon-mgr-btn", text: "Limpar site", type: "button" }, cRow);
        bSite.addEventListener("click", () => clearBrowsingData("site", host).then((m) => { status.textContent = m; }));
      }
      const bCache = el("button", { className: "rkoon-mgr-btn", text: "Cache", type: "button" }, cRow);
      bCache.addEventListener("click", () => clearBrowsingData("cache").then((m) => { status.textContent = m; }));

      const edBtn = el("button", { className: "rkoon-mgr-btn rkoon-mgr-btn-primary", text: "Editor de Filtros & Sessão...", type: "button" }, cSec);
      edBtn.addEventListener("click", () => {
        closePanel();
        try { openTrustedLinkIn("about:preferences#rkoon", "tab"); } catch (_) {}
      });

      const updBtn = el("button", { className: "rkoon-mgr-btn", text: "Atualizar Listas AdGuard", type: "button" }, cSec);
      updBtn.addEventListener("click", () => {
        status.textContent = "Baixando listas oficiais AdGuard...";
        updBtn.disabled = true;
        engine.updateFilters().then(
          (res) => { status.textContent = `Atualizado: ${res.blockedCount.toLocaleString("pt-BR")} domínios!`; renderShieldPanel(); },
          (err) => { status.textContent = "Erro: " + (err && err.name === "AbortError" ? "Tempo esgotado" : err); }
        ).finally(() => { updBtn.disabled = false; });
      });
    }

    function openPanel() {
      const r = shieldBtn.getBoundingClientRect();
      panel.style.top = Math.round(r.bottom + 6) + "px";
      panel.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + "px";
      panel.style.left = "auto";
      renderShieldPanel();
      panel.removeAttribute("hidden");
      panelOpen = true;
    }

    function closePanel() {
      panelOpen = false;
      panel.setAttribute("hidden", "true");
    }

    shieldBtn.addEventListener("mousedown", (ev) => { ev.stopPropagation(); });
    shieldBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      if (panelOpen) closePanel();
      else openPanel();
    });

    document.addEventListener("mousedown", (ev) => {
      if (panelOpen && ev.target.isConnected && !panel.contains(ev.target) && !shieldBtn.contains(ev.target)) closePanel();
    }, true);
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && panelOpen) closePanel();
    });

    gBrowser.addTabsProgressListener({
      onLocationChange(browser, _wp, _req, uri, flags) {
        if (browser === gBrowser.selectedBrowser) {
          if (!(flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT)) {
            engine.resetTabStat(browser);
          }
          updateShieldButton();
        }
        if (uri && (uri.scheme === "http" || uri.scheme === "https") && uri.host) {
          setTimeout(() => engine.pushCosmeticToBrowser(browser, uri.host), 60);
        }
      },
      onStateChange(browser, webProgress, _req, stateFlags) {
        if (
          webProgress &&
          webProgress.isTopLevel &&
          (stateFlags & Ci.nsIWebProgressListener.STATE_STOP) &&
          browser.currentURI &&
          (browser.currentURI.scheme === "http" || browser.currentURI.scheme === "https") &&
          browser.currentURI.host
        ) {
          engine.pushCosmeticToBrowser(browser, browser.currentURI.host);
        }
      },
    });
    gBrowser.tabContainer.addEventListener("TabSelect", () => {
      updateShieldButton();
      if (panelOpen) renderShieldPanel();
    });

    engine.listeners.add(() => {
      updateShieldButton();
    });
    updateShieldButton();

    window.rKoonShield = {
      getState: () => ({
        enabled: engine.enabled,
        loaded: engine.loaded,
        blockedCount: engine.blocked.size,
        exceptionCount: engine.exceptions.size,
        customRulesCount: engine.customRawRules.filter((r) => r && r.enabled && !String(r.raw).startsWith("!")).length,
        totalBlocked: engine.totalBlocked,
        updatedAt: engine.updatedAt,
        allowlist: Array.from(engine.allowlist).sort(),
        isPrivate: isPriv,
        securityLevel: getSecurityLevel(),
      }),
      setEnabled: (val) => {
        engine.enabled = !!val;
        try { Services.prefs.setBoolPref(PREF_ENABLED, engine.enabled); } catch (_) {}
        engine.syncSharedCosmeticData();
        engine.notifyAll();
        engine.pushCosmeticAllTabs();
      },
      getAllowlist: () => Array.from(engine.allowlist).sort(),
      addAllow: (dom) => {
        const d = normalizeHost(String(dom || "").replace(/^https?:\/\//, "").split("/")[0]);
        if (!d) return;
        engine.allowlist.add(d);
        engine.saveAllowlist();
        engine.notifyAll();
        engine.pushCosmeticAllTabs();
      },
      removeAllow: (dom) => {
        engine.allowlist.delete(normalizeHost(dom));
        engine.saveAllowlist();
        engine.notifyAll();
        engine.pushCosmeticAllTabs();
      },
      getLists: () => engine.lists.map((l) => ({ ...l })),
      setListEnabled: (id, enabled) => {
        const target = engine.lists.find((l) => l.id === id);
        if (!target) return;
        engine.customMutationCount++;
        target.enabled = !!enabled;
        engine.compileCustomRules();
        engine.saveCustomConfig();
        engine.notifyAll();
        engine.pushCosmeticAllTabs();
      },
      getCustomRules: () => engine.customRawRules.map((r) => ({ ...r })),
      addCustomRule: (rawLine) => {
        const raw = String(rawLine || "").trim();
        if (!raw) return false;
        const parsed = parseABPRule(raw);
        if (!parsed) return false;
        engine.customMutationCount++;
        if (!engine.customRawRules.some((r) => r.raw === raw)) {
          engine.customRawRules.push({ raw, enabled: true });
        } else {
          const hit = engine.customRawRules.find((r) => r.raw === raw);
          if (hit) hit.enabled = true;
        }
        engine.compileCustomRules();
        engine.saveCustomConfig();
        engine.notifyAll();
        engine.pushCosmeticAllTabs();
        return true;
      },
      removeCustomRule: (rawLine) => {
        const raw = String(rawLine || "").trim();
        engine.customMutationCount++;
        engine.customRawRules = engine.customRawRules.filter((r) => r.raw !== raw);
        engine.compileCustomRules();
        engine.saveCustomConfig();
        engine.notifyAll();
        engine.pushCosmeticAllTabs();
      },
      toggleCustomRule: (rawLine, enabled) => {
        const raw = String(rawLine || "").trim();
        const hit = engine.customRawRules.find((r) => r.raw === raw);
        if (!hit) return;
        engine.customMutationCount++;
        hit.enabled = enabled === undefined ? !hit.enabled : !!enabled;
        engine.compileCustomRules();
        engine.saveCustomConfig();
        engine.notifyAll();
        engine.pushCosmeticAllTabs();
      },
      setCustomRulesText: (text) => {
        const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        engine.customMutationCount++;
        engine.customRawRules = lines.map((raw) => ({ raw, enabled: true }));
        engine.compileCustomRules();
        engine.saveCustomConfig();
        engine.notifyAll();
        engine.pushCosmeticAllTabs();
      },
      getDisabledRules: () => Array.from(engine.disabledRules).sort(),
      disableRule: (ruleStr) => {
        const r = String(ruleStr || "").trim();
        if (!r) return;
        engine.customMutationCount++;
        engine.disabledRules.add(r);
        engine.compileCustomRules();
        engine.saveCustomConfig();
        engine.notifyAll();
      },
      enableRule: (ruleStr) => {
        engine.customMutationCount++;
        engine.disabledRules.delete(String(ruleStr || "").trim());
        engine.compileCustomRules();
        engine.saveCustomConfig();
        engine.notifyAll();
      },
      testUrl: (urlStr, pageHostStr = "", reqType = "script") => {
        try {
          const u = new URL(urlStr);
          const cpMap = {
            script: Ci.nsIContentPolicy.TYPE_SCRIPT,
            image: Ci.nsIContentPolicy.TYPE_IMAGE,
            stylesheet: Ci.nsIContentPolicy.TYPE_STYLESHEET,
            xmlhttprequest: Ci.nsIContentPolicy.TYPE_XMLHTTPREQUEST,
            subdocument: Ci.nsIContentPolicy.TYPE_SUBDOCUMENT,
          };
          return engine.evaluateRequest(u.href, normalizeHost(u.hostname), normalizeHost(pageHostStr), cpMap[reqType] || Ci.nsIContentPolicy.TYPE_OTHER);
        } catch (e) {
          return { blocked: false, error: String(e) };
        }
      },
      getSecurityLevel,
      setSecurityLevel: (lvl) => applySecurityLevel(lvl, engine),
      securityLevels: SECURITY_LEVELS,
      updateFilters: () => engine.updateFilters(),
      clearData: clearBrowsingData,
      openPrivateWindow,
    };
    // Safety belt: if rkoon-loader.uc.js has not yet loaded security-prefs.uc.js, load it now
    if (!window.rKoonSecurityPrefs) {
      try {
        Services.scriptloader.loadSubScript("resource://rkoon/security-prefs.uc.js?t=" + Date.now(), window, "UTF-8");
      } catch (_) {}
    }
  }

  init();
})();
