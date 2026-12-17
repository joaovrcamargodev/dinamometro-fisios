import { ANT, POST } from './bodydata.js?v=20261217n';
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

function vista(dados, alvo, ladoE, ladoD, cls, dx, vals) {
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
  const pill = (pos, lado) => { const v = f1(vals[lado]), fs = v.length > 4 ? 62 : 76, x = pos === 'L' ? 112 : 888, c = cls && cls[lado] ? COR[cls[lado]] : '#5b6b8c';
    const extra = vals.x?.[lado], soft = vals.x && !extra, t = soft ? `style="fill:${c}"` : '';
    const rect = soft ? `<rect x="-96" y="-126" width="192" height="252" rx="44" fill="#fff" stroke="${c}" stroke-width="8"/>` : `<rect x="-100" y="-130" width="200" height="${extra ? 330 : 260}" rx="44" fill="${c}"/>`;
    return `<g transform="translate(${x} ${Math.round(ys[pos].reduce((a, b) => a + b) / ys[pos].length)})">${rect}<text y="-62" text-anchor="middle" class="pl" ${t}>${lado}</text><text y="22" text-anchor="middle" class="pv" style="font-size:${fs}px;${soft ? 'fill:' + c : ''}">${v}</text><text y="84" text-anchor="middle" class="pk2" ${t}>kgf</text>${extra ? `<line x1="-70" x2="70" y1="112" y2="112" stroke="#fff" stroke-opacity=".5" stroke-width="4"/><text y="172" text-anchor="middle" class="pa">${extra}</text>` : ''}</g>`; };
  const badge = (pos, lado) => ys[pos].length && vals && vals[lado] != null ? pill(pos, lado) : ys[pos].length ? `<g transform="translate(${pos === 'L' ? 70 : 930} ${Math.round(ys[pos].reduce((a, b) => a + b) / ys[pos].length)})"><circle r="44" class="badge"/><text y="16" text-anchor="middle">${lado}</text></g>` : '';
  return `<g transform="translate(${dx} 0)">${g}${badge('L', ladoE)}${badge('R', ladoD)}</g>`;
}

// regiao: quadriceps|posterior|panturrilha|adutores|abdutores; cls: {D:'verde'|..., E:...}
export function bodySVG(regiao, cls, vals) {
  const r = REGIAO[regiao] || {};
  return `<svg class="body" viewBox="0 0 2000 2090" role="img" aria-label="Figura com a região avaliada em cada lado">
    ${vista(ANT, r.ant, 'D', 'E', cls, 0, vals)}${vista(POST, r.post, 'E', 'D', cls, 1000, vals)}
    <text x="500" y="2070" class="cap" text-anchor="middle">Frente</text><text x="1500" y="2070" class="cap" text-anchor="middle">Costas</text>
  </svg>`;
}

export function legendHTML() {
  return `<div class="legend">
    <span><i style="background:${COR.verde}"></i>Verde: assimetria até 10%, ou o lado mais forte</span>
    <span><i style="background:${COR.amarelo}"></i>Amarelo: lado mais fraco, assimetria de 10 a 20%</span>
    <span><i style="background:${COR.vermelho}"></i>Vermelho: lado mais fraco, assimetria acima de 20%</span></div>`;
}

const f1 = v => (+v).toFixed(1).replace('.', ',');
const eixo = (v, m) => m >= 10 ? v.toFixed(0) : f1(v);

