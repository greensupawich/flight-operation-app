// =====================================================================
//  fit-width.js — จอคอม (กว้างกว่า 900px): ตารางที่กว้างเกินกรอบ → ย่อให้พอดี ไม่ต้องเลื่อนซ้าย-ขวา
//   (ผู้ใช้ขอ 4 ธ.ค. 69 — เมาส์เลื่อนได้แค่ขึ้น-ลง) · มือถือเลื่อนซ้าย-ขวาแบบเดิม
//   แต่ละหน้าบีบคอลัมน์ด้วย CSS ก่อน · ตัวนี้เป็นตัวเก็บส่วนที่ยังเกิน · โหลดจาก ui.js ทุกหน้า
// =====================================================================
const SEL = ".tablewrap,.pmwrap,.srwrap,.dsh-wrap";   // ไม่รวม .qwrap — ตารางคิวบินเลื่อนซ้าย-ขวาแบบเดิม (ผู้ใช้ขอ)
const MIN = 0.6;                                   // ย่อกว่านี้อ่านไม่ออก → ยอมให้เลื่อน

function fit(w) {
  const t = w.querySelector("table");
  if (!t || !w.clientWidth) return;
  t.style.zoom = "";
  if (innerWidth <= 900) return;
  let z = 1;
  for (let i = 0; i < 4 && z > MIN && w.scrollWidth > w.clientWidth + 1; i++) {
    z = Math.max(MIN, Math.floor(z * (w.clientWidth / w.scrollWidth) * 200) / 200);
    t.style.zoom = z;
  }
}

const todo = new Set();
let raf = 0;
const queue = (w) => { todo.add(w); raf ||= requestAnimationFrame(() => { raf = 0; const l = [...todo]; todo.clear(); l.forEach(fit); }); };
const widths = new WeakMap();
const ro = new ResizeObserver((es) => es.forEach(({ target: w }) => {      // ดูเฉพาะความกว้าง (ย่อแล้วความสูงเปลี่ยน → ไม่วนซ้ำ)
  if (widths.get(w) === w.clientWidth) return;
  widths.set(w, w.clientWidth); queue(w);
}));
const watch = () => document.querySelectorAll(SEL).forEach((w) => ro.observe(w));
new MutationObserver((ms) => {
  let added = false;
  for (const m of ms) { const w = m.target.closest?.(SEL); if (w) queue(w); else added ||= m.addedNodes.length > 0; }
  if (added) watch();
}).observe(document.body, { childList: true, subtree: true });
watch();
document.fonts?.ready.then(() => document.querySelectorAll(SEL).forEach(queue));
addEventListener("resize", () => document.querySelectorAll(SEL).forEach(queue));
