// Acomodo de piezas en la plancha ("nesting") para gastar la menor cantidad de material.
// Método: cada pieza se rasteriza (con la separación incluida) en una grilla de ~1 mm y se ubica en el primer
// lugar libre de arriba hacia abajo y de izquierda a derecha, probando varios giros. Usa la forma real, no la
// caja: las piezas se encastran entre sí y las chicas pueden entrar en los huecos de las grandes.
(function () {
  const N = {};

  const inside = (pt, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };

  /** Separa cada capa en piezas sueltas (cada contorno exterior con sus agujeros y su grabado). */
  N.partes = (doc) => {
    const out = [];
    for (const pc of M.piezas(doc)) {
      if (!pc.cut.length) continue;
      const outers = pc.cut.filter((p) => G.isOuter(p));
      const holes = pc.cut.filter((p) => !G.isOuter(p));
      const parts = outers.map((o) => ({ outer: o, cut: [o], engrave: [], linea: [], area: Math.abs(G.area(o)) }));
      const owner = (pt) => {
        let best = null;
        for (const p of parts) if (inside(pt, p.outer) && (!best || p.area < best.area)) best = p;
        return best;
      };
      for (const h of holes) { const p = owner(h[0]); if (p) { p.cut.push(h); p.area -= Math.abs(G.area(h)); } }
      for (const e of pc.engrave) { const b = G.bbox([e]); const p = owner(e[0]) || owner([b.x + b.w / 2, b.y + b.h / 2]); if (p) p.engrave.push(e); }
      for (const l of pc.linea) { const p = owner(l[0]); if (p) p.linea.push(l); }
      parts.forEach((p, i) => out.push({ id: `${pc.capa.id}:${i}`, capa: pc.capa.nombre, material: pc.material, ...p }));
    }
    return out;
  };

  // ---------- Rasterizado ----------
  function rasterize(polys, res) {
    const bb = G.bbox(polys);
    const w = Math.max(1, Math.ceil(bb.w / res)), h = Math.max(1, Math.ceil(bb.h / res));
    const rows = [];
    let cells = 0;
    for (let j = 0; j < h; j++) {
      const y = bb.y + (j + 0.5) * res, xs = [];
      for (const p of polys) for (let i = 0, k = p.length - 1; i < p.length; k = i++) {
        const [xa, ya] = p[k], [xb, yb] = p[i];
        if ((ya <= y && yb > y) || (yb <= y && ya > y)) xs.push(xa + ((y - ya) / (yb - ya)) * (xb - xa));
      }
      xs.sort((a, b) => a - b);
      const runs = [];
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.max(0, Math.ceil((xs[i] - bb.x) / res - 0.5)), b = Math.min(w - 1, Math.floor((xs[i + 1] - bb.x) / res - 0.5));
        if (b >= a) { runs.push(a, b); cells += b - a + 1; }
      }
      rows.push(runs);
    }
    return { w, h, rows, bb, cells };
  }

  const rotar = (polys, deg) => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    return G.map(polys, ([x, y]) => [x * c - y * s, x * s + y * c]);
  };

  // ---------- Plancha (grilla de ocupación) ----------
  class Hoja {
    constructor(W, H, res, borde) {
      this.res = res; this.GW = Math.floor(W / res); this.GH = Math.floor(H / res);
      this.occ = new Uint8Array(this.GW * this.GH);
      this.last = new Int32Array(this.GW * this.GH).fill(-1);
      this.items = [];
      const b = Math.max(0, Math.round(borde / res));
      if (b) for (let y = 0; y < this.GH; y++) for (let x = 0; x < this.GW; x++)
        if (x < b || y < b || x >= this.GW - b || y >= this.GH - b) this.occ[y * this.GW + x] = 1;
      for (let y = 0; y < this.GH; y++) this.fila(y);
    }
    fila(y) {
      const o = y * this.GW;
      let l = -1;
      for (let x = 0; x < this.GW; x++) { if (this.occ[o + x]) l = x; this.last[o + x] = l; }
    }
    // 0 si entra; si no, cuánto saltar en x
    choque(m, gx, gy) {
      for (let j = 0; j < m.h; j++) {
        const r = m.rows[j], o = (gy + j) * this.GW;
        for (let i = 0; i < r.length; i += 2) {
          const xa = gx + r[i], xb = gx + r[i + 1];
          const lo = this.last[o + xb];
          if (lo >= xa) return lo - xa + 1;
        }
      }
      return 0;
    }
    buscar(m) {
      if (m.w > this.GW || m.h > this.GH) return null;
      for (let gy = 0; gy <= this.GH - m.h; gy++) {
        let gx = 0;
        while (gx <= this.GW - m.w) {
          const j = this.choque(m, gx, gy);
          if (!j) return [gx, gy];
          gx += j;
        }
      }
      return null;
    }
    ocupar(m, gx, gy) {
      for (let j = 0; j < m.h; j++) {
        const r = m.rows[j], o = (gy + j) * this.GW;
        for (let i = 0; i < r.length; i += 2) this.occ.fill(1, o + gx + r[i], o + gx + r[i + 1] + 1);
        this.fila(gy + j);
      }
    }
  }

  /**
   * Acomoda las piezas de un material.
   * opts: { W, H, sep, margen, giro (0 | 90 | 45), copias, llenar }
   * Devuelve { hojas: [{ items: [{ part, rot, tx, ty }] , ext }], noEntran, copias }
   */
  // Prueba varios órdenes de colocación y se queda con el que mejor aprovecha la plancha.
  N.acomodar = (parts, opts) => {
    if (opts.barrido === "v") {
      // Marco girado: el barrido vertical pasa a ser horizontal. Se acomoda ahí y se vuelve a la plancha real.
      const prox = parts.map((p) => ({ ...p, id: p.id + "|v", orig: p, cut: rotar(p.cut, 90), engrave: rotar(p.engrave, 90), linea: rotar(p.linea, 90) }));
      const r = N.acomodar(prox, { ...opts, W: opts.H, H: opts.W, barrido: "h" });
      for (const h of r.hojas) {
        for (const it of h.items) { const tx = it.tx; it.part = it.part.orig; it.tx = it.ty; it.ty = opts.H - tx; }
        medir(h, opts.W, opts.H, true);
      }
      r.noEntran = r.noEntran.map((p) => p.orig || p);
      return r;
    }
    // Primero el material: se prueba con y sin la regla del grabado y gana el que entra más;
    // si entran igual, el que graba más rápido.
    if (opts.barrido === "libre" || !parts.some((p) => p.engrave.length)) return acomodarModo(parts, { ...opts, optGrabado: false });
    const sinG = acomodarModo(parts, { ...opts, optGrabado: false });
    const conG = acomodarModo(parts, { ...opts, optGrabado: true, piso: sinG.copias || 0 });
    const clave = (r) => [-(r.copias || 0), r.noEntran.length, r.hojas.length, r.hojas.reduce((s, h) => s + h.ext.grabado, 0)];
    const A = clave(conG), B = clave(sinG);
    for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) return A[i] < B[i] ? conG : sinG;
    return conG;
  };

  function acomodarModo(parts, opts) {
    const bb = (p) => G.bbox(p.cut);
    const ordenes = [
      (a, b) => { const A = bb(a), B = bb(b); return B.w * B.h - A.w * A.h; },
      (a, b) => Math.max(bb(b).w, bb(b).h) - Math.max(bb(a).w, bb(a).h),
      (a, b) => b.area - a.area,
      (a, b) => bb(b).h - bb(a).h,
    ];
    const cache = new Map();
    // k copias: cada pieza repetida k veces, todas en el orden elegido (las grandes primero)
    const expandir = (orden, k) => orden.flatMap((p) => Array(k).fill(p));
    let best = null;
    if (opts.llenar) {
      // cuántos juegos completos entran en UNA plancha: búsqueda binaria acomodando todo de cero
      const util = Math.max(0, opts.W - 2 * (opts.margen || 0)) * Math.max(0, opts.H - 2 * (opts.margen || 0));
      const area = parts.reduce((s, p) => s + p.area, 0) || 1;
      const tope = Math.max(1, Math.min(400, Math.floor(util / area)));
      for (const o of ordenes) {
        const orden = [...parts].sort(o);
        const prueba = (k) => acomodar1(expandir(orden, k), { ...opts, unaHoja: true }, cache);
        let lo = 0, hi = tope, r0 = null;
        if (opts.piso) {
          // ya se sabe cuántos entran sin la regla del grabado: alcanza con ver si llega (o pasa) a esa cantidad
          const r = prueba(opts.piso);
          if (r.noEntran.length) continue;
          lo = opts.piso; r0 = r;
          const r1 = prueba(opts.piso + 1);
          if (r1.noEntran.length) hi = lo; else { lo = opts.piso + 1; r0 = r1; }
        }
        if (best && !opts.piso) { const r = prueba(best.copias); if (r.noEntran.length) continue; lo = best.copias; r0 = r; }
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          const r = prueba(mid);
          if (r.noEntran.length) hi = mid - 1; else { lo = mid; r0 = r; }
        }
        const rr = lo > 0 ? r0 || prueba(lo) : null;
        const tg = rr ? rr.hojas.reduce((s, h) => s + h.ext.grabado, 0) : 0;
        if (lo > 0 && (!best || lo > best.copias || (lo === best.copias && tg < best.tg))) best = { ...rr, copias: lo, tg };
      }
      return best || { hojas: [], noEntran: [...parts], copias: 0 };
    }
    const k = Math.max(1, opts.copias || 1);
    for (const o of ordenes) {
      const r = acomodar1(expandir([...parts].sort(o), k), opts, cache);
      const ult = r.hojas[r.hojas.length - 1];
      const tg = r.hojas.reduce((s, h) => s + h.ext.grabado, 0);
      const score = r.noEntran.length * 1e12 + r.hojas.length * 1e9 + (opts.optGrabado ? tg * 10 : 0) + (ult ? ult.ext.h * ult.ext.w * 1e-3 : 0);
      if (!best || score < best.score) best = { ...r, copias: k, score };
    }
    return best;
  }

  function acomodar1(orden, opts, masks) {
    const { W, H, sep = 2, margen = 5, giro = 90 } = opts;
    const res = Math.max(0.5, Math.min(1.5, Math.sqrt((W * H) / 260000)));
    const d = sep / 2 + 0.71 * res;
    const angs = giro === 0 ? [0] : giro === 45 ? [0, 45, 90, 135, 180, 225, 270, 315] : [0, 90, 180, 270];
    // máscaras por pieza y giro (se reusan en las copias y entre intentos)
    const maskOf = (p) => {
      if (masks.has(p.id + (opts.optGrabado ? "|g" : ""))) return masks.get(p.id + (opts.optGrabado ? "|g" : ""));
      const vs = [];
      const seen = new Set();
      let angP = angs;
      if (opts.optGrabado && p.engrave.length) {
        // menos pasadas = grabado lo más bajo posible (el cabezal barre en horizontal en este marco)
        const altos = angs.map((a) => G.bbox(rotar(p.engrave, a)).h);
        const min = Math.min(...altos);
        angP = angs.filter((a, i) => altos[i] <= min * 1.05 + 0.5);
      }
      for (const a of angP) {
        const P = rotar(p.cut, a);
        const Q = G.offset(P, d, "round");
        const m = rasterize(Q, res);
        const key = m.w + "x" + m.h + ":" + JSON.stringify(m.rows);
        if (seen.has(key)) continue; // giros que dan lo mismo (círculos, cuadrados)
        seen.add(key);
        vs.push({ a, m, qb: m.bb });
      }
      masks.set(p.id + (opts.optGrabado ? "|g" : ""), vs);
      return vs;
    };
    const hojas = [];
    const noEntran = [];
    const nueva = () => { const h = new Hoja(W, H, res, Math.max(0, margen - sep / 2)); hojas.push(h); return h; };

    const ubicar = (p, soloPrimera = false) => {
      const vs = maskOf(p);
      const lista = soloPrimera ? (hojas[0] ? [hojas[0]] : [nueva()]) : hojas;
      for (const h of lista) {
        let best = null;
        for (const v of vs) {
          const pos = h.buscar(v.m);
          if (!pos) continue;
          const score = (pos[1] + v.m.h) * 1e5 + pos[0] + v.m.w;
          if (!best || score < best.score) best = { v, pos, score };
        }
        if (best) {
          h.ocupar(best.v.m, best.pos[0], best.pos[1]);
          h.items.push({ part: p, rot: best.v.a, tx: best.pos[0] * res - best.v.qb.x, ty: best.pos[1] * res - best.v.qb.y });
          return true;
        }
      }
      if (soloPrimera) return false;
      const h = nueva();
      for (const v of vs) {
        const pos = h.buscar(v.m);
        if (pos) {
          h.ocupar(v.m, pos[0], pos[1]);
          h.items.push({ part: p, rot: v.a, tx: pos[0] * res - v.qb.x, ty: pos[1] * res - v.qb.y });
          return true;
        }
      }
      hojas.pop();
      noEntran.push(p);
      return false;
    };

    if (opts.optGrabado) orden = [...orden.filter((p) => p.engrave.length), ...orden.filter((p) => !p.engrave.length)];
    if (opts.unaHoja) {
      nueva();
      for (const p of orden) if (!ubicar(p, true)) { noEntran.push(p); break; }
    } else {
      for (const p of orden) ubicar(p);
    }
    for (const h of hojas) medir(h, W, H);
    return { hojas, noEntran };
  }

  // Tiempo de grabado aproximado: el cabezal barre en horizontal; en cada línea recorre desde el primer
  // hasta el último grabado de esa altura (más el sobrerrecorrido para frenar y volver).
  N.GRABADO = { velocidad: 300, paso: 0.1, sobre: 6, porLinea: 0.02 };
  N.tiempoGrabado = (items, vertical = false) => {
    const cajas = [];
    for (const it of items) for (const e of N.ubicada(it).engrave) {
      const b = G.bbox([e]);
      cajas.push(vertical ? [b.y, b.y1, b.x, b.x1] : [b.x, b.x1, b.y, b.y1]);
    }
    if (!cajas.length) return 0;
    const g = N.GRABADO, dy = 0.5;
    const y0 = Math.min(...cajas.map((c) => c[2])), y1 = Math.max(...cajas.map((c) => c[3]));
    let t = 0;
    for (let y = y0 + dy / 2; y < y1; y += dy) {
      let a = Infinity, b = -Infinity;
      for (const c of cajas) if (c[2] <= y && y <= c[3]) { if (c[0] < a) a = c[0]; if (c[1] > b) b = c[1]; }
      if (b > a) t += (dy / g.paso) * ((b - a + 2 * g.sobre) / g.velocidad + g.porLinea);
    }
    return t;
  };
  function medir(h, W, H, vertical = false) {
    const geo = h.items.flatMap((it) => N.ubicada(it).cut);
    const bb = G.bbox(geo);
    const area = h.items.reduce((s, it) => s + it.part.area, 0);
    h.ext = { w: bb.x1, h: bb.y1, area, uso: area / (W * H), grabado: N.tiempoGrabado(h.items, vertical) };
  }

  /** Geometría de una pieza ya ubicada en la plancha. */
  N.ubicada = (it) => {
    const t = (polys) => G.translate(rotar(polys, it.rot), it.tx, it.ty);
    return { cut: t(it.part.cut), engrave: t(it.part.engrave), linea: t(it.part.linea) };
  };

  /** Una hoja → layout para exportar (mismo formato que E.layout). */
  N.layoutDeHoja = (hoja, W, H, nombre) => ({
    w: W, h: H,
    placed: hoja.items.map((it) => ({ pc: { name: nombre, ...N.ubicada(it) }, dx: 0, dy: 0 })),
  });

  /** Acomoda todo el diseño: una o más planchas por material. */
  N.todo = (doc) => {
    const cfg = { copias: 1, sep: 2, margen: 5, giro: 90, llenar: false, barrido: "h", ...(doc.plancha || {}) };
    const parts = N.partes(doc);
    const mats = [...new Set(parts.map((p) => p.material))];
    const W = doc.mesa.w, H = doc.mesa.h;
    let copias = cfg.copias, limita = null;
    const prev = {};
    if (cfg.llenar) {
      // la cantidad de juegos completos la pone el material que menos rinde
      copias = Infinity;
      for (const m of mats) {
        const r = N.acomodar(parts.filter((p) => p.material === m), { ...cfg, W, H, llenar: true });
        prev[m] = r;
        if (r.copias < copias) { copias = r.copias; limita = m; }
      }
      if (!isFinite(copias)) copias = 0;
    }
    const grupos = mats.map((m) => {
      const ya = prev[m] && prev[m].copias === copias ? prev[m] : null;
      const r = ya ? ya : copias > 0 ? N.acomodar(parts.filter((p) => p.material === m), { ...cfg, W, H, copias, llenar: false }) : { hojas: [], noEntran: parts.filter((p) => p.material === m) };
      return { material: m, ...r };
    });
    return { grupos, copias, limita, W, H, cfg };
  };

  window.NEST = N;
})();
