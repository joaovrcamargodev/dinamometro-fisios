// Silhueta própria (frente e costas) com a região avaliada colorida por lado.
// Coordenadas das regiões são do membro que aparece à esquerda; o outro é espelhado.
const COR = { verde: '#2e9e5b', amarelo: '#e0a100', vermelho: '#d64545' };

const P = {
  head: '<ellipse cx="100" cy="30" rx="16" ry="20"/><path d="M91 48h18v16H91z"/>',
  torso: 'M100 62C82 62 58 66 52 80C48 92 51 120 57 150C61 172 67 190 66 208L134 208C133 190 139 172 143 150C149 120 152 92 148 80C142 66 118 62 100 62Z',
  arm: 'M54 80C42 84 34 102 32 130C30 160 26 186 24 206L36 210C40 190 46 164 50 140C54 122 58 102 62 88Z',
  leg: 'M66 206C60 235 60 265 64 295C66 320 64 345 68 372C70 392 72 402 74 412L92 412C91 396 90 380 90 366C90 345 94 320 94 295C96 265 100 240 100 222L100 206Z',
  foot: 'M74 410C68 418 70 426 80 427L94 427C94 420 93 415 92 411Z',
};
const REG = {
  front: {
    quadriceps: ['M68 228C63 250 62 272 66 290L87 289C89 266 90 244 91 226Z', 262],
    adutores: ['M91 226L99 224C98 244 96 268 93 288L87 289C89 266 90 244 91 226Z', 262],
    abdutores: ['M66 210C60 224 60 238 63 248L72 248C72 236 73 222 76 210Z', 226],
  },
  back: {
    posterior: ['M67 228C62 250 62 274 66 292L94 292C96 272 99 248 100 226Z', 262],
    panturrilha: ['M66 304C62 322 64 346 70 366L88 366C93 346 94 322 92 304C84 298 74 298 66 304Z', 335],
    abdutores: ['M64 206C58 218 58 230 64 242C72 246 80 240 84 230C84 220 82 210 80 204Z', 226],
  },
};

function leg(view, regiao, cls, lado, mirror) {
  const r = REG[view][regiao];
  const g = [`<path class="bd" d="${P.leg}"/><path class="bd" d="${P.foot}"/>`];
  if (r) {
    const c = cls && COR[cls];
    g.push(`<path d="${r[0]}" fill="${c || 'var(--bodyhi)'}" ${c ? 'stroke="#0b1f4f80" stroke-width="1"' : ''} opacity="${c ? 0.95 : 0.55}"/>`);
  }
  const y = r ? r[1] : 262;
  const badge = `<g transform="translate(${mirror ? 158 : 42} ${y})"><circle r="11" class="badge"/><text y="4" text-anchor="middle">${lado}</text></g>`;
  return mirror
    ? `<g transform="translate(200 0) scale(-1 1)">${g.join('')}</g>${badge}`
    : `${g.join('')}${badge}`;
}

function figure(view, regiao, cls) {
  const L = view === 'front' ? 'D' : 'E', R = view === 'front' ? 'E' : 'D';
  const cl = lado => (cls || {})[lado] || null;
  return `<g>
    <g class="bd">${P.head}</g>
    <path class="bd" d="${P.torso}"/><path class="bd" d="${P.arm}"/><path class="bd" d="${P.arm}" transform="translate(200 0) scale(-1 1)"/>
    ${view === 'back' ? '<path d="M100 66V200" class="ln"/><path d="M100 206C92 214 84 216 76 212M100 206C108 214 116 216 124 212" class="ln" fill="none"/>' : '<path d="M100 66V130M82 96C90 100 110 100 118 96" class="ln" fill="none"/>'}
    ${leg(view, regiao, cl(L), L, false)}
    ${leg(view, regiao, cl(R), R, true)}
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
    <span><i style="background:${COR.verde}"></i>Lado mais forte, ou assimetria até 10%</span>
    <span><i style="background:${COR.amarelo}"></i>Assimetria de 10 a 20%</span>
    <span><i style="background:${COR.vermelho}"></i>Lado mais fraco, assimetria acima de 20%</span></div>`;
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
