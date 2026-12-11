// Imagen (PNG/JPG/SVG, o lo que salga de una IA) → contornos vectoriales para grabar.
// Pasos: blanco y negro con umbral → trazado (imagetracer.js) → polígonos en mm.
(function () {
  const TR = {};
  const cache = new Map();

  TR.loadImage = (src) =>
    new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = src;
    });

  /** Devuelve { polys, w, h } en píxeles (eje Y hacia abajo). */
  TR.trace = async (src, { threshold = 128, invert = false, maxPx = 700, detail = 1, crop = null } = {}) => {
    const key = [src.length, src.slice(-64), threshold, invert, maxPx, detail, crop ? [crop.x, crop.y, crop.w, crop.h].join(",") : ""].join("|");
    if (cache.has(key)) return cache.get(key);
    const img = await TR.loadImage(src);
    const IW = img.naturalWidth || img.width || 512, IH = img.naturalHeight || img.height || 512;
    // recorte (0..1 sobre la imagen original): se vectoriza solo esa parte
    const cr = crop ? { x: crop.x * IW, y: crop.y * IH, w: Math.max(1, crop.w * IW), h: Math.max(1, crop.h * IH) } : { x: 0, y: 0, w: IW, h: IH };
    const iw = cr.w, ih = cr.h;
    const k = Math.min(1, maxPx / Math.max(iw, ih)) * (Math.max(iw, ih) < 300 ? 2 : 1);
    const w = Math.max(8, Math.round(iw * k)), h = Math.max(8, Math.round(ih * k));
    const c = document.createElement("canvas");
    c.width = w + 4; c.height = h + 4; // borde blanco: los contornos quedan siempre cerrados
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, cr.x, cr.y, cr.w, cr.h, 2, 2, w, h);
    const id = ctx.getImageData(0, 0, c.width, c.height);
    const px = id.data;
    for (let i = 0; i < px.length; i += 4) {
      const a = px[i + 3] / 255;
      const lum = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) * a + 255 * (1 - a);
      let black = lum < threshold;
      if (invert) black = !black;
      const v = black ? 0 : 255;
      px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
    }
    const td = ImageTracer.imagedataToTracedata(id, {
      ltres: 0.6 / detail, qtres: 0.6 / detail, pathomit: Math.round(10 / detail), rightangleenhance: false,
      colorsampling: 0, numberofcolors: 2, colorquantcycles: 1, blurradius: 0,
      pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }],
    });
    // Capa del color oscuro
    let li = 0, best = Infinity;
    td.palette.forEach((p, i) => { const l = p.r + p.g + p.b; if (l < best) { best = l; li = i; } });
    const polys = [];
    for (const path of td.layers[li] || []) {
      const segs = path.segments;
      if (!segs || !segs.length) continue;
      const pts = [[segs[0].x1, segs[0].y1]];
      for (const s of segs) {
        if (s.type === "L") pts.push([s.x2, s.y2]);
        else pts.push(...G.quad([s.x1, s.y1], [s.x2, s.y2], [s.x3, s.y3], 4));
      }
      pts.pop();
      if (pts.length > 2) polys.push(pts);
    }
    // Sacar el marco del borde (si el trazado agarró el rectángulo de la imagen entera)
    const out = polys.filter((p) => { const b = G.bbox([p]); return !(b.w >= c.width - 2 && b.h >= c.height - 2); });
    const res = { polys: out, w: c.width, h: c.height };
    cache.set(key, res);
    return res;
  };

  /** Escala los polígonos trazados para que entren en un cuadro (en mm) centrado en (cx, cy). */
  TR.fit = (polys, { cx = 0, cy = 0, maxW = 50, maxH = 50 } = {}) => {
    if (!polys.length) return [];
    const bb = G.bbox(polys);
    const k = Math.min(maxW / bb.w, maxH / bb.h);
    return G.map(polys, ([x, y]) => [cx + (x - bb.x - bb.w / 2) * k, cy + (y - bb.y - bb.h / 2) * k]);
  };

  window.TR = TR;
})();
