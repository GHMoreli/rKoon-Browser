"""Non-contending boundary, adversarial, and differential regression tests for rKoon & DarKoon Browser.

Covers:
  1. Vault crypto (DPAPI + AES-256-GCM, empty/large/Unicode payloads, tamper rejection,
     EphemeralVault isolation/wipe, secure_wipe_file/dir).
  2. Local phishing detector adversarial inputs (IDN punycode, mixed-script, @ userinfo,
     .onion v3 clones/length, brand lookalike typosquatting, FQDN trailing dot, query stripping).
  3. ABP filter engine adversarial inputs (|| vs @@|| precedence, $third-party/$script/$domain,
     cosmetic ##/#@#, malformed bare '||', FQDN trailing dot, bounded wildcard ReDoS latency).
  4. Session-override journal (repeated toggle initial-value preservation, permanent clear, revert).
  5. omni.ja branding & security differential checks (builtin-addons/newtab/ SVG integrity,
     -kit.svg branding replacement, 6 patched .mjs/.sys.mjs syntax & policy checks).
"""

from __future__ import annotations

import hashlib
import json
import os
import stat
import struct
import subprocess
import sys
import tempfile
import unittest
import zlib

from cryptography.exceptions import InvalidTag

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(REPO, "scripts"))
import vault_crypto  # noqa: E402

APP_DIR = os.path.join(os.environ.get("LOCALAPPDATA", ""), "rKoon Browser", "app")


def _iter_omni_entries(data: bytes):
    eocd = data.rfind(b"PK\x05\x06", max(0, len(data) - 65558))
    if eocd == -1:
        raise ValueError("EOCD not found")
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


