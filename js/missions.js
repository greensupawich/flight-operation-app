// =====================================================================
//  missions.js — ปฏิทินภารกิจ + อ่าน/เขียนภารกิจ + ลูกเรือ
// =====================================================================
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabase.js";

// ---------- ชนิดภารกิจ (สีตามกระดานจัดบินจริง) ----------
export const KINDS = {
  fcf: "F.C.F",
  dechochai: "เดโชชัย",
  palace: "ภารกิจสำนักพระราชวัง",
  rtaf: "ภารกิจ ทอ.",
  training: "ฝึกบิน",
  other: "อื่นๆ",
  stby: "STBY (Standby)",
  stby_dechochai: "STBY เดโชชัย",
  stby_mission: "STBY (ภารกิจ)",
};
export const DEFAULT_KIND = "rtaf";
// bg = สีพื้นตามกระดาน, fg = สีตัวอักษรที่อ่านออกบนพื้นนั้น
export const KIND_COLORS = {
  fcf:       { bg: "#D9783A", fg: "#1F1206" },
  dechochai: { bg: "#E53935", fg: "#FFFFFF" },
  palace:    { bg: "#A5D46A", fg: "#16240A" },
  rtaf:      { bg: "#4DA3E8", fg: "#08202F" },
  training:  { bg: "#FFFFFF", fg: "#16202E" },
  other:     { bg: "#B39DDB", fg: "#1E1033" },   // อื่นๆ = ม่วง (ผู้ใช้กำหนด 30 ต.ค. 69 · migration_42)
  stby:      { bg: "#FFFFFF", fg: "#16202E" },   // ช่อง ST ในกระดานคิวบินเป็นพื้นขาว
  stby_dechochai: { bg: "#FDE0DE", fg: "#B71C1C" },   // STBY ที่รอเรียกเป็นเดโชชัย (ชมพูอ่อน ต่างจากเดโชชัยจริง)
  stby_mission:   { bg: "#E6EAF0", fg: "#16202E" },   // STBY ที่แสดงเป็นการ์ดภารกิจ (เทาอ่อน) — migration_50
};
// ชนิด STBY = เตรียมพร้อม ยังไม่ปฏิบัติจริง (ไม่ขึ้นการ์ดภารกิจ/ไม่นับคิว/ไม่อยู่ในสถิติ)
//  ถ้าถูกเรียกใช้ ผู้เกี่ยวข้องเปลี่ยนชนิดเป็นภารกิจจริง (เช่น stby_dechochai → dechochai) เอง
//  stby_mission = STBY ทุกอย่าง ต่างแค่หน้าหลัก/Export Excel วางเป็นการ์ดภารกิจ (เหมือน STBY เดโชชัย)
export const STBY_KINDS = ["stby", "stby_dechochai", "stby_mission"];
export const isStby = (k) => STBY_KINDS.includes(k);
// ชื่อเริ่มต้นของภารกิจชนิด STBY (Standby) — ป้ายในช่อง STBY หน้าหลัก / Excel
export const STBY_DEFAULT_NAME = "ATR 72-500/600";
export const kindStyle = (k) => {
  const c = KIND_COLORS[k] || KIND_COLORS[DEFAULT_KIND];
  return `background:${c.bg};color:${c.fg}`;
};

// ---------- คุณวุฒินักบิน (สีตามตารางรายชื่อนักบิน) ----------
export const QUALS = ["IP", "P", "CP"];
export const QUAL_COLORS = {
  IP: { bg: "#F8CBAD", fg: "#4A2410" },   // ส้ม
  P:  { bg: "#BDD7EE", fg: "#0F2C45" },   // ฟ้า
  CP: { bg: "#D9D2E9", fg: "#2E2346" },   // ม่วง
};
export const qualStyle = (q) => {
  const c = QUAL_COLORS[q];
  return c ? `background:${c.bg};color:${c.fg}` : "";
};

