// =====================================================================
//  supabase.js — ตั้งค่าการเชื่อมต่อ Supabase
//  • เปิดจากเว็บจริง (*.github.io)  → ฐานจริง (PROD)
//  • เปิดจากเครื่อง (localhost) → DEV ถ้าตั้งค่าไว้ · ไม่งั้นใช้ฐานจริง + ป้ายแดง "ฐานจริง" ที่แถบเมนู
//  anon key เปิดเผยได้ปลอดภัย เพราะ RLS คุมสิทธิ์อยู่ที่ฐานข้อมูล
//  ห้ามใส่ service_role key ในไฟล์นี้เด็ดขาด
//  เพิ่ม/เปลี่ยนโปรเจกต์ → แก้ CSP (connect-src / img-src / media-src) ในทุกหน้า .html ด้วย
// =====================================================================

// กันหน้าเว็บถูกฝังใน iframe ของเว็บอื่น (clickjacking · รายงานความปลอดภัย F-06)
//  GitHub Pages ตั้ง header frame-ancestors ไม่ได้ และ <meta> CSP ใช้ frame-ancestors ไม่ได้ → ตรวจด้วยสคริปต์
//  ไฟล์นี้ถูก import ทุกหน้า (รวมหน้า login) จึงครอบคลุมทั้งระบบ
if (window.top !== window.self) {
  document.documentElement.style.visibility = "hidden";
  try { window.top.location.replace(window.location.href); } catch { /* ต่างโดเมน → ซ่อนหน้าไว้ */ }
}

const PROD = {
  url: "https://iljapjszrjuzjjbtxctu.supabase.co",
  key: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlsamFwanN6cmp1empqYnR4Y3R1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkxMTAwODksImV4cCI6MjEwNDY4NjA4OX0.2SLAx19gCIgIPooZp9TdAGa5ShbZNlcGtaIP4LV6ppg",
};
// โปรเจกต์ DEV (ข้อมูลสมมติ) — ดูวิธีตั้งใน CONTRIBUTING.md
const DEV = {
  url: "",
  key: "",
};

export const IS_PROD = /\.github\.io$/.test(location.hostname);   // เปิดจากเว็บจริง
// เปิดจากเครื่อง (localhost): ใช้ DEV ถ้าตั้งไว้ · ยังไม่ตั้ง → ใช้ฐานจริง (แถบเมนูขึ้นป้ายแดงเตือน)
export const DB_ENV = IS_PROD ? "prod" : (DEV.url && DEV.key ? "dev" : "prod-local");
const CFG = DB_ENV === "dev" ? DEV : PROD;
export const SUPABASE_URL = CFG.url;
export const SUPABASE_ANON_KEY = CFG.key;           // anon key เปิดเผยได้ (สิทธิ์จริงคุมด้วย RLS) · export ให้ลบภารกิจตอนปิดหน้า (missions.js)

// โหลด SDK จาก CDN แบบ ESM แล้ว export client ให้ไฟล์อื่นใช้
// pin เวอร์ชันแน่นอน (กัน CDN ส่งโค้ดใหม่ที่ไม่ได้ตรวจมาแทน) — อัปเดตเมื่อจำเป็นเท่านั้น
// ไลบรารีเก็บในระบบเอง (vendor/) — ไม่โหลดจาก CDN ภายนอก (ดู vendor/README.md)
import { createClient } from "../vendor/supabase-js-2.117.2.mjs";
import { netFetch } from "./net.js";

// กลับจาก Google โดยไม่สำเร็จ (กดยกเลิก / ถูกปฏิเสธ) → error มากับ URL · อ่านก่อน createClient เพราะไลบรารีอาจล้าง URL
export const LOGIN_ERROR = /[?#&]error=/.test(location.search + location.hash);

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  global: { fetch: netFetch },
});

// URL ที่ให้ Google เด้งกลับหลังล็อกอิน (ต้องตรงกับที่ตั้งใน Supabase → Auth → URL config)
export const REDIRECT_URL = window.location.origin + window.location.pathname.replace(/[^/]+$/, "") + "home.html";
