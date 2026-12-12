// Lienzo: dibuja las capas con sus materiales y maneja selección, mover, cambiar tamaño, rotar, zoom y paneo.
(function () {
  const pct = (u) => (u > 0 && u < 0.01 ? "<1%" : Math.round(u * 100) + "%");
  const NS = "http://www.w3.org/2000/svg";
  const C = {};
  let svg, gScene, gHit, gOver, ed; // ed = estado del editor (lo pasa ui.js)
  let vb = { x: 0, y: 0, w: 300, h: 300 };

  C.init = (el, editor) => {
    svg = el; ed = editor;
    svg.innerHTML = `${R.defs()}<g id="scene"></g><g id="hit"></g><g id="over"></g>`;
    gScene = svg.querySelector("#scene"); gHit = svg.querySelector("#hit"); gOver = svg.querySelector("#over");
    bind();
    new ResizeObserver(() => applyVB()).observe(svg);
  };

  // ---------- Vista ----------
  const applyVB = () => {
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return;
    // mantener la escala: ajustamos h según el aspecto del contenedor
    vb.h = vb.w * (r.height / r.width);
    svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    drawOverlay();
  };
  const scale = () => svg.getBoundingClientRect().width / vb.w; // px por mm
  C.fit = (pad = 0.12) => {
    const r = svg.getBoundingClientRect();
    let b = ed.doc.els.length ? M.bboxDoc(ed.doc) : { x: 0, y: 0, w: ed.doc.mesa.w, h: ed.doc.mesa.h };
    if (ed.vista === "plancha") {
      const ps = C.posPlanchas();
      b = ps.length ? { x: -10, y: 0, w: ps.cols * ps.W, h: ps.rows * ps.H } : { x: 0, y: 0, w: ed.doc.mesa.w, h: ed.doc.mesa.h };
      pad = 0.04;
    }
    if (!b.w) b = { x: 0, y: 0, w: ed.doc.mesa.w, h: ed.doc.mesa.h };
    const ar = r.height / r.width || 1;
    let w = b.w * (1 + 2 * pad), h = b.h * (1 + 2 * pad);
    if (h / w > ar) w = h / ar;
    vb = { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - (w * ar) / 2, w, h: w * ar };
    applyVB();
  };
  C.zoom = (k, cx, cy) => {
    if (cx == null) { cx = vb.x + vb.w / 2; cy = vb.y + vb.h / 2; }
    const nw = Math.min(5000, Math.max(5, vb.w / k));
    const f = nw / vb.w;
    vb = { x: cx - (cx - vb.x) * f, y: cy - (cy - vb.y) * f, w: nw, h: vb.h * f };
    applyVB();
  };
  const toMM = (e) => {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return [p.x, p.y];
  };

  // ---------- Dibujo ----------
  const d = G.toPathD;
  const node = (tag, attrs, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };

  C.render = () => {
    const doc = ed.doc;
    gScene.innerHTML = ""; gHit.innerHTML = "";
    // mesa de la máquina
    if (ed.vista !== "plancha") node("rect", { x: 0, y: 0, width: doc.mesa.w, height: doc.mesa.h, class: "mesa" }, gScene);
    if (ed.vista === "plancha") { dibujarPlanchas(); drawOverlay(); return; }
    const piezas = M.piezas(doc);
    piezas.forEach((pc, i) => {
      if (!pc.capa.visible) return;
      const m = R.MATERIALS[pc.material] || R.MATERIALS.madera;
      const g = node("g", { class: "capa" }, gScene);
      if (pc.cut.length) node("path", { d: d(pc.cut), fill: R.fillOf(pc.material), "fill-rule": "evenodd", stroke: m.edge, "stroke-width": 0.6, filter: i ? "url(#sh)" : "url(#sh2)" }, g);
      if (pc.engrave.length) node("path", { d: d(pc.engrave), fill: pc.cut.length ? m.engrave : "#333", "fill-rule": "evenodd" }, g);
      if (pc.linea.length) node("path", { d: d(pc.linea), fill: "none", stroke: pc.cut.length ? m.engrave : "#333", "stroke-width": 0.5 }, g);
    });
    // zonas de clic (de abajo hacia arriba, así gana lo de arriba)
    const orden = doc.capas.map((c) => c.id);
    const els = [...doc.els].filter((e) => M.capa(doc, e.capa).visible).sort((a, b) => orden.indexOf(a.capa) - orden.indexOf(b.capa));
    for (const el of els) {
      const local = M.local(el);
      let shape;
      if (el.kind === "forma" && el.laser !== "nada" && el.forma !== "laureles" && el.forma !== "anillo") shape = M.world(el);
      else shape = M.toWorld(el, [G.rect(-el.w / 2, -el.h / 2, el.w, el.h)]);
      if (el.contorno > 0) shape = [...shape, ...M.contorno(el)];
      if (!local.length && el.kind !== "texto") continue;
      node("path", { d: d(shape), class: "hit", "data-id": el.id, "fill-rule": "nonzero" }, gHit);
    }
    drawOverlay();
  };

  // Planchas acomodadas, una al lado de la otra (como las va a ver la máquina)
  C.posPlanchas = () => {
    const n = ed.nest, out = [];
    if (!n) return out;
    const lista = n.grupos.flatMap((g) => g.hojas.map((h, i) => ({ g, h, i })));
    // grilla con la cantidad de columnas que deja las planchas más grandes en pantalla
    const r = svg.getBoundingClientRect();
    const top = Math.max(20, n.W * 0.055), gap = top, W = n.W + gap, H = n.H + gap + top;
    let cols = 1, mejor = 0;
    for (let c = 1; c <= Math.max(1, lista.length); c++) {
      const rows = Math.ceil(lista.length / c);
      const k = Math.min(r.width / (c * W), r.height / (rows * H));
      if (k > mejor) { mejor = k; cols = c; }
    }
    lista.forEach((it, j) => out.push({ ...it, x: (j % cols) * W, y: Math.floor(j / cols) * H + top }));
    out.top = top; out.cols = cols; out.rows = Math.ceil(lista.length / cols); out.W = W; out.H = H;
    return out;
  };
  function dibujarPlanchas() {
    const n = ed.nest;
    if (!n) return;
    const ps = C.posPlanchas();
    for (const { g, h, i, x, y } of ps) {
      const m = R.MATERIALS[g.material];
      const gg = node("g", { transform: `translate(${x} ${y})` }, gScene);
      node("rect", { x: 0, y: 0, width: n.W, height: n.H, class: "hoja-mat" }, gg);
      const t = node("text", { x: 0, y: -ps.top * 0.35, class: "rotulo", "font-size": ps.top * 0.55 }, gg);
      t.textContent = `${m.label}${g.hojas.length > 1 ? ` · ${i + 1} de ${g.hojas.length}` : ""} · ${h.items.length} pieza${h.items.length === 1 ? "" : "s"} · ${pct(h.ext.uso)}`;
      const all = h.items.map(NEST.ubicada);
      const eg = all.flatMap((u) => u.engrave), ln = all.flatMap((u) => u.linea), ct = all.flatMap((u) => u.cut);
      if (ct.length) node("path", { d: d(ct), fill: R.fillOf(g.material), "fill-rule": "evenodd" }, gg);
      if (eg.length) node("path", { d: d(eg), fill: m.engrave, "fill-rule": "evenodd" }, gg);
      if (ln.length) node("path", { d: d(ln), fill: "none", stroke: "#0040ff", class: "fina" }, gg);
      if (ct.length) node("path", { d: d(ct), fill: "none", stroke: "#e00", class: "fina" }, gg);
    }
  }

  // Selección: caja rotada + manijas
  function drawOverlay() {
    if (!gOver) return;
    gOver.innerHTML = "";
    if (ed.vista === "plancha") return;
    const sel = ed.sel.map((id) => ed.doc.els.find((e) => e.id === id)).filter(Boolean);
    const k = 1 / scale(); // 1 px en mm
    if (ed.guias) for (const g of ed.guias) node("line", { ...g, class: "guia", "stroke-width": k }, gOver);
    if (sel.length === 1) for (const el of sel) {
      const box = M.toWorld(el, [G.rect(-el.w / 2, -el.h / 2, el.w, el.h)]);
      node("path", { d: d(box), class: "sel", "stroke-width": 1.5 * k }, gOver);
    }
    const hs = 11 * k;
    if (sel.length > 1) {
      // caja del grupo con manijas para escalar todo junto
      const b = G.bbox(sel.flatMap((e) => M.toWorld(e, [G.rect(-e.w / 2, -e.h / 2, e.w, e.h)])));
      node("rect", { x: b.x, y: b.y, width: b.w, height: b.h, class: "sel grupo", "stroke-width": 1.5 * k, "stroke-dasharray": `${4 * k} ${3 * k}` }, gOver);
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const px = b.x + (sx > 0 ? b.w : 0), py = b.y + (sy > 0 ? b.h : 0);
        node("rect", { x: px - hs / 2, y: py - hs / 2, width: hs, height: hs, rx: hs * 0.25, class: "handle", "data-h": `g:${sx},${sy}`, "stroke-width": 1.5 * k }, gOver);
      }
      return;
    }
    if (sel.length !== 1) return;
    const el = sel[0];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [sx, sy] of corners) {
      const [p] = M.toWorld(el, [[[sx * el.w / 2, sy * el.h / 2]]]);
      node("rect", { x: p[0][0] - hs / 2, y: p[0][1] - hs / 2, width: hs, height: hs, rx: hs * 0.25, class: "handle", "data-h": `${sx},${sy}`, "stroke-width": 1.5 * k }, gOver);
    }
    // si la argolla está arriba, la manija de girar va abajo para no taparla
    const ang = (el.argolla || el.argolla === 0) && el.contorno > 0 ? M.anguloArgolla(el) : null;
    const lado = ang !== null && ang > 200 && ang < 340 ? 1 : -1;
    const [top] = M.toWorld(el, [[[0, (lado * el.h) / 2], [0, (lado * el.h) / 2 + lado * 26 * k]]]);
    node("line", { x1: top[0][0], y1: top[0][1], x2: top[1][0], y2: top[1][1], class: "sel", "stroke-width": 1.5 * k }, gOver);
    node("circle", { cx: top[1][0], cy: top[1][1], r: hs * 0.6, class: "handle rot", "data-h": "rot", "stroke-width": 1.5 * k }, gOver);
    // argolla: se arrastra alrededor del contorno
    const ca = M.centroArgolla(el);
    if (ca) node("circle", { cx: ca[0], cy: ca[1], r: hs * 0.75, class: "handle argolla", "data-h": "arg", "stroke-width": 1.5 * k }, gOver);
  }
  C.drawOverlay = drawOverlay;

  // ---------- Interacción ----------
  let op = null;
  const pointers = new Map();

  function bind() {
    svg.addEventListener("pointerdown", (e) => {
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      svg.setPointerCapture(e.pointerId);
      if (pointers.size === 2) { op = { kind: "pinch", d0: pdist(), vb0: { ...vb } }; return; }
      const t = e.target;
      const p = toMM(e);
      if (ed.vista === "plancha") { op = { kind: "pan", c0: [e.clientX, e.clientY], vb0: { ...vb } }; return; }
      // pincel y borrador: se dibuja un trazo y al soltar se suma o se resta
      if ((ed.herramienta === "pincel" || ed.herramienta === "borrador") && e.button === 0) {
        op = { kind: "trazo", pts: [p] };
        trazoVivo(op.pts);
        e.preventDefault();
        return;
      }
      if (t.dataset.h && t.dataset.h.startsWith("g:")) {
        const els = ed.selected();
        const [sx, sy] = t.dataset.h.slice(2).split(",").map(Number);
        const b = G.bbox(els.flatMap((e) => M.toWorld(e, [G.rect(-e.w / 2, -e.h / 2, e.w, e.h)])));
        const anchor = [sx > 0 ? b.x : b.x1, sy > 0 ? b.y : b.y1];
        op = { kind: "gsize", anchor, bw: b.w, bh: b.h, start: els.map((e) => [e, e.x, e.y, e.w, e.h, e.p.alto, e.p.grosor]) };
      } else if (t.dataset.h) {
        const el = ed.selected()[0];
        if (t.dataset.h === "rot") {
          const ang = (el.argolla || el.argolla === 0) && el.contorno > 0 ? M.anguloArgolla(el) : null;
          op = { kind: "rot", el, off: ang !== null && ang > 200 && ang < 340 ? -90 : 90 };
        }
        else if (t.dataset.h === "arg") {
          const base = M.contornoBase(el), b = base ? G.bbox(base) : { x: 0, y: 0, w: 0, h: 0 };
          op = { kind: "arg", el, c: M.toWorld(el, [[[b.x + b.w / 2, b.y + b.h / 2]]])[0][0] };
        }
        else {
          const [sx, sy] = t.dataset.h.split(",").map(Number);
          const [anchor] = M.toWorld(el, [[[-sx * el.w / 2, -sy * el.h / 2]]]);
          op = { kind: "size", el, sx, sy, anchor: anchor[0], w0: el.w, h0: el.h, alto0: el.p.alto, lock: el.kind !== "forma" || el.forma === "laureles" };
        }
      } else if (t.classList.contains("hit")) {
        const id = t.dataset.id;
        const ids = ed.grupoDe(id, e.altKey);
        if (e.shiftKey) ed.toggleSel(ids);
        else if (!ed.sel.includes(id)) ed.select(ids);
        const els = ed.selected();
        op = { kind: "move", p0: p, start: els.map((el) => [el, el.x, el.y]), moved: false };
      } else {
        if (!e.shiftKey) ed.select([]);
        op = { kind: "pan", c0: [e.clientX, e.clientY], vb0: { ...vb } };
      }
      e.preventDefault();
    });
    svg.addEventListener("pointermove", (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (!op) { if (ed.herramienta === "pincel" || ed.herramienta === "borrador") trazoVivo([toMM(e)]); return; }
      const p = toMM(e);
      if (op.kind === "trazo") {
        const l = op.pts[op.pts.length - 1];
        if (Math.hypot(p[0] - l[0], p[1] - l[1]) > Math.max(0.15, 1.5 / scale())) { op.pts.push(p); trazoVivo(op.pts); }
        return;
      }
      if (op.kind === "pinch" && pointers.size === 2) {
        const f = op.d0 / pdist();
        const cx = op.vb0.x + op.vb0.w / 2, cy = op.vb0.y + op.vb0.h / 2;
        vb = { x: cx - (op.vb0.w * f) / 2, y: cy - (op.vb0.h * f) / 2, w: op.vb0.w * f, h: op.vb0.h * f };
        applyVB();
      } else if (op.kind === "pan") {
        const s = scale();
        vb.x = op.vb0.x - (e.clientX - op.c0[0]) / s;
        vb.y = op.vb0.y - (e.clientY - op.c0[1]) / s;
        applyVB();
      } else if (op.kind === "move") {
        let dx = p[0] - op.p0[0], dy = p[1] - op.p0[1];
        if (Math.hypot(dx, dy) * scale() < 3 && !op.moved) return;
        op.moved = true;
        // imán a centros de otros elementos y de la mesa
        const [el0, x0, y0] = op.start[0];
        const snap = snapTo(x0 + dx, y0 + dy, op.start.map((s) => s[0].id));
        dx += snap.dx; dy += snap.dy;
        ed.guias = snap.guias;
        for (const [el, x, y] of op.start) { el.x = round(x + dx); el.y = round(y + dy); }
        ed.changed({ live: true });
      } else if (op.kind === "gsize") {
        const k = Math.max(0.05, Math.max(Math.abs(p[0] - op.anchor[0]) / op.bw, Math.abs(p[1] - op.anchor[1]) / op.bh));
        const [ax, ay] = op.anchor;
        for (const [el, x, y, w, h, alto, grosor] of op.start) {
          el.x = ax + (x - ax) * k; el.y = ay + (y - ay) * k;
          if (el.kind === "texto") { el.p.alto = Math.max(0.5, Math.round(alto * k * 10) / 10); M.local(el); }
          else { el.w = w * k; el.h = h * k; }
          if (grosor != null) el.p.grosor = Math.max(0.3, Math.round(grosor * k * 10) / 10);
        }
        ed.changed({ live: true });
      } else if (op.kind === "arg") {
        const el = op.el;
        let a = (Math.atan2(p[1] - op.c[1], p[0] - op.c[0]) * 180) / Math.PI - (el.rot || 0);
        a = ((a % 360) + 360) % 360;
        const s90 = Math.round(a / 90) * 90;
        if (Math.abs(a - s90) < 7) a = s90 % 360; // se queda justo a un costado o arriba/abajo
        el.argolla = Math.round(a);
        ed.changed({ live: true });
      } else if (op.kind === "rot") {
        const el = op.el;
        let a = (Math.atan2(p[1] - el.y, p[0] - el.x) * 180) / Math.PI + op.off;
        const s15 = Math.round(a / 15) * 15;
        if (Math.abs(a - s15) < 4) a = s15;
        el.rot = ((Math.round(a * 10) / 10) % 360 + 360) % 360;
        ed.changed({ live: true });
      } else if (op.kind === "size") {
        const el = op.el, a = (el.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
        // vector anchor→puntero en el marco local
        const vx = p[0] - op.anchor[0], vy = p[1] - op.anchor[1];
        let lx = vx * c + vy * s, ly = -vx * s + vy * c;
        let w = Math.max(1, Math.abs(lx)), h = Math.max(1, Math.abs(ly));
        if (op.lock) { const k = Math.max(w / op.w0, h / op.h0); w = op.w0 * k; h = op.h0 * k; lx = Math.sign(lx || 1) * w; ly = Math.sign(ly || 1) * h; }
        if (el.kind === "texto") { el.p.alto = Math.max(0.5, round(op.alto0 * (w / op.w0), 0.1)); M.local(el); }
        else { el.w = round(w, 0.1); el.h = round(h, 0.1); }
        // el centro queda entre el ancla y la esquina
        const cxl = (op.sx * el.w) / 2, cyl = (op.sy * el.h) / 2;
        el.x = op.anchor[0] + cxl * c - cyl * s;
        el.y = op.anchor[1] + cxl * s + cyl * c;
        ed.changed({ live: true });
      }
    });
    const end = (e) => {
      pointers.delete(e.pointerId);
      if (!op) return;
      const was = op;
      op = null;
      ed.guias = null;
      if (was.kind === "trazo") { gOver.querySelectorAll(".trazo-vivo").forEach((n) => n.remove()); ed.aplicarTrazo(was.pts); return; }
      if (was.kind === "move" && was.moved || was.kind === "rot" || was.kind === "arg" || was.kind === "size" || was.kind === "gsize") ed.changed({ commit: true, panels: was.kind === "gsize" });
      else drawOverlay();
    };
    svg.addEventListener("pointerleave", () => { if (!op) gOver.querySelectorAll(".trazo-vivo").forEach((n) => n.remove()); });
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", end);
    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      const p = toMM(e);
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > Math.abs(e.deltaX)) C.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), p[0], p[1]);
      else { const s = scale(); vb.x += e.deltaX / s; vb.y += e.deltaY / s; applyVB(); }
    }, { passive: false });
    svg.addEventListener("dblclick", (e) => {
      const id = e.target.dataset && e.target.dataset.id;
      if (id) ed.editarTexto(id); // doble clic: entra al elemento suelto aunque esté en un grupo
    });
  }
  // trazo en vivo (o el círculo del tamaño del pincel cuando solo se pasa por encima)
  function trazoVivo(pts) {
    gOver.querySelectorAll(".trazo-vivo").forEach((n) => n.remove());
    const g = ed.grosor || 4, cls = `trazo-vivo ${ed.herramienta}`;
    if (pts.length === 1) node("circle", { cx: pts[0][0], cy: pts[0][1], r: g / 2, class: cls, fill: "none", "stroke-width": 1.2 / scale() }, gOver).style.strokeOpacity = 0.9;
    else node("path", { d: "M" + pts.map((q) => q.map((v) => v.toFixed(2)).join(" ")).join("L"), class: cls, "stroke-width": g }, gOver);
  }
  const pdist = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
  const round = (v, q = 0.1) => Math.round(v / q) * q;

  function snapTo(x, y, skip) {
    const tol = 6 / scale();
    const xs = [ed.doc.mesa.w / 2], ys = [ed.doc.mesa.h / 2];
    for (const e of ed.doc.els) if (!skip.includes(e.id)) { xs.push(e.x); ys.push(e.y); }
    let dx = 0, dy = 0, guias = [];
    const bx = xs.reduce((b, v) => (Math.abs(v - x) < Math.abs(b - x) ? v : b), Infinity);
    const by = ys.reduce((b, v) => (Math.abs(v - y) < Math.abs(b - y) ? v : b), Infinity);
    if (Math.abs(bx - x) < tol) { dx = bx - x; guias.push({ x1: bx, x2: bx, y1: vb.y, y2: vb.y + vb.h }); }
    if (Math.abs(by - y) < tol) { dy = by - y; guias.push({ y1: by, y2: by, x1: vb.x, x2: vb.x + vb.w }); }
    return { dx, dy, guias };
  }

  window.CANVAS = C;
})();
