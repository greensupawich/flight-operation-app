// =====================================================================
//  status-requests.js — ฝ่าย FM ขอแก้หน้าสถานภาพเครื่อง (migration_73 · ผู้ใช้ขอ 14 ธ.ค. 69)
//   • FM: แก้สถานภาพ / หมายเหตุ / ข้อขัดข้อง / รายการเช็ค → ส่งคำขอ (ข้อมูลยังไม่เปลี่ยน · ส่วนที่แก้เป็นสีแดง)
//   • ผู้วางแผนขึ้นไป: คลิกส่วนสีแดง → เทียบค่าเดิม/ค่าที่ขอ → อนุมัติ (เขียนจริงที่ฐาน) / ปฏิเสธ
//  ใช้กล่องกลางจอชุดเดียวกับคำขอแก้ชื่อ (js/name-requests.js)
// =====================================================================
import { supabase } from "./supabase.js";
import { esc } from "./esc.js";
import { modal, who, when } from "./name-requests.js";
import { statusParts, AC_STATUS_COLORS } from "./status.js";

const COLS = "id,aircraft_id,mode,target_date,old_status,old_note,old_defects,old_checks," +
             "new_status,new_note,new_defects,new_checks,requested_at," +
             "requester:profiles!aircraft_status_requests_requested_by_fkey(full_name,rank,role)";

// คำขอที่ค้างทั้งหมด (มีไม่กี่รายการ) · ยังไม่รัน migration_73 / ไม่มีสิทธิ์อ่าน → []
export async function loadStatusRequests() {
  const { data, error } = await supabase.from("aircraft_status_requests").select(COLS)
    .eq("status", "pending").order("requested_at");
  if (error) { console.warn("aircraft_status_requests:", error.message); return []; }
  return data || [];
}

// คำขอนี้ตรงกับวันที่ที่ดูอยู่ไหม: current = ดูวันนี้ · past/future = วันที่เดียวกัน
export const reqMatchesView = (r, viewDate, isToday) => r.mode === "current" ? isToday : r.target_date === viewDate;

const normNote = (s) => String(s ?? "").trim();
const normChecks = (l) => (l || []).map((c) => ({ name: String(c.name || "").trim(), due_text: String(c.due_text || "").trim() || null })).filter((c) => c.name);
const sameList = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

// ส่วนไหนเปลี่ยน (ใช้ระบายสีแดงบนการ์ด)
export function changedParts(r) {
  return {
    status: r.new_status !== r.old_status || normNote(r.new_note) !== normNote(r.old_note),
    defects: !sameList(r.new_defects, r.old_defects),
    checks: !sameList(normChecks(r.new_checks), normChecks(r.old_checks)),
  };
}

// FM ส่งคำขอ · old = ค่าที่การ์ดแสดงอยู่ · new = ค่าในกล่องแก้ (status/note รูปแบบฐานข้อมูล · defects ข้อความ[] · checks [{name,due_text}])
export async function requestStatusChange({ aircraftId, mode, date, old, next }) {
  const { error } = await supabase.rpc("request_aircraft_status_change", {
    p_aircraft: aircraftId, p_mode: mode, p_date: mode === "current" ? null : date,
    p_status: next.status, p_note: next.note || null, p_defects: next.defects, p_checks: normChecks(next.checks),
    p_old_status: old.status, p_old_note: old.note || null, p_old_defects: old.defects, p_old_checks: normChecks(old.checks),
  });
  return error;
}
export async function cancelStatusRequest(id) {
  const { error } = await supabase.rpc("cancel_aircraft_status_request", { p_id: id });
  return error;
}

// ---------- กล่องเทียบค่าเดิม/ค่าที่ขอ (ผู้วางแผน) ----------
const TH_MON = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
const thDate = (s) => { const [y, m, d] = String(s).split("-").map(Number); return `${d} ${TH_MON[m - 1]} ${y + 543}`; };
export const modeLabel = (r) => r.mode === "current" ? "ข้อมูลปัจจุบัน" : r.mode === "past" ? `ย้อนหลัง ณ ${thDate(r.target_date)}` : `ล่วงหน้า ณ ${thDate(r.target_date)}`;

