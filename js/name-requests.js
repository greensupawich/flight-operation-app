// =====================================================================
//  name-requests.js — คำขอแก้ชื่อลูกเรือจากฝ่าย FM / RO / LM / AH (migration_72 · ผู้ใช้ขอ 14 ธ.ค. 69)
//   • ฝ่าย: คลิกชื่อในตำแหน่งตัวเองบนการ์ดหน้าหลัก → พิมพ์ชื่อใหม่ → ส่งคำขอ (ชื่อยังไม่เปลี่ยน · ช่องเป็นสีแดง)
//   • ผู้วางแผนขึ้นไป: คลิกช่องสีแดง → ดูว่าใครขอแก้ชื่อใครเป็นใคร → อนุมัติ (ชื่อเปลี่ยน) / ปฏิเสธ (ทิ้งคำขอ)
//  เขียนผ่าน RPC เท่านั้น: request_crew_name_change / decide_crew_name_change
//  คู่กับ data-dcrew / data-req ใน mission-sheet.js (crewRow) และ STBY ใน home.html
// =====================================================================
import { supabase } from "./supabase.js";
import { esc } from "./esc.js";

const COLS = "id,mission_id,mission_crew_id,position,old_name,new_name,requested_at," +
             "requester:profiles!crew_name_requests_requested_by_fkey(full_name,rank,role)";

// คำขอที่ค้าง (pending) ของภารกิจชุดนี้ · ยังไม่รัน migration_72 / ไม่มีสิทธิ์อ่าน → []
export async function loadNameRequests(missionIds) {
  if (!missionIds.length) return [];
  const { data, error } = await supabase.from("crew_name_requests").select(COLS)
    .eq("status", "pending").in("mission_id", missionIds).order("requested_at");
  if (error) { console.warn("crew_name_requests:", error.message); return []; }
  return data || [];
}

// วันที่มีคำขอค้าง (ผู้วางแผน: ป้ายเตือนบนหน้าหลัก) → [{ date, n }]
export async function loadPendingDates() {
  const { data, error } = await supabase.from("crew_name_requests")
    .select("id, missions!inner(mission_date)").eq("status", "pending");
  if (error) return [];
  const by = new Map();
  for (const r of data || []) by.set(r.missions.mission_date, (by.get(r.missions.mission_date) || 0) + 1);
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([date, n]) => ({ date, n }));
}

// ตัวจับคู่ชื่อบนการ์ด ↔ คำขอ: แถวเดิม (id) ก่อน · ไม่งั้นภารกิจ + ตำแหน่ง + ชื่อเดิม (ฟอร์มภารกิจใส่ลูกเรือใหม่ทั้งชุด → id เปลี่ยน)
export function requestIndex(reqs) {
  const byCrew = new Map(), byName = new Map();
  for (const r of reqs) {
    if (r.mission_crew_id) byCrew.set(r.mission_crew_id, r);
    byName.set(`${r.mission_id}|${r.position}|${r.old_name}`, r);
  }
  const of = (m, c) => {
    const r = byCrew.get(c.id);
    if (r && r.old_name === c.crew_name) return r;
    return byName.get(`${m.id}|${c.position}|${c.crew_name}`) || null;
  };
  return { of, byId: new Map(reqs.map((r) => [r.id, r])) };
}

export const who = (r) => [r.requester?.rank, r.requester?.full_name].filter(Boolean).join(" ") || "ผู้ใช้";
export const when = (t) => new Date(t).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// ---------- กล่องกลางจอ (ใช้คลาส .ced ชุดเดียวกับกล่องแก้ช่อง) ----------
export function modal(title, sub, bodyHTML, footHTML, { wide = false } = {}) {
  const bg = document.createElement("div");
  bg.className = "ced-bg nrq-bg";
  const box = document.createElement("div");
  box.className = "ced nrq" + (wide ? " wide" : "");
  box.setAttribute("role", "dialog");
  box.innerHTML = `
    <div class="ced-h"><b>${esc(title)}</b><span class="ced-k">${esc(sub || "")}</span></div>
    <div class="ced-b">${bodyHTML}</div>
    <div class="ced-err" hidden></div>
    <div class="ced-f">${footHTML}</div>`;
  document.body.append(bg, box);
  const close = () => { bg.remove(); box.remove(); removeEventListener("keydown", onKey, true); };
  const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); close(); } };
  addEventListener("keydown", onKey, true);
  bg.addEventListener("click", close);
  box.querySelector("[data-c]")?.addEventListener("click", close);
  const err = box.querySelector(".ced-err");
  // ปุ่ม → RPC · สำเร็จ = ปิด + โหลดใหม่ · ไม่สำเร็จ = แสดงข้อความในกล่อง
  const run = async (btn, fn, onDone) => {
    const btns = box.querySelectorAll("button");
    btns.forEach((b) => { b.disabled = true; });
    err.hidden = true;
    const { error } = await fn();
    btns.forEach((b) => { b.disabled = false; });
    if (error) { err.textContent = error.message; err.hidden = false; return; }
    close(); onDone?.();
  };
  return { box, close, run };
}

