// =====================================================================
//  last-day.js — จำวันที่กำลังจัด → กลับหน้าหลักแล้วอยู่วันเดิม ไม่เด้งมาวันนี้
//  จำเฉพาะแท็บนี้ และเฉพาะวันนี้เป็นต้นไป · ข้ามวันแล้วลืม (เปิดเช้ามาต้องเห็นกระดานของวันนี้)
// =====================================================================
const KEY = "lastDay";
const today = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; };

export function rememberDay(date) {
  try { sessionStorage.setItem(KEY, `${today()} ${date}`); } catch { /* ไม่จำ */ }
}
// คืน Date หรือ null (ไม่มี / จำไว้ตั้งแต่เมื่อวาน / เป็นวันที่ผ่านแล้ว)
export function recallDay() {
  let v = ""; try { v = sessionStorage.getItem(KEY) || ""; } catch { /* ไม่จำ */ }
  const [on, d] = v.split(" ");
  if (on !== today() || !/^\d{4}-\d{2}-\d{2}$/.test(d || "") || d < on) return null;
  const [y, m, dd] = d.split("-").map(Number);
  return new Date(y, m - 1, dd);
}
