import { db, auth, LOCAL } from './data.js?v=20261230d';
import * as ble from './ble.js?v=20261230d';
import { analyze, curve, summarize, REGIOES, SEGMENTOS, CLASSE_TXT, G, classify, POSICOES, rotPos, chaveTeste } from './analysis.js?v=20261230d';
import { bodySVG, miniSVG, legendHTML, curvesSVG, ligaCurvas, histSVG } from './body.js?v=20261230d';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pillX = sum => sum.assimetria != null && sum.fraco ? { [sum.fraco]: '−' + fmt(sum.assimetria) + '%' } : null;
const fmt = (v, d = 1) => v == null || isNaN(v) ? '—' : Number(v).toFixed(d).replace('.', ',');
const SEXO = { M: 'Masculino', F: 'Feminino' };
const LADO_DOM = { D: 'direita', E: 'esquerda', A: 'ambas' };
// "Mão dominante direita · Perna dominante esquerda", só o que foi informado
const domTxt = p => [p?.mao_dominante && 'Mão dominante ' + LADO_DOM[p.mao_dominante], p?.perna_dominante && 'Perna dominante ' + LADO_DOM[p.perna_dominante]].filter(Boolean).join(' · ');
const extraPac = p => (domTxt(p) || p?.queixa) ? `<p class="rp-dom">${[domTxt(p), p.queixa && '<b>Queixa:</b> ' + esc(p.queixa)].filter(Boolean).join('<br>')}</p>` : '';
const dt = s => new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const ONSET = 1.5;   // kgf: acima disso considera que o esforço começou
const espera = ms => new Promise(r => setTimeout(r, ms));
const CFG0 = { cd: 3, som: true, tela: true, esforco: 5, descanso: 60, medidas: 2 };
const cfgLe = () => { try { return { ...CFG0, ...JSON.parse(localStorage.getItem('fisios.cfg') || '{}') }; } catch (e) { return { ...CFG0 }; } };
const cfgSalva = (k, v) => { try { localStorage.setItem('fisios.cfg', JSON.stringify({ ...cfgLe(), [k]: v })); } catch (e) { /* sem storage */ } };
let wl = null;
// Mantém a tela acesa durante a medição; sem suporte, segue normal
async function mantemTela(on) {
  try {
    if (on && !wl && cfgLe().tela) { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null; }); }
    else if (!on && wl) { await wl.release(); wl = null; }
  } catch (e) { /* sem suporte ou negado */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && document.body.classList.contains('foco')) mantemTela(true); });
let ac = null;
// Chamado no toque em Iniciar (iOS e Chrome exigem gesto). Recria o contexto porque o antigo pode ficar mudo depois de bloquear a tela ou trocar de app
function ligaAudio() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';   // iPhone: toca mesmo com a chave no silencioso
    ac?.close().catch(() => {});
    ac = new (window.AudioContext || window.webkitAudioContext)();
    ac.resume().catch(() => {});   // sem await: no iOS pode nunca resolver e travar a medição
  } catch (e) { /* sem áudio */ }
}
// Bipe curto pelo Web Audio. Onda quadrada no volume máximo, para ser ouvido na clínica
function beep(freq, dur = .14, vol = 1) {
  if (!cfgLe().som) return;
  try {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = 'square'; o.frequency.value = freq; o.connect(g); g.connect(ac.destination);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.start(t); o.stop(t + dur + .02);
  } catch (e) { /* sem áudio: fica só a contagem na tela */ }
}

const IC = {
  home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-4 3.4-6 6.5-6s5.7 2 6.5 6M16 4.5a3.5 3.5 0 010 7M18 14.5c2 .7 3.2 2.6 3.5 5.5"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  chev: '<path d="M15 6l-6 6 6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  dev: '<rect x="3" y="8" width="18" height="8" rx="3"/><path d="M7 12h2M12 12h5"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  out: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  print: '<path d="M7 9V3h10v6M7 17H4v-6h16v6h-3M7 14h10v7H7z"/>',
};
const ico = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;

function toast(msg, erro) {
  const t = document.createElement('div'); t.className = 'toast' + (erro ? ' err' : ''); t.textContent = msg;
  while ($('#toasts').children.length >= 2) $('#toasts').firstChild.remove();
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), erro ? 6000 : 3200);
}

// Modal de confirmação próprio (o confirm() nativo é bloqueado em alguns navegadores, como o Bluefy)
function confirma(titulo, texto, rotulo = 'Excluir') {
  return new Promise(res => {
    const d = document.createElement('dialog'); let ok = false;
    d.innerHTML = `<div class="dlg"><h3>${esc(titulo)}</h3><p class="muted" style="margin:0 0 18px">${esc(texto)}</p><div class="row end"><button type="button" class="btn ghost" data-x>Cancelar</button><button type="button" class="btn primary danger" data-ok>${esc(rotulo)}</button></div></div>`;
    document.body.appendChild(d);
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('[data-ok]').onclick = () => { ok = true; d.close(); };
    d.addEventListener('close', () => { d.remove(); res(ok); });
    d.showModal(); d.querySelector('[data-x]').focus();
  });
}

function formDialog(title, body, onOk, okLabel = 'Salvar') {
  const d = document.createElement('dialog');
  d.innerHTML = `<form class="dlg" novalidate><h3>${title}</h3>${body}<div class="err" role="alert"></div><div class="row end"><button type="button" class="btn ghost" data-x>Cancelar</button><button class="btn primary">${okLabel}</button></div></form>`;
  document.body.appendChild(d);
  const f = d.querySelector('form');
  d.querySelector('[data-x]').onclick = () => d.close();
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = f.querySelector('.primary'); btn.disabled = true;
    try { await onOk(Object.fromEntries(new FormData(f))); d.close(); }
    catch (err) { f.querySelector('.err').textContent = err.message; btn.disabled = false; }
  };
  d.addEventListener('close', () => d.remove());
  d.showModal();
  d.querySelector('input,select,textarea')?.focus();
  return d;
}

/* ---------- posição e ângulo do teste ---------- */
const camposPos = (regiao, a) => {
  const l = POSICOES[regiao] || [], i = l.findIndex(([p, g]) => p === a?.posicao && g === (a.angulo ?? null)), outro = !l.length || (a?.posicao && i < 0);
  return `<div class="ops" role="radiogroup" aria-label="Posição e ângulo">${l.map(([posicao, angulo], n) => `<label><input type="radio" name="pos" value="${n}" ${n === i ? 'checked' : ''}><span>${esc(rotPos({ regiao, posicao, angulo }))}</span></label>`).join('')}<label><input type="radio" name="pos" value="x" ${outro ? 'checked' : ''}><span>Outro</span></label></div>
    <div class="f2 opx"><div class="field"><label for="psO">Posição</label><input id="psO" name="posicao" maxlength="80" placeholder="Ex.: supino" value="${outro ? esc(a?.posicao || '') : ''}"></div><div class="field"><label for="psA">Ângulo (graus)</label><input id="psA" name="angulo" type="number" inputmode="numeric" min="-30" max="180" value="${outro ? esc(a?.angulo ?? '') : ''}"></div></div>
    <p class="muted small" style="margin:0 0 14px">Joelho e cotovelo: 0° é estendido. Quadril, ombro e tornozelo: 0° é neutro.</p>`;
};
function lePos(regiao, f) {
  if (f.pos == null) throw new Error('Escolha a posição do teste.');
  if (f.pos !== 'x') { const [posicao, angulo] = POSICOES[regiao][+f.pos]; return { posicao, angulo }; }
  const posicao = f.posicao.trim().slice(0, 80) || null, angulo = f.angulo === '' ? null : Number(f.angulo);
  if (!posicao && (regiao !== 'outro' || angulo != null)) throw new Error('Informe a posição do teste.');
  if (angulo != null && !(Number.isInteger(angulo) && angulo >= -30 && angulo <= 180)) throw new Error('Ângulo: de -30 a 180 graus.');
  return { posicao, angulo };
}
// Posição que já vem marcada: a do protocolo ou a primeira do grupo. Protocolo próprio sem posição salva fica em branco, para não registrar errado
const posPadrao = p => { if (p.posicao) return p; const o = !p.user_id && POSICOES[p.regiao]?.[0]; return o ? { posicao: o[0], angulo: o[1] } : null; };
function pedePos(regiao, atual, ok) {
  return new Promise(res => { let out = null;
    formDialog('Posição e ângulo do teste', camposPos(regiao, atual), f => { out = lePos(regiao, f); }, ok).addEventListener('close', () => res(out)); });
}

/* ---------- autenticação ---------- */
let user = null;
// Sai sozinho depois de 7 dias sem abrir o app: celular perdido não fica com os pacientes à mostra
const OCIOSO_MS = 7 * 864e5, marcaUso = () => { try { localStorage.setItem('fisios.uso', Date.now()); } catch { } };
document.addEventListener('visibilitychange', () => { if (!document.hidden && user) marcaUso(); });
async function boot() {
  user = await auth.user();
  if (user && Date.now() - (+localStorage.getItem('fisios.uso') || Date.now()) > OCIOSO_MS) { await auth.signOut(); user = null; }
  if (!user) return telaLogin();
  marcaUso();
  telaApp();
}

function telaLogin() {
  $('#root').innerHTML = `<div class="login">
    <aside class="lg-hero"><img class="wm" src="brand/FisiOS_Principal_Branco.svg" alt="FisiOS" width="141" height="56">
      <div><h1>Dinamometria sem <mark>planilha</mark>.</h1><p>Cadastre o paciente, meça os dois lados e o relatório em PDF sai pronto. Cada medida fica salva no sistema, não no aparelho.</p></div></aside>
    <section class="lg-form"><form id="fl" novalidate>
      <h2>Entrar</h2><div class="muted">Dinamômetro FisiOS</div>
      <div class="field"><label for="em">E-mail</label><input id="em" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="pw">Senha</label><input id="pw" name="password" type="password" autocomplete="current-password" minlength="6" required></div>
      <div class="err" id="le" role="alert"></div>
      <div class="row"><button class="btn primary" style="flex:1" id="bIn">Entrar</button><button type="button" class="btn" style="flex:1" id="bUp">Criar conta</button></div>
    </form></section></div>`;
  const msg = (t, ok) => { const e = $('#le'); e.textContent = t; e.style.color = ok ? '#1b6a3d' : ''; };
  const dados = () => { const f = new FormData($('#fl')); return [String(f.get('email')).trim(), String(f.get('password'))]; };
  const faz = async fn => {
    const [e, p] = dados();
    if (!e || !p) return msg('Preencha e-mail e senha.');
    try { await fn(e, p); } catch (err) { msg(err.message); }
  };
  $('#fl').onsubmit = ev => { ev.preventDefault(); faz(async (e, p) => { await auth.signIn(e, p); marcaUso(); boot(); }); };
  $('#bUp').onclick = () => faz(async (e, p) => {
    const r = await auth.signUp(e, p);
    if (r.precisaConfirmar) msg('Conta criada. Enviamos um e-mail de confirmação: confirme e depois use Entrar.', true); else { marcaUso(); boot(); }
  });
}

/* ---------- estrutura do app ---------- */
const NAV = [['#/', 'home', 'Início'], ['#/pacientes', 'users', 'Pacientes'], ['#/medir', 'bolt', 'Medir', 'dk'], ['#/historico', 'clock', 'Histórico'], ['#/protocolos', 'list', 'Protocolos']];

function telaApp() {
  $('#root').innerHTML = `<div class="shell">
    <nav class="nav" aria-label="Principal">
      <div class="brand"><img class="lg-full" src="brand/FisiOS_Principal_Branco.svg" alt="FisiOS" width="150" height="59"><img class="lg-ico" src="icons/icon.svg" alt="FisiOS" width="44" height="44"><small>Dinamômetro</small></div>
      ${NAV.map(([h, i, t, c]) => `<a href="${h}" data-nav="${h}" class="${c || ''}" title="${t}">${ico(i)}<span>${t}</span></a>`).join('')}
      <a href="#/ajustes" data-nav="#/ajustes" class="aj" title="Ajustes">${ico('cog')}<span>Ajustes <i class="dot" id="devDot"></i></span></a>
      <button type="button" class="tog" id="navTog" aria-label="Recolher menu" aria-expanded="true" title="Recolher ou expandir menu">${ico('chev')}<span>Recolher menu</span></button>
    </nav>
    <header class="mbar"><img src="brand/FisiOS_Principal_Branco.svg" alt="FisiOS" width="126" height="50"></header>
    <main id="view"></main></div>`;
  const sh = $('.shell'), tg = $('#navTog'), chave = 'fisios.nav';
  let pref = null; try { pref = localStorage.getItem(chave); } catch (e) { /* sem storage */ }
  const aplica = min => { sh.classList.toggle('min', min); tg.setAttribute('aria-expanded', String(!min)); tg.setAttribute('aria-label', min ? 'Expandir menu' : 'Recolher menu'); };
  aplica(pref ? pref === 'min' : innerWidth < 1100);
  tg.onclick = () => { const min = !sh.classList.contains('min'); aplica(min); try { localStorage.setItem(chave, min ? 'min' : 'max'); } catch (e) { /* sem storage */ } };
  ble.onChange(onBle);
  window.addEventListener('hashchange', rota);
  rota();
}

