// =====================================================================
//  plan-check.js — เตือนก่อนบันทึกเมื่อจัดคน/เครื่องที่ไม่พร้อม (ฟอร์มภารกิจ + แก้ในช่อง · ผู้ใช้ขอ 16 ธ.ค. 69)
//   • นักบินไม่ว่างวันนั้น (ที่ลงไว้ + น.จัดบินเข้าเวร) · นักบินอยู่ในภารกิจอื่นวันเดียวกัน · เครื่อง NMC / NMCS
//   • เตือนอย่างเดียว — ผู้วางแผนกดยืนยันจัดต่อได้ · ไม่มีเวลาลงในระบบ จึงเตือนทุกครั้งที่ซ้ำวัน ไม่คำนวณเวลาชน
//   • ตรวจไม่สำเร็จ (เน็ตหลุด) → บอกว่ายังไม่ได้ตรวจ ไม่ปล่อยผ่านเงียบ ๆ
// =====================================================================
import { supabase } from "./supabase.js";
import { loadMissionsByDate } from "./missions.js";
import { loadUnavailableOn } from "./availability.js";
import { boardAhead, statusParts } from "./status.js";

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const missionName = (m) => {
  const cs = (m.callsign || "").trim(), to = (m.takeoff_time || "").trim();
  const nm = cs && cs !== "-" ? cs : m.mission_name || "ภารกิจ";
  return `${String(m.kind || "").startsWith("stby") ? `STBY ${nm}` : nm}${/^\d{4}$/.test(to) ? ` (T/O ${to})` : ""}`;
};

// สถานภาพเครื่อง ณ วันบิน แบบเดียวกับกระดาน (ค่าที่ตั้งล่วงหน้า ณ วันก่อนหน้า ไม่งั้นล่าสุด) · วันที่ผ่านไปแล้ว → ไม่ตรวจ
async function aircraftIssue(date, aircraftId) {
  const today = ymd(new Date());
  if (!aircraftId || date < today) return null;
  const { data, error } = await supabase.from("aircraft").select("id,tail_number,status,status_note").eq("id", aircraftId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  let a = data;
  if (date > today) {
    const [y, m, d] = date.split("-").map(Number);
    a = (await boardAhead(ymd(new Date(y, m - 1, d - 1)), today, [data], new Map(), new Map())).aircraft[0];
  }
  return a.status === "NMC" ? `เครื่อง ${a.tail_number} เป็น ${statusParts(a.status, a.status_note).st}` : null;
}

// crew = [{ crew_member_id, crew_name }] เฉพาะคนที่จัดเพิ่ม · aircraftId เฉพาะเมื่อเปลี่ยนเครื่อง/วัน · missionId = ภารกิจนี้เอง (ไม่นับ)
async function planIssues({ date, missionId, crew = [], aircraftId = null }) {
  const people = [...new Map(crew.filter((c) => c.crew_member_id).map((c) => [c.crew_member_id, c])).values()];
  const [off, missions, plane] = await Promise.all([
    people.length ? loadUnavailableOn(date) : [],
    people.length ? loadMissionsByDate(date) : [],
    aircraftIssue(date, aircraftId),
  ]);
  if (off.error) throw off.error;
  const out = [];
  for (const p of people) {
    const o = off.find((x) => x.crew_member_id === p.crew_member_id);
    if (o) out.push(`${p.crew_name} ไม่ว่าง${o.note ? ` (${o.note})` : ""}`);
    const dup = missions.filter((m) => m.id !== missionId && m.status !== "cancelled"
      && (m.mission_crew || []).some((c) => c.crew_member_id === p.crew_member_id));
    if (dup.length) out.push(`${p.crew_name} อยู่ใน ${dup.map(missionName).join(", ")} วันเดียวกันแล้ว`);
  }
  if (plane) out.push(plane);
  return out;
}

// คืน true = บันทึกต่อได้ (ไม่มีอะไรต้องเตือน หรือผู้วางแผนยืนยัน)
export async function confirmPlan(args) {
  let issues;
  try { issues = await planIssues(args); }
  catch (e) {
    console.error(e);
    return confirm("ตรวจคนไม่ว่าง / คนซ้ำ / สถานภาพเครื่องไม่สำเร็จ อาจเป็นเพราะเน็ตหลุด\n\nกด OK เพื่อบันทึกโดยไม่ตรวจ\nกด Cancel เพื่อกลับไปลองใหม่");
  }
  return !issues.length || confirm(`พบจุดที่ควรตรวจ ${issues.length} ข้อ\n\n${issues.map((s) => `• ${s}`).join("\n")}\n\nกด OK เพื่อบันทึกตามนี้\nกด Cancel เพื่อกลับไปแก้`);
}
