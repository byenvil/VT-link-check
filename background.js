async function getApiKey() {
  const { vtApiKey } = await chrome.storage.sync.get(["vtApiKey"]);
  return (vtApiKey || "").trim();
}

async function vtFetch(path, { method = "GET", apiKey, body, headers } = {}) {
  const res = await fetch(`https://www.virustotal.com/api/v3${path}`, {
    method,
    headers: {
      accept: "application/json",
      "x-apikey": apiKey,
      ...(headers || {})
    },
    body
  });

  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }

  if (!res.ok) {
    const msg = json?.error?.message || json?.error?.code || res.statusText;
    throw new Error(`VT API error (${res.status}): ${msg}`);
  }
  return json;
}

async function submitUrlForScan(apiKey, url) {
  const body = new URLSearchParams({ url });
  const json = await vtFetch("/urls", {
    method: "POST",
    apiKey,
    body,
    headers: { "content-type": "application/x-www-form-urlencoded" }
  });

  const analysisId = json?.data?.id;
  if (!analysisId) throw new Error("Не получил analysis id от VirusTotal.");
  return analysisId;
}

async function waitForAnalysisDone(apiKey, analysisId, onTick, timeoutMs = 30000) {
  const started = Date.now();
  let tick = 0;

  while (Date.now() - started < timeoutMs) {
    const analysis = await vtFetch(`/analyses/${encodeURIComponent(analysisId)}`, { apiKey });
    const status = analysis?.data?.attributes?.status;

    tick++;
    if (typeof onTick === "function") onTick({ tick, status });

    if (status === "completed") return;
    await new Promise((r) => setTimeout(r, 900));
  }
  throw new Error("Таймаут ожидания анализа (VT долго отвечает или квота/очередь).");
}

async function getAnalysedItem(apiKey, analysisId) {
  return vtFetch(`/analyses/${encodeURIComponent(analysisId)}/item`, { apiKey });
}

async function sendUi(tabId, payload) {
  // content script может не быть доступен (chrome://, webstore, pdf viewer и т.п.)
  try {
    await chrome.tabs.sendMessage(tabId, { type: "VT_UI", ...payload });
  } catch {
    // молча игнорируем
  }
}

// --- Контекстное меню
const MENU_ID = "vt_check_link";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Проверить ссылку в VirusTotal",
    contexts: ["link"]
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;

  const url = String(info.linkUrl || "").trim();
  const tabId = tab?.id;

  if (!url || !tabId) return;

  await sendUi(tabId, {
    title: "VirusTotal",
    subtitle: "Запускаю проверку ссылки…",
    url,
    stage: "starting"
  });

  const apiKey = await getApiKey();
  if (!apiKey) {
    await sendUi(tabId, {
      title: "VirusTotal",
      subtitle: "Нет API key. Открой Options расширения и вставь ключ.",
      url,
      stage: "error"
    });
    return;
  }

  try {
    const analysisId = await submitUrlForScan(apiKey, url);

    await sendUi(tabId, {
      title: "VirusTotal",
      subtitle: "Ссылка отправлена. Жду результаты анализа…",
      url,
      stage: "polling"
    });

    await waitForAnalysisDone(apiKey, analysisId, async ({ tick }) => {
      if (tick % 3 === 0) {
        await sendUi(tabId, {
          title: "VirusTotal",
          subtitle: "Анализ ещё идёт…",
          url,
          stage: "polling"
        });
      }
    });

    const item = await getAnalysedItem(apiKey, analysisId);
    const stats = item?.data?.attributes?.last_analysis_stats || null;
    const vtId = item?.data?.id || null;

    const guiUrl = vtId
      ? `https://www.virustotal.com/gui/url/${vtId}`
      : "https://www.virustotal.com/gui/home/url";

    await sendUi(tabId, {
      title: "VirusTotal",
      subtitle: stats ? "Результат готов." : "Готово, но статистика не пришла (открой отчёт).",
      url,
      stage: "done",
      stats,
      guiUrl
    });
  } catch (err) {
    await sendUi(tabId, {
      title: "VirusTotal",
      subtitle: String(err?.message || err),
      url,
      stage: "error"
    });
  }
});
