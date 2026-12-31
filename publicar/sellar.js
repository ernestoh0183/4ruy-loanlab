"use strict";
// Escribe en index.html la huella de su propio código. El navegador solo ejecuta lo que coincide:
// aunque alguien lograra meter un script en la página, no correría. Se usa tras cada cambio.
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const ARCHIVO = path.join(__dirname, "..", "sitio", "index.html");

function sellado(html) {
  const t = html.replace(/\r\n/g, "\n");
  const huellas = (e) => [...t.matchAll(new RegExp("<" + e + "\\b[^>]*>([\\s\\S]*?)</" + e + ">", "g"))].map((m) => "'sha256-" + crypto.createHash("sha256").update(m[1]).digest("base64") + "'").join(" ");
  const regla = "default-src 'none'; script-src " + huellas("script") + "; style-src " + huellas("style") + "; img-src data:; base-uri 'none'; form-action 'none'";
  return t.replace(/(<meta http-equiv="Content-Security-Policy" content=")[^"]*(">)/, (_, a, b) => a + regla + b);
}
// Las mismas cabeceras que pone el servidor (ver instalar.sh)
const CABECERAS = {
  "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()", "Cross-Origin-Opener-Policy": "same-origin", "Cache-Control": "no-cache"
};
module.exports = { ARCHIVO, sellado, CABECERAS };
if (require.main === module) { fs.writeFileSync(ARCHIVO, sellado(fs.readFileSync(ARCHIVO, "utf8"))); console.log("Sellado"); }
