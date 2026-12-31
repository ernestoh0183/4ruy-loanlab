"use strict";
// Matriz de auditoría de la calculadora. Siempre los mismos casos, sin azar: node pruebas/matriz.js [área o nombre]
// Las cuentas se rehacen aparte, día por día y con enteros, y se comparan con el motor y con lo que sale en pantalla.
const { spawn } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), http = require("node:http");
const { ARCHIVO, sellado, CABECERAS } = require("../publicar/sellar");

const HTML = process.env.MATRIZ_HTML || ARCHIVO, SOLO = (process.argv[2] || "").toLowerCase(), PUERTO = Number(process.env.MATRIZ_PUERTO || 8781), CDP = PUERTO + 611, BASE = "http://127.0.0.1:" + PUERTO + "/";
const NAVEGADOR = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find((r) => fs.existsSync(r));
const fuente = fs.readFileSync(HTML, "utf8").replace(/\r\n/g, "\n"), partes = (e) => [...fuente.matchAll(new RegExp("<" + e + "\\b[^>]*>([\\s\\S]*?)</" + e + ">", "g"))].map((m) => m[1]);
const M = (() => { const m = { exports: {} }; new Function("module", partes("script")[0])(m); return m.exports; })();
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const puntos = [], punto = (area, nombre, hacer) => puntos.push({ area, nombre, hacer });
const igual = (a, b, que) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(que + ": sale " + JSON.stringify(a) + ", debe ser " + JSON.stringify(b)); };
const cierto = (v, que) => { if (!v) throw new Error(que); };
const vacio = (l, que) => { if (l.length) throw new Error(que + " (" + l.length + "): " + l.slice(0, 8).join(" · ")); };