const ROTAS = [
  [/^#\/?$/, inicio], [/^#\/pacientes$/, pacientes], [/^#\/paciente\/([\w-]+)$/, perfil], [/^#\/medir$/, medir], [/^#\/historico$/, historico],
  [/^#\/protocolos$/, protocolos], [/^#\/sessao\/([\w-]+)$/, sessao], [/^#\/(?:ajustes|dinamometro)$/, ajustes],
];
async function rota() {
  const h = location.hash || '#/';
  const v = $('#view'); if (!v) return;
  if (h !== '#/medir') { document.body.classList.remove('foco'); mantemTela(false); }
  for (const [re, fn] of ROTAS) {
    const m = h.match(re); if (!m) continue;
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === (h.startsWith('#/sessao') ? '#/historico' : h.startsWith('#/paciente/') ? '#/pacientes' : h)));
    v.onclick = null; v.oninput = null;
    try { await fn(v, ...m.slice(1)); } catch (e) { v.innerHTML = `<div class="card"><h2>Algo deu errado</h2><p class="muted">${esc(e.message)}</p><button class="btn" onclick="location.reload()">Recarregar</button></div>`; }
    window.scrollTo(0, 0); return;
  }
  location.hash = '#/';
}
const acoes = (v, mapa) => { v.onclick = e => { const b = e.target.closest('[data-act]'); if (b && mapa[b.dataset.act]) { e.stopPropagation(); mapa[b.dataset.act](b, e); } }; };
const topo = (titulo, sub, acts = '') => `<div class="top"><div><h1>${titulo}</h1>${sub ? `<div class="muted">${sub}</div>` : ''}</div><div class="acts">${acts}</div></div>`;
const aviso = () => LOCAL ? `<div class="banner">Modo local: os dados ficam só neste navegador (demonstração).</div>` : '';

