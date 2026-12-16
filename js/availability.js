// =====================================================================
//  availability.js — นักบินที่ไม่ว่าง (หน้าวัน)
// =====================================================================
import { supabase } from "./supabase.js";
import { loadAliasMap } from "./missions.js";

// นักบินทุกคนในทะเบียน (ที่ใช้งานอยู่) — ไว้เลือกในช่องเพิ่มคนไม่ว่าง
export async function loadRoster() {
  const [{ data }, aliases] = await Promise.all([
    supabase.from("crew_members").select("id,code,full_name,position").eq("active", true).order("code"),
    loadAliasMap(),
  ]);
  return (data || []).map((c) => ({ ...c, aliases: aliases?.get(c.id) || [] }));
}

// ใครไม่ว่างวันนี้บ้าง — ที่ลงไว้ (crew_unavailable) + น.จัดบินที่เข้าเวรวันนี้ (ผู้ใช้ขอ 25 พ.ย. 69)
//  เวรจัดบิน: day_notes.log_date = วันภารกิจ = วันเข้าเวร + 1 → เข้าเวรวันนี้ = แถวของพรุ่งนี้ · จับคู่ชื่อกับทะเบียนแบบตัดช่องว่าง
//  แถวจากเวร: duty = true (ไม่มีใน crew_unavailable — ลบไม่ได้จากตรงนี้ แก้ที่ตารางเวร) · manual = มีที่ลงไว้เองด้วย
export const DUTY_OFF_NOTE = "น.จัดบิน";
export async function loadUnavailableOn(date) {
  const [y, m, d] = date.split("-").map(Number), t = new Date(y, m - 1, d + 1);
  const next = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  const [{ data, error }, { data: note, error: e2 }, { data: crew, error: e3 }] = await Promise.all([
    supabase.from("crew_unavailable").select("crew_member_id,note,crew_members(code,full_name,position)").eq("off_date", date),
    supabase.from("day_notes").select("duty_officer").eq("log_date", next).maybeSingle(),
    supabase.from("crew_members").select("id,code,full_name,position").eq("active", true),
  ]);
  const list = (data || []).map((o) => ({ ...o, manual: true }));
  const norm = (s) => String(s || "").replace(/\s+/g, "");
  const c = note?.duty_officer && (crew || []).find((x) => norm(x.full_name) === norm(note.duty_officer));
  if (c) {
    const o = list.find((x) => x.crew_member_id === c.id);
    if (o) { o.duty = true; o.note = [o.note, DUTY_OFF_NOTE].filter(Boolean).join(" · "); }
    else list.push({ crew_member_id: c.id, note: DUTY_OFF_NOTE, duty: true, manual: false,
                     crew_members: { code: c.code, full_name: c.full_name, position: c.position } });
  }
  list.error = error || e2 || e3 || null;        // ให้ผู้เรียกรู้ว่ารายชื่ออาจไม่ครบ (js/plan-check.js)
  return list.sort((a, b) => String(a.crew_members?.code).localeCompare(String(b.crew_members?.code)));
}

export async function setUnavailable(crewId, date, note) {
  const { error } = await supabase.from("crew_unavailable")
    .upsert({ crew_member_id: crewId, off_date: date, note: (note || "").trim() || null },
            { onConflict: "crew_member_id,off_date" });
  return error;
}

// ไม่ว่างหลายวันติดกัน (from..to รวมหัวท้าย) — ทุกสิทธิ์ที่ลงไม่ว่างได้ (admin/ผู้วางแผน/นักบิน/ลูกเรือ · migration_31)
export const MAX_OFF_DAYS = 62;
export function dateRange(from, to) {
  const out = [], [y, m, d] = from.split("-").map(Number), end = to || from;
  for (let t = new Date(y, m - 1, d); out.length <= MAX_OFF_DAYS; t.setDate(t.getDate() + 1)) {
    const s = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    if (s > end) break;
    out.push(s);
  }
  return out;
}
export async function setUnavailableRange(crewId, from, to, note) {
  const days = dateRange(from, to);
  const n = (note || "").trim() || null;
  const { error } = await supabase.from("crew_unavailable")
    .upsert(days.map((d) => ({ crew_member_id: crewId, off_date: d, note: n })), { onConflict: "crew_member_id,off_date" });
  return { error, days };
}

// ช่วงไม่ว่างที่ติดกัน (หมายเหตุเดียวกัน) ที่มีวันนี้อยู่ — ใช้ตอนลบ ให้ลบทั้งช่วงได้ทีเดียว
export async function findOffBlock(crewId, date) {
  const shift = (s, n) => { const [y, m, d] = s.split("-").map(Number), t = new Date(y, m - 1, d + n);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
  const { data } = await supabase.from("crew_unavailable").select("off_date,note")
    .eq("crew_member_id", crewId).gte("off_date", shift(date, -MAX_OFF_DAYS)).lte("off_date", shift(date, MAX_OFF_DAYS));
  const byDate = new Map((data || []).map((r) => [String(r.off_date).slice(0, 10), r.note || ""]));
  if (!byDate.has(date)) return [date];
  const note = byDate.get(date), days = [date];
  for (let s = shift(date, -1); byDate.has(s) && byDate.get(s) === note; s = shift(s, -1)) days.unshift(s);
  for (let s = shift(date, 1); byDate.has(s) && byDate.get(s) === note; s = shift(s, 1)) days.push(s);
  return days;
}
export async function clearUnavailableDays(crewId, days) {
  const { error } = await supabase.from("crew_unavailable").delete().eq("crew_member_id", crewId).in("off_date", days);
  return error;
}

export async function clearUnavailable(crewId, date) {
  const { error } = await supabase.from("crew_unavailable")
    .delete().eq("crew_member_id", crewId).eq("off_date", date);
  return error;
}
