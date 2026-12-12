// Plantillas de arranque: diseños completos armados con las mismas formas, textos y capas del editor.
(function () {
  const capa = (nombre, material) => ({ id: M.uid("c"), nombre, material, espesor: 3, visible: true });
  const forma = (c, f, x, y, w, h, extra = {}) => M.nuevaForma(f, { capa: c.id, x, y, w, h, ...extra });
  const texto = (c, t, x, y, alto, fuente = "Montserrat ExtraBold", extra = {}) =>
    M.nuevoTexto(t, { capa: c.id, x, y, ...extra, p: { alto, fuente, ...(extra.p || {}) } });
  let pendientes = []; // capas que arma un ayudante (la base del encastre) y se suman abajo de todo
  const doc = (nombre, capas, els) => { const d = { ...M.nuevoDoc(), nombre, capas: [...pendientes, ...capas], els }; pendientes = []; M.ajustar(d); return d; };
  const grupo = (...els) => { const g = M.uid("g"); for (const e of els) e.grupo = g; return els; };

  // Pata de encastre + base con ranura (la base se corta aparte y el trofeo se encastra de pie)
  // La pata mide de alto el espesor de la base y la ranura copia el ancho de la pata (+ holgura): si cambiás el material, encastra igual.
  // La base va en su propia capa, que sigue al fondo (mismo material y espesor) hasta que la desates.
  // Pata: largo = espesor de la base. Ranura: ancho = espesor del fondo (lo que entra) y largo = el de la pata.
  const encastre = (c, cx, yPie, bx, by) => {
    const b = { ...capa("Base", c.material), espesor: c.espesor, sigue: c.id };
    pendientes.push(b);
    const pata = forma(c, "rect", cx, yPie + 1.25, 60, 3.5, { ajusta: "espesor", encaja: b.id, solapa: 0.5, p: { radio: 0 } });
    const ranura = forma(b, "rect", bx, by + 10, 60.15, 3.15, { laser: "calar", ajusta: "espesor", encaja: c.id, par: pata.id, p: { radio: 0 } });
    return [pata, ...grupo(forma(b, "rect", bx, by, 170, 70, { p: { radio: 3 } }), ranura)];
  };
  // Aro para colgar arriba de una medalla o llavero
  const argolla = (c, x, y, d = 12, agujero = 5) => [forma(c, "circulo", x, y, d, d), forma(c, "circulo", x, y, agujero, agujero, { laser: "calar" })];

  const PLANTILLAS = [
    // ---------------- Trofeos ----------------
    {
      tipo: "Trofeos", nombre: "Arco con medallón",
      crear() {
        const fondo = capa("Fondo", "negro"), frente = capa("Frente", "madera"), med = capa("Medallón", "blanco"), placa = capa("Placa", "madera");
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
        const fondo = capa("Fondo", "negro"), frente = capa("Copa", "madera"), cinta = capa("Cinta", "blanco");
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
        const fondo = capa("Fondo", "negro"), frente = capa("Escudo", "madera"), est = capa("Estrella", "blanco");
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

    {
      tipo: "Trofeos", nombre: "Fútbol con banderín",
      crear() {
        const fondo = capa("Fondo", "negro"), frente = capa("Frente", "madera"), pel = capa("Pelota", "blanco");
        const cx = 160, cy = 180;
        const [pata, ...base] = encastre(fondo, cx, cy + 102, cx + 230, cy + 60);
        return doc("Trofeo fútbol", [fondo, frente, pel], [
          ...grupo(forma(fondo, "banderin", cx, cy, 150, 205), pata),
          ...base,
          forma(frente, "banderin", cx, cy - 2, 138, 193),
          ...grupo(forma(pel, "circulo", cx, cy - 40, 74, 74), forma(pel, "pelota", cx, cy - 40, 66, 66, { laser: "grabar" })),
          texto(frente, "CAMPEÓN", cx, cy + 22, 9, "Anton"),
          texto(frente, "LIGA ESQUEL 2026", cx, cy + 36, 4.4),
          forma(frente, "laureles", cx, cy + 60, 40, 30, { laser: "grabar", p: { hojas: 6 } }),
        ]);
      },
    },
    {
      tipo: "Trofeos", nombre: "Gota con rayo",
      crear() {
        const fondo = capa("Fondo", "negro"), frente = capa("Frente", "madera"), rayo = capa("Rayo", "acrilico_dorado");
        const cx = 160, cy = 175;
        const [pata, ...base] = encastre(fondo, cx, cy + 112, cx + 230, cy + 60);
        return doc("Trofeo gota", [fondo, frente, rayo], [
          ...grupo(forma(fondo, "gota", cx, cy, 140, 225), pata),
          ...base,
          forma(frente, "gota", cx, cy + 4, 128, 210),
          forma(rayo, "rayo", cx, cy + 10, 52, 92),
          texto(frente, "RUNNING", cx, cy + 75, 7, "Anton"),
          texto(frente, "10K · 2026", cx, cy + 87, 4),
        ]);
      },
    },
    {
      tipo: "Trofeos", nombre: "Escudo con corona",
      crear() {
        const fondo = capa("Fondo", "madera_oscura"), frente = capa("Frente", "madera"), cor = capa("Corona", "acrilico_dorado");
        const cx = 160, cy = 190;
        const [pata, ...base] = encastre(fondo, cx, cy + 99, cx + 230, cy + 60);
        return doc("Trofeo corona", [fondo, frente, cor], [
          ...grupo(forma(fondo, "escudo", cx, cy, 160, 196), forma(fondo, "corona", cx, cy - 110, 90, 60), pata),
          ...base,
          forma(frente, "escudo", cx, cy + 2, 148, 182),
          forma(cor, "corona", cx, cy - 106, 80, 52),
          texto(frente, "REY DEL", cx, cy - 30, 7.5, "Anton"),
          texto(frente, "TORNEO", cx, cy - 12, 12, "Anton"),
          forma(frente, "laureles", cx, cy + 32, 74, 60, { laser: "grabar" }),
          texto(frente, "1°", cx + 1, cy + 32, 18, "Anton"),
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

    {
      tipo: "Medallas", nombre: "Sello",
      crear() {
        const fondo = capa("Fondo", "acrilico_dorado"), frente = capa("Frente", "madera");
        const x = 90, y = 95;
        return doc("Medalla sello", [fondo, frente], [
          ...grupo(forma(fondo, "sello", x, y, 78, 78, { p: { ondas: 22 } }), ...argolla(fondo, x, y - 40, 14, 6)),
          ...grupo(forma(frente, "circulo", x, y, 58, 58), texto(frente, "2°", x + 1, y - 4, 16, "Anton"), texto(frente, "PUESTO", x, y + 14, 4.6)),
        ]);
      },
    },
    {
      tipo: "Medallas", nombre: "Pelota",
      crear() {
        const c = capa("Medalla", "blanco");
        const x = 90, y = 95;
        return doc("Medalla pelota", [c], grupo(
          forma(c, "circulo", x, y, 70, 70), ...argolla(c, x, y - 36),
          forma(c, "pelota", x, y, 62, 62, { laser: "grabar" }),
        ));
      },
    },
    {
      tipo: "Medallas", nombre: "Engranaje",
      crear() {
        const c = capa("Medalla", "madera");
        const x = 90, y = 95;
        return doc("Medalla engranaje", [c], grupo(
          forma(c, "engranaje", x, y, 72, 72, { p: { dientes: 14, agujero: 0 } }), forma(c, "circulo", x, y - 26, 5, 5, { laser: "calar" }),
          texto(c, "FERIA DE\nCIENCIAS", x, y + 2, 6, "Anton", { p: { interlineado: 1.3 } }),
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

    {
      tipo: "Llaveros", nombre: "Huella",
      crear() {
        const c = capa("Llavero", "madera");
        const x = 80, y = 80;
        return doc("Llavero huella", [c], grupo(forma(c, "huella", x, y, 44, 44, { contorno: 2.5, laser: "grabar", argolla: "arriba" }), texto(c, "TOBY", x, y + 9, 5, "Anton", { laser: "nada" })));
      },
    },
    {
      tipo: "Llaveros", nombre: "Nube",
      crear() {
        const c = capa("Llavero", "acrilico_azul");
        const x = 80, y = 80;
        return doc("Llavero nube", [c], grupo(forma(c, "nube", x, y, 60, 38), forma(c, "circulo", x - 18, y - 4, 4.5, 4.5, { laser: "calar" }), texto(c, "Mati", x + 5, y + 4, 8, "Pacifico")));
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
    {
      tipo: "Placas", nombre: "Puerta con número",
      crear() {
        const fondo = capa("Fondo", "negro"), frente = capa("Número", "madera");
        const x = 120, y = 80;
        return doc("Placa número", [fondo, frente], [
          ...grupo(forma(fondo, "rect", x, y, 170, 80, { p: { radio: 5 } }), forma(fondo, "circulo", x - 75, y, 4, 4, { laser: "calar" }), forma(fondo, "circulo", x + 75, y, 4, 4, { laser: "calar" })),
          texto(frente, "302", x, y, 34, "Anton"),
        ]);
      },
    },
    {
      tipo: "Placas", nombre: "Marco con frase",
      crear() {
        const c = capa("Placa", "madera");
        const x = 120, y = 90;
        return doc("Placa marco", [c], grupo(
          forma(c, "rect", x, y, 200, 130, { p: { radio: 6 } }),
          forma(c, "marco", x, y, 186, 116, { laser: "grabar", p: { borde: 1.2 } }),
          texto(c, "Hogar", x, y - 18, 18, "Dancing Script"),
          texto(c, "FAMILIA GONZÁLEZ", x, y + 14, 6),
          forma(c, "corazon", x, y + 36, 10, 9, { laser: "grabar" }),
        ));
      },
    },
  ];

  window.PLANTILLAS = PLANTILLAS;
  window.TIPOS = [...new Set(PLANTILLAS.map((p) => p.tipo))];
})();
