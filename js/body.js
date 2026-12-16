// Silhueta própria (frente e costas) com a região avaliada colorida por lado.
// Coordenadas das regiões são do membro que aparece à esquerda; o outro é espelhado.
const COR = { verde: '#2e9e5b', amarelo: '#e0a100', vermelho: '#d64545' };

const M = d => `<path d="${d}"/><path d="${d}" transform="translate(200 0) scale(-1 1)"/>`;   // metade esquerda + espelho
const P = {
  head: 'M100 14C87 14 82 25 83 36C84 44 87 50 92 52C92 58 91 62 87 68L113 68C109 62 108 58 108 52C113 50 116 44 117 36C118 25 113 14 100 14Z',
  ears: 'M83 34C79 33 78 40 82 44M117 34C121 33 122 40 118 44',
  torso: 'M88 68C76 70 62 72 56 80C52 88 53 104 57 124C60 140 64 152 64 166C63 180 60 192 60 206C70 214 86 220 100 224C114 220 130 214 140 206C140 192 137 180 136 166C136 152 140 140 143 124C147 104 148 88 144 80C138 72 124 70 112 68Z',
  arm: 'M58 78C46 78 38 90 36 108C34 128 32 146 31 160C29 178 26 194 24 208C23 214 24 222 26 228C28 234 32 236 34 232C36 226 36 218 38 210C41 194 44 178 47 162C49 146 52 126 55 108C56 98 57 88 58 78Z',
  leg: 'M60 206C55 230 54 258 58 284C60 296 62 306 63 316C60 334 60 356 63 376C65 392 66 402 67 414L68 424C62 428 60 434 62 440C70 444 86 444 92 440C92 434 90 428 88 422C88 408 88 392 88 378C90 356 92 334 92 316C94 304 96 296 97 284C99 262 100 244 100 224Z',
};
// detalhes do desenho (linhas finas, só estética)
const DET = {
  front: M('M96 76C90 78 82 78 74 76') + M('M97 94C90 100 76 102 66 96') + M('M89 112C87 128 89 146 93 164') + M('M76 188C84 198 92 206 98 212') +
    '<path d="M100 74V160"/><path d="M91 124H109M91 140H109M93 154H107"/><circle cx="100" cy="148" r="1.6"/>' + M('M44 112C44 128 42 146 40 160'),
  back: '<path d="M100 70V206"/>' + M('M91 86C80 90 72 98 72 112C78 116 88 112 94 104') + M('M62 206C62 218 76 228 98 226') + M('M60 150C66 160 72 172 74 186'),
};
const KNEE = { front: M('M69 306C73 300 83 300 90 304C86 312 74 314 69 306Z'), back: M('M66 304C74 308 86 308 92 303') };
const REG = {
  front: {
    quadriceps: [['M61 232C57 254 56 276 60 297C67 301 79 301 88 297C90 278 90 252 89 228C80 226 69 228 61 232Z'], 266, ['M76 234V294', 'M67 244C65 262 66 280 69 294', 'M85 266C84 280 82 290 79 296']],
    adutores: [['M90 228L99 226C100 250 98 274 94 297L88 297C90 278 90 252 90 228Z'], 262, []],
    abdutores: [['M61 210C57 222 58 234 62 244L73 240C73 228 75 216 79 208Z'], 226, []],
  },
  back: {
    posterior: [['M62 238C58 258 58 280 62 298L94 298C96 278 98 254 98 232C86 228 72 230 62 238Z'], 266, ['M80 236V296']],
    panturrilha: [['M62 318C59 336 61 356 66 372L77 372C78 356 78 334 76 316C70 312 66 314 62 318Z', 'M79 316C79 334 79 356 78 372L90 372C93 356 94 336 92 318C88 314 83 314 79 316Z'], 344, []],
    abdutores: [['M58 204C52 218 54 234 62 246C72 248 82 242 88 232C88 220 84 210 80 202Z'], 226, []],
  },
};

