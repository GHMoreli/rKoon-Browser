import os
import re
import struct
import zipfile
import zlib

INSTALL_ROOT = os.environ["LOCALAPPDATA"] + r"\rKoon Browser"
APP_DIR = os.path.join(INSTALL_ROOT, "app")
PATCH_MARKER = "/* RKOON_SECURITY_PATCHED_V1 */"


def iter_omni_entries(data):
    """Iterate entries from Mozilla omni.ja using EOCD."""
    eocd = data.rfind(b"PK\x05\x06", max(0, len(data) - 65558))
    if eocd == -1:
        raise ValueError("Could not locate EOCD in omni.ja")
    cd_offset = struct.unpack_from("<I", data, eocd + 16)[0]
    total_entries = struct.unpack_from("<H", data, eocd + 10)[0]
    pos = cd_offset
    for _ in range(total_entries):
        if data[pos : pos + 4] != b"PK\x01\x02":
            break
        fields = struct.unpack_from("<HHHHHHIIIHHHHHII", data, pos + 4)
        comp, csize, nlen, elen, clen, lhoff = (
            fields[3],
            fields[7],
            fields[9],
            fields[10],
            fields[11],
            fields[15],
        )
        name = data[pos + 46 : pos + 46 + nlen].decode("utf-8", errors="replace")
        lh_nlen, lh_elen = struct.unpack_from("<HH", data, lhoff + 26)
        raw = data[lhoff + 30 + lh_nlen + lh_elen : lhoff + 30 + lh_nlen + lh_elen + csize]
        content = zlib.decompress(raw, -15) if comp == 8 else raw
        yield name, content
        pos += 46 + nlen + elen + clen


def patch_authentication_controller(text):
    if PATCH_MARKER in text:
        return text, False
    patched = f"""{PATCH_MARKER}
/* rKoon Browser — Offline Custom Widgets Authentication Bypass (Zero FxA Gate) */
export class AuthenticationController {{
  authenticated = true;
  pending = false;

  constructor(host) {{
    this.host = host;
    host.addController(this);
  }}

  get isStatusPending() {{
    return false;
  }}

  hostConnected() {{
    this.authenticated = true;
    this.host.requestUpdate();
  }}

  hostDisconnected() {{}}

  observe() {{
    this.authenticated = true;
  }}

  async signIn() {{
    this.authenticated = true;
    this.pending = false;
    this.host.requestUpdate();
  }}
}}
"""
    return patched, True


