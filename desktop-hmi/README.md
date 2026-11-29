# HVAC HMI — Desktop Web App

A small web app that runs locally on your laptop and gives you a live
HMI-style dashboard of the HVAC controller.  Opens a single SSH
connection to the Uno Q, polls inputs and outputs over msgpack-RPC,
and pushes updates to your browser over WebSocket every ~1 second.

```
┌──────────────────────────────────────────────────────────────────┐
│ ⚙ HVAC Controller  [Status] Test Inputs  Settings  History  ● 12:01│
├──────────────────────────────────────────────────────────────────┤
│▌ ❄ COOLING        │ AIR GOING TO               │ EQUIPMENT        │
│▌  High stage      │ [Main house][Downstairs].. │ ● Heat pump ● Fan│
├──────────────────────────────────────────────────────────────────┤
│ INDOOR 72.4 °F 48%  │ OUTDOOR 81.0 °F 61%  │ HOUSE MAIN 18 A    │
├─────────────────┬──────────────────┬─────────────────────────────┤
│ INPUTS          │ OUTPUTS          │ DIAGNOSTICS   all normal    │
│ ● Cool 1 (Y1) ON│ ● High stage  ON │ ✔ All systems normal        │
│ ○ Heat (W)   OFF│ ● Downstairs OPEN│ ℹ Theater zone disabled     │
│ …               │ …                │                             │
└─────────────────┴──────────────────┴─────────────────────────────┘
```

## Pages

The browser app is one page with four views, chosen from the top bar (the URL
hash selects the view, so `http://<host>:8000/#settings` opens Settings directly):

| View | Purpose |
|---|---|
| **Status** (`#status`, default) | Read-only. System panel (what it is doing, heating mode, which areas get air, equipment running), sensor readings, every input and output as a lamp, and a **Diagnostics** list built in the browser from the snapshot (`collectDiagnostics()` in `static/app.js`). |
| **Test Inputs** (`#test`) | AUTO / ON / OFF per input, with the outputs shown live beside them. |
| **Settings** (`#settings`) | Grouped settings; each change is held until **Save** and confirmed when the controller's retained config echoes it back (15 s, else "Not applied"). |
| **History** (`#history`) | Temperature, humidity and current charts. |

**Auto-reload after a deploy.** Every snapshot carries `ui_version` (the
modification time and size of `index.html`, `app.js` and `style.css`).  An open
page reloads itself 5 s after that value stops changing, so copying new page
files to the controller updates the kiosk (and any other open browser) with no
service restart and no Chromium restart.  The reload waits while a setting is
being edited.  Changes to `server.py` still need `hvac-hmi` restarted, which
also makes the kiosk script restart Chromium.

The kiosk drops back to Status after 3 minutes without a touch (unless a setting
is unsaved), and the screensaver starts after 10.  On monitors 1440 px wide and up
the whole layout is zoomed so it fills the screen.

The lamp groups, short labels and the settings grouping are defined at the top of
`static/app.js` (`INPUT_GROUPS`, `OUTPUT_GROUPS`, `SETTING_GROUPS`).  Keys must
match `INPUTS`, `OUTPUTS` and `CONFIG_FIELDS` in `server.py`; settings not listed
in a group appear under "Other".

## Quick start (Windows)

```cmd
cd desktop-hmi
run.bat
```

First run: creates a Python venv, installs deps, and writes
`config.json` from the example.  Edit `config.json` with your
controller's IP / password, then re-run `run.bat`.

Subsequent runs: just starts the server — open
<http://localhost:8000> in any browser.

## Quick start (Mac / Linux)

```bash
cd desktop-hmi
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp config.json.example config.json
$EDITOR config.json
python server.py
```

## Configuration

`config.json` (gitignored — contains the controller password):

