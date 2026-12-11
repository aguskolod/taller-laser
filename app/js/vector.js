// Vectores (SVG o DXF, por ejemplo exportados de CorelDRAW) → contornos en mm, sin volver a trazar.
// Devuelve grupos por lo que hace el láser según el color:
//   rojo = cortar · azul = marcar · relleno = grabar · el resto de las líneas = cortar.
(function () {
  const V = {};
  const PX_MM = 25.4 / 96; // 1 px de SVG = 1/96 pulgada

  // ---------- Colores ----------
  const NOMBRES = { red: "#ff0000", blue: "#0000ff", black: "#000000", white: "#ffffff", none: "none", lime: "#00ff00", green: "#008000", navy: "#000080" };
  const rgb = (c) => {
    if (!c) return null;
    c = c.trim().toLowerCase();
    if (c === "none" || c === "transparent") return null;
    if (NOMBRES[c]) c = NOMBRES[c];
    let m = c.match(/^#([0-9a-f]{3})$/);
    if (m) return m[1].split("").map((h) => parseInt(h + h, 16));
    m = c.match(/^#([0-9a-f]{6})/);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    m = c.match(/rgba?\(([^)]+)\)/);
    if (m) return m[1].split(",").slice(0, 3).map((v) => (v.includes("%") ? parseFloat(v) * 2.55 : parseFloat(v)));
    return [0, 0, 0]; // currentColor, url(#...) y otros: como negro
  };
  const tono = ([r, g, b]) => (r > 150 && g < 110 && b < 110 ? "rojo" : b > 150 && r < 110 && g < 140 ? "azul" : "otro");
  // un relleno se graba; un trazo rojo se corta y uno azul se marca (aunque la forma tenga relleno);
  // un trazo de otro color sin relleno se corta
  V.laserDe = ({ fill, stroke }) => {
    const r = [];
    if (fill) r.push("grabar");
    if (stroke) { const t = tono(stroke); if (t === "rojo") r.push("cortar"); else if (t === "azul") r.push("marcar"); else if (!fill) r.push("cortar"); }
    return r;
  };

  // ---------- Matrices 2D [a b c d e f] ----------
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const ap = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const ID = [1, 0, 0, 1, 0, 0];
  const nums = (s) => (String(s || "").match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number);
  const parseTransform = (t) => {
    let m = ID;
    if (!t) return m;
    const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
    let r;
    while ((r = re.exec(t))) {
      const v = nums(r[2]);
      let n = ID;
      if (r[1] === "matrix" && v.length === 6) n = v;
      else if (r[1] === "translate") n = [1, 0, 0, 1, v[0] || 0, v[1] || 0];
      else if (r[1] === "scale") n = [v[0], 0, 0, v[1] ?? v[0], 0, 0];
      else if (r[1] === "rotate") {
        const a = ((v[0] || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
        n = [c, s, -s, c, 0, 0];
        if (v.length === 3) n = mul(mul([1, 0, 0, 1, v[1], v[2]], n), [1, 0, 0, 1, -v[1], -v[2]]);
      } else if (r[1] === "skewX") n = [1, 0, Math.tan(((v[0] || 0) * Math.PI) / 180), 1, 0, 0];
      else if (r[1] === "skewY") n = [1, Math.tan(((v[0] || 0) * Math.PI) / 180), 0, 1, 0, 0];
      m = mul(m, n);
    }
    return m;
  };

  // ---------- Path "d" → subcaminos de puntos ----------
  const arcoSVG = (p0, rx, ry, phi, fa, fs, p1) => {
    // de extremos a centro (SVG 1.1, apéndice F.6)
    if (!rx || !ry) return [p1];
    rx = Math.abs(rx); ry = Math.abs(ry);
    const f = (phi * Math.PI) / 180, cf = Math.cos(f), sf = Math.sin(f);
    const dx = (p0[0] - p1[0]) / 2, dy = (p0[1] - p1[1]) / 2;
    const x1 = cf * dx + sf * dy, y1 = -sf * dx + cf * dy;
    const l = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
    if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
    const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
    const co = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, num / (rx * rx * y1 * y1 + ry * ry * x1 * x1)));
    const cx1 = (co * rx * y1) / ry, cy1 = (-co * ry * x1) / rx;
    const cx = cf * cx1 - sf * cy1 + (p0[0] + p1[0]) / 2, cy = sf * cx1 + cf * cy1 + (p0[1] + p1[1]) / 2;
    const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
    const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
    let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
    if (!fs && dt > 0) dt -= 2 * Math.PI;
    if (fs && dt < 0) dt += 2 * Math.PI;
    const n = Math.max(4, Math.ceil((Math.abs(dt) * Math.max(rx, ry)) / 0.4));
    const pts = [];
    for (let i = 1; i <= n; i++) {
      const t = t1 + (dt * i) / n, x = rx * Math.cos(t), y = ry * Math.sin(t);
      pts.push([cf * x - sf * y + cx, sf * x + cf * y + cy]);
    }
    return pts;
  };
  V.parsePath = (d) => {
    const toks = String(d || "").match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
    const subs = [];
    let i = 0, cmd = "", cur = [0, 0], start = [0, 0], sub = null, prevC = null, prevQ = null;
    const n = () => +toks[i++];
    const flag = () => { // los flags de arco pueden venir pegados ("a1 1 0 01 5 5")
      const t = toks[i];
      if (t.length > 1 && /^[01]/.test(t) && !t.startsWith("-")) { toks[i] = t.slice(1); return +t[0]; }
      i++; return +t;
    };
    const cerrar = () => { if (sub && sub.pts.length > 1) subs.push(sub); sub = null; };
    while (i < toks.length) {
      if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
      const P = (x, y) => (rel ? [cur[0] + x, cur[1] + y] : [x, y]);
      if (C === "Z") { if (sub) { sub.closed = true; cur = start; } cerrar(); prevC = prevQ = null; continue; }
      if (i >= toks.length) break;
      if (/[a-zA-Z]/.test(toks[i])) continue;
      if (C === "M") {
        cerrar();
        cur = P(n(), n()); start = cur; sub = { pts: [cur], closed: false };
        cmd = rel ? "l" : "L"; prevC = prevQ = null; continue;
      }
      if (!sub) { sub = { pts: [cur], closed: false }; start = cur; }
      if (C === "L") { cur = P(n(), n()); sub.pts.push(cur); prevC = prevQ = null; }
      else if (C === "H") { const x = n(); cur = [rel ? cur[0] + x : x, cur[1]]; sub.pts.push(cur); prevC = prevQ = null; }
      else if (C === "V") { const y = n(); cur = [cur[0], rel ? cur[1] + y : y]; sub.pts.push(cur); prevC = prevQ = null; }
      else if (C === "C" || C === "S") {
        const c1 = C === "C" ? P(n(), n()) : prevC ? [2 * cur[0] - prevC[0], 2 * cur[1] - prevC[1]] : cur;
        const c2 = P(n(), n()), p = P(n(), n());
        sub.pts.push(...G.cubic(cur, c1, c2, p)); prevC = c2; prevQ = null; cur = p;
      } else if (C === "Q" || C === "T") {
        const c1 = C === "Q" ? P(n(), n()) : prevQ ? [2 * cur[0] - prevQ[0], 2 * cur[1] - prevQ[1]] : cur;
        const p = P(n(), n());
        sub.pts.push(...G.quad(cur, c1, p)); prevQ = c1; prevC = null; cur = p;
      } else if (C === "A") {
        const rx = n(), ry = n(), phi = n(), fa = flag(), fs = flag(), p = P(n(), n());
        sub.pts.push(...arcoSVG(cur, rx, ry, phi, fa, fs, p)); cur = p; prevC = prevQ = null;
      } else { i++; continue; }
      if (!sub) continue;
    }
    cerrar();
    return subs;
  };

  // ---------- SVG ----------
  const largo = (v, ref) => {
    if (v == null || v === "") return null;
    const m = String(v).trim().match(/^(-?[\d.]+)\s*(mm|cm|in|pt|pc|px|%)?$/);
    if (!m) return null;
    const x = +m[1];
    return { mm: x, cm: x * 10, in: x * 25.4, pt: (x * 25.4) / 72, pc: (x * 25.4) / 6, px: x * PX_MM, "%": ref ? (x / 100) * ref : null }[m[2] || "px"];
  };
  const estilos = (doc) => {
    // reglas simples de <style> (CorelDRAW exporta con clases: .str0 {stroke:#FF0000} .fil0 {fill:none})
    const reglas = {};
    for (const st of doc.querySelectorAll("style")) {
      const css = st.textContent.replace(/\/\*[\s\S]*?\*\//g, "");
      for (const r of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        const decl = {};
        for (const d of r[2].split(";")) { const [k, ...v] = d.split(":"); if (k && v.length) decl[k.trim().toLowerCase()] = v.join(":").trim(); }
        for (const sel of r[1].split(",")) { const s = sel.trim(); reglas[s] = { ...(reglas[s] || {}), ...decl }; }
      }
    }
    return reglas;
  };
  const GEOM = new Set(["path", "rect", "circle", "ellipse", "polygon", "polyline", "line"]);

  V.desdeSVG = (texto) => {
    const doc = new DOMParser().parseFromString(texto, "image/svg+xml");
    const svg = doc.querySelector("svg");
    if (!svg || doc.querySelector("parsererror")) throw new Error("No se pudo leer el SVG");
    const reglas = estilos(doc);
    // escala a mm: tamaño del documento / viewBox
    const vb = nums(svg.getAttribute("viewBox"));
    let base = ID;
    const W = largo(svg.getAttribute("width")), H = largo(svg.getAttribute("height"));
    if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
      const sx = W ? W / vb[2] : H ? H / vb[3] : PX_MM, sy = H ? H / vb[3] : sx;
      base = [sx, 0, 0, sy, -vb[0] * sx, -vb[1] * sy];
    } else base = [PX_MM, 0, 0, PX_MM, 0, 0];
    const salida = { cortar: [], grabar: [], marcar: [] };
    let abiertas = 0;
    const prop = (el, k, heredado) => {
      let v = el.getAttribute(k);
      const st = el.getAttribute("style");
      if (st) for (const d of st.split(";")) { const [a, ...b] = d.split(":"); if (a && a.trim().toLowerCase() === k) v = b.join(":").trim(); }
      if (v == null) for (const c of (el.getAttribute("class") || "").split(/\s+/)) if (c && reglas["." + c] && reglas["." + c][k] != null) v = reglas["." + c][k];
      if (v == null && reglas[el.tagName] && reglas[el.tagName][k] != null) v = reglas[el.tagName][k];
      return v == null || v === "inherit" ? heredado : v;
    };
    const recorrer = (el, m, ctx) => {
      const tag = el.tagName.replace(/^.*:/, "");
      if (["defs", "clipPath", "mask", "symbol", "metadata", "title", "desc", "style", "pattern", "marker"].includes(tag)) return;
      if (el.getAttribute("display") === "none" || prop(el, "display") === "none") return;
      const mm = mul(m, parseTransform(el.getAttribute("transform")));
      const c = { fill: prop(el, "fill", ctx.fill), stroke: prop(el, "stroke", ctx.stroke) };
      if (GEOM.has(tag)) {
        const a = (k) => +(el.getAttribute(k) || 0);
        let subs = [];
        if (tag === "path") subs = V.parsePath(el.getAttribute("d"));
        else if (tag === "rect") {
          const w = a("width"), h = a("height"), x = a("x"), y = a("y");
          let rx = el.hasAttribute("rx") ? a("rx") : a("ry"), ry = el.hasAttribute("ry") ? a("ry") : rx;
          rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
          if (w > 0 && h > 0) subs = [{ closed: true, pts: rx > 0 ? V.parsePath(`M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`)[0].pts : [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] }];
        } else if (tag === "circle" || tag === "ellipse") {
          const rx = tag === "circle" ? a("r") : a("rx"), ry = tag === "circle" ? a("r") : a("ry"), cx = a("cx"), cy = a("cy");
          if (rx > 0 && ry > 0) { const n = Math.max(24, Math.ceil((2 * Math.PI * Math.max(rx, ry)) / 0.4)); subs = [{ closed: true, pts: Array.from({ length: n }, (_, i) => [cx + rx * Math.cos((2 * Math.PI * i) / n), cy + ry * Math.sin((2 * Math.PI * i) / n)]) }]; }
        } else if (tag === "polygon" || tag === "polyline") {
          const v = nums(el.getAttribute("points")), pts = [];
          for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1]]);
          subs = [{ closed: tag === "polygon", pts }];
        } else if (tag === "line") subs = [{ closed: false, pts: [[a("x1"), a("y1")], [a("x2"), a("y2")]] }];
        const fill = rgb(c.fill === undefined ? "#000" : c.fill), stroke = rgb(c.stroke);
        const lasers = V.laserDe({ fill: tag === "line" ? null : fill, stroke });
        for (const laser of lasers) for (const s of subs) {
          let pts = s.pts.map((p) => ap(mm, p));
          const cerrada = s.closed || (pts.length > 2 && G.dist(pts[0], pts[pts.length - 1]) < 0.05);
          if (!cerrada && laser !== "grabar") { abiertas++; continue; } // las líneas sueltas no forman piezas
          if (G.dist(pts[0], pts[pts.length - 1]) < 1e-6) pts = pts.slice(0, -1);
          if (pts.length > 2) salida[laser].push(pts);
        }
        return;
      }
      for (const h of el.children) recorrer(h, mm, c);
    };
    recorrer(svg, base, { fill: undefined, stroke: undefined });
    return { grupos: salida, abiertas };
  };

  // ---------- DXF ----------
  V.desdeDXF = (texto) => {
    const L = texto.split(/\r?\n/);
    const pares = [];
    for (let i = 0; i + 1 < L.length; i += 2) pares.push([+L[i].trim(), L[i + 1].trim()]);
    // unidades ($INSUNITS) y colores por capa
    let escala = 1;
    const colorCapa = {};
    let seccion = "";
    for (let i = 0; i < pares.length; i++) {
      const [c, v] = pares[i];
      if (c === 2 && pares[i - 1] && pares[i - 1][1] === "SECTION") seccion = v;
      if (c === 9 && v === "$INSUNITS") { const u = +pares[i + 1][1]; escala = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 }[u] || 1; }
      if (seccion === "TABLES" && c === 0 && v === "LAYER") {
        let nombre = "", col = 7;
        for (let j = i + 1; j < pares.length && pares[j][0] !== 0; j++) { if (pares[j][0] === 2) nombre = pares[j][1]; if (pares[j][0] === 62) col = Math.abs(+pares[j][1]); }
        colorCapa[nombre] = col;
      }
    }
    const laserDe = (capa, col) => {
      const n = (capa || "").toUpperCase();
      if (/GRAB|ENGR/.test(n)) return "grabar";
      if (/LINEA|LINE|MARC|SCORE/.test(n)) return "marcar";
      if (/CORT|CUT/.test(n)) return "cortar";
      const c = col == null || col === 256 ? colorCapa[capa] : col;
      return c === 5 ? "marcar" : "cortar";
    };
    // entidades
    const ini = pares.findIndex((p, i) => p[0] === 2 && p[1] === "ENTITIES" && pares[i - 1][1] === "SECTION");
    const segs = []; // tramos abiertos para encadenar: { laser, pts }
    const salida = { cortar: [], grabar: [], marcar: [] };
    const bulge = (a, b, k) => {
      if (!k) return [b];
      const th = 4 * Math.atan(k), d = G.dist(a, b), r = d / (2 * Math.sin(th / 2));
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, h = r * Math.cos(th / 2);
      const nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d;
      const cx = mx + nx * h * Math.sign(k), cy = my + ny * h * Math.sign(k);
      const a0 = Math.atan2(a[1] - cy, a[0] - cx);
      return G.arcPts(cx, cy, Math.abs(r), a0, a0 + th).slice(1);
    };
    const poner = (laser, pts, cerrada) => {
      if (cerrada) { if (pts.length > 2) salida[laser].push(pts); } else if (pts.length > 1) segs.push({ laser, pts });
    };
    for (let i = ini + 1; i < pares.length; i++) {
      if (pares[i][0] !== 0) continue;
      const tipo = pares[i][1];
      if (tipo === "ENDSEC") break;
      const g = [];
      let j = i + 1;
      for (; j < pares.length && pares[j][0] !== 0; j++) g.push(pares[j]);
      const val = (c, d = 0) => { const p = g.find((x) => x[0] === c); return p ? +p[1] : d; };
      const capa = (g.find((x) => x[0] === 8) || [0, "0"])[1];
      const col = g.some((x) => x[0] === 62) ? Math.abs(val(62)) : null;
      const laser = laserDe(capa, col);
      if (tipo === "LINE") poner(laser, [[val(10), val(20)], [val(11), val(21)]], false);
      else if (tipo === "CIRCLE") poner(laser, G.arcPts(val(10), val(20), val(40), 0, 2 * Math.PI).slice(1), true);
      else if (tipo === "ARC") {
        let a0 = (val(50) * Math.PI) / 180, a1 = (val(51) * Math.PI) / 180;
        if (a1 <= a0) a1 += 2 * Math.PI;
        poner(laser, G.arcPts(val(10), val(20), val(40), a0, a1), false);
      } else if (tipo === "ELLIPSE") {
        const cx = val(10), cy = val(20), mx = val(11), my = val(21), ra = val(40, 1);
        let t0 = val(41, 0), t1 = val(42, 2 * Math.PI);
        if (t1 <= t0) t1 += 2 * Math.PI;
        const R = Math.hypot(mx, my), ang = Math.atan2(my, mx), n = Math.max(24, Math.ceil(((t1 - t0) * R) / 0.4)), pts = [];
        for (let k = 0; k <= n; k++) { const t = t0 + ((t1 - t0) * k) / n, x = R * Math.cos(t), y = R * ra * Math.sin(t); pts.push([cx + x * Math.cos(ang) - y * Math.sin(ang), cy + x * Math.sin(ang) + y * Math.cos(ang)]); }
        const entera = Math.abs(t1 - t0 - 2 * Math.PI) < 1e-6;
        poner(laser, entera ? pts.slice(1) : pts, entera);
      } else if (tipo === "LWPOLYLINE") {
        const v = [];
        for (const [c, s] of g) { if (c === 10) v.push({ p: [+s, 0], b: 0 }); else if (c === 20 && v.length) v[v.length - 1].p[1] = +s; else if (c === 42 && v.length) v[v.length - 1].b = +s; }
        const cerrada = (val(70) & 1) === 1;
        const pts = [v[0].p];
        for (let k = 0; k < v.length - (cerrada ? 0 : 1); k++) pts.push(...bulge(v[k].p, v[(k + 1) % v.length].p, v[k].b));
        if (cerrada) pts.pop();
        poner(laser, pts, cerrada);
      } else if (tipo === "POLYLINE") {
        const cerrada = (val(70) & 1) === 1, v = [];
        let k = j;
        while (k < pares.length && !(pares[k][0] === 0 && pares[k][1] === "SEQEND")) {
          if (pares[k][0] === 0 && pares[k][1] === "VERTEX") {
            const q = { p: [0, 0], b: 0 };
            for (k++; k < pares.length && pares[k][0] !== 0; k++) { if (pares[k][0] === 10) q.p[0] = +pares[k][1]; if (pares[k][0] === 20) q.p[1] = +pares[k][1]; if (pares[k][0] === 42) q.b = +pares[k][1]; }
            v.push(q);
          } else k++;
        }
        if (v.length) {
          const pts = [v[0].p];
          for (let t = 0; t < v.length - (cerrada ? 0 : 1); t++) pts.push(...bulge(v[t].p, v[(t + 1) % v.length].p, v[t].b));
          if (cerrada) pts.pop();
          poner(laser, pts, cerrada);
        }
        j = k;
      } else if (tipo === "SPLINE") {
        const deg = val(71, 3), nudos = g.filter((x) => x[0] === 40).map((x) => +x[1]), ctrl = [];
        for (const [c, s] of g) { if (c === 10) ctrl.push([+s, 0]); else if (c === 20 && ctrl.length) ctrl[ctrl.length - 1][1] = +s; }
        const pts = [];
        if (ctrl.length > deg && nudos.length === ctrl.length + deg + 1) {
          const t0 = nudos[deg], t1 = nudos[ctrl.length], n = Math.max(20, ctrl.length * 12);
          for (let s = 0; s <= n; s++) {
            const t = Math.min(t0 + ((t1 - t0) * s) / n, t1 - 1e-9);
            let k = deg; while (k < ctrl.length - 1 && nudos[k + 1] <= t) k++;
            const d = ctrl.slice(k - deg, k + 1).map((p) => [...p]); // de Boor
            for (let r = 1; r <= deg; r++) for (let q = deg; q >= r; q--) {
              const a = (t - nudos[k - deg + q]) / (nudos[k + 1 + q - r] - nudos[k - deg + q] || 1);
              d[q] = [(1 - a) * d[q - 1][0] + a * d[q][0], (1 - a) * d[q - 1][1] + a * d[q][1]];
            }
            pts.push(d[deg]);
          }
        } else pts.push(...ctrl);
        const cerrada = (val(70) & 1) === 1 || (pts.length > 2 && G.dist(pts[0], pts[pts.length - 1]) < 0.01);
        poner(laser, cerrada ? pts.slice(0, -1) : pts, cerrada);
      }
      i = j - 1;
    }
    // encadenar tramos sueltos (LINE, ARC…) en contornos cerrados
    let abiertas = 0;
    const tol = 0.05 / escala;
    for (const laser of ["cortar", "grabar", "marcar"]) {
      const libres = segs.filter((s) => s.laser === laser).map((s) => s.pts);
      while (libres.length) {
        let cad = libres.shift();
        let creció = true;
        while (creció && G.dist(cad[0], cad[cad.length - 1]) > tol) {
          creció = false;
          const fin = cad[cad.length - 1];
          for (let k = 0; k < libres.length; k++) {
            const s = libres[k];
            if (G.dist(s[0], fin) < tol) { cad = cad.concat(s.slice(1)); libres.splice(k, 1); creció = true; break; }
            if (G.dist(s[s.length - 1], fin) < tol) { cad = cad.concat(s.slice(0, -1).reverse()); libres.splice(k, 1); creció = true; break; }
          }
        }
        if (cad.length > 2 && G.dist(cad[0], cad[cad.length - 1]) <= tol) salida[laser].push(cad.slice(0, -1));
        else abiertas++;
      }
    }
    // DXF: y hacia arriba → y hacia abajo; a mm
    for (const k in salida) salida[k] = salida[k].map((p) => p.map(([x, y]) => [x * escala, -y * escala]));
    return { grupos: salida, abiertas };
  };

  V.esVector = (nombre) => /\.(svg|dxf)$/i.test(nombre || "");
  V.leer = (nombre, texto) => (/\.dxf$/i.test(nombre) ? V.desdeDXF(texto) : V.desdeSVG(texto));

  window.VEC = V;
})();