// ---------- ฝ่าย FM/RO/LM/AH: คลิกชื่อในตำแหน่งตัวเอง → ขอแก้ ----------
//  getMission(id) · getReq(m, c) → คำขอที่ค้างของชื่อนี้ (ถ้ามี)
export function wireDeptEdit(container, { dept, getMission, getReq, onSaved }) {
  container.addEventListener("click", (e) => {
    const cell = e.target.closest("[data-dcrew]");
    if (!cell || !container.contains(cell)) return;
    const card = cell.closest(".sheet, [data-mid]");
    const m = getMission(card?.dataset.id || card?.dataset.mid);
    const c = (m?.mission_crew || []).find((x) => x.id === cell.dataset.dcrew);
    if (!c) return;
    e.preventDefault();
    const r = getReq(m, c);
    const { box, run } = modal(`ขอแก้ชื่อ · ${dept}`, m.callsign || "", `
      <label class="ced-l">ชื่อปัจจุบัน</label>
      <div class="nrq-cur">${esc(c.crew_name)}</div>
      <label class="ced-l">ชื่อใหม่</label>
      <input data-in autocomplete="off" value="${esc(r ? r.new_name : c.crew_name)}">
      ${r ? `<div class="ced-note warn">รออนุมัติอยู่: ${esc(c.crew_name)} → ${esc(r.new_name)} (${esc(who(r))} · ${esc(when(r.requested_at))}) — ส่งใหม่จะแทนคำขอเดิม</div>` : ""}
      <div class="ced-note">ชื่อจะเปลี่ยนเมื่อผู้วางแผนอนุมัติ · ระหว่างรอ ช่องนี้เป็นสีแดง</div>`, `
      ${r ? `<button type="button" class="btn sm" data-x style="color:var(--crit)">ยกเลิกคำขอ</button>` : ""}
      <span class="ced-hint">Enter = ส่ง · Esc = ปิด</span>
      <button type="button" class="btn sm ghost" data-c>ปิด</button>
      <button type="button" class="btn sm primary" data-s>ส่งขออนุมัติ</button>`);
    const input = box.querySelector("[data-in]");
    const send = (name) => run(null, () => supabase.rpc("request_crew_name_change", { p_crew: c.id, p_new_name: name }), onSaved);
    box.querySelector("[data-s]").addEventListener("click", () => {
      const v = input.value.trim();
      if (!v) { input.focus(); return; }
      send(v);                                   // ชื่อเดิม = ยกเลิกคำขอที่ค้าง (ฝั่งฐานจัดการ)
    });
    box.querySelector("[data-x]")?.addEventListener("click", () => send(c.crew_name));
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); box.querySelector("[data-s]").click(); }
    });
    setTimeout(() => { input.focus(); input.select(); }, 0);
  });
}

// ---------- ผู้วางแผนขึ้นไป: คลิกช่องสีแดง → อนุมัติ / ปฏิเสธ ----------
//  ฟังแบบ capture → กันกล่องแก้ช่องปกติ (wireSheetEdit) เปิดซ้อน · คลิกหลังลากสลับชื่อ (defaultPrevented) ไม่เปิด
export function wireReview(container, { getMission, getReqById, onSaved }) {
  container.addEventListener("click", (e) => {
    if (e.defaultPrevented) return;
    const cell = e.target.closest("[data-req]");
    if (!cell || !container.contains(cell)) return;
    const r = getReqById(cell.dataset.req);
    if (!r) return;
    e.preventDefault(); e.stopPropagation();
    const m = getMission(r.mission_id);
    const cur = (m?.mission_crew || []).find((c) => c.id === r.mission_crew_id);
    const moved = cur && cur.crew_name !== r.old_name;
    const dept = String(r.requester?.role || "").toUpperCase();
    const { box, run } = modal(`คำขอแก้ชื่อ · ${r.position}`, m?.callsign || "", `
      <div class="nrq-grid">
        <span>ผู้ขอ</span><b>${esc(who(r))}${dept ? ` <span class="nrq-tag">ฝ่าย ${esc(dept)}</span>` : ""}</b>
        <span>เมื่อ</span><span>${esc(when(r.requested_at))}</span>
        <span>ชื่อเดิม</span><span class="nrq-old">${esc(r.old_name)}</span>
        <span>ชื่อใหม่</span><b class="nrq-new">${esc(r.new_name)}</b>
      </div>
      ${moved ? `<div class="ced-note warn">ชื่อในช่องตอนนี้คือ ${esc(cur.crew_name)} แล้ว</div>` : ""}`, `
      <button type="button" class="btn sm" data-no style="color:var(--crit)">ปฏิเสธ</button>
      <span class="ced-hint">Esc = ปิด</span>
      <button type="button" class="btn sm ghost" data-c>ปิด</button>
      <button type="button" class="btn sm primary" data-ok>อนุมัติ</button>`);
    const decide = (ok) => run(null, () => supabase.rpc("decide_crew_name_change", { p_id: r.id, p_approve: ok }), onSaved);
    box.querySelector("[data-ok]").addEventListener("click", () => decide(true));
    box.querySelector("[data-no]").addEventListener("click", () => decide(false));
  }, true);
}
