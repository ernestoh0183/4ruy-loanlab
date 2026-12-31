"use strict";
// Para ver la página en esta computadora con las mismas cabeceras del servidor: node publicar/servir.js
const http = require("node:http"), fs = require("node:fs");
const { ARCHIVO, sellado, CABECERAS } = require("./sellar");
const PUERTO = Number(process.env.PORT) || 8780;
http.createServer((req, res) => {
  if (!["/", "/index.html"].includes(req.url.split("?")[0])) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...CABECERAS });
  res.end(sellado(fs.readFileSync(ARCHIVO, "utf8")));
}).listen(PUERTO, "127.0.0.1", () => console.log("http://127.0.0.1:" + PUERTO + "/"));
