// =====================================================================
//  auth.js — ล็อกอิน Google + ยามเฝ้าสิทธิ์ (session/role guard)
//  ใช้ร่วมทุกหน้า: import แล้วเรียก requireAuth() ตอนหน้าโหลด
// =====================================================================
import { supabase, REDIRECT_URL, LOGIN_ERROR } from "./supabase.js";

// ---------- ล็อกอินด้วย Google ----------  คืน error ให้หน้าล็อกอินแสดงเอง
export async function signInWithGoogle() {
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: REDIRECT_URL },
    });
    return error;
  } catch (e) { return e; }
}

// ไปหน้าล็อกอิน · ถ้าเพิ่งกลับจาก Google แบบไม่สำเร็จ ให้หน้านั้นบอกผู้ใช้ด้วย
export function goLogin() {
  window.location.href = LOGIN_ERROR ? "index.html?login=failed" : "index.html";
}

export async function signOut() {
  await supabase.auth.signOut();
  window.location.href = "index.html";
}

// ---------- ดึง session + profile ปัจจุบัน ----------
export async function getCurrentProfile() {
  const { data: { session }, error: sErr } = await supabase.auth.getSession();
  if (!session) return sErr?.name === "AuthRetryableFetchError" ? accountLoadFailed(sErr) : null;   // ต่ออายุ session ไม่ได้เพราะเน็ต ≠ ยังไม่ล็อกอิน
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", session.user.id)
    .single();
  if (error && error.code !== "PGRST116") return accountLoadFailed(error);     // PGRST116 = ไม่มีแถว (บัญชีใหม่จริง) · อื่น ๆ = โหลดไม่สำเร็จ
  return profile || { id: session.user.id, email: session.user.email, status: "pending", role: "viewer" };
}

// โหลดบัญชีไม่สำเร็จ (เน็ตหลุด / ฐานตอบผิดพลาด) → บอกตรง ๆ ให้ลองใหม่ ไม่ใช่ส่งไปหน้าขอใช้งาน
//  คืน promise ที่ไม่จบ = หยุดโค้ดของหน้านั้นไว้ (ทุกหน้า await ฟังก์ชันนี้ก่อนทำอย่างอื่น)
function accountLoadFailed(error) {
  console.error("โหลดบัญชีไม่สำเร็จ:", error);
  document.body.innerHTML = `<div class="center-screen"><div class="auth-card" role="alert">
    <h1>เชื่อมต่อไม่ได้</h1>
    <p>โหลดข้อมูลบัญชีไม่สำเร็จ สิทธิ์ของคุณยังอยู่เหมือนเดิม<br>ตรวจอินเทอร์เน็ตแล้วลองใหม่</p>
    <div style="display:flex;gap:8px;justify-content:center">
      <button class="btn primary" id="accRetry">ลองใหม่</button>
      <button class="btn ghost" id="accOut">ออกจากระบบ</button>
    </div></div></div>`;
  document.getElementById("accRetry").addEventListener("click", () => location.reload());
  document.getElementById("accOut").addEventListener("click", signOut);
  return new Promise(() => {});
}

// ---------- ยามเฝ้าหน้า: เรียกที่ต้นทุกหน้า (ยกเว้น index) ----------
//  allowedRoles = อาร์เรย์บทบาทที่เข้าหน้านี้ได้ (ว่าง = ทุก active user)
export async function requireAuth(allowedRoles = []) {
  const profile = await getCurrentProfile();

  if (!profile || !profile.email) {           // ยังไม่ล็อกอิน
    goLogin();
    return null;
  }
  if (profile.status !== "active") {           // ล็อกอินแล้วแต่ยังไม่อนุมัติ
    if (!location.pathname.endsWith("pending.html")) {
      window.location.href = "pending.html";
    }
    return null;
  }
  if (deptOf(profile) && !deptPages(profile).includes(location.pathname.split("/").pop())) {   // ฝ่าย FM/RO/LM/AH เข้าได้แค่หน้าของฝ่าย
    location.replace("home.html");
    return null;
  }
  if (allowedRoles.length && !allowedRoles.includes(profile.role)) {
    alert("คุณไม่มีสิทธิ์เข้าหน้านี้");
    window.location.href = "dashboard.html";
    return null;
  }
  return profile;
}

// ---------- helper บทบาท ----------
export const canPlan  = (p) => p && ["admin", "planner"].includes(p.role);
export const isAdmin  = (p) => p && p.role === "admin";
// ฝ่ายลูกเรือ (migration_72): เห็นแค่หน้าหลัก ดูอย่างเดียว · ขอแก้ชื่อในตำแหน่งตัวเองได้ → "FM" / "RO" / "LM" / "AH" หรือ null
export const DEPT_ROLES = ["fm", "ro", "lm", "ah"];
export const deptOf   = (p) => p && p.status === "active" && DEPT_ROLES.includes(p.role) ? p.role.toUpperCase() : null;
// หน้าที่ฝ่ายเข้าได้ · FM เห็นหน้าสถานภาพ บ. ด้วย (ขอแก้ได้แบบรออนุมัติ — migration_73)
export const deptPages = (p) => deptOf(p) === "FM" ? ["home.html", "status.html"] : ["home.html"];
