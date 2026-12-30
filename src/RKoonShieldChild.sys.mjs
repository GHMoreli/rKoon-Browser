// rKoon Browser — Cosmetic AdGuard Shield Child & about:logins Guard Child (safe DOM only)
const COSMETIC_STYLE_ID = "rkoon-shield-cosmetic";
const LOCK_OVERLAY_ID = "rkoon-logins-lock-overlay";

function applyCosmeticCSS(doc, selectors) {
  if (!doc) return;
  const old = doc.getElementById(COSMETIC_STYLE_ID);
  if (!Array.isArray(selectors) || selectors.length === 0) {
    if (old) old.remove();
    return;
  }
  const safeSelectors = selectors
    .map((s) => String(s || "").trim())
    .filter((s) => s && !s.includes("{") && !s.includes("}") && !s.includes("</"));
  if (safeSelectors.length === 0) {
    if (old) old.remove();
    return;
  }
  const css = safeSelectors.join(",\n") + " {\n  display: none !important;\n}\n";
  const target = doc.head || doc.documentElement;
  if (!target) return;
  if (old) {
    old.textContent = css;
    return;
  }
  const style = doc.createElement("style");
  style.id = COSMETIC_STYLE_ID;
  style.textContent = css;
  target.appendChild(style);
}

function normalizeHost(host) {
  return String(host || "").toLowerCase().trim().replace(/\.+$/, "");
}

function hostMatchesTarget(host, target) {
  const h = normalizeHost(host);
  const t = normalizeHost(target);
  return !!(h && t && (h === t || h.endsWith("." + t)));
}

function matchSuffixList(host, arr) {
  if (!host || !Array.isArray(arr) || arr.length === 0) return false;
  let h = normalizeHost(host);
  const set = new Set(arr.map(normalizeHost).filter(Boolean));
  while (h) {
    if (set.has(h)) return true;
    const idx = h.indexOf(".");
    if (idx === -1) return false;
    h = h.slice(idx + 1);
  }
  return false;
}

function computeSharedSelectors(host) {
  try {
    const store = (Services.cpmm && Services.cpmm.sharedData) || (Services.ppmm && Services.ppmm.sharedData);
    const cfg = store ? store.get("rKoon:cosmeticConfig") : null;
    if (!cfg || !cfg.enabled) return [];
    const h = normalizeHost(host);
    if (!h) return [];
    if (matchSuffixList(h, cfg.allowlist) || matchSuffixList(h, cfg.customExceptions)) return [];

    const excSelectors = new Set();
    for (const r of cfg.exceptions || []) {
      if (r.includeDomains.length === 0 || r.includeDomains.some((d) => hostMatchesTarget(h, d))) {
        if (!r.excludeDomains.some((d) => hostMatchesTarget(h, d))) {
          excSelectors.add(r.selector);
        }
      }
    }
    const out = [];
    for (const r of cfg.rules || []) {
      if (excSelectors.has(r.selector)) continue;
      if (r.includeDomains.length === 0 || r.includeDomains.some((d) => hostMatchesTarget(h, d))) {
        if (!r.excludeDomains.some((d) => hostMatchesTarget(h, d))) {
          out.push(r.selector);
        }
      }
    }
    return out;
  } catch (_) {
    return [];
  }
}

export class RKoonShieldChild extends JSWindowActorChild {
  handleEvent(event) {
    if (
      event.type === "DOMContentLoaded" ||
      event.type === "load" ||
      event.type === "pageshow"
    ) {
      try {
        const doc = this.document;
        const host = normalizeHost(doc?.location?.hostname);
        if (host) {
          const selectors = computeSharedSelectors(host);
          applyCosmeticCSS(doc, selectors);
        }
      } catch (_) {}
    }
  }

  receiveMessage(msg) {
    if (msg.name === "RKoonShield:ApplyCosmetic") {
      applyCosmeticCSS(this.document, msg.data?.selectors || []);
    }
  }
}

