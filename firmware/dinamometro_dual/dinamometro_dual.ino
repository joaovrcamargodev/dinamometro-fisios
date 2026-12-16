/*
  Dinamômetro ESP32 + HX711
  - Dois modos, um por vez (a escolha fica salva):
      Bluetooth: aparece como "Dinamometro"; a tela é a página dinamometro.html no Chrome
      Wi-Fi: rede "Dinamometro", senha 12345678; acesse http://192.168.4.1
  - Trocar de modo: botão na tela, ou segurar BOOT por 3 s e soltar
  - Gravar com Tools > Partition Scheme > "Huge APP (3MB No OTA/1MB SPIFFS)"
  - Curva força x tempo ao vivo, tara, calibração, pico, RFD, impulso e CSV

  Ligações:
    HX711 VCC -> ESP32 3V3
    HX711 GND -> ESP32 GND
    HX711 DT  -> GPIO 16
    HX711 SCK -> GPIO 4
    Célula de carga: E+ (vermelho), E- (preto), A- (branco), A+ (verde)  [cores variam]

  Sem bibliotecas externas (HX711 lido diretamente).
*/

#include <WiFi.h>
#include <BLEDevice.h>
#include <WebServer.h>
#include <Preferences.h>

// ---------- Configuração ----------
const int PIN_DT  = 16;
const int PIN_SCK = 4;
const char* AP_SSID = "Dinamometro";
const char* AP_PASS = "12345678";   // mínimo 8 caracteres
const char* BLE_NOME = "Dinamometro";
// Os mesmos UUIDs estão na página dinamometro.html
#define UUID_SERVICO "7f0d0001-5b1e-4c5a-9a3e-d1a0f0cae501"
#define UUID_CMD     "7f0d0002-5b1e-4c5a-9a3e-d1a0f0cae501"
#define UUID_LIVE    "7f0d0003-5b1e-4c5a-9a3e-d1a0f0cae501"
#define UUID_MSG     "7f0d0004-5b1e-4c5a-9a3e-d1a0f0cae501"
const int N_AVG = 20;               // amostras para tara/calibração
const int MAXS = 5000;              // ~60 s a 80 Hz ou ~8 min a 10 Hz

// ---------- Estado ----------
WebServer server(80);
Preferences prefs;
portMUX_TYPE hxMux = portMUX_INITIALIZER_UNLOCKED;

struct Sample { uint32_t t; float f; float r; };   // f = filtrada, r = bruta
Sample buf[MAXS];
volatile int nSamples = 0;
volatile bool recording = false;
volatile uint32_t recStart = 0;

volatile float liveForce = 0;
volatile long liveRaw = 0;
volatile float measuredHz = 0;

volatile long offsetRaw = 0;
volatile float scaleFactor = 1.0;   // contagens por kgf
bool calibrated = false;

volatile int collectCount = 0;
volatile double accum = 0;

// ---------- Filtro ----------
// Mediana de 3 (remove picos isolados) + média móvel de filtN amostras
const int MAXF = 32;
volatile int filtN = 5;

long median3(long a, long b, long c) {
  if (a > b) { long t = a; a = b; b = t; }
  if (b > c) { long t = b; b = c; c = t; }
  if (a > b) { long t = a; a = b; b = t; }
  return b;
}

// ---------- HX711 ----------
long hxRead() {
  uint32_t v = 0;
  portENTER_CRITICAL(&hxMux);
  for (int i = 0; i < 24; i++) {
    digitalWrite(PIN_SCK, HIGH); delayMicroseconds(1);
    v = (v << 1) | (uint32_t)digitalRead(PIN_DT);
    digitalWrite(PIN_SCK, LOW);  delayMicroseconds(1);
  }
  // 25º pulso: canal A, ganho 128
  digitalWrite(PIN_SCK, HIGH); delayMicroseconds(1);
  digitalWrite(PIN_SCK, LOW);  delayMicroseconds(1);
  portEXIT_CRITICAL(&hxMux);
  if (v & 0x800000) v |= 0xFF000000;   // extensão de sinal
  return (long)(int32_t)v;
}

