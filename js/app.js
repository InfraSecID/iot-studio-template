(() => {
  "use strict";

  const catalog = window.IOT_CATALOG;
  const $ = (selector) => document.querySelector(selector);
  const state = {
    components: [],
    rules: [],
    activePalette: "actuators",
    activeCode: "arduino",
    simulation: true,
    startedAt: Date.now(),
    serialPort: null,
    serialWriter: null,
    serialReader: null,
    serialReadTask: null,
    serialBuffer: "",
    simulationBeforeSerial: true,
    telemetry: {},
    humidity: {},
    pressure: {},
    outputs: {}
  };

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const componentDefinition = (id) => catalog.components.find((component) => component.id === id);
  const projectName = () => ($("#cfg-project-name").value.trim().replace(/[\r\n]/g, " ") || "IoT_Project");
  const currentBoard = () => catalog.boards[$("#cfg-board").value];

  function snapshot() {
    return {
      version: 1,
      name: projectName(),
      board: $("#cfg-board").value,
      commMode: $("#cfg-comm-mode").value,
      ssid: $("#cfg-wifi-ssid").value,
      password: $("#cfg-wifi-pass").value,
      broker: $("#cfg-mqtt-broker").value,
      mqttPort: Number($("#cfg-mqtt-port").value) || 1883,
      topic: $("#cfg-mqtt-topic").value,
      ota: $("#cfg-ota-enable").checked,
      customComponents: catalog.components.filter((item) => item.custom).map(({ id, name, group, type, io, module, vcc, note, unit, min, max, interval }) =>
        ({ id, name, group, type, io, module, vcc, note, unit, min, max, interval, custom: true })
      ),
      components: state.components.map((item) => {
        const definition = componentDefinition(item.componentId);
        return { ...item, name: definition.name, group: definition.group, io: definition.io, unit: definition.unit || "" };
      }),
      rules: state.rules.map((rule) => ({
        ...rule,
        sensorName: state.components.find((item) => item.uid === rule.sensor)?.label || rule.sensorName,
        actuatorName: state.components.find((item) => item.uid === rule.actuator)?.label || rule.actuatorName
      }))
    };
  }

  function notify(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    if (type === "error") toast.style.borderColor = "var(--danger)";
    $("#toast-container").append(toast);
    window.setTimeout(() => toast.remove(), 3200);
  }

  function log(message, type = "") {
    const terminal = $("#terminal-output");
    const line = document.createElement("div");
    line.className = `log-line ${type}`;
    const time = document.createElement("span");
    time.className = "log-time";
    time.textContent = new Date().toLocaleTimeString("id-ID");
    line.append(time, document.createTextNode(message));
    terminal.append(line);
    while (terminal.children.length > 250) terminal.firstElementChild.remove();
    terminal.scrollTop = terminal.scrollHeight;
  }

  function setSimulationState(running) {
    state.simulation = running;
    $("#btn-toggle-sim").textContent = running ? "Pause Sim" : "Resume Sim";
    $("#sim-status-pill").classList.toggle("paused", !running);
    $("#sim-status-text").textContent = running ? "Simulasi Aktif" : "Simulasi Dijeda";
  }

  function handleSerialLine(line) {
    if (!line) return;
    log(line);
    if (line.length > 1024) return;
    try {
      const sample = JSON.parse(line);
      if (typeof sample.id !== "string" || !state.components.some((item) => item.uid === sample.id)) return;
      if (Number.isFinite(Number(sample.value))) {
        const values = state.telemetry[sample.id] || [];
        values.push(Number(sample.value));
        if (values.length > 30) values.shift();
        state.telemetry[sample.id] = values;
      }
      if (Number.isFinite(Number(sample.humidity))) state.humidity[sample.id] = Number(sample.humidity);
      if (Number.isFinite(Number(sample.pressure))) state.pressure[sample.id] = Number(sample.pressure);
      renderDashboard();
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }

  function setTab(tab, updateLocation = true) {
    if (!Array.from(document.querySelectorAll(".tab-btn")).some((button) => button.dataset.tab === tab)) tab = "dashboard";
    document.querySelectorAll(".tab-btn").forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => panel.classList.toggle("active", panel.id === `tab-${tab}`));
    if (updateLocation && location.hash !== `#${tab}`) history.pushState(null, "", `#${tab}`);
    $("#sidebar").classList.remove("open");
    $("#btn-toggle-sidebar").setAttribute("aria-expanded", "false");
  }

  function allocatePin(definition, used = []) {
    const board = currentBoard();
    const pins = definition.group === "actuators" ? board.pins.filter((pin) => !board.inputOnly.includes(pin)) : board.pins;
    const preferred = pins.includes(definition.pin) ? definition.pin : pins[0];
    if (!used.includes(String(preferred))) return String(preferred);
    const available = pins.find((pin) => !used.includes(String(pin)));
    return String(available ?? pins[0]);
  }

  function addComponent(definitionId, config = {}) {
    const definition = componentDefinition(definitionId);
    if (!definition) {
      notify("Komponen tidak ditemukan.", "error");
      return;
    }
    const used = state.components.map((item) => String(item.pin));
    const component = {
      uid: config.uid || `component_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      componentId: definition.id,
      label: config.label || definition.name,
      pin: String(config.pin ?? (definition.io === "i2c" || definition.io === "bme280" ? currentBoard().i2c[0] : allocatePin(definition, used))),
      pin2: String(config.pin2 ?? (definition.io === "i2c" || definition.io === "bme280" ? currentBoard().i2c[1] : definition.pin2 !== undefined && currentBoard().pins.includes(definition.pin2) ? definition.pin2 : allocatePin(definition, [...used, String(config.pin ?? allocatePin(definition, used))]))),
      interval: Number(config.interval ?? definition.interval ?? 1000),
      value: definition.group === "actuators" ? 0 : (definition.min ?? 0)
    };
    state.components.push(component);
    state.telemetry[component.uid] = [];
    state.humidity[component.uid] = 50;
    state.pressure[component.uid] = 1013.25;
    state.outputs[component.uid] = 0;
    renderAll();
  }

  function removeComponent(uid) {
    state.components = state.components.filter((item) => item.uid !== uid);
    state.rules = state.rules.filter((rule) => rule.sensor !== uid && rule.actuator !== uid);
    delete state.telemetry[uid];
    delete state.humidity[uid];
    delete state.pressure[uid];
    delete state.outputs[uid];
    renderAll();
  }

  function pinOptions(selected) {
    return currentBoard().pins.map((pin) => `<option value="${escapeHtml(pin)}" ${String(pin) === String(selected) ? "selected" : ""}>${escapeHtml(pin)}</option>`).join("");
  }

  function renderPalette() {
    const search = $("#component-search").value.trim().toLowerCase();
    const items = catalog.components.filter((item) =>
      item.group === state.activePalette && (!search || `${item.name} ${item.type} ${item.note}`.toLowerCase().includes(search))
    );
    $("#palette-grid").innerHTML = items.map((item) => `
      <button class="palette-item" type="button" data-add-component="${item.id}">
        <span class="palette-item-info"><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.type)} · ${escapeHtml(item.vcc)}</span></span>
        <span class="palette-add-badge">+ Tambah</span>
      </button>`).join("") || `<div class="empty-state">Komponen tidak ditemukan.</div>`;
  }

  function createCustomComponent({ id, name, group, io, unit = "", vcc = "3.3V", module = "SIG", note = "Komponen kustom; verifikasi datasheet dan wiring." }) {
    const supportedIo = ["analog", "digital", "digital_pullup", "output", "pwm"];
    if (!supportedIo.includes(io) || !["sensors", "actuators"].includes(group)) throw new Error("Kategori/antarmuka komponen kustom tidak didukung.");
    if ((group === "sensors" && !["analog", "digital", "digital_pullup"].includes(io)) || (group === "actuators" && !["output", "pwm"].includes(io))) {
      throw new Error("Pilih input untuk sensor atau output untuk aktuator.");
    }
    const existing = catalog.components.find((component) => component.id === id);
    if (existing && !existing.custom) throw new Error("ID komponen kustom sudah digunakan.");
    const item = {
      id,
      name: name.trim().slice(0, 60),
      group,
      type: group === "sensors" ? "Sensor Kustom" : "Aktuator Kustom",
      io,
      module,
      vcc,
      note,
      unit: String(unit).slice(0, 12),
      min: io === "digital" || io === "digital_pullup" ? 0 : 0,
      max: io === "digital" || io === "digital_pullup" ? 1 : 4095,
      interval: 1000,
      valueType: io === "pwm" ? "range" : "switch",
      custom: true
    };
    if (existing) Object.assign(existing, item);
    else catalog.components.push(item);
    return item;
  }

  function makeSparkline(values) {
    if (!values.length) return "";
    const min = Math.min(...values);
    const max = Math.max(...values);
    const points = values.map((value, index) => {
      const x = values.length === 1 ? 0 : index * 100 / (values.length - 1);
      const y = 36 - ((value - min) / (max - min || 1)) * 30;
      return `${x},${y}`;
    }).join(" ");
    return `<svg class="sparkline-svg" viewBox="0 0 100 44" preserveAspectRatio="none" aria-label="Grafik riwayat"><polyline points="${points}" fill="none" stroke="var(--accent)" stroke-width="2"/></svg>`;
  }

  function renderDashboard() {
    const actuators = state.components.filter((item) => componentDefinition(item.componentId).group === "actuators");
    const sensors = state.components.filter((item) => componentDefinition(item.componentId).group === "sensors");
    const displays = state.components.filter((item) => componentDefinition(item.componentId).group === "displays");
    $("#actuators-dashboard").innerHTML = actuators.length ? actuators.map((item) => {
      const definition = componentDefinition(item.componentId);
      const value = Number(state.outputs[item.uid] || 0);
      const control = definition.valueType === "switch"
        ? `<label class="iot-switch"><input type="checkbox" data-output="${item.uid}" ${value ? "checked" : ""} aria-label="Kontrol ${escapeHtml(item.label)}"><span class="iot-switch-slider"></span></label>`
        : `<input class="iot-range" type="range" min="0" max="${item.componentId === "servo" ? "180" : "255"}" value="${value}" data-output="${item.uid}" aria-label="Kontrol ${escapeHtml(item.label)}">`;
      return `<article class="widget-card ${value ? "active-state" : ""}"><div class="widget-top"><div><div class="widget-title">${escapeHtml(item.label)}</div><div class="widget-sub">GPIO ${escapeHtml(item.pin)} · ${escapeHtml(definition.type)}</div></div>${control}</div><div class="widget-secondary-metrics"><span>Nilai: <strong data-output-value="${item.uid}">${value}</strong></span></div></article>`;
    }).join("") : `<div class="empty-state">Belum ada aktuator. Tambahkan komponen dari panel kiri.</div>`;

    $("#sensors-dashboard").innerHTML = sensors.length ? sensors.map((item) => {
      const definition = componentDefinition(item.componentId);
      const value = state.telemetry[item.uid]?.at(-1) ?? definition.min ?? 0;
      const values = state.telemetry[item.uid] || [];
      const humidity = ["dht22", "bme280"].includes(item.componentId) ? `<div class="widget-secondary-metrics"><span>Kelembapan: <strong data-humidity-value="${item.uid}">${Number(state.humidity[item.uid] ?? 50).toFixed(1)}%</strong></span></div>` : "";
      const pressure = item.componentId === "bme280" ? `<div class="widget-secondary-metrics"><span>Tekanan: <strong data-pressure-value="${item.uid}">${Number(state.pressure[item.uid] ?? 1013.25).toFixed(1)} hPa</strong></span></div>` : "";
      return `<article class="widget-card"><div class="widget-top"><div><div class="widget-title">${escapeHtml(item.label)}</div><div class="widget-sub">GPIO ${escapeHtml(item.pin)} · setiap ${escapeHtml(item.interval)} ms</div></div><span class="badge badge-accent">LIVE</span></div><div class="widget-value-big"><span data-sensor-value="${item.uid}">${Number(value).toFixed(definition.unit === "status" ? 0 : 1)}</span><span class="widget-unit">${escapeHtml(definition.unit || "")}</span></div>${humidity}${pressure}${makeSparkline(values)}</article>`;
    }).join("") : `<div class="empty-state">Belum ada sensor. Pilih sensor pada panel kiri untuk melihat telemetri.</div>`;

    $("#displays-preview-container").innerHTML = displays.length ? displays.map((item) => `
      <article class="card"><div class="card-header"><h3>${escapeHtml(item.label)}</h3><span class="chip">I2C</span></div><div class="${item.componentId === "lcd" ? "lcd-screen" : "oled-screen"}"><div class="oled-line">${escapeHtml(projectName())}</div><div class="oled-line">${sensors.length ? `${escapeHtml(sensors[0].label)}: ${Number(state.telemetry[sensors[0].uid]?.at(-1) ?? 0).toFixed(1)}` : "Menunggu sensor..."}</div><div class="oled-line">Wi-Fi: ${currentBoard().wifi ? "ready" : "nonaktif"}</div></div></article>`).join("") : `<div class="empty-state">Tambahkan OLED atau LCD untuk melihat preview display.</div>`;
  }

  function renderHardware() {
    $("#count-components").textContent = String(state.components.length);
    $("#components-config-list").innerHTML = state.components.length ? state.components.map((item) => {
      const definition = componentDefinition(item.componentId);
      const pin2Name = definition.io === "ultrasonic" ? "Echo" : ["i2c", "bme280"].includes(definition.io) ? "SCL" : "";
      const pin2Control = pin2Name ? `<label>${pin2Name}<select class="input-select" data-component-pin2="${item.uid}">${pinOptions(item.pin2)}</select></label>` : "";
      const intervalControl = definition.group === "sensors" ? `<label>Interval (ms)<input class="input-text" type="number" min="100" step="100" value="${escapeHtml(item.interval)}" data-component-interval="${item.uid}"></label>` : "";
      const conflict = state.components.some((other) => other.uid !== item.uid && String(other.pin) === String(item.pin));
      const inputOnlyOutput = definition.group === "actuators" && currentBoard().inputOnly.some((pin) => String(pin) === String(item.pin));
      const pinWarning = conflict ? "GPIO sudah dipakai komponen lain." : inputOnlyOutput ? "GPIO ini hanya untuk input." : "";
      return `<div class="config-item"><div class="config-item-title"><input class="input-text" type="text" maxlength="60" value="${escapeHtml(item.label)}" data-component-label="${item.uid}" aria-label="Nama komponen ${escapeHtml(item.label)}"><span>${escapeHtml(definition.type)} · ${escapeHtml(definition.note)}${pinWarning ? `<br><span class="pin-warning">${pinWarning}</span>` : ""}</span></div><label>GPIO<select class="input-select" data-component-pin="${item.uid}">${pinOptions(item.pin)}</select></label>${intervalControl}${pin2Control}<button class="btn btn-xs btn-danger-ghost" type="button" data-remove-component="${item.uid}" aria-label="Hapus ${escapeHtml(item.label)}">Hapus</button></div>`;
    }).join("") : `<div class="empty-state">Belum ada komponen terpasang.</div>`;

    const sensors = state.components.filter((item) => componentDefinition(item.componentId).group === "sensors");
    const actuators = state.components.filter((item) => componentDefinition(item.componentId).group === "actuators");
    $("#rule-sensor").innerHTML = sensors.length ? sensors.map((item) => `<option value="${item.uid}">${escapeHtml(item.label)}</option>`).join("") : `<option value="">Tambahkan sensor dahulu</option>`;
    $("#rule-actuator").innerHTML = actuators.length ? actuators.map((item) => `<option value="${item.uid}">${escapeHtml(item.label)}</option>`).join("") : `<option value="">Tambahkan aktuator dahulu</option>`;
    $("#btn-add-rule").disabled = !sensors.length || !actuators.length;
    $("#rules-config-list").innerHTML = state.rules.length ? state.rules.map((rule) => {
      const sensor = state.components.find((item) => item.uid === rule.sensor);
      const actuator = state.components.find((item) => item.uid === rule.actuator);
      return `<div class="rule-item"><span>Jika <strong>${escapeHtml(sensor?.label || "Sensor")}</strong> ${escapeHtml(rule.operator)} ${escapeHtml(rule.threshold)} → <strong>${escapeHtml(actuator?.label || "Aktuator")}</strong> = ${escapeHtml(rule.action)}</span><button class="btn btn-xs btn-danger-ghost" data-remove-rule="${rule.id}" type="button">Hapus</button></div>`;
    }).join("") : `<div class="empty-state">Belum ada aturan otomatis.</div>`;
    $("#dashboard-rules-list").innerHTML = state.rules.length ? state.rules.map((rule) => `<div class="rule-item"><span>${escapeHtml(rule.sensorName)} ${escapeHtml(rule.operator)} ${escapeHtml(rule.threshold)} → ${escapeHtml(rule.actuatorName)}</span><span class="badge badge-accent">LOCAL</span></div>`).join("") : `<p class="text-muted">Aturan otomatis yang dibuat akan tampil di sini.</p>`;
  }

  function renderWiring() {
    const board = currentBoard();
    $("#pinmap-board-name").textContent = board.name;
    $("#wiring-board-notes").textContent = board.wifi
      ? "Pastikan logika GPIO 3.3V; GPIO input-only tidak dapat digunakan untuk aktuator."
      : "Board ini tidak memiliki Wi-Fi bawaan; pilih komunikasi serial/offline atau tambahkan modul jaringan.";
    $("#wiring-table-body").innerHTML = state.components.map((item) => {
      const definition = componentDefinition(item.componentId);
      const secondaryPin = ["ultrasonic", "i2c", "bme280"].includes(definition.io) ? ` / ${escapeHtml(item.pin2)}` : "";
      return `<tr><td>${escapeHtml(item.label)}</td><td>${escapeHtml(definition.type)}</td><td>${escapeHtml(definition.module)}</td><td>${["i2c", "bme280"].includes(definition.io) ? "GPIO SDA " : "GPIO "}${escapeHtml(item.pin)}${secondaryPin}</td><td>${escapeHtml(definition.vcc)}</td><td>${escapeHtml(definition.note)}</td></tr>`;
    }).join("") || `<tr><td colspan="6" class="text-muted">Tambahkan komponen untuk membuat peta wiring.</td></tr>`;
    const used = new Map(state.components.map((item) => [String(item.pin), item.label]));
    state.components.filter((item) => ["ultrasonic", "i2c", "bme280"].includes(componentDefinition(item.componentId).io)).forEach((item) => {
      used.set(String(item.pin2), `${item.label} ${["i2c", "bme280"].includes(componentDefinition(item.componentId).io) ? "SCL" : "Echo"}`);
    });
    $("#gpio-visual-map").innerHTML = board.pins.map((pin) => {
      const label = used.get(String(pin));
      const inputOnly = board.inputOnly.includes(pin);
      return `<div class="gpio-pin-box ${label ? "used" : ""} ${inputOnly ? "input-only" : ""}"><span class="gpio-pin-name">GPIO ${escapeHtml(pin)}</span><span class="gpio-pin-assign">${label ? escapeHtml(label) : inputOnly ? "Input only" : "Tersedia"}</span></div>`;
    }).join("");
  }

  function renderNetworkVisibility() {
    const mode = $("#cfg-comm-mode").value;
    const boardSupportsWifi = currentBoard().wifi;
    $("#network-config-section").classList.toggle("network-disabled", mode === "offline" || !boardSupportsWifi);
    $("#mqtt-fields").hidden = !["hybrid", "mqtt"].includes(mode);
    $("#mqtt-topic-field").hidden = !["hybrid", "mqtt"].includes(mode);
  }

  function updateProjectHeader() {
    $("#ui-device-name").textContent = projectName();
    $("#ui-board-chip").textContent = currentBoard().name;
    $("#badge-board-arch").textContent = currentBoard().arch;
    $("#ui-comm-chip").textContent = $("#cfg-comm-mode").selectedOptions[0].textContent.split("(")[0].trim();
  }

  function renderAll() {
    updateProjectHeader();
    renderPalette();
    renderHardware();
    renderWiring();
    renderDashboard();
    renderNetworkVisibility();
    const componentRoutes = state.components.map((item) => `ID ${escapeHtml(item.uid)} · GPIO ${escapeHtml(item.pin)}`).join("<br>");
    $("#api-endpoints-preview").innerHTML = `GET /api/status<br>POST /api/control?device=&amp;value=<br>${componentRoutes || "Tambahkan komponen untuk melihat endpoint kontrol."}<br><br>MQTT: ${escapeHtml($("#cfg-mqtt-topic").value || "topic")}/telemetry/&lt;ID&gt; · control/&lt;ID&gt;`;
    updateGeneratedCode();
  }

  function updateGeneratedCode() {
    const code = window.IoTGenerator.generate(snapshot(), state.activeCode);
    $("#generated-code-output").textContent = code;
    $("#code-meta-info").textContent = `${code.split("\n").length} baris · ~${Math.max(1, Math.round(new Blob([code]).size / 1024))} KB`;
    const boardWifi = currentBoard().wifi;
    const instructions = {
      arduino: "Unduh sketch lalu compile/flash melalui Arduino IDE atau PlatformIO.",
      micropython: "Unduh main.py lalu salin menggunakan Thonny/ampy pada board yang kompatibel.",
      webui_h: "Header UI disediakan sebagai file pendamping; sketch Arduino juga menyematkan UI pada board Wi-Fi.",
      standalone_html: "Dashboard perlu disajikan dari alamat perangkat yang sama agar API lokal dapat diakses.",
      platformio: "Simpan platformio.ini di folder project PlatformIO lalu install library yang tercantum."
    };
    const arduinoWifiSupported = ["esp32", "esp8266"].includes($("#cfg-board").value) && $("#cfg-comm-mode").value !== "offline";
    const networkWarning = ["arduino", "webui_h", "standalone_html"].includes(state.activeCode) && arduinoWifiSupported
      ? "API/MQTT belum memakai autentikasi; gunakan jaringan tepercaya dan jangan expose ke internet."
      : "";
    const boardNote = state.activeCode === "arduino" && $("#cfg-board").value === "pico_w"
      ? " Untuk Wi-Fi Pico W gunakan target MicroPython; generator Arduino saat ini membuat GPIO/serial saja."
      : !boardWifi && state.activeCode === "arduino" && $("#cfg-comm-mode").value !== "offline"
        ? " Board ini tidak memiliki Wi-Fi bawaan."
        : "";
    const componentNote = state.activeCode === "arduino" && state.components.some((item) => componentDefinition(item.componentId).group === "displays")
      ? " Driver OLED/LCD perlu ditambahkan sesuai modul."
      : state.activeCode === "micropython" && (state.rules.length || ["hybrid", "mqtt"].includes($("#cfg-comm-mode").value))
        ? " Aturan otomasi/MQTT belum masuk target MicroPython; gunakan Arduino C++ untuk fitur tersebut."
        : "";
    $("#codegen-info-bar").textContent = `Sumber ${window.IoTGenerator.fileName(state.activeCode, projectName())} siap diunduh. ${instructions[state.activeCode]} ${boardNote} ${componentNote} ${networkWarning}`;
  }

  function sampleSensor(item) {
    const definition = componentDefinition(item.componentId);
    const min = definition.min ?? 0;
    const max = definition.max ?? 100;
    if (item.componentId === "pir" || item.componentId === "button") return Math.random() > 0.82 ? 1 : 0;
    if (item.componentId === "dht22") return 20 + Math.random() * 20;
    return min + Math.random() * (max - min);
  }

  function evaluateRules() {
    for (const rule of state.rules) {
      const sensorValue = state.telemetry[rule.sensor]?.at(-1);
      if (sensorValue === undefined) continue;
      const threshold = Number(rule.threshold);
      const conditions = { ">": sensorValue > threshold, "<": sensorValue < threshold, ">=": sensorValue >= threshold, "==": sensorValue === threshold };
      if (conditions[rule.operator]) {
        state.outputs[rule.actuator] = Number(rule.action);
        const control = document.querySelector(`[data-output="${rule.actuator}"]`);
        if (control) {
          if (control.type === "checkbox") control.checked = Boolean(Number(rule.action));
          else control.value = String(rule.action);
        }
      }
    }
  }

  function updateSimulation() {
    if (!state.simulation) return;
    state.components.filter((item) => componentDefinition(item.componentId).group === "sensors").forEach((item) => {
      const values = state.telemetry[item.uid] || [];
      values.push(sampleSensor(item));
      if (values.length > 30) values.shift();
      state.telemetry[item.uid] = values;
      if (item.componentId === "dht22") state.humidity[item.uid] = 35 + Math.random() * 40;
      if (item.componentId === "bme280") {
        state.humidity[item.uid] = 35 + Math.random() * 40;
        state.pressure[item.uid] = 990 + Math.random() * 40;
      }
    });
    evaluateRules();
    renderDashboard();
    const seconds = Math.floor((Date.now() - state.startedAt) / 1000);
    $("#sim-uptime").textContent = new Date(seconds * 1000).toISOString().slice(11, 19);
    $("#sim-rssi").textContent = `${-45 - Math.floor(Math.random() * 35)} dBm`;
    $("#sim-heap").textContent = `${180 + Math.floor(Math.random() * 80)} KB`;
    if (Math.random() > 0.7) log(`Telemetry diperbarui (${state.components.filter((item) => componentDefinition(item.componentId).group === "sensors").length} sensor).`);
  }

  function setOutput(uid, value) {
    state.outputs[uid] = Number(value);
    const outputValue = document.querySelector(`[data-output-value="${uid}"]`);
    if (outputValue) outputValue.textContent = String(value);
    const control = document.querySelector(`[data-output="${uid}"]`);
    control?.closest(".widget-card")?.classList.toggle("active-state", Number(value) > 0);
    if (state.serialWriter) sendSerial(JSON.stringify({ device: uid, value: Number(value) })).catch((error) => notify(`Gagal mengirim serial: ${error.message}`, "error"));
  }

  async function sendSerial(message) {
    if (!state.serialWriter) {
      log(`TX (simulasi): ${message}`, "log-tx");
      return;
    }
    await state.serialWriter.write(new TextEncoder().encode(`${message}\n`));
    log(`TX: ${message}`, "log-tx");
  }

  function downloadFile(name, content, mime = "text/plain") {
    const link = document.createElement("a");
    const blob = content instanceof Blob ? content : new Blob([content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function createFlashPackage() {
    const project = snapshot();
    const safeName = project.name.replace(/[^a-zA-Z0-9_-]/g, "_") || "iot_project";
    const folder = safeName;
    const files = {
      [`${folder}/project.json`]: JSON.stringify(project, null, 2),
      [`${folder}/README.md`]: `# ${project.name} — Project IoT\n\n## Isi project\n- Firmware yang dibuat berdasarkan konfigurasi dan komponen terpilih.\n- Project JSON untuk impor kembali ke IoT Studio.\n- Script build/upload melalui USB untuk target yang dipilih.\n\n## Upload melalui USB\n1. Pasang driver USB-to-serial board dan hubungkan board dengan kabel data.\n2. Instal PlatformIO Core CLI, lalu jalankan \`sh flash.sh\` (macOS/Linux) atau \`flash.bat\` (Windows).\n3. Jika port tidak terdeteksi otomatis, berikan port sebagai argumen, misalnya \`sh flash.sh /dev/ttyUSB0\` atau \`flash.bat COM5\`.\n4. Untuk ESP32, jika upload gagal, tekan BOOT saat proses upload dimulai.\n\nUpload berjalan di komputer lokal, bukan browser. Instalasi toolchain hanya diperlukan sekali. Script build juga mengompilasi project; bila gagal, baca pesan error dari PlatformIO.\n\n## Catatan hardware & keamanan\n- Pastikan board target benar, pin tidak bentrok, dan level tegangan sesuai datasheet. Jangan sambungkan beban listrik AC tanpa isolasi/driver yang sesuai.\n- Project JSON dan firmware menyimpan kredensial Wi-Fi. Simpan file dengan aman.\n- Contoh Web API/MQTT tidak memiliki autentikasi/TLS. Jangan expose ke internet; gunakan broker dan jaringan privat tepercaya.\n- Komponen custom memakai GPIO analog/digital generik. Driver/protokol khusus perlu dikembangkan pada source firmware.\n- OTA harus diaktifkan hanya pada jaringan tepercaya. Upload awal tetap dilakukan melalui USB. STM32 BluePill mungkin memerlukan programmer ST-Link/bootloader yang cocok.\n`,
      [`${folder}/.gitignore`]: ".pio/\n.vscode/\n",
    };

    if (state.activeCode === "micropython") {
      files[`${folder}/main.py`] = window.IoTGenerator.generate(project, "micropython");
      files[`${folder}/flash.sh`] = `#!/usr/bin/env sh\nset -eu\ncd "$(dirname "$0")"\nif ! command -v mpremote >/dev/null 2>&1; then\n  echo "mpremote belum terpasang. Instal dengan: python -m pip install mpremote" >&2\n  exit 1\nfi\nmpremote connect auto fs cp main.py :main.py\nmpremote connect auto reset\n`;
      files[`${folder}/flash.bat`] = `@echo off\r\ncd /d "%~dp0"\r\nwhere mpremote >nul 2>nul\r\nif errorlevel 1 (\r\n  echo mpremote belum terpasang. Jalankan: python -m pip install mpremote\r\n  exit /b 1\r\n)\r\nmpremote connect auto fs cp main.py :main.py\r\nif errorlevel 1 exit /b 1\r\nmpremote connect auto reset\r\n`;
      files[`${folder}/README.md`] += "\n## MicroPython\nScript `sh flash.sh`/`flash.bat` memakai `mpremote` dan akan menyalin `main.py` ke board yang terdeteksi otomatis. Board harus sudah memiliki firmware MicroPython.\n";
    } else {
      files[`${folder}/platformio.ini`] = window.IoTGenerator.generate(project, "platformio");
      files[`${folder}/src/main.cpp`] = window.IoTGenerator.generate(project, "arduino");
      files[`${folder}/flash.sh`] = `#!/usr/bin/env sh\nset -eu\ncd "$(dirname "$0")"\nif command -v pio >/dev/null 2>&1; then\n  PIO=pio\nelif command -v platformio >/dev/null 2>&1; then\n  PIO=platformio\nelse\n  echo "PlatformIO Core belum terpasang. Instal: python -m pip install platformio" >&2\n  exit 1\nfi\nENV_NAME=${JSON.stringify(project.board)}\nif [ -n "\${1:-}" ]; then\n  "$PIO" run -e "$ENV_NAME" -t upload --upload-port "$1"\nelse\n  "$PIO" run -e "$ENV_NAME" -t upload\nfi\n`;
      files[`${folder}/flash.bat`] = `@echo off\r\ncd /d "%~dp0"\r\nwhere pio >nul 2>nul\r\nif errorlevel 1 (\r\n  where platformio >nul 2>nul\r\n  if errorlevel 1 (\r\n    echo PlatformIO Core belum terpasang. Instal: python -m pip install platformio\r\n    exit /b 1\r\n  )\r\n  set "PIO=platformio"\r\n) else (\r\n  set "PIO=pio"\r\n)\r\nif "%~1"=="" (\r\n  %PIO% run -e ${project.board} -t upload\r\n) else (\r\n  %PIO% run -e ${project.board} -t upload --upload-port %~1\r\n)\r\n`;
      files[`${folder}/README.md`] += "\n## Arduino / PlatformIO\nScript build dan upload dalam satu perintah menggunakan PlatformIO. Script akan mencari port serial otomatis; berikan nama port sebagai argumen jika perlu.\n";
    }

    return { fileName: `${safeName}-iot-project.zip`, blob: window.IoTArchive.create(files) };
  }

  function loadPreset(id) {
    state.components = [];
    state.rules = [];
    state.telemetry = {};
    state.humidity = {};
    state.pressure = {};
    state.outputs = {};
    const ids = catalog.presets[id] || [];
    ids.forEach((componentId) => addComponent(componentId));
    $("#cfg-project-name").value = id === "empty" ? "IoT_Project" : id === "smart_agri" ? "Smart_Agriculture" : id === "security_alarm" ? "Security_Alarm" : id === "energy_monitor" ? "Energy_Monitor" : "Smart_Home";
    $("#preset-select").value = "";
    renderAll();
    notify(ids.length ? `Preset dimuat: ${ids.length} komponen.` : "Project kosong siap dikonfigurasi.");
  }

  function loadProject(data) {
    if (!data || !Array.isArray(data.components) || !catalog.boards[data.board]) throw new Error("Format project tidak valid atau board tidak dikenal.");
    if (data.customComponents !== undefined && (!Array.isArray(data.customComponents) || data.customComponents.length > 100)) throw new Error("Daftar komponen kustom pada project tidak valid.");
    (data.customComponents || []).forEach((definition) => {
      if (!definition || typeof definition !== "object" || typeof definition.id !== "string" ||
          !/^custom_[a-z0-9_-]{1,80}$/.test(definition.id) || typeof definition.name !== "string" || !definition.name.trim() ||
          !["sensors", "actuators"].includes(definition.group) ||
          !["analog", "digital", "digital_pullup", "output", "pwm"].includes(definition.io) ||
          (definition.group === "sensors" && !["analog", "digital", "digital_pullup"].includes(definition.io)) ||
          (definition.group === "actuators" && !["output", "pwm"].includes(definition.io))) {
        throw new Error("Definisi komponen kustom pada file project tidak valid.");
      }
    });
    (data.customComponents || []).forEach((definition) => createCustomComponent({
      ...definition,
      name: definition.name.slice(0, 60),
      unit: String(definition.unit || "").slice(0, 12),
      vcc: String(definition.vcc || "3.3V").slice(0, 20)
    }));
    if (data.components.length > 100 || data.components.some((entry) => !entry || typeof entry !== "object" || !componentDefinition(entry.componentId))) throw new Error("Project berisi komponen yang tidak didukung atau melebihi 100 komponen.");
    const importedUids = data.components.map((entry) => entry.uid).filter(Boolean);
    if (importedUids.some((uid) => typeof uid !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(uid)) || new Set(importedUids).size !== importedUids.length) {
      throw new Error("ID komponen pada file project tidak valid atau duplikat.");
    }
    if (data.rules !== undefined && (!Array.isArray(data.rules) || data.rules.length > 100)) throw new Error("Daftar aturan otomatis pada file project tidak valid.");
    const ruleOperators = [">", "<", ">=", "=="];
    if (Array.isArray(data.rules) && data.rules.some((rule) =>
      !rule || !importedUids.includes(rule.sensor) || !importedUids.includes(rule.actuator) ||
      !ruleOperators.includes(rule.operator) || !Number.isFinite(Number(rule.threshold)) || !Number.isFinite(Number(rule.action))
    )) throw new Error("Aturan otomatis merujuk komponen yang tidak ada atau nilainya tidak valid.");
    $("#cfg-project-name").value = String(data.name || "IoT_Project").slice(0, 80);
    $("#cfg-board").value = data.board;
    $("#cfg-comm-mode").value = ["hybrid", "webserver", "mqtt", "offline"].includes(data.commMode) ? data.commMode : "hybrid";
    $("#cfg-wifi-ssid").value = String(data.ssid || "");
    $("#cfg-wifi-pass").value = String(data.password || "");
    $("#cfg-mqtt-broker").value = String(data.broker || "");
    $("#cfg-mqtt-port").value = String(data.mqttPort || 1883);
    $("#cfg-mqtt-topic").value = String(data.topic || "");
    $("#cfg-ota-enable").checked = Boolean(data.ota);
    state.components = [];
    state.rules = [];
    state.telemetry = {};
    state.humidity = {};
    state.pressure = {};
    state.outputs = {};
    data.components.forEach((entry) => {
      if (!componentDefinition(entry.componentId)) return;
      addComponent(entry.componentId, {
        label: String(entry.label || "").slice(0, 60),
        uid: String(entry.uid || ""),
        pin: catalog.boards[data.board].pins.includes(isNaN(Number(entry.pin)) ? entry.pin : Number(entry.pin)) ? entry.pin : undefined,
        pin2: entry.pin2,
        interval: Math.max(100, Math.min(60000, Number(entry.interval) || 1000))
      });
    });
    if (Array.isArray(data.rules)) state.rules = data.rules.map((rule) => ({
      ...rule,
      id: String(rule.id || `rule_${Date.now()}`),
      threshold: Number(rule.threshold),
      action: Number(rule.action)
    }));
    renderAll();
    notify("Project berhasil diimpor.");
  }

  async function connectSerial() {
    if (state.serialPort) {
      await disconnectSerial();
      return;
    }
    if (!("serial" in navigator)) {
      notify("Web Serial tidak didukung browser ini. Gunakan Chrome/Edge melalui localhost atau HTTPS.", "error");
      return;
    }
    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: Number($("#serial-baud").value) });
      state.serialPort = port;
      state.simulationBeforeSerial = state.simulation;
      setSimulationState(false);
      state.serialBuffer = "";
      state.serialWriter = port.writable.getWriter();
      $("#btn-serial-connect").textContent = "Disconnect";
      log(`Serial tersambung (${$("#serial-baud").value} baud).`);
      state.serialReadTask = (async () => {
        const decoder = new TextDecoder();
        while (port.readable && state.serialPort === port) {
          const reader = port.readable.getReader();
          state.serialReader = reader;
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                state.serialBuffer += decoder.decode(value, { stream: true });
                const lines = state.serialBuffer.split(/\r?\n/);
                state.serialBuffer = lines.pop() || "";
                lines.forEach(handleSerialLine);
              }
            }
          } finally {
            reader.releaseLock();
            state.serialReader = null;
          }
        }
      })().catch((error) => {
        if (state.serialPort === port) log(`Serial read error: ${error.message}`, "log-err");
      });
    } catch (error) {
      if (error.name !== "NotFoundError") notify(`Tidak dapat membuka serial: ${error.message}`, "error");
    }
  }

  async function disconnectSerial() {
    const port = state.serialPort;
    state.serialPort = null;
    if (!port) return;
    try {
      if (state.serialReader) await state.serialReader.cancel();
      await state.serialReadTask;
      state.serialWriter?.releaseLock();
      state.serialWriter = null;
      await port.close();
      if (state.simulationBeforeSerial) setSimulationState(true);
      log("Serial terputus.");
    } catch (error) {
      notify(`Gagal menutup serial dengan bersih: ${error.message}`, "error");
    } finally {
      $("#btn-serial-connect").textContent = "Connect USB Serial";
    }
  }

  function bindEvents() {
    document.querySelectorAll(".tab-btn").forEach((button) => button.addEventListener("click", (event) => {
      event.preventDefault();
      setTab(button.dataset.tab);
    }));
    $("#component-search").addEventListener("input", renderPalette);
    $("#custom-component-group").addEventListener("change", (event) => {
      const options = event.target.value === "sensors"
        ? [["analog", "Analog"], ["digital", "Digital input"], ["digital_pullup", "Digital input pull-up"]]
        : [["output", "Digital output"], ["pwm", "PWM output"]];
      $("#custom-component-io").innerHTML = options.map(([value, label]) => `<option value="${value}">${label}</option>`).join("");
    });
    $("#custom-component-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const name = $("#custom-component-name").value.trim();
      if (!name) return notify("Nama komponen wajib diisi.", "error");
      const slug = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 45) || "device";
      const id = `custom_${slug}_${Date.now().toString(36)}`;
      const group = $("#custom-component-group").value;
      try {
        createCustomComponent({
          id,
          name,
          group,
          io: $("#custom-component-io").value,
          unit: $("#custom-component-unit").value,
          vcc: $("#custom-component-vcc").value,
          module: group === "sensors" ? "OUT / AO" : "IN / PWM"
        });
        state.activePalette = group;
        document.querySelectorAll(".palette-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.palette === group));
        $("#custom-component-name").value = "";
        $("#custom-component-unit").value = "";
        $("#component-search").value = "";
        renderAll();
        notify("Komponen kustom ditambahkan ke katalog.");
      } catch (error) {
        notify(error.message, "error");
      }
    });
    document.querySelectorAll(".palette-tab").forEach((button) => button.addEventListener("click", () => {
      document.querySelectorAll(".palette-tab").forEach((tab) => tab.classList.toggle("active", tab === button));
      state.activePalette = button.dataset.palette;
      renderPalette();
    }));
    document.querySelectorAll(".code-tab").forEach((button) => button.addEventListener("click", () => {
      document.querySelectorAll(".code-tab").forEach((tab) => tab.classList.toggle("active", tab === button));
      state.activeCode = button.dataset.target;
      updateGeneratedCode();
    }));

    $("#palette-grid").addEventListener("click", (event) => {
      const button = event.target.closest("[data-add-component]");
      if (button) addComponent(button.dataset.addComponent);
    });
    $("#components-config-list").addEventListener("change", (event) => {
      const target = event.target;
      const item = state.components.find((component) => component.uid === (target.dataset.componentPin || target.dataset.componentPin2 || target.dataset.componentInterval || target.dataset.componentLabel));
      if (!item) return;
      if (target.dataset.componentPin) item.pin = target.value;
      if (target.dataset.componentPin2) item.pin2 = target.value;
      if (target.dataset.componentInterval) item.interval = Math.max(100, Math.min(60000, Number(target.value) || 1000));
      if (target.dataset.componentLabel) item.label = target.value.trim() || componentDefinition(item.componentId).name;
      renderAll();
    });
    $("#components-config-list").addEventListener("click", (event) => {
      const button = event.target.closest("[data-remove-component]");
      if (button) removeComponent(button.dataset.removeComponent);
    });
    $("#actuators-dashboard").addEventListener("input", (event) => {
      const control = event.target.closest("[data-output]");
      if (control && control.type !== "checkbox") setOutput(control.dataset.output, control.value);
    });
    $("#actuators-dashboard").addEventListener("change", (event) => {
      const control = event.target.closest("[data-output]");
      if (control && control.type === "checkbox") setOutput(control.dataset.output, control.checked ? 1 : 0);
    });
    $("#btn-add-rule").addEventListener("click", () => {
      const sensor = $("#rule-sensor").value;
      const actuator = $("#rule-actuator").value;
      if (!sensor || !actuator) return notify("Tambahkan sensor dan aktuator sebelum membuat aturan.", "error");
      state.rules.push({
        id: `rule_${Date.now()}`,
        sensor,
        actuator,
        operator: $("#rule-operator").value,
        threshold: Number($("#rule-threshold").value),
        action: Number($("#rule-action").value),
        sensorName: state.components.find((item) => item.uid === sensor).label,
        actuatorName: state.components.find((item) => item.uid === actuator).label
      });
      renderAll();
      notify("Aturan otomatis ditambahkan.");
    });
    $("#rules-config-list").addEventListener("click", (event) => {
      const button = event.target.closest("[data-remove-rule]");
      if (!button) return;
      state.rules = state.rules.filter((rule) => rule.id !== button.dataset.removeRule);
      renderAll();
    });
    $("#btn-go-rules").addEventListener("click", () => setTab("hardware"));
    $("#preset-select").addEventListener("change", (event) => event.target.value && loadPreset(event.target.value));
    ["cfg-project-name", "cfg-board", "cfg-comm-mode", "cfg-wifi-ssid", "cfg-wifi-pass", "cfg-mqtt-broker", "cfg-mqtt-port", "cfg-mqtt-topic", "cfg-ota-enable"].forEach((id) => {
      $(`#${id}`).addEventListener("input", renderAll);
      $(`#${id}`).addEventListener("change", renderAll);
    });
    $("#cfg-board").addEventListener("change", () => {
      const used = [];
      state.components.forEach((item) => {
        const definition = componentDefinition(item.componentId);
        if (definition.io === "i2c" || definition.io === "bme280") {
          [item.pin, item.pin2] = currentBoard().i2c.map(String);
        } else {
          item.pin = allocatePin(definition, used);
        }
        used.push(item.pin);
        if (definition.io !== "i2c" && definition.io !== "bme280" && !currentBoard().pins.includes(isNaN(Number(item.pin2)) ? item.pin2 : Number(item.pin2))) {
          item.pin2 = allocatePin(definition, used);
        }
      });
      renderAll();
    });
    $("#btn-auto-assign-pins").addEventListener("click", () => {
      const used = [];
      state.components.forEach((item) => {
        const definition = componentDefinition(item.componentId);
        if (definition.io === "i2c" || definition.io === "bme280") [item.pin, item.pin2] = currentBoard().i2c.map(String);
        else item.pin = allocatePin(definition, used);
        used.push(item.pin);
      });
      renderAll();
      notify("GPIO diatur ulang; periksa kembali pin dan wiring.");
    });
    $("#btn-toggle-sim").addEventListener("click", () => {
      setSimulationState(!state.simulation);
    });
    $("#btn-theme-toggle").addEventListener("click", () => {
      document.documentElement.dataset.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    });
    $("#btn-toggle-sidebar").addEventListener("click", () => {
      const open = $("#sidebar").classList.toggle("open");
      $("#btn-toggle-sidebar").setAttribute("aria-expanded", String(open));
    });
    $("#btn-quick-generate").addEventListener("click", () => {
      setTab("codegen");
      notify("Kode firmware berhasil dibuat. Unduh sumber lalu flash dengan tool board Anda.");
    });
    $("#btn-copy-code").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText($("#generated-code-output").textContent);
        notify("Kode disalin ke clipboard.");
      } catch (error) {
        notify(`Gagal menyalin kode: ${error.message}`, "error");
      }
    });
    $("#btn-download-code").addEventListener("click", () => {
      downloadFile(window.IoTGenerator.fileName(state.activeCode, projectName()), $("#generated-code-output").textContent);
    });
    $("#btn-download-project").addEventListener("click", () => {
      try {
        const bundle = createFlashPackage();
        downloadFile(bundle.fileName, bundle.blob);
        notify("Project ZIP siap. Ekstrak lalu jalankan flash.sh atau flash.bat.");
      } catch (error) {
        notify(`Gagal membuat project ZIP: ${error.message}`, "error");
      }
    });
    $("#btn-export-json").addEventListener("click", () => {
      downloadFile(`${projectName().replace(/[^a-zA-Z0-9_-]/g, "_")}.json`, JSON.stringify(snapshot(), null, 2), "application/json");
    });
    $("#input-import-json").addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        loadProject(JSON.parse(await file.text()));
      } catch (error) {
        notify(`Import gagal: ${error.message}`, "error");
      }
      event.target.value = "";
    });
    $("#btn-serial-connect").addEventListener("click", connectSerial);
    $("#btn-clear-console").addEventListener("click", () => { $("#terminal-output").replaceChildren(); });
    $("#serial-send-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const message = $("#serial-input").value.trim();
      if (!message) return;
      try {
        await sendSerial(message);
        $("#serial-input").value = "";
      } catch (error) {
        notify(`Gagal mengirim serial: ${error.message}`, "error");
      }
    });
    document.querySelectorAll(".cmd-preset").forEach((button) => button.addEventListener("click", () => {
      const command = button.dataset.cmd;
      if (command === "STATUS") log(JSON.stringify({ device: projectName(), board: currentBoard().name, components: state.components.length, online: true }), "log-tx");
      else if (command === "READ_ALL") state.components.filter((item) => componentDefinition(item.componentId).group === "sensors").forEach((item) => log(`${item.label}: ${Number(state.telemetry[item.uid]?.at(-1) ?? 0).toFixed(1)}`));
      else if (command === "WIFI_INFO") log(currentBoard().wifi ? `Wi-Fi: ${$("#cfg-wifi-ssid").value || "(SSID kosong)"} · IP simulasi 192.168.1.104` : "Board tidak memiliki Wi-Fi bawaan.", currentBoard().wifi ? "" : "log-warn");
      else log("Perintah reboot hanya simulasi; tidak ada perangkat yang di-reboot.", "log-warn");
    }));
    window.addEventListener("popstate", () => setTab(location.hash.slice(1), false));
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && $("#sidebar").classList.contains("open")) {
        $("#sidebar").classList.remove("open");
        $("#btn-toggle-sidebar").setAttribute("aria-expanded", "false");
      }
    });
  }

  function init() {
    catalog.presets.smart_home.forEach((id) => addComponent(id));
    bindEvents();
    renderAll();
    if (location.hash) setTab(location.hash.slice(1), false);
    $("#sim-ip").textContent = `192.168.1.${100 + Math.floor(Math.random() * 100)}`;
    log("IoT Studio siap. Simulator berjalan; hubungkan board melalui Web Serial untuk monitor.");
    window.setInterval(updateSimulation, 1200);
    window.addEventListener("beforeunload", () => {
      if (state.serialPort) disconnectSerial();
    });
  }

  init();
})();