def _run_node_vm(js_body: str, timeout: int = 5) -> subprocess.CompletedProcess[str]:
    repo_js = json.dumps(REPO)
    harness = f"""
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const urlMod = require("node:url");
const assert = require("node:assert/strict");

const REPO = {repo_js};
const tmpProf = fs.mkdtempSync(path.join(os.tmpdir(), "rkoon-reg-"));

function makeNsIFile(p) {{
  return {{
    get path() {{ return p; }},
    get parent() {{ return makeNsIFile(path.dirname(p)); }},
    get leafName() {{ return path.basename(p); }},
    clone() {{ return makeNsIFile(p); }},
    append(name) {{ p = path.join(p, name); }},
    exists() {{ return fs.existsSync(p); }},
    remove() {{ if (fs.existsSync(p)) fs.unlinkSync(p); }},
    moveTo(parentDir, newName) {{
      const dst = path.join(parentDir.path, newName);
      fs.renameSync(p, dst);
      p = dst;
    }},
  }};
}}

const shared = {{}};
const prefs = new Map([
  ["dom.security.https_only_mode", true],
  ["network.trr.mode", 5],
]);
const observers = [];
const docEl = {{
  attributes: new Map(),
  setAttribute(k, v) {{ this.attributes.set(k, String(v)); }},
  removeAttribute(k) {{ this.attributes.delete(k); }},
  getAttribute(k) {{ return this.attributes.get(k) || null; }},
  appendChild() {{}},
  addEventListener() {{}},
}};

function makeNode(tag, id) {{
  return {{
    tagName: tag,
    id: id || "",
    style: {{}},
    className: "",
    textContent: "",
    children: [],
    parentNode: null,
    classList: {{ add() {{}}, remove() {{}}, toggle() {{}}, contains() {{ return false; }} }},
    attributes: new Map(),
    setAttribute(k, v) {{ this.attributes.set(k, String(v)); }},
    getAttribute(k) {{ return this.attributes.get(k) || null; }},
    removeAttribute(k) {{ this.attributes.delete(k); }},
    appendChild(c) {{ c.parentNode = this; this.children.push(c); return c; }},
    insertBefore(c) {{ c.parentNode = this; this.children.push(c); return c; }},
    addEventListener() {{}},
    querySelectorAll() {{ return []; }},
    querySelector() {{ return null; }},
    getBoundingClientRect() {{ return {{ top: 0, left: 0, right: 100, bottom: 30, width: 100, height: 30 }}; }},
  }};
}}
const navBar = makeNode("toolbar", "nav-bar");
const popupSet = makeNode("popupset", "mainPopupSet");
const byId = new Map([["nav-bar", navBar], ["mainPopupSet", popupSet]]);
const document = {{
  documentElement: docEl,
  getElementById(id) {{ return byId.get(id) || null; }},
  createElementNS(_ns, tag) {{ return makeNode(tag); }},
  createXULElement(tag) {{ return makeNode(tag); }},
  createTextNode(t) {{ return {{ textContent: t }}; }},
  addEventListener() {{}},
  querySelector() {{ return null; }},
}};

const Services = {{
  prefs: {{
    PREF_STRING: 32,
    PREF_INT: 64,
    PREF_BOOL: 128,
    getPrefType(k) {{
      if (!prefs.has(k)) return 0;
      const v = prefs.get(k);
      return typeof v === "boolean" ? 128 : typeof v === "number" ? 64 : 32;
    }},
    getStringPref(k, d = "") {{ return prefs.has(k) ? String(prefs.get(k)) : d; }},
    setStringPref(k, v) {{ prefs.set(k, String(v)); }},
    getBoolPref(k, d = false) {{ return prefs.has(k) ? Boolean(prefs.get(k)) : d; }},
    setBoolPref(k, v) {{ prefs.set(k, Boolean(v)); }},
    getIntPref(k, d = 0) {{ return prefs.has(k) ? Number(prefs.get(k)) : d; }},
    setIntPref(k, v) {{ prefs.set(k, Number(v)); }},
    prefHasUserValue(k) {{ return prefs.has(k); }},
    clearUserPref(k) {{ prefs.delete(k); }},
    savePrefFile() {{}},
  }},
  obs: {{ addObserver(obs, topic) {{ observers.push({{ obs, topic }}); }} }},
  dirsvc: {{ get(key) {{ return makeNsIFile(key === "ProfD" ? tmpProf : REPO); }} }},
  wm: {{ getEnumerator() {{ return {{ hasMoreElements() {{ return false; }} }}; }} }},
  tm: {{ dispatchToMainThread(fn) {{ fn(); }} }},
  io: {{ newURI(u) {{ return {{ spec: u }}; }} }},
}};

const Ci = {{
  nsIHttpChannel: {{}},
  nsIFile: {{}},
  nsIFileInputStream: {{}},
  nsIConverterInputStream: {{}},
  nsIFileOutputStream: {{}},
  nsIConverterOutputStream: {{}},
  nsIIDNService: {{}},
  nsIContentPolicy: {{
    TYPE_DOCUMENT: 6,
    TYPE_SCRIPT: 2,
    TYPE_IMAGE: 3,
    TYPE_IMAGESET: 21,
    TYPE_STYLESHEET: 4,
    TYPE_XMLHTTPREQUEST: 11,
    TYPE_FETCH: 19,
    TYPE_BEACON: 20,
    TYPE_SUBDOCUMENT: 7,
    TYPE_FONT: 14,
    TYPE_MEDIA: 15,
    TYPE_WEBSOCKET: 16,
    TYPE_OTHER: 1,
  }},
}};

const Cc = {{
  "@mozilla.org/network/idn-service;1": {{
    getService() {{ return {{ convertACEtoUTF8(h) {{ return urlMod.domainToUnicode(h); }} }}; }},
  }},
  "@mozilla.org/network/file-input-stream;1": {{
    createInstance() {{ return {{ _p: "", init(f) {{ this._p = f.path; }} }}; }},
  }},
  "@mozilla.org/intl/converter-input-stream;1": {{
    createInstance() {{
      return {{
        _data: "",
        _done: false,
        init(fis) {{ this._data = fs.readFileSync(fis._p, "utf8"); }},
        readString(_n, out) {{
          if (this._done) return 0;
          this._done = true;
          out.value = this._data;
          return this._data.length;
        }},
        close() {{}},
      }};
    }},
  }},
  "@mozilla.org/network/file-output-stream;1": {{
    createInstance() {{ return {{ _p: "", init(f) {{ this._p = f.path; }} }}; }},
  }},
  "@mozilla.org/intl/converter-output-stream;1": {{
    createInstance() {{
      return {{
        _p: "",
        init(fos) {{ this._p = fos._p; }},
        writeString(s) {{ fs.writeFileSync(this._p, s, "utf8"); }},
        close() {{}},
      }};
    }},
  }},
}};

const window = {{
  document,
  Services,
  gBrowser: {{
    tabs: [],
    selectedBrowser: null,
    addProgressListener() {{}},
    addTabsProgressListener() {{}},
    tabContainer: {{ addEventListener() {{}} }},
  }},
  setTimeout() {{ return 1; }},
  clearTimeout() {{}},
  addEventListener() {{}},
  dispatchEvent() {{}},
  CustomEvent: function (name) {{ this.type = name; }},
  __rkoonLog() {{}},
}};
window.window = window;

const ctx = vm.createContext({{
  window,
  document,
  Services,
  gBrowser: window.gBrowser,
  Cu: {{ getGlobalForObject() {{ return shared; }} }},
  Cc,
  Ci,
  Cr: {{ NS_ERROR_ABORT: 0x804b0002 }},
  ChromeUtils: {{
    importESModule() {{
      return {{ AsyncShutdown: {{ profileBeforeChange: {{ addBlocker() {{}} }} }} }};
    }},
  }},
  IOUtils: {{
    async readUTF8() {{ throw new Error("stubbed"); }},
    async writeUTF8() {{}},
  }},
  URL,
  URLSearchParams,
  Set,
  Map,
  WeakMap,
  RegExp,
  Array,
  Object,
  String,
  Number,
  Boolean,
  Math,
  JSON,
  Date,
  setTimeout: () => 1,
  clearTimeout: () => {{}},
  console,
}});

for (const rel of ["src\\\\security-session.uc.js", "src\\\\security-detectors.uc.js", "src\\\\shield.uc.js"]) {{
  vm.runInContext(fs.readFileSync(path.join(REPO, rel), "utf8"), ctx, {{ filename: rel }});
}}

try {{
  const det = shared.__rkoonDetectorsEngine;
  const shield = shared.__rkoonShieldEngine;
  const api = window.rKoonShield;
  const ss = window.rKoonSecuritySession;
  const CP = Ci.nsIContentPolicy;
  {js_body}
}} finally {{
  fs.rmSync(tmpProf, {{ recursive: true, force: true }});
}}
"""
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as tf:
        tf.write(harness)
        tf_path = tf.name
    try:
        return subprocess.run(["node", tf_path], capture_output=True, text=True, timeout=timeout)
    finally:
        try:
            os.unlink(tf_path)
        except OSError:
            pass


