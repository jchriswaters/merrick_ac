# Heating Modes Design

Status: 2026-11-28. **Implemented in code, not yet installed or enabled.** The
firmware, Linux bridge, HMI and simulator implement the three modes and the
main-house damper with open-position feedback (§5.4), behind the **Main damper
installed** setting (`main_damper_installed`, default off). With it off, the
controller behaves exactly as described in `docs/control-logic.md`. Turn it on only
after the hardware in §8.1 and the ECMConfig changes in §8.2 are done and the
commissioning tests in §9 pass. Section 10 lists the decisions that are still open.

The goal is three heating modes instead of the one heat path the firmware has today:

1. **Zone heat.** Heat pump only, downstairs room plus the theater as a bypass
   (8 outlets), at reduced airflow.
2. **Whole-house heat.** Heat pump only, all outlets, normal airflow (> 1000 CFM).
3. **High heat.** Heat pump plus electric heat, all outlets, when it is very cold
   outside (below 10 °F).

---

## 0. Terminology: inputs and outputs

The controller sits between the thermostats and the Unico air handler, so the same
wire can be an output of one device and an input of the next. This document always
names the device:

| Term | Meaning | Example |
|------|---------|---------|
| **Controller input** | A signal the controller reads. Thermostat calls, sensor readings. | Downstairs thermostat W → controller D8 |
| **Controller output** | A relay the controller drives. | Controller D11 → Unico Y2 |
| **Unico input** | A terminal on the Unico control board's thermostat terminal block. Every controller output that goes to the Unico lands on one of these. | Unico Y2 |
| **Unico output** | A terminal the Unico board drives, toward the outdoor unit or the electric heater. | Unico S1 → electric heater stage 1 |

Signal flow:

```
Thermostats ──► [controller inputs] CONTROLLER [controller outputs] ──► [Unico inputs] UNICO SCB [Unico outputs] ──► Bosch outdoor unit
Sensors (RS485, via Linux) ──┘                                     └──► dampers                              └──► electric heater
```

---

## 1. Equipment

| Component | Model / serial | Role |
|-----------|----------------|------|
| Air handler | Unico, 5 ton, EC (ECM) blower motor. Blower size 4860 (matches the coil). | Indoor blower. Its control board decides blower speed from whichever Unico inputs are energized. |
| Air handler control board | Unico S.M.A.R.T. Control Board (SCB), manufactured 2014. | Reads thermostat-style 24 VAC inputs, sets blower airflow, passes Y1/Y2 to the outdoor unit and S1/S2/S3/E to the electric heater. |
| Indoor coil | Unico M4860CL1-E, SR# 22068-C015425 | Refrigerant coil for the 4860 blower. |
| Outdoor unit | Bosch IDS 2.0 BOVA-60HDN1-M20G (part 8733952438), SR# 399A-179-002385-8733952438 | 5 ton inverter heat pump, variable-speed compressor and variable-speed outdoor fan. |
| Electric heat | 15 kW, 3-stage electric heater on the Unico (S1, S2, S3). | Supplemental heat. Separately breakered from the compressor. |
| Controller | Arduino Uno Q (this repo) | Reads thermostats, drives relays to the Unico and the dampers. |

> **SCB revision.** This document uses SCB bulletin 30-039.008 (2025). The installed
> board is from 2014, so it predates that revision. The terminal functions used here
> (Y1, Y2, O/B, W/W2, S2, S3, E, airflow per mode) are expected to be the same, but
> confirm them against the board's own labels and in ECMConfig during commissioning
> (§9). ECMConfig needs Windows; the bulletin lists XP/7/8 and .NET 3.5 or later.

> **Bosch electric-heat output.** The Bosch can send its own 24 V electric-heat signal
> below −4 °F. On this install it is **not wired** to the Unico, so the controller is
> the only thing that turns on electric heat.

### 1.0 Site

| Item | Value |
|------|-------|
| Location | Houston, Texas |
| Conditioned area | About 4,000 sq ft (`docs/control-logic.md` uses ~4,200 sq ft for ventilation sizing) |
| Climate | Mild winters. Outdoor temperatures below 20 °F are rare and below 10 °F happen only in exceptional freezes. Heating is a small share of the year; cooling and humidity dominate. |

### 1.0.1 Electric heat stages

