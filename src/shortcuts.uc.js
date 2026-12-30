// rKoon Browser — Native URLBar Shortcuts (-), Categorized Popup, -help Dictionary & Smart Hyphen Fallback (zero innerHTML)
(function () {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";

  const CATALOG = [
    // 1. Buscadores & IA
    { key: "-g", cat: "Buscadores & IA", name: "Google", url: "https://www.google.com/search?q=%s" },
    { key: "-tor", cat: "Buscadores & IA", name: "Busca Tor (.onion)", url: "https://duckduckgogg42xjoc72x3sjasowoarfbgcmvfimaftt6twagswzczad.onion/?q=%s", tor: true },
    { key: "-gi", cat: "Buscadores & IA", name: "Google Imagens", url: "https://www.google.com/search?tbm=isch&q=%s" },
    { key: "-gn", cat: "Buscadores & IA", name: "Google Notícias", url: "https://news.google.com/search?q=%s" },
    { key: "-gs", cat: "Buscadores & IA", name: "Google Acadêmico", url: "https://scholar.google.com/scholar?q=%s" },
    { key: "-d", cat: "Buscadores & IA", name: "DuckDuckGo", url: "https://duckduckgo.com/?q=%s" },
    { key: "-b", cat: "Buscadores & IA", name: "Bing", url: "https://www.bing.com/search?q=%s" },
    { key: "-br", cat: "Buscadores & IA", name: "Brave Search", url: "https://search.brave.com/search?q=%s" },
    { key: "-px", cat: "Buscadores & IA", name: "Perplexity AI", url: "https://www.perplexity.ai/search?q=%s" },
    { key: "-gpt", cat: "Buscadores & IA", name: "ChatGPT", url: "https://chatgpt.com/?q=%s" },
    // 2. Enciclopédias, Idiomas & Dicionários
    { key: "-w", cat: "Enciclopédias & Idiomas", name: "Wikipedia (PT)", url: "https://pt.wikipedia.org/w/index.php?search=%s" },
    { key: "-we", cat: "Enciclopédias & Idiomas", name: "Wikipedia (EN)", url: "https://en.wikipedia.org/w/index.php?search=%s" },
    { key: "-tr", cat: "Enciclopédias & Idiomas", name: "Tradutor (→ PT)", url: "https://translate.google.com/?sl=auto&tl=pt&text=%s&op=translate" },
    { key: "-te", cat: "Enciclopédias & Idiomas", name: "Tradutor (→ EN)", url: "https://translate.google.com/?sl=auto&tl=en&text=%s&op=translate" },
    { key: "-dl", cat: "Enciclopédias & Idiomas", name: "DeepL", url: "https://www.deepl.com/translator#auto/pt-br/%s" },
    { key: "-dic", cat: "Enciclopédias & Idiomas", name: "Dicio", url: "https://www.dicio.com.br/pesquisa.php?q=%s" },
    { key: "-pri", cat: "Enciclopédias & Idiomas", name: "Priberam", url: "https://dicionario.priberam.org/%s" },
    { key: "-sin", cat: "Enciclopédias & Idiomas", name: "Sinônimos", url: "https://www.sinonimos.com.br/busca.php?q=%s" },
    // 3. Vídeo, Áudio & Redes Sociais
    { key: "-yt", cat: "Vídeo, Áudio & Social", name: "YouTube", url: "https://www.youtube.com/results?search_query=%s" },
    { key: "-tw", cat: "Vídeo, Áudio & Social", name: "Twitch", url: "https://www.twitch.tv/search?term=%s" },
    { key: "-sp", cat: "Vídeo, Áudio & Social", name: "Spotify", url: "https://open.spotify.com/search/%s" },
    { key: "-r", cat: "Vídeo, Áudio & Social", name: "Reddit", url: "https://www.reddit.com/search/?q=%s" },
    { key: "-x", cat: "Vídeo, Áudio & Social", name: "X (Twitter)", url: "https://x.com/search?q=%s" },
    { key: "-ig", cat: "Vídeo, Áudio & Social", name: "Instagram (Tags)", url: "https://www.instagram.com/explore/tags/%s/" },
    { key: "-tk", cat: "Vídeo, Áudio & Social", name: "TikTok", url: "https://www.tiktok.com/search?q=%s" },
    { key: "-pin", cat: "Vídeo, Áudio & Social", name: "Pinterest", url: "https://www.pinterest.com/search/pins/?q=%s" },
    // 4. Compras & Preços (Brasil)
    { key: "-ml", cat: "Compras & Preços", name: "Mercado Livre", url: "https://lista.mercadolivre.com.br/%s" },
    { key: "-am", cat: "Compras & Preços", name: "Amazon BR", url: "https://www.amazon.com.br/s?k=%s" },
    { key: "-sh", cat: "Compras & Preços", name: "Shopee", url: "https://shopee.com.br/search?keyword=%s" },
    { key: "-ali", cat: "Compras & Preços", name: "AliExpress", url: "https://www.aliexpress.com/wholesale?SearchText=%s" },
    { key: "-mag", cat: "Compras & Preços", name: "Magalu", url: "https://www.magazineluiza.com.br/busca/%s/" },
    { key: "-kb", cat: "Compras & Preços", name: "KaBuM!", url: "https://www.kabum.com.br/busca/%s" },
    { key: "-zm", cat: "Compras & Preços", name: "Zoom", url: "https://www.zoom.com.br/search?q=%s" },
    { key: "-bp", cat: "Compras & Preços", name: "Buscapé", url: "https://www.buscape.com.br/search?q=%s" },
    { key: "-ra", cat: "Compras & Preços", name: "Reclame AQUI", url: "https://www.reclameaqui.com.br/busca/?q=%s" },
    // 5. Tecnologia, Código & Linux
    { key: "-gh", cat: "Tecnologia & Código", name: "GitHub", url: "https://github.com/search?q=%s" },
    { key: "-so", cat: "Tecnologia & Código", name: "Stack Overflow", url: "https://stackoverflow.com/search?q=%s" },
    { key: "-mdn", cat: "Tecnologia & Código", name: "MDN Web Docs", url: "https://developer.mozilla.org/en-US/search?q=%s" },
    { key: "-arch", cat: "Tecnologia & Código", name: "Arch Wiki", url: "https://wiki.archlinux.org/index.php?search=%s" },
    { key: "-npm", cat: "Tecnologia & Código", name: "NPM", url: "https://www.npmjs.com/search?q=%s" },
    { key: "-py", cat: "Tecnologia & Código", name: "PyPI", url: "https://pypi.org/search/?q=%s" },
    { key: "-fh", cat: "Tecnologia & Código", name: "Flathub", url: "https://flathub.org/apps/search?q=%s" },
    { key: "-alt", cat: "Tecnologia & Código", name: "AlternativeTo", url: "https://alternativeto.net/browse/search/?q=%s" },
    // 6. Jogos, Filmes & Entretenimento
    { key: "-st", cat: "Jogos & Entretenimento", name: "Steam", url: "https://store.steampowered.com/search/?term=%s" },
    { key: "-pdb", cat: "Jogos & Entretenimento", name: "ProtonDB", url: "https://www.protondb.com/search?q=%s" },
    { key: "-nx", cat: "Jogos & Entretenimento", name: "Nexus Mods", url: "https://www.nexusmods.com/search/?gsearch=%s" },
    { key: "-cf", cat: "Jogos & Entretenimento", name: "CurseForge", url: "https://www.curseforge.com/search?search=%s" },
    { key: "-mr", cat: "Jogos & Entretenimento", name: "Modrinth", url: "https://modrinth.com/mods?q=%s" },
    { key: "-imdb", cat: "Jogos & Entretenimento", name: "IMDb", url: "https://www.imdb.com/find/?q=%s" },
    { key: "-jw", cat: "Jogos & Entretenimento", name: "JustWatch", url: "https://www.justwatch.com/br/busca?q=%s" },
    { key: "-mal", cat: "Jogos & Entretenimento", name: "MyAnimeList", url: "https://myanimelist.net/search/all?q=%s" },
    // 7. Mapas, Clima & Utilidades
    { key: "-gm", cat: "Mapas & Utilidades", name: "Google Maps", url: "https://www.google.com/maps/search/%s" },
    { key: "-wz", cat: "Mapas & Utilidades", name: "Waze Live Map", url: "https://www.waze.com/ul?q=%s" },
    { key: "-cep", cat: "Mapas & Utilidades", name: "Busca CEP", url: "https://buscacepinter.correios.com.br/app/endereco/index.php", direct: true },
    { key: "-ia", cat: "Mapas & Utilidades", name: "Wayback Machine", url: "https://web.archive.org/web/*/%s" },
    { key: "-vt", cat: "Mapas & Utilidades", name: "VirusTotal", url: "https://www.virustotal.com/gui/search/%s" },
    // 8. Filtros Internos
    { key: "-help", cat: "Filtros Internos", name: "Dicionário de Atalhos", internal: "help" },
    { key: "-fav", cat: "Filtros Internos", name: "Favoritos (*)", internal: "* " },
    { key: "-hist", cat: "Filtros Internos", name: "Histórico (^)", internal: "^ " },
    { key: "-abas", cat: "Filtros Internos", name: "Abas abertas (%)", internal: "% " },
    { key: "-acoes", cat: "Filtros Internos", name: "Ações (>)", internal: "> " },
  ];

  const BY_KEY = new Map(CATALOG.map((e) => [e.key, e]));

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

  function extractHost(url) {
    try {
      const m = String(url || "").match(/^https?:\/\/([^/]+)/i);
      return m ? m[1] : "";
    } catch (_) {
      return "";
    }
  }

  function createSiteLogo(item, size) {
    const px = size || 16;
    if (item.key === "-tor") {
      const img = el("img", { className: "rksc-logo", src: "resource://rkoon/assets/darkoon-icon.png", alt: "Tor" });
      img.style.width = px + "px";
      img.style.height = px + "px";
      return img;
    }
    if (item.key === "-help") {
      const img = el("img", { className: "rksc-logo", src: "resource://rkoon/assets/rkoon-icon.png", alt: "rKoon" });
      img.style.width = px + "px";
      img.style.height = px + "px";
      return img;
    }
    if (item.internal) {
      const map = { "-fav": "bookmarks", "-hist": "history", "-abas": "split", "-acoes": "bolt" };
      if (window.rKoonIcons && map[item.key]) {
        const s = window.rKoonIcons.render(map[item.key], px);
        s.classList.add("rksc-logo");
        return s;
      }
    }
    const host = extractHost(item.url);
    if (host && !host.endsWith(".onion")) {
      const img = el("img", {
        className: "rksc-logo",
        src: `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(host)}`,
        alt: item.name || host,
      });
      img.style.width = px + "px";
      img.style.height = px + "px";
      img.addEventListener("error", () => {
        const fb = el("span", { className: "rksc-logo-fallback", text: (item.name || "?").charAt(0).toUpperCase() });
        fb.style.width = px + "px";
        fb.style.height = px + "px";
        if (img.parentNode) img.parentNode.replaceChild(fb, img);
      }, { once: true });
      return img;
    }
    const fb = el("span", { className: "rksc-logo-fallback", text: (item.name || "?").charAt(0).toUpperCase() });
    fb.style.width = px + "px";
    fb.style.height = px + "px";
    return fb;
  }

  function clearNode(n) {
    while (n.firstChild) n.removeChild(n.firstChild);
  }

  /**
   * Smart Hyphen Fallback Resolver:
   * - Exact "-help" or "-cep" triggers directly.
   * - Exact "<known-prefix> <query>" triggers the shortcut.
   * - "-32 graus é quente?" has token "-32" which is NOT in BY_KEY -> returns null (normal search!).
   */
  function resolveInput(raw) {
    const s = String(raw || "").trim();
    if (!s.startsWith("-")) return null;
    const sp = s.indexOf(" ");
    const token = (sp === -1 ? s : s.slice(0, sp)).toLowerCase();
    const query = sp === -1 ? "" : s.slice(sp + 1).trim();
    const entry = BY_KEY.get(token);
    if (!entry) return null;
    if (entry.internal === "help") {
      if (sp === -1) return { type: "help", entry };
      return null;
    }
    if (entry.internal) {
      return { type: "filter", prefix: entry.internal, query, entry };
    }
    if (entry.direct && sp === -1) {
      return { type: "url", url: entry.url, entry };
    }
    if (sp !== -1 && query.length > 0) {
      const target = entry.url.replace("%s", encodeURIComponent(query));
      return { type: "url", url: target, entry, tor: !!entry.tor, query };
    }
    return null;
  }

  function init() {
    if (document.getElementById("rkoon-shortcuts-popup")) return;

    const popup = el("div", { id: "rkoon-shortcuts-popup", hidden: "true" }, document.documentElement);
    const modal = el("div", { id: "rkoon-help-modal", hidden: "true" }, document.documentElement);

    let flatButtons = [];
    let selIdx = -1;

    function getInput() {
      return document.getElementById("urlbar-input");
    }

    function hidePopup() {
      popup.setAttribute("hidden", "true");
      document.documentElement.removeAttribute("rkoon-shortcuts-open");
      selIdx = -1;
      flatButtons = [];
    }

    function openHelp() {
      hidePopup();
      clearNode(modal);
      const card = el("div", { className: "rkh-card" }, modal);
      const head = el("div", { className: "rkh-head" }, card);
      el("div", { style: "font-size:18px;font-weight:700;", text: "rKoon — Dicionário de Atalhos (-)" }, head);
      const closeBtn = el("button", { className: "rkoon-mgr-btn", type: "button", text: "Fechar (Esc)" }, head);
      closeBtn.addEventListener("click", () => modal.setAttribute("hidden", "true"));

      const search = el("input", { className: "rkp-input", type: "text", placeholder: "Filtrar por atalho, site ou categoria..." }, card);
      el("div", { className: "rkoon-hint", text: "Dica: digitar '-32 graus é quente?' não dispara atalhos — a busca vai normalmente para o buscador padrão." }, card);
      const scroll = el("div", { className: "rkh-scroll" }, card);

      function renderList(q) {
        clearNode(scroll);
        const term = String(q || "").toLowerCase().trim();
        const groups = new Map();
        for (const item of CATALOG) {
          if (term && !item.key.toLowerCase().includes(term) && !item.name.toLowerCase().includes(term) && !item.cat.toLowerCase().includes(term)) {
            continue;
          }
          if (!groups.has(item.cat)) groups.set(item.cat, []);
          groups.get(item.cat).push(item);
        }
        for (const [cat, items] of groups.entries()) {
          const sec = el("div", {}, scroll);
          el("div", { className: "rksc-cat-title", text: cat }, sec);
          const grid = el("div", { className: "rksc-grid" }, sec);
          for (const it of items) {
            const btn = el("button", { className: "rksc-item", type: "button", title: it.url || it.name }, grid);
            btn.appendChild(createSiteLogo(it, 16));
            el("span", { className: "rksc-key", text: it.key }, btn);
            el("span", { className: "rksc-name", text: it.name }, btn);
            btn.addEventListener("click", () => {
              modal.setAttribute("hidden", "true");
              applySelection(it);
            });
          }
        }
      }

      search.addEventListener("input", () => renderList(search.value));
      renderList("");
      modal.removeAttribute("hidden");
      setTimeout(() => search.focus(), 30);
    }

    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) modal.setAttribute("hidden", "true");
    });

    function navigateUrl(url, useTor) {
      if (useTor && window.rKoonTor && typeof window.rKoonTor.openTorUrl === "function") {
        window.rKoonTor.openTorUrl(url);
        return;
      }
      try {
        const principal = Services.scriptSecurityManager.getSystemPrincipal();
        gBrowser.selectedBrowser.loadURI(Services.io.newURI(url), { triggeringPrincipal: principal });
      } catch (e) {
        try { gBrowser.selectedBrowser.fixupAndLoadURIString(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); } catch (_) {}
      }
    }

    function applySelection(item) {
      const inp = getInput();
      if (!inp) return;
      hidePopup();
      if (item.internal === "help") {
        openHelp();
        return;
      }
      if (item.direct) {
        navigateUrl(item.url, false);
        return;
      }
      if (item.internal) {
        inp.value = item.internal;
      } else {
        inp.value = item.key + " ";
      }
      inp.focus();
      try {
        inp.setSelectionRange(inp.value.length, inp.value.length);
        inp.dispatchEvent(new Event("input", { bubbles: true }));
      } catch (_) {}
    }

    function positionPopup() {
      const bar = document.getElementById("urlbar") || document.getElementById("urlbar-container");
      if (!bar) return;
      const r = bar.getBoundingClientRect();
      popup.style.left = Math.max(12, Math.round(r.left)) + "px";
      popup.style.top = Math.round(r.bottom + 6) + "px";
      popup.style.width = Math.min(680, Math.max(360, Math.round(r.width))) + "px";
    }

    let chipEl = null;

    function ensureChip() {
      if (chipEl && chipEl.isConnected) return chipEl;
      const urlbar = document.getElementById("urlbar");
      const switcher = urlbar && urlbar.querySelector(".searchmode-switcher");
      const box = (switcher && switcher.parentNode) || (urlbar && urlbar.querySelector(".urlbar-input-container")) || document.getElementById("urlbar-input-container");
      if (!box) return null;
      chipEl = document.getElementById("rkoon-urlbar-shortcut-chip");
      if (!chipEl) {
        chipEl = el("div", { id: "rkoon-urlbar-shortcut-chip", hidden: "true", title: "Clique para trocar o atalho de busca" });
        chipEl.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const inp = getInput();
          if (inp) {
            if (!popup.hasAttribute("hidden")) hidePopup();
            else {
              inp.value = "-";
              inp.focus();
              updatePopup("-");
            }
          }
        });
        if (switcher && switcher.parentNode === box) {
          box.insertBefore(chipEl, switcher);
        } else {
          const inputBox = box.querySelector(".urlbar-input-box");
          if (inputBox) box.insertBefore(chipEl, inputBox);
          else box.appendChild(chipEl);
        }
      }
      return chipEl;
    }

    function updateUrlbarChip(raw) {
      const chip = ensureChip();
      const urlbar = document.getElementById("urlbar");
      if (!chip) return;
      const s = String(raw || "").trim();
      if (!s.startsWith("-")) {
        chip.setAttribute("hidden", "true");
        if (urlbar) urlbar.removeAttribute("rkoon-shortcut-active");
        return;
      }
      const sp = s.indexOf(" ");
      const token = (sp === -1 ? s : s.slice(0, sp)).toLowerCase();
      const entry = BY_KEY.get(token);
      if (!entry) {
        chip.setAttribute("hidden", "true");
        if (urlbar) urlbar.removeAttribute("rkoon-shortcut-active");
        return;
      }
      clearNode(chip);
      chip.appendChild(createSiteLogo(entry, 16));
      el("span", { className: "rksc-chip-name", text: entry.name }, chip);
      el("span", { className: "rksc-chip-caret", text: "⌄" }, chip);
      chip.removeAttribute("hidden");
      if (urlbar) urlbar.setAttribute("rkoon-shortcut-active", "true");
    }

    function updatePopup(val) {
      updateUrlbarChip(val);
      const s = String(val || "");
      // Show ONLY when starting with "-" and before any space, matching at least one prefix!
      if (!s.startsWith("-") || s.includes(" ")) {
        hidePopup();
        return;
      }
      const q = s.toLowerCase();
      const matches = q === "-"
        ? CATALOG
        : CATALOG.filter((it) => it.key.startsWith(q) || it.name.toLowerCase().includes(q.slice(1)));

      // Smart fallback: "-32" or "-10" matches zero shortcuts -> dismiss immediately!
      if (matches.length === 0) {
        hidePopup();
        return;
      }

      clearNode(popup);
      flatButtons = [];
      selIdx = -1;
      const groups = new Map();
      for (const it of matches) {
        if (!groups.has(it.cat)) groups.set(it.cat, []);
        groups.get(it.cat).push(it);
      }
      for (const [cat, items] of groups.entries()) {
        const sec = el("div", {}, popup);
        el("div", { className: "rksc-cat-title", text: cat }, sec);
        const grid = el("div", { className: "rksc-grid" }, sec);
        for (const it of items) {
          const btn = el("button", { className: "rksc-item", type: "button" }, grid);
          btn.appendChild(createSiteLogo(it, 16));
          el("span", { className: "rksc-key", text: it.key }, btn);
          el("span", { className: "rksc-name", text: it.name }, btn);
          btn.addEventListener("mousedown", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            applySelection(it);
          });
          flatButtons.push({ btn, item: it });
        }
      }
      positionPopup();
      document.documentElement.setAttribute("rkoon-shortcuts-open", "true");
      popup.removeAttribute("hidden");
    }

    function attachUrlbar() {
      const inp = getInput();
      if (!inp || inp.__rkoonShortcutsAttached) return;
      inp.__rkoonShortcutsAttached = true;

      inp.addEventListener("input", () => updatePopup(inp.value));
      inp.addEventListener("blur", () => setTimeout(() => {
        hidePopup();
        updateUrlbarChip(inp.value);
      }, 140));
      inp.addEventListener("keydown", (ev) => {
        const open = !popup.hasAttribute("hidden");
        if (ev.key === "Escape") {
          hidePopup();
          modal.setAttribute("hidden", "true");
          return;
        }
        if (open && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) {
          ev.preventDefault();
          if (flatButtons.length === 0) return;
          if (selIdx >= 0) flatButtons[selIdx].btn.classList.remove("selected");
          selIdx = ev.key === "ArrowDown"
            ? (selIdx + 1) % flatButtons.length
            : (selIdx - 1 + flatButtons.length) % flatButtons.length;
          flatButtons[selIdx].btn.classList.add("selected");
          flatButtons[selIdx].btn.scrollIntoView({ block: "nearest" });
          return;
        }
        if (open && ev.key === "Tab" && flatButtons.length > 0) {
          ev.preventDefault();
          const target = selIdx >= 0 ? flatButtons[selIdx].item : flatButtons[0].item;
          applySelection(target);
          return;
        }
        if (ev.key === "Enter") {
          if (open && selIdx >= 0 && flatButtons[selIdx]) {
            ev.preventDefault();
            ev.stopPropagation();
            applySelection(flatButtons[selIdx].item);
            return;
          }
          const res = resolveInput(inp.value);
          if (!res) {
            // Smart fallback: do NOT intercept normal searches like "-32 graus é quente?"
            hidePopup();
            return;
          }
          ev.preventDefault();
          ev.stopPropagation();
          hidePopup();
          if (res.type === "help") {
            inp.value = "";
            openHelp();
          } else if (res.type === "filter") {
            inp.value = res.prefix + res.query;
            inp.dispatchEvent(new Event("input", { bubbles: true }));
          } else if (res.type === "url") {
            inp.value = res.url;
            updateUrlbarChip("");
            navigateUrl(res.url, !!res.tor);
          }
        }
      }, true);
    }

    attachUrlbar();
    setTimeout(attachUrlbar, 500);
    setTimeout(attachUrlbar, 1500);

    window.rKoonShortcuts = {
      catalog: CATALOG,
      resolveInput,
      openHelp,
      hidePopup,
    };
  }

  init();
})();
