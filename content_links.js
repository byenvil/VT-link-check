(() => {
  const BTN_ID = "__vt_hover_btn__";
  const POP_ID = "__vt_popover__";

  let currentHref = null;
  let currentAnchor = null;
  let inflight = false;

  function ensureBtn() {
    let btn = document.getElementById(BTN_ID);
    if (btn) return btn;

    btn = document.createElement("button");
    btn.id = BTN_ID;
    btn.textContent = "VT";
    Object.assign(btn.style, {
      position: "fixed",
      zIndex: 2147483647,
      display: "none",
      padding: "4px 6px",
      borderRadius: "8px",
      border: "1px solid rgba(255,255,255,0.25)",
      background: "rgba(20,20,30,0.85)",
      color: "#fff",
      fontSize: "12px",
      cursor: "pointer",
      backdropFilter: "blur(6px)",
      boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
      userSelect: "none",
      lineHeight: "1"
    });

    // Важно: чтобы "mouseout" со ссылки не прятал кнопку,
    // когда пользователь уводит курсор на саму кнопку.
    btn.addEventListener("mouseenter", () => {
      btn.dataset.vtHover = "1";
    });
    btn.addEventListener("mouseleave", () => {
      btn.dataset.vtHover = "";
    });

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!currentHref || inflight) return;

      startCheck(currentHref);
    });

    document.documentElement.appendChild(btn);
    return btn;
  }

  function ensurePopover() {
    let pop = document.getElementById(POP_ID);
    if (pop) return pop;

    pop = document.createElement("div");
    pop.id = POP_ID;
    Object.assign(pop.style, {
      position: "fixed",
      zIndex: 2147483647,
      display: "none",
      maxWidth: "360px",
      padding: "10px 12px",
      borderRadius: "12px",
      border: "1px solid rgba(0,0,0,0.10)",
      background: "rgba(255,255,255,0.96)",
      color: "#111",
      fontSize: "13px",
      lineHeight: "1.25",
      boxShadow: "0 8px 30px rgba(0,0,0,0.18)",
      userSelect: "text"
    });

    // Чтобы hover-переход на попап не закрывал всё
    pop.addEventListener("mouseenter", () => {
      pop.dataset.vtHover = "1";
    });
    pop.addEventListener("mouseleave", () => {
      pop.dataset.vtHover = "";
    });

    document.documentElement.appendChild(pop);
    return pop;
  }

  function escapeHtml(s) {
    return String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function findAnchor(el) {
    return el?.closest?.("a[href]") || null;
  }

  function isInsideVtUi(el) {
    if (!el) return false;
    return (
      el.id === BTN_ID ||
      el.id === POP_ID ||
      el.closest?.(`#${BTN_ID}`) ||
      el.closest?.(`#${POP_ID}`)
    );
  }

  function positionBtnNearAnchor(anchor) {
    const btn = ensureBtn();
    const r = anchor.getBoundingClientRect();

    const btnWidth = 42; // примерно
    const preferredX = r.right + 8;
    const fallbackX = r.left - 8 - btnWidth;

    const x =
      preferredX + btnWidth <= window.innerWidth
        ? preferredX
        : Math.max(8, fallbackX);

    const y = Math.max(
      8,
      Math.min(window.innerHeight - 30, r.top + r.height / 2 - 12)
    );

    btn.style.left = `${x}px`;
    btn.style.top = `${y}px`;
  }

  function positionPopoverNearBtn() {
    const pop = ensurePopover();
    const btn = document.getElementById(BTN_ID);
    if (!btn) return;

    const r = btn.getBoundingClientRect();
    const x = Math.max(8, Math.min(window.innerWidth - 380, r.left));
    const y = Math.max(8, Math.min(window.innerHeight - 140, r.bottom + 8));

    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;
  }

  function showBtn(anchor) {
    const btn = ensureBtn();
    currentAnchor = anchor;
    currentHref = anchor.href;

    positionBtnNearAnchor(anchor);
    btn.style.display = "block";
  }

  function hideBtn() {
    const btn = document.getElementById(BTN_ID);
    if (btn) btn.style.display = "none";
    currentHref = null;
    currentAnchor = null;
  }

  function showPopover(text, link) {
    const pop = ensurePopover();
    const linkHtml = link?.linkHref
      ? `<div style="margin-top:8px;">
           <a href="${escapeHtml(link.linkHref)}" target="_blank" rel="noreferrer"
              style="color:#0b57d0;text-decoration:none;">
              ${escapeHtml(link.linkText || "Открыть")}
           </a>
         </div>`
      : "";

    pop.innerHTML = `<div>${escapeHtml(text)}</div>${linkHtml}`;
    positionPopoverNearBtn();
    pop.style.display = "block";
  }

  function hidePopover() {
    const pop = document.getElementById(POP_ID);
    if (pop) pop.style.display = "none";
  }

  function startCheck(url) {
    inflight = true;
    showPopover("Проверяю в VirusTotal…");

    chrome.runtime.sendMessage(
      { type: "VT_CHECK_URL_API", url },
      (resp) => {
        inflight = false;

        if (!resp || !resp.ok) {
          if (resp?.error === "NO_API_KEY") {
            showPopover("Нет API key. Открой options расширения и вставь ключ.");
            return;
          }
          showPopover(`Ошибка: ${resp?.error || "неизвестно"}`);
          return;
        }

        const s = resp.stats;
        if (!s) {
          showPopover("Готово. Статистика не пришла.", {
            linkText: "Открыть в VT",
            linkHref: resp.guiUrl
          });
          return;
        }

        const lines = [
          `malicious: ${s.malicious ?? 0}`,
          `suspicious: ${s.suspicious ?? 0}`,
          `harmless: ${s.harmless ?? 0}`,
          `undetected: ${s.undetected ?? 0}`
        ];

        showPopover(lines.join(" • "), {
          linkText: "Открыть в VirusTotal",
          linkHref: resp.guiUrl
        });
      }
    );
  }

  // ---- Events ----

  document.addEventListener(
    "mouseover",
    (e) => {
      const a = findAnchor(e.target);
      if (!a) return;

      const href = a.href;
      if (!href || href.startsWith("javascript:") || href.startsWith("mailto:")) return;

      showBtn(a);
    },
    { passive: true }
  );

  document.addEventListener(
    "mouseout",
    (e) => {
      const toEl = e.relatedTarget;

      // Если курсор ушёл на кнопку/попап — не прячем
      if (isInsideVtUi(toEl)) return;

      // Доп. защита: если кнопка/попап под hover-флагом
      const btn = document.getElementById(BTN_ID);
      const pop = document.getElementById(POP_ID);
      if (btn?.dataset.vtHover === "1" || pop?.dataset.vtHover === "1") return;

      const a = findAnchor(e.target);
      if (!a) return;

      hideBtn();
      if (!inflight) hidePopover();
    },
    { passive: true }
  );

  window.addEventListener(
    "scroll",
    () => {
      const btn = document.getElementById(BTN_ID);
      if (btn && btn.style.display === "block" && currentAnchor) {
        positionBtnNearAnchor(currentAnchor);
        const pop = document.getElementById(POP_ID);
        if (pop && pop.style.display === "block") positionPopoverNearBtn();
      }
    },
    { passive: true }
  );

  window.addEventListener(
    "resize",
    () => {
      const btn = document.getElementById(BTN_ID);
      if (btn && btn.style.display === "block" && currentAnchor) {
        positionBtnNearAnchor(currentAnchor);
        const pop = document.getElementById(POP_ID);
        if (pop && pop.style.display === "block") positionPopoverNearBtn();
      }
    },
    { passive: true }
  );

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideBtn();
      hidePopover();
    }
  });

  // Клик вне UI — закрыть (если не идёт запрос)
  document.addEventListener(
    "click",
    (e) => {
      if (isInsideVtUi(e.target)) return;
      hideBtn();
      if (!inflight) hidePopover();
    },
    { capture: true }
  );

  // --- Получение команды из контекстного меню (background -> content) ---
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "VT_CHECK_URL_FROM_CONTEXT") {
      const url = String(msg.url || "").trim();
      if (!url) return;

      // Показать кнопку/попап не обязательно, но пусть попап появится
      // возле "последней" кнопки если она видима, иначе просто покажем попап в левом верхнем углу.
      ensureBtn();
      ensurePopover();

      const btn = document.getElementById(BTN_ID);
      if (btn) {
        // Если кнопка скрыта — покажем около 10,10 чтобы попап был виден
        if (btn.style.display === "none") {
          btn.style.left = "10px";
          btn.style.top = "10px";
          btn.style.display = "block";
        }
        positionPopoverNearBtn();
      }

      startCheck(url);
    }
  });
})();
