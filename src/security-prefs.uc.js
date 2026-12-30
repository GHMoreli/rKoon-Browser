// rKoon Browser — Security Controls (Session vs Permanent), Detectors & AdGuard/ABP Filter Editor UI (safe DOM only)
(function () {
  "use strict";

  if (window.__rkoonSecurityPrefsLoaded) return;
  window.__rkoonSecurityPrefsLoaded = true;

  const HTML_NS = "http://www.w3.org/1999/xhtml";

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

  const SECURITY_PREFS_CATALOG = [
    { pref: "dom.security.https_only_mode", type: "bool", label: "Modo HTTPS-Only", desc: "Bloqueia HTTP puro e exige HTTPS em todas as conexões.", def: false },
    { pref: "dom.security.https_first", type: "bool", label: "HTTPS-First", desc: "Tenta HTTPS antes de HTTP preservando compatibilidade.", def: true },
    { pref: "privacy.trackingprotection.enabled", type: "bool", label: "ETP (Anti-Rastreamento)", desc: "Proteção aprimorada contra rastreadores conhecidos.", def: true },
    { pref: "privacy.trackingprotection.fingerprinting.enabled", type: "bool", label: "Proteção Fingerprinting (ETP)", desc: "Bloqueia scripts classificados como fingerprinters.", def: false },
    { pref: "privacy.resistFingerprinting", type: "bool", label: "Resist Fingerprinting (RFP)", desc: "Uniformiza canvas, fuso horário e APIs (pode alterar sites).", def: false },
    { pref: "privacy.resistFingerprinting.letterboxing", type: "bool", label: "RFP Letterboxing", desc: "Adiciona margens discretas para ocultar resolução real.", def: false },
    { pref: "media.peerconnection.enabled", type: "bool", label: "WebRTC Ativo", desc: "Desative para eliminar vazamento P2P de IP (afeta chamadas Web).", def: true },
    { pref: "media.peerconnection.ice.proxy_only_if_behind_proxy", type: "bool", label: "WebRTC Somente via Proxy", desc: "Força ICE/STUN a trafegar apenas pelo proxy ativo.", def: true },
    { pref: "beacon.enabled", type: "bool", label: "Navigator sendBeacon", desc: "Desative para bloquear telemetria ao sair da página.", def: false },
    { pref: "privacy.globalprivacycontrol.enabled", type: "bool", label: "Global Privacy Control (GPC)", desc: "Envia cabeçalho Sec-GPC solicitando não rastreamento.", def: true },
    { pref: "javascript.enabled", type: "bool", label: "Execução de JavaScript", desc: "Desativar oferece blindagem máxima em .onion, mas quebra apps web.", def: true },
    { pref: "browser.safebrowsing.malware.enabled", type: "bool", label: "SafeBrowsing Remoto", desc: "Verificação de malware do navegador (desative para zero consulta externa).", def: false },
    {
      pref: "network.trr.mode",
      type: "int",
      label: "DNS-over-HTTPS (TRR)",
      desc: "5 = Desligado (usa DNS remoto do Tor); 2 = DoH com fallback; 3 = DoH estrito.",
      def: 5,
      options: [
        [5, "5 — Off (Tor DNS Remoto)"],
        [2, "2 — DoH Fallback"],
        [3, "3 — DoH Estrito"],
      ],
    },
    {
      pref: "network.cookie.cookieBehavior",
      type: "int",
      label: "Comportamento de Cookies",
      desc: "5 = Total Cookie Protection; 1 = Bloquear 3ºs; 2 = Bloquear todos.",
      def: 5,
      options: [
        [5, "5 — Total Cookie Protection"],
        [1, "1 — Bloquear Terceiros"],
        [2, "2 — Bloquear Todos"],
        [0, "0 — Permitir Todos"],
      ],
    },
    {
      pref: "network.http.referer.XOriginTrimmingPolicy",
      type: "int",
      label: "Corte de Referrer Cross-Origin",
      desc: "Controla o quanto da URL de origem é enviada a outros sites.",
      def: 1,
      options: [
        [0, "0 — Completo"],
        [1, "1 — Apenas Origem se Diferente"],
        [2, "2 — Sempre Apenas Origem"],
      ],
    },
  ];

  function readPref(item) {
    try {
      if (item.type === "bool") return Services.prefs.getBoolPref(item.pref, item.def);
      if (item.type === "int") return Services.prefs.getIntPref(item.pref, item.def);
      return Services.prefs.getStringPref(item.pref, String(item.def || ""));
    } catch (_) {
      return item.def;
    }
  }

  function formatPrefVal(item, val) {
    if (item.type === "bool") return val ? "Ativo (true)" : "Desativado (false)";
    if (item.options) {
      const hit = item.options.find(([v]) => v === val);
      if (hit) return hit[1];
    }
    return String(val);
  }

  function renderSecuritySlot(doc, slot) {
    clearNode(slot);
    const sess = window.rKoonSecuritySession;
    const det = window.rKoonDetectors;
    const pg = window.rKoonPasswordGuard;
    const dg = window.rKoonDownloadGuard;

    // ---- Card A: Controles de Segurança ("Só nesta sessão" vs "Permanente") ----
    const cardA = el(doc, "div", { className: "rkp-card rksec-card" }, slot);
    const topA = el(doc, "div", { className: "rkp-row" }, cardA);
    el(doc, "h2", { className: "rkp-card-title", text: "Controles de Segurança: Só nesta sessão vs Permanente" }, topA);

    const overrides = sess ? sess.getOverrides() : [];
    if (overrides.length > 0 && sess) {
      const revAllBtn = el(doc, "button", {
        className: "rkp-btn",
        type: "button",
        text: `Reverter ${overrides.length} da sessão`,
      }, topA);
      revAllBtn.addEventListener("click", () => {
        sess.revertAll();
        renderSecuritySlot(doc, slot);
      });
    }

    el(doc, "p", {
      className: "rkp-hint",
      text: "Escolha 'Só nesta sessão' para testar ou contornar um site quebrado revertendo automaticamente ao reiniciar (inclusive em caso de crash), ou 'Permanente' para persistir no cofre.",
    }, cardA);

    const grid = el(doc, "div", { className: "rksec-list" }, cardA);

    for (const item of SECURITY_PREFS_CATALOG) {
      const curVal = readPref(item);
      const isOverridden = sess ? sess.isSessionOverridden(item.pref) : false;
      const origVal = isOverridden ? sess.getOriginalValue(item.pref) : undefined;

      const row = el(doc, "div", { className: "rksec-pref-row" + (isOverridden ? " is-session" : "") }, grid);
      const info = el(doc, "div", { className: "rksec-pref-info" }, row);
      const titleLine = el(doc, "div", { className: "rksec-pref-title" }, info);
      el(doc, "span", { className: "rkp-label", text: item.label }, titleLine);
      if (isOverridden) {
        el(doc, "span", {
          className: "rksec-session-pill",
          text: `Só nesta sessão (orig: ${formatPrefVal(item, origVal)})`,
        }, titleLine);
      }
      el(doc, "div", { className: "rkp-hint", text: item.desc }, info);

      const controls = el(doc, "div", { className: "rksec-pref-controls" }, row);
      let getPendingVal;

      if (item.type === "bool") {
        const cb = el(doc, "input", { type: "checkbox", className: "rksec-cb" }, controls);
        cb.checked = !!curVal;
        const stateLbl = el(doc, "span", { className: "rkp-val", text: cb.checked ? "ON" : "OFF" }, controls);
        cb.addEventListener("change", () => {
          stateLbl.textContent = cb.checked ? "ON" : "OFF";
        });
        getPendingVal = () => !!cb.checked;
      } else if (item.options) {
        const sel = el(doc, "select", { className: "rkp-input rksec-select" }, controls);
        for (const [val, lbl] of item.options) {
          const opt = el(doc, "option", { value: String(val), text: lbl }, sel);
          if (val === curVal) opt.selected = true;
        }
        getPendingVal = () => parseInt(sel.value, 10);
      } else {
        const inp = el(doc, "input", { className: "rkp-input", type: "text", value: String(curVal) }, controls);
        getPendingVal = () => inp.value;
      }

      const btnSession = el(doc, "button", {
        className: "rkp-btn rksec-btn-sm",
        type: "button",
        text: "Só nesta sessão",
        title: "Aplica somente até fechar ou reiniciar o navegador",
      }, controls);
      btnSession.addEventListener("click", () => {
        const nv = getPendingVal();
        if (sess) sess.applySessionOverride(item.pref, nv);
        renderSecuritySlot(doc, slot);
      });

      const btnPerm = el(doc, "button", {
        className: "rkp-btn rkp-btn-primary rksec-btn-sm",
        type: "button",
        text: "Permanente",
        title: "Persiste definitivamente neste cofre",
      }, controls);
      btnPerm.addEventListener("click", () => {
        const nv = getPendingVal();
        if (sess) sess.applyPermanent(item.pref, nv);
        else if (item.type === "bool") Services.prefs.setBoolPref(item.pref, !!nv);
        else if (item.type === "int") Services.prefs.setIntPref(item.pref, parseInt(nv, 10) || 0);
        renderSecuritySlot(doc, slot);
      });

      if (isOverridden && sess) {
        const btnRev = el(doc, "button", {
          className: "rkp-btn rksec-btn-sm",
          type: "button",
          text: "Reverter",
        }, controls);
        btnRev.addEventListener("click", () => {
          sess.revertPref(item.pref);
          renderSecuritySlot(doc, slot);
        });
      }
    }

    // ---- Card B: Detectores Locais (Phishing, .onion & Rastreadores) ----
    if (det) {
      const cardB = el(doc, "div", { className: "rkp-card rksec-card" }, slot);
      el(doc, "h2", { className: "rkp-card-title", text: "Detectores Locais (Phishing, .onion & Rastreadores)" }, cardB);
      const st = det.getState();
      el(doc, "p", {
        className: "rkp-hint",
        text: `100% local (zero consulta externa) · Phish bloqueados: ${st.blockedPhishCount} · Rastreadores: ${st.blockedTrackerCount} · Parâmetros removidos: ${st.strippedParamCount}`,
      }, cardB);

      const detItems = [
        ["__phishing__", "Anti-Phishing Geral", st.phishingEnabled],
        ["homograph", "Homógrafo IDN / Alfabetos Mistos (xn--)", st.detectors.homograph],
        ["heuristic", "Heurística (@ userinfo, login por IP, typosquatting)", st.detectors.heuristic],
        ["blocklist", "Blocklist Local de Phishing", st.detectors.blocklist],
        ["onionGuard", "Guarda .onion (clones e endereços malformados)", st.detectors.onionGuard],
        ["trackerDetector", "Detector de Scripts/Pixels Rastreadores", st.detectors.trackerDetector],
        ["queryStrip", "Remoção Automática de Parâmetros (utm_*, fbclid, gclid...)", st.detectors.queryStrip],
      ];

      for (const [id, lbl, checked] of detItems) {
        const tLbl = el(doc, "label", { className: "rkp-toggle" }, cardB);
        const cb = el(doc, "input", { type: "checkbox" }, tLbl);
        cb.checked = !!checked;
        el(doc, "span", { text: lbl }, tLbl);
        cb.addEventListener("change", () => {
          if (id === "__phishing__") det.setPhishingEnabled(cb.checked);
          else det.setDetectorEnabled(id, cb.checked);
          renderSecuritySlot(doc, slot);
        });
      }

      // Site allowlist for detectors
      el(doc, "span", { className: "rkp-label", text: "Sites com detectores desabilitados" }, cardB);
      const sRow = el(doc, "div", { className: "rkp-row" }, cardB);
      const sInp = el(doc, "input", { className: "rkp-input", type: "text", placeholder: "ex: portal-interno.empresa.local" }, sRow);
      const sAdd = el(doc, "button", { className: "rkp-btn", type: "button", text: "+ Liberar Site" }, sRow);
      sAdd.addEventListener("click", () => {
        if (sInp.value.trim()) {
          det.allowSite(sInp.value.trim());
          sInp.value = "";
          renderSecuritySlot(doc, slot);
        }
      });
      const sWrap = el(doc, "div", { className: "rkp-presets" }, cardB);
      if (st.allowedSites.length === 0) {
        el(doc, "span", { className: "rkp-hint", text: "Nenhum site dispensado dos detectores." }, sWrap);
      } else {
        for (const site of st.allowedSites) {
          const pill = el(doc, "button", { className: "rkp-pill", type: "button", text: `${site} ×` }, sWrap);
          pill.addEventListener("click", () => {
            det.removeAllowedSite(site);
            renderSecuritySlot(doc, slot);
          });
        }
      }

      // Individual tracker / param rule toggles
      el(doc, "span", { className: "rkp-label", text: "Desabilitar regras específicas de rastreadores / parâmetros" }, cardB);
      const rWrap = el(doc, "div", { className: "rkp-presets" }, cardB);
      for (const tr of st.trackerRules) {
        const b = el(doc, "button", {
          className: "rkp-pill" + (tr.enabled ? "" : " rksec-pill-off"),
          type: "button",
          text: `${tr.label}: ${tr.enabled ? "ON" : "OFF"}`,
        }, rWrap);
        b.addEventListener("click", () => {
          if (tr.enabled) det.disableRule(tr.id);
          else det.enableRule(tr.id);
          renderSecuritySlot(doc, slot);
        });
      }
      for (const p of ["utm_source", "fbclid", "gclid", "mc_cid", "igshid"]) {
        const key = "param:" + p;
        const off = st.disabledRules.includes(key);
        const b = el(doc, "button", {
          className: "rkp-pill" + (off ? " rksec-pill-off" : ""),
          type: "button",
          text: `?${p}: ${off ? "OFF" : "Strip"}`,
        }, rWrap);
        b.addEventListener("click", () => {
          if (off) det.enableRule(key);
          else det.disableRule(key);
          renderSecuritySlot(doc, slot);
        });
      }
    }

    // ---- Card C: Cofre de Senhas & Controle de Downloads ----
    const cardC = el(doc, "div", { className: "rkp-card rksec-card" }, slot);
    el(doc, "h2", { className: "rkp-card-title", text: "Cofre de Senhas (Hardening) & Downloads" }, cardC);
    if (pg) {
      const pst = pg.getState();
      el(doc, "p", {
        className: "rkp-hint",
        text: pst.burner
          ? "Modo DarKoon Burner: armazenamento de senhas desativado e exportação bloqueada."
          : `Senha-Mestra: ${pst.primaryPasswordSet ? "ATIVA (Obrigatória)" : "PENDENTE (Bloqueando gravação)"} · Exportação CSV: BLOQUEADA por política.`,
      }, cardC);
      if (!pst.burner) {
        const pRow = el(doc, "div", { className: "rkp-row" }, cardC);
        el(doc, "span", { className: "rkp-label", text: `Bloqueio automático por inatividade (${pst.idleMinutes} min)` }, pRow);
        const pInp = el(doc, "input", { className: "rkp-input rksec-num", type: "number", min: "1", max: "120", value: String(pst.idleMinutes || 5) }, pRow);
        const pSave = el(doc, "button", { className: "rkp-btn", type: "button", text: "Aplicar" }, pRow);
        pSave.addEventListener("click", () => {
          pg.setIdleMinutes(parseInt(pInp.value, 10) || 5);
          renderSecuritySlot(doc, slot);
        });
        const pAct = el(doc, "div", { className: "rkp-actions" }, cardC);
        if (!pst.primaryPasswordSet) {
          el(doc, "button", { className: "rkp-btn rkp-btn-primary", type: "button", text: "Configurar Senha-Mestra..." }, pAct)
            .addEventListener("click", () => { pg.promptPrimaryPassword(); renderSecuritySlot(doc, slot); });
        }
        el(doc, "button", { className: "rkp-btn", type: "button", text: "Trancar Cofre Agora" }, pAct)
          .addEventListener("click", () => { pg.lockNow(); renderSecuritySlot(doc, slot); });
      }
    }
    if (dg) {
      const dst = dg.getState();
      el(doc, "p", {
        className: "rkp-hint",
        text: dst.burnerBlockAll
          ? `DarKoon Burner: 100% dos downloads bloqueados (incluindo blob:/data:). Bloqueados nesta sessão: ${dst.blockedCount}.`
          : `Modo Normal: downloads de risco (.exe, .msi, .ps1, .bat, .js, .iso...) exigem confirmação. Interceptados: ${dst.quarantinedCount}.`,
      }, cardC);
      if (!dst.burnerBlockAll) {
        const dlLbl = el(doc, "label", { className: "rkp-toggle" }, cardC);
        const dlCb = el(doc, "input", { type: "checkbox" }, dlLbl);
        dlCb.checked = !!dst.guardHighRisk;
        el(doc, "span", { text: "Exigir confirmação explícita e limpar parciais para arquivos de alto risco" }, dlLbl);
        dlCb.addEventListener("change", () => dg.setGuardHighRisk(dlCb.checked));
      }
    }
  }

  function renderFiltersSlot(doc, slot) {
    clearNode(slot);
    const sh = window.rKoonShield;
    if (!sh) return;

    const card = el(doc, "div", { className: "rkp-card rksec-card" }, slot);
    el(doc, "h2", { className: "rkp-card-title", text: "Editor de Filtros & Regras (AdGuard / AdBlock Plus)" }, card);
    el(doc, "p", {
      className: "rkp-hint",
      text: "Suporta sintaxe ABP completa: ||dominio^, @@||excecao^, $third-party, $script, $image, $stylesheet, $xmlhttprequest, $subdocument, $domain=a|~b e regras cosméticas ##seletor / #@#seletor.",
    }, card);

    // Multi-list toggles
    const lists = sh.getLists ? sh.getLists() : [];
    const listWrap = el(doc, "div", { className: "rksec-lists-grid" }, card);
    for (const lst of lists) {
      const item = el(doc, "label", { className: "rksec-list-item" }, listWrap);
      const cb = el(doc, "input", { type: "checkbox" }, item);
      cb.checked = !!lst.enabled;
      const meta = el(doc, "div", {}, item);
      el(doc, "div", { className: "rkp-label", text: lst.name }, meta);
      el(doc, "div", { className: "rkp-hint", text: `${(lst.count || 0).toLocaleString("pt-BR")} regras` }, meta);
      cb.addEventListener("change", () => {
        sh.setListEnabled(lst.id, cb.checked);
        renderFiltersSlot(doc, slot);
      });
    }

    // URL Tester
    el(doc, "span", { className: "rkp-label", text: "Testar URL contra regras ativas" }, card);
    const testRow = el(doc, "div", { className: "rkp-row" }, card);
    const testUrlIn = el(doc, "input", { className: "rkp-input", type: "text", placeholder: "https://ads.exemplo.com/tracker.js" }, testRow);
    const testPageIn = el(doc, "input", { className: "rkp-input", type: "text", placeholder: "Site atual (opcional, ex: site.com)" }, testRow);
    const testBtn = el(doc, "button", { className: "rkp-btn", type: "button", text: "Testar" }, testRow);
    const testOut = el(doc, "p", { className: "rkp-hint", text: "" }, card);
    testBtn.addEventListener("click", () => {
      const r = sh.testUrl(testUrlIn.value.trim(), testPageIn.value.trim(), "script");
      if (r.error) testOut.textContent = "URL inválida: " + r.error;
      else testOut.textContent = r.blocked ? `BLOQUEADO pela regra: ${r.rule} (${r.source})` : `PERMITIDO (${r.reason || "nenhuma regra de bloqueio"})`;
    });

    // Add single rule / exception
    el(doc, "span", { className: "rkp-label", text: "Adicionar regra ou exceção" }, card);
    const addRow = el(doc, "div", { className: "rkp-row" }, card);
    const ruleIn = el(doc, "input", { className: "rkp-input", type: "text", placeholder: "ex: ||ads.exemplo^$third-party  ou  @@||confiavel.com^  ou  exemplo.com##.banner" }, addRow);
    const addBtn = el(doc, "button", { className: "rkp-btn rkp-btn-primary", type: "button", text: "+ Adicionar" }, addRow);
    addBtn.addEventListener("click", () => {
      if (ruleIn.value.trim()) {
        sh.addCustomRule(ruleIn.value.trim());
        ruleIn.value = "";
        renderFiltersSlot(doc, slot);
      }
    });

    // Custom rules list
    const customRules = sh.getCustomRules ? sh.getCustomRules() : [];
    const rulesListBox = el(doc, "div", { className: "rksec-rules-box" }, card);
    for (const r of customRules) {
      if (!r.raw || r.raw.startsWith("!")) continue;
      const rRow = el(doc, "div", { className: "rksec-rule-row" }, rulesListBox);
      const cb = el(doc, "input", { type: "checkbox" }, rRow);
      cb.checked = r.enabled !== false;
      cb.addEventListener("change", () => {
        sh.toggleCustomRule(r.raw, cb.checked);
        renderFiltersSlot(doc, slot);
      });
      el(doc, "code", { className: "rksec-rule-code" + (cb.checked ? "" : " off"), text: r.raw }, rRow);
      const delBtn = el(doc, "button", { className: "rkp-btn rksec-btn-sm", type: "button", text: "×", title: "Remover regra" }, rRow);
      delBtn.addEventListener("click", () => {
        sh.removeCustomRule(r.raw);
        renderFiltersSlot(doc, slot);
      });
    }

    // Bulk editor
    el(doc, "span", { className: "rkp-label", text: "Editor em massa (uma regra por linha)" }, card);
    const ta = el(doc, "textarea", { className: "rkp-input rksec-textarea", rows: "6" }, card);
    ta.value = customRules.map((r) => r.raw).join("\n");
    const bulkAct = el(doc, "div", { className: "rkp-actions" }, card);
    el(doc, "button", { className: "rkp-btn rkp-btn-primary", type: "button", text: "Salvar Regras Personalizadas" }, bulkAct)
      .addEventListener("click", () => {
        sh.setCustomRulesText(ta.value);
        renderFiltersSlot(doc, slot);
      });

    // Disabled built-in rules
    const disabled = sh.getDisabledRules ? sh.getDisabledRules() : [];
    if (disabled.length > 0) {
      el(doc, "span", { className: "rkp-label", text: "Regras de lista desabilitadas pelo usuário" }, card);
      const dWrap = el(doc, "div", { className: "rkp-presets" }, card);
      for (const dr of disabled) {
        const pill = el(doc, "button", { className: "rkp-pill", type: "button", text: `${dr} (reativar)` }, dWrap);
        pill.addEventListener("click", () => {
          sh.enableRule(dr);
          renderFiltersSlot(doc, slot);
        });
      }
    }
  }

  function mount(doc, slots) {
    try {
      if (!doc) return;
      let secSlot = slots?.securitySlot || doc.getElementById("rkp-security-slot");
      let fltSlot = slots?.filtersSlot || doc.getElementById("rkp-filters-slot");

      const pane = doc.getElementById("rkoon-prefs-pane");
      if ((!secSlot || !fltSlot) && pane) {
        if (!secSlot) {
          secSlot = el(doc, "div", { id: "rkp-security-slot" });
          pane.insertBefore(secSlot, pane.children[2] || null);
        }
        if (!fltSlot) {
          fltSlot = el(doc, "div", { id: "rkp-filters-slot" });
          pane.insertBefore(fltSlot, secSlot.nextSibling);
        }
      }

      if (secSlot) renderSecuritySlot(doc, secSlot);
      if (fltSlot) renderFiltersSlot(doc, fltSlot);
      try { if (window.__rkoonLog) window.__rkoonLog("OK: security-prefs mounted into about:preferences"); } catch (_) {}
    } catch (e) {
      try { if (window.__rkoonLog) window.__rkoonLog("ERROR security-prefs mount: " + e); } catch (_) {}
    }
  }

  window.rKoonSecurityPrefs = { mount };

  function tryHookPrefsDoc(doc) {
    if (!doc || !doc.location || !doc.location.href.startsWith("about:preferences")) return;
    if (!doc.__rkoonSecPrefsHooked) {
      doc.__rkoonSecPrefsHooked = true;
      doc.addEventListener("rkoon-prefs-rendered", (ev) => {
        mount(doc, ev.detail || {});
      });
    }
    if (doc.getElementById("rkoon-prefs-pane")) {
      const secSlot = doc.getElementById("rkp-security-slot");
      const fltSlot = doc.getElementById("rkp-filters-slot");
      if (!secSlot || !fltSlot || secSlot.childElementCount === 0 || fltSlot.childElementCount === 0) {
        mount(doc, { securitySlot: secSlot, filtersSlot: fltSlot });
      }
    }
  }

  function scanPrefsDocs() {
    if (typeof gBrowser === "undefined") return;
    for (const tab of gBrowser.tabs) {
      try {
        const b = tab.linkedBrowser;
        if (b && !b.isRemoteBrowser && b.contentDocument && b.contentDocument.location.href.startsWith("about:preferences")) {
          tryHookPrefsDoc(b.contentDocument);
        }
      } catch (_) {}
    }
  }

  document.addEventListener("DOMContentLoaded", (ev) => {
    tryHookPrefsDoc(ev.target);
  }, true);

  if (typeof gBrowser !== "undefined") {
    gBrowser.addTabsProgressListener({
      onStateChange(browser) {
        try {
          if (browser && !browser.isRemoteBrowser && browser.currentURI && browser.currentURI.spec.startsWith("about:preferences")) {
            setTimeout(() => tryHookPrefsDoc(browser.contentDocument), 120);
          }
        } catch (_) {}
      },
    });
  }
  setTimeout(scanPrefsDocs, 400);
})();
