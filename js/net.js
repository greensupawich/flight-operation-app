// =====================================================================
//  net.js — fetch ที่แจ้งเป็นภาษาไทยเมื่อเน็ตหลุด แทน "TypeError: Failed to fetch" (ทุกหน้า · ผ่าน supabase.js)
//  supabase-js แสดงเป็น "ชื่อ error: ข้อความ" จึงใส่สาเหตุไว้ที่ name · เก็บ error เดิมไว้ใน cause
// =====================================================================
export async function netFetch(...args) {
  try { return await fetch(...args); }
  catch (e) {
    if (!(e instanceof TypeError)) throw e;        // AbortError ฯลฯ ให้ไลบรารีจัดการเอง
    const err = new Error("ตรวจอินเทอร์เน็ตแล้วลองใหม่", { cause: e });
    err.name = "เชื่อมต่อไม่ได้";
    throw err;
  }
}
