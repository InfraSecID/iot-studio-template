window.IoTGenerator = (() => {
  const fileNames = { arduino: "firmware.ino", micropython: "main.py", webui_h: "web_ui.h", standalone_html: "dashboard.html", platformio: "platformio.ini" };
  const cString = (value) => JSON.stringify(String(value));
  const htmlText = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const identifier = (value) => String(value).replace(/[^a-zA-Z0-9_]/g, "_");
  const commentText = (value) => String(value).replace(/[\r\n]/g, " ").replace(/[^\x20-\x7E]/g, "");

  function makeArduino(project) {
    const board = project.board;
    const esp = board === "esp32" || board === "esp8266";
    const wantsWeb = esp && ["hybrid", "webserver"].includes(project.commMode);
    const wantsMqtt = esp && ["hybrid", "mqtt"].includes(project.commMode);
    const wantsOta = esp && project.ota && project.commMode !== "offline";
    const include = [
      board === "esp32" ? "#include <WiFi.h>" : board === "esp8266" ? "#include <ESP8266WiFi.h>" : "",
      wantsWeb ? (board === "esp32" ? "#include <WebServer.h>" : "#include <ESP8266WebServer.h>") : "",
      wantsMqtt ? "#include <PubSubClient.h>" : "",
      wantsOta ? "#include <ArduinoOTA.h>" : "",
      project.components.some((item) => item.io === "dht22") ? "#include <DHT.h>" : "",
      project.components.some((item) => item.io === "bme280" || ["oled", "lcd"].includes(item.componentId)) ? "#include <Wire.h>" : "",
      project.components.some((item) => item.io === "bme280") ? "#include <Adafruit_BME280.h>" : "",
      project.components.some((item) => item.componentId === "oled") ? "#include <Adafruit_GFX.h>\n#include <Adafruit_SSD1306.h>" : "",
      project.components.some((item) => item.componentId === "lcd") ? "#include <LiquidCrystal_I2C.h>" : "",
      project.components.some((item) => item.io === "ds18b20") ? "#include <OneWire.h>\n#include <DallasTemperature.h>" : "",
      project.components.some((item) => item.io === "servo") ? (board === "esp32" ? "#include <ESP32Servo.h>" : "#include <Servo.h>") : ""
    ].filter(Boolean);
    const outputs = project.components.filter((item) => ["output", "pwm", "servo"].includes(item.io));
    const sensors = project.components.filter((item) => ["analog", "digital", "digital_pullup", "ultrasonic", "dht22", "bme280", "ds18b20"].includes(item.io));
    const dhts = project.components.filter((item) => item.io === "dht22");
    const bmes = project.components.filter((item) => item.io === "bme280");
    const oneWires = project.components.filter((item) => item.io === "ds18b20");
    const oleds = project.components.filter((item) => item.componentId === "oled");
    const lcds = project.components.filter((item) => item.componentId === "lcd");
    const variable = (item) => identifier(item.uid || item.componentId);
    const telemetryPrefix = (item) => cString(`{"id":${JSON.stringify(String(item.uid))},"value":`);
    const declarations = [
      ...dhts.map((item) => `DHT dht_${variable(item)}(${item.pin}, DHT22);`),
      ...bmes.map((item) => `Adafruit_BME280 bme_${variable(item)};`),
      ...oneWires.flatMap((item) => [`OneWire oneWire_${variable(item)}(${item.pin});`, `DallasTemperature ds_${variable(item)}(&oneWire_${variable(item)});`]),
      ...oleds.map((item) => `Adafruit_SSD1306 oled_${variable(item)}(128, 64, &Wire, -1);`),
      ...lcds.map((item) => `LiquidCrystal_I2C lcd_${variable(item)}(0x27, 16, 2);`),
      ...outputs.filter((item) => item.io === "servo").map((item) => `Servo servo_${variable(item)};`),
      ...sensors.map((item) => `float sensor_${variable(item)} = 0;`),
      ...dhts.map((item) => `float humidity_${variable(item)} = 0;`),
      ...bmes.flatMap((item) => [`float humidity_${variable(item)} = 0;`, `float pressure_${variable(item)} = 0;`]),
      ...sensors.map((item) => `unsigned long lastRead_${variable(item)} = 0;`),
      ...(oleds.length || lcds.length ? ["unsigned long lastDisplayUpdate = 0;"] : []),
      ...(wantsWeb ? [`const char EMBEDDED_WEB_UI[] PROGMEM = ${cString(makeWebMarkup(project))};`] : []),
      ...(wantsWeb ? [`${board === "esp32" ? "WebServer" : "ESP8266WebServer"} server(80);`] : []),
      ...(wantsMqtt ? ["WiFiClient wifiClient;", "PubSubClient mqttClient(wifiClient);", "unsigned long lastMqttAttempt = 0;"] : [])
    ];
    const setup = [
      ...outputs.map((item) => `  // ${commentText(item.label || item.name)} - GPIO ${item.pin}`),
      ...outputs.filter((item) => item.io !== "servo").map((item) => `  pinMode(${item.pin}, OUTPUT);`),
      ...outputs.filter((item) => item.io === "servo").map((item) => `  servo_${variable(item)}.attach(${item.pin});`),
      ...sensors.filter((item) => item.io === "digital").map((item) => `  pinMode(${item.pin}, INPUT);`),
      ...sensors.filter((item) => item.io === "digital_pullup").map((item) => `  pinMode(${item.pin}, INPUT_PULLUP);`),
      ...sensors.filter((item) => item.io === "ultrasonic").flatMap((item) => [`  pinMode(${item.pin}, OUTPUT);`, `  pinMode(${item.pin2}, INPUT);`]),
      ...(bmes.length || oleds.length || lcds.length ? ["  Wire.begin();"] : []),
      ...dhts.map((item) => `  dht_${variable(item)}.begin();`),
      ...bmes.map((item) => `  if (!bme_${variable(item)}.begin(0x76)) bme_${variable(item)}.begin(0x77);`),
      ...oneWires.map((item) => `  ds_${variable(item)}.begin();`),
      ...oleds.map((item) => `  oled_${variable(item)}.begin(SSD1306_SWITCHCAPVCC, 0x3C); oled_${variable(item)}.clearDisplay(); oled_${variable(item)}.setTextColor(SSD1306_WHITE);`),
      ...lcds.map((item) => `  lcd_${variable(item)}.init(); lcd_${variable(item)}.backlight();`)
    ];
    const reads = new Map();
    project.components.filter((item) => item.group === "sensors").forEach((item) => {
      const sensor = `sensor_${variable(item)}`;
      const label = cString(item.label || item.name);
      if (item.io === "dht22") {
        reads.set(item.uid, [
        `  ${sensor} = dht_${variable(item)}.readTemperature();`,
        `  Serial.print(${label}); Serial.print(" suhu: "); Serial.println(${sensor});`,
        `  humidity_${variable(item)} = dht_${variable(item)}.readHumidity();`,
        `  Serial.print(${label}); Serial.print(" kelembapan: "); Serial.println(humidity_${variable(item)});`,
        `  Serial.print(${telemetryPrefix(item)}); Serial.print(${sensor}); Serial.print(",\\"humidity\\":"); Serial.print(humidity_${variable(item)}); Serial.println("}");`,
        ...(wantsMqtt ? [`  if (mqttClient.connected()) mqttClient.publish(${cString(`${project.topic}/telemetry/${item.uid}/humidity`)}, String(humidity_${variable(item)}).c_str());`] : []),
        ...(wantsMqtt ? [`  if (mqttClient.connected()) mqttClient.publish(${cString(`${project.topic}/telemetry/${item.uid}/temperature`)}, String(${sensor}).c_str());`] : [])
        ]);
        return;
      }
      if (item.io === "bme280") {
        reads.set(item.uid, [
          `  ${sensor} = bme_${variable(item)}.readTemperature();`,
          `  humidity_${variable(item)} = bme_${variable(item)}.readHumidity();`,
          `  pressure_${variable(item)} = bme_${variable(item)}.readPressure() / 100.0F;`,
          `  Serial.print(${label}); Serial.print(" suhu C: "); Serial.print(${sensor}); Serial.print(" RH %: "); Serial.print(humidity_${variable(item)}); Serial.print(" tekanan hPa: "); Serial.println(pressure_${variable(item)});`,
          `  Serial.print(${telemetryPrefix(item)}); Serial.print(${sensor}); Serial.print(",\\"humidity\\":"); Serial.print(humidity_${variable(item)}); Serial.print(",\\"pressure\\":"); Serial.print(pressure_${variable(item)}); Serial.println("}");`,
          ...(wantsMqtt ? [
            `  if (mqttClient.connected()) mqttClient.publish(${cString(`${project.topic}/telemetry/${item.uid}/temperature`)}, String(${sensor}).c_str());`,
            `  if (mqttClient.connected()) mqttClient.publish(${cString(`${project.topic}/telemetry/${item.uid}/humidity`)}, String(humidity_${variable(item)}).c_str());`,
            `  if (mqttClient.connected()) mqttClient.publish(${cString(`${project.topic}/telemetry/${item.uid}/pressure`)}, String(pressure_${variable(item)}).c_str());`
          ] : [])
        ]);
        return;
      }
      if (item.io === "ds18b20") {
        reads.set(item.uid, [
          `  ds_${variable(item)}.requestTemperatures();`,
          `  ${sensor} = ds_${variable(item)}.getTempCByIndex(0);`,
          `  Serial.print(${label}); Serial.print(" suhu C: "); Serial.println(${sensor});`,
          `  Serial.print(${telemetryPrefix(item)}); Serial.print(${sensor}); Serial.println("}");`,
          ...(wantsMqtt ? [`  if (mqttClient.connected()) mqttClient.publish(${cString(`${project.topic}/telemetry/${item.uid}/temperature`)}, String(${sensor}).c_str());`] : [])
        ]);
        return;
      }
      if (item.io === "analog") {
        const analogRead = `analogRead(${item.pin})`;
        const measurement = item.componentId === "soil"
          ? `constrain(map(${analogRead}, 0, ${board === "arduino_uno" || board === "esp8266" ? 1023 : 4095}, 100, 0), 0, 100)`
          : analogRead;
        reads.set(item.uid, [
        `  ${sensor} = ${measurement};`,
        `  Serial.print(${label}); Serial.print(": "); Serial.println(${sensor});`,
        `  Serial.print(${telemetryPrefix(item)}); Serial.print(${sensor}); Serial.println("}");`,
        ...(wantsMqtt ? [`  if (mqttClient.connected()) mqttClient.publish(${cString(`${project.topic}/telemetry/${item.uid}`)}, String(${sensor}).c_str());`] : [])
        ]);
        return;
      }
      if (item.io === "ultrasonic") {
        reads.set(item.uid, [
        `  digitalWrite(${item.pin}, LOW); delayMicroseconds(2); digitalWrite(${item.pin}, HIGH); delayMicroseconds(10); digitalWrite(${item.pin}, LOW);`,
        `  ${sensor} = pulseIn(${item.pin2}, HIGH, 30000) * 0.0343 / 2;`,
        `  Serial.print(${label}); Serial.print(" cm: "); Serial.println(${sensor});`,
        `  Serial.print(${telemetryPrefix(item)}); Serial.print(${sensor}); Serial.println("}");`,
        ...(wantsMqtt ? [`  if (mqttClient.connected()) mqttClient.publish(${cString(`${project.topic}/telemetry/${item.uid}`)}, String(${sensor}).c_str());`] : [])
        ]);
        return;
      }
      reads.set(item.uid, [
        `  ${sensor} = digitalRead(${item.pin});`,
        `  Serial.print(${label}); Serial.print(": "); Serial.println(${sensor});`,
        `  Serial.print(${telemetryPrefix(item)}); Serial.print(${sensor}); Serial.println("}");`,
        ...(wantsMqtt ? [`  if (mqttClient.connected()) mqttClient.publish(${cString(`${project.topic}/telemetry/${item.uid}`)}, String(${sensor}).c_str());`] : [])
      ]);
    });
    const statusFields = project.components.filter((item) => item.group === "sensors").flatMap((item) => [
      `      status += "," + ${cString(item.uid)} + ":" + String(sensor_${variable(item)}, 2);`,
      ...(item.io === "dht22" ? [`      status += "," + ${cString(`${item.uid}_humidity`)} + ":" + String(humidity_${variable(item)}, 2);`] : []),
      ...(item.io === "bme280" ? [
        `      status += "," + ${cString(`${item.uid}_humidity`)} + ":" + String(humidity_${variable(item)}, 2);`,
        `      status += "," + ${cString(`${item.uid}_pressure`)} + ":" + String(pressure_${variable(item)}, 2);`
      ] : [])
    ]).join("\n");
    const wifi = esp && project.commMode !== "offline" ? `
  WiFi.begin(${cString(project.ssid)}, ${cString(project.password)});
  Serial.print("Menghubungkan Wi-Fi");
  unsigned long wifiStarted = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - wifiStarted < 15000) { delay(300); Serial.print("."); }
  if (WiFi.status() == WL_CONNECTED) { Serial.print("\\nIP: "); Serial.println(WiFi.localIP()); }
  else Serial.println("\\nWi-Fi belum tersambung; firmware tetap berjalan lokal.");
${wantsWeb ? `  server.on("/api/status", HTTP_GET, []() {
    String status = ${cString(JSON.stringify({ device: project.name, online: true }).slice(0, -1))};
${statusFields}
    status += "}";
    server.send(200, "application/json", status);
  });
  server.on("/", HTTP_GET, []() { server.send_P(200, "text/html", EMBEDDED_WEB_UI); });
  server.on("/api/control", HTTP_POST, []() {
    const String device = server.arg("device");
    const int value = server.arg("value").toInt();
${outputs.map((item) => `    if (device == ${cString(item.uid)}) { ${item.io === "servo" ? `servo_${variable(item)}.write(constrain(value, 0, 180));` : item.io === "pwm" ? `analogWrite(${item.pin}, constrain(value, 0, 255));` : `digitalWrite(${item.pin}, value ? HIGH : LOW);`} server.send(200, "application/json", "{\\"ok\\":true}"); return; }`).join("\n") || "    (void)value;"}
    server.send(404, "application/json", "{\\"error\\":\\"unknown device\\"}");
  });
  server.begin();` : ""}
${wantsMqtt ? `  mqttClient.setServer(${cString(project.broker)}, ${Number(project.mqttPort) || 1883});` : ""}
${wantsOta ? `  if (WiFi.status() == WL_CONNECTED) { ArduinoOTA.setHostname(${cString(project.name)}); ArduinoOTA.begin(); }` : ""}` : "";
    const ruleCode = new Map();
    project.rules.forEach((rule) => {
      const sensorItem = project.components.find((item) => item.uid === rule.sensor);
      const actuator = project.components.find((item) => item.uid === rule.actuator);
      if (!sensorItem || !actuator || !["output", "pwm", "servo"].includes(actuator.io)) return;
      const operator = [">", "<", ">=", "=="].includes(rule.operator) ? rule.operator : ">";
      const action = Number(rule.action) || 0;
      const variableName = `sensor_${variable(sensorItem)}`;
      const applyAction = actuator.io === "servo"
        ? `servo_${variable(actuator)}.write(constrain(${action}, 0, 180));`
        : actuator.io === "pwm"
          ? `analogWrite(${actuator.pin}, constrain(${action}, 0, 255));`
          : `digitalWrite(${actuator.pin}, ${action ? "HIGH" : "LOW"});`;
      const code = `    if (${variableName} ${operator} ${Number(rule.threshold) || 0}) ${applyAction}`;
      ruleCode.set(sensorItem.uid, [...(ruleCode.get(sensorItem.uid) || []), code]);
    });
    const mqttService = wantsMqtt ? `
  if (WiFi.status() == WL_CONNECTED && !mqttClient.connected() && millis() - lastMqttAttempt > 5000) {
    lastMqttAttempt = millis();
    if (mqttClient.connect(${cString(project.name)})) mqttClient.subscribe(${cString(`${project.topic}/control/#`)});
  }
  mqttClient.loop();` : "";
    const webService = wantsWeb ? "\n  server.handleClient();" : "";
    const otaService = wantsOta ? "\n  ArduinoOTA.handle();" : "";
    const displayService = oleds.length || lcds.length ? `
  if (now - lastDisplayUpdate >= 1000UL) {
    lastDisplayUpdate = now;
${oleds.map((item) => `    oled_${variable(item)}.clearDisplay(); oled_${variable(item)}.setCursor(0, 0); oled_${variable(item)}.setTextSize(1); oled_${variable(item)}.println(${cString(project.name)});${sensors.slice(0, 5).map((sensor) => ` oled_${variable(item)}.println(${cString(sensor.label || sensor.name)}); oled_${variable(item)}.print(sensor_${variable(sensor)});`).join("")} oled_${variable(item)}.display();`).join("\n")}
${lcds.map((item) => `    lcd_${variable(item)}.setCursor(0, 0); lcd_${variable(item)}.print(${cString(project.name.slice(0, 16))});${sensors.slice(0, 1).map((sensor) => ` lcd_${variable(item)}.setCursor(0, 1); lcd_${variable(item)}.print(${cString(sensor.label || sensor.name)}); lcd_${variable(item)}.print(sensor_${variable(sensor)});`).join("")}`).join("\n")}
  }` : "";
    const mqttControl = wantsMqtt ? `\nvoid onMqttMessage(char* topic, byte* payload, unsigned int length) {
  String value;
  for (unsigned int i = 0; i < length; i++) value += (char)payload[i];
  const String commandTopic(topic);
${outputs.map((item) => `  if (commandTopic == ${cString(`${project.topic}/control/${item.uid}`)}) ${item.io === "servo" ? `servo_${variable(item)}.write(constrain(value.toInt(), 0, 180));` : item.io === "pwm" ? `analogWrite(${item.pin}, constrain(value.toInt(), 0, 255));` : `digitalWrite(${item.pin}, value.toInt() ? HIGH : LOW);`}`).join("\n") || "  (void)commandTopic; (void)value;"}
}` : "";
    const serialControl = outputs.length ? `
void handleSerialControl() {
  static String command;
  while (Serial.available()) {
    const char character = (char)Serial.read();
    if (character != '\\n' && character != '\\r') {
      if (command.length() < 160) command += character;
      continue;
    }
    const int deviceStart = command.indexOf("\\"device\\":\\"");
    const int valueStart = command.indexOf("\\"value\\":");
    if (deviceStart >= 0 && valueStart >= 0) {
      const int nameStart = deviceStart + 10;
      const int nameEnd = command.indexOf('"', nameStart);
      const float value = command.substring(valueStart + 8).toFloat();
      const String device = command.substring(nameStart, nameEnd);
${outputs.map((item) => `      if (device == ${cString(item.uid)}) ${item.io === "servo" ? `servo_${variable(item)}.write(constrain((int)value, 0, 180));` : item.io === "pwm" ? `analogWrite(${item.pin}, constrain((int)value, 0, 255));` : `digitalWrite(${item.pin}, value ? HIGH : LOW);`}`).join("\n")}
    }
    command = "";
  }
}` : "";
    const safeProject = commentText(project.name);
    const securityComment = wantsWeb || wantsMqtt
      ? "// Security: API/MQTT belum menggunakan autentikasi. Jangan expose ke internet/public network.\n"
      : "";
    return `// Firmware IoT: ${safeProject}
// Board: ${window.IOT_CATALOG.boards[board].name}
// Generated by IoT Studio. Periksa pin, tegangan, dan library sebelum upload.
${securityComment}
${include.join("\n")}
#include <Arduino.h>
${declarations.join("\n")}

unsigned long lastHeartbeat = 0;
${mqttControl}
${serialControl}

void setup() {
  Serial.begin(115200);
${setup.join("\n")}${wifi}
${wantsMqtt ? "  mqttClient.setCallback(onMqttMessage);" : ""}
}

void loop() {
  const unsigned long now = millis();
${outputs.length ? "  handleSerialControl();" : ""}
${sensors.map((item) => `  if (now - lastRead_${variable(item)} >= ${Math.max(100, Number(item.interval) || 1000)}UL) {
    lastRead_${variable(item)} = now;
${(reads.get(item.uid) || []).join("\n")}
${(ruleCode.get(item.uid) || []).join("\n")}
  }`).join("\n") || `  if (now - lastHeartbeat >= 1000) { lastHeartbeat = now; Serial.println("Firmware aktif; tambahkan sensor untuk membaca data."); }`}
${displayService}${webService}${mqttService}${otaService}
}

// Aturan otomasi project:
${project.rules.length ? project.rules.map((rule) => `// - Jika ${commentText(rule.sensorName)} ${rule.operator} ${rule.threshold}, set ${commentText(rule.actuatorName)} = ${rule.action}`).join("\n") : "// (belum ada aturan)"}
`;
  }

  function makeMicroPython(project) {
    const outputs = project.components.filter((item) => ["output", "pwm"].includes(item.io));
    const sensors = project.components.filter((item) => ["analog", "digital", "digital_pullup"].includes(item.io));
    const pythonPin = (pin) => /^\d+$/.test(String(pin)) ? String(pin) : JSON.stringify(pin);
    const adcExpression = (pin) => project.board === "esp8266" ? "ADC(0)" : `ADC(Pin(${pythonPin(pin)}))`;
    const wifiSetup = window.IOT_CATALOG.boards[project.board].wifi && project.commMode !== "offline" ? `
import network
wlan = network.WLAN(network.STA_IF)
wlan.active(True)
wlan.connect(${JSON.stringify(project.ssid)}, ${JSON.stringify(project.password)})
for _ in range(30):
    if wlan.isconnected():
        break
    sleep(0.5)
print("Wi-Fi:", wlan.ifconfig() if wlan.isconnected() else "belum tersambung")` : "";
    const unsupported = project.components.filter((item) => !["output", "pwm", "analog", "digital", "digital_pullup"].includes(item.io));
    return `# Firmware MicroPython untuk ${project.name}
# Target: ${window.IOT_CATALOG.boards[project.board].name} (pastikan board mendukung MicroPython)
from machine import Pin, ADC, PWM
from time import sleep
${wifiSetup}

outputs = {
${outputs.map((item) => `    ${JSON.stringify(item.uid)}: ${item.io === "pwm" ? `PWM(Pin(${pythonPin(item.pin)}), freq=1000, ${project.board === "esp8266" ? "duty=0" : "duty_u16=0"})` : `Pin(${pythonPin(item.pin)}, Pin.OUT)`},`).join("\n") || "    # Belum ada aktuator"}
}
inputs = {
${sensors.map((item) => `    ${JSON.stringify(item.uid)}: ${item.io === "analog" ? adcExpression(item.pin) : `Pin(${pythonPin(item.pin)}, Pin.IN${item.io === "digital_pullup" ? ", Pin.PULL_UP" : ""})`},`).join("\n") || "    # Belum ada sensor"}
}

def read_sensors():
    values = {}
    for name, sensor in inputs.items():
        values[name] = sensor.read_u16() if hasattr(sensor, "read_u16") else sensor.value()
    print(values)

def set_output(name, value):
    if name in outputs:
        output = outputs[name]
        if hasattr(output, "duty_u16"):
            output.duty_u16(max(0, min(65535, int(value) * 257)))
        elif hasattr(output, "duty"):
            output.duty(max(0, min(1023, int(value) * 4)))
        else:
            output.value(1 if value else 0)

while True:
    read_sensors()
    sleep(1)
# Devices not implemented by this MicroPython template: ${unsupported.map((item) => item.componentId).join(", ") || "none"}
`;
  }

  function makeWebMarkup(project) {
    const title = htmlText(project.name.replace(/[\r\n]/g, " "));
    const cards = project.components.map((item) => {
      const name = htmlText(item.label || item.name);
      const id = htmlText(item.uid || item.componentId);
      const controls = item.group === "actuators"
        ? ` <button onclick="fetch('/api/control?device=${encodeURIComponent(item.uid)}&value=1',{method:'POST'})">ON</button> <button onclick="fetch('/api/control?device=${encodeURIComponent(item.uid)}&value=0',{method:'POST'})">OFF</button>`
        : "";
      return `<article>${name}: <span id="${id}">—</span>${controls}</article>`;
    }).join("\n");
    return `<!doctype html><html lang="id"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>body{font:16px system-ui;background:#0b1120;color:#e2e8f0;margin:2rem}main{max-width:760px;margin:auto}article{padding:1rem;background:#172033;border-radius:12px;margin:.7rem 0}button{padding:.7rem 1rem}</style>
<main><h1>${title}</h1><p>Dashboard perangkat IoT</p><div id="status">Menghubungkan ke API perangkat…</div>
${cards}
<script>async function refresh(){try{const r=await fetch('/api/status');const d=await r.json();document.querySelector('#status').textContent='Online';for(const [k,v] of Object.entries(d)){const e=document.getElementById(k);if(e)e.textContent=v}catch(e){document.querySelector('#status').textContent='API belum tersedia'}}setInterval(refresh,2000);refresh()</script>
</main></html>
`;
  }

  function makeWebHeader(project) {
    const markup = makeWebMarkup(project);
    return `#pragma once
#include <Arduino.h>
// UI embedded source. The generated Arduino firmware embeds the same UI.
const char WEB_UI[] PROGMEM = ${cString(markup)};
`;
  }

  function makeDashboard(project) {
    const widgets = project.components.map((item) => `<article><h2>${htmlText(item.label || item.name)}</h2><p>Pin ${htmlText(item.pin)}</p>${item.group === "actuators" ? `<button type="button" data-device="${htmlText(item.uid)}">OFF</button>` : `<output id="${htmlText(item.uid || item.componentId)}">-- ${htmlText(item.unit || "")}</output>${item.io === "dht22" ? `<p>Kelembapan: <output id="${htmlText(item.uid || item.componentId)}_humidity">--%</output></p>` : ""}`}</article>`).join("\n");
    const title = htmlText(project.name.replace(/[\r\n]/g, " "));
    return `<!doctype html>
<html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} Dashboard</title>
<style>body{font:16px system-ui;background:#0b1120;color:#f1f5f9;margin:2rem}main{max-width:1000px;margin:auto}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1rem}article{background:#172033;padding:1rem;border-radius:12px}button{padding:.7rem 1rem}</style>
<main><h1>${title}</h1><p id="connection">Dashboard lokal · ${htmlText(window.IOT_CATALOG.boards[project.board].name)}</p><section>${widgets}</section></main>
<script>document.querySelectorAll('[data-device]').forEach(button=>button.addEventListener('click',async()=>{const value=button.dataset.value==='1'?'0':'1';button.dataset.value=value;button.textContent=value==='1'?'ON':'OFF';try{await fetch('/api/control?device='+encodeURIComponent(button.dataset.device)+'&value='+value,{method:'POST'})}catch(error){document.querySelector('#connection').textContent='Perangkat belum terhubung'}}));async function refresh(){try{const response=await fetch('/api/status');const data=await response.json();document.querySelector('#connection').textContent='Online';for(const [id,value] of Object.entries(data)){const output=document.getElementById(id);if(output)output.textContent=value}}catch(error){document.querySelector('#connection').textContent='Dashboard preview · backend perangkat belum tersambung'}}setInterval(refresh,2000);refresh()</script>
</html>`;
  }

  function makePlatformIO(project) {
    const platform = { esp32: "espressif32", esp8266: "espressif8266", pico_w: "https://github.com/maxgerhardt/platform-raspberrypi.git", arduino_uno: "atmelavr", stm32: "ststm32" }[project.board];
    const boardId = { esp32: "esp32dev", esp8266: "nodemcuv2", pico_w: "rpipicow", arduino_uno: "uno", stm32: "bluepill_f103c8" }[project.board];
    const libraries = [];
    if (project.components.some((item) => item.io === "dht22")) libraries.push("  adafruit/DHT sensor library");
    if (project.components.some((item) => item.io === "bme280")) libraries.push("  adafruit/Adafruit BME280 Library");
    if (project.components.some((item) => item.componentId === "oled")) libraries.push("  adafruit/Adafruit SSD1306");
    if (project.components.some((item) => item.componentId === "lcd")) libraries.push("  marcoschwartz/LiquidCrystal_I2C");
    if (project.components.some((item) => item.io === "ds18b20")) libraries.push("  paulstoffregen/OneWire", "  milesburton/DallasTemperature");
    if (project.components.some((item) => item.io === "servo")) libraries.push(project.board === "esp32" ? "  madhephaestus/ESP32Servo" : "  arduino-libraries/Servo");
    if (["hybrid", "mqtt"].includes(project.commMode) && ["esp32", "esp8266"].includes(project.board)) libraries.push("  knolleary/PubSubClient");
    const libs = libraries.length ? `\nlib_deps =\n${libraries.join("\n")}` : "";
    return `[env:${project.board}]
platform = ${platform}
board = ${boardId}
framework = arduino
monitor_speed = 115200${libs}
`;
  }

  function generate(project, target) {
    const output = {
      arduino: makeArduino,
      micropython: makeMicroPython,
      webui_h: makeWebHeader,
      standalone_html: makeDashboard,
      platformio: makePlatformIO
    }[target];
    if (!output) throw new Error(`Target code tidak dikenal: ${target}`);
    return output(project);
  }

  return { generate, fileName: (target, projectName) => fileNames[target].replace("firmware", (projectName || "firmware").replace(/[^a-zA-Z0-9_-]/g, "_")) };
})();
