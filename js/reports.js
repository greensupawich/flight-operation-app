// =====================================================================
//  reports.js — รายงานหลังบิน + ขาการบิน + ข้อขัดข้อง + รายงานอันตราย
//  บันทึกรายงาน → trigger ในฐานข้อมูลกระจาย ชม. ไปลูกเรือ/เครื่องเอง
// =====================================================================
import { supabase } from "./supabase.js";
import { removeFiles } from "./media.js";
import { reportState } from "./report-state.js";

const FILES_LEFT = "ลบรายการแล้ว แต่ลบไฟล์แนบออกจากที่เก็บไม่สำเร็จ — แจ้งแอดมิน";

// โหลดไม่สำเร็จ → throw เสมอ ห้ามคืนค่าว่าง (หน้ารายงานบันทึกแบบแทนที่ทั้งชุด: ค่าว่างปลอม = ลบของจริง)

export async function getMission(id) {
  const { data, error } = await supabase
    .from("missions")
    .select("*, aircraft(tail_number,type), mission_crew(position, crew_name, crew_member_id, sort_order)")
    .eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

// =====================================================================
//  แตก "เส้นทางบิน" เป็นขาการบิน
//   "บน.6 - บน.41 - บน.6"  →  [บน.6→บน.41, บน.41→บน.6]
//   ตัดวงเล็บเวลาออก เช่น "บน.1(0930)" → "บน.1"
// =====================================================================
export function routeToLegs(route) {
  if (!route) return [];
  const points = String(route)
    .split(/[-–—>→]+/)                 // รองรับทั้ง - – — > →
    .map((p) => p.replace(/\([^)]*\)/g, "").trim())   // ตัด (0930) ออก
    .filter(Boolean);
  const legs = [];
  for (let i = 0; i < points.length - 1; i++) {
    legs.push({ from_point: points[i], to_point: points[i + 1], hours: 0 });
  }
  return legs;
}

// ---------- ขาการบิน ----------
export async function loadLegs(missionId) {
  const { data, error } = await supabase.from("flight_legs")
    .select("*").eq("mission_id", missionId).order("leg_no");
  if (error) throw error;
  return data || [];
}

// ---------- ระบบที่ขัดข้อง (migration_39) — ลำดับ/ชื่อตาม Google Form เดิม ----------
//  เก็บใน post_flight_reports.defect_systems: null = ยังไม่ระบุ · [] = ไม่มีข้อขัดข้อง
export const DEFECT_SYSTEMS = [
  ["AIR", "AIR"],
  ["AUTOMATIC FLIGHT CONTROL", "AUTOMATIC FLIGHT CONTROL"],
  ["COMMUNICATIONS", "COMMUNICATIONS"],
  ["ELECTRICAL", "ELECTRICAL"],
  ["FIRE PROTECTION", "FIRE PROTECTION"],
  ["FLIGHT CONTROL", "FLIGHT CONTROL"],
  ["FLIGHT INSTRUMENTS", "FLIGHT INSTRUMENTS"],
  ["FUEL", "FUEL"],
  ["HYDRAULIC", "HYDRAULIC"],
  ["ICE AND RAIN PROTECTION", "ICE AND RAIN PROTECTION"],
  ["LANDING GEAR", "LANDING GEAR"],
  ["NAVIGATION", "NAVIGATION"],
  ["POWER PLANT", "POWER PLANT"],
  ["BIRD STRIKE", "BIRD STRIKE"],
  ["OTHER", "อื่นๆ"],
];
export const defectLabel = (code) => (DEFECT_SYSTEMS.find(([c]) => c === code) || [code, code])[1];

// ---------- รายงานหลังบิน (1 ภารกิจ = 1 รายงาน) ----------
export async function getReport(missionId) {
  const { data, error } = await supabase.from("post_flight_reports")
    .select("*").eq("mission_id", missionId).maybeSingle();
  if (error) throw error;
  return data;
}

// ---------- จำนวน landing รายนักบิน (migration_51) ----------
//  คืน Map(crew_member_id → จำนวน)
export async function loadLandings(missionId) {
  const { data, error } = await supabase.from("mission_landings")
    .select("crew_member_id, landings").eq("mission_id", missionId);
  if (error) throw error;
  return new Map((data || []).map((r) => [r.crew_member_id, r.landings]));
}

// ---------- ข้อขัดข้อง ----------
export async function loadDiscrepancies(missionId) {
  const { data, error } = await supabase.from("discrepancies")
    .select("*").eq("mission_id", missionId).order("created_at");
  if (error) throw error;
  return data || [];
}

