// Empaqueta las fuentes de /fonts en app/js/fonts-data.js (base64), así la app
// funciona abriendo index.html con doble clic (sin servidor).
// Uso: node tools/build-fonts.js
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const FONTS = {
  "Montserrat ExtraBold": "Montserrat-ExtraBold.ttf",
  "Anton": "Anton-Regular.ttf",
  "Dancing Script": "DancingScript.ttf",
  "Pacifico": "Pacifico-Regular.ttf",
};

let out = "// Generado por tools/build-fonts.js — no editar a mano.\nwindow.FONT_DATA = {\n";
for (const [name, file] of Object.entries(FONTS)) {
  const b64 = fs.readFileSync(path.join(root, "fonts", file)).toString("base64");
  out += `  ${JSON.stringify(name)}: "${b64}",\n`;
}
out += "};\n";
fs.writeFileSync(path.join(root, "app/js/fonts-data.js"), out);
console.log("fonts-data.js:", (out.length / 1024).toFixed(0), "KB");
