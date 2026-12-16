import { ANT, POST } from './bodydata.js';
// Figura de frente e de costas. A região avaliada é pintada por lado; o resto fica em azul claro.
const COR = { verde: '#2e9e5b', amarelo: '#e0a100', vermelho: '#d64545' };

// Grupo(s) de cada vista que formam a região do protocolo
const REGIAO = {
  quadriceps: { ant: ['quadriceps'] },
  adutores: { ant: ['abductors'], post: ['adductor'] },   // na base de dados, "abductors" de frente é a face interna da coxa
  abdutores: { post: ['gluteal'] },
  posterior: { post: ['hamstring'] },
  panturrilha: { post: ['calves', 'left_soleus', 'right_soleus'] },
};
const cy = p => { const v = p.split(' ').map(Number); let s = 0, n = 0; for (let i = 1; i < v.length; i += 2) { s += v[i]; n++; } return s / n; };

function vista(dados, alvo, ladoE, ladoD, cls, dx) {
  const sel = new Set(alvo || []);
  let g = '', ys = { L: [], R: [] };
  for (const [nome, lados] of Object.entries(dados)) {
    for (const [pos, lado] of [['L', ladoE], ['R', ladoD]]) {
      for (const pts of lados[pos]) {
        const on = sel.has(nome), c = on && cls && cls[lado] ? COR[cls[lado]] : null;
        if (on) ys[pos].push(cy(pts));
        g += `<polygon points="${pts}" class="${on ? 'mm on' : 'mm'}"${c ? ` style="fill:${c}"` : ''}/>`;
      }
    }
  }
  const badge = (pos, lado) => ys[pos].length ? `<g transform="translate(${pos === 'L' ? 70 : 930} ${Math.round(ys[pos].reduce((a, b) => a + b) / ys[pos].length)})"><circle r="44" class="badge"/><text y="16" text-anchor="middle">${lado}</text></g>` : '';
  return `<g transform="translate(${dx} 0)">${g}${badge('L', ladoE)}${badge('R', ladoD)}</g>`;
}

// regiao: quadriceps|posterior|panturrilha|adutores|abdutores; cls: {D:'verde'|..., E:...}
export function bodySVG(regiao, cls) {
  const r = REGIAO[regiao] || {};
  return `<svg class="body" viewBox="0 0 2000 2090" role="img" aria-label="Figura com a região avaliada em cada lado">
    ${vista(ANT, r.ant, 'D', 'E', cls, 0)}${vista(POST, r.post, 'E', 'D', cls, 1000)}
    <text x="500" y="2070" class="cap" text-anchor="middle">Frente</text><text x="1500" y="2070" class="cap" text-anchor="middle">Costas</text>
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