// คืน { error, id } — id ใช้ผูกรูป/วีดีโอที่เลือกไว้ตอนเพิ่ม
export async function addDiscrepancy(missionId, aircraftId, description) {
  const { data: { session } } = await supabase.auth.getSession();
  const { data, error } = await supabase.from("discrepancies").insert({
    mission_id: missionId, aircraft_id: aircraftId, description, created_by: session?.user?.id,
  }).select("id").single();
  return { error, id: data?.id };
}

// ลบแถวก่อน แล้วค่อยลบไฟล์แนบใน Storage (แถว report_media หายตาม cascade)
//  ไม่มีสิทธิ์ลบ = RLS ไม่แจ้ง error แต่ลบได้ 0 แถว → ต้องหยุด ห้ามลบไฟล์ (migration_68)
//  คืน null · error · หรือ { warning } = ลบแถวแล้วแต่ไฟล์ยังค้าง
export async function deleteDiscrepancy(id) {
  const { data: media, error: mErr } = await supabase.from("report_media").select("storage_path").eq("discrepancy_id", id);
  if (mErr) return mErr;
  const { data: gone, error } = await supabase.from("discrepancies").delete().eq("id", id).select("id");
  if (!error && !gone?.length) return { message: "ไม่มีสิทธิ์ลบ หรือรายการนี้ถูกลบไปแล้ว" };
  if (!error && media?.length && await removeFiles(media.map((m) => m.storage_path))) return { warning: FILES_LEFT };
  return error;
}

// ---------- รายงานอันตราย (safety report) — ไม่บังคับ · มีได้หลายรายการ/ภารกิจ ----------
export async function loadSafety(missionId) {
  const { data, error } = await supabase.from("safety_reports")
    .select("*").eq("mission_id", missionId).order("created_at");
  if (error) throw error;                             // รวมถึง "ไม่มีตาราง" — คืนว่างแล้วบันทึก = ลบของจริง
  return data || [];
}

// ---------- ค่าล่าสุดในฐาน อ่านซ้ำก่อนบันทึก (เทียบด้วย report-state.js) · ส่วนใดโหลดไม่ได้ → throw ----------
//  stamp = ลายนิ้วมือของรายงาน (migration_74) · ต้องอ่าน "ก่อน" ข้อมูล: มีคนแทรกระหว่างอ่าน → stamp เก่า → ฐานไม่ยอมเขียน
//  files = [{ id, safety_report_id }] ของรายงานอันตราย
export async function loadReportState(missionId) {
  const { data: stamp, error: sErr } = await supabase.rpc("report_stamp", { p_mission: missionId });
  if (sErr) throw rpcError(sErr);
  const [legs, report, landings, safety, media] = await Promise.all([
    loadLegs(missionId), getReport(missionId), loadLandings(missionId), loadSafety(missionId),
    supabase.from("report_media").select("id, safety_report_id").eq("mission_id", missionId)]);
  if (media.error) throw media.error;
  return { stamp, state: reportState({ legs, report, landings, safety }),
           files: (media.data || []).filter((x) => x.safety_report_id) };
}

const rpcError = (e) => e.code === "PGRST202" ? { ...e, message: "ต้องรัน db/migration_74_save_post_flight_report.sql ก่อน" }
  : /flight_legs_hours_range/.test(e.message) ? { ...e, message: "ชม.บินแต่ละขาต้องอยู่ระหว่าง 0–24 ชม." } : e;

// บันทึกทุกส่วนในคำสั่งเดียวที่ฐาน (migration_74): ล้ม = ไม่มีส่วนไหนเข้า · ใครแก้หลังอ่าน stamp = conflict ไม่เขียน
//  d = { legs, report, landings: [{ crew_member_id, landings }], safety: [{ id, occurred_time, description }] } ครบทั้งชุด
//  คืน { error } · { conflict } · หรือ { warning } = บันทึกแล้วแต่ไฟล์แนบของรายการที่ลบยังค้าง
export async function savePostFlight(missionId, stamp, d) {
  const { data, error } = await supabase.rpc("save_post_flight_report", {
    p_mission: missionId, p_stamp: stamp, p_legs: d.legs, p_report: d.report, p_landings: d.landings, p_safety: d.safety });
  if (error) return { error: rpcError(error) };
  if (data.conflict) return { conflict: true };
  return { warning: data.files.length && await removeFiles(data.files) ? FILES_LEFT : null };
}
