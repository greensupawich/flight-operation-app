// =====================================================================
//  queue.js — ข้อมูลหน้า "คิวบิน"
//  แถว = นักบินในทะเบียน · คอลัมน์ = วันที่ในเดือน
// =====================================================================
import { supabase } from "./supabase.js";

// ตำแหน่งที่นับเป็นเที่ยวบินของนักบิน (คิวบิน) · ผอ.เดินทาง ไม่นับ
export const PILOT_POSITIONS = ["AC", "IP", "P", "CP", "นบ.ราชฯ 1", "นบ.ราชฯ 2", "ตห.", "N"];

const pad = (n) => String(n).padStart(2, "0");
export const monthRange = (y, m /* 0-11 */) => ({
  first: `${y}-${pad(m + 1)}-01`,
  last:  `${y}-${pad(m + 1)}-${pad(new Date(y, m + 1, 0).getDate())}`,
  days:  new Date(y, m + 1, 0).getDate(),
});

// ---------- น.จัดบิน = ไม่ว่างในวันเข้าเวร (ผู้ใช้ขอ 25 พ.ย. 69) ----------
//  ตารางเวรจัดบิน (checklist.html) เก็บใน day_notes: log_date = วันภารกิจ = วันเข้าเวร + 1 (จัดล่วงหน้า 1 วัน)
//  → คนที่เข้าเวรวัน D ไม่ว่างวัน D หมายเหตุ "น.จัดบิน" · จับคู่ชื่อกับทะเบียนแบบตัดช่องว่าง · ไม่เขียนลง crew_unavailable
//  (แก้ชื่อในตารางเวร → หน้าคิวบินเปลี่ยนตามทันที · ลบออกจากเวร → หายเอง)
const DUTY_NOTE = "น.จัดบิน";
const shiftDate = (s, n) => { const [y, m, d] = s.split("-").map(Number); const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
const normName = (t) => String(t || "").replace(/\s+/g, "");
async function dutyOffBetween(first, last, crew) {
  const { data, error } = await supabase.from("day_notes").select("log_date,duty_officer")
    .gte("log_date", shiftDate(first, 1)).lte("log_date", shiftDate(last, 1));
  if (error) { console.warn("day_notes:", error.message); return []; }
  const byName = new Map((crew || []).map((c) => [normName(c.full_name), c.id]));
  return (data || []).flatMap((r) => {
    const id = byName.get(normName(r.duty_officer));
    return id ? [{ crew_member_id: id, off_date: shiftDate(r.log_date, -1), note: DUTY_NOTE, duty: true }] : [];
  });
}
// รวมไม่ว่าง (ที่บันทึกเอง + น.จัดบิน) — คน/วันเดียวกัน → หมายเหตุต่อกัน
function mergeOff(list) {
  const by = new Map();
  for (const u of list) {
    const k = `${u.crew_member_id}|${u.off_date}`, o = by.get(k);
    if (!o) { by.set(k, { ...u }); continue; }
    o.note = [o.note, u.note].filter(Boolean).join(" · ");
    o.duty = o.duty || u.duty;
  }
  return [...by.values()];
}

// ชื่อจุดในเส้นทาง → คีย์สำหรับค้นรหัส (ตัดวงเล็บเวลาและช่องว่างทั้งหมด)
export const airfieldKey = (name) => String(name || "").replace(/\([^)]*\)/g, "").replace(/\s+/g, "");

// จุดที่ 2 ของเส้นทาง "บน.6 - บน.41 - บน.6" → "บน.41"
export function secondPoint(route) {
  const pts = String(route || "").split(/[-–—>→]+/).map(airfieldKey).filter(Boolean);
  return pts[1] || pts[0] || "";
}

// ทะเบียนนักบิน + ช่องติ๊กนับคิว (ถ้ายังไม่ได้รัน migration_14 จะถือว่าติ๊กทุกคน)
async function loadCrewForQueue() {
  let r = await supabase.from("crew_members").select("id,code,full_name,position,in_queue").eq("active", true).order("code");
  if (r.error) r = await supabase.from("crew_members").select("id,code,full_name,position").eq("active", true).order("code");
  if (r.error) console.error(r.error);
  return r.data || [];
}

export async function setInQueue(crewId, value) {
  const { error } = await supabase.from("crew_members").update({ in_queue: value }).eq("id", crewId);
  return error;
}

// ข้อมูลย้อนหลัง (ไว้หา "บินจริงครั้งล่าสุด") และวันหยุดช่วงข้างหน้า (ไว้หาวันทำการถัดไป)
export async function loadHistory(first, last) {
  if (first > last) return { entries: [], missions: [] };
  const [e, m] = await Promise.all([
    selectEntries(first, last),
    supabase.from("missions")
      .select("id,mission_date,kind,status,route,callsign,mission_name,aircraft(type,tail_number),mission_crew(crew_member_id,position)")
      .gte("mission_date", first).lte("mission_date", last),
  ]);
  return { entries: e, missions: m.data || [] };
}

// คิววันหยุด: ใครไม่ว่างในวันนั้น (วันอาจอยู่นอกเดือนที่เปิดดู)
export async function loadUnavailableOn(date) {
  const [{ data, error }, crew] = await Promise.all([
    supabase.from("crew_unavailable").select("crew_member_id,off_date,note").eq("off_date", date),
    supabase.from("crew_members").select("id,full_name").eq("active", true).then((r) => r.data || []),
  ]);
  if (error) console.error(error);
  return mergeOff([...(data || []), ...await dutyOffBetween(date, date, crew)]);
}