class TestVaultCryptoBoundaries(unittest.TestCase):
    def test_empty_large_and_portuguese_unicode(self):
        with tempfile.TemporaryDirectory() as td:
            vault_crypto.write_vault_json(td, {})
            self.assertEqual(vault_crypto.read_vault_json(td), {})

            unicode_payload = {
                "título": "Guaxinim — Proteção & Cibersegurança",
                "acentos": "áàâãéêíóôõúüç ÁÀÂÃÉÊÍÓÔÕÚÜÇ",
                "emoji": "🦝🔒🧅",
            }
            vault_crypto.write_vault_json(td, unicode_payload)
            self.assertEqual(vault_crypto.read_vault_json(td), unicode_payload)

            large_payload = {"blob": "A" * (2 * 1024 * 1024), "n": 1000}
            vault_crypto.write_vault_json(td, large_payload)
            got = vault_crypto.read_vault_json(td)
            self.assertEqual(len(got["blob"]), 2 * 1024 * 1024)

    def test_tamper_and_wrong_dpapi_key_rejection(self):
        key = vault_crypto.generate_key()
        blob = bytearray(vault_crypto.encrypt_json(key, {"secret": 42}))

        with self.assertRaises(ValueError):
            vault_crypto.decrypt_json(key, bytes([blob[0] ^ 0xFF]) + bytes(blob[1:]))

        for idx in (6, 17, len(blob) - 1):
            tampered = bytearray(blob)
            tampered[idx] ^= 0x01
            with self.assertRaises(InvalidTag):
                vault_crypto.decrypt_json(key, bytes(tampered))

        with self.assertRaises(InvalidTag):
            vault_crypto.decrypt_bytes(key, bytes(blob), aad=b"wrong-aad")

        with tempfile.TemporaryDirectory() as td1, tempfile.TemporaryDirectory() as td2:
            vault_crypto.write_vault_json(td1, {"v": 1})
            vault_crypto.write_vault_json(td2, {"v": 2})
            with open(os.path.join(td2, "vault.key.dpapi"), "rb") as src:
                with open(os.path.join(td1, "vault.key.dpapi"), "wb") as dst:
                    dst.write(src.read())
            with self.assertRaises(InvalidTag):
                vault_crypto.read_vault_json(td1)

    def test_ephemeral_vault_and_secure_wipe(self):
        ev1 = vault_crypto.EphemeralVault()
        ev2 = vault_crypto.EphemeralVault()
        b1 = ev1.encrypt_json({"burner": True})
        self.assertEqual(ev1.decrypt_json(b1), {"burner": True})
        with self.assertRaises(InvalidTag):
            ev2.decrypt_json(b1)
        ev1.wipe()
        self.assertTrue(all(b == 0 for b in ev1._key))
        with self.assertRaises(RuntimeError):
            ev1.encrypt_json({"x": 1})

        with tempfile.TemporaryDirectory() as td:
            p = os.path.join(td, "readonly.sqlite")
            with open(p, "wb") as f:
                f.write(b"SECRET" * 500)
            os.chmod(p, stat.S_IREAD)
            self.assertTrue(vault_crypto.secure_wipe_file(p))
            self.assertFalse(os.path.exists(p))


