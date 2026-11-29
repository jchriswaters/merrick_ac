# Component List — Uno Q HVAC Controller

All quantities are for a single-controller installation covering:
- 1× Unico mini-duct AC system (heat pump)
- 3× thermostats (main, downstairs, theater)
- 2× powered zone dampers (theater, downstairs)
- 1× main-house trunk damper (Belimo LMB24-3-T) with an add-on auxiliary switch for
  open-position feedback (see `docs/heating-modes-design.md` §5.4)
- 1× dehumidifier
- 1× fresh-air vent actuator
- 2× current/power monitoring circuits
- 2× combined temp/humidity sensors (indoor + outdoor)

---

## Controller Board

| Qty | Component | Description / Notes |
|-----|-----------|---------------------|
| 1 | **Arduino Uno Q** | Main controller — QRB2210 Linux MPU + STM32U585 MCU on one board. Get the 4GB RAM / 32GB eMMC variant for comfortable Linux headroom. For permanent installation, powered via the VIN pin (accepts 7–24V DC) from the 12V DIN-rail supply (see Power Supplies section). |
| 1 | **USB-C cable (data-capable)** | For initial setup, programming, and bench development only. Must be a full data cable — charge-only cables will not connect. Standard 5V 3A supply is sufficient; Power Delivery is not required. Not used for permanent power in the enclosure. |

---

## Temperature + Humidity Sensors

Both indoor and outdoor locations use the **same model** of industrial RS485 transmitter.
Factory calibrated — no user calibration required. Address set by physical DIP switch.

| Qty | Component | Specifications | Notes |
|-----|-----------|---------------|-------|
| 2 | **RS485 Modbus RTU Temp/Humidity Transmitter** (SHT30-based, wall-mount) | SHT30 sensing element. ±0.3°C temp, ±2% RH humidity accuracy. RS485 Modbus RTU output. 5–36V DC supply. IP54 or better. Outputs: temperature (signed int16 ×100, °C), humidity (uint16 ×100, %RH). | Search: *"RS485 Modbus SHT30 temperature humidity transmitter wall mount"*. ~$15–25 each. Available from Amazon, AliExpress, DFRobot. Verify DIP switch address configuration in product listing. |
| 1 | **IP65 weatherproof enclosure** (small, ~100×68×50mm) | For outdoor sensor if the transmitter body is not already IP65-rated | Polycarbonate or ABS. Drill entry for cable gland. Mount sensor in shaded location away from direct sun and reflected heat. |

**Bus wiring:** Both sensors connect in parallel to the in-enclosure RS485 distribution
terminal block. Set indoor unit to Modbus address **0x01** and outdoor unit to **0x02**
via DIP switch before installation. The outdoor sensor terminates the bus with a 120 Ω
resistor across A+ and B-.