// ---------- ตำแหน่งลูกเรือ (เรียงตามฟอร์ม) ----------
//  นบ.ราชฯ 1/2 และ ตห. (เที่ยวบินพิเศษ) นับ ชม.บินเหมือน IP/P/CP (migration_47)
//  ผอ.เดินทาง ไม่ใช่ตำแหน่งลูกเรือ — เป็นช่อง missions.travel_director ในหมวด คณะและผู้ประสานงาน (migration_48)
export const SPECIAL_PILOT_ROLES = ["นบ.ราชฯ 1", "นบ.ราชฯ 2", "ตห."];
export const PILOT_ROLES = ["AC", "IP", "P", "CP", ...SPECIAL_PILOT_ROLES, "N"];
export const OTHER_ROLES = ["FM", "RO", "LM", "AH"];
export const CREW_ROLES  = [...PILOT_ROLES, ...OTHER_ROLES];
// ช่องลูกเรือตั้งต้น: ฟอร์มเพิ่มภารกิจมีช่องว่างไว้ให้ · การ์ดหน้าหลักแสดงแถวเหล่านี้เสมอ (ว่างก็คลิกเพิ่มได้) · AH ไม่ตั้งไว้
export const DEFAULT_CREW_SLOTS = ["IP", "CP", "FM", "RO", "LM"];
// N ไม่นับ ชม.บิน (AC นับเมื่อผูกทะเบียนนักบิน · ไม่อยู่ในทะเบียนก็ได้)
export const NO_HOURS_ROLES = ["N"];

const MISSION_SELECT =
  "*, aircraft(id,tail_number,type), mission_crew(id,position,crew_name,crew_member_id,sort_order), post_flight_reports(id,total_hours)";

// ภารกิจนี้มีรายงานหลังบินแล้วหรือยัง (1 ภารกิจ = 1 รายงาน — อาจมาเป็น object หรือ array)
export const reportOf = (m) => {
  const r = m?.post_flight_reports;
  return Array.isArray(r) ? (r[0] || null) : (r || null);
};

// =====================================================================
//  ปฏิทิน — นับจำนวนภารกิจต่อวันในเดือนที่กำหนด
//  คืน { "2026-09-11": 3, ... }
// =====================================================================
export async function loadMonthCounts(year, month /* 0-11 */) {
  const first = new Date(Date.UTC(year, month, 1));
  const last  = new Date(Date.UTC(year, month + 1, 0));
  const { data, error } = await supabase
    .from("missions")
    .select("mission_date")
    .gte("mission_date", iso(first))
    .lte("mission_date", iso(last));
  if (error) { console.error(error); return {}; }
  const counts = {};
  (data || []).forEach((r) => { counts[r.mission_date] = (counts[r.mission_date] || 0) + 1; });
  return counts;
}

// ---------- วันที่มีภารกิจยังไม่รายงานหลังบิน (ไม่นับ STBY / STBY เดโชชัย / ยกเลิก) ----------
//  คืน Map("YYYY-MM-DD" -> จำนวนภารกิจที่ยังไม่รายงาน) — ปฏิทินแสดงเครื่องบินสีแดง
export async function loadMonthUnreported(year, month /* 0-11 */) {
  const first = new Date(Date.UTC(year, month, 1));
  const last  = new Date(Date.UTC(year, month + 1, 0));
  const { data, error } = await supabase
    .from("missions")
    .select("mission_date, kind, status, post_flight_reports(id)")
    .gte("mission_date", iso(first))
    .lte("mission_date", iso(last));
  if (error) { console.error(error); return new Map(); }
  const out = new Map();
  (data || []).forEach((m) => {
    if (isStby(m.kind) || m.status === "cancelled" || reportOf(m)) return;
    out.set(m.mission_date, (out.get(m.mission_date) || 0) + 1);
  });
  return out;
}

