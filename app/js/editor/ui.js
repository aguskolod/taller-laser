// Paneles del editor: agregar (plantillas, formas, texto, imagen, mis formas), propiedades, capas, historial y descargas.
(function () {
  const pct = (u) => (u > 0 && u < 0.01 ? "<1%" : Math.round(u * 100) + "%");
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = E.esc;
  const KEY = "laser-editor:v2", KEY_FAV = "laser-editor:favoritas", KEY_TPL = "laser-editor:plantillas", KEY_BARRIDO = "laser-editor:barrido";
  const imgSrc = new Map(); // imágenes originales (solo en esta sesión) para re-vectorizar

  const ed = {
    doc: null, sel: [], vista: "diseno", capaActiva: null, guias: null, hist: [], fut: [], herramienta: "mover", grosor: 4, recien: null,
    selected() { return this.sel.map((id) => this.doc.els.find((e) => e.id === id)).filter(Boolean); },
    select(ids) { this.sel = ids; if (ids.length) this.capaActiva = this.selected()[0].capa; panelEditar(); panelCapas(); CANVAS.drawOverlay(); },
    toggleSel(ids) { const fuera = ids.every((i) => this.sel.includes(i)); this.select(fuera ? this.sel.filter((x) => !ids.includes(x)) : [...new Set([...this.sel, ...ids])]); },
    // Un clic agarra el grupo entero; con Alt (o doble clic) un solo elemento
    grupoDe(id, solo = false) { const el = this.doc.els.find((e) => e.id === id); if (!el || !el.grupo || solo) return [id]; return this.doc.els.filter((e) => e.grupo === el.grupo).map((e) => e.id); },
    changed({ live = false, commit = false, panels = false } = {}) {
      this.nest = null;
      schedule();
      if (live) syncInputs();
      if (panels) { panelEditar(); panelCapas(); }
      if (commit) commitSoon(0);
    },
    editarTexto(id) { this.select([id]); const t = $("#p-texto"); if (t) { if (matchMedia("(max-width: 900px)").matches) openSheet("editar"); t.focus(); t.select(); } },
  };

  // ---------- Render diferido ----------
  let raf = 0;
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; CANVAS.render(); }); };

  // ---------- Historial y guardado ----------
  let commitTimer = 0;
  const snapshot = () => JSON.stringify(ed.doc);
  function commitSoon(ms = 350) {
    clearTimeout(commitTimer);
    commitTimer = setTimeout(() => {
      const s = snapshot();
      if (ed.hist[ed.hist.length - 1] !== s) { ed.hist.push(s); if (ed.hist.length > 120) ed.hist.shift(); ed.fut = []; }
      try { localStorage.setItem(KEY, s); } catch (e) { console.warn("No se pudo guardar", e); }
      panelCapas(); botonesHistorial();
    }, ms);
  }
  function deshacer() {
    if (ed.hist.length < 2) return;
    ed.fut.push(ed.hist.pop());
    cargar(JSON.parse(ed.hist[ed.hist.length - 1]), { historial: false });
  }
  function rehacer() {
    if (!ed.fut.length) return;
    const s = ed.fut.pop(); ed.hist.push(s);
    cargar(JSON.parse(s), { historial: false });
  }
  const botonesHistorial = () => { $("#undo").disabled = ed.hist.length < 2; $("#redo").disabled = !ed.fut.length; };

  function cargar(doc, { historial = true, ajustar = false } = {}) {
    ed.doc = doc;
    ed.nest = null;
    if (ed.vista === "plancha") { panelEditar(); }
    ed.sel = ed.sel.filter((id) => doc.els.some((e) => e.id === id));
    if (!doc.capas.some((c) => c.id === ed.capaActiva)) ed.capaActiva = doc.capas[doc.capas.length - 1].id;
    $("#nombre").value = doc.nombre;
    CANVAS.render();
    if (ajustar) CANVAS.fit();
    panelEditar(); panelCapas();
    if (historial) commitSoon(0); else { localStorage.setItem(KEY, snapshot()); botonesHistorial(); }
  }

  // ---------- Miniaturas ----------
  const thumb = (polys, cls = "") => {
    const b = G.bbox(polys), pad = Math.max(b.w, b.h) * 0.08;
    return `<svg class="thumb ${cls}" viewBox="${b.x - pad} ${b.y - pad} ${b.w + 2 * pad} ${b.h + 2 * pad}"><path d="${G.toPathD(polys)}" fill-rule="evenodd"/></svg>`;
  };
  const docThumb = (doc) => {
    const ps = M.piezas(doc).filter((p) => !p.vacia);
    const b = G.bbox(ps.flatMap((p) => p.cut.length ? p.cut : p.engrave)), pad = Math.max(b.w, b.h) * 0.06;
    let s = `<svg class="thumb" viewBox="${b.x - pad} ${b.y - pad} ${b.w + 2 * pad} ${b.h + 2 * pad}">`;
    for (const p of ps) {
      const m = R.MATERIALS[p.material];
      if (p.cut.length) s += `<path d="${G.toPathD(p.cut)}" fill="${m.fill}" stroke="${m.edge}" stroke-width="0.5" fill-rule="evenodd"/>`;
      if (p.engrave.length) s += `<path d="${G.toPathD(p.engrave)}" fill="${m.engrave}" fill-rule="evenodd"/>`;
    }
    return s + `</svg>`;
  };

  // ---------- Agregar ----------
  const centroVista = () => {
    const svg = $("#stage"), vb = svg.viewBox.baseVal;
    return [Math.round(vb.x + vb.width / 2), Math.round(vb.y + vb.height / 2)];
  };
  function agregar(els) {
    const [cx, cy] = centroVista();
    const b = G.bbox(els.map((e) => [[e.x, e.y]]));
    for (const e of els) { e.x += cx - (b.x + b.w / 2); e.y += cy - (b.y + b.h / 2); ed.doc.els.push(e); }
    ed.select(els.map((e) => e.id));
    ed.changed({ commit: true });
    if (matchMedia("(max-width: 900px)").matches) openSheet(null);
  }

  // Un recurso nuevo (forma, texto) va a una capa nueva arriba de la activa; en el panel se puede pasar a la de antes.
  function agregarRecurso(els, nombre) {
    const antes = M.capa(ed.doc, ed.capaActiva);
    const vacia = !ed.doc.els.some((e) => e.capa === antes.id);
    if (vacia) { for (const e of els) e.capa = antes.id; ed.recien = null; return agregar(els); }
    const c = M.nuevaCapa(ed.doc, antes.material, ed.doc.capas.indexOf(antes) + 1);
    c.nombre = nombre;
    if (antes.grupo) c.grupo = antes.grupo;
    for (const e of els) { e.capa = c.id; if (e.kind === "texto") e.laser = "cortar"; }
    ed.capaActiva = c.id;
    ed.recien = { ids: els.map((e) => e.id), nueva: c.id, antes: antes.id, nombre, en: "nueva" };
    agregar(els);
  }
  function moverRecien(a) {
    const r = ed.recien;
    if (!r || r.en === a) return;
    const els = r.ids.map((id) => ed.doc.els.find((e) => e.id === id)).filter(Boolean);
    const antes = ed.doc.capas.find((c) => c.id === r.antes);
    if (!antes || !els.length) { ed.recien = null; return panelEditar(); }
    if (a === "antes") {
      for (const e of els) { e.capa = antes.id; if (e.kind === "texto" && e.laser === "cortar") e.laser = "grabar"; }
      if (!ed.doc.els.some((e) => e.capa === r.nueva)) ed.doc.capas = ed.doc.capas.filter((c) => c.id !== r.nueva);
      ed.capaActiva = antes.id;
    } else {
      let c = ed.doc.capas.find((x) => x.id === r.nueva);
      if (!c) { c = M.nuevaCapa(ed.doc, antes.material, ed.doc.capas.indexOf(antes) + 1); c.nombre = r.nombre; if (antes.grupo) c.grupo = antes.grupo; r.nueva = c.id; }
      for (const e of els) { e.capa = c.id; if (e.kind === "texto" && e.laser === "grabar") e.laser = "cortar"; }
      ed.capaActiva = c.id;
    }
    r.en = a;
    ed.changed({ panels: true, commit: true });
  }

  function panelAgregar(tab = "plantillas") {
    $$("#agregar .rail button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
    const box = $("#agregar .contenido");
    if (tab === "plantillas") {
      panelPlantillas(box);
    } else if (tab === "formas") {
      box.innerHTML = `<div class="grilla">${Object.entries(SHAPES.FORMAS).map(([k, f]) => `<button class="item" data-k="${k}">${thumb(f.gen(f.d[0], f.d[1], Object.fromEntries((f.params || []).map((q) => [q.k, q.d]))))}<span>${f.nombre}</span></button>`).join("")}</div>`;
      $$(".item", box).forEach((b) => b.addEventListener("click", () => {
        const f = b.dataset.k;
        agregarRecurso([M.nuevaForma(f, { capa: ed.capaActiva, laser: "cortar" })], SHAPES.FORMAS[f].nombre);
      }));
    } else if (tab === "texto") {
      box.innerHTML = `<div class="lista">${T.names().map((n) => {
        const t = T.text("Texto", { font: n, capH: 10 });
        return `<button class="item fila" data-f="${esc(n)}">${thumb(t.polys, "txt")}<span>${esc(n)}</span></button>`;
      }).join("")}</div>`;
      $$(".item", box).forEach((b) => b.addEventListener("click", () => agregarRecurso([M.nuevoTexto("Texto", { capa: ed.capaActiva, p: { fuente: b.dataset.f, alto: 8 } })], "Texto")));
    } else if (tab === "imagen") {
      box.innerHTML = `<button class="subir grande" id="i-foto"><b>Diseño completo desde una imagen</b><span>Capas, materiales, textos y base, armados desde la foto o el render de un trofeo.</span></button>
        <label class="subir"><input type="file" accept="image/*,.svg,.dxf" hidden><b>Subir imagen o vector</b><span>PNG o JPG se pasan a vector acá. SVG o DXF (de Corel) entran tal cual.</span></label>`;
      $("#i-foto", box).addEventListener("click", () => ventanaFoto());
      $("input", box).addEventListener("change", async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        if (VEC.esVector(f.name)) {
          let r = null;
          try { r = VEC.leer(f.name, await f.text()); } catch { r = null; }
          const hay = r && Object.values(r.grupos).some((g) => g.length);
          if (hay) { e.target.value = ""; return agregarVector(f.name, r); }
          if (/\.dxf$/i.test(f.name)) { toast("No encontré formas cerradas en ese DXF"); e.target.value = ""; return; }
          // SVG sin trazos (por ejemplo, una foto adentro): se vectoriza como imagen
        }
        const src = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });
        e.target.value = "";
        const el = { id: M.uid(), kind: "imagen", x: 0, y: 0, w: 60, h: 60, rot: 0, capa: ed.capaActiva, laser: "grabar", contorno: 0, p: { umbral: 140, invertir: false, nombre: f.name } };
        const ok = await ventanaRecorte(el, src, { nueva: true, nombreCapa: f.name.replace(/\.[^.]+$/, "") });
        if (!ok) return;
        imgSrc.set(el.id, src);
        await vectorizar(el);
        agregar([el]);
      });
    } else if (tab === "mias") {
      const favs = leerFavs();
      box.innerHTML = favs.length
        ? `<div class="grilla">${favs.map((f, i) => `<div class="item fav"><button class="usar" data-i="${i}">${thumb(f.thumb)}<span>${esc(f.nombre)}</span></button><button class="quitar" data-i="${i}" title="Quitar">×</button></div>`).join("")}</div>`
        : `<p class="vacio">Seleccioná algo del diseño y tocá <b>Guardar en mis formas</b>.</p>`;
      $$(".usar", box).forEach((b) => b.addEventListener("click", () => insertarFav(favs[+b.dataset.i])));
      $$(".quitar", box).forEach((b) => b.addEventListener("click", () => { favs.splice(+b.dataset.i, 1); localStorage.setItem(KEY_FAV, JSON.stringify(favs)); panelAgregar("mias"); }));
    }
  }

  // ---------- Plantillas (de fábrica + propias, agrupadas por tipo) ----------
  let abiertoTpl = "Trofeos";
  const thumbs = new Map();
  const leerTpl = () => { try { return JSON.parse(localStorage.getItem(KEY_TPL) || "[]"); } catch { return []; } };
  const guardarTpl = (l) => localStorage.setItem(KEY_TPL, JSON.stringify(l));
  const todasTpl = () => [
    ...PLANTILLAS.map((p, i) => ({ key: "b" + i, tipo: p.tipo, nombre: p.nombre, crear: () => ({ ...p.crear(), tipo: p.tipo }) })),
    ...(KIT.listo() ? KITS.trofeos1.map((_, i) => ({ key: "k" + i, tipo: KIT.tipo, nombre: `Modelo ${String(i + 1).padStart(2, "0")}`, crear: () => ({ ...KIT.doc(i), tipo: KIT.tipo }) })) : []),
    ...leerTpl().map((t) => ({ key: "u" + t.id, id: t.id, propia: true, tipo: t.tipo, nombre: t.nombre, crear: () => ({ ...JSON.parse(JSON.stringify(t.doc)), tipo: t.tipo }) })),
  ];
  const tiposTpl = () => [...new Set([...TIPOS, ...leerTpl().map((x) => x.tipo)])];
  const thumbTpl = (t) => {
    if (!thumbs.has(t.key)) { try { thumbs.set(t.key, docThumb(t.crear())); } catch (e) { thumbs.set(t.key, ""); } }
    return thumbs.get(t.key);
  };
  const olvidarThumb = (id) => thumbs.delete("u" + id);

  const firma = (d) => JSON.stringify([d.capas.map((c) => c.material), d.els.map(({ id, grupo, capa, ...r }) => r)]);

  const chevron = `<svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>`;
  // Íconos de línea por tipo de plantilla
  const ICONOS_TIPO = {
    trofe: '<path d="M8 21h8M12 16v5M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3"/>',
    medall: '<circle cx="12" cy="15" r="5"/><path d="M9 10.8 6 3h4l2 5 2-5h4l-3 7.8"/><path d="M12 13l.8 1.4 1.5.2-1.1 1 .3 1.5-1.5-.7-1.5.7.3-1.5-1.1-1 1.5-.2z"/>',
    llaver: '<circle cx="6" cy="6" r="3"/><path d="M8.2 8.2 10.5 10.5"/><path d="M10 10h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2z"/><circle cx="13" cy="13" r="1"/>',
    placa: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h10M9 14h6"/>',
  };
  const iconoTipo = (tipo) => {
    const k = Object.keys(ICONOS_TIPO).find((x) => tipo.toLowerCase().startsWith(x));
    return `<svg class="ico-tipo" viewBox="0 0 24 24">${k ? ICONOS_TIPO[k] : '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'}</svg>`;
  };
  function panelPlantillas(box) {
    const lista = todasTpl();
    const tipos = tiposTpl();
    if (abiertoTpl && !tipos.includes(abiertoTpl)) abiertoTpl = null;
    const card = (t) => `<div class="item fav"><button class="usar" data-k="${t.key}">${thumbs.has(t.key) ? thumbs.get(t.key) : `<i class="thumb-vacia"></i>`}<span>${esc(t.nombre)}</span></button>${t.propia ? `<button class="quitar" data-id="${t.id}" title="Borrar plantilla">×</button>` : ""}</div>`;
    const faltaKit = !KIT.listo();
    box.innerHTML = `<div class="acordeon">${tipos.map((tipo) => {
        const ts = lista.filter((t) => t.tipo === tipo);
        const conKit = tipo === KIT.tipo && faltaKit;
        if (!ts.length && !conKit) return "";
        const ab = tipo === abiertoTpl;
        if (ab && conKit) KIT.cargar().then(() => { const on = $("#agregar .rail button.on"); if (abiertoTpl === tipo && on && on.dataset.tab === "plantillas") panelAgregar("plantillas"); }, () => toast("No se pudo cargar el kit"));
        return `<section class="cat${ab ? " abierta" : ""}">
          <button class="cat-fila" data-t="${esc(tipo)}" aria-expanded="${ab}">${iconoTipo(tipo)}<b>${esc(tipo)}</b><small>${ts.length + (conKit ? KIT.total : 0)}</small>${chevron}</button>
          ${ab ? `<div class="cat-cuerpo"><div class="grilla">${ts.map(card).join("")}</div>${conKit ? `<p class="cargando">Cargando ${KIT.total} trofeos más…</p>` : ""}</div>` : ""}
        </section>`;
      }).join("")}</div>`;
    $$(".cat-fila", box).forEach((b) => b.addEventListener("click", () => { abiertoTpl = abiertoTpl === b.dataset.t ? null : b.dataset.t; panelPlantillas(box); }));
    $$(".usar", box).forEach((b) => b.addEventListener("click", () => {
      const t = lista.find((x) => x.key === b.dataset.k);
      ed.sel = [];
      cargar(t.crear(), { ajustar: true });
      if (matchMedia("(max-width: 900px)").matches) openSheet(null);
    }));
    $$(".quitar", box).forEach((b) => b.addEventListener("click", () => {
      const l = leerTpl(), t = l.find((x) => x.id === b.dataset.id);
      if (!t) return;
      guardarTpl(l.filter((x) => x.id !== t.id));
      olvidarThumb(t.id);
      panelPlantillas(box);
      toast(`Borraste «${t.nombre}»`, "Deshacer", () => { guardarTpl(l); panelPlantillas(box); });
    }));
    // miniaturas de a una, sin trabar la pantalla
    const faltan = $$(".usar", box).filter((b) => !thumbs.has(b.dataset.k));
    const paso = () => {
      const b = faltan.shift();
      if (!b || !b.isConnected) return;
      const t = lista.find((x) => x.key === b.dataset.k);
      thumbTpl(t);
      const v = $(".thumb-vacia", b);
      if (v) v.outerHTML = thumbs.get(t.key) || "";
      setTimeout(paso, 0);
    };
    setTimeout(paso, 30);
  }

  function exportarPlantillas(tipo = "") {
    const sel = todasTpl().filter((t) => (!tipo || t.tipo === tipo) && (t.propia || !t.key.startsWith("k")));
    const data = { formato: "laser-plantillas", v: 1, plantillas: sel.map((t) => { const { plancha, ...d } = t.crear(); return { tipo: t.tipo, nombre: t.nombre, doc: d }; }) };
    E.download(`plantillas-${slug(tipo || "todas")}.json`, JSON.stringify(data), "application/json");
  }
  async function importarPlantillas(files) {
    const l = leerTpl();
    let n = 0, ultimoTipo = null, malos = 0;
    for (const f of files) {
      try {
        const data = JSON.parse(await f.text());
        const items = data && data.formato === "laser-plantillas" ? data.plantillas
          : data && Array.isArray(data.els) && Array.isArray(data.capas) ? [{ tipo: data.tipo || "Mis plantillas", nombre: data.nombre || f.name.replace(/\.(laser\.)?json$/i, ""), doc: data }]
          : null;
        if (!items) { malos++; continue; }
        for (const it of items) {
          if (!it || !it.doc || !Array.isArray(it.doc.els) || !Array.isArray(it.doc.capas)) continue;
          const tipo = String(it.tipo || "Mis plantillas").slice(0, 40);
          let nombre = String(it.nombre || "Plantilla").slice(0, 60);
          // las de fábrica que vienen sin cambios no se duplican
          const fab = PLANTILLAS.find((x) => x.tipo === tipo && x.nombre === nombre);
          if (fab) { if (firma(fab.crear()) === firma(it.doc)) continue; nombre += " (importada)"; }
          const ya = l.find((x) => x.tipo === tipo && x.nombre === nombre);
          if (ya) { ya.doc = it.doc; olvidarThumb(ya.id); } else l.push({ id: M.uid("t"), tipo, nombre, doc: it.doc });
          n++; ultimoTipo = tipo;
        }
      } catch (err) { malos++; }
    }
    guardarTpl(l);
    if (ultimoTipo) abiertoTpl = ultimoTipo;
    panelAgregar("plantillas");
    if (!n && !malos) { toast("Esas plantillas ya están"); return; }
    toast(n ? `Se importaron ${n} plantilla${n === 1 ? "" : "s"}${malos ? ` · ${malos} archivo${malos === 1 ? "" : "s"} sin plantillas` : ""}` : "Ese archivo no tiene plantillas");
  }
  // Guardar el diseño actual como plantilla (nombre y tipo)
  function guardarComoPlantilla() {
    const tipos = tiposTpl();
    const v = ventana(`<h3>Guardar como plantilla</h3>
      <label class="campo"><span>Nombre</span><input id="t-nombre" value="${esc(ed.doc.nombre || "Mi plantilla")}"></label>
      <label class="campo"><span>Tipo</span><select id="t-tipo">${tipos.map((t) => `<option ${t === (ed.doc.tipo || abiertoTpl) ? "selected" : ""}>${esc(t)}</option>`).join("")}<option value="__nuevo">+ Tipo nuevo…</option></select></label>
      <label class="campo" id="t-nuevo-wrap" hidden><span>Tipo nuevo</span><input id="t-nuevo"></label>
      <div class="fila-btn"><span></span><button class="btn-linea" data-r="no">Cancelar</button><button class="btn-ok" data-r="si">Guardar</button></div>`, "chica");
    const selT = $("#t-tipo", v.m);
    selT.addEventListener("change", () => { $("#t-nuevo-wrap", v.m).hidden = selT.value !== "__nuevo"; if (selT.value === "__nuevo") $("#t-nuevo", v.m).focus(); });
    $("#t-nombre", v.m).select();
    v.listo.then((ok) => {
      if (!ok) return;
      const nombre = $("#t-nombre", v.m).value.trim() || "Mi plantilla";
      const tipo = selT.value === "__nuevo" ? ($("#t-nuevo", v.m).value.trim() || "Mis plantillas") : selT.value;
      const l = leerTpl();
      const docCopia = JSON.parse(JSON.stringify({ ...ed.doc, nombre, tipo }));
      const ya = l.find((x) => x.tipo === tipo && x.nombre.toLowerCase() === nombre.toLowerCase());
      if (ya) { ya.doc = docCopia; olvidarThumb(ya.id); } else l.push({ id: M.uid("t"), tipo, nombre, doc: docCopia });
      guardarTpl(l);
      ed.doc.tipo = tipo; commitSoon();
      abiertoTpl = tipo;
      panelAgregar("plantillas");
      toast(ya ? "Plantilla actualizada" : `Guardada en ${tipo}`);
    });
  }
  // Ventana genérica: devuelve { m, listo, cerrar } (listo = promesa con true/false según el botón)
  function ventana(html, cls = "") {
    const m = document.createElement("div");
    m.className = "modal";
    m.innerHTML = `<div class="ventana ${cls}" role="dialog">${html}</div>`;
    document.body.appendChild(m);
    let fin;
    const listo = new Promise((r) => (fin = r));
    let downFuera = false;
    const cerrar = (ok) => { document.removeEventListener("keydown", tecla); m.remove(); fin(ok); };
    const tecla = (e) => { if (e.key === "Escape") cerrar(false); else if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type !== "file") cerrar(true); };
    document.addEventListener("keydown", tecla);
    m.addEventListener("pointerdown", (e) => { downFuera = e.target === m; });
    m.addEventListener("click", (e) => {
      if (e.target === m) { if (downFuera) cerrar(false); return; }
      const b = e.target.closest("[data-r]");
      if (b) cerrar(b.dataset.r === "si");
    });
    return { m, listo, cerrar };
  }

  // ---------- Proyecto ----------
  const IC = {
    nuevo: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11v6M9 14h6"/>',
    foto: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 9"/>',
    abrir: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    guardar: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    plantilla: '<rect x="3" y="3" width="8" height="10" rx="1.5"/><rect x="13" y="3" width="8" height="6" rx="1.5"/><rect x="13" y="11" width="8" height="10" rx="1.5"/><rect x="3" y="15" width="8" height="6" rx="1.5"/>',
    importar: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
    blanco: '<rect x="4" y="4" width="16" height="16" rx="2"/>',
  };
  const svgI = (k) => `<svg viewBox="0 0 24 24">${IC[k]}</svg>`;
  function menuProyecto() {
    const m = $("#menu-proy");
    if (!m.hidden) return cerrarProy();
    m.innerHTML = `<input class="nom-p" value="${esc(ed.doc.nombre)}" aria-label="Nombre del diseño"><button class="opt" data-p="nuevo">${svgI("nuevo")}Nuevo…</button>
      <button class="opt" data-p="foto">${svgI("foto")}Diseño desde una imagen…</button>
      <label class="opt">${svgI("abrir")}Abrir…<input type="file" accept=".json,application/json" hidden data-p="abrir"></label>
      <button class="opt" data-p="guardar">${svgI("guardar")}Guardar en la compu</button>
      <hr><button class="opt" data-p="plantilla">${svgI("plantilla")}Guardar como plantilla…</button>
      <label class="opt">${svgI("importar")}Importar plantillas…<input type="file" accept=".json,application/json" multiple hidden data-p="importar"></label>
      <button class="opt" data-p="exportar">${svgI("guardar")}Exportar mis plantillas</button>
      <hr><div class="mesa-f">Mesa <input id="pm-w" type="number" step="10" value="${ed.doc.mesa.w}" aria-label="Ancho de la mesa"> × <input id="pm-h" type="number" step="10" value="${ed.doc.mesa.h}" aria-label="Alto de la mesa"> mm</div>`;
    m.hidden = false;
    $("#b-proy").classList.add("on");
    const acc = {
      nuevo: () => ventanaNuevo(), foto: () => ventanaFoto(), plantilla: guardarComoPlantilla, exportar: () => exportarPlantillas(),
      guardar: () => E.download(`${slug(ed.doc.nombre)}.laser.json`, JSON.stringify(ed.doc), "application/json"),
    };
    $(".nom-p", m).addEventListener("change", (e) => { const n = $("#nombre"); n.value = e.target.value; n.dispatchEvent(new Event("change")); });
    $$("button[data-p]", m).forEach((b) => b.addEventListener("click", () => { cerrarProy(); acc[b.dataset.p](); }));
    $("[data-p=abrir]", m).addEventListener("change", async (e) => {
      const f = e.target.files[0]; cerrarProy(); if (!f) return;
      try { const doc = JSON.parse(await f.text()); if (!doc.capas || !doc.els) throw 0; ed.sel = []; cargar(doc, { ajustar: true }); }
      catch { toast("Ese archivo no es un diseño válido"); }
    });
    $("[data-p=importar]", m).addEventListener("change", (e) => { cerrarProy(); importarPlantillas([...e.target.files]); });
    const mesa = (k) => (e) => { const v = +e.target.value; if (v >= 50) { ed.doc.mesa[k] = v; ed.changed({ panels: true }); commitSoon(); } };
    $("#pm-w", m).addEventListener("input", mesa("w"));
    $("#pm-h", m).addEventListener("input", mesa("h"));
  }
  const cerrarProy = () => { $("#menu-proy").hidden = true; $("#b-proy").classList.remove("on"); };

  function ventanaNuevo() {
    const v = ventana(`<h3>Nuevo</h3>
      <div class="nuevo-ops">
        <button class="destacado" data-n="foto">${svgI("foto")}<b>Desde una imagen</b><span>Subís la foto o el render de un trofeo y queda armado por capas, con textos y base.</span></button>
        <button data-n="blanco">${svgI("blanco")}<b>En blanco</b></button>
        <button data-n="plantilla">${svgI("plantilla")}<b>Desde una plantilla</b></button>
      </div>
      <div class="nuevo-mesa"><label class="campo ancho"><span>Nombre</span><input id="nv-nom" value="Sin título"></label>
        <label class="campo"><span>Mesa (mm)</span><input id="nv-w" type="number" step="10" value="${ed.doc.mesa.w}"></label>
        <label class="campo"><span>&nbsp;</span><input id="nv-h" type="number" step="10" value="${ed.doc.mesa.h}" aria-label="Alto de la mesa"></label></div>`, "nuevo-v");
    $$("[data-n]", v.m).forEach((b) => b.addEventListener("click", () => {
      const nombre = $("#nv-nom", v.m).value.trim() || "Sin título", mesa = { w: +$("#nv-w", v.m).value || 600, h: +$("#nv-h", v.m).value || 400 };
      v.cerrar(true);
      if (b.dataset.n === "blanco") { ed.sel = []; cargar({ ...M.nuevoDoc(), nombre, mesa }, { ajustar: true }); }
      else if (b.dataset.n === "foto") ventanaFoto(null, { nombre, mesa });
      else { panelAgregar("plantillas"); if (matchMedia("(max-width: 900px)").matches) openSheet("agregar"); }
    }));
  }

  // Imagen → diseño por capas (todo en el navegador, con vista previa en vivo)
  const PROMPT_IA = `Redibujá este trofeo como una ilustración plana para corte láser, vista de frente:
- Fondo blanco liso, sin sombras, sin piso, sin objetos alrededor.
- Cada pieza de un solo color plano: nada de degradés, brillos, reflejos ni texturas.
- Máximo 5 colores bien distintos entre sí (uno por material, por ejemplo madera, negro, dorado, blanco y rojo).
- Las piezas son capas apiladas: las de arriba tapan a las de abajo y cada una tiene un borde nítido.
- Los textos en letra de imprenta gruesa, en un color que contraste con la pieza donde están.
- Sin base ni pie, sin perspectiva.
Mantené la forma, los colores y el diseño del trofeo original.`;
  function ventanaFoto(srcInicial = null, { nombre = "", mesa = null } = {}) {
    let src = srcInicial, A = null, doc = null, archivo = nombre;
    const v = ventana(`<h3>Diseño desde una imagen</h3>
      <div class="foto-cuerpo">
        <div class="foto-orig"><label class="subir"><input type="file" accept="image/*" hidden><b>Subir imagen del trofeo</b><span>También podés pegarla (⌘V) o arrastrarla acá.</span></label></div>
        <div class="foto-res"></div>
        <div class="foto-lado">
          <label class="campo"><span>Colores</span><select id="f-col"><option value="0">Automático</option>${[2, 3, 4, 5, 6].map((n) => `<option>${n}</option>`).join("")}</select></label>
          <label class="campo"><span>Alto (mm)</span><input id="f-alto" type="number" step="5" min="30" value="200"></label>
          <label class="campo check"><input id="f-base" type="checkbox" checked><span>Base con encastre</span></label>
          <label class="campo check"><input id="f-txt" type="checkbox" checked><span>Textos editables</span></label>
          <div class="capas-mini"></div>
          <details class="prompt-ia"><summary>¿Tiene sombras o fondo? Pasala en limpio con IA</summary><textarea readonly>${esc(PROMPT_IA)}</textarea><div class="fila-btn"><span></span><button class="btn-linea" id="f-copiar">Copiar prompt</button></div></details>
        </div>
      </div>
      <div class="fila-btn"><label class="btn-linea" id="f-otra" hidden>Otra imagen<input type="file" accept="image/*" hidden></label><span></span><button class="btn-linea" data-r="no">Cancelar</button><button class="btn-ok" data-r="si" id="f-ok" disabled>Crear diseño</button></div>`, "foto-v");
    const orig = $(".foto-orig", v.m), res = $(".foto-res", v.m), mini = $(".capas-mini", v.m);
    let t = 0;
    const calcular = () => {
      clearTimeout(t);
      if (!A) return;
      res.innerHTML = `<p class="cargando">Armando capas…</p>`;
      t = setTimeout(() => {
        try {
          doc = FOTO.diseno(A, { colores: +$("#f-col", v.m).value, alto: +$("#f-alto", v.m).value || 200, base: $("#f-base", v.m).checked, texto: $("#f-txt", v.m).checked, nombre: archivo || "Diseño desde imagen" });
        } catch (err) { console.error(err); doc = null; }
        if (!doc) { res.innerHTML = `<p>No encontré el trofeo: probá con fondo liso o recortala.</p>`; $("#f-ok", v.m).disabled = true; mini.innerHTML = ""; return; }
        res.innerHTML = docThumb(doc);
        mini.innerHTML = [...doc.capas].reverse().map((c) => `<span><i class="sw" style="background:${fondoMat(c.material)}"></i>${esc(c.nombre)}</span>`).join("") + (doc.info.textos ? `<span>${doc.info.textos} texto${doc.info.textos > 1 ? "s" : ""} editable${doc.info.textos > 1 ? "s" : ""}</span>` : "");
        $("#f-ok", v.m).disabled = false;
      }, 60);
    };
    const usar = async (s, nom) => {
      src = s;
      if (nom && !nombre) archivo = nom.replace(/\.[^.]+$/, "");
      orig.innerHTML = `<img src="${s}" alt="">`;
      $("#f-otra", v.m).hidden = false;
      res.innerHTML = `<p class="cargando">Leyendo la imagen…</p>`;
      A = await FOTO.analizar(s);
      calcular();
    };
    const leer = (f) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
    $$("input[type=file]", v.m).forEach((inp) => inp.addEventListener("change", async (e) => { const f = e.target.files[0]; if (f) usar(await leer(f), f.name); e.target.value = ""; }));
    v.m.addEventListener("dragover", (e) => e.preventDefault());
    v.m.addEventListener("drop", async (e) => { e.preventDefault(); const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/")); if (f) usar(await leer(f), f.name); });
    const pegar = async (e) => { const f = [...(e.clipboardData || {}).files || []].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); usar(await leer(f), "Imagen pegada"); } };
    document.addEventListener("paste", pegar);
    ["#f-col", "#f-base", "#f-txt"].forEach((q) => $(q, v.m).addEventListener("change", calcular));
    $("#f-alto", v.m).addEventListener("input", calcular);
    $("#f-copiar", v.m).addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(PROMPT_IA); } catch { const ta = $(".prompt-ia textarea", v.m); ta.select(); document.execCommand("copy"); }
      toast("Prompt copiado: pegalo en ChatGPT o Gemini junto con la imagen");
    });
    if (src) usar(src);
    v.listo.then((ok) => {
      document.removeEventListener("paste", pegar);
      if (!ok || !doc) return;
      const d = JSON.parse(JSON.stringify(doc));
      delete d.info;
      if (mesa) d.mesa = mesa;
      else d.mesa = { ...ed.doc.mesa };
      ed.sel = [];
      cargar(d, { ajustar: true });
      toast(`Listo: ${d.capas.length} capas. Tocá cada pieza para cambiar el material o el texto.`);
    });
  }

  // ---------- Vectores (SVG / DXF) ----------
  // Entran con su tamaño real y un elemento por tipo de láser (agrupados para moverlos juntos).
  const COLOR_LASER = { cortar: ["none", "#e00"], grabar: ["#22201d", "none"], marcar: ["none", "#0040ff"] };
  async function agregarVector(nombre, r) {
    const orden = ["grabar", "marcar", "cortar"].filter((k) => r.grupos[k].length);
    const todo = orden.flatMap((k) => r.grupos[k]);
    const B = G.bbox(todo);
    const n = (k) => r.grupos[k].length;
    const resumen = orden.map((k) => `${{ cortar: "Corte", grabar: "Grabado", marcar: "Marcado" }[k]}: ${n(k)} forma${n(k) > 1 ? "s" : ""}`);
    const pad = Math.max(B.w, B.h) * 0.05;
    const vista = `<svg class="thumb" viewBox="${B.x - pad} ${B.y - pad} ${B.w + 2 * pad} ${B.h + 2 * pad}">${orden.map((k) => `<path d="${G.toPathD(r.grupos[k])}" fill="${COLOR_LASER[k][0]}" fill-rule="evenodd" stroke="${COLOR_LASER[k][1]}" stroke-width="${Math.max(B.w, B.h) / 250}"/>`).join("")}</svg>`;
    const capa = await ventanaCapa({ titulo: nombre, vista, dato: [`${B.w.toFixed(1)} × ${B.h.toFixed(1)} mm`, ...resumen.map((t, i) => [orden[i], t]), ...(r.abiertas ? [`${r.abiertas} línea${r.abiertas > 1 ? "s" : ""} abierta${r.abiertas > 1 ? "s" : ""} sin usar (no forman pieza)`] : [])], nombreCapa: nombre.replace(/\.[^.]+$/, "") });
    if (!capa) return;
    const grupo = orden.length > 1 ? M.uid("g") : undefined;
    const els = orden.map((k) => {
      const ps = r.grupos[k], b = G.bbox(ps);
      const polys = G.map(ps, ([x, y]) => [+((x - b.x) / (b.w || 1)).toFixed(5), +((y - b.y) / (b.h || 1)).toFixed(5)]);
      return { id: M.uid(), kind: "imagen", x: b.x + b.w / 2 - (B.x + B.w / 2), y: b.y + b.h / 2 - (B.y + B.h / 2), w: Math.max(0.1, b.w), h: Math.max(0.1, b.h), rot: 0, capa, laser: k, contorno: 0, grupo, p: { nombre, vector: true }, img: { id: M.uid("i"), polys, ar: b.w / (b.h || 1) } };
    });
    agregar(els);
  }

  // Ventana chica para elegir la capa (o crear una con nombre). Devuelve el id de la capa o null.
  function ventanaCapa({ titulo, vista, dato, nombreCapa }) {
    return new Promise((resolve) => {
      const capas = [...ed.doc.capas].reverse();
      const m = document.createElement("div");
      m.className = "modal";
      m.innerHTML = `<div class="ventana vector-v" role="dialog" aria-label="Agregar vector">
        <h3>${esc(titulo)}</h3>
        <div class="vector-cuerpo"><div class="recorte-vista">${vista}</div>
          <div class="recorte-lado"><ul class="v-dato">${dato.map((d) => Array.isArray(d) ? `<li><i class="ley-${d[0]}"></i>${esc(d[1])}</li>` : `<li>${esc(d)}</li>`).join("")}</ul>
            <label class="campo"><span>Capa</span><select id="v-capa"><option value="__nueva">Capa nueva</option>${capas.map((c) => `<option value="${c.id}">${esc(c.nombre)} · ${esc(R.MATERIALS[c.material].label)}</option>`).join("")}</select></label>
            <label class="campo" id="v-nom-campo"><span>Nombre de la capa</span><input id="v-nom" value="${esc(nombreCapa)}"></label></div></div>
        <div class="fila-btn"><span></span><button class="btn-linea" data-r="no">Cancelar</button><button class="btn-ok" data-r="si">Agregar</button></div></div>`;
      document.body.appendChild(m);
      const sel = $("#v-capa", m);
      sel.addEventListener("change", () => { $("#v-nom-campo", m).hidden = sel.value !== "__nueva"; });
      let downFuera = false;
      const cerrar = (ok) => {
        document.removeEventListener("keydown", tecla);
        let id = null;
        if (ok) {
          if (sel.value === "__nueva") {
            const i = ed.doc.capas.findIndex((c) => c.id === ed.capaActiva);
            const c = M.nuevaCapa(ed.doc, "madera", i + 1);
            c.nombre = $("#v-nom", m).value.trim() || c.nombre;
            id = c.id;
          } else id = sel.value;
          ed.capaActiva = id;
        }
        m.remove();
        resolve(id);
      };
      const tecla = (e) => { if (e.key === "Escape") cerrar(false); else if (e.key === "Enter" && e.target.tagName !== "SELECT") cerrar(true); };
      document.addEventListener("keydown", tecla);
      m.addEventListener("pointerdown", (e) => { downFuera = e.target === m; });
      m.addEventListener("click", (e) => {
        if (e.target === m) { if (downFuera) cerrar(false); return; }
        const b = e.target.closest("[data-r]");
        if (b) cerrar(b.dataset.r === "si");
      });
    });
  }

  // ---------- Recortar imagen (antes de vectorizar) ----------
  // Marca la parte de la imagen que se pasa a vector, con vista previa del resultado.
  // Al agregar una imagen nueva también se elige la capa (o se crea una con nombre).
  function ventanaRecorte(el, src, { nueva = false, nombreCapa = "" } = {}) {
    return new Promise((resolve) => {
      let rc = { ...(el.p.recorte || { x: 0, y: 0, w: 1, h: 1 }) };
      let umbral = el.p.umbral, inv = el.p.invertir;
      const capas = [...ed.doc.capas].reverse();
      const m = document.createElement("div");
      m.className = "modal";
      m.innerHTML = `<div class="ventana recorte-v" role="dialog" aria-label="Recortar imagen">
        <h3>Recortar imagen</h3>
        <div class="recorte-cuerpo">
          <div class="recorte-zona"><div class="recorte-img"><img src="${src}" alt="" draggable="false">
            <div class="recorte-sombra"><div></div></div><div class="recorte-caja"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div></div>
          <div class="recorte-lado">
            <div class="recorte-vista"></div>
            <label class="campo"><span>Blanco y negro</span><input id="r-umbral" type="range" min="20" max="235" value="${umbral}"></label>
            <label class="campo check"><input id="r-inv" type="checkbox" ${inv ? "checked" : ""}><span>Invertir</span></label>
            ${nueva ? `<label class="campo"><span>Capa</span><select id="r-capa"><option value="__nueva">Capa nueva</option>${capas.map((c) => `<option value="${c.id}">${esc(c.nombre)} · ${esc(R.MATERIALS[c.material].label)}</option>`).join("")}</select></label>
            <label class="campo" id="r-nom-campo"><span>Nombre de la capa</span><input id="r-nom" value="${esc(nombreCapa || "Logo")}"></label>` : ""}
          </div>
        </div>
        <div class="fila-btn"><button class="btn-linea" data-r="todo">Toda la imagen</button><span></span><button class="btn-linea" data-r="no">Cancelar</button><button class="btn-ok" data-r="si">${nueva ? "Agregar" : "Listo"}</button></div>
      </div>`;
      document.body.appendChild(m);
      const zona = $(".recorte-img", m), caja = $(".recorte-caja", m), vista = $(".recorte-vista", m);
      const sombra = $(".recorte-sombra div", m);
      const pintar = () => [caja, sombra].forEach((n) => Object.assign(n.style, { left: rc.x * 100 + "%", top: rc.y * 100 + "%", width: rc.w * 100 + "%", height: rc.h * 100 + "%" }));
      let tPrev = 0;
      const previa = () => {
        clearTimeout(tPrev);
        tPrev = setTimeout(async () => {
          const r = await TR.trace(src, { threshold: umbral, invert: inv, crop: { ...rc } });
          vista.innerHTML = r.polys.length ? thumb(r.polys) : `<p>No queda nada para grabar: mové la barrita o invertí.</p>`;
        }, 120);
      };
      pintar(); previa();
      // arrastrar: esquina = cambia el tamaño, caja = mover, afuera = marcar de nuevo
      const pos = (e) => { const b = zona.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), Math.min(1, Math.max(0, (e.clientY - b.top) / b.height))]; };
      let drag = null;
      zona.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        zona.setPointerCapture(e.pointerId);
        const [x, y] = pos(e), h = e.target.dataset.h;
        if (h) drag = { tipo: "esq", fx: h.includes("w") ? rc.x + rc.w : rc.x, fy: h.includes("n") ? rc.y + rc.h : rc.y };
        else if (e.target === caja && (rc.w < 0.98 || rc.h < 0.98)) drag = { tipo: "mover", dx: x - rc.x, dy: y - rc.y };
        else drag = { tipo: "esq", fx: x, fy: y };
      });
      zona.addEventListener("pointermove", (e) => {
        if (!drag) return;
        if (!e.buttons && e.pointerType === "mouse") { drag = null; previa(); return; }
        const [x, y] = pos(e);
        if (drag.tipo === "mover") {
          rc.x = Math.min(1 - rc.w, Math.max(0, x - drag.dx)); rc.y = Math.min(1 - rc.h, Math.max(0, y - drag.dy));
        } else {
          rc = { x: Math.min(x, drag.fx), y: Math.min(y, drag.fy), w: Math.max(0.02, Math.abs(x - drag.fx)), h: Math.max(0.02, Math.abs(y - drag.fy)) };
          rc.w = Math.min(rc.w, 1 - rc.x); rc.h = Math.min(rc.h, 1 - rc.y);
        }
        pintar(); previa();
      });
      const soltar = () => { if (drag) { drag = null; previa(); } };
      zona.addEventListener("pointerup", soltar);
      zona.addEventListener("pointercancel", soltar);
      $("#r-umbral", m).addEventListener("input", (e) => { umbral = +e.target.value; previa(); });
      $("#r-inv", m).addEventListener("change", (e) => { inv = e.target.checked; previa(); });
      const capaSel = $("#r-capa", m);
      if (capaSel) capaSel.addEventListener("change", () => { $("#r-nom-campo", m).hidden = capaSel.value !== "__nueva"; });
      const cerrar = (ok) => {
        document.removeEventListener("keydown", tecla);
        m.remove();
        if (ok) {
          const entero = rc.x < 0.001 && rc.y < 0.001 && rc.w > 0.999 && rc.h > 0.999;
          el.p.recorte = entero ? undefined : { x: +rc.x.toFixed(4), y: +rc.y.toFixed(4), w: +rc.w.toFixed(4), h: +rc.h.toFixed(4) };
          el.p.umbral = umbral; el.p.invertir = inv;
          if (capaSel) {
            if (capaSel.value === "__nueva") {
              const i = ed.doc.capas.findIndex((c) => c.id === ed.capaActiva);
              const c = M.nuevaCapa(ed.doc, "madera", i + 1);
              c.nombre = $("#r-nom", m).value.trim() || c.nombre;
              el.capa = c.id;
            } else el.capa = capaSel.value;
            ed.capaActiva = el.capa;
          }
        }
        resolve(ok);
      };
      const tecla = (e) => { if (e.key === "Escape") cerrar(false); else if (e.key === "Enter" && e.target.tagName !== "SELECT") cerrar(true); };
      document.addEventListener("keydown", tecla);
      let downFuera = false;
      m.addEventListener("pointerdown", (e) => { downFuera = e.target === m; });
      m.addEventListener("click", (e) => {
        const b = e.target.closest("[data-r]");
        if (e.target === m) { if (downFuera) cerrar(false); return; }
        if (!b) return;
        if (b.dataset.r === "todo") { rc = { x: 0, y: 0, w: 1, h: 1 }; pintar(); previa(); }
        else cerrar(b.dataset.r === "si");
      });
    });
  }

  async function vectorizar(el) {
    const src = imgSrc.get(el.id);
    if (!src) return;
    const r = await TR.trace(src, { threshold: el.p.umbral, invert: el.p.invertir, crop: el.p.recorte || null });
    if (!r.polys.length) { el.img = { id: M.uid("i"), polys: [], ar: 1 }; return; }
    const b = G.bbox(r.polys);
    const polys = G.map(r.polys, ([x, y]) => [+((x - b.x) / b.w).toFixed(4), +((y - b.y) / b.h).toFixed(4)]);
    const ar = b.w / b.h;
    if (!el.img) { el.w = ar >= 1 ? 60 : 60 * ar; el.h = el.w / ar; }
    else if (Math.abs(el.img.ar - ar) > 0.01) el.h = el.w / ar;
    el.img = { id: M.uid("i"), polys, ar };
  }

  // ---------- Mis formas ----------
  const leerFavs = () => JSON.parse(localStorage.getItem(KEY_FAV) || "[]");
  function guardarFav() {
    const els = ed.selected();
    if (!els.length) return;
    const idxs = els.map((e) => ed.doc.capas.findIndex((c) => c.id === e.capa));
    const base = Math.min(...idxs);
    const b = M.bboxDoc(ed.doc, ed.sel);
    const copia = els.map((e, i) => ({ ...JSON.parse(JSON.stringify(e)), x: e.x - (b.x + b.w / 2), y: e.y - (b.y + b.h / 2), capaRel: idxs[i] - base, material: M.capa(ed.doc, e.capa).material }));
    const nombre = prompt("Nombre para guardarla:", els.length === 1 && els[0].kind === "texto" ? els[0].p.texto.slice(0, 20) : "Mi forma");
    if (nombre === null) return;
    const favs = leerFavs();
    const tp = els.flatMap((e) => [...M.world(e), ...M.contorno(e)]);
    favs.unshift({ nombre: nombre || "Mi forma", els: copia, thumb: G.simplify(tp, 0.3).map((p) => p.map(([x, y]) => [+x.toFixed(1), +y.toFixed(1)])) });
    localStorage.setItem(KEY_FAV, JSON.stringify(favs));
    panelAgregar("mias");
    toast("Guardada en Mis formas");
  }
  function insertarFav(f) {
    const i0 = Math.max(0, ed.doc.capas.findIndex((c) => c.id === ed.capaActiva));
    const els = f.els.map((e) => {
      let c = ed.doc.capas[i0 + e.capaRel];
      if (!c) c = M.nuevaCapa(ed.doc, e.material);
      const n = { ...JSON.parse(JSON.stringify(e)), id: M.uid(), capa: c.id };
      delete n.capaRel; delete n.material;
      return n;
    });
    agregar(els);
    panelCapas();
  }

  // ---------- Propiedades ----------
  const num = (id, label, val, step = 0.5, extra = "") =>
    `<label class="campo"><span>${label}</span><input id="${id}" type="number" inputmode="decimal" step="${step}" value="${+(+val).toFixed(2)}" ${extra}></label>`;
  const sel = (id, label, opts, val) =>
    `<label class="campo"><span>${label}</span><select id="${id}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === val ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;

  // ---------- Panel de edición ----------
  let posAbierta = false;
  const LASER_CORTO = { cortar: "Corte", grabar: "Grabado", marcar: "Línea", calar: "Agujero", nada: "Nada" };
  const CONTORNOS = [["sin", "Sin"], ["texto", "Forma"], ["rect", "Recto"], ["redondeado", "Redondo"], ["capsula", "Cápsula"], ["ovalo", "Óvalo"]];
  const ICONOS = {
    "l-cortar": '<rect x="4" y="5" width="16" height="14" rx="2.5" stroke="#d92d20" stroke-dasharray="3 2"/>',
    "l-grabar": '<rect x="4" y="5" width="16" height="14" rx="2.5" fill="currentColor" stroke="none"/>',
    "l-marcar": '<path d="M3.5 15c3-7 5 3 8.5-2.5S17 15 20.5 9" stroke="#1d4ed8"/>',
    "l-calar": '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5" opacity=".45"/><circle cx="12" cy="12" r="3.6" stroke="#d92d20"/>',
    "l-nada": '<circle cx="12" cy="12" r="7.5"/><path d="M6.8 17.2 17.2 6.8"/>',
    "c-sin": '<path d="M8 17 12 7l4 10M9.6 13.5h4.8"/>',
    "c-texto": '<path d="M9 16.5 12 9l3 7.5M10.2 14h3.6"/><path d="M5 18.5c-2-3 0-6 1.5-7.5S8 5 12 5s5.5 4.5 6.5 6 3.5 4.5 1.5 7.5z" opacity=".55"/>',
    "c-rect": '<rect x="3" y="7" width="18" height="10"/>',
    "c-redondeado": '<rect x="3" y="7" width="18" height="10" rx="3"/>',
    "c-capsula": '<rect x="3" y="7" width="18" height="10" rx="5"/>',
    "c-ovalo": '<ellipse cx="12" cy="12" rx="9.5" ry="6"/>',
    argolla: '<circle cx="6" cy="12" r="3.2"/><circle cx="6" cy="12" r="1" fill="currentColor"/><rect x="8.5" y="7" width="12.5" height="10" rx="2.5"/>',
    agrupar: '<rect x="3.5" y="3.5" width="17" height="17" rx="2" stroke-dasharray="2.5 2"/><rect x="7" y="7" width="5" height="5" rx="1"/><rect x="12" y="12" width="5" height="5" rx="1"/>',
    desagrupar: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    duplicar: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
    borde: '<rect x="7" y="7" width="10" height="10" rx="2"/><rect x="3.5" y="3.5" width="17" height="17" rx="4" opacity=".5"/>',
    fav: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
    borrar: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5"/>',
    unir: '<circle cx="9" cy="12" r="5.5" fill="currentColor" fill-opacity=".25"/><circle cx="15" cy="12" r="5.5" fill="currentColor" fill-opacity=".25"/><path d="M12 7.3a5.5 5.5 0 1 0 0 9.4 5.5 5.5 0 1 0 0-9.4z"/>',
    restar: '<path d="M12 7.3A5.5 5.5 0 1 0 12 16.7a5.5 5.5 0 0 1 0-9.4z" fill="currentColor" fill-opacity=".3"/><circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5" stroke-dasharray="2 2"/>',
    intersectar: '<path d="M12 7.3a5.5 5.5 0 0 1 0 9.4 5.5 5.5 0 0 1 0-9.4z" fill="currentColor" fill-opacity=".45"/><circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/>',
    "al-izq": '<path d="M4 3v18"/><rect x="7" y="6" width="12" height="4" rx="1"/><rect x="7" y="14" width="7" height="4" rx="1"/>',
    "al-ch": '<path d="M12 3v18"/><rect x="5" y="6" width="14" height="4" rx="1"/><rect x="8" y="14" width="8" height="4" rx="1"/>',
    "al-der": '<path d="M20 3v18"/><rect x="5" y="6" width="12" height="4" rx="1"/><rect x="10" y="14" width="7" height="4" rx="1"/>',
    "al-arr": '<path d="M3 4h18"/><rect x="6" y="7" width="4" height="12" rx="1"/><rect x="14" y="7" width="4" height="7" rx="1"/>',
    "al-cv": '<path d="M3 12h18"/><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="8" width="4" height="8" rx="1"/>',
    "al-aba": '<path d="M3 20h18"/><rect x="6" y="5" width="4" height="12" rx="1"/><rect x="14" y="10" width="4" height="7" rx="1"/>',
    "dist-h": '<path d="M4 4v16M20 4v16"/><rect x="9.5" y="8" width="5" height="8" rx="1"/>',
    "dist-v": '<path d="M4 4h16M4 20h16"/><rect x="8" y="9.5" width="8" height="5" rx="1"/>',
    "esp-h": '<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 6 4 18h5zM15 6l5 12h-5z"/>',
    "esp-v": '<path d="M3 12h18" stroke-dasharray="2 2"/><path d="M6 9 18 4v5zM6 15l12 5v-5z"/>',
    subir: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    bajar: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    ojo: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    "ojo-no": '<path d="M2.5 12s3.5-6.5 9.5-6.5c2 0 3.6.7 5 1.7M21.5 12s-3.5 6.5-9.5 6.5c-2 0-3.6-.7-5-1.7M4 20 20 4"/>',
  };
  const medida = (id, v, u, t, step) => `<label class="medida" title="${t}"><span class="sr">${t}</span><input id="${id}" type="number" step="${step}" min="0" value="${+(+v).toFixed(2)}"><i>${u}</i></label>`;
  function panelEditar() {
    if (ed.vista === "plancha") return panelPlancha();
    const box = $("#editar .contenido");
    const els = ed.selected();
    if (!els.length) {
      const ca = M.capa(ed.doc, ed.capaActiva), ma = R.MATERIALS[ca.material];
      box.innerHTML = `<h3>${esc(ca.nombre)}</h3><div class="p-sec"><span class="p-tit">Material</span><div class="p-capa"><button id="p-mat" class="mat-chip ancho" title="Material y espesor"><i style="background:${fondoMat(ca.material)}"></i><span>${esc(ma.label)} · ${String(+ca.espesor).replace(".", ",")} mm</span></button></div></div>
        <div class="p-sec"><span class="p-tit">Mesa de la máquina</span><div class="dos">${num("m-w", "Ancho (mm)", ed.doc.mesa.w, 10)}${num("m-h", "Alto (mm)", ed.doc.mesa.h, 10)}</div></div>`;
      $("#p-mat").addEventListener("click", (e) => muestrario(ca, e.currentTarget));
      $("#m-w").addEventListener("input", (e) => { ed.doc.mesa.w = +e.target.value || 600; ed.changed(); commitSoon(); });
      $("#m-h").addEventListener("input", (e) => { ed.doc.mesa.h = +e.target.value || 400; ed.changed(); commitSoon(); });
      return;
    }
    const el = els[0], uno = els.length === 1;
    const capas = [...ed.doc.capas].reverse().map((c) => [c.id, c.nombre]);
    const esGrupo = els.length > 1 && els.every((x) => x.grupo && x.grupo === el.grupo);
    const mezcla = (k) => els.some((x) => x[k] !== el[k]);
    const ico = (k, cls = "") => `<svg class="ico ${cls}" viewBox="0 0 24 24">${ICONOS[k]}</svg>`;
    const acc = (id, k, t, cls = "") => `<button id="${id}" class="ib ${cls}" title="${t}" aria-label="${t}">${ico(k)}</button>`;
    let h = `<div class="p-cabeza"><h3>${uno ? titulo(el) : esGrupo ? `Grupo de ${els.length}` : `${els.length} elementos`}</h3><div class="iconos">
      ${els.length > 1 && !esGrupo ? acc("a-agrupar", "agrupar", "Agrupar") : ""}
      ${els.some((x) => x.grupo) ? acc("a-desagrupar", "desagrupar", "Desagrupar") : ""}
      ${acc("a-dup", "duplicar", "Duplicar")}${acc("a-borde", "borde", "Borde en la capa de abajo")}${acc("a-fav", "fav", "Guardar en mis formas")}${acc("a-del", "borrar", "Borrar", "peligro")}</div></div>`;
    if (uno && el.kind === "texto") {
      h += `<textarea id="p-texto" class="p-texto" rows="${Math.min(5, el.p.texto.split("\n").length + 1)}" aria-label="Texto">${esc(el.p.texto)}</textarea>`;
      h += `<div class="p-fila"><select id="p-fuente" aria-label="Fuente">${T.names().map((n) => `<option ${n === el.p.fuente ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>${medida("p-alto", el.p.alto, "mm", "Alto de letra", 0.5)}</div>`;
    }
    // Láser: botones con ícono
    h += `<div class="p-sec"><span class="p-tit">Láser</span><div class="tiles cinco">${M.LASER.map(([k, t]) => `<button data-laser="${k}" class="${!mezcla("laser") && el.laser === k ? "on" : ""}" title="${esc(t)}">${ico("l-" + k)}<small>${LASER_CORTO[k]}</small></button>`).join("")}</div></div>`;
    // Contorno
    const conBorde = el.contorno > 0;
    if (uno && el.kind !== "forma") {
      const actual = !conBorde ? "sin" : el.cforma || "texto";
      h += `<div class="p-sec"><span class="p-tit">Contorno</span><div class="tiles seis">${CONTORNOS.map(([k, t]) => `<button data-cforma="${k}" class="${actual === k ? "on" : ""}" title="${t}">${ico("c-" + k)}<small>${t}</small></button>`).join("")}</div>`;
      if (conBorde) h += `<div class="p-fila">${medida("p-contorno", el.contorno, "mm", "Margen del contorno", 0.5)}<button id="p-argolla" class="toggle ${el.argolla || el.argolla === 0 ? "on" : ""}" title="Argolla: arrastrala en el dibujo para moverla">${ico("argolla")}<span>Argolla</span></button></div>`;
      if (conBorde && (el.argolla || el.argolla === 0)) {
        const ma = M.medArgolla(el);
        h += `<div class="p-grid"><label class="mini"><span>Argolla Ø (mm)</span><input id="p-argd" type="number" step="0.5" min="4" value="${ma.d}"></label><label class="mini"><span>Agujero Ø (mm)</span><input id="p-argag" type="number" step="0.5" min="1" value="${ma.agujero}"></label></div>`;
      }
      h += `</div>`;
    } else {
      h += `<div class="p-sec"><span class="p-tit">Borde alrededor</span><div class="p-fila">${medida("p-contorno", el.contorno || 0, "mm", "Borde alrededor", 0.5)}</div></div>`;
    }
    // Encastre: medidas atadas al espesor del material
    if (uno && (el.ajusta || el.par)) {
      const ce = ed.doc.capas.find((x) => x.id === el.encaja) || M.capa(ed.doc, el.capa);
      h += `<div class="p-sec"><span class="p-tit">Encastre</span><p class="p-nota">${el.laser === "calar" ? "Ranura" : "Pata"} de <b>${+(+ce.espesor).toFixed(2)} mm</b>: sigue el espesor de "${esc(ce.nombre)}"${el.par ? " y el ancho de la pata" : ""}.</p>
        ${el.laser === "calar" ? `<div class="p-grid"><label class="mini"><span>Holgura (mm)</span><input id="p-holgura" type="number" step="0.05" min="0" value="${ed.doc.holgura ?? M.HOLGURA}"></label></div>` : ""}</div>`;
    }
    // Organizar: combinar, alinear, espejar
    const ib = (op, k, t) => `<button class="ib" data-op="${op}" title="${t}" aria-label="${t}">${ico(k)}</button>`;
    if (els.length > 1) {
      h += `<div class="p-sec"><span class="p-tit">Combinar</span><div class="tiles tres">
        <button data-comb="unir" title="Une todo en una sola forma">${ico("unir")}<small>Unir</small></button>
        <button data-comb="restar" title="Lo de arriba recorta a lo de abajo">${ico("restar")}<small>Restar</small></button>
        <button data-comb="intersectar" title="Queda solo lo que se pisa">${ico("intersectar")}<small>Cruce</small></button></div></div>`;
      h += `<div class="p-sec"><span class="p-tit">Alinear</span><div class="fila-ib">${ib("izq", "al-izq", "A la izquierda")}${ib("ch", "al-ch", "Al centro")}${ib("der", "al-der", "A la derecha")}<i class="sep"></i>${ib("arr", "al-arr", "Arriba")}${ib("cv", "al-cv", "Al medio")}${ib("aba", "al-aba", "Abajo")}${els.length > 2 ? `<i class="sep"></i>${ib("dh", "dist-h", "Repartir a lo ancho")}${ib("dv", "dist-v", "Repartir a lo alto")}` : ""}</div></div>`;
    }
    h += `<div class="p-sec"><span class="p-tit">Espejar</span><div class="fila-ib">${ib("eh", "esp-h", "Espejar horizontal")}${ib("ev", "esp-v", "Espejar vertical")}</div></div>`;
    // Capa
    const capaOpts = [...(mezcla("capa") ? [["", "Varias"]] : []), ...capas, ["__nueva", "+ Capa nueva"]];
    const capaEl = !mezcla("capa") && M.capa(ed.doc, el.capa);
    const mat = capaEl ? R.MATERIALS[capaEl.material] : null;
    const r = ed.recien, esRecien = r && r.ids.length === els.length && els.every((x) => r.ids.includes(x.id)) && ed.doc.capas.some((c) => c.id === r.antes);
    const donde = esRecien ? `<div class="donde"><button data-donde="nueva" class="${r.en === "nueva" ? "on" : ""}">Capa nueva</button><button data-donde="antes" class="${r.en === "antes" ? "on" : ""}" title="Pasarlo a la capa donde estabas">En «${esc(M.capa(ed.doc, r.antes).nombre)}»</button></div>` : "";
    h += `<div class="p-sec"><span class="p-tit">Capa</span><div class="p-capa"><select id="p-capa" aria-label="Capa">${capaOpts.map(([v, t]) => `<option value="${v}" ${v === (mezcla("capa") ? "" : el.capa) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>${mat ? `<button id="p-mat" class="mat-chip" title="Material y espesor de la capa"><i style="background:${fondoMat(capaEl.material)}"></i><span>${esc(mat.corto)} · ${String(+capaEl.espesor).replace(".", ",")} mm</span></button>` : ""}</div>${donde}</div>`;
    if (uno && el.kind === "forma" && (SHAPES.FORMAS[el.forma].params || []).length) {
      h += `<div class="p-sec"><span class="p-tit">Forma</span><div class="p-grid">${SHAPES.FORMAS[el.forma].params.map((q) => `<label class="mini"><span>${esc(q.l)}</span><input id="pp-${q.k}" type="number" step="${q.step}" min="${q.min}" max="${q.max}" data-k="${q.k}" class="pp" value="${el.p[q.k]}"></label>`).join("")}</div></div>`;
    }
    if (uno && el.kind === "imagen" && imgSrc.has(el.id)) {
      h += `<div class="p-sec"><span class="p-tit">Blanco y negro</span><input id="p-umbral" type="range" min="20" max="235" value="${el.p.umbral}" aria-label="Blanco y negro">
        <div class="p-fila"><label class="campo check"><input id="p-inv" type="checkbox" ${el.p.invertir ? "checked" : ""}><span>Invertir</span></label><button id="p-recortar" class="btn-linea">Recortar</button></div></div>`;
    }
    if (uno) {
      h += `<details class="p-sec p-pos" ${posAbierta ? "open" : ""}><summary>Posición y medidas</summary><div class="p-grid">
        <label class="mini"><span>X</span><input id="p-x" type="number" step="1" value="${+el.x.toFixed(1)}"></label>
        <label class="mini"><span>Y</span><input id="p-y" type="number" step="1" value="${+el.y.toFixed(1)}"></label>
        ${el.kind === "texto" ? "" : `<label class="mini"><span>Ancho</span><input id="p-w" type="number" step="0.5" value="${+el.w.toFixed(1)}"></label><label class="mini"><span>Alto</span><input id="p-h" type="number" step="0.5" value="${+el.h.toFixed(1)}"></label>`}
        <label class="mini"><span>Giro</span><input id="p-rot" type="number" step="1" value="${+(+el.rot || 0).toFixed(1)}"></label></div></details>`;
    }
    box.innerHTML = h;

    const all = (f) => { for (const e of ed.selected()) f(e); ed.changed(); commitSoon(); };
    const on = (id, ev, f) => { const n = $("#" + id); if (n) n.addEventListener(ev, f); };
    on("p-texto", "input", (e) => all((x) => { if (x.kind === "texto") x.p.texto = e.target.value; }));
    on("p-fuente", "change", (e) => all((x) => { if (x.kind === "texto") x.p.fuente = e.target.value; }));
    on("p-alto", "input", (e) => { const v = +e.target.value; if (v > 0) all((x) => { if (x.kind === "texto") x.p.alto = v; }); });
    box.querySelectorAll("[data-laser]").forEach((b) => b.addEventListener("click", () => { all((x) => (x.laser = b.dataset.laser)); box.querySelectorAll("[data-laser]").forEach((o) => o.classList.toggle("on", o === b)); }));
    const conContorno = () => { if (!(el.contorno > 0)) { el.contorno = 3; const n = $("#p-contorno"); if (n) n.value = 3; } };
    box.querySelectorAll("[data-cforma]").forEach((b) => b.addEventListener("click", () => {
      const v = b.dataset.cforma;
      if (v === "sin") el.contorno = 0;
      else { el.cforma = v === "texto" ? undefined : v; conContorno(); }
      ed.changed({ panels: true }); commitSoon(0);
    }));
    on("p-argolla", "click", () => { el.argolla = el.argolla || el.argolla === 0 ? undefined : "izq"; ed.changed({ panels: true }); commitSoon(0); });
    const det = box.querySelector(".p-pos");
    if (det) det.addEventListener("toggle", () => { posAbierta = det.open; });
    on("p-contorno", "input", (e) => all((x) => (x.contorno = Math.max(0, +e.target.value || 0))));
    on("p-mat", "click", (e) => muestrario(capaEl, e.currentTarget));
    $$("[data-donde]", box).forEach((b) => b.addEventListener("click", () => moverRecien(b.dataset.donde)));
    on("p-capa", "change", (e) => {
      let id = e.target.value;
      if (!id) return;
      if (id === "__nueva") { const i = ed.doc.capas.findIndex((c) => c.id === el.capa); id = M.nuevaCapa(ed.doc, "madera", i + 1).id; }
      for (const x of ed.selected()) x.capa = id;
      ed.capaActiva = id;
      ed.changed({ panels: true }); commitSoon(0);
    });
    for (const k of ["x", "y", "w", "h", "rot"]) on("p-" + k, "input", (e) => { const v = parseFloat(e.target.value); if (!isNaN(v) && (k === "x" || k === "y" || k === "rot" || v > 0)) { el[k] = v; ed.changed(); commitSoon(); } });
    $$(".pp", box).forEach((n) => n.addEventListener("input", () => { const v = parseFloat(n.value); if (!isNaN(v)) { el.p[n.dataset.k] = v; ed.changed(); commitSoon(); } }));
    on("p-recortar", "click", async () => {
      if (!(await ventanaRecorte(el, imgSrc.get(el.id)))) return;
      await vectorizar(el); ed.changed({ panels: true }); commitSoon(0);
    });
    on("p-umbral", "change", async (e) => { el.p.umbral = +e.target.value; await vectorizar(el); ed.changed(); commitSoon(); });
    on("p-inv", "change", async (e) => { el.p.invertir = e.target.checked; await vectorizar(el); ed.changed(); commitSoon(); });
    on("p-argd", "input", (e) => { const v = +e.target.value; if (v >= 4) { el.argD = v; ed.changed(); commitSoon(); } });
    on("p-argag", "input", (e) => { const v = +e.target.value; if (v >= 1) { el.argAg = v; ed.changed(); commitSoon(); } });
    on("p-holgura", "input", (e) => { const v = +e.target.value; if (v >= 0) { ed.doc.holgura = v; ed.changed(); commitSoon(); } });
    $$("[data-comb]", box).forEach((b) => b.addEventListener("click", () => {
      const sel = ed.selected(), n = M.combinar(ed.doc, sel, b.dataset.comb);
      if (!n) return toast("No queda nada: las formas no se pisan");
      const i = Math.min(...sel.map((x) => ed.doc.els.indexOf(x)));
      ed.doc.els = ed.doc.els.filter((x) => !sel.includes(x));
      ed.doc.els.splice(i, 0, n);
      ed.select([n.id]); ed.changed({ commit: true });
    }));
    $$("[data-op]", box).forEach((b) => b.addEventListener("click", () => { organizar(b.dataset.op); }));
    on("a-agrupar", "click", () => { const g = M.uid("g"); for (const x of ed.selected()) x.grupo = g; ed.changed({ panels: true, commit: true }); });
    on("a-desagrupar", "click", () => { for (const x of ed.selected()) delete x.grupo; ed.changed({ panels: true, commit: true }); });
    on("a-dup", "click", duplicar);
    on("a-del", "click", borrar);
    on("a-fav", "click", guardarFav);
    on("a-borde", "click", () => {
      const nuevos = ed.selected().map((x) => M.bordeAbajo(ed.doc, x, 4));
      ed.changed({ panels: true, commit: true });
      toast(`Borde agregado en "${M.capa(ed.doc, nuevos[0].capa).nombre}"`);
    });
  }
  // Alinear, repartir y espejar la selección
  function organizar(op) {
    const sel = ed.selected();
    if (op === "eh" || op === "ev") {
      for (const el of sel) {
        const n = M.espejar(el, op === "eh" ? "h" : "v");
        if (n !== true) { const i = ed.doc.els.indexOf(el); ed.doc.els[i] = n; ed.sel = ed.sel.map((id) => (id === el.id ? n.id : id)); }
      }
      return ed.select(ed.sel), ed.changed({ commit: true });
    }
    const caja = (el) => G.bbox(M.geoDe(el));
    const bs = sel.map((el) => [el, caja(el)]), T = G.bbox(bs.map(([, b]) => G.rect(b.x, b.y, b.w, b.h)));
    if (op === "dh" || op === "dv") {
      const h = op === "dh", L = [...bs].sort((a, b) => (h ? a[1].x - b[1].x : a[1].y - b[1].y));
      const tot = L.reduce((s, [, b]) => s + (h ? b.w : b.h), 0), gap = ((h ? T.w : T.h) - tot) / (L.length - 1);
      let pos = h ? T.x : T.y;
      for (const [el, b] of L) { if (h) el.x += pos - b.x; else el.y += pos - b.y; pos += (h ? b.w : b.h) + gap; }
    } else for (const [el, b] of bs) {
      if (op === "izq") el.x += T.x - b.x;
      if (op === "der") el.x += T.x + T.w - (b.x + b.w);
      if (op === "ch") el.x += T.x + T.w / 2 - (b.x + b.w / 2);
      if (op === "arr") el.y += T.y - b.y;
      if (op === "aba") el.y += T.y + T.h - (b.y + b.h);
      if (op === "cv") el.y += T.y + T.h / 2 - (b.y + b.h / 2);
    }
    ed.changed({ live: true, commit: true });
  }

  // ---------- Muestrario de materiales (se abre tocando el color de una capa) ----------
  const ESPESORES = [1.5, 2, 3, 4, 5, 6];
  const fondoMat = (k) => {
    const m = R.MATERIALS[k];
    if (m.grain) return `repeating-linear-gradient(100deg, ${m.fill} 0 5px, ${m.grain}55 5px 6px, ${m.fill} 6px 9px)`;
    if (/dorado|plateado/.test(k)) return `linear-gradient(135deg, #fff8 0%, ${m.fill} 35%, ${m.edge} 70%, ${m.fill} 100%)`;
    if (k === "acrilico") return `linear-gradient(135deg, #fff 0%, #d6eaf5 50%, #b9d4e4 100%)`;
    return m.fill;
  };
  const ICO_ENL = '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';
  const ICO_DESENL = '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-3.2-6.8M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 3.2 6.8M4 4l16 16"/></svg>';
  function muestrario(capa, ancla) {
    cerrarMuestrario();
    const grupos = {};
    for (const [k, m] of Object.entries(R.MATERIALS)) (grupos[m.grupo] = grupos[m.grupo] || []).push([k, m]);
    const pop = document.createElement("div");
    pop.id = "muestrario";
    const find = (id) => ed.doc.capas.find((c) => c.id === id);
    const pinta = () => {
      M.ajustar(ed.doc);
      const madre = capa.sigue && find(capa.sigue), suelta = !madre && capa.desatada && find(capa.desatada);
      const hijas = ed.doc.capas.filter((c) => c.sigue === capa.id), hijasSueltas = ed.doc.capas.filter((c) => c.desatada === capa.id && !c.sigue);
      const enl = madre ? `<button class="enlace on" data-enl="soltar">${ICO_ENL}Igual que «${esc(madre.nombre)}»</button>`
        : suelta ? `<button class="enlace" data-enl="atar">${ICO_DESENL}Aparte de «${esc(suelta.nombre)}»</button>`
        : hijas.length ? `<button class="enlace on" data-enl="soltar-hijas">${ICO_ENL}«${esc(hijas.map((c) => c.nombre).join("», «"))}» va igual</button>`
        : hijasSueltas.length ? `<button class="enlace" data-enl="atar-hijas">${ICO_DESENL}«${esc(hijasSueltas.map((c) => c.nombre).join("», «"))}» va aparte</button>` : "";
      pop.innerHTML = `<div class="pop-cab"><b>${esc(capa.nombre)}</b><span>${esc(R.MATERIALS[capa.material].label)} · ${+capa.espesor} mm</span><button class="ib cerrar" aria-label="Cerrar">${'<svg class="ico" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>'}</button></div>
        ${Object.entries(grupos).map(([g, ms]) => `<span class="p-tit">${g}</span><div class="mats">${ms.map(([k, m]) => `<button data-mat="${k}" class="${k === capa.material ? "on" : ""}" title="${esc(m.label)}"><i style="background:${fondoMat(k)}"></i><small>${esc(m.corto)}</small></button>`).join("")}</div>`).join("")}
        ${enl}
        <span class="p-tit">Espesor</span><div class="chips">${ESPESORES.map((e) => `<button data-esp="${e}" class="${+capa.espesor === e ? "on" : ""}">${String(e).replace(".", ",")}</button>`).join("")}<label class="medida" title="Otro espesor"><span class="sr">Otro espesor</span><input id="mu-esp" type="number" step="0.1" min="0.5" value="${+capa.espesor}"><i>mm</i></label></div>`;
      $(".cerrar", pop).addEventListener("click", cerrarMuestrario);
      // si está atada a otra capa, el cambio va a las dos
      const set = (k, v) => { (madre || capa)[k] = v; M.ajustar(ed.doc); ed.changed({ panels: true, commit: true }); pinta(); };
      $$("[data-mat]", pop).forEach((b) => b.addEventListener("click", () => set("material", b.dataset.mat)));
      $$("[data-esp]", pop).forEach((b) => b.addEventListener("click", () => set("espesor", +b.dataset.esp)));
      $("#mu-esp", pop).addEventListener("change", (e) => { const v = +e.target.value; if (v > 0) set("espesor", v); });
      const e = $("[data-enl]", pop);
      if (e) e.addEventListener("click", () => {
        const k = e.dataset.enl;
        if (k === "soltar") { capa.desatada = capa.sigue; delete capa.sigue; }
        else if (k === "atar") { capa.sigue = capa.desatada; delete capa.desatada; }
        else if (k === "soltar-hijas") for (const c of hijas) { c.desatada = capa.id; delete c.sigue; }
        else for (const c of hijasSueltas) { c.sigue = capa.id; delete c.desatada; }
        M.ajustar(ed.doc); ed.changed({ panels: true, commit: true }); pinta();
      });
    };
    pinta();
    document.body.appendChild(pop);
    if (!matchMedia("(max-width: 900px)").matches && ancla) {
      const r = ancla.getBoundingClientRect();
      pop.style.right = innerWidth - r.left + 10 + "px";
      pop.style.top = Math.max(60, Math.min(r.top - 20, innerHeight - pop.offsetHeight - 12)) + "px";
    } else pop.classList.add("abajo");
    setTimeout(() => document.addEventListener("pointerdown", fueraMuestrario), 0);
  }
  function fueraMuestrario(e) { if (!e.target.closest("#muestrario, .mat-chip")) cerrarMuestrario(); }
  function cerrarMuestrario() { const p = $("#muestrario"); if (p) p.remove(); document.removeEventListener("pointerdown", fueraMuestrario); }

  // ---------- Plancha (acomodo para cortar) ----------
  let nestTimer = 0;
  function recalcular(ms = 200) {
    clearTimeout(nestTimer);
    const r = $("#resultado");
    if (r) r.innerHTML = `<p class="vacio">Acomodando…</p>`;
    nestTimer = setTimeout(() => {
      const t0 = performance.now();
      ed.nest = NEST.todo(ed.doc);
      ed.nest.ms = performance.now() - t0;
      CANVAS.render(); CANVAS.fit();
      resultadoPlancha();
    }, ms);
  }
  function panelPlancha() {
    const box = $("#editar .contenido");
    const c = { copias: 1, sep: 2, margen: 5, giro: 90, llenar: false, barrido: localStorage.getItem(KEY_BARRIDO) || "h", ...(ed.doc.plancha || {}) };
    ed.doc.plancha = c;
    box.innerHTML = `<h3>Plancha</h3>
      <div class="dos">${num("m-w", "Ancho (mm)", ed.doc.mesa.w, 10)}${num("m-h", "Alto (mm)", ed.doc.mesa.h, 10)}</div>
      <div class="dos">${num("n-copias", "Copias", c.copias, 1, `min="1" ${c.llenar ? "disabled" : ""}`)}
        <label class="campo check abajo"><input id="n-llenar" type="checkbox" ${c.llenar ? "checked" : ""}><span>Llenar la plancha</span></label></div>
      <div class="dos">${num("n-sep", "Separación (mm)", c.sep, 0.5, 'min="0"')}${num("n-margen", "Margen (mm)", c.margen, 1, 'min="0"')}</div>
      ${sel("n-giro", "Girar piezas", [["90", "Cada 90°"], ["45", "Cada 45°"], ["0", "No girar (respetar la veta)"]], String(c.giro))}
      ${sel("n-barrido", "El cabezal graba", [["h", "De izquierda a derecha"], ["v", "De arriba a abajo"]], c.barrido === "v" ? "v" : "h")}
      <div id="resultado"></div>`;
    const set = (k, v) => { ed.doc.plancha[k] = v; commitSoon(); recalcular(); };
    $("#m-w").addEventListener("input", (e) => { ed.doc.mesa.w = +e.target.value || 600; commitSoon(); recalcular(400); });
    $("#m-h").addEventListener("input", (e) => { ed.doc.mesa.h = +e.target.value || 400; commitSoon(); recalcular(400); });
    $("#n-copias").addEventListener("input", (e) => { const v = Math.max(1, Math.round(+e.target.value || 1)); set("copias", v); });
    $("#n-llenar").addEventListener("change", (e) => { ed.doc.plancha.llenar = e.target.checked; $("#n-copias").disabled = e.target.checked; commitSoon(); recalcular(0); });
    $("#n-sep").addEventListener("input", (e) => set("sep", Math.max(0, +e.target.value || 0)));
    $("#n-margen").addEventListener("input", (e) => set("margen", Math.max(0, +e.target.value || 0)));
    $("#n-giro").addEventListener("change", (e) => set("giro", +e.target.value));
    $("#n-barrido").addEventListener("change", (e) => { localStorage.setItem(KEY_BARRIDO, e.target.value); set("barrido", e.target.value); });
    if (ed.nest) resultadoPlancha(); else recalcular(0);
  }
  const minutos = (seg) => { const m = Math.round(seg / 60); return m < 1 ? "menos de 1 min" : m < 60 ? `~${m} min` : `~${Math.floor(m / 60)} h ${m % 60} min`; };
  function resultadoPlancha() {
    const r = $("#resultado");
    if (!r || !ed.nest) return;
    const n = ed.nest;
    if (n.cfg.llenar) $("#n-copias").value = n.copias;
    let h = "";
    if (n.cfg.llenar) h += `<p class="dato"><b>${n.copias}</b> ${n.copias === 1 ? "juego completo" : "juegos completos"} por plancha${n.limita && n.grupos.length > 1 ? ` · limita ${esc(R.MATERIALS[n.limita].label)}` : ""}</p>`;
    h += `<ul class="hojas">`;
    for (const g of n.grupos) g.hojas.forEach((hh, i) => {
      h += `<li><i class="sw" style="background:${R.MATERIALS[g.material].fill}"></i>
        <div><b>${esc(R.MATERIALS[g.material].label)}${g.hojas.length > 1 ? ` · ${i + 1}/${g.hojas.length}` : ""}</b>
        <small>${hh.items.length} pieza${hh.items.length === 1 ? "" : "s"} · ocupa ${Math.ceil(hh.ext.w)} × ${Math.ceil(hh.ext.h)} mm · ${pct(hh.ext.uso)}${hh.ext.grabado ? ` · graba ${minutos(hh.ext.grabado)}` : ""}</small></div>
        <button data-g="${esc(g.material)}" data-i="${i}" data-f="svg">SVG</button><button data-g="${esc(g.material)}" data-i="${i}" data-f="dxf">DXF</button></li>`;
    });
    h += `</ul>`;
    const fuera = n.grupos.flatMap((g) => g.noEntran);
    if (fuera.length) h += `<p class="aviso">${fuera.length} pieza${fuera.length > 1 ? "s no entran" : " no entra"} en la mesa: agrandala o achicá la pieza.</p>`;
    r.innerHTML = h;
    $$("button[data-f]", r).forEach((b) => b.addEventListener("click", () => bajarHoja(b.dataset.g, +b.dataset.i, b.dataset.f)));
  }
  function bajarHoja(material, i, f) {
    const n = ed.nest, g = n.grupos.find((x) => x.material === material);
    const nombre = `${slug(ed.doc.nombre)}-${slug(R.MATERIALS[material].label)}-plancha-${i + 1}`;
    const lay = NEST.layoutDeHoja(g.hojas[i], n.W, n.H, nombre);
    if (f === "svg") E.download(nombre + ".svg", E.toSVG(lay, { title: nombre }), "image/svg+xml");
    else E.download(nombre + ".dxf", E.toDXF(lay), "application/dxf");
  }

  const titulo = (el) => el.kind === "texto" ? "Texto" : el.kind === "imagen" ? (el.p && el.p.vector ? "Vector" : "Imagen") : SHAPES.FORMAS[el.forma].nombre;

  // Actualiza los números mientras se arrastra (sin rehacer el panel)
  function syncInputs() {
    const el = ed.selected()[0];
    if (!el || ed.sel.length !== 1) return;
    const set = (id, v) => { const n = $("#" + id); if (n && document.activeElement !== n) n.value = +(+v).toFixed(2); };
    set("p-x", el.x); set("p-y", el.y); set("p-w", el.w); set("p-h", el.h); set("p-rot", el.rot);
    if (el.kind === "texto") set("p-alto", el.p.alto);
  }

  // ---------- Pincel y borrador ----------
  function setHerr(h) {
    ed.herramienta = h;
    document.body.dataset.herr = h;
    $$(".herr button[data-herr]").forEach((b) => b.classList.toggle("on", b.dataset.herr === h));
    $(".herr").classList.toggle("dibuja", h !== "mover");
  }
  const area = (ps) => ps.reduce((s, p) => s + G.area(p), 0);
  const comoTrazo = (el, polys) => {
    const n = M.desdePolys(polys, { capa: el.capa, laser: el.laser, nombre: el.kind === "texto" ? el.p.texto : titulo(el), grupo: el.grupo });
    for (const k of ["contorno", "cforma", "argolla", "argD", "argAg"]) if (el[k] !== undefined) n[k] = el[k];
    return n;
  };
  ed.aplicarTrazo = (pts) => {
    const tr = G.trazo(pts, ed.grosor);
    if (!tr.length) return;
    const tb = G.bbox(tr);
    const toca = (el) => { const b = G.bbox(M.world(el)); return !(b.x > tb.x1 || b.x1 < tb.x || b.y > tb.y1 || b.y1 < tb.y); };
    const sel = ed.selected();
    if (ed.herramienta === "borrador") {
      const objetivo = (sel.length ? sel : ed.doc.els.filter((e) => e.capa === ed.capaActiva && !e.ajusta && !e.par)).filter(toca);
      const quedan = [];
      let cambio = false;
      for (const el of objetivo) {
        const antes = G.union(M.world(el));
        const res = G.difference(antes, tr).filter((p) => Math.abs(G.area(p)) > 0.02);
        if (Math.abs(area(antes) - area(res)) < 0.01) { quedan.push(el.id); continue; }
        cambio = true;
        const i = ed.doc.els.indexOf(el);
        if (!res.length) { ed.doc.els.splice(i, 1); continue; }
        const n = comoTrazo(el, res);
        ed.doc.els[i] = n;
        quedan.push(n.id);
      }
      if (!cambio) return toast(sel.length ? "El trazo no toca lo seleccionado" : "No hay nada para borrar ahí en esta capa");
      ed.sel = sel.length ? quedan.filter((id) => sel.some((x) => x.id === id) || !objetivo.some((o) => o.id === id)) : [];
      if (sel.length) ed.sel = quedan;
      ed.recien = null;
      ed.select(ed.sel);
      return ed.changed({ commit: true, panels: true });
    }
    // pincel: suma a lo seleccionado (si es una sola pieza) o dibuja una forma nueva en la capa activa
    if (sel.length === 1 && !sel[0].ajusta && !sel[0].par) {
      const el = sel[0], i = ed.doc.els.indexOf(el);
      const n = comoTrazo(el, G.union(G.union(M.world(el)), tr));
      ed.doc.els[i] = n;
      ed.select([n.id]);
    } else {
      const capa = M.capa(ed.doc, ed.capaActiva);
      const hay = M.capaGeo(ed.doc, capa).cut.length > 0;
      const n = M.desdePolys(G.union(tr), { capa: capa.id, laser: hay ? "grabar" : "cortar", nombre: "Trazo" });
      ed.doc.els.push(n);
      ed.select([n.id]);
    }
    ed.recien = null;
    ed.changed({ commit: true, panels: true });
  };

  function duplicar() {
    const gmap = {};
    const nuevos = ed.selected().map((e) => {
      const n = { ...JSON.parse(JSON.stringify(e)), id: M.uid(), x: e.x + 8, y: e.y + 8 };
      if (n.grupo) n.grupo = gmap[n.grupo] = gmap[n.grupo] || M.uid("g");
      return n;
    });
    nuevos.forEach((n, i) => { if (imgSrc.has(ed.sel[i])) imgSrc.set(n.id, imgSrc.get(ed.sel[i])); });
    ed.doc.els.push(...nuevos);
    ed.select(nuevos.map((n) => n.id));
    ed.changed({ commit: true });
  }
  function borrar() {
    ed.doc.els = ed.doc.els.filter((e) => !ed.sel.includes(e.id));
    ed.select([]);
    ed.changed({ commit: true });
  }

  // ---------- Capas ----------
  let capasSel = new Set();
  function panelCapas() {
    const box = $("#capas .contenido");
    M.limpiarGrupos(ed.doc);
    const piezas = M.piezas(ed.doc);
    capasSel = new Set([...capasSel].filter((id) => ed.doc.capas.some((c) => c.id === id)));
    const multi = capasSel.size > 1;
    const grupos = ed.doc.grupos || [];
    const icono = (k) => `<svg class="ico" viewBox="0 0 24 24">${ICONOS[k]}</svg>`;
    const fila = ({ c, i, pc }, enGrupo) => {
      const m = R.MATERIALS[c.material];
      const forma = [...pc.cut, ...pc.engrave];
      const b = forma.length ? G.bbox(forma) : null, pad = b ? Math.max(b.w, b.h) * 0.08 : 0;
      const mini = b ? `<svg viewBox="${b.x - pad} ${b.y - pad} ${b.w + 2 * pad} ${b.h + 2 * pad}"><path d="${G.toPathD(pc.cut, 1)}" fill="${m.fill}" stroke="${m.edge}" stroke-width="${Math.max(b.w, b.h) * 0.015}" fill-rule="evenodd"/>${pc.engrave.length ? `<path d="${G.toPathD(pc.engrave, 1)}" fill="${m.engrave}" fill-rule="evenodd"/>` : ""}</svg>` : "";
      const nota = b ? "" : pc.sinForma ? " · falta algo que cortar" : " · vacía";
      return `<li class="${c.id === ed.capaActiva ? "on" : ""} ${c.visible ? "" : "oculta"} ${enGrupo ? "en-grupo" : ""} ${multi && capasSel.has(c.id) ? "msel" : ""}" data-id="${c.id}" title="Shift o ⌘ + clic para elegir varias">
        <div class="mat-btn" style="--mat:${fondoMat(c.material)}">${mini}<i></i></div>
        <div class="info"><input class="nom" value="${esc(c.nombre)}" title="Cambiar nombre" aria-label="Nombre de la capa"><small><i class="pt" style="background:${fondoMat(c.material)}"></i>${c.sigue ? `Igual que ${esc(M.capa(ed.doc, c.sigue).nombre)}` : esc(m.grupo === "Madera" ? m.label.replace(/ \(.*\)/, "") : m.label)} · ${String(+c.espesor).replace(".", ",")} mm${nota}</small></div>
        <div class="btns">
          <button class="ib ojo" title="${c.visible ? "Ocultar" : "Mostrar"}" aria-label="${c.visible ? "Ocultar" : "Mostrar"}">${icono(c.visible ? "ojo" : "ojo-no")}</button>
          <span class="mas"><button class="ib sube" title="Subir" aria-label="Subir" ${i === ed.doc.capas.length - 1 && !c.grupo ? "disabled" : ""}>${icono("subir")}</button><button class="ib baja" title="Bajar" aria-label="Bajar" ${i === 0 && !c.grupo ? "disabled" : ""}>${icono("bajar")}</button><button class="ib quita peligro" title="Borrar capa" aria-label="Borrar capa" ${ed.doc.capas.length === 1 ? "disabled" : ""}>${icono("borrar")}</button></span>
        </div></li>`;
    };
    let html = "", gPrev = null;
    for (const f of [...ed.doc.capas].map((c, i) => ({ c, i, pc: piezas[i] })).reverse()) {
      const g = f.c.grupo && grupos.find((x) => x.id === f.c.grupo);
      if (g && g.id !== gPrev) {
        const ms = ed.doc.capas.filter((c) => c.grupo === g.id), vis = ms.some((c) => c.visible);
        html += `<li class="g-cab ${g.cerrado ? "cerrado" : ""} ${vis ? "" : "oculta"}" data-g="${g.id}">
          <button class="chev-g" aria-label="${g.cerrado ? "Abrir" : "Cerrar"} grupo">${chevron}</button>
          <div class="info"><input class="nom" value="${esc(g.nombre)}" aria-label="Nombre del grupo"><small>${ms.length} capa${ms.length > 1 ? "s" : ""}</small></div>
          <div class="btns"><button class="ib ojo-g" title="${vis ? "Ocultar" : "Mostrar"} el grupo">${icono(vis ? "ojo" : "ojo-no")}</button><button class="ib desag" title="Desagrupar" aria-label="Desagrupar">${icono("desagrupar")}</button></div></li>`;
      }
      gPrev = g ? g.id : null;
      if (g && g.cerrado) continue;
      html += fila(f, !!g);
    }
    box.innerHTML = `<ul class="capas">${html}</ul>
    <div class="acciones"><button id="c-nueva">+ Capa</button><button id="c-grupo">${multi ? `Agrupar ${capasSel.size} capas` : "+ Grupo"}</button><button id="c-unir" ${ed.doc.capas.length < 2 ? "disabled" : ""}>Todo en una capa</button></div>`;
    $$("li[data-g]", box).forEach((li) => {
      const g = grupos.find((x) => x.id === li.dataset.g), ms = () => ed.doc.capas.filter((c) => c.grupo === g.id);
      li.addEventListener("click", (e) => {
        if (e.target.closest("button,input")) return;
        capasSel = new Set(ms().map((c) => c.id));
        ed.capaActiva = ms()[ms().length - 1].id;
        ed.select(ed.doc.els.filter((x) => capasSel.has(x.capa)).map((x) => x.id));
      });
      $(".chev-g", li).addEventListener("click", () => { g.cerrado = !g.cerrado; panelCapas(); commitSoon(); });
      $(".nom", li).addEventListener("change", (e) => { g.nombre = e.target.value || g.nombre; commitSoon(0); });
      $(".ojo-g", li).addEventListener("click", () => { const v = !ms().some((c) => c.visible); for (const c of ms()) c.visible = v; ed.changed({ panels: true, commit: true }); });
      $(".desag", li).addEventListener("click", () => { for (const c of ms()) delete c.grupo; ed.changed({ panels: true, commit: true }); });
    });
    $$("li[data-id]", box).forEach((li) => {
      const c = M.capa(ed.doc, li.dataset.id), i = ed.doc.capas.indexOf(c);
      li.addEventListener("click", (e) => {
        if (e.target.closest("button,select,input")) return;
        if (e.shiftKey || e.metaKey || e.ctrlKey) {
          if (!capasSel.size) capasSel.add(ed.capaActiva);
          if (capasSel.has(c.id) && capasSel.size > 1) capasSel.delete(c.id); else capasSel.add(c.id);
          ed.capaActiva = c.id;
          return ed.select(ed.doc.els.filter((x) => capasSel.has(x.capa)).map((x) => x.id));
        }
        capasSel = new Set([c.id]);
        ed.capaActiva = c.id; ed.select(ed.doc.els.filter((x) => x.capa === c.id).map((x) => x.id));
      });
      $(".nom", li).addEventListener("focus", () => { ed.capaActiva = c.id; $$("li", box).forEach((x) => x.classList.toggle("on", x === li)); });
      $(".nom", li).addEventListener("change", (e) => { c.nombre = e.target.value || c.nombre; commitSoon(0); });
      $(".ojo", li).addEventListener("click", () => { c.visible = !c.visible; ed.changed({ panels: true, commit: true }); });
      // subir y bajar: si el vecino está en otro grupo, primero sale del suyo o entra al del vecino
      const mover = (dir) => {
        if (multi && capasSel.has(c.id)) {
          const cs = ed.doc.capas, idx = cs.map((x, k) => capasSel.has(x.id) ? k : -1).filter((k) => k >= 0);
          if (dir > 0 ? idx[idx.length - 1] >= cs.length - 1 : idx[0] <= 0) return;
          for (const k of dir > 0 ? idx.reverse() : idx) { const [x] = cs.splice(k, 1); cs.splice(k + dir, 0, x); }
          return ed.changed({ panels: true, commit: true });
        }
        const o = ed.doc.capas[i + dir];
        if (o && (o.grupo || null) === (c.grupo || null)) { ed.doc.capas.splice(i, 1); ed.doc.capas.splice(i + dir, 0, c); }
        else if (c.grupo) delete c.grupo;
        else if (o) { c.grupo = o.grupo; const g = grupos.find((x) => x.id === o.grupo); if (g) g.cerrado = false; }
        ed.changed({ panels: true, commit: true });
      };
      $(".sube", li).addEventListener("click", () => mover(1));
      $(".baja", li).addEventListener("click", () => mover(-1));
      $(".quita", li).addEventListener("click", () => {
        let ids = multi && capasSel.has(c.id) ? new Set(capasSel) : new Set([c.id]);
        if (ids.size >= ed.doc.capas.length) ids = new Set([c.id]);
        const n = ed.doc.els.filter((x) => ids.has(x.capa)).length;
        const nombres = ed.doc.capas.filter((x) => ids.has(x.id)).map((x) => x.nombre);
        ed.doc.els = ed.doc.els.filter((x) => !ids.has(x.capa));
        ed.doc.capas = ed.doc.capas.filter((x) => !ids.has(x.id));
        for (const x of ed.doc.capas) { if (ids.has(x.sigue)) delete x.sigue; if (ids.has(x.desatada)) delete x.desatada; }
        if (ids.has(ed.capaActiva)) ed.capaActiva = ed.doc.capas[Math.max(0, Math.min(i, ed.doc.capas.length) - 1)].id;
        capasSel = new Set();
        ed.select([]); ed.changed({ commit: true });
        if (n) toast(nombres.length > 1 ? `Borraste ${nombres.length} capas` : `Borraste «${nombres[0]}»`, "Deshacer", deshacer);
      });
    });
    $("#c-nueva").addEventListener("click", () => {
      const act = M.capa(ed.doc, ed.capaActiva), i = ed.doc.capas.indexOf(act);
      const c = M.nuevaCapa(ed.doc, act.material, i + 1);
      if (act.grupo) c.grupo = act.grupo;
      ed.capaActiva = c.id;
      ed.changed({ panels: true, commit: true });
      setTimeout(() => { const inp = $(`#capas li[data-id="${ed.capaActiva}"] .nom`); if (inp) { inp.focus(); inp.select(); } }, 40);
    });
    $("#c-grupo").addEventListener("click", () => {
      const ids = multi ? [...capasSel] : [ed.capaActiva];
      const g = M.agruparCapas(ed.doc, ids);
      capasSel = new Set();
      ed.changed({ panels: true, commit: true });
      setTimeout(() => { const inp = g && $(`#capas li[data-g="${g.id}"] .nom`); if (inp) { inp.focus(); inp.select(); } }, 40);
    });
    $("#c-unir").addEventListener("click", () => {
      M.unirCapas(ed.doc);
      delete ed.doc.grupos;
      ed.capaActiva = ed.doc.capas[0].id;
      ed.changed({ panels: true, commit: true });
      toast("Todo quedó en una capa: lo que se cortaba arriba ahora se marca como línea");
    });
  }

  // ---------- Descargas ----------
  const slug = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "diseno";
  const enMesa = (pcs) => ({ placed: pcs.map((pc) => ({ pc, dx: 0, dy: 0 })), w: ed.doc.mesa.w, h: ed.doc.mesa.h });

  function menuDescargas() {
    const piezas = M.piezas(ed.doc).filter((p) => !p.vacia);
    const capas = piezas.map((p, i) => `<div class="fila-dl"><span><i class="sw" style="background:${R.MATERIALS[p.material].fill}"></i>${esc(p.name)}</span><button data-c="${i}" data-f="svg">SVG</button><button data-c="${i}" data-f="dxf">DXF</button></div>`).join("");
    const m = $("#menu-dl");
    if (!ed.nest) { ed.nest = NEST.todo(ed.doc); }
    const hojas = ed.nest.grupos.flatMap((g) => g.hojas.map((h, i) => `<div class="fila-dl"><span><i class="sw" style="background:${R.MATERIALS[g.material].fill}"></i>${esc(R.MATERIALS[g.material].label)}${g.hojas.length > 1 ? ` ${i + 1}/${g.hojas.length}` : ""} <small>${h.items.length} pzs</small></span><button data-hg="${esc(g.material)}" data-hi="${i}" data-f="svg">SVG</button><button data-hg="${esc(g.material)}" data-hi="${i}" data-f="dxf">DXF</button></div>`)).join("");
    m.innerHTML = `<p class="t">Planchas acomodadas${ed.nest.copias > 1 ? ` · ${ed.nest.copias} copias` : ""}</p>${hojas || `<p class="vacio">No hay nada para cortar todavía.</p>`}
      <hr><p class="t">Cada capa en su lugar de la mesa</p>${capas}
      <hr><button class="opt" data-x="png">Imagen para el cliente (PNG)</button>`;
    $$("button[data-hg]", m).forEach((b) => b.addEventListener("click", () => { bajarHoja(b.dataset.hg, +b.dataset.hi, b.dataset.f); cerrarMenu(); }));
    $$("button[data-c]", m).forEach((b) => b.addEventListener("click", () => {
      const base = slug(ed.doc.nombre);
      let lay, nombre;
      if (b.dataset.c === "todo") { lay = E.layout(piezas, { sheetW: ed.doc.mesa.w, sheetH: ed.doc.mesa.h }); nombre = `${base}-todo`; if (!lay.fits) toast("No entra todo en la mesa: te conviene bajar por capa"); }
      else { const p = piezas[+b.dataset.c]; lay = enMesa([p]); nombre = `${base}-${slug(p.name)}-${slug(R.MATERIALS[p.material].label)}`; fueraDeMesa(p); }
      if (b.dataset.f === "svg") E.download(nombre + ".svg", E.toSVG(lay, { title: nombre }), "image/svg+xml");
      else E.download(nombre + ".dxf", E.toDXF(lay), "application/dxf");
      cerrarMenu();
    }));
    $("[data-x=png]", m).addEventListener("click", async () => { E.download(`${slug(ed.doc.nombre)}.png`, await R.svgToPNG(maqueta(), 2000)); cerrarMenu(); });
  }
  const fueraDeMesa = (p) => {
    const b = G.bbox([...p.cut, ...p.engrave]);
    if (b.x < 0 || b.y < 0 || b.x1 > ed.doc.mesa.w || b.y1 > ed.doc.mesa.h) toast(`"${p.name}" se sale de la mesa: movelo adentro antes de cortar`);
  };
  const cerrarMenu = () => { $("#menu-dl").hidden = true; };

  function maqueta() {
    const ps = M.piezas(ed.doc).filter((p) => !p.vacia && p.capa.visible);
    const b = G.bbox(ps.flatMap((p) => (p.cut.length ? p.cut : p.engrave))), pad = Math.max(b.w, b.h) * 0.08;
    const x0 = b.x - pad, y0 = b.y - pad, w = b.w + 2 * pad, h = b.h + 2 * pad;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${w} ${h}" width="${w * 5}" height="${h * 5}">${R.defs()}<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#efebe4"/>`;
    ps.forEach((p, i) => {
      const m = R.MATERIALS[p.material];
      if (p.cut.length) s += `<path d="${G.toPathD(p.cut)}" fill="${R.fillOf(p.material)}" fill-rule="evenodd" stroke="${m.edge}" stroke-width="0.6" filter="url(#${i ? "sh" : "sh2"})"/>`;
      if (p.engrave.length) s += `<path d="${G.toPathD(p.engrave)}" fill="${m.engrave}" fill-rule="evenodd"/>`;
      if (p.linea.length) s += `<path d="${G.toPathD(p.linea)}" fill="none" stroke="${m.engrave}" stroke-width="0.5"/>`;
    });
    return s + `</svg>`;
  }

  // ---------- Hojas (celular) y avisos ----------
  function openSheet(name, alternar = false) {
    document.body.dataset.sheet = alternar && document.body.dataset.sheet === name ? "" : name || "";
    $$(".barra-movil button").forEach((b) => b.classList.toggle("on", b.dataset.sheet === document.body.dataset.sheet));
  }
  let toastT = 0;
  function toast(msg, accion, fn) {
    const t = $("#toast");
    t.textContent = msg; t.hidden = false;
    if (accion) { const b = document.createElement("button"); b.textContent = accion; b.addEventListener("click", () => { t.hidden = true; fn(); }); t.append(b); }
    clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), accion ? 6000 : 3200);
  }

  // ---------- Inicio ----------
  function init() {
    T.load();
    CANVAS.init($("#stage"), ed);
    $$("#agregar .rail button").forEach((b) => b.addEventListener("click", () => panelAgregar(b.dataset.tab)));
    $("#undo").addEventListener("click", deshacer);
    $("#redo").addEventListener("click", rehacer);
    $("#nombre").addEventListener("change", (e) => { ed.doc.nombre = e.target.value || "Sin título"; commitSoon(0); });
    $$(".vista button").forEach((b) => b.addEventListener("click", () => {
      if (ed.vista === b.dataset.v) return;
      ed.vista = b.dataset.v;
      $$(".vista button").forEach((x) => x.classList.toggle("on", x === b));
      document.body.dataset.vista = ed.vista;
      $(".barra-movil button[data-sheet=editar]").textContent = ed.vista === "plancha" ? "Plancha" : "Editar";
      if (ed.vista === "plancha") { ed.select([]); ed.nest = null; panelEditar(); }
      else { CANVAS.render(); CANVAS.fit(); panelEditar(); }
    }));
    $("#b-proy").addEventListener("click", (e) => { e.stopPropagation(); menuProyecto(); });
    document.addEventListener("click", (e) => { if (!e.target.closest("#menu-proy, #b-proy")) cerrarProy(); });
    $$(".herr button[data-herr]").forEach((b) => b.addEventListener("click", () => setHerr(b.dataset.herr)));
    $("#h-grosor").addEventListener("input", (e) => { ed.grosor = +e.target.value; $(".herr output").textContent = `${String(ed.grosor).replace(".", ",")} mm`; });
    $("#z-mas").addEventListener("click", () => CANVAS.zoom(1.25));
    $("#z-menos").addEventListener("click", () => CANVAS.zoom(0.8));
    $("#z-fit").addEventListener("click", () => CANVAS.fit());
    $("#dl").addEventListener("click", (e) => { e.stopPropagation(); const m = $("#menu-dl"); if (m.hidden) { menuDescargas(); m.hidden = false; } else cerrarMenu(); });
    document.addEventListener("click", (e) => { if (!e.target.closest("#menu-dl, #dl")) cerrarMenu(); });
    $$(".barra-movil button").forEach((b) => b.addEventListener("click", () => openSheet(b.dataset.sheet, true)));
    $$(".cerrar-hoja").forEach((b) => b.addEventListener("click", () => openSheet(null)));

    document.addEventListener("keydown", (e) => {
      const enCampo = e.target.closest("input, textarea, select");
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") { if (enCampo) return; e.preventDefault(); e.shiftKey ? rehacer() : deshacer(); return; }
      if (enCampo) return;
      if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); if (ed.sel.length) duplicar(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && ed.sel.length) { e.preventDefault(); borrar(); }
      else if (e.key === "Escape") { if (ed.herramienta !== "mover") setHerr("mover"); else ed.select([]); }
      else if (!mod && !e.altKey && ["v", "b", "e"].includes(e.key.toLowerCase())) setHerr({ v: "mover", b: "pincel", e: "borrador" }[e.key.toLowerCase()]);
      else if (e.key.startsWith("Arrow") && ed.sel.length) {
        e.preventDefault();
        const s = e.shiftKey ? 10 : 1;
        for (const el of ed.selected()) { if (e.key === "ArrowLeft") el.x -= s; if (e.key === "ArrowRight") el.x += s; if (e.key === "ArrowUp") el.y -= s; if (e.key === "ArrowDown") el.y += s; }
        ed.changed({ live: true }); commitSoon();
      }
    });

    let doc = null;
    const q = new URLSearchParams(location.search);
    if (q.get("plantilla")) {
      const k = q.get("plantilla").toLowerCase();
      const p = PLANTILLAS.find((x) => x.nombre.toLowerCase() === k) || PLANTILLAS.find((x) => x.tipo.toLowerCase().startsWith(k));
      if (p) doc = { ...p.crear(), tipo: p.tipo };
    }
    if (!doc) try { doc = JSON.parse(localStorage.getItem(KEY)); } catch { doc = null; }
    if (!doc || !doc.capas) doc = { ...PLANTILLAS[0].crear(), tipo: PLANTILLAS[0].tipo };
    abiertoTpl = q.get("tipo") || doc.tipo || abiertoTpl;
    panelAgregar(q.get("panel") || "plantillas");
    cargar(doc, { ajustar: true });
    if (q.get("llenar")) ed.doc.plancha = { ...(ed.doc.plancha || {}), llenar: true };
    if (q.get("vista") === "plancha") $(".vista button[data-v=plancha]").click();
    if (q.get("sel") === "1" && ed.doc.els.length) ed.select([ed.doc.els[ed.doc.els.length - 1].id]);
    if (q.get("hoja")) openSheet(q.get("hoja"));
    if (q.get("nuevo")) ventanaNuevo();
  }
  window.addEventListener("DOMContentLoaded", init);
  window.ED = ed;
})();
