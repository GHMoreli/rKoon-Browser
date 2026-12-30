import json
import os
import shutil
import subprocess
import sys

REPO = os.path.dirname(os.path.abspath(__file__))
SRC_RUNTIME = os.environ.get("RKOON_SRC_RUNTIME", r"C:\Program Files\Firefox Nightly")
SRC_PROFILE = os.environ.get("RKOON_SEED_PROFILE", "")

INSTALL_ROOT = os.environ.get("RKOON_INSTALL_ROOT", os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "rKoon Browser"))
APP_DIR = os.path.join(INSTALL_ROOT, "app")
VAULTS_DIR = os.path.join(INSTALL_ROOT, "vaults")
NORMAL_DIR = os.path.join(VAULTS_DIR, "normal")
NORMAL_TEMPLATE_DIR = os.path.join(VAULTS_DIR, "normal-template")
BURNER_TEMPLATE_DIR = os.path.join(VAULTS_DIR, "burner-template")
SCRIPTS_INSTALL_DIR = os.path.join(INSTALL_ROOT, "scripts")
CSC_EXE = r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"

sys.path.insert(0, os.path.join(REPO, "scripts"))
import vault_crypto


def clone_runtime():
    if os.path.exists(APP_DIR):
        print(f"Runtime already exists at {APP_DIR} (updating AutoConfig, policies, icons & branding)")
    else:
        print(f"Cloning runtime {SRC_RUNTIME} -> {APP_DIR} ...")
        shutil.copytree(
            SRC_RUNTIME,
            APP_DIR,
            ignore=shutil.ignore_patterns("config.js", "config-prefs.js", "uninstall"),
        )
        print("Runtime cloned.")

    ff_exe = os.path.join(APP_DIR, "firefox.exe")
    rk_exe = os.path.join(APP_DIR, "rKoon.exe")
    if not os.path.exists(rk_exe) and os.path.exists(ff_exe):
        shutil.copy2(ff_exe, rk_exe)
        print("Created rKoon.exe")

    # Install custom multi-res window/taskbar icons (rKoon normal + DarKoon private)
    ico_src = os.path.join(REPO, "assets", "rkoon.ico")
    pb_ico_src = os.path.join(REPO, "assets", "pbmode.ico")
    ico_dir = os.path.join(APP_DIR, "browser", "chrome", "icons", "default")
    os.makedirs(ico_dir, exist_ok=True)
    for name in ("main-window.ico", "default.ico"):
        shutil.copy2(ico_src, os.path.join(ico_dir, name))
    shutil.copy2(pb_ico_src if os.path.exists(pb_ico_src) else ico_src, os.path.join(ico_dir, "PrivateBrowsing.ico"))
    print(f"Installed rkoon.ico + DarKoon pbmode.ico into {ico_dir}")

    # Install rKoon AutoConfig loader
    pref_dir = os.path.join(APP_DIR, "defaults", "pref")
    os.makedirs(pref_dir, exist_ok=True)
    shutil.copy2(os.path.join(REPO, "src", "config-prefs.js"), os.path.join(pref_dir, "config-prefs.js"))
    shutil.copy2(os.path.join(REPO, "src", "config.js"), os.path.join(APP_DIR, "config.js"))
    print("Installed rKoon AutoConfig loader")

    # Disable Mozilla auto-updater & crash reporter so Mozilla never overwrites branding or phones home
    for dis_exe in (
        os.path.join(APP_DIR, "updater.exe"),
        os.path.join(APP_DIR, "browser", "updater.exe"),
        os.path.join(APP_DIR, "crashreporter.exe"),
    ):
        if os.path.exists(dis_exe):
            os.replace(dis_exe, dis_exe + ".disabled")
            print(f"Disabled {dis_exe}")
    upd_dir = os.path.join(APP_DIR, "updated")
    if os.path.exists(upd_dir):
        shutil.rmtree(upd_dir, ignore_errors=True)
    app_ini = os.path.join(APP_DIR, "application.ini")
    if os.path.exists(app_ini):
        with open(app_ini, encoding="utf-8", errors="replace") as f:
            ini_lines = f.readlines()
        new_lines = []
        for ln in ini_lines:
            if ln.startswith("Enabled="):
                new_lines.append("Enabled=0\n")
            elif ln.startswith("ServerURL="):
                new_lines.append("ServerURL=\n")
            else:
                new_lines.append(ln)
        with open(app_ini, "w", encoding="utf-8") as f:
            f.writelines(new_lines)

    # Install debloat policies.json
    dist_dir = os.path.join(APP_DIR, "distribution")
    os.makedirs(dist_dir, exist_ok=True)
    shutil.copy2(os.path.join(REPO, "policies", "policies.json"), os.path.join(dist_dir, "policies.json"))
    print(f"Installed policies.json into {dist_dir}")

    # Install bundled Tor Expert Bundle into app/tor/
    tor_src = os.path.join(REPO, "assets", "tor")
    tor_dst = os.path.join(APP_DIR, "tor")
    if os.path.exists(os.path.join(tor_src, "tor.exe")):
        shutil.copytree(tor_src, tor_dst, dirs_exist_ok=True)
        print(f"Installed bundled Tor Expert Bundle into {tor_dst}")

    # Install helper launcher & vault crypto scripts alongside runtime
    os.makedirs(SCRIPTS_INSTALL_DIR, exist_ok=True)
    for helper in ("vault_crypto.py", "launch_darkoon.py"):
        src_helper = os.path.join(REPO, "scripts", helper)
        if os.path.exists(src_helper):
            shutil.copy2(src_helper, os.path.join(SCRIPTS_INSTALL_DIR, helper))


