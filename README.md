<a id="espanol"></a>

# 4Ruy LoanLab — Calculadora de Préstamo e Interés Simple Diario (1 Solo Archivo HTML · CSP Autosellada SHA-256)

> 🌐 **Idioma / Language:** [🇪🇸 Español](#espanol) · [🇺🇸 English](#english)
>
> **Demo en producción:** https://www.4ruy.com/apps/LoanLab/  
> **Ecosistema 4Ruy Labs:** https://www.4ruy.com/es/4ruy-labs/ · Companion FinTech app: [4Ruy WealthLab](https://github.com/ernestoh0183/4ruy-wealthlab)

[![License: MIT](https://img.shields.io/badge/License-MIT-0052FF.svg)](LICENSE)
[![Audit Matrix](https://img.shields.io/badge/Matriz_Determinista-49%2F49_(100%2F100)-16A34A.svg)](pruebas/matriz.js)
[![Zero Dependencies](https://img.shields.io/badge/Dependencias-0_CDNs_%C2%B7_1_HTML-0F172A.svg)](sitio/index.html)
[![Security CSP](https://img.shields.io/badge/CSP-SHA--256_Self--Sealed-00B4D8.svg)](publicar/sellar.js)

---

## 1. ¿Qué Resuelve 4Ruy LoanLab?

La mayoría de calculadoras de préstamos en internet asumen meses ideales de 30 días, usan aritmética flotante con deriva de centavos, ignoran cómo impacta partir el pago cada 2 semanas o cada semana, y te envían formularios a servidores con rastreadores publicitarios.

**4Ruy LoanLab** es una aplicación financiera **100 % autónoma en un solo archivo HTML (`~123 KB`)**, bilingüe (**ES / EN**), sin dependencias externas y con privacidad total, que responde en tiempo real:

1. **¿Cuánto interés diario real estoy pagando hoy?** — calcula día por día sobre el saldo exacto (`saldo × tasa ÷ 365 × días`), manejando meses de 28, 29 (bisiestos), 30 y 31 días sin desviaciones.
2. **¿Qué pasa si abono extra o parto el pago?** — soporta 4 frecuencias de pago (*mensual, dos veces al mes, cada 2 semanas —26/año— y cada semana —52/año—*) y hasta **10 abonos extra al capital** (únicos, semanales, quincenales, mensuales o anuales).
3. **¿Realmente me conviene refinanciar?** — compara en vivo tu préstamo actual contra un refinanciamiento en cualquier mes (incluso arrastrando directamente la línea del gráfico), sumando costos de cierre y avisando si una cuota mensual más baja en realidad te hace pagar más en total.
4. **¿Cuánto debo abonar al mes para terminar en una fecha meta?** — usa búsqueda binaria exacta (`abonoPara`) para calcular el abono entero mínimo necesario.

---

## 2. Arquitectura Técnica (1 Archivo · 0 Dependencias · 0 Red)

```mermaid
flowchart LR
    A["sitio/index.html (~123 KB)<br/>HTML + CSS + SVG + Motor JS + UI JS<br/>Logos WebP embebidos (0 red)"] --> B["Motor Financiero Determinista<br/>Centavos enteros + Puntos base<br/>Días UTC exactos (Date.UTC / 86400000)"]
    B --> C["4 Vistas Sincronizadas<br/>Gráficos SVG nativos · Comparador tasas<br/>Simulador Refinanciamiento · Tabla completa"]
    A --> D["publicar/sellar.js<br/>Calcula SHA-256 de cada &lt;script&gt; y &lt;style&gt;<br/>Inyecta meta CSP default-src 'none'"]
    D --> E["pruebas/matriz.js<br/>49 pruebas deterministas (100/100)<br/>34,800+ planes BigInt + Chrome CDP + 22 XSS"]
    E --> F["Hosting Estático ($0)<br/>1 archivo HTML · 0 backend · 0 cookies"]
```

### Decisiones Clave de Ingeniería
- **Aritmética en enteros exactos (cero errores IEEE-754):** todos los montos internos se representan en **centavos enteros** (`$20,000 = 2000000`), las tasas en **puntos base** (`15.00 % = 1500`) y las fechas en **días UTC enteros** (`Date.UTC / 86400000`), eliminando derivas de punto flotante y saltos por horario de verano (DST).
- **Enlaces compartibles sin servidor (`#hash`):** al pulsar **Copiar enlace**, todo el escenario (monto, APR, plazo, fecha, abonos, tasas comparadas, refinanciamiento e idioma) se codifica después del `#`. El navegador **nunca** envía el fragmento `#` al servidor HTTP.
- **CSP autosellada con hashes SHA-256 (`publicar/sellar.js`):** en lugar de depender de `'unsafe-inline'`, `sellar.js` genera los digests SHA-256 exactos de los bloques `<script>` y `<style>` y los escribe en `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ...">`. Si alguien modifica un solo carácter sin re-sellar, el navegador bloquea la ejecución.
- **Impresión ejecutiva en 1 sola hoja (`@media print`):** tanto la vista de Préstamo como la de Refinanciamiento se maquetan automáticamente en exactamente **1 página** limpia sin botones ni controles redundantes.
- **Privacidad verificable:** `0` llamadas `fetch`/`XHR`, `0` cookies, `0` `localStorage`/`sessionStorage`, `0` URLs externas `http(s)://`, `0` `innerHTML`/`eval`.

---

## 3. Modelo Matemático y Alcance

- **Cuota mensual fija:** calculada con la fórmula estándar de anualidad ordinaria redondeada al centavo.
- **Interés simple diario:** `interés = round(saldo × tasa ÷ 365 × días_transcurridos)` por cada período real de calendario.
- **Pagos divididos:**
  - *Mensual:* 1 pago por mes calendario.
  - *Dos veces al mes:* mitad de la cuota 15 días después y en la fecha mensual (24 pagos/año).
  - *Cada 2 semanas:* mitad de la cuota cada 14 días (26 pagos/año = 1 mensualidad extra al año).
  - *Cada semana:* cuarta parte cada 7 días (52 pagos/año).
- **Abonos extra al capital:** van 100 % a reducir el principal; la cuota pactada no baja, pero se reducen los intereses diarios y se acorta el plazo.
- **Límites validados:** montos de `$500` a `$250,000`, APR de `0 %` a `36 %`, plazos de `6` a `120` meses y hasta `10` abonos extra simultáneos.
- **Nota de transparencia:** es una herramienta educativa y de simulación. Asume pagos puntuales aplicados el mismo día que llegan, sin cargos por mora ni penalizaciones por prepago. Las cifras contractuales válidas son siempre las de tu institución financiera.

---

## 4. Matriz de Auditoría Determinista (`49/49 = 100/100`)

El archivo [`pruebas/matriz.js`](pruebas/matriz.js) implementa una calculadora completamente independiente (usando `BigInt` día por día y suma de valores presentes) y ejecuta **49 pruebas sin azar** en Chromium/Edge headless vía Chrome DevTools Protocol (CDP):

| Área | Pruebas | Qué Verifica |
| :--- | :---: | :--- |
| **Cálculo** | `15/15` | 5,520 cuotas mensuales, 13,824 planes de saldo diario, 5,184 planes de pagos partidos, 3,840 combinaciones de abonos, 6,480 escenarios de refinanciamiento, bisiestos, 0 % APR y 45 entradas límite/maliciosas. |
| **Uso** | `18/18` | Interacción real en DOM (teclado, sliders, botones, tooltips, comparador, FAQ dinámicas, tabla completa, enlaces `#hash`, refinanciamiento por arrastre e inglés 100 % libre de español). |
| **Gráficos** | `5/5` | Coordenadas exactas de curvas SVG contra `BigInt`, eje doble mes/año de 6 a 120 meses, cero solapamiento de etiquetas en 320–1366 px y animación `prefers-reduced-motion`. |
| **Diseño** | `6/6` | Cero desbordamiento horizontal en 10 anchos (`320` a `1920 px`) ES/EN, contraste WCAG AA `≥ 4.5:1` en todo texto visible, fuente `≥ 13 px`, objetivos táctiles `≥ 38 px`, navegación completa por `Tab` e impresión exacta en **1 hoja**. |
| **Seguridad** | `5/5` | 1 solo archivo, cero URLs externas, CSP SHA-256 verificada intentando inyectar `<script>`/`eval`/`fetch`, **22 payloads XSS/inyección** en cada campo, enlaces `#hash` malformados y cero tráfico de red o almacenamiento local. |

---

## 5. Estructura del Repositorio

```text
4ruy-loanlab/
├── sitio/
│   └── index.html        # Aplicación completa autónoma (~123 KB, sellada con SHA-256)
├── pruebas/
│   └── matriz.js         # Matriz determinista de 49 pruebas (BigInt + Chrome CDP)
├── publicar/
│   ├── sellar.js         # Generador de hashes SHA-256 para la CSP y cabeceras HTTP
│   └── servir.js         # Servidor local de desarrollo con las cabeceras de seguridad
├── README.md             # Documentación bilingüe completa (ES / EN)
├── LICENSE               # Licencia abierta MIT
└── .gitignore
```

---

## 6. Cómo Ejecutarlo, Modificarlo y Auditarlo Localmente

Requisitos: **Node.js 18+** (y Chrome o Microsoft Edge instalado para las pruebas de navegador). **No requiere `npm install`.**

```bash
# 1. Clonar el repositorio
git clone https://github.com/ernestoh0183/4ruy-loanlab.git
cd 4ruy-loanlab

# 2. (Si editas sitio/index.html) Recalcular y sellar los hashes SHA-256 de la CSP
node publicar/sellar.js

# 3. Ver la calculadora localmente con las cabeceras de seguridad activas
node publicar/servir.js
# Abre http://127.0.0.1:8780/

# 4. Ejecutar la matriz completa de 49 pruebas deterministas (objetivo: 100/100)
node pruebas/matriz.js

# O ejecutar solo un área específica (Cálculo, Uso, Gráficos, Diseño o Seguridad)
node pruebas/matriz.js seguridad
```

> **Importante:** Si editas `sitio/index.html` y lo subes sin correr `node publicar/sellar.js`, la CSP bloqueará el script porque su hash SHA-256 ya no coincidirá.

---

## 7. Despliegue en Webhosting Compartido ($0)

Sube **únicamente** `sitio/index.html` a cualquier carpeta estática (por ejemplo `public_html/apps/LoanLab/index.html`), GitHub Pages, Cloudflare Pages o Netlify. No necesita PHP, Node ni base de datos en el servidor.

---
---

<a id="english"></a>

# 4Ruy LoanLab — Daily Simple-Interest Loan & Refinance Calculator (Single HTML File · SHA-256 Self-Sealed CSP)

> 🌐 **Language / Idioma:** [🇪🇸 Español](#espanol) · [🇺🇸 English](#english)
>
> **Live Demo:** https://www.4ruy.com/apps/LoanLab/  
> **4Ruy Labs Ecosystem:** https://www.4ruy.com/labs/ · Companion FinTech app: [4Ruy WealthLab](https://github.com/ernestoh0183/4ruy-wealthlab)

[![License: MIT](https://img.shields.io/badge/License-MIT-0052FF.svg)](LICENSE)
[![Deterministic Audit](https://img.shields.io/badge/Deterministic_Matrix-49%2F49_(100%2F100)-16A34A.svg)](pruebas/matriz.js)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0_CDNs_%C2%B7_1_HTML-0F172A.svg)](sitio/index.html)
[![Security CSP](https://img.shields.io/badge/CSP-SHA--256_Self--Sealed-00B4D8.svg)](publicar/sellar.js)

---

## 1. What Problem Does 4Ruy LoanLab Solve?

Most online loan calculators assume idealized 30-day months, accumulate floating-point rounding drift, ignore how biweekly or weekly payment splits actually interact with daily interest accrual, and ship your inputs to ad-tracked backends.

**4Ruy LoanLab** is a **100% self-contained single-file HTML financial tool (`~123 KB`)**, natively bilingual (**EN / ES**), with zero external dependencies and verifiable zero-network privacy:

1. **Exact daily simple interest (`balance × rate ÷ 365 × days`):** tracks actual 28-, 29- (leap year), 30-, and 31-day calendar spans with zero floating-point drift.
2. **Split payments & up to 10 extra principal payments:** compare monthly, twice-a-month (24/yr), biweekly (26/yr), and weekly (52/yr) cadences combined with one-time, weekly, biweekly, semi-monthly, monthly, or annual extra principal payments.
3. **Interactive refinance comparator:** drag directly on the balance chart to test refinancing in any month, include closing costs, toggle whether existing extra payments carry over, and get an explicit warning when a lower monthly payment actually increases total cost.
4. **Target payoff solver:** binary search (`abonoPara`) computes the exact minimum whole-dollar monthly extra payment needed to be debt-free by any chosen month.

---

## 2. Architecture (1 File · 0 Dependencies · 0 Network Requests)

- **Integer-cent & UTC-day engine:** all money is stored as integer cents (`$20,000 = 2000000`), APR as integer basis points (`15% = 1500`), and dates as UTC integer days (`Date.UTC / 86400000`) — immune to IEEE-754 drift and DST shifts.
- **Serverless shareable links (`#hash`):** clicking **Copy link** serializes the full scenario into the URL fragment (`#...`), which browsers never transmit to HTTP servers.
- **SHA-256 self-sealed Content Security Policy (`publicar/sellar.js`):** computes exact SHA-256 digests of the inline `<script>` and `<style>` blocks and seals `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ...">`. No `'unsafe-inline'`, no `'unsafe-eval'`, no external URLs.
- **1-page executive print layout (`@media print`):** automatically strips UI chrome and fits either Loan or Refinance views cleanly onto a single page.

---

## 3. Deterministic Verification Matrix (`49/49 = 100/100`)

[`pruebas/matriz.js`](pruebas/matriz.js) cross-checks the calculator against a completely independent day-by-day `BigInt` reference engine and automates headless Chrome/Edge via raw CDP (zero npm packages):

- **Calculation (`15/15`):** 5,520 monthly payment cases, 13,824 daily-balance schedules, 5,184 split-payment plans, 3,840 extra-payment frequency matrices, 6,480 refinance scenarios, leap years, 0% APR, and 45 malformed inputs.
- **Interaction (`18/18`):** 60 live DOM screen reconciliations, sliders, keyboard inputs, tooltips, dynamic FAQs, full amortization table, `#hash` round-trip, drag-to-refinance, and 100% Spanish-free English mode.
- **Charts (`5/5`):** exact SVG path geometry checks, dual month/year axis across 6–120 months, zero label collisions from `320px` to `1366px`, and `prefers-reduced-motion` handling.
- **Design & A11y (`6/6`):** zero horizontal overflow across 10 widths (`320–1920px`) in ES & EN, WCAG AA `≥ 4.5:1` contrast on every visible text node, `≥ 13px` typography, `≥ 38px` touch targets, full `Tab` focus visibility, and verified **1-page PDF print**.
- **Security (`5/5`):** single-file guarantee, zero external URLs, live CSP violation enforcement test, **22 XSS/injection payloads** tested across every input field, fuzzed `#hash` parameters, and zero network requests, cookies, or web storage.

---

## 4. Quick Start (No `npm install` Needed)

Requires **Node.js 18+** (plus Chrome or Edge to run the browser test suite):

```bash
git clone https://github.com/ernestoh0183/4ruy-loanlab.git
cd 4ruy-loanlab

# Re-seal SHA-256 CSP hashes after editing sitio/index.html
node publicar/sellar.js

# Serve locally with production security headers (http://127.0.0.1:8780/)
node publicar/servir.js

# Run the complete 49-test deterministic audit matrix (target: 100/100)
node pruebas/matriz.js
```

To deploy anywhere for **$0**, upload only `sitio/index.html` to any static host.

---

## License

Released under the [MIT License](LICENSE) — © 2026 [4Ruy.com](https://www.4ruy.com/).
