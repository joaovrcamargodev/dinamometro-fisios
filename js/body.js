import { ANT, POST } from './bodydata.js?v=20261230d';
// Figura de frente e de costas. A região avaliada é pintada por lado; o resto fica em azul claro.
const COR = { verde: '#2e9e5b', amarelo: '#e0a100', vermelho: '#d64545' };

// Grupo(s) de cada vista que formam a região do protocolo
const REGIAO = {
  ombro_flexao: { ant: ['front_deltoids'] },
  ombro_abducao: { ant: ['front_deltoids'] },
  ombro_re: { post: ['back_deltoids'] },
  ombro_ri: { ant: ['chest'] },
  trapezio: { post: ['trapezius'] },
  cotovelo_flexao: { ant: ['biceps'] },
  cotovelo_extensao: { post: ['triceps'] },
  punho_flexao: { ant: ['forearm'] },
  punho_extensao: { post: ['forearm'] },
  preensao: { ant: ['forearm'] },
  quadril_flexao: { ant: ['quadriceps'] },
  quadril_extensao: { post: ['gluteal'] },
  dorsiflexao: { ant: ['calves'] },
  quadriceps: { ant: ['quadriceps'] },
  adutores: { ant: ['abductors'] },   // na base de dados, "abductors" de frente é a face interna da coxa
  abdutores: { post: ['gluteal'] },
  posterior: { post: ['hamstring'] },
  panturrilha: { post: ['calves', 'left_soleus', 'right_soleus'] },
};
const cy = p => { const v = p.split(' ').map(Number); let s = 0, n = 0; for (let i = 1; i < v.length; i += 2) { s += v[i]; n++; } return s / n; };

// m: margem extra de cada lado, para a etiqueta não cobrir o braço
function vista(dados, alvo, ladoE, ladoD, cls, dx, vals, m) {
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
  const pill = (pos, lado) => { const v = f1(vals[lado]), fs = v.length > 4 ? 62 : 76, x = pos === 'L' ? 112 - m : 888 + m, c = cls && cls[lado] ? COR[cls[lado]] : '#5b6b8c';
    const extra = vals.x?.[lado], soft = vals.x && !extra, t = soft ? `style="fill:${c}"` : '';
    const rect = soft ? `<rect x="-96" y="-126" width="192" height="252" rx="44" fill="#fff" stroke="${c}" stroke-width="8"/>` : `<rect x="-100" y="-130" width="200" height="${extra ? 330 : 260}" rx="44" fill="${c}"/>`;
    return `<g transform="translate(${x} ${Math.round(ys[pos].reduce((a, b) => a + b) / ys[pos].length)})">${rect}<text y="-62" text-anchor="middle" class="pl" ${t}>${lado}</text><text y="22" text-anchor="middle" class="pv" style="font-size:${fs}px;${soft ? 'fill:' + c : ''}">${v}</text><text y="84" text-anchor="middle" class="pk2" ${t}>kgf</text>${extra ? `<line x1="-70" x2="70" y1="112" y2="112" stroke="#fff" stroke-opacity=".5" stroke-width="4"/><text y="172" text-anchor="middle" class="pa">${extra}</text>` : ''}</g>`; };
  const badge = (pos, lado) => vals === false ? '' : ys[pos].length && vals && vals[lado] != null ? pill(pos, lado) : ys[pos].length ? `<g transform="translate(${pos === 'L' ? 70 - m : 930 + m} ${Math.round(ys[pos].reduce((a, b) => a + b) / ys[pos].length)})"><circle r="44" class="badge"/><text y="16" text-anchor="middle">${lado}</text></g>` : '';
  return `<g transform="translate(${dx} 0)">${g}${badge('L', ladoE)}${badge('R', ladoD)}</g>`;
}

// Só as vistas que têm a região, recortadas em volta dela (o valor de cada lado fica legível no celular)
const faixa = (dados, nomes) => { let lo = 1e9, hi = -1e9; for (const n of nomes) for (const p of ['L', 'R']) for (const pts of dados[n]?.[p] || []) { const v = pts.split(' ').map(Number); for (let i = 1; i < v.length; i += 2) { lo = Math.min(lo, v[i]); hi = Math.max(hi, v[i]); } } return [lo, hi]; };
// regiao: quadriceps|posterior|panturrilha|adutores|abdutores; cls: {D:'verde'|..., E:...}
export function bodySVG(regiao, cls, vals) {
  const r = REGIAO[regiao] || {};
  let vs = [[ANT, r.ant, 'D', 'E', 'Frente'], [POST, r.post, 'E', 'D', 'Costas']].filter(v => v[1]);
  let y0 = 0, y1 = 2090;
  const m = Object.values(r).flat().some(n => /deltoids|biceps|triceps|forearm/.test(n)) ? 200 : 0, W = 1000 + 2 * m;
  if (vs.length) { const fs = vs.map(v => faixa(v[0], v[1])); y0 = Math.max(0, Math.min(...fs.map(f => f[0])) - 330); y1 = Math.min(2200, Math.max(...fs.map(f => f[1])) + 330); }
  else vs = [[ANT, [], 'D', 'E', 'Frente'], [POST, [], 'E', 'D', 'Costas']];
  return `<svg class="body" viewBox="${-m} ${y0} ${W * vs.length} ${y1 - y0}" role="img" aria-label="Figura com a região avaliada em cada lado">
    ${vs.map((v, i) => vista(v[0], v[1], v[2], v[3], cls, W * i, vals, m) + `<text x="${W * i + 500}" y="${y1 - 24}" class="cap" text-anchor="middle">${v[4]}</text>`).join('')}
  </svg>`;
}