// Tarefa de amostragem no núcleo 0 (independente do servidor web)
void samplerTask(void*) {
  uint32_t cnt = 0, tWin = millis();
  long m3[3] = {0, 0, 0}; int mi = 0; int mFill = 0;
  float ma[MAXF]; int mk = 0, mCount = 0, lastN = -1;
  for (;;) {
    if (digitalRead(PIN_DT) != LOW) { vTaskDelay(1); continue; }
    long raw = hxRead();
    uint32_t now = millis();
    liveRaw = raw;

    if (collectCount > 0) { accum = accum + raw; collectCount = collectCount - 1; }

    float fRaw = (raw - offsetRaw) / scaleFactor;

    // mediana de 3
    m3[mi] = raw; mi = (mi + 1) % 3; if (mFill < 3) mFill++;
    long med = (mFill < 3) ? raw : median3(m3[0], m3[1], m3[2]);
    float fm = (med - offsetRaw) / scaleFactor;

    // média móvel
    int N = filtN; if (N < 1) N = 1; if (N > MAXF) N = MAXF;
    if (N != lastN) { mk = 0; mCount = 0; lastN = N; }
    ma[mk] = fm; mk = (mk + 1) % N; if (mCount < N) mCount++;
    float s = 0; for (int i = 0; i < mCount; i++) s += ma[i];
    float f = s / mCount;

    liveForce = f;

    if (recording) {
      int n = nSamples;
      if (n < MAXS) {
        buf[n].t = now - recStart;
        buf[n].f = f;
        buf[n].r = fRaw;
        nSamples = n + 1;
      } else {
        recording = false;   // buffer cheio
      }
    }

    cnt++;
    if (now - tWin >= 1000) {
      measuredHz = cnt * 1000.0f / (now - tWin);
      cnt = 0; tWin = now;
    }
  }
}

// Média de N_AVG leituras brutas (bloqueia até concluir)
bool averageRaw(double &out) {
  accum = 0;
  collectCount = N_AVG;
  uint32_t t0 = millis();
  while (collectCount > 0) {
    if (millis() - t0 > 6000) { collectCount = 0; return false; }
    delay(5);
  }
  out = accum / N_AVG;
  return true;
}

