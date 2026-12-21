export const G = 9.80665;
export const LIMITE_AMARELO = 10, LIMITE_VERMELHO = 20;   // % de assimetria

// data: [[t_s, f_kgf, bruta], ...] da gravação inteira
export function analyze(data) {
  if (!data || data.length < 3) return null;
  let pk = -Infinity, ip = 0;
  data.forEach(([, f], i) => { if (f > pk) { pk = f; ip = i; } });
  const lim = Math.max(0.05 * pk, 0.5);
  let a = 0; while (a < data.length - 1 && data[a][1] < lim) a++;
  let b = data.length - 1; while (b > a && data[b][1] < lim) b--;
  const dur = data[b][0] - data[a][0];
  if (!(dur > 0)) return null;
  const hz = (b - a) / dur, k = Math.max(1, Math.round(0.05 * hz));   // janela de 50 ms
  let rfd = 0, imp = 0;
  for (let i = a; i + k <= b; i++) {
    const dt = data[i + k][0] - data[i][0];
    if (dt > 0) rfd = Math.max(rfd, (data[i + k][1] - data[i][1]) / dt);
  }
  for (let i = a; i < b; i++) imp += (data[i][1] + data[i + 1][1]) / 2 * (data[i + 1][0] - data[i][0]);
  return { pico: pk, tempo_pico_s: Math.max(0, data[ip][0] - data[a][0]), rfd_kgf_s: rfd, impulso_kgf_s: imp, duracao_s: dur };
}

// Curva para guardar no banco: começa 0,25 s antes do início do esforço, no máximo ~250 pontos
export function curve(data, max = 250) {
  let pk = 0; for (const p of data) if (p[1] > pk) pk = p[1];
  const lim = Math.max(0.05 * pk, 0.5);
  let a = 0; while (a < data.length - 1 && data[a][1] < lim) a++;
  let b = data.length - 1; while (b > a && data[b][1] < lim) b--;
  const t0 = data[a][0];
  const seg = data.filter(p => p[0] >= t0 - 0.25 && p[0] <= data[b][0] + 0.25);
  const step = Math.max(1, Math.ceil(seg.length / max));
  return seg.filter((_, i) => i % step === 0).map(p => [+(p[0] - t0).toFixed(3), +p[1].toFixed(2)]);
}

export const classify = pct => pct <= LIMITE_AMARELO ? 'verde' : pct <= LIMITE_VERMELHO ? 'amarelo' : 'vermelho';

// meds: [{lado:'D'|'E', pico_kgf}]. Assimetria = (maior - menor) / maior, usando a melhor medida de cada lado.
export function summarize(meds) {
  const out = { D: null, E: null, assimetria: null, fraco: null, classe_fraco: null };
  for (const lado of ['D', 'E']) {
    const v = meds.filter(m => m.lado === lado).map(m => +m.pico_kgf);
    if (v.length) out[lado] = { melhor: Math.max(...v), media: v.reduce((s, x) => s + x, 0) / v.length, n: v.length, classe: null };
  }
  const { D, E } = out;
  if (D && E && Math.max(D.melhor, E.melhor) > 0) {
    const hi = Math.max(D.melhor, E.melhor), lo = Math.min(D.melhor, E.melhor);
    out.assimetria = (hi - lo) / hi * 100;
    out.classe_fraco = classify(out.assimetria);
    if (D.melhor === E.melhor) { D.classe = E.classe = 'verde'; }
    else {
      out.fraco = D.melhor < E.melhor ? 'D' : 'E';
      out[out.fraco].classe = out.classe_fraco;
      out[out.fraco === 'D' ? 'E' : 'D'].classe = 'verde';
    }
  }
  return out;
}

const SUP = { ombro_flexao: 'Flexores de ombro', ombro_abducao: 'Abdutores de ombro', ombro_re: 'Rotadores externos de ombro', ombro_ri: 'Rotadores internos de ombro', trapezio: 'Trapézio superior', cotovelo_flexao: 'Flexores de cotovelo', cotovelo_extensao: 'Extensores de cotovelo', punho_flexao: 'Flexores de punho', punho_extensao: 'Extensores de punho', preensao: 'Preensão manual' };
const INF = { quadril_flexao: 'Flexores de quadril', quadril_extensao: 'Extensores de quadril', abdutores: 'Abdutores', adutores: 'Adutores', quadriceps: 'Quadríceps', posterior: 'Posterior de coxa', dorsiflexao: 'Dorsiflexores', panturrilha: 'Panturrilha' };
export const SEGMENTOS = [['Membros superiores', SUP], ['Membros inferiores', INF], ['Outros', { outro: 'Outro (sem imagem)' }]];
export const REGIOES = Object.assign({}, ...SEGMENTOS.map(s => s[1]));
export const CLASSE_TXT = { verde: 'Diferença dentro do esperado (até 10%)', amarelo: 'Diferença pede atenção (10 a 20%)', vermelho: 'Assimetria alta (diferença acima de 20%)' };