**Wire color convention** (confirmed against this build's modules — always re-verify
against the specific module's datasheet, OEMs occasionally swap colors):

| Wire color | Function                |
|------------|-------------------------|
| Red        | V+ (12 V DC supply)     |
| Green      | V- (DC return / ground) |
| Yellow     | A+ (RS485 data positive)|
| Blue       | B- (RS485 data negative)|

See `docs/wiring-diagram.svg` for the full wiring diagram and `docs/system-design.md` §4b–4c for bus details.

---

## Power Monitoring

RS485 Modbus RTU energy meters — share the same RS485 bus as the temp/humidity sensors,
read directly by the Linux side. No wiring back to the Arduino MCU required.

| Qty | Component | Specifications | Notes |
|-----|-----------|---------------|-------|
| 2 | **Eastron SDM120-Modbus** (with split-core CT clamp) | Measures: voltage (V), current (A), active power (W), apparent power (VA), power factor, frequency (Hz), import energy (kWh). RS485 Modbus RTU. 80–270VAC input (works for 120V US circuits). DIN-rail mount (1 module wide). ~$25–35 each. | Get the **CT clamp variant** (SDM120CT) for non-invasive installation — no wire cutting needed. Ships with default Modbus address 0x01 — reprogram to **0x03** (AC system) and **0x04** (dehumidifier) via front panel before installation. Available from Amazon, AliExpress, automation suppliers. |

**CT clamp placement:**
- SDM120 #1 (addr 0x03): CT clamp around the **live wire** feeding the AC compressor/air-handler circuit
- SDM120 #2 (addr 0x04): CT clamp around the **live wire** feeding the dehumidifier
- Clamp around **live wire only** — never around both live and neutral together

---

## RS485 Bus Interface

All sensors and power monitors are read by the Linux side (QRB2210) via a USB-RS485
adapter. The FT232RL/FT232RNL/CH340 chip in the adapter is supported by the Linux
kernel's built-in `ftdi_sio` / `ch341` drivers — no manual driver installation needed.
The device appears as `/dev/ttyUSB0` when plugged in.

**Critical:** the Uno Q's USB-C port runs in **power-sink mode** when the board is
powered via VIN (not USB-C). It does not provide VBUS to peripherals. A USB-RS485
dongle plugged directly into the Uno Q **will not enumerate**. A **powered USB hub**
between the Uno Q and the dongle is required to source VBUS. See `docs/deployment.md`
for the diagnostic that uncovered this.

| Qty | Component | Notes |
|-----|-----------|-------|
| 1 | **USB-RS485 adapter** (FTDI FT232RL/RNL or CH340-based) | Either a bare dongle or a Waveshare USB-to-RS485 isolated converter (FT232RL + SP485EEN) works. Galvanic isolation is recommended to protect the Linux side from HVAC bus noise. Appears as `/dev/ttyUSB0`. ~$8–20 depending on isolation. |
| 1 | **Powered USB hub** (USB 2.0+, with its own DC adapter or 5 V input) | Required between the Uno Q USB-C port and the USB-RS485 dongle. The hub's own power supply provides VBUS to both the upstream and downstream USB ports, working around the Uno Q's Type-C sink mode. Any small 4-port USB 2.0 hub with a wall-wart power supply works. Inside the enclosure, power the hub from a 12 V→5 V buck converter ($2–3) tied to the same 12 V rail as the rest of the system — eliminates the need for a separate AC outlet. Hold the hub in place with double-sided industrial tape if a DIN-mount enclosure is not available. ~$8–15. |
| 1 | **12 V to 5 V buck converter module** (optional but recommended) | Mounts on DIN rail with a small bracket or in the enclosure. Powers the USB hub from the same 12 V supply as everything else, avoiding the need for a second wall adapter. LM2596 modules are widely available for ~$2. Pick one rated for ≥ 1 A output (the hub plus dongle plus FTDI together draw well under 500 mA). |
| 1 | **120 Ω resistor, 1/4 W** | RS485 bus termination — wire across the A+ and B- terminals at the outdoor sensor (far end of the bus). |
| 1 | **3-row DIN-rail terminal block strip** (or 4-row if you include a separate GND row) | In-enclosure star point for the RS485 bus. One row for A+, one for B-, one for GND reference. All four field devices and the USB-RS485 adapter land on these rows in parallel. Also use a separate 2-row block for 12 V and GND for SHT30 sensor power. |

---

## Input Signal Conditioning

24VAC thermostat signals directly energize relay coils. The relay contacts connect
the Arduino 3.3V pin to MCU input pins — providing galvanic isolation from 24VAC
and safe 3.3V logic levels. No AC-DC conversion module required.

**Important:** The contact side of the input relays must use the Arduino **3.3V pin**,
not 5V. The STM32U585 input pins are 3.3V maximum — feeding 5V will damage the MCU.

| Qty | Component | Notes |
|-----|-----------|-------|
| 10 | **Slim relay module, Hongfa HF41F relay, 24 V coil** (installed) | One per thermostat/humidity input (D2–D10), plus one for the main-house damper open switch (D1). Coil (A1/A2) driven by the 24VAC thermostat signal (between call wire and C/common). **The HF41F has DC coils only**, so the module must rectify 24 VAC: check the module. Contact side: terminal 11 to Arduino 3.3V pin, terminal 14 to MCU input pin. Bought as part of a lot of 20 slim relay modules (AliExpress). Relay datasheet: Hongfa HF41F. |

---

## Output Relay Board

Drives all 10 HVAC control outputs (9 wired today, plus the planned main-house
damper). MCU pins drive optocoupler inputs at 3.3 V; the optocoupler outputs sink the
5 V relay coils; relay contacts switch 24VAC to the HVAC equipment. Wiring and channel
map: `docs/system-design.md` §3 and `docs/wiring-diagram.svg`.

| Qty | Component | Notes |
|-----|-----------|-------|
| 2 | **8-channel optocoupler isolation module** (installed; Amazon B08LYQQ7X6) | 3.3 V input side (IN1–8, GND common with the Uno Q), NPN open-collector output side that pulls each relay coil's A2 (−) to GND when the input is HIGH. Module #1: D11–D18. Module #2: ch 1 = D19 (fan), ch 2 = D0 (main-house damper, planned), ch 3–8 spare. Terminal names and the 3.3 V input variant: confirm against the module. |
| 10 | **Slim relay module, Hongfa HF41F relay, 5 VDC coil** (installed: 9 wired + 1 spare) | Coil A1 (+) → +5V, A2 (−) → optocoupler output. 5 VDC coil: 147 Ω, about 34 mA (170 mW), pick-up 3.75 V max (so it cannot run from 3.3 V directly). Contacts: 11 COM, 14 NO (12 NC on 1 Form C), 6 A 250 VAC. The spare is reserved for the main-house damper on D0 and must be the **1 Form C** (SPDT, "Z") version, because the damper uses both NC and NO. Part of the same lot of 20 as the input relays. |

---

## Power Supplies

A single 12V DIN-rail PSU is the only external DC supply needed. The Arduino's
onboard regulator provides 5V (relay coils) and 3.3V (logic + input relay contacts)
from the 12V VIN input. The 24VAC input relay coils are powered directly from the
existing HVAC thermostat wiring — no AC-DC conversion module required.

| Qty | Component | Notes |
|-----|-----------|-------|
| 1 | **12VDC DIN-rail PSU, 2A** | Powers: Uno Q VIN pin and RS485 temp/humidity sensors. The Arduino's onboard regulator derives 5V (for output relay coils) and 3.3V (for logic and input relay contacts) from this 12V input. Search: *"Mean Well HDR-30-12"* or *"Mean Well DR-30-12"* (~$15–20). **Note:** Monitor for instability if many output relays are active simultaneously — the 5V rail is shared with the Linux processor. If brownouts occur, feed the output relay +5V bus from a separate 5V supply (common GND). |

---

## WiFi Current Monitoring

A standalone WiFi-connected AC current monitor from NCD (National Control Devices).
Publishes JSON payloads to MQTT over WiFi — no wiring to the controller enclosure
needed. Powers from the same low-voltage DC supply as the rest of the system.

| Qty | Component | Specifications | Notes |
|-----|-----------|----------------|-------|
| 1 | **NCD AC Current Monitor — WiFi MQTT** | AC current measurement via split-core CT. WiFi 802.11 b/g/n 2.4 GHz. Supply: **6–32V DC**. IP65 weatherproof housing. Configurable sampling interval and MQTT topic via built-in web interface. Publishes JSON payload containing current reading (A), voltage (if measured), and timestamp. | Product: [store.ncd.io/product/ac-current-monitor-sensor-for-mqtt-over-wifi/](https://store.ncd.io/product/ac-current-monitor-sensor-for-mqtt-over-wifi/). Power from the 12V DIN-rail supply. No RS485 wiring — only power and WiFi. |

**Configuration:**
- Web interface accessible at **`http://ncd-1ec4.local/`** (mDNS hostname) on the local WiFi network
- From the web UI, set the target MQTT broker address/port and topic name
- For this installation, configure to publish to: `broker.hivemq.com:1883`, topic `jchriswaters_merrick_ac_current` (or a dedicated NCD topic)
- Adjustable publish interval — set to match the bridge_daemon polling cycle (10 s) or longer

**Integration note:** The NCD sensor publishes independently to MQTT — the bridge_daemon does not poll it. Its readings appear in the cloud MQTT stream alongside the controller's status payloads. Power the unit from the 12V rail inside the enclosure via a cable gland; the CT clamp installs non-invasively around the monitored AC wire.

---

## Local HMI Display

A standalone touchscreen panel on the same WiFi network. Communicates with the
Uno Q exclusively via MQTT — no wiring into the enclosure required. Used to view
live system state and adjust all configurable setpoints (temperature thresholds,
humidity limits, vent schedule, zone enable/disable).

| Qty | Component | Notes |
|-----|-----------|-------|
| 1 | **Elecrow CrowPanel 2.1" ESP32 Rotary Display** (EoW02CSCM3A or equivalent) | 2.1-inch round IPS display, 480×480, capacitive touch + rotary knob. ESP32-S3R8 processor (240 MHz dual-core, 8 MB PSRAM, 16 MB Flash). WiFi 802.11 b/g/n 2.4 GHz. Programmed via Arduino IDE with LVGL. Powered via USB-C 5V/1A. ~$25–35. Product wiki: elecrow.com/wiki/CrowPanel_2.1inch-HMI_ESP32_Rotary_Display |
| 1 | **USB-C 5V/1A power supply + cable** | For permanent panel mounting. A small USB wall adapter or a DIN-rail 5V USB supply keeps the HMI powered independently from the main controller enclosure. |
| 1 | **Surface-mount panel box** (optional) | For wall-mounting the round HMI near the main thermostat or in a utility area. The CrowPanel has a circular bezel suited to a standard round electrical box cutout. |

**Programming note:** The CrowPanel ESP32 sketch (not in this repository) needs:
- `PubSubClient` library for MQTT
- `ArduinoJson` for payload parsing
- `LVGL` (bundled with CrowPanel SDK) for the UI
- WiFi credentials and MQTT broker address configured at build time or via a
  first-boot provisioning screen

---

## Wiring + Mounting

| Qty | Component | Notes |
|-----|-----------|-------|
| 1 | **DIN rail enclosure / panel enclosure** | At minimum **300×250×100mm** to fit: Uno Q + shield, 20 HF41F slim relay modules (10 input, 10 output), 2× 8-channel optocoupler modules, 2× SDM120 meters, 12V PSU, Waveshare RS485 adapter, and terminal blocks. Keep mains-voltage wiring (relay contacts, SDM120 L/N terminals) physically separated from low-voltage logic wiring. |
| 1 roll | **Shielded cable, 4-conductor, 22 AWG** | RS485 sensor bus wiring. Carries both RS485 signal (A/B on a twisted pair) and 12V sensor power (VCC/GND on the remaining two conductors) in a single run. Daisy-chain from USB-RS485 adapter → indoor sensor → outdoor sensor. Shield drain wire connected to GND at the adapter end only. Search: *"4 conductor shielded cable 22 AWG"* or *"Belden 9504"*. |
| 1 roll | **Multi-conductor control wire, 22 AWG** | Thermostat signal runs (R, C, Y, W per thermostat) to input relay coils in enclosure. 4-conductor minimum per thermostat run. |
| 1 roll | **2-conductor stranded wire, 18 AWG** | 24VAC and DC power distribution inside enclosure |
| 4 | **Cable glands** (PG7 or M16) | Weatherproof cable entry into enclosure |
| 1 bag | **Ferrule crimp terminals** (0.5mm², 22 AWG) | For clean, reliable connections to screw terminal blocks |
| 1 | **DIN rail terminal block strip** | Organized connection point for all field wiring entering the enclosure |

---

## Optional but Recommended

| Qty | Component | Notes |
|-----|-----------|-------|
| 1 | **Home Assistant server** (Raspberry Pi 4 / 5, or existing NAS/PC) | Acts as MQTT broker, provides dashboards, historical logging, and automations based on the HVAC status topic. Alternatively use a standalone Mosquitto broker on any Linux machine. |
| 1 | **Mini UPS / battery backup, 12V** | HVAC controllers should survive short power interruptions without resetting. A DC UPS module that accepts 12V input and provides 12V output on battery backup protects the Uno Q and preserves the Linux filesystem cleanly. Search: *"12V DC UPS module lithium"*. |
| 1 | **Ferrite choke** (for RS485 cable entry) | Reduces EMI pickup from nearby relay switching and motor loads |

---

## Summary: Communication Buses

| Bus | Protocol | Connected to | Devices on Bus | Max cable length |
|-----|----------|--------------|----------------|-----------------|
| RS485 (via USB-RS485 adapter) | Modbus RTU | QRB2210 USB port | 2× SDM120 power monitors + 2× SHT30 temp/hum | 1200m (well within 4m run) |
| 24VAC relay contacts | Active-high (3.3V) | MCU D2–D10 | 9 thermostat/humidity inputs | Relay contact to MCU pin |
| Digital (relay) | Active-high logic | MCU D11–D19 | 9 HVAC control outputs | Relay contacts to load |

---

## Where to Buy

- **Arduino Uno Q:** [store-usa.arduino.cc](https://store-usa.arduino.cc) or authorized distributors (Mouser, Digi-Key, Arrow)
- **Eastron SDM120-Modbus:** Amazon (search "Eastron SDM120 Modbus"), AliExpress, or automation suppliers (e.g. Allied Electronics, AutomationDirect)
- **RS485 SHT30 transmitters:** Amazon, AliExpress (search "RS485 Modbus SHT30 temperature humidity transmitter"), DFRobot (product-2279)
- **Waveshare USB to RS485 adapter:** Amazon (search "Waveshare USB RS485 isolated FT232RL"), Waveshare official store
- **DIN-rail relay modules (24VAC coil):** Digi-Key, Mouser, AutomationDirect (search "Finder 34.51 24VAC" or "Phoenix Contact PLC-RSC-24AC")
- **Slim relay modules, optocoupler modules, power modules:** Amazon, AliExpress, Digi-Key
