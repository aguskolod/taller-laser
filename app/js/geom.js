// Geometría 2D en milímetros. Todo se guarda como polígonos cerrados: [[x,y], ...]
// Eje Y hacia abajo (como SVG). Las uniones/offsets usan Clipper (enteros en µm).
(function () {
  const C = ClipperLib;
  const S = 1000; // 1 mm = 1000 unidades de Clipper

  const toClip = (poly) => poly.map((p) => ({ X: Math.round(p[0] * S), Y: Math.round(p[1] * S) }));
  const fromClip = (path) => path.map((p) => [p.X / S, p.Y / S]);

  const G = {};

  G.offset = (polys, delta, join = "round") => {
    const co = new C.ClipperOffset(2, 0.02 * S);
    const jt = join === "round" ? C.JoinType.jtRound : join === "square" ? C.JoinType.jtSquare : C.JoinType.jtMiter;
    co.AddPaths(polys.map(toClip), jt, C.EndType.etClosedPolygon);
    const out = new C.Paths();
    co.Execute(out, delta * S);
    return out.map(fromClip);
  };

  // Línea abierta (trazo a mano) → polígono del ancho dado, con puntas redondas
  G.trazo = (pts, ancho) => {
    const co = new C.ClipperOffset(2, 0.02 * S);
    co.AddPath(toClip(pts.length > 1 ? pts : [pts[0], [pts[0][0] + 0.01, pts[0][1]]]), C.JoinType.jtRound, C.EndType.etOpenRound);
    const out = new C.Paths();
    co.Execute(out, (ancho / 2) * S);
    return out.map(fromClip);
  };

  function boolOp(type, subj, clip = []) {
    const c = new C.Clipper();
    c.AddPaths(subj.map(toClip), C.PolyType.ptSubject, true);
    if (clip.length) c.AddPaths(clip.map(toClip), C.PolyType.ptClip, true);
    const out = new C.Paths();
    c.Execute(type, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
    return out.map(fromClip);
  }
  G.union = (a, b = []) => boolOp(C.ClipType.ctUnion, a, b);
  G.difference = (a, b) => boolOp(C.ClipType.ctDifference, a, b);
  G.intersection = (a, b) => boolOp(C.ClipType.ctIntersection, a, b);
  // Igual que union pero con regla par-impar (para texto con agujeros de origen incierto)
  G.unionEvenOdd = (a) => {
    const c = new C.Clipper();
    c.AddPaths(a.map(toClip), C.PolyType.ptSubject, true);
    const out = new C.Paths();
    c.Execute(C.ClipType.ctUnion, out, C.PolyFillType.pftEvenOdd, C.PolyFillType.pftEvenOdd);
    return out.map(fromClip);
  };
  G.isOuter = (poly) => C.Clipper.Orientation(toClip(poly));
  G.area = (poly) => {
    let a = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
    return a / 2;
  };
  G.simplify = (polys, tol = 0.02) => polys.map((p) => fromClip(C.JS.Lighten(toClip(p), tol * S)[0] || toClip(p)));

  // --- Primitivas ---
  G.rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  G.circle = (cx, cy, r, n) => {
    n = n || Math.max(24, Math.ceil((2 * Math.PI * r) / 0.6));
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return pts;
  };
  G.ellipse = (cx, cy, rx, ry, rot = 0, n = 40) => {
    const pts = [], c = Math.cos(rot), s = Math.sin(rot);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = rx * Math.cos(a), y = ry * Math.sin(a);
      pts.push([cx + x * c - y * s, cy + x * s + y * c]);
    }
    return pts;
  };
  // Hoja (forma de almendra) con punta en ambos extremos
  G.leaf = (cx, cy, len, wid, rot, n = 16) => {
    // Lente con puntas: medio ancho = (1-u²)·(1-0.3u), u∈[-1,1] (más panzona cerca del tallo)
    const half = [], c = Math.cos(rot), s = Math.sin(rot);
    for (let i = 0; i <= n; i++) {
      const u = -1 + (2 * i) / n;
      half.push([u * (len / 2), (wid / 2) * (1 - u * u) * (1 - 0.3 * u)]);
    }
    const pts = half.concat(half.slice(1, -1).reverse().map(([x, y]) => [x, -y]));
    return pts.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
  };
  G.roundRect = (x, y, w, h, r) => {
    r = Math.min(r, w / 2, h / 2);
    if (r <= 0.01) return G.rect(x, y, w, h);
    return G.offset([G.rect(x + r, y + r, w - 2 * r, h - 2 * r)], r, "round")[0];
  };
  G.arcPts = (cx, cy, r, a0, a1, n) => {
    n = n || Math.max(8, Math.ceil((Math.abs(a1 - a0) * r) / 0.6));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return pts;
  };
  G.cubic = (p0, p1, p2, p3, n) => {
    n = n || Math.max(6, Math.ceil((dist(p0, p1) + dist(p1, p2) + dist(p2, p3)) / 0.5));
    const pts = [];
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      pts.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ]);
    }
    return pts;
  };
  G.quad = (p0, p1, p2, n) => {
    n = n || Math.max(4, Math.ceil((dist(p0, p1) + dist(p1, p2)) / 0.5));
    const pts = [];
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      pts.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
    }
    return pts;
  };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  G.dist = dist;

  // --- Transformaciones ---
  G.map = (polys, f) => polys.map((p) => p.map(f));
  G.translate = (polys, dx, dy) => G.map(polys, (p) => [p[0] + dx, p[1] + dy]);
  G.scale = (polys, sx, sy = sx) => G.map(polys, (p) => [p[0] * sx, p[1] * sy]);
  G.mirrorX = (polys) => G.map(polys, (p) => [-p[0], p[1]]).map((p) => p.reverse());

  G.bbox = (polys) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of polys) for (const [x, y] of p) {
      if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
    }
    if (x0 === Infinity) return { x: 0, y: 0, w: 0, h: 0, x1: 0, y1: 0 };
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, x1, y1 };
  };

  // Tramo horizontal [xmin, xmax] donde la recta y=Y corta a los polígonos
  G.spanAt = (polys, y) => {
    const xs = [];
    for (const p of polys) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xa, ya] = p[j], [xb, yb] = p[i];
      if ((ya <= y && yb > y) || (yb <= y && ya > y)) xs.push(xa + ((y - ya) / (yb - ya)) * (xb - xa));
    }
    if (xs.length < 2) return null;
    return [Math.min(...xs), Math.max(...xs)];
  };
  // Ancho útil en una franja (toma el tramo más angosto entre y0 e y1)
  G.spanBand = (polys, y0, y1) => {
    let lo = -Infinity, hi = Infinity;
    for (let k = 0; k <= 6; k++) {
      const s = G.spanAt(polys, y0 + ((y1 - y0) * k) / 6);
      if (!s) return null;
      lo = Math.max(lo, s[0]); hi = Math.min(hi, s[1]);
    }
    return hi > lo ? [lo, hi] : null;
  };

  // Polígonos a "d" de SVG
  G.toPathD = (polys, dec = 3) =>
    polys.map((p) => "M" + p.map(([x, y]) => `${+x.toFixed(dec)} ${+y.toFixed(dec)}`).join("L") + "Z").join("");

  window.G = G;
})();