def patch_omni_pipeline():
    brand_script = os.path.join(REPO, "scripts", "patch_branding.py")
    subprocess.run([sys.executable, brand_script], check=True)

    sec_script = os.path.join(REPO, "scripts", "patch_omni_security.py")
    if os.path.exists(sec_script):
        subprocess.run([sys.executable, sec_script], check=True)
    else:
        print("NOTE: scripts/patch_omni_security.py not present yet (skipping security omni patch)")


def deploy_chrome_bundle(profile_dir: str, is_burner: bool = False):
    chrome_dir = os.path.join(profile_dir, "chrome")
    profile_assets = os.path.join(chrome_dir, "assets")
    os.makedirs(chrome_dir, exist_ok=True)
    os.makedirs(profile_assets, exist_ok=True)

    for stale in ("gx-dock.uc.js", "gx-dock.log"):
        sp = os.path.join(chrome_dir, stale)
        if os.path.exists(sp):
            os.remove(sp)

    # Copy brand assets + wallpapers
    for asset in ("rkoon-icon.png", "rkoon-wordmark.png", "rkoon.ico", "wallpaper.jpg"):
        src = os.path.join(REPO, "assets", asset)
        dst = os.path.join(profile_assets, asset)
        if os.path.exists(src) and (is_burner or not os.path.exists(dst)):
            shutil.copy2(src, dst)
    for dk_asset in ("darkoon-icon.png", "darkoon-wordmark.png", "pbmode.ico"):
        src = os.path.join(REPO, "assets", dk_asset)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(profile_assets, dk_asset))
    for wp_src in (
        os.path.join(REPO, "branding", "rkoon", "wallpapers"),
        os.path.join(REPO, "assets", "wallpapers"),
    ):
        wp_dst = os.path.join(profile_assets, "wallpapers")
        if os.path.exists(wp_src):
            os.makedirs(wp_dst, exist_ok=True)
            for wf in os.listdir(wp_src):
                src_f = os.path.join(wp_src, wf)
                if os.path.isfile(src_f):
                    shutil.copy2(src_f, os.path.join(wp_dst, wf))

    # Deploy AdGuard compiled filter list + optional phishing blocklist into chrome/filters/
    filters_src = os.path.join(REPO, "assets", "adguard-filters.json")
    if not os.path.exists(filters_src):
        subprocess.run([sys.executable, os.path.join(REPO, "scripts", "fetch_adguard_filters.py")], check=True)
    filters_dir = os.path.join(chrome_dir, "filters")
    os.makedirs(filters_dir, exist_ok=True)
    shutil.copy2(filters_src, os.path.join(filters_dir, "adguard-filters.json"))

    for cand_dir in (os.path.join(REPO, "assets"), os.path.join(REPO, "assets", "filters"), os.path.join(REPO, "filters")):
        phish_src = os.path.join(cand_dir, "phishing-domains.json")
        if os.path.exists(phish_src):
            shutil.copy2(phish_src, os.path.join(filters_dir, "phishing-domains.json"))
            break

    # Deploy all modular chrome scripts & stylesheets from src/
    src_dir = os.path.join(REPO, "src")
    deployed = 0
    for fname in sorted(os.listdir(src_dir)):
        if fname in ("config.js", "config-prefs.js"):
            continue
        if fname.endswith((".uc.js", ".sys.mjs", ".css")):
            shutil.copy2(os.path.join(src_dir, fname), os.path.join(chrome_dir, fname))
            deployed += 1

    # Deploy docs if present
    docs_src = os.path.join(REPO, "docs")
    if os.path.isdir(docs_src):
        docs_dst = os.path.join(INSTALL_ROOT, "docs")
        shutil.copytree(docs_src, docs_dst, dirs_exist_ok=True)

    print(f"Deployed {deployed} rKoon chrome modules & assets to {chrome_dir}")