// ---------- Página web ----------
const char PAGE[] PROGMEM = R"rawliteral(
<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dinamômetro</title>
<style>
body{font-family:system-ui,sans-serif;margin:0;padding:12px;background:#f4f4f4;color:#222}
.card{background:#fff;border-radius:8px;padding:12px;margin-bottom:10px;box-shadow:0 1px 3px #0002}
.big{font-size:2.6em;font-weight:700}
button{font-size:1em;padding:10px 14px;margin:3px;border:0;border-radius:6px;background:#2b6cb0;color:#fff}
button.red{background:#c53030}button.gray{background:#666}
button:disabled{opacity:.4}
input,select{font-size:1em;padding:8px;width:90px}
canvas{width:100%;height:320px;background:#fff}
table{border-collapse:collapse}td{padding:3px 10px 3px 0}
.small{font-size:.85em;color:#666}.warn{color:#c53030}
</style></head><body>
<div class="card">
  <div class="big"><span id="cur">--</span> <span id="u1">kgf</span></div>
  <div class="small">Amostragem: <span id="hz">--</span> Hz · <span id="calst"></span></div>
  <div id="hzwarn" class="small warn"></div>
</div>
<div class="card">
  <button id="bStart" onclick="start()">▶ Iniciar</button>
  <button id="bStop" class="red" onclick="stop()" disabled>■ Parar</button>
  <button class="gray" onclick="tare()">Tarar</button>
  <button class="gray" onclick="csv()">Baixar CSV</button>
  <select id="unit" onchange="unitChange()"><option>kgf</option><option>N</option></select>
  <span class="small">Filtro:</span>
  <select id="filt" onchange="setFilt()" style="width:auto">
    <option value="1">Sem</option><option value="3">Leve (3)</option><option value="5">Médio (5)</option>
    <option value="10">Forte (10)</option><option value="20">Muito forte (20)</option>
  </select>
</div>
<div class="card"><canvas id="cv"></canvas></div>
<div class="card"><table>
  <tr><td>Pico</td><td id="sPeak">--</td></tr>
  <tr><td>Tempo até o pico</td><td id="sTpk">--</td></tr>
  <tr><td>RFD máx (janela 50 ms)</td><td id="sRfd">--</td></tr>
  <tr><td>Impulso</td><td id="sImp">--</td></tr>
  <tr><td>Duração</td><td id="sDur">--</td></tr>
</table></div>
<div class="card">
  <b>Calibração</b><br>
  <span class="small">1) Sem carga, toque em Tarar. 2) Aplique uma massa conhecida (kg). 3) Digite o valor e toque em Calibrar.</span><br>
  <input id="kg" type="number" step="0.01" placeholder="kg"> <button class="gray" onclick="cal()">Calibrar</button>
  <div id="calmsg" class="small"></div>
</div>
<div class="card"><button id="bModo" class="gray" onclick="modo()">Mudar para Bluetooth</button> <span id="modomsg" class="small"></span></div>
<script>
const G=9.80665;let data=[],rec=false,unit='kgf';
const $=id=>document.getElementById(id);
const cv=(v)=>unit==='N'?v*G:v;
const fmt=(v,d=1)=>cv(v).toFixed(d);
async function j(u){const r=await fetch(u);return r.json();}

async function tick(){
  try{
    const L=await j('/live');
    $('cur').textContent=fmt(L.f);
    $('hz').textContent=L.hz.toFixed(0);
    $('calst').textContent=L.cal?'calibrado':'NÃO calibrado (valores em contagens)';
    $('hzwarn').textContent=(L.hz>0&&L.hz<20)?'HX711 em ~10 Hz: para curva de RFD, ligue o pino RATE em VCC (80 Hz).':'';
    if(document.activeElement!==$('filt')) $('filt').value=String(L.filt);
    if(rec){
      const D=await j('/data?from='+data.length);
      for(const p of D.d) data.push([p[0]/1000,p[1],p[2]]);
      if(!L.rec && data.length>=L.n){rec=false;setBtns();analyze();}
      draw();
    }
  }catch(e){}
  setTimeout(tick,120);
}
function setBtns(){$('bStart').disabled=rec;$('bStop').disabled=!rec;$('bModo').disabled=rec;}
async function modo(){$('modomsg').textContent='Reiniciando em Bluetooth. Esta rede Wi-Fi vai sumir.';try{await fetch('/modo');}catch(e){}}
async function start(){data=[];clearStats();await fetch('/start');rec=true;setBtns();}
async function stop(){await fetch('/stop');}
async function tare(){$('calmsg').textContent='Tarando...';const r=await fetch('/tare');$('calmsg').textContent=await r.text();}
async function cal(){
  const kg=parseFloat($('kg').value);
  if(!(kg>0)){$('calmsg').textContent='Informe a massa em kg.';return;}
  $('calmsg').textContent='Calibrando...';
  const r=await fetch('/cal?kg='+kg);$('calmsg').textContent=await r.text();
}
async function setFilt(){await fetch('/filt?n='+$('filt').value);}
function unitChange(){unit=$('unit').value;$('u1').textContent=unit;draw();analyze();}
function clearStats(){for(const k of['sPeak','sTpk','sRfd','sImp','sDur'])$(k).textContent='--';}

function analyze(){
  if(data.length<3){clearStats();return;}
  let pk=-1e9,tpk=0;for(const[t,f]of data)if(f>pk){pk=f;tpk=t;}
  let imp=0;for(let i=1;i<data.length;i++)imp+=(data[i][1]+data[i-1][1])/2*(data[i][0]-data[i-1][0]);
  const dur=data[data.length-1][0]-data[0][0];
  const hz=(data.length-1)/dur;const k=Math.max(1,Math.round(0.05*hz));
  let rfd=0;for(let i=0;i+k<data.length;i++){const s=(data[i+k][1]-data[i][1])/(data[i+k][0]-data[i][0]);if(s>rfd)rfd=s;}
  $('sPeak').textContent=fmt(pk)+' '+unit;
  $('sTpk').textContent=tpk.toFixed(2)+' s';
  $('sRfd').textContent=fmt(rfd,0)+' '+unit+'/s';
  $('sImp').textContent=fmt(imp)+' '+unit+'·s';
  $('sDur').textContent=dur.toFixed(2)+' s';
}

function draw(){
  const c=$('cv'),dpr=window.devicePixelRatio||1;
  c.width=c.clientWidth*dpr;c.height=c.clientHeight*dpr;
  const x=c.getContext('2d');x.scale(dpr,dpr);
  const W=c.clientWidth,H=c.clientHeight,ml=48,mb=28,mt=10,mr=10;
  x.clearRect(0,0,W,H);
  let ymax=1,tmax=5;for(const[t,f]of data){if(cv(f)>ymax)ymax=cv(f);if(t>tmax)tmax=t;}
  ymax*=1.1;let ymin=0;for(const[,f]of data)if(cv(f)<ymin)ymin=cv(f);
  const X=t=>ml+(t/tmax)*(W-ml-mr),Y=v=>H-mb-((v-ymin)/(ymax-ymin))*(H-mb-mt);
  x.strokeStyle='#ddd';x.fillStyle='#666';x.font='11px sans-serif';x.lineWidth=1;
  for(let i=0;i<=5;i++){const v=ymin+(ymax-ymin)*i/5,yy=Y(v);x.beginPath();x.moveTo(ml,yy);x.lineTo(W-mr,yy);x.stroke();x.fillText(v.toFixed(0),4,yy+4);}
  for(let i=0;i<=5;i++){const t=tmax*i/5,xx=X(t);x.beginPath();x.moveTo(xx,mt);x.lineTo(xx,H-mb);x.stroke();x.fillText(t.toFixed(1)+'s',xx-10,H-8);}
  x.strokeStyle='#2b6cb0';x.lineWidth=2;x.beginPath();
  data.forEach(([t,f],i)=>{i?x.lineTo(X(t),Y(cv(f))):x.moveTo(X(t),Y(cv(f)));});x.stroke();
}

function csv(){
  if(!data.length)return;
  let s='tempo_s;forca_kgf;forca_N;forca_bruta_kgf\n';
  for(const[t,f,r]of data)s+=(t.toFixed(4)+';'+f.toFixed(3)+';'+(f*G).toFixed(2)+';'+r.toFixed(3)).replace(/\./g,',')+'\n';
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([s],{type:'text/csv'}));
  a.download='forca_'+new Date().toISOString().slice(0,19).replace(/[:T]/g,'-')+'.csv';a.click();
}
window.onresize=draw;setBtns();draw();tick();
</script></body></html>
)rawliteral";

// ---------- Bluetooth ----------
// Pacote LIVE: cabeçalho + amostras a partir do cursor (máx. 512 bytes, limite do BLE)
struct Head { float f, hz; uint32_t n, from; uint8_t rec, cal, filt, pad; };
const int MAXP = (512 - sizeof(Head)) / sizeof(Sample);
volatile int cursorTx = 0;

// Tara e calibração demoram segundos: rodam no loop() para não travar o Bluetooth
volatile char job = 0;
volatile float jobKg = 0;
char msg[96] = "";

class LiveCb : public BLECharacteristicCallbacks {
  void onRead(BLECharacteristic* c) override {
    static uint8_t p[512];
    int n = nSamples, from = min((int)cursorTx, n), k = min(n - from, MAXP);
    Head h = {liveForce, measuredHz, (uint32_t)n, (uint32_t)from, recording, calibrated, (uint8_t)filtN, 0};
    memcpy(p, &h, sizeof h);
    memcpy(p + sizeof h, &buf[from], k * sizeof(Sample));
    c->setValue(p, sizeof h + k * sizeof(Sample));
    cursorTx = from + k;
  }
};

class MsgCb : public BLECharacteristicCallbacks {
  void onRead(BLECharacteristic* c) override { c->setValue(job ? "" : msg); }   // vazio = ainda trabalhando
};

class CmdCb : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* c) override {
    String s = c->getValue();
    int sp = s.indexOf(' ');
    String arg = sp < 0 ? "" : s.substring(sp + 1);
    if (s == "start") { nSamples = 0; cursorTx = 0; recStart = millis(); recording = true; }
    else if (s == "stop") recording = false;
    else if (s.startsWith("from ")) cursorTx = constrain(arg.toInt(), 0, MAXS);
    else if (s.startsWith("filt ")) { filtN = constrain(arg.toInt(), 1, MAXF); prefs.putInt("filt", filtN); }
    else if (s == "modo wifi") job = 'w';   // trocar de modo reinicia a placa (feito no loop)
    else if (s == "tare" && !job) job = 't';
    else if (s.startsWith("cal ") && !job) { jobKg = arg.toFloat(); job = 'c'; }
  }
};

