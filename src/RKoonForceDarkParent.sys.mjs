// rKoon Browser — Force Dark Mode Parent Actor (answers DOMContentLoaded query with Opera GX precedence)
const PREF_ENABLED = "extensions.rkoon.forceDark.enabled";
const PREF_BLACK = "extensions.rkoon.forceDark.blacklist";
const PREF_WHITE = "extensions.rkoon.forceDark.whitelist";

function loadSet(pref) {
  try {
    const raw = Services.prefs.getStringPref(pref, "[]");
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map((x) => String(x).trim().toLowerCase()).filter(Boolean) : []);
  } catch (_) {
    return new Set();
  }
}

function isEnabled() {
  try { return Services.prefs.getBoolPref(PREF_ENABLED, false); } catch (_) { return false; }
}

function resolveForHost(host) {
  const h = String(host || "").trim().toLowerCase().replace(/\.$/, "");
  if (!h) return { active: false, forced: false };
  const black = loadSet(PREF_BLACK);
  const white = loadSet(PREF_WHITE);
  if (black.has(h)) return { active: false, forced: false };
  if (white.has(h)) return { active: true, forced: true };
  return { active: isEnabled(), forced: false };
}

export class RKoonForceDarkParent extends JSWindowActorParent {
  receiveMessage(msg) {
    if (msg.name === "RKoonForceDark:Query") {
      const state = resolveForHost(msg.data && msg.data.host);
      try {
        this.sendAsyncMessage("RKoonForceDark:Apply", state);
      } catch (_) {}
      return state;
    }
    return undefined;
  }
}