function leg(view, regiao, cls, lado, mirror) {
  const r = REG[view][regiao];
  const g = [`<path class="bd" d="${P.leg}"/>`];
  if (r) {
    const c = cls && COR[cls];
    for (const d of r[0]) g.push(`<path d="${d}" fill="${c || 'var(--bodyhi)'}" stroke="${c ? '#0b1f4f80' : 'none'}" stroke-width="1" opacity="${c ? 0.96 : 0.55}"/>`);
    g.push(`<g class="ln" fill="none">${r[2].map(d => `<path d="${d}"/>`).join('')}</g>`);
  }
  const y = r ? r[1] : 262;
  const badge = `<g transform="translate(${mirror ? 170 : 30} ${y})"><circle r="11" class="badge"/><text y="4" text-anchor="middle">${lado}</text></g>`;
  return mirror
    ? `<g transform="translate(200 0) scale(-1 1)">${g.join('')}</g>${badge}`
    : `${g.join('')}${badge}`;
}

function figure(view, regiao, cls) {
  const L = view === 'front' ? 'D' : 'E', R = view === 'front' ? 'E' : 'D';
  const cl = lado => (cls || {})[lado] || null;
  return `<g>
    <ellipse cx="100" cy="446" rx="62" ry="5" class="sh"/>
    <path class="bd" d="${P.head}"/><path class="ln" fill="none" d="${P.ears}"/>
    <path class="bd" d="${P.torso}"/><path class="bd" d="${P.arm}"/><path class="bd" d="${P.arm}" transform="translate(200 0) scale(-1 1)"/>
    <g class="ln" fill="none">${DET[view]}</g>
    ${leg(view, regiao, cl(L), L, false)}
    ${leg(view, regiao, cl(R), R, true)}
    <g class="ln" fill="none">${KNEE[view]}</g>
  </g>`;
}

// regiao: quadriceps|posterior|panturrilha|adutores|abdutores|outro; cls: {D:'verde'|..., E:...}
export function bodySVG(regiao, cls) {
  return `<svg class="body" viewBox="0 0 440 470" role="img" aria-label="Silhueta com as regiões avaliadas">
    <g>${figure('front', regiao, cls)}</g>
    <g transform="translate(240 0)">${figure('back', regiao, cls)}</g>
    <text x="100" y="458" class="cap" text-anchor="middle">Frente</text>
    <text x="340" y="458" class="cap" text-anchor="middle">Costas</text>
  </svg>`;
}

export function legendHTML() {
  return `<div class="legend">
    <span><i style="background:${COR.verde}"></i>Lado mais forte</span>
    <span><i style="background:${COR.amarelo}"></i>Lado mais fraco, diferença de 10 a 20%</span>
    <span><i style="background:${COR.vermelho}"></i>Lado mais fraco, diferença acima de 20%</span></div>`;
}

// Curvas força x tempo sobrepostas (D e E), alinhadas no início do esforço
export function curvesSVG(meds) {
  const cs = meds.filter(m => Array.isArray(m.curva) && m.curva.length > 2);
  if (!cs.length) return '';
  const W = 640, H = 240, ml = 44, mb = 28, mt = 10, mr = 10;
  let tmax = 1, fmax = 1;
  for (const m of cs) for (const [t, f] of m.curva) { if (t > tmax) tmax = t; if (f > fmax) fmax = f; }
  fmax *= 1.1;
  const X = t => ml + Math.max(0, t + 0.25) / (tmax + 0.25) * (W - ml - mr), Y = f => H - mb - f / fmax * (H - mb - mt);
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = fmax * i / 4, y = Y(v); g += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" class="gl"/><text x="${ml - 6}" y="${y + 4}" text-anchor="end" class="ax">${v.toFixed(0)}</text>`; }
  for (let i = 0; i <= 5; i++) { const t = tmax * i / 5; g += `<text x="${X(t)}" y="${H - 8}" text-anchor="middle" class="ax">${t.toFixed(1).replace('.', ',')} s</text>`; }
  for (const m of cs) g += `<polyline fill="none" class="cv ${m.lado}" points="${m.curva.map(([t, f]) => `${X(t).toFixed(1)},${Y(f).toFixed(1)}`).join(' ')}"/>`;
  return `<svg class="curves" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curvas de força">${g}</svg>
    <div class="legend"><span><i class="cD"></i>Direito</span><span><i class="cE"></i>Esquerdo</span><span class="muted">kgf × tempo, alinhado no início do esforço</span></div>`;
}