def get_normal_user_js() -> str:
    return """// rKoon Browser — Normal Vault Profile Prefs (Clean New-User Friendly, Tor+VPN On-Demand)
user_pref("extensions.autoDisableScopes", 0);
user_pref("extensions.enabledScopes", 15);
user_pref("xpinstall.signatures.required", false);

// Vault & On-Demand Browser-Internal Tor + VPN (Default OFF in Normal; Auto-ON on .onion/-tor or toggle)
user_pref("extensions.rkoon.vaultMode", "normal");
user_pref("extensions.rkoon.tor.enabledByDefault", false);
user_pref("extensions.rkoon.tor.autoVpn", true);
user_pref("extensions.rkoon.tor.failClosed", true);
user_pref("extensions.rkoon.tor.bypassLan", true);
user_pref("extensions.rkoon.tor.port", 9050);

// Stylesheets, Transparency & GPU Rendering
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
user_pref("widget.windows.mica", true);
user_pref("widget.windows.mica.toplevel-backdrop", 2);
user_pref("browser.tabs.allow_transparent_browser", true);
user_pref("layout.css.backdrop-filter.enabled", true);
user_pref("svg.context-properties.content.enabled", true);
user_pref("gfx.webrender.all", true);
user_pref("layers.gpu-process.enabled", true);
user_pref("general.smoothScroll", true);
user_pref("general.smoothScroll.msdPhysics.enabled", true);

// Pure Dark Theme Base
user_pref("extensions.activeThemeID", "firefox-compact-dark@mozilla.org");
user_pref("lightweightThemes.selectedThemeID", "firefox-compact-dark@mozilla.org");
user_pref("ui.systemUsesDarkTheme", 1);
user_pref("browser.theme.content-theme", 0);
user_pref("browser.theme.toolbar-theme", 0);

// Sidebar Revamp enabled for R3 Labs (launcher rail hidden via CSS, SmartWindow disabled)
user_pref("sidebar.revamp", true);
user_pref("sidebar.visibility", "hide-sidebar");
user_pref("browser.smartwindow.enabled", false);
user_pref("browser.ipProtection.enabled", false);
user_pref("browser.ml.chat.enabled", false);
user_pref("browser.tabs.firefox-view", false);

// R3 — 5 Integrated Labs Experimental Features
user_pref("browser.urlbar.keepPanelOpenDuringImeComposition", true);
user_pref("browser.widgets.generated.enabled", true);
user_pref("extensions.widgets.generated.enabled", true);
user_pref("browser.newtabpage.activity-stream.widgets.generated.enabled", true);
user_pref("browser.tabs.notes.enabled", true);
user_pref("browser.tabs.contextmenu.altstructure.enabled", true);
user_pref("browser.resourceMonitor.enabled", true);

// Lightweight Memory, Privacy Hardening & Disable Auto-Updater
user_pref("app.update.enabled", false);
user_pref("app.update.auto", false);
user_pref("app.update.background.enabled", false);
user_pref("browser.tabs.unloadOnLowMemory", true);
user_pref("privacy.trackingprotection.enabled", true);
user_pref("privacy.trackingprotection.socialtracking.enabled", true);
user_pref("privacy.trackingprotection.cryptomining.enabled", true);
user_pref("privacy.trackingprotection.fingerprinting.enabled", true);
user_pref("network.cookie.cookieBehavior", 5);
user_pref("privacy.globalprivacycontrol.enabled", true);
user_pref("dom.security.https_first", true);
user_pref("beacon.enabled", false);
user_pref("browser.sessionhistory.max_total_viewers", 4);
user_pref("network.prefetch-next", false);
user_pref("toolkit.telemetry.enabled", false);
user_pref("toolkit.telemetry.unified", false);
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("app.normandy.enabled", false);

// Clean New Tab
user_pref("browser.newtabpage.activity-stream.showSponsored", false);
user_pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
user_pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
user_pref("browser.newtabpage.activity-stream.feeds.system.topstories", false);
user_pref("browser.newtabpage.activity-stream.feeds.snippets", false);
user_pref("browser.newtabpage.activity-stream.widgets.system.enabled", false);
user_pref("browser.newtabpage.activity-stream.widgets.lists.enabled", false);
user_pref("browser.newtabpage.activity-stream.widgets.focusTimer.enabled", false);
user_pref("browser.newtabpage.activity-stream.showSearch", true);
user_pref("browser.newtabpage.activity-stream.feeds.topsites", false);
user_pref("browser.newtabpage.activity-stream.topSitesRows", 1);

// UX Polish
user_pref("toolkit.startup.max_resumed_crashes", -1);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.toolbars.bookmarks.visibility", "newtab");
user_pref("browser.startup.page", 3);
user_pref("browser.tabs.hoverPreview.enabled", true);
user_pref("browser.tabs.hoverPreview.showThumbnails", true);
user_pref("browser.tabs.groups.enabled", true);
user_pref("browser.download.useDownloadDir", true);
"""


