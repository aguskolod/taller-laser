// Kits de trofeos de terceros (vectores de CorelDRAW): cada color del dibujo pasa a ser una capa de material,
// los textos quedan editables y se le agrega la base con encastre.
(function () {
  const KIT = { tipo: "Trofeos", total: 24, archivo: "js/kits/trofeos1.js" };
  const S = 0.15; // mm por unidad del archivo (los trofeos quedan de ~20 cm de alto)

  // ---------- Carga diferida (el archivo pesa ~800 KB) ----------
  let promesa = null;
  KIT.listo = () => !!(window.KITS && KITS.trofeos1);
  KIT.cargar = () => promesa || (promesa = new Promise((ok, mal) => {
    if (KIT.listo()) return ok();
    const s = document.createElement("script");
    s.src = KIT.archivo + (window.VERSION_APP ? "?v=" + VERSION_APP : "");
    s.onload = () => ok();
    s.onerror = () => { promesa = null; mal(new Error("No se pudo cargar el kit")); };
    document.head.appendChild(s);
  }));

  // ---------- Color → material más parecido ----------
  const lab = ([r, g, b]) => {
    const f = (c) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
    const R = f(r), G_ = f(g), B = f(b);
    const X = (R * 0.4124 + G_ * 0.3576 + B * 0.1805) / 0.95047, Y = R * 0.2126 + G_ * 0.7152 + B * 0.0722, Z = (R * 0.0193 + G_ * 0.1192 + B * 0.9505) / 1.08883;
    const h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    return [116 * h(Y) - 16, 500 * (h(X) - h(Y)), 200 * (h(Y) - h(Z))];
  };
  const rgb = (c) => {
    c = String(c).trim();
    if (c[0] === "#") { const n = c.length === 4 ? c.slice(1).split("").map((x) => x + x).join("") : c.slice(1, 7); return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)); }
    const m = c.match(/[\d.]+/g); return m ? m.slice(0, 3).map(Number) : [0, 0, 0];
  };
  KIT.lab = lab; KIT.rgb = rgb;
  KIT.material = (color) => {
    const L = lab(rgb(color));
    let best = "madera", d = Infinity;
    for (const [k, m] of Object.entries(R.MATERIALS)) {
      if (m.fill.startsWith("rgba")) continue;
      const M_ = lab(rgb(m.fill));
      // colores neutros (negro, gris, blanco): primero MDF, que es lo que más se usa
      const neutro = Math.hypot(L[1], L[2]) < 20, acr = m.grupo === "Acrílico";
      const dd = (L[0] - M_[0]) ** 2 + (L[1] - M_[1]) ** 2 + (L[2] - M_[2]) ** 2 + (neutro && acr ? 400 : 0);
      if (dd < d) { d = dd; best = k; }
    }
    return best;
  };

  // ---------- Armar un diseño por capas a partir de trazos de colores apilados ----------
  // piezas: [{ polys (mm), color }] en orden de abajo hacia arriba.
  // Cada pieza va a la primera capa de su color que esté por encima de todo lo que pisa; si no hay, capa nueva arriba.
  KIT.apilar = (piezas) => {
    const capas = [];
    for (const p of piezas) {
      if (!p.polys.length) continue;
      const pb = G.bbox(p.polys);
      let t = -1;
      capas.forEach((c, i) => {
        const cb = c.bb;
        if (pb.x > cb.x + cb.w || cb.x > pb.x + pb.w || pb.y > cb.y + cb.h || cb.y > pb.y + pb.h) return;
        const inter = G.intersection(c.union, p.polys);
        if (inter.some((q) => Math.abs(G.area(q)) > 0.3)) t = i;
      });
      let c = capas.find((x, i) => i > t && x.material === p.material) || null;
      if (!c && t >= 0 && capas[t].material === p.material) c = capas[t];
      if (!c) { c = { material: p.material, piezas: [], union: [], bb: pb }; capas.push(c); }
      c.piezas.push(p);
      c.union = G.union(c.union, p.polys);
      c.bb = G.bbox(c.union);
    }
    return capas;
  };

  // Pata + base con ranura, atadas al espesor (igual que en las plantillas propias)
  KIT.encastre = (capa, cuerpo, base = capa) => {
    const B = G.bbox(cuerpo);
    const span = G.spanAt(cuerpo, B.y + B.h - 1.5) || [B.x, B.x + B.w];
    const ancho = Math.max(20, Math.min(60, (span[1] - span[0]) * 0.8, B.w * 0.5));
    const cx = (span[0] + span[1]) / 2, yPie = B.y + B.h;
    const pata = M.nuevaForma("rect", { capa: capa.id, x: cx, y: yPie + 1.25, w: ancho, h: 3.5, ajusta: "espesor", encaja: base.id, solapa: 0.5, p: { radio: 0 } });
    const bw = Math.max(ancho + 50, B.w * 1.15), bx = B.x + B.w + 25 + bw / 2, by = yPie - 35;
    const g = M.uid("g");
    const pie = M.nuevaForma("rect", { capa: base.id, x: bx, y: by, w: bw, h: 70, grupo: g, p: { radio: 3 } });
    const ranura = M.nuevaForma("rect", { capa: base.id, x: bx, y: by + 10, w: ancho + 0.15, h: 3.15, laser: "calar", ajusta: "espesor", encaja: capa.id, par: pata.id, grupo: g, p: { radio: 0 } });
    return { pata, base: pie, ranura };
  };

  // Capa "Base" abajo de todo, atada al fondo (doc.capas[0] antes de llamarla)
  KIT.capaBase = (doc) => {
    const f = doc.capas[0];
    const b = { id: M.uid("c"), nombre: "Base", material: f.material, espesor: f.espesor, visible: true, sigue: f.id };
    doc.capas.unshift(b);
    return b;
  };

  // Textos de ejemplo del kit ("LOGO" / "TORNEO") → texto editable; líneas apiladas se juntan en uno
  const textos = (items) => {
    const ts = items.filter((x) => x.t && x.t.length <= 30).map((x) => {
      const w = x.s * 0.62 * x.t.length;
      return { texto: x.t, cx: (x.x + w / 2) * S, cy: (x.y - x.s * 0.36) * S, h: x.s * S };
    });
    const out = [];
    for (const t of ts) {
      const prev = out[out.length - 1];
      if (prev && Math.abs(prev.cx - t.cx) < prev.h * 3 && t.cy - prev.cyFin > 0 && t.cy - prev.cyFin < t.h * 1.4) {
        prev.texto += "\n" + t.texto; prev.cy = (prev.cy0 + t.cy) / 2; prev.cyFin = t.cy; prev.n++;
      } else out.push({ ...t, cy0: t.cy, cyFin: t.cy, n: 1 });
    }
    return out;
  };

  KIT.doc = (i) => {
    const items = KITS.trofeos1[i];
    const piezas = items.filter((x) => x.d).map((x) => {
      const subs = VEC.parsePath(x.d).filter((s) => s.pts.length > 2).map((s) => s.pts.map(([a, b]) => [a * S, b * S]));
      return { polys: subs.length ? G.unionEvenOdd(subs).filter((q) => Math.abs(G.area(q)) > 0.05) : [], material: KIT.material(x.f) };
    });
    // llevar todo cerca del origen
    const bb = G.bbox(piezas.flatMap((p) => p.polys)), dx = 20 - bb.x, dy = 20 - bb.y;
    for (const p of piezas) p.polys = G.translate(p.polys, dx, dy);
    const capasK = KIT.apilar(piezas);
    const doc = { ...M.nuevoDoc(), nombre: `Trofeo kit ${i + 1}`, capas: [], els: [] };
    const cont = {};
    capasK.forEach((c, k) => {
      const m = R.MATERIALS[c.material];
      cont[c.material] = (cont[c.material] || 0) + 1;
      const capa = { id: M.uid("c"), nombre: k === 0 ? "Fondo" : m.corto + (cont[c.material] > 1 ? ` ${cont[c.material]}` : ""), material: c.material, espesor: m.espesor || 3, visible: true };
      c.capa = capa;
      doc.capas.push(capa);
      // una pieza por parte suelta (así se pueden mover o borrar por separado)
      for (const parte of agrupar(c.union)) doc.els.push(M.desdePolys(parte, { capa: capa.id, laser: "cortar", nombre: m.corto }));
    });
    // textos: grabados en la capa más alta que tienen debajo
    for (const t of textos(items)) {
      const x = t.cx + dx, y = t.cy0 + dy + (t.cyFin - t.cy0) / 2;
      let capa = capasK[0].capa;
      for (const c of capasK) if (c.union.some((q) => puntoEn(q, x, y)) && dentro(c.union, x, y)) capa = c.capa;
      const el = M.nuevoTexto(t.texto, { capa: capa.id, x, y, p: { alto: Math.max(2.5, t.h * 0.62), fuente: "Montserrat ExtraBold", interlineado: 1.25 } });
      doc.els.push(el);
    }
    // base con encastre en la capa de abajo
    const capaBase = KIT.capaBase(doc);
    const { pata, base, ranura } = KIT.encastre(doc.capas[1], capasK[0].union, capaBase);
    const cuerpo = doc.els.filter((e) => e.capa === doc.capas[1].id && e.kind === "imagen");
    const g = M.uid("g");
    for (const e of cuerpo) e.grupo = g;
    pata.grupo = g;
    doc.els.unshift(pata, base, ranura);
    M.ajustar(doc);
    return doc;
  };

  // Separa una unión en partes (cada contorno exterior con sus agujeros)
  const agrupar = (polys) => {
    if (!polys.length) return [];
    const mayor = polys.reduce((a, b) => (Math.abs(G.area(a)) > Math.abs(G.area(b)) ? a : b));
    const signo = G.area(mayor) > 0;
    const ext = polys.filter((p) => G.area(p) > 0 === signo);
    const huecos = polys.filter((p) => !ext.includes(p));
    const de = new Map(ext.map((e) => [e, [e]]));
    for (const h of huecos) {
      const cont = ext.filter((e) => puntoEn(e, h[0][0], h[0][1]));
      if (cont.length) de.get(cont.reduce((a, b) => (Math.abs(G.area(a)) < Math.abs(G.area(b)) ? a : b))).push(h);
    }
    return [...de.values()];
  };
  const puntoEn = (poly, x, y) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const dentro = (polys, x, y) => polys.reduce((c, p) => c ^ puntoEn(p, x, y), false);
  KIT.puntoEn = puntoEn; KIT.dentro = dentro; KIT.partes = agrupar;

  window.KIT = KIT;
})();
