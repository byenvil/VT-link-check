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

async function waitForAnalysisDone(apiKey, analysisId, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const analysis = await vtFetch(`/analyses/${encodeURIComponent(analysisId)}`, { apiKey });
    const status = analysis?.data?.attributes?.status;
    if (status === "completed") return analysis;
    await new Promise((r) => setTimeout(r, 900));
  }
  throw new Error("Таймаут ожидания анализа (VT долго отвечает или квота/очередь).");
}

async function getAnalysedItem(apiKey, analysisId) {
  return vtFetch(`/analyses/${encodeURIComponent(analysisId)}/item`, { apiKey });
}

// --------- Контекстное меню ---------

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
  if (!url) return;

  // Пытаемся отправить сообщение в текущую вкладку, чтобы там показался попап
  if (tab?.id) {
    try {
      await chrome.tabs.sendMessage(tab.id, {
        type: "VT_CHECK_URL_FROM_CONTEXT",
        url
      });
    } catch {
      // Если контент-скрипт не подхватился (например, chrome:// страницы), просто игнор
    }
  }
});

// --------- Обработка запросов от content script ---------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg?.type !== "VT_CHECK_URL_API") return;

    const apiKey = await getApiKey();
    if (!apiKey) {
      sendResponse({ ok: false, error: "NO_API_KEY" });
      return;
    }

    const url = String(msg.url || "").trim();
    if (!url) {
      sendResponse({ ok: false, error: "EMPTY_URL" });
      return;
    }

    const analysisId = await submitUrlForScan(apiKey, url);
    await waitForAnalysisDone(apiKey, analysisId);

    const item = await getAnalysedItem(apiKey, analysisId);

    const attrs = item?.data?.attributes || {};
    const stats = attrs.last_analysis_stats || null;
    const vtId = item?.data?.id || null;

    const guiUrl = vtId
      ? `https://www.virustotal.com/gui/url/${vtId}`
      : "https://www.virustotal.com/gui/home/url";

    sendResponse({
      ok: true,
      analysisId,
      stats,
      guiUrl
    });
  })().catch((err) => {
    sendResponse({ ok: false, error: String(err?.message || err) });
  });

  return true;
});
