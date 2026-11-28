// Genera logo.svg, logo-mark.svg y texture.svg del front. Uso: node tools/make-logo.js
const fs = require('fs');
const out = (f, s) => fs.writeFileSync('frontend/' + f, s);

let teeth = '';
for (let i = 0; i < 16; i++) teeth += `<rect x="-10" y="-118" width="20" height="26" rx="3" transform="rotate(${i * 22.5})"/>`;

const defs = `
<defs>
  <linearGradient id="am" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset=".45" stop-color="#e2a93b"/><stop offset="1" stop-color="#8a5a10"/></linearGradient>
  <linearGradient id="am2" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#ffe08a"/><stop offset=".5" stop-color="#d49a2c"/><stop offset="1" stop-color="#7a4d0b"/></linearGradient>
  <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f4f4"/><stop offset=".5" stop-color="#b8bcc2"/><stop offset="1" stop-color="#6d7178"/></linearGradient>
  <radialGradient id="bg" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#2b2b2b"/><stop offset="1" stop-color="#0c0c0c"/></radialGradient>
  <pattern id="st" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><rect width="13" height="26" fill="#e2a93b"/><rect x="13" width="13" height="26" fill="#f6f1e4"/></pattern>
  <clipPath id="cap"><rect x="-17" y="-60" width="34" height="108" rx="17"/></clipPath>
  <filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#000" flood-opacity=".6"/></filter>
</defs>`;

const razor = `
<g filter="url(#sh)">
  <rect x="-70" y="-8" width="92" height="16" rx="8" fill="url(#steel)"/>
  <rect x="-66" y="-5" width="80" height="3" rx="1.5" fill="#fff" opacity=".55"/>
  <rect x="14" y="-10" width="58" height="20" rx="7" fill="#3a2410" stroke="url(#am)" stroke-width="2.5"/>
  <circle cx="16" cy="0" r="6.5" fill="url(#am)" stroke="#2a1a08" stroke-width="1.5"/>
  <rect x="34" y="-3" width="30" height="2.5" rx="1" fill="#e2a93b" opacity=".6"/>
</g>`;

const mark = `
<g>
  <g fill="url(#am)" filter="url(#sh)">${teeth}<circle r="106"/></g>
  <circle r="94" fill="#0f0f0f"/>
  <circle r="89" fill="none" stroke="url(#am2)" stroke-width="3"/>
  <circle r="82" fill="url(#bg)"/>
  <circle r="82" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="1.5"/>
  <g transform="rotate(-42)">${razor}</g>
  <g transform="scale(-1,1) rotate(-42)">${razor}</g>
  <g filter="url(#sh)">
    <rect x="-17" y="-60" width="34" height="108" rx="17" fill="#f6f1e4"/>
    <g clip-path="url(#cap)"><rect x="-17" y="-60" width="34" height="108" fill="url(#st)"/></g>
    <rect x="-17" y="-60" width="34" height="108" rx="17" fill="none" stroke="#0d0d0d" stroke-width="4"/>
    <rect x="-11" y="-52" width="6" height="92" rx="3" fill="#fff" opacity=".28"/>
    <rect x="-22" y="-74" width="44" height="16" rx="6" fill="url(#am)" stroke="#2a1a08" stroke-width="2"/>
    <rect x="-22" y="42" width="44" height="16" rx="6" fill="url(#am)" stroke="#2a1a08" stroke-width="2"/>
    <circle cy="-82" r="8" fill="url(#am)" stroke="#2a1a08" stroke-width="2"/>
  </g>
  <g fill="url(#am)"><path d="M-58 62l3.5 7 7.7 1.1-5.6 5.4 1.3 7.6-6.9-3.6-6.9 3.6 1.3-7.6-5.6-5.4 7.7-1.1z" transform="scale(.8)"/><path d="M58 62l3.5 7 7.7 1.1-5.6 5.4 1.3 7.6-6.9-3.6-6.9 3.6 1.3-7.6-5.6-5.4 7.7-1.1z" transform="translate(0 0) scale(.8)"/></g>
</g>`;

out('logo-mark.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-124 -124 248 248">${defs}${mark}</svg>`);
out('logo.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-130 -130 260 370">${defs}${mark}
  <g transform="translate(0 150)" text-anchor="middle" filter="url(#sh)">
    <text y="0" font-family="Impact,'Arial Black',Haettenschweiler,sans-serif" font-size="46" letter-spacing="6" fill="url(#am)" stroke="#2a1a08" stroke-width="1.2">GARAGE</text>
    <rect x="-96" y="10" width="192" height="3" rx="1.5" fill="#e2a93b" opacity=".7"/>
    <text y="40" font-family="Impact,'Arial Black',sans-serif" font-size="22" letter-spacing="9" fill="#f6f1e4">BARBERÍA 2</text>
  </g></svg>`);

// textura: grano de pelicula + fibra de carbono sutil
out('texture.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240">
<filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .9 -.35"/></filter>
<rect width="240" height="240" filter="url(#n)" opacity=".55"/></svg>`);
console.log('logos y textura generados');