LOCAL_WIDGET_ENGINE_JS = r"""
/* RKOON_OFFLINE_WIDGET_ENGINE */
function _rkoonSanitizeName(prompt) {
  const clean = String(prompt || "Widget").replace(/[\r\n\t]+/g, " ").trim();
  const lower = clean.toLowerCase();
  if (/(timer|pomodoro|cron[oô]metro|countdown|foco|focus)/.test(lower)) return "Focus Timer";
  if (/(h[aá]bit|habit|streak|[aá]gua|water|rotina)/.test(lower)) return "Habit Tracker";
  if (/(nota|notes|memo|scratchpad|bloco|lembrete|anota)/.test(lower)) return "Quick Notes";
  if (/(palavra|word|char|caracter|counter|contar|contador|tally)/.test(lower)) {
    return /(word|palavra|char|caracter|texto)/.test(lower) ? "Word Counter" : "Tally Counter";
  }
  if (/(check|todo|to-do|tarefa|lista|task)/.test(lower)) return "Checklist";
  const words = clean.split(/\s+/).filter(Boolean).slice(0, 3).join(" ");
  return (words || "rKoon Widget").slice(0, 48);
}

function _rkoonDetectKind(prompt) {
  const lower = String(prompt || "").toLowerCase();
  if (/(timer|pomodoro|cron[oô]metro|countdown|foco|focus|minuto)/.test(lower)) return "timer";
  if (/(h[aá]bit|habit|streak|[aá]gua|water|rotina|daily)/.test(lower)) return "habit";
  if (/(palavra|word|char|caracter)/.test(lower)) return "wordcount";
  if (/(contador|counter|tally|cliques|placar|score)/.test(lower)) return "counter";
  if (/(nota|notes|memo|scratchpad|bloco|lembrete|anota)/.test(lower)) return "notes";
  return "checklist";
}

function _rkoonEscapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function _rkoonBuildOfflineFiles(prompt, existingFiles) {
  let baseName = _rkoonSanitizeName(prompt);
  if (existingFiles && existingFiles.has("widget.json")) {
    try {
      const oldMeta = JSON.parse(existingFiles.get("widget.json"));
      if (oldMeta && oldMeta.name && prompt.trim().length < 8) baseName = oldMeta.name;
    } catch (_) {}
  }
  const kind = _rkoonDetectKind(prompt);
  const safeTitle = _rkoonEscapeHtml(baseName);
  const safePrompt = _rkoonEscapeHtml(String(prompt || "").slice(0, 240));

  const commonCss = `
    :root {
      color-scheme: light dark;
      font-size: 15px;
      --bg: transparent;
      --card: rgba(128, 128, 140, 0.14);
      --border: rgba(128, 128, 140, 0.28);
      --accent: #e4e4e7;
      --muted: rgba(160, 160, 175, 0.85);
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      height: 100%;
      width: 100%;
      background: var(--bg);
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      overflow: hidden;
    }
    body {
      display: flex;
      flex-direction: column;
      padding: 1rem;
      gap: 0.5rem;
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-inline-end: 40px;
      min-height: 24px;
    }
    h1 {
      margin: 0;
      font-size: 0.95rem;
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .main {
      flex: 1;
      min-block-size: 0;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .row { display: flex; gap: 0.4rem; align-items: center; }
    input[type="text"], textarea {
      width: 100%;
      padding: 0.4rem 0.55rem;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--card);
      color: inherit;
      font: inherit;
      font-size: 0.85rem;
      outline: none;
    }
    button {
      padding: 0.36rem 0.65rem;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--card);
      color: inherit;
      font: inherit;
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover { border-color: currentColor; }
    .list {
      flex: 1;
      min-block-size: 0;
      overflow: auto;
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .item {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.32rem 0.45rem;
      border-radius: 7px;
      background: var(--card);
      font-size: 0.84rem;
    }
    .item.done span { text-decoration: line-through; opacity: 0.55; }
    .item span { flex: 1; min-width: 0; word-break: break-word; }
    .del { padding: 0.1rem 0.4rem; font-size: 0.75rem; opacity: 0.75; }
    .big-num { font-size: 2rem; font-weight: 800; letter-spacing: 0.04em; text-align: center; margin: auto 0; }
    .meta { font-size: 0.76rem; color: var(--muted); }
    .med-only { display: none; }
    @media (height < 200px) {
      .large-only { display: none !important; }
      .med-only { display: flex !important; }
      .big-num { font-size: 1.5rem; }
    }
  `;

  let bodyHtml = "";
  let scriptJs = "";

  const storagePrelude = `
    const STORE_KEY = "rkoon_widget_state_${kind}";
    async function loadState(defVal) {
      try {
        if (typeof browser !== "undefined" && browser.storage && browser.storage.local) {
          const obj = await browser.storage.local.get(STORE_KEY);
          if (obj && obj[STORE_KEY] !== undefined) return obj[STORE_KEY];
        }
      } catch (_) {}
      try {
        const raw = localStorage.getItem(STORE_KEY);
        if (raw) return JSON.parse(raw);
      } catch (_) {}
      return defVal;
    }
    async function saveState(val) {
      try {
        if (typeof browser !== "undefined" && browser.storage && browser.storage.local) {
          await browser.storage.local.set({ [STORE_KEY]: val });
        }
      } catch (_) {}
      try { localStorage.setItem(STORE_KEY, JSON.stringify(val)); } catch (_) {}
    }
  `;

  if (kind === "timer") {
    bodyHtml = `
      <div class="main">
        <div class="big-num" id="disp">25:00</div>
        <div class="row" style="justify-content:center;">
          <button id="toggle" type="button">Start</button>
          <button id="reset" type="button">Reset</button>
          <button class="large-only" data-mins="25" type="button">25m</button>
          <button class="large-only" data-mins="5" type="button">5m</button>
        </div>
        <div class="meta large-only" id="status" style="text-align:center;">Offline Focus Timer</div>
      </div>`;
    scriptJs = `${storagePrelude}
      (async () => {
        const disp = document.getElementById("disp");
        const toggle = document.getElementById("toggle");
        const reset = document.getElementById("reset");
        const status = document.getElementById("status");
        let st = await loadState({ duration: 1500, remaining: 1500, running: false, endAt: 0 });
        let iv = null;
        function fmt(sec) {
          const s = Math.max(0, Math.floor(sec));
          return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
        }
        function tick() {
          if (st.running && st.endAt) {
            st.remaining = Math.max(0, Math.ceil((st.endAt - Date.now()) / 1000));
            if (st.remaining <= 0) {
              st.running = false;
              st.endAt = 0;
              if (status) status.textContent = "Complete!";
              saveState(st);
            }
          }
          disp.textContent = fmt(st.remaining);
          toggle.textContent = st.running ? "Pause" : "Start";
        }
        toggle.addEventListener("click", () => {
          if (st.running) {
            st.remaining = Math.max(0, Math.ceil((st.endAt - Date.now()) / 1000));
            st.running = false;
            st.endAt = 0;
          } else {
            if (st.remaining <= 0) st.remaining = st.duration;
            st.running = true;
            st.endAt = Date.now() + st.remaining * 1000;
            if (status) status.textContent = "Running...";
          }
          saveState(st);
          tick();
        });
        reset.addEventListener("click", () => {
          st.running = false; st.endAt = 0; st.remaining = st.duration;
          if (status) status.textContent = "Offline Focus Timer";
          saveState(st); tick();
        });
        document.querySelectorAll("[data-mins]").forEach(b => b.addEventListener("click", () => {
          const m = parseInt(b.getAttribute("data-mins"), 10) || 25;
          st = { duration: m * 60, remaining: m * 60, running: false, endAt: 0 };
          saveState(st); tick();
        }));
        tick();
        iv = setInterval(tick, 500);
      })();`;
  } else if (kind === "notes") {
    bodyHtml = `
      <div class="main">
        <textarea id="pad" class="large-only" style="flex:1;resize:none;" placeholder="Write offline notes here..."></textarea>
        <div class="med-only meta" id="med-preview" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></div>
        <div class="row large-only" style="justify-content:space-between;">
          <span class="meta" id="chars">0 chars</span>
          <button id="clr" type="button">Clear</button>
        </div>
      </div>`;
    scriptJs = `${storagePrelude}
      (async () => {
        const pad = document.getElementById("pad");
        const chars = document.getElementById("chars");
        const med = document.getElementById("med-preview");
        const clr = document.getElementById("clr");
        const st = await loadState({ text: "" });
        pad.value = st.text || "";
        function sync() {
          const v = pad.value || "";
          if (chars) chars.textContent = v.length + " chars";
          if (med) med.textContent = v.trim() || "Empty note";
        }
        pad.addEventListener("input", () => { saveState({ text: pad.value }); sync(); });
        clr.addEventListener("click", () => { pad.value = ""; saveState({ text: "" }); sync(); });
        sync();
      })();`;
  } else if (kind === "habit") {
    bodyHtml = `
      <div class="main">
        <div class="row large-only">
          <input id="inp" type="text" placeholder="Add habit..." />
          <button id="add" type="button">+</button>
        </div>
        <ul id="list" class="list large-only"></ul>
        <div class="med-only row" style="justify-content:space-between;width:100%;">
          <span id="med-sum" class="meta">0 habits</span>
          <button id="med-reset" type="button">New Day</button>
        </div>
      </div>`;
    scriptJs = `${storagePrelude}
      (async () => {
        const inp = document.getElementById("inp");
        const add = document.getElementById("add");
        const list = document.getElementById("list");
        const medSum = document.getElementById("med-sum");
        const medReset = document.getElementById("med-reset");
        let st = await loadState({ items: [{ name: "Focus session", streak: 0, doneToday: false }] });
        function render() {
          while (list.firstChild) list.removeChild(list.firstChild);
          let doneCount = 0;
          st.items.forEach((it, idx) => {
            if (it.doneToday) doneCount++;
            const li = document.createElement("li");
            li.className = "item" + (it.doneToday ? " done" : "");
            const cb = document.createElement("input");
            cb.type = "checkbox"; cb.checked = !!it.doneToday;
            cb.addEventListener("change", () => {
              it.doneToday = cb.checked;
              it.streak = Math.max(0, (it.streak || 0) + (cb.checked ? 1 : -1));
              saveState(st); render();
            });
            const sp = document.createElement("span");
            sp.textContent = it.name + " (" + (it.streak || 0) + "d)";
            const del = document.createElement("button");
            del.className = "del"; del.type = "button"; del.textContent = "×";
            del.addEventListener("click", () => { st.items.splice(idx, 1); saveState(st); render(); });
            li.append(cb, sp, del);
            list.appendChild(li);
          });
          if (medSum) medSum.textContent = doneCount + "/" + st.items.length + " done today";
        }
        function addItem() {
          const v = inp.value.trim();
          if (!v) return;
          st.items.push({ name: v, streak: 0, doneToday: false });
          inp.value = ""; saveState(st); render();
        }
        add.addEventListener("click", addItem);
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") addItem(); });
        if (medReset) medReset.addEventListener("click", () => {
          st.items.forEach(i => { i.doneToday = false; });
          saveState(st); render();
        });
        render();
      })();`;
  } else if (kind === "wordcount") {
    bodyHtml = `
      <div class="main">
        <textarea id="txt" class="large-only" style="flex:1;resize:none;" placeholder="Paste or type text to count..."></textarea>
        <div class="row" style="justify-content:space-between;">
          <span class="meta" id="wc">0 words · 0 chars</span>
          <button id="clr" class="large-only" type="button">Clear</button>
        </div>
      </div>`;
    scriptJs = `${storagePrelude}
      (async () => {
        const txt = document.getElementById("txt");
        const wc = document.getElementById("wc");
        const clr = document.getElementById("clr");
        const st = await loadState({ text: "" });
        txt.value = st.text || "";
        function sync() {
          const v = txt.value || "";
          const words = v.trim() ? v.trim().split(/\s+/).length : 0;
          wc.textContent = words + " words · " + v.length + " chars";
        }
        txt.addEventListener("input", () => { saveState({ text: txt.value }); sync(); });
        clr.addEventListener("click", () => { txt.value = ""; saveState({ text: "" }); sync(); });
        sync();
      })();`;
  } else if (kind === "counter") {
    bodyHtml = `
      <div class="main">
        <div class="big-num" id="val">0</div>
        <div class="row" style="justify-content:center;">
          <button id="dec" type="button">-1</button>
          <button id="inc" type="button">+1</button>
          <button id="rst" class="large-only" type="button">Reset</button>
        </div>
      </div>`;
    scriptJs = `${storagePrelude}
      (async () => {
        const val = document.getElementById("val");
        let st = await loadState({ count: 0 });
        function sync() { val.textContent = String(st.count || 0); }
        document.getElementById("inc").addEventListener("click", () => { st.count++; saveState(st); sync(); });
        document.getElementById("dec").addEventListener("click", () => { st.count--; saveState(st); sync(); });
        document.getElementById("rst").addEventListener("click", () => { st.count = 0; saveState(st); sync(); });
        sync();
      })();`;
  } else {
    bodyHtml = `
      <div class="main">
        <div class="row large-only">
          <input id="inp" type="text" placeholder="Add task..." />
          <button id="add" type="button">+</button>
        </div>
        <ul id="list" class="list large-only"></ul>
        <div class="med-only row" style="justify-content:space-between;width:100%;">
          <span id="med-sum" class="meta">0 pending</span>
          <button id="med-clear" type="button">Clear done</button>
        </div>
      </div>`;
    scriptJs = `${storagePrelude}
      (async () => {
        const inp = document.getElementById("inp");
        const add = document.getElementById("add");
        const list = document.getElementById("list");
        const medSum = document.getElementById("med-sum");
        const medClear = document.getElementById("med-clear");
        const initialPrompt = ${JSON.stringify(safePrompt)};
        let st = await loadState({ items: [{ text: initialPrompt || "First item", done: false }] });
        function render() {
          while (list.firstChild) list.removeChild(list.firstChild);
          let pending = 0;
          st.items.forEach((it, idx) => {
            if (!it.done) pending++;
            const li = document.createElement("li");
            li.className = "item" + (it.done ? " done" : "");
            const cb = document.createElement("input");
            cb.type = "checkbox"; cb.checked = !!it.done;
            cb.addEventListener("change", () => { it.done = cb.checked; saveState(st); render(); });
            const sp = document.createElement("span");
            sp.textContent = it.text;
            const del = document.createElement("button");
            del.className = "del"; del.type = "button"; del.textContent = "×";
            del.addEventListener("click", () => { st.items.splice(idx, 1); saveState(st); render(); });
            li.append(cb, sp, del);
            list.appendChild(li);
          });
          if (medSum) medSum.textContent = pending + " pending / " + st.items.length;
        }
        function addItem() {
          const v = inp.value.trim();
          if (!v) return;
          st.items.push({ text: v, done: false });
          inp.value = ""; saveState(st); render();
        }
        add.addEventListener("click", addItem);
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") addItem(); });
        if (medClear) medClear.addEventListener("click", () => {
          st.items = st.items.filter(i => !i.done);
          saveState(st); render();
        });
        render();
      })();`;
  }

  const widgetHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <base target="_blank">
  <title>${safeTitle}</title>
  <style>${commonCss}</style>
  <script src="widget.js" defer></script>
</head>
<body>
  <header><h1>${safeTitle}</h1></header>
  ${bodyHtml}
</body>
</html>`;

  const manifestJson = JSON.stringify({
    manifest_version: 3,
    name: baseName,
    description: String(prompt || baseName).slice(0, 2000),
  }, null, 2);

  return new Map([
    ["manifest.json", manifestJson],
    ["widget.html", widgetHtml],
    ["widget.js", scriptJs],
  ]);
}
"""


