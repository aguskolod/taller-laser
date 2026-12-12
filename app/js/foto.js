// Imagen de un trofeo (render de IA, dibujo o foto recortada) → diseño por capas, todo en el navegador.
// 1. Saca el fondo (color del borde, relleno desde afuera).
// 2. Agrupa los colores (k-means en Lab) → cada color es un material.
// 3. Busca renglones de texto (letras chicas alineadas) → texto editable.
// 4. Arma capas apiladas: la silueta entera abajo y cada color encima de su "padre" (el color que lo rodea).
//    Lo muy finito (menos de ~1,5 mm) no se puede cortar: se graba sobre la capa de abajo.
(function () {
  const F = {};
  // texto de muestra con un largo parecido al de la imagen (después se escribe el real)
  const MUESTRA = ["1°", "AÑO", "2026", "TEXTO", "PUESTO", "CAMPEÓN", "CATEGORÍA", "PRIMER PUESTO", "TORNEO APERTURA", "ESCRIBÍ TU TEXTO ACÁ"];
  const lab = (r, g, b) => KIT.lab([r, g, b]);
  const d2 = (L, i, c) => (L[i] - c[0]) ** 2 + (L[i + 1] - c[1]) ** 2 + (L[i + 2] - c[2]) ** 2;

  // ---------- 1. Imagen → píxeles, fondo y frente ----------
  const cacheA = new Map();
  F.analizar = async (src, { crop = null, maxPx = 640 } = {}) => {
    const key = [src.length, src.slice(-48), crop ? [crop.x, crop.y, crop.w, crop.h].map((v) => v.toFixed(3)).join(",") : "", maxPx].join("|");
    if (cacheA.has(key)) return cacheA.get(key);
    const img = await TR.loadImage(src);
    const IW = img.naturalWidth || img.width, IH = img.naturalHeight || img.height;
    const cr = crop ? { x: crop.x * IW, y: crop.y * IH, w: Math.max(1, crop.w * IW), h: Math.max(1, crop.h * IH) } : { x: 0, y: 0, w: IW, h: IH };
    const k = Math.min(1, maxPx / Math.max(cr.w, cr.h));
    const w = Math.max(24, Math.round(cr.w * k)), h = Math.max(24, Math.round(cr.h * k)), N = w * h;
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, cr.x, cr.y, cr.w, cr.h, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    // suavizado 3x3 (dos pasadas) para que el sombreado de los renders no parta los colores
    let rgb = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const a = px[i * 4 + 3] / 255; for (let c = 0; c < 3; c++) rgb[i * 3 + c] = px[i * 4 + c] * a + 255 * (1 - a); }
    for (let pasada = 0; pasada < 1; pasada++) {
      const o = new Float32Array(N * 3);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = (yy * w + xx) * 3; r += rgb[j]; g += rgb[j + 1]; b += rgb[j + 2]; n++;
        }
        const i = (y * w + x) * 3; o[i] = r / n; o[i + 1] = g / n; o[i + 2] = b / n;
      }
      rgb = o;
    }
    const L = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const l = lab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]); L[i * 3] = l[0]; L[i * 3 + 1] = l[1]; L[i * 3 + 2] = l[2]; }

    // fondo: color mediano del borde, relleno desde el borde
    const borde = [];
    for (let x = 0; x < w; x++) borde.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y++) borde.push(y * w, y * w + w - 1);
    const transp = borde.filter((i) => px[i * 4 + 3] < 128).length > borde.length * 0.5;
    const bg = new Uint8Array(N);
    if (transp) for (let i = 0; i < N; i++) bg[i] = px[i * 4 + 3] < 128 ? 1 : 0;
    else {
      const med = [0, 1, 2].map((c) => { const v = borde.map((i) => L[i * 3 + c]).sort((a, b) => a - b); return v[v.length >> 1]; });
      const ds = borde.map((i) => d2(L, i * 3, med)).sort((a, b) => a - b);
      const T = Math.min(34, Math.max(11, Math.sqrt(ds[Math.floor(ds.length * 0.75)]) * 1.6 + 6)), T2 = T * T;
      const pila = [];
      for (const i of borde) if (!bg[i] && d2(L, i * 3, med) < T2) { bg[i] = 1; pila.push(i); }
      while (pila.length) {
        const i = pila.pop(), x = i % w, y = (i / w) | 0;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
          if (j < 0 || bg[j]) continue;
          // sigue el fondo aunque tenga degradé, mientras no salte de golpe
          const cerca = d2(L, j * 3, med) < T2 || (d2(L, j * 3, [L[i * 3], L[i * 3 + 1], L[i * 3 + 2]]) < 9 && d2(L, j * 3, med) < T2 * 3);
          if (cerca) { bg[j] = 1; pila.push(j); }
        }
      }
    }
    // frente: solo las partes grandes (saca manchas y sombras sueltas)
    const fg = new Uint8Array(N);
    for (let i = 0; i < N; i++) fg[i] = bg[i] ? 0 : 1;
    const comps = componentes(fg, w, h, (i) => fg[i]);
    const mayor = Math.max(0, ...comps.map((c) => c.area));
    for (const c of comps) if (c.area < mayor * 0.015) for (const i of c.px) fg[i] = 0;
    const res = { w, h, L, fg, rgb, transp };
    cacheA.set(key, res);
    if (cacheA.size > 6) cacheA.delete(cacheA.keys().next().value);
    return res;
  };

  // Componentes conexas (4 vecinos) de los píxeles donde ok(i) y misma etiqueta
  function componentes(lbl, w, h, ok) {
    const N = w * h, vis = new Uint8Array(N), out = [];
    for (let s = 0; s < N; s++) {
      if (vis[s] || !ok(s)) continue;
      const l = lbl[s], px = [s];
      vis[s] = 1;
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (let k = 0; k < px.length; k++) {
        const i = px[k], x = i % w, y = (i / w) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && !vis[i - 1] && ok(i - 1) && lbl[i - 1] === l) { vis[i - 1] = 1; px.push(i - 1); }
        if (x < w - 1 && !vis[i + 1] && ok(i + 1) && lbl[i + 1] === l) { vis[i + 1] = 1; px.push(i + 1); }
        if (y > 0 && !vis[i - w] && ok(i - w) && lbl[i - w] === l) { vis[i - w] = 1; px.push(i - w); }
        if (y < h - 1 && !vis[i + w] && ok(i + w) && lbl[i + w] === l) { vis[i + w] = 1; px.push(i + w); }
      }
      out.push({ l, px, area: px.length, x0, y0, x1, y1 });
    }
    return out;
  }
  // Vecinos de una componente: cuántos bordes toca con cada etiqueta (-1 = fondo) y su perímetro
  function vecinos(c, lbl, fg, w, h) {
    const cnt = new Map();
    let per = 0;
    for (const i of c.px) {
      const x = i % w, y = (i / w) | 0;
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, y > 0], [i + w, y < h - 1]]) {
        const v = !ok || !fg[j] ? -1 : lbl[j];
        if (v === c.l) continue;
        per++;
        cnt.set(v, (cnt.get(v) || 0) + 1);
      }
    }
    c.vec = cnt; c.per = per;
    let best = -1, bn = -1;
    for (const [v, n] of cnt) if (v !== -1 && n > bn) { bn = n; best = v; }
    c.padre = best; // -1 si solo toca el fondo
    return c;
  }

  // ---------- 2. Colores (k-means++ en Lab) ----------
  // colores = 0 → automático: arranca con 8 grupos y junta los que se parecen (sombras y brillos del mismo material)
  F.segmentar = (A, colores = 0) => {
    const key = "seg" + colores;
    if (A[key]) return A[key];
    const { w, h, L, fg } = A, N = w * h;
    const idx = [];
    for (let i = 0; i < N; i++) if (fg[i]) idx.push(i);
    if (!idx.length) return (A[key] = { lbl: new Int16Array(N).fill(-1), centros: [], k: 0 });
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const paso = Math.max(1, Math.floor(idx.length / 16000));
    const mu = [];
    for (let j = 0; j < idx.length; j += paso) mu.push(idx[j]);
    const cerca = (C, i) => { let b = 0, bd = Infinity; for (let q = 0; q < C.length; q++) { const d = d2(L, i * 3, C[q]); if (d < bd) { bd = d; b = q; } } return b; };
    const kmeans = (k) => {
      const C = [[...L.slice(mu[0] * 3, mu[0] * 3 + 3)]];
      while (C.length < k) { // k-means++
        const ds = mu.map((i) => Math.min(...C.map((c) => d2(L, i * 3, c))));
        let t = ds.reduce((a, b) => a + b, 0) * rnd(), j = 0;
        while (t > 0 && j < ds.length - 1) t -= ds[j++];
        C.push([...L.slice(mu[j] * 3, mu[j] * 3 + 3)]);
      }
      let n = C.map(() => 0);
      for (let it = 0; it < 16; it++) {
        const sum = C.map(() => [0, 0, 0, 0]);
        for (const i of mu) { const b = cerca(C, i), q = sum[b]; q[0] += L[i * 3]; q[1] += L[i * 3 + 1]; q[2] += L[i * 3 + 2]; q[3]++; }
        sum.forEach((q, j) => { if (q[3]) C[j] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; });
        n = sum.map((q) => q[3]);
      }
      return { C, n };
    };
    let { C, n } = kmeans(Math.min(colores || 8, mu.length));
    // sacar grupos vacíos
    C = C.filter((_, j) => n[j] > 0); n = n.filter((x) => x > 0);
    if (!colores) {
      // juntar los parecidos (ΔE < 20), de a pares, el más chico hacia el más grande
      for (;;) {
        let a = -1, b = -1, bd = 15 * 15;
        for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
          const d = (C[i][0] - C[j][0]) ** 2 + (C[i][1] - C[j][1]) ** 2 + (C[i][2] - C[j][2]) ** 2;
          if (d < bd) { bd = d; a = i; b = j; }
        }
        if (a < 0 || C.length <= 2) break;
        const t = n[a] + n[b];
        C[a] = C[a].map((v, q) => (v * n[a] + C[b][q] * n[b]) / t); n[a] = t;
        C.splice(b, 1); n.splice(b, 1);
      }
      // y los que casi no aparecen (menos de 0,4 %) salvo que sean muy distintos (letras de otro color)
      const tot = n.reduce((x, y) => x + y, 0);
      for (let j = C.length - 1; j >= 0 && C.length > 2; j--) {
        if (n[j] / tot >= 0.004) continue;
        const otros = C.map((c, q) => (q === j ? Infinity : (c[0] - C[j][0]) ** 2 + (c[1] - C[j][1]) ** 2 + (c[2] - C[j][2]) ** 2));
        if (Math.min(...otros) > 22 * 22) continue;
        C.splice(j, 1); n.splice(j, 1);
      }
    }
    const k = C.length;
    let lbl = new Int16Array(N).fill(-1);
    for (const i of idx) lbl[i] = cerca(C, i);
    // pasada de "mayoría" 3x3 para limpiar bordes con antialias
    const mayoria = () => {
      const o = lbl.slice(), cnt = new Int32Array(k);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (lbl[i] < 0) continue;
        cnt.fill(0);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = lbl[i + dy * w + dx]; if (v >= 0) cnt[v]++; }
        let b = lbl[i]; for (let q = 0; q < k; q++) if (cnt[q] > cnt[b]) b = q;
        if (cnt[b] >= 5) o[i] = b;
      }
      lbl = o;
    };
    mayoria();
    // bordes mezclados: partes finitas que quedan entre dos colores distintos (o contra el fondo) → se reparten entre
    // los vecinos. Una parte finita rodeada de un solo color (letras, detalles) se queda.
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      const cs = componentes(lbl, w, h, (i) => lbl[i] >= 0).map((c) => vecinos(c, lbl, fg, w, h));
      const malos = cs.filter((c) => c.per && (2 * c.area) / c.per < 2.6 && Math.max(...c.vec.values()) / c.per < 0.72);
      if (!malos.length) break;
      const quita = new Uint8Array(N);
      for (const c of malos) for (const i of c.px) quita[i] = 1;
      const px = malos.flatMap((c) => c.px);
      for (let pasada = 0; pasada < 10; pasada++) {
        let quedan = 0;
        const nuevo = [];
        for (const i of px) {
          if (!quita[i]) continue;
          const x = i % w, y = (i / w) | 0, cnt = new Map();
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const j = yy * w + xx;
            if (lbl[j] >= 0 && !quita[j]) cnt.set(lbl[j], (cnt.get(lbl[j]) || 0) + 1);
          }
          if (cnt.size) nuevo.push([i, [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0]]); else quedan++;
        }
        for (const [i, v] of nuevo) { lbl[i] = v; quita[i] = 0; }
        if (!quedan || !nuevo.length) break;
      }
    }
    // color medio real de cada grupo (en RGB, para elegir el material)
    const rgbM = C.map(() => [0, 0, 0, 0]);
    for (const i of idx) { const q = rgbM[lbl[i]]; q[0] += A.rgb[i * 3]; q[1] += A.rgb[i * 3 + 1]; q[2] += A.rgb[i * 3 + 2]; q[3]++; }
    const centros = rgbM.map((q) => (q[3] ? [q[0] / q[3], q[1] / q[3], q[2] / q[3]].map(Math.round) : [128, 128, 128]));
    return (A[key] = { lbl, centros, k });
  };

  // ---------- 3 y 4. Diseño ----------
  F.diseno = (A, { colores = 4, alto = 200, texto = true, base = true, nombre = "Diseño desde imagen" } = {}) => {
    const { w, h, fg } = A;
    const S0 = F.segmentar(A, colores);
    const lbl = S0.lbl.slice();
    let fgArea = 0, by0 = h, by1 = 0, bx0 = w, bx1 = 0;
    for (let i = 0; i < w * h; i++) if (fg[i]) { fgArea++; const x = i % w, y = (i / w) | 0; if (y < by0) by0 = y; if (y > by1) by1 = y; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; }
    if (!fgArea) return null;
    const s = alto / (by1 - by0 + 1); // mm por píxel
    const H = by1 - by0 + 1;
    let comps = componentes(lbl, w, h, (i) => fg[i] && lbl[i] >= 0).map((c) => vecinos(c, lbl, fg, w, h));

    // texto: letras = componentes chicas, con forma de letra, alineadas en renglón
    const lineas = [];
    if (texto) {
      // cuántos tramos tiene cada fila de la componente: una letra o palabra corta la fila varias veces
      const tramos = (c) => {
        const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1, m = new Uint8Array(cw * ch);
        for (const i of c.px) m[(((i / w) | 0) - c.y0) * cw + (i % w) - c.x0] = 1;
        let t = 0;
        for (let y = 0; y < ch; y++) { let prev = 0; for (let x = 0; x < cw; x++) { const v = m[y * cw + x]; if (v && !prev) t++; prev = v; } }
        return t / ch;
      };
      const cand = comps.filter((c) => {
        const ch = c.y1 - c.y0 + 1, cw = c.x1 - c.x0 + 1, fill = c.area / (cw * ch);
        if (!(ch >= 5 && ch >= H * 0.012 && ch <= H * 0.13 && fill > 0.12 && fill < 0.92 && c.padre >= 0)) return false;
        if (cw <= ch * 1.8) return true; // una letra
        const t = tramos(c); // una palabra con las letras pegadas
        if (t >= 2.2 && cw / ch < 30) { c.palabra = Math.max(2, Math.round(cw / (ch * 0.72))); return true; }
        return false;
      });
      const par = cand.map((_, i) => i), raiz = (i) => (par[i] === i ? i : (par[i] = raiz(par[i])));
      for (let a = 0; a < cand.length; a++) for (let b = a + 1; b < cand.length; b++) {
        const A_ = cand[a], B = cand[b];
        if (A_.l !== B.l) continue;
        const ha = A_.y1 - A_.y0 + 1, hb = B.y1 - B.y0 + 1, hm = Math.max(ha, hb);
        if (Math.max(ha, hb) / Math.min(ha, hb) > 1.8) continue;
        if (Math.abs((A_.y0 + A_.y1) / 2 - (B.y0 + B.y1) / 2) > hm * 0.45) continue;
        const gap = Math.max(B.x0 - A_.x1, A_.x0 - B.x1);
        if (gap > hm * 1.15) continue;
        par[raiz(a)] = raiz(b);
      }
      const grupos = new Map();
      cand.forEach((c, i) => { const r = raiz(i); if (!grupos.has(r)) grupos.set(r, []); grupos.get(r).push(c); });
      for (const g of grupos.values()) {
        const letras = g.reduce((a, c) => a + (c.palabra || 1), 0);
        if (letras < 3) continue;
        const x0 = Math.min(...g.map((c) => c.x0)), x1 = Math.max(...g.map((c) => c.x1)), y0 = Math.min(...g.map((c) => c.y0)), y1 = Math.max(...g.map((c) => c.y1));
        const hm = g.reduce((a, c) => a + (c.y1 - c.y0 + 1), 0) / g.length;
        if (x1 - x0 + 1 < hm * 2.2) continue;
        // el color de abajo: el que más rodea a las letras
        const vot = new Map();
        for (const c of g) for (const [v, n] of c.vec) if (v >= 0 && v !== c.l) vot.set(v, (vot.get(v) || 0) + n);
        const padre = [...vot.entries()].sort((a, b) => b[1] - a[1])[0];
        if (!padre) continue;
        for (const c of g) { c.texto = true; for (const i of c.px) lbl[i] = padre[0]; }
        lineas.push({ x0, x1, y0, y1, n: letras, padre: padre[0] });
      }
      // los agujeros de las letras (la "o", la "a") también pasan al color de abajo
      if (lineas.length) for (const c of comps) {
        if (c.texto) continue;
        const ln = lineas.find((L_) => c.x0 >= L_.x0 - 1 && c.x1 <= L_.x1 + 1 && c.y0 >= L_.y0 - 1 && c.y1 <= L_.y1 + 1);
        if (ln && c.area < (ln.y1 - ln.y0 + 1) ** 2) for (const i of c.px) lbl[i] = ln.padre;
      }
      comps = componentes(lbl, w, h, (i) => fg[i] && lbl[i] >= 0).map((c) => vecinos(c, lbl, fg, w, h));
    }
    // manchitas: pasan al color que las rodea
    const minA = Math.max(6, fgArea * 0.0008);
    let cambio = false;
    for (const c of comps) if (c.area < minA && c.padre >= 0) { for (const i of c.px) lbl[i] = c.padre; cambio = true; }
    if (cambio) comps = componentes(lbl, w, h, (i) => fg[i] && lbl[i] >= 0).map((c) => vecinos(c, lbl, fg, w, h));

    // colores presentes, el de más superficie es la base (silueta entera)
    const area = new Map();
    for (const c of comps) area.set(c.l, (area.get(c.l) || 0) + c.area);
    const orden = [...area.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    // la de abajo (silueta entera) es la que más borde tiene contra el fondo: el marco de afuera
    const contraFondo = new Map();
    for (const c of comps) contraFondo.set(c.l, (contraFondo.get(c.l) || 0) + (c.vec.get(-1) || 0));
    const baseL = [...contraFondo.entries()].sort((a, b) => b[1] - a[1])[0][0];
    orden.splice(orden.indexOf(baseL), 1); orden.unshift(baseL);
    // padre de cada color: el que más lo rodea (sin contar el fondo); la base no tiene
    const toca = new Map(orden.map((l) => [l, new Map()]));
    for (const c of comps) for (const [v, n] of c.vec) if (v >= 0 && v !== c.l) toca.get(c.l).set(v, (toca.get(c.l).get(v) || 0) + n);
    const padreDe = new Map([[baseL, -1]]);
    for (const l of orden.slice(1)) {
      const t = [...toca.get(l).entries()].sort((a, b) => b[1] - a[1]);
      padreDe.set(l, t.length ? t[0][0] : baseL);
    }
    const prof = (l, n = 0) => (l === baseL || l < 0 || n > 8 ? 0 : 1 + prof(padreDe.get(l), n + 1));
    // si hay ciclos (A rodea a B y B a A), el más chico se apoya directo en la base
    for (const l of orden) if (prof(l) >= 8) padreDe.set(l, baseL);
    const capasL = orden.slice().sort((a, b) => prof(a) - prof(b) || area.get(b) - area.get(a));
    const desc = (l) => orden.filter((x) => { let y = x, n = 0; while (y !== -1 && y !== undefined && n++ < 10) { if (y === l) return true; y = y === baseL ? -1 : padreDe.get(y); } return false; });

    // finitos: se graban sobre lo que tienen alrededor
    const finoMm = 1.5;
    const fino = new Set(comps.filter((c) => c.l !== baseL && (2 * c.area) / Math.max(1, c.per) * s < finoMm).concat(comps.filter((c) => c.l === baseL && c.padre >= 0 && (2 * c.area) / Math.max(1, c.per) * s < finoMm)));
    const mascara = (f) => { const m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) if (fg[i] && f(i)) m[i] = 1; return m; };
    const finoPx = new Int16Array(w * h).fill(-2); // etiqueta de la capa donde se graba
    for (const c of fino) { const destino = c.padre >= 0 ? c.padre : baseL; for (const i of c.px) finoPx[i] = destino; }
    // islas: una parte de un color de más abajo encerrada en otro (el "1" negro sobre el medallón dorado) → se graba encima
    for (const c of comps) {
      if (c.texto || c.vec.has(-1) || c.area > fgArea * 0.06) continue;
      const otros = [...c.vec.keys()].filter((v) => v >= 0 && v !== c.l);
      if (otros.length !== 1 || desc(otros[0]).includes(c.l)) continue;
      for (const i of c.px) { finoPx[i] = otros[0]; lbl[i] = otros[0]; }
    }

    const aMm = (polys) => G.map(polys, ([x, y]) => [(x - bx0) * s + 20, (y - by0) * s + 20]);
    const doc = { ...M.nuevoDoc(), nombre, capas: [], els: [] };
    const capaDe = new Map(), cuenta = {}, uniones = new Map();
    for (const l of capasL) {
      const mat = KIT.material(S0.centros[l]);
      const m = R.MATERIALS[mat];
      cuenta[mat] = (cuenta[mat] || 0) + 1;
      const capa = { id: M.uid("c"), nombre: l === baseL ? "Fondo" : m.corto + (cuenta[mat] > 1 ? ` ${cuenta[mat]}` : ""), material: mat, espesor: m.espesor || 3, visible: true };
      // pieza: su color y todo lo que se apoya encima (así queda maciza debajo); la base es la silueta entera
      const sub = new Set(desc(l));
      const cut = l === baseL ? mascara(() => true) : mascara((i) => sub.has(lbl[i]) && !(lbl[i] === l && finoPx[i] !== -2 && finoPx[i] !== l));
      let polys = trazar(cut, w, h);
      if (!polys.length) continue;
      polys = aMm(polys);
      const u = G.unionEvenOdd(polys);
      if (!u.length) continue;
      doc.capas.push(capa);
      capaDe.set(l, capa);
      uniones.set(l, u);
      for (const parte of KIT.partes(u)) if (parte.some((q) => Math.abs(G.area(q)) > 1)) doc.els.push(M.desdePolys(parte, { capa: capa.id, laser: "cortar", nombre: m.corto }));
    }
    if (!doc.capas.length) return null;
    // grabados finos
    for (const [l, capa] of capaDe) {
      const g = mascara((i) => finoPx[i] === l);
      const p = trazar(g, w, h);
      if (p.length) doc.els.push(M.desdePolys(aMm(p), { capa: capa.id, laser: "grabar", nombre: "Detalle grabado" }));
    }
    // textos editables
    for (const ln of lineas) {
      const capa = capaDe.get(ln.padre) || doc.capas[0];
      const ww = (ln.x1 - ln.x0 + 1) * s, hh = (ln.y1 - ln.y0 + 1) * s;
      const t = M.nuevoTexto(MUESTRA.reduce((a, b) => (Math.abs(b.length - ln.n) < Math.abs(a.length - ln.n) ? b : a)), {
        capa: capa.id, x: ((ln.x0 + ln.x1) / 2 - bx0) * s + 20, y: ((ln.y0 + ln.y1) / 2 - by0) * s + 20,
        p: { alto: Math.max(2.5, hh * 0.82), fuente: "Montserrat ExtraBold" },
      });
      M.local(t);
      if (t.w > ww * 1.1) { t.p.alto = Math.max(2, t.p.alto * (ww / t.w)); M.local(t); }
      doc.els.push(t);
    }
    // base con encastre
    if (base) {
      const cuerpo = uniones.get(baseL) || [];
      if (cuerpo.length) {
        const fondo = doc.capas[0], capaBase = KIT.capaBase(doc);
        const { pata, base: b, ranura } = KIT.encastre(fondo, cuerpo, capaBase);
        const g = M.uid("g");
        for (const e of doc.els) if (e.capa === fondo.id && e.kind === "imagen" && e.laser === "cortar") e.grupo = g;
        pata.grupo = g;
        doc.els.unshift(pata, b, ranura);
      }
    }
    M.ajustar(doc);
    doc.info = { colores: S0.centros.length, textos: lineas.length, capas: doc.capas.length };
    return doc;
  };

  // Máscara → polígonos en píxeles (mismo trazador que las imágenes)
  function trazar(m, w, h) {
    let hay = false;
    for (let i = 0; i < m.length; i++) if (m[i]) { hay = true; break; }
    if (!hay) return [];
    const W = w + 4, Hh = h + 4, id = new ImageData(W, Hh);
    id.data.fill(255);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { const j = ((y + 2) * W + x + 2) * 4; id.data[j] = id.data[j + 1] = id.data[j + 2] = 0; }
    const td = ImageTracer.imagedataToTracedata(id, {
      ltres: 0.8, qtres: 0.8, pathomit: 6, rightangleenhance: false, colorsampling: 0, numberofcolors: 2, colorquantcycles: 1, blurradius: 0,
      pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }],
    });
    let li = 0, best = Infinity;
    td.palette.forEach((p, i) => { const l = p.r + p.g + p.b; if (l < best) { best = l; li = i; } });
    const polys = [];
    for (const path of td.layers[li] || []) {
      const segs = path.segments;
      if (!segs || !segs.length) continue;
      const pts = [[segs[0].x1 - 2, segs[0].y1 - 2]];
      for (const sg of segs) {
        if (sg.type === "L") pts.push([sg.x2 - 2, sg.y2 - 2]);
        else pts.push(...G.quad([sg.x1 - 2, sg.y1 - 2], [sg.x2 - 2, sg.y2 - 2], [sg.x3 - 2, sg.y3 - 2], 4));
      }
      pts.pop();
      if (pts.length > 2) polys.push(pts);
    }
    return polys.filter((p) => { const b = G.bbox([p]); return !(b.w >= W - 3 && b.h >= Hh - 3); });
  }

  window.FOTO = F;
})();