/* ---------- início ---------- */
const chipAssim = s => {
  const r = s.resumo || {};
  if (r.status === 'em_andamento') return '<span class="chip ac">Em andamento</span>';
  return r.assimetria == null ? '<span class="chip">—</span>' : `<span class="chip ${r.classe_fraco}">${fmt(r.assimetria)}%</span>`;
};
// Data curta para listas: sem o ano quando é o ano corrente
const dtc = t => { const d = new Date(t); return d.toLocaleDateString('pt-BR', d.getFullYear() === new Date().getFullYear() ? { day: '2-digit', month: '2-digit' } : { day: '2-digit', month: '2-digit', year: '2-digit' }) + ', ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
const kgfDE = r => r.status === 'em_andamento' ? '' : `<span class="nw"><i class="sep"> · </i>D ${r.D ? fmt(r.D.melhor) : '—'} · E ${r.E ? fmt(r.E.melhor) : '—'} kgf</span>`;
const linhaSessao = s => `<a class="item" href="#/sessao/${s.id}"><div><div class="t">${esc(s.patients?.nome || 'Paciente removido')}</div><div class="s">${esc(s.protocolo_nome)}${s.posicao ? ' · ' + esc(rotPos(s)) : ''} · ${dtc(s.realizado_em)}${kgfDE(s.resumo || {})}</div></div>${chipAssim(s)}</a>`;

async function inicio(v) {
  const ss = await db.sessions.list();
  const h = new Date().getHours(), sauda = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  v.innerHTML = `${aviso()}
  <div class="card hero"><h1>${sauda}</h1><p>Escolha o paciente e o protocolo, meça os dois lados e o relatório em PDF fica pronto no fim.</p>
    <a class="btn primary big" href="#/medir">${ico('bolt')} Iniciar dinamometria</a></div>
  <a class="devst" href="#/ajustes"><i class="dot ${ble.state.connected ? 'on' : ''}"></i><span id="devTxt">${ble.state.connected ? 'Dinamômetro conectado' : 'Dinamômetro desconectado. Toque para conectar'}</span><span class="chv">${ico('chev')}</span></a>
  <div class="card" style="margin-top:14px"><div class="row between" style="margin-bottom:10px"><h2>Últimas dinamometrias</h2><a class="btn ghost sm" href="#/historico">Ver todas</a></div>
    <div class="list">${ss.slice(0, 5).map(linhaSessao).join('') || '<div class="empty">Nenhuma dinamometria ainda.</div>'}</div></div>`;
}

/* ---------- pacientes ---------- */
function dialogPaciente(p, depois) {
  formDialog(p ? 'Editar paciente' : 'Novo paciente', `
    <div class="field"><label for="pn">Nome completo</label><input id="pn" name="nome" required value="${esc(p?.nome || '')}" autocomplete="off"></div>
    <div class="field"><label for="px">Sexo</label><select id="px" name="sexo" required><option value="">Selecione</option>${Object.entries(SEXO).map(([k, t]) => `<option value="${k}" ${p?.sexo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="f2"><div class="field"><label for="pi">Idade (anos)</label><input id="pi" name="idade" type="number" inputmode="numeric" min="0" max="120" value="${esc(p?.idade ?? '')}"></div>
    <div class="field"><label for="pp">Peso (kg)</label><input id="pp" name="peso" type="number" inputmode="decimal" step="0.1" min="1" max="400" value="${esc(p?.peso_kg ?? '')}"></div></div>
    <div class="f2">${[['mao_dominante', 'Mão dominante'], ['perna_dominante', 'Perna dominante']].map(([k, t]) => `<div class="field"><label for="${k}">${t}</label><select id="${k}" name="${k}"><option value="">Não informado</option>${Object.entries(LADO_DOM).map(([v, n]) => `<option value="${v}" ${p?.[k] === v ? 'selected' : ''}>${n[0].toUpperCase() + n.slice(1)}</option>`).join('')}</select></div>`).join('')}</div>
    <div class="field"><label for="pq">Lesão ou queixa principal</label><textarea id="pq" name="queixa" maxlength="2000" placeholder="Ex.: pós-operatório de LCA no joelho direito, 4 meses">${esc(p?.queixa || '')}</textarea></div>
    <div class="field"><label for="pm">Meta de força (% do lado mais forte)</label><input id="pm" name="meta" type="number" inputmode="numeric" min="50" max="150" value="${p ? esc(p.meta_pct ?? '') : 90}"><span class="muted small">Aparece como linha no gráfico de evolução. Deixe vazio para não mostrar.</span></div>
    <div class="field"><label for="po">Observações</label><textarea id="po" name="obs">${esc(p?.observacoes || '')}</textarea></div>`,
  async d => {
    const nome = d.nome.trim(); if (nome.length < 3) throw new Error('Informe o nome completo.');
    const idade = d.idade === '' ? null : parseInt(d.idade, 10), peso = d.peso === '' ? null : parseFloat(String(d.peso).replace(',', '.'));
    if (idade != null && !(idade >= 0 && idade <= 120)) throw new Error('Idade inválida.');
    if (peso != null && !(peso > 0 && peso < 400)) throw new Error('Peso inválido.');
    const meta = d.meta === '' ? null : Number(d.meta);
    if (meta != null && !(Number.isInteger(meta) && meta >= 50 && meta <= 150)) throw new Error('Meta: número inteiro de 50 a 150%.');
    if (!SEXO[d.sexo]) throw new Error('Informe o sexo: masculino ou feminino.');
    const dom = x => LADO_DOM[x] ? x : null;
    const v = { nome, sexo: d.sexo, idade, peso_kg: peso, mao_dominante: dom(d.mao_dominante), perna_dominante: dom(d.perna_dominante), queixa: d.queixa.trim().slice(0, 2000) || null, observacoes: d.obs.trim() || null, meta_pct: meta };
    const r = p ? await db.patients.update(p.id, v) : await db.patients.create(v);
    toast('Paciente salvo.'); await depois?.(r);
  });
}

async function perfil(v, id) {
  const [ps, todas] = await Promise.all([db.patients.list(), db.sessions.list()]);
  const p = ps.find(x => x.id === id); if (!p) { location.hash = '#/pacientes'; return; }
  const ss = todas.filter(s => s.patient_id === id).sort((a, b) => b.realizado_em.localeCompare(a.realizado_em));
  const lin = s => { const r = s.resumo || {}, k = x => r[x] ? fmt(r[x].melhor) : '—', hora = new Date(s.realizado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `<div class="dm"><div class="dm-t"><b>${esc(REGIOES[s.regiao] || s.protocolo_nome)}</b><span>${hora}</span>${r.status === 'em_andamento' ? '' : `<span>D ${k('D')} · E ${k('E')} kgf</span>`}<span>${esc(rotPos(s))}</span></div>${chipAssim(s)}<a class="btn ghost ico" href="#/sessao/${s.id}" aria-label="Ver esta medida">${ico('eye')}</a></div>`; };
  const dias = new Map();
  for (const x of ss) { const k = new Date(x.realizado_em).toLocaleDateString('en-CA'); (dias.get(k) || dias.set(k, []).get(k)).push(x); }
  const histDias = [...dias].map(([k, l], i) => `<details class="dia" ${i === 0 ? 'open' : ''}><summary><div><b>${new Date(k + 'T12:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}</b><span class="muted small">${l.length} dinamometria${l.length === 1 ? '' : 's'}</span></div></summary><div class="list">${l.map(lin).join('')}</div></details>`).join('');
  v.innerHTML = `${topo(esc(p.nome), [p.sexo && SEXO[p.sexo], p.idade != null && p.idade + ' anos', p.peso_kg != null && fmt(p.peso_kg) + ' kg'].filter(Boolean).join(' · ') || 'Dados não informados',
    `<button class="btn primary" data-act="medir">${ico('bolt')}Medir</button><button class="btn" data-act="pdfp">${ico('print')}PDF</button><details class="menu"><summary class="btn ghost ico" aria-label="Mais ações">${ico('more')}</summary><div><button class="btn ghost" data-act="edit">Editar dados</button><button class="btn ghost danger" data-act="delp">Excluir paciente</button></div></details>`)}
    <div class="kpis" style="margin-bottom:14px"><div class="kpi"><b>${ss.length}</b><span>Dinamometria${ss.length === 1 ? '' : 's'}</span></div><div class="kpi"><b>${ss[0] ? dt(ss[0].realizado_em).split(',')[0] : '—'}</b><span>Última avaliação</span></div></div>
    ${p.queixa || domTxt(p) ? `<div class="card" style="margin-bottom:14px"><h3 style="margin-bottom:6px">Queixa e dominância</h3>${p.queixa ? `<p style="margin:0 0 6px">${esc(p.queixa)}</p>` : ''}${domTxt(p) ? `<p class="muted small" style="margin:0">${domTxt(p)}</p>` : ''}</div>` : ''}
    ${p.observacoes ? `<div class="card" style="margin-bottom:14px"><h3 style="margin-bottom:6px">Observações</h3><p style="margin:0">${esc(p.observacoes)}</p></div>` : ''}
    <div id="evo"></div>
    <div class="card"><h2 style="margin-bottom:12px">Histórico de dinamometrias</h2><div class="list">${histDias || '<div class="empty">Nenhuma dinamometria deste paciente ainda.</div>'}</div></div>`;
  const grupos = ss.filter(x => x.resumo?.status === 'finalizada').filter((x, i, l) => l.findIndex(y => chaveTeste(y) === chaveTeste(x)) === i);
  if (grupos.length) {
    const evo = g => histRows(g).then(rows => { rows = rows.slice(-MAX_EVO); if ($('#evoG')) $('#evoG').innerHTML = rows.length ? histSVG(rows, larg($('#evoG')), undefined, p.meta_pct) : '<div class="empty">Sem dinamometria finalizada dos dois lados neste teste.</div>'; });
    $('#evo').innerHTML = `<div class="card" style="margin-bottom:14px"><div class="row between" style="margin-bottom:8px;gap:10px"><h2>Evolução</h2><select id="evoSel" aria-label="Grupo muscular, posição e ângulo">${grupos.map((g, i) => `<option value="${i}">${esc(REGIOES[g.regiao] || g.regiao)} · ${esc(rotPos(g))}</option>`).join('')}</select></div><div id="evoG"></div></div>`;
    $('#evoSel').onchange = e => evo(grupos[e.target.value]); evo(grupos[0]);
  }
  acoes(v, { edit: () => { $('.menu')?.removeAttribute('open'); dialogPaciente(p, () => perfil(v, id)); },
    delp: async () => { $('.menu')?.removeAttribute('open'); if (!await confirma('Excluir paciente?', `${p.nome} e todas as dinamometrias dele serão apagados. Não dá para desfazer.`)) return; await db.patients.remove(id); toast('Paciente excluído.'); location.hash = '#/pacientes'; }, pdfp: () => imprimePaciente(p, ss), medir: () => { wiz = { step: 2, patient: p }; location.hash = '#/medir'; } });
}

async function pacientes(v) {
  let ps = await db.patients.list(), q = '';
  const desenha = () => {
    const l = ps.filter(p => p.nome.toLowerCase().includes(q.toLowerCase()));
    $('#lista').innerHTML = l.map(p => `<div class="item" data-act="abrir" data-id="${p.id}"><div><div class="t">${esc(p.nome)}</div><div class="s">${p.sexo ? SEXO[p.sexo] + ' · ' : ''}${p.idade != null ? p.idade + ' anos' : 'idade não informada'} · ${p.peso_kg != null ? fmt(p.peso_kg) + ' kg' : 'peso não informado'}</div></div>
      <button class="btn" data-act="medir" data-id="${p.id}">${ico('bolt')}Medir</button></div>`).join('')
      || `<div class="empty">${ps.length ? 'Ninguém encontrado.' : 'Nenhum paciente cadastrado.'}</div>`;
  };
  v.innerHTML = `${topo('Pacientes', 'Cadastro de quem será avaliado', `<button class="btn primary" data-act="novo">${ico('plus')}Novo paciente</button>`)}
    <div class="card"><div class="field"><input id="q" type="search" placeholder="Buscar por nome" aria-label="Buscar paciente"></div><div class="list rolar" id="lista"></div></div>`;
  desenha();
  $('#q').oninput = e => { q = e.target.value; desenha(); };
  const get = b => ps.find(p => p.id === b.dataset.id);
  acoes(v, {
    abrir: b => { location.hash = '#/paciente/' + b.dataset.id; },
    novo: () => dialogPaciente(null, async () => { ps = await db.patients.list(); desenha(); }),
    medir: b => { wiz = { step: 2, patient: get(b) }; location.hash = '#/medir'; },
  });
}

/* ---------- protocolos ---------- */
// Protocolos separados em superiores, inferiores e outros, um grupo por vez
let segSel = 0;
const segDe = regiao => Math.max(0, SEGMENTOS.findIndex(([, regs]) => regiao in regs));
function porSegmento(ps, card) {
  const grupos = SEGMENTOS.map(([t, regs], i) => ({ i, t, l: Object.keys(regs).flatMap(k => ps.filter(p => p.regiao === k)) })).filter(g => g.l.length);
  const g = grupos.find(x => x.i === segSel) || grupos[0];
  return g ? `<div class="seg" role="tablist">${grupos.map(x => `<button type="button" role="tab" aria-selected="${x === g}" data-act="seg" data-i="${x.i}">${x.t.replace('Membros ', '').replace(/^./, c => c.toUpperCase())}</button>`).join('')}</div><div class="grid g2">${g.l.map(card).join('')}</div>` : '';
}
const opcoesRegiao = sel => SEGMENTOS.map(([t, regs]) => `<optgroup label="${t}">${Object.entries(regs).map(([k, n]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${n}</option>`).join('')}</optgroup>`).join('');
const cardProto = (p, meu) => `<div class="card cp"><div class="cp-top"><div><h3>${esc(p.nome)}</h3><span class="chip ${meu ? 'ac' : ''}">${meu ? 'Meu' : 'Padrão'}</span>
  <p class="muted small">${REGIOES[p.regiao]} · ${p.medidas_por_lado} medidas por lado · ${p.duracao_s} s de esforço · ${p.descanso_s} s de descanso${posPadrao(p) ? '<br>' + esc(rotPos({ ...posPadrao(p), regiao: p.regiao })) : ''}</p></div>${miniSVG(p.regiao)}</div>
  ${p.descricao ? `<details class="muted small"><summary>Como fazer</summary><p style="margin:6px 0 0">${esc(p.descricao)}</p></details>` : ''}
  <div class="row" style="margin-top:10px"><button class="btn" data-act="usar" data-id="${p.id}">${ico('bolt')}Usar</button>
  ${meu ? `<button class="btn ghost" data-act="edit" data-id="${p.id}">Editar</button><button class="btn ghost danger" data-act="del" data-id="${p.id}">Excluir</button>`
        : `<button class="btn ghost" data-act="dup" data-id="${p.id}">Duplicar e editar</button>`}</div></div>`;

function dialogProtocolo(p, depois) {
  const d = formDialog(p?.id ? 'Editar protocolo' : 'Novo protocolo', `
    <div class="field"><label for="n">Nome</label><input id="n" name="nome" required value="${esc(p?.nome || '')}"></div>
    <div class="field"><label for="r">Região avaliada (define a imagem do relatório)</label><select id="r" name="regiao">${opcoesRegiao(p?.regiao)}</select></div>
    <div class="field"><label>Posição e ângulo padrão</label><div id="posBox"></div></div>
    <div class="field"><label for="d">Descrição / posicionamento</label><textarea id="d" name="descricao">${esc(p?.descricao || '')}</textarea></div>
    <div class="f2"><div class="field"><label for="m">Medidas por lado (1 a 10)</label><input id="m" name="medidas" type="number" inputmode="numeric" min="1" max="10" value="${p?.medidas_por_lado ?? cfgLe().medidas}"></div>
    <div class="field"><label for="s">Esforço (segundos)</label><input id="s" name="dur" type="number" inputmode="numeric" min="1" max="60" value="${p?.duracao_s ?? cfgLe().esforco}"></div></div>
    <div class="field"><label for="ds">Descanso entre medidas (segundos)</label><input id="ds" name="desc" type="number" inputmode="numeric" min="0" max="600" value="${p?.descanso_s ?? cfgLe().descanso}"></div>`,
  async d => {
    const nome = d.nome.trim(); if (!nome) throw new Error('Informe o nome do protocolo.');
    const m = parseInt(d.medidas, 10), s = parseInt(d.dur, 10), ds = parseInt(d.desc, 10);
    if (!(m >= 1 && m <= 10)) throw new Error('Medidas por lado: de 1 a 10.');
    if (!(s >= 1 && s <= 60)) throw new Error('Esforço: de 1 a 60 segundos.');
    if (!(ds >= 0 && ds <= 600)) throw new Error('Descanso: de 0 a 600 segundos.');
    const val = { nome, regiao: d.regiao, ...lePos(d.regiao, d), descricao: d.descricao.trim() || null, medidas_por_lado: m, duracao_s: s, descanso_s: ds };
    if (p?.id) await db.protocols.update(p.id, val); else await db.protocols.create(val);
    segSel = segDe(val.regiao);   // abre a aba onde o protocolo ficou
    toast('Protocolo salvo.'); await depois?.();
  });
  const r = d.querySelector('#r'), pinta = a => { d.querySelector('#posBox').innerHTML = camposPos(r.value, a); };
  r.onchange = () => pinta(posPadrao({ regiao: r.value })); pinta(p ? posPadrao(p) : posPadrao({ regiao: r.value }));
}

async function protocolos(v) {
  let ps = await db.protocols.list();
  const desenha = () => {
    v.querySelector('#conteudo').innerHTML = porSegmento(ps, p => cardProto(p, !!p.user_id));
  };
  v.innerHTML = `${topo('Protocolos', 'Define região, medidas por lado e duração do esforço', `<button class="btn primary" data-act="novo">${ico('plus')}Novo protocolo</button>`)}<div id="conteudo"></div>`;
  desenha();
  const get = b => ps.find(p => p.id === b.dataset.id);
  const recarrega = async () => { ps = await db.protocols.list(); desenha(); };
  acoes(v, {
    seg: b => { segSel = +b.dataset.i; desenha(); },
    novo: () => dialogProtocolo(null, recarrega),
    edit: b => dialogProtocolo(get(b), recarrega),
    dup: b => dialogProtocolo({ ...get(b), id: null, nome: get(b).nome + ' (cópia)' }, recarrega),
    usar: b => { wiz = { step: 1, preProto: get(b) }; location.hash = '#/medir'; },
    del: async b => { if (!await confirma('Excluir protocolo?', 'As dinamometrias já feitas continuam no histórico.')) return; await db.protocols.remove(b.dataset.id); await recarrega(); toast('Protocolo excluído.'); },
  });
}

/* ---------- histórico e resultado ---------- */
async function historico(v) {
  const ss = await db.sessions.list(); let q = '', proto = '';
  const desenha = () => {
    const l = ss.filter(s => (!proto || s.protocolo_nome === proto) && (s.patients?.nome || '').toLowerCase().includes(q.toLowerCase()));
    $('#lista').innerHTML = l.map(linhaSessao).join('') || `<div class="empty">${ss.length ? 'Nada com esses filtros.' : 'Nenhuma dinamometria feita ainda.'}</div>`;
  };
  v.innerHTML = `${topo('Histórico', 'Todas as dinamometrias salvas')}
    <div class="card"><div class="filtros"><div class="field"><input id="q" type="search" placeholder="Paciente" aria-label="Buscar paciente"></div>
    <div class="field"><select id="pr" aria-label="Filtrar por protocolo"><option value="">Protocolo</option>${[...new Set(ss.map(s => s.protocolo_nome))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select></div></div><div class="list rolar hist" id="lista"></div></div>`;
  desenha();
  $('#q').oninput = e => { q = e.target.value; desenha(); };
  $('#pr').onchange = e => { proto = e.target.value; desenha(); };
}

// Diferença de força do lado mais fraco em relação ao mais forte: (maior - menor) / maior
function difDe(sum, lado, k) {
  const o = sum[lado === 'D' ? 'E' : 'D'], r = sum[lado]; if (!r || !o || !(Math.max(r[k], o[k]) > 0)) return '—';
  const p = (o[k] - r[k]) / Math.max(r[k], o[k]) * 100;
  return p > 0.05 ? `<span class="dif ${sum.classe_fraco}"><b>−${fmt(p)}%</b> <small>${fmt(o[k] - r[k])} kgf</small></span>` : p < -0.05 ? '<span class="muted">—</span>' : '<span class="dif verde"><b>0%</b></span>';
}

function resultadoHTML(s) {
  const meds = (s.measurements || []).slice().sort((a, b) => a.ordem - b.ordem);
  const sum = summarize(meds), cls = { D: sum.D?.classe, E: sum.E?.classe };
  const peso = s.peso_kg ? +s.peso_kg : null;
  // Diferença de força do lado mais fraco em relação ao mais forte: (maior - menor) / maior
  const dif = (lado, k) => difDe(sum, lado, k);
  const med3 = meds.length >= 3 ? mediana(meds.map(x => +x.pico_kgf)) : null;
  const suspeita = x => +x.pico_kgf > 300 || (med3 != null && med3 > 0 && +x.pico_kgf > 3 * med3);
  const lin = lado => { const r = sum[lado], m = meds.filter(x => x.lado === lado), nome = lado === 'D' ? 'Direito' : 'Esquerdo';
    if (!r) return `<div class="lado"><div class="sm"><b>${nome}</b><span class="muted">sem medidas</span></div></div>`;
    return `<details class="lado"><summary><b>${nome}</b><span class="med"><span class="lg">Média</span><span class="sh">Méd.</span> ${fmt(r.media)} kgf</span>${dif(lado, 'melhor')}<span class="chv">${ico('chev')}</span></summary>
      <div class="mlist">${m.map((x, i) => `<div><span>Medida ${i + 1}${suspeita(x) ? ' <i class="chip vermelho">confira</i>' : +x.pico_kgf === r.melhor ? ' <i class="chip verde">melhor</i>' : ''}</span><span class="mv"><b>${fmt(x.pico_kgf)} kgf</b><button class="btn ghost sm noprint" data-act="editm" data-id="${x.id}" aria-label="Mudar lado ou teste da medida ${i + 1}">${ico('pen')}</button><button class="btn ghost danger sm noprint" data-act="delm" data-id="${x.id}" aria-label="Excluir medida ${i + 1}">${ico('x')}</button></span></div>`).join('')}${peso ? `<div class="muted"><span>Melhor por kg corporal</span><b>${fmt(r.melhor / peso, 2)} kgf/kg</b></div>` : ''}</div></details>`; };
  const cvOpts = lado => { const l = meds.filter(x => x.lado === lado); const ok = l.map((x, i) => Array.isArray(x.curva) && x.curva.length > 2 ? i : -1).filter(i => i >= 0);
    const best = ok.reduce((b, i) => b < 0 || +l[i].pico_kgf > +l[b].pico_kgf ? i : b, -1);
    return `<option value="">Nenhuma</option>${ok.map(i => `<option value="${i}"${i === best ? ' selected' : ''}>${i + 1}ª · ${fmt(l[i].pico_kgf)} kgf</option>`).join('')}`; };
  const fracoTxt = sum.fraco ? `Lado ${sum.fraco === 'D' ? 'direito' : 'esquerdo'} mais fraco` : sum.assimetria != null ? 'Lados equivalentes' : 'Meça os dois lados para calcular';
  const em = (s.resumo || {}).status === 'em_andamento';
  return `<div class="card"><div class="row between"><div><h2>${esc(s.patients?.nome || 'Paciente')}</h2>
    <div class="muted small">${s.patients?.sexo ? SEXO[s.patients.sexo] + ' · ' : ''}${s.idade != null ? s.idade + ' anos · ' : ''}${peso ? fmt(peso) + ' kg · ' : ''}${dt(s.realizado_em)}</div>${domTxt(s.patients) || s.patients?.queixa ? `<div class="muted small">${[domTxt(s.patients), s.patients?.queixa && 'Queixa: ' + esc(s.patients.queixa)].filter(Boolean).join(' · ')}</div>` : ''}
    <div class="chips"><span class="chip ac">${esc(s.protocolo_nome)}</span><button type="button" class="chip" data-act="pos" aria-label="Mudar posição e ângulo: ${esc(rotPos(s))}">${esc(rotPos(s))} ${ico('pen')}</button><span class="chip">${s.medidas_por_lado} medidas por lado</span>${em ? '<span class="chip ac">Em andamento</span>' : ''}</div></div></div></div>
  <div class="destaque ${sum.classe_fraco || ''}"><div class="ds-a"><span class="ds-l">Assimetria entre os lados</span><b>${sum.assimetria == null ? '—' : fmt(sum.assimetria) + '%'}</b>
      <p>${sum.classe_fraco === 'verde' ? CLASSE_TXT.verde : sum.fraco ? `${fracoTxt}. ${CLASSE_TXT[sum.classe_fraco]}` : fracoTxt}</p></div>
    <div class="ds-b">${['D', 'E'].map(l => `<div class="${sum.fraco === l && sum.classe_fraco !== 'verde' ? 'fr' : ''}"><span>${l === 'D' ? 'Direito' : 'Esquerdo'}</span><b>${fmt(sum[l]?.melhor)}<small> kgf</small></b><span class="muted">melhor medida</span></div>`).join('')}</div></div>
  <div class="res"><div class="card figc">${s.regiao === 'outro' ? '<div class="empty">Protocolo sem imagem de região.</div>' : bodySVG(s.regiao, cls, { D: sum.D?.melhor, E: sum.E?.melhor, x: pillX(sum) })}${legendHTML()}</div>
    <div class="card lados">${lin('D')}${lin('E')}
      <p class="muted small" style="margin:10px 0 0">Diferença: quanto o lado mais fraco tem a menos. Até 10% esperado, 10 a 20% atenção, acima de 20% alta. 1 kgf = ${fmt(G, 2)} N.</p></div></div>
      ${meds.some(m => m.curva) ? `<div class="card" style="margin-top:16px"><h3 style="margin-bottom:8px">Curvas de força</h3><div class="f2 noprint"><div class="field"><label for="cvD">Direito</label><select id="cvD">${cvOpts('D')}</select></div><div class="field"><label for="cvE">Esquerdo</label><select id="cvE">${cvOpts('E')}</select></div></div><div id="cvBox"></div></div>` : ''}
  <div id="hist" style="margin-top:16px"></div>
  <div class="card" style="margin-top:14px"><h3 style="margin-bottom:8px">Observações</h3>
    <textarea id="obs" placeholder="Anotações da avaliação">${esc(s.observacoes || '')}</textarea></div>`;
}

function ligaResultado(s) {
  if (innerWidth >= 900) document.querySelectorAll('.lados details').forEach(d => { d.open = true; }); // no desktop as medidas preenchem a altura da figura
  const meds = (s.measurements || []).slice().sort((a, b) => a.ordem - b.ordem);
  if ($('#cvBox')) {
    const mostra = () => { const pick = ['D', 'E'].map(l => { const v = $('#cv' + l).value; return v === '' ? null : meds.filter(x => x.lado === l)[+v]; }).filter(Boolean);
      $('#cvBox').innerHTML = curvesSVG(pick, { W: larg($('#cvBox')), H: 260 }) || '<div class="empty">Escolha uma medida para ver a curva.</div>'; ligaCurvas($('#cvBox')); };
    $('#cvD').onchange = $('#cvE').onchange = mostra; mostra();
  }
  histRows(s).then(rows => {
    rows = rows.slice(-MAX_EVO); const box = $('#hist'); if (box && rows.length) box.innerHTML = `<div class="card"><h3 style="margin-bottom:2px">Evolução: ${esc(REGIOES[s.regiao] || 'teste')}</h3><p class="muted small" style="margin:0 0 8px">${esc(rotPos(s))}</p>${rows.length < 2 ? '<p class="muted small" style="margin:0 0 8px">Repita o teste em outra data para ver a evolução.</p>' : ''}${histSVG(rows, larg(box), undefined, s.patients?.meta_pct)}${(() => { const m = mediana(rows.flatMap(r => [r.D, r.E])), x = rows.find(r => rows.length >= 3 && Math.max(r.D, r.E) > 3 * m); return x ? `<p class="muted small" style="margin:8px 0 0">Valor muito acima dos demais em ${new Date(x.t).toLocaleDateString('pt-BR')}. Confira a medida no histórico.</p>` : ''; })()}</div>`;
  }).catch(() => {});
}

// Uma linha por dinamometria finalizada do paciente no mesmo grupo, posição e ângulo, da mais antiga para a mais recente
async function histRows(s) {
  const rows = (await db.sessions.list()).filter(x => x.patient_id === s.patient_id && chaveTeste(x) === chaveTeste(s) && x.resumo?.status === 'finalizada' && x.resumo.D?.melhor > 0 && x.resumo.E?.melhor > 0)
    .sort((a, b) => a.realizado_em.localeCompare(b.realizado_em)).map(x => {
      const D = x.resumo.D.melhor, E = x.resumo.E.melhor, hi = Math.max(D, E), ass = (hi - Math.min(D, E)) / hi * 100;
      return { id: x.id, t: x.realizado_em, D, E, ass, fraco: D === E ? null : D < E ? 'D' : 'E', classe: classify(ass) };
    });
  const dia = r => new Date(r.t).toLocaleDateString('en-CA');
  rows.forEach(r => { r.hora = rows.filter(o => dia(o) === dia(r)).length > 1; });
  return rows;
}
const MAX_EVO = 8;
const larg = el => Math.max(420, Math.min(1100, Math.round(el?.clientWidth || 0)));
document.addEventListener('click', e => { document.querySelectorAll('.menu[open]').forEach(m => { if (!m.contains(e.target)) m.removeAttribute('open'); }); });
document.addEventListener('click', e => { const g = e.target.closest?.('[data-sid]'); if (g) location.hash = '#/sessao/' + g.dataset.sid; });

// Modal do PDF de uma medida: o histórico é opcional; se ligado, escolhe quais dinamometrias entram (a atual sempre entra)
function escolheEvolucao(rows, atualId) {
  if (rows.length < 2) return Promise.resolve([]);
  return new Promise(res => {
    const d = document.createElement('dialog'); let out = null;
    const marc = new Set(rows.slice(-MAX_EVO).map(r => r.id)); marc.add(atualId);
    const dt = r => new Date(r.t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    d.innerHTML = `<div class="dlg"><h3>Gerar PDF</h3><label class="sw"><input type="checkbox" id="comHist"><span>Incluir histórico de medidas anteriores</span></label><div id="pickBox" hidden><p class="muted small" style="margin:0 0 10px">Escolha até ${MAX_EVO}. A deste relatório sempre entra.</p><div class="pick">${rows.slice().reverse().map(r => `<label class="item"><input type="checkbox" value="${r.id}" ${marc.has(r.id) ? 'checked' : ''} ${r.id === atualId ? 'disabled' : ''}><span>${dt(r)}<br><small class="muted">D ${fmt(r.D)} · E ${fmt(r.E)} kgf · ${fmt(r.ass)}%</small></span></label>`).join('')}</div></div><div class="row end" style="margin-top:16px"><button type="button" class="btn ghost" data-x>Cancelar</button><button type="button" class="btn primary" data-ok>Gerar PDF</button></div></div>`;
    document.body.appendChild(d);
    const com = d.querySelector('#comHist'); com.onchange = () => { d.querySelector('#pickBox').hidden = !com.checked; };
    d.querySelectorAll('.pick input').forEach(i => i.onchange = () => {
      if (d.querySelectorAll('.pick input:checked').length > MAX_EVO) { i.checked = false; toast(`No máximo ${MAX_EVO} medidas`); }
    });
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('[data-ok]').onclick = () => {
      const ids = new Set([...d.querySelectorAll('.pick input:checked')].map(i => i.value)); ids.add(atualId);
      out = com.checked ? rows.filter(r => ids.has(r.id)) : []; d.close();
    };
    d.addEventListener('close', () => { d.remove(); res(out); });
    d.showModal();
  });
}

// Modal do PDF do paciente: escolhe os dias e, dentro de cada dia, as medidas de cada grupo muscular
function escolheDias(ss) {
  const fin = ss.filter(x => x.resumo?.status === 'finalizada').sort((a, b) => b.realizado_em.localeCompare(a.realizado_em));
  if (!fin.length) { toast('Este paciente ainda não tem dinamometria finalizada.', true); return Promise.resolve(null); }
  const dias = new Map();
  for (const x of fin) { const k = new Date(x.realizado_em).toLocaleDateString('en-CA'); (dias.get(k) || dias.set(k, []).get(k)).push(x); }
  const novos = new Set([...dias.values()][0].filter((x, i, l) => l.findIndex(y => chaveTeste(y) === chaveTeste(x)) === i).map(x => x.id)); // mais recente de cada teste no último dia
  return new Promise(res => {
    const d = document.createElement('dialog'); let out = null;
    d.innerHTML = `<div class="dlg"><h3>Relatório do paciente</h3><p class="muted small" style="margin:0 0 10px">Marque os dias. Se houver mais de uma medida do mesmo teste no dia, escolha quais entram. A primeira página traz o resumo com a evolução; as medidas vêm depois.</p><div class="pick">${[...dias].map(([k, l]) => `<div class="pdia"><label class="item pdh"><input type="checkbox" data-dia="${k}" ${l.some(x => novos.has(x.id)) ? 'checked' : ''}><b>${new Date(k + 'T12:00').toLocaleDateString('pt-BR', { dateStyle: 'long' })}</b></label>${l.map(x => `<label class="item sub"><input type="checkbox" value="${x.id}" data-d="${k}" ${novos.has(x.id) ? 'checked' : ''}><span>${esc(REGIOES[x.regiao] || x.regiao)} · ${new Date(x.realizado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}<br><small class="muted">${esc(rotPos(x))}<br>D ${fmt(x.resumo.D?.melhor)} · E ${fmt(x.resumo.E?.melhor)} kgf · ${x.resumo.assimetria == null ? '—' : fmt(x.resumo.assimetria) + '%'}</small></span></label>`).join('')}</div>`).join('')}</div><div class="row end" style="margin-top:16px"><button type="button" class="btn ghost" data-x>Cancelar</button><button type="button" class="btn primary" data-ok>Gerar PDF</button></div></div>`;
    document.body.appendChild(d);
    const box = k => [...d.querySelectorAll(`input[data-d="${k}"]`)];
    d.querySelectorAll('input[data-dia]').forEach(h => h.onchange = () => {
      const l = box(h.dataset.dia);
      if (!h.checked) l.forEach(i => i.checked = false);
      else l.forEach((i, n) => { i.checked = !l.slice(0, n).some(o => o.closest('.sub').dataset.rg === i.closest('.sub').dataset.rg); });
    });
    d.querySelectorAll('input[data-d]').forEach(i => { i.closest('.sub').dataset.rg = chaveTeste(fin.find(x => x.id === i.value));
      i.onchange = () => { d.querySelector(`input[data-dia="${i.dataset.d}"]`).checked = box(i.dataset.d).some(o => o.checked); }; });
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('[data-ok]').onclick = () => {
      const ids = new Set([...d.querySelectorAll('input[data-d]:checked')].map(i => i.value));
      if (!ids.size) { toast('Marque ao menos uma medida.', true); return; }
      out = fin.filter(x => ids.has(x.id)).reverse(); d.close();
    };
    d.addEventListener('close', () => { d.remove(); res(out); });
    d.showModal();
  });
}

/* ---------- relatório em PDF (impressão) ---------- */
function relatorioHTML(s, rows, inner = false) {
  const meds = (s.measurements || []).slice().sort((a, b) => a.ordem - b.ordem), sum = summarize(meds), cls = { D: sum.D?.classe, E: sum.E?.classe };
  const peso = s.peso_kg ? +s.peso_kg : null, n = s.medidas_por_lado || 1, nome = s.patients?.nome || 'Paciente';
  const lado = l => l === 'D' ? 'Direito' : 'Esquerdo';
  const linha = l => { const r = sum[l], m = meds.filter(x => x.lado === l);
    return `<tr><td><b>${lado(l)}</b></td>${Array.from({ length: n }, (_, i) => `<td>${m[i] ? fmt(m[i].pico_kgf) : '—'}</td>`).join('')}<td><b>${fmt(r?.melhor)}</b></td><td>${fmt(r?.media)}</td><td>${peso && r ? fmt(r.melhor / peso, 2) : '—'}</td><td>${difDe(sum, l, 'melhor')}</td></tr>`; };
  const melhorCurva = l => meds.filter(x => x.lado === l && Array.isArray(x.curva) && x.curva.length > 2).sort((a, b) => b.pico_kgf - a.pico_kgf)[0];
  const curvas = curvesSVG([melhorCurva('D'), melhorCurva('E')].filter(Boolean), rows.length ? { W: 360, H: 215, rotulos: true } : { W: 760, H: 210, rotulos: true });
  const dia = new Date(s.realizado_em).toLocaleDateString('pt-BR', { dateStyle: 'long' });
  const fraco = sum.classe_fraco === 'verde' ? 'Equilibrado' : sum.fraco ? lado(sum.fraco) : sum.assimetria != null ? 'Lados equivalentes' : '—';
  const obs = (s.observacoes || '').trim();
  const corpo = `
  <header class="rp-head"><img src="brand/FisiOS_Principal_Azul.svg" alt="FisiOS" width="120" height="47"><div><b>Relatório de dinamometria</b><span>Dinamômetro FisiOS</span></div></header>
  <div class="rp-pac"><div><h1>${esc(nome)}</h1><p>${[s.patients?.sexo && SEXO[s.patients.sexo], s.idade != null && s.idade + ' anos', peso && fmt(peso) + ' kg'].filter(Boolean).join(' · ') || 'Dados do paciente não informados'}</p>${extraPac(s.patients)}</div>
    <dl><div><dt>Data da avaliação</dt><dd>${dia}</dd></div><div><dt>Protocolo</dt><dd>${esc(s.protocolo_nome)}</dd></div><div><dt>Posição</dt><dd>${esc(rotPos(s).replace('Posição não', 'Não'))}</dd></div><div><dt>Medidas por lado</dt><dd>${n}</dd></div></dl></div>
  <div class="rp-top"><div class="rp-fig">${s.regiao === 'outro' ? '' : bodySVG(s.regiao, cls, { D: sum.D?.melhor, E: sum.E?.melhor, x: pillX(sum) })}${legendHTML()}</div>
    <div class="rp-kpis"><div class="rp-hero ${sum.classe_fraco || ''}"><span>Assimetria entre os lados</span><b>${sum.assimetria == null ? '—' : fmt(sum.assimetria) + '%'}</b>
        <p>${sum.fraco && sum.classe_fraco !== 'verde' ? `Lado ${lado(sum.fraco).toLowerCase()} mais fraco. ` : ''}${sum.classe_fraco ? CLASSE_TXT[sum.classe_fraco] : 'Meça os dois lados para calcular.'}</p></div>
      <div class="kpi"><b>${fmt(sum.D?.melhor)}<small> kgf</small></b><span>Direito, melhor medida</span></div>
      <div class="kpi"><b>${fmt(sum.E?.melhor)}<small> kgf</small></b><span>Esquerdo, melhor medida</span></div>
      ${obs ? `<div class="rp-obs"><b>Observações</b>${esc(obs)}</div>` : ''}</div></div>
  <h2>Medidas (kgf)</h2>
  <table class="rp-tab"><thead><tr><th>Lado</th>${Array.from({ length: n }, (_, i) => `<th>Medida ${i + 1}</th>`).join('')}<th>Melhor</th><th>Média</th><th>kgf/kg</th><th>Diferença de força</th></tr></thead><tbody>${linha('D')}${linha('E')}</tbody></table>
  <p class="rp-nota">Diferença: quanto o lado mais fraco tem a menos que o mais forte. Até 10% esperado, 10 a 20% atenção, acima de 20% alta. 1 kgf = ${fmt(G, 2)} N.</p>
  <div class="rp-graf">${curvas ? `<div class="rp-sec"><h2>Curvas de força</h2>${curvas}<p class="rp-nota">Melhor medida de cada lado. Pontos a cada 0,5 s, em kgf.</p></div>` : ''}
  ${rows.length ? `<div class="rp-sec"><h2>Evolução: ${esc(REGIOES[s.regiao] || 'teste')}</h2>${histSVG(rows, 520, 225, s.patients?.meta_pct)}</div>` : ''}</div>
  ${rows.length > 1 ? `<table class="rp-tab rp-hist"><tbody><tr><th>Data</th>${rows.map(d => `<th>${new Date(d.t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })}${d.hora ? '<br>' + new Date(d.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}</th>`).join('')}</tr><tr><th>Direito (kgf)</th>${rows.map(d => `<td>${fmt(d.D)}</td>`).join('')}</tr><tr><th>Esquerdo (kgf)</th>${rows.map(d => `<td>${fmt(d.E)}</td>`).join('')}</tr><tr><th>Assimetria</th>${rows.map(d => `<td><span class="chip ${d.classe}">${fmt(d.ass)}%</span></td>`).join('')}</tr></tbody></table>` : ''}
  <footer class="rp-foot">Gerado em ${dt(new Date())} pelo Dinamômetro FisiOS. Força isométrica por célula de carga; interprete junto à avaliação clínica.</footer>`;
  return inner ? `<div class="rp-page">${corpo}</div>` : `<section class="report" id="relatorio">${corpo}</section>`;
}

const VERSAO = '20261230d';
const carrega = src => new Promise((ok, err) => { const sc = document.createElement('script'); sc.src = src; sc.onload = ok; sc.onerror = err; document.head.appendChild(sc); });
// html2canvas não aplica o CSS externo aos SVGs: copia os estilos calculados para dentro de cada elemento
function inlineSvg(raiz) {
  const props = ['fill', 'stroke', 'stroke-width', 'stroke-linejoin', 'stroke-linecap', 'opacity', 'font-size', 'font-family', 'font-weight', 'text-anchor'];
  raiz.querySelectorAll('svg').forEach(v => { const r = v.getBoundingClientRect(); v.setAttribute('width', r.width.toFixed(1)); v.setAttribute('height', r.height.toFixed(1)); });
  raiz.querySelectorAll('svg *').forEach(e => { const c = getComputedStyle(e); props.forEach(p => e.style.setProperty(p, c.getPropertyValue(p))); });
}

// Baixa o relatório como PDF direto (sem abrir a janela de impressão). Se não der, cai na impressão.
async function imprime(s) {
  const o = $('#obs'); if (o) { o.blur(); s = { ...s, observacoes: o.value }; }
  const rows = await escolheEvolucao(await histRows(s).catch(() => []), s.id); if (!rows) return;
  const data = new Date(s.realizado_em).toLocaleDateString('pt-BR').replaceAll('/', '-');
  return baixaPDF(relatorioHTML(s, rows), `Dinamometria ${s.patients?.nome || 'paciente'} ${data}`);
}

// Relatório do paciente: página 1 com o resumo (evolução por grupo muscular, posição e ângulo entre as medidas escolhidas); nas seguintes, uma página por medida, sem histórico
const MAX_RESUMO = 12;
function resumoPacienteHTML(p, sel, completas) {
  const dia = t => new Date(t).toLocaleDateString('en-CA'), ult = completas[completas.length - 1];
  const dd = t => new Date(t).toLocaleDateString('pt-BR'), ini = sel[0].realizado_em, fim = sel[sel.length - 1].realizado_em;
  const grupos = [...new Set(sel.map(chaveTeste))];
  const nPts = g => Math.min(MAX_RESUMO, sel.filter(x => chaveTeste(x) === g && x.resumo.D?.melhor > 0 && x.resumo.E?.melhor > 0).length), ultGraf = grupos.map(nPts).map(n => n > 1).lastIndexOf(true);
  const blocos = grupos.map((g, i) => {
    const s0 = sel.find(x => chaveTeste(x) === g);
    const todos = sel.filter(x => chaveTeste(x) === g).map(x => { const r = x.resumo, D = r.D?.melhor, E = r.E?.melhor;
      return D > 0 && E > 0 ? { id: x.id, t: x.realizado_em, D, E, ass: r.assimetria, fraco: r.fraco, classe: r.classe_fraco || classify(r.assimetria) } : null; }).filter(Boolean);
    const rows = todos.slice(-MAX_RESUMO); rows.forEach(r => { r.hora = rows.filter(o => dia(o.t) === dia(r.t)).length > 1; });
    const u = rows[rows.length - 1];
    const tab = rows.length ? `<table class="rp-tab rp-hist"><tbody><tr><th>Data</th>${rows.map(d => `<th>${new Date(d.t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })}${d.hora ? '<br>' + new Date(d.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}</th>`).join('')}</tr><tr><th>Direito (kgf)</th>${rows.map(d => `<td>${fmt(d.D)}</td>`).join('')}</tr><tr><th>Esquerdo (kgf)</th>${rows.map(d => `<td>${fmt(d.E)}</td>`).join('')}</tr><tr><th>Assimetria</th>${rows.map(d => `<td><span class="chip ${d.classe}">${fmt(d.ass)}%</span></td>`).join('')}</tr></tbody></table>` : '<p class="rp-nota">Sem medidas dos dois lados neste teste.</p>';
    return `<div class="rp-card"><div class="row between"><h2>${esc(REGIOES[s0.regiao] || s0.regiao)} <small class="rp-pos">${esc(rotPos(s0))}</small></h2>${u ? `<span class="chip ${u.classe}">Última: ${fmt(u.ass)}%${u.fraco && u.classe !== 'verde' ? ' · ' + (u.fraco === 'D' ? 'direito' : 'esquerdo') + ' mais fraco' : ''}</span>` : ''}</div>${rows.length > 1 ? (i === ultGraf ? histSVG(rows, 760, undefined, p.meta_pct) : histSVG(rows, 760, undefined, p.meta_pct).replace(/<div class="legend">[\s\S]*$/, '')) : ''}${tab}${todos.length > rows.length ? `<p class="rp-nota">Mostrando as ${MAX_RESUMO} medidas mais recentes deste teste.</p>` : ''}</div>`;
  }).join('');
  const peso = ult.peso_kg ? +ult.peso_kg : null;
  return `<div class="rp-page">
  <header class="rp-head"><img src="brand/FisiOS_Principal_Azul.svg" alt="FisiOS" width="120" height="47"><div><b>Relatório do paciente</b><span>Dinamômetro FisiOS</span></div></header>
  <div class="rp-pac"><div><h1>${esc(p.nome)}</h1><p>${[p.sexo && SEXO[p.sexo], ult.idade != null && ult.idade + ' anos', peso && fmt(peso) + ' kg'].filter(Boolean).join(' · ') || 'Dados do paciente não informados'}</p>${extraPac(p)}</div>
    <dl><div><dt>Período</dt><dd>${dd(ini) === dd(fim) ? dd(ini) : dd(ini) + ' a ' + dd(fim)}</dd></div><div><dt>Dinamometrias</dt><dd>${sel.length}</dd></div><div><dt>Grupos musculares</dt><dd>${new Set(sel.map(x => x.regiao)).size}</dd></div></dl></div>
  <div class="rp-resumo"><h2 style="margin:0 0 4px">Resumo e evolução</h2><p class="rp-nota" style="margin:0 0 10px">Melhor medida de cada lado em cada dinamometria. As medidas completas, com curvas de força, estão nas páginas seguintes.</p>${blocos}</div>
  <footer class="rp-foot">Gerado em ${dt(new Date())} pelo Dinamômetro FisiOS. Força isométrica por célula de carga; interprete junto à avaliação clínica.</footer></div>`;
}

async function imprimePaciente(p, ss) {
  const sel = await escolheDias(ss); if (!sel) return;
  toast('Gerando o PDF...');
  const completas = await Promise.all(sel.map(x => db.sessions.get(x.id)));
  // com uma só dinamometria o resumo apenas repetiria a página dela
  const paginas = [...(completas.length > 1 ? [resumoPacienteHTML(p, sel, completas)] : []), ...completas.map(x => relatorioHTML(x, [], true))];
  const hoje = new Date().toLocaleDateString('pt-BR').replaceAll('/', '-');
  return baixaPDF(`<section class="report" id="relatorio">${paginas.join('')}</section>`, `Relatório ${p.nome} ${hoje}`);
}

// O compartilhamento só abre logo após um toque, por isso o botão fica aqui e não no fim da geração.
function pdfPronto(file) {
  const url = URL.createObjectURL(file), share = !!navigator.canShare?.({ files: [file] });
  const d = document.createElement('dialog');
  d.innerHTML = `<div class="dlg"><h3>PDF pronto</h3><p class="muted" style="margin:0 0 18px">${esc(file.name)}</p><div class="row end"><button type="button" class="btn ghost" data-x>Fechar</button>${share ? '' : `<a class="btn" href="${url}" target="_blank" rel="noopener">Abrir</a>`}<a class="btn${share ? '' : ' primary'}" href="${url}" download="${esc(file.name)}">Baixar</a>${share ? '<button type="button" class="btn primary" data-share>Compartilhar</button>' : ''}</div></div>`;
  document.body.appendChild(d);
  d.querySelector('[data-x]').onclick = () => d.close();
  if (share) d.querySelector('[data-share]').onclick = async () => {
    try { await navigator.share({ files: [file] }); d.close(); }
    catch (e) { if (e.name !== 'AbortError') toast('Não consegui compartilhar. Use Baixar.', true); }
  };
  // shortcut: a URL fica viva mais um minuto para o download terminar depois de fechar a janela
  d.addEventListener('close', () => { d.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); });
  d.showModal();
}

async function baixaPDF(html, arquivo) {
  document.getElementById('relwrap')?.remove(); document.getElementById('relatorio')?.remove();
  const w = document.createElement('div'); w.id = 'relwrap'; w.style.cssText = 'position:fixed;left:-10000px;top:0';
  w.innerHTML = html; document.body.appendChild(w);
  const el = w.firstElementChild; arquivo = arquivo.replace(/[^\p{L}\p{N} ._-]/gu, '').trim();
  toast('Gerando o PDF...');
  try {
    el.classList.add('cap'); await document.fonts.ready;
    if (!window.html2pdf) await carrega(`vendor/html2pdf.bundle.min.js?v=${VERSAO}`);
    inlineSvg(el);
    const blob = await window.html2pdf().set({ margin: 10, filename: arquivo + '.pdf', image: { type: 'jpeg', quality: 0.95 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#fff', width: Math.max(718, el.scrollWidth) },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }, pagebreak: { mode: ['css', 'legacy'], avoid: ['.rp-head', '.rp-pac', '.rp-top', '.rp-tab', '.rp-graf', '.rp-card', '.rp-foot'] } }).from(el).outputPdf('blob');
    w.remove(); pdfPronto(new File([blob], arquivo + '.pdf', { type: 'application/pdf' }));
  } catch (e) {
    el.classList.remove('cap'); document.body.appendChild(el); w.remove();
    toast('Não consegui gerar o arquivo. Abrindo a impressão.');
    const t = document.title; document.title = arquivo;
    addEventListener('afterprint', () => { document.title = t; document.getElementById('relatorio')?.remove(); }, { once: true });
    setTimeout(() => print(), 150);
  }
}

async function sessao(v, id) {
  const s = await db.sessions.get(id).catch(() => null);
  if (!s) { toast('Dinamometria não encontrada.', true); location.hash = '#/historico'; return; }
  const em = (s.resumo || {}).status === 'em_andamento';
  v.innerHTML = `${topo('Resultado', '', `<button class="btn" data-act="pdf">${ico('print')}Gerar PDF</button>${em ? '<button class="btn primary" data-act="cont">Continuar medição</button>' : ''}<details class="menu"><summary class="btn ghost ico" aria-label="Mais ações">${ico('more')}</summary><div><button class="btn ghost danger" data-act="del">Excluir dinamometria</button></div></details>`)}${resultadoHTML(s)}`;
  ligaResultado(s);
  $('#obs').onchange = async e => { await db.sessions.update(id, { observacoes: e.target.value.trim() || null }); toast('Observação salva.'); };
  acoes(v, {
    pdf: () => imprime(s),
    pos: async () => { if (await mudaPos(s)) sessao(v, id); },
    editm: b => dialogMedida(s, b.dataset.id, d => d === id ? sessao(v, id) : (location.hash = '#/sessao/' + d)),
    delm: async b => { const n = await excluiMedida(s, b.dataset.id); if (n) sessao(v, id); },
    del: async () => { $('.menu')?.removeAttribute('open'); if (!await confirma('Excluir dinamometria?', 'Esta dinamometria e todas as medidas dela serão apagadas. Não dá para desfazer.')) return; await db.sessions.remove(id); toast('Dinamometria excluída.'); location.hash = '#/historico'; },
    cont: () => { wiz = { step: 3, patient: { id: s.patient_id, nome: s.patients?.nome, idade: s.idade, peso_kg: s.peso_kg }, protocol: { id: s.protocol_id, nome: s.protocolo_nome, regiao: s.regiao, medidas_por_lado: s.medidas_por_lado, duracao_s: s.resumo?.duracao_s || 5 }, session: s, slots: slotsDe(s.medidas_por_lado, s.measurements), active: 0 }; proxVazio(); location.hash = '#/medir'; },
  });
}

/* ---------- aparelho ---------- */
let liveHist = [], lastConn = null;
function onBle(st) {
  const now = performance.now();
  liveHist.push([now, st.force]); while (liveHist.length && now - liveHist[0][0] > 6000) liveHist.shift();
  const f = $('#liveF'); if (f) f.textContent = fmt(st.force);
  const dot = $('#devDot'); if (dot) dot.classList.toggle('on', st.connected);
  const tx = $('#devTxt'); if (tx) tx.textContent = st.connected ? 'Dinamômetro conectado' : 'Dinamômetro desconectado. Toque para conectar';
  if (wiz?.rec) recTick(now, st.force);
  desenhaLive();
  if (lastConn !== st.connected) { lastConn = st.connected; if (location.hash === '#/medir' && wiz?.step === 3) renderWiz(); if (/^#\/(ajustes|dinamometro)$/.test(location.hash)) rota(); }
}

async function ajustes(v) {
  const st = ble.state, c = cfgLe();
  const num = (id, rot, val, mn, mx) => `<div class="field"><label for="${id}">${rot}</label><input id="${id}" data-cfg="${id}" type="number" inputmode="numeric" min="${mn}" max="${mx}" value="${val}"></div>`;
  const sw = (id, rot, on) => `<label class="sw"><input type="checkbox" data-cfg="${id}" ${on ? 'checked' : ''}><span>${rot}</span></label>`;
  v.innerHTML = `${aviso()}${topo('Ajustes', 'Dispositivo, conta e padrões de medição')}
  <h2 class="sec">Dispositivo</h2>
  <div class="card live"><div class="row between"><span><i class="dot ${st.connected ? 'on' : ''}" id="devDot2"></i> ${st.connected ? esc(st.name) + ' conectado' : 'Desconectado'}</span>
    ${st.connected ? `<span class="chip">${fmt(st.hz, 0)} Hz</span>` : ''}</div>
    <div class="big"><span id="liveF">${fmt(st.force)}</span><small>kgf</small></div>${st.connected ? '<canvas class="lv" id="liveCv"></canvas>' : '<p class="muted small" style="margin:4px 0 12px">Conecte para ver a força ao vivo, tarar e calibrar.</p>'}
    <div class="row" style="justify-content:center"><button class="btn primary" data-act="con">${st.connected ? 'Reconectar' : 'Conectar Bluetooth'}</button></div></div>
  <div class="card" style="margin-top:14px"><h3>Tara e calibração</h3>
    <p class="muted small">1) Sem carga, toque em Tarar. 2) Aplique uma massa conhecida. 3) Digite a massa em kg e toque em Calibrar. ${st.connected ? (st.cal ? 'O aparelho está calibrado.' : 'O aparelho ainda não está calibrado.') : ''}</p>
    <div class="row"><button class="btn" data-act="tare" ${st.connected ? '' : 'disabled'}>Tarar</button>
      <input id="kg" type="number" inputmode="decimal" step="0.01" placeholder="Massa (kg)" style="width:150px"><button class="btn" data-act="cal" ${st.connected ? '' : 'disabled'}>Calibrar</button></div>
    <div class="field" style="margin-top:12px;max-width:260px"><label for="ft">Filtro</label><select id="ft" ${st.connected ? '' : 'disabled'}>${[[1, 'Sem'], [3, 'Leve (3)'], [5, 'Médio (5)'], [10, 'Forte (10)'], [20, 'Muito forte (20)']].map(([n, t]) => `<option value="${n}" ${st.filt === n ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div id="dmsg" class="muted small" role="status"></div></div>
  ${!ble.supported() ? '<div class="banner" style="margin-top:14px">Este navegador não tem Bluetooth Web. Use o Chrome no Android, Mac ou Windows. No iPhone e no iPad você ainda pode digitar os valores manualmente na medição.</div>' : ''}
  <h2 class="sec">Durante a medição</h2>
  <div class="card cfg">
    ${num('cd', 'Contagem regressiva antes do esforço (segundos, 0 desliga)', c.cd, 0, 10)}
    ${sw('som', 'Bipes de contagem e descanso', c.som)}
    ${sw('tela', 'Manter a tela acesa durante a medição', c.tela)}</div>
  <h2 class="sec">Padrão para novos protocolos</h2>
  <div class="card cfg"><div class="f2">${num('esforco', 'Esforço (segundos)', c.esforco, 1, 60)}${num('descanso', 'Descanso entre medidas (segundos)', c.descanso, 0, 600)}</div>
    ${num('medidas', 'Medidas por lado', c.medidas, 1, 10)}
    <p class="muted small" style="margin:0">Vale só para protocolos novos. Os que já existem não mudam.</p></div>
  <h2 class="sec">Conta</h2>
  <div class="card"><div class="row between"><div><div class="t">${LOCAL ? 'Modo local' : esc(user?.email || '')}</div><div class="muted small">${LOCAL ? 'Os dados ficam só neste navegador.' : 'Seus pacientes e medidas ficam salvos nesta conta.'}</div></div>
    ${LOCAL ? '' : `<button class="btn" data-act="sair">${ico('out')} Sair</button>`}</div></div>`;
  v.oninput = e => {
    const k = e.target.dataset.cfg; if (!k) return;
    if (e.target.type === 'checkbox') return cfgSalva(k, e.target.checked);
    const n = parseInt(e.target.value, 10), mn = +e.target.min, mx = +e.target.max;
    if (Number.isFinite(n) && n >= mn && n <= mx) cfgSalva(k, n);
  };
  const dm = t => { $('#dmsg').textContent = t; };
  $('#ft').onchange = e => ble.setFilter(e.target.value).catch(() => dm('Falha na conexão.'));
  acoes(v, {
    con: async () => { try { await ble.connect(); } catch (e) { toast(e.message, true); } },
    sair: async () => { if (!await confirma('Sair da conta?', 'Você precisará entrar de novo para ver seus pacientes.', 'Sair')) return; await auth.signOut(); user = null; boot(); },
    tare: async () => { dm('Tarando...'); try { dm(await ble.tare()); } catch (e) { dm('Falha na conexão. Tente de novo.'); } },
    cal: async () => { const kg = parseFloat(String($('#kg').value).replace(',', '.')); if (!(kg > 0)) return dm('Digite a massa em kg.'); dm('Calibrando...'); try { dm(await ble.calibrate(kg)); } catch (e) { dm('Falha na conexão. Tente de novo.'); } },
  });
  desenhaLive();
}

function desenhaLive() {
  const c = $('#liveCv'); if (!c) return;
  const dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
  if (!W) return;
  c.width = W * dpr; c.height = H * dpr;
  const x = c.getContext('2d'); x.scale(dpr, dpr); x.clearRect(0, 0, W, H);
  const rec = wiz?.rec?.ctl?.data;
  const pts = rec && rec.length > 1 ? rec.map(p => [p[0], p[1]]) : liveHist.map(p => [(p[0] - liveHist[0][0]) / 1000, p[1]]);
  if (pts.length < 2) return;
  const t0 = pts[0][0], tm = Math.max(pts[pts.length - 1][0] - t0, rec ? (wiz.protocol.duracao_s + 2) : 6);
  let fm = 5; for (const p of pts) if (p[1] > fm) fm = p[1]; fm *= 1.15;
  const X = t => 6 + (t - t0) / tm * (W - 12), Y = f => H - 8 - Math.max(0, f) / fm * (H - 16);
  x.strokeStyle = 'rgba(26,34,54,.1)'; x.lineWidth = 1;
  for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(0, H * i / 4); x.lineTo(W, H * i / 4); x.stroke(); }
  x.strokeStyle = '#004bd8'; x.lineWidth = 2.5; x.lineJoin = 'round'; x.beginPath();
  pts.forEach((p, i) => i ? x.lineTo(X(p[0]), Y(p[1])) : x.moveTo(X(p[0]), Y(p[1]))); x.stroke();
}

/* ---------- medição (passo a passo) ---------- */
let wiz = null;
const slotsDe = (n, meds = []) => { const o = []; for (let i = 1; i <= n; i++) for (const lado of ['D', 'E']) o.push({ lado, ordem: i, m: meds.find(x => x.lado === lado && x.ordem === i) || null }); return o; };
const proxVazio = () => { const i = wiz.slots.findIndex(s => !s.m); if (i >= 0) wiz.active = i; };

async function medir(v) {
  if (!wiz || wiz.step === 4) wiz = { step: 1 };
  await renderWiz();
}

async function renderWiz() {
  const v = $('#view'); if (!v || location.hash !== '#/medir') return;
  const s = wiz.step;
  document.body.classList.toggle('foco', s === 3); mantemTela(s === 3);
  const passos = ['Paciente', 'Protocolo', 'Medição', 'Resultado'];
  const head = `${topo('Nova dinamometria', wiz.patient ? esc(wiz.patient.nome) + (wiz.protocol ? ' · ' + esc(wiz.protocol.nome) : '') : '', s < 4 ? `<button class="btn ghost ico" data-act="cancela" aria-label="Cancelar" title="Cancelar">${ico('x')}</button>` : '')}
    <div class="stp"><b>Passo ${s} de 4 · ${passos[s - 1]}</b><div class="bar"><i style="width:${s * 25}%"></i></div></div>`;
  if (s === 1) return passo1(v, head);
  if (s === 2) return passo2(v, head);
  if (s === 3) return passo3(v, head);
  return passo4(v);
}

const cancelaWiz = async () => {
  if (wiz?.rec) { try { await wiz.rec.ctl.stop(); } catch (e) { /* já parou */ } }
  const sess = wiz?.session;
  if (sess && !(wiz.slots || []).some(x => x.m)) { try { await db.sessions.remove(sess.id); } catch (e) { /* sem medidas: rascunho vazio */ } }
  wiz = null; location.hash = '#/';
};

async function passo1(v, head) {
  const ps = await db.patients.list(); let q = '';
  v.innerHTML = `${head}<div class="card"><div class="row between" style="margin-bottom:10px"><h2>Quem será avaliado?</h2><button class="btn" data-act="novo">${ico('plus')}Novo paciente</button></div>
    <div class="field"><input id="q" type="search" placeholder="Buscar por nome" aria-label="Buscar paciente"></div><div class="list" id="lista"></div></div>`;
  const desenha = () => { $('#lista').innerHTML = ps.filter(p => p.nome.toLowerCase().includes(q.toLowerCase())).map(p => `<div class="item" data-act="pick" data-id="${p.id}"><div><div class="t">${esc(p.nome)}</div><div class="s">${p.idade != null ? p.idade + ' anos' : ''} ${p.peso_kg != null ? '· ' + fmt(p.peso_kg) + ' kg' : ''}</div></div><span class="chip ac">Selecionar</span></div>`).join('') || '<div class="empty">Nenhum paciente. Cadastre um novo.</div>'; };
  desenha(); $('#q').oninput = e => { q = e.target.value; desenha(); };
  const segue = p => { wiz.patient = p; if (wiz.preProto) criaSessao(wiz.preProto); else { wiz.step = 2; renderWiz(); } };
  acoes(v, { cancela: cancelaWiz, novo: () => dialogPaciente(null, segue), pick: b => segue(ps.find(p => p.id === b.dataset.id)) });
}

async function passo2(v, head) {
  const ps = await db.protocols.list();
  const lista = () => porSegmento(ps, p => `<div class="card item cp" style="display:block" data-act="pick" data-id="${p.id}"><div class="cp-top"><div><h3>${esc(p.nome)}</h3>${p.user_id ? '<span class="chip ac">Meu</span>' : ''}
    <div class="row" style="margin-top:8px"><span class="chip">${REGIOES[p.regiao]}</span><span class="chip">${p.medidas_por_lado} por lado</span><span class="chip">${p.duracao_s} s</span></div></div>${miniSVG(p.regiao)}</div></div>`);
  v.innerHTML = `${head}<div id="conteudo">${lista()}</div>
    <div class="row" style="margin-top:14px"><button class="btn ghost" data-act="volta">Voltar</button></div>`;
  acoes(v, {
    cancela: cancelaWiz, volta: () => { wiz.step = 1; renderWiz(); },
    seg: b => { segSel = +b.dataset.i; $('#conteudo').innerHTML = lista(); },
    pick: b => criaSessao(ps.find(x => x.id === b.dataset.id)),
  });
}

async function mudaPos(s) {
  const pos = await pedePos(s.regiao, s, 'Salvar'); if (!pos) return false;
  try { await db.sessions.update(s.id, pos); toast('Posição salva.'); return true; } catch (e) { toast('Não consegui salvar: ' + e.message, true); return false; }
}

async function criaSessao(p) {
  const pos = await pedePos(p.regiao, posPadrao(p), 'Começar'); if (!pos) return;
  try {
    const sess = await db.sessions.create({ patient_id: wiz.patient.id, protocol_id: p.user_id ? p.id : null, protocolo_nome: p.nome, regiao: p.regiao, ...pos, medidas_por_lado: p.medidas_por_lado, idade: wiz.patient.idade ?? null, peso_kg: wiz.patient.peso_kg ?? null, resumo: { status: 'em_andamento', duracao_s: p.duracao_s } });
    Object.assign(wiz, { protocol: p, session: sess, slots: slotsDe(p.medidas_por_lado), active: 0, step: 3 }); renderWiz();
  } catch (e) { toast('Não consegui iniciar: ' + e.message, true); }
}

function passo3(v, head) {
  const st = ble.state, { slots, active, protocol: p } = wiz, rec = !!wiz.rec, cd = wiz.cd || 0;
  const cheio = lado => slots.some(s => s.lado === lado && s.m);
  const col = lado => `<div><h3>${lado === 'D' ? 'Direito (D)' : 'Esquerdo (E)'}</h3>${slots.map((s, i) => s.lado !== lado ? '' : `<button class="slot ${s.m ? 'full' : ''} ${i === active ? 'act' : ''}" data-act="slot" data-i="${i}" ${rec || cd ? 'disabled' : ''}><span>${lado}${s.ordem}</span><b>${s.m ? fmt(s.m.pico_kgf) + ' kgf' : (i === active ? 'medir agora' : '—')}</b></button>`).join('')}</div>`;
  const a = slots[active];
  v.innerHTML = `${head}
  ${wiz.unsaved ? `<div class="banner">Não consegui salvar a última medida (${esc(wiz.unsaved.erro)}). <button class="btn" data-act="retry">Tentar salvar de novo</button></div>` : ''}
  <div class="res"><div class="card live"><div class="row between"><span><i class="dot ${st.connected ? 'on' : ''}"></i> ${st.connected ? 'Dinamômetro conectado' : 'Dinamômetro desconectado'}</span>${st.connected ? '' : '<button class="btn" data-act="con">Conectar</button>'}</div>
      <div class="atual"><span class="chip ac">${a.lado === 'D' ? 'Direito' : 'Esquerdo'} · medida ${a.ordem} de ${p.medidas_por_lado}</span><span class="muted small">esforço de ${p.duracao_s} s${p.descanso_s ? ' · descanso de ' + p.descanso_s + ' s' : ''}</span></div>
      ${wiz.rest ? `<div class="rest" role="timer"><svg class="ring" viewBox="0 0 64 64" aria-hidden="true"><circle class="bg" cx="32" cy="32" r="28"/><circle class="fg" id="restArc" cx="32" cy="32" r="28" stroke-dasharray="${ARC.toFixed(1)}" stroke-dashoffset="${offDesc(wiz)}"/></svg><div class="rtx"><b class="rt"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5M12 2.5v3.5"/></svg><span id="rest">${tDesc(wiz.rest - performance.now())}</span></b><span class="muted small">Descanso. Pode iniciar antes, se quiser.</span></div><button class="btn" data-act="pulaRest">Pular</button></div>` : ''}
      ${cd ? `<div class="count" role="status" aria-live="assertive">${cd}</div>` : `<div class="big"><span id="liveF">${fmt(st.force)}</span><small>kgf</small></div>`}
      <canvas class="lv" id="liveCv"></canvas>
      <div id="recInfo" class="muted small" role="status">${cd ? 'Prepare-se. A medida começa depois do sinal.' : rec ? 'Aguardando esforço…' : 'Pronto. Toque em Iniciar, espere o sinal e faça força.'}</div><div class="recbar"><i id="recBar"></i></div>
      <div class="row ctl">
        ${rec ? '<button class="btn danger big" data-act="parar">Parar</button>' : cd ? '<button class="btn danger big" data-act="cancelcd">Cancelar</button>' : `<button class="btn primary big" data-act="iniciar" ${st.connected ? '' : 'disabled'}>Iniciar</button><button class="btn" data-act="manual">Digitar valor</button>`}</div></div>
    <div class="card"><h2 style="margin-bottom:6px">${esc(p.nome)}</h2><p class="muted" style="margin:0 0 12px">${esc(rotPos(wiz.session))}</p><div class="slots">${col('D')}${col('E')}</div>
      <div class="row end" style="margin-top:14px"><button class="btn primary" data-act="fim" ${cheio('D') && cheio('E') && !rec && !cd ? '' : 'disabled'}>Finalizar e ver resultado</button></div>
      <p class="muted small" style="margin:8px 0 0">Cada medida é salva no sistema assim que termina. Toque em qualquer medida para escolher qual fazer ou refazer, na ordem que quiser. O descanso é opcional. É preciso ao menos uma medida de cada lado para finalizar.</p></div></div>`;
  desenhaLive();
  acoes(v, {
    cancela: cancelaWiz,
    con: async () => { try { await ble.connect(); } catch (e) { toast(e.message, true); } },
    slot: b => { wiz.active = +b.dataset.i; renderWiz(); },
    iniciar: async () => { if (a.m && !await confirma(`Refazer ${a.lado}${a.ordem}?`, `A medida atual (${fmt(a.m.pico_kgf)} kgf) será substituída pela nova.`, 'Refazer')) return; iniciaGravacao(); },
    pulaRest: () => { paraDescanso(); renderWiz(); },
    cancelcd: () => { wiz.cd = 0; renderWiz(); },
    parar: () => fimGravacao(!wiz.rec.onset),
    manual: async () => { if (a.m && !await confirma(`Substituir ${a.lado}${a.ordem}?`, `A medida atual (${fmt(a.m.pico_kgf)} kgf) será substituída pelo valor digitado.`, 'Substituir')) return; formDialog(`Digitar valor (${a.lado}${a.ordem})`, `<div class="field"><label for="mv">Força máxima (kgf)</label><input id="mv" name="v" type="number" inputmode="decimal" step="0.1" min="0.1"></div><p class="muted small">Use quando o dinamômetro não estiver conectado. Fica marcado como valor digitado.</p>`,
      async d => { const x = parseFloat(String(d.v).replace(',', '.')); if (!(x > 0)) throw new Error('Informe um valor maior que zero.'); if (x > 300) throw new Error('Valor acima de 300 kgf. Confira a digitação.'); await salvaMedida({ pico_kgf: x }, true, null); }); },
    retry: async () => { const u = wiz.unsaved; wiz.unsaved = null; wiz.active = u.i; await salvaMedida(u.vals, u.manual, u.curva); },
    fim: finaliza,
  });
}

async function iniciaGravacao() {
  const w = wiz; if (w.cd) return;
  paraDescanso();
  ligaAudio();
  for (let n = cfgLe().cd; n > 0; n--) {
    w.cd = n; renderWiz(); beep(660); await espera(1000);
    if (wiz !== w || !w.cd) return;   // cancelou durante a contagem
  }
  w.cd = 0; beep(1100, .5);
  try {
    const ctl = await ble.capture();
    w.rec = { ctl, t0: performance.now(), onset: null };
  } catch (e) { toast(e.message, true); }
  renderWiz();
}

function recTick(now, f) {
  const r = wiz.rec; if (!r || r.ending) return;
  const dur = wiz.protocol.duracao_s;
  if (r.onset == null) { if (f >= ONSET) r.onset = now; else if (now - r.t0 > 30000) return fimGravacao(true); }
  const info = $('#recInfo'), bar = $('#recBar');
  if (r.onset == null) { if (info) info.textContent = 'Aguardando esforço…'; return; }
  const el = (now - r.onset) / 1000;
  if (info) info.textContent = `Gravando… ${fmt(Math.min(el, dur))} / ${dur} s`;
  if (bar) bar.style.width = Math.min(100, el / dur * 100) + '%';
  if (el >= dur) fimGravacao(false);
}

async function fimGravacao(cancel) {
  const r = wiz.rec; if (!r || r.ending) return; r.ending = true;
  let data = []; try { data = await r.ctl.stop(); } catch (e) { data = r.ctl.data; }
  wiz.rec = null;
  if (!cancel) beep(880, .25);
  const a = cancel ? null : analyze(data);
  if (!a || a.pico < ONSET) { toast(cancel ? 'Nenhuma força detectada. Medida cancelada.' : 'Força muito baixa. Tente de novo.', true); return renderWiz(); }
  await salvaMedida({ pico_kgf: +a.pico.toFixed(3), tempo_pico_s: +a.tempo_pico_s.toFixed(3), rfd_kgf_s: +a.rfd_kgf_s.toFixed(2), impulso_kgf_s: +a.impulso_kgf_s.toFixed(3), duracao_s: +a.duracao_s.toFixed(3) }, false, curve(data));
}

// Descanso opcional: só mostra a contagem; Iniciar continua liberado
function iniciaDescanso() {
  const w = wiz, s = w.protocol.descanso_s; if (!(s > 0)) return;
  clearInterval(w.restT); w.restTotal = s * 1000; w.lb = 0; w.rest = performance.now() + s * 1000;
  w.restT = setInterval(() => {
    const falta = Math.ceil((w.rest - performance.now()) / 1000);
    if (wiz !== w || !w.rest || !document.body.classList.contains('foco')) return clearInterval(w.restT);
    if (falta <= 0) { w.rest = 0; clearInterval(w.restT); beep(1100, .6); return renderWiz(); }
    if (falta <= 3 && w.lb !== falta) { w.lb = falta; beep(660); }
    pintaDesc(w);
  }, 250);
}
const ARC = 2 * Math.PI * 28;
const tDesc = ms => { const f = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(f / 60)}:${String(f % 60).padStart(2, '0')}`; };
const offDesc = w => (ARC * (1 - Math.max(0, w.rest - performance.now()) / w.restTotal)).toFixed(1);
function pintaDesc(w) { const t = $('#rest'), a = $('#restArc'); if (t) t.textContent = tDesc(w.rest - performance.now()); if (a) a.setAttribute('stroke-dashoffset', offDesc(w)); }
const paraDescanso = () => { if (wiz) { wiz.rest = 0; clearInterval(wiz.restT); } };

async function salvaMedida(vals, manual, curva) {
  const i = wiz.active, s = wiz.slots[i];
  try {
    if (s.m) { await db.measurements.remove(s.m.id); s.m = null; }
    s.m = await db.measurements.insert({ session_id: wiz.session.id, lado: s.lado, ordem: s.ordem, manual, curva, ...vals });
    toast(`${s.lado}${s.ordem}: ${fmt(vals.pico_kgf)} kgf salvo.`);
    proxVazio(); if (!manual) iniciaDescanso();
  } catch (e) { wiz.unsaved = { i, vals, manual, curva, erro: e.message }; }
  renderWiz();
}

const resumoDe = (meds, status, dur) => { const sum = summarize(meds);
  return { status, duracao_s: dur, D: sum.D && { melhor: sum.D.melhor, media: sum.D.media, n: sum.D.n }, E: sum.E && { melhor: sum.E.melhor, media: sum.E.media, n: sum.E.n }, assimetria: sum.assimetria, fraco: sum.fraco, classe_fraco: sum.classe_fraco }; };
async function excluiMedida(s, id) {
  if (!await confirma('Excluir esta medida?', 'O resumo do teste será recalculado sem ela. Não dá para desfazer.')) return null;
  await db.measurements.remove(id);
  const n = await db.sessions.get(s.id), r = n.resumo || {};
  if (r.status === 'finalizada') await db.sessions.update(n.id, { resumo: resumoDe(n.measurements || [], 'finalizada', r.duracao_s) });
  toast('Medida excluída.'); return db.sessions.get(s.id);
}
// Numera cada lado de 1 em diante (ordem em que foi medido) e devolve o maior total por lado.
async function renumera(id) {
  const meds = ((await db.sessions.get(id)).measurements || []).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || '') || a.ordem - b.ordem);
  const n = { D: 0, E: 0 };
  for (const m of meds) { const ordem = ++n[m.lado]; if (ordem !== m.ordem) await db.measurements.update(m.id, { ordem }); }
  const s = await db.sessions.get(id), r = s.resumo || {};
  const v = { medidas_por_lado: Math.min(10, Math.max(s.medidas_por_lado, n.D, n.E)) };
  if (r.status === 'finalizada') v.resumo = resumoDe(s.measurements || [], 'finalizada', r.duracao_s);
  await db.sessions.update(id, v);
}
// Muda o lado e/ou o teste de uma medida. Trocando o teste, ela vai para a dinamometria daquele teste no mesmo dia (ou uma nova).
async function moveMedida(s, mid, lado, p, todas, pos) {
  const meds = s.measurements || [], mov = todas ? meds : meds.filter(m => m.id === mid), alvo = meds.find(m => m.id === mid);
  let destino = s.id;
  if (p) {
    const campos = { protocol_id: p.id, protocolo_nome: p.nome, regiao: p.regiao, ...pos };
    const dia = x => new Date(x).toDateString();
    const outra = (await db.sessions.list()).find(x => x.id !== s.id && x.patient_id === s.patient_id && x.protocolo_nome === p.nome && chaveTeste(x) === chaveTeste(campos) && dia(x.realizado_em) === dia(s.realizado_em));
    if (!outra && mov.length === meds.length) await db.sessions.update(s.id, campos);
    else destino = outra ? outra.id : (await db.sessions.create({ ...campos, patient_id: s.patient_id, medidas_por_lado: s.medidas_por_lado, idade: s.idade, peso_kg: s.peso_kg, realizado_em: s.realizado_em, resumo: { status: 'finalizada', duracao_s: s.resumo?.duracao_s || p.duracao_s } })).id;
  }
  if (lado !== alvo.lado) await db.measurements.update(mid, { lado });
  if (destino !== s.id) for (const m of mov) await db.measurements.update(m.id, { session_id: destino });
  await renumera(destino);
  if (destino !== s.id) {
    const resto = await db.sessions.get(s.id);
    if (resto.measurements.length) await renumera(s.id);
    else {
      if (resto.observacoes) await db.sessions.update(destino, { observacoes: [(await db.sessions.get(destino)).observacoes, resto.observacoes].filter(Boolean).join('\n').slice(0, 5000) });
      await db.sessions.remove(s.id);
    }
  }
  return destino;
}
async function dialogMedida(s, mid, depois) {
  const m = s.measurements.find(x => x.id === mid), varias = s.measurements.length > 1;
  const ps = (await db.protocols.list()).filter(p => p.id !== s.protocol_id && p.nome !== s.protocolo_nome).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const d = formDialog('Mudar medida', `<p class="muted small">${fmt(m.pico_kgf)} kgf</p>
    <div class="field"><label for="ml">Lado</label><select id="ml" name="lado"><option value="D"${m.lado === 'D' ? ' selected' : ''}>Direito</option><option value="E"${m.lado === 'E' ? ' selected' : ''}>Esquerdo</option></select></div>
    <div class="field"><label for="mt">Teste</label><select id="mt" name="teste"><option value="">${esc(s.protocolo_nome)}</option>${ps.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></div>
    <div class="field"><label>Posição e ângulo</label><div id="posBox"></div></div>
    ${varias ? '<label class="row"><input type="checkbox" name="todas" checked style="width:auto;min-height:0"> <span style="flex:1">Aplicar teste e posição a todas as medidas desta dinamometria</span></label>' : ''}`,
    async f => {
      const p = ps.find(x => x.id === f.teste), todas = !varias || !!f.todas;
      const pos = !p && f.pos == null ? null : lePos((p || s).regiao, f);   // sem escolha e sem trocar o teste: a posição fica como está
      const mudouPos = !p && pos && chaveTeste({ regiao: s.regiao, ...pos }) !== chaveTeste(s);
      if (!p && !mudouPos && f.lado === m.lado) return;
      // só a posição, em todas: atualiza no lugar, sem juntar com outra dinamometria do mesmo dia
      if (mudouPos && todas) await db.sessions.update(s.id, pos);
      const alvo = p || (mudouPos && !todas ? { id: s.protocol_id, nome: s.protocolo_nome, regiao: s.regiao, duracao_s: 5 } : null);
      const destino = await moveMedida(s, mid, f.lado, alvo, !!(p && todas), pos);
      toast('Medida atualizada.'); await depois(destino);
    });
  const mt = d.querySelector('#mt'), pinta = () => { const p = ps.find(x => x.id === mt.value); d.querySelector('#posBox').innerHTML = camposPos((p || s).regiao, p ? posPadrao(p) : s); };
  // trocar o teste costuma ser corrigir uma medida só; a posição vale para os dois lados
  mt.onchange = () => { pinta(); const c = d.querySelector('[name=todas]'); if (c) c.checked = !mt.value; }; pinta();
}
const mediana = a => { const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
async function finaliza() {
  try {
    const meds = wiz.slots.map(s => s.m).filter(Boolean), sum = summarize(meds);
    const r = { status: 'finalizada', duracao_s: wiz.protocol.duracao_s, D: sum.D && { melhor: sum.D.melhor, media: sum.D.media, n: sum.D.n }, E: sum.E && { melhor: sum.E.melhor, media: sum.E.media, n: sum.E.n }, assimetria: sum.assimetria, fraco: sum.fraco, classe_fraco: sum.classe_fraco };
    await db.sessions.update(wiz.session.id, { resumo: r });
    wiz.result = await db.sessions.get(wiz.session.id); wiz.step = 4; renderWiz();
  } catch (e) { toast('Não consegui finalizar: ' + e.message, true); }
}

function passo4(v) {
  const s = wiz.result;
  v.innerHTML = `${topo('Resultado', '', `<button class="btn" data-act="pdf">${ico('print')}Gerar PDF</button><a class="btn" href="#/historico">Histórico</a><button class="btn primary" data-act="nova">Medir outro grupo</button>`)}${resultadoHTML(s)}`;
  ligaResultado(s);
  $('#obs').onchange = async e => { await db.sessions.update(s.id, { observacoes: e.target.value.trim() || null }); toast('Observação salva.'); };
  acoes(v, {
    pdf: () => imprime(s),
    pos: async () => { if (await mudaPos(s)) { wiz.result = await db.sessions.get(s.id); passo4(v); } },
    editm: b => dialogMedida(s, b.dataset.id, async d => { if (d !== s.id) { wiz = null; location.hash = '#/sessao/' + d; } else { wiz.result = await db.sessions.get(d); passo4(v); } }),
    delm: async b => { const n = await excluiMedida(s, b.dataset.id); if (n) { wiz.result = n; passo4(v); } },
    nova: async () => { const p = (await db.patients.list()).find(x => x.id === s.patient_id); wiz = p ? { step: 2, patient: p } : null; location.hash = '#/medir'; rota(); },
  });
}

boot();