15 kW is about 51,200 BTU/h in total (1 kW = 3,412 BTU/h). If the three stages are
equal, each is about 5 kW, or about 17,000 BTU/h. The per-stage split is **assumed,
not confirmed**: check the heater's nameplate or wiring diagram.

| Stage | Unico input that turns it on | Power (if equal) | Heat (if equal) | Conditions (SCB bulletin) |
|-------|------------------------------|------------------|-----------------|---------------------------|
| S1 | W / W2 | ~5 kW | ~17,000 BTU/h | Waits for blower at full speed (fan proving). |
| S2 | S2 | ~5 kW | ~17,000 BTU/h | Needs S1 present. Does not start the blower. |
| S3 | S3 | ~5 kW | ~17,000 BTU/h | Passes through an NC relay that opens whenever Y1 or Y2 is present, so stage 3 is **blocked while the heat pump runs**. Does not start the blower. |
| All three | E | 15 kW | ~51,200 BTU/h | Bypasses staging. |
| Defrost elements | D (from the Bosch) | — | — | Automatic during defrost; not controlled by the controller. |

**Wiring as found (2026-11-28).** Only two signal wires run from the SCB to the
heater: S1 and S2. Inside the heater, the S2 and S3 terminals are jumpered together.
The SCB's S3 output (the one behind the lockout relay) is not connected. As found:

| SCB signal | Heater stages | Electric heat |
|------------|---------------|---------------|
| S1 | 1 | ~5 kW |
| S2 | 2 and 3 (through the jumper) | ~10 kW |
| S1 + S2 | 1, 2 and 3 | ~15 kW, **including while the heat pump runs** |

This bypasses the SCB's stage 3 lockout. **Decision: stage 3 must be locked out
while the heat pump runs** (safety rule S8, §6), enforced by the SCB's own relay
rather than by firmware. Required wiring (§8.1):

| Change | Result |
|--------|--------|
| Remove the S2–S3 jumper in the heater | S2 turns on stage 2 only (~5 kW) |
| Run a wire from the SCB's S3 **output** to the heater's S3 terminal | Stage 3 can come on only through the SCB lockout relay |
| Leave the SCB's S3 thermostat **input** unconnected | The controller never calls stage 3. Electric heat with no heat pump stays a manual job for Unico E (§10, item 4). |

After the change, the most electric heat alongside the heat pump is S1 + S2, about
10 kW (~34,000 BTU/h).

Before the change, check the heater's wiring diagram for how its E terminal reaches
the elements, so removing the jumper does not also disable stage 3 on an E call.
The heater cabinet carries line voltage: switch off its breakers before working on
the terminal strip.

> `docs/control-logic.md` and `docs/system-design.md` describe the outdoor unit as
> "Mitsubishi variable speed compressor". The installed outdoor unit is the Bosch
> above. Those docs should be corrected when this design is implemented.

### 1.1 Key limits

| Limit | Value | Source |
|-------|-------|--------|
| Unico 4860 blower minimum airflow | 400 CFM | SCB bulletin 30-039.008, Table 14 |
| Unico 4860 blower maximum airflow | 1500 CFM | SCB bulletin, Table 14 |
| Unico 4860 default High Cool airflow | 1000 CFM (CFM switch Lo) / 1250 CFM (Hi) | SCB bulletin, Table 1 |
| Unico outlet design flow | About 42 CFM per 2-inch outlet (derived from 250 CFM/ton and 6 outlets/ton) | Unico Tech Note 110, Unico catalog |
| Bosch compressor range | 25% to 110% of capacity, 1% steps | BOVA 2.0 product specification |
| Bosch nominal heating | 56,000 BTU/h | BOVA 2.0 product specification |
| Bosch minimum heating (derived) | About 14,000 BTU/h (25% of nominal; actual varies with outdoor temperature) | Derived from the two lines above |
| Bosch heating at low outdoor temps | About 36,000 to 43,000 BTU/h at 7 °F at full airflow | BOVA 2.0 product specification, Table 9 (BVA air handler data, used as a guide) |
| Bosch heating operating range | −4 °F to 86 °F outdoor | BOVA 2.0 product specification |
| Bosch high-pressure switch | Opens above 580 PSIG, resets below 435 PSIG | BOVA 2.0 installation instructions §15 |
| Bosch discharge temperature cutout (heating) | Stops above 221 °F, restarts below 167 °F | BOVA 2.0 installation instructions §15 |

---

## 2. How the equipment responds