def build_normal_template():
    if os.path.exists(NORMAL_TEMPLATE_DIR):
        shutil.rmtree(NORMAL_TEMPLATE_DIR, ignore_errors=True)
    os.makedirs(NORMAL_TEMPLATE_DIR, exist_ok=True)
    deploy_chrome_bundle(NORMAL_TEMPLATE_DIR, is_burner=False)
    with open(os.path.join(NORMAL_TEMPLATE_DIR, "user.js"), "w", encoding="utf-8") as f:
        f.write(get_normal_user_js())
    print(f"Built clean credential-free Normal template at {NORMAL_TEMPLATE_DIR}")


def seed_normal_vault():
    os.makedirs(VAULTS_DIR, exist_ok=True)
    if not os.path.exists(NORMAL_DIR):
        if SRC_PROFILE and os.path.isdir(SRC_PROFILE):
            print(f"Seeding Normal Vault from RKOON_SEED_PROFILE -> {NORMAL_DIR} ...")
            shutil.copytree(
                SRC_PROFILE,
                NORMAL_DIR,
                ignore=shutil.ignore_patterns(
                    "parent.lock", "lock", "startupCache", "cache2",
                    "gx-dock.*", "rkoon.log", "crashes", "saved-telemetry-pings",
                ),
            )
            print("Normal Vault seeded from RKOON_SEED_PROFILE.")
        else:
            os.makedirs(NORMAL_DIR, exist_ok=True)
            print(f"Created clean credential-free Normal Vault at {NORMAL_DIR}")
    else:
        print(f"Normal Vault already exists at {NORMAL_DIR} (updating modules, assets & prefs)")

    enc_path = os.path.join(NORMAL_DIR, "vault.rkenc")
    if not os.path.exists(enc_path):
        vault_crypto.write_vault_json(NORMAL_DIR, {"_version": 1, "vaultMode": "normal"})
    else:
        vault_crypto.load_or_create_dpapi_key(os.path.join(NORMAL_DIR, "vault.key.dpapi"))

    deploy_chrome_bundle(NORMAL_DIR, is_burner=False)

    ej_path = os.path.join(NORMAL_DIR, "extensions.json")
    if os.path.exists(ej_path):
        with open(ej_path, encoding="utf-8") as f:
            ej = json.load(f)
        for addon in ej.get("addons", []):
            if addon.get("id") == "nova-ash@mozilla.org":
                addon["active"] = False
                addon["userDisabled"] = True
            elif addon.get("id") == "firefox-compact-dark@mozilla.org":
                addon["active"] = True
                addon["userDisabled"] = False
                addon["appDisabled"] = False
        with open(ej_path, "w", encoding="utf-8") as f:
            json.dump(ej, f, ensure_ascii=False)

    with open(os.path.join(NORMAL_DIR, "user.js"), "w", encoding="utf-8") as f:
        f.write(get_normal_user_js())

    sc = os.path.join(NORMAL_DIR, "startupCache")
    if os.path.exists(sc):
        shutil.rmtree(sc, ignore_errors=True)

    pp = os.path.join(NORMAL_DIR, "prefs.js")
    if os.path.exists(pp):
        strip = (
            'user_pref("extensions.rkoon.tor.enabledByDefault"',
            'user_pref("extensions.activeThemeID"',
            'user_pref("lightweightThemes.selectedThemeID"',
            'user_pref("sidebar.revamp"',
            'user_pref("sidebar.visibility"',
            'user_pref("browser.smartwindow.enabled"',
            'user_pref("browser.ipProtection.enabled"',
            'user_pref("browser.ml.chat.enabled"',
            'user_pref("browser.tabs.firefox-view"',
            'user_pref("browser.newtabpage.activity-stream.showSponsored',
            'user_pref("browser.newtabpage.activity-stream.widgets.',
            'user_pref("browser.newtabpage.activity-stream.feeds.topsites"',
            'user_pref("browser.newtabpage.activity-stream.topSitesRows"',
            'user_pref("browser.shell.checkDefaultBrowser"',
            'user_pref("toolkit.startup.recent_crashes"',
            'user_pref("browser.startup.couldRestoreSession.count"',
        )
        with open(pp, encoding="utf-8", errors="replace") as f:
            lines = [l for l in f if not l.startswith(strip)]
        with open(pp, "w", encoding="utf-8") as f:
            f.writelines(lines)
    print("Configured Normal Vault user.js & prefs.js (Tor+VPN OFF by default)")


