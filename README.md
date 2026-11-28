# IoT Studio

<p align="center">
  <img src="assets/iot-studio.svg" alt="Ikon IoT Studio" width="40" height="40">
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white" alt="HTML5">
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white" alt="CSS3">
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript">
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js untuk validasi">
</p>

IoT Studio adalah aplikasi browser statis untuk merancang project IoT, memetakan pin, membuat aturan otomasi, melihat simulasi telemetri, dan menghasilkan source firmware. Project bisa dijalankan secara lokal tanpa backend atau dependency build.

Node.js hanya digunakan untuk perintah validasi pengembangan; aplikasi tidak memerlukannya untuk dijalankan.

## Jalankan aplikasi

1. Buka folder project di VS Code.
2. Jalankan `index.html` lewat extension Live Server, atau dari terminal:

   ```sh
   python3 -m http.server 8000
   ```

3. Buka `http://localhost:8000`.

Web Serial membutuhkan browser Chromium yang mendukung Web Serial dan secure context (`localhost` atau HTTPS). Di HP, halaman tetap dapat dipakai untuk mengatur komponen dan mengunduh project; akses USB serial bergantung dukungan browser dan perangkat.

## Alur membuat perangkat

1. Pilih preset atau mulai dari project kosong.
2. Pilih board dan mode komunikasi. Isi SSID, password, broker, port, dan base topic bila diperlukan.
3. Tambahkan sensor, aktuator, display, atau komponen kustom. Atur label, GPIO, dan interval baca di **Pinout & Rules**.
4. Periksa wiring, tegangan, konflik GPIO, dan batasan board sebelum menyalakan hardware.
5. Tambahkan aturan otomasi dan uji tampilan di dashboard simulator.
6. Pilih target di **Generate Code IoT**:
   - **Arduino C++** menghasilkan sketch; board Wi-Fi ESP32/ESP8266 dapat membuat Web API, MQTT dan OTA sesuai konfigurasi.
   - **MicroPython** menghasilkan template GPIO/ADC/PWM dasar untuk board dengan firmware MicroPython.
   - **Embedded Web UI** menghasilkan header C++ pendamping; sketch ESP32/ESP8266 juga menyematkan UI ketika WebServer aktif.
   - **Standalone Dashboard** menghasilkan halaman kontrol yang berbicara ke API perangkat.
   - **PlatformIO** menghasilkan konfigurasi build.
7. Pilih **Project siap Build & Flash (ZIP)**. Ekstrak file, sambungkan board dengan kabel data, lalu jalankan `flash.sh` (macOS/Linux) atau `flash.bat` (Windows). Script PlatformIO menjalankan build dan upload dalam satu perintah; port serial dapat diberikan sebagai argumen.

### Persyaratan upload

- **Arduino C++:** instal PlatformIO Core CLI satu kali (`python -m pip install platformio`). Untuk Linux, pasang izin/driver USB serial sesuai distribusi. ESP32 mungkin perlu menekan tombol BOOT saat upload.
- **STM32 BluePill:** protokol upload bergantung pada bootloader yang terpasang; board mungkin memerlukan programmer ST-Link dan konfigurasi upload yang sesuai.
- **MicroPython:** board harus sudah dipasangi MicroPython. Instal `mpremote` (`python -m pip install mpremote`) sebelum menjalankan script; script menyalin `main.py` dan melakukan reset.
- Flash lewat browser tidak tersedia secara universal: browser tidak menyediakan toolchain untuk compile seluruh kombinasi board. IoT Studio mengekspor project dan script lokal agar proses build/upload dapat dijalankan langsung pada komputer yang terhubung ke perangkat. Web Serial di tab Console hanya untuk monitor dan mengirim teks, bukan programmer firmware.

Contoh memilih port:

```sh
./flash.sh /dev/ttyUSB0
```

```bat
flash.bat COM5
```

## Fitur

- Board: ESP32 DevKit, ESP8266 NodeMCU, Raspberry Pi Pico W, Arduino Uno/Nano, dan STM32 BluePill.
- Preset smart home, pertanian, alarm, dan environment monitor.
- Komponen bawaan: relay, LED, PWM, servo, buzzer, DHT22, BME280, DS18B20, soil moisture, MQ-2, LDR, PIR, HC-SR04, push button, OLED I2C, dan LCD I2C.
- Komponen kustom untuk antarmuka GPIO analog, digital, pull-up, output, dan PWM. Driver sensor/protokol yang tidak tersedia sebagai tipe bawaan harus ditambahkan ke source firmware.
- Dashboard simulasi, sparkline, preview display, pin map/wiring, otomasi berbasis ambang, tema gelap/terang, console serial, dan tester API.
- Simpan/buka konfigurasi project melalui JSON; paket ZIP mencakup source, project JSON, dokumentasi, dan script upload.

## Batasan dan keselamatan

- Simulator menghasilkan data contoh, bukan membaca sensor sungguhan. Hubungkan hardware melalui firmware hasil build.
- Firmware memakai library komponen yang disebutkan pada file `platformio.ini`. Driver/jenis modul tertentu mungkin memerlukan konfigurasi alamat, kalibrasi, library, atau wiring tambahan.
- I2C OLED menggunakan SSD1306 alamat umum `0x3C`; LCD memakai alamat umum `0x27`. Sesuaikan library/alamat untuk modul berbeda.
- BME280 mencoba alamat `0x76` lalu `0x77`. Soil moisture dipetakan sebagai perkiraan persen, sedangkan MQ-2/LDR menunjukkan ADC mentah dan memerlukan kalibrasi.
- Mode REST API dan MQTT contoh belum memakai autentikasi atau TLS. Gunakan broker privat/jaringan tepercaya dan jangan expose langsung ke internet.
- File firmware dan JSON ekspor menyimpan SSID/password yang diisikan. Jangan bagikan file project berisi rahasia.
- Periksa batas tegangan, pin strapping/input-only, sumber daya motor/servo, resistor, level shifter, dan isolasi listrik. Jangan hubungkan beban listrik AC langsung ke GPIO.
- Kesesuaian pin dan library tetap perlu diverifikasi terhadap revisi board serta core/toolchain yang dipakai.

## Struktur

```text
index.html             Halaman aplikasi dan metadata SEO
css/styles.css         Tema dan layout responsif
js/catalog.js          Board, komponen, dan preset
js/generator.js        Generator Arduino, MicroPython, UI, dan PlatformIO
js/archive.js          Pembuat arsip ZIP tanpa dependency eksternal
js/app.js              Dashboard dan interaksi aplikasi
assets/iot-studio.svg  Ikon aplikasi
```

## Pengembangan dan validasi

Script aplikasi memakai JavaScript biasa tanpa proses bundling:

```sh
node --check js/catalog.js
node --check js/generator.js
node --check js/archive.js
node --check js/app.js
```

Generator mengeluarkan source dan file konfigurasi; build target akhir harus dijalankan dengan PlatformIO atau tool MicroPython pada komputer yang memiliki toolchain board tersebut.
