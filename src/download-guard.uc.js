// rKoon Browser — Download Security Guard (100% Burner Block + Normal High-Risk Confirmation, safe DOM only)
(function () {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const PREF_BLOCK_ALL = "extensions.rkoon.downloads.blockAll";
  const PREF_GUARD_RISK = "extensions.rkoon.downloads.guardHighRisk";
  const shared = Cu.getGlobalForObject(Services);

  const HIGH_RISK_EXTS = new Set([
    ".exe", ".msi", ".msix", ".bat", ".cmd", ".ps1", ".psm1", ".vbs", ".vbe",
    ".js", ".jse", ".wsf", ".wsh", ".scr", ".hta", ".lnk", ".iso", ".img",
    ".vhd", ".vhdx", ".dll", ".sys", ".reg", ".pif", ".cpl", ".jar", ".com",
    ".scf", ".url", ".sh", ".appimage", ".deb", ".rpm",
  ]);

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

  function clearNode(n) {
    while (n.firstChild) n.removeChild(n.firstChild);
  }

  function log(msg) {
    try { if (window.__rkoonLog) window.__rkoonLog(msg); } catch (_) {}
  }

  function isBurnerMode() {
    try {
      if (Services.prefs.getBoolPref(PREF_BLOCK_ALL, false)) return true;
      const v = window.rKoonVault;
      if (v && v.isBurner !== undefined) {
        if (typeof v.isBurner === "function" ? v.isBurner() : Boolean(v.isBurner)) return true;
      }
      if (Services.prefs.getStringPref("extensions.rkoon.vaultMode", "normal") === "burner") return true;
      return Services.prefs.getBoolPref("browser.privatebrowsing.autostart", false);
    } catch (_) {
      return false;
    }
  }

  function isHighRiskGuardEnabled() {
    try { return Services.prefs.getBoolPref(PREF_GUARD_RISK, true); } catch (_) { return true; }
  }

  function extractFileName(pathOrUrl) {
    const raw = String(pathOrUrl || "").split("?")[0].split("#")[0];
    const parts = raw.split(/[\\/]/);
    return decodeURIComponentSafe(parts[parts.length - 1] || "");
  }

  function decodeURIComponentSafe(s) {
    try { return decodeURIComponent(s); } catch (_) { return s; }
  }

  function detectRiskExtension(fileName, sourceUrl) {
    const names = [fileName, extractFileName(sourceUrl)];
    for (const nm of names) {
      const lower = String(nm || "").trim().toLowerCase();
      if (!lower) continue;
      const dot = lower.lastIndexOf(".");
      if (dot !== -1) {
        const ext = lower.slice(dot);
        if (HIGH_RISK_EXTS.has(ext)) return { risky: true, ext, fileName: nm };
      }
    }
    return { risky: false, ext: "", fileName };
  }

  function dispatchChanged() {
    try {
      const en = Services.wm.getEnumerator("navigator:browser");
      while (en.hasMoreElements()) {
        const w = en.getNext();
        try {
          w.dispatchEvent(new w.CustomEvent("rkoon-security-state-changed"));
          if (w.rKoonStatusStrip && typeof w.rKoonStatusStrip.refresh === "function") {
            w.rKoonStatusStrip.refresh();
          }
        } catch (_) {}
      }
    } catch (_) {}
  }

  function getEngine() {
    if (shared.__rkoonDownloadGuardEngine) return shared.__rkoonDownloadGuardEngine;

    const engine = {
      blockedCount: 0,
      quarantinedCount: 0,
      approvedOnce: new Set(),
      recentEvents: [],
      listRef: null,

      recordEvent(kind, fileName, sourceUrl, ext) {
        engine.recentEvents.unshift({
          kind,
          fileName: fileName || "arquivo",
          sourceUrl: sourceUrl || "",
          ext: ext || "",
          at: new Date().toISOString(),
        });
        if (engine.recentEvents.length > 25) engine.recentEvents.length = 25;
        dispatchChanged();
      },

      notifyWindows(kind, info) {
        try {
          const w = Services.wm.getMostRecentWindow("navigator:browser");
          if (w && typeof w.__rkoonShowDownloadGuardModal === "function") {
            w.__rkoonShowDownloadGuardModal(kind, info);
          }
        } catch (e) {
          log("WARN notifyWindows download-guard: " + e);
        }
      },

      async purgeDownload(list, download) {
        try { await download.cancel(); } catch (_) {}
        try { await download.removePartialData(); } catch (_) {}
        try { if (list) await list.remove(download); } catch (_) {}
        // Extra safety check on .part or target file if left behind
        try {
          if (download.target && download.target.partFilePath) {
            await IOUtils.remove(download.target.partFilePath, { ignoreAbsent: true });
          }
        } catch (_) {}
        try {
          if (download.target && download.target.path && !download.succeeded) {
            await IOUtils.remove(download.target.path, { ignoreAbsent: true });
          }
        } catch (_) {}
      },

      async handleDownloadAdded(list, download) {
        if (!download) return;
        const sourceUrl = download.source?.url || "";
        const targetPath = download.target?.path || "";
        const fileName = extractFileName(targetPath) || extractFileName(sourceUrl) || "download";
        const isPrivate = !!download.source?.isPrivate;
        const tokenKey = `${sourceUrl}|${targetPath}`;

        if (isBurnerMode() || isPrivate) {
          await engine.purgeDownload(list, download);
          engine.blockedCount += 1;
          engine.recordEvent("burner-blocked", fileName, sourceUrl, "");
          log(`DOWNLOAD BLOCKED (DarKoon Burner): ${fileName} <- ${sourceUrl.slice(0, 80)}`);
          engine.notifyWindows("burner-blocked", { fileName, sourceUrl });
          return;
        }

        if (!isHighRiskGuardEnabled()) return;

        if (engine.approvedOnce.has(tokenKey)) {
          engine.approvedOnce.delete(tokenKey);
          return;
        }

        const risk = detectRiskExtension(fileName, sourceUrl);
        if (!risk.risky) return;

        await engine.purgeDownload(list, download);
        engine.quarantinedCount += 1;
        engine.recordEvent("high-risk-intercepted", fileName, sourceUrl, risk.ext);
        log(`DOWNLOAD INTERCEPTED (${risk.ext}): ${fileName} <- ${sourceUrl.slice(0, 80)}`);
        engine.notifyWindows("confirm-risk", {
          fileName,
          sourceUrl,
          targetPath,
          ext: risk.ext,
          isPrivate,
        });
      },

      async retriggerApproved(info) {
        if (!info || !info.sourceUrl || !info.targetPath) return false;
        if (isBurnerMode()) return false;
        const tokenKey = `${info.sourceUrl}|${info.targetPath}`;
        engine.approvedOnce.add(tokenKey);
        try {
          const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
          const list = engine.listRef || (await Downloads.getList(Downloads.ALL));
          const dl = await Downloads.createDownload({
            source: { url: info.sourceUrl, isPrivate: !!info.isPrivate },
            target: { path: info.targetPath },
          });
          await list.add(dl);
          dl.start().catch((err) => log("WARN approved download start: " + err));
          engine.recordEvent("approved-by-user", info.fileName, info.sourceUrl, info.ext);
          log(`DOWNLOAD APPROVED BY USER: ${info.fileName}`);
          return true;
        } catch (e) {
          engine.approvedOnce.delete(tokenKey);
          log("ERROR retriggerApproved: " + e);
          return false;
        }
      },

      observe(subject, topic) {
        if (topic !== "http-on-examine-response") return;
        if (!isBurnerMode()) return;
        let channel;
        try { channel = subject.QueryInterface(Ci.nsIHttpChannel); } catch (_) { return; }
        const loadInfo = channel.loadInfo;
        if (!loadInfo) return;
        if (loadInfo.triggeringPrincipal && loadInfo.triggeringPrincipal.isSystemPrincipal) return;

        const extType = loadInfo.externalContentPolicyType;
        if (extType !== Ci.nsIContentPolicy.TYPE_DOCUMENT && extType !== Ci.nsIContentPolicy.TYPE_SUBDOCUMENT) {
          return;
        }

        let disp = "";
        let ctype = "";
        try { disp = (channel.getResponseHeader("Content-Disposition") || "").toLowerCase(); } catch (_) {}
        try { ctype = (channel.contentType || "").toLowerCase(); } catch (_) {}

        const isAttachment = disp.includes("attachment");
        const isBinaryForced =
          ctype === "application/x-msdownload" ||
          ctype === "application/x-msi" ||
          ctype === "application/vnd.microsoft.portable-executable" ||
          ctype === "application/x-executable" ||
          (ctype === "application/octet-stream" && isAttachment);

        if (!isAttachment && !isBinaryForced) return;

        let url = "";
        try { url = channel.URI.spec || ""; } catch (_) {}
        const fileName = extractFileName(url) || "attachment";

        try {
          channel.cancel(Cr.NS_ERROR_ABORT);
          engine.blockedCount += 1;
          engine.recordEvent("burner-http-blocked", fileName, url, "");
          log(`HTTP DOWNLOAD BLOCKED (DarKoon Burner): ${fileName}`);
          Services.tm.dispatchToMainThread(() => {
            engine.notifyWindows("burner-blocked", { fileName, sourceUrl: url });
          });
        } catch (_) {}
      },
    };

    try {
      const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
      Downloads.getList(Downloads.ALL).then((list) => {
        engine.listRef = list;
        list.addView({
          onDownloadAdded(download) {
            engine.handleDownloadAdded(list, download);
          },
          onDownloadChanged(download) {
            if (isBurnerMode() && !download.stopped && !download.canceled) {
              engine.handleDownloadAdded(list, download);
            }
          },
        });
        log("OK: Download Guard view attached to Downloads.ALL");
      }).catch((e) => log("ERROR Downloads.getList: " + e));
    } catch (e) {
      log("ERROR importing Downloads.sys.mjs: " + e);
    }

    try {
      Services.obs.addObserver(engine, "http-on-examine-response", false);
      log("OK: Download Guard http-on-examine-response observer registered");
    } catch (e) {
      log("ERROR registering Download Guard http observer: " + e);
    }

    shared.__rkoonDownloadGuardEngine = engine;
    return engine;
  }

  function initWindow() {
    const engine = getEngine();
    if (document.getElementById("rkoon-dl-guard-modal")) return;

    const modal = el("div", { id: "rkoon-dl-guard-modal", hidden: "true" });
    document.documentElement.appendChild(modal);

    let toastTimer = null;

    function hideModal() {
      modal.setAttribute("hidden", "true");
      clearNode(modal);
    }

    window.__rkoonShowDownloadGuardModal = (kind, info) => {
      clearNode(modal);
      if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }

      const card = el("div", { className: "rkdl-card" }, modal);
      if (kind === "burner-blocked") {
        el("div", { className: "rkdl-badge rkdl-badge-burner", text: "DarKoon Burner · Downloads Bloqueados" }, card);
        el("h3", { className: "rkdl-title", text: "Download bloqueado por isolamento" }, card);
        el("p", {
          className: "rkdl-desc",
          text: `O arquivo "${info.fileName || "download"}" foi bloqueado e descartado automaticamente. No Modo Anônimo/Burner nenhum arquivo pode ser baixado ao disco.`,
        }, card);
        const row = el("div", { className: "rkdl-actions" }, card);
        const okBtn = el("button", { className: "rkdl-btn rkdl-btn-primary", type: "button", text: "Entendido" }, row);
        okBtn.addEventListener("click", hideModal);
        modal.removeAttribute("hidden");
        toastTimer = setTimeout(hideModal, 6000);
        return;
      }

      // High-risk confirmation dialog in Normal Mode
      el("div", { className: "rkdl-badge rkdl-badge-risk", text: `Arquivo de Alto Risco (${info.ext || "executável"})` }, card);
      el("h3", { className: "rkdl-title", text: "Download interceptado e neutralizado" }, card);
      el("p", {
        className: "rkdl-desc",
        text: `O rKoon cancelou e removeu os dados parciais de "${info.fileName}". Executáveis e scripts podem comprometer o sistema.`,
      }, card);
      el("p", { className: "rkdl-src", text: info.sourceUrl || "" }, card);

      const row = el("div", { className: "rkdl-actions" }, card);
      const blockBtn = el("button", { className: "rkdl-btn rkdl-btn-primary", type: "button", text: "Manter Bloqueado" }, row);
      blockBtn.addEventListener("click", hideModal);

      const allowBtn = el("button", {
        className: "rkdl-btn rkdl-btn-danger",
        type: "button",
        text: "Baixar Mesmo Assim (Confirmo o Risco)",
      }, row);
      allowBtn.addEventListener("click", () => {
        hideModal();
        engine.retriggerApproved(info);
      });

      modal.removeAttribute("hidden");
    };

    window.rKoonDownloadGuard = {
      getState: () => ({
        burnerBlockAll: isBurnerMode(),
        guardHighRisk: isHighRiskGuardEnabled(),
        blockedCount: engine.blockedCount,
        quarantinedCount: engine.quarantinedCount,
        recentEvents: engine.recentEvents.slice(),
      }),
      setGuardHighRisk: (v) => {
        try { Services.prefs.setBoolPref(PREF_GUARD_RISK, !!v); } catch (_) {}
        dispatchChanged();
      },
      detectRiskExtension,
    };
  }

  initWindow();
})();
