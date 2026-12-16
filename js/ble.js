// Conversa com o ESP32 por Bluetooth (BLE). Os UUIDs são os mesmos do firmware (firmware/dinamometro_dual).
const U = n => `7f0d000${n}-5b1e-4c5a-9a3e-d1a0f0cae501`;
export const state = { connected: false, force: 0, hz: 0, cal: false, filt: 5, name: '' };
const subs = new Set();
export const onChange = fn => { subs.add(fn); return () => subs.delete(fn); };
const emit = () => subs.forEach(f => f(state));
export const supported = () => !!navigator.bluetooth;

let dev = null, ch = null, fila = Promise.resolve(), cap = null, saindo = false, conectando = false, ticking = false;
// O Chrome só aceita uma operação Bluetooth por vez
const gatt = op => { const p = fila.then(op); fila = p.catch(() => {}); return p; };
const envia = s => gatt(() => ch.cmd.writeValueWithResponse(new TextEncoder().encode(s)));
const le = c => gatt(() => ch[c].readValue());
const espera = ms => new Promise(r => setTimeout(r, ms));

export async function connect() {
  if (!navigator.bluetooth) throw new Error('Este navegador não tem Bluetooth. Use o Chrome no Android, Mac ou Windows. No iPhone e no iPad, digite os valores manualmente ou use um navegador com Web Bluetooth (ex.: Bluefy).');
  if (conectando) return;
  conectando = true; saindo = false;
  try {
    if (!dev) {
      dev = await navigator.bluetooth.requestDevice({ filters: [{ services: [U(1)] }] });
      dev.addEventListener('gattserverdisconnected', caiu);
    }
    const s = await (await dev.gatt.connect()).getPrimaryService(U(1));
    ch = { cmd: await s.getCharacteristic(U(2)), live: await s.getCharacteristic(U(3)), msg: await s.getCharacteristic(U(4)) };
    state.connected = true; state.name = dev.name || 'Dinamômetro'; emit(); tick();
  } catch (e) {
    if (dev) dev.removeEventListener('gattserverdisconnected', caiu);
    dev = null; ch = null; state.connected = false; emit();
    throw e.name === 'NotFoundError' ? new Error('Nenhum aparelho escolhido.') : new Error('Não conectou. Veja se o dinamômetro está ligado em modo Bluetooth e tente de novo.');
  } finally { conectando = false; }
}

// Queda de sinal: reconecta sozinho; o ESP32 guarda as amostras e a gravação continua
function caiu() {
  if (!ch) return;
  ch = null; state.connected = false; state.force = 0; emit();
  if (!saindo) connect().catch(() => {});
}

async function tick() {
  if (ticking) return; ticking = true;
  while (ch) {
    try {
      const v = await le('live'), f32 = o => v.getFloat32(o, true), u32 = o => v.getUint32(o, true);
      const L = { f: f32(0), hz: f32(4), n: u32(8), from: u32(12), rec: v.getUint8(16), cal: v.getUint8(17), filt: v.getUint8(18) };
      Object.assign(state, { force: L.f, hz: L.hz, cal: !!L.cal, filt: L.filt });
      if (cap) {
        if (L.n < cap.data.length) cap.finish();                      // o ESP32 reiniciou: fecha com o que chegou
        else if (L.from !== cap.data.length) await envia('from ' + cap.data.length);
        else {
          for (let o = 20; o + 12 <= v.byteLength; o += 12) cap.data.push([u32(o) / 1000, f32(o + 4), f32(o + 8)]);
          if (cap.stopping && !L.rec && cap.data.length >= L.n) cap.finish();
        }
      }
      emit();
    } catch (e) { /* queda: o evento de desconexão cuida */ }
    await espera(80);
  }
  ticking = false;
}

// Começa a gravar no ESP32 e traz as amostras para cá. stop() devolve [[t_s, kgf, bruta], ...]
export async function capture() {
  if (!ch) throw new Error('Dinamômetro desconectado.');
  await envia('start');
  let res; const done = new Promise(r => { res = r; });
  const c = { data: [], stopping: false, finish() { if (cap === c) cap = null; res(c.data); } };
  cap = c;
  return {
    data: c.data, done,
    async stop() { c.stopping = true; try { await envia('stop'); } catch (e) { c.finish(); } return done; },
  };
}

async function pede(cmd) {
  await envia(cmd);
  let t;
  do { await espera(200); t = new TextDecoder().decode(await le('msg')); } while (!t);
  return t;
}
export const tare = () => pede('tare');
export const calibrate = kg => pede('cal ' + kg);
export const setFilter = n => envia('filt ' + n);
export async function toWifi() { saindo = true; await envia('modo wifi'); }