const pill = (status, note) => {
  const sp = statusParts(status, note), c = AC_STATUS_COLORS[status] || AC_STATUS_COLORS.FMC;
  return `<span class="srq-pill" style="background:${c.bg};color:${c.fg}">${esc(sp.st)}</span>${sp.note ? ` <span class="srq-note">${esc(sp.note)}</span>` : ""}`;
};
// รายการ: ข้อที่ไม่มีอีกฝั่ง → ขีดฆ่า (เดิม) / ตัวแดง (ใหม่)
const listHTML = (items, other, cls, fmt) => items.length
  ? `<ol class="srq-list">${items.map((x) => `<li class="${other.includes(fmt(x)) ? "" : cls}">${esc(fmt(x))}</li>`).join("")}</ol>`
  : `<div class="srq-none">— ไม่มี —</div>`;

// shown = { status, note, defects, checks } ที่การ์ดแสดงอยู่ตอนนี้ (ไว้เตือนว่ามีคนแก้หลังส่งคำขอ)
export function openStatusReview(r, { tail, shown, onSaved }) {
  const ch = changedParts(r);
  const chkFmt = (c) => `${c.name}  ${c.due_text || ""}`.trim();
  const oc = normChecks(r.old_checks), nc = normChecks(r.new_checks);
  const od = r.old_defects || [], nd = r.new_defects || [];
  const stale = shown && (shown.status !== r.old_status || normNote(shown.note) !== normNote(r.old_note)
    || !sameList(shown.defects, od) || !sameList(normChecks(shown.checks), oc));
  const sec = (title, oldH, newH) => `
    <div class="srq-sec"><div class="srq-h">${title}</div>
      <div class="srq-cols"><div><div class="srq-lb">เดิม</div>${oldH}</div><div><div class="srq-lb">ขอเปลี่ยนเป็น</div>${newH}</div></div></div>`;
  const dept = String(r.requester?.role || "").toUpperCase();
  const { box, run } = modal(`คำขอแก้สถานภาพ · ${tail}`, modeLabel(r), `
    <div class="nrq-grid">
      <span>ผู้ขอ</span><b>${esc(who(r))}${dept ? ` <span class="nrq-tag">ฝ่าย ${esc(dept)}</span>` : ""}</b>
      <span>เมื่อ</span><span>${esc(when(r.requested_at))}</span>
    </div>
    ${ch.status ? sec("สถานภาพ", pill(r.old_status, r.old_note), pill(r.new_status, r.new_note)) : ""}
    ${ch.defects ? sec("รายการข้อขัดข้อง", listHTML(od, nd, "srq-del", String), listHTML(nd, od, "srq-add", String)) : ""}
    ${ch.checks ? sec("รายการเช็คตามวงรอบ", listHTML(oc, nc.map(chkFmt), "srq-del", chkFmt), listHTML(nc, oc.map(chkFmt), "srq-add", chkFmt)) : ""}
    ${stale ? `<div class="ced-note warn">ข้อมูลของเครื่องนี้ถูกแก้หลังส่งคำขอ — อนุมัติแล้วจะใช้ค่าตามคำขอทั้งชุด</div>` : ""}`, `
    <button type="button" class="btn sm" data-no style="color:var(--crit)">ปฏิเสธ</button>
    <span class="ced-hint">Esc = ปิด</span>
    <button type="button" class="btn sm ghost" data-c>ปิด</button>
    <button type="button" class="btn sm primary" data-ok>อนุมัติ</button>`, { wide: true });
  const decide = (ok) => run(null, () => supabase.rpc("decide_aircraft_status_change", { p_id: r.id, p_approve: ok }), onSaved);
  box.querySelector("[data-ok]").addEventListener("click", () => decide(true));
  box.querySelector("[data-no]").addEventListener("click", () => decide(false));
}
