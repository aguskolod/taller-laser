// Biblioteca de formas. Cada forma genera polígonos centrados en (0,0) que llenan una caja de w×h mm.
(function () {
  const fit = (polys, w, h) => {
    const b = G.bbox(polys);
    const sx = w / (b.w || 1), sy = h / (b.h || 1);
    return G.map(polys, ([x, y]) => [(x - b.x - b.w / 2) * sx, (y - b.y - b.h / 2) * sy]);
  };
  const rounded = (polys, r) => (r > 0 ? G.offset(G.offset(polys, -r, "round"), r, "round") : polys);

  // Siluetas de trofeo (base en y=0, punta en y=-1), en una caja 1×1
  const arco = () => {
    const W = 1, H = 1.6, B = W * 0.66, hs = H * 0.5, T2 = W * 0.84, r = T2 / 2;
    return [[[-B / 2, 0], [-W / 2, -hs], [-T2 / 2, -hs], ...G.arcPts(0, -(H - r), r, Math.PI, 2 * Math.PI, 48), [T2 / 2, -hs], [W / 2, -hs], [B / 2, 0]]];
  };
  const escudo = () => {
    const W = 1, H = 1.2, B = W * 0.0001;
    return [[
      ...G.cubic([0, 0], [-W * 0.3, -H * 0.08], [-W / 2, -H * 0.25], [-W / 2, -H * 0.55], 24),
      [-W / 2, -H * 0.93],
      ...G.quad([-W / 2, -H * 0.93], [0, -H * 1.07], [W / 2, -H * 0.93], 24),
      [W / 2, -H * 0.55],
      ...G.cubic([W / 2, -H * 0.55], [W / 2, -H * 0.25], [W * 0.3, -H * 0.08], [B, 0], 24),
    ]];
  };
  const llama = () => {
    const W = 1, H = 1.6, B = W * 0.74, tip = [-W * 0.16, -H];
    return [[
      [B / 2, 0],
      ...G.cubic([B / 2, 0], [W * 0.62, -H * 0.36], [W * 0.42, -H * 0.8], tip, 40),
      ...G.cubic(tip, [-W * 0.26, -H * 0.86], [-W * 0.58, -H * 0.66], [-W * 0.5, -H * 0.4], 30),
      ...G.cubic([-W * 0.5, -H * 0.4], [-W * 0.44, -H * 0.2], [-W * 0.4, -H * 0.06], [-B / 2, 0], 20),
    ]];
  };
  // Copa clásica: cuenco con asas, tallo y pie (base en y=0)
  const copa = () => {
    const ring = (cx, cy, ro, ri) => G.difference([G.ellipse(cx, cy, ro, ro, 0, 48)], [G.ellipse(cx, cy, ri, ri, 0, 48)]);
    const cuenco = [[
      [-0.31, -1.27], [0.31, -1.27],
      ...G.cubic([0.31, -1.27], [0.31, -0.96], [0.2, -0.74], [0.05, -0.7], 30),
      ...G.cubic([-0.05, -0.7], [-0.2, -0.74], [-0.31, -0.96], [-0.31, -1.27], 30),
    ]];
    return G.union([
      ...cuenco,
      G.roundRect(-0.35, -1.33, 0.7, 0.07, 0.02),
      ...ring(-0.33, -1.06, 0.17, 0.1), ...ring(0.33, -1.06, 0.17, 0.1),
      G.rect(-0.055, -0.74, 0.11, 0.46),
      G.ellipse(0, -0.56, 0.1, 0.04, 0, 32),
      [[-0.1, -0.3], [0.1, -0.3], [0.24, -0.09], [-0.24, -0.09]],
      G.roundRect(-0.3, -0.1, 0.6, 0.1, 0.015),
    ]);
  };
  const corazon = () => {
    const pts = [];
    for (let i = 0; i < 120; i++) {
      const t = (i / 120) * Math.PI * 2;
      pts.push([16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
    }
    return [pts];
  };
  const regular = (n, rIn = 1) => {
    const pts = [];
    const k = rIn < 1 ? 2 : 1;
    for (let i = 0; i < n * k; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / (n * k);
      const r = k === 2 && i % 2 ? rIn : 1;
      pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return [pts];
  };
  // Corona de laureles: dos ramas que suben por los costados
  const laureles = (hojas = 7) => {
    const polys = [], R = 30, leafLen = 9;
    for (const side of [-1, 1]) {
      const a0 = Math.PI / 2 + side * 0.42, a1 = Math.PI / 2 + side * 2.55;
      polys.push([...G.arcPts(0, 0, R + 0.55, a0, a1, 40), ...G.arcPts(0, 0, R - 0.55, a1, a0, 40)]);
      for (let i = 0; i < hojas; i++) {
        const t = (i + 0.5) / hojas, a = a0 + (a1 - a0) * t;
        const len = leafLen * (1 - 0.35 * t);
        const tang = [-Math.sin(a) * side, Math.cos(a) * side], nor = [Math.cos(a), Math.sin(a)];
        for (const k of [-1, 1]) {
          const tilt = Math.atan2(tang[1], tang[0]) + k * 0.55 * side, off = len * 0.42;
          polys.push(G.leaf(R * nor[0] + k * nor[0] * off * 0.8 + tang[0] * len * 0.25,
            R * nor[1] + k * nor[1] * off * 0.8 + tang[1] * len * 0.25, len, len * 0.42, tilt));
        }
      }
    }
    return G.union(polys);
  };

  // ---------- Formas sueltas para decorar ----------
  const gota = () => [Array.from({ length: 96 }, (_, i) => { const t = (i / 96) * Math.PI * 2; return [Math.sin(t) * Math.sin(t / 2) ** 1.3, -Math.cos(t)]; })];
  const rayo = () => [[[0.15, -1], [-0.55, 0.12], [-0.02, 0.12], [-0.2, 1], [0.55, -0.18], [0.03, -0.18], [0.3, -1]]];
  const luna = () => G.difference([G.circle(0, 0, 1, 72)], [G.circle(0.45, -0.2, 0.82, 72)]);
  const nube = () => G.union([G.circle(-0.55, 0.1, 0.42, 40), G.circle(-0.05, -0.2, 0.58, 48), G.circle(0.55, 0.05, 0.45, 40), G.roundRect(-0.95, 0.05, 1.9, 0.47, 0.22)]);
  const flecha = (p) => { const c = p.cuerpo / 100; return [[[-1, -c / 2], [0.25, -c / 2], [0.25, -0.5], [1, 0], [0.25, 0.5], [0.25, c / 2], [-1, c / 2]]]; };
  const sello = (n) => { const pts = []; for (let i = 0; i < n * 8; i++) { const a = (i / (n * 8)) * Math.PI * 2; const r = 1 - 0.07 * (0.5 + 0.5 * Math.cos(a * n)); pts.push([r * Math.cos(a), r * Math.sin(a)]); } return [pts]; };
  const engranaje = (n, ag) => {
    const pts = [];
    for (let i = 0; i < n; i++) for (const [t, r] of [[0, 0.8], [0.12, 1], [0.38, 1], [0.5, 0.8]]) { const a = ((i + t) / n) * Math.PI * 2; pts.push([r * Math.cos(a), r * Math.sin(a)]); }
    return G.difference([pts], ag > 0 ? [G.circle(0, 0, ag / 100, 48)] : []);
  };
  const corona = () => [[[-1, 0.6], [-1, -0.45], [-0.5, 0.05], [0, -0.75], [0.5, 0.05], [1, -0.45], [1, 0.6]]].concat([]);
  const pelota = () => {
    const out = [G.circle(0, 0, 1, 96)], hue = [];
    const pent = (cx, cy, r, rot) => Array.from({ length: 5 }, (_, i) => { const a = rot + (i / 5) * Math.PI * 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
    hue.push(pent(0, 0, 0.3, -Math.PI / 2));
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + Math.PI / 5 + (i / 5) * Math.PI * 2; hue.push(pent(0.78 * Math.cos(a), 0.78 * Math.sin(a), 0.26, a + Math.PI)); }
    return G.difference(out, G.intersection(G.union(hue), [G.circle(0, 0, 0.94, 96)]));
  };
  const huella = () => G.union([G.ellipse(0, 0.35, 0.55, 0.45, 0, 48), G.ellipse(-0.62, -0.25, 0.2, 0.27, -0.3, 30), G.ellipse(-0.22, -0.6, 0.2, 0.28, -0.1, 30), G.ellipse(0.22, -0.6, 0.2, 0.28, 0.1, 30), G.ellipse(0.62, -0.25, 0.2, 0.27, 0.3, 30)]);
  const hoja = () => G.union([G.leaf(0, 0, 2, 0.9, -Math.PI / 2, 40), G.rect(-0.03, 0.85, 0.06, 0.35)]);
  const rombo = () => [[[0, -1], [1, 0], [0, 1], [-1, 0]]];
  const banderin = () => [[[-1, -1], [1, -1], [1, 0.55], [0, 1], [-1, 0.55]]];

  const P = (k, l, d, min, max, step = 1) => ({ k, l, d, min, max, step });
  const FORMAS = {
    rect: { nombre: "Rectángulo", d: [80, 50], params: [P("radio", "Esquinas (mm)", 3, 0, 200, 0.5)],
      gen: (w, h, p) => [G.roundRect(-w / 2, -h / 2, w, h, p.radio)] },
    circulo: { nombre: "Círculo", d: [60, 60],
      gen: (w, h) => [G.ellipse(0, 0, w / 2, h / 2, 0, Math.max(48, Math.ceil((Math.PI * (w + h)) / 1.2)))] },
    anillo: { nombre: "Aro", d: [60, 60], params: [P("grosor", "Grosor (mm)", 1.2, 0.3, 40, 0.1)],
      gen: (w, h, p) => {
        const n = Math.max(48, Math.ceil((Math.PI * (w + h)) / 1.2)), g = Math.min(p.grosor, w / 2 - 0.1, h / 2 - 0.1);
        return [G.ellipse(0, 0, w / 2, h / 2, 0, n), G.ellipse(0, 0, w / 2 - g, h / 2 - g, 0, n).reverse()];
      } },
    poligono: { nombre: "Polígono", d: [60, 60], params: [P("lados", "Lados", 6, 3, 16), P("radio", "Redondeo (mm)", 0, 0, 30, 0.5)],
      gen: (w, h, p) => rounded(fit(regular(p.lados), w, h), p.radio) },
    estrella: { nombre: "Estrella", d: [60, 60], params: [P("puntas", "Puntas", 5, 3, 16), P("interior", "Interior (%)", 45, 15, 90), P("radio", "Redondeo (mm)", 0, 0, 10, 0.5)],
      gen: (w, h, p) => rounded(fit(regular(p.puntas, p.interior / 100), w, h), p.radio) },
    copa: { nombre: "Copa", d: [150, 200], gen: (w, h) => fit(copa(), w, h) },
    cinta: { nombre: "Cinta", d: [110, 22], params: [P("muesca", "Muesca (mm)", 6, 0, 40, 0.5)],
      gen: (w, h, p) => { const n = Math.min(p.muesca, w / 2 - 1); return [[[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2 - n, 0], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2 + n, 0]]]; } },
    corazon: { nombre: "Corazón", d: [60, 54], gen: (w, h) => fit(corazon(), w, h) },
    escudo: { nombre: "Escudo", d: [110, 130], gen: (w, h) => fit(escudo(), w, h) },
    arco: { nombre: "Arco", d: [130, 210], gen: (w, h) => fit(arco(), w, h) },
    llama: { nombre: "Llama", d: [130, 210], gen: (w, h) => fit(llama(), w, h) },
    gota: { nombre: "Gota", d: [40, 60], gen: (w, h) => fit(gota(), w, h) },
    rayo: { nombre: "Rayo", d: [40, 70], gen: (w, h) => fit(rayo(), w, h) },
    luna: { nombre: "Luna", d: [50, 56], gen: (w, h) => fit(luna(), w, h) },
    nube: { nombre: "Nube", d: [80, 50], gen: (w, h) => fit(nube(), w, h) },
    flecha: { nombre: "Flecha", d: [80, 40], params: [P("cuerpo", "Grosor (%)", 40, 10, 90)], gen: (w, h, p) => fit(flecha(p), w, h) },
    rombo: { nombre: "Rombo", d: [50, 70], gen: (w, h) => fit(rombo(), w, h) },
    banderin: { nombre: "Banderín", d: [60, 80], gen: (w, h) => fit(banderin(), w, h) },
    sello: { nombre: "Sello", d: [60, 60], params: [P("ondas", "Ondas", 18, 6, 40)], gen: (w, h, p) => fit(sello(p.ondas), w, h) },
    engranaje: { nombre: "Engranaje", d: [60, 60], params: [P("dientes", "Dientes", 12, 5, 40), P("agujero", "Agujero (%)", 30, 0, 70)], gen: (w, h, p) => fit(engranaje(p.dientes, p.agujero), w, h) },
    corona: { nombre: "Corona", d: [70, 50], gen: (w, h) => fit(corona(), w, h) },
    pelota: { nombre: "Pelota", d: [60, 60], gen: (w, h) => fit(pelota(), w, h) },
    huella: { nombre: "Huella", d: [50, 50], gen: (w, h) => fit(huella(), w, h) },
    hoja: { nombre: "Hoja", d: [30, 60], gen: (w, h) => fit(hoja(), w, h) },
    marco: { nombre: "Marco", d: [100, 70], params: [P("borde", "Borde (mm)", 5, 0.5, 40, 0.5)], gen: (w, h, p) => { const b = Math.min(p.borde, w / 2 - 0.5, h / 2 - 0.5); return [G.roundRect(-w / 2, -h / 2, w, h, Math.min(6, h / 4)), G.roundRect(-w / 2 + b, -h / 2 + b, w - 2 * b, h - 2 * b, Math.max(0.5, Math.min(6, h / 4) - b)).reverse()]; } },
    laureles: { nombre: "Laureles", d: [50, 46], params: [P("hojas", "Hojas por rama", 7, 3, 14)], gen: (w, h, p) => fit(laureles(p.hojas), w, h) },
  };

  window.SHAPES = { FORMAS, fit };
})();
