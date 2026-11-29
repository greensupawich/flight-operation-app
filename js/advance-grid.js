// =====================================================================
//  advance-grid.js — อ่าน "ตาราง" จาก PDF ภารกิจล่วงหน้า (ส่งออกจาก Excel) ด้วย pdf.js
//   • เส้นตาราง = สี่เหลี่ยมบาง ๆ (constructPath → rectangle) → หาเส้นคอลัมน์ + เส้นแบ่งแถว
//   • ข้อความแต่ละชิ้นลงช่อง (แถว × คอลัมน์) ตามตำแหน่ง
//   • กฎไฮไลต์อัตโนมัติ: คอลัมน์ 2 = ๖๐๓ · คอลัมน์ 3 หรือ 6 มี "บ.ล.๑๖" (รวม บ.ล.๑๖ ก)
//  ใช้ได้ทั้งในเบราว์เซอร์ (advance.html) และ Node (ทดสอบ) — ไม่แตะ DOM
// =====================================================================

// เทียบข้อความ: ตัดช่องว่าง + เลขไทย → อารบิก
export const normTxt = (s) => String(s ?? "").replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0E50)).replace(/\s+/g, "");

// กฎอัตโนมัติ (cells = ข้อความทีละคอลัมน์ · index 0 = คอลัมน์ 1)
export function isAutoRow(cells) {
  const c = (i) => normTxt(cells[i]);
  return c(1).includes("603") || c(2).includes("บ.ล.16") || c(5).includes("บ.ล.16");
}

// ลายเซ็นแถว (ใช้จำการ mark/ลบเอง ข้ามไฟล์ที่อัปใหม่ได้ ถ้าแถวเดิมยังอยู่) = หัววันที่ + ข้อความทุกช่อง
//  ไม่รวมคอลัมน์ 1 (ลำดับที่) — แทรกแถวใหม่ข้างบนแล้วเลขเลื่อน การ mark ของแถวเดิมยังอยู่
export const rowSig = (dateLabel, cells) => normTxt(dateLabel) + "|" + cells.slice(1).map(normTxt).join("|");

const WEEKDAY = /^วัน(จันทร์|อังคาร|พุธ|พฤหัสบดี|พฤหัส|ศุกร์|เสาร์|อาทิตย์)/;

// ---------- เส้นตารางจาก operator list ----------
function collectRects(ol, OPS) {
  const rects = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3],
                         m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const pt = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]];
  const N = { [OPS.moveTo]: 2, [OPS.lineTo]: 2, [OPS.curveTo]: 6, [OPS.curveTo2]: 4, [OPS.curveTo3]: 4, [OPS.closePath]: 0, [OPS.rectangle]: 4 };
  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i], a = ol.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.transform) ctm = mul(ctm, a);
    else if (fn === OPS.constructPath && a) {
      const [ops, co] = a;
      let k = 0;
      for (const op of ops) {
        if (op === OPS.rectangle) {
          const [x, y, w, h] = co.slice(k, k + 4);
          const p1 = pt(x, y), p2 = pt(x + w, y + h);
          rects.push({ x0: Math.min(p1[0], p2[0]), x1: Math.max(p1[0], p2[0]), y0: Math.min(p1[1], p2[1]), y1: Math.max(p1[1], p2[1]) });
        }
        k += N[op] ?? 0;
      }
    }
  }
  return rects;
}

// รวมค่าที่ใกล้กัน (≤ tol) เป็นค่าเดียว
function cluster(vals, tol) {
  const s = [...vals].sort((a, b) => a - b), out = [];
  for (const v of s) { if (out.length && v - out[out.length - 1].v <= tol) { const o = out[out.length - 1]; o.n++; o.v += (v - o.v) / o.n; } else out.push({ v, n: 1 }); }
  return out.map((o) => o.v);
}

/**
 * วิเคราะห์ 1 หน้า → { cols:[x…], rows:[{ top, bottom, cells:[…], text, isDate }] } (พิกัด PDF: y ขึ้นบน)
 * ไม่พบตาราง → rows = [] (ใช้ได้แค่ดูไฟล์)
 */
export async function analyzePage(page, OPS) {
  const [ol, tc] = await Promise.all([page.getOperatorList(), page.getTextContent()]);
  const rects = collectRects(ol, OPS);

  // เส้นคอลัมน์ = สี่เหลี่ยมแนวตั้งบาง ๆ ที่ยาวรวมกันมาก (ขอบทุกแถวต่อกันเป็นเส้นยาว)
  const vlen = new Map();
  for (const r of rects) {
    const w = r.x1 - r.x0, h = r.y1 - r.y0;
    if (w <= 1.6 && h >= 4) { const x = Math.round((r.x0 + r.x1)); vlen.set(x, (vlen.get(x) || 0) + h); }   // key = 2x (ละเอียด 0.5pt)
  }
  const maxLen = Math.max(0, ...vlen.values());
  const cols = cluster([...vlen].filter(([, l]) => l >= maxLen * 0.3).map(([x]) => x / 2), 3);
  if (cols.length < 3) return { cols: [], rows: [] };
  const near = (x) => cols.some((c) => Math.abs(c - x) <= 2.5);

  // เส้นแบ่งแถว = สี่เหลี่ยมแนวนอนบางที่เริ่ม/จบตรงเส้นคอลัมน์ (กันเส้นขีดเส้นใต้ข้อความ)
  const hs = [];
  for (const r of rects) {
    const w = r.x1 - r.x0, h = r.y1 - r.y0;
    if (h <= 1.6 && w >= 4 && (near(r.x0) || near(r.x1)) && r.x1 > cols[0] && r.x0 < cols[cols.length - 1]) hs.push((r.y0 + r.y1) / 2);
  }
  const ys = cluster(hs, 1.5).sort((a, b) => b - a);          // บนลงล่าง
  const rows = [];
  for (let i = 0; i + 1 < ys.length; i++) {
    if (ys[i] - ys[i + 1] < 4) continue;                       // เส้นคู่ชิดกัน
    rows.push({ top: ys[i], bottom: ys[i + 1], parts: cols.slice(0, -1).map(() => []) });
  }

  for (const it of tc.items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4], y = it.transform[5];
    const row = rows.find((r) => y < r.top && y > r.bottom);
    if (!row) continue;
    let c = 0;
    while (c + 1 < cols.length - 1 && x >= cols[c + 1] - 0.5) c++;
    if (x < cols[0] - 2 || x > cols[cols.length - 1]) continue;
    row.parts[c].push({ x, s: it.str });
  }
  const out = [];
  for (const r of rows) {
    const cells = r.parts.map((p) => p.sort((a, b) => a.x - b.x).map((q) => q.s).join("").replace(/\s+/g, " ").trim());
    const text = cells.filter(Boolean).join(" ");
    if (!text) continue;                                       // แถวว่างไม่ต้องจำ
    out.push({ top: r.top, bottom: r.bottom, cells, text, isDate: WEEKDAY.test(normTxt(text)) });
  }
  return { cols, rows: out };
}
