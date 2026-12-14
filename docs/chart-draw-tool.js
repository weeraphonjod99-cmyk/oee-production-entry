// Drawing tool for chart cards: pen, highlighter, arrow, box, colours, undo and clear.
// ChartDrawTool.attach(card, toolsHost) adds a "✏️ วาด / Draw" button to toolsHost and a canvas over
// the card. Strokes are stored relative to the card size, so they stay in place when the page is resized.
// Drawings live only in this browser tab; they are for pointing things out in a meeting.
(() => {
  const TOOLS = [
    ["pen", "✏️", "ปากกา / Pen"],
    ["hl", "🖍️", "ไฮไลต์ / Highlighter"],
    ["arrow", "↗", "ลูกศร / Arrow"],
    ["box", "▭", "กรอบ / Box"],
  ];
  const COLORS = [["#e11d48", "แดง / Red"], ["#2563eb", "น้ำเงิน / Blue"], ["#16a34a", "เขียว / Green"], ["#111827", "ดำ / Black"]];

  function attach(card, toolsHost) {
    const state = { on: false, tool: "pen", color: COLORS[0][0], strokes: [], current: null };
    const canvas = document.createElement("canvas");
    canvas.className = "cdt-canvas";
    card.appendChild(canvas);

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "cdt-toggle";
    toggle.textContent = "✏️ วาด / Draw";
    toggle.setAttribute("aria-pressed", "false");
    toolsHost.appendChild(toggle);

    const bar = document.createElement("div");
    bar.className = "cdt-bar";
    bar.hidden = true;
    const btn = (text, title, onClick, cls) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = text; b.title = title; b.setAttribute("aria-label", title);
      if (cls) b.className = cls;
      b.addEventListener("click", onClick);
      bar.appendChild(b);
      return b;
    };
    const sep = () => { const s = document.createElement("span"); s.className = "sep"; bar.appendChild(s); };
    const toolBtns = TOOLS.map(([id, icon, title]) => {
      const b = btn(icon, title, () => { state.tool = id; sync(); });
      b.dataset.tool = id;
      return b;
    });
    sep();
    const colorBtns = COLORS.map(([c, title]) => {
      const b = btn("", title, () => { state.color = c; sync(); }, "sw");
      b.style.background = c; b.dataset.color = c;
      return b;
    });
    sep();
    btn("↶", "ย้อนกลับ / Undo", () => { state.strokes.pop(); paint(); });
    btn("🗑", "ล้างทั้งหมด / Clear all", () => { state.strokes = []; paint(); });
    btn("✕", "ปิดเครื่องมือวาด / Close drawing tools", () => setOn(false));
    card.appendChild(bar);

    function sync() {
      toolBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tool === state.tool)));
      colorBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.color === state.color)));
    }
    function setOn(on) {
      state.on = on;
      card.classList.toggle("cdt-on", on);
      bar.hidden = !on;
      toggle.setAttribute("aria-pressed", String(on));
    }
    toggle.addEventListener("click", () => setOn(!state.on));

    function size() {
      const r = card.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      paint();
    }
    function drawStroke(ctx, s, w, h) {
      ctx.save();
      ctx.strokeStyle = s.color; ctx.fillStyle = s.color; ctx.lineCap = "round"; ctx.lineJoin = "round";
      const pts = s.points.map(([x, y]) => [x * w, y * h]);
      if (s.tool === "hl") { ctx.globalAlpha = 0.3; ctx.lineWidth = 16 * (window.devicePixelRatio || 1); }
      else ctx.lineWidth = 3 * (window.devicePixelRatio || 1);
      if (s.tool === "pen" || s.tool === "hl") {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      } else if (pts.length > 1) {
        const [a, b] = [pts[0], pts[pts.length - 1]];
        if (s.tool === "box") ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        else {
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
          const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), len = 14 * (window.devicePixelRatio || 1);
          ctx.beginPath(); ctx.moveTo(b[0], b[1]);
          ctx.lineTo(b[0] - len * Math.cos(ang - 0.45), b[1] - len * Math.sin(ang - 0.45));
          ctx.lineTo(b[0] - len * Math.cos(ang + 0.45), b[1] - len * Math.sin(ang + 0.45));
          ctx.closePath(); ctx.fill();
        }
      }
      ctx.restore();
    }
    function paint() {
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      [...state.strokes, state.current].filter(Boolean).forEach((s) => drawStroke(ctx, s, canvas.width, canvas.height));
    }
    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (!state.on) return;
      canvas.setPointerCapture(e.pointerId);
      state.current = { tool: state.tool, color: state.color, points: [pos(e)] };
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!state.current) return;
      const p = pos(e);
      if (state.current.tool === "pen" || state.current.tool === "hl") state.current.points.push(p);
      else state.current.points[1] = p;
      paint();
    });
    const end = () => {
      if (state.current && state.current.points.length > 1) state.strokes.push(state.current);
      state.current = null;
      paint();
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state.on) setOn(false); });

    sync();
    if (window.ResizeObserver) new ResizeObserver(size).observe(card);
    size();
    return { clear: () => { state.strokes = []; paint(); }, hasDrawing: () => state.strokes.length > 0, canvas };
  }

  window.ChartDrawTool = { attach };
})();
