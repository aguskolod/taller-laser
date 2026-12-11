// Acomodar piezas en la plancha y exportar SVG / DXF listos para RDWorks o LightBurn.
// Convención de capas por color (la que usan RDWorks y LightBurn para separar procesos):
//   ROJO  #FF0000  → CORTE   (vector, atraviesa)
//   NEGRO #000000  → GRABADO (relleno / scan)
//   AZUL  #0000FF  → LÍNEA   (marcado vectorial suave, sin atravesar)
(function () {
  const LAYERS = {
    grabado: { name: "GRABADO", color: "#000000", aci: 7 },
    linea: { name: "LINEA", color: "#0000FF", aci: 5 },
    corte: { name: "CORTE", color: "#FF0000", aci: 1 },
  };
  const E = { LAYERS };

  // Bbox de una pieza (todo lo que tiene)
  E.pieceBBox = (pc) => G.bbox([...(pc.cut || []), ...(pc.engrave || []), ...(pc.linea || [])]);

  /** Acomoda piezas en filas ("estantes") dentro del ancho de la plancha. */
  E.layout = (pieces, { sheetW = 600, sheetH = 400, gap = 4, margin = 5 } = {}) => {
    const items = [];
    for (const pc of pieces) for (let i = 0; i < (pc.qty || 1); i++) items.push({ pc, bb: E.pieceBBox(pc) });
    items.sort((a, b) => b.bb.h - a.bb.h);
    const placed = [];
    let x = margin, y = margin, rowH = 0, maxX = 0;
    for (const it of items) {
      if (x + it.bb.w > sheetW - margin && x > margin) { x = margin; y += rowH + gap; rowH = 0; }
      placed.push({ pc: it.pc, dx: x - it.bb.x, dy: y - it.bb.y, bb: it.bb, at: [x, y] });
      x += it.bb.w + gap; rowH = Math.max(rowH, it.bb.h); maxX = Math.max(maxX, x - gap);
    }
    const w = Math.max(maxX + margin, 10), h = y + rowH + margin;
    return { placed, w, h, fits: w <= sheetW + 0.01 && h <= sheetH + 0.01, sheetW, sheetH };
  };

  const placedPolys = (lay, key) => lay.placed.flatMap((p) => G.translate(p.pc[key] || [], p.dx, p.dy));

  /** SVG en milímetros reales. */
  E.toSVG = (lay, { title = "diseño" } = {}) => {
    const w = +lay.w.toFixed(2), h = +lay.h.toFixed(2);
    let s = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    s += `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">\n`;
    s += `<title>${esc(title)}</title>\n`;
    // Orden de capas = orden de trabajo: primero grabar, después marcar y al final cortar
    for (const p of lay.placed) {
      const d = G.toPathD(G.translate(p.pc.engrave || [], p.dx, p.dy));
      if (d) s += `<path data-layer="GRABADO" data-pieza="${esc(p.pc.name)}" fill="${LAYERS.grabado.color}" fill-rule="evenodd" stroke="none" d="${d}"/>\n`;
    }
    for (const p of lay.placed) {
      const d = G.toPathD(G.translate(p.pc.linea || [], p.dx, p.dy));
      if (d) s += `<path data-layer="LINEA" fill="none" stroke="${LAYERS.linea.color}" stroke-width="0.1" d="${d}"/>\n`;
    }
    for (const p of lay.placed) {
      const d = G.toPathD(G.translate(p.pc.cut || [], p.dx, p.dy));
      if (d) s += `<path data-layer="CORTE" data-pieza="${esc(p.pc.name)}" fill="none" stroke="${LAYERS.corte.color}" stroke-width="0.1" d="${d}"/>\n`;
    }
    return s + `</svg>\n`;
  };

  /** DXF R12 (el más compatible con RDWorks): polilíneas cerradas, una capa por proceso. */
  E.toDXF = (lay) => {
    const H = lay.h;
    const L = [];
    const add = (...a) => L.push(...a.map(String));
    add(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$INSBASE", 10, 0, 20, 0, 30, 0,
      9, "$EXTMIN", 10, 0, 20, 0, 9, "$EXTMAX", 10, lay.w.toFixed(3), 20, H.toFixed(3), 0, "ENDSEC");
    add(0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, 3);
    for (const k of ["grabado", "linea", "corte"]) add(0, "LAYER", 2, LAYERS[k].name, 70, 0, 62, LAYERS[k].aci, 6, "CONTINUOUS");
    add(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
    const emit = (polys, layer) => {
      for (const p of polys) {
        add(0, "POLYLINE", 8, layer.name, 62, layer.aci, 66, 1, 70, 1);
        for (const [x, y] of p) add(0, "VERTEX", 8, layer.name, 10, x.toFixed(4), 20, (H - y).toFixed(4));
        add(0, "SEQEND", 8, layer.name);
      }
    };
    emit(placedPolys(lay, "engrave"), LAYERS.grabado);
    emit(placedPolys(lay, "linea"), LAYERS.linea);
    emit(placedPolys(lay, "cut"), LAYERS.corte);
    add(0, "ENDSEC", 0, "EOF");
    return L.join("\n") + "\n";
  };

  /** Vista previa del archivo de corte (con nombres de piezas, solo para pantalla). */
  E.sheetPreviewSVG = (lay) => {
    const pad = 2;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${Math.max(lay.w, lay.sheetW) + 2 * pad} ${Math.max(lay.h, lay.sheetH) + 2 * pad}">`;
    s += `<rect x="0" y="0" width="${lay.sheetW}" height="${lay.sheetH}" fill="#fff" stroke="#bbb" stroke-width="0.6" stroke-dasharray="4 3"/>`;
    s += `<text x="${lay.sheetW - 3}" y="${lay.sheetH - 3}" text-anchor="end" font-size="7" fill="#aaa" font-family="system-ui">área ${lay.sheetW}×${lay.sheetH} mm</text>`;
    for (const p of lay.placed) {
      const eg = G.toPathD(G.translate(p.pc.engrave || [], p.dx, p.dy));
      const ln = G.toPathD(G.translate(p.pc.linea || [], p.dx, p.dy));
      const ct = G.toPathD(G.translate(p.pc.cut || [], p.dx, p.dy));
      if (eg) s += `<path d="${eg}" fill="#111" fill-rule="evenodd"/>`;
      if (ln) s += `<path d="${ln}" fill="none" stroke="#0040ff" stroke-width="0.4"/>`;
      if (ct) s += `<path d="${ct}" fill="none" stroke="#e00" stroke-width="0.5"/>`;
      s += `<text x="${p.at[0] + 1}" y="${p.at[1] + p.bb.h + 4.5}" font-size="4" fill="#777" font-family="system-ui">${esc(p.pc.name)}</text>`;
    }
    return s + `</svg>`;
  };

  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  E.esc = esc;

  E.download = (name, text, type) => {
    const blob = text instanceof Blob ? text : new Blob([text], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };

  window.E = E;
})();
