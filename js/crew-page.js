import { requireAuth, canPlan } from "./auth.js";
import { renderTopbar } from "./ui.js";
import { loadCrew, addCrew, updateCrew, deleteCrew, loadMonthlyStats, loadLastFlown } from "./crew.js";
import { QUALS, QUAL_COLORS, qualStyle, fmtPhone } from "./missions.js";

const profile = await requireAuth();
if (profile) {
  renderTopbar(profile);
  initRegistry(canPlan(profile));
}

function initRegistry(planner) {
  const $ = id => document.getElementById(id);
  const escape = value => String(value ?? "").replace(/[&<>"']/g, ch =>
    ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[ch]);
  const paths = {
    search:"M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
    user:"M15 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 21v-2q0-5 8-5 3 0 4 1M19 14v7M15.5 17.5h7",
    pen:"M4 16L17 3l4 4-13 13-5 1Z M14 6l4 4", tick:"M5 12l5 5 9-10",
    trash:"M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7",
    x:"M5 5l14 14M19 5L5 19", lock:"M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3",
    plus:"M12 5v14M5 12h14", prev:"M15 6l-6 6 6 6", next:"M9 6l6 6-6 6"
  };
  const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>`;
  document.querySelectorAll("[data-icon]").forEach(el => el.innerHTML = icon(el.dataset.icon));

  const secondary = ["นบ.ราชฯ 1", "นบ.ราชฯ 2", "นบ.ลองเครื่อง"];
  const types = ["500", "600"];
  const month = $("month");
  const now = new Date();
  const iso = [now.getFullYear(), now.getMonth()+1, now.getDate()].map(n => String(n).padStart(2, "0")).join("-");
  month.value = iso.slice(0, 7);
  const shortDate = new Intl.DateTimeFormat("th-TH", { day:"numeric", month:"short", year:"2-digit" });
  const fullDate = new Intl.DateTimeFormat("th-TH", { day:"numeric", month:"short", year:"numeric" });
  const longMonth = new Intl.DateTimeFormat("th-TH", { month:"long", year:"numeric" });
  let crew = [], stats = {}, page = 1, request = 0;
  let contactOk = true, secondaryOk = false;

  function dateCell(c, type) {
    if (!c[`can_fly_${type}`]) return '<span class="date na">บินไม่ได้</span>';
    const date = c[`last_${type}_date`];
    if (!date) return '<span class="date crit">ไม่มีข้อมูล</span>';
    const days = Math.floor((Date.parse(iso) - Date.parse(date)) / 86400000);
    const state = days >= 90 ? "crit" : days >= 60 ? "warn" : "ok";
    return `<span class="date ${state}">${shortDate.format(new Date(date+"T00:00:00"))}</span>
      <small>${days < 0 ? "วันที่ในอนาคต" : days === 0 ? "วันนี้" : days+" วัน"}</small>`;
  }

  function visibleCrew() {
    const q = $("query").value.trim().toLowerCase();
    const qual = $("qual").value, state = $("state").value;
    return crew.filter(c =>
      (!q || [c.code, c.full_name, c.last_name, c.callsign].join(" ").toLowerCase().includes(q)) &&
      (!qual || c.position === qual || c.secondary_quals?.includes(qual)) &&
      (!state || c.active === (state === "on")));
  }

  function row(c) {
    const s = stats[c.id];
    const name = escape([c.full_name, c.last_name].filter(Boolean).join(" "));
    const color = QUALS.includes(c.position) ? qualStyle(c.position) : "";
    return `<tr>
      <td><strong>${name}</strong><small>${escape(c.code)}</small></td>
      <td><strong class="callsign">${escape(c.callsign || "—")}</strong><small>${escape(fmtPhone(c.phone) || "—")}</small></td>
      <td data-label="คุณวุฒิหลัก"><span class="badge" style="${color}">${escape(c.position || "—")}</span></td>
      <td data-label="คุณวุฒิรอง">${c.secondary_quals?.map(escape).join("<br>") || "—"}</td>
      ${types.map(t => `<td data-label="บิน ${t} ล่าสุด">${dateCell(c,t)}</td>`).join("")}
      <td data-label="ประจำเดือน"><strong>${(s?.hours || 0).toFixed(1)} ชม.</strong><small>${s?.flights || 0} เที่ยวบิน</small></td>
      <td class="${c.active ? "enabled" : "disabled"}">${c.active ? "ใช้งาน" : "ปิดใช้งาน"}</td>
      ${planner ? `<td><button class="btn edit" data-edit="${escape(c.id)}" aria-label="แก้ไข ${name}">${icon("pen")}แก้ไข</button></td>` : ""}
    </tr>`;
  }

  function render(focusId) {
    if ($("rows").inert) return;
    const list = visibleCrew();
    const size = Number($("size").value) || list.length || 1;
    const pages = Math.max(1, Math.ceil(list.length / size));
    const index = list.findIndex(c => c.id === focusId);
    if (index >= 0) page = Math.floor(index / size) + 1;
    page = Math.max(1, Math.min(page, pages));
    const start = (page - 1) * size;
    $("count").textContent = `${crew.length} คน`;
    $("range").textContent = list.length ? `แสดง ${start+1}–${Math.min(start+size,list.length)} จาก ${list.length} คน` : "0 คน";
    $("page").textContent = `${page} / ${pages}`;
    $("prev").disabled = page === 1;
    $("next").disabled = page === pages;
    $("rows").innerHTML = list.slice(start, start+size).map(row).join("") ||
      `<tr><td colspan="${planner ? 9 : 8}">${crew.length ? "ไม่พบรายชื่อที่ตรงกับเงื่อนไข" : "ยังไม่มีรายชื่อนักบิน"}</td></tr>`;
  }

  async function refresh(savedCode) {
    const token = ++request;
    if (!month.value) month.value = iso.slice(0,7);
    const [year, m] = month.value.split("-").map(Number);
    $("monthLabel").textContent = longMonth.format(new Date(year,m-1,1));
    $("rows").innerHTML = '<tr><td colspan="9">กำลังโหลด…</td></tr>';
    $("loadError").hidden = true;
    $("add").disabled = true;
    $("rows").inert = true;
    try {
      const strict = {strict:true};
      const [list, totals, flown] = await Promise.all([
        loadCrew(true, strict), loadMonthlyStats(year, m-1, strict), loadLastFlown(iso, strict)
      ]);
      if (token !== request) return;
      contactOk = !list.length || "last_name" in list[0];
      secondaryOk = !list.length || "secondary_quals" in list[0];
      const selected = $("qual").value;
      $("qual").length = 1;
      const options = secondaryOk ? [...QUALS,...secondary] : QUALS;
      options.forEach(q => $("qual").add(new Option(q, q)));
      $("qual").value = options.includes(selected) ? selected : "";
      stats = totals;
      crew = list;
      for (const c of crew) {
        for (const t of types) {
          const key = `last_${t}_date`;
          // ใช้วันที่ใหม่กว่าระหว่างทะเบียนกับภารกิจที่จัดบินจริง
          c[key] = [c[key],flown[c.id]?.[t]].filter(Boolean).sort().pop()?.slice(0,10) || null;
          c[`can_fly_${t}`] ??= true;
        }
      }
      $("rows").inert = false;
      render(crew.find(c => c.code === savedCode)?.id);
      $("add").disabled = false;
    } catch (err) {
      if (token !== request) return;
      console.error(err);
      $("loadError").hidden = false;
      $("rows").replaceChildren();
    }
  }

  $("actions").hidden = $("add").hidden = !planner;
  $("query").oninput = $("state").onchange = $("qual").onchange = $("size").onchange = () => {
    page = 1;
    render();
  };
  $("prev").onclick = () => { page--; render(); };
  $("next").onclick = () => { page++; render(); };
  month.onchange = $("retry").onclick = () => refresh();
  refresh();
  if (!planner) return;
  const dialog = $("editor"), form = $("pilot"), f = form.elements;
  let editing = null, initial, busy = false, toastTimer;
  $("positions").innerHTML = QUALS.map(q => {
    const {bg,fg} = QUAL_COLORS[q];
    return `<label class="choice" style="--bg:${bg};--fg:${fg}"><input type="radio" name="position" value="${q}" required><i>${icon("tick")}</i>${q}</label>`;
  }).join("");
  $("secondary").innerHTML = secondary.map(q =>
    `<label class="choice"><input type="checkbox" name="secondary_quals" value="${q}">${q}</label>`).join("");
  $("currency").innerHTML = types.map(t => `<div class="aircraft">
    <label><input type="checkbox" name="can_fly_${t}" checked>บิน ${t} ได้</label>
    <label>บินล่าสุด<span class="dateInput"><input type="date" name="last_${t}_date" aria-label="บิน ${t} ล่าสุด"><span aria-hidden="true"></span></span></label>
    </div>`).join("");
  const choices = Array.from(f.secondary_quals);
  function fields() {
    const values = {
      code:f.code.value.trim(), full_name:f.full_name.value.trim(), position:f.position.value,
      active:f.active.checked
    };
    if (contactOk) {
      values.callsign = f.callsign.value.trim() || null;
      values.last_name = f.last_name.value.trim() || null;
      values.phone = fmtPhone(f.phone.value) || null;
    }
    if (secondaryOk) values.secondary_quals = choices.filter(el => el.checked).map(el => el.value);
    for (const t of types) {
      values[`can_fly_${t}`] = f[`can_fly_${t}`].checked;
      values[`last_${t}_date`] = f[`last_${t}_date`].value || null;
    }
    return values;
  }
  function sync() {
    const values = fields();
    const n = values.secondary_quals?.length || 0;
    $("total").textContent = `${n} / 2`;
    choices.forEach(el => el.disabled = !secondaryOk || (n >= 2 && !el.checked));
    for (const t of types) {
      const date = f[`last_${t}_date`];
      date.disabled = !f[`can_fly_${t}`].checked;
      date.nextElementSibling.textContent = date.value ? fullDate.format(new Date(date.value+"T00:00:00")) : "เลือกวันที่";
    }
    $("activeLabel").textContent = values.active ? "ใช้งาน" : "ปิดใช้งาน";
    $("save").disabled = busy || !values.code || !values.full_name || !values.position || n > 2;
  }
  function openEditor(c) {
    if (dialog.open || busy) return;
    editing = c;
    form.reset();
    $("error").textContent = "";
    $("editorTitle").textContent = c ? "แก้ไขข้อมูลนักบิน" : "เพิ่มนักบิน";
    $("subtitle").textContent = c ? [[c.full_name,c.last_name].filter(Boolean).join(" "),c.callsign].filter(Boolean).join(" • ") : "กรอกข้อมูลนักบินใหม่ในทะเบียน   •   * จำเป็นต้องกรอก";
    $("addIcon").hidden = !!c;
    $("editIcon").hidden = $("remove").hidden = $("unlock").hidden = !c;
    $("save").innerHTML = c ? `${icon("tick")}บันทึกการแก้ไข` : `${icon("plus")}เพิ่มนักบิน`;
    for (const key of ["code","full_name","last_name","callsign","position"]) f[key].value = c?.[key] || "";
    f.code.readOnly = !!c;
    f.phone.value = fmtPhone(c?.phone);
    for (const key of ["last_name","phone","callsign"]) f[key].disabled = !contactOk;
    $("compat").textContent = [
      !contactOk && "ข้อมูลติดต่อยังไม่พร้อมใช้ (migration 52)",
      !secondaryOk && "ยังบันทึกคุณวุฒิรองไม่ได้ ต้องอัปเดตฐานข้อมูล (migration 71)"
    ].filter(Boolean).join(" · ");
    choices.forEach(el => el.checked = c?.secondary_quals?.includes(el.value) || false);
    for (const t of types) {
      f[`can_fly_${t}`].checked = c?.[`can_fly_${t}`] ?? true;
      f[`last_${t}_date`].value = c?.[`last_${t}_date`] || "";
    }
    f.active.checked = c?.active ?? true;
    sync();
    initial = JSON.stringify(fields());
    dialog.showModal();
    dialog.querySelector(".content").scrollTop = 0;
    (c ? f.full_name : f.code).focus({preventScroll:true});
  }
  $("add").onclick = () => openEditor(null);
  $("rows").onclick = e => {
    const button = e.target.closest("[data-edit]");
    const c = button && crew.find(item => String(item.id) === button.dataset.edit);
    if (c) openEditor(c);
  };
  $("unlock").onclick = () => {
    if (!confirm("รหัสใช้ระบุตัวนักบิน หากเปลี่ยนยศหรือชื่อให้คงรหัสเดิมไว้ ต้องการแก้รหัสหรือไม่?")) return;
    f.code.readOnly = false;
    $("unlock").hidden = true;
    f.code.focus();
  };
  form.oninput = form.onchange = () => { $("error").textContent = ""; sync(); };
  const dirty = () => dialog.open && initial !== JSON.stringify(fields());
  window.addEventListener("beforeunload", e => {
    if (dirty() || busy) { e.preventDefault(); e.returnValue = true; }
  });
  async function close() {
    dialog.classList.add("closing");
    form.inert = true;
    await Promise.allSettled(dialog.getAnimations().map(animation => animation.finished));
    dialog.close();
    form.inert = false;
    dialog.classList.remove("closing");
  }
  function cancel() {
    if (busy || form.inert) return;
    if (!dirty() || confirm("ยังไม่ได้บันทึก ต้องการละทิ้งการเปลี่ยนแปลงหรือไม่?")) close();
  }
  $("cancel").onclick = $("closeEditor").onclick = cancel;
  dialog.oncancel = e => { e.preventDefault(); cancel(); };
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) cancel();
  };
  async function commit(remove) {
    if (busy || form.inert || !dialog.open) return;
    const values = fields();
    if (remove) {
      if (!editing || !confirm(`ลบ ${editing.full_name} (${editing.code}) และชั่วโมงบินสะสมทั้งหมดของคนนี้หรือไม่?\nถ้าย้ายหรือเกษียณให้ปิดใช้งานแทน`)) return;
    } else if ($("save").disabled || !form.reportValidity()) return;
    busy = form.inert = true;
    const action = remove ? $("remove") : $("save");
    const label = action.innerHTML;
    action.textContent = remove ? "กำลังลบ…" : "กำลังบันทึก…";
    try {
      const error = remove ? await deleteCrew(editing.id)
        : editing ? await updateCrew(editing.id, values) : await addCrew(values);
      if (error) throw error;
      await close();
      $("notice").textContent = remove ? "ลบนักบินแล้ว" : editing ? "บันทึกการแก้ไขแล้ว" : `เพิ่ม ${values.full_name} แล้ว`;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => $("notice").textContent = "", 3000);
      if (!editing) $("query").value = $("state").value = $("qual").value = "";
      await refresh(remove ? null : values.code);
    } catch (error) {
      $("error").textContent = error.code === "23505" || /duplicate/i.test(error.message)
        ? "รหัสนี้ถูกใช้แล้ว หากเป็นคนเดิมให้แก้ไขในทะเบียน"
        : (remove ? "ลบไม่สำเร็จ " : "บันทึกไม่สำเร็จ ") + error.message;
    } finally {
      busy = form.inert = false;
      action.innerHTML = label;
      sync();
    }
  }
  form.onsubmit = e => { e.preventDefault(); commit(false); };
  $("remove").onclick = () => commit(true);
}
