// rKoon Browser — Native Settings Tab inside about:preferences ("rKoon & Barra Lateral") (zero innerHTML)
(function () {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const PREF_TOPSITES = "browser.newtabpage.activity-stream.feeds.topsites";
  const PREF_ANIM = "extensions.rkoon.animations";

  function el(doc, tag, attrs, parent) {
    const n = doc.createElementNS(HTML_NS, tag);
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

  function scrubBrandText(str) {
    if (!str) return str;
    return str
      .replace(/https?:\/\/[^\s"'<>]*(?:mozilla\.org|mozilla\.com|firefox\.com|firefoxusercontent\.com)[^\s"'<>]*/gi, "")
      .replace(/\b(?:connect\.mozilla\.org|[\w.-]+\.firefoxusercontent\.com|[\w.-]+\.mozilla\.org)\b/gi, "")
      .replace(/Firefox\s+Labs/gi, "rKoon Labs")
      .replace(/Firefox\s+View/gi, "rKoon View")
      .replace(/Firefox\s+Home/gi, "rKoon Home")
      .replace(/Mozilla\s+Firefox/gi, "rKoon Browser")
      .replace(/\bd[aeo]s?\s+Mozilla\b/gi, "do rKoon")
      .replace(/\bMozilla\b/gi, "rKoon")
      .replace(/\bFirefox\b/gi, "rKoon");
  }

  function isMozillaSupportOrFeedbackLink(node) {
    if (!node || node.nodeType !== 1) return false;
    const tag = (node.localName || node.tagName || "").toLowerCase();
    if (tag === "moz-support-link") return true;
    const href = (node.getAttribute("href") || "").toLowerCase();
    const src = (node.getAttribute("src") || "").toLowerCase();
    if (
      href.includes("mozilla.org") ||
      href.includes("mozilla.com") ||
      href.includes("firefox.com") ||
      href.includes("firefoxusercontent.com") ||
      src.includes("firefoxusercontent.com") ||
      src.includes("mozilla.org")
    ) {
      return true;
    }
    if (tag === "a" || tag === "moz-box-link") {
      if (node.getAttribute("is") === "moz-support-link") return true;
      const l10nName = node.getAttribute("data-l10n-name") || "";
      if (l10nName === "connect" || l10nName === "data-collection") return true;
      const txt = (node.textContent || "").toLowerCase();
      if (l10nName === "learn-more" && (txt.includes("learn more") || txt.includes("saiba mais"))) {
        return true;
      }
    }
    return false;
  }

  function observeShadowRoot(sr, doc, scheduleFn) {
    try {
      if (!sr || !doc || !scheduleFn) return;
      if (!doc.__rkoonShadowObserved) doc.__rkoonShadowObserved = new WeakSet();
      if (doc.__rkoonShadowObserved.has(sr)) return;
      doc.__rkoonShadowObserved.add(sr);
      const win = doc.defaultView;
      if (!win || !win.MutationObserver) return;
      const obs = new win.MutationObserver(() => scheduleFn());
      obs.observe(sr, { childList: true, subtree: true, characterData: true });
      if (doc.__rkoonShadowObsList) doc.__rkoonShadowObsList.push(obs);
    } catch (_) {}
  }

  function democillafyTree(root, depth, visited, scheduleFn) {
    if (!root || (depth || 0) > 16) return;
    const d = depth || 0;
    const seen = visited || new WeakSet();
    if (seen.has(root)) return;
    seen.add(root);
    const doc = root.ownerDocument || (root.nodeType === 9 ? root : document);
    try {
      const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      const nodes = [];
      let cur = root;
      if (cur.nodeType === 1 || cur.nodeType === 11) {
        while (cur) {
          nodes.push(cur);
          cur = walker.nextNode();
        }
      }
      for (const n of nodes) {
        if (n.nodeType === 3) {
          const parentTag = n.parentElement ? (n.parentElement.localName || "").toLowerCase() : "";
          if (parentTag === "script" || parentTag === "style" || parentTag === "textarea") continue;
          const orig = n.nodeValue;
          const next = scrubBrandText(orig);
          if (next !== orig) n.nodeValue = next;
        } else if (n.nodeType === 1) {
          const tag = (n.localName || n.tagName || "").toLowerCase();
          if (tag === "script" || tag === "style") continue;

          if (isMozillaSupportOrFeedbackLink(n)) {
            n.hidden = true;
            n.setAttribute("hidden", "true");
            n.style.setProperty("display", "none", "important");
            if (n.hasAttribute("href")) n.setAttribute("href", "#");
            if (n.hasAttribute("src")) n.removeAttribute("src");
            if (tag === "a" || tag === "moz-support-link") {
              try {
                while (n.firstChild) n.removeChild(n.firstChild);
              } catch (_) {}
            }
          }

          for (const attr of ["label", "heading", "description", "aria-label", "title", "placeholder", "value", "message"]) {
            if (n.hasAttribute && n.hasAttribute(attr)) {
              const av = n.getAttribute(attr);
              const nv = scrubBrandText(av);
              if (nv !== av) n.setAttribute(attr, nv);
            }
          }

          if (n.shadowRoot) {
            try {
              if (!n.shadowRoot.querySelector("#rkoon-shadow-scrub-style")) {
                const st = doc.createElementNS(HTML_NS, "style");
                st.id = "rkoon-shadow-scrub-style";
                st.textContent = [
                  'moz-support-link, a[is="moz-support-link"], a[data-l10n-name="connect"],',
                  'a[data-l10n-name="data-collection"], a[href*="mozilla.org"], a[href*="connect.mozilla"],',
                  'a[href*="firefoxusercontent.com"], img[src*="firefoxusercontent.com"] {',
                  '  display: none !important; visibility: collapse !important;',
                  '}',
                ].join("\n");
                n.shadowRoot.appendChild(st);
              }
            } catch (_) {}
            observeShadowRoot(n.shadowRoot, doc, scheduleFn);
            democillafyTree(n.shadowRoot, d + 1, seen, scheduleFn);
          }
        }
      }
    } catch (_) {}
  }

  function democillafyPrefsDoc(doc) {
    if (!doc) return;
    try {
      const seen = new WeakSet();
      const scheduleFn = doc.__rkoonScheduleScrub || (() => democillafyPrefsDoc(doc));
      const catExp = doc.getElementById("category-experimental");
      if (catExp) democillafyTree(catExp, 0, seen, scheduleFn);
      const paneExp = doc.querySelector('setting-pane[data-category="paneExperimental"]') || doc.querySelector('[data-category="paneExperimental"]');
      if (paneExp) democillafyTree(paneExp, 0, seen, scheduleFn);
      const mainPane = doc.getElementById("mainPrefPane");
      if (mainPane) democillafyTree(mainPane, 0, seen, scheduleFn);
      if (doc.body) {
        democillafyTree(doc.body, 0, seen, scheduleFn);
      }
      const expNodes = doc.querySelectorAll("setting-pane, setting-group, setting-control, moz-checkbox, moz-card, moz-fieldset, moz-box-group, moz-box-link, moz-support-link, moz-message-bar, .featureGate, .featureGateDescription, .firefoxLabs-description");
      for (const node of expNodes) democillafyTree(node, 0, seen, scheduleFn);
    } catch (_) {}
  }

  function broadcastBehavior(patch) {
    if (window.rKoonDock && window.rKoonDock.setBehavior) {
      window.rKoonDock.setBehavior(patch);
    }
  }

  function broadcastTheme(fnName, arg) {
    try {
      const en = Services.wm.getEnumerator("navigator:browser");
      while (en.hasMoreElements()) {
        const w = en.getNext();
        if (w.rKoonTheme && typeof w.rKoonTheme[fnName] === "function") {
          w.rKoonTheme[fnName](arg, true);
        }
      }
    } catch (_) {}
  }

  function broadcastAnim(enabled) {
    try { Services.prefs.setBoolPref(PREF_ANIM, !!enabled); } catch (_) {}
    try {
      const en = Services.wm.getEnumerator("navigator:browser");
      while (en.hasMoreElements()) {
        const w = en.getNext();
        if (enabled) w.document.documentElement.removeAttribute("rkoon-no-anim");
        else w.document.documentElement.setAttribute("rkoon-no-anim", "true");
      }
    } catch (_) {}
  }

  function pickAndReplaceAsset(win, filename, statusEl, reloadNewTab) {
    const input = el(win.document, "input", { type: "file", accept: "image/png,image/jpeg,image/webp" });
    input.style.display = "none";
    win.document.body.appendChild(input);
    input.addEventListener("change", () => {
      const f = input.files && input.files[0];
      if (!f) { input.remove(); return; }
      statusEl.textContent = "Salvando...";
      f.arrayBuffer().then((buf) => {
        const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
        const dest = chrm.clone();
        dest.append("assets");
        if (!dest.exists()) dest.create(Ci.nsIFile.DIRECTORY_TYPE, 0o755);
        dest.append(filename);
        return IOUtils.write(dest.path, new Uint8Array(buf)).then(() => {
          statusEl.textContent = "Atualizado: " + filename;
          if (reloadNewTab) {
            try {
              const en = Services.wm.getEnumerator("navigator:browser");
              while (en.hasMoreElements()) {
                const bw = en.getNext();
                if (filename === "wallpaper.jpg") {
                  bw.document.documentElement.style.setProperty("--rkoon-wallpaper-url", `url("resource://rkoon/assets/wallpaper.jpg?t=${Date.now()}")`);
                }
                if (filename === "rkoon-icon.png") {
                  const bi = bw.document.querySelector(".rkoon-brand-img");
                  if (bi) bi.src = "resource://rkoon/assets/rkoon-icon.png?t=" + Date.now();
                }
              }
            } catch (_) {}
          }
        });
      }).catch((e) => { statusEl.textContent = "Erro: " + e; })
        .finally(() => input.remove());
    });
    input.click();
  }

  function buildPane(doc, win) {
    const pane = el(doc, "section", { id: "rkoon-prefs-pane", "data-category": "paneRKoon", hidden: "true" });

    const head = el(doc, "div", { className: "rkp-header" }, pane);
    el(doc, "img", { className: "rkp-logo", src: "resource://rkoon/assets/rkoon-icon.png", alt: "rKoon" }, head);
    const hText = el(doc, "div", {}, head);
    el(doc, "h1", { className: "rkp-title", text: "rKoon & Barra Lateral" }, hText);
    el(doc, "p", { className: "rkp-sub", text: "Barra lateral, dock inferior, AdGuard Shield, privacidade, tema e identidade." }, hText);

    function addToggle(parent, label, checked, onChange) {
      const lbl = el(doc, "label", { className: "rkp-toggle" }, parent);
      const cb = el(doc, "input", { type: "checkbox" }, lbl);
      cb.checked = !!checked;
      el(doc, "span", { text: label }, lbl);
      cb.addEventListener("change", () => onChange(cb.checked));
      return cb;
    }

    function addSlider(parent, label, val, min, max, unit, onInput) {
      const row = el(doc, "div", { className: "rkp-slider-row" }, parent);
      const top = el(doc, "div", { className: "rkp-slider-top" }, row);
      el(doc, "span", { className: "rkp-label", text: label }, top);
      const vSpan = el(doc, "span", { className: "rkp-val", text: `${val}${unit}` }, top);
      const inp = el(doc, "input", { className: "rkp-slider", type: "range", min: String(min), max: String(max), value: String(val) }, row);
      inp.addEventListener("input", () => {
        const nv = parseInt(inp.value, 10);
        vSpan.textContent = `${nv}${unit}`;
        onInput(nv);
      });
      return inp;
    }

    // ---- Card 1: Barra Lateral & Dock ----
    const cDock = el(doc, "div", { className: "rkp-card" }, pane);
    el(doc, "h2", { className: "rkp-card-title", text: "Barra Lateral & Dock" }, cDock);

    const beh = window.rKoonDock ? window.rKoonDock.getBehavior() : {
      mode: "floating", enabled: true, side: "left", showTopPod: true, showToolsPod: true, showNotch: true, hideDelay: 260, triggerWidth: 12,
    };

    addToggle(cDock, "Ativar barra lateral / dock (desmarque para ocultar completamente)", beh.enabled !== false, (v) => broadcastBehavior({ enabled: v }));

    const mRow = el(doc, "div", { className: "rkp-row" }, cDock);
    el(doc, "span", { className: "rkp-label", text: "Modo de exibição" }, mRow);
    const mSeg = el(doc, "div", { className: "rkp-seg" }, mRow);
    const modeBtns = {};
    for (const [val, lbl] of [["floating", "Retrátil"], ["fixed", "Fixo"], ["bottom", "Dock Inferior"]]) {
      const b = el(doc, "button", { className: "rkp-seg-btn" + (beh.mode === val ? " active" : ""), text: lbl, type: "button" }, mSeg);
      modeBtns[val] = b;
      b.addEventListener("click", () => {
        broadcastBehavior({ mode: val, enabled: true });
        for (const [k, btn] of Object.entries(modeBtns)) btn.classList.toggle("active", k === val);
      });
    }

    const sRow = el(doc, "div", { className: "rkp-row" }, cDock);
    el(doc, "span", { className: "rkp-label", text: "Lado (modos laterais)" }, sRow);
    const sSeg = el(doc, "div", { className: "rkp-seg" }, sRow);
    const sideBtns = {};
    for (const [val, lbl] of [["left", "Esquerda"], ["right", "Direita"]]) {
      const b = el(doc, "button", { className: "rkp-seg-btn" + (beh.side === val ? " active" : ""), text: lbl, type: "button" }, sSeg);
      sideBtns[val] = b;
      b.addEventListener("click", () => {
        broadcastBehavior({ side: val });
        for (const [k, btn] of Object.entries(sideBtns)) btn.classList.toggle("active", k === val);
      });
    }

    addToggle(cDock, "Mostrar pod de ações rápidas (Logo, Split View, Fixar, Recarregar)", beh.showTopPod, (v) => broadcastBehavior({ showTopPod: v }));
    addToggle(cDock, "Mostrar pod de ferramentas (Notas, Privado, Downloads, Favoritos...)", beh.showToolsPod, (v) => broadcastBehavior({ showToolsPod: v }));

    const th = window.rKoonTheme ? window.rKoonTheme.get() : { dockWidth: 54, dockGrad: 85, radius: 10, blur: 20, opacity: 84 };
    addSlider(cDock, "Largura da dock", th.dockWidth ?? 54, 44, 64, "px", (v) => broadcastTheme("apply", { dockWidth: v }));
    addSlider(cDock, "Degradê lateral", th.dockGrad ?? 85, 0, 100, "%", (v) => broadcastTheme("apply", { dockGrad: v }));
    addSlider(cDock, "Atraso para retrair (modo Flutuante)", beh.hideDelay ?? 260, 0, 1200, "ms", (v) => broadcastBehavior({ hideDelay: v }));
    addSlider(cDock, "Área sensível da borda", beh.triggerWidth ?? 12, 4, 28, "px", (v) => broadcastBehavior({ triggerWidth: v }));

    const dAct = el(doc, "div", { className: "rkp-actions" }, cDock);
    const openStudioBtn = el(doc, "button", { className: "rkp-btn rkp-btn-primary", text: "Abrir rKoon Studio (Sites & SVG)", type: "button" }, dAct);
    openStudioBtn.addEventListener("click", () => {
      if (window.rKoonDock && window.rKoonDock.openStudio) window.rKoonDock.openStudio("dock");
    });

    // ---- Card 2: Privacidade, rKoon Shield (AdGuard) & Desempenho ----
    const cPriv = el(doc, "div", { className: "rkp-card" }, pane);
    el(doc, "h2", { className: "rkp-card-title", text: "Privacidade, rKoon Shield (AdGuard) & Desempenho" }, cPriv);

    const sh = window.rKoonShield;
    const shState = sh ? sh.getState() : { enabled: true, blockedCount: 0, totalBlocked: 0, allowlist: [], updatedAt: "" };

    if (sh && sh.securityLevels) {
      el(doc, "span", { className: "rkp-label", text: "Nível de Exposição / Privacidade (0 → 3)" }, cPriv);
      const lvlRow = el(doc, "div", { className: "rkp-seg" }, cPriv);
      const curLvl = sh.getSecurityLevel();
      const lvlBtns = {};
      const lvlDesc = el(doc, "p", { className: "rkp-hint", text: (sh.securityLevels[curLvl] || sh.securityLevels.balanced).desc }, cPriv);
      for (const [key, cfg] of Object.entries(sh.securityLevels)) {
        const lb = el(doc, "button", { className: "rkp-seg-btn" + (curLvl === key ? " active" : ""), text: cfg.label, type: "button" }, lvlRow);
        lvlBtns[key] = lb;
        lb.addEventListener("click", () => {
          sh.setSecurityLevel(key);
          for (const [k, btn] of Object.entries(lvlBtns)) btn.classList.toggle("active", k === key);
          lvlDesc.textContent = cfg.desc;
        });
      }
    }

    addToggle(cPriv, "Ativar rKoon Shield (bloqueador nativo AdGuard DNS + Tracking Protection)", shState.enabled, (v) => {
      if (sh) sh.setEnabled(v);
    });

    const shInfo = el(doc, "p", {
      className: "rkp-hint",
      text: `${(shState.blockedCount || 0).toLocaleString("pt-BR")} domínios ativos · ${shState.totalBlocked || 0} bloqueados no total${shState.updatedAt ? ` · Lista: ${shState.updatedAt.slice(0, 10)}` : ""}`,
    }, cPriv);

    const shActions = el(doc, "div", { className: "rkp-actions" }, cPriv);
    const updBtn = el(doc, "button", { className: "rkp-btn rkp-btn-primary", text: "Atualizar Listas AdGuard", type: "button" }, shActions);
    updBtn.addEventListener("click", () => {
      if (!sh) return;
      shInfo.textContent = "Baixando listas oficiais AdGuard...";
      updBtn.disabled = true;
      sh.updateFilters().then(
        (res) => { shInfo.textContent = `Atualizado: ${res.blockedCount.toLocaleString("pt-BR")} domínios ativos!`; updBtn.disabled = false; },
        (err) => { shInfo.textContent = "Erro ao atualizar: " + err; updBtn.disabled = false; }
      );
    });

    const privBtn = el(doc, "button", { className: "rkp-btn", text: "Abrir Janela Privada", type: "button" }, shActions);
    privBtn.addEventListener("click", () => { if (sh) sh.openPrivateWindow(); });

    // Allowlist UI
    el(doc, "span", { className: "rkp-label", text: "Lista de permissões (sites sem bloqueio)" }, cPriv);
    const allowRow = el(doc, "div", { className: "rkp-row" }, cPriv);
    const allowIn = el(doc, "input", { className: "rkp-input", placeholder: "ex: meusite.com.br", type: "text" }, allowRow);
    const allowAddBtn = el(doc, "button", { className: "rkp-btn", text: "+ Permitir", type: "button" }, allowRow);
    const allowWrap = el(doc, "div", { className: "rkp-presets" }, cPriv);

    function renderAllowlist() {
      clearNode(allowWrap);
      const list = sh ? sh.getAllowlist() : [];
      if (list.length === 0) {
        el(doc, "span", { className: "rkp-hint", text: "Nenhum site na lista de permissões." }, allowWrap);
        return;
      }
      for (const dom of list) {
        const pill = el(doc, "button", { className: "rkp-pill", text: `${dom} ×`, title: "Remover da lista de permissões", type: "button" }, allowWrap);
        pill.addEventListener("click", () => { if (sh) sh.removeAllow(dom); renderAllowlist(); });
      }
    }
    allowAddBtn.addEventListener("click", () => {
      if (sh && allowIn.value.trim()) { sh.addAllow(allowIn.value.trim()); allowIn.value = ""; renderAllowlist(); }
    });
    renderAllowlist();

    // Clear browsing data buttons
    const clrStatus = el(doc, "p", { className: "rkp-hint", text: "Limpeza rápida de dados de navegação:" }, cPriv);
    const clrRow = el(doc, "div", { className: "rkp-actions" }, cPriv);
    for (const [kind, lbl] of [["cache", "Limpar Cache"], ["cookies", "Limpar Cookies"], ["history", "Limpar Histórico"]]) {
      const b = el(doc, "button", { className: "rkp-btn", text: lbl, type: "button" }, clrRow);
      b.addEventListener("click", () => { if (sh) sh.clearData(kind).then((m) => { clrStatus.textContent = m; }); });
    }

    // Real Gecko privacy & performance toggles
    function addPrefToggle(parent, prefKey, label, defVal) {
      let cur = defVal;
      try { cur = Services.prefs.getBoolPref(prefKey, defVal); } catch (_) {}
      addToggle(parent, label, cur, (v) => { try { Services.prefs.setBoolPref(prefKey, !!v); } catch (_) {} });
    }
    addPrefToggle(cPriv, "dom.security.https_first", "HTTPS-First (forçar conexões criptografadas)", true);
    addPrefToggle(cPriv, "privacy.globalprivacycontrol.enabled", "Global Privacy Control (sinalizar para não vender/rastrear dados)", true);
    addPrefToggle(cPriv, "privacy.trackingprotection.fingerprinting.enabled", "Proteção contra fingerprinting (impressão digital)", true);
    addPrefToggle(cPriv, "privacy.resistFingerprinting", "Resist Fingerprinting (RFP + stealth máximo)", false);
    addPrefToggle(cPriv, "media.peerconnection.enabled", "Permitir WebRTC (desmarque para impedir vazamento de IP)", true);
    addPrefToggle(cPriv, "extensions.rkoon.tor.autoVpn", "Auto-VPN ao ativar o Modo Tor (pode desligar a qualquer momento)", true);
    addPrefToggle(cPriv, "extensions.rkoon.tor.failClosed", "Caixa Preta DarKoon (Fail-Closed em janelas privadas)", true);
    addPrefToggle(cPriv, "browser.tabs.unloadOnLowMemory", "Descarregar abas inativas quando a memória estiver baixa", true);

    // ---- M4 Slots: Controles de Segurança (Sessão vs Permanente) & Editor de Filtros ----
    el(doc, "div", { id: "rkp-security-slot", className: "rkp-slot rkp-security-slot" }, pane);
    el(doc, "div", { id: "rkp-filters-slot", className: "rkp-slot rkp-filters-slot" }, pane);

    // ---- Card 3: Nova Aba, Wallpapers Prontos & Identidade ----
    const cNew = el(doc, "div", { className: "rkp-card" }, pane);
    el(doc, "h2", { className: "rkp-card-title", text: "Nova Aba, Wallpapers Prontos & Identidade" }, cNew);
    let tsOn = false;
    try { tsOn = Services.prefs.getBoolPref(PREF_TOPSITES, false); } catch (_) {}
    addToggle(cNew, "Mostrar atalhos (sites frequentes) na Nova Aba", tsOn, (v) => {
      try { Services.prefs.setBoolPref(PREF_TOPSITES, !!v); } catch (_) {}
    });

    if (window.rKoonTheme && Array.isArray(window.rKoonTheme.wallpapers)) {
      const wpGrid = el(doc, "div", { className: "rkp-wp-grid" }, cNew);
      const curWp = (th && th.wallpaper) || "noir-mountains.jpg";
      const wpCards = [];
      for (const wp of window.rKoonTheme.wallpapers) {
        const card = el(doc, "div", { className: "rkp-wp-card" + (wp.id === curWp ? " active" : "") }, wpGrid);
        card.style.backgroundImage = `url("resource://rkoon/assets/wallpapers/${wp.id}")`;
        el(doc, "span", { className: "rkp-wp-name", text: wp.name }, card);
        card.addEventListener("click", () => {
          broadcastTheme("apply", { wallpaper: wp.id });
          wpCards.forEach((c) => c.classList.remove("active"));
          card.classList.add("active");
        });
        wpCards.push(card);
      }
    }

    const idStatus = el(doc, "p", { className: "rkp-hint", text: "Troque papel de parede, texto e ícone diretamente do computador." }, cNew);
    const idAct = el(doc, "div", { className: "rkp-actions" }, cNew);
    el(doc, "button", { className: "rkp-btn", text: "Upload Wallpaper...", type: "button" }, idAct)
      .addEventListener("click", () => {
        pickAndReplaceAsset(win, "wallpaper.jpg", idStatus, true);
        broadcastTheme("apply", { wallpaper: "custom" });
      });
    el(doc, "button", { className: "rkp-btn", text: "Trocar Logo (rKoon)...", type: "button" }, idAct)
      .addEventListener("click", () => pickAndReplaceAsset(win, "rkoon-wordmark.png", idStatus, true));
    el(doc, "button", { className: "rkp-btn", text: "Trocar Ícone...", type: "button" }, idAct)
      .addEventListener("click", () => pickAndReplaceAsset(win, "rkoon-icon.png", idStatus, true));

    // ---- Card 3B: Motor de Layout Livre + Force Dark Mode + DarKoon Tor ----
    const cLay = el(doc, "div", { className: "rkp-card" }, pane);
    el(doc, "h2", { className: "rkp-card-title", text: "Motor de Layout Livre & Exportação (rkoon-setup.json)" }, cLay);
    if (window.rKoonLayout) {
      const lpWrap = el(doc, "div", { className: "rkp-presets" }, cLay);
      for (const [key, preset] of Object.entries(window.rKoonLayout.presets)) {
        const pb = el(doc, "button", { className: "rkp-pill", text: preset.label, type: "button" }, lpWrap);
        pb.addEventListener("click", () => window.rKoonLayout.applyPreset(key));
      }
      const lStatus = el(doc, "p", { className: "rkp-hint", text: "Exporte ou importe seu setup completo (layout, tema, wallpaper, blacklist e Shield)." }, cLay);
      const lAct = el(doc, "div", { className: "rkp-actions" }, cLay);
      el(doc, "button", { className: "rkp-btn", text: "Copiar rkoon-setup.json", type: "button" }, lAct)
        .addEventListener("click", () => {
          try {
            const helper = Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper);
            helper.copyString(window.rKoonLayout.exportSetup());
            lStatus.textContent = "rkoon-setup.json copiado para a área de transferência!";
          } catch (e) { lStatus.textContent = "Erro: " + e; }
        });
      el(doc, "button", { className: "rkp-btn", text: "Importar Setup (JSON)...", type: "button" }, lAct)
        .addEventListener("click", () => {
          const raw = win.prompt("Cole o conteúdo de rkoon-setup.json:");
          if (!raw) return;
          try { window.rKoonLayout.importSetup(raw); lStatus.textContent = "Setup importado com sucesso!"; }
          catch (e) { lStatus.textContent = "Erro ao importar: " + e; }
        });
    }

    const cFD = el(doc, "div", { className: "rkp-card" }, pane);
    el(doc, "h2", { className: "rkp-card-title", text: "Force Dark Mode Nativo & DarKoon Tor" }, cFD);
    if (window.rKoonForceDark) {
      addToggle(cFD, "Ativar Force Dark Mode inteligente global (botão direito gerencia exceções)", window.rKoonForceDark.isEnabled(), (v) => {
        window.rKoonForceDark.setEnabled(v);
      });
      const fdBl = el(doc, "p", { className: "rkp-hint", text: "Blacklist: " + (window.rKoonForceDark.getBlacklist().join(", ") || "nenhum site") }, cFD);
      const fdRow = el(doc, "div", { className: "rkp-row" }, cFD);
      const fdInp = el(doc, "input", { className: "rkp-input", type: "text", placeholder: "Adicionar domínio à blacklist (ex.: figma.com)" }, fdRow);
      el(doc, "button", { className: "rkp-btn", text: "Adicionar", type: "button" }, fdRow)
        .addEventListener("click", () => {
          if (!fdInp.value.trim()) return;
          window.rKoonForceDark.addBlack(fdInp.value.trim());
          fdInp.value = "";
          fdBl.textContent = "Blacklist: " + (window.rKoonForceDark.getBlacklist().join(", ") || "nenhum site");
        });
    }
    if (window.rKoonQoL) {
      addSlider(cFD, "Auto-Sleep de abas inativas", window.rKoonQoL.getSleepMinutes(), 0, 120, " min", (v) => {
        window.rKoonQoL.setSleepMinutes(v);
      });
    }
    const torBtnRow = el(doc, "div", { className: "rkp-actions" }, cFD);
    if (window.rKoonShortcuts) {
      el(doc, "button", { className: "rkp-btn", text: "Abrir Dicionário (-help)", type: "button" }, torBtnRow)
        .addEventListener("click", () => window.rKoonShortcuts.openHelp());
    }
    if (window.rKoonMusic) {
      el(doc, "button", { className: "rkp-btn", text: "Abrir Music Player Popout", type: "button" }, torBtnRow)
        .addEventListener("click", () => window.rKoonMusic.togglePopout());
    }
    if (window.rKoonQoL) {
      el(doc, "button", { className: "rkp-btn", text: "Abrir Easy Files (Ctrl+Shift+E)", type: "button" }, torBtnRow)
        .addEventListener("click", () => window.rKoonQoL.toggleEasyFiles());
    }

    // ---- Card 4: Tema, Modo Cor (Cozy/Zen) & Customização GX ----
    const cTh = el(doc, "div", { className: "rkp-card" }, pane);
    el(doc, "h2", { className: "rkp-card-title", text: "Tema, Modo Cor (Zen / Cozy) & Customização GX" }, cTh);

    if (window.rKoonTheme) {
      const modeRow = el(doc, "div", { className: "rkp-row" }, cTh);
      el(doc, "span", { className: "rkp-label", text: "Estética da interface" }, modeRow);
      const modeSeg = el(doc, "div", { className: "rkp-seg" }, modeRow);
      const colorInputs = {};
      const curMode = (th && th.mode === "color") ? "color" : "mono";
      const modeBtns = [];
      for (const [mVal, mLbl] of [["mono", "Monocromático (Cru)"], ["color", "Modo Cor (Cozy / Zen)"]]) {
        const mb = el(doc, "button", {
          className: "rkp-seg-btn" + (curMode === mVal ? " active" : ""),
          text: mLbl,
          type: "button",
        }, modeSeg);
        mb.addEventListener("click", () => {
          broadcastTheme("setMode", mVal);
          modeBtns.forEach((b) => b.classList.toggle("active", b === mb));
          const next = window.rKoonTheme.get();
          for (const [k, inp] of Object.entries(colorInputs)) inp.value = next[k] || "#e4e4e7";
        });
        modeBtns.push(mb);
      }

      const presetEntries = Object.entries(window.rKoonTheme.presets);
      for (const [grpKey, grpLbl] of [["mono", "Presets Monocromáticos"], ["color", "Presets Modo Cor (Cozy / Zen / GX)"]]) {
        el(doc, "p", { className: "rkp-hint", text: grpLbl }, cTh);
        const pWrap = el(doc, "div", { className: "rkp-presets" }, cTh);
        for (const [pname, pval] of presetEntries) {
          if ((pval.mode || "mono") !== grpKey) continue;
          const pb = el(doc, "button", { className: "rkp-pill", type: "button" }, pWrap);
          const dot = el(doc, "span", {}, pb);
          dot.style.cssText = `display:inline-block;width:10px;height:10px;border-radius:999px;margin-right:6px;vertical-align:middle;background:linear-gradient(135deg,${pval.accent},${pval.accent2 || pval.accent});border:1px solid rgba(255,255,255,0.28);`;
          el(doc, "span", { text: pname }, pb);
          pb.addEventListener("click", () => {
            broadcastTheme("applyPreset", pname);
            const next = window.rKoonTheme.get();
            modeBtns.forEach((b, idx) => b.classList.toggle("active", (idx === 1) === (next.mode === "color")));
            for (const [k, inp] of Object.entries(colorInputs)) inp.value = next[k] || "#e4e4e7";
          });
        }
      }

      const colorGrid = el(doc, "div", { className: "rkp-color-grid" }, cTh);
      colorGrid.style.cssText = "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;";
      for (const [key, lbl] of [
        ["bg", "Fundo"],
        ["surface", "Pods / Cards"],
        ["accent", "Destaque 1"],
        ["accent2", "Destaque 2"],
        ["text", "Texto"],
        ["icon", "Ícones"],
      ]) {
        const item = el(doc, "div", { className: "rkp-color-item" }, colorGrid);
        el(doc, "span", { className: "rkp-label", text: lbl }, item);
        const ci = el(doc, "input", { className: "rkp-color", type: "color", value: th[key] || th.accent || "#e4e4e7" }, item);
        colorInputs[key] = ci;
        ci.addEventListener("input", () => { const p = {}; p[key] = ci.value; broadcastTheme("apply", p); });
      }

      addSlider(cTh, "Arredondamento", th.radius ?? 10, 0, 18, "px", (v) => broadcastTheme("apply", { radius: v }));
      addSlider(cTh, "Glass Blur", th.blur ?? 26, 0, 36, "px", (v) => broadcastTheme("apply", { blur: v }));
      addSlider(cTh, "Opacidade Glass", th.opacity ?? 72, 40, 100, "%", (v) => broadcastTheme("apply", { opacity: v }));
      addSlider(cTh, "Saturação Zen Glass", th.sat ?? 140, 100, 220, "%", (v) => broadcastTheme("apply", { sat: v }));
      addSlider(cTh, "Brilho / Glow (Modo Cor)", th.glow ?? 45, 0, 100, "%", (v) => broadcastTheme("apply", { glow: v, mode: v > 0 ? "color" : (window.rKoonTheme.get().mode || "mono") }));
      addSlider(cTh, "Desfoque do Wallpaper", th.wpBlur ?? 0, 0, 24, "px", (v) => broadcastTheme("apply", { wpBlur: v }));
      addSlider(cTh, "Vinheta do Wallpaper", th.wpVignette ?? 14, 0, 75, "%", (v) => broadcastTheme("apply", { wpVignette: v }));

      addToggle(cTh, "Colorir logos e ilustrações do guaxinim no Modo Cor", th.colorizeImages !== false, (v) => {
        broadcastTheme("apply", { colorizeImages: !!v });
      });

      const thStatus = el(doc, "p", { className: "rkp-hint", text: "Exporte, importe ou restaure seu tema personalizado em JSON." }, cTh);
      const thAct = el(doc, "div", { className: "rkp-actions" }, cTh);
      el(doc, "button", { className: "rkp-btn", text: "Copiar JSON do Tema", type: "button" }, thAct)
        .addEventListener("click", () => {
          try {
            const clip = Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper);
            clip.copyString(window.rKoonTheme.exportJson());
            thStatus.textContent = "JSON do tema copiado para a área de transferência.";
          } catch (e) { thStatus.textContent = "Erro: " + e.message; }
        });
      el(doc, "button", { className: "rkp-btn", text: "Importar JSON...", type: "button" }, thAct)
        .addEventListener("click", () => {
          try {
            const raw = win.prompt("Cole o JSON do tema rKoon:");
            if (!raw) return;
            const next = window.rKoonTheme.importJson(raw);
            broadcastTheme("apply", next);
            modeBtns.forEach((b, idx) => b.classList.toggle("active", (idx === 1) === (next.mode === "color")));
            for (const [k, inp] of Object.entries(colorInputs)) inp.value = next[k] || "#e4e4e7";
            thStatus.textContent = "Tema importado e aplicado!";
          } catch (e) { thStatus.textContent = "JSON inválido: " + e.message; }
        });
      el(doc, "button", { className: "rkp-btn", text: "Restaurar Obsidian Mono", type: "button" }, thAct)
        .addEventListener("click", () => {
          broadcastTheme("reset");
          const next = window.rKoonTheme.get();
          modeBtns.forEach((b, idx) => b.classList.toggle("active", idx === 0));
          for (const [k, inp] of Object.entries(colorInputs)) inp.value = next[k] || "#e4e4e7";
          thStatus.textContent = "Tema restaurado para Obsidian Mono.";
        });
    }

    let animOn = true;
    try { animOn = Services.prefs.getBoolPref(PREF_ANIM, true); } catch (_) {}
    addToggle(cTh, "Animações suaves da interface", animOn, (v) => broadcastAnim(v));

    // ---- Card 4B: Modo Escuro Forçado (Estilo Opera GX — Whitelist & Blacklist) ----
    const cFd = el(doc, "div", { className: "rkp-card" }, pane);
    el(doc, "h2", { className: "rkp-card-title", text: "Modo Escuro Forçado (Estilo Opera GX)" }, cFd);
    el(doc, "p", { className: "rkp-hint", text: "Botão direito em qualquer página → Modo Escuro Forçado (rKoon) para alternar, colocar na Whitelist (sempre escuro) ou Blacklist (nunca forçar)." }, cFd);
    if (window.rKoonForceDark) {
      addToggle(cFd, "Forçar modo escuro nativamente em todas as páginas (Global)", window.rKoonForceDark.isEnabled(), (v) => {
        window.rKoonForceDark.setEnabled(!!v);
      });

      const buildDomainList = (titleText, getFn, addFn, removeFn, placeholder) => {
        el(doc, "p", { className: "rkp-label", text: titleText }, cFd);
        const addRow = el(doc, "div", { className: "rkp-actions" }, cFd);
        addRow.style.cssText = "display:flex;gap:8px;align-items:center;margin:6px 0 8px;";
        const inp = el(doc, "input", { type: "text", placeholder, className: "rkp-input" }, addRow);
        inp.style.cssText = "flex:1;padding:6px 10px;border-radius:8px;background:rgba(255,255,255,0.06);color:#f4f4f5;border:1px solid rgba(255,255,255,0.12);";
        const btnAdd = el(doc, "button", { className: "rkp-btn", text: "Adicionar", type: "button" }, addRow);
        const chipsWrap = el(doc, "div", { className: "rkp-presets" }, cFd);

        const renderChips = () => {
          while (chipsWrap.firstChild) chipsWrap.removeChild(chipsWrap.firstChild);
          const list = getFn();
          if (!list.length) {
            el(doc, "span", { className: "rkp-hint", text: "(nenhum domínio)" }, chipsWrap);
            return;
          }
          for (const dom of list) {
            const chip = el(doc, "button", { className: "rkp-pill", text: `${dom} ×`, type: "button", title: "Remover " + dom }, chipsWrap);
            chip.addEventListener("click", () => {
              removeFn(dom);
              renderChips();
            });
          }
        };

        btnAdd.addEventListener("click", () => {
          const val = (inp.value || "").trim().toLowerCase();
          if (!val) return;
          addFn(val);
          inp.value = "";
          renderChips();
        });
        inp.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter") { ev.preventDefault(); btnAdd.click(); }
        });
        renderChips();
      };

      buildDomainList(
        "Whitelist (Sempre Escuro — mesmo com global desligado)",
        () => window.rKoonForceDark.getWhitelist(),
        (d) => window.rKoonForceDark.addWhite(d),
        (d) => window.rKoonForceDark.removeWhite(d),
        "ex: wikipedia.org"
      );
      buildDomainList(
        "Blacklist (Nunca Forçar — tem prioridade sobre tudo)",
        () => window.rKoonForceDark.getBlacklist(),
        (d) => window.rKoonForceDark.addBlack(d),
        (d) => window.rKoonForceDark.removeBlack(d),
        "ex: github.com"
      );
    }

    // ---- Card 5: Atalhos ----
    const cKb = el(doc, "div", { className: "rkp-card" }, pane);
    el(doc, "h2", { className: "rkp-card-title", text: "Atalhos de Teclado" }, cKb);
    const kbList = el(doc, "div", { className: "rkp-kb-grid" }, cKb);
    for (const [k, desc] of [
      ["Ctrl + Alt + D", "Alternar modo da dock (Flutuante → Fixada → Inferior → Desativada)"],
      ["Ctrl + Alt + S", "Split View lado a lado"],
      ["Ctrl + Alt + V", "Split View empilhado"],
      ["Ctrl + Alt + G", "Adicionar aba / grade 2×2"],
      ["Ctrl + Alt + X", "Desvincular abas do Split View"],
    ]) {
      el(doc, "span", { className: "rkp-kbd", text: k }, kbList);
      el(doc, "span", { className: "rkp-kb-desc", text: desc }, kbList);
    }

    return pane;
  }

  let secLoaderAttempted = false;
  function ensureSecurityPrefsLoaded() {
    if (window.rKoonSecurityPrefs) return window.rKoonSecurityPrefs;
    if (secLoaderAttempted) return null;
    secLoaderAttempted = true;
    try {
      const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
      const f = chrm.clone();
      f.append("security-prefs.uc.js");
      if (f.exists()) {
        Services.scriptloader.loadSubScript("resource://rkoon/security-prefs.uc.js?t=" + Date.now(), window, "UTF-8");
      }
    } catch (_) {}
    return window.rKoonSecurityPrefs || null;
  }

  function mountSecuritySlots(doc, win) {
    try {
      if (!doc) return;
      const pane = doc.getElementById("rkoon-prefs-pane");
      if (!pane) return;
      let securitySlot = doc.getElementById("rkp-security-slot");
      if (!securitySlot) {
        securitySlot = el(doc, "div", { id: "rkp-security-slot", className: "rkp-slot rkp-security-slot" });
        pane.insertBefore(securitySlot, pane.children[3] || null);
      }
      let filtersSlot = doc.getElementById("rkp-filters-slot");
      if (!filtersSlot) {
        filtersSlot = el(doc, "div", { id: "rkp-filters-slot", className: "rkp-slot rkp-filters-slot" });
        pane.insertBefore(filtersSlot, securitySlot.nextSibling);
      }
      const secApi = ensureSecurityPrefsLoaded() || (win && win.rKoonSecurityPrefs);
      if (secApi && typeof secApi.mount === "function") {
        if (securitySlot.children.length === 0 || filtersSlot.children.length === 0) {
          secApi.mount(doc, { securitySlot, filtersSlot });
        }
      }
      try {
        doc.dispatchEvent(new win.CustomEvent("rkoon-prefs-rendered", {
          bubbles: true,
          detail: { securitySlot, filtersSlot },
        }));
      } catch (_) {}
    } catch (_) {}
  }

  function injectIntoPrefsDoc(doc) {
    try {
      if (!doc || !doc.location || !doc.location.href.startsWith("about:preferences")) return;
      const win = doc.defaultView;
      const locHash = (doc.location.hash || "").toLowerCase();
      if (locHash && locHash !== "#rkoon") {
        doc.__rkoonWantPane = false;
      } else if (locHash === "#rkoon") {
        doc.__rkoonWantPane = true;
      }
      democillafyPrefsDoc(doc);
      if (win) {
        win.setTimeout(() => democillafyPrefsDoc(doc), 150);
        win.setTimeout(() => democillafyPrefsDoc(doc), 500);
      }
      if (doc.getElementById("category-rkoon")) {
        if (typeof doc.__rkoonSyncPane === "function") {
          doc.__rkoonSyncPane(false);
        }
        mountSecuritySlots(doc, win);
        return;
      }
      const categories = doc.getElementById("categories");
      const mainPane = doc.getElementById("mainPrefPane") || doc.querySelector("main") || doc.body;
      if (!categories || !mainPane) return;

      const navBtn = doc.createElementNS(HTML_NS, "moz-page-nav-button");
      navBtn.id = "category-rkoon";
      navBtn.setAttribute("view", "paneRKoon");
      navBtn.setAttribute("iconsrc", "resource://rkoon/assets/rkoon-icon.png");
      navBtn.textContent = "rKoon & Barra Lateral";
      categories.insertBefore(navBtn, categories.firstChild);

      const pane = buildPane(doc, win);
      mainPane.insertBefore(pane, mainPane.firstChild);

      mountSecuritySlots(doc, win);
      if (win) {
        win.setTimeout(() => mountSecuritySlots(doc, win), 150);
        win.setTimeout(() => mountSecuritySlots(doc, win), 500);
      }

      // Keep about:preferences#experimental light DOM + Shadow DOM free of Mozilla/Firefox strings & links
      try {
        doc.__rkoonShadowObsList = [];
        let scrubTimer = null;
        const scheduleScrub = () => {
          if (scrubTimer) return;
          scrubTimer = win.setTimeout(() => {
            scrubTimer = null;
            democillafyPrefsDoc(doc);
          }, 40);
        };
        doc.__rkoonScheduleScrub = scheduleScrub;
        const expObs = {
          observe() { scheduleScrub(); },
        };
        Services.obs.addObserver(expObs, "experimental-pane-features-rendered");
        const domScrubObs = new win.MutationObserver(() => scheduleScrub());
        domScrubObs.observe(doc.documentElement || mainPane, { childList: true, subtree: true, characterData: true });
        if (doc.l10n && doc.l10n.ready && typeof doc.l10n.ready.then === "function") {
          doc.l10n.ready.then(() => scheduleScrub()).catch(() => {});
        }
        win.addEventListener("unload", () => {
          try { Services.obs.removeObserver(expObs, "experimental-pane-features-rendered"); } catch (_) {}
          try { domScrubObs.disconnect(); } catch (_) {}
          try {
            for (const o of (doc.__rkoonShadowObsList || [])) o.disconnect();
          } catch (_) {}
        }, { once: true });
        win.setTimeout(() => democillafyPrefsDoc(doc), 150);
        win.setTimeout(() => democillafyPrefsDoc(doc), 500);
        win.setTimeout(() => democillafyPrefsDoc(doc), 1200);
      } catch (_) {}

      function showRKoonPane(explicitUserAction) {
        const curHash = (doc.location && doc.location.hash ? doc.location.hash : "").toLowerCase();
        if (!explicitUserAction && curHash && curHash !== "#rkoon") {
          hideRKoonPane();
          return;
        }
        doc.__rkoonWantPane = true;
        for (const child of mainPane.children) {
          if (child === pane) { child.hidden = false; child.removeAttribute("hidden"); }
          else { child.hidden = true; }
        }
        for (const b of categories.querySelectorAll("moz-page-nav-button")) {
          if (b === navBtn) { b.selected = true; b.setAttribute("aria-current", "page"); }
          else { b.selected = false; b.removeAttribute("aria-current"); }
        }
        if (win.history && win.location.hash !== "#rkoon") {
          win.history.replaceState(null, "", "about:preferences#rkoon");
        }
        try { win.scrollTo(0, 0); } catch (_) {}
      }

      function hideRKoonPane() {
        doc.__rkoonWantPane = false;
        pane.hidden = true;
        pane.setAttribute("hidden", "true");
        navBtn.selected = false;
        navBtn.removeAttribute("aria-current");
      }

      function syncPaneForLocation(explicitUserAction) {
        const h = (doc.location && doc.location.hash ? doc.location.hash : "").toLowerCase();
        if (h && h !== "#rkoon") {
          hideRKoonPane();
          return;
        }
        if (explicitUserAction || h === "#rkoon" || doc.__rkoonWantPane) {
          showRKoonPane(explicitUserAction);
        } else {
          hideRKoonPane();
        }
      }
      doc.__rkoonSyncPane = syncPaneForLocation;

      try {
        if (typeof win.register_module === "function") {
          win.register_module("paneRKoon", { initialized: true, init() {}, showPane() { showRKoonPane(true); } });
        }
      } catch (_) {}

      try {
        if (typeof win.gotoPref === "function" && !win.__rkoonWrappedGotoPref) {
          win.__rkoonWrappedGotoPref = true;
          const origGoto = win.gotoPref.bind(win);
          win.gotoPref = async function (aCategory, aShowReason) {
            const cat = String(aCategory || "").toLowerCase();
            const hash = String(win.location.hash || "").toLowerCase();
            if (cat === "panerkoon" || cat === "rkoon" || (!aCategory && hash === "#rkoon")) {
              showRKoonPane(true);
              return;
            }
            hideRKoonPane();
            const res = await origGoto(aCategory, aShowReason);
            if (cat && cat !== "panerkoon" && cat !== "rkoon") hideRKoonPane();
            return res;
          };
        }
      } catch (_) {}

      navBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        showRKoonPane(true);
      }, true);

      categories.addEventListener("change-view", (ev) => {
        const view = (ev.detail && ev.detail.view) || (ev.target && ev.target.getAttribute && ev.target.getAttribute("view"));
        if (view === "paneRKoon") showRKoonPane(true);
        else if (view) hideRKoonPane();
      });

      for (const other of categories.querySelectorAll("moz-page-nav-button")) {
        if (other !== navBtn) other.addEventListener("click", () => hideRKoonPane(), true);
      }

      // Per-document guard: keep paneRKoon visible only when this document actually targets #rkoon
      try {
        const obs = new win.MutationObserver(() => {
          const h = (doc.location && doc.location.hash ? doc.location.hash : "").toLowerCase();
          if (doc.__rkoonWantPane && (!h || h === "#rkoon") && pane.hidden) {
            showRKoonPane(false);
          } else if (h && h !== "#rkoon" && !pane.hidden) {
            hideRKoonPane();
          }
        });
        obs.observe(pane, { attributes: true, attributeFilter: ["hidden"] });
        setTimeout(() => obs.disconnect(), 2000);
      } catch (_) {}

      syncPaneForLocation(false);
      if (doc.__rkoonWantPane && (!locHash || locHash === "#rkoon")) {
        setTimeout(() => syncPaneForLocation(false), 100);
        setTimeout(() => syncPaneForLocation(false), 350);
        setTimeout(() => syncPaneForLocation(false), 750);
        setTimeout(() => syncPaneForLocation(false), 1300);
        setTimeout(() => { doc.__rkoonWantPane = false; }, 1800);
      }

      win.addEventListener("hashchange", () => {
        const h = (doc.location && doc.location.hash ? doc.location.hash : "").toLowerCase();
        if (h === "#rkoon") {
          showRKoonPane(true);
          mountSecuritySlots(doc, win);
        } else {
          hideRKoonPane();
        }
        try {
          democillafyPrefsDoc(doc);
          win.setTimeout(() => democillafyPrefsDoc(doc), 150);
          win.setTimeout(() => democillafyPrefsDoc(doc), 500);
          win.setTimeout(() => democillafyPrefsDoc(doc), 1000);
        } catch (_) {}
      });
    } catch (e) {
      try { if (window.__rkoonLog) window.__rkoonLog("ERROR prefs-page injectIntoPrefsDoc: " + e + "\n" + (e && e.stack ? e.stack : "")); } catch (_) {}
      try { Cu.reportError("rkoon prefs-page error: " + e); } catch (_) {}
    }
  }

  function scanOpenTabs() {
    if (typeof gBrowser === "undefined") return;
    for (const tab of gBrowser.tabs) {
      try {
        const b = tab.linkedBrowser;
        if (b && !b.isRemoteBrowser && b.contentDocument && b.contentDocument.location.href.startsWith("about:preferences")) {
          injectIntoPrefsDoc(b.contentDocument);
        }
      } catch (_) {}
    }
  }

  function init() {
    if (typeof gBrowser !== "undefined") {
      gBrowser.tabContainer.addEventListener("TabSelect", () => setTimeout(scanOpenTabs, 50));
      gBrowser.addTabsProgressListener({
        onStateChange(browser, _wp, aStateFlags) {
          try {
            if (browser && !browser.isRemoteBrowser && browser.currentURI && browser.currentURI.spec.startsWith("about:preferences")) {
              const doc = browser.contentDocument;
              if (doc && !doc.__rkoonLoadHooked) {
                doc.__rkoonLoadHooked = true;
                doc.addEventListener("DOMContentLoaded", () => injectIntoPrefsDoc(doc), { once: true });
                if (browser.contentWindow) {
                  browser.contentWindow.addEventListener("load", () => injectIntoPrefsDoc(doc), { once: true });
                }
              }
              if (aStateFlags && (aStateFlags & Ci.nsIWebProgressListener.STATE_STOP)) {
                injectIntoPrefsDoc(doc);
              }
              setTimeout(() => injectIntoPrefsDoc(browser.contentDocument), 60);
              setTimeout(() => injectIntoPrefsDoc(browser.contentDocument), 260);
              setTimeout(() => injectIntoPrefsDoc(browser.contentDocument), 600);
            }
          } catch (_) {}
        },
        onLocationChange(browser) {
          try {
            if (browser && !browser.isRemoteBrowser && browser.currentURI && browser.currentURI.spec.startsWith("about:preferences")) {
              injectIntoPrefsDoc(browser.contentDocument);
              setTimeout(() => injectIntoPrefsDoc(browser.contentDocument), 60);
              setTimeout(() => injectIntoPrefsDoc(browser.contentDocument), 260);
              setTimeout(() => injectIntoPrefsDoc(browser.contentDocument), 600);
            }
          } catch (_) {}
        },
      });
    }
    document.addEventListener("DOMContentLoaded", (ev) => {
      if (ev.target && ev.target.location && ev.target.location.href.startsWith("about:preferences")) {
        injectIntoPrefsDoc(ev.target);
      }
    }, true);
    setTimeout(scanOpenTabs, 200);
    setTimeout(scanOpenTabs, 800);
  }

  init();
})();
