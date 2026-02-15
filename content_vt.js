(() => {
  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function waitForAnySelector(selectors, timeoutMs = 15000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (el) return el;
      }
      await sleep(250);
    }
    return null;
  }

  async function fillAndSubmit(url) {
    // Иногда VT рендерит поле не сразу
    // Пробуем несколько вариантов селекторов (могут меняться)
    const inputSelectors = [
      'input[type="text"]',
      'input[placeholder*="URL" i]',
      'input[aria-label*="URL" i]',
      'vt-ui-search input',
      'input'
    ];

    const input = await waitForAnySelector(inputSelectors, 20000);
    if (!input) {
      console.warn("[VT] Input not found");
      return;
    }

    // Фокус + ввод
    input.focus();
    input.value = url;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));

    // Кнопка Search — тоже пытаемся “угадать” по тексту/типу
    const buttonSelectors = [
      'button[type="submit"]',
      'button[aria-label*="search" i]',
      'button:has(span)',
      'button'
    ];

    // Сначала попробуем найти кнопку именно по тексту "Search"
    let btn = null;
    const allButtons = Array.from(document.querySelectorAll("button"));
    btn = allButtons.find(b => (b.innerText || "").trim().toLowerCase() === "search") || null;

    if (!btn) {
      btn = await waitForAnySelector(buttonSelectors, 8000);
    }

    if (!btn) {
      // Фоллбек: Enter в поле
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", code: "Enter", bubbles: true }));
      return;
    }

    btn.click();
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== "VT_AUTOFILL_AND_SUBMIT") return;

    const url = String(msg.url || "").trim();
    if (!url) return;

    fillAndSubmit(url);
  });
})();