// ---------- ภารกิจทั้งหมดของวันหนึ่ง (พร้อมลูกเรือ) ----------
//  โหลดไม่สำเร็จ → throw (ไม่คืน [] — หน้าจอจะขึ้นว่าไม่มีภารกิจ แล้วผู้วางแผนสร้างซ้ำ)
export async function loadMissionsByDate(dateStr) {
  const { data, error } = await supabase
    .from("missions").select(MISSION_SELECT)
    .eq("mission_date", dateStr)
    .order("created_at", { ascending: true });
  if (error) { console.error(error); throw new Error("โหลดภารกิจไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่"); }
  return (data || []).filter((m) => !pendingDel.has(m.id));      // ที่กำลังรอลบ (กดเลิกทำได้) ไม่แสดง
}

// กล่องแทนการ์ดเมื่อโหลดภารกิจไม่สำเร็จ (หน้าหลัก / หน้าวัน)
export function showLoadError(box, retry) {
  box.innerHTML = `<div class="empty" style="grid-column:1/-1" role="alert">
    <b style="display:block;color:var(--crit);font-size:16px;margin-bottom:6px">โหลดภารกิจไม่สำเร็จ</b>
    วันนี้อาจมีภารกิจอยู่แล้ว อย่าเพิ่งเพิ่มใหม่ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง
    <div style="margin-top:14px"><button type="button" class="btn sm primary">ลองใหม่</button></div></div>`;
  box.querySelector("button").addEventListener("click", (e) => { e.target.disabled = true; e.target.textContent = "กำลังโหลด…"; retry(); });
}

export async function getMission(id) {
  const { data, error } = await supabase
    .from("missions").select(MISSION_SELECT).eq("id", id).single();
  if (error) { console.error(error); return null; }
  return data;
}

// =====================================================================
//  บันทึกภารกิจ (สร้างใหม่ถ้าไม่มี id) + แทนที่รายชื่อลูกเรือทั้งชุด
//  crew = [{ position, crew_name, crew_member_id }]
// =====================================================================
// ช่องที่เพิ่มทีหลัง (migration_48 travel_director, 49 doc_officer) — ยังไม่รัน migration → ตัดช่องที่ว่างออก แทนที่จะบันทึกไม่ได้ทั้งภารกิจ
const LATE_COLS = ["travel_director", "doc_officer"];
let _colOk;
async function lateColsOk() {
  if (!_colOk) {
    _colOk = {};
    for (const c of LATE_COLS) _colOk[c] = !(await supabase.from("missions").select(c).limit(1)).error;
  }
  return _colOk;
}

const STALE_MSG = "มีคนแก้ภารกิจนี้ไปก่อนแล้ว";
// version = เลขเวอร์ชันตอนเปิดฟอร์ม (migration_59) · ไม่ตรงกับในฐาน = มีคนแก้ภารกิจ/ลูกเรือไปก่อน → ไม่บันทึกทับ
// newId = เลขภารกิจที่ฟอร์มสุ่มไว้ล่วงหน้า (ภารกิจใหม่) → กดบันทึกซ้ำหลังผิดพลาดกลางทาง ได้แถวเดิม ไม่เกิดภารกิจซ้ำ
// คืน { id, version } · ล้มหลังบันทึกตัวภารกิจแล้ว → { error, id, version } ให้ฟอร์มใช้แก้แถวเดิมต่อ
export async function saveMission(id, fields, crew, version = null, newId = undefined) {
  const { data: { session } } = await supabase.auth.getSession();
  let missionId = id;
  const ok = await lateColsOk();
  fields = { ...fields };
  LATE_COLS.forEach((c) => { if (!fields[c] && !ok[c]) delete fields[c]; });

  if (!missionId) {
    const { data, error } = await supabase.from("missions")
      .insert({ ...(newId ? { id: newId } : {}), ...fields, created_by: session?.user?.id }).select("*").single();
    if (!error) { missionId = data.id; version = data.version ?? null; }
    else if (newId && error.code === "23505") { id = missionId = newId; version = 0; }   // รอบก่อนบันทึกเข้าแล้วแต่คำตอบหายกลางทาง → แก้แถวเดิม (เวอร์ชันแรก = 0)
    else return { error };
  }
  if (id) {
    let q = supabase.from("missions").update(fields).eq("id", missionId);
    if (version != null) q = q.eq("version", version);
    const { data, error } = await q.select("*");
    if (error) return { error };
    if (!data?.length) return { error: { message: STALE_MSG }, stale: true };
    version = data[0].version ?? null;
  }

  // แทนที่ลูกเรือทั้งชุด — ลบ+ใส่ในคำสั่งเดียวที่ฐานข้อมูล (migration_58) · ล้ม = ลูกเรือเดิมยังอยู่ครบ
  const rows = (crew || [])
    .filter((c) => c.crew_name && c.crew_name.trim())
    .map((c) => ({
      position: c.position,
      crew_name: c.crew_name.trim(),
      crew_member_id: c.crew_member_id || null,
    }));
  const { error } = await supabase.rpc("replace_mission_crew", { p_mission: missionId, p_crew: rows });
  return error ? { error, id: missionId, version } : { id: missionId, version };
}