class TestPhishingAndABPAdversarial(unittest.TestCase):
    def test_phishing_idn_userinfo_onion_and_query_strip(self):
        proc = _run_node_vm("""
assert.equal(det.evaluateUrl("https://xn--pple-43d.com/login").detector, "homograph");
assert.equal(det.evaluateUrl("https://xn--80ak6aa92e.com/signin").detector, "homograph");
assert.equal(det.evaluateUrl("https://xn--caf-dma.com/").safe, true);
assert.equal(det.evaluateUrl("https://paypal.com@evil.example/auth").detector, "heuristic");
assert.equal(det.evaluateUrl("http://duckduckgo.com@" + "a".repeat(56) + ".onion/").detector, "onionGuard");
assert.equal(det.evaluateUrl("http://paypal-" + "a".repeat(49) + ".onion/login").detector, "onionGuard");
assert.equal(det.evaluateUrl("http://" + "a".repeat(55) + ".onion/").detector, "onionGuard");
assert.equal(det.evaluateUrl("http://" + "a".repeat(56) + ".onion/forum").safe, true);

const stripped = det.stripTrackingParams("https://example.com/search?q=rkoon&fbclid=1&utm_source=x&page=2#frag");
assert.equal(stripped.changed, true);
const u = new URL(stripped.url);
assert.equal(u.searchParams.get("q"), "rkoon");
assert.equal(u.searchParams.get("page"), "2");
assert.equal(u.searchParams.get("fbclid"), null);
assert.equal(u.hash, "#frag");
""")
        self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)

    def test_phishing_lookalike_exact_normalized_brand(self):
        """Regression: paypa1.com / rnicrosoft.com normalize to dist==0 against brandLabel and must be flagged."""
        proc = _run_node_vm("""
assert.equal(det.evaluateUrl("https://paypa1.com/").safe, false, "paypa1.com bypassed lookalike check");
assert.equal(det.evaluateUrl("https://rnicrosoft.com/").safe, false, "rnicrosoft.com bypassed lookalike check");
""")
        self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)

    def test_fqdn_trailing_dot_normalization(self):
        """Regression: trailing dot FQDNs must not bypass phishing blocklist or ABP ||domain^ rules."""
        proc = _run_node_vm("""
assert.equal(det.evaluateUrl("https://phish-test.rkoon.invalid./login").safe, false, "Trailing dot bypassed phishing blocklist");
api.setCustomRulesText("||ads.example.com^");
assert.equal(api.testUrl("https://ads.example.com./a.js", "news.com", "script").blocked, true, "Trailing dot bypassed ABP block");
""")
        self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)

    def test_abp_precedence_options_and_cosmetic(self):
        proc = _run_node_vm("""
api.setCustomRulesText(["||tracker.example.com^", "@@||tracker.example.com^"].join("\\n"));
assert.equal(shield.evaluateRequest("https://tracker.example.com/a.js", "tracker.example.com", "news.com", CP.TYPE_SCRIPT).blocked, false);

api.setCustomRulesText("||ads.com^$third-party,script");
assert.equal(shield.evaluateRequest("https://cdn.ads.com/x.js", "cdn.ads.com", "site.org", CP.TYPE_SCRIPT).blocked, true);
assert.equal(shield.evaluateRequest("https://cdn.ads.com/x.js", "cdn.ads.com", "ads.com", CP.TYPE_SCRIPT).blocked, false);
assert.equal(shield.evaluateRequest("https://cdn.ads.com/x.png", "cdn.ads.com", "site.org", CP.TYPE_IMAGE).blocked, false);

api.setCustomRulesText("||beacon.net^$domain=a.com|~sub.a.com");
assert.equal(shield.evaluateRequest("https://beacon.net/c", "beacon.net", "a.com", CP.TYPE_XMLHTTPREQUEST).blocked, true);
assert.equal(shield.evaluateRequest("https://beacon.net/c", "beacon.net", "sub.a.com", CP.TYPE_XMLHTTPREQUEST).blocked, false);

api.setCustomRulesText(["##.global-ad", "news.com#@#.global-ad", "news.com,~clean.news.com##.banner"].join("\\n"));
const newsSels = Array.from(shield.getCosmeticSelectorsForHost("news.com"));
assert.ok(!newsSels.includes(".global-ad"));
assert.ok(newsSels.includes(".banner"));
assert.ok(!Array.from(shield.getCosmeticSelectorsForHost("clean.news.com")).includes(".banner"));
""")
        self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)

    def test_abp_bare_anchor_does_not_block_all_traffic(self):
        """Regression: malformed bare '||' or '@@||' must not match every HTTP/HTTPS URL."""
        proc = _run_node_vm("""
api.setCustomRulesText(["||", "@@", "$script", "##", "||((((*+*+^"].join("\\n"));
const res = shield.evaluateRequest("https://example.com/ok.js", "example.com", "example.com", CP.TYPE_SCRIPT);
assert.equal(res.blocked, false, "Malformed bare '||' blocked unrelated URL: " + JSON.stringify(res));
""")
        self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)

    def test_abp_redos_bounded_latency(self):
        """Regression: repeated wildcard tokens in globToRegex must not trigger catastrophic backtracking."""
        try:
            proc = _run_node_vm("""
api.setCustomRulesText("||example.com/" + "*a".repeat(14) + "*b");
const t0 = Date.now();
shield.evaluateRequest("https://example.com/" + "a".repeat(28) + "c", "example.com", "site.org", CP.TYPE_SCRIPT);
const dt = Date.now() - t0;
assert.ok(dt < 250, "Catastrophic ReDoS backtracking detected: " + dt + "ms");
""", timeout=3)
        except subprocess.TimeoutExpired:
            self.fail("Catastrophic ReDoS backtracking in globToRegex: Node process timed out (>3s)")
        self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)

    def test_session_overrides_repeated_toggle_and_revert(self):
        proc = _run_node_vm("""
prefs.set("privacy.resistFingerprinting", true);
ss.applySessionOverride("privacy.resistFingerprinting", false);
ss.applySessionOverride("privacy.resistFingerprinting", true);
ss.applySessionOverride("privacy.resistFingerprinting", false);
assert.equal(ss.getOriginalValue("privacy.resistFingerprinting"), true);
assert.ok(fs.existsSync(path.join(tmpProf, "session-overrides.json")));

observers.find((o) => o.topic === "quit-application").obs.observe(null, "quit-application");
assert.equal(prefs.get("privacy.resistFingerprinting"), true);
assert.equal(fs.existsSync(path.join(tmpProf, "session-overrides.json")), false);

ss.applySessionOverride("network.trr.mode", 0);
ss.applyPermanent("network.trr.mode", 2);
assert.equal(ss.isSessionOverridden("network.trr.mode"), false);
assert.equal(prefs.get("network.trr.mode"), 2);
""")
        self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)


