// =====================================================================
//  combobox.js — ช่องพิมพ์ได้ + dropdown ที่ "ผูกกับรายการจริง" เท่านั้น
//  ต่างจาก <input list=datalist> ตรงที่บอกสถานะชัดว่าผูกสำเร็จหรือยัง
//  items = [{ id, label, hint, tag?: { text, style }, aliases?: [ชื่อเดิม] }]
// =====================================================================
import { esc } from "./esc.js";
// ตรงกับคำค้นไหม — ชื่อ · รหัส (บางส่วนก็ได้ เช่น 57) · คุณวุฒิ · ชื่อเดิม
const hit = (it, k) => !k
  || it.label.toLowerCase().includes(k)
  || String(it.hint || "").toLowerCase().includes(k)
  || String(it.tag?.text || "").toLowerCase() === k
  || (it.aliases || []).some((a) => a.toLowerCase().includes(k.replace(/\s+/g, "")));
const optHTML = (it) => `<div class="cb-opt" data-id="${it.id}">
           <b>${it.tag ? `<i class="cb-tag" style="${it.tag.style}">${esc(it.tag.text)}</i>` : ""}${esc(it.label)}</b>
           <span>${esc(it.hint || "")}</span></div>`;

export function attachCombo(root, items, { value = "", id = null, onChange, emptyHtml = "" } = {}) {
  const input = root.querySelector(".cb-input");
  const list  = root.querySelector(".cb-list");
  const badge = root.querySelector(".cb-badge");
  input.value = value;

  const squash = (t) => String(t || "").replace(/\s+/g, "").toLowerCase();
  const byLabel = new Map(), byHint = new Map(), byAlias = new Map();
  items.forEach((it) => {
    byLabel.set(squash(it.label), it);
    if (it.hint) byHint.set(squash(it.hint), it);
    (it.aliases || []).forEach((a) => byAlias.set(squash(a), it));
  });
  // พิมพ์ได้ทั้งชื่อ รหัส หรือชื่อเดิม (เช่นยศก่อนเลื่อน)
  const resolve = (t) => {
    const k = squash(t);
    return byLabel.get(k) || byHint.get(k) || byAlias.get(k) || null;
  };

  function mark(item) {
    const typed = !!input.value.trim();
    input.classList.toggle("linked", !!item);
    input.classList.toggle("unlinked", !item && typed);
    badge.textContent = item ? "✓" : (typed ? "!" : "");
    badge.title = item ? `ผูกแล้ว: ${item.hint || item.label}` : (typed ? "ยังไม่ได้เลือกจากรายการ" : "");
    onChange && onChange({ text: input.value, item });
  }

  function draw() {
    const k = input.value.trim().toLowerCase();
    const hits = items.filter((it) => hit(it, k)).slice(0, 60);
    list.innerHTML = hits.length
      ? hits.map(optHTML).join("")
      : `<div class="cb-empty">${emptyHtml || "ไม่พบในรายการ"}</div>`;
    list.hidden = false;
    list.querySelectorAll(".cb-opt").forEach((o) =>
      o.addEventListener("mousedown", (e) => {      // mousedown ทำงานก่อน blur
        e.preventDefault();
        const it = items.find((x) => String(x.id) === o.dataset.id);
        input.value = it.label; mark(it); list.hidden = true;
      }));
  }

  input.addEventListener("focus", draw);
  input.addEventListener("input", () => { mark(resolve(input.value)); draw(); });
  input.addEventListener("blur", () => setTimeout(() => { list.hidden = true; }, 120));
  input.addEventListener("keydown", (e) => {
    const opts = [...list.querySelectorAll(".cb-opt")];
    if (e.key === "Escape") { list.hidden = true; return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (list.hidden) draw();
      const cur = opts.findIndex((o) => o.classList.contains("on"));
      const nx = e.key === "ArrowDown" ? Math.min(cur + 1, opts.length - 1) : Math.max(cur - 1, 0);
      opts.forEach((o) => o.classList.remove("on"));
      if (opts[nx]) { opts[nx].classList.add("on"); opts[nx].scrollIntoView({ block: "nearest" }); }
    }
    if (e.key === "Enter" && !list.hidden) {
      const on = list.querySelector(".cb-opt.on") || opts[0];
      if (on) { e.preventDefault();
        const it = items.find((x) => String(x.id) === on.dataset.id);
        input.value = it.label; mark(it); list.hidden = true; }
    }
  });

  mark(id ? items.find((x) => String(x.id) === String(id)) : resolve(value));
  return { resolve };
}

export const comboHTML = (placeholder = "") =>
  `<div class="cb"><input class="cb-input" autocomplete="off" placeholder="${placeholder}">
     <span class="cb-badge"></span><div class="cb-list" hidden></div></div>`;

