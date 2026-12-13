// =====================================================================
//  theme.js — ธีมสว่าง/มืดแบบตั้งเอง (ผู้ใช้ขอ 13 ธ.ค. 69: admin เช็คสีใหม่ได้ทั้งสองธีม)
//  • ค่าเริ่มต้น = อัตโนมัติตามเครื่อง (prefers-color-scheme) · ตั้งได้ที่หน้าผู้ดูแลระบบ
//  • จำในเบราว์เซอร์เครื่องนั้น (localStorage "fo-theme" = light / dark) → ใช้ทุกหน้า ทุกแท็บ
//  • โหลดแบบ script ธรรมดาใน <head> (ไม่ใช่ module) ให้ตั้งธีมก่อนวาดหน้า → ไม่กระพริบ
//  CSS รองรับอยู่แล้ว: :root[data-theme="dark"] / :root:not([data-theme="light"])
// =====================================================================
(function () {
  var KEY = "fo-theme";
  function apply(v) {
    var root = document.documentElement;
    if (v === "light" || v === "dark") root.setAttribute("data-theme", v);
    else root.removeAttribute("data-theme");
  }
  function get() { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } }
  apply(get());
  // เปลี่ยนจากอีกแท็บ → แท็บนี้เปลี่ยนตาม
  addEventListener("storage", function (e) { if (e.key === KEY) { apply(e.newValue); dispatchEvent(new Event("fo-theme")); } });
  // ใช้จากหน้าอื่น: foTheme.get() / foTheme.set("light" | "dark" | "") · effective() = ธีมที่เห็นจริง
  window.foTheme = {
    get: get,
    set: function (v) {
      try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { /* ไม่จำ */ }
      apply(v); dispatchEvent(new Event("fo-theme"));
    },
    effective: function () {
      var v = get();
      return v || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    },
  };
})();