void doTare() {
  double avg;
  if (!averageRaw(avg)) { strcpy(msg, "Falha: HX711 não respondeu."); return; }
  offsetRaw = lround(avg);
  prefs.putLong("offset", offsetRaw);
  strcpy(msg, "Tara feita.");
}

void doCal(float kg) {
  if (!(kg > 0)) { strcpy(msg, "Massa inválida."); return; }
  double avg;
  if (!averageRaw(avg)) { strcpy(msg, "Falha: HX711 não respondeu."); return; }
  double d = avg - offsetRaw;
  if (fabs(d) < 500) { strcpy(msg, "Nenhuma carga detectada. Tarou sem carga antes?"); return; }
  scaleFactor = d / kg;
  prefs.putFloat("scale", scaleFactor);
  calibrated = true;
  snprintf(msg, sizeof msg, "Calibrado. Fator = %.2f contagens/kgf", (float)scaleFactor);
}

void startBle() {
  BLEDevice::init(BLE_NOME);
  BLEDevice::setMTU(517);
  BLEServer* srv = BLEDevice::createServer();
  srv->advertiseOnDisconnect(true);
  BLEService* s = srv->createService(UUID_SERVICO);
  s->createCharacteristic(UUID_CMD, BLECharacteristic::PROPERTY_WRITE)->setCallbacks(new CmdCb());
  s->createCharacteristic(UUID_LIVE, BLECharacteristic::PROPERTY_READ)->setCallbacks(new LiveCb());
  s->createCharacteristic(UUID_MSG, BLECharacteristic::PROPERTY_READ)->setCallbacks(new MsgCb());
  s->start();
  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(UUID_SERVICO);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
}

