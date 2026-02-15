(() => {
  const ROOT_ID = "__vt_toast_root__";

  function ensureRoot() {
    let root = document.getElementById(ROOT_ID);
    if (root) return root;

    root = document.createElement("div");
    root.id = ROOT_ID;
    Object.assign(root.style, {
      position: "fixed",
      right: "16px",
      bottom: "16px",
      zIndex: 2147483647,
      fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif"
    });

    document.documentElement.appendChild(root);
    return root;
  }

  function escapeHtml(s) {
    return String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function badge(text, tone) {
    const tones = {
      good: "background: rgba(16,185,129,0.15); color: rgb(6,95,70); border: 1px solid rgba(16,185,129,0.35);",
      warn: "background: rgba(245,158,11,0.15); color: rgb(146,64,14); border: 1px solid rgba(245,158,11,0.35);",
      bad:  "background: rgba(239,68,68,0.15); color: rgb(127,29,29); border: 1px solid rgba(239,68,68,0.35);",
      info: "background: rgba(59,130,246,0.15); color: rgb(30,64,175); border: 1px solid rgba(59,130,246,0.35);"
    }[tone || "info"];

    return `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:999px;font-size:12px;${tones}">${escapeHtml(text)}</span>`;
  }

  function verdictFromStats(stats) {
    const m = stats?.malicious ?? 0;
    const s = stats?.suspicious ?? 0;

    if (m > 0) return { text: "Обнаружены угрозы", tone: "bad" };
    if (s > 0) return { text: "Подозрительно", tone: "warn" };
    return { text: "Срабатываний нет", tone: "good" };
  }

  function renderToast(state) {
    const root = ensureRoot();

    // один тост за раз
    let card = root.querySelector("[data-vt-card]");
    if (!card) {
      card = document.createElement("div");
      card.dataset.vtCard = "1";
      Object.assign(card.style, {
        width: "360px",
        maxWidth: "calc(100vw - 32px)",
        background: "rgba(255,255,255,0.97)",
        color: "#0f172a",
        border: "1px solid rgba(15,23,42,0.12)",
        borderRadius: "16px",
        boxShadow: "0 14px 45px rgba(0,0,0,0.22)",
        padding: "12px 12px",
        backdropFilter: "blur(8px)"
      });
      root.appendChild(card);
    }

    const title = state.title || "VirusTotal";
    const subtitle = state.subtitle || "";
    const url = state.url || "";
    const stage = state.stage || "idle"; // starting | polling | done | error
    const stats = state.stats || null;
    const guiUrl = state.guiUrl || null;

    let topBadge = badge("Проверка…", "info");
    if (stage === "polling") topBadge = badge("Анализ…", "info");
    if (stage === "done" && stats) {
      const v = verdictFromStats(stats);
      topBadge = badge(v.text, v.tone);
    }
    if (stage === "done" && !stats) topBadge = badge("Готово", "info");
    if (stage === "error") topBadge = badge("Ошибка", "bad");

    const statsHtml = stats
      ? `<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;">
          ${badge(`malicious: ${stats.malicious ?? 0}`, (stats.malicious ?? 0) > 0 ? "bad" : "info")}
          ${badge(`suspicious: ${stats.suspicious ?? 0}`, (stats.suspicious ?? 0) > 0 ? "warn" : "info")}
          ${badge(`harmless: ${stats.harmless ?? 0}`, "good")}
          ${badge(`undetected: ${stats.undetected ?? 0}`, "info")}
        </div>`
      : "";

    const actions = `
      <div style="margin-top:12px;display:flex;gap:8px;justify-content:flex-end;">
        ${guiUrl ? `<a href="${escapeHtml(guiUrl)}" target="_blank" rel="noreferrer"
            style="text-decoration:none;padding:8px 10px;border-radius:12px;background:rgba(59,130,246,0.12);border:1px solid rgba(59,130,246,0.25);color:#1d4ed8;font-weight:600;font-size:13px;">
            Открыть отчёт
          </a>` : ""}
        <button id="__vt_close_btn__"
          style="padding:8px 10px;border-radius:12px;background:rgba(15,23,42,0.06);border:1px solid rgba(15,23,42,0.12);color:#0f172a;font-weight:600;font-size:13px;cursor:pointer;">
          Закрыть
        </button>
      </div>
    `;

    card.innerHTML = `
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
        <div style="min-width:0;">
          <div style="font-weight:800;font-size:14px;letter-spacing:0.2px;">${escapeHtml(title)}</div>
          <div style="margin-top:6px;">${topBadge}</div>
        </div>
        <div style="flex:0 0 auto;">${badge("VT", "info")}</div>
      </div>

      ${subtitle ? `<div style="margin-top:10px;color:rgba(15,23,42,0.8);font-size:13px;">${escapeHtml(subtitle)}</div>` : ""}

      ${url ? `<div style="margin-top:10px;padding:10px;border-radius:12px;background:rgba(15,23,42,0.04);border:1px solid rgba(15,23,42,0.08);font-size:12px;word-break:break-all;">
          ${escapeHtml(url)}
        </div>` : ""}

      ${statsHtml}
      ${actions}
    `;

    card.querySelector("#__vt_close_btn__")?.addEventListener("click", () => {
      card.remove();
    });
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== "VT_UI") return;

    renderToast({
      title: msg.title,
      subtitle: msg.subtitle,
      url: msg.url,
      stage: msg.stage,
      stats: msg.stats,
      guiUrl: msg.guiUrl
    });
  });
})();