def build_burner_template():
    if os.path.exists(BURNER_TEMPLATE_DIR):
        shutil.rmtree(BURNER_TEMPLATE_DIR, ignore_errors=True)
    os.makedirs(BURNER_TEMPLATE_DIR, exist_ok=True)

    deploy_chrome_bundle(BURNER_TEMPLATE_DIR, is_burner=True)

    burner_user_js = """// DarKoon Browser — Clean Ephemeral Burner Template (en-US, Zero Account/Sync/History)
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
user_pref("widget.windows.mica", true);
user_pref("widget.windows.mica.toplevel-backdrop", 2);
user_pref("browser.tabs.allow_transparent_browser", true);
user_pref("layout.css.backdrop-filter.enabled", true);
user_pref("svg.context-properties.content.enabled", true);
user_pref("gfx.webrender.all", true);
user_pref("layers.gpu-process.enabled", true);

// Vault Identity & Language (Forced English en-US)
user_pref("extensions.rkoon.vaultMode", "burner");
user_pref("extensions.rkoon.securityLevel", "ghost");
user_pref("extensions.rkoon.downloads.blockAll", true);
user_pref("intl.locale.requested", "en-US");
user_pref("intl.accept_languages", "en-US, en");
user_pref("javascript.use_us_english_locale", true);

// Zero Account, Zero Sync, Ephemeral Private Mode
user_pref("identity.fxaccounts.enabled", false);
user_pref("services.sync.enabled", false);
user_pref("browser.privatebrowsing.autostart", true);
user_pref("places.history.enabled", false);
user_pref("signon.rememberSignons", false);
user_pref("signon.autofillForms", false);
user_pref("browser.formfill.enable", false);
user_pref("browser.cache.disk.enable", false);
user_pref("browser.cache.memory.enable", true);
user_pref("browser.sessionstore.privacy_level", 2);
user_pref("browser.startup.page", 0);
user_pref("browser.startup.homepage", "about:privatebrowsing");

// Pure Dark Theme
user_pref("extensions.activeThemeID", "firefox-compact-dark@mozilla.org");
user_pref("lightweightThemes.selectedThemeID", "firefox-compact-dark@mozilla.org");
user_pref("ui.systemUsesDarkTheme", 1);
user_pref("browser.theme.content-theme", 0);
user_pref("browser.theme.toolbar-theme", 0);

// Sidebar Revamp enabled for R3 Labs (launcher rail hidden via CSS, SmartWindow disabled)
user_pref("sidebar.revamp", true);
user_pref("sidebar.visibility", "hide-sidebar");
user_pref("browser.smartwindow.enabled", false);
user_pref("browser.ipProtection.enabled", false);
user_pref("browser.ml.chat.enabled", false);
user_pref("browser.tabs.firefox-view", false);

// R3 — 5 Integrated Labs Experimental Features
user_pref("browser.urlbar.keepPanelOpenDuringImeComposition", true);
user_pref("browser.widgets.generated.enabled", true);
user_pref("extensions.widgets.generated.enabled", true);
user_pref("browser.newtabpage.activity-stream.widgets.generated.enabled", true);
user_pref("browser.tabs.notes.enabled", true);
user_pref("browser.tabs.contextmenu.altstructure.enabled", true);
user_pref("browser.resourceMonitor.enabled", true);

// Always-On Browser-Internal Tor + VPN (Burner Isolated Port 9052, Fail-Closed)
user_pref("extensions.rkoon.tor.enabledByDefault", true);
user_pref("extensions.rkoon.tor.autoVpn", true);
user_pref("extensions.rkoon.tor.failClosed", true);
user_pref("extensions.rkoon.tor.bypassLan", false);
user_pref("extensions.rkoon.tor.privateMode", true);
user_pref("extensions.rkoon.tor.port", 9052);
user_pref("network.proxy.socks_remote_dns", true);
user_pref("network.proxy.failover_direct", false);
user_pref("network.trr.mode", 5);
user_pref("network.dns.disableIPv6", true);
user_pref("network.dns.disablePrefetch", true);
user_pref("network.predictor.enabled", false);
user_pref("network.http.speculative-parallel-limit", 0);
user_pref("network.prefetch-next", false);

// Maximum Ghost Privacy Shield
user_pref("privacy.resistFingerprinting", true);
user_pref("privacy.resistFingerprinting.letterboxing", true);
user_pref("media.peerconnection.enabled", false);
user_pref("privacy.trackingprotection.enabled", true);
user_pref("privacy.trackingprotection.socialtracking.enabled", true);
user_pref("privacy.trackingprotection.cryptomining.enabled", true);
user_pref("privacy.trackingprotection.fingerprinting.enabled", true);
user_pref("network.cookie.cookieBehavior", 5);
user_pref("privacy.globalprivacycontrol.enabled", true);
user_pref("dom.security.https_only_mode", true);
user_pref("beacon.enabled", false);

// Debloat & Disable Auto-Updater
user_pref("app.update.enabled", false);
user_pref("app.update.auto", false);
user_pref("app.update.background.enabled", false);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("toolkit.telemetry.enabled", false);
user_pref("toolkit.telemetry.unified", false);
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("app.normandy.enabled", false);
user_pref("browser.newtabpage.activity-stream.showSponsored", false);
user_pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
user_pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
user_pref("browser.newtabpage.activity-stream.feeds.system.topstories", false);
user_pref("browser.newtabpage.activity-stream.feeds.snippets", false);
user_pref("browser.newtabpage.activity-stream.feeds.topsites", false);
"""
    with open(os.path.join(BURNER_TEMPLATE_DIR, "user.js"), "w", encoding="utf-8") as f:
        f.write(burner_user_js)
    print(f"Built clean DarKoon Burner template at {BURNER_TEMPLATE_DIR}")