// Miniatura de corpo inteiro para os cartões de protocolo: só a região pintada
export function miniSVG(regiao) {
  const r = REGIAO[regiao]; if (!r) return '';
  const [dados, alvo] = r.ant ? [ANT, r.ant] : [POST, r.post], [y0, y1] = faixa(dados, Object.keys(dados));
  return `<svg class="body mini" viewBox="0 ${y0} 1000 ${y1 - y0}" aria-hidden="true">${vista(dados, alvo, 'D', 'E', null, 0, false, 0)}</svg>`;
}

export function legendHTML() {
  return `<div class="legend">
    <span><i style="background:${COR.verde}"></i>Até 10% ou lado mais forte</span>
    <span><i style="background:${COR.amarelo}"></i>Lado mais fraco, 10 a 20%</span>
    <span><i style="background:${COR.vermelho}"></i>Lado mais fraco, acima de 20%</span></div>`;
}

const f1 = v => (+v).toFixed(1).replace('.', ',');
const eixo = (v, passo) => passo % 1 ? f1(v) : v.toFixed(0);
// Passo "redondo" (1, 2, 2,5, 5 × 10^n) para cerca de 4 divisões até max; devolve [passo, topo]
const escala = max => { const r = max / 4, p = 10 ** Math.floor(Math.log10(r)), n = r / p, s = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; return [s, Math.ceil(max / s - 1e-9) * s]; };
console.assert(escala(3.9)[1] === 4 && escala(597)[0] === 200 && escala(42)[1] === 60, 'escala');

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
  const [fs, ftop] = escala(fmax * 1.05); fmax = ftop;
  const X = t => ml + Math.max(0, t + 0.25) / (tmax + 0.25) * (W - ml - mr), Y = f => H - mb - f / fmax * (H - mb - mt);
  let g = '';
  for (let v = 0; v <= fmax + 1e-9; v += fs) { const y = Y(v); g += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" class="gl"/><text x="${ml - 6}" y="${y + 4}" text-anchor="end" class="ax">${eixo(v, fs)}</text>`; }
  for (let t = 0, ts = tmax > 7 ? 2 : 1; t <= tmax + 1e-9; t += ts) g += `<text x="${Math.min(X(t), W - 14)}" y="${H - 8}" text-anchor="middle" class="ax">${t} s</text>`;
  for (const m of cs) g += `<polyline fill="none" class="cv ${m.lado}" points="${m.curva.map(([t, f]) => `${X(t).toFixed(1)},${Y(f).toFixed(1)}`).join(' ')}"/>`;
  for (const m of cs) {
    const fim = m.curva[m.curva.length - 1][0];
    for (let t = 0.5; t <= fim + 1e-6; t += 0.5) { const v = valorEm(m.curva, t); if (v != null) g += `<circle cx="${X(t).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.6" class="pt ${m.lado}"/>`; }
    const [tp, fp] = m.curva.reduce((a, p) => p[1] > a[1] ? p : a);
    if (opt.rotulos) for (let t = 0.5; t <= fim + 1e-6; t += 0.5) {
      if (Math.abs(t - tp) < 0.3) continue;
      const v = valorEm(m.curva, t), o = cs.find(x => x !== m), vo = o ? valorEm(o.curva, t) : null;
      if (v != null) g += `<text x="${X(t).toFixed(1)}" y="${(Y(v) + (vo != null && vo > v ? 15 : -8)).toFixed(1)}" text-anchor="middle" class="pv2 ${m.lado}">${f1(v)}</text>`;
    }
    g += `<circle cx="${X(tp).toFixed(1)}" cy="${Y(fp).toFixed(1)}" r="6" class="pk ${m.lado}"/><text x="${Math.min(Math.max(X(tp), ml + 14), W - 22).toFixed(1)}" y="${(Y(fp) - 11).toFixed(1)}" text-anchor="middle" class="pkt ${m.lado}">${f1(fp)}</text>`;
  }
  const id = ++cvSeq; GEO.set(id, { cs, W, H, ml, mr, mt, mb, tmax, X, Y });
  if (GEO.size > 24) GEO.delete(GEO.keys().next().value);
  return `<svg class="curves" data-cv="${id}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curvas de força">${g}</svg>
    <div class="legend"><span><i class="cD"></i>Direito</span><span><i class="cE"></i>Esquerdo</span><span class="muted">kgf × tempo</span></div>`;
}

