// Report time slots of a shift (shared by the time sheet, the 2-hour monitor and the TV page).
// Day:   08:00–10:00, 10:00–12:00, 13:00–15:00, 15:00–17:00, 17:30–20:00  (lunch 12:00–13:00, break 17:00–17:30)
// Night: 20:00–22:00, 22:00–00:00, 01:00–03:00, 03:00–05:00, 05:30–08:00  (break 00:00–01:00, break 05:00–05:30)
// Minutes are counted from 00:00 of the shift date; night times after midnight are + 1440.
// Each slot also owns the break just before it (binFrom), so anything recorded in a break still
// lands in a slot: 12:00–13:00 belongs to 13:00–15:00, 17:00–17:30 to 17:30–20:00.
// Records saved with the older even 2-hour blocks are placed by their own start/end time, split by minutes
// when one record crosses a slot edge.
(() => {
  "use strict";
  const DEF = {
    day: [[480, 600], [600, 720], [780, 900], [900, 1020], [1050, 1200]],
    night: [[1200, 1320], [1320, 1440], [1500, 1620], [1620, 1740], [1770, 1920]],
  };
  const pad = (v) => String(v).padStart(2, "0");
  const clockOf = (m) => { const x = ((m % 1440) + 1440) % 1440; return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`; };
  const minutesOf = (t) => { const m = String(t || "").match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
  const night = (shift) => shift === "night";
  const base = (shift) => night(shift) ? 1200 : 480;

  function slots(shift) {
    const def = DEF[night(shift) ? "night" : "day"];
    return def.map(([from, to], i) => ({
      i, from, to, binFrom: i ? def[i - 1][1] : from, len: to - from,
      start: clockOf(from), end: clockOf(to), label: `${clockOf(from)}–${clockOf(to)}`,
    }));
  }
  // Clock → minutes on the shift's line (night times before 08:00 are the next day).
  const onShift = (clock, shift) => { const m = minutesOf(clock); if (m === null) return null; return night(shift) && m < 480 ? m + 1440 : m; };
  const onShiftEnd = (clock, shift) => { const m = minutesOf(clock); if (m === null) return null; return night(shift) && m <= 480 ? m + 1440 : (m === 0 ? 1440 : m); };
  // Slot of a minute on the shift line: the slot whose [binFrom, to) holds it, -1 outside the shift.
  const indexAt = (m, shift) => m === null ? -1 : slots(shift).findIndex((s) => m >= s.binFrom && m < s.to);
  const indexOf = (clock, shift) => indexAt(onShift(clock, shift), shift);

  // Where a saved record belongs: [{ i, frac }] (fractions add up to 1). Uses the record's own times;
  // the block label is only a fallback for rows without times.
  function place(row, shift) {
    const f = onShift(row.startTime, shift);
    let t = onShiftEnd(row.endTime, shift);
    if (f !== null && t !== null) {
      if (t <= f) t += 1440;
      const list = slots(shift), parts = [];
      list.forEach((s) => { const o = Math.min(t, s.to) - Math.max(f, s.binFrom); if (o > 0) parts.push({ i: s.i, o }); });
      const sum = parts.reduce((a, p) => a + p.o, 0);
      if (sum > 0) return parts.map((p) => ({ i: p.i, frac: p.o / sum }));
      const i = indexAt(f, shift); if (i >= 0) return [{ i, frac: 1 }];
    } else if (f !== null) {
      const i = indexAt(f, shift); if (i >= 0) return [{ i, frac: 1 }];
    }
    const lbl = String(row.block || "").match(/^(\d{1,2}:\d{2})/);
    const i = lbl ? indexOf(lbl[1], shift) : -1;
    return i >= 0 ? [{ i, frac: 1 }] : [];
  }

  window.JRTL_SHIFT_SLOTS = { slots, indexOf, indexAt, place, onShift, onShiftEnd, base, clockOf, minutesOf, COUNT: 5 };
})();
