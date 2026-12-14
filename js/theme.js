// โหลดก่อน CSS เพื่อให้หน้าใหม่ใช้ธีมที่เลือกตั้งแต่เฟรมแรก
(() => {
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const key = "flight-operation.theme";
  const preferred = () => system.matches ? "dark" : "light";
  let timer;

  function apply(value, animate = false) {
    if (animate) {
      root.classList.add("theme-changing");
      clearTimeout(timer);
      timer = setTimeout(() => root.classList.remove("theme-changing"), 250);
    }
    // เมื่อตรงกับเบราว์เซอร์ ให้ CSS ติดตามการเปลี่ยนธีมของระบบต่อเอง
    if ((value === "dark" || value === "light") && value !== preferred()) {
      root.dataset.theme = value;
    } else {
      delete root.dataset.theme;
    }
    document.querySelectorAll("fo-theme").forEach(control => control.sync());
  }

  function restore() {
    try { apply(localStorage.getItem(key)); }
    catch { apply(root.dataset.theme); }
  }

  function choose(value) {
    apply(value, true);
    try {
      if (root.dataset.theme) localStorage.setItem(key, root.dataset.theme);
      else localStorage.removeItem(key);
    } catch { /* ยังสลับธีมในหน้านี้ได้เมื่อเบราว์เซอร์ไม่ให้ใช้ storage */ }
  }

  restore();
  // เครื่องเปลี่ยนธีมเอง (เช่น โหมดมืดอัตโนมัติตอนค่ำ) → คงธีมที่ผู้ใช้เลือกไว้ (ผู้ใช้ขอ 14 ธ.ค. 69)
  //  ค่าใน storage ไม่ถูกล้าง · ถ้าตรงกับเครื่องแล้ว apply จะปล่อยให้ CSS ตามเครื่องเอง
  system.addEventListener("change", restore);
  window.addEventListener("storage", e => {
    if (e.key === key || e.key === null) restore();
  });
  window.addEventListener("pageshow", e => { if (e.persisted) restore(); });

  customElements.define("fo-theme", class extends HTMLElement {
    connectedCallback() {
      if (!this.button) {
        this.innerHTML = `<button type="button" role="switch" aria-label="โหมดมืด">
          <svg aria-hidden="true" viewBox="0 0 24 24" class="sun">
            <circle cx="12" cy="12" r="4"/>
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>
          </svg>
          <svg aria-hidden="true" viewBox="0 0 24 24" class="moon">
            <path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/>
          </svg>
        </button>`;
        this.button = this.querySelector("button");
        this.button.onclick = () => choose(this.dark ? "light" : "dark");
      }
      this.sync();
    }

    sync() {
      this.dark = (root.dataset.theme || preferred()) === "dark";
      this.button.setAttribute("aria-checked", String(this.dark));
      this.button.title = this.dark ? "เปลี่ยนเป็นโหมดสว่าง" : "เปลี่ยนเป็นโหมดมืด";
    }
  });
})();
