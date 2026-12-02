// =====================================================================
//  advance-view.js — ดูไฟล์ภารกิจล่วงหน้า (PDF) เป็นหน้ายาวเรียงบนลงล่าง + ไฮไลต์สีเหลือง
//   • อัตโนมัติ: คอลัมน์ 2 = ๖๐๓ · คอลัมน์ 3 หรือ 6 มี บ.ล.๑๖ (js/advance-grid.js)
//   • ผู้วางแผน: 🖍 ไฮไลต์ / 🧽 ยางลบ ทีละบรรทัด → ตาราง advance_marks (migration_67) ทุกคนเห็นเหมือนกัน
//  ใช้ในแท็บ "ภารกิจล่วงหน้า" หน้า dashboard.html: mountAdvance(กล่อง, { planner }) → { load(rec) }
// =====================================================================
import { supabase } from "./supabase.js";
import { analyzePage, isAutoRow, rowSig } from "./advance-grid.js";
import * as pdfjsLib from "../vendor/pdfjs-4.10.38/pdf.min.mjs";
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs-4.10.38/pdf.worker.min.mjs", import.meta.url).href;

export const ADVANCE_CSS = `
  .adv-bar{position:sticky;top:0;z-index:15;display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:8px 10px;margin:0 0 12px;
       background:color-mix(in srgb,var(--surface) 92%,transparent);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow)}
  .adv-seg{display:inline-flex;border:1px solid var(--line-strong);border-radius:10px;overflow:hidden}
  .adv-seg button{font:inherit;font-size:13.5px;padding:7px 12px;border:0;background:var(--surface);color:var(--ink);cursor:pointer}
  .adv-seg button + button{border-inline-start:1px solid var(--line-strong)}
  .adv-seg button[aria-pressed="true"]{background:var(--primary);color:#fff}
  .adv-legend{font-size:12.5px;color:var(--muted);display:flex;gap:12px;flex-wrap:wrap;align-items:center}
  .adv-legend i{display:inline-block;width:22px;height:12px;border-radius:3px;vertical-align:-1px;margin-inline-end:5px}
  .adv-sp{flex:1}
  .adv-zoom{display:inline-flex;align-items:center;gap:4px;font-size:12.5px;color:var(--muted)}
  .adv-zoom button{width:30px;height:30px;border-radius:8px;border:1px solid var(--line-strong);background:var(--surface);color:var(--ink);cursor:pointer;font-size:16px;line-height:1}
  .adv-zoom span{min-width:44px;text-align:center;font-family:"IBM Plex Mono",monospace}
  .adv-pages{overflow-x:auto;padding-bottom:30px}
  /* เต็มจอ (Fullscreen API) */
  .adv-root:fullscreen{overflow:auto;background:var(--bg,#f3f4f6);padding:10px 14px}
  .adv-root:fullscreen .adv-bar{top:0!important}
  .adv-root:-webkit-full-screen{overflow:auto;background:var(--bg,#f3f4f6);padding:10px 14px;width:100%;height:100%}
  /* สำรอง: เบราว์เซอร์ที่ไม่ให้เต็มจอจริง (iPhone ฯลฯ) → คลุมทั้งหน้าต่างแทน */
  .adv-root.adv-max{position:fixed;inset:0;z-index:1000;overflow:auto;background:var(--bg,#f3f4f6);padding:10px 14px}
  .adv-root.adv-max .adv-bar{top:0!important}
  body.adv-noscroll{overflow:hidden}
  .adv-pv{position:relative;margin:0 auto 14px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.15),0 8px 24px -12px rgba(0,0,0,.35)}
  .adv-pv canvas{display:block;width:100%;height:100%}
  .adv-pv .lay{position:absolute;inset:0}
  .adv-rb{position:absolute;border-radius:1px}
  .adv-rb.on{background:rgba(255,226,0,.5);mix-blend-mode:multiply}
  .adv-rb.on.man{background:rgba(255,200,0,.55)}
  .adv-tool-mark .adv-rb, .adv-tool-erase .adv-rb{cursor:pointer}
  .adv-tool-mark .adv-rb:hover{box-shadow:inset 0 0 0 2px #e0a800;background:rgba(255,226,0,.28)}
  .adv-tool-mark .adv-rb.on:hover{background:rgba(255,226,0,.5)}
  .adv-tool-erase .adv-rb.on:hover{box-shadow:inset 0 0 0 2px var(--crit);background:rgba(255,226,0,.22)}
  /* ชั้นข้อความ (pdf.js TextLayer) — โปร่งใส ทับภาพ ให้ลากเลือก/คัดลอกได้ · โหมดไฮไลต์/ยางลบ ให้คลิกทะลุไปที่แถบ */
  .adv-pv .textLayer{position:absolute;inset:0;overflow:clip;line-height:1;text-align:initial;text-size-adjust:none;-webkit-text-size-adjust:none;forced-color-adjust:none;transform-origin:0 0;z-index:2;user-select:text;-webkit-user-select:text}
  .adv-pv .textLayer :is(span,br){color:transparent;position:absolute;white-space:pre;cursor:text;transform-origin:0 0}
  .adv-pv .textLayer span.markedContent{top:0;height:0}
  .adv-pv .textLayer ::selection{background:rgba(0,90,255,.3)}
  .adv-pv .textLayer br::selection{background:transparent}
  .adv-pv .textLayer .endOfContent{display:block;position:absolute;inset:100% 0 0;z-index:0;cursor:default;user-select:none}
  .adv-pv .textLayer.selecting .endOfContent{top:0}
  .adv-tool-mark .textLayer, .adv-tool-erase .textLayer{pointer-events:none;user-select:none;-webkit-user-select:none}
  .adv-pno{position:absolute;z-index:3;right:8px;bottom:4px;font-size:11px;color:#999;font-family:"IBM Plex Mono",monospace}
  dialog.adv-dlg{width:min(480px,calc(100vw - 32px));border:1px solid var(--line);border-radius:12px;padding:16px;background:var(--surface);color:var(--ink);box-shadow:var(--shadow)}
  dialog.adv-dlg::backdrop{background:rgba(0,0,0,.35)}
  .adv-dlg h3{margin:0 0 10px;font-size:16px}
  .adv-dlg .fname{display:flex;gap:6px;align-items:center;margin:4px 0 12px}
  .adv-dlg .fname input{flex:1;min-width:0}
  .adv-dlg .fname .ext{color:var(--muted);font-family:"IBM Plex Mono",monospace;font-size:12.5px}
  .adv-dlg .ft{display:flex;gap:8px;justify-content:flex-end}
  .adv-msg{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:24px;text-align:center;color:var(--muted)}
`;

