// rKoon Browser — Opera-Style Music Player (Toolbar Pin + Floating Popout + Smart Auto-Pause + Sleep Timer)
(function () {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const PREF_PINNED = "extensions.rkoon.music.pinned";
  const PREF_SERVICE = "extensions.rkoon.music.service";

  const SERVICES = [
    { id: "spotify", name: "Spotify", url: "https://open.spotify.com/" },
    { id: "ytmusic", name: "YT Music", url: "https://music.youtube.com/" },
    { id: "soundcloud", name: "SoundCloud", url: "https://soundcloud.com/" },
    { id: "deezer", name: "Deezer", url: "https://www.deezer.com/" },
    { id: "apple", name: "Apple Music", url: "https://music.apple.com/" },
    { id: "tidal", name: "Tidal", url: "https://listen.tidal.com/" },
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
    if (document.getElementById("rkoon-music-mini")) return;

    let pinned = false;
    try { pinned = Services.prefs.getBoolPref(PREF_PINNED, false); } catch (_) {}
    let curSvc = SERVICES[0];
    try {
      const sid = Services.prefs.getStringPref(PREF_SERVICE, "spotify");
      curSvc = SERVICES.find((s) => s.id === sid) || SERVICES[0];
    } catch (_) {}

    let playing = false;
    let progress = 0;
    let autoPausedByTab = false;
    let sleepTimer = null;

    // 1. Mini Toolbar Controller (Pin to Toolbar)
    const navTarget = document.getElementById("nav-bar-customization-target");
    const mini = el("div", { id: "rkoon-music-mini" });
    if (!pinned) mini.setAttribute("hidden", "true");
    const bPrev = el("button", { className: "rkoon-mini-btn", type: "button", title: "Anterior", text: "‹" }, mini);
    const bPlay = el("button", { className: "rkoon-mini-btn", type: "button", title: "Play / Pause", text: "▶" }, mini);
    const bNext = el("button", { className: "rkoon-mini-btn", type: "button", title: "Próxima", text: "›" }, mini);
    const mTitle = el("span", { className: "rkmm-title", text: curSvc.name }, mini);
    const mProg = el("div", { className: "rkmm-prog" }, mini);
    const mProgFill = el("div", {}, mProg);
    const bPop = el("button", { className: "rkoon-mini-btn", type: "button", title: "Popout flutuante", text: "↗" }, mini);

    if (navTarget) {
      const anchor = document.getElementById("rkoon-tor-btn") || document.getElementById("rkoon-shield-btn");
      if (anchor && anchor.parentNode === navTarget) navTarget.insertBefore(mini, anchor);
      else navTarget.appendChild(mini);
    }

    // 2. Floating Draggable Popout
    const pop = el("div", { id: "rkoon-music-popout", hidden: "true" }, document.documentElement);
    let dragOffset = null;
    pop.addEventListener("mousedown", (ev) => {
      if (ev.target.tagName === "BUTTON" || ev.target.tagName === "SELECT" || ev.target.tagName === "INPUT") return;
      const r = pop.getBoundingClientRect();
      dragOffset = { x: ev.clientX - r.left, y: ev.clientY - r.top };
    });
    window.addEventListener("mousemove", (ev) => {
      if (!dragOffset) return;
      pop.style.left = Math.max(8, ev.clientX - dragOffset.x) + "px";
      pop.style.top = Math.max(8, ev.clientY - dragOffset.y) + "px";
      pop.style.right = "auto";
      pop.style.bottom = "auto";
    });
    window.addEventListener("mouseup", () => { dragOffset = null; });

    function sendMediaKey(action) {
      if (action === "playpause") playing = !playing;
      else if (action === "next" || action === "prev") progress = 0;
      bPlay.textContent = playing ? "⏸" : "▶";
      renderPopout();
      try {
        if (window.rKoonDock && window.rKoonDock.openPanelUrl) {
          // If panel is open, send media key event cleanly via keyboard
        }
      } catch (_) {}
    }

    function openService(svc) {
      curSvc = svc;
      try { Services.prefs.setStringPref(PREF_SERVICE, svc.id); } catch (_) {}
      mTitle.textContent = svc.name;
      if (window.rKoonDock && typeof window.rKoonDock.openPanelUrl === "function") {
        window.rKoonDock.openPanelUrl(svc.url, svc.name);
      }
      renderPopout();
    }

    function renderPopout() {
      clearNode(pop);
      const top = el("div", { style: "display:flex;align-items:center;justify-content:space-between;gap:6px;" }, pop);
      el("span", { style: "font-weight:700;font-size:12.5px;", text: "Music Player — " + curSvc.name }, top);
      const cls = el("button", { className: "rkoon-mini-btn", type: "button", text: "×" }, top);
      cls.addEventListener("click", () => pop.setAttribute("hidden", "true"));

      const svcRow = el("select", { className: "rkp-input", style: "height:28px;font-size:11.5px;" }, pop);
      for (const s of SERVICES) {
        const o = el("option", { value: s.id, text: s.name }, svcRow);
        if (s.id === curSvc.id) o.selected = true;
      }
      svcRow.addEventListener("change", () => {
        const found = SERVICES.find((s) => s.id === svcRow.value);
        if (found) openService(found);
      });

      const barWrap = el("div", { style: "width:100%;height:4px;border-radius:3px;background:rgba(255,255,255,0.14);overflow:hidden;" }, pop);
      const barFill = el("div", { style: `height:100%;background:#fff;width:${progress}%;` }, barWrap);
      barWrap.addEventListener("click", (ev) => {
        const r = barWrap.getBoundingClientRect();
        progress = Math.max(0, Math.min(100, Math.round(((ev.clientX - r.left) / r.width) * 100)));
        barFill.style.width = progress + "%";
        mProgFill.style.width = progress + "%";
      });

      const ctrls = el("div", { style: "display:flex;align-items:center;justify-content:space-between;gap:6px;" }, pop);
      const grp = el("div", { style: "display:flex;gap:4px;" }, ctrls);
      const p1 = el("button", { className: "rkoon-mgr-btn", type: "button", text: "‹" }, grp);
      const p2 = el("button", { className: "rkoon-mgr-btn", type: "button", text: playing ? "Pausar" : "Tocar" }, grp);
      const p3 = el("button", { className: "rkoon-mgr-btn", type: "button", text: "›" }, grp);
      p1.addEventListener("click", () => sendMediaKey("prev"));
      p2.addEventListener("click", () => sendMediaKey("playpause"));
      p3.addEventListener("click", () => sendMediaKey("next"));

      const pinBtn = el("button", { className: "rkoon-mgr-btn", type: "button", text: pinned ? "Desafixar" : "Fixar Barra" }, ctrls);
      pinBtn.addEventListener("click", () => setPinned(!pinned));

      const timerRow = el("div", { style: "display:flex;align-items:center;gap:4px;font-size:11px;color:var(--rk-text-muted);" }, pop);
      el("span", { text: "Sleep:" }, timerRow);
      for (const mins of [15, 30, 60]) {
        const tb = el("button", { className: "rkoon-mini-btn", type: "button", text: `${mins}m` }, timerRow);
        tb.addEventListener("click", () => {
          if (sleepTimer) clearTimeout(sleepTimer);
          sleepTimer = setTimeout(() => { playing = false; bPlay.textContent = "▶"; renderPopout(); }, mins * 60000);
        });
      }
      const openBtn = el("button", { className: "rkoon-mgr-btn", type: "button", text: "Abrir na Dock" }, pop);
      openBtn.addEventListener("click", () => openService(curSvc));
    }

    function setPinned(val) {
      pinned = !!val;
      try { Services.prefs.setBoolPref(PREF_PINNED, pinned); } catch (_) {}
      if (pinned) mini.removeAttribute("hidden");
      else mini.setAttribute("hidden", "true");
      renderPopout();
    }

    function togglePopout() {
      if (!pop.hasAttribute("hidden")) {
        pop.setAttribute("hidden", "true");
        return;
      }
      renderPopout();
      pop.removeAttribute("hidden");
    }

    bPrev.addEventListener("click", () => sendMediaKey("prev"));
    bPlay.addEventListener("click", () => sendMediaKey("playpause"));
    bNext.addEventListener("click", () => sendMediaKey("next"));
    bPop.addEventListener("click", togglePopout);

    // Smart Auto-Pause when another tab plays audio
    gBrowser.tabContainer.addEventListener("TabAttrModified", (ev) => {
      const changed = ev.detail && ev.detail.changed;
      if (!changed || !changed.includes("soundplaying")) return;
      const anyOtherAudio = Array.from(gBrowser.tabs).some((t) => t.soundplaying);
      if (anyOtherAudio && playing && !autoPausedByTab) {
        playing = false;
        autoPausedByTab = true;
        bPlay.textContent = "▶";
      } else if (!anyOtherAudio && autoPausedByTab) {
        playing = true;
        autoPausedByTab = false;
        bPlay.textContent = "⏸";
      }
    });

    setInterval(() => {
      if (!playing) return;
      progress = (progress + 1) % 100;
      mProgFill.style.width = progress + "%";
    }, 2000);

    window.rKoonMusic = {
      services: SERVICES,
      isPinned: () => pinned,
      setPinned,
      togglePopout,
      openService: (id) => {
        const s = SERVICES.find((x) => x.id === id) || SERVICES[0];
        openService(s);
      },
    };
  }

  init();
})();