### 2.1 Unico SCB: inputs (thermostat terminal block)

These are the terminals the controller's relays connect to. From SCB bulletin
30-039.008, Table 7.

| Unico input | Blower airflow | Passes to outdoor unit | Electric heat | Notes |
|-------------|----------------|------------------------|---------------|-------|
| G | Fan rate (default 50%) | No | No | Overridden by any Y1, Y2, W1, W2 or E call. |
| Y1 | Low Cool rate (default 75%) | Yes, Y1 | No | Rate is used for low stage in heating or cooling. |
| Y2 | High Cool rate (default 100%) | Yes, Y2 | No | |
| O/B | None | Reversing valve signal | No | Set for B (energized in heating) on this install. |
| W1 | Low Heat rate (default 75%) | **No** | **No** | Blower only. Does not heat on a heat pump system. |
| W / W2 / S1 | High Heat rate (default 100%) | No | **Stage 1 (S1)** | Heater waits for blower at full speed. |
| S2 | Does not power the blower | No | Stage 2 (S2) | Needs S1 present. |
| S3 | Does not power the blower | No | Stage 3 (S3) | Through an NC relay that opens with Y1 or Y2 present: blocked while the heat pump runs. Not connected on this install as found (§1.0.1). |
| E | Emergency rate (default 100%) | No | **All elements** | Bypasses staging. |
| C, R | — | — | — | 24 VAC common and power. |

Every airflow rate is a percentage of the High Cool airflow and can be changed
individually with Unico's ECMConfig program (USB port on the board). Moving the
CFM switch and cycling power erases custom airflow settings.

The bulletin does **not** say which airflow wins when two inputs with different
rates are energized at the same time. This design avoids depending on it (see §5).

### 2.2 Unico SCB: outputs (toward the outdoor unit and heater)

| Unico output | Driven by | Goes to |
|--------------|-----------|---------|
| Y1, Y2 | Unico Y1, Y2 inputs | Bosch outdoor unit |
| O/B | Unico O/B input | Bosch reversing valve |
| S1 | Unico W/W2 input | Electric heater stage 1 |
| S2 | Unico S2 input | Electric heater stage 2 |
| S3 | Unico S3 input, through the NC lockout relay (open whenever Y1 or Y2 is on) | Electric heater stage 3. To be wired; see §1.0.1. |
| E | Unico E input | All electric heater elements |
| Fan (proving) | Closes once the blower is at full speed | Electric heater enable. The heater will not run without it. |
| D | Defrost signal from the outdoor unit | Electric heater defrost elements (warms air during defrost) |

### 2.3 Bosch outdoor unit

- Takes "the same 24VAC control as any conventional heat pump" (installation
  instructions §15.1).
- In heating, "the compressor speed will modulate … relative to condensing pressure."
  Less indoor airflow means higher condensing pressure, so the compressor slows down.
  **The Bosch follows the airflow the Unico delivers.** The controller does not need
  to match compressor speed to airflow.
- This only works down to the 25% minimum. If the indoor airflow cannot carry away
  the heat produced at minimum speed, pressure keeps rising until the high-pressure
  switch or the discharge-temperature cutout stops the compressor.
- Below −4 °F outdoor, the Bosch "will provide 24V control to indoor unit energizing
  electric heat." That output is not wired to the Unico on this install (§1), and
  Houston does not reach −4 °F in practice.

---

## 3. Airflow and capacity check for zone heat

Zone heat uses 8 outlets: 5 downstairs and 3 in the theater.

Heat carried by the air ≈ 1.08 × CFM × temperature rise. A 40 °F rise is assumed.

| Zone airflow | Heat carried | Against the Bosch minimum (~14,000 BTU/h) |
|--------------|--------------|--------------------------------------------|
| 330 CFM (8 outlets at design flow) | ~14,000 BTU/h | At the minimum: risk of high-pressure cycling |
| 400 CFM (Unico blower floor) | ~17,000 BTU/h | About 20% margin |
| 500 CFM (8 outlets + 2–3 dump outlets) | ~21,600 BTU/h | About 50% margin |

Conclusion: zone heat works but with little margin on 8 outlets alone. **Recommended:**
set the zone airflow to 450–500 CFM and add 2–3 always-open dump outlets (hallway or
stairwell near downstairs), or accept somewhat higher outlet noise at 400–450 CFM.

