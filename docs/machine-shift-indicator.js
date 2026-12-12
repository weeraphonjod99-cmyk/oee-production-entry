(() => {
  const api = 'https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec';
  const cache = new Map();
  const queued = new Set();
  let active = 0;
  let shiftKey = '';
  const shift = () => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(part => [part.type, part.value]));
    const hour = Number(parts.hour);
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    const date = hour < 8 ? new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10) : today;
    return { date, code: hour < 8 || hour >= 20 ? 'night' : 'day', key: `${date}|${hour < 8 || hour >= 20 ? 'night' : 'day'}` };
  };
  const machineName = card => card.querySelector('.machine-card-name')?.textContent?.trim() || '';
  const update = (card, count) => {
    const duplicates = card.querySelectorAll('.machine-shift-light');
    duplicates.forEach((item, index) => { if (index > 0) item.remove(); });
    let light = card.querySelector('.machine-shift-light');
    if (count > 0 && !light) {
      light = document.createElement('span');
      light.className = 'machine-shift-light';
      card.querySelector('.machine-card-header')?.append(light);
    }
    if (count > 0) {
      card.classList.add('machine-has-shift-record');
      if (light) {
        light.title = `บันทึกแล้วในกะนี้ ${count} รายการ`;
        light.setAttribute('aria-label', light.title);
      }
    } else {
      card.classList.remove('machine-has-shift-record');
      light?.remove();
    }
  };
  const queue = [];
  const pump = () => {
    while (active < 2 && queue.length) {
      const name = queue.shift();
      queued.delete(name);
      const current = shift();
      active++;
      const url = new URL(api);
      url.searchParams.set('action', 'timeSheetStatus');
      url.searchParams.set('machineName', name);
      url.searchParams.set('date', current.date);
      url.searchParams.set('shift', current.code);
      fetch(url, { cache: 'no-store' }).then(response => response.json()).then(result => {
        if (result.ok === false || !Array.isArray(result.entries) || shift().key !== current.key) return;
        const count = result.entries.length;
        cache.set(`${current.key}|${name}`, { count, fetchedAt: Date.now() });
        document.querySelectorAll('.machine-icon-card').forEach(card => { if (machineName(card) === name) update(card, count); });
      }).catch(() => { /* Keep the last verified status if the Sheet is unavailable. */ }).finally(() => { active--; pump(); });
    }
  };
  const visible = new Set();
  const observer = new IntersectionObserver(entries => {
    const current = shift();
    entries.forEach(entry => {
      if (!entry.isIntersecting) { visible.delete(entry.target); return; }
      visible.add(entry.target);
      const name = machineName(entry.target);
      if (!name) return;
      const saved = cache.get(`${current.key}|${name}`);
      if (saved && Date.now() - saved.fetchedAt < 120000) { update(entry.target, saved.count); return; }
      if (!queued.has(name)) { queued.add(name); queue.push(name); pump(); }
    });
  }, { rootMargin: '300px' });
  const seen = new WeakSet();
  const scan = () => {
    const current = shift();
    if (current.key !== shiftKey) {
      shiftKey = current.key;
      cache.clear();
      document.querySelectorAll('.machine-icon-card').forEach(card => update(card, 0));
    }
    document.querySelectorAll('.machine-icon-card').forEach(card => {
      card.querySelectorAll('.machine-shift-light').forEach((item, index) => { if (index > 0) item.remove(); });
      if (!seen.has(card)) { seen.add(card); observer.observe(card); }
    });
  };
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  window.setInterval(() => {
    scan();
    visible.forEach(card => {
      if (!card.isConnected) { visible.delete(card); return; }
      const name = machineName(card), saved = cache.get(`${shiftKey}|${name}`);
      if (name && (!saved || Date.now() - saved.fetchedAt >= 120000) && !queued.has(name)) {
        queued.add(name); queue.push(name);
      }
    });
    pump();
  }, 30000);
  scan();
})();
