// Plantillas de arranque: diseños completos armados con las mismas formas, textos y capas del editor.
(function () {
  const capa = (nombre, material) => ({ id: M.uid("c"), nombre, material, espesor: 3, visible: true });
  const forma = (c, f, x, y, w, h, extra = {}) => M.nuevaForma(f, { capa: c.id, x, y, w, h, ...extra });
  const texto = (c, t, x, y, alto, fuente = "Montserrat ExtraBold", extra = {}) =>
    M.nuevoTexto(t, { capa: c.id, x, y, ...extra, p: { alto, fuente, ...(extra.p || {}) } });
  const doc = (nombre, capas, els) => ({ ...M.nuevoDoc(), nombre, capas, els });
  const grupo = (...els) => { const g = M.uid("g"); for (const e of els) e.grupo = g; return els; };

  // Pata de encastre + base con ranura (la base se corta aparte y el trofeo se encastra de pie)
  // La pata mide de alto el espesor de la base y la ranura copia el ancho de la pata (+ holgura): si cambiás el material, encastra igual.
  const encastre = (c, cx, yPie, bx, by) => {
    const pata = forma(c, "rect", cx, yPie + 1.25, 60, 3.5, { ajusta: "espesor", encaja: c.id, solapa: 0.5, p: { radio: 0 } });
    const ranura = forma(c, "rect", bx, by + 10, 60.15, 3.15, { laser: "calar", ajusta: "espesor", encaja: c.id, par: pata.id, p: { radio: 0 } });
    return [pata, ...grupo(forma(c, "rect", bx, by, 170, 70, { p: { radio: 3 } }), ranura)];
  };
  // Aro para colgar arriba de una medalla o llavero
  const argolla = (c, x, y, d = 12, agujero = 5) => [forma(c, "circulo", x, y, d, d), forma(c, "circulo", x, y, agujero, agujero, { laser: "calar" })];

  const PLANTILLAS = [
    // ---------------- Trofeos ----------------
    {
      tipo: "Trofeos", nombre: "Arco con medallón",
      crear() {
        const fondo = capa("Fondo y base", "negro"), frente = capa("Frente", "madera"), med = capa("Medallón", "blanco"), placa = capa("Placa", "madera");
        const cx = 160, cy = 190, my = cy - 108 + 46;
        const [pata, ...base] = encastre(fondo, cx, cy + 113, cx + 230, cy + 70);
        return doc("Trofeo arco", [fondo, frente, med, placa], [
          ...grupo(forma(fondo, "arco", cx, cy, 140, 226), pata),
          ...base,
          forma(frente, "arco", cx, cy, 130, 216),
          texto(frente, "TORNEO APERTURA", cx, my + 36 + 13, 7),
          texto(frente, "ESQUEL 2026", cx, my + 36 + 24, 5),
          ...grupo(
            forma(med, "circulo", cx, my, 72, 72),
            forma(med, "anillo", cx, my, 66, 66, { laser: "grabar", p: { grosor: 1 } }),
            forma(med, "laureles", cx, my + 1, 48, 44, { laser: "grabar" }),
            texto(med, "1°", cx + 1, my - 1, 21, "Anton")),
          ...grupo(
            forma(placa, "rect", cx, cy + 108 - 22, 92, 24, { p: { radio: 2.5 } }),
            texto(placa, "PRIMER PUESTO", cx, cy + 108 - 26.5, 5),
            texto(placa, "CATEGORÍA LIBRE", cx, cy + 108 - 17.5, 3.6)),
        ]);
      },
    },
    {
      tipo: "Trofeos", nombre: "Copa con cinta",
      crear() {
        const fondo = capa("Fondo y base", "negro"), frente = capa("Copa", "madera"), cinta = capa("Cinta", "blanco");
        const cx = 160, cy = 180, W = 150, H = 200, top = cy - H / 2;
        const [pata, ...base] = encastre(fondo, cx, cy + H / 2 + 5, cx + 230, cy + 60);
        return doc("Trofeo copa", [fondo, frente, cinta], [
          ...grupo(
            forma(fondo, "copa", cx, cy, W, H, { laser: "nada", contorno: 5 }),
            // los huecos de las asas también en el fondo (con el mismo borde de 5 mm)
            ...[-1, 1].map((k) => forma(fondo, "circulo", cx + k * 0.33 * W, top + (0.27 / 1.33) * H, 0.2 * W - 10, 0.2 * W - 10, { laser: "calar" })),
            pata),
          ...base,
          forma(frente, "copa", cx, cy, W, H),
          texto(frente, "PÁDEL", cx, top + 76, 6.5),
          texto(frente, "ESQUEL 2026", cx, top + 86, 3.8),
          texto(frente, "1° PUESTO", cx, cy + H / 2 - 7.5, 4.2),
          ...grupo(
            forma(cinta, "cinta", cx, top + 44, 118, 24, { p: { muesca: 7 } }),
            texto(cinta, "CAMPEÓN", cx, top + 44, 11, "Anton")),
        ]);
      },
    },
    {
      tipo: "Trofeos", nombre: "Escudo con estrella",
      crear() {
        const fondo = capa("Fondo y base", "negro"), frente = capa("Escudo", "madera"), est = capa("Estrella", "blanco");
        const cx = 160, cy = 170, W = 130, H = 156;
        const pieY = cy + H / 2 + 8;
        const [pata, ...base] = encastre(fondo, cx, pieY + 15, cx + 230, cy + 70);
        return doc("Trofeo escudo", [fondo, frente, est], [
          ...grupo(
            forma(fondo, "escudo", cx, cy, W, H, { laser: "nada", contorno: 5 }),
            forma(fondo, "rect", cx, pieY, 76, 30, { p: { radio: 3 } }),
            pata),
          ...base,
          forma(frente, "escudo", cx, cy, W, H),
          ...grupo(forma(frente, "rect", cx, pieY + 1, 68, 20, { p: { radio: 2 } }), texto(frente, "2026", cx, pieY + 1, 7, "Anton")),
          texto(frente, "CAMPEONATO", cx, cy + 14, 6),
          texto(frente, "FÚTBOL 5", cx, cy + 30, 9, "Anton"),
          forma(est, "estrella", cx, cy - 26, 56, 54, { p: { puntas: 5, interior: 45, radio: 1.5 } }),
        ]);
      },
    },

    // ---------------- Medallas ----------------
    {
      tipo: "Medallas", nombre: "Laureles",
      crear() {
        const c = capa("Medalla", "madera");
        const x = 90, y = 90;
        return doc("Medalla laureles", [c], grupo(
          forma(c, "circulo", x, y, 70, 70),
          forma(c, "circulo", x, y - 28, 6, 6, { laser: "calar" }),
          forma(c, "anillo", x, y + 3, 54, 54, { laser: "grabar", p: { grosor: 0.8 } }),
          forma(c, "laureles", x, y + 5, 40, 36, { laser: "grabar" }),
          texto(c, "1°", x + 1, y + 3, 16, "Anton"),
        ));
      },
    },
    {
      tipo: "Medallas", nombre: "Estrella",
      crear() {
        const c = capa("Medalla", "madera");
        const x = 90, y = 95;
        return doc("Medalla estrella", [c], grupo(
          forma(c, "estrella", x, y, 76, 73, { p: { puntas: 5, interior: 50, radio: 1.5 } }),
          ...argolla(c, x, y - 38),
          forma(c, "anillo", x, y + 4, 34, 34, { laser: "grabar", p: { grosor: 0.8 } }),
          texto(c, "1°", x + 1, y + 4, 12, "Anton"),
        ));
      },
    },
    {
      tipo: "Medallas", nombre: "Dos capas",
      crear() {
        const fondo = capa("Fondo", "negro"), frente = capa("Frente", "blanco");
        const x = 90, y = 95;
        return doc("Medalla dos capas", [fondo, frente], [
          ...grupo(forma(fondo, "circulo", x, y, 74, 74), ...argolla(fondo, x, y - 38, 14, 6)),
          ...grupo(
            forma(frente, "poligono", x, y, 62, 62, { p: { lados: 12, radio: 2 } }),
            forma(frente, "estrella", x, y - 20, 9, 9, { laser: "grabar", p: { puntas: 5, interior: 45, radio: 0 } }),
            texto(frente, "1°", x + 1, y - 3, 15, "Anton"),
            texto(frente, "CAMPEÓN", x, y + 13, 4.6),
            texto(frente, "2026", x, y + 20, 3.4)),
        ]);
      },
    },
    {
      tipo: "Medallas", nombre: "Escudo",
      crear() {
        const c = capa("Medalla", "madera");
        const x = 90, y = 95;
        return doc("Medalla escudo", [c], grupo(
          forma(c, "escudo", x, y, 56, 66),
          ...argolla(c, x, y - 35),
          forma(c, "estrella", x, y - 12, 16, 15, { laser: "grabar", p: { puntas: 5, interior: 45, radio: 0 } }),
          texto(c, "MVP", x, y + 5, 9, "Anton"),
          texto(c, "ESQUEL 2026", x, y + 15, 3),
        ));
      },
    },

    // ---------------- Llaveros ----------------
    {
      tipo: "Llaveros", nombre: "Nombre",
      crear() {
        const c = capa("Llavero", "madera");
        const t = texto(c, "Agus", 100, 80, 14, "Pacifico", { contorno: 3, argolla: "izq" });
        return doc("Llavero nombre", [c], [t]);
      },
    },
    {
      tipo: "Llaveros", nombre: "Corazón",
      crear() {
        const c = capa("Llavero", "madera");
        const x = 80, y = 80;
        return doc("Llavero corazón", [c], grupo(
          forma(c, "corazon", x, y, 46, 42),
          forma(c, "circulo", x - 11, y - 11, 4, 4, { laser: "calar" }),
          texto(c, "Sofi", x + 1, y + 2, 7.5, "Dancing Script"),
        ));
      },
    },
    {
      tipo: "Llaveros", nombre: "Etiqueta",
      crear() {
        const c = capa("Llavero", "madera_oscura");
        const x = 80, y = 80;
        return doc("Llavero etiqueta", [c], grupo(
          forma(c, "rect", x, y, 60, 22, { p: { radio: 6 } }),
          forma(c, "circulo", x - 22, y, 5, 5, { laser: "calar" }),
          texto(c, "JERE", x + 5, y, 9, "Anton"),
        ));
      },
    },

    // ---------------- Placas ----------------
    {
      tipo: "Placas", nombre: "Reconocimiento",
      crear() {
        const fondo = capa("Fondo", "negro"), frente = capa("Frente", "madera");
        const x = 140, y = 110;
        return doc("Placa reconocimiento", [fondo, frente], [
          forma(fondo, "rect", x, y, 214, 154, { p: { radio: 7 } }),
          forma(frente, "rect", x, y, 204, 144, { p: { radio: 5 } }),
          texto(frente, "Reconocimiento", x, y - 42, 13, "Dancing Script"),
          texto(frente, "A JEREMÍAS", x, y - 14, 7.5),
          texto(frente, "Por su trayectoria y su compromiso\ncon el deporte de nuestra ciudad.", x, y + 12, 4.2, "Montserrat ExtraBold"),
          texto(frente, "ESQUEL · 2026", x, y + 46, 4),
        ]);
      },
    },
    {
      tipo: "Placas", nombre: "Diploma vertical",
      crear() {
        const fondo = capa("Fondo", "negro"), frente = capa("Frente", "madera");
        const x = 110, y = 130;
        return doc("Placa diploma", [fondo, frente], [
          forma(fondo, "rect", x, y, 150, 200, { p: { radio: 6 } }),
          forma(frente, "rect", x, y, 140, 190, { p: { radio: 4 } }),
          forma(frente, "estrella", x, y - 66, 18, 17, { laser: "grabar", p: { puntas: 5, interior: 45, radio: 0 } }),
          texto(frente, "DIPLOMA", x, y - 44, 10, "Anton"),
          texto(frente, "AL MÉRITO DEPORTIVO", x, y - 30, 4.2),
          texto(frente, "Jeremías", x, y + 14, 12, "Dancing Script"),
          forma(frente, "laureles", x, y + 18, 104, 74, { laser: "grabar", p: { hojas: 9 } }),
          texto(frente, "Esquel, diciembre de 2026", x, y + 76, 3.8),
        ]);
      },
    },
  ];

  window.PLANTILLAS = PLANTILLAS;
  window.TIPOS = [...new Set(PLANTILLAS.map((p) => p.tipo))];
})();
