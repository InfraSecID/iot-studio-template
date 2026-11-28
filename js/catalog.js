window.IOT_CATALOG = {
  boards: {
    esp32: { name: "ESP32 DevKit V1", arch: "32-bit", pins: [2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39], inputOnly: [34, 35, 36, 39], i2c: [21, 22], wifi: true },
    esp8266: { name: "ESP8266 NodeMCU v3", arch: "32-bit", pins: ["A0", 0, 2, 4, 5, 12, 13, 14, 15, 16], inputOnly: ["A0"], i2c: [4, 5], wifi: true },
    pico_w: { name: "Raspberry Pi Pico W", arch: "32-bit", pins: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 26, 27, 28], inputOnly: [], i2c: [4, 5], wifi: true },
    arduino_uno: { name: "Arduino Uno / Nano", arch: "8-bit", pins: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, "A0", "A1", "A2", "A3", "A4", "A5"], inputOnly: [], i2c: ["A4", "A5"], wifi: false },
    stm32: { name: "STM32F103C8 BluePill", arch: "32-bit", pins: ["PA0", "PA1", "PA2", "PA3", "PA4", "PA5", "PA6", "PA7", "PB0", "PB1", "PB10", "PB11", "PB12", "PB13", "PB14", "PB15", "PB6", "PB7"], inputOnly: [], i2c: ["PB7", "PB6"], wifi: false }
  },
  components: [
    { id: "relay", name: "Relay 1-Channel", group: "actuators", type: "Aktuator Digital", io: "output", module: "IN", vcc: "5V*", note: "Gunakan modul relay; beban AC berbahaya.", pin: 26, valueType: "switch" },
    { id: "led", name: "LED / Lampu", group: "actuators", type: "Aktuator Digital", io: "output", module: "Anoda (+)", vcc: "3.3V/5V", note: "Gunakan resistor pembatas arus.", pin: 2, valueType: "switch" },
    { id: "pwm", name: "PWM Dimmer", group: "actuators", type: "Aktuator PWM", io: "pwm", module: "PWM / SIG", vcc: "3.3V/5V", note: "Gunakan MOSFET/driver untuk beban.", pin: 25, valueType: "range" },
    { id: "servo", name: "Servo Motor", group: "actuators", type: "Aktuator Servo", io: "servo", module: "Signal", vcc: "5V*", note: "Sumber daya servo terpisah disarankan.", pin: 18, valueType: "range" },
    { id: "buzzer", name: "Buzzer", group: "actuators", type: "Aktuator Digital", io: "output", module: "SIG / +", vcc: "3.3V/5V", note: "Periksa tipe buzzer aktif/pasif.", pin: 19, valueType: "switch" },
    { id: "dht22", name: "DHT22 (Suhu & Kelembapan)", group: "sensors", type: "Sensor Digital", io: "dht22", module: "DATA", vcc: "3.3V/5V", note: "Memerlukan library Adafruit DHT sensor.", pin: 4, unit: "°C", min: -10, max: 50, interval: 2000 },
    { id: "bme280", name: "BME280 (Suhu, RH, Tekanan)", group: "sensors", type: "Sensor I2C", io: "bme280", module: "SDA / SCL", vcc: "3.3V", note: "Memerlukan library Adafruit BME280; alamat umum 0x76/0x77.", pin: 21, pin2: 22, unit: "°C", min: -10, max: 50, interval: 2000 },
    { id: "ds18b20", name: "DS18B20 (Suhu)", group: "sensors", type: "Sensor OneWire", io: "ds18b20", module: "DATA", vcc: "3.3V/5V", note: "Memerlukan resistor pull-up 4.7kΩ dan library OneWire/DallasTemperature.", pin: 16, unit: "°C", min: -20, max: 80, interval: 1000 },
    { id: "mq2", name: "MQ-2 (Gas/Asap, analog)", group: "sensors", type: "Sensor Analog", io: "analog", module: "AO", vcc: "5V*", note: "Nilai mentah ADC; perlu pemanasan dan kalibrasi. Pastikan tegangan aman.", pin: 34, unit: "ADC", min: 0, max: 4095, interval: 1000 },
    { id: "soil", name: "Soil Moisture (Analog)", group: "sensors", type: "Sensor Analog", io: "analog", module: "AO", vcc: "3.3V", note: "Gunakan output AO; kalibrasi nilai kering/basah.", pin: 34, unit: "%", min: 0, max: 100, interval: 1000 },
    { id: "ldr", name: "LDR / Intensitas Cahaya", group: "sensors", type: "Sensor Analog", io: "analog", module: "AO", vcc: "3.3V", note: "Output ditampilkan sebagai nilai ADC; konversi lux perlu kalibrasi.", pin: 35, unit: "ADC", min: 0, max: 1000, interval: 1000 },
    { id: "pir", name: "PIR Motion", group: "sensors", type: "Sensor Digital", io: "digital", module: "OUT", vcc: "5V*", note: "Tunggu waktu stabilisasi sensor.", pin: 27, unit: "status", min: 0, max: 1, interval: 250 },
    { id: "ultrasonic", name: "HC-SR04 (Jarak)", group: "sensors", type: "Sensor Ultrasonik", io: "ultrasonic", module: "TRIG / ECHO", vcc: "5V*", note: "Turunkan level ECHO ke 3.3V pada ESP.", pin: 5, pin2: 17, unit: "cm", min: 2, max: 400, interval: 500 },
    { id: "button", name: "Push Button", group: "sensors", type: "Input Digital", io: "digital_pullup", module: "OUT", vcc: "3.3V", note: "Input menggunakan pull-up internal.", pin: 16, unit: "status", min: 0, max: 1, interval: 100 },
    { id: "oled", name: "OLED I2C 0.96\"", group: "displays", type: "Display I2C", io: "i2c", module: "SDA / SCL", vcc: "3.3V", note: "Alamat umum 0x3C; gunakan bus I2C.", pin: 21, pin2: 22 },
    { id: "lcd", name: "LCD I2C 16x2", group: "displays", type: "Display I2C", io: "i2c", module: "SDA / SCL", vcc: "5V*", note: "Periksa level tegangan I2C.", pin: 21, pin2: 22 }
  ],
  presets: {
    smart_home: ["relay", "dht22", "pwm"],
    smart_agri: ["soil", "relay", "ldr"],
    security_alarm: ["pir", "ultrasonic", "buzzer", "servo"],
    energy_monitor: ["bme280", "oled"]
  }
};
