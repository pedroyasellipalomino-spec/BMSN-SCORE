/* Zaperoco — naipes de la baraja española dibujados en SVG (estilo clásico).
   Marco con "pintas" (cortes del filete que dicen el palo: oros 0, copas 1, espadas 2, bastos 3),
   índices en las esquinas, palos repetidos según el número y figuras: sota (10), caballo (11) y rey (12). */

const K = "#1b1b1b";          // contorno
const ROJO = "#c8202b", AMA = "#f2b705", AZUL = "#1f5fae", VERDE = "#2e8b3e", PIEL = "#f4caa1", CREMA = "#fffdf7";
const PINTAS = { o: 0, c: 1, e: 2, b: 3 };
const ROPA = { o: [ROJO, AZUL], c: [AZUL, ROJO], e: [VERDE, ROJO], b: [ROJO, VERDE] };

// ---------- Palos (centrados en 0,0) ----------
const OROS = `<circle r="10" fill="${AMA}" stroke="${K}" stroke-width=".9"/>
  <circle r="7.4" fill="${ROJO}" stroke="${K}" stroke-width=".5"/>
  <circle r="5.2" fill="${AMA}" stroke="${K}" stroke-width=".5"/>
  <path d="M0-4.2L1.2-1.2 4.2 0 1.2 1.2 0 4.2-1.2 1.2-4.2 0-1.2-1.2z" fill="${AZUL}" stroke="${K}" stroke-width=".35"/>
  <circle r="1.1" fill="${AMA}"/>`;
const COPAS = `<path d="M-9-11h18c0 7.6-3.8 11-9 11s-9-3.4-9-11z" fill="${AMA}" stroke="${K}" stroke-width=".9"/>
  <path d="M-9-11h18v2.6h-18z" fill="${ROJO}" stroke="${K}" stroke-width=".6"/>
  <path d="M-6.4-6c1 3.2 3 4.6 6.4 4.6" fill="none" stroke="#fff" stroke-width=".9" opacity=".7"/>
  <path d="M-1.6 0h3.2v3h-3.2z" fill="${AMA}" stroke="${K}" stroke-width=".6"/>
  <ellipse cy="4.4" rx="3.2" ry="1.8" fill="${ROJO}" stroke="${K}" stroke-width=".6"/>
  <path d="M-1.4 6h2.8v3.4h-2.8z" fill="${AMA}" stroke="${K}" stroke-width=".6"/>
  <path d="M-7 12.4c0-2.4 3-3.2 7-3.2s7 .8 7 3.2z" fill="${AMA}" stroke="${K}" stroke-width=".8"/>`;
const ESPADA = `<path d="M0-27l2.8 5.4V12h-5.6v-33.6z" fill="#b9d3ee" stroke="${K}" stroke-width=".8"/>
  <path d="M0-23v34" stroke="${AZUL}" stroke-width=".9"/>
  <path d="M-10 11.4q10-2.4 20 0v3.6q-10-2.4-20 0z" fill="${AMA}" stroke="${K}" stroke-width=".7"/>
  <circle cx="-10" cy="13.2" r="1.8" fill="${ROJO}" stroke="${K}" stroke-width=".5"/><circle cx="10" cy="13.2" r="1.8" fill="${ROJO}" stroke="${K}" stroke-width=".5"/>
  <path d="M-2 15h4v8.6h-4z" fill="${ROJO}" stroke="${K}" stroke-width=".6"/>
  <path d="M-2 17.6h4M-2 20.4h4" stroke="${AMA}" stroke-width=".8"/>
  <circle cy="26" r="2.8" fill="${AMA}" stroke="${K}" stroke-width=".7"/>`;
const BASTO = `<path d="M-2.4 27l-3-40q-.6-14 5.4-14t5.4 14l-3 40z" fill="#7fb24a" stroke="${K}" stroke-width=".9"/>
  <path d="M-1.2 24l-1.6-34" stroke="#b7d98a" stroke-width="1.1" stroke-linecap="round"/>
  <path d="M-4.6-6l-3.6-2.4M4.4 2l3.6-2M-3.8 12l-3.4 2" stroke="${K}" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M-4.6-6l-3.6-2.4M4.4 2l3.6-2M-3.8 12l-3.4 2" stroke="#e8742c" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M0-27c-2.4-3.4.6-6 2.6-4.4" fill="none" stroke="${VERDE}" stroke-width="1.6" stroke-linecap="round"/>
  <ellipse cx="3.2" cy="-31" rx="2.6" ry="1.4" fill="${VERDE}" stroke="${K}" stroke-width=".5" transform="rotate(-30 3.2 -31)"/>
  <path d="M-2.6 27h5.2" stroke="${K}" stroke-width="1.2"/>`;