// ---------------------------------------------------------------------
//  attachSuggest — รายชื่อลอยใต้ช่อง input ธรรมดา (ช่องแคบ / อยู่ในตารางก็ไม่ถูกตัด)
//   • box = กล่องที่ครอบช่อง · sel = ตัวเลือกช่อง · getItems() = รายการแบบเดียวกับ attachCombo (Promise ได้)
//   • เลือกแล้วใส่ชื่อในช่อง + ยิง input/change ให้โค้ดเดิมของหน้าทำงานต่อ · id อยู่ที่ input.dataset.pickId
//   • strict = ต้องเป็นคนในรายการเท่านั้น · ไม่ strict = พิมพ์ชื่อนอกรายการได้
//   • พิมพ์รหัสค้างไว้แล้วออกจากช่อง: ตรงคนเดียว → ใส่ชื่อให้ · ไม่ตรง/หลายคน → คืนค่าเดิม (กันบันทึก "57" เป็นชื่อ)
// ---------------------------------------------------------------------
let pop = null, popFor = null;
const closePop = () => { if (pop) pop.hidden = true; popFor = null; };
function placePop() {
  if (!popFor) return;
  if (!popFor.isConnected) return closePop();
  const r = popFor.getBoundingClientRect(), w = Math.min(Math.max(r.width, 250), innerWidth - 16);
  const below = innerHeight - r.bottom - 12, up = below < 160 && r.top > below;
  Object.assign(pop.style, { width: w + "px", left: Math.max(8, Math.min(r.left, innerWidth - w - 8)) + "px",
    top: up ? "auto" : r.bottom + 4 + "px", bottom: up ? innerHeight - r.top + 4 + "px" : "auto",
    maxHeight: Math.max(90, Math.min(230, up ? r.top - 12 : below)) + "px" });
}
export function attachSuggest(box, sel, getItems, { strict = false } = {}) {
  if (!pop) {
    pop = document.createElement("div");
    pop.className = "cb-list cb-float"; pop.hidden = true;
    document.body.append(pop);
    addEventListener("scroll", placePop, true); addEventListener("resize", placePop);
  }
  const squash = (t) => String(t || "").replace(/\s+/g, "").toLowerCase();
  let items = [], prev = "", prevId = "", busy = false;
  const isOurs = (e) => !busy && e.target.matches?.(sel);
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));

  function draw(el) {
    const k = el.value === prev ? "" : el.value.trim().toLowerCase();       // ยังไม่ได้พิมพ์ → แสดงทุกคน
    const hits = items.filter((it) => hit(it, k)).slice(0, 60);
    if (!hits.length && !strict) return closePop();
    popFor = el;
    pop.innerHTML = hits.map(optHTML).join("") || `<div class="cb-empty">ไม่พบในทะเบียน</div>`;
    pop.onmousedown = (e) => {                                              // mousedown ทำงานก่อน blur
      e.preventDefault();
      const o = e.target.closest(".cb-opt");
      if (o) pick(el, items.find((x) => String(x.id) === o.dataset.id));
    };
    pop.hidden = false; pop.scrollTop = 0; placePop();
  }
  function set(el, it) {
    el.value = prev = it ? it.label : "";
    el.dataset.pickId = prevId = it ? String(it.id) : "";
  }
  function pick(el, it) {
    closePop(); set(el, it);
    busy = true; fire(el, "input"); fire(el, "change"); busy = false;
  }

  box.addEventListener("focusin", async (e) => {
    if (!isOurs(e)) return;
    const el = e.target;
    prev = el.value; prevId = el.dataset.pickId || "";
    items = (await getItems()) || [];
    if (document.activeElement === el) draw(el);
  });
  box.addEventListener("input", (e) => { if (isOurs(e)) draw(e.target); });
  box.addEventListener("focusout", (e) => { if (isOurs(e)) closePop(); });
  // capture: แปลงรหัส → ชื่อ ก่อนที่ตัวบันทึกของหน้าจะอ่านค่า
  box.addEventListener("change", (e) => {
    if (!isOurs(e)) return;
    const el = e.target, t = squash(el.value);
    if (el.value === prev) return e.stopPropagation();                      // เลือกจากรายการแล้ว = บันทึกไปแล้ว
    if (!t) return set(el, null);
    let it = items.find((x) => squash(x.label) === t || squash(x.hint) === t || (x.aliases || []).some((a) => squash(a) === t));
    const codeLike = /^[a-z-]*\d[a-z\d-]*$/.test(t);
    if (!it && (strict || codeLike)) {
      const hits = items.filter((x) => hit(x, el.value.trim().toLowerCase()));
      if (hits.length === 1) it = hits[0];
      else { el.value = prev; el.dataset.pickId = prevId; e.stopPropagation(); busy = true; fire(el, "input"); busy = false; return; }
    }
    if (!it) { prev = el.value; el.dataset.pickId = prevId = ""; return; }  // ชื่อนอกทะเบียน
    set(el, it);
    busy = true; fire(el, "input"); busy = false;
  }, true);
  box.addEventListener("keydown", (e) => {
    if (!isOurs(e) || pop.hidden) return;
    const opts = [...pop.querySelectorAll(".cb-opt")], cur = opts.findIndex((o) => o.classList.contains("on"));
    if (e.key === "Escape") { e.stopPropagation(); closePop(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const nx = opts[e.key === "ArrowDown" ? Math.min(cur + 1, opts.length - 1) : Math.max(cur - 1, 0)];
      opts[cur]?.classList.remove("on"); nx?.classList.add("on"); nx?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      const typed = e.target.value.trim() && e.target.value !== prev;       // ช่องว่าง/ยังไม่พิมพ์ → Enter ไม่เลือกคนแรกให้เอง
      const o = opts[cur] || (typed ? opts[0] : null);
      if (o) { e.preventDefault(); pick(e.target, items.find((x) => String(x.id) === o.dataset.id)); }
    }
  });
}
