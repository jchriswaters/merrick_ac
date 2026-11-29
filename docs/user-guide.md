# User Guide

How to use the HVAC controller day to day, and how to find your way around this
repository. For wiring, flashing and service setup, see `docs/deployment.md`.

- **Part 1** is for anyone in the house: opening the app, reading the screen,
  changing settings, and what to do when something looks wrong.
- **Part 2** is for whoever maintains the system: where things live in the repo, and
  how to keep GitHub, your computer and the controller in step.

---

# Part 1 — Using the system

## 1. Opening the app

| | |
|---|---|
| **Address** | **`http://192.168.1.197:8000`** |
| Works from | Any phone, tablet or laptop on the home Wi-Fi |
| Login | None |
| Updates | Live, about once a second while the page is open |

Type the address into any browser. On a phone, use "Add to Home Screen" so it opens
like an app.

The same page also runs full-screen on the monitor connected to the controller.
After 10 minutes without a touch, that screen shows a clock (the screensaver); tap
anywhere to bring the Status page back. If someone leaves the monitor on another page,
it goes back to **Status** by itself after 3 minutes without a touch (unless a setting
change is waiting to be saved).

The app only works on the home network. It cannot be reached from outside the house.

## 2. The pages

The bar at the top has four buttons:

| Page | What it is for |
|------|----------------|
| **Status** | The page the app opens on. Read-only: what the system is doing, every input and output, and anything that needs attention. Nothing on it changes the system. |
| **Test Inputs** | Forcing inputs on or off to test the system. A number on the button counts the inputs that are forced right now. |
| **Settings** | Changing how the controller behaves. |
| **History** | Charts of temperature, humidity and current. |

The right end of the bar has the connection light and the time of the last update:

| Light | Text next to it | Meaning |
|-------|-----------------|---------|
| Green | Connected | Everything is talking: the app reaches the controller and the controller's control chip is healthy. |
| Amber | MCU unresponsive | The app reaches the controller, but the control chip has stopped answering. Readings may be out of date and the system may not be acting on thermostat calls. |
| Red, flashing | Controller unreachable | The app cannot reach the controller at all. |
| Red, flashing | HMI server disconnected | Your browser has lost the app itself. It reconnects on its own. |

## 3. The Status page

### 3.1 System panel

The large panel at the top answers "what is it doing, and where is the air going?"

**System** shows one word in large letters, coloured to match, with details underneath:

| Word | Colour | Meaning |
|------|--------|---------|
| COOLING / HIGH COOLING | Blue | Air conditioning on the low or high stage. Details add "dehumidifier on" or "fresh-air vent open" when those are running too. |
| HEATING | Orange | Heat pump heating. Details say the stage, or with **Main damper installed** on, the heating mode: zone heat, whole-house heat, or high heat (heat pump + electric). "Waiting for main damper" means it is running at reduced airflow until the main-house damper reports fully open. |
| DEHUMIDIFYING | Purple | Standalone dehumidifier running; the AC is off. |
| VENTILATING | Teal | Fresh-air vent open with the fan running; no heating or cooling. |
| FAN ONLY | Grey | Fan circulating air. "Mode override is Off" underneath means heating and cooling are switched off in Settings. |
| IDLE | Grey | Nothing running. |
| NO DATA | Red | The app cannot get the controller's state. See the Diagnostics list. |

**Air going to** lights up each area that is getting air: **Main house**, **Downstairs**,
**Theater**. The line under it sums it up, for example "Whole house", "Downstairs +
Theater only" (zone heat with the main-house damper closed) or "No airflow".

**Equipment** has a lamp for each major piece of equipment that is running: heat
pump, electric heat, fan, fresh-air vent, dehumidifier.

### 3.2 Readings

| Reading | What it shows |
|---------|---------------|
| **Indoor** | Indoor temperature (°F) and humidity (%RH). |
| **Outdoor** | Outdoor temperature (°F) and humidity (%RH). |
| **House main** | Current (A) for the whole house, from the current monitor on the main panel, and an estimated power (kW) calculated as current × 230 V. |

A **STALE** tag means that reading has not updated recently. The faded number is the
last good value.

### 3.3 Inputs

One lamp per signal the controller reads, grouped by where it comes from. A green
lamp means that signal is on. A **FORCED** tag means it is being forced from the Test
Inputs page. Faded lamps marked **ZONE OFF** belong to a zone that is disabled in
Settings; **NOT USED** means the main-house damper is not installed.