| Key | What |
|---|---|
| `controller_host` | IP or hostname of the Uno Q (DHCP may change this; check your router) |
| `controller_user` | SSH username (typically `arduino`) |
| `controller_password` | SSH password |
| `ssh_port` | Usually `22` |
| `router_socket` | Path to `arduino-router.sock` on the controller |
| `mqtt_status_topic` | MQTT topic the bridge daemon publishes to (`home/hvac/status`) |
| `poll_interval_s` | How often to poll inputs/outputs (default `1.0`) |
| `ssh_keepalive_s` | TCP keepalive on the SSH transport |

## How it works

```
Browser ── WebSocket ─→ FastAPI server (this laptop)
                                  │
                                  │ paramiko SSH (single transport)
                                  ▼
                          Uno Q (controller)
                            │       │
                            │       └── mosquitto_sub -C 1 -W 3
                            │              (latest retained status,
                            │               for sensor + power data)
                            │
                            └── direct-streamlocal channels →
                                /var/run/arduino-router.sock
                                msgpack-RPC: get_inputs / get_outputs
                                (for real-time input/output state)
```

Every poll cycle:

1. Open a new `direct-streamlocal` channel to the controller's Unix socket.
2. Send `get_inputs` and `get_outputs` msgpack-RPC requests in parallel.
3. Pull the latest retained `home/hvac/status` MQTT message via
   `mosquitto_sub -C 1`.
4. Merge into a single status snapshot.
5. Broadcast to every connected WebSocket client.

If the SSH connection drops, the next poll reconnects automatically.

## Input simulation (implemented)

Each row on the **Test Inputs** page has an **AUTO / ON / OFF** control. This lets
you simulate thermostat calls without physically triggering a thermostat,
to test the control logic:

- **AUTO** — the input reads the live hardware pin (normal operation).
- **FORCE ON / FORCE OFF** — the MCU ignores the hardware pin and uses
  the forced value instead.

When any input is forced, the Test Inputs nav button shows a count, the
Status page's Diagnostics list shows a warning with **Release all**, and the
Settings and History views show an amber strip.

**This drives real equipment.**  A forced input flows through the same
`runZoneLogic()` on the MCU as a real thermostat call — so forcing "Main
Y1" actually engages the compressor's low-cool relay.  All firmware
safety interlocks still apply (3-minute compressor lockout, heat/cool
mutual exclusion), so simulation cannot violate equipment protection.
The override state is volatile — it clears on MCU reset/power-cycle.

### How it works

- MCU RPC `set_input_override(mask, value)` — `mask` bit i = override
  input i; `value` bit i = forced state.  `(0, 0)` clears all.
- MCU RPC `get_input_override()` → 10-char string (9 on older firmware) (`-`=auto, `1`=on,
  `0`=off), polled each cycle so the UI stays in sync even if another
  client changes it.
- The browser sends `{type:"override", key, mode}` or
  `{type:"clear_overrides"}` over the WebSocket; the server reads the
  current override state, applies the one change, computes the new
  `(mask, value)`, and calls `set_input_override`.
- A REST fallback exists at `POST /api/override` with the same payload.

## Staleness indicator

Sensor readings (indoor / outdoor / house main) come from the bridge daemon's
status, which refreshes every 10–60 s (slower while the SDM120 meters are
not answering).  If that data is more than 120 s old (e.g. an MQTT hiccup or the bridge stalling), the affected readings
dim and show a **STALE** tag — so a frozen number is never mistaken for a
live-but-unchanged one.

## Troubleshooting

| Symptom | What to check |
|---|---|
| `Controller unreachable` LED red | Wrong IP in `config.json`, or controller off/rebooting |
| `Connected` but inputs/outputs show `···` | RPC calls failing — usually transient; check `arduino-router.service` on the board |
| Sensor data shows `—` | `mosquitto_sub` returning no message — make sure `hvac-bridge.service` is publishing |
| WebSocket disconnects every few seconds | Network instability between laptop and controller |
| Connection refused on port 8000 | Server crashed or didn't start — re-run `run.bat` and look at the console log |
