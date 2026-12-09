(() => {
  const DATE_MS = 24 * 60 * 60 * 1000;
  const yesterday = () => {
    const date = new Date(Date.now() - DATE_MS);
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const value = key => parts.find(part => part.type === key)?.value || '';
    return `${value('year')}-${value('month')}-${value('day')}`;
  };
  const text = node => (node?.textContent || '').replace(/\s+/g, ' ').trim();
  const parseNumber = value => { if (!value || value.includes('—')) return null; const parsed = Number(value.replace(/[^0-9.-]/g, '')); return Number.isFinite(parsed) ? parsed : null; };
  const hours = minutes => `${(Math.max(Number(minutes) || 0, 0) / 60).toLocaleString('th-TH', { maximumFractionDigits: 2 })} ชั่วโมง`;
  const machineOrder = ['1# OCP-80T', '2# MHS-80T', '3# OCP-110T', '4# SN1-110T', '5# OCP-110T', '6# STD-150T', '7# GTX-300T', '8# GTX-500T', '9# OCP-110T', '10# OCP-260 T', '11# 200T', '12# 200T', '13# 110T', 'Bending #1', 'Bending #2', 'SW4 NMS', 'SW5 CU', 'SW6 NLC', 'SW7 LC/NLC BOX', 'SW8 Door LC', 'Riveting', 'Tapping', 'RV1', 'RV2', '#1 RW', '#2 RW', '#3 RW', 'SW1# spot', 'SW#2 Spot', 'SW#3 Spot', '#8 Rubber Cap', 'CNC-C1', 'CNC-C2', 'CNC-C3', 'CNC-C4', 'CNC-C5', 'CNC-C6', 'CNC-C7', 'CNC-C8'];
  const machineRank = new Map(machineOrder.map((name, index) => [name.toLocaleLowerCase('en'), index]));
  const compareMachineOrder = (a, b) => (machineRank.get(a.trim().toLocaleLowerCase('en')) ?? Number.MAX_SAFE_INTEGER) - (machineRank.get(b.trim().toLocaleLowerCase('en')) ?? Number.MAX_SAFE_INTEGER) || a.localeCompare(b, 'en', { numeric: true });
  const machineAliases = new Map([
    ['sw4 nms/cu box', 'sw4 nms'], ['sw4 nmscu box', 'sw4 nms'],
    ['sw5 cu cover', 'sw5 cu'], ['sw6 nlc door', 'sw6 nlc'],
    ['sw7 lc /nlc box', 'sw7 lc/nlc box'], ['sw7 lc nlc box', 'sw7 lc/nlc box'],
    ['sw8 lc door', 'sw8 door lc'],
  ]);
  const machineIdentity = name => {
    const key = name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
    return machineAliases.get(key) || key;
  };
  const machineDisplayName = name => machineOrder.find(candidate => machineIdentity(candidate) === machineIdentity(name)) || name.trim();
  const legacyWorkbookId = '1-3RKcRJC_ENe-xCWMIYYHqYYaKj0cyCG8n-MwMWQMXM';
  const legacyMachineSheets = [
    { gid: '404631856', sheet: 'SW1 spot', machine: 'SW1# spot' },
    { gid: '90445431', sheet: 'SW2 Spot', machine: 'SW#2 Spot' },
    { gid: '583291677', sheet: 'SW3 Spot', machine: 'SW#3 Spot' },
    { gid: '697535372', sheet: 'SW4 NMS/CU BOX', machine: 'SW4 NMS/CU BOX' },
    { gid: '548888982', sheet: 'SW5 CU COVER', machine: 'SW5 CU' },
    { gid: '1743882717', sheet: 'SW6 Door NLC', machine: 'SW6 NLC' },
    { gid: '2100679686', sheet: 'SW7 LC/NLC BOX', machine: 'SW7 LC/NLC BOX' },
    { gid: '665034969', sheet: 'SW8 Door LC', machine: 'SW8 Door LC' },
  ];
  let legacyRowsCache = null;
  let legacyRowsCacheAt = 0;
  let legacyRowsPromise = null;
  const columnName = index => {
    let value = index + 1, name = '';
    while (value) { const remainder = (value - 1) % 26; name = String.fromCharCode(65 + remainder) + name; value = Math.floor((value - 1) / 26); }
    return name;
  };
  const legacyNumber = value => {
    const number = Number(String(value ?? '').replace(/,/g, '').trim());
    return Number.isFinite(number) ? number : 0;
  };
  const parseLegacySheet = (html, sheet) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const table = [...doc.querySelectorAll('table')].find(node => node.querySelector('th[id^="' + sheet.gid + 'R"]'));
    if (!table) return [];
    const coordinateRow = [...table.querySelectorAll('tr')].find(row => row.querySelector('th[id^="' + sheet.gid + 'C"]'));
    if (!coordinateRow) return [];
    const coordinates = [...coordinateRow.querySelectorAll('th[id^="' + sheet.gid + 'C"]')].map(cell => {
      const match = (cell.id || '').match(/C(\d+)$/);
      return match ? columnName(Number(match[1])) : '';
    });
    const output = [];
    for (const row of table.querySelectorAll('tr')) {
      const rowHeader = [...row.querySelectorAll(':scope > th')].find(cell => (cell.id || '').startsWith(sheet.gid + 'R'));
      if (!rowHeader) continue;
      const cells = [...row.children].filter(cell => cell.tagName === 'TD' && !cell.classList.contains('freezebar-cell'));
      const values = {};
      coordinates.forEach((column, index) => { if (column && cells[index]) values[column] = text(cells[index]); });
      const date = values.H || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const good = legacyNumber(values.AE), ng = legacyNumber(values.AF), test = legacyNumber(values.AG);
      const total = values.AH === undefined ? good + ng + test : legacyNumber(values.AH);
      if (total <= 0) continue;
      const normal = legacyNumber(values.V), totalMinutes = legacyNumber(values.AM);
      const shift = values.I === '白' ? 'กะเช้า / Day' : values.I === '夜' ? 'กะดึก / Night' : (values.I || 'ไม่ระบุกะ');
      const losses = [
        ['เปลี่ยนรุ่น', values.W], ['ตรวจสอบ', values.X], ['ซ่อมเครื่อง', values.Y],
        ['ซ่อมแม่พิมพ์', values.Z], ['เปลี่ยนวัตถุดิบ', values.AA], ['หยุดฉุกเฉิน', values.AB],
        ['ประชุม/เปลี่ยนกะ', values.AC], ['หยุดตามแผน', values.AD],
      ].map(([label, value]) => ({ label, minutes: legacyNumber(value) })).filter(loss => loss.minutes > 0);
      output.push({
        date, shift, machine: sheet.machine,
        part: [values.J, values.K, 'Step -'].filter(Boolean).join(' · '),
        count: '1', output: total,
        target: legacyNumber(values.AK) > 0 ? legacyNumber(values.AK) : null,
        runningMinutes: normal,
        stopMinutes: Math.max(0, totalMinutes - normal),
        losses, timeText: 'เดิน ' + normal + ' นาที · หยุด ' + Math.max(0, totalMinutes - normal) + ' นาที',
        recorder: values.AU || '', targetReason: '', source: 'legacy-machine-sheet',
      });
    }
    return output;
  };
  const loadLegacyRows = async () => {
    if (legacyRowsCache && Date.now() - legacyRowsCacheAt < 60000) return legacyRowsCache;
    if (legacyRowsPromise) return legacyRowsPromise;
    legacyRowsPromise = Promise.all(legacyMachineSheets.map(async sheet => {
      const url = 'https://docs.google.com/spreadsheets/d/' + legacyWorkbookId + '/htmlview/sheet?headers=true&gid=' + sheet.gid + '&_=' + Date.now();
      try {
        const response = await fetch(url, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) });
        if (!response.ok) return [];
        return parseLegacySheet(await response.text(), sheet);
      } catch { return []; }
    })).then(groups => {
      legacyRowsCache = groups.flat();
      legacyRowsCacheAt = Date.now();
      return legacyRowsCache;
    }).catch(() => {
      legacyRowsCache = [];
      legacyRowsCacheAt = Date.now();
      return legacyRowsCache;
    }).finally(() => { legacyRowsPromise = null; });
    return legacyRowsPromise;
  };
  let initializedReport = null;
  let lastRenderKey = "";
  const reportHeading = () => [...document.querySelectorAll('h2,h3')].find(node => text(node).includes('Production Performance Report'));
  const setDate = input => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, yesterday());
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const initialiseFilters = () => {
    if (!reportHeading()) return;
    const dates = [...document.querySelectorAll('input[type="date"]')];
    if (dates.length < 2 || dates.some(input => input.dataset.dailyDefaultApplied === '1')) return;
    dates.slice(0, 2).forEach(input => {
      input.dataset.dailyDefaultApplied = '1';
      setDate(input);
    });
  };
  const selectDetailView = () => {
    const root = document.querySelector('.production-report');
    if (!root) { initializedReport = null; return; }
    if (initializedReport === root) return;
    initializedReport = root;
    const button = [...document.querySelectorAll('.production-report button')].find(node => text(node).includes('รายวัน / By Day'));
    if (button && button.getAttribute('aria-pressed') !== 'true') button.click();
  };
  const findColumn = (headers, pattern) => headers.findIndex(header => pattern.test(text(header)));
  const pendingPdfFrames = new WeakSet();
  const patchDailyPdfPreview = summary => {
    const frame = document.querySelector('iframe[title="รายงานการผลิตประจำวัน"]');
    if (!frame) return;
    const apply = currentSummary => {
      if (!currentSummary || !frame.srcdoc || !frame.srcdoc.includes('<h2>Charts</h2>')) return false;
      const startMarker = '<!--DAILY_CAPACITY_START-->';
      const endMarker = '<!--DAILY_CAPACITY_END-->';
      const style = `.daily-capacity-summary{margin:14px 0;padding:12px;border:1px solid #c8dff3;border-radius:8px;background:#f2f8fd;color:#173b5e;break-inside:avoid}.daily-capacity-heading h4{margin:0 0 4px;font-size:14px}.daily-capacity-heading p,.daily-capacity-note{margin:0;color:#5b7084;font-size:9px;line-height:1.45}.daily-capacity-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:9px 0}.daily-capacity-kpi{display:flex;flex-direction:column;gap:2px;padding:6px;border:1px solid #d4e3ef;border-radius:6px;background:white}.daily-capacity-kpi span,.daily-capacity-kpi small{font-size:8px;color:#526679}.daily-capacity-kpi b{font-size:12px;color:#153d66;overflow-wrap:anywhere}.daily-capacity-kpi.met b,.daily-capacity-result.met{color:#138044}.daily-capacity-kpi.below b,.daily-capacity-result.below{color:#9a6700}.daily-capacity-kpi.unknown b,.daily-capacity-result.unknown{color:#b42318}.daily-capacity-chart-title{margin:9px 0 5px;font-size:10px}.daily-capacity-chart{display:flex;flex-direction:column;gap:3px}.daily-capacity-line{display:grid;grid-template-columns:105px 1fr 105px 70px;align-items:center;gap:6px;min-height:17px;padding:2px 5px;border-radius:4px;background:#fff;break-inside:avoid}.daily-capacity-machine{font-size:8px;overflow-wrap:anywhere}.daily-capacity-plot{position:relative;height:8px;border-radius:5px;background:#e5edf4}.daily-capacity-fill{position:absolute;inset:0 auto 0 0;min-width:2px;border-radius:5px;background:#3986df}.daily-capacity-fill.met{background:#19a45b}.daily-capacity-fill.below{background:#e8b422}.daily-capacity-fill.unknown{background:#e34b4b}.daily-capacity-marker{position:absolute;top:-2px;width:2px;height:12px;background:#173b5e}.daily-capacity-values{font-size:8px;text-align:right;white-space:nowrap}.daily-capacity-result{font-size:8px;text-align:right}.daily-capacity-note{margin-top:6px}`;
      let srcdoc = frame.srcdoc;
      const oldStart = srcdoc.indexOf(startMarker), oldEnd = srcdoc.indexOf(endMarker);
      if (oldStart >= 0 && oldEnd > oldStart) srcdoc = srcdoc.slice(0, oldStart) + srcdoc.slice(oldEnd + endMarker.length);
      srcdoc = srcdoc.replace('<h2>Charts</h2>', startMarker + '<style>' + style + '</style>' + currentSummary.outerHTML + endMarker + '<h2>Charts</h2>');
      if (srcdoc !== frame.srcdoc) frame.srcdoc = srcdoc;
      return true;
    };
    const currentSummary = document.querySelector('.daily-machine-summary .daily-capacity-summary') || summary;
    if (apply(currentSummary)) return;
    // The report generator fills iframe.srcdoc asynchronously after opening the preview.
    if (pendingPdfFrames.has(frame)) return;
    pendingPdfFrames.add(frame);
    let attempts = 0;
    const retry = () => {
      if (!frame.isConnected || attempts++ >= 40) { pendingPdfFrames.delete(frame); return; }
      const latestSummary = document.querySelector('.daily-machine-summary .daily-capacity-summary') || summary;
      if (apply(latestSummary)) { pendingPdfFrames.delete(frame); return; }
      setTimeout(retry, 250);
    };
    setTimeout(retry, 200);
  };
  const render = () => {
    const root = document.querySelector('.production-report');
    if (!root || !reportHeading()) return;
    // Draw from grouped report rows so the chart reflects the visible report table.
    root.querySelector('.pr-machine-chart')?.remove();
    const old = root.querySelector('.daily-machine-summary');
    const activeDetail = [...root.querySelectorAll('.pr-tabs button')].some(button => button.getAttribute('aria-pressed') === 'true' && text(button).includes('รายวัน / By Day'));
    if (!activeDetail) { old?.remove(); return; }
    const table = root.querySelector('.pr-scroll table');
    if (!table) return;
    const headers = [...table.querySelectorAll('thead th')];
    const dateCol = findColumn(headers, /Date/i);
    const shiftCol = findColumn(headers, /Shift/i);
    const machineCol = findColumn(headers, /Machine/i);
    const partCol = findColumn(headers, /Part/i);
    const countCol = findColumn(headers, /Items/i);
    const outputCol = findColumn(headers, /Output/i);
    const timeCol = findColumn(headers, /TOTAL TIME/i);
    const targetCol = headers.findIndex(header => /^เป้าหมาย\s*\/\s*TARGET/i.test(text(header)));
    const lossCol = findColumn(headers, /RECORDED LOSSES/i);
    const statusCol = findColumn(headers, /STATUS AND COMPLETENESS/i);
    if ([dateCol, shiftCol, machineCol, partCol, countCol, outputCol, targetCol].some(index => index < 0)) return;
    const dates = [...document.querySelectorAll('input[type="date"]')].map(input => input.value).filter(Boolean);
    const productionDate = dates.length > 1 && dates[0] !== dates[1] ? `${dates[0]} ถึง ${dates[1]}` : (dates[0] || 'ตามตัวกรองวันที่');
    const shiftSelect = [...root.querySelectorAll('select')].find(select => /กะ|shift/i.test(select.parentElement?.innerText || select.getAttribute('aria-label') || ''));
    const shiftButton = [...document.querySelectorAll('button')].find(button => /ทุกกะ\s*\/\s*All shifts|กะเช้า\s*\/\s*Day|กะดึก\s*\/\s*Night/i.test(text(button)));
    const selectedShift = shiftSelect?.selectedOptions?.[0]?.textContent?.trim() || text(shiftButton) || 'ตามตัวกรองกะ';
    const renderKey = table.innerHTML + JSON.stringify(dates) + selectedShift + '|legacy:' + legacyRowsCacheAt;
    if (old && lastRenderKey === renderKey) { patchDailyPdfPreview(old.querySelector('.daily-capacity-summary')); return; }
    lastRenderKey = renderKey;
    const recorderCol = findColumn(headers, /Recorded By/i);
    const rows = [...table.querySelectorAll('tbody tr')].map(tr => {
      const cells = [...tr.children];
      const timeText = timeCol >= 0 ? text(cells[timeCol]) : '';
      const runningMatch = timeText.match(/เดิน\s*([\d,.]+)/i);
      const runningMinutes = runningMatch ? parseNumber(runningMatch[1]) : null;
      const stopMatch = timeText.match(/หยุด\s*([\d,.]+)/i);
      const stopMinutes = stopMatch ? parseNumber(stopMatch[1]) : null;
      const lossText = lossCol >= 0 ? text(cells[lossCol]) : '';
      const losses = [...lossText.matchAll(/([^:]+?)\s*:\s*([\d,.]+)\s*นาที/g)].map(match => ({ label: match[1].trim(), minutes: parseNumber(match[2]) || 0 })).filter(loss => loss.minutes > 0);
      return { targetReason: statusCol >= 0 ? [...cells[statusCol].querySelectorAll("small")].map(text).filter(s => !/^[\d,]+\s*\//.test(s)).join(" · ") : "", date: text(cells[dateCol]), shift: text(cells[shiftCol]) || selectedShift, recorder: recorderCol >= 0 ? text(cells[recorderCol]) : '', runningMinutes, stopMinutes, losses, timeText, machine: text(cells[machineCol]), part: (cells[partCol]?.innerText || text(cells[partCol])).replace(/\s+/g, ' ').trim(), count: text(cells[countCol]), output: parseNumber(text(cells[outputCol])) || 0, target: parseNumber(text(cells[targetCol])) };
    }).filter(row => row.machine).sort((a, b) => compareMachineOrder(a.machine, b.machine));
    const reportDates = new Set(rows.map(row => row.date));
    const appMachineDates = new Set(rows.map(row => machineIdentity(row.machine) + '|' + row.date));
    const legacySupplement = legacyRowsCache
      ? legacyRowsCache.filter(row => reportDates.has(row.date) && !appMachineDates.has(machineIdentity(row.machine) + '|' + row.date))
      : [];
    rows.push(...legacySupplement);
    rows.sort((a, b) => compareMachineOrder(a.machine, b.machine) || a.date.localeCompare(b.date));
    const legacySupplementCount = legacySupplement.length;
    const section = old || document.createElement('section');
    section.className = 'daily-machine-summary';
    const heading = document.createElement('div'); heading.className = 'daily-machine-heading';
    const title = document.createElement('div');
    title.innerHTML = '<h3>สรุปผลผลิตรายเครื่องและชิ้นงาน / Production by Machine, Part & Shift</h3><p>แยกตามวันที่และกะ · เป้าหมายคำนวณแยกสำหรับแต่ละช่วงผลิต</p>';
    const legend = document.createElement('div'); legend.className = 'daily-machine-legend';
    legend.innerHTML = '<span><i class="daily-actual-key"></i> ผลิตได้ / Actual</span><span><i class="daily-target-key"></i> เป้าหมาย / Target</span>';
    heading.append(title, legend);

    // Include the full machine registry. A machine with no row for this date stays visible with zero output and a no-plan status.
    const registryNames = [
      ...[...document.querySelectorAll('[data-machine-report-select] option')].slice(1).map(option => text(option)),
      ...[...document.querySelectorAll('.machine-card-name')].map(text),
      ...machineOrder,
    ].filter(Boolean);
    const machineTotals = new Map();
    for (const row of rows) {
      const key = machineIdentity(row.machine);
      let total = machineTotals.get(key);
      if (!total) {
        total = { machine: machineDisplayName(row.machine), output: 0, target: 0, targetRows: 0, missingRows: 0, running: 0, stop: 0, noProduction: false };
        machineTotals.set(key, total);
      }
      total.output += row.output;
      if (row.target !== null && row.target > 0) { total.target += row.target; total.targetRows += 1; }
      else total.missingRows += 1;
      total.running += row.runningMinutes || 0;
      total.stop += row.stopMinutes || 0;
    }
    for (const name of registryNames) {
      const key = machineIdentity(name);
      if (!machineTotals.has(key)) machineTotals.set(key, { machine: machineDisplayName(name), output: 0, target: 0, targetRows: 0, missingRows: 0, running: 0, stop: 0, noProduction: true });
    }
    const machineTotalsList = [...machineTotals.values()].sort((a, b) => compareMachineOrder(a.machine, b.machine));
    const actualTotal = rows.reduce((sum, row) => sum + row.output, 0);
    const capacityTotal = machineTotalsList.reduce((sum, machine) => sum + machine.target, 0);
    const runningTotal = rows.reduce((sum, row) => sum + (row.runningMinutes || 0), 0);
    const stopTotal = rows.reduce((sum, row) => sum + (row.stopMinutes || 0), 0);
    const plannedMachines = machineTotalsList.filter(machine => !machine.noProduction);
    const completeTargetMachines = plannedMachines.filter(machine => machine.targetRows > 0 && machine.missingRows === 0).length;
    const summary = document.createElement('section'); summary.className = 'daily-capacity-summary';
    const summaryHeading = document.createElement('div'); summaryHeading.className = 'daily-capacity-heading';
    const summaryTitle = document.createElement('div');
    summaryTitle.innerHTML = '<h4>ประสิทธิภาพและกำลังผลิตรายวัน / Daily Capacity & Performance</h4><p>กำลังผลิตตามแผน = ผลรวมเป้าหมายในรายงาน · ประสิทธิภาพ = ผลผลิตจริง ÷ เป้าหมาย · ไม่ใช่ค่า OEE</p>';
    summaryHeading.append(summaryTitle);
    const kpiGrid = document.createElement('div'); kpiGrid.className = 'daily-capacity-kpis';
    const metric = (labelText, valueText, noteText, tone) => {
      const card = document.createElement('div'); card.className = 'daily-capacity-kpi' + (tone ? ' ' + tone : '');
      const label = document.createElement('span'); label.textContent = labelText;
      const value = document.createElement('b'); value.textContent = valueText;
      const note = document.createElement('small'); note.textContent = noteText;
      card.append(label, value, note); return card;
    };
    const fmtCount = value => value.toLocaleString('th-TH', { maximumFractionDigits: 1 });
    const attainment = capacityTotal > 0 ? actualTotal / capacityTotal * 100 : null;
    const availability = runningTotal + stopTotal > 0 ? runningTotal / (runningTotal + stopTotal) * 100 : null;
    kpiGrid.append(
      metric('ผลผลิตจริง / Actual Output', fmtCount(actualTotal), 'ชิ้น', ''),
      metric('กำลังผลิตตามแผน / Planned Capacity', capacityTotal > 0 ? fmtCount(capacityTotal) : 'ไม่มีข้อมูล', 'ชิ้น · รวมเป้าหมายที่พบ', capacityTotal > 0 ? '' : 'unknown'),
      metric('ประสิทธิภาพเทียบเป้า / Plan Attainment', attainment === null ? 'คำนวณไม่ได้' : attainment.toLocaleString('th-TH', { maximumFractionDigits: 1 }) + '%', attainment === null ? 'ยังไม่มีเป้าหมายให้เทียบ' : actualTotal - capacityTotal >= 0 ? 'ถึงหรือเกินกำลังผลิตตามแผน' : 'ต่ำกว่าแผน ' + fmtCount(capacityTotal - actualTotal) + ' ชิ้น', attainment === null ? 'unknown' : attainment >= 100 ? 'met' : 'below'),
      metric('ความพร้อมตามเวลา / Availability', availability === null ? 'คำนวณไม่ได้' : availability.toLocaleString('th-TH', { maximumFractionDigits: 1 }) + '%', 'เวลาเดินผลิต ÷ (เวลาเดินผลิต + เวลาหยุด)', availability === null ? 'unknown' : '')
    );
    const capacityTitle = document.createElement('h5'); capacityTitle.className = 'daily-capacity-chart-title'; capacityTitle.textContent = 'ผลผลิตจริงเทียบกำลังผลิตตามแผนรายเครื่อง / Actual vs Planned Capacity by Machine';
    const capacityChart = document.createElement('div'); capacityChart.className = 'daily-capacity-chart';
    for (const machine of machineTotalsList) {
      const line = document.createElement('div'); line.className = 'daily-capacity-line';
      const name = document.createElement('b'); name.className = 'daily-capacity-machine'; name.textContent = machine.machine;
      const plot = document.createElement('div'); plot.className = 'daily-capacity-plot';
      const hasTarget = machine.targetRows > 0;
      const scale = Math.max(1, machine.output, machine.target);
      const fill = document.createElement('i'); fill.className = 'daily-capacity-fill';
      fill.style.width = (machine.output / scale * 100) + '%';
      fill.classList.add(machine.noProduction ? 'no-plan' : !hasTarget || machine.missingRows ? 'unknown' : machine.output >= machine.target ? 'met' : 'below');
      plot.append(fill);
      if (hasTarget) { const marker = document.createElement('i'); marker.className = 'daily-capacity-marker'; marker.style.left = (machine.target / scale * 100) + '%'; plot.append(marker); }
      const values = document.createElement('span'); values.className = 'daily-capacity-values';
      values.textContent = fmtCount(machine.output) + ' / ' + (hasTarget ? fmtCount(machine.target) : '—') + ' ชิ้น';
      const result = document.createElement('strong'); result.className = 'daily-capacity-result';
      if (machine.noProduction) {
        result.textContent = 'ไม่มีแผนการผลิต';
        result.classList.add('no-plan');
      } else if (!hasTarget || machine.missingRows) {
        result.textContent = machine.missingRows ? 'เป้าหมายไม่มี/ไม่ครบ' : 'ไม่มีเป้าหมาย';
        result.classList.add('unknown');
      } else {
        const percent = machine.output / machine.target * 100;
        result.textContent = percent.toLocaleString('th-TH', { maximumFractionDigits: 1 }) + '%';
        result.classList.add(machine.output >= machine.target ? 'met' : 'below');
      }
      line.append(name, plot, values, result); capacityChart.append(line);
    }
    if (!machineTotalsList.length) {
      const empty = document.createElement('p'); empty.className = 'daily-capacity-empty'; empty.textContent = 'ไม่มีข้อมูลการผลิตสำหรับวันที่และตัวกรองที่เลือก'; capacityChart.append(empty);
    }
    const note = document.createElement('p'); note.className = 'daily-capacity-note';
    note.textContent = 'สรุปเป้าหมายครบ ' + completeTargetMachines + ' / ' + plannedMachines.length + ' เครื่องที่มีรายการผลิต · สีเขียว = ถึงเป้าหมาย · สีเหลือง = ต่ำกว่าเป้าหมาย · สีแดง = ไม่มีเป้าหมายหรือข้อมูลเป้าไม่ครบ · สีเทา = ไม่มีรายการผลิต/ไม่มีแผนการผลิต' + (legacySupplementCount ? ' · เติมรายการจากแท็บ SW เดิม ' + legacySupplementCount + ' รายการ เมื่อวันนั้นไม่มีบันทึกในระบบหลัก' : '');
    summary.append(summaryHeading, kpiGrid, capacityTitle, capacityChart, note);
    const bars = document.createElement('div'); bars.className = 'daily-machine-bars';
    if (!rows.length) {
      const loading = [...document.querySelectorAll('button')].some(button => /กำลังโหลดประวัติการผลิต/.test(text(button)));
      bars.innerHTML = `<p>${loading ? 'กำลังโหลดประวัติการผลิต…' : 'ไม่มีข้อมูลการผลิตสำหรับวันที่และตัวกรองที่เลือก'}</p>`;
    }
    for (const row of rows) {
      const item = document.createElement('div'); item.className = 'daily-machine-row'; item.tabIndex = 0;
      const label = document.createElement('div'); label.className = 'daily-machine-label';
      const machine = document.createElement('b'); machine.textContent = row.machine;
      const part = document.createElement('span'); part.className = 'daily-part-label'; part.textContent = row.part;
      const count = document.createElement('small'); count.textContent = `${row.count} งาน · ${row.shift || 'ไม่ระบุกะ'}`;
      label.append(machine, part, count);
      const track = document.createElement('div'); track.className = 'daily-machine-track'; track.setAttribute('aria-label', `${row.machine}: ผลิตได้ ${row.output.toLocaleString()} เป้าหมาย ${row.target === null ? 'ไม่มีข้อมูล' : row.target.toLocaleString()}`);
      const scale = Math.max(1, row.output, row.target || 0);
      const fill = document.createElement('div'); fill.className = 'daily-machine-fill'; fill.style.height = `${Math.min(100, row.output / scale * 100)}%`;
      track.append(fill);
      if (row.target !== null) { const marker = document.createElement('i'); marker.className = 'daily-machine-target-marker'; marker.style.bottom = `${Math.min(100, row.target / scale * 100)}%`; track.append(marker); }
      const value = document.createElement('div'); value.className = 'daily-machine-value';
      const actual = document.createElement('b'); actual.textContent = row.output.toLocaleString();
      const target = document.createElement('span'); target.textContent = ` / ${row.target === null ? '—' : row.target.toLocaleString()}`;
      value.append(actual, target);
      const status = document.createElement('strong'); status.className = 'daily-machine-status';
      if (row.target === null || row.target <= 0) { status.textContent = row.targetReason || 'ไม่มีข้อมูลเป้าหมาย'; status.classList.add('unknown'); }
      else { const gap = row.output - row.target; const deltaPercent = Math.abs(gap / row.target * 100); const achievedPercent = row.output / row.target * 100; const fmt = value => value.toLocaleString('th-TH', { maximumFractionDigits: 1 }); status.textContent = Math.abs(gap) < 1e-8 ? 'ถึงเป้าพอดี · 100%' : `${gap > 0 ? 'เกินเป้า' : 'ต่ำกว่าเป้า'} ${fmt(deltaPercent)}% · ทำได้ ${fmt(achievedPercent)}%`; status.classList.add(gap >= 0 ? 'met' : 'below'); }
      const timeBreakdown = [{ label: 'ผลิตปกติ', short: 'ผลิต', minutes: row.runningMinutes || 0, color: '#2f9e62' }, ...row.losses.map(loss => {
        const kind = /inspection|ตรวจสอบ/i.test(loss.label) ? ['ตรวจสอบ', '#8b5cf6']
          : /equipment|machine repair|ซ่อมเครื่อง/i.test(loss.label) ? ['ซ่อมเครื่อง', '#ef4444']
          : /mold repair|ซ่อมแม่พิมพ์/i.test(loss.label) ? ['ซ่อมแม่พิมพ์', '#f97316']
          : /material|วัตถุดิบ/i.test(loss.label) ? ['เปลี่ยนวัตถุดิบ', '#eab308']
          : /unplanned|emergency|หยุดไม่ทราบ/i.test(loss.label) ? ['หยุดฉุกเฉิน', '#dc2626']
          : /meeting|5s|shift change|ประชุม|เปลี่ยนกะ/i.test(loss.label) ? ['ประชุม/เปลี่ยนกะ', '#64748b']
          : /planned|ตามแผน/i.test(loss.label) ? ['หยุดตามแผน', '#0ea5e9']
          : /new model|ทดลองงานใหม่/i.test(loss.label) ? ['ทดลองงานใหม่', '#14b8a6']
          : [loss.label, '#94a3b8'];
        return { label: kind[0], short: kind[0], minutes: loss.minutes, color: kind[1] };
      })];
      const loggedLossMinutes = row.losses.reduce((sum, loss) => sum + loss.minutes, 0);
      const unclassified = Math.max(0, (row.stopMinutes || 0) - loggedLossMinutes);
      if (unclassified > 0) timeBreakdown.push({ label: 'หยุดไม่ระบุสาเหตุ', short: 'หยุดไม่ระบุ', minutes: unclassified, color: '#cbd5e1' });
      const timeTotal = timeBreakdown.reduce((sum, part) => sum + part.minutes, 0);
      const timeSection = document.createElement('div'); timeSection.className = 'daily-machine-time-breakdown';
      const timeTrack = document.createElement('div'); timeTrack.className = 'daily-machine-time-track'; timeTrack.setAttribute('aria-label', 'สัดส่วนเวลาเดินผลิตและเวลาหยุดแยกประเภท');
      for (const part of timeBreakdown.filter(part => part.minutes > 0)) {
        const segment = document.createElement('i'); segment.className = 'daily-machine-time-segment'; segment.style.width = `${timeTotal ? part.minutes / timeTotal * 100 : 0}%`; segment.style.backgroundColor = part.color; segment.title = `${part.label}: ${hours(part.minutes)}`; segment.setAttribute('aria-label', segment.title); timeTrack.append(segment);
      }
      const timeList = document.createElement('div'); timeList.className = 'daily-machine-time-list';
      for (const part of timeBreakdown.filter(part => part.minutes > 0)) {
        const line = document.createElement('span'); const dot = document.createElement('i'); dot.style.backgroundColor = part.color; const label = document.createElement('b'); label.textContent = part.short; const minutes = document.createElement('small'); minutes.textContent = hours(part.minutes); line.append(dot, label, minutes); timeList.append(line);
      }
      if (timeTotal === 0) { const missing = document.createElement('small'); missing.textContent = 'ไม่มีข้อมูลเวลาแยกประเภท'; timeList.append(missing); }
      timeSection.append(timeTrack, timeList);
      const targetValue = row.target === null ? 'ไม่มีข้อมูล' : row.target.toLocaleString('th-TH', { maximumFractionDigits: 1 });
      const percentValue = row.target > 0 ? `${(row.output / row.target * 100).toLocaleString('th-TH', { maximumFractionDigits: 1 })}%` : 'คำนวณไม่ได้';
      const tooltipText = [
        `วันที่ผลิต: ${row.date}`,
        `กะ: ${row.shift}`,
        `เครื่อง: ${row.machine}`,
        `ชิ้นงาน / หมายเลขงาน: ${row.part || 'ไม่ระบุ'}`,
        `จำนวนงาน: ${row.count || 'ไม่ระบุ'}`,
        `ผู้บันทึก: ${row.recorder || 'ไม่ระบุ'}`,
        `ผลิตได้ (Output): ${row.output.toLocaleString()}`,
        `เป้าหมาย: ${targetValue}`,
        `ผลเทียบเป้าหมาย: ${percentValue}`,
        `ส่วนต่างจากเป้าหมาย: ${row.target > 0 ? (row.output === row.target ? 'ถึงเป้าพอดี' : `${row.output > row.target ? 'เกินเป้า' : 'ต่ำกว่าเป้า'} ${Math.abs((row.output - row.target) / row.target * 100).toLocaleString('th-TH', { maximumFractionDigits: 1 })}%`) : 'คำนวณไม่ได้'}`,
        `เวลาเดินผลิต: ${row.runningMinutes === null ? 'ไม่มีข้อมูล' : hours(row.runningMinutes)}`,
        `เวลารวมตามรายงาน: ${row.timeText || 'ไม่มีข้อมูล'}`,
        ...timeBreakdown.filter(part => part.minutes > 0).map(part => `${part.label}: ${hours(part.minutes)}`),
      ].join('\n');
      item.setAttribute('aria-label', tooltipText.replace(/\n/g, ', '));
      item.title = tooltipText;
      const tooltip = document.createElement('div'); tooltip.className = 'daily-machine-tooltip'; tooltip.setAttribute('role', 'tooltip'); tooltip.textContent = tooltipText;
      item.append(label, track, value, timeSection, status, tooltip); bars.append(item);
    }
    // Group individual work charts under one machine card.
    const machineCards = new Map();
    for (const job of [...bars.children]) {
      if (!job.classList.contains('daily-machine-row')) continue;
      const label = job.querySelector('.daily-machine-label');
      const machineLabel = label?.querySelector('b');
      const machineName = text(machineLabel);
      if (!machineName) continue;
      const key = machineIdentity(machineName);
      let card = machineCards.get(key);
      if (!card) {
        card = document.createElement('article');
        card.className = 'daily-machine-machine-card';
        card.style.cssText = 'display:grid;align-content:start;gap:9px;min-width:0;padding:10px;border:1px solid #cfe0f0;border-radius:9px;background:#fff;box-shadow:0 2px 7px #173b5e12';
        const head = document.createElement('div');
        head.className = 'daily-machine-machine-heading';
        head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;color:#153d66';
        const name = document.createElement('b'); name.className = 'daily-machine-machine-name'; name.textContent = machineDisplayName(machineName);
        const jobsCount = document.createElement('small'); jobsCount.className = 'daily-machine-machine-count';
        jobsCount.style.cssText = 'flex:none;color:#526679;font-size:10px';
        head.append(name, jobsCount);
        const jobs = document.createElement('div'); jobs.className = 'daily-machine-jobs';
        jobs.style.cssText = 'display:grid;grid-template-columns:1fr;gap:8px;min-width:0';
        card.append(head, jobs);
        card._jobs = jobs;
        card._jobsCount = jobsCount;
        machineCards.set(key, card);
      }
      machineLabel.remove();
      job.classList.remove('daily-machine-row');
      job.classList.add('daily-machine-job');
      job.style.cssText = 'position:relative;display:grid;grid-template-rows:auto 110px auto auto auto;align-content:start;gap:6px;min-width:0;padding:8px;border:1px solid #e1eaf3;border-radius:7px;background:#f9fbfe;outline:none';
      card._jobs.append(job);
      card._jobsCount.textContent = `${card._jobs.children.length} งาน`;
    }
    bars.replaceChildren(...machineCards.values());
    let cardTooltipStyle = document.getElementById('daily-machine-job-tooltip-style');
    if (!cardTooltipStyle) {
      cardTooltipStyle = document.createElement('style');
      cardTooltipStyle.id = 'daily-machine-job-tooltip-style';
      cardTooltipStyle.textContent = '.daily-machine-job:hover .daily-machine-tooltip,.daily-machine-job:focus .daily-machine-tooltip{display:block}.daily-machine-machine-name{font-size:14px;line-height:1.25}.daily-machine-machine-count{white-space:nowrap}.daily-machine-job .daily-machine-label{min-height:0}.daily-machine-job .daily-machine-tooltip{left:50%;max-width:min(320px,85vw)}';
      document.head.append(cardTooltipStyle);
    }
    section.replaceChildren(heading, summary, bars);
    const seenMachines = new Set(rows.map(row => row.machine.trim().toLocaleLowerCase('en')));
    const absentMachines = [...new Set(registryNames)].filter(name => !seenMachines.has(name.trim().toLocaleLowerCase('en'))).sort(compareMachineOrder);
    if (absentMachines.length) {
      const notice = document.createElement('p');
      notice.className = 'daily-machine-no-records';
      notice.setAttribute('role', 'status');
      const swMachines = absentMachines.filter(name => /^SW(?:\\d|\\s|#)/i.test(name));
      const otherMachines = absentMachines.filter(name => !swMachines.includes(name));
      const previewNames = [...swMachines, ...otherMachines].slice(0, 12);
      const preview = previewNames.join(', ');
      notice.textContent = `เครื่องที่ไม่มีรายการผลิตช่วงวันที่เลือก ${productionDate} (${absentMachines.length}): ${preview}${absentMachines.length > previewNames.length ? ' …' : ''}`;
      section.append(notice);
    }
    const kpis = root.querySelector('.pr-kpis');
    if (kpis) kpis.after(section);
    patchDailyPdfPreview(summary);
  };
  const run = () => {
    initialiseFilters(); selectDetailView(); render();
    if (reportHeading() && (!legacyRowsCache || Date.now() - legacyRowsCacheAt >= 60000)) {
      loadLegacyRows().then(() => { lastRenderKey = ''; render(); });
    }
  };
  let scheduled = false;
  const observer = new MutationObserver(mutations => {
    const owned = node => node instanceof Element && (node.matches('.daily-machine-summary') || node.closest('.daily-machine-summary'));
    const relevant = mutations.some(m => !owned(m.target) && !(m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].length && [...m.addedNodes, ...m.removedNodes].every(owned)));
    if (!relevant || scheduled) return;
    scheduled = true;
    setTimeout(() => { scheduled = false; run(); }, 100);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  run();
})();


