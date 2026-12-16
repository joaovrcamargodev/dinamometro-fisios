/*
  Dinamômetro ESP32 + HX711 (somente Bluetooth)
  - Aparece como "Dinamometro"; a tela é o app web no Chrome (Web Bluetooth)
  - Gravar com Tools > Partition Scheme > "Huge APP (3MB No OTA/1MB SPIFFS)"
  - Tara e calibração ficam salvas na memória do ESP32; as medições vão para o app

  Ligações:
    HX711 VCC -> ESP32 3V3
    HX711 GND -> ESP32 GND
    HX711 DT  -> GPIO 16
    HX711 SCK -> GPIO 4
    Célula de carga: E+ (vermelho), E- (preto), A- (branco), A+ (verde)  [cores variam]

  Sem bibliotecas externas (HX711 lido diretamente).
*/

#include <BLEDevice.h>
#include <Preferences.h>

// ---------- Configuração ----------
const int PIN_DT  = 16;
const int PIN_SCK = 4;
const char* BLE_NOME = "Dinamometro";
// Os mesmos UUIDs estão na página dinamometro.html
#define UUID_SERVICO "7f0d0001-5b1e-4c5a-9a3e-d1a0f0cae501"
#define UUID_CMD     "7f0d0002-5b1e-4c5a-9a3e-d1a0f0cae501"
#define UUID_LIVE    "7f0d0003-5b1e-4c5a-9a3e-d1a0f0cae501"
#define UUID_MSG     "7f0d0004-5b1e-4c5a-9a3e-d1a0f0cae501"
const int N_AVG = 20;               // amostras para tara/calibração
const int MAXS = 5000;              // ~60 s a 80 Hz ou ~8 min a 10 Hz

// ---------- Estado ----------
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

// ---------- Setup / loop ----------
void setup() {
  Serial.begin(115200);
  pinMode(PIN_SCK, OUTPUT);
  digitalWrite(PIN_SCK, LOW);
  pinMode(PIN_DT, INPUT);
  prefs.begin("dina", false);
  calibrated = prefs.isKey("scale");
  scaleFactor = prefs.getFloat("scale", 1.0);
  offsetRaw = prefs.getLong("offset", 0);
  filtN = prefs.getInt("filt", 5);

  xTaskCreatePinnedToCore(samplerTask, "hx711", 4096, NULL, 2, NULL, 0);

  delay(500);
  double avg;
  if (averageRaw(avg)) offsetRaw = lround(avg);   // tara automática ao ligar

  startBle();
  Serial.printf("Bluetooth: %s | %s | %.0f Hz | %s\n", BLE_NOME, ESP.getChipModel(),
                (float)measuredHz, calibrated ? "calibrado" : "NAO calibrado");
}

void loop() {
  if (job) {
    if (job == 't') doTare(); else if (job == 'c') doCal(jobKg);
    job = 0;
  }
  delay(10);
}