/* ---------- Cuentas aparte ---------- */
const bisiesto = (a) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0, largo = (a, m) => [31, bisiesto(a) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
const redondea = (n, d) => (2n * n + d) / (2n * d); // mitad hacia arriba, sin decimales
function cuotaAparte(monto, tasa, meses) { // suma de los valores presentes, sin la fórmula cerrada
  let s = 0, f = 1; for (let k = 0; k < meses; k++) { f /= 1 + tasa / 120000; s += f; }
  return monto / s;
}
// Camina el calendario día por día sumando el interés de cada día
function aparte(p, abonos = []) {
  let [a, m, d] = p.fecha; const dia0 = d, pago = Math.round(cuotaAparte(p.monto, p.tasa, p.meses));
  let saldo = p.monto, junto = 0n, dias = 0, k = 0; const filas = [];
  while (saldo > 0) {
    junto += BigInt(saldo) * BigInt(p.tasa); dias++;
    if (++d > largo(a, m)) { d = 1; if (++m > 12) { m = 1; a++; } }
    if (d !== Math.min(dia0, largo(a, m))) continue;
    k++;
    const interes = Number(redondea(junto, 3650000n)), debia = saldo; let paga = Math.min(pago, saldo + interes); if (k === p.meses) paga = saldo + interes;
    saldo = saldo + interes - paga;
    let extra = 0; for (const x of abonos) if (x.mes === k || (k > x.mes && (x.cada === "mes" || (x.cada === "ano" && (k - x.mes) % 12 === 0)))) extra += x.monto;
    extra = Math.min(extra, saldo); saldo -= extra;
    filas.push({ mes: k, fecha: [a, m, d], dias, debia, interes, pago: paga, extra, saldo });
    junto = 0n; dias = 0;
  }
  const suma = (c) => filas.reduce((t, f) => t + f[c], 0);
  return { cuota: pago, filas, intereses: suma("interes"), extras: suma("extra"), total: suma("pago") + suma("extra"), meses: k, fin: filas[k - 1].fecha };
}
// Pagos partidos: primero se marcan en el calendario los días de pago y los cierres de mes; luego se camina día por día
const VECES = { quincena: 2, dos: 2, semana: 4 };
function aparteForma(p, abonos, forma) {
  let [a, m, d] = p.fecha; const dia0 = d, cierres = [0]; let n = 0;
  while (cierres.length <= p.meses) { n++; if (++d > largo(a, m)) { d = 1; if (++m > 12) { m = 1; a++; } } if (d === Math.min(dia0, largo(a, m))) cierres.push(n); }
  const dias = []; for (let x = 1; x <= n; x++) if (forma === "dos" ? x % 14 === 0 : forma === "semana" ? x % 7 === 0 : cierres.includes(x) || cierres.includes(x - 15)) dias.push(x);
  const parte = Math.ceil(Math.round(cuotaAparte(p.monto, p.tasa, p.meses)) / VECES[forma]), pagos = [];
  let saldo = p.monto, antes = 0;
  for (let i = 0; i < dias.length && saldo > 0; i++) {
    let junto = 0n; for (let x = antes; x < dias[i]; x++) junto += BigInt(saldo) * BigInt(p.tasa);
    const k = cierres.findIndex((c) => c >= dias[i]), interes = Number(redondea(junto, 3650000n)), paga = i === dias.length - 1 ? saldo + interes : Math.min(parte, saldo + interes);
    saldo += interes - paga; let extra = 0;
    if (i === dias.length - 1 || dias[i + 1] > cierres[k]) for (const x of abonos) if (x.mes === k || (k > x.mes && (x.cada === "mes" || (x.cada === "ano" && (k - x.mes) % 12 === 0)))) extra += x.monto;
    extra = Math.min(extra, saldo); saldo -= extra;
    pagos.push([k, dias[i], interes, paga, extra, saldo]); antes = dias[i];
  }
  return { parte, pagos, intereses: pagos.reduce((t, x) => t + x[2], 0), meses: pagos.at(-1)[0], fin: antes };
}
// Abonos de cualquier frecuencia con cualquier forma de pago: un solo paseo día por día
const PASO = { semana: (x) => x % 7 === 0, dos: (x) => x % 14 === 0, quincena: (x, c) => c.includes(x) || c.includes(x - 15), mes: (x, c) => c.includes(x) };
function aparteLibre(p, abonos = [], forma = "mes") {
  let [a, m, d] = p.fecha; const dia0 = d, cierres = [0], fechas = [p.fecha]; let n = 0;
  while (cierres.length <= p.meses) { n++; if (++d > largo(a, m)) { d = 1; if (++m > 12) { m = 1; a++; } } fechas.push([a, m, d]); if (d === Math.min(dia0, largo(a, m))) cierres.push(n); }
  const marca = (c) => { const r = new Uint8Array(n + 1); for (let x = 1; x <= n; x++) r[x] = PASO[c](x, cierres) ? 1 : 0; return r; }, dePago = marca(forma), ritmo = { semana: marca("semana"), dos: marca("dos"), quincena: marca("quincena") };
  const ultimo = dePago.lastIndexOf(1), parte = Math.ceil(Math.round(cuotaAparte(p.monto, p.tasa, p.meses)) / (VECES[forma] || 1)), pagos = [];
  let saldo = p.monto, junto = 0n, dado = 0, k = 1;
  for (let x = 1; x <= n && saldo > 0; x++) {
    if (x > cierres[k]) k++;
    junto += BigInt(saldo) * BigInt(p.tasa);
    let interes = 0, paga = 0; if (dePago[x]) { interes = Number(redondea(junto, 3650000n)); paga = x === ultimo ? saldo + interes : Math.min(parte, saldo + interes); saldo += interes - paga; junto = 0n; }
    let hoy = 0; for (const b of abonos) if (ritmo[b.cada] && ritmo[b.cada][x] && k >= b.mes) hoy += b.monto;
    if (dePago[x] && !dePago.subarray(x + 1, cierres[k] + 1).includes(1)) for (const b of abonos) if (!ritmo[b.cada] && (b.mes === k || (k > b.mes && (b.cada === "mes" || (b.cada === "ano" && (k - b.mes) % 12 === 0))))) hoy += b.monto;
    hoy = Math.min(hoy, saldo); saldo -= hoy; dado += hoy;
    if (dePago[x]) { pagos.push([k, x, interes, paga, dado, saldo]); dado = 0; }
    else if (!saldo) { interes = Number(redondea(junto, 3650000n)); pagos.push([k, x, interes, interes, dado, 0]); }
  }
  const suma = (c) => pagos.reduce((t, x) => t + x[c], 0);
  return { parte, pagos, intereses: suma(2), extras: suma(4), total: suma(3) + suma(4), meses: pagos.at(-1)[0], fin: fechas[pagos.at(-1)[1]], fechas };
}
// Refinanciar, aparte: se corta el paseo en el mes k y se empieza otro con lo que se debe ese día
function aparteRefi(p, abonos, forma, r) {
  const a = aparteLibre(p, abonos, forma), k = Math.min(r.mes, a.meses - 1), antes = a.pagos.filter((x) => x[0] <= k), luego = a.pagos.slice(antes.length), ult = antes.at(-1), siguen = [];
  for (const b of abonos) { if (VECES[b.cada]) siguen.push({ ...b, mes: b.mes > k ? b.mes - k : 1 }); else for (let m = k + 1; m <= k + 120; m++) if (m === b.mes || (m > b.mes && (b.cada === "mes" || (b.cada === "ano" && (m - b.mes) % 12 === 0)))) siguen.push({ monto: b.monto, mes: m - k, cada: "una" }); }
  const q = { monto: ult[5] + r.costos, tasa: r.tasa, meses: r.meses || p.meses - k, fecha: a.fechas[ult[1]] }, s = (l, c) => l.reduce((t, x) => t + x[c], 0), n = aparteLibre(q, siguen, forma);
  return { mes: k, veces: antes.length, fecha: q.fecha, debe: ult[5], monto: q.monto, sigue: { pago: a.parte, meses: a.meses - k, intereses: s(luego, 2), falta: s(luego, 3) + s(luego, 4), fin: a.fin }, cambio: { pago: n.parte, meses: n.meses, intereses: n.intereses, falta: n.total, fin: n.fin } };
}
const suya = (p, abonos) => M.plan({ monto: p.monto, tasa: p.tasa, meses: p.meses, inicio: M.deFecha(...p.fecha) }, abonos);
const enFecha = (n) => { const f = new Date(n * 86400000); return [f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate()]; };
const una = (monto, mes) => ({ monto: monto * 100, mes, cada: "una" });
const CASO = { monto: 2000000, tasa: 1500, meses: 66, fecha: [2027, 1, 15] }, ABONOS = [una(1000, 8), una(2000, 21)]; // el ejemplo con que abre la página
const MONTOS = [50000, 750050, 1234567, 2000000, 7500000, 25000000], TASAS = [0, 1, 399, 800, 1499, 2190, 2999, 3600], FECHAS = [[2027, 1, 15], [2027, 1, 31], [2028, 2, 29], [2026, 12, 30]];
const MEZCLAS = [[], ABONOS, [{ monto: 5000, mes: 1, cada: "mes" }], [{ monto: 150000, mes: 3, cada: "ano" }, una(700, 15)], [una(300, 1), una(300, 1), { monto: 2500, mes: 10, cada: "mes" }], [una(200000, 5)]];

/* ---------- Navegador ---------- */
let A, navegador, perfil, servidor;
const errores = [], pedidos = new Set();
const dolar = (c) => "$" + (c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), entero = (c) => "$" + Math.round(c / 100).toLocaleString("en-US");
const ME = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"], mesAno = (f) => ME[f[1] - 1] + " " + f[0];
const tiempo = (n) => [Math.floor(n / 12) && Math.floor(n / 12) + (n < 24 ? " año" : " años"), n % 12 && n % 12 + (n % 12 === 1 ? " mes" : " meses")].filter(Boolean).join(" y ");
const enlace = (p, abonos = [], mas = "") => BASE + "#monto=" + p.monto / 100 + "&apr=" + p.tasa / 100 + "&meses=" + p.meses + "&fecha=" + p.fecha.map((x) => String(x).padStart(2, "0")).join("-") + "&abonos=" + abonos.map((a) => a.monto / 100 + "-" + a.mes + "-" + a.cada).join(",") + mas;
const UTIL = `window.q = (s) => document.querySelector(s); window.tx = (s) => { const e = q(s); return e ? e.textContent : null; };
window.pon = (e, v) => { e = typeof e === "string" ? q(e) : e; e.focus(); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); };
window.sale = (e, v) => { pon(e, v); (typeof e === "string" ? q(e) : e).dispatchEvent(new Event("change", { bubbles: true })); };
window.ve = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
window.resumen = () => [tx("#cuota"), ...[...document.querySelectorAll("#resumen tbody tr")].map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent))];`;
async function conectar(url) {
  const ws = new WebSocket(url); await new Promise((r) => { ws.onopen = r; });
  let n = 0; const p = {}, manda = (method, params = {}) => new Promise((r) => { p[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (p[d.id]) { p[d.id](d.result || d); delete p[d.id]; }
    else if (d.method === "Runtime.exceptionThrown") errores.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    else if (d.method === "Log.entryAdded" && d.params.entry.level === "error") errores.push(d.params.entry.text);
    else if (d.method === "Network.requestWillBeSent") pedidos.add(d.params.request.url);
    else if (d.method === "Page.javascriptDialogOpening") { errores.push("Ventana: " + d.params.message); manda("Page.handleJavaScriptDialog", { accept: true }); }
  };
  for (const x of ["Page", "Runtime", "Log", "Network"]) await manda(x + ".enable");
  const corre = async (js) => { const r = await manda("Runtime.evaluate", { expression: "(async()=>{" + js + "})()", awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  return {
    manda, corre, cerrar: () => ws.close(),
    ir: async (u) => { await manda("Page.navigate", { url: "about:blank" }); await manda("Page.navigate", { url: u }); for (let i = 0; !(await corre("return Boolean(document.querySelector('#gPartes svg, #gRefi svg, #cajaRefi[hidden]') && document.readyState === 'complete')").catch(() => false)); i++) { if (i > 80) throw new Error("No cargó"); await espera(60); } await corre(UTIL + "await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))"); },
    medida: (width, height = 900) => manda("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }),
    clic: async (x, y) => { for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await manda("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); },
    tecla: async (key, code) => { for (const type of ["keyDown", "keyUp"]) await manda("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code }); },
    texto: (text) => manda("Input.insertText", { text })
  };
}
const debeVerse = (b, c) => [dolar(b.cuota), ...(c ? [["intereses"], ["total"]].map(([k]) => [dolar(b[k]), dolar(c[k])]) : [[dolar(b.intereses)], [dolar(b.total)]]), c ? [tiempo(b.meses), tiempo(c.meses)] : [tiempo(b.meses)], c ? [mesAno(b.fin), mesAno(c.fin)] : [mesAno(b.fin)]];
const pantalla = async (p, abonos, que) => { const b = aparte(p), c = abonos.length ? aparte(p, abonos) : null; igual(await A.corre("return resumen()"), debeVerse(b, c && c.extras ? c : null), que); return { b, c }; };

/* ---------- Cálculo ---------- */
punto("Cálculo", "Pago mensual en 5,520 combinaciones, contra la suma de valores presentes", () => { let n = 0; const mal = []; for (const m of MONTOS) for (const t of TASAS) for (let k = 6; k <= 120; k++) { n++; if (Math.abs(M.cuota(m, t, k) - cuotaAparte(m, t, k)) > .5001) mal.push([m, t, k]); } igual(n, 5520, "Casos"); vacio(mal, "Pagos distintos"); });
punto("Cálculo", "Cifras publicadas: Spectra ($143.47 y su calculadora) y tablas comunes", () => {
  igual([M.cuota(1000000, 1200, 120), M.cuota(1000000, 800, 120), M.cuota(2000000, 500, 60), M.cuota(2500000, 600, 72)], [14347, 12133, 37742, 41432], "Pagos");
  const p = { monto: 1000000, tasa: 800, meses: 120, fecha: [2026, 12, 29] }, b = suya(p), c = suya(p, [{ monto: 5000, mes: 1, cada: "mes" }]); // Spectra: 171, ahorro 1,851, interés 2,708, marzo 2033
  igual([Math.round((c.cuota + 5000) / 100), enFecha(c.fin).slice(0, 2)], [171, [2033, 3]], "Pago y mes final");
  cierto(Math.abs(c.intereses - 270800) < 500 && Math.abs(b.intereses - c.intereses - 185100) < 500, "Interés " + c.intereses + ", ahorro " + (b.intereses - c.intereses));
});
punto("Cálculo", "Saldo diario: 13,824 planes día por día, cada renglón idéntico", () => {
  let n = 0; const mal = [];
  for (const monto of MONTOS) for (const tasa of TASAS) for (const meses of [6, 12, 24, 36, 47, 48, 60, 66, 72, 84, 96, 120]) for (const fecha of FECHAS) for (const ab of MEZCLAS) {
    n++; const p = { monto, tasa, meses, fecha }, a = aparte(p, ab), b = suya(p, ab);
    const f = b.filas.map((x) => ({ mes: x.mes, fecha: enFecha(x.fecha), dias: x.dias, debia: x.debia, interes: x.interes, pago: x.pago, extra: x.extra, saldo: x.saldo }));
    if (JSON.stringify(f) !== JSON.stringify(a.filas) || b.intereses !== a.intereses || b.total !== a.total || b.meses !== a.meses || b.extras !== a.extras) mal.push(JSON.stringify([p, ab]));
  }
  igual(n, 13824, "Casos"); vacio(mal, "Planes distintos");
});
punto("Cálculo", "Pagos partidos: 5,184 planes día por día, cada pago idéntico", () => {
  let n = 0; const mal = [];
  for (const forma of Object.keys(VECES)) for (const monto of MONTOS) for (const tasa of TASAS) for (const meses of [6, 47, 66, 120]) for (const fecha of FECHAS.slice(0, 3)) for (const ab of [MEZCLAS[0], MEZCLAS[1], MEZCLAS[4]]) {
    n++; const p = { monto, tasa, meses, fecha }, a = aparteForma(p, ab, forma), inicio = M.deFecha(...fecha), b = M.plan({ monto, tasa, meses, inicio, forma }, ab);
    if (JSON.stringify(b.pagos.map((x) => [x.mes, x.fecha - inicio, x.interes, x.pago, x.extra, x.saldo])) !== JSON.stringify(a.pagos) || b.pago !== a.parte || b.intereses !== a.intereses || b.total !== monto + a.intereses || b.meses !== a.meses || b.fin - inicio !== a.fin) mal.push(JSON.stringify([forma, p, ab]));
    else if (b.filas.some((f, i) => { const g = b.pagos.filter((x) => x.mes === i + 1), s = (c) => g.reduce((t, x) => t + x[c], 0); return f.mes !== i + 1 || f.veces !== g.length || f.debia !== g[0].debia || f.saldo !== g.at(-1).saldo || ["interes", "pago", "capital", "extra", "dias"].some((c) => f[c] !== s(c)); })) mal.push("mes " + JSON.stringify([forma, p]));
  }
  igual(n, 5184, "Casos"); vacio(mal, "Planes distintos");
});
punto("Cálculo", "Pagos partidos: nunca van atrasados con el banco, no salen peor y mientras más seguido, mejor", () => {
  const mal = [];
  for (const monto of [500000, 2000000]) for (const tasa of [0, 799, 1500, 3600]) for (const meses of [6, 36, 66, 120]) for (const fecha of FECHAS) {
    const p = { monto, tasa, meses, inicio: M.deFecha(...fecha) }, mes = M.plan(p, []), r = {};
    for (const forma of Object.keys(VECES)) {
      const f = r[forma] = M.plan({ ...p, forma }, []); let da = 0, i = 0;
      mes.filas.slice(0, f.meses - 1).forEach((x, k) => { while (i < f.pagos.length && f.pagos[i].fecha <= x.fecha) da += f.pagos[i++].pago; if (da < mes.cuota * (k + 1)) mal.push("atrasado " + [forma, monto, tasa, meses, k + 1]); });
      if (f.intereses > mes.intereses + 5 || f.fin > mes.fin) mal.push("peor " + [forma, monto, tasa, meses]);
    }
    if (r.dos.intereses > r.quincena.intereses + 5 || r.semana.intereses > r.dos.intereses + 25) mal.push("orden " + [monto, tasa, meses]);
  }
  vacio(mal, "Falla");
  const f = (forma) => { const x = M.plan({ monto: 3e6, tasa: 1000, meses: 66, inicio: M.deFecha(2027, 1, 15), forma }, []), ano = x.pagos.filter((q) => q.fecha <= M.deFecha(2028, 1, 14)).length; return ano; };
  igual([f("mes"), f("quincena"), f("dos"), f("semana")], [11, 23, 26, 52], "Pagos en 364 días");
});
const RITMO = [[{ monto: 2500, mes: 1, cada: "semana" }], [{ monto: 5000, mes: 3, cada: "dos" }, una(900, 5)], [{ monto: 7550, mes: 2, cada: "quincena" }, { monto: 60000, mes: 4, cada: "ano" }], [{ monto: 1000, mes: 1, cada: "semana" }, { monto: 2000, mes: 1, cada: "dos" }, { monto: 3000, mes: 1, cada: "quincena" }, { monto: 4000, mes: 1, cada: "mes" }], [{ monto: 900000, mes: 2, cada: "semana" }]];
punto("Cálculo", "Abonos semanales, cada 2 semanas y dos veces al mes: 3,840 planes día por día con las 4 formas de pago", () => {
  let n = 0; const mal = [];
  for (const forma of ["mes", ...Object.keys(VECES)]) for (const monto of [50000, 1234567, 2000000, 25000000]) for (const tasa of [0, 399, 1500, 3600]) for (const meses of [6, 47, 66, 120]) for (const fecha of FECHAS.slice(0, 3)) for (const ab of RITMO) {
    n++; const p = { monto, tasa, meses, fecha }, a = aparteLibre(p, ab, forma), inicio = M.deFecha(...fecha), b = M.plan({ monto, tasa, meses, inicio, forma }, ab);
    if (JSON.stringify(b.pagos.map((x) => [x.mes, x.fecha - inicio, x.interes, x.pago, x.extra, x.saldo])) !== JSON.stringify(a.pagos) || b.intereses !== a.intereses || b.total !== a.total || b.extras !== a.extras || b.meses !== a.meses || JSON.stringify(enFecha(b.fin)) !== JSON.stringify(a.fin)) mal.push(JSON.stringify([forma, p, ab]));
    else if (b.filas.some((f, i) => { const g = b.pagos.filter((x) => x.mes === i + 1), s = (c) => g.reduce((t, x) => t + x[c], 0); return f.mes !== i + 1 || f.veces !== g.length || f.debia !== g[0].debia || f.saldo !== g.at(-1).saldo || ["interes", "pago", "capital", "extra", "golpe", "dias"].some((c) => f[c] !== s(c)); })) mal.push("mes " + JSON.stringify([forma, p]));
  }
  igual(n, 3840, "Casos"); vacio(mal, "Planes distintos");
  for (const ab of MEZCLAS) for (const forma of ["mes", "dos"]) { const x = aparteLibre(CASO, ab, forma), y = forma === "mes" ? aparte(CASO, ab) : aparteForma(CASO, ab, forma); igual([x.intereses, x.meses], [y.intereses, y.meses], "Las tres cuentas aparte coinciden"); }
  const f = (cada, monto) => M.plan({ ...CASO, inicio: M.deFecha(...CASO.fecha) }, [{ monto, mes: 1, cada }]).extras, cuantos = (cada) => { const x = M.plan({ monto: 25e6, tasa: 1000, meses: 66, inicio: M.deFecha(2027, 1, 15) }, [{ monto: 100, mes: 1, cada }]); return x.filas.slice(0, 12).reduce((t, y) => t + y.extra, 0) / 100; };
  igual(["semana", "dos", "quincena", "mes"].map(cuantos), [52, 26, 24, 12], "Abonos en un año"); cierto(f("semana", 2500) > 0, "Extras");
});
punto("Cálculo", "Refinanciar: 6,480 cambios de préstamo contra cuentas aparte", () => {
  let n = 0; const mal = [];
  for (const [forma, ab] of [["mes", []], ["mes", ABONOS], ["dos", RITMO[1]], ["semana", MEZCLAS[3]], ["quincena", RITMO[2]]]) for (const monto of [750050, 2000000]) for (const tasa of [0, 1500, 2999]) for (const meses of [12, 66, 120]) for (const fecha of FECHAS.slice(0, 2)) for (const mes of [1, 6, 13]) for (const nueva of [0, 990, 2190]) for (const plazo of [0, 72]) for (const costos of [0, 49900]) {
    n++; const p = { monto, tasa, meses, fecha }, r = { mes, tasa: nueva, meses: plazo, costos }, a = aparteRefi(p, ab, forma, r), b = M.refinanciar({ monto, tasa, meses, inicio: M.deFecha(...fecha), forma }, ab, r), l = (x) => ({ ...x, fin: enFecha(x.fin) });
    if (JSON.stringify({ mes: b.mes, veces: b.veces, fecha: enFecha(b.fecha), debe: b.debe, monto: b.monto, sigue: l(b.sigue), cambio: l(b.cambio) }) !== JSON.stringify(a)) mal.push(JSON.stringify([forma, p, r]));
  }
  igual(n, 6480, "Casos"); vacio(mal, "Distintos");
});
punto("Cálculo", "Refinanciar igual no cambia nada; con menos interés ahorra y con más, cuesta", () => {
  const mal = [];
  for (const monto of [500000, 2000000]) for (const tasa of [399, 1500, 2999]) for (const meses of [12, 66, 120]) for (let mes = 1; mes < meses; mes += 7) {
    const p = { monto, tasa, meses, inicio: M.deFecha(2027, 1, 15) }, f = (t2) => { const x = M.refinanciar(p, [], { mes, tasa: t2, meses: 0, costos: 0 }); return x.sigue.falta - x.cambio.falta; };
    if (Math.abs(f(tasa)) > Math.max(1500, monto * tasa / 3650000 * 15) || !(f(Math.max(0, tasa - 300)) >= f(tasa) && f(tasa) >= f(tasa + 300))) mal.push([monto, tasa, meses, mes, f(tasa)]);
  }
  vacio(mal, "Raro"); igual(M.refinanciar({ monto: 50000, tasa: 0, meses: 6, inicio: 20000 }, [una(5000, 1)], { mes: 3, tasa: 0, meses: 0, costos: 0 }), null, "Ya pagado");
});
punto("Cálculo", "Todo cuadra: capital + abonos = préstamo, termina en cero y cada pago baja la deuda", () => {
  const mal = [];
  for (const monto of MONTOS) for (const tasa of TASAS) for (let meses = 6; meses <= 120; meses++) for (const ab of [[], ABONOS]) {
    const p = suya({ monto, tasa, meses, fecha: [2027, 1, 31] }, ab), s = (c) => p.filas.reduce((t, f) => t + f[c], 0);
    if (s("capital") + s("extra") !== monto || p.total !== s("pago") + s("extra") || p.filas.at(-1).saldo !== 0 || p.meses > meses || p.filas.some((f) => f.capital <= 0 || f.saldo < 0 || f.interes < 0)) mal.push([monto, tasa, meses]);
  }
  vacio(mal, "No cuadra");
});
punto("Cálculo", "El caso de siempre: $1,000 en el mes 8 y $2,000 trece meses después", () => {
  const b = aparte(CASO), c = aparte(CASO, ABONOS), s = suya(CASO, ABONOS);
  igual([s.cuota, suya(CASO).intereses, s.intereses, s.meses], [44681, 948903, 729430, 55], "Cifras fijas"); igual([b.intereses, c.intereses, c.meses], [948903, 729430, 55], "Aparte");
  igual([s.filas[7].extra, s.filas[20].extra, s.filas.filter((f) => f.extra).length], [100000, 200000, 2], "Abonos");
});
punto("Cálculo", "Abonar nunca sale peor, y mientras antes, más ahorra", () => {
  const mal = [];
  for (const tasa of [399, 1500, 3600]) for (const meses of [12, 66, 120]) { let previo = Infinity; const p = { monto: 2000000, tasa, meses, fecha: [2027, 1, 15] }, b = suya(p).intereses; for (let m = 1; m <= meses; m++) { const a = b - suya(p, [una(1000, m)]).intereses; if (a < -2 || a > previo + 2) mal.push([tasa, meses, m, a, previo]); previo = a; } }
  vacio(mal, "Ahorro raro");
});
punto("Cálculo", "Fechas: fin de mes, febrero y bisiestos", () => {
  igual([1, 2, 3, 13, 14, 25].map((k) => enFecha(M.sumarMeses(M.deFecha(2027, 1, 31), k))), [[2027, 2, 28], [2027, 3, 31], [2027, 4, 30], [2028, 2, 29], [2028, 3, 31], [2029, 2, 28]], "Del 31");
  igual(enFecha(M.sumarMeses(M.deFecha(2028, 2, 29), 12)), [2029, 2, 28], "Del 29 de febrero"); igual(enFecha(M.sumarMeses(M.deFecha(2026, 12, 30), 2)), [2027, 2, 28], "Cambio de año");
});
punto("Cálculo", "Sin interés (0%): se paga lo prestado y ni un centavo más", () => { for (const m of MONTOS) for (let k = 6; k <= 120; k += 7) { const p = suya({ monto: m, tasa: 0, meses: k, fecha: [2027, 1, 15] }, [una(10, 2)]); igual([p.intereses, p.total], [0, m], "0%"); } });
punto("Cálculo", "Terminar antes: el abono sugerido alcanza y con un dólar menos no", () => {
  const mal = [];
  for (const tasa of [0, 990, 1500, 3600]) for (const meses of [12, 66, 120]) for (const ab of [[], ABONOS]) for (let meta = 1; meta < meses; meta += 5) {
    const p = { monto: 2000000, tasa, meses, inicio: M.deFecha(2027, 1, 15) }, d = M.abonoPara(p, ab, meta), fin = (x) => aparte({ ...p, fecha: [2027, 1, 15] }, ab.concat(x ? { monto: x * 100, mes: 1, cada: "mes" } : [])).meses;
    if (fin(d) > meta || (d && fin(d - 1) <= meta)) mal.push([tasa, meses, meta, d]);
  }
  vacio(mal, "Sugerencias malas");
});
punto("Cálculo", "Lo escrito: 45 entradas buenas, raras y maliciosas", () => {
  const D = M.leer.dinero, P = M.leer.tasa, E = M.leer.entero, Y = M.leer.anos, F = M.leer.fecha;
  const casos = [[D, "20,000", 2000000], [D, "$ 20,000.50", 2000050], [D, "20000.", 2000000], [D, "0", 0], [D, "", null], [D, "-5", null], [D, "1e5", null], [D, "0x10", null], [D, "20.000,50", null], [D, "abc", null], [D, "1.234", null], [D, "9999999999", 999999999900], [D, "NaN", null], [D, "Infinity", null], [D, "<b>1</b>", null], [D, "1;alert(1)", null], [D, "٣", null],
    [P, "15", 1500], [P, "15%", 1500], [P, "15,5", 1550], [P, "15.99", 1599], [P, ".5", 50], [P, "7.", 700], [P, "14.995", 1500], [P, "", null], [P, "-1", null], [P, "1..2", null], [P, "1e1", null], [P, "%", null], [P, "15 5", null],
    [E, "66", 66], [E, " 8 ", 8], [E, "6.5", null], [E, "", null], [E, "-3", null], [E, "1000", null], [Y, "5.5", 66], [Y, "5,5", 66], [Y, "3", 36], [Y, "x", null], [F, "2027-02-29", null], [F, "2028-02-29", M.deFecha(2028, 2, 29)], [F, "2027-13-01", null], [F, "27-1-1", null], [F, "'; DROP TABLE", null]];
  igual(casos.length, 45, "Casos"); vacio(casos.filter(([f, t, r]) => f(t) !== r).map(([f, t]) => t + " → " + f(t)), "Mal leídos");
});

/* ---------- Uso ---------- */
punto("Uso", "¿Cada cuánto pagas?: cada opción cambia pago, frase, resumen, gráfico, tabla y enlace", async () => {
  const NOMBRE = { quincena: "dos veces al mes", dos: "cada 2 semanas", semana: "cada semana" }, m8 = (n) => (n === 1 ? "1 mes" : n + " meses");
  for (const ab of [[], ABONOS]) {
    await A.ir(enlace(CASO, ab)); await A.corre('q("#detalle").open = true; await new Promise(r => setTimeout(r, 60))');
    const base = aparte(CASO), mes = aparte(CASO, ab);
    for (const forma of Object.keys(VECES)) {
      const c = aparteForma(CASO, ab, forma), menos = base.meses - c.meses;
      const r = await A.corre('q(\'#formas input[value="' + forma + '"]\').click(); await new Promise(r => setTimeout(r, 40)); return { cifra: tx("#cuota"), frase: tx("#frase"), res: resumen().slice(1, 4), filas: document.querySelectorAll("#tabla tbody tr").length, ult: q("#tabla tbody tr:last-child").lastElementChild.textContent, ley: document.querySelectorAll("#leySaldo li").length, op: [...document.querySelectorAll("#formas label")].map((l) => [l.children[2].textContent, l.lastChild.textContent]), cuenta: tx("#cuentaMes") }');
      igual([r.cifra, r.res], [dolar(c.parte), [[dolar(base.intereses), dolar(c.intereses)], [dolar(base.total), dolar(CASO.monto + c.intereses)], [tiempo(base.meses), tiempo(c.meses)]]], "Resultado " + forma);
      igual(r.frase, "Pagando " + NOMBRE[forma] + (ab.length ? " y con tus abonos" : "") + (menos ? " terminas " + m8(menos) + " antes y ahorras " : " ahorras ") + entero(base.intereses - c.intereses) + " de intereses.", "Frase");
      igual([r.filas, r.ult, r.ley], [c.pagos.length, "$0.00", 2], "Tabla y leyenda");
      Object.keys(VECES).forEach((f, i) => { const x = aparteForma(CASO, ab, f), n = mes.meses - x.meses; igual(r.op[i + 1][0], dolar(x.parte), "Pago de " + f); cierto(r.op[i + 1][1].endsWith((n ? "terminas " + m8(n) + " antes y ahorras " : "ahorras ") + entero(mes.intereses - x.intereses)), "Efecto de " + f + ": " + r.op[i + 1][1]); });
      const g = c.pagos.filter((x) => x[0] === 8); cierto(r.cuenta.includes("Interés del mes: " + dolar(g.reduce((t, x) => t + x[2], 0))), "Cuenta del mes: " + r.cuenta);
    }
  }
  await A.corre('window.prompt = () => null; q("#compartir").click(); await new Promise(r => setTimeout(r, 80))'); const u = await A.corre("return location.href"); cierto(/&pago=semana/.test(u), "Enlace: " + u);
  const antes = await A.corre("return resumen()"); await A.ir(u); igual(await A.corre("return resumen()"), antes, "Al abrir el enlace");
  await A.ir(enlace(CASO, [], "&pago=constructor")); igual(await A.corre('return [q("#formas :checked").value, tx("#cuotaRotulo")]'), ["mes", "Tu pago mensual"], "Forma inventada en el enlace");
  await A.ir(enlace({ ...CASO, tasa: 0 }, [], "&pago=quincena")); igual(await A.corre('return tx("#frase")'), "Pagando dos veces al mes pagas lo mismo: no hay intereses que ahorrar.", "0%");
});
punto("Uso", "Al abrir se entiende: ejemplo cargado, cifras exactas y frase del ahorro", async () => {
  await A.ir(enlace(CASO, ABONOS)); const { b, c } = await pantalla(CASO, ABONOS, "Resumen");
  igual(await A.corre('return tx("#frase")'), "Con tus abonos terminas 11 meses antes y ahorras " + entero(b.intereses - c.intereses) + " de intereses.", "Frase");
  await A.ir(BASE); igual(await A.corre('return [q("#monto").value, q("#tasa").value, q("#plazo").value, document.querySelectorAll(".abono").length, q("html").lang, q("#inicio").value === new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)]'), ["20,000", "15", "66", 2, "es", true], "De entrada");
});
punto("Uso", "Pantalla contra cuentas aparte en 60 préstamos", async () => {
  for (const monto of [50000, 1234567, 25000000]) for (const tasa of [0, 799, 1500, 3600]) for (const meses of [6, 13, 48, 66, 120]) { const p = { monto, tasa, meses, fecha: [2027, 1, 31] }, ab = MEZCLAS[(meses + tasa / 100) % 5 | 0]; await A.corre("location.hash = " + JSON.stringify(new URL(enlace(p, ab)).hash) + "; await new Promise(r => setTimeout(r, 25))"); await pantalla(p, ab, JSON.stringify([monto, tasa, meses, ab])); }
});
punto("Uso", "66 meses escribiendo con teclado, en años, con botones y con la barra", async () => {
  await A.ir(enlace({ ...CASO, meses: 48 })); await A.corre('q("#plazo").focus(); q("#plazo").select()'); await A.texto("6"); await A.texto("6");
  await pantalla(CASO, [], "Escrito"); igual(await A.corre('return [tx("#plazoIgual"), q("#plazoR").value, q("#plazos [aria-pressed=true]").textContent]'), ["5 años y 6 meses", "66", "66"], "Meses");
  await A.corre('q("#uAnos").click()'); igual(await A.corre('return [q("#plazo").value, tx("#plazoIgual"), tx("#plazoU")]'), ["5.5", "66 meses", "años"], "En años"); await pantalla(CASO, [], "Cambiar la unidad no cambia el préstamo");
  await A.corre('sale("#plazo", "4")'); await pantalla({ ...CASO, meses: 48 }, [], "4 años"); await A.corre('q("#uMeses").click(); q("#plazos").children[4].click()'); await pantalla({ ...CASO, meses: 72 }, [], "Botón 72");
  await A.corre('pon("#plazoR", 67)'); await pantalla({ ...CASO, meses: 67 }, [], "Barra"); await A.corre('pon("#montoR", 31500); pon("#tasaR", 9.25)'); await pantalla({ ...CASO, monto: 3150000, tasa: 925, meses: 67 }, [], "Barras");
});
punto("Uso", "Fuera de rango o mal escrito: avisa, corrige y nunca muestra basura", async () => {
  await A.ir(enlace(CASO));
  for (const [id, v, queda, aviso] of [["monto", "999999", "250,000", "Lo máximo es $250,000."], ["monto", "3", "500", "Lo mínimo es $500."], ["monto", "hola", "500", "Escribe solo números."], ["tasa", "90", "36", "Lo máximo es 36%."], ["plazo", "300", "120", "Lo máximo es 120 meses."], ["plazo", "2", "6", "Lo mínimo es 6 meses."], ["plazo", "", "6", ""]]) { await A.corre(`sale("#${id}", ${JSON.stringify(v)})`); igual(await A.corre(`return [q("#${id}").value, tx("#${id}Aviso")]`), [queda, aviso], id + " " + v); }
  await A.corre('sale("#monto", "20000")'); igual(await A.corre('return [q("#monto").value, tx("#montoAviso"), q("#monto").hasAttribute("aria-invalid")]'), ["20,000", "", false], "Se limpia");
  const antes = await A.corre('return tx("#cuota")'); await A.corre('pon("#monto", "12x")'); igual(await A.corre('return [tx("#cuota"), q("#monto").getAttribute("aria-invalid")]'), [antes, "true"], "A medias conserva la última cifra buena");
});
punto("Uso", "Abonos: agregar, una vez, cada mes, cada año, quitar y avisos", async () => {
  await A.ir(enlace(CASO)); await A.corre('q("#masAbono").click()'); igual(await A.corre('return [document.querySelectorAll(".abono").length, document.activeElement === q(".abono input")]'), [1, true], "Agregar");
  const cel = (n, i) => `document.querySelectorAll(".abono")[${n}].querySelectorAll("input, select")[${i}]`;
  await A.corre(`sale(${cel(0, 0)}, "1000"); sale(${cel(0, 2)}, "8"); q("#masAbono").click(); sale(${cel(1, 0)}, "2,000"); sale(${cel(1, 2)}, "21")`); await pantalla(CASO, ABONOS, "Dos abonos");
  igual(await A.corre('return [...document.querySelectorAll(".abono .nota")].map((x) => x.textContent)'), ["Cae en sept 2027.", "Cae en oct 2028. Son 13 meses después del anterior."], "Notas");
  for (const cada of ["mes", "ano"]) { await A.corre(`${cel(1, 1)}.value = "${cada}"; ${cel(1, 1)}.dispatchEvent(new Event("change"))`); await pantalla(CASO, [ABONOS[0], { ...ABONOS[1], cada }], cada); }
  await A.corre(`${cel(1, 1)}.value = "una"; ${cel(1, 1)}.dispatchEvent(new Event("change")); sale(${cel(1, 2)}, "64")`); igual(await A.corre('return document.querySelectorAll(".abono .nota")[1].textContent'), "No hace falta: el préstamo ya terminó en el mes 62.", "Tarde");
  await A.corre(`sale(${cel(1, 2)}, "60"); sale(${cel(1, 0)}, "50000")`); cierto(/ya terminas de pagar/.test(await A.corre('return document.querySelectorAll(".abono .nota")[1].textContent')), "No avisa que sobra");
  await A.corre('document.querySelectorAll(".quitar")[1].click()'); await pantalla(CASO, [ABONOS[0]], "Quitar uno"); await A.corre('q("#sinAbonos").click()'); await pantalla(CASO, [], "Quitar todos");
  for (let i = 0; i < 10; i++) await A.corre('q("#masAbono").click()'); igual(await A.corre('return [document.querySelectorAll(".abono").length, q("#masAbono").hidden]'), [10, true], "Tope");
});
punto("Uso", "Mes por mes: los 66 meses, su interés, su cuenta diaria y su saldo", async () => {
  await A.ir(enlace(CASO, ABONOS)); const c = aparte(CASO, ABONOS), b = aparte(CASO), mal = [];
  const v = await A.corre('const r = []; for (let k = 1; k <= 66; k++) { pon("#mira", k); r.push([tx("#miraRotulo"), [...document.querySelectorAll("#partesMes b")].map((x) => x.textContent), tx("#cuentaMes")]); } return r');
  v.forEach(([rot, n, cuenta], i) => { const f = c.filas[i], debe = f ? [dolar(f.interes), dolar(f.pago - f.interes), ...(f.extra ? [dolar(f.extra)] : []), dolar(f.saldo)] : [], frase = f ? `Debías ${dolar(f.debia)}. Al 15% anual, son ${dolar(f.debia * 1500 / 3650000)} de interés por día. En ${f.dias} días: ${dolar(f.interes)}.` : "Ya no debes nada: terminaste en el mes 55."; if (JSON.stringify(n) !== JSON.stringify(debe) || cuenta !== frase || rot !== `Mes ${i + 1} de 66 (${mesAno(b.filas[i].fecha)})`) mal.push(i + 1 + ": " + JSON.stringify([rot, n, cuenta])); });
  vacio(mal, "Meses mal");
});
punto("Uso", "Tocar los gráficos elige ese mes; el globo da los dos saldos", async () => {
  await A.medida(1366); await A.ir(enlace(CASO, ABONOS)); const b = aparte(CASO), c = aparte(CASO, ABONOS);
  for (const [g, k] of [["gSaldo", 21], ["gSaldo", 60], ["gPartes", 30]]) {
    const [x, y] = await A.corre(`q("#${g}").scrollIntoView({ block: "center" }); const l = document.querySelectorAll("#${g} text.nMes"), e = [...l].find((t) => t.textContent === "${k}").getBoundingClientRect(), s = q("#${g} svg").getBoundingClientRect(); return [e.x + e.width / 2 ${g === "gPartes" ? "- 4" : ""}, s.y + 80]`);
    await A.clic(x, y); await espera(60); cierto((await A.corre('return tx("#miraRotulo")')).startsWith("Mes " + k + " de"), g + " " + k + " → " + await A.corre('return tx("#miraRotulo")'));
    if (g === "gSaldo") igual(await A.corre('return [q(".globo").hidden, ...[...document.querySelectorAll(".globo div b")].map((e) => e.textContent)]'), [false, dolar(c.filas[k - 1] ? c.filas[k - 1].saldo : 0), dolar(b.filas[k - 1].saldo)], "Globo " + k);
  }
});
punto("Uso", "Comparar 2 o 3 tasas, con otro plazo, contra cuentas aparte", async () => {
  await A.ir(enlace(CASO, ABONOS, "&otras=9.9-66,21.9-72")); const leer = () => A.corre('return [...document.querySelectorAll("#opciones .opcion")].map((d) => [...d.querySelectorAll("dd, .contra")].map((x) => x.textContent))'), base = aparte(CASO);
  const debe = (o) => { const p = aparte({ ...CASO, ...o }), d = p.intereses - base.intereses; return [dolar(p.cuota), dolar(p.intereses), dolar(p.total), !o ? "Es el préstamo que pusiste arriba." : "Pagas " + entero(Math.abs(d)) + (d > 0 ? " más" : " menos") + " de intereses que en tu préstamo."]; };
  igual(await leer(), [debe(), debe({ tasa: 990 }), debe({ tasa: 2190, meses: 72 })], "Tres"); igual(await A.corre('return [...document.querySelectorAll("#barras .tira b")].map((x) => x.textContent)'), [CASO, { ...CASO, tasa: 990 }, { ...CASO, tasa: 2190, meses: 72 }].map((p) => entero(aparte(p).total)), "Barras");
  await A.corre('sale("#otraT1", "18.5"); sale("#otraM1", "60")'); igual((await leer())[1], debe({ tasa: 1850, meses: 60 }), "Cambiada");
  await A.corre('document.querySelectorAll("#opciones .quitar")[1].click()'); igual((await leer()).length, 2, "Dos"); await A.corre('q("#masOpcion").click()'); igual((await leer())[2], debe({ tasa: 2000 }), "Otra");
  await A.corre('sale("#plazo", "48")'); igual(await A.corre('return [q("#otraM1").value, q("#otraM2").value]'), ["60", "48"], "Solo sigue el plazo la que era igual");
  const anchos = await A.corre('return [...document.querySelectorAll("#barras .tira")].map((t) => [...t.children].slice(0, 2).map((x) => x.getBoundingClientRect().width))'), tot = [aparte({ ...CASO, meses: 48 }), aparte({ ...CASO, tasa: 1850, meses: 60 }), aparte({ ...CASO, tasa: 2000, meses: 48 })]; anchos.forEach(([a, i], n) => cierto(Math.abs(i / a - tot[n].intereses / 2000000) < .004, "Barra " + n + " no es proporcional"));
});
punto("Uso", "Terminar antes: el botón agrega el abono y se cumple la meta", async () => {
  await A.ir(enlace(CASO)); await A.corre('pon("#meta", 40)'); const frase = await A.corre('return tx("#metaFrase")'), d = Number(/\$([\d,]+) extra/.exec(frase)[1].replace(",", "")), ab = [{ monto: d * 100, mes: 1, cada: "mes" }], p = aparte(CASO, ab);
  cierto(p.meses <= 40 && aparte(CASO, [{ ...ab[0], monto: d * 100 - 100 }]).meses > 40, "Meta " + d); cierto(frase.includes(entero(aparte(CASO).intereses - p.intereses)), frase);
  await A.corre('q("#metaUsar").click()'); await pantalla(CASO, ab, "Agregado"); igual(await A.corre('return [tx("#metaFrase"), q("#metaUsar").hidden]'), ["Con lo que ya elegiste terminas en el mes " + p.meses + ".", true], "Después");
});
punto("Uso", "Preguntas frecuentes: sus cifras salen del préstamo", async () => {
  await A.ir(enlace(CASO)); const r = await A.corre('return [...document.querySelectorAll("#dudas p")].map((x) => x.textContent)'), g = (m) => entero(aparte(CASO).intereses - aparte(CASO, [una(1000, m)]).intereses);
  igual(r.length, 8, "Preguntas"); { const q = aparteForma(CASO, [], "quincena"), s = aparteForma(CASO, [], "dos"), b = aparte(CASO); cierto(r[3].includes("ahorras " + entero(b.intereses - q.intereses) + ".") && r[3].includes("terminas " + (b.meses - s.meses) + " meses antes y ahorras " + entero(b.intereses - s.intereses) + "."), r[3]); } cierto(r[0].includes("$8.22 por día"), r[0]); cierto(r[1].includes("$446.81"), r[1]); cierto(r[2].includes(`mes 6 te ahorra ${g(6)}`) && r[2].includes(`mes 50 te ahorra ${g(50)}`), r[2] + g(6) + g(50)); cierto(r[4].includes("$41.10"), r[4]);
});
punto("Uso", "Tabla completa: cada renglón igual a las cuentas aparte", async () => {
  await A.ir(enlace(CASO, ABONOS)); await A.corre('q("#detalle summary").click(); await new Promise(r => setTimeout(r, 100))'); const f = await A.corre('return [...document.querySelectorAll("#tabla tbody tr")].map((r) => [...r.children].map((c) => c.textContent))'), c = aparte(CASO, ABONOS);
  igual(f.map((r) => [r[0], ...r.slice(2)]), c.filas.map((x) => [String(x.mes), dolar(x.pago), dolar(x.interes), dolar(x.pago - x.interes), x.extra ? dolar(x.extra) : "", dolar(x.saldo)]), "Tabla"); cierto(/15/.test(f[0][1]) && /feb/.test(f[0][1]) && /2027/.test(f[0][1]), "Fecha " + f[0][1]);
});
punto("Uso", "Inglés completo: mismas cifras y ni una frase en español", async () => {
  await A.ir(enlace(CASO, ABONOS)); await A.corre('document.querySelectorAll("details").forEach((d) => { d.open = true; })'); const textos = 'const r = [], w = document.createTreeWalker(document.body, 4); while (w.nextNode()) if (!w.currentNode.parentElement.closest("script,style,noscript,[lang]:not(html)")) r.push(w.currentNode.textContent.trim()); return r.concat([...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")))', enEs = new Set(await A.corre(textos)), a = await A.corre('return resumen().slice(0, 3)'); await A.corre('q("#en").click(); await new Promise(r => setTimeout(r, 60))'); igual(await A.corre("return resumen().slice(0, 3)"), a, "Cifras");
  const t = await A.corre('return document.body.innerText + [...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")).join(" ")'); vacio([...new Set((t.match(/\b(mes|meses|años?|pagos?|interés|intereses|préstamo|abonos?|deuda|quitar|tasa|debes|cada|ago|ene|hoy)\b/gi) || []))], "Español suelto"); vacio([...new Set(await A.corre(textos))].filter((x) => /[a-záéíóúñ]{3}/i.test(x) && enEs.has(x) && !["4Ruy.com", "4RUY LAB", "4Ruy.com ↗", "rodrigo.us ↗", "Rodrigo Hernández", "rodrigo.us", "APR", "Idioma / Language", "Español", "English"].includes(x)), "Igual en los dos idiomas"); await A.corre('q("#verRefi").click()'); { const r = await A.corre('return q("main").innerText + tx("#mini") + [...document.querySelectorAll("[aria-label]")].filter(ve).map((e) => e.getAttribute("aria-label")).join(" ")'); vacio([...new Set(r.match(/\b(mes|meses|años?|pagos?|interés|intereses|préstamo|abonos?|deuda|tasa|debes|cada|sigues|costos|falta|igual|total ahorras)\b/gi) || [])], "Español en refinanciar"); } igual(await A.corre('return [document.documentElement.lang, document.title]'), ["en", "Loan calculator | 4Ruy.com"], "Idioma");
});
punto("Uso", "El enlace copiado abre exactamente lo mismo", async () => {
  await A.ir(enlace(CASO, [ABONOS[0], { monto: 2550, mes: 3, cada: "mes" }, { monto: 90000, mes: 2, cada: "ano" }], "&otras=7.25-60")); await A.corre('q("#en").click()'); const foto = 'return [resumen(), [...document.querySelectorAll("input:not([type=range]), select")].map((e) => e.value), [...document.querySelectorAll("dd")].map((e) => e.textContent)]', a = await A.corre(foto);
  await A.corre('navigator.clipboard.writeText = async (t) => { window.copiado = t; }; q("#compartir").click(); await new Promise(r => setTimeout(r, 50))'); const u = await A.corre("return window.copiado"); cierto(u.startsWith(BASE + "#monto=20000&"), u); igual(await A.corre('return tx("#compartir")'), "Link copied", "Aviso"); await A.ir(u); igual(await A.corre(foto), a, "Copia");
});

punto("Uso", "Abonos semanales, cada 2 semanas y dos veces al mes en pantalla: resultado, aviso, mes y tabla", async () => {
  await A.ir(enlace(CASO, [{ monto: 2500, mes: 1, cada: "mes" }])); await A.corre('q("#detalle").open = true; await new Promise(r => setTimeout(r, 60))'); const b = aparte(CASO);
  igual(await A.corre('return [...q(".abono select").options].map((o) => o.text)'), ["Una vez", "Cada semana", "Cada 2 semanas", "Dos veces al mes", "Cada mes", "Cada año"], "Opciones");
  for (const [cada, ano] of [["semana", "$1,300"], ["dos", "$650"], ["quincena", "$600"]]) for (const forma of ["mes", "dos"]) {
    const ab = [{ monto: 2500, mes: 1, cada }], c = aparteLibre(CASO, ab, forma);
    const r = await A.corre('const s = q(".abono select"); s.value = "' + cada + '"; s.dispatchEvent(new Event("change")); q(\'#formas input[value="' + forma + '"]\').click(); pon("#mira", 8); await new Promise(r => setTimeout(r, 40)); return [resumen().slice(0, 4), tx(".abono .nota"), tx("#cuentaMes"), document.querySelectorAll("#tabla tbody tr").length, [...document.querySelectorAll("#partesMes b")].map((x) => x.textContent)]'), ocho = c.pagos.filter((x) => x[0] === 8), s = (i) => ocho.reduce((t, x) => t + x[i], 0);
    igual(r[0], [dolar(c.parte), [dolar(b.intereses), dolar(c.intereses)], [dolar(b.total), dolar(c.total)], [tiempo(b.meses), tiempo(c.meses)]], cada + " " + forma); igual(r[1], "Empieza en feb 2027. Son " + ano + " al año.", "Aviso");
    cierto(r[2].includes("Interés del mes: " + dolar(s(2)) + ".") || r[2].endsWith(": " + dolar(s(2)) + "."), r[2]); igual(r[3], c.pagos.length, "Renglones"); igual(r[4], [dolar(s(2)), dolar(s(3) - s(2)), dolar(s(4)), dolar(ocho.at(-1)[5])], "Mes 8");
  }
});
const REFI = (r = {}) => { const x = { mes: 12, tasa: 990, meses: 0, costos: 0, cuenta: 0, ...r }; return "&refi=" + [x.mes, x.tasa / 100, x.meses, x.costos / 100, x.cuenta].join("-") + "&ver=refi"; };
const verRefi = async (p, ab, forma, r, que) => {
  const x = aparteRefi(p, ab, forma, r), a = x.sigue, c = x.cambio, v = await A.corre('return [tx("#refiCifra"), [...document.querySelectorAll("#refiTabla tbody tr")].map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent)), tx("#refiDebe"), tx("#refiFrase"), [...document.querySelectorAll("#refiBarras .tira b")].map((b) => b.textContent)]');
  igual(v[0], dolar(c.pago), que + " pago"); igual(v[1], [[dolar(a.pago), dolar(c.pago)], [tiempo(a.meses), tiempo(c.meses)], [dolar(a.intereses), dolar(c.intereses)], ...(r.costos ? [["$0.00", dolar(r.costos)]] : []), [dolar(a.falta), dolar(c.falta)], [mesAno(a.fin), mesAno(c.fin)]], que + " tabla");
  cierto(v[2].includes(dolar(x.debe)) && v[2].includes("(" + mesAno(x.fecha) + ")") && (!r.costos || v[2].includes(dolar(x.monto))), que + " " + v[2]); igual(v[4], [entero(a.falta), entero(c.falta)], que + " barras");
  const dt = a.falta - c.falta, dm = c.meses - a.meses; if (Math.abs(dt) >= 100) cierto(v[3].includes(dt > 0 ? "en total ahorras " + entero(dt) : "en total pagas " + entero(-dt) + " más"), que + " " + v[3]); cierto(v[3].includes(!dm ? "Terminas al mismo tiempo." : "Terminas " + (Math.abs(dm) === 1 ? "1 mes" : Math.abs(dm) + " meses") + (dm > 0 ? " después." : " antes.")), que + " " + v[3]);
  return x;
};
punto("Uso", "Refinanciar: después de 6 o 13 pagos, otra tasa, otro plazo y costos, contra cuentas aparte", async () => {
  await A.medida(1366); await A.ir(enlace(CASO, ABONOS)); await A.corre('q("#verRefi").click()'); const r = { mes: 12, tasa: 990, meses: 0, costos: 0 };
  igual(await A.corre('return [ve(q("#cajaResultado")), ve(q("#cajaRefi")), ve(q("#abonos")), tx("#tPrestamo"), q("#verRefi").getAttribute("aria-pressed")]'), [false, true, false, "Tu préstamo de ahora", "true"], "Cambio de parte"); await verRefi(CASO, [], "mes", r, "De entrada");
  await A.corre('q("#refiMeses").children[0].click()'); await verRefi(CASO, [], "mes", { ...r, mes: 6 }, "6 pagos"); await A.corre('sale("#refiMes", "13")'); await verRefi(CASO, [], "mes", { ...r, mes: 13 }, "13 pagos"); cierto((await A.corre('return tx("#refiDebe")')).startsWith("Después del pago 13 ("), "Texto");
  igual(await A.corre('return [q("#refiPlazo").value, q("#refiMeses").querySelectorAll("[aria-pressed=true]").length]'), ["53", 0], "El plazo sigue a lo que falta"); await A.corre('pon("#refiTasaR", 21.5)'); await verRefi(CASO, [], "mes", { ...r, mes: 13, tasa: 2150 }, "Más caro");
  await A.corre('sale("#refiTasa", "12.99"); q("#refiPlazos").children[4].click(); sale("#refiCostos", "499")'); await verRefi(CASO, [], "mes", { mes: 13, tasa: 1299, meses: 72, costos: 49900 }, "72 meses y costos"); igual(await A.corre('return [ve(q("#refiOjo")), ve(q("#leyCostos"))]'), [true, true], "Avisa que baja el pago y sube el total");
  await A.corre('q("#refiCuenta").click()'); await verRefi(CASO, ABONOS, "mes", { mes: 13, tasa: 1299, meses: 72, costos: 49900 }, "Con abonos");
  await A.corre('sale("#plazo", "12")'); const tope = String(aparteLibre({ ...CASO, meses: 12 }, ABONOS).meses - 1); igual(await A.corre('return [q("#refiMes").value, q("#refiMesR").max]'), [tope, tope], "Tope al acortar"); await A.corre('sale("#refiMes", "40")'); igual(await A.corre('return [q("#refiMes").value, tx("#refiMesAviso")]'), [tope, "Lo máximo es " + tope + "."], "Fuera de rango");
  for (const [forma, ab, x] of [["dos", ABONOS, { mes: 13, tasa: 990, meses: 0, costos: 0 }], ["semana", [{ monto: 2500, mes: 1, cada: "semana" }], { mes: 6, tasa: 799, meses: 48, costos: 0 }]]) { await A.ir(enlace(CASO, ab, "&pago=" + forma + REFI({ ...x, cuenta: 1 }))); const y = await verRefi(CASO, ab, forma, x, forma); cierto((await A.corre('return tx("#refiDebe")')).startsWith("Después de " + x.mes + " meses y " + y.veces + " pagos ("), "Texto con pagos partidos"); }
  await A.ir(enlace({ ...CASO, monto: 100000 }, [una(5000, 1)], REFI({ cuenta: 1 }))); igual(await A.corre('return [tx("#refiDebe"), ve(q("#cajaRefi")), q("#refiMes").disabled]'), ["Con tus abonos terminas en el primer mes: no queda nada que refinanciar.", false, true], "Nada que refinanciar"); await A.corre('q("#refiCuenta").click()'); await verRefi({ ...CASO, monto: 100000 }, [], "mes", r, "Sin contarlos");
});
punto("Uso", "Refinanciar desde el mes elegido, arrastrando el gráfico, y con enlace", async () => {
  await A.medida(1366); await A.ir(enlace(CASO, ABONOS)); await A.corre('pon("#mira", 13); q("#refiAqui").click(); await new Promise(r => setTimeout(r, 60))'); igual(await A.corre('return [q("#refiMes").value, q("#refiCuenta").checked, document.activeElement.id]'), ["13", true, "verRefi"], "Desde el mes 13"); await verRefi(CASO, ABONOS, "mes", { mes: 13, tasa: 990, meses: 0, costos: 0 }, "Desde el mes");
  const sitio = (k) => A.corre('q("#gRefi").scrollIntoView({ block: "center" }); const e = [...document.querySelectorAll("#gRefi text.nMes")].find((t) => t.textContent === "' + k + '").getBoundingClientRect(), s = q("#gRefi svg").getBoundingClientRect(); return [e.x + e.width / 2, s.y + 90]');
  const [x1, y1] = await sitio(12), [x2] = await sitio(30), raton = (type, x, y, mas) => A.manda("Input.dispatchMouseEvent", { type, x, y, ...mas });
  await raton("mouseMoved", x2, y1); await espera(60); const a = aparteRefi(CASO, ABONOS, "mes", { mes: 13, tasa: 990, meses: 0, costos: 0 }), viejo = aparte(CASO, ABONOS).filas[29].saldo; igual(await A.corre('return [q("#gRefi .globo").hidden, q("#gRefi .globo div b").textContent]'), [false, dolar(viejo)], "Globo"); cierto(a.debe > viejo, "Orden");
  await raton("mousePressed", x1, y1, { button: "left", clickCount: 1 }); for (let i = 1; i <= 6; i++) await raton("mouseMoved", x1 + (x2 - x1) * i / 6, y1, { button: "left", buttons: 1 }); await raton("mouseReleased", x2, y1, { button: "left", clickCount: 1 }); await espera(60); igual(await A.corre('return q("#refiMes").value'), "30", "Arrastrar"); await raton("mouseMoved", x1, y1); await espera(40); igual(await A.corre('return q("#refiMes").value'), "30", "Al soltar ya no se mueve");
  await A.corre('sale("#refiCostos", "250.5"); q("#en").click()'); const foto = 'return [tx("#refiCifra"), tx("#refiFrase"), tx("#refiTabla"), q("#refiCuenta").checked]', antes = await A.corre(foto); await A.corre('navigator.clipboard.writeText = async (t) => { window.copiado = t; }; q("#compartir").click(); await new Promise(r => setTimeout(r, 50))'); const u = await A.corre("return window.copiado"); await A.ir(u); igual(await A.corre(foto), antes, "Enlace"); await A.corre('q("#verPrestamo").click()'); igual(await A.corre('return [ve(q("#cajaResultado")), document.querySelectorAll("#gSaldo svg").length]'), [true, 1], "Vuelve");
});
punto("Uso", "El resumen de abajo sale solo cuando el resultado no se ve", async () => {
  await A.medida(375, 800); await A.ir(enlace(CASO, ABONOS)); const v = () => A.corre('await new Promise(r => setTimeout(r, 120)); return [ve(q("#mini")), tx("#mini")]'); igual(await v(), [true, "$446.81terminas 11 meses antes y ahorras $2,195"], "Arriba"); await A.corre('q("#cajaResultado").scrollIntoView({ block: "center" })'); igual((await v())[0], false, "Con el resultado a la vista"); await A.corre('q("#abonos").scrollIntoView({ block: "center" })'); igual((await v())[0], true, "Al seguir bajando");
  await A.corre('q("#verRefi").click(); scrollTo(0, 0)'); const x = aparteRefi(CASO, [], "mes", { mes: 12, tasa: 990, meses: 0, costos: 0 }); igual(await v(), [true, dolar(x.cambio.pago) + "ahorras " + entero(x.sigue.falta - x.cambio.falta) + " en total"], "Refinanciar");
});

/* ---------- Gráficos ---------- */
const ENCIMADOS = `const mal = []; for (const s of document.querySelectorAll(".grafico svg")) { const t = [...s.querySelectorAll("text")].map((e) => [e.textContent, e.getBoundingClientRect()]), m = s.getBoundingClientRect(); t.forEach(([a, r], i) => { if (r.right > innerWidth || r.left < 0 || r.bottom > m.bottom + 1) mal.push("fuera " + a); for (const [b, q] of t.slice(i + 1)) if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 4 && q.top < r.bottom - 4) mal.push(a + "/" + b); }); } return mal;`;
punto("Gráficos", "Eje doble: una marca por mes y cada año con su nombre, de 6 a 120 meses", async () => {
  for (const w of [1366, 375]) { await A.medida(w); await A.ir(enlace(CASO)); for (let n = 6; n <= 120; n += 3) { await A.corre(`pon("#plazo", "${n}")`); const [mes, ano, mal] = await A.corre(`const s = q("#gSaldo svg"); return [[...s.querySelectorAll("line")].filter((l) => l.getAttribute("x1") === l.getAttribute("x2") && ["4", "8"].includes(String(Math.round(l.getAttribute("y2") - l.getAttribute("y1"))))).length, [...s.querySelectorAll(".nAno")].map((e) => e.textContent.replace("Año ", "")), await (async () => { ${ENCIMADOS} })()]`); igual(mes, n + 1, "Marcas en " + n); const e = Math.ceil(n / 12); cierto(ano.length >= e - 1 && ano.every((x, i) => x === String(i + 1)), "Años en " + n + ": " + ano); vacio(mal, w + " px, " + n + " meses"); } }
});
punto("Gráficos", "Las líneas pasan por los saldos correctos", async () => {
  await A.medida(1366); await A.ir(enlace(CASO, ABONOS));
  const [con, sin, eje] = await A.corre('const p = (s) => q(s).getAttribute("d").match(/[\\d.]+ [\\d.]+/g).map((x) => x.split(" ").map(Number)); const l = [...document.querySelectorAll("#gSaldo svg text")].find((t) => t.textContent === "$0"), a = [...document.querySelectorAll("#gSaldo svg text")].find((t) => t.textContent === "$20K"), n = [...document.querySelectorAll("#gSaldo .nMes")]; return [p("#lineaCon"), p("#lineaBase"), [l.getAttribute("y") - 4.5, a.getAttribute("y") - 4.5, Number(n.find((t) => t.textContent === "60").getAttribute("x")) / 1]]');
  const y = (v) => eje[0] - v / 2000000 * (eje[0] - eje[1]), b = aparte(CASO), c = aparte(CASO, ABONOS); igual(sin.length, 67, "Puntos sin abonos"); b.filas.forEach((f, i) => cierto(Math.abs(sin[i + 1][1] - y(f.saldo)) < .2, "Sin abonos, mes " + f.mes)); cierto(Math.abs(sin[60][0] - eje[2]) < .2, "Eje X");
  const pts = [2000000]; c.filas.forEach((f) => { if (f.extra) pts.push(f.saldo + f.extra); pts.push(f.saldo); }); igual(con.length, pts.length, "Puntos con abonos"); pts.forEach((v, i) => cierto(Math.abs(con[i][1] - y(v)) < .2, "Con abonos, punto " + i));
});
punto("Gráficos", "Los abonos se marcan y se nombran sin encimarse, en teléfono y pantalla", async () => {
  const casos = [ABONOS, [una(1000, 1), una(500, 2), una(700, 3)], [una(1500, 20), una(1500, 21), una(900, 50)], [{ monto: 120000, mes: 3, cada: "ano" }], [{ monto: 5000, mes: 1, cada: "mes" }, una(3000, 12)], [una(19000, 2)]];
  for (const w of [1366, 768, 375, 320]) { await A.medida(w); for (const ab of casos) { await A.ir(enlace(CASO, ab)); const esperadas = aparte(CASO, ab).filas.filter((f) => f.extra && ab.some((a) => a.cada !== "mes" && (a.mes === f.mes || (a.cada === "ano" && f.mes > a.mes && (f.mes - a.mes) % 12 === 0)))).length; igual(await A.corre('return document.querySelectorAll(".marca").length'), esperadas, "Marcas"); vacio(await A.corre(ENCIMADOS), w + " px"); } }
  await A.medida(375); await A.ir(enlace(CASO, ABONOS)); igual(await A.corre('return [...document.querySelectorAll("#gSaldo text.halo:not(.libre)")].map((x) => x.textContent).sort()'), ["+$1,000", "+$2,000"], "En el teléfono");
});

punto("Gráficos", "Refinanciar: las dos líneas pasan por sus saldos y ningún rótulo se encima", async () => {
  await A.medida(1366); const r = { mes: 13, tasa: 1290, meses: 72, costos: 80000 }; await A.ir(enlace(CASO, [], REFI(r))); const a = aparte(CASO), x = aparteRefi(CASO, [], "mes", r), n = aparteLibre({ monto: x.monto, tasa: r.tasa, meses: 72, fecha: x.fecha });
  const [s, c, eje] = await A.corre('const p = (s) => q(s).getAttribute("d").match(/[\\d.]+ [\\d.]+/g).map((x) => x.split(" ").map(Number)), l = (v) => [...document.querySelectorAll("#gRefi svg text")].find((t) => t.textContent === v).getAttribute("y") - 4.5; return [p("#lineaSigue"), p("#lineaRefi"), [l("$0"), l("$20K")]]'), y = (v) => eje[0] - v / 2000000 * (eje[0] - eje[1]);
  a.filas.forEach((f, i) => cierto(Math.abs(s[i + 1][1] - y(f.saldo)) < .2, "Sigue, mes " + f.mes)); [x.debe, x.monto, ...n.pagos.map((q) => q[5])].forEach((v, i) => cierto(Math.abs(c[i][1] - y(v)) < .2, "Refinancia, punto " + i)); cierto(Math.abs(c[0][0] - s[13][0]) < .2, "Empieza en el mes 13");
  const mal = []; for (const w of [1366, 768, 375, 320]) for (const i of ["es", "en"]) { await A.medida(w); for (const [meses, plazo] of [[6, 0], [66, 0], [66, 120], [120, 12]]) { await A.ir(enlace({ ...CASO, meses }, [], REFI({ meses: plazo }) + "&idioma=" + i)); for (const k of [1, 3, 6, 13, 24, 40, 60, 65, 119]) if (k < meses) mal.push(...(await A.corre('sale("#refiMes", "' + k + '"); ' + ENCIMADOS)).map((t) => w + i + meses + "/" + k + " " + t)); } } vacio(mal, "Encimados");
});
punto("Gráficos", "Con movimiento: las líneas llegan a la cifra exacta y la pastilla queda sobre lo elegido", async () => {
  await A.medida(1366); await A.manda("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  try {
    await A.ir(enlace(CASO, ABONOS)); const d = 'return ["#lineaCon", "#lineaBase"].map((s) => q(s).getAttribute("d"))', fijo = await A.corre(d);
    await A.corre('for (const v of [30000, 9000, 45000, 20000]) { pon("#monto", v); await new Promise(r => setTimeout(r, 50)); }'); const medio = await A.corre(d); await espera(450); igual(await A.corre(d), fijo, "Al terminar"); cierto(JSON.stringify(medio) !== JSON.stringify(fijo), "No hubo movimiento");
    const pastilla = async (g, que) => { await espera(480); const p = await A.corre('const g = q("' + g + '"), s = getComputedStyle(g, "::before"), e = [...g.children].find((x) => x.getAttribute("aria-pressed") === "true" || x.querySelector(":checked")); return [parseFloat(s.left) - e.offsetLeft, parseFloat(s.top) - e.offsetTop, parseFloat(s.width) - e.offsetWidth, parseFloat(s.height) - e.offsetHeight, s.opacity - 1]'); cierto(p.every((x) => Math.abs(x) < 1), que + " " + p); };
    await A.corre('q("#plazos").children[0].click()'); await pastilla("#plazos", "Plazo"); await A.corre('q("#formas").children[2].querySelector("input").click()'); await pastilla("#formas", "Forma"); await A.corre('q("#en").click()'); await pastilla("header .selector", "Idioma"); await pastilla(".riel .selector", "Partes en inglés"); await A.corre('q("#verRefi").click()'); await pastilla(".riel .selector", "Partes"); await pastilla("#refiMeses", "Pagos"); await A.medida(375); await pastilla("#refiMeses", "Al cambiar el ancho"); await pastilla("#plazos", "Plazo en teléfono");
  } finally { await A.manda("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }); }
});

/* ---------- Diseño ---------- */
punto("Diseño", "Nada se sale ni se corta de 320 a 1920 píxeles, en español e inglés", async () => {
  const mal = []; for (const w of [320, 360, 390, 480, 768, 820, 981, 1024, 1366, 1920]) { await A.medida(w); for (const i of ["es", "en", "es&pago=quincena" + REFI({ mes: 40, tasa: 3599, meses: 119, costos: 2499999, cuenta: 1 }), "en&pago=quincena" + REFI({ mes: 40, tasa: 3599, meses: 119, costos: 2499999, cuenta: 1 })]) { await A.ir(enlace({ ...CASO, monto: 24999999, tasa: 3599 }, [{ monto: 1234567, mes: 120, cada: "ano" }, ...ABONOS, { monto: 1234567, mes: 119, cada: "quincena" }], "&idioma=" + i)); await A.corre('document.querySelectorAll("details").forEach((d) => { d.open = true; }); await new Promise(r => setTimeout(r, 60))');
    for (const x of await A.corre('const m = []; if (document.documentElement.scrollWidth > innerWidth) m.push("página"); for (const e of document.querySelectorAll("h1,h2,h3,p,li,label,button,td,th,dd,dt,.fijo,.tira,input")) { if (!ve(e) || e.closest(".tabla,.oculto") || e.matches(".oculto")) continue; const r = e.getBoundingClientRect(), c = (e.closest(".opcion, .caja") || document.body).getBoundingClientRect(); if (r.right > c.right + 1 || r.left < c.left - 1 || e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== "inline") m.push((e.id || e.className || e.tagName) + ":" + (e.value || e.textContent).slice(0, 24)); } const lapiz = document.createElement("canvas").getContext("2d"); for (const e of document.querySelectorAll("select")) { if (!ve(e)) continue; const s = getComputedStyle(e); lapiz.font = s.fontWeight + " " + s.fontSize + " " + s.fontFamily; for (const o of e.options) if (lapiz.measureText(o.text).width + parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) > e.clientWidth) m.push("lista:" + o.text); } return m')) mal.push(w + i + " " + x); } }
  if (process.env.TODO) console.log(mal.join("\n")); vacio(mal, "Se sale");
});
punto("Diseño", "En el teléfono el resultado va justo después del préstamo", async () => { await A.medida(375); await A.ir(BASE); igual(await A.corre('return ["tPrestamo", "tResultado", "tAbonos", "tSaldo", "tMeta", "tComparar"].map((i) => [i, q("#" + i).closest("section").getBoundingClientRect().top]).sort((a, b) => a[1] - b[1]).map((x) => x[0])'), ["tPrestamo", "tResultado", "tAbonos", "tSaldo", "tMeta", "tComparar"], "Orden"); });
punto("Diseño", "Contraste de lectura (4.5 o más), letra de 13 px o más", async () => {
  for (const parte of ["", REFI({ meses: 72, costos: 49900 })]) { await A.medida(1366, parte ? 700 : 900); await A.ir(enlace(CASO, ABONOS, parte)); await A.corre('document.querySelectorAll("details").forEach((d) => { d.open = true; }); sale("#monto", "x"); pon("#monto", "x"); await new Promise(r => setTimeout(r, 60))');
  vacio(await A.corre(`const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, rgb = (s) => s.match(/[\\d.]+/g).map(Number);
    const fondo = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length < 4 || c[3] > .9) return e === document.body ? [185, 214, 241] : c.slice(0, 3); } return [185, 214, 241]; }; const m = new Set();
    for (const e of document.querySelectorAll("body *")) { if (["SCRIPT", "STYLE", "NOSCRIPT", "OPTION"].includes(e.tagName) || !ve(e)) continue; const t = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || e.tagName === "INPUT" && !["range", "checkbox"].includes(e.type); if (!t) continue; const s = getComputedStyle(e), svg = e.tagName === "text", a = lum(rgb(svg ? s.fill : s.color).slice(0, 3)), b = lum(fondo(e)), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); if (k < 4.5) m.add(e.textContent.slice(0, 20) + " " + k.toFixed(2)); if (parseFloat(s.fontSize) < 13) m.add("letra " + s.fontSize + " " + e.textContent.slice(0, 20)); } return [...m];`), "Difícil de leer"); }
});
punto("Diseño", "Todo con nombre, títulos en orden y botones fáciles de tocar", async () => {
  for (const parte of ["", REFI()]) { await A.medida(375); await A.ir(enlace(CASO, ABONOS, parte));
  vacio(await A.corre('return [...document.querySelectorAll("input, select")].filter((e) => !e.labels.length && !e.getAttribute("aria-label")).map((e) => e.id)'), "Campos sin nombre"); vacio(await A.corre('return [...document.querySelectorAll("[id]")].map((e) => e.id).filter((x, i, a) => a.indexOf(x) !== i)'), "Repetidos");
  vacio(await A.corre('return [...document.querySelectorAll("button, select, input:not([type=range]), summary")].filter(ve).filter((e) => { const r = (e.closest(".entrada, .formas label, .interruptor") || e).getBoundingClientRect(); return r.height < 38 || r.width < 38; }).map((e) => (e.id || e.textContent) + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height))'), "Muy chicos");
  const h = await A.corre('return [...document.querySelectorAll("h1,h2,h3")].map((e) => +e.tagName[1])'); cierto(h[0] === 1 && h.filter((x) => x === 1).length === 1 && h.every((x, i) => !i || x - h[i - 1] <= 1), "Títulos " + h); }
});
punto("Diseño", "Con teclado se llega a todo y siempre se ve dónde estás", async () => {
  for (const parte of [REFI(), ""]) { await A.medida(1366); await A.ir(enlace(CASO, ABONOS, parte)); await A.corre("document.body.focus()"); const vistos = new Set(); let sin = [];
  for (let i = 0; i < 75; i++) { await A.tecla("Tab", 9); const [k, ok] = await A.corre('const e = document.activeElement; if (e === document.body) return ["", true]; e.dataset.n ||= "f" + Math.random(); const s = getComputedStyle(e), c = e.closest(".entrada"), l = getComputedStyle(e.closest(".formas label") || e); return [e.dataset.n, [s, l].some((x) => x.outlineStyle !== "none" && parseFloat(x.outlineWidth) >= 2) || Boolean(c && getComputedStyle(c).boxShadow !== "none")]'); if (k) vistos.add(k); if (!ok) sin.push(await A.corre("return document.activeElement.id || document.activeElement.className")); }
  vacio(sin, "Sin marca de foco"); igual(await A.corre('return [...document.querySelectorAll("button, input, select, summary")].filter(ve).filter((e) => !e.dataset.n && !(e.type === "radio" && !e.checked)).map((e) => e.id || e.textContent)'), [], "No se llega"); }
  await A.corre('q("#formas :checked").focus()'); await A.tecla("ArrowDown", 40); await A.tecla("ArrowDown", 40); igual(await A.corre('return [q("#formas :checked").value, document.activeElement.value, tx("#cuotaRotulo")]'), ["dos", "dos", "Tu pago cada 2 semanas"], "Flechas");
});
punto("Diseño", "Impresión: una hoja con lo importante, sin botones", async () => {
  await A.medida(1366); await A.ir(enlace(CASO, ABONOS)); const pdf = Buffer.from((await A.manda("Page.printToPDF", { printBackground: true, preferCSSPageSize: true })).data, "base64").toString("latin1"), hojas = (pdf.match(/\/Type\s*\/Page\b/g) || []).length; igual(hojas, 1, "Hojas");
  await A.manda("Emulation.setEmulatedMedia", { media: "print", features: { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }.features }); const v = await A.corre('return [["#cuota", "#frase", "#resumen", "#gSaldo svg", "footer"].filter((s) => !ve(q(s))), [...document.querySelectorAll("button, input[type=range]")].filter(ve).map((e) => e.id || e.textContent)]'); await A.manda("Emulation.setEmulatedMedia", { media: "", ...{ features: [{ name: "prefers-reduced-motion", value: "reduce" }] } }); igual(v, [[], []], "Impresión");
  await A.ir(enlace(CASO, ABONOS, REFI({ mes: 13, meses: 72, costos: 49900, cuenta: 1 }))); const otra = Buffer.from((await A.manda("Page.printToPDF", { printBackground: true, preferCSSPageSize: true })).data, "base64").toString("latin1"); igual((otra.match(/\/Type\s*\/Page\b/g) || []).length, 1, "Hojas de refinanciar");
});

/* ---------- Seguridad ---------- */
punto("Seguridad", "Un solo archivo, sin direcciones de afuera, sin guardar nada y sin ejecutar texto", () => {
  igual(fs.readdirSync(path.dirname(ARCHIVO)), ["index.html"], "Archivos"); const codigo = partes("script").join("\n");
  vacio((fuente.match(/https?:\/\/[^\s"'<)]+/g) || []).filter((u) => !u.startsWith("http://www.w3.org/") && u !== "https://rodrigo.us/"), "Direcciones"); vacio(codigo.match(/\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval|new Function|fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|cookie|postMessage|importScripts|setAttribute\("on\w+)\b/g) || [], "Funciones peligrosas"); vacio(fuente.match(/<[^>]+\s(on\w+|style)=/g) || [], "Código en etiquetas"); vacio(fuente.match(/<(form|iframe|object|embed|link rel="stylesheet")/g) || [], "Etiquetas");
});
punto("Seguridad", "El sello coincide: solo corre el código revisado", async () => {
  if (HTML === ARCHIVO) igual(sellado(fuente) === fuente, true, "Falta correr publicar/sellar.js"); cierto(/script-src 'sha256-[^']+' 'sha256-[^']+'; style-src 'sha256-/.test(fuente) && !/unsafe/.test(/<meta http-equiv="Content-Security-Policy"[^>]+>/.exec(fuente)[0]), "Sello");
  await A.ir(BASE); const n = errores.length; const r = await A.corre('window.colado = 0; const s = document.createElement("script"); s.textContent = "window.colado = 1"; document.body.append(s); const d = document.createElement("div"); d.innerHTML = "<img src=x onerror=\\"window.colado = 2\\"><button onclick=\\"window.colado = 3\\">x</button>"; document.body.append(d); d.querySelector("button").click(); let red = "salió"; try { await fetch("https://ejemplo.invalid/"); } catch (e) { red = "bloqueada"; } let ev = "corre"; try { (0, eval)("1"); } catch (e) { ev = "bloqueado"; } await new Promise(r => setTimeout(r, 200)); return [window.colado, red]'); const nuevos = errores.splice(n); igual(r, [0, "bloqueada"], "Se coló"); cierto(nuevos.some((e) => /Content Security Policy/.test(e)), "La regla no actuó"); pedidos.delete("https://ejemplo.invalid/");
});
const MALOS = ["<script>window.colado=1</script>", "<img src=x onerror=window.colado=1>", "\"><svg onload=window.colado=1>", "javascript:window.colado=1", "' OR 1=1 --", "; rm -rf /", "$(id)", "`id`", "../../etc/passwd", "{{7*7}}", "${7*7}", "__proto__", "constructor", "\u0000", "\u202e123", "𝟙𝟚", "9".repeat(5000), "-0", "1e309", "NaN", "%00", "\r\nSet-Cookie: a=b"];
punto("Seguridad", "22 textos maliciosos en cada casilla: ni código, ni cifras rotas", async () => {
  igual(MALOS.length, 22, "Textos"); await A.ir(enlace(CASO, ABONOS)); const n = errores.length; const antes = await A.corre("return resumen()");
  await A.corre('q("#verRefi").click()'); const r = await A.corre(`window.colado = 0; const malos = ${JSON.stringify(MALOS)}, raro = []; for (let i = 0; i < document.querySelectorAll("input:not([type=range]):not([type=radio]):not([type=checkbox])").length; i++) for (const m of malos) { const e = document.querySelectorAll("input:not([type=range]):not([type=radio]):not([type=checkbox])")[i]; e.removeAttribute("maxlength"); try { sale(e, m); } catch (x) { raro.push(String(x)); } if (/NaN|undefined|Infinity|null|\\[object/.test(document.body.innerText)) raro.push(e.id + " " + m.slice(0, 20)); } return [window.colado, raro, document.querySelectorAll("img, svg[onload], script").length, Object.prototype.rol === undefined]`);
  await A.corre('q("#verPrestamo").click()'); igual([r[0], r[1], r[3]], [0, [], true], "Ataque"); igual(r[2], 2, "Etiquetas nuevas"); igual(await A.corre("return resumen()"), antes, "Cifras"); vacio(errores.slice(n), "Errores");
});
punto("Seguridad", "Enlaces manipulados: se ignora lo que no encaja y abre rápido", async () => {
  const n = errores.length, colas = [...MALOS.map((m) => ["monto", "apr", "meses", "fecha", "abonos", "otras", "pago", "refi", "ver", "idioma"].map((k) => k + "=" + encodeURIComponent(m)).join("&")), "monto=-1&apr=99&meses=0&fecha=2027-02-31&abonos=5-0-una,1-1-hoy,1000-8", "abonos=" + "1000-1-mes,".repeat(5000), "monto=1&monto=2", "%E0%A4%A", "__proto__[x]=1&constructor=1", "meses=6.5&apr=0x10", "=&&&==="];
  for (const c of colas) { const t = Date.now(); await A.ir(BASE + "#" + c); cierto(Date.now() - t < 4000, "Lento: " + c.slice(0, 30)); const r = await A.corre('return [window.colado, /NaN|undefined|Infinity|\\[object/.test(document.body.innerText), document.querySelectorAll(".abono").length, q("#monto").value, q("#tasa").value, q("#plazo").value, tx("#cuota")]'); cierto(r[0] == null && !r[1] && r[2] <= 10, c.slice(0, 40) + " " + JSON.stringify(r)); igual(r.slice(3), ["20,000", "15", "66", "$446.81"], c.slice(0, 40)); }
  vacio(errores.slice(n), "Errores"); igual(M.deEnlace("#abonos=1000-8-una,x-1-una,2000-21-una").abonos, ABONOS, "Conserva los buenos");
});
punto("Seguridad", "Toda la auditoría sin salir a internet, sin errores y sin guardar en el navegador", async () => { igual(await A.corre('return [document.cookie, localStorage.length, ...Object.keys(sessionStorage)]').catch(() => null), ["", 0], "Guardado"); vacio([...pedidos].filter((u) => !u.startsWith(BASE) && !/^(about|data):/.test(u)), "Salió a"); vacio([...new Set(errores)], "Errores"); });

/* ---------- Correr ---------- */
(async () => {
  cierto(NAVEGADOR, "No se encontró Edge ni Chrome"); perfil = fs.mkdtempSync(path.join(os.tmpdir(), "matriz-loan-"));
  const pagina = HTML === ARCHIVO ? fuente : sellado(fuente);
  servidor = http.createServer((_, res) => { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...CABECERAS }); res.end(pagina); }).listen(PUERTO, "127.0.0.1");
  navegador = spawn(NAVEGADOR, ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-extensions", "--lang=es", "--remote-debugging-port=" + CDP, "--user-data-dir=" + perfil, "about:blank"], { stdio: "ignore" });
  let d; for (let i = 0; i < 80 && !d; i++) { await espera(200); d = await fetch("http://127.0.0.1:" + CDP + "/json").then((r) => r.json()).then((l) => l.find((x) => x.type === "page" && !/^(edge|chrome):/.test(x.url))).catch(() => null); }
  A = await conectar(d.webSocketDebuggerUrl); await A.manda("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }); await A.medida(1366); await A.ir(BASE);
  const res = [];
  for (const [i, p] of puntos.entries()) {
    if (SOLO && !(p.area + " " + p.nombre).toLowerCase().includes(SOLO)) continue;
    let ok = true, nota = ""; try { await p.hacer(); } catch (e) { ok = false; nota = e.message.split("\n")[0]; }
    res.push({ area: p.area, ok }); console.log((ok ? "✓" : "✗") + " " + String(i + 1).padStart(2) + ". [" + p.area + "] " + p.nombre + (nota ? "  — " + nota.slice(0, 420) : ""));
  }
  const bien = res.filter((r) => r.ok).length;
  console.log("\n" + [...new Set(res.map((r) => r.area))].map((a) => a + " " + res.filter((r) => r.area === a && r.ok).length + "/" + res.filter((r) => r.area === a).length).join("  |  "));
  console.log("RESULTADO: " + Math.floor(bien / res.length * 1000) / 10 + "/100  (" + bien + " de " + res.length + (SOLO ? ", parcial de " + puntos.length : "") + ")");
  return bien === res.length ? 0 : 1;
})().catch((e) => { console.error(e); return 2; }).then(async (c) => { if (navegador) navegador.kill(); if (servidor) servidor.close(); await espera(600); try { fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (_) { /* queda en temporales */ } process.exit(c); });
