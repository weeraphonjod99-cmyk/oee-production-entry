(() => {
  'use strict';
  if (window.__JRTL_PROCESS_ORDER__) return;
  window.__JRTL_PROCESS_ORDER__ = true;

  // Groups identify machine types, not the verified route of any particular part.
  function group(name) {
    name = String(name || '').trim();
    if (/^(?:[1-9]|1[0-3])\s*#/.test(name)) return 'press';
    if (/^bending\b/i.test(name)) return 'bend';
    if (/^(?:sw|#\s*\d+\s*rw\b)/i.test(name)) return 'weld';
    return 'other';
  }
  const labels = { press: '1 ปั๊ม / Press', bend: '2 พับ / Bending', weld: '3 เชื่อม / Welding', other: 'อื่น ๆ / Other' };
  const style = document.createElement('style');
  style.textContent = `
    .machine-icon-grid .machine-icon-card[data-process-group="press"]{order:1}
    .machine-icon-grid .machine-icon-card[data-process-group="bend"]{order:2}
    .machine-icon-grid .machine-icon-card[data-process-group="weld"]{order:3}
    .machine-icon-grid .machine-icon-card[data-process-group="other"]{order:4}
    .machine-icon-grid .machine-icon-card[data-process-group]::before{content:attr(data-process-label);display:block;grid-column:1/-1;margin:0 0 6px;padding:4px 6px;color:#165a87;background:#eaf5fc;border-radius:5px;font:700 11px/1.3 system-ui,sans-serif}
    #jrtl-process-launch{position:fixed;right:18px;bottom:18px;z-index:5000;padding:11px 15px;background:#14659d;color:#fff;border:1px solid #fff;border-radius:9px;box-shadow:0 3px 12px #19395655;font:700 14px system-ui,sans-serif;cursor:pointer}
    #jrtl-process-dialog{position:fixed;inset:0;z-index:20000;background:#102c48aa;padding:16px;overflow:auto;font:14px system-ui,sans-serif;color:#12395d}
    #jrtl-process-dialog[hidden],#jrtl-process-launch[hidden]{display:none}
    #jrtl-process-dialog .process-panel{max-width:900px;margin:4vh auto;background:white;border-radius:12px;padding:20px;box-shadow:0 8px 32px #1235}
    #jrtl-process-dialog .process-head{display:flex;justify-content:space-between;gap:12px;align-items:start}
    #jrtl-process-dialog h2{margin:0 0 8px}#jrtl-process-dialog p{line-height:1.5}
    #jrtl-process-dialog button{border:1px solid #a9cbe5;border-radius:7px;background:#f3f9fd;color:#124d78;padding:9px 12px;cursor:pointer;font:inherit}
    #jrtl-process-dialog form{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0}#jrtl-process-dialog input{flex:1;min-width:180px;border:1px solid #a9cbe5;border-radius:7px;padding:9px;font:inherit}
    #jrtl-process-dialog .process-stages{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
    #jrtl-process-dialog .process-stage{border:1px solid #cbddea;background:#f7fbfe;border-radius:8px;padding:12px;min-width:0}
    #jrtl-process-dialog h3{margin:0 0 8px;font-size:15px}#jrtl-process-dialog ul{padding-left:20px;margin:8px 0}#jrtl-process-dialog li{overflow-wrap:anywhere;margin:5px 0}
    #jrtl-process-dialog .process-note{background:#fff8e9;border:1px solid #f3d693;padding:10px;border-radius:7px}
    @media(max-width:650px){#jrtl-process-dialog .process-stages{grid-template-columns:1fr}#jrtl-process-launch{right:10px;bottom:10px}}
  `;
  document.head.append(style);

  const button = document.createElement('button');
  button.id = 'jrtl-process-launch'; button.type = 'button';
  button.textContent = 'ค้นขั้นตอนตาม Part No.';
  button.hidden = true;
  document.body.append(button);
  const dialog = document.createElement('div');
  dialog.id = 'jrtl-process-dialog'; dialog.hidden = true;
  dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'jrtl-process-title');
  dialog.innerHTML = `<div class="process-panel"><div class="process-head"><div><h2 id="jrtl-process-title">ข้อมูลอ้างอิงขั้นตอนตาม Part No.</h2><p>แสดงเครื่องที่เคยพบในข้อมูล master จากประวัติ ณ เวลาจัดทำ</p></div><button type="button" class="process-close" aria-label="ปิด">ปิด ✕</button></div><p class="process-note">ลำดับกลุ่มเครื่อง 1 ปั๊ม → 2 พับ → 3 เชื่อม เป็นแนวทางจัดกลุ่มเท่านั้น ยังไม่ยืนยันเส้นทางผลิตจริง เครื่องหลายเครื่องในกลุ่มเดียวกันเป็นตัวเลือกที่เคยพบ ไม่ได้หมายความว่าต้องผ่านทุกเครื่อง โปรดตรวจสอบใบขั้นตอนผลิตก่อนใช้งาน</p><form><input type="search" aria-label="Part No." placeholder="ระบุ Part No. ให้ครบ" required><button type="submit">ค้นหา / Search</button></form><div class="process-result" aria-live="polite">กรอก Part No. เพื่อดูเครื่องและ Step ที่เคยพบ</div></div>`;
  document.body.append(dialog);
  const input = dialog.querySelector('input');
  const result = dialog.querySelector('.process-result');
  const close = () => { dialog.hidden = true; button.focus(); };
  button.addEventListener('click', () => { dialog.hidden = false; input.focus(); });
  dialog.querySelector('.process-close').addEventListener('click', close);
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  dialog.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });

  let dataPromise;
  function data() {
    if (!dataPromise) dataPromise = fetch('./production-process-history.json').then(r => { if (!r.ok) throw Error('โหลดข้อมูลไม่สำเร็จ'); return r.json(); }).catch(err => { dataPromise = null; throw err; });
    return dataPromise;
  }
  const text = (tag, value) => { const el = document.createElement(tag); el.textContent = value; return el; };
  dialog.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    const key = input.value.trim().replace(/\s+/g, ' ').toUpperCase();
    if (!key) return;
    result.textContent = 'กำลังโหลดข้อมูล...';
    try {
      const entries = (await data()).parts[key] || [];
      result.replaceChildren(text('p', `Part No. ${key} · ${entries.length ? 'เครื่องที่เคยพบ' : 'ไม่พบในข้อมูลประวัติที่มี'}`));
      if (!entries.length) return;
      const stages = document.createElement('div'); stages.className = 'process-stages';
      for (const category of ['press', 'bend', 'weld', 'other']) {
        const matches = entries.filter(row => group(row[0]) === category);
        if (category === 'other' && !matches.length) continue;
        const section = document.createElement('section'); section.className = 'process-stage';
        section.append(text('h3', labels[category]));
        if (!matches.length) section.append(text('p', 'ยังไม่พบข้อมูลในประวัติ'));
        else {
          const list = document.createElement('ul');
          for (const [machine, step, product] of matches) list.append(text('li', `${machine} · Step ${step || '-'}${product ? ` · ${product}` : ''}`));
          section.append(list);
        }
        stages.append(section);
      }
      result.append(stages, text('p', 'ไม่พบข้อมูลในกลุ่มใด ไม่ได้หมายความว่าไม่ต้องทำขั้นตอนนั้น'));
    } catch (_) { result.textContent = 'โหลดข้อมูลอ้างอิงไม่สำเร็จ กรุณาลองค้นหาอีกครั้ง'; }
  });

  function update() {
    const menu = document.querySelector('.employee-machine-menu');
    const hidden = !menu || !menu.getClientRects().length;
    if (button.hidden !== hidden) button.hidden = hidden;
    if (!menu) return;
    menu.querySelectorAll('.machine-icon-grid .machine-icon-card').forEach(card => {
      const name = card.querySelector('.machine-card-name')?.textContent?.trim();
      if (!name) return;
      const category = group(name);
      if (card.dataset.processGroup !== category) card.dataset.processGroup = category;
      if (card.dataset.processLabel !== labels[category]) card.dataset.processLabel = labels[category];
    });
  }
  let pending = false;
  const schedule = () => { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; update(); }); } };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
  update();
})();