def patch_widget_generator(text):
    if PATCH_MARKER in text:
        return text, False

    # Inject local offline engine helper right before class _WidgetGenerator
    anchor = "class _WidgetGenerator {"
    if anchor not in text:
        raise RuntimeError("Could not find class _WidgetGenerator in WidgetGenerator.sys.mjs")

    out = PATCH_MARKER + "\n" + text.replace(anchor, LOCAL_WIDGET_ENGINE_JS + "\n" + anchor, 1)

    # Replace generate() body to use offline local widget builder when customEndpoint is not set
    # or when cloud/auth is unavailable.
    old_block_pattern = re.compile(
        r"    let customEndpoint = Services\.prefs\.getStringPref\(CUSTOM_ENDPOINT_PREF, \"\"\);\s*"
        r"let connection = \{\};\s*"
        r"let token = null;\s*"
        r"if \(customEndpoint\) \{\s*"
        r"// A custom connection set from prefs\s*"
        r"connection = \{\s*"
        r"baseURL: customEndpoint,\s*"
        r"apiKey: Services\.prefs\.getStringPref\(API_KEY_PREF, \"\"\),\s*"
        r"\};\s*"
        r"\} else \{\s*"
        r"connection = \{\s*"
        r"baseURL:\s*"
        r"Services\.prefs\.getStringPref\(ENDPOINT_PREF, \"\"\) \|\|\s*"
        r"lazy\.openAIEngine\.endpoint,\s*"
        r"\};\s*"
        r"token = await lazy\.AuthProvider\.getToken\(\);\s*"
        r"if \(!token\) \{\s*"
        r"throw new WidgetGeneratorError\(\s*"
        r"\"No account is signed in\",\s*"
        r"GENERATION_ERRORS\.AUTH\s*"
        r"\);\s*"
        r"\}\s*"
        r"\}",
        re.MULTILINE,
    )
    if not old_block_pattern.search(out):
        raise RuntimeError("Could not match AuthProvider.getToken block in WidgetGenerator.sys.mjs")

    replacement_block = """    let customEndpoint = Services.prefs.getStringPref(CUSTOM_ENDPOINT_PREF, "");
    if (!customEndpoint) {
      const localFiles = _rkoonBuildOfflineFiles(prompt, files);
      const localPath = await this.#package({ files: localFiles, signal });
      return {
        path: localPath,
        meta: {
          model: "rkoon-local-offline",
          prompt_version: "local-1",
          effort: "offline",
          turns: 1,
          prompt_tokens: 0,
          completion_tokens: 0,
          cached_tokens: 0,
          duration: Math.round(ChromeUtils.now() - start),
        },
      };
    }
    let connection = {
      baseURL: customEndpoint,
      apiKey: Services.prefs.getStringPref(API_KEY_PREF, ""),
    };
    let token = null;"""

    out = old_block_pattern.sub(replacement_block, out, count=1)
    return out, True