// Curvas força x tempo das medidas escolhidas, alinhadas no início do esforço
const GEO = new Map(); let cvSeq = 0;
const NS = 'http://www.w3.org/2000/svg';
const valorEm = (curva, t) => {
  if (t < curva[0][0] || t > curva[curva.length - 1][0]) return null;
  for (let i = 1; i < curva.length; i++) if (curva[i][0] >= t) { const [t0, f0] = curva[i - 1], [t1, f1_] = curva[i]; return t1 === t0 ? f1_ : f0 + (f1_ - f0) * (t - t0) / (t1 - t0); }
  return curva[curva.length - 1][1];
};
// Dedo ou mouse sobre o gráfico: mostra a força a cada meio segundo
export function ligaCurvas(box) {
  const svg = box.querySelector('svg.curves'); const G = svg && GEO.get(+svg.dataset.cv); if (!G) return;
  const { cs, W, H, ml, mr, mt, mb, tmax, X, Y } = G, el = (n, at) => { const e = document.createElementNS(NS, n); for (const k in at) e.setAttribute(k, at[k]); return e; };
  const tip = el('g', { class: 'tip', visibility: 'hidden', 'pointer-events': 'none' });
  const linha = el('line', { y1: mt, y2: H - mb, class: 'tl' }), cx = el('rect', { rx: 6, class: 'tb' });
  const txt = [el('text', { class: 'tt' }), ...cs.map(() => el('text', { class: 'tt' }))];
  const pts = cs.map(m => el('circle', { r: 4.5, class: 'dt ' + m.lado }));
  tip.append(linha, ...pts, cx, ...txt); svg.append(tip); svg.style.touchAction = 'pan-y';
  const move = e => {
    const r = svg.getBoundingClientRect(); if (!r.width) return;
    const xv = (e.clientX - r.left) / r.width * W;
    let t = Math.round(((xv - ml) / (W - ml - mr) * (tmax + 0.25) - 0.25) * 2) / 2;
    t = Math.min(Math.max(t, 0), Math.floor(tmax * 2) / 2);
    const x = X(t); linha.setAttribute('x1', x); linha.setAttribute('x2', x);
    txt[0].textContent = f1(t) + ' s';
    cs.forEach((m, i) => { const v = valorEm(m.curva, t), p = pts[i];
      txt[i + 1].textContent = `${m.lado === 'D' ? 'Direito' : 'Esquerdo'}: ${v == null ? '—' : f1(v) + ' kgf'}`;
      txt[i + 1].setAttribute('class', 'tt ' + m.lado);
      p.setAttribute('visibility', v == null ? 'hidden' : 'visible'); if (v != null) { p.setAttribute('cx', x); p.setAttribute('cy', Y(v)); } });
    const w = 118, h = 8 + 16 * txt.length, bx = x > W / 2 ? x - w - 8 : x + 8, by = mt + 2;
    cx.setAttribute('x', bx); cx.setAttribute('y', by); cx.setAttribute('width', w); cx.setAttribute('height', h);
    txt.forEach((tx, i) => { tx.setAttribute('x', bx + 8); tx.setAttribute('y', by + 17 + i * 16); });
    tip.setAttribute('visibility', 'visible');
  };
  svg.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') svg.setPointerCapture(e.pointerId); move(e); });
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') tip.setAttribute('visibility', 'hidden'); });
}

export function curvesSVG(meds, opt = {}) {
  const cs = meds.filter(m => Array.isArray(m.curva) && m.curva.length > 2);
  if (!cs.length) return '';
  const W = opt.W || 420, H = opt.H || 250, ml = 34, mb = 28, mt = opt.rotulos ? 22 : 10, mr = 10;
  let tmax = 1, fmax = 1;
  for (const m of cs) for (const [t, f] of m.curva) { if (t > tmax) tmax = t; if (f > fmax) fmax = f; }
  fmax *= 1.1;
  const X = t => ml + Math.max(0, t + 0.25) / (tmax + 0.25) * (W - ml - mr), Y = f => H - mb - f / fmax * (H - mb - mt);
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = fmax * i / 4, y = Y(v); g += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" class="gl"/><text x="${ml - 6}" y="${y + 4}" text-anchor="end" class="ax">${eixo(v, fmax)}</text>`; }
  for (let i = 0; i <= 4; i++) { const t = tmax * i / 4; g += `<text x="${Math.min(X(t), W - 14)}" y="${H - 8}" text-anchor="middle" class="ax">${f1(t)} s</text>`; }
  for (const m of cs) g += `<polyline fill="none" class="cv ${m.lado}" points="${m.curva.map(([t, f]) => `${X(t).toFixed(1)},${Y(f).toFixed(1)}`).join(' ')}"/>`;
  for (const m of cs) {
    const fim = m.curva[m.curva.length - 1][0];
    for (let t = 0.5; t <= fim + 1e-6; t += 0.5) { const v = valorEm(m.curva, t); if (v != null) g += `<circle cx="${X(t).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.6" class="pt ${m.lado}"/>`; }
    if (opt.rotulos) for (let t = 0.5; t <= fim + 1e-6; t += 0.5) {
      const v = valorEm(m.curva, t), o = cs.find(x => x !== m), vo = o ? valorEm(o.curva, t) : null;
      if (v != null) g += `<text x="${X(t).toFixed(1)}" y="${(Y(v) + (vo != null && vo > v ? 15 : -8)).toFixed(1)}" text-anchor="middle" class="pv2 ${m.lado}">${f1(v)}</text>`;
    }
    const [tp, fp] = m.curva.reduce((a, p) => p[1] > a[1] ? p : a);
    g += `<circle cx="${X(tp).toFixed(1)}" cy="${Y(fp).toFixed(1)}" r="6" class="pk ${m.lado}"/><text x="${Math.min(Math.max(X(tp), ml + 14), W - 22).toFixed(1)}" y="${(Y(fp) - 11).toFixed(1)}" text-anchor="middle" class="pkt ${m.lado}">${f1(fp)}</text>`;
  }
  const id = ++cvSeq; GEO.set(id, { cs, W, H, ml, mr, mt, mb, tmax, X, Y });
  if (GEO.size > 24) GEO.delete(GEO.keys().next().value);
  return `<svg class="curves" data-cv="${id}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curvas de força">${g}</svg>
    <div class="legend"><span><i class="cD"></i>Direito</span><span><i class="cE"></i>Esquerdo</span><span class="muted">kgf × tempo</span></div>`;
}

