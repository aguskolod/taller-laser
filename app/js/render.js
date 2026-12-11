// Materiales y "maqueta": cómo se ve el trofeo armado (para mostrarle al cliente antes de cortar).
(function () {
  // grupo y corto: para el muestrario. espesor: el más común de cada uno (mm).
  const MATERIALS = {
    madera: { label: "Madera clara (fibro/terciado)", corto: "Clara", grupo: "Madera", espesor: 3, fill: "#d9b27c", grain: "#a87a45", edge: "#6b4a2a", engrave: "#5b361a" },
    madera_oscura: { label: "Madera oscura", corto: "Oscura", grupo: "Madera", espesor: 3, fill: "#9b6a44", grain: "#6e4527", edge: "#3e2513", engrave: "#2f1a0c" },
    negro: { label: "MDF negro", corto: "Negro", grupo: "MDF", espesor: 3, fill: "#2b2b2e", edge: "#111", engrave: "#b48a5f" },
    blanco: { label: "MDF blanco", corto: "Blanco", grupo: "MDF", espesor: 3, fill: "#f1eee6", edge: "#8b7b66", engrave: "#6e4a2b" },
    verde: { label: "MDF verde", corto: "Verde", grupo: "MDF", espesor: 3, fill: "#66764f", edge: "#33402a", engrave: "#b38a5c" },
    gris: { label: "MDF gris", corto: "Gris", grupo: "MDF", espesor: 3, fill: "#5c5f63", edge: "#2c2e30", engrave: "#c09a70" },
    acrilico: { label: "Acrílico transparente", corto: "Cristal", grupo: "Acrílico", espesor: 3, fill: "rgba(205,228,242,0.45)", edge: "#8fb3c8", engrave: "rgba(255,255,255,0.9)" },
    acrilico_dorado: { label: "Acrílico espejo dorado", corto: "Dorado", grupo: "Acrílico", espesor: 3, fill: "#d6b04a", edge: "#8a6a1c", engrave: "#6b5214" },
    acrilico_plateado: { label: "Acrílico espejo plateado", corto: "Plateado", grupo: "Acrílico", espesor: 3, fill: "#c4c9cf", edge: "#7d848c", engrave: "#4f555c" },
    acrilico_negro: { label: "Acrílico negro", corto: "Negro", grupo: "Acrílico", espesor: 3, fill: "#151517", edge: "#000", engrave: "#d9d9d9" },
    acrilico_blanco: { label: "Acrílico blanco", corto: "Blanco", grupo: "Acrílico", espesor: 3, fill: "#fbfbf8", edge: "#a8a8a0", engrave: "#9a9a92" },
    acrilico_rojo: { label: "Acrílico rojo", corto: "Rojo", grupo: "Acrílico", espesor: 3, fill: "#c8262c", edge: "#7a1216", engrave: "#f3c2c2" },
    acrilico_azul: { label: "Acrílico azul", corto: "Azul", grupo: "Acrílico", espesor: 3, fill: "#1f4fa8", edge: "#0f2a5e", engrave: "#c4d4f3" },
  };
  const R = { MATERIALS };

  const defs = () => {
    let s = `<defs><filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0.9" dy="1.4" stdDeviation="1.1" flood-color="#000" flood-opacity="0.45"/></filter>`;
    s += `<filter id="sh2" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#000" flood-opacity="0.35"/></filter>`;
    for (const [k, m] of Object.entries(MATERIALS)) {
      if (!m.grain) continue;
      // Veta: franjas verticales suaves con líneas onduladas (determinístico)
      let lines = "";
      let seed = k.length * 17;
      const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
      for (let i = 0; i < 14; i++) {
        const x = rnd() * 60, a = 0.6 + rnd() * 1.6, op = 0.12 + rnd() * 0.22;
        lines += `<path d="M${x} 0 C${x + a} 40 ${x - a} 80 ${x + a * 0.5} 120 S${x - a} 170 ${x} 200" stroke="${m.grain}" stroke-width="${(0.2 + rnd() * 0.6).toFixed(2)}" fill="none" opacity="${op.toFixed(2)}"/>`;
      }
      s += `<pattern id="mat-${k}" patternUnits="userSpaceOnUse" width="60" height="200"><rect width="60" height="200" fill="${m.fill}"/>${lines}</pattern>`;
    }
    return s + `</defs>`;
  };
  const fillOf = (k) => (MATERIALS[k] && MATERIALS[k].grain ? `url(#mat-${k})` : (MATERIALS[k] || MATERIALS.madera).fill);

  /**
   * pieces: [{ material, z, cut, engrave, mock? }]
   *   mock (opcional): [{ polys, shade, engrave? }] → caras a dibujar en lugar de `cut`
   */
  R.mockupSVG = (pieces, { pad = 14, bg = true } = {}) => {
    const items = [];
    for (const pc of pieces) {
      if (pc.hideInMock) continue;
      const faces = pc.mock || [{ polys: pc.mockPolys || pc.cut, engrave: pc.engrave }];
      const off = pc.mockOffset || [0, 0];
      const [ox, oy] = Array.isArray(off) ? off : [0, off];
      for (let f of faces) {
        if (ox || oy) f = { ...f, polys: G.translate(f.polys, ox, oy), engrave: f.engrave && G.translate(f.engrave, ox, oy) };
        items.push({ pc, f, z: (f.z ?? pc.z) || 0 });
      }
    }
    items.sort((a, b) => a.z - b.z);
    const bb = G.bbox(items.flatMap((i) => i.f.polys));
    const x0 = bb.x - pad, y0 = bb.y - pad, w = bb.w + 2 * pad, h = bb.h + 2 * pad;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${w} ${h}" width="${w * 4}" height="${h * 4}">${defs()}`;
    if (bg) s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="url(#bgg)"/><defs><radialGradient id="bgg" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#f7f4ee"/><stop offset="1" stop-color="#d9d3c7"/></radialGradient></defs>`;
    for (const { pc, f } of items) {
      const m = MATERIALS[pc.material] || MATERIALS.madera;
      const d = G.toPathD(f.polys);
      s += `<g filter="url(#${pc.z <= 0 ? "sh2" : "sh"})"><path d="${d}" fill="${fillOf(pc.material)}" fill-rule="evenodd" stroke="${m.edge}" stroke-width="0.7"/></g>`;
      if (f.shade && f.shade !== 1) s += `<path d="${d}" fill="${f.shade < 1 ? "#000" : "#fff"}" opacity="${Math.abs(1 - f.shade).toFixed(2)}" fill-rule="evenodd"/>`;
      const eg = f.engrave ? G.toPathD(f.engrave) : "";
      if (eg) s += `<path d="${eg}" fill="${m.engrave}" fill-rule="evenodd"/>`;
    }
    return s + `</svg>`;
  };

  /** SVG → PNG (Blob) para mandarle la maqueta al cliente por WhatsApp. */
  R.defs = defs;
  R.fillOf = fillOf;

  R.svgToPNG = (svgText, maxSide = 1600) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
      img.onload = () => {
        const k = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(resolve, "image/png");
      };
      img.onerror = reject;
      img.src = url;
    });

  window.R = R;
})();