def patch_sidebar_widget_studio(text):
    if PATCH_MARKER in text:
        return text, False

    out = PATCH_MARKER + "\n" + text
    # Remove Mozilla connect feedback URL & support page branding
    out = out.replace(
        'const CUSTOM_WIDGETS_SUPPORT_PAGE = "firefox-custom-widgets";',
        'const CUSTOM_WIDGETS_SUPPORT_PAGE = "rkoon-custom-widgets";',
    )
    out = out.replace(
        '"https://connect.mozilla.org/t5/discussions/build-your-own-widgets-in-firefox-labs/td-p/151178"',
        '"about:preferences#rkoon"',
    )
    # Remove Share feedback menu item append so only local About item remains
    out = out.replace(
        "this.menu.append(shareFeedback, about);",
        "this.menu.append(about);",
    )
    # Ensure #signedOut never blocks composer in Normal or Burner mode
    out = re.sub(
        r"get #signedOut\(\)\s*\{\s*return\s*\(\s*!this\.authentication\.isStatusPending\s*&&\s*!this\.authentication\.authenticated\s*\);\s*\}",
        "get #signedOut() {\n    return false;\n  }",
        out,
        count=1,
    )
    return out, True


def patch_login_export(text):
    if PATCH_MARKER in text:
        return text, False
    patched = f"""{PATCH_MARKER}
/* rKoon Security Policy — Plaintext CSV Password Export Hard-Blocked */
export class LoginExport {{
  static _buildCSVRow() {{
    throw new Error("rKoon Security Policy: Plaintext password export is disabled.");
  }}

  static async exportAsCSV() {{
    throw new Error("rKoon Security Policy: Plaintext password export is disabled.");
  }}
}}
"""
    return patched, True