// Histórico: barras D e E por data. rows = [{t, D, E, ass, fraco, classe}] do mais antigo ao mais novo
const CLARO = '#8fd6a8', TXT = { verde: '#1b6a3d', amarelo: '#6e5100', vermelho: '#9a2222' };
export function histSVG(rows, W = 420) {
  const H = 260, ml = 34, mb = 40, mt = 36, mr = 6, n = rows.length;
  const fmax = Math.max(1, ...rows.flatMap(r => [r.D, r.E])) * 1.1;
  const Y = v => H - mb - v / fmax * (H - mb - mt), slot = (W - ml - mr) / n, bw = Math.min(W > 420 ? 38 : 26, slot / 2 - 3);
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = fmax * i / 4, y = Y(v); g += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" class="gl"/><text x="${ml - 6}" y="${y + 4}" text-anchor="end" class="ax">${eixo(v, fmax)}</text>`; }
  rows.forEach((r, i) => {
    const cx = ml + slot * (i + .5), cor = l => r.fraco === l ? (r.classe === 'verde' ? CLARO : COR[r.classe]) : COR.verde;
    for (const [l, x, v] of [['D', cx - bw - 1, r.D], ['E', cx + 1, r.E]])
      g += `<rect x="${x}" y="${Y(v)}" width="${bw}" height="${H - mb - Y(v)}" rx="3" fill="${cor(l)}"/><text x="${x + bw / 2}" y="${Y(v) - 4}" text-anchor="middle" class="ax">${f1(v)}</text><text x="${x + bw / 2}" y="${H - mb + 12}" text-anchor="middle" class="ax">${l}</text>`;
    g += `<rect x="${cx - slot / 2}" y="0" width="${slot}" height="${H}" fill="transparent" data-sid="${r.id}" style="cursor:pointer"/><text x="${cx}" y="14" text-anchor="middle" class="ax" style="fill:${TXT[r.classe]};font-weight:700;font-size:13px">${f1(r.ass)}%</text>`
      + `<text x="${cx}" y="${H - (r.hora ? 15 : 6)}" text-anchor="middle" class="ax">${new Date(r.t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</text>`
      + (r.hora ? `<text x="${cx}" y="${H - 3}" text-anchor="middle" class="ax">${new Date(r.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</text>` : '');
  });
  return `<svg class="curves" viewBox="0 0 ${W} ${H}" role="img" aria-label="Histórico de força por data">${g}</svg>
    <div class="legend"><span><i style="background:${COR.verde}"></i>Lado mais forte</span><span><i style="background:${CLARO}"></i>Mais fraco, até 10%</span><span><i style="background:${COR.amarelo}"></i>10 a 20%</span><span><i style="background:${COR.vermelho}"></i>Acima de 20%</span></div>
    <p class="muted small" style="margin:6px 0 0">Número no topo: assimetria da data. Valores em kgf (melhor medida de cada lado).</p>`;
}