export async function loadHolidaysBetween(first, last) {
  const { data } = await supabase.from("holidays").select("holiday_date,name")
    .gte("holiday_date", first).lte("holiday_date", last);
  return data || [];
}

export async function loadQueueMonth(y, m) {
  const { first, last } = monthRange(y, m);
  const [crew, missions, holidays, unavailable, airfields] = await Promise.all([
    loadCrewForQueue(),
    supabase.from("missions")
      .select("id,mission_date,kind,status,route,callsign,mission_name,aircraft(type,tail_number),mission_crew(crew_member_id,position)")
      .gte("mission_date", first).lte("mission_date", last),
    supabase.from("holidays").select("holiday_date,name").gte("holiday_date", first).lte("holiday_date", last),
    supabase.from("crew_unavailable").select("crew_member_id,off_date,note").gte("off_date", first).lte("off_date", last),
    supabase.from("airfields").select("name,code"),
  ]);
  for (const r of [missions, holidays, unavailable, airfields]) if (r.error) console.error(r.error);
  return {
    crew,
    missions: missions.data || [],
    holidays: holidays.data || [],
    unavailable: mergeOff([...(unavailable.data || []), ...await dutyOffBetween(first, last, crew)]),   // + น.จัดบิน
    airfields: airfields.data || [],
  };
}

// ---------- วันหยุด ----------
export async function setHoliday(date, name) {
  const { error } = await supabase.from("holidays").upsert({ holiday_date: date, name: name || null });
  return error;
}
export async function clearHoliday(date) {
  const { error } = await supabase.from("holidays").delete().eq("holiday_date", date);
  return error;
}

// ---------- วันไม่ว่าง (ทำทีละหลายช่องจากการลาก) ----------
export async function addUnavailable(crewId, dates, note) {
  if (!dates.length) return null;
  const row = (d) => note != null
    ? { crew_member_id: crewId, off_date: d, note: (note || "").trim() || null }
    : { crew_member_id: crewId, off_date: d };
  const { error } = await supabase.from("crew_unavailable")
    .upsert(dates.map(row), { onConflict: "crew_member_id,off_date" });
  return error;
}
export async function removeUnavailable(crewId, dates) {
  if (!dates.length) return null;
  const { error } = await supabase.from("crew_unavailable")
    .delete().eq("crew_member_id", crewId).in("off_date", dates);
  return error;
}

// ---------- รหัสสนามบิน ----------
export async function saveAirfield(name, code) {
  const { error } = await supabase.from("airfields")
    .upsert({ name: airfieldKey(name), code: code.trim().toUpperCase(), updated_at: new Date().toISOString() });
  return error;
}

// ---------- ช่องที่พิมพ์แก้เอง ----------
export async function loadEntries(y, m) {
  const { first, last } = monthRange(y, m);
  return selectEntries(first, last);
}
// no_count (migration_69) = ติ๊ก "ไม่นับคิว" · mission_id (migration_70) = แก้แทนเที่ยวไหน (คนเดียวหลายเที่ยวในวันเดียว)
//  ยังไม่รัน migration → อ่านเท่าที่มี (ทำงานแบบเดิม)
const ENTRY_COLS = "crew_member_id,entry_date,code,kind,ac_type";
let hasNoCount = true, hasMid = true;
async function selectEntries(first, last) {
  const q = () => supabase.from("queue_entries")
    .select(ENTRY_COLS + (hasNoCount ? ",no_count" : "") + (hasMid ? ",mission_id" : ""))
    .gte("entry_date", first).lte("entry_date", last);
  let r = await q();
  for (let i = 0; i < 2 && r.error; i++) {
    if (hasMid && /mission_id/.test(r.error.message)) hasMid = false;
    else if (hasNoCount && /no_count/.test(r.error.message)) hasNoCount = false;
    else break;
    r = await q();
  }
  if (r.error) console.error(r.error);
  return r.data || [];
}

export async function saveEntry(crewId, date, { code, kind, ac_type, no_count = false, mission_id = null }) {
  const { data: { session } } = await supabase.auth.getSession();
  const row = {
    crew_member_id: crewId, entry_date: date,
    code: (code || "").trim().toUpperCase() || null,
    kind, ac_type: ac_type || null,
    updated_by: session?.user?.id, updated_at: new Date().toISOString(),
  };
  if (hasNoCount || no_count) row.no_count = !!no_count;
  if (hasMid || mission_id) row.mission_id = mission_id || null;
  const { error } = await supabase.from("queue_entries")
    .upsert(row, { onConflict: "crew_member_id" + ",entry_date" + ("mission_id" in row ? ",mission_id" : "") });
  return error;
}

// mission_id: ไม่ส่ง = ลบทุกรายการของช่อง · null = รายการที่ไม่ผูกเที่ยว · id = รายการของเที่ยวนั้น
export async function deleteEntry(crewId, date, mission_id) {
  let q = supabase.from("queue_entries").delete().eq("crew_member_id", crewId).eq("entry_date", date);
  if (mission_id === null) q = q.is("mission_id", null);
  else if (mission_id !== undefined) q = q.eq("mission_id", mission_id);
  const { error } = await q;
  return error;
}
