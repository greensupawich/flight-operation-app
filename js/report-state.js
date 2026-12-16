// =====================================================================
//  report-state.js — ตรวจว่ามีคนบันทึกรายงานหลังบินหลังจากเปิดหน้านี้ไหม (ฟังก์ชันล้วน ทดสอบด้วย node ได้)
//   base = ค่าในฐานตอนเปิดหน้า · mine = ค่าที่หน้านี้พยายามเขียนรอบก่อน (ล้มกลางทาง / คำตอบหาย)
//   ค่าในฐานตรงกับ base หรือ mine = ไม่มีใครแก้ → เขียนได้ · ไม่ตรงทั้งคู่ = คนอื่นแก้ → ต้องหยุด
// =====================================================================

// ขาบิน 1 แถวแบบที่เก็บในฐาน (ชม. = numeric 2 ตำแหน่ง) — ใช้ทั้งตอนเขียนและตอนเทียบ
export const legRow = (l) => ({
  from_point: (l.from_point || "").trim(),
  to_point: (l.to_point || "").trim(),
  hours: Number((Number(l.hours) || 0).toFixed(2)),
  vip: !!l.vip,                                       // ขานี้มีคณะวัง (migration_26)
});

// { legs: [], report: {}|null, landings: Map|null, safety: [{ id, … }] } → { ส่วน: { คีย์แถว: ข้อความ } }
//  ไม่เทียบ total_hours เพราะฐานคำนวณจากขาเอง
export function reportState({ legs, report, landings, safety }) {
  return {
    legs: { all: JSON.stringify((legs || []).map(legRow).map((l) => [l.from_point, l.to_point, l.hours, l.vip])) },
    report: report ? { all: JSON.stringify([report.remarks || "", report.result || "", report.parking_return || "",
                                            report.rest_kind || "training", report.defect_systems ?? null]) } : {},
    landings: Object.fromEntries([...(landings || [])].filter(([, n]) => Number(n) > 0).map(([id, n]) => [id, String(n)])),
    safety: Object.fromEntries((safety || []).map((s) => [s.id, JSON.stringify([s.occurred_time || "", s.description || ""])])),
  };
}

export const PART_LABEL = { legs: "ขาการบิน", report: "ผลภารกิจ/หมายเหตุ/ระบบที่ขัดข้อง", landings: "จำนวน landing", safety: "รายงานอันตราย" };

// คืนชื่อส่วนที่คนอื่นแก้ · [] = ไม่มี
export function changedParts(now, base, mine) {
  return Object.keys(now).filter((part) => {
    const n = now[part], b = base[part], w = mine ? mine[part] : b;
    return [...new Set([...Object.keys(n), ...Object.keys(b), ...Object.keys(w)])].some((k) => n[k] !== b[k] && n[k] !== w[k]);
  });
}