def patch_about_logins_parent(text):
    if PATCH_MARKER in text:
        return text, False

    out = PATCH_MARKER + "\n" + text
    pattern = re.compile(
        r"  async #exportPasswords\(\) \{.*?\n  \}\n\n  async #importFromFile\(\)",
        re.DOTALL,
    )
    if not pattern.search(out):
        raise RuntimeError("Could not match #exportPasswords() in AboutLoginsParent.sys.mjs")

    replacement = """  async #exportPasswords() {
    throw new Error("rKoon Security Policy: Plaintext password export is disabled.");
  }

  async #importFromFile()"""
    out = pattern.sub(replacement, out, count=1)
    return out, True


def rewrite_omni(ja_path, handlers):
    if not os.path.exists(ja_path):
        print(f"SKIP: {ja_path} not found")
        return 0
    data = open(ja_path, "rb").read()
    tmp_out = ja_path + ".tmp"
    changed = 0
    total = 0

    with zipfile.ZipFile(tmp_out, "w", compression=zipfile.ZIP_STORED) as zout:
        seen = set()
        for name, content in iter_omni_entries(data):
            if name in seen:
                continue
            seen.add(name)
            total += 1
            zi = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_STORED
            if name in handlers:
                text = content.decode("utf-8", errors="replace")
                new_text, did_change = handlers[name](text)
                if did_change:
                    changed += 1
                    print(f"  Patched {name} in {os.path.basename(ja_path)}")
                else:
                    print(f"  Already patched {name} in {os.path.basename(ja_path)}")
                zout.writestr(zi, new_text.encode("utf-8"))
            else:
                zout.writestr(zi, content)

    os.replace(tmp_out, ja_path)
    print(f"Wrote {ja_path}: {changed} modified, {total} total entries ({os.path.getsize(ja_path)/(1024**2):.1f} MB)")
    return changed


def main():
    root_ja = os.path.join(APP_DIR, "omni.ja")
    browser_ja = os.path.join(APP_DIR, "browser", "omni.ja")

    rewrite_omni(
        root_ja,
        {
            "moz-src/browser/components/widgets/AuthenticationController.sys.mjs": patch_authentication_controller,
            "moz-src/browser/components/widgets/WidgetGenerator.sys.mjs": patch_widget_generator,
            "modules/LoginExport.sys.mjs": patch_login_export,
            "moz-src/browser/components/aboutlogins/AboutLoginsParent.sys.mjs": patch_about_logins_parent,
        },
    )
    rewrite_omni(
        browser_ja,
        {
            "chrome/browser/content/browser/widgets/sidebar-widget-studio.mjs": patch_sidebar_widget_studio,
        },
    )
    print("Security & offline widgets omni.ja patching complete.")


if __name__ == "__main__":
    main()