The downstairs room plus the theater will usually need less than 14,000 BTU/h, so
expect normal thermostat on/off cycling in this mode rather than continuous running.

---

## 4. Heating mode definitions

| Mode | Name | When | Heat source | Airflow | Outlets |
|------|------|------|-------------|---------|---------|
| 1 | Zone heat | Downstairs (or theater) thermostat calls heat, main thermostat does not | Heat pump only | 450–500 CFM | 8 (downstairs + theater) |
| 2 | Whole-house heat | Main thermostat calls heat, outdoor ≥ 10 °F | Heat pump only | ~1250 CFM | All |
| 3 | High heat | Main thermostat calls heat, outdoor < 10 °F | Heat pump + electric heat stage 1 | ~1250 CFM | All |

**Mode 3 in Houston.** At a 10 °F threshold, mode 3 would run only during exceptional
freezes. The Bosch still delivers about 42,000 BTU/h at 17 °F outdoor (product
specification Table 9, 70 °F indoor, 1,520 CFM on Bosch's own air handler, used as a
guide), so the heat pump alone likely carries the house through most Houston cold
snaps. One electric stage (S1, ~5 kW, ~17,000 BTU/h) on top of that is expected to
be enough for mode 3; the threshold stays configurable (see §10).

The key idea: because the Bosch sets its own compressor speed from refrigerant
pressure, the Unico's **Y1 and Y2 inputs become two airflow presets**:

- **Y1 = zone airflow** (Low Cool rate reprogrammed to 450–500 CFM).
- **Y2 = whole-house airflow** (High Cool rate, unchanged).

---

## 5. Controller I/O per mode

### 5.1 Controller inputs (what the controller reads)

| Controller input | Pin | Source | Used for |
|------------------|-----|--------|----------|
| Main thermostat W | D4 | Main thermostat | Selects mode 2 or 3 |
| Downstairs thermostat W | D8 | Downstairs thermostat | Selects mode 1 |
| Theater thermostat W | D6 | Theater thermostat | Selects mode 1 (see §10) |
| Main thermostat Y1, Y2 | D2, D3 | Main thermostat | Cooling only; heat wins if both called |
| Outdoor temperature | — (RS485 sensor, read by Linux) | Outdoor temp/RH transmitter | Linux computes the mode-3 flag and pushes it as a SensorFlag |
| `veryColdOutdoor` (new SensorFlag) | — (Bridge RPC from Linux) | `bridge_daemon.py` | True when outdoor < `high_heat_outdoor_temp_f` (default 10 °F, range −10 to 40 °F). False when the outdoor reading is missing. Replaces the 40 °F `auxHeatNeeded` threshold for heating. |
| `main_damper_open` (new) | **D1** | Main-house damper auxiliary switch, through a 24 VAC input relay (§5.4) | HIGH = damper confirmed fully open. Y2 (whole-house airflow) is allowed only while this is on (rule S9). Ignored when the damper is not installed. |

Controller inputs per mode:

| Controller input | Mode 1: zone heat | Mode 2: whole-house heat | Mode 3: high heat |
|------------------|-------------------|--------------------------|-------------------|
| Main thermostat W (D4) | **Off** | **On** | **On** |
| Downstairs W (D8) or theater W (D6) | **On** (either) | Any | Any |
| `veryColdOutdoor` flag | Any (ignored) | **False** | **True** |
| `main_damper_open` (D1) | Any (damper is driven closed) | Must be **on** before Y2 starts | Must be **on** before Y2 and W2 start |

### 5.2 Controller outputs (what the controller drives)

