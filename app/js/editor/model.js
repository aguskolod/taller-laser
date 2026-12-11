// Modelo del diseño: capas (piezas de material apiladas) y elementos (formas, textos, imágenes).
// Un diseño es JSON puro: se guarda, se comparte y lo puede escribir un agente de IA.
//
// doc = { v, nombre, mesa:{w,h}, capas:[{id,nombre,material,espesor,visible}], els:[el] }   (capas[0] = la de abajo)
// el  = { id, kind:'forma'|'texto'|'imagen', forma?, x, y (centro, mm), w, h, rot (grados), capa,
//         laser:'cortar'|'grabar'|'marcar'|'calar'|'nada', contorno (mm, 0 = sin), grupo?, p:{...parámetros}, img?:{polys,ar} }
(function () {
  const M = {};
  let seq = 0;
  M.uid = (p = "e") => p + Date.now().toString(36).slice(-4) + (seq++).toString(36);

  M.LASER = [
    ["cortar", "Cortar"],
    ["grabar", "Grabar (relleno)"],
    ["marcar", "Marcar (línea)"],
    ["calar", "Calar (agujero)"],
    ["nada", "Nada (solo su contorno)"],
  ];

  M.nuevoDoc = () => ({
    v: 1, nombre: "Sin título", mesa: { w: 600, h: 400 },
    capas: [{ id: M.uid("c"), nombre: "Capa 1", material: "madera", espesor: 3, visible: true }],
    els: [],
  });

  M.nuevaCapa = (doc, material = "madera", idx = doc.capas.length) => {
    const c = { id: M.uid("c"), nombre: `Capa ${doc.capas.length + 1}`, material, espesor: 3, visible: true };
    doc.capas.splice(idx, 0, c);
    return c;
  };
  M.capa = (doc, id) => doc.capas.find((c) => c.id === id) || doc.capas[0];

  M.nuevaForma = (forma, extra = {}) => {
    const f = SHAPES.FORMAS[forma];
    const p = {};
    for (const q of f.params || []) p[q.k] = q.d;
    return { id: M.uid(), kind: "forma", forma, x: 0, y: 0, w: f.d[0], h: f.d[1], rot: 0, laser: "cortar", contorno: 0, ...extra, p: { ...p, ...(extra.p || {}) } };
  };
  M.nuevoTexto = (texto = "Texto", extra = {}) => ({
    id: M.uid(), kind: "texto", x: 0, y: 0, w: 10, h: 10, rot: 0, laser: "grabar", contorno: 0, ...extra,
    p: { texto, fuente: "Montserrat ExtraBold", alto: 8, interlineado: 1.45, ...(extra.p || {}) },
  });

  // ---------- Geometría ----------
  const cache = new Map();
  const keyOf = (el) => JSON.stringify([el.kind, el.forma, el.kind === "texto" ? 0 : +el.w.toFixed(3), el.kind === "texto" ? 0 : +el.h.toFixed(3), el.p, el.img && el.img.id]);

  // Polígonos locales (centrados en 0, sin rotar). En texto, además actualiza el.w / el.h.
  M.local = (el) => {
    const k = keyOf(el);
    let r = cache.get(k);
    if (!r) {
      let polys = [];
      if (el.kind === "forma") polys = SHAPES.FORMAS[el.forma].gen(el.w, el.h, el.p);
      else if (el.kind === "texto") {
        const lines = String(el.p.texto || "").split("\n");
        const lh = el.p.alto * (el.p.interlineado || 1.45);
        lines.forEach((ln, i) => {
          polys.push(...T.text(ln, { font: el.p.fuente, capH: el.p.alto, cx: 0, cy: (i - (lines.length - 1) / 2) * lh }).polys);
        });
        if (polys.length) {
          const b = G.bbox(polys);
          polys = G.translate(polys, -(b.x + b.w / 2), -(b.y + b.h / 2));
        }
      } else if (el.kind === "imagen" && el.img) {
        polys = G.map(el.img.polys, ([u, v]) => [(u - 0.5) * el.w, (v - 0.5) * el.h]);
      }
      // normalizar agujeros: texto con regla no-cero (letras que se pisan), imágenes con par-impar
      const norm = polys.length ? (el.kind === "imagen" ? G.unionEvenOdd(polys) : G.union(polys)) : [];
      r = { polys: norm, bb: G.bbox(norm) };
      cache.set(k, r);
      if (cache.size > 600) cache.delete(cache.keys().next().value);
    }
    if (el.kind === "texto") { el.w = Math.max(1, r.bb.w); el.h = Math.max(1, r.bb.h); }
    return r.polys;
  };

  M.toWorld = (el, polys) => {
    const a = ((el.rot || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    return G.map(polys, ([x, y]) => [el.x + x * c - y * s, el.y + x * s + y * c]);
  };
  M.world = (el) => M.toWorld(el, M.local(el));

  // Contornos exteriores (sin agujeros)
  M.outers = (polys) => {
    if (!polys.length) return polys;
    const big = polys.reduce((a, b) => (Math.abs(G.area(a)) > Math.abs(G.area(b)) ? a : b));
    const sg = Math.sign(G.area(big));
    return polys.filter((p) => Math.sign(G.area(p)) === sg);
  };

  // Contorno alrededor (para llaveros, nombres, logos): une las partes y agranda
  M.contorno = (el) => {
    let polys = M.local(el);
    if (!polys.length || !(el.contorno > 0)) return [];
    if (el.kind === "texto") {
      const b = G.bbox(polys);
      const lines = String(el.p.texto || "").split("\n").length;
      polys = G.union(polys, [G.rect(b.x + 0.5, -b.h / 2 + b.h * 0.3, Math.max(0, b.w - 1), b.h * 0.4)]);
      if (lines > 1) polys = G.union(polys, [G.rect(-b.w * 0.05, b.y, b.w * 0.1, b.h)]);
    }
    const m = el.contorno, f = el.cforma || "texto";
    let out;
    if (f === "texto") out = M.outers(G.offset(M.outers(G.union(polys)), m, "round"));
    else {
      // forma fija alrededor (crece sola si el texto crece)
      const b = G.bbox(polys), x = b.x - m, y = b.y - m, w = b.w + 2 * m, h = b.h + 2 * m;
      out = [f === "rect" ? G.rect(x, y, w, h)
        : f === "redondeado" ? G.roundRect(x, y, w, h, Math.min(h / 2, Math.max(2, h * 0.22)))
        : f === "capsula" ? G.roundRect(x, y, w, h, h / 2 - 0.01)
        : G.ellipse(x + w / 2, y + h / 2, (w / 2) * 1.18, (h / 2) * 1.3, 0, 72)];
    }
    const a = M.argolla(el, out);
    if (a) out = M.outers(G.union([...out, G.circle(a.cx, a.cy, a.d / 2, 48)]));
    return M.toWorld(el, out);
  };

  // Argolla pegada al contorno (izquierda, arriba o derecha): sigue al llavero si crece.
  M.ARGOLLA = { d: 12, agujero: 5, solape: 3 };
  // el.argolla: "izq" | "arriba" | "der" o un ángulo en grados (0 = derecha, 90 = abajo), en el marco del elemento.
  // La argolla va donde ese rayo (desde el centro) sale del contorno: si el contorno crece, se corre con él.
  M.anguloArgolla = (el) => ({ izq: 180, der: 0, arriba: 270, abajo: 90 })[el.argolla] ?? (+el.argolla || 0);
  M.argolla = (el, out) => {
    if (!el.argolla && el.argolla !== 0 || !(el.contorno > 0) || !out.length) return null;
    const b = G.bbox(out), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const t = (M.anguloArgolla(el) * Math.PI) / 180, dx = Math.cos(t), dy = Math.sin(t);
    // el punto más lejano donde el rayo corta el contorno
    let best = 0;
    for (const poly of out) for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
      const ex = bx - ax, ey = by - ay, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const u = ((ax - cx) * ey - (ay - cy) * ex) / den, v = ((ax - cx) * dy - (ay - cy) * dx) / den;
      if (u > best && v >= 0 && v <= 1) best = u;
    }
    const { d, solape } = M.ARGOLLA, r = d / 2 - solape;
    return { cx: cx + dx * (best + r), cy: cy + dy * (best + r), d };
  };
  // centro de la argolla en el mundo (para la manija del lienzo)
  M.centroArgolla = (el) => {
    const c = el.argolla || el.argolla === 0 ? M.contornoBase(el) : null;
    const a = c && M.argolla(el, c);
    return a ? M.toWorld(el, [[[a.cx, a.cy]]])[0][0] : null;
  };
  M.agujeroArgolla = (el) => {
    if (!el.argolla && el.argolla !== 0 || !(el.contorno > 0)) return [];
    const c = M.contornoBase(el);
    const a = c && M.argolla(el, c);
    return a ? M.toWorld(el, [G.circle(a.cx, a.cy, M.ARGOLLA.agujero / 2, 32)]) : [];
  };
  // contorno local sin argolla (para ubicar el agujero)
  M.contornoBase = (el) => {
    const arg = el.argolla;
    el.argolla = "";
    const w = M.contorno(el);
    el.argolla = arg;
    if (!w.length) return null;
    const a = (-(el.rot || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    return G.map(w, ([x, y]) => { const dx = x - el.x, dy = y - el.y; return [dx * c - dy * s, dx * s + dy * c]; });
  };

  // Geometría física de una capa: lo que se corta, se graba y se marca
  M.capaGeo = (doc, capa) => {
    const cut = [], holes = [], eng = [], lin = [];
    for (const el of doc.els) {
      if (el.capa !== capa.id) continue;
      const w = M.world(el);
      if (el.laser === "cortar") cut.push(...w);
      else if (el.laser === "calar") holes.push(...w);
      else if (el.laser === "grabar") eng.push(...w);
      else if (el.laser === "marcar") lin.push(...w);
      if (el.contorno > 0) { cut.push(...M.contorno(el)); holes.push(...M.agujeroArgolla(el)); }
    }
    let solid = cut.length ? G.union(cut) : [];
    if (solid.length && holes.length) solid = G.difference(solid, G.union(holes));
    const grabado = solid.length && eng.length ? G.intersection(G.unionEvenOdd(eng), solid) : eng.length && !solid.length ? G.unionEvenOdd(eng) : [];
    return { cut: solid, engrave: grabado, linea: lin, sinForma: !solid.length && (eng.length || lin.length) };
  };

  // Piezas para exportar (una por capa)
  M.piezas = (doc) => doc.capas.map((c, i) => {
    const g = M.capaGeo(doc, c);
    return { name: c.nombre, material: c.material, capa: c, idx: i, cut: g.cut, engrave: g.engrave, linea: g.linea, qty: 1, vacia: !g.cut.length && !g.engrave.length && !g.linea.length, sinForma: g.sinForma };
  });

  // ---------- Operaciones de capas ----------
  // Todo en una sola capa: lo que se cortaba en capas de arriba pasa a marcarse como línea
  M.unirCapas = (doc) => {
    const base = doc.capas[0];
    for (const el of doc.els) {
      if (el.capa !== base.id) {
        if (el.laser === "cortar") el.laser = "marcar";
        el.capa = base.id;
      }
    }
    doc.capas = [base];
  };

  // Duplica el elemento en la capa de abajo, más grande, para que se vea como borde
  M.bordeAbajo = (doc, el, mm = 4, material = "negro") => {
    const i = doc.capas.findIndex((c) => c.id === el.capa);
    let abajo = doc.capas[i - 1];
    if (!abajo) abajo = M.nuevaCapa(doc, material, i);
    const copia = JSON.parse(JSON.stringify(el));
    copia.id = M.uid(); copia.capa = abajo.id;
    if (!el.grupo) el.grupo = M.uid("g");
    copia.grupo = el.grupo;
    if (el.kind === "forma" && el.laser === "cortar") {
      copia.w = el.w + 2 * mm; copia.h = el.h + 2 * mm; copia.contorno = 0;
      if (copia.p && "radio" in copia.p && el.forma === "rect") copia.p.radio = el.p.radio + mm;
    } else { copia.laser = "nada"; copia.contorno = (el.contorno || 0) + mm; }
    doc.els.splice(doc.els.indexOf(el), 0, copia);
    return copia;
  };

  // Caja (sin rotar) de todos los elementos
  M.bboxDoc = (doc, ids) => {
    const els = ids ? doc.els.filter((e) => ids.includes(e.id)) : doc.els;
    return G.bbox(els.flatMap((e) => [...M.world(e), ...M.contorno(e)]));
  };

  window.M = M;
})();