| Group | Lamp | What turns it on |
|-------|------|------------------|
| Main thermostat | Cool 1 (Y1) / Cool 2 (Y2) | Main thermostat calling for cooling, stage 1 / stage 2 |
| | Heat (W) | Main thermostat calling for heat |
| Downstairs thermostat | Cool (Y) / Heat (W) | Downstairs thermostat calling for cooling / heat |
| Theater thermostat | Cool (Y) / Heat (W) | Theater thermostat calling for cooling / heat |
| Humidity controller | Humidistat | The humidity controller says the house is too humid |
| | Vent timer | The humidity controller's timer is asking for fresh air |
| Main-house damper | Open switch | The damper's switch says it is fully open (shows OPEN / NOT OPEN). It reads NOT OPEN for about a minute and a half each time the damper closes or reopens. |

### 3.4 Outputs

One lamp per thing the controller switches. Green means on, or for dampers and the
vent, **OPEN**.

| Group | Lamp | What it controls |
|-------|------|------------------|
| Heat pump | Low stage (Y1) / High stage (Y2) | Compressor stage, used for both cooling and heating |
| | Heat mode (B) | Reversing valve: on = heating, off = cooling |
| | Electric heat | Electric backup heater |
| Air | Fan (G) | Air handler fan on its own (it also runs whenever the heat pump does) |
| | Main-house damper | OPEN or CLOSED. Closed only during zone heat; loss of power always opens it. |
| | Downstairs damper / Theater damper | OPEN or CLOSED |
| Fresh air & humidity | Fresh-air vent | OPEN or CLOSED |
| | Dehumidifier | Standalone dehumidifier |

### 3.5 Diagnostics

A list of anything worth knowing about, worst first. The tag next to the title says
**all normal** (green) or how many items need attention (amber, or red for a fault).
When there are no faults or warnings, the first line is a green **All systems
normal**.

| Colour | Meaning | Examples |
|--------|---------|----------|
| Red ✖ | Fault: the system cannot be monitored or controlled properly | Controller unreachable; control chip not responding; lost connection to the app |
| Amber ⚠ | Warning: something needs attention | Inputs forced (with **Release all** and **Test Inputs** buttons); main-house damper has not confirmed open; sensor readings stale or missing; a thermostat calling for over 5 minutes without the heat pump starting; controller firmware out of date |
| Blue ℹ | Information: expected, but good to know | A thermostat calling while the heat pump waits out its 3-minute restart lockout; main-house damper opening; Mode override is Off; indoor humidity above the high limit; a zone disabled; house current sensor not reporting |

## 4. Changing settings

Tap **Settings** at the top. Settings are grouped (Operation, Heating, Fresh-air vent,
Humidity, Controller watchdog) and stored on the controller.

- **Numbers:** tap the value. A keypad opens showing the allowed range. **OK** stays
  greyed out until the value is in range. Use **±** for a negative value (only
  allowed where the range goes below zero).
- **On/off settings and choices:** tap **OFF** / **ON**, or the choice you want.
- A changed setting is marked with a dot and **Changed**. Nothing is sent until you
  press **Save**; **Undo** puts it back. After **Save** it shows **Saving…** until the
  controller confirms. **Not applied** in red means the controller did not accept it:
  try again, or **Undo**.
- A setting that does not apply right now is faded with a note saying why (for
  example, **Heat pump min outdoor temp** while **Main damper installed** is on).