def compile_native_launchers():
    if not os.path.exists(CSC_EXE):
        print("NOTE: csc.exe not found; skipping native launcher compilation")
        return False
    launcher_src_dir = os.path.join(REPO, "launcher")
    rk_ico = os.path.join(REPO, "assets", "rkoon.ico")
    dk_ico = os.path.join(REPO, "assets", "pbmode.ico")
    targets = [
        ("rKoonLauncher.cs", os.path.join(INSTALL_ROOT, "rKoonLauncher.exe"), rk_ico, ["System.Windows.Forms.dll"]),
        ("DarKoonLauncher.cs", os.path.join(INSTALL_ROOT, "DarKoonLauncher.exe"), dk_ico if os.path.exists(dk_ico) else rk_ico, ["System.Windows.Forms.dll"]),
    ]
    dist_launchers = os.path.join(REPO, "dist", "launchers")
    os.makedirs(dist_launchers, exist_ok=True)
    for cs_name, out_exe, ico, refs in targets:
        cs_path = os.path.join(launcher_src_dir, cs_name)
        if not os.path.exists(cs_path):
            continue
        cmd = [CSC_EXE, "/nologo", "/optimize+", "/target:winexe", f"/out:{out_exe}"]
        if os.path.exists(ico):
            cmd.append(f"/win32icon:{ico}")
        for r in refs:
            cmd.append(f"/r:{r}")
        cmd.append(cs_path)
        subprocess.run(cmd, check=True)
        shutil.copy2(out_exe, os.path.join(dist_launchers, os.path.basename(out_exe)))
        print(f"Compiled native launcher: {out_exe}")
    return True