@unittest.skipUnless(
    os.path.exists(os.path.join(APP_DIR, "browser", "omni.ja"))
    and os.path.exists(os.path.join(APP_DIR, "browser", "omni.ja.orig")),
    "Built rKoon omni.ja not present",
)
class TestOmniBrandingAndSecurityDifferential(unittest.TestCase):
    def test_newtab_svgs_byte_identical_to_orig(self):
        with open(os.path.join(APP_DIR, "browser", "omni.ja.orig"), "rb") as f:
            orig_bytes = f.read()
        with open(os.path.join(APP_DIR, "browser", "omni.ja"), "rb") as f:
            built_bytes = f.read()
        orig = {
            n: hashlib.sha256(c).hexdigest()
            for n, c in _iter_omni_entries(orig_bytes)
            if "chrome/browser/builtin-addons/newtab/" in n and n.lower().endswith(".svg")
        }
        built = {
            n: hashlib.sha256(c).hexdigest()
            for n, c in _iter_omni_entries(built_bytes)
            if "chrome/browser/builtin-addons/newtab/" in n and n.lower().endswith(".svg")
        }
        self.assertGreater(len(orig), 0)
        self.assertEqual(orig, built)

    def test_aiwindow_kit_svgs_replaced(self):
        """Regression: *-kit.svg assets (agent-watch-kit.svg, aitab-error-kit.svg) must be replaced in browser/omni.ja."""
        with open(os.path.join(APP_DIR, "browser", "omni.ja.orig"), "rb") as f:
            orig = dict(_iter_omni_entries(f.read()))
        with open(os.path.join(APP_DIR, "browser", "omni.ja"), "rb") as f:
            built = dict(_iter_omni_entries(f.read()))
        for asset in (
            "chrome/browser/content/browser/aiwindow/assets/agent-watch-kit.svg",
            "chrome/browser/content/browser/aiwindow/assets/aitab-error-kit.svg",
        ):
            self.assertIn(asset, built)
            self.assertNotEqual(
                hashlib.sha256(orig[asset]).hexdigest(),
                hashlib.sha256(built[asset]).hexdigest(),
                f"{asset} was left identical to browser/omni.ja.orig",
            )

    def test_patched_mjs_syntax_and_policies(self):
        with open(os.path.join(APP_DIR, "browser", "omni.ja"), "rb") as f:
            browser_entries = dict(_iter_omni_entries(f.read()))
        with open(os.path.join(APP_DIR, "omni.ja"), "rb") as f:
            root_entries = dict(_iter_omni_entries(f.read()))
        targets = {
            "sidebar-widget-studio.mjs": browser_entries["chrome/browser/content/browser/widgets/sidebar-widget-studio.mjs"],
            "FirefoxLabs.sys.mjs": root_entries["chrome/toolkit/res/nimbus/FirefoxLabs.sys.mjs"],
            "LoginExport.sys.mjs": root_entries["modules/LoginExport.sys.mjs"],
            "AboutLoginsParent.sys.mjs": root_entries["moz-src/browser/components/aboutlogins/AboutLoginsParent.sys.mjs"],
            "AuthenticationController.sys.mjs": root_entries["moz-src/browser/components/widgets/AuthenticationController.sys.mjs"],
            "WidgetGenerator.sys.mjs": root_entries["moz-src/browser/components/widgets/WidgetGenerator.sys.mjs"],
        }
        with tempfile.TemporaryDirectory() as td:
            for fname, content in targets.items():
                p = os.path.join(td, fname)
                with open(p, "wb") as f:
                    f.write(content)
                res = subprocess.run(["node", "--check", p], capture_output=True, text=True)
                self.assertEqual(res.returncode, 0, f"{fname} syntax error: {res.stderr}")
        self.assertIn(b"Plaintext password export is disabled", targets["LoginExport.sys.mjs"])
        self.assertIn(b"Plaintext password export is disabled", targets["AboutLoginsParent.sys.mjs"])
        self.assertIn(b"authenticated = true", targets["AuthenticationController.sys.mjs"])
        self.assertIn(b"_rkoonBuildOfflineFiles", targets["WidgetGenerator.sys.mjs"])
        self.assertNotIn(b"connect.mozilla.org", targets["sidebar-widget-studio.mjs"].lower())
        for slug in (
            b"rkoon-labs-ime-search",
            b"rkoon-labs-custom-widgets",
            b"rkoon-labs-tab-notes",
            b"rkoon-labs-tab-context-menu",
            b"rkoon-labs-resource-monitor",
        ):
            self.assertIn(slug, targets["FirefoxLabs.sys.mjs"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