| Setting | Default | What it does |
|---------|---------|--------------|
| Mode override | Auto | **Off (fan only)** stops all heating and cooling. Set back to **Auto** for normal operation. |
| Downstairs zone enabled | On | Off = downstairs damper always open and downstairs thermostat ignored. |
| Theater zone enabled | Off | Off = theater damper always open and theater thermostat ignored. |
| Main damper installed | Off | **On** switches to the three heating modes: a downstairs or theater heat call (with the main thermostat not calling) heats just those rooms with the main-house damper closed; a main thermostat heat call heats the whole house; cooling always uses full airflow. **Leave off** until the main-house damper, its open switch and the air handler's airflow change are installed and tested (`docs/heating-modes-design.md` §8–9). |
| High-heat outdoor temp | 10 °F | Only with **Main damper installed** on: below this outdoor temperature, whole-house heat adds the electric heater. Zone heat never uses it. |
| Heat pump min outdoor temp | 40 °F | Only with **Main damper installed** off: below this outdoor temperature, the electric backup heater runs along with the heat pump during a heat call. |
| Fresh-air vent minutes per hour | 10 min | How many minutes of each hour the fresh-air vent opens on its timer. |
| Free-cooling max outdoor temp | 60 °F | Below this outdoor temperature, the fresh-air vent opens to cool the house with outside air. |
| Outdoor humidity vent limit | 80 % | At or above this outdoor humidity, the fresh-air vent stays closed no matter what. |
| Indoor humidity (low / soft) | 55 % | Below this indoor humidity, the dehumidifier alone handles a humidistat call. |
| Indoor humidity (high / emergency) | 65 % | At or above this indoor humidity, the AC runs on high to dry the house, whatever the thermostats say. |
| Dehumidifier max runtime | 20 min | If the dehumidifier runs this long without clearing the humidity call, the AC takes over on high. |
| MCU hang threshold | 60 s | Maintenance setting: how long the control chip can go silent before it is flagged unhealthy (amber light). |
| MCU auto-recover | Off | Maintenance setting: automatically restart the control chip when it hangs. |

The defaults are what a freshly installed controller starts with; the values on your
screen are the ones in use.

## 5. History

Tap **History** at the top to see charts of temperature, humidity and current. Use
**Day**, **Week** or **Month** to change the time span. Readings are recorded every
20 seconds and kept for 32 days.

## 6. Common tasks

| I want to… | Do this |
|------------|---------|
| Turn heating and cooling off for a while | Settings → **Mode override** → **Off (fan only)** → **Save**. The fan keeps circulating air. Set it back to **Auto** afterwards. |
| Stop a room's thermostat from affecting the system | Turn that zone's **enabled** setting off and **Save**. Its damper stays open. |
| Let in more fresh air | Raise **Fresh-air vent minutes per hour**. The vent still stays shut when it is very humid outside. |
| Check whether the system is responding to a thermostat | On **Status**, watch that thermostat's lamp under Inputs, then the System panel and Outputs. |

## 7. Testing with forced inputs

Tap **Test Inputs** at the top. Each input has a row with its live lamp and
**AUTO / ON / OFF** buttons. Forcing an input makes the controller act as if that
thermostat or switch were calling (or not), without touching it. **It runs the real
equipment.** The right side shows the outputs live, with a one-line summary of what
the system is doing, so you can see the result without leaving the page.

- **AUTO** (grey) = the real signal. **ON** (green) or **OFF** (amber) = forced.
- While anything is forced: the **Test Inputs** button shows how many, the Status
  page lists them under Diagnostics, and the Settings and History pages show an amber
  strip across the top.
- **Release all to AUTO** (on this page, the strip, or in Diagnostics) undoes every
  force at once.
- Forces are held by the control chip, so they are cleared automatically if it
  restarts (for example after a power cut).
- All the equipment protections still apply while inputs are forced: for example the
  3-minute wait before the heat pump restarts.

**Always release inputs to AUTO when you finish testing.** A forced input keeps
overriding the real thermostat.

## 8. When something looks wrong

Start with the **Diagnostics** list on the Status page; it names most problems.

| What you see | What to try |
|--------------|-------------|
| Page will not load | Make sure your device is on the home Wi-Fi. If it still fails, the controller may be off or restarting; wait two minutes and reload. |
| Red light, "Controller unreachable" | The app cannot reach the controller. Check the controller has power. A power cycle of the controller is safe; it restarts everything on its own. |
| Amber light / "Controller chip not responding" | The control chip has stopped answering. Power-cycling the controller usually fixes it. If it keeps happening, see `docs/deployment.md`. |
| STALE on Indoor or Outdoor, or "Sensor readings are stale" | A temperature/humidity sensor or the bridge service is not answering. The system keeps running on its last readings. Report it for maintenance. |
| STALE on House main | The current monitor (a separate Wi-Fi device) is not reporting. This does not affect heating or cooling. |
| "Test mode: inputs forced" | Someone left an input forced. Tap **Release all**. |
| "Thermostat calling, heat pump not running yet" | Normal for up to 3 minutes (restart lockout). If it turns amber (over 5 minutes), check **Mode override** and the zone settings, then report it. |
| System will not heat or cool | Check **Mode override** is **Auto**, then check the thermostat's lamp lights up under Inputs. |
| Monitor next to the controller is blank | Tap it (screensaver). If it stays blank, see `docs/deployment.md` §6.5. |
| "Main-house damper has not confirmed open" | The damper was told to open over 3 minutes ago but its switch has not reported open. Heating and cooling keep running at reduced airflow. Check the damper actuator, its 24 V supply and the switch wiring. |

