# IoT Studio

<p align="center">
  <img src="assets/iot-studio.svg" alt="IoT Studio icon" width="40" height="40">
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white" alt="HTML5">
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white" alt="CSS3">
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript">
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js for validation">
</p>

IoT Studio is a static browser application for designing IoT projects, mapping pins, creating automation rules, viewing telemetry simulations, and generating firmware source code. The project can be run locally from an HTTP server, and it does not require a build step.

Node.js is used only for development validation commands; the application itself does not require it to run.

## Run the application

1. Open the project folder in VS Code.
2. Run `index.html` with the Live Server extension, or run it from the terminal:

   ```sh
   python3 -m http.server 8000
   ```

3. Open `http://localhost:8000`.

Web Serial requires a Chromium-based browser with Web Serial support and a secure context (`localhost` or HTTPS). On mobile devices, the page remains usable for configuring components and downloading projects, but browser flashing is not supported.

## Device creation workflow

1. Choose a preset or start with an empty project.
2. Select the board and communication mode. Enter the SSID, password, broker, port, and base topic if required.
3. Add sensors, actuators, displays, or custom components. Configure labels, GPIO pins, and read intervals in **Pinout & Rules**.
4. Check wiring, voltage, GPIO conflicts, and board limitations before powering on the hardware.
5. Add automation rules and test the dashboard display in the simulator.
6. Choose a target in **Generate IoT Code**:
   - **Arduino C++** generates a sketch; Wi-Fi boards such as ESP32/ESP8266 can create a Web API, MQTT, and OTA support according to the configuration.
   - **MicroPython** generates basic GPIO/ADC/PWM templates for boards with MicroPython firmware.
   - **Embedded Web UI** generates a companion C++ header; ESP32/ESP8266 sketches also embed the UI when the WebServer is enabled.
   - **Standalone Dashboard** generates a control page that communicates with the device API.
   - **PlatformIO** generates build configuration files.
7. Choose **Project Ready to Build & Flash (ZIP)**. Extract the archive, connect the board with a data cable, and then run `flash.sh` (macOS/Linux) or `flash.bat` (Windows). The PlatformIO script performs the build and upload, if supported.

### Upload requirements

- **Arduino C++:** install PlatformIO Core CLI once (`python -m pip install platformio`). On Linux, configure the appropriate USB serial permissions and drivers. ESP32 boards may require holding the BOOT button and selecting the correct boot/upload mode.
- **STM32 BluePill:** the upload protocol depends on the installed bootloader; the board may require an ST-Link programmer and matching upload configuration.
- **MicroPython:** the board must already have MicroPython installed. Install `mpremote` (`python -m pip install mpremote`) before running the script; it copies `main.py` and resets the board.
- Browser flashing is not universally available: browsers do not provide toolchains for compiling all board combinations. IoT Studio exports projects and local scripts so the build and upload can be completed on a computer with the required toolchain.

Example port selection:

```sh
./flash.sh /dev/ttyUSB0
```

```bat
flash.bat COM5
```

## Features

- Boards: ESP32 DevKit, ESP8266 NodeMCU, Raspberry Pi Pico W, Arduino Uno/Nano, and STM32 BluePill.
- Presets: smart home, agriculture, alarm, and environmental monitoring.
- Built-in components: relay, LED, PWM, servo, buzzer, DHT22, BME280, DS18B20, soil moisture, MQ-2, LDR, PIR, HC-SR04, push button, I2C OLED, and I2C LCD.
- Custom components for analog, digital, pull-up, output, and PWM GPIO interfaces. Sensor or protocol drivers not available as built-in types must be added to the firmware source.
- Simulation dashboard, sparklines, display previews, pin maps/wiring, threshold-based automation, dark/light themes, serial console, and API tester.
- Save and open project configurations through JSON; ZIP packages include the source, project JSON, documentation, and upload scripts.

## Limitations and safety

- The simulator produces example data; it does not read actual sensors. Connect hardware through firmware built from the generated project.
- Firmware uses component libraries referenced in `platformio.ini`. Certain modules or module types may require additional address, calibration, library, or wiring configuration.
- I2C OLED displays use the common SSD1306 address `0x3C`; LCD displays commonly use address `0x27`. Adjust the library/address for different modules.
- The BME280 tries addresses `0x76` and then `0x77`. Soil moisture is mapped as an estimated percentage, while the MQ-2/LDR display raw ADC values and require calibration.
- Example REST API and MQTT modes do not use authentication or TLS. Use a private broker/trusted network and do not expose them directly to the internet.
- Firmware and exported JSON files store the entered SSID/password. Do not share project files containing secrets.
- Check voltage limits, strapping/input-only pins, motor/servo power supply, resistors, level shifters, and electrical isolation. Never connect AC loads directly to GPIO pins.
- Pin compatibility and library support must be verified against the board revision and the toolchain/core being used.

## Structure

```text
index.html             Application page and SEO metadata
css/styles.css         Theme and responsive layout
js/catalog.js          Boards, components, and presets
js/generator.js        Arduino, MicroPython, UI, and PlatformIO generators
js/archive.js          ZIP archive creator without external dependencies
js/app.js              Application dashboard and interactions
assets/iot-studio.svg  Application icon
```

## Development and validation

The application uses plain JavaScript without a bundling process:

```sh
node --check js/catalog.js
node --check js/generator.js
node --check js/archive.js
node --check js/app.js
```

The generator produces source code and configuration files. The final target build must be run with PlatformIO or the MicroPython tool on a computer that has the board-specific toolchain.
