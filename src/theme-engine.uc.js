// rKoon Browser — Authentic Opera GX Two-Layer Theme Engine (Primary Accent Lines/Icons + Quiet Secondary Surface, zero innerHTML)
(function () {
  "use strict";

  const PREF_THEME = "extensions.rkoon.theme";

  const PRIMARY_SWATCHES = [
    "#ff006e", "#fa1e4e", "#ff5e1a", "#ffd60a", "#d4d4d8",
    "#9333ea", "#3b5bdb", "#00f5ff", "#00f59b", "#22ff44",
  ];

  const SECONDARY_DARK_SWATCHES = [
    "#24161e", "#241719", "#261d17", "#222116", "#161619",
    "#181523", "#141926", "#142122", "#14221a", "#152216",
  ];

  const SECONDARY_LIGHT_SWATCHES = [
    "#f8eef2", "#f9efef", "#f8f2ec", "#f6f5ea", "#f3f4f6",
    "#f1eef9", "#edf2fa", "#ecf7f7", "#ecf7f1", "#edf7ed",
  ];

  const PRESETS = {
    "GX Classic": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#fa1e4e", accent2: "#ff5c7c", secondary: "#141016", secondaryLight: "#f9eff2",
      wallpaper: "night-alley-noir.svg", radius: 10, blur: 26, opacity: 84, wpBlur: 0, wpVignette: 16,
    },
    "Ultraviolet": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#9333ea", accent2: "#c084fc", secondary: "#13101d", secondaryLight: "#f2eef9",
      wallpaper: "zen-aurora-dusk.svg", radius: 12, blur: 28, opacity: 82, wpBlur: 2, wpVignette: 16,
    },
    "Sub Zero": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#3b82f6", accent2: "#60a5fa", secondary: "#0f1420", secondaryLight: "#edf2fa",
      wallpaper: "nord-fjord-mist.svg", radius: 11, blur: 26, opacity: 84, wpBlur: 1, wpVignette: 14,
    },
    "Frutti Di Mare": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#ff6b72", accent2: "#fb7185", secondary: "#101520", secondaryLight: "#f9f0f0",
      wallpaper: "nord-fjord-mist.svg", radius: 11, blur: 26, opacity: 84, wpBlur: 1, wpVignette: 14,
    },
    "Purple Haze": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#a3e635", accent2: "#84cc16", secondary: "#16101c", secondaryLight: "#f3f6ea",
      wallpaper: "zen-aurora-dusk.svg", radius: 11, blur: 26, opacity: 84, wpBlur: 1, wpVignette: 15,
    },
    "Vaporwave": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#00f5d4", accent2: "#a855f7", secondary: "#16101e", secondaryLight: "#ecf7f6",
      wallpaper: "sakura-midnight.svg", radius: 12, blur: 28, opacity: 82, wpBlur: 2, wpVignette: 16,
    },
    "Rose Quartz": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#f472b6", accent2: "#fda4af", secondary: "#1a1118", secondaryLight: "#f8eef4",
      wallpaper: "sakura-midnight.svg", radius: 12, blur: 28, opacity: 82, wpBlur: 2, wpVignette: 14,
    },
    "Coming Soon": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#facc15", accent2: "#fde047", secondary: "#0f181b", secondaryLight: "#f7f5e8",
      wallpaper: "cyber-mint-horizon.svg", radius: 10, blur: 26, opacity: 84, wpBlur: 0, wpVignette: 14,
    },
    "Hackerman": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#22c55e", accent2: "#4ade80", secondary: "#0e1711", secondaryLight: "#edf7ef",
      wallpaper: "cyber-mint-horizon.svg", radius: 9, blur: 26, opacity: 84, wpBlur: 0, wpVignette: 14,
    },
    "Lambda": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#f97316", accent2: "#fb923c", secondary: "#171411", secondaryLight: "#f8f1eb",
      wallpaper: "cozy-amber-hearth.svg", radius: 10, blur: 26, opacity: 84, wpBlur: 1, wpVignette: 16,
    },
    "After Eight": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#5eead4", accent2: "#2dd4bf", secondary: "#121616", secondaryLight: "#edf6f5",
      wallpaper: "topographic-graphite.svg", radius: 10, blur: 26, opacity: 84, wpBlur: 0, wpVignette: 12,
    },
    "Pay-To-Win": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#eab308", accent2: "#f59e0b", secondary: "#18140f", secondaryLight: "#f7f3e8",
      wallpaper: "cozy-amber-hearth.svg", radius: 10, blur: 26, opacity: 84, wpBlur: 1, wpVignette: 16,
    },
    "White Wolf": {
      mode: "mono", appearance: "dark", colorizeImages: false,
      accent: "#e4e4e7", accent2: "#a1a1aa", secondary: "#121215", secondaryLight: "#f3f4f6",
      wallpaper: "noir-mountains.jpg", radius: 10, blur: 26, opacity: 82, wpBlur: 0, wpVignette: 14,
    },
    "Witcher 3": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#d6b98c", accent2: "#e5cfb0", secondary: "#161310", secondaryLight: "#f5f1ea",
      wallpaper: "noir-mountains.jpg", radius: 10, blur: 26, opacity: 84, wpBlur: 0, wpVignette: 14,
    },
    "Custom": {
      mode: "color", appearance: "dark", colorizeImages: true,
      accent: "#fa1e4e", accent2: "#fa1e4e", secondary: "#161619", secondaryLight: "#f3f4f6",
      wallpaper: "noir-mountains.jpg", radius: 10, blur: 26, opacity: 84, wpBlur: 0, wpVignette: 14,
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
    return fallback || [18, 18, 21];
  }

  function rgbToHex(rgb) {
    return "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  }

  function shade(hex, delta) {
    const rgb = hexToRgb(hex, [18, 18, 21]);
    return rgbToHex([rgb[0] + delta, rgb[1] + delta, rgb[2] + delta]);
  }

  function rgbToHsl(rgb) {
    const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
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
    const isLight = t.appearance === "light";
    const mode = t.mode === "mono" ? "mono" : "color";
    const accent = t.accent || "#e4e4e7";
    const secondary = isLight ? (t.secondaryLight || "#f3f4f6") : (t.secondary || "#121215");
    const bgHex = isLight ? shade(secondary, -4) : shade(secondary, -6);
    const surfaceHex = isLight ? shade(secondary, 8) : shade(secondary, 10);
    const bgRgb = hexToRgb(bgHex, [10, 10, 13]);
    const sfRgb = hexToRgb(surfaceHex, [22, 22, 27]);
    const acRgb = hexToRgb(accent, [228, 228, 231]);
    const hsl = rgbToHsl(acRgb);
    const hueShift = Math.round((hsl.h - 38 + 360) % 360);
    const satBoost = Math.max(2.0, Math.min(4.8, 2.0 + (hsl.s / 100) * 2.4)).toFixed(2);
    const colorize = mode === "color" && t.colorizeImages !== false && hsl.s > 10;
    const op = Math.max(0.45, Math.min(1, Number(t.opacity ?? 84) / 100));
    const acText = luminance(acRgb) > 0.58 ? "#09090b" : "#ffffff";
    const borderRgb = isLight ? "0, 0, 0" : "255, 255, 255";
    const textHex = isLight ? "#18181b" : "#f4f4f5";
    const mutedHex = isLight ? "#52525b" : "#a1a1aa";
    const grad = Math.max(0, Math.min(1, Number(t.dockGrad ?? 78) / 100));

    const imgTint = colorize
      ? `brightness(0.92) sepia(1) saturate(${satBoost}) hue-rotate(${hueShift}deg)`
      : "none";

    return {
      "--rk-bg": bgHex,
      "--rk-surface": surfaceHex,
      "--rk-secondary": secondary,
      "--rk-accent": accent,
      "--rk-accent-2": t.accent2 || accent,
      "--rk-accent-grad": `linear-gradient(135deg, ${accent}, ${t.accent2 || accent})`,
      "--rk-accent-line": `linear-gradient(90deg, rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, 0.72), rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, 0.18) 45%, rgba(${borderRgb}, 0.06))`,
      "--rk-accent-line-v": `linear-gradient(180deg, rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, 0.72), rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, 0.18) 55%, rgba(${borderRgb}, 0.06))`,
      "--rk-accent-text": acText,
      "--rk-text": textHex,
      "--rk-text-muted": mutedHex,
      "--rk-icon": mode === "color" ? accent : textHex,
      "--rk-img-tint": imgTint,
      "--rk-radius": `${Math.max(0, Math.min(18, Number(t.radius ?? 10)))}px`,
      "--rk-blur": `${Math.max(0, Math.min(36, Number(t.blur ?? 26)))}px`,
      "--rk-sat": "120%",
      "--rk-glow": `rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, 0.22)`,
      "--rk-glass-tint": "none",
      "--rk-tab-active-glow": mode === "color"
        ? `inset 0 1px 0 rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, 0.55)`
        : "none",
      "--rk-opacity": op.toFixed(2),
      "--rk-dock-width": `${Math.max(44, Math.min(64, Number(t.dockWidth ?? 54)))}px`,
      "--rk-dock-grad": grad.toFixed(2),
      "--rk-bg-alpha": `rgba(${bgRgb[0]}, ${bgRgb[1]}, ${bgRgb[2]}, ${op.toFixed(2)})`,
      "--rk-bg-glass": `rgba(${bgRgb[0]}, ${bgRgb[1]}, ${bgRgb[2]}, ${Math.max(0.56, op - 0.12).toFixed(2)})`,
      "--rk-bg-strong": `rgba(${bgRgb[0]}, ${bgRgb[1]}, ${bgRgb[2]}, ${Math.min(0.96, op + 0.10).toFixed(2)})`,
      "--rk-surface-alpha": `rgba(${sfRgb[0]}, ${sfRgb[1]}, ${sfRgb[2]}, ${Math.min(0.94, op + 0.02).toFixed(2)})`,
      "--rk-accent-soft": `rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, 0.13)`,
      "--rk-accent-border": `rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, ${mode === "color" ? "0.52" : "0.18"})`,
      "--rk-border": `rgba(${borderRgb}, ${isLight ? "0.09" : "0.06"})`,
      "--rk-border-strong": `rgba(${borderRgb}, ${isLight ? "0.15" : "0.12"})`,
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
    const def = Object.assign({}, PRESETS["White Wolf"], { presetName: "White Wolf" });
    try {
      const raw = Services.prefs.getStringPref(PREF_THEME, "");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.accent) {
          return Object.assign({}, def, parsed);
        }
      }
    } catch (_) {}
    return def;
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
    if (current.appearance !== "light") current.appearance = "dark";
    if (current.mode !== "mono") current.mode = "color";
    const vars = computeVars(current);
    const rootStyle = document.documentElement.style;
    for (const [k, v] of Object.entries(vars)) {
      rootStyle.setProperty(k, v);
    }
    document.documentElement.setAttribute("rkoon-theme-mode", current.mode);
    document.documentElement.setAttribute("rkoon-appearance", current.appearance);
    document.documentElement.setAttribute("rkoon-colorize-images", current.mode === "color" && current.colorizeImages !== false ? "true" : "false");
    rootStyle.setProperty("--rkoon-dock-grad", vars["--rk-dock-grad"]);

    if (persist !== false) {
      try {
        Services.prefs.setStringPref(PREF_THEME, JSON.stringify(current));
        Services.prefs.setIntPref("extensions.rkoon.dockGrad", Math.round(Number(current.dockGrad ?? 78)));
        // Sync native dark/light chrome appearance
        Services.prefs.setIntPref("ui.systemUsesDarkTheme", current.appearance === "light" ? 0 : 1);
      } catch (_) {}
      writeVarsCss(vars);
    }
    return current;
  }

  function applyPreset(name) {
    const p = PRESETS[name];
    if (!p) return current;
    const keepAppearance = current.appearance || "dark";
    if (name === "Custom") {
      current = Object.assign({}, current, { presetName: "Custom", mode: "color" });
    } else {
      current = Object.assign({}, p, {
        appearance: keepAppearance,
        presetName: name,
        dockWidth: current.dockWidth ?? 54,
        dockGrad: current.dockGrad ?? 78,
      });
    }
    return apply(current, true);
  }

  function setAppearance(app) {
    current.appearance = app === "light" ? "light" : "dark";
    return apply(current, true);
  }

  function setMode(mode) {
    return applyPreset(mode === "color" ? "GX Classic" : "White Wolf");
  }

  function reset() {
    current = Object.assign({}, PRESETS["White Wolf"], { appearance: "dark", presetName: "White Wolf" });
    return apply(current, true);
  }

  function exportJson() {
    return JSON.stringify(current, null, 2);
  }

  function importJson(raw) {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") throw new Error("JSON inválido");
    current = Object.assign({}, PRESETS["Custom"], parsed, { presetName: parsed.presetName || "Custom" });
    return apply(current, true);
  }

  apply(current, false);
  writeVarsCss(computeVars(current));

  window.rKoonTheme = {
    get: () => Object.assign({}, current),
    apply,
    applyPreset,
    setAppearance,
    setMode,
    reset,
    exportJson,
    importJson,
    presets: PRESETS,
    primarySwatches: PRIMARY_SWATCHES,
    secondaryDarkSwatches: SECONDARY_DARK_SWATCHES,
    secondaryLightSwatches: SECONDARY_LIGHT_SWATCHES,
    wallpapers: WALLPAPERS,
  };
})();