---

# Part 2 — Working with the repository

## 9. Where things are

| Path | What it is |
|------|------------|
| `README.md` | Overview and index of the docs. |
| `docs/user-guide.md` | This guide. |
| `docs/system-design.md` | Architecture, pin map, sensors, wiring. Read first when changing hardware. |
| `docs/control-logic.md` | The rules the controller follows (heating, cooling, humidity, dampers, vent). |
| `docs/deployment.md` | Flashing the control chip, installing services, the kiosk display, troubleshooting. |
| `docs/mqtt-payload-spec.md` | The data the controller publishes. |
| `docs/PROJECT-STATUS.md` | What is done, what is in progress, and quick-reference addresses. |
| `docs/heating-modes-design.md` | Three heating modes and the main-house damper (in the code, off until **Main damper installed** is turned on). |
| `docs/network-and-remote-access.md` | Proposed dedicated Wi-Fi and remote access (not implemented yet). |
| `mcu/hvac_controller/` | Firmware for the control chip (the real-time control logic). |
| `linux/` | Programs on the controller's Linux side: sensor polling, MQTT, kiosk display. |
| `desktop-hmi/` | The web app in Part 1 (`server.py` plus the page in `static/`). |
| `sim/` | Simulator for testing control logic on a computer. |
| `tools/` | Flashing and diagnostic scripts. |
| `hmi/crowpanel_hvac/` | Firmware for an optional touch panel (not deployed). |

## 10. Three copies of the code

| Copy | Where | How it is updated |
|------|-------|-------------------|
| GitHub | `github.com/jchriswaters/merrick_ac` | `git push` from your computer |
| Your computer | `C:\Users\jchri\merrick_ac` | `git pull` / your edits |
| The controller | `/home/arduino/hvac-controller` on `192.168.1.197` | Files are **copied** there; it is not a git clone |

Because the controller is not a git clone, `git` cannot tell you whether it is up to
date. After changing anything that runs on the controller, copy the changed files
over and restart the service that uses them:

| Changed files | Copy to | Then restart |
|---------------|---------|--------------|
| `desktop-hmi/server.py` | `~/hvac-controller/desktop-hmi/` | `sudo systemctl restart hvac-hmi` |
| `desktop-hmi/static/*` | `~/hvac-controller/desktop-hmi/static/` | Nothing: open pages, including the kiosk, reload themselves within about 10 seconds |
| `linux/bridge_daemon.py` | `~/hvac-controller/linux/` | `sudo systemctl restart hvac-bridge` |
| `mcu/hvac_controller/hvac_controller.ino` | Compile and flash; see `docs/deployment.md` §2 (use `tools/flash_sketch.py`) | — (if the firmware's RPC arguments changed, update `linux/bridge_daemon.py` at the same time) |
| `*.service` files | `/etc/systemd/system/` | `sudo systemctl daemon-reload`, then restart the service |

Example, from PowerShell on your computer:

```powershell
scp desktop-hmi/server.py arduino@192.168.1.197:~/hvac-controller/desktop-hmi/
```

```powershell
ssh arduino@192.168.1.197 "sudo systemctl restart hvac-hmi"
```

SSH key login is set up from your computer, so no password is needed.

The scripts in `tools/` also log in with your SSH key, but many of them run commands
with `sudo`, which needs the controller's password. They read it from the
`HVAC_PASSWORD` environment variable, or from `"controller_password"` in
`desktop-hmi/config.json` (git-ignored; create it from
`desktop-hmi/config.json.example`). See `tools/controller_auth.py`. **Never write the
password into a file that is committed.**

## 11. Baselines and going back

The tag `baseline-2026-11-27` marks the point where GitHub, your computer and the
controller were checked and found identical.

- See everything changed since then: `git diff baseline-2026-11-27`
- Restore one file to that point: `git checkout baseline-2026-11-27 -- <path>`

Before a big change, it is worth adding a new tag the same way, after checking the
controller matches.

## 12. Things not to commit

- `.claude/settings.local.json` holds Claude Code settings for one computer.
- `desktop-hmi/config.json` holds the HMI's per-machine settings (already ignored by
  git).
- Passwords, keys and tokens. **This repository is public**: anything committed can be
  read by anyone.