const MAX_PX = navigator.maxTouchPoints > 1 && /iPhone|iPad|Macintosh|Android/.test(navigator.userAgent) ? 16e6 : 28e6;
const store = { get(k){ try { return localStorage.getItem("adv:" + k); } catch { return null; } }, set(k, v){ try { localStorage.setItem("adv:" + k, v); } catch {} } };

export function mountAdvance(root, { planner = false } = {}) {
  if (!document.getElementById("advCss")) document.head.insertAdjacentHTML("beforeend", `<style id="advCss">${ADVANCE_CSS}</style>`);
  root.innerHTML = `
    <div class="adv-bar" hidden>
      <div class="adv-seg" data-tools hidden role="group" aria-label="เครื่องมือ">
        <button data-tool="" aria-pressed="true" title="เลื่อนดูอย่างเดียว">👆 ดู</button>
        <button data-tool="mark" aria-pressed="false" title="กดที่บรรทัดเพื่อไฮไลต์สีเหลือง">🖍 ไฮไลต์</button>
        <button data-tool="erase" aria-pressed="false" title="กดที่บรรทัดสีเหลืองเพื่อลบไฮไลต์">🧽 ยางลบ</button>
      </div>
      <div class="adv-legend">
        <span><i style="background:rgba(255,226,0,.6)"></i>อัตโนมัติ: ฝูง ๖๐๓ / บ.ล.๑๖ (ช่อง 2, 3, 6)</span>
        <span><i style="background:rgba(255,200,0,.7)"></i>ไฮไลต์เอง</span>
        <span data-count></span>
      </div>
      <span class="adv-sp"></span>
      <button class="btn sm" data-copy title="คัดลอกข้อความบรรทัดที่ไฮไลต์ (พร้อมหัววันที่) — วางใน LINE / Excel ได้ · หรือลากเลือกข้อความบนไฟล์แล้วคัดลอกเอง">📋 คัดลอกที่ไฮไลต์</button>
      <button class="btn sm" data-export title="ดาวน์โหลดไฟล์ PDF ที่มีแถบสีเหลืองตามที่เห็นบนจอ">⬇️ PDF แบบไฮไลต์</button>
      <div class="adv-zoom"><button data-z="-1" title="ย่อ">−</button><span data-zl>100%</span><button data-z="1" title="ขยาย">+</button></div>
      <button class="btn sm" data-fs hidden title="แสดงไฟล์เต็มจอ (กด Esc เพื่อออก)">⛶ เต็มจอ</button>
    </div>
    <div class="adv-pages"></div>`;
  const bar = root.querySelector(".adv-bar"), pagesEl = root.querySelector(".adv-pages"), tools = root.querySelector("[data-tools]");
  const msg = (t) => { pagesEl.innerHTML = `<div class="adv-msg">${t}</div>`; };
  const stick = () => { bar.style.top = ((document.querySelector(".topbar")?.offsetHeight || 0) + 6) + "px"; };   // ใต้แถบเมนู (สูง 1–2 บรรทัด)
  addEventListener("resize", stick);
  root.classList.add("adv-root");

  // ⛶ เต็มจอ — ใช้ Fullscreen API ถ้าได้ · ไม่ได้ (iPhone / ถูกบล็อก) → คลุมทั้งหน้าต่างแทน (.adv-max)
  const fsBtn = root.querySelector("[data-fs]");
  fsBtn.hidden = false;
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const setMax = (on) => { root.classList.toggle("adv-max", on); document.body.classList.toggle("adv-noscroll", on); onFs(); };
  fsBtn.addEventListener("click", async () => {
    if (root.classList.contains("adv-max")) return setMax(false);
    if (fsEl()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    const enabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled;
    try {
      if (!req || enabled === false) throw 0;
      await Promise.race([req.call(root), new Promise((_, no) => setTimeout(no, 700))]);   // บางที่ promise ค้าง ไม่ตอบ
      if (!fsEl()) throw 0;
    } catch { if (!fsEl()) setMax(true); }
  });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && root.classList.contains("adv-max")) setMax(false); });
  function onFs() { fsBtn.textContent = fsEl() === root || root.classList.contains("adv-max") ? "✕ ออกจากเต็มจอ" : "⛶ เต็มจอ"; }
  document.addEventListener("fullscreenchange", onFs);
  document.addEventListener("webkitfullscreenchange", onFs);

  // ย้ายหน้าต่างไปจออื่น / ซูมเบราว์เซอร์ (devicePixelRatio เปลี่ยน) → วาดใหม่ให้คมตามจอ
  const watchDpr = () => {
    const mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    mq.addEventListener("change", () => { watchDpr(); draw(); }, { once: true });
  };
  watchDpr();

  let pages = [], marks = new Map(), marksReady = false, zoom = +store.get("zoom") || 1, seq = 0, tool = "", loadSeq = 0;
  const lit = (r) => (marks.has(r.sig) ? marks.get(r.sig) : r.auto);

  let curRec = null;
  async function load(rec) {
    const my = ++loadSeq;
    curRec = rec;
    bar.hidden = true;
    if (!rec) { pages = []; msg("ยังไม่มีไฟล์ภารกิจล่วงหน้า"); return; }
    if (!/\.pdf$/i.test(rec.file_name || "") && rec.mime_type !== "application/pdf") { pages = []; msg("ไฟล์นี้ไม่ใช่ PDF — ดาวน์โหลดเพื่อเปิดดู"); return; }
    msg("กำลังเปิดไฟล์…");
    const { data: blob, error } = await supabase.storage.from("mission-files").download(rec.path);
    if (my !== loadSeq) return;
    if (error || !blob) { msg("เปิดไฟล์ไม่สำเร็จ: " + (error?.message || "ไม่พบไฟล์")); return; }
    let pdf;
    try { pdf = await pdfjsLib.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false }).promise; }
    catch (e) { msg("ไฟล์นี้ไม่ใช่ PDF ที่อ่านได้: " + e.message); return; }
    const list = [];
    let date = "";
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const g = await analyzePage(page, pdfjsLib.OPS).catch(() => ({ cols: [], rows: [] }));
      for (const r of g.rows) {
        if (r.isDate) { date = r.text; continue; }
        r.sig = rowSig(date, r.cells);
        r.auto = isAutoRow(r.cells);
      }
      list.push({ page, ...g });
    }
    const { data: mk, error: mErr } = await supabase.from("advance_marks").select("sig, marked");
    if (my !== loadSeq) return;
    marks = new Map(); marksReady = !mErr;
    (mk || []).forEach((m) => marks.set(m.sig, m.marked));
    pages = list;
    bar.hidden = false; stick();
    tools.hidden = !(planner && marksReady);
    await draw();
    if (pages.every((p) => !p.rows.length)) msgTop("ไม่พบตารางในไฟล์นี้ — แสดงไฟล์อย่างเดียว ไม่มีไฮไลต์");
  }
  const msgTop = (t) => pagesEl.insertAdjacentHTML("afterbegin", `<div class="adv-msg" style="margin-bottom:12px">${t}</div>`);

  async function draw() {
    const my = ++seq;
    root.querySelector("[data-zl]").textContent = Math.round(zoom * 100) + "%";
    if (!pages.length || !pagesEl.clientWidth) return;
    // เต็มความกว้างที่มี (ไม่จำกัด 1500px แล้ว) · ความละเอียด ≥ 2 เท่าของจอ (จอปกติก็วาด 2x → ตัวหนังสือคม ไม่แตกเมื่อขยาย)
    const W = pagesEl.clientWidth * zoom;
    const want = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
    const frag = [];
    for (const [i, p] of pages.entries()) {
      const base = p.page.getViewport({ scale: 1 });
      const vp = p.page.getViewport({ scale: W / base.width });
      const box = document.createElement("div");
      box.className = "adv-pv"; box.style.width = vp.width + "px"; box.style.height = vp.height + "px";
      box.style.setProperty("--scale-factor", vp.scale);
      // canvas ใหญ่เกินขีดจำกัด วาดไม่ออก → ลดความละเอียดหน้านั้นลงพอดี (iPhone/iPad ~16 ล้านพิกเซล · คอม 28 ล้าน)
      const dpr = Math.min(want, Math.sqrt(MAX_PX / (vp.width * vp.height)));
      const cv = document.createElement("canvas");
      cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr);
      const lay = document.createElement("div"); lay.className = "lay";
      p.rows.forEach((r, k) => {
        if (r.isDate) return;
        const [x1, y1, x2, y2] = vp.convertToViewportRectangle([p.cols[0], r.bottom, p.cols[p.cols.length - 1], r.top]);
        const d = document.createElement("div");
        d.className = "adv-rb"; d.dataset.p = i; d.dataset.k = k;
        Object.assign(d.style, { left: Math.min(x1, x2) + "px", top: Math.min(y1, y2) + "px", width: Math.abs(x2 - x1) + "px", height: Math.abs(y2 - y1) + "px" });
        paint(d, r);
        lay.append(d);
      });
      const tl = document.createElement("div"); tl.className = "textLayer";
      box.append(cv, lay, tl);
      box.insertAdjacentHTML("beforeend", `<span class="adv-pno">${i + 1}/${pages.length}</span>`);
      frag.push(box);
      p.page.render({ canvasContext: cv.getContext("2d"), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
      new pdfjsLib.TextLayer({ textContentSource: p.page.streamTextContent(), container: tl, viewport: vp }).render().catch(() => {});
    }
    if (my !== seq) return;
    pagesEl.replaceChildren(...frag);
    count();
  }
  function paint(d, r) {
    const on = lit(r);
    d.classList.toggle("on", on);
    d.classList.toggle("man", on && marks.get(r.sig) === true);
    d.title = on ? (marks.get(r.sig) === true ? "ไฮไลต์เอง" : "ไฮไลต์อัตโนมัติ") : "";
  }
  function count() {
    let a = 0, m = 0, e = 0;
    pages.forEach((p) => p.rows.forEach((r) => {
      if (r.isDate) return;
      if (marks.get(r.sig) === true) m++; else if (r.auto && marks.get(r.sig) === false) e++; else if (r.auto) a++;
    }));
    root.querySelector("[data-count]").textContent = `· ไฮไลต์ ${a + m} บรรทัด${m ? ` (เพิ่มเอง ${m})` : ""}${e ? ` · ลบออก ${e}` : ""}`;
  }

  // ขยาย / ย่อ · วาดใหม่เมื่อความกว้างเปลี่ยน (รวมตอนสลับแท็บกลับมา)
  root.querySelectorAll("[data-z]").forEach((b) => b.addEventListener("click", () => {
    zoom = Math.min(3, Math.max(.5, Math.round((zoom + .25 * +b.dataset.z) * 4) / 4));
    store.set("zoom", zoom); draw();
  }));
  let rt, lastW = 0;
  new ResizeObserver(() => {
    const w = pagesEl.clientWidth;
    if (!w || w === lastW) return;
    lastW = w; clearTimeout(rt); rt = setTimeout(draw, 150);
  }).observe(pagesEl);

  // เครื่องมือ (ผู้วางแผน): ไฮไลต์ / ยางลบ
  tools.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tool]"); if (!b) return;
    tool = b.dataset.tool;
    tools.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    root.classList.toggle("adv-tool-mark", tool === "mark");
    root.classList.toggle("adv-tool-erase", tool === "erase");
  });
  pagesEl.addEventListener("click", async (e) => {
    if (!tool || !planner || !marksReady) return;
    const d = e.target.closest(".adv-rb"); if (!d) return;
    const r = pages[+d.dataset.p]?.rows[+d.dataset.k]; if (!r) return;
    const on = lit(r);
    if ((tool === "mark" && on) || (tool === "erase" && !on)) return;
    const want = tool === "mark";
    const prev = marks.has(r.sig) ? marks.get(r.sig) : undefined;
    const back = want === r.auto;                 // กลับไปตรงกับกฎอัตโนมัติ = ลบรายการแก้เอง
    if (back) marks.delete(r.sig); else marks.set(r.sig, want);
    paint(d, r); count();
    const { error } = back
      ? await supabase.from("advance_marks").delete().eq("sig", r.sig)
      : await supabase.from("advance_marks").upsert({ sig: r.sig, marked: want, updated_at: new Date().toISOString() }, { onConflict: "sig" });
    if (error) {
      if (prev === undefined) marks.delete(r.sig); else marks.set(r.sig, prev);
      paint(d, r); count();
      alert("บันทึกไม่สำเร็จ: " + error.message);
    }
  });

  // ---------- คัดลอกบรรทัดที่ไฮไลต์ (หัววันที่ + ช่องคั่นด้วย tab → วางใน Excel แยกช่อง / LINE อ่านได้) ----------
  const copyBtn = root.querySelector("[data-copy]");
  const clean = (s) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/[  ]{2,}/g, " ");
  // ลากเลือกบนไฟล์แล้วคัดลอก: ตัดอักขระควบคุมที่ฟอนต์บางไฟล์ใส่มา
  pagesEl.addEventListener("copy", (e) => {
    const t = getSelection()?.toString();
    if (!t || !e.clipboardData) return;
    e.clipboardData.setData("text/plain", clean(t));
    e.preventDefault();
  });
  function litText() {
    const out = [];
    let date = "", shown = "";
    pages.forEach((p) => p.rows.forEach((r) => {
      if (r.isDate) { date = r.text; return; }
      if (!lit(r)) return;
      if (date && date !== shown) { if (out.length) out.push(""); out.push(clean(date)); shown = date; }
      out.push(r.cells.map((c) => clean(c).replace(/\t/g, " ")).join("\t").replace(/\t+$/, ""));
    }));
    return out.join("\n");
  }
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch { /* ด้านล่าง */ }
    const ta = Object.assign(document.createElement("textarea"), { value: t, readOnly: true });
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {}
    ta.remove(); return ok;
  }
  copyBtn.addEventListener("click", async () => {
    const t = litText();
    if (!t) { alert("ยังไม่มีบรรทัดที่ไฮไลต์"); return; }
    const label = copyBtn.textContent;
    copyBtn.textContent = (await copyText(t)) ? "✓ คัดลอกแล้ว" : "คัดลอกไม่สำเร็จ";
    setTimeout(() => { copyBtn.textContent = label; }, 1800);
  });

  // ---------- ดาวน์โหลด PDF แบบไฮไลต์ (ภาพแต่ละหน้า + แถบเหลือง ขนาดหน้าเท่าต้นฉบับ) ----------
  const expBtn = root.querySelector("[data-export]");
  const defPdfName = () => String(curRec?.file_name || "ภารกิจล่วงหน้า.pdf").replace(/\.pdf$/i, "") + " (ไฮไลต์)";
  const safeName = (v) => String(v ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/(\.pdf)+$/i, "").trim().slice(0, 150);
  const dlg = document.createElement("dialog");
  dlg.className = "adv-dlg";
  dlg.innerHTML = `<h3>⬇️ ดาวน์โหลด PDF แบบไฮไลต์</h3>
    <label for="advName" style="font-size:12.5px;color:var(--muted)">ชื่อไฟล์</label>
    <div class="fname"><input id="advName" autocomplete="off" spellcheck="false"><span class="ext">.pdf</span>
      <button type="button" class="btn sm ghost" data-reset title="กลับเป็นชื่อตั้งต้น">↺</button></div>
    <div class="ft"><button type="button" class="btn sm ghost" data-cancel>ยกเลิก</button><button type="button" class="btn sm primary" data-go>ดาวน์โหลด</button></div>`;
  document.body.append(dlg);
  const nameIn = dlg.querySelector("#advName");
  expBtn.addEventListener("click", () => {
    if (!pages.length || expBtn.disabled) return;
    nameIn.value = defPdfName();
    dlg.showModal(); nameIn.focus(); nameIn.select();
  });
  dlg.querySelector("[data-reset]").onclick = () => { nameIn.value = defPdfName(); nameIn.focus(); };
  dlg.querySelector("[data-cancel]").onclick = () => dlg.close();
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  const go = () => { const n = (safeName(nameIn.value) || safeName(defPdfName())) + ".pdf"; dlg.close(); exportPdf(n); };
  dlg.querySelector("[data-go]").onclick = go;
  nameIn.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } });

  async function exportPdf(name) {
    if (!pages.length || expBtn.disabled) return;
    const label = expBtn.textContent;
    expBtn.disabled = true;
    try {
      const out = [];
      for (const [i, p] of pages.entries()) {
        expBtn.textContent = `กำลังสร้าง ${i + 1}/${pages.length}…`;
        const base = p.page.getViewport({ scale: 1 });
        const scale = Math.min(3, 2600 / base.width);           // ~2600px กว้าง → พิมพ์/ซูมยังคม
        const vp = p.page.getViewport({ scale });
        const cv = document.createElement("canvas");
        cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
        const ctx = cv.getContext("2d");
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
        await p.page.render({ canvasContext: ctx, viewport: vp }).promise;
        ctx.globalCompositeOperation = "multiply";
        for (const r of p.rows) {
          if (r.isDate || !lit(r)) continue;
          const [x1, y1, x2, y2] = vp.convertToViewportRectangle([p.cols[0], r.bottom, p.cols[p.cols.length - 1], r.top]);
          ctx.fillStyle = marks.get(r.sig) === true ? "rgba(255,200,0,.55)" : "rgba(255,226,0,.5)";
          ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        }
        const jpg = await new Promise((res) => cv.toBlob(res, "image/jpeg", 0.88));
        out.push({ w: base.width, h: base.height, pw: cv.width, ph: cv.height, data: new Uint8Array(await jpg.arrayBuffer()) });
      }
      const url = URL.createObjectURL(imagesToPdf(out));
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      alert("สร้างไฟล์ไม่สำเร็จ: " + (e.message || e));
    } finally { expBtn.disabled = false; expBtn.textContent = label; }
  }

  return { load };
}

