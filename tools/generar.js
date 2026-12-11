// Genera los archivos de corte desde la terminal con el MISMO motor que el editor (sin navegador).
// Sirve para lotes y para que un agente de IA arme piezas a partir de un pedido (escribiendo el JSON del diseño).
//
// Uso:
//   node tools/generar.js <plantilla | diseño.laser.json> <carpeta-salida> [copias=N | llenar=1] [sep=2] [margen=5] [giro=90|45|0] [w=600] [h=400]
//   node tools/generar.js "Copa con cinta" salida/copa llenar=1   (o el tipo: Trofeo, Medalla…)
//   node tools/generar.js pedido.laser.json salida/pedido copias=10
// Sale una plancha acomodada por material: <carpeta>/<material>-plancha-N.svg y .dxf
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const ctx = { navigator: { userAgent: "node", appName: "node" }, console, atob: (s) => Buffer.from(s, "base64").toString("binary"), Uint8Array, Int32Array, ArrayBuffer, DataView, Math, JSON, Map, Set };
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
const load = (f) => vm.runInContext(fs.readFileSync(path.join(root, "app", f), "utf8"), ctx, { filename: f });
["vendor/opentype.min.js", "vendor/clipper.js", "js/fonts-data.js", "js/geom.js", "js/text.js", "js/render.js", "js/export.js",
  "js/nesting.js", "js/editor/shapes.js", "js/editor/model.js", "js/editor/plantillas.js"].forEach(load);
ctx.T.load();

const [fuente, out, ...kv] = process.argv.slice(2);
if (!fuente || !out) { console.log("Uso: node tools/generar.js <plantilla|diseño.laser.json> <carpeta> [copias=N|llenar=1] [sep=2] [margen=5] [giro=90] [w=600] [h=400]"); process.exit(1); }
let doc;
if (fs.existsSync(fuente)) doc = JSON.parse(fs.readFileSync(fuente, "utf8"));
else {
  const k = fuente.toLowerCase();
  const p = ctx.PLANTILLAS.find((t) => t.nombre.toLowerCase() === k) || ctx.PLANTILLAS.find((t) => t.tipo.toLowerCase().startsWith(k));
  if (!p) { console.error("No existe la plantilla", fuente, "· hay:", ctx.PLANTILLAS.map((t) => `${t.tipo}/${t.nombre}`).join(", ")); process.exit(1); }
  doc = p.crear();
}
doc.plancha = { ...(doc.plancha || {}) };
for (const s of kv) {
  const [k, v] = s.split("=");
  if (k === "w") doc.mesa.w = +v; else if (k === "h") doc.mesa.h = +v;
  else if (k === "llenar") doc.plancha.llenar = v === "1" || v === "true";
  else doc.plancha[k] = +v;
}
const n = ctx.NEST.todo(doc);
fs.mkdirSync(out, { recursive: true });
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
console.log(`${doc.nombre}: ${n.copias} ${n.copias === 1 ? "copia" : "copias"} · plancha ${n.W}×${n.H} mm`);
for (const g of n.grupos) g.hojas.forEach((h, i) => {
  const nombre = `${slug(ctx.R.MATERIALS[g.material].label)}-plancha-${i + 1}`;
  const lay = ctx.NEST.layoutDeHoja(h, n.W, n.H, nombre);
  fs.writeFileSync(path.join(out, nombre + ".svg"), ctx.E.toSVG(lay, { title: nombre }));
  fs.writeFileSync(path.join(out, nombre + ".dxf"), ctx.E.toDXF(lay));
  console.log(`  ${nombre}: ${h.items.length} piezas, ${Math.round(h.ext.uso * 100)}% de la plancha`);
});
for (const g of n.grupos) if (g.noEntran.length) console.log(`  aviso: ${g.noEntran.length} pieza(s) de ${g.material} no entran en la mesa`);
