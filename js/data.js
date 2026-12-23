// Camada de dados. Padrão: Supabase (banco na nuvem, por usuário). Com ?local=1 usa o navegador (só para demonstração e testes).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js?v=20261223d';

export const LOCAL = new URLSearchParams(location.search).has('local') || !SUPABASE_URL;

const ERROS = {
  'Invalid login credentials': 'E-mail ou senha incorretos.',
  'Email not confirmed': 'Confirme seu e-mail antes de entrar (veja a caixa de entrada e o spam).',
  'User already registered': 'Este e-mail já tem cadastro. Use Entrar.',
  'Failed to fetch': 'Sem conexão com o servidor. Verifique a internet.',
};
const traduz = m => {
  for (const k in ERROS) if (m.includes(k)) return ERROS[k];
  if (/at least 6 characters/i.test(m)) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (/rate limit/i.test(m)) return 'Muitas tentativas. Aguarde alguns minutos.';
  if (/Database error saving new user/i.test(m)) return 'Cadastro fechado para este e-mail. Peça acesso a quem administra o app.';
  if (/row-level security/i.test(m)) return 'Sem permissão para salvar esse registro.';
  if (/violates check constraint/i.test(m)) return 'Algum campo está fora do tamanho ou da faixa permitida.';
  return m;
};

const PADRAO = [
  ['Quadríceps (extensão de joelho)', 'quadriceps', 'Sentado, joelho a 90°. Célula na parte da frente da perna, logo acima do tornozelo.'],
  ['Posterior de coxa (flexão de joelho)', 'posterior', 'Joelho flexionado (geralmente 90°). Célula atrás da perna, logo acima do tornozelo.'],
  ['Panturrilha (flexão plantar)', 'panturrilha', 'Tornozelo neutro. Célula sob o antepé.'],
  ['Adutores de quadril', 'adutores', 'Célula na face interna do joelho ou do tornozelo.'],
  ['Abdutores de quadril', 'abdutores', 'Célula na face lateral do joelho ou do tornozelo.'],
  ['Flexão de ombro', 'ombro_flexao', 'Sentado, ombro a 90° de flexão, cotovelo estendido. Célula logo acima do punho.'],
  ['Abdução de ombro', 'ombro_abducao', 'Sentado, ombro a 90° no plano da escápula, cotovelo estendido. Célula logo acima do punho.'],
  ['Rotação externa de ombro', 'ombro_re', 'Braço junto ao tronco, cotovelo a 90°. Célula no punho, forçando para fora.'],
  ['Rotação interna de ombro', 'ombro_ri', 'Braço junto ao tronco, cotovelo a 90°. Célula no punho, forçando para dentro.'],
  ['Elevação de ombro (trapézio superior)', 'trapezio', 'Em pé, braço ao lado do corpo, alça na mão presa embaixo. Elevar o ombro sem dobrar o cotovelo.'],
  ['Flexão de cotovelo', 'cotovelo_flexao', 'Sentado, cotovelo a 90°, palma para cima. Célula no punho.'],
  ['Extensão de cotovelo', 'cotovelo_extensao', 'Sentado, braço junto ao tronco, cotovelo a 90°. Célula no punho.'],
  ['Flexão de punho', 'punho_flexao', 'Antebraço apoiado, palma para cima. Alça na palma da mão.'],
  ['Extensão de punho', 'punho_extensao', 'Antebraço apoiado, palma para baixo. Alça no dorso da mão.'],
  ['Preensão manual', 'preensao', 'Sentado, cotovelo a 90°. Apertar o pegador ligado à célula.'],
  ['Flexão de quadril', 'quadril_flexao', 'Sentado, quadril a 90°. Célula na coxa, acima do joelho.'],
  ['Extensão de quadril', 'quadril_extensao', 'Em prono. Célula atrás da coxa, acima do joelho. Repetir a mesma posição do joelho no reteste.'],
  ['Dorsiflexão', 'dorsiflexao', 'Sentado ou em supino, tornozelo neutro. Célula no dorso do pé.'],
].map(([nome, regiao, descricao], i) => ({ id: 'padrao-' + i, user_id: null, nome, regiao, descricao, medidas_por_lado: 2, duracao_s: 5, descanso_s: 60, created_at: '2026-01-01' }));