// PDF อย่างง่าย: 1 รูป JPEG ต่อหน้า (ขนาดหน้า w×h pt) — ไม่ต้องใช้ไลบรารีเพิ่ม
export function imagesToPdf(imgs) {
  const enc = new TextEncoder(), chunks = [], offs = [];
  let len = 0;
  const put = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; chunks.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; put(`${n} 0 obj\n`); body(); put("\nendobj\n"); };
  const n = imgs.length, pageId = (i) => 3 + i * 3;
  put("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  obj(1, () => put("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => put(`<< /Type /Pages /Count ${n} /Kids [${imgs.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] >>`));
  imgs.forEach((im, i) => {
    const p = pageId(i), c = p + 1, x = p + 2, W = +im.w.toFixed(2), H = +im.h.toFixed(2);
    obj(p, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${x} 0 R >> >> /Contents ${c} 0 R >>`));
    const cs = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(c, () => put(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
    obj(x, () => { put(`<< /Type /XObject /Subtype /Image /Width ${im.pw} /Height ${im.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.data.length} >>\nstream\n`); put(im.data); put("\nendstream"); });
  });
  const total = 3 + n * 3, xref = len;
  put(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let k = 1; k < total; k++) put(String(offs[k]).padStart(10, "0") + " 00000 n \n");
  put(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}
