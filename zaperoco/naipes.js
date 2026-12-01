/* Zaperoco — naipes de la baraja española, versión minimalista (SVG).
   Cara blanca, número grande del color del palo, icono plano del palo y, en las figuras,
   un emblema sencillo: sota (gorro con pluma), caballo (cabeza de caballo) y rey (corona). */

export const COLORES = { o: "#c48f00", c: "#c62828", e: "#1e5aa8", b: "#2e7d32" };
const FUENTE = `font-family="'Space Grotesk',system-ui,-apple-system,sans-serif" font-weight="700"`;

// Iconos de los palos, centrados en 0,0 (unos 24 de alto). `f` = color, `h` = color de los huecos.
const PALO = {
  o: (f, h) => `<circle r="11" fill="${f}"/><circle r="6.6" fill="${h}"/><circle r="3.4" fill="${f}"/>`,
  c: (f) => `<path d="M-10-11h20c0 8-4.4 11.6-10 11.6S-10-3-10-11z" fill="${f}"/><path d="M-1.5 0h3v6.6h-3z" fill="${f}"/><path d="M-7 12h14v-1.2c0-1.6-3-2.6-7-2.6s-7 1-7 2.6z" fill="${f}"/>`,
  e: (f) => `<path d="M0-14l2.6 3.4V3h-5.2v-13.6z" fill="${f}"/><rect x="-7.6" y="3" width="15.2" height="2.8" rx="1.4" fill="${f}"/><path d="M-1.5 5.8h3v5h-3z" fill="${f}"/><circle cy="12.4" r="2" fill="${f}"/>`,
  b: (f) => `<g transform="rotate(14)"><path d="M-1.8 13.4l-2.6-21q0-6.4 4.4-6.4t4.4 6.4l-2.6 21z" fill="${f}"/>
    <circle cx="-4.2" cy="-3" r="2.1" fill="${f}"/><circle cx="3.9" cy="3.2" r="1.9" fill="${f}"/><circle cx="-3" cy="8" r="1.6" fill="${f}"/></g>`,
};
const icono = (p, x, y, s, hueco = "#fff") => `<g transform="translate(${x} ${y}) scale(${s})">${PALO[p](COLORES[p], hueco)}</g>`;

// Emblemas de las figuras, centrados en 0,0 (unos 50 de alto)
const EMBLEMA = {
  12: (f) => `<path d="M-24 8l-3-26 13 12 14-20 14 20 13-12-3 26z" fill="${f}"/><rect x="-24" y="11" width="48" height="7" rx="2" fill="${f}"/>
    <circle cy="-6" r="3.2" fill="#fff"/><circle cx="-14" cy="0" r="2.4" fill="#fff"/><circle cx="14" cy="0" r="2.4" fill="#fff"/>`,
  11: (f) => `<path d="M-16 24h32l-2-10q-1-9 3-16 3-8-2-15-6-7-15-8l-3-5-3 6q-9 5-13 15l-1 6 7 3 6-5q4 0 5 3-2 8-11 14z" fill="${f}"/>
    <circle cx="2" cy="-12" r="2.4" fill="#fff"/><path d="M-12 26h28" stroke="${f}" stroke-width="4" stroke-linecap="round"/>`,
  10: (f) => `<path d="M-26 8q26-10 52 0-26 9-52 0z" fill="${f}"/><path d="M-13 5q0-20 13-20t13 20z" fill="${f}"/>
    <path d="M8-12q14-16 22-6-10-1-18 9z" fill="${f}"/><rect x="-13" y="-1" width="26" height="4" fill="#fff" opacity=".85"/>`,
};

const indice = (n, p, x, y, rot = 0) => `<g transform="translate(${x} ${y}) rotate(${rot})">
  <text x="0" y="0" text-anchor="middle" ${FUENTE} font-size="${n > 9 ? 25 : 30}" fill="${COLORES[p]}" letter-spacing="-1">${n}</text>
  ${icono(p, 0, 14, .58)}</g>`;

/** SVG de la cara de una carta ("1e", "12o"…). `mini` = versión para cartas pequeñas. */
export function caraSVG(c, mini = false) {
  const n = parseInt(c, 10), p = c.slice(-1), f = COLORES[p];
  if (mini) {
    return `<svg viewBox="0 0 100 150" aria-hidden="true"><rect width="100" height="150" fill="#fff"/>
      <text x="50" y="62" text-anchor="middle" ${FUENTE} font-size="${n > 9 ? 50 : 60}" fill="${f}" letter-spacing="-2">${n}</text>
      ${icono(p, 50, 108, 2.3)}</svg>`;
  }
  const centro = n >= 10
    ? `<g transform="translate(50 64) scale(.92)">${EMBLEMA[n](f)}</g>${icono(p, 50, 103, .9)}`
    : icono(p, 50, 75, n === 1 ? 2.35 : 1.75);
  const fondo = n === 1 ? `<circle cx="50" cy="75" r="33" fill="${f}" opacity=".08"/>` : "";
  return `<svg viewBox="0 0 100 150" aria-hidden="true"><rect width="100" height="150" fill="#fff"/>
    <rect x="5" y="5" width="90" height="140" rx="7" fill="none" stroke="${f}" stroke-opacity=".22" stroke-width="1.2"/>
    ${fondo}${indice(n, p, 19, 30)}${indice(n, p, 81, 120, 180)}${centro}</svg>`;
}

/** SVG del reverso. */
export function dorsoSVG() {
  return `<svg viewBox="0 0 100 150" aria-hidden="true"><rect width="100" height="150" fill="#a8141e"/>
    <rect x="7" y="7" width="86" height="136" rx="6" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>
    <g transform="translate(50 75)" fill="#fff" fill-opacity=".9">
      <circle r="17" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>
      <path d="M0-9l9 9-9 9-9-9z"/></g></svg>`;
}