// Histórico: barras D e E por data. rows = [{t, D, E, ass, fraco, classe}] do mais antigo ao mais novo
const CLARO = '#8fd6a8', TXT = { verde: '#1b6a3d', amarelo: '#6e5100', vermelho: '#9a2222' };
// Média do próprio paciente: melhor medida dos dois lados em todas as datas mostradas
const mediaPaciente = rows => rows.reduce((s, r) => s + r.D + r.E, 0) / (2 * rows.length);
// metaPct: % do lado mais forte na data mais recente (vazio = sem linha de meta)
export function histSVG(rows, W = 420, H = 260, metaPct = null) {
  const ml = 34, mb = 40, mt = 36, n = rows.length, mr = n > 1 || metaPct ? 72 : 6, ult = rows[n - 1], meta = metaPct ? Math.max(ult.D, ult.E) * metaPct / 100 : null;
  const [fs, fmax] = escala(Math.max(1, meta || 0, ...rows.flatMap(r => [r.D, r.E])) * 1.08);
  const Y = v => H - mb - v / fmax * (H - mb - mt), slot = (W - ml - mr) / n, bw = Math.min(W > 420 ? 38 : 26, slot / 2 - 3);
  const med = n > 1 ? mediaPaciente(rows) : null;   // com uma data só, seria apenas a média entre os lados
  let g = '', rot = '';
  for (let v = 0; v <= fmax + 1e-9; v += fs) { const y = Y(v); g += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" class="gl"/><text x="${ml - 6}" y="${y + 4}" text-anchor="end" class="ax">${eixo(v, fs)}</text>`; }
  rows.forEach((r, i) => {
    const cx = ml + slot * (i + .5), cor = l => r.fraco === l ? (r.classe === 'verde' ? CLARO : COR[r.classe]) : COR.verde;
    for (const [l, x, v] of [['D', cx - bw - 1, r.D], ['E', cx + 1, r.E]])
      g += `<rect x="${x}" y="${Y(v)}" width="${bw}" height="${H - mb - Y(v)}" rx="3" fill="${cor(l)}"/><text x="${x + bw / 2}" y="${H - mb + 12}" text-anchor="middle" class="ax">${l}</text>`, rot += `<text x="${x + bw / 2}" y="${Y(v) - 4}" text-anchor="middle" class="ax bv" style="paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round;pointer-events:none">${f1(v)}</text>`;
    g += `<rect x="${cx - slot / 2}" y="0" width="${slot}" height="${H}" fill="transparent" data-sid="${r.id}" style="cursor:pointer"/><text x="${cx}" y="14" text-anchor="middle" class="ax" style="fill:${TXT[r.classe]};font-weight:700;font-size:13px">${f1(r.ass)}%</text>`
      + `<text x="${cx}" y="${H - (r.hora ? 15 : 6)}" text-anchor="middle" class="ax">${new Date(r.t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</text>`
      + (r.hora ? `<text x="${cx}" y="${H - 3}" text-anchor="middle" class="ax">${new Date(r.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</text>` : '');
  });
  const refs = [med != null && { n: 'média', v: med, cor: '#0b1f4f', tr: '2 5' }, meta != null && { n: 'meta', v: meta, cor: '#004bd8', tr: '9 5' }].filter(Boolean).sort((a, b) => b.v - a.v);
  const perto = refs.length > 1 ? Math.max(0, 14 - (Y(refs[1].v) - Y(refs[0].v))) / 2 : 0;   // afasta os rótulos quando as linhas quase coincidem
  refs.forEach((r, i) => { g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(r.v)}" y2="${Y(r.v)}" stroke="${r.cor}" stroke-width="1.6" stroke-dasharray="${r.tr}" stroke-linecap="round" style="pointer-events:none"/><text x="${W - mr + 5}" y="${Y(r.v) + 4 + (i ? perto : -perto)}" class="ax bv" style="fill:${r.cor}">${r.n} ${f1(r.v)}</text>`; });
  return `<svg class="curves" viewBox="0 0 ${W} ${H}" role="img" aria-label="Histórico de força por data${med != null ? `. Média do paciente: ${f1(med)} kgf` : ''}${meta != null ? `. Meta: ${f1(meta)} kgf` : ''}">${g}${rot}</svg>
    <div class="legend"><span><i style="background:${COR.verde}"></i>Lado mais forte</span><span><i style="background:${CLARO}"></i>Mais fraco, até 10%</span><span><i style="background:${COR.amarelo}"></i>10 a 20%</span><span><i style="background:${COR.vermelho}"></i>Acima de 20%</span></div>
    <p class="muted small" style="margin:6px 0 0">No topo, a assimetria. Barras: melhor medida de cada lado, em kgf.${med != null ? ' Linha pontilhada: média do próprio paciente nas datas do gráfico (direito e esquerdo juntos).' : ''}${meta != null ? ` Linha tracejada azul: meta de ${metaPct}% do lado mais forte na data mais recente do gráfico.` : ''}<span class="sotela"> Toque numa data para abrir.</span></p>`;
}
