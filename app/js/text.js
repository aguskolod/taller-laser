// Texto → curvas (polígonos en mm) con opentype.js. Nada de fuentes "vivas" en el archivo:
// RDWorks/LightBurn reciben contornos, así no importa qué fuentes tenga instaladas la compu del taller.
(function () {
  const T = { fonts: {} };

  T.load = () => {
    for (const [name, b64] of Object.entries(window.FONT_DATA || {})) {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      T.fonts[name] = opentype.parse(bin.buffer);
    }
  };
  T.names = () => Object.keys(T.fonts);

  // Proporción alto de mayúscula / tamaño de fuente
  const capRatio = (font) => {
    if (font._capRatio) return font._capRatio;
    const os2 = font.tables.os2;
    let r = os2 && os2.sCapHeight ? os2.sCapHeight / font.unitsPerEm : 0;
    if (!r) {
      const bb = font.charToGlyph("H").getBoundingBox();
      r = (bb.y2 - bb.y1) / font.unitsPerEm || 0.7;
    }
    return (font._capRatio = r);
  };

  function pathToPolys(path) {
    const polys = [];
    let cur = null, last = null, start = null;
    for (const c of path.commands) {
      if (c.type === "M") {
        if (cur && cur.length > 2) polys.push(cur);
        cur = [[c.x, c.y]]; last = start = [c.x, c.y];
      } else if (c.type === "L") {
        cur.push([c.x, c.y]); last = [c.x, c.y];
      } else if (c.type === "C") {
        cur.push(...G.cubic(last, [c.x1, c.y1], [c.x2, c.y2], [c.x, c.y])); last = [c.x, c.y];
      } else if (c.type === "Q") {
        cur.push(...G.quad(last, [c.x1, c.y1], [c.x, c.y])); last = [c.x, c.y];
      } else if (c.type === "Z") {
        if (cur && cur.length > 2) {
          const f = cur[0], l = cur[cur.length - 1];
          if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) cur.pop();
          polys.push(cur);
        }
        cur = null; last = start;
      }
    }
    if (cur && cur.length > 2) polys.push(cur);
    return polys;
  }

  /**
   * Texto centrado en (cx, cy) — el centro vertical es la mitad de la altura de mayúscula.
   * capH: alto de mayúscula en mm. maxW: si el texto es más ancho, se achica.
   * Devuelve { polys, bbox, capH } (capH real, después de achicar).
   */
  T.text = (str, { font = "Montserrat ExtraBold", capH = 8, maxW = Infinity, cx = 0, cy = 0, minCapH = 2 } = {}) => {
    const f = T.fonts[font] || Object.values(T.fonts)[0];
    if (!str || !str.trim()) return { polys: [], bbox: G.bbox([]), capH: 0 };
    let size = capH / capRatio(f);
    let path = f.getPath(str, 0, 0, size);
    let bb = path.getBoundingBox();
    let w = bb.x2 - bb.x1;
    if (w > maxW) {
      size *= maxW / w;
      path = f.getPath(str, 0, 0, size);
      bb = path.getBoundingBox();
      w = bb.x2 - bb.x1;
    }
    const realCap = size * capRatio(f);
    let polys = pathToPolys(path);
    polys = G.translate(polys, cx - (bb.x1 + w / 2), cy + realCap / 2);
    return { polys, bbox: G.bbox(polys), capH: realCap, tooSmall: realCap < minCapH };
  };

  window.T = T;
})();