// ---------- Troca de modo ----------
bool modoBle = true;   // lido da memória no setup(); padrão: Bluetooth

void trocaModo() {
  prefs.putUChar("modo", modoBle ? 0 : 1);   // 1 = Bluetooth, 0 = Wi-Fi
  Serial.println("Trocando de modo...");
  delay(400);   // dá tempo da resposta chegar ao celular
  ESP.restart();
}

// Segurar BOOT por 3 s e soltar troca de modo (saída se o celular não conectar)
void botaoBoot() {
  static uint32_t t0 = 0;
  if (digitalRead(0)) { t0 = 0; return; }
  if (!t0) t0 = millis();
  else if (millis() - t0 > 3000) {
    while (!digitalRead(0)) delay(10);   // GPIO0 baixo durante o reinício entraria em modo de gravação
    trocaModo();
  }
}

// ---------- Handlers ----------
void hRoot() { server.send_P(200, "text/html", PAGE); }

void hLive() {
  char b[160];
  snprintf(b, sizeof b, "{\"f\":%.3f,\"raw\":%ld,\"rec\":%d,\"n\":%d,\"hz\":%.1f,\"cal\":%d,\"filt\":%d}",
           (float)liveForce, (long)liveRaw, recording ? 1 : 0, (int)nSamples,
           (float)measuredHz, calibrated ? 1 : 0, (int)filtN);
  server.send(200, "application/json", b);
}