| Controller output | Pin | Wired to | Status |
|-------------------|-----|----------|--------|
| `high_cool` | D11 | Unico Y2 | Existing |
| `low_cool` | D12 | Unico Y1 | Existing |
| `high_heat` | D13 | Unico W/W2 (electric heat stage 1) | Existing |
| `reversing_valve` | D14 (A0) | Unico O/B (B = heating) | Existing |
| `theater_damper` | D15 (A1) | Theater zone damper | Existing |
| `downstairs_damper` | D16 (A2) | Downstairs zone damper | Existing |
| `fan` | D19 (A5) | Unico G | Existing |
| `main_damper_close` | **D0** | Main-house trunk damper (Belimo LMB24-3-T) through one SPDT relay (§5.4) | Implemented. Relay energized = drive closed; relay off = drive open (fail-open). |
| `heat_stage2` | D20/SDA (proposed, optional) | Unico S2 thermostat input (electric heat stage 2, ~5 kW once the heater's S2–S3 jumper is removed) | Not implemented. New relay, only if stage 1 is not enough (see §10). |

No controller output drives Unico S3 (rule S8).

D0 and D1 are the STM32's Serial1 pins. The sketch never starts Serial1, and the
Bridge to Linux uses a different UART (lpuart1), so both are free for GPIO. Spare
MCU pins after this change: D20/SDA and SCL. D11–D19 are all in use; A0–A5 are
D14–D19 and are **not** spare.

Controller outputs per mode (heating):

| Controller output → Unico input | Mode 1: zone heat | Mode 2: whole-house heat | Mode 3: high heat |
|---------------------------------|-------------------|--------------------------|-------------------|
| D12 `low_cool` → **Unico Y1** | **On** | Off | Off |
| D11 `high_cool` → **Unico Y2** | Off | **On** | **On** |
| D14 `reversing_valve` → **Unico O/B** | **On** (B, heating) | **On** | **On** |
| D13 `high_heat` → **Unico W/W2** | **Never** | Off | **On** |
| D1 `heat_stage2` → **Unico S2** (optional) | Never | Off | Optional |
| D19 `fan` → **Unico G** | On (no effect, Y1 overrides) | On | On |
| D0 `main_damper_close` → main-house damper | **On (closed)** | Off (open) | Off (open) |
| D16 `downstairs_damper` | On (open) | On (open) | On (open) |
| D15 `theater_damper` | **On (open, forced as bypass)** | On (open) | On (open) |

### 5.2a When the main thermostat and a zone call together

| Calls | Result |
|-------|--------|
| Main W (with or without a zone W) | Mode 2 or 3. All dampers open. |
| Downstairs W and/or theater W only | Mode 1. A zone counts only while its **enabled** setting is on. |
| Main Y1/Y2 and a zone W | Cooling wins (the main thermostat's call), main damper open; the zone calling heat gets its damper closed as today. |
| Indoor humidity above the emergency threshold and a zone W | High cool (dehumidify) wins, main damper open. |
| Mode override **off** | No heating or cooling; main damper open. |

### 5.3 What the equipment then does

| Result | Mode 1 | Mode 2 | Mode 3 |
|--------|--------|--------|--------|
| Unico blower | Low Cool (Y1) rate, 450–500 CFM | High Cool (Y2) rate, ~1250 CFM | ~1250 CFM (Y2 and W2 both 100%) |
| Unico outputs to Bosch | Y1 + O/B | Y2 + O/B | Y2 + O/B |
| Unico outputs to heater | None | None | S1 (+ S2 if used) + Fan proving |
| Bosch compressor | Near minimum, ~14k–17k BTU/h | Modulates as needed | Modulates up; full output in deep cold |
| Electric heat | Off | Off | Stage 1 on (stage 2 optional) |

Mode 3 energizes Y2 and W2 together. Both default to 100% airflow, so it does not
matter which one the SCB gives priority to. No mode depends on the undocumented
precedence between inputs with different airflow rates.

### 5.4 Main-house damper: wiring and open-position feedback

**Actuator:** Belimo LMB24-3-T. 24 VAC/DC, on/off or floating control, about 95 s
end to end, no spring return. It stops by itself at the end stops (no limit switches
needed). The 0/1 switch on the actuator sets which control terminal drives which
direction.

**Drive: one controller output (D0), one SPDT relay.** The actuator needs 24 V on
one control terminal to move one way and on the other to move the other way. One
SPDT relay does both, and a single relay can never power both terminals at once:

| Relay contact | Connects to | Effect |
|---------------|-------------|--------|
| COM | 24 VAC hot (R) | |
| NC (relay off) | The actuator terminal that drives **open** | Damper opens, and stays open on controller fault, reset or power loss (rule S6) |
| NO (relay on) | The actuator terminal that drives **closed** | Damper closes |
| — | Actuator terminal 1 (common) to 24 VAC common (C) | |

Set the actuator's 0/1 switch, or swap the two control wires, so that the NC side
opens the damper. Check on installation (§9, test 7).

**Feedback: one controller input (D1).** An add-on auxiliary switch module on the
actuator (for example Belimo S2A, two SPDT switches with adjustable switching
points) reports the damper position:

| Item | Setting |
|------|---------|
| Switch used | One SPDT switch whose contact **closes when the damper is fully open** |
| Switching point | Near the open end of travel (for example 85–90° of 95°) so it means "fully open" rather than "starting to open" |
| Wiring | 24 VAC hot → aux switch → coil of a spare 24 VAC input relay → 24 VAC common. That relay's contact feeds 3.3 V to D1, the same isolation used by the thermostat inputs. |
| Reading | D1 HIGH = confirmed open. LOW = closed, moving, or wiring fault. |

The second switch in the module is not used. It could later report "fully closed"
if that ever matters.

**What the controller does with it** (implemented in `hvac_controller.ino`):

- Y2 (whole-house airflow, ~1250 CFM) runs only while D1 confirms open (rule S9).
  Until then the controller drives the damper open and runs Y1 (zone airflow),
  which is safe in any damper position. Electric heat needs Y2 (rule S1), so it
  also waits.
- Leaving mode 1 for mode 2 or 3 therefore runs on Y1 for up to ~95 s while the
  damper opens, then steps up to Y2. This is the sequencing required by rule S7.
- If the damper has been driven open for more than 180 s without D1 confirming,
  the Linux side sets `main_damper_fault`. The HMI shows a warning banner, and
  `bridge_daemon` logs an error each cycle. Whole-house calls keep running on Y1
  until the switch confirms, so the house still gets heat or cooling at reduced
  airflow.
- The HMI's forced-input buttons work on **Main Damper Open** too, for testing.

---

## 6. Mode selection and safety rules

Evaluated in this order on every control loop:

1. **Main thermostat W on** → mode 3 if `veryColdOutdoor`, otherwise mode 2. All
   dampers open. Any zone call is served by the whole-house mode.
2. **Main W off, downstairs W or theater W on** → mode 1.
3. Otherwise → not heating; existing cooling, dehumidification and idle rules apply.

Rules the firmware must enforce regardless of the above:

| # | Rule | Why |
|---|------|-----|
| S1 | `high_heat` (W/W2) and `heat_stage2` (S2) are **never** on unless `high_cool` (Y2) is on. | Electric heat at zone airflow (450–500 CFM) risks tripping the heater's high limit. |
| S2 | `main_damper_close` is on **only** while `low_cool` (Y1) is on and `high_cool` (Y2) is off. | Closing the main damper at Y2 airflow forces ~1250 CFM through 8 outlets. |
| S3 | `low_cool` and `high_cool` are never on together. | One airflow preset at a time; avoids the undocumented precedence. |
| S4 | Mode 1 never uses electric heat, even below 10 °F. | The Bosch still makes ~36k–43k BTU/h at 7 °F, far more than the zone needs. |
| S5 | Existing mode-reversal interlock (180 s) and mode-reversal-while-running guard stay. | Compressor protection (`docs/control-logic.md`, safety interlocks 2–3). |
| S6 | The main-house damper must **fail open**: relay energized = closed. | A controller fault or power loss must not leave the house trunk closed. |
| S7 | Switching between mode 1 and mode 2/3 while running changes Y1↔Y2 directly, with the dampers changing in the same loop: open the main damper *before or with* the Y1→Y2 change, close it only *after* the Y2→Y1 change. | Avoids a moment of full airflow into 8 outlets. |
| S9 | `high_cool` (Y2) is on **only** while `main_damper_open` (D1) confirms the main damper is fully open. Otherwise the controller drives the damper open and runs `low_cool` (Y1) instead. | Full airflow must never go into 8 outlets. A damper that sticks closed, or whose switch fails, falls back to zone airflow rather than to full airflow. |
| S8 | Electric heat stage 3 is **never** on while the heat pump runs (Y1 or Y2 on). Enforced in hardware by the SCB's S3 lockout relay; the controller has no output wired to S3. Electric heat alongside the heat pump is limited to S1 + S2 (~10 kW). | Limits supply-air temperature and electrical load when heat pump and electric heat run together. Needs the wiring change in §1.0.1; as found, the heater's S2–S3 jumper bypasses the lockout. |

---

## 7. Effect on cooling

Because Unico Y1 now means "zone airflow", **whole-house cooling must use Y2 only**.
This loses nothing: the Bosch modulates its own capacity (relative to evaporator
pressure in cooling), so the controller's Y1/Y2 staging no longer adds anything.

- Rule 5 in `docs/control-logic.md` (Y1 → `low_cool`) changes to Y1 → `high_cool`.
- The humidity rules (6, 8, 8b) already use `high_cool`, so they are unchanged.
- The same Y1 + main-damper-closed combination gives **downstairs-only cooling** if
  that is wanted later. The Bosch's low-pressure protection (below 43.5 PSI for
  5 minutes) is the cooling-side limit to watch at low airflow.

---

## 8. Required changes

### 8.1 Hardware

- Belimo LMB24-3-T on the main-house supply trunk damper, driven by one SPDT relay
  on **D0**, wired fail-open (§5.4).
- Auxiliary switch module on the actuator, wired through a spare 24 VAC input relay
  to **D1** (closed = fully open, §5.4).
- **Stage 3 lockout (rule S8):** remove the S2–S3 jumper in the heater and wire the
  SCB's S3 output to the heater's S3 terminal (§1.0.1). Required before any firmware
  drives S2, and recommended now, because the jumper already bypasses the lockout.
- Optional: relay for `heat_stage2` on D20/SDA to Unico S2.
- Optional: 2–3 always-open dump outlets near downstairs (§3).

### 8.2 Unico SCB (ECMConfig)

- Low Cool (Y1) airflow: 450–500 CFM (must stay ≥ 400 CFM).
- High Cool (Y2): unchanged, with the CFM switch on Hi for ~1250 CFM.
- High Heat (W2): unchanged (100%).
- Consider enabling the SCB's near-constant duct pressure setting as well.
- Record the final settings here; flipping the CFM switch and cycling power erases them.

### 8.3 Firmware (`mcu/hvac_controller/hvac_controller.ino`) — done

All of the following apply only while `cfg.mainDamperInstalled` is true; with it
false the firmware runs the legacy rules unchanged.

- Heat branch: mode selection per §6 instead of `tempRisingFast` low/high staging
  and the 40 °F `auxHeatNeeded` rule.
- `mainDamperClose` output on D0 and `mainDamperOpen` input on D1, appended to the
  `get_outputs` / `get_inputs` bitmasks (index 9) and to the input-override mask.
- `veryColdOutdoor` appended to `SensorFlags` and `set_flags` (8 arguments).
  `mainDamperInstalled` appended to `set_config` (6 arguments).
- Both zone dampers open in every heating mode (theater as a bypass in mode 1).
- Cooling: Y1 or Y2 from the main thermostat → `high_cool` (§7).
- Rules S1–S9 (S3 holds by construction; S5 is the existing interlock).
- LED matrix relay page: the dot at row 3, column 11 shows the main damper relay.

**Deploy the firmware and `bridge_daemon.py` together.** The `set_flags` and
`set_config` calls gained an argument, so an old bridge and new firmware (or the
reverse) reject each other's calls until both are updated. The bitmask readers
accept either 9 or 10 characters.

### 8.4 Linux side — done

- `linux/bridge_daemon.py`: config keys `main_damper_installed` (default false) and
  `high_heat_outdoor_temp_f` (default 10 °F, −10 to 40); `compute_sensor_flags()`
  computes `veryColdOutdoor`; status adds `main_damper_close`,
  `input_main_damper_open`, `heat_mode`, `main_damper_installed` and
  `main_damper_fault` (§5.4).
- `desktop-hmi`: new output and input tiles, the two settings, the heating mode on
  the Heat Pump card, and the damper fault banner.
- `sim/hvac_sim.py`: re-ported from the current firmware, with scenarios for the
  three modes and rules S1, S2, S4, S7 and S9.

### 8.5 Documentation — done

`docs/control-logic.md`, `docs/system-design.md`, `docs/mqtt-payload-spec.md` and
`docs/user-guide.md` describe the damper, the feedback input and the setting.

---

## 9. Commissioning tests

Run these on the real system before relying on mode 1:

1. **Check the board against the bulletin.** The board is a 2014 SCB. Connect
   ECMConfig, record the current airflow settings and the board/firmware revision it
   reports, and confirm the terminal labels (Y1, Y2, O/B, W/W2, S2, S3, E) match §2.1.
   Also confirm the heater's per-stage kW from its nameplate.
2. **Zone airflow.** Set Y1 to the chosen CFM. With only Y1 + O/B energized (use the
   HMI input override), confirm in ECMConfig that the blower runs at that airflow.
3. **Bosch at zone airflow.** With mode 1 running on a mild day (the worst case for
   minimum speed), run a full thermostat cycle. Watch for Bosch fault code P1
   (high-pressure switch) or a discharge-temperature stop. If either appears, add
   dump outlets or raise the Y1 airflow.
4. **Electric heat.** Energize Y2 + O/B + W2 and confirm the heater stage 1 comes on
   only after the blower reaches full speed (fan proving).
5. **Stage 3 lockout (rule S8).** After the wiring change, energize Y2 + O/B + W2
   + S2 and confirm 0 VAC on the heater's S3 terminal (stages 1 and 2 only). Then,
   with Y1 and Y2 off, put 24 VAC on the SCB's S3 input briefly and confirm 24 VAC
   reaches the heater's S3, which shows the lockout relay is doing the blocking.
6. **Damper sequencing.** Switch mode 1 → mode 2 → mode 1 and confirm the main damper
   opens before full airflow and closes after it drops (rule S7).
7. **Fail-open.** Remove controller power and confirm the main damper opens.
8. **Open feedback.** With the damper installed setting still off (D0 stays off,
   damper open), drive the damper closed by hand: move the relay's 24 V from the
   NC (open) wire to the NO (close) wire, or use the actuator's manual override. Watch
   **Main Damper Open** on the HMI: it must go off within a few seconds of the
   damper leaving the open end, and come back on only when the damper is fully
   open again (~95 s). Adjust the aux switch's switching point if not.
9. **Fault handling.** With the setting on, disconnect the aux switch wire and call
   main W: confirm the system runs Y1 (not Y2), no electric heat, and the HMI shows
   the main-damper warning after about 3 minutes. Reconnect and confirm it steps up
   to Y2.

---

## 10. Open decisions

1. **Does the theater thermostat alone trigger mode 1?** Proposed: yes (either
   downstairs or theater calling heat). Alternative: only downstairs triggers it, and
   the theater is just a bypass.
2. **Electric heat staging in mode 3.** Proposed: stage 1 only (existing D13 wiring,
   ~5 kW) for the first version. If stage 1 proves too little in a hard freeze, add
   S2 (D1 relay) for ~10 kW. S3 is never used with the heat pump (rule S8).
3. **Mode 3 trigger.** The requested threshold is outdoor < 10 °F, which in Houston
   means mode 3 almost never runs. Options: keep 10 °F; raise it to around 20 °F; or
   trigger on "not keeping up" (the current `tempRisingFast` flag false for some time)
   while it is below a milder threshold such as 32 °F. The threshold will be a
   config value either way.
4. **Use of Unico E (all elements, 15 kW).** Proposed: not driven by the controller;
   kept as a manual emergency path if the heat pump fails.
5. **Dump outlets.** Add 2–3 always-open outlets, or run zone heat at 400–450 CFM on
   8 outlets and accept the smaller margin?

Resolved:

- **Bosch's own electric-heat output below −4 °F.** Not wired to the Unico, so the
  controller is the only owner of electric heat.
- **Control board.** Unico SCB, 2014.
- **Electric heater.** 15 kW, 3 stages.
- **Stage 3 with the heat pump.** Locked out (rule S8), by the SCB's relay after the
  wiring change in §1.0.1.
- **Main-house damper.** Belimo LMB24-3-T driven by one SPDT relay on D0
  (fail-open), with an auxiliary switch on D1 confirming fully open (§5.4).
  Whole-house airflow waits for that confirmation (rule S9).

---

## Sources

- [Unico S.M.A.R.T. Control Board Installation Instructions, Bulletin 30-039.008](https://unicosystem.com/wp-content/uploads/2026/02/Bulletin-30-039.pdf)
- [Unico Tech Note 110: Zoning the Unico System](https://unicosystem.com/wp-content/uploads/literatures/technote_110_1999-06.pdf)
- [Unico 2026 Product Catalog](https://unicosystem.com/wp-content/uploads/2022/08/Unico-2026-Product-Catalog.pdf)
- [Bosch BOVA 2.0 Installation Instructions](https://www.sidharvey.com/documents/BOVB-60HDN1-M20G_Install.pdf)
- [Bosch BOVA 2.0 Product Specifications (BOVA36–60)](https://www.budgetheating.com/content/files/downloadables/bova36-60hdn1-m20g%20technical%20specifications.pdf)
- [ENERGY STAR record, BOVA-60HDN1-M20G](https://device.report/energystar/2533624)