export async function deleteMission(id) {
  const { error } = await supabase.from("missions").delete().eq("id", id);
  return error;
}

// ---------- ลบภารกิจแบบเลิกทำได้ (หน้าหลัก / หน้าภารกิจรายวัน · ผู้ใช้ขอ 12 พ.ย. 69) ----------
//  กดลบ → การ์ดหายทันที แต่ลบจริงหลัง UNDO_MS · กด "เลิกทำ" ก่อนครบ = ไม่ลบเลย (ไม่ต้องกู้ข้อมูล)
//  ปิด/ออกจากหน้าก่อนครบเวลา → ลบทันทีด้วย fetch keepalive (ไม่ทันจริง = ภารกิจยังอยู่ ไม่หาย)
export const UNDO_MS = 10000;
const pendingDel = new Map();                       // id → { timer, url, headers }
export const isPendingDelete = (id) => pendingDel.has(id);
export async function scheduleDeleteMission(id, onCommitted) {
  const { data } = await supabase.auth.getSession();
  const p = { url: `${SUPABASE_URL}/rest/v1/missions?id=eq.${encodeURIComponent(id)}`,
              headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${data?.session?.access_token || SUPABASE_ANON_KEY}` } };
  p.timer = setTimeout(async () => {
    if (!pendingDel.has(id)) return;
    pendingDel.delete(id);
    onCommitted?.(await deleteMission(id));
  }, UNDO_MS);
  pendingDel.set(id, p);
}
// คืน true = ยกเลิกการลบทัน · false = ลบไปแล้ว
export function undoDeleteMission(id) {
  const p = pendingDel.get(id);
  if (!p) return false;
  clearTimeout(p.timer);
  pendingDel.delete(id);
  return true;
}
// กดลิงก์ไปหน้าอื่นระหว่างรอ → ลบให้เสร็จก่อนแล้วค่อยเปลี่ยนหน้า (ชัวร์กว่า keepalive)
document.addEventListener("click", async (e) => {
  const a = e.target.closest?.("a[href]");
  if (!a || !pendingDel.size || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey
      || a.target === "_blank" || a.hasAttribute("download") || a.getAttribute("href").startsWith("#")) return;
  e.preventDefault();
  const ids = [...pendingDel.keys()];
  ids.forEach((id) => clearTimeout(pendingDel.get(id).timer));
  pendingDel.clear();
  await Promise.all(ids.map((id) => deleteMission(id)));
  location.href = a.href;
}, true);
// ปิดแท็บ / ออกจากหน้าแบบอื่น → ส่งคำสั่งลบแบบ keepalive (ไม่ทัน = ภารกิจยังอยู่)
addEventListener("pagehide", () => {
  pendingDel.forEach((p) => { try { fetch(p.url, { method: "DELETE", headers: p.headers, keepalive: true }).catch(() => {}); } catch {} });
  pendingDel.clear();
});

// ---------- เครื่องบิน (รายการตายตัว 6 ลำ — seed ไว้ใน migration_02) ----------
export async function loadAircraft() {
  const { data } = await supabase.from("aircraft").select("id,tail_number,type").order("tail_number");
  return data || [];
}

// ชื่อที่แสดง เช่น "ATR72-600/60301"
export const acLabel = (a) => a ? `${a.type || ""}/${a.tail_number}` : "-";

// ---------- ชื่อเดิม / ชื่ออื่นของนักบิน (migration_15) ----------
// คืน Map(crewId -> [ชื่อเดิม]) หรือ null ถ้ายังไม่มีตาราง
export async function loadAliasMap() {
  const { data, error } = await supabase.from("crew_aliases").select("alias,crew_member_id");
  if (error) return null;
  const map = new Map();
  (data || []).forEach((a) => {
    if (!map.has(a.crew_member_id)) map.set(a.crew_member_id, []);
    map.get(a.crew_member_id).push(a.alias);
  });
  return map;
}

// ---------- ทะเบียนลูกเรือ (ไว้เลือกตอนจัดลูกเรือ — ชม.บินผูกกับรหัสในทะเบียน) ----------
export async function loadCrewRoster() {
  const [{ data }, aliases] = await Promise.all([
    supabase.from("crew_members").select("id,code,full_name,position").eq("active", true).order("full_name"),
    loadAliasMap(),
  ]);
  return (data || []).map((c) => ({ ...c, aliases: aliases?.get(c.id) || [] }));
}

// ---------- ชื่อภารกิจ (หลายภารกิจในเที่ยวบินเดียว) ----------
//  "/" อยู่ในชื่อปกติได้ (เช่น VTBD-xxx/xxx) → แยกเฉพาะรูปแบบมีเลข "(1) … / (2) …" (เหมือนข้อมูลจากกระดาน)
export function parseMissionNames(m) {
  const s = String(m?.mission_name || "").trim();
  if (!s) return [];
  if (!/^\(\d+\)/.test(s)) return [s];
  return s.split(/\s*\/\s*(?=\(\d+\))/).map((x) => x.replace(/^\(\d+\)\s*/, "").trim()).filter(Boolean);
}
export function missionNameField(list) {
  const l = (list || []).map((x) => String(x || "").trim()).filter(Boolean);
  return l.length <= 1 ? (l[0] || "") : l.map((x, i) => `(${i + 1}) ${x}`).join(" / ");
}
// ป้ายในช่อง STBY หน้าหลัก = ชื่อภารกิจที่กรอก (ผู้ใช้ขอ 11 พ.ย. 69) · ตัดคำ "STBY" นำหน้าออก (หัวช่องมีแล้ว)
//  ชื่อว่าง / มีแค่ "STBY" → ใช้แบบเครื่อง หรือ "ATR72-500/600"
export function stbyLabel(m) {
  const l = parseMissionNames(m).map((x) => x.replace(/^ST\s*-?\s*BY\b[\s\-:·]*/i, "").trim()).filter(Boolean);
  if (!l.length) return String(m?.aircraft?.type || "").trim() || STBY_DEFAULT_NAME;
  return l.length > 1 ? l.map((x, i) => `(${i + 1}) ${x}`).join(" / ") : l[0];
}
// บรรทัดที่แสดงในช่องภารกิจ (การ์ด / Excel) · หลายภารกิจ → ขึ้นต้น (1) (2) …
export const missionNameLines = (m) => {
  const l = parseMissionNames(m);
  return l.length > 1 ? l.map((x, i) => `(${i + 1}) ${x}`) : l;
};

// ---------- เบอร์โทร: รูปแบบเดียวทั้งระบบ "0X XXXX XXXX" (เว้นวรรค ไม่ใช้ขีด · ผู้ใช้ขอ 24 พ.ย. 69) ----------
//  มือถือ 10 หลัก → 2-4-4 · บ้าน/สำนักงาน 9 หลัก (02…) → 2-3-4 · +66 → 0 · รูปแบบอื่น → แค่เปลี่ยน "-" เป็นเว้นวรรค
// ข้อขัดข้องยาว → ใช้ "/" ขึ้นบรรทัดใหม่ (หน้าหลัก) / แถวใหม่ (Excel)
//  ตัดเฉพาะ "/" ที่มีเว้นวรรคอย่างน้อยข้างหนึ่ง เช่น "ไฟเตือนขึ้น / ยางสึก" — คำย่อติดกันอย่าง T/O, P/N, L/D ไม่ถูกตัด
export const splitDefect = (t) =>
  String(t ?? "").split(/\s+\/\s*|\s*\/\s+/).map((x) => x.trim()).filter(Boolean);

export function fmtPhone(s) {
  const t = String(s ?? "").trim();
  if (!t) return t;
  let d = t.replace(/[\s\-.()]/g, "");
  if (/^\+66\d{8,9}$/.test(d)) d = "0" + d.slice(3);
  if (/^0\d{9}$/.test(d)) return `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`;
  if (/^0\d{8}$/.test(d)) return `${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5)}`;
  return t.replace(/\s*-\s*/g, " ").replace(/\s+/g, " ");
}
// เบอร์ที่อยู่ในข้อความ (เช่น "ยศ ชื่อ 0X-XXXX-XXXX", POC หลายคน) → จัดรูปแบบเดียวกัน · ตัวเลขอื่น (เวลา 0730 / callsign) ไม่โดน
export const fmtPhonesIn = (text) =>
  text == null ? text : String(text).replace(/(?<!\d)(?:\+66|0)\d(?:[\s\-.]?\d){7,8}(?!\d)/g, fmtPhone);

// ---------- POC คณะ (หลายคณะ / หลายภารกิจ) ----------
//  เก็บในคอลัมน์เดิม ไม่ต้อง migration:
//   • 1 คน  → poc_name = ชื่อ, poc_phone = เบอร์
//   • หลายคน → poc_name = "(1) ชื่อ เบอร์ / (2) ชื่อ เบอร์", poc_phone = "" (รูปแบบเดียวกับข้อมูลที่นำเข้าจากกระดาน)
const PHONE_TAIL = /\s*((?:\+66|0)\d(?:[\s-]?\d){7,9})\s*$/;
const splitPhone = (t) => {
  const s = String(t || "").trim(), m = s.match(PHONE_TAIL);
  return m ? { name: s.slice(0, m.index).trim(), phone: fmtPhone(m[1]) } : { name: s, phone: "" };
};
export function parsePoc(m) {
  const name = String(m?.poc_name || "").trim(), phone = String(m?.poc_phone || "").trim();
  if (!name.includes("/")) {
    if (!name && !phone) return [];
    return [phone ? { name, phone: fmtPhone(phone) } : splitPhone(name)];
  }
  const list = name.split(/\s*\/\s*/).map((x) => x.replace(/^\(\d+\)\s*/, "")).filter(Boolean).map(splitPhone);
  if (phone) list.push({ name: "", phone: fmtPhone(phone) });
  return list;
}
export function pocFields(list) {
  const l = (list || []).map((p) => ({ name: String(p.name || "").trim(), phone: fmtPhone(p.phone) }))   // บันทึกเป็นรูปแบบ 0X XXXX XXXX
                       .filter((p) => p.name || p.phone);
  if (l.length <= 1) return { poc_name: l[0]?.name || "", poc_phone: l[0]?.phone || "" };
  return { poc_name: l.map((p, i) => `(${i + 1}) ${[p.name, p.phone].filter(Boolean).join(" ")}`).join(" / "), poc_phone: "" };
}
// บรรทัดที่แสดงในช่อง POC (การ์ด / Excel) · หลายคน → ขึ้นต้น (1) (2) …
export const pocLines = (m) => {
  const l = parsePoc(m);
  return l.map((p, i) => `${l.length > 1 ? `(${i + 1}) ` : ""}${[p.name, p.phone].filter(Boolean).join("  ")}`);
};

// ---------- helper ----------
export const iso = (d) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

export const isoLocal = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export { esc } from "./esc.js";   // ตัวเดียวทั้งระบบ (F-04)