const PALO = { o: OROS, c: COPAS, e: ESPADA, b: BASTO };

const g = (p, x, y, s = 1, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${PALO[p]}</g>`;

// ---------- Distribución de los palos según el número ----------
function pips(n, p) {
  const largo = p === "e" || p === "b";
  if (n === 1) return largo ? g(p, 50, 77, 1.85, p === "e" ? 0 : 8) : g(p, 50, 76, 2.45);
  if (!largo) {
    const s = n <= 3 ? 1.35 : 1.15;
    const P = {
      2: [[50, 44], [50, 108]],
      3: [[50, 36], [50, 76], [50, 116]],
      4: [[32, 44], [68, 44], [32, 108], [68, 108]],
      5: [[32, 38], [68, 38], [50, 76], [32, 114], [68, 114]],
      6: [[32, 36], [68, 36], [32, 76], [68, 76], [32, 116], [68, 116]],
      7: [[32, 32], [68, 32], [50, 54], [32, 76], [68, 76], [32, 116], [68, 116]],
    }[n];
    return P.map(([x, y]) => g(p, x, y, s)).join("");
  }
  // Espadas y bastos: se cruzan en aspa, como en la baraja clásica
  const A = 24;
  const aspa = (x, y, sc) => g(p, x, y, sc, -A) + g(p, x, y, sc, A);
  const recta = (x, y, sc) => g(p, x, y, sc, 0);
  return {
    2: aspa(50, 77, 1.1),
    3: aspa(50, 77, 1.1) + recta(50, 77, 1.1),
    4: aspa(31, 77, .95) + aspa(69, 77, .95),
    5: aspa(31, 77, .95) + aspa(69, 77, .95) + recta(50, 77, .95),
    6: aspa(30, 50, .8) + aspa(70, 50, .8) + aspa(50, 106, .8),
    7: aspa(30, 50, .8) + aspa(70, 50, .8) + aspa(50, 106, .8) + recta(50, 50, .8),
  }[n];
}

// ---------- Figuras ----------
function rey(p) {
  const [a, b] = ROPA[p];
  return `<path d="M30 130l6-62q14-10 28 0l6 62z" fill="${a}" stroke="${K}" stroke-width="1"/>
    <path d="M46 62h8l2 68h-12z" fill="${AMA}" stroke="${K}" stroke-width=".8"/>
    <path d="M46 78h8M45.6 92h8.8M45 106h10M44.6 120h10.8" stroke="${ROJO}" stroke-width="1.2"/>
    <path d="M36 68q-8 10-6 30l7 1 2-24z" fill="${b}" stroke="${K}" stroke-width=".9"/>
    <path d="M64 68q9 6 10 16l-6 4-5-8z" fill="${b}" stroke="${K}" stroke-width=".9"/>
    <circle cx="70" cy="86" r="3.4" fill="${PIEL}" stroke="${K}" stroke-width=".7"/>
    <path d="M38 64q12 8 24 0l-2-6H40z" fill="#fff" stroke="${K}" stroke-width=".8"/>
    <circle cx="50" cy="46" r="10" fill="${PIEL}" stroke="${K}" stroke-width=".9"/>
    <path d="M40 47q2 14 10 15t10-15q-4 4-10 4t-10-4z" fill="#e9e3d6" stroke="${K}" stroke-width=".8"/>
    <path d="M46 52q4 2 8 0" stroke="${K}" stroke-width=".7" fill="none"/>
    <circle cx="46.4" cy="44" r=".9" fill="${K}"/><circle cx="53.6" cy="44" r=".9" fill="${K}"/>
    <path d="M39 38l-1-12 6 5 6-8 6 8 6-5-1 12z" fill="${AMA}" stroke="${K}" stroke-width=".9"/>
    <circle cx="50" cy="31" r="1.6" fill="${ROJO}"/><circle cx="42" cy="33" r="1.2" fill="${AZUL}"/><circle cx="58" cy="33" r="1.2" fill="${AZUL}"/>
    <path d="M40 130h8v4h-9zM52 130h8l1 4h-9z" fill="${K}"/>
    ${p === "e" || p === "b" ? g(p, 72, 74, .82, p === "e" ? 0 : 14) : g(p, 74, 78, 1.05)}`;
}
function sota(p) {
  const [a, b] = ROPA[p];
  return `<path d="M43 100h6l-.6 30h-5zM51 100h6l-.4 30h-5z" fill="${b}" stroke="${K}" stroke-width=".9"/>
    <path d="M42 130h7v4h-8zM51 130h7l1 4h-8z" fill="${K}"/>
    <path d="M36 58q14-6 28 0l5 44q-19 6-38 0z" fill="${a}" stroke="${K}" stroke-width="1"/>
    <path d="M33 86q17 5 34 0l.6 5q-17.6 5-35.2 0z" fill="${AMA}" stroke="${K}" stroke-width=".7"/>
    <path d="M46 58v28M54 58v28" stroke="${AMA}" stroke-width="1.2"/>
    <path d="M36 60q-7 12-5 24l6 1 3-18z" fill="${b}" stroke="${K}" stroke-width=".9"/>
    <path d="M64 60q8 2 10 10l-5 4-6-6z" fill="${b}" stroke="${K}" stroke-width=".9"/>
    <circle cx="72" cy="70" r="3" fill="${PIEL}" stroke="${K}" stroke-width=".7"/>
    <path d="M42 58q8 5 16 0l-1-4H43z" fill="#fff" stroke="${K}" stroke-width=".8"/>
    <circle cx="50" cy="45" r="9" fill="${PIEL}" stroke="${K}" stroke-width=".9"/>
    <path d="M41.4 46q-1.4-8 3-11 6 3 15 0 3 4 1.4 11-1-5-4-6-5 2-11 0-3 1-4.4 6z" fill="#8a4b1c" stroke="${K}" stroke-width=".7"/>
    <circle cx="46.6" cy="45.6" r=".9" fill="${K}"/><circle cx="53.4" cy="45.6" r=".9" fill="${K}"/>
    <path d="M47 50.6q3 1.6 6 0" stroke="${K}" stroke-width=".7" fill="none"/>
    <ellipse cx="50" cy="34.6" rx="14" ry="3.2" fill="${b}" stroke="${K}" stroke-width=".9"/>
    <path d="M42 34q0-9 8-9t8 9z" fill="${b}" stroke="${K}" stroke-width=".9"/>
    <path d="M57 28q10-10 14-2-6 0-12 5z" fill="${ROJO}" stroke="${K}" stroke-width=".7"/>
    ${p === "e" || p === "b" ? g(p, 74, 58, .74, p === "e" ? 0 : 12) : g(p, 75, 60, .95)}`;
}
function caballo(p) {
  const [a, b] = ROPA[p];
  return `<path d="M30 104l-3 28M38 108l1 24M62 108l-2 24M70 104l4 28" stroke="${K}" stroke-width="5" stroke-linecap="round"/>
    <path d="M30 104l-3 28M38 108l1 24M62 108l-2 24M70 104l4 28" stroke="#f2ece0" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M24 92q-8 10-4 24 3-10 8-14z" fill="#6b3b17" stroke="${K}" stroke-width=".8"/>
    <ellipse cx="48" cy="98" rx="26" ry="13" fill="#f2ece0" stroke="${K}" stroke-width="1"/>
    <path d="M66 92q2-16 8-24l10 4q4 8-2 12l-6-2q-2 8-4 14z" fill="#f2ece0" stroke="${K}" stroke-width="1"/>
    <path d="M72 68q4-6 8-2l-2 6z" fill="#6b3b17" stroke="${K}" stroke-width=".7"/>
    <circle cx="78" cy="73" r=".9" fill="${K}"/>
    <path d="M70 70q-4 6-4 16" stroke="#6b3b17" stroke-width="2.6" fill="none"/>
    <path d="M36 86h22l2 16H34z" fill="${ROJO}" stroke="${K}" stroke-width=".9"/>
    <path d="M36 90h24" stroke="${AMA}" stroke-width="1.4"/>
    <path d="M42 98l-2 16h5l3-14z" fill="${b}" stroke="${K}" stroke-width=".8"/>
    <path d="M38 60q10-5 20 0l2 28H36z" fill="${a}" stroke="${K}" stroke-width="1"/>
    <path d="M38 80h22" stroke="${AMA}" stroke-width="1.6"/>
    <path d="M38 62q-8 4-12 2l-1 5q8 3 15-2z" fill="${b}" stroke="${K}" stroke-width=".8"/>
    <circle cx="25" cy="66" r="2.8" fill="${PIEL}" stroke="${K}" stroke-width=".7"/>
    <circle cx="48" cy="49" r="7.6" fill="${PIEL}" stroke="${K}" stroke-width=".9"/>
    <circle cx="50.4" cy="48.4" r=".85" fill="${K}"/>
    <path d="M40 46q0-10 8-10t9 9z" fill="${b}" stroke="${K}" stroke-width=".9"/>
    <path d="M44 37q-6-8 2-10 2 4 0 10z" fill="${ROJO}" stroke="${K}" stroke-width=".6"/>
    ${p === "e" || p === "b" ? g(p, 21, 64, .62, p === "e" ? -18 : -10) : g(p, 22, 60, .9)}`;
}

// ---------- Marco con pintas ----------
function marco(p) {
  const x0 = 7, x1 = 93, y0 = 7, y1 = 143, n = PINTAS[p];
  const linea = (y) => {
    if (!n) return `M${x0} ${y}H${x1}`;
    // n cortes repartidos en el filete superior/inferior
    const hueco = 5, tramo = (x1 - x0 - n * hueco) / (n + 1);
    let d = "", x = x0;
    for (let i = 0; i <= n; i++) { d += `M${x} ${y}h${tramo}`; x += tramo + hueco; }
    return d;
  };
  return `<path d="${linea(y0)}${linea(y1)}M${x0} ${y0}V${y1}M${x1} ${y0}V${y1}" fill="none" stroke="${K}" stroke-width="1.1"/>`;
}

const FUENTE = `font-family="Georgia,'Times New Roman',Times,serif" font-weight="700" font-size="22" stroke="${K}" stroke-width=".6" fill="${K}"`;
const indice = (n) => `<text x="${n > 9 ? 17 : 15}" y="28" text-anchor="middle" ${FUENTE}>${n}</text>
  <text x="${n > 9 ? 83 : 85}" y="137" text-anchor="middle" ${FUENTE}>${n}</text>`;

/** SVG de la cara de una carta ("1e", "12o"…). `mini` = versión simplificada para cartas pequeñas. */
export function caraSVG(c, mini = false) {
  const n = parseInt(c, 10), p = c.slice(-1);
  if (mini) {
    return `<svg viewBox="0 0 100 150" aria-hidden="true"><rect width="100" height="150" fill="${CREMA}"/>
      <text x="8" y="46" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="48" fill="${K}">${n}</text>
      ${p === "e" || p === "b" ? g(p, 66, 98, 1.55, p === "b" ? 12 : 8) : g(p, 54, 104, 3.3)}</svg>`;
  }
  const cuerpo = n === 10 ? sota(p) : n === 11 ? caballo(p) : n === 12 ? rey(p) : pips(n, p);
  return `<svg viewBox="0 0 100 150" aria-hidden="true"><rect width="100" height="150" fill="${CREMA}"/>${marco(p)}${indice(n)}${cuerpo}</svg>`;
}

/** SVG del reverso clásico. */
export function dorsoSVG() {
  return `<svg viewBox="0 0 100 150" aria-hidden="true"><rect width="100" height="150" fill="#fff"/>
    <rect x="6" y="6" width="88" height="138" rx="4" fill="#b3121d"/>
    <svg x="6" y="6" width="88" height="138"><path d="${Array.from({ length: 22 }, (_, i) => `M${i * 11 - 140} 0l138 138M${i * 11} 0l-138 138`).join("")}" stroke="#e8505a" stroke-width="1.1" opacity=".55"/></svg>
    <rect x="6" y="6" width="88" height="138" rx="4" fill="none" stroke="#7a0a12" stroke-width="1.5"/>
    <rect x="11" y="11" width="78" height="128" rx="3" fill="none" stroke="#f2d27a" stroke-width="1"/>
    <ellipse cx="50" cy="75" rx="19" ry="27" fill="#b3121d" stroke="#f2d27a" stroke-width="1.4"/>
    <ellipse cx="50" cy="75" rx="13" ry="20" fill="none" stroke="#f2d27a" stroke-width=".8"/>
    <path d="M50 60l4 15-4 15-4-15z" fill="#f2d27a"/></svg>`;
}