void hData() {
  int from = server.arg("from").toInt();
  int n = nSamples;
  if (from < 0) from = 0;
  if (from > n) from = n;
  int to = min(n, from + 400);
  String s;
  s.reserve(24 + (to - from) * 32);
  s = "{\"n\":"; s += n; s += ",\"d\":[";
  for (int i = from; i < to; i++) {
    if (i > from) s += ',';
    s += '['; s += buf[i].t; s += ','; s += String(buf[i].f, 3);
    s += ','; s += String(buf[i].r, 3); s += ']';
  }
  s += "]}";
  server.send(200, "application/json", s);
}

void hModo() { server.send(200, "text/plain", "ok"); job = 'w'; }

void hStart() { nSamples = 0; recStart = millis(); recording = true; server.send(200, "text/plain", "ok"); }
void hStop()  { recording = false; server.send(200, "text/plain", "ok"); }

void hFilt() {
  int n = server.arg("n").toInt();
  if (n < 1) n = 1;
  if (n > MAXF) n = MAXF;
  filtN = n;
  prefs.putInt("filt", n);
  server.send(200, "text/plain", "ok");
}

void hTare() {
  double avg;
  if (!averageRaw(avg)) { server.send(500, "text/plain", "Falha: HX711 não respondeu."); return; }
  offsetRaw = lround(avg);
  prefs.putLong("offset", offsetRaw);
  server.send(200, "text/plain", "Tara feita.");
}

void hCal() {
  float kg = server.arg("kg").toFloat();
  if (kg <= 0) { server.send(400, "text/plain", "Massa inválida."); return; }
  double avg;
  if (!averageRaw(avg)) { server.send(500, "text/plain", "Falha: HX711 não respondeu."); return; }
  double d = avg - offsetRaw;
  if (fabs(d) < 500) { server.send(400, "text/plain", "Nenhuma carga detectada. Tarou sem carga antes?"); return; }
  scaleFactor = d / kg;
  prefs.putFloat("scale", scaleFactor);
  calibrated = true;
  server.send(200, "text/plain", "Calibrado. Fator = " + String(scaleFactor, 2) + " contagens/kgf");
}

// ---------- Setup / loop ----------
void setup() {
  Serial.begin(115200);
  pinMode(PIN_SCK, OUTPUT);
  digitalWrite(PIN_SCK, LOW);
  pinMode(PIN_DT, INPUT);
  pinMode(0, INPUT_PULLUP);   // botão BOOT

  prefs.begin("dina", false);
  calibrated = prefs.isKey("scale");
  scaleFactor = prefs.getFloat("scale", 1.0);
  offsetRaw = prefs.getLong("offset", 0);
  filtN = prefs.getInt("filt", 5);
  modoBle = prefs.getUChar("modo", 1) == 1;

  xTaskCreatePinnedToCore(samplerTask, "hx711", 4096, NULL, 2, NULL, 0);

  delay(500);
  double avg;
  if (averageRaw(avg)) offsetRaw = lround(avg);   // tara automática ao ligar

  if (modoBle) {
    startBle();
    Serial.printf("Modo Bluetooth: %s | %s | %.0f Hz | %s\n", BLE_NOME, ESP.getChipModel(),
                  (float)measuredHz, calibrated ? "calibrado" : "NAO calibrado");
    return;
  }
  WiFi.softAP(AP_SSID, AP_PASS);
  Serial.print("Modo Wi-Fi: acesse http://"); Serial.println(WiFi.softAPIP());
  server.on("/", hRoot);
  server.on("/modo", hModo);
  server.on("/live", hLive);
  server.on("/data", hData);
  server.on("/start", hStart);
  server.on("/stop", hStop);
  server.on("/tare", hTare);
  server.on("/cal", hCal);
  server.on("/filt", hFilt);
  server.begin();
}

void loop() {
  if (!modoBle) server.handleClient();
  if (job) {
    if (job == 't') doTare(); else if (job == 'c') doCal(jobKg); else trocaModo();
    job = 0;
  }
  botaoBoot();
  delay(modoBle ? 10 : 1);
}