function stripExportMenuItems(doc) {
  try {
    if (!doc) return;
    const menuBtns = doc.querySelectorAll("menu-button");
    for (const mb of menuBtns) {
      const sr = mb.shadowRoot;
      if (!sr) continue;
      const expItems = sr.querySelectorAll(
        '.menuitem-export, [data-event-name="AboutLoginsExportPasswordsDialog"]'
      );
      for (const item of expItems) {
        item.remove();
      }
    }
    const directExp = doc.querySelectorAll(
      '.menuitem-export, [data-event-name="AboutLoginsExportPasswordsDialog"]'
    );
    for (const item of directExp) {
      item.remove();
    }
  } catch (_) {}
}

function obscureAndLockDocument(doc, reasonText) {
  try {
    if (!doc || !doc.documentElement) return;
    const inputs = doc.querySelectorAll('input[type="text"], input[type="password"], .password-display');
    for (const inp of inputs) {
      try {
        if (inp.name === "password" || inp.classList.contains("password-display")) {
          inp.type = "password";
          inp.value = "";
        }
      } catch (_) {}
    }
    let overlay = doc.getElementById(LOCK_OVERLAY_ID);
    if (!overlay) {
      overlay = doc.createElement("div");
      overlay.id = LOCK_OVERLAY_ID;
      overlay.setAttribute(
        "style",
        "position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;" +
          "align-items:center;justify-content:center;gap:14px;padding:24px;" +
          "background:rgba(9,9,13,0.96);backdrop-filter:blur(18px);color:#f4f4f6;" +
          "font-family:system-ui,-apple-system,sans-serif;text-align:center;"
      );
      const title = doc.createElement("h2");
      title.textContent = "Cofre de Senhas Bloqueado (rKoon Guard)";
      title.setAttribute("style", "margin:0;font-size:20px;font-weight:700;");
      const desc = doc.createElement("p");
      desc.textContent = reasonText || "A sessão do cofre foi bloqueada por segurança.";
      desc.setAttribute("style", "margin:0;max-width:460px;font-size:13.5px;color:#b4b4c0;");
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.textContent = "Desbloquear / Configurar Senha-Mestra";
      btn.setAttribute(
        "style",
        "padding:10px 18px;border-radius:10px;border:1px solid rgba(255,255,255,0.22);" +
          "background:#e4e4e7;color:#09090d;font-weight:700;font-size:13px;cursor:pointer;"
      );
      btn.addEventListener("click", () => {
        try {
          doc.defaultView.location.reload();
        } catch (_) {}
      });
      overlay.append(title, desc, btn);
      (doc.body || doc.documentElement).appendChild(overlay);
    }
  } catch (_) {}
}

export class RKoonAboutLoginsGuardChild extends JSWindowActorChild {
  #observer = null;

  handleEvent(event) {
    if (event.type === "DOMContentLoaded" || event.type === "load") {
      const doc = this.document;
      stripExportMenuItems(doc);
      try {
        if (!this.#observer && doc && doc.documentElement) {
          this.#observer = new doc.defaultView.MutationObserver(() => {
            stripExportMenuItems(doc);
          });
          this.#observer.observe(doc.documentElement, { childList: true, subtree: true });
        }
      } catch (_) {}
    } else if (event.type === "unload") {
      if (this.#observer) {
        try { this.#observer.disconnect(); } catch (_) {}
        this.#observer = null;
      }
    }
  }

  receiveMessage(msg) {
    const doc = this.document;
    if (msg.name === "RKoonAboutLoginsGuard:StripExport") {
      stripExportMenuItems(doc);
    } else if (msg.name === "RKoonAboutLoginsGuard:Lock") {
      obscureAndLockDocument(
        doc,
        msg.data?.reason || "Cofre bloqueado automaticamente por inatividade."
      );
      if (msg.data?.reload) {
        try {
          doc.defaultView.setTimeout(() => {
            try { doc.defaultView.location.reload(); } catch (_) {}
          }, 120);
        } catch (_) {}
      }
    } else if (msg.name === "RKoonAboutLoginsGuard:GatePrimaryPassword") {
      obscureAndLockDocument(
        doc,
        "Defina uma Senha-Mestra obrigatória para acessar ou salvar credenciais no rKoon."
      );
    }
  }
}
