// rKoon Browser — Smart Force Dark Mode + Quick Selection Converter (JSWindowActor Child)
const DARK_STYLE_ID = "rkoon-forcedark-style";
const CONV_ID = "rkoon-selection-converter";

function parseRgb(str) {
  const m = String(str || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!m) return null;
  return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
}

function isAlreadyDark(doc) {
  try {
    const win = doc.defaultView;
    const cs = win.getComputedStyle(doc.documentElement).colorScheme || "";
    if (cs.includes("dark")) {
      const bg = parseRgb(win.getComputedStyle(doc.body || doc.documentElement).backgroundColor);
      if (bg && bg.a > 0.4) {
        const lum = (0.299 * bg.r + 0.587 * bg.g + 0.114 * bg.b) / 255;
        if (lum < 0.42) return true;
      }
    }
    const bgBody = parseRgb(win.getComputedStyle(doc.body || doc.documentElement).backgroundColor);
    if (bgBody && bgBody.a > 0.4) {
      const lum = (0.299 * bgBody.r + 0.587 * bgBody.g + 0.114 * bgBody.b) / 255;
      if (lum < 0.35) return true;
    }
  } catch (_) {}
  return false;
}

function setDarkMode(doc, active, forced) {
  if (!doc || !doc.head) return;
  const existing = doc.getElementById(DARK_STYLE_ID);
  if (!active || (!forced && isAlreadyDark(doc))) {
    if (existing) existing.remove();
    try { doc.documentElement.removeAttribute("rkoon-force-dark"); } catch (_) {}
    return;
  }
  try { doc.documentElement.setAttribute("rkoon-force-dark", "true"); } catch (_) {}
  if (existing) return;
  const style = doc.createElement("style");
  style.id = DARK_STYLE_ID;
  style.textContent =
    "html[rkoon-force-dark='true'] { filter: invert(0.91) hue-rotate(180deg) contrast(0.96) !important; background: #0f1014 !important; color-scheme: dark !important; }" +
    "html[rkoon-force-dark='true'] img, html[rkoon-force-dark='true'] video, html[rkoon-force-dark='true'] picture, html[rkoon-force-dark='true'] canvas, html[rkoon-force-dark='true'] iframe, html[rkoon-force-dark='true'] embed, html[rkoon-force-dark='true'] object, html[rkoon-force-dark='true'] svg image, html[rkoon-force-dark='true'] [style*='background-image'] { filter: invert(1) hue-rotate(180deg) !important; }" +
    "html[rkoon-force-dark='true'] img *, html[rkoon-force-dark='true'] picture img, html[rkoon-force-dark='true'] [style*='background-image'] img { filter: none !important; }";
  doc.head.appendChild(style);
}

function convertSelection(text) {
  const s = String(text || "").trim();
  if (!s || s.length > 40) return null;
  let m;
  if ((m = s.match(/^(?:US\$|\$|USD)\s*([\d.,]+)$/i))) {
    const v = parseFloat(m[1].replace(/\./g, "").replace(",", "."));
    if (!isNaN(v)) return `≈ R$ ${(v * 5.8).toFixed(2)}`;
  }
  if ((m = s.match(/^(?:€|EUR)\s*([\d.,]+)$/i))) {
    const v = parseFloat(m[1].replace(/\./g, "").replace(",", "."));
    if (!isNaN(v)) return `≈ R$ ${(v * 6.2).toFixed(2)}`;
  }
  if ((m = s.match(/^(-?[\d.,]+)\s*°?\s*F$/i))) {
    const v = parseFloat(m[1].replace(",", "."));
    if (!isNaN(v)) return `= ${((v - 32) * 5 / 9).toFixed(1)} °C`;
  }
  if ((m = s.match(/^(-?[\d.,]+)\s*°?\s*C$/i))) {
    const v = parseFloat(m[1].replace(",", "."));
    if (!isNaN(v)) return `= ${(v * 9 / 5 + 32).toFixed(1)} °F`;
  }
  if ((m = s.match(/^([\d.,]+)\s*(?:mi|miles|milhas)$/i))) {
    const v = parseFloat(m[1].replace(",", "."));
    if (!isNaN(v)) return `= ${(v * 1.60934).toFixed(2)} km`;
  }
  if ((m = s.match(/^([\d.,]+)\s*(?:lb|lbs)$/i))) {
    const v = parseFloat(m[1].replace(",", "."));
    if (!isNaN(v)) return `= ${(v * 0.453592).toFixed(2)} kg`;
  }
  return null;
}

export class RKoonForceDarkChild extends JSWindowActorChild {
  handleEvent(event) {
    if (event.type === "DOMContentLoaded") {
      try {
        const host = this.document.location && this.document.location.hostname;
        if (host) this.sendAsyncMessage("RKoonForceDark:Query", { host });
      } catch (_) {}
    } else if (event.type === "mouseup") {
      try {
        const doc = this.document;
        const old = doc.getElementById(CONV_ID);
        if (old) old.remove();
        const sel = doc.defaultView.getSelection();
        const txt = sel ? sel.toString() : "";
        const conv = convertSelection(txt);
        if (!conv || !sel.rangeCount) return;
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (!rect.width && !rect.height) return;
        const tip = doc.createElement("div");
        tip.id = CONV_ID;
        tip.textContent = conv;
        tip.setAttribute(
          "style",
          `position:fixed;left:${Math.round(rect.left)}px;top:${Math.max(8, Math.round(rect.top - 30))}px;` +
          `z-index:2147483647;padding:4px 9px;border-radius:8px;background:rgba(14,14,18,0.94);` +
          `color:#f4f4f6;border:1px solid rgba(255,255,255,0.14);font:600 12px/1.2 system-ui,sans-serif;` +
          `box-shadow:0 8px 24px rgba(0,0,0,0.5);pointer-events:none;`
        );
        doc.documentElement.appendChild(tip);
        setTimeout(() => { try { tip.remove(); } catch (_) {} }, 3500);
      } catch (_) {}
    }
  }

  receiveMessage(msg) {
    if (msg.name === "RKoonForceDark:Apply") {
      setDarkMode(this.document, !!(msg.data && msg.data.active), !!(msg.data && msg.data.forced));
    }
  }
}