function criaSupabase() {
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  const ok = ({ data, error }) => { if (error) throw new Error(traduz(error.message)); return data; };
  const tabela = (t, ordem) => ({
    list: async () => ok(await sb.from(t).select('*').order(ordem[0], { ascending: ordem[1] })),
    create: async v => ok(await sb.from(t).insert(v).select().single()),
    update: async (id, v) => ok(await sb.from(t).update(v).eq('id', id).select().single()),
    remove: async id => ok(await sb.from(t).delete().eq('id', id)),
  });
  return {
    auth: {
      user: async () => (await sb.auth.getSession()).data.session?.user || null,
      signIn: async (email, password) => ok(await sb.auth.signInWithPassword({ email, password })),
      signUp: async (email, password) => { const d = ok(await sb.auth.signUp({ email, password })); return { precisaConfirmar: !d.session }; },
      signOut: async () => { await sb.auth.signOut(); },
    },
    patients: tabela('patients', ['nome', true]),
    protocols: tabela('protocols', ['created_at', true]),
    sessions: {
      list: async () => ok(await sb.from('sessions').select('id,patient_id,protocolo_nome,regiao,realizado_em,resumo,patients(nome)').order('realizado_em', { ascending: false })),
      get: async id => ok(await sb.from('sessions').select('*, patients(nome,idade,peso_kg,sexo,mao_dominante,perna_dominante,queixa), measurements(*)').eq('id', id).single()),
      create: async v => ok(await sb.from('sessions').insert(v).select().single()),
      update: async (id, v) => ok(await sb.from('sessions').update(v).eq('id', id).select().single()),
      remove: async id => ok(await sb.from('sessions').delete().eq('id', id)),
    },
    measurements: {
      insert: async v => ok(await sb.from('measurements').insert(v).select().single()),
      update: async (id, v) => ok(await sb.from('measurements').update(v).eq('id', id).select().single()),
      remove: async id => ok(await sb.from('measurements').delete().eq('id', id)),
    },
  };
}

function criaLocal() {
  const K = 'fisios_local_v1';
  const ld = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } };
  const L = () => Object.assign({ patients: [], protocols: [], sessions: [], measurements: [] }, ld());
  const sv = d => localStorage.setItem(K, JSON.stringify(d));
  const id = () => crypto.randomUUID();
  const tabela = t => ({
    list: async () => L()[t].slice().sort((a, b) => (t === 'patients' ? a.nome.localeCompare(b.nome) : a.created_at.localeCompare(b.created_at))),
    create: async v => { const d = L(); const r = { id: id(), user_id: 'local', created_at: new Date().toISOString(), ...v }; d[t].push(r); sv(d); return r; },
    update: async (i, v) => { const d = L(); const r = d[t].find(x => x.id === i); Object.assign(r, v); sv(d); return r; },
    remove: async i => { const d = L(); d[t] = d[t].filter(x => x.id !== i); if (t === 'patients') { const ss = d.sessions.filter(s => s.patient_id === i).map(s => s.id); d.sessions = d.sessions.filter(s => s.patient_id !== i); d.measurements = d.measurements.filter(m => !ss.includes(m.session_id)); } sv(d); },
  });
  const pat = (d, pid) => { const p = d.patients.find(x => x.id === pid); return p ? { nome: p.nome, idade: p.idade, peso_kg: p.peso_kg, sexo: p.sexo, mao_dominante: p.mao_dominante, perna_dominante: p.perna_dominante, queixa: p.queixa } : null; };
  const protocols = tabela('protocols');
  return {
    auth: {
      user: async () => ({ id: 'local', email: 'modo local (neste navegador)' }),
      signIn: async () => ({}), signUp: async () => ({ precisaConfirmar: false }), signOut: async () => {},
    },
    patients: tabela('patients'),
    protocols: { ...protocols, list: async () => [...PADRAO, ...await protocols.list()] },
    sessions: {
      list: async () => { const d = L(); return d.sessions.map(s => ({ ...s, patients: pat(d, s.patient_id) })).sort((a, b) => b.realizado_em.localeCompare(a.realizado_em)); },
      get: async i => { const d = L(); const s = d.sessions.find(x => x.id === i); return { ...s, patients: pat(d, s.patient_id), measurements: d.measurements.filter(m => m.session_id === i) }; },
      create: async v => { const d = L(); const r = { id: id(), user_id: 'local', realizado_em: new Date().toISOString(), created_at: new Date().toISOString(), ...v }; d.sessions.push(r); sv(d); return r; },
      update: async (i, v) => { const d = L(); const r = d.sessions.find(x => x.id === i); Object.assign(r, v); sv(d); return r; },
      remove: async i => { const d = L(); d.sessions = d.sessions.filter(s => s.id !== i); d.measurements = d.measurements.filter(m => m.session_id !== i); sv(d); },
    },
    measurements: {
      insert: async v => { const d = L(); const r = { id: id(), user_id: 'local', ...v }; d.measurements.push(r); sv(d); return r; },
      update: async (i, v) => { const d = L(); const r = d.measurements.find(x => x.id === i); Object.assign(r, v); sv(d); return r; },
      remove: async i => { const d = L(); d.measurements = d.measurements.filter(m => m.id !== i); sv(d); },
    },
  };
}

export const db = LOCAL ? criaLocal() : criaSupabase();
export const auth = db.auth;