def create_shortcuts():
    rk_launcher = os.path.join(INSTALL_ROOT, "rKoonLauncher.exe")
    dk_launcher = os.path.join(INSTALL_ROOT, "DarKoonLauncher.exe")
    rk_exe = os.path.join(APP_DIR, "rKoon.exe")
    rk_ico = os.path.join(APP_DIR, "browser", "chrome", "icons", "default", "main-window.ico")
    dk_ico = os.path.join(APP_DIR, "browser", "chrome", "icons", "default", "PrivateBrowsing.ico")

    if os.path.exists(rk_launcher):
        rk_target, rk_args, rk_wd = rk_launcher, "", INSTALL_ROOT
    else:
        rk_target, rk_args, rk_wd = rk_exe, f'--no-remote --profile "{NORMAL_DIR}"', APP_DIR

    if os.path.exists(dk_launcher):
        dk_target, dk_args, dk_wd = dk_launcher, "", INSTALL_ROOT
    else:
        py_exe = sys.executable
        if py_exe.lower().endswith("python.exe"):
            pw = py_exe[:-10] + "pythonw.exe"
            if os.path.exists(pw):
                py_exe = pw
        darkoon_launcher = os.path.join(SCRIPTS_INSTALL_DIR, "launch_darkoon.py")
        dk_target, dk_args, dk_wd = py_exe, f'"{darkoon_launcher}"', SCRIPTS_INSTALL_DIR

    desktop_dir = os.path.join(os.path.expanduser("~"), "Desktop")
    start_dir = os.path.join(os.environ["APPDATA"], "Microsoft", "Windows", "Start Menu", "Programs")

    rk_desktop = os.path.join(desktop_dir, "rKoon.lnk")
    rk_start = os.path.join(start_dir, "rKoon.lnk")
    dk_desktop = os.path.join(desktop_dir, "DarKoon.lnk")
    dk_start = os.path.join(start_dir, "DarKoon.lnk")

    ps = f"""
$ws = New-Object -ComObject WScript.Shell
foreach ($p in @("{rk_desktop}", "{rk_start}")) {{
    $s = $ws.CreateShortcut($p)
    $s.TargetPath = "{rk_target}"
    $s.Arguments = '{rk_args}'
    $s.WorkingDirectory = "{rk_wd}"
    $s.IconLocation = "{rk_ico},0"
    $s.Description = "rKoon Browser (Normal Vault)"
    $s.Save()
    Write-Output "Shortcut: $p"
}}
foreach ($p in @("{dk_desktop}", "{dk_start}")) {{
    $s = $ws.CreateShortcut($p)
    $s.TargetPath = "{dk_target}"
    $s.Arguments = '{dk_args}'
    $s.WorkingDirectory = "{dk_wd}"
    $s.IconLocation = "{dk_ico},0"
    $s.Description = "DarKoon Browser (Anonymous Burner Vault)"
    $s.Save()
    Write-Output "Shortcut: $p"
}}
"""
    subprocess.run(["pwsh", "-NoProfile", "-Command", ps], check=True)


def main():
    clone_runtime()
    patch_omni_pipeline()
    build_normal_template()
    seed_normal_vault()
    build_burner_template()
    compile_native_launchers()
    create_shortcuts()
    print("\nDONE! rKoon & DarKoon Browser built at:", INSTALL_ROOT)


if __name__ == "__main__":
    main()
