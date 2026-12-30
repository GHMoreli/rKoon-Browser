// rKoon Browser — Live CSS-Variable Theme Engine (Mono vs Opera GX / Zen Cozy Color + Dynamic Image Tinting, zero innerHTML)
(function () {
  "use strict";

  const PREF_THEME = "extensions.rkoon.theme";

  const PRESETS = {
    // --- Monocromático (Cru) ---
    "Obsidian Mono": {
      mode: "mono",
      colorizeImages: false,
      bg: "#070709",
      surface: "#141418",
      accent: "#e4e4e7",
      accent2: "#a1a1aa",
      text: "#f4f4f5",
      textMuted: "#a1a1aa",
      icon: "#e4e4e7",
      radius: 10,
      blur: 26,
      sat: 115,
      glow: 0,
      gradAngle: 135,
      opacity: 72,
      dockWidth: 54,
      dockGrad: 78,
      wallpaper: "noir-mountains.jpg",
      wpBlur: 0,
      wpVignette: 14,
      isLight: false,
    },
    "Carbon Frost": {
      mode: "mono",
      colorizeImages: false,
      bg: "#0e1014",
      surface: "#1c1f26",
      accent: "#ffffff",
      accent2: "#94a3b8",
      text: "#ffffff",
      textMuted: "#b4b7c0",
      icon: "#d4d4d8",
      radius: 12,
      blur: 28,
      sat: 120,
      glow: 0,
      gradAngle: 135,
      opacity: 66,
      dockWidth: 54,
      dockGrad: 70,
      wallpaper: "rkoon-noir-constellation.svg",
      wpBlur: 0,
      wpVignette: 12,
      isLight: false,
    },
    "Pure Paper": {
      mode: "mono",
      colorizeImages: false,
      bg: "#f4f4f6",
      surface: "#ffffff",
      accent: "#111113",
      accent2: "#52525b",
      text: "#18181b",
      textMuted: "#52525b",
      icon: "#18181b",
      radius: 10,
      blur: 22,
      sat: 110,
      glow: 0,
      gradAngle: 135,
      opacity: 82,
      dockWidth: 54,
      dockGrad: 48,
      wallpaper: "chalk-minimal.svg",
      wpBlur: 0,
      wpVignette: 0,
      isLight: true,
    },
    // --- Opera GX & Zen Cozy (Modo Cor) ---
    "GX Classic": {
      mode: "color",
      colorizeImages: true,
      bg: "#0b090c",
      surface: "#1a1217",
      accent: "#fa1e4e",
      accent2: "#ff5c7c",
      text: "#f8fafc",
      textMuted: "#c0a6b0",
      icon: "#fda4af",
      radius: 10,
      blur: 28,
      sat: 170,
      glow: 62,
      gradAngle: 135,
      opacity: 68,
      dockWidth: 54,
      dockGrad: 80,
      wallpaper: "night-alley-noir.svg",
      wpBlur: 0,
      wpVignette: 16,
      isLight: false,
    },
    "Ultra Violet": {
      mode: "color",
      colorizeImages: true,
      bg: "#0b0d17",
      surface: "#16192b",
      accent: "#a78bfa",
      accent2: "#38bdf8",
      text: "#f1f5f9",
      textMuted: "#94a3b8",
      icon: "#ddd6fe",
      radius: 12,
      blur: 30,
      sat: 165,
      glow: 58,
      gradAngle: 135,
      opacity: 64,
      dockWidth: 54,
      dockGrad: 72,
      wallpaper: "zen-aurora-dusk.svg",
      wpBlur: 2,
      wpVignette: 16,
      isLight: false,
    },
    "Acid Lime": {
      mode: "color",
      colorizeImages: true,
      bg: "#070d09",
      surface: "#101f15",
      accent: "#84cc16",
      accent2: "#22d3ee",
      text: "#f7fee7",
      textMuted: "#a3e635",
      icon: "#bef264",
      radius: 10,
      blur: 28,
      sat: 165,
      glow: 56,
      gradAngle: 135,
      opacity: 66,
      dockWidth: 54,
      dockGrad: 74,
      wallpaper: "cyber-mint-horizon.svg",
      wpBlur: 0,
      wpVignette: 14,
      isLight: false,
    },
    "Subzero": {
      mode: "color",
      colorizeImages: true,
      bg: "#08101a",
      surface: "#112031",
      accent: "#06b6d4",
      accent2: "#60a5fa",
      text: "#ecfeff",
      textMuted: "#93c5fd",
      icon: "#67e8f9",
      radius: 12,
      blur: 30,
      sat: 160,
      glow: 54,
      gradAngle: 135,
      opacity: 66,
      dockWidth: 54,
      dockGrad: 72,
      wallpaper: "nord-fjord-mist.svg",
      wpBlur: 1,
      wpVignette: 14,
      isLight: false,
    },
    "Vaporwave": {
      mode: "color",
      colorizeImages: true,
      bg: "#120916",
      surface: "#23122b",
      accent: "#f43f5e",
      accent2: "#a855f7",
      text: "#fdf2f8",
      textMuted: "#e9d5ff",
      icon: "#f9a8d4",
      radius: 13,
      blur: 30,
      sat: 175,
      glow: 60,
      gradAngle: 135,
      opacity: 64,
      dockWidth: 54,
      dockGrad: 74,
      wallpaper: "sakura-midnight.svg",
      wpBlur: 2,
      wpVignette: 16,
      isLight: false,
    },
    "Cozy Amber": {
      mode: "color",
      colorizeImages: true,
      bg: "#120c0a",
      surface: "#211612",
      accent: "#f59e0b",
      accent2: "#fb923c",
      text: "#fef3c7",
      textMuted: "#d6b89c",
      icon: "#fde68a",
      radius: 12,
      blur: 28,
      sat: 155,
      glow: 52,
      gradAngle: 135,
      opacity: 68,
      dockWidth: 54,
      dockGrad: 74,
      wallpaper: "cozy-amber-hearth.svg",
      wpBlur: 2,
      wpVignette: 18,
      isLight: false,
    },
    "Rose Quartz": {
      mode: "color",
      colorizeImages: true,
      bg: "#140c14",
      surface: "#241522",
      accent: "#f472b6",
      accent2: "#fb7185",
      text: "#fdf2f8",
      textMuted: "#f5c2d9",
      icon: "#fbcfe8",
      radius: 13,
      blur: 30,
      sat: 160,
      glow: 50,
      gradAngle: 135,
      opacity: 64,
      dockWidth: 54,
      dockGrad: 72,
      wallpaper: "sakura-midnight.svg",
      wpBlur: 2,
      wpVignette: 14,
      isLight: false,
    },
    "Matrix Hacker": {
      mode: "color",
      colorizeImages: true,
      bg: "#050d08",
      surface: "#0d1f14",
      accent: "#10b981",
      accent2: "#34d399",
      text: "#ecfdf5",
      textMuted: "#6ee7b7",
      icon: "#34d399",
      radius: 8,
      blur: 26,
      sat: 165,
      glow: 58,
      gradAngle: 135,
      opacity: 70,
      dockWidth: 54,
      dockGrad: 78,
      wallpaper: "cyber-mint-horizon.svg",
      wpBlur: 0,
      wpVignette: 14,
      isLight: false,
    },
    "Cyber Gold": {
      mode: "color",
      colorizeImages: true,
      bg: "#0e0c07",
      surface: "#1f1b10",
      accent: "#eab308",
      accent2: "#f97316",
      text: "#fefce8",
      textMuted: "#fde047",
      icon: "#facc15",
      radius: 10,
      blur: 26,
      sat: 160,
      glow: 54,
      gradAngle: 135,
      opacity: 68,
      dockWidth: 54,
      dockGrad: 76,
      wallpaper: "cozy-amber-hearth.svg",
      wpBlur: 1,
      wpVignette: 16,
      isLight: false,
    },
  };

  const WALLPAPERS = [
    { id: "noir-mountains.jpg", name: "Noir Mountains", group: "mono" },
    { id: "rkoon-noir-constellation.svg", name: "rKoon Constellation", group: "mono" },
    { id: "obsidian-emblem.svg", name: "Obsidian Emblem", group: "mono" },
    { id: "amoled-void.svg", name: "AMOLED Void", group: "mono" },
    { id: "topographic-graphite.svg", name: "Topographic Graphite", group: "mono" },
    { id: "night-alley-noir.svg", name: "Night Alley Noir", group: "mono" },
    { id: "chalk-minimal.svg", name: "Chalk Minimal", group: "mono" },
    { id: "zen-aurora-dusk.svg", name: "Zen Aurora Dusk", group: "color" },
    { id: "cozy-amber-hearth.svg", name: "Cozy Amber Hearth", group: "color" },
    { id: "cyber-mint-horizon.svg", name: "Cyber Mint Horizon", group: "color" },
    { id: "sakura-midnight.svg", name: "Sakura Midnight", group: "color" },
    { id: "nord-fjord-mist.svg", name: "Nord Fjord Mist", group: "color" },
  ];

  function hexToRgb(hex, fallback) {
    const clean = String(hex || "").trim().replace("#", "");
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
      return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
      ];
    }
    if (/^[0-9a-fA-F]{3}$/.test(clean)) {
      return [
        parseInt(clean[0] + clean[0], 16),
        parseInt(clean[1] + clean[1], 16),
        parseInt(clean[2] + clean[2], 16),
      ];
    }
    return fallback || [12, 12, 15];
  }

  function rgbToHsl(rgb) {
    const r = rgb[0] / 255;
    const g = rgb[1] / 255;
    const b = rgb[2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h /= 6;
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
  }

  function luminance(rgb) {
    return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  }

  function computeVars(t) {
    const mode = t.mode === "color" ? "color" : "mono";
    const colorize = mode === "color" && t.colorizeImages !== false;
    const bgRgb = hexToRgb(t.bg, [7, 7, 9]);
    const sfRgb = hexToRgb(t.surface, [24, 24, 28]);
    const acRgb = hexToRgb(t.accent, [228, 228, 231]);
    const ac2Rgb = hexToRgb(t.accent2 || t.accent, acRgb);
    const hsl = rgbToHsl(acRgb);
    const hueShift = Math.round((hsl.h - 38 + 360) % 360);
    const satBoost = Math.max(2.0, Math.min(5.2, 2.2 + (hsl.s / 100) * 2.4)).toFixed(2);
    const op = Math.max(0.4, Math.min(1, Number(t.opacity ?? 72) / 100));
    const sfOp = Math.min(0.96, op + 0.04);
    const isLight = t.isLight !== undefined ? !!t.isLight : luminance(bgRgb) > 0.6;
    const acText = luminance(acRgb) > 0.55 ? "#09090b" : "#f4f4f5";
    const borderRgb = isLight ? "0, 0, 0" : "255, 255, 255";
    const grad = Math.max(0, Math.min(1, Number(t.dockGrad ?? 78) / 100));
    const sat = Math.max(100, Math.min(220, Number(t.sat ?? (mode === "color" ? 165 : 115))));
    const glowPct = mode === "color" ? Math.max(0, Math.min(100, Number(t.glow ?? 54))) : 0;
    const glowAlpha = ((glowPct / 100) * 0.48).toFixed(3);
    const tintAlpha = mode === "color" ? ((glowPct / 100) * 0.24).toFixed(3) : "0.000";
    const angle = Math.max(0, Math.min(360, Number(t.gradAngle ?? 135)));

    const imgTint = colorize && hsl.s > 10
      ? `brightness(0.92) sepia(1) saturate(${satBoost}) hue-rotate(${hueShift}deg)`
      : "none";

    return {
      "--rk-bg": t.bg,
      "--rk-surface": t.surface,
      "--rk-accent": t.accent,
      "--rk-accent-2": t.accent2 || t.accent,
      "--rk-accent-grad": `linear-gradient(${angle}deg, ${t.accent}, ${t.accent2 || t.accent})`,
      "--rk-accent-text": acText,
      "--rk-text": t.text,
      "--rk-text-muted": t.textMuted || (isLight ? "#52525b" : "#a1a1aa"),
      "--rk-icon": t.icon || t.accent,
      "--rk-img-tint": imgTint,
      "--rk-radius": `${Math.max(0, Math.min(18, Number(t.radius ?? 10)))}px`,
      "--rk-blur": `${Math.max(0, Math.min(36, Number(t.blur ?? 26)))}px`,
      "--rk-sat": `${sat}%`,
      "--rk-glow": `rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, ${glowAlpha})`,
      "--rk-glass-tint": `linear-gradient(${angle}deg, rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, ${tintAlpha}), rgba(${ac2Rgb[0]}, ${ac2Rgb[1]}, ${ac2Rgb[2]}, ${tintAlpha}))`,
      "--rk-tab-active-glow": mode === "color"
        ? `0 0 18px rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, ${glowAlpha}), inset 0 1px 0 rgba(255, 255, 255, 0.12)`
        : "none",
      "--rk-opacity": op.toFixed(2),
      "--rk-dock-width": `${Math.max(44, Math.min(64, Number(t.dockWidth ?? 54)))}px`,
      "--rk-dock-grad": grad.toFixed(2),
      "--rk-bg-alpha": `rgba(${bgRgb[0]}, ${bgRgb[1]}, ${bgRgb[2]}, ${op.toFixed(2)})`,
      "--rk-bg-glass": `rgba(${bgRgb[0]}, ${bgRgb[1]}, ${bgRgb[2]}, ${Math.max(0.30, op - 0.16).toFixed(2)})`,
      "--rk-bg-strong": `rgba(${bgRgb[0]}, ${bgRgb[1]}, ${bgRgb[2]}, ${Math.min(0.94, op + 0.16).toFixed(2)})`,
      "--rk-surface-alpha": `rgba(${sfRgb[0]}, ${sfRgb[1]}, ${sfRgb[2]}, ${Math.max(0.42, sfOp - 0.14).toFixed(2)})`,
      "--rk-accent-soft": `rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, ${mode === "color" ? "0.20" : "0.12"})`,
      "--rk-accent-border": `rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, ${mode === "color" ? "0.38" : "0.18"})`,
      "--rk-border": `rgba(${borderRgb}, ${isLight ? "0.08" : "0.05"})`,
      "--rk-border-strong": `rgba(${borderRgb}, ${isLight ? "0.14" : "0.11"})`,
      "--rk-hairline": `rgba(${borderRgb}, ${isLight ? "0.06" : "0.04"})`,
      "--rk-hover": `rgba(${borderRgb}, ${isLight ? "0.06" : "0.075"})`,
      "--rk-vignette-rgb": isLight ? "244, 244, 246" : "0, 0, 0",
      "--rkoon-wallpaper-url": t.wallpaper === "custom"
        ? `url("resource://rkoon/assets/wallpaper.jpg")`
        : `url("resource://rkoon/assets/wallpapers/${t.wallpaper || "noir-mountains.jpg"}")`,
      "--rkoon-wallpaper-blur": `${Math.max(0, Math.min(28, Number(t.wpBlur ?? 0)))}px`,
      "--rkoon-wallpaper-vignette": (Math.max(0, Math.min(80, Number(t.wpVignette ?? 14))) / 100).toFixed(2),
    };
  }

  function load() {
    try {
      const raw = Services.prefs.getStringPref(PREF_THEME, "");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.bg && parsed.accent) {
          return Object.assign({}, PRESETS["Obsidian Mono"], parsed);
        }
      }
    } catch (_) {}
    return Object.assign({}, PRESETS["Obsidian Mono"]);
  }

  let current = load();

  function writeVarsCss(vars) {
    try {
      const chrm = Services.dirsvc.get("UChrm", Ci.nsIFile);
      const outFile = chrm.clone();
      outFile.append("rkoon-vars.css");
      const lines = [":root {"];
      for (const [k, v] of Object.entries(vars)) {
        lines.push(`  ${k}: ${v};`);
      }
      lines.push("}\n");
      const text = lines.join("\n");
      if (typeof IOUtils !== "undefined" && IOUtils.writeUTF8) {
        IOUtils.writeUTF8(outFile.path, text).catch(() => {});
      } else {
        const fos = Cc["@mozilla.org/network/file-output-stream;1"].createInstance(Ci.nsIFileOutputStream);
        fos.init(outFile, 0x02 | 0x08 | 0x20, 0o644, 0);
        const cos = Cc["@mozilla.org/intl/converter-output-stream;1"].createInstance(Ci.nsIConverterOutputStream);
        cos.init(fos, "UTF-8");
        cos.writeString(text);
        cos.close();
      }
    } catch (_) {}
  }

  function apply(nextTheme, persist) {
    current = Object.assign({}, current, nextTheme || {});
    if (current.mode !== "color") current.mode = "mono";
    const vars = computeVars(current);
    const rootStyle = document.documentElement.style;
    for (const [k, v] of Object.entries(vars)) {
      rootStyle.setProperty(k, v);
    }
    document.documentElement.setAttribute("rkoon-theme-mode", current.mode);
    document.documentElement.setAttribute("rkoon-colorize-images", current.mode === "color" && current.colorizeImages !== false ? "true" : "false");
    rootStyle.setProperty("--rkoon-dock-grad", vars["--rk-dock-grad"]);

    if (persist !== false) {
      try {
        Services.prefs.setStringPref(PREF_THEME, JSON.stringify(current));
        Services.prefs.setIntPref("extensions.rkoon.dockGrad", Math.round(Number(current.dockGrad ?? 78)));
      } catch (_) {}
      writeVarsCss(vars);
    }
    return current;
  }

  function applyPreset(name) {
    const p = PRESETS[name];
    if (!p) return current;
    const prevLast = {
      lastMonoPreset: current.lastMonoPreset || "Obsidian Mono",
      lastColorPreset: current.lastColorPreset || "GX Classic",
    };
    if (p.mode === "color") prevLast.lastColorPreset = name;
    else prevLast.lastMonoPreset = name;
    current = Object.assign({}, p, prevLast, { presetName: name });
    return apply(current, true);
  }

  function setMode(mode) {
    const targetMode = mode === "color" ? "color" : "mono";
    if (current.mode === targetMode) return current;
    const presetName = targetMode === "color"
      ? (current.lastColorPreset && PRESETS[current.lastColorPreset] ? current.lastColorPreset : "GX Classic")
      : (current.lastMonoPreset && PRESETS[current.lastMonoPreset] ? current.lastMonoPreset : "Obsidian Mono");
    return applyPreset(presetName);
  }

  function reset() {
    return applyPreset("Obsidian Mono");
  }

  function exportJson() {
    return JSON.stringify(current, null, 2);
  }

  function importJson(raw) {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") throw new Error("JSON inválido");
    current = Object.assign({}, PRESETS["Obsidian Mono"], parsed);
    return apply(current, true);
  }

  apply(current, false);
  writeVarsCss(computeVars(current));

  window.rKoonTheme = {
    get: () => Object.assign({}, current),
    apply,
    applyPreset,
    setMode,
    reset,
    exportJson,
    importJson,
    presets: PRESETS,
    wallpapers: WALLPAPERS,
  };
})();
