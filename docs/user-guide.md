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
anywhere to bring the dashboard back.

The app only works on the home network. It cannot be reached from outside the house.

## 2. The dashboard

### 2.1 Top bar: connection light

| Light | Text next to it | Meaning |
|-------|-----------------|---------|
| Green | Connected | Everything is talking: the app reaches the controller and the controller's control chip is healthy. |
| Amber | MCU unresponsive (*n* s) | The app reaches the controller, but the control chip has not answered for *n* seconds. Readings may be out of date and the system may not be acting on thermostat calls. |
| Red | Controller unreachable | The app cannot reach the controller at all. |

### 2.2 Summary cards

| Card | What it shows |
|------|---------------|
| **Current Mode** | What the system is doing right now (see the table below). |
| **Heat Pump** | **RUNNING** or **STOPPED**, with the stage underneath: stage idle, low cool, high cool, low heat (heat pump) or high heat (heat pump). With **Main damper installed** on, heating shows the heating mode instead: zone heat (downstairs + theater), whole-house heat, or high heat (heat pump + electric). "Waiting for main damper" means whole-house heat is running at reduced airflow until the main damper reports fully open. |
| **Indoor** | Indoor temperature (°F) and humidity (%RH). |
| **Outdoor** | Outdoor temperature (°F) and humidity (%RH). |
| **House Main** | Current (A) for the whole house, from the current monitor on the main panel, and an estimated power (kW) calculated as current × 230 V. |

A **STALE** tag on a card means that reading has not updated recently, usually
because a sensor stopped answering. The number shown is the last good value.

| Current Mode | Meaning |
|--------------|---------|
| OFF | Nothing running. |
| FAN | Air handler fan only, circulating air. This is the normal idle state. |
| LOW COOL | Air conditioning, low stage. |
| HIGH COOL | Air conditioning, high stage. Also used to pull humidity down. |
| HEAT | Heat pump heating. |
| DEHUM | Standalone dehumidifier running with the fan; the AC is off. |

### 2.3 Thermostat Inputs panel

One tile per signal the controller reads. A lit tile means that signal is on.

| Tile | What turns it on |
|------|------------------|
| Main Y1 / Main Y2 | Main thermostat calling for cooling (stage 1 / stage 2) |
| Main W | Main thermostat calling for heat |
| Theater Y / Theater W | Theater thermostat calling for cooling / heat |
| Downstairs Y / Downstairs W | Downstairs thermostat calling for cooling / heat |
| Humidistat | The humidity controller says the house is too humid |
| Vent Timer | The humidity controller's timer is asking for fresh air |
| Main Damper Open | The main-house damper's switch says the damper is fully open. Only used when **Main damper installed** is on. It goes off for about a minute and a half each time the damper closes or reopens. |

### 2.4 HVAC Outputs panel

One tile per thing the controller switches. A lit tile means it is on.

| Tile | What it controls |
|------|------------------|
| High Cool / Low Cool | Heat pump compressor stage (used for both cooling and heating) |
| High Heat | Electric backup heater |
| Reversing Valve | On = heat pump is in heating mode; off = cooling |
| Theater Damper / Downstairs Damper | On = that room's damper is open |
| Fresh-Air Vent | On = outside-air vent is open |
| Dehumidifier | Standalone dehumidifier |
| Fan | Air handler fan |
| Main Damper Closed | On = the main-house damper is being driven closed (zone heat only). Off = driven open. Loss of power always opens it. |

## 3. Changing settings

Settings are in the **System Settings** panel at the bottom of the dashboard. They are
stored on the controller and take effect right away.

- **Numbers:** tap the value. A keypad opens showing the allowed range. **OK** stays
  greyed out until the value is in range.
- **On/off settings:** tap the switch.
- **Choices** (such as Mode override): pick from the list.

| Setting | Default | What it does |
|---------|---------|--------------|
| Main damper installed | Off | **On** switches to the three heating modes: a downstairs or theater heat call (with the main thermostat not calling) heats just those rooms with the main-house damper closed; a main thermostat heat call heats the whole house; cooling always uses full airflow. **Leave off** until the main-house damper, its open switch and the air handler's airflow change are installed and tested (`docs/heating-modes-design.md` §8–9). |
| High-heat outdoor temp | 10 °F | Only with **Main damper installed** on: below this outdoor temperature, whole-house heat adds the electric heater. Zone heat never uses it. |
| Heat pump min outdoor temp | 40 °F | Only with **Main damper installed** off: below this outdoor temperature, the electric backup heater runs along with the heat pump during a heat call. |
| Free-cooling max outdoor temp | 60 °F | Below this outdoor temperature, the fresh-air vent opens to cool the house with outside air. |
| Outdoor humidity vent limit | 80 % | At or above this outdoor humidity, the fresh-air vent stays closed no matter what. |
| Indoor humidity (low / soft) | 55 % | Below this indoor humidity, the dehumidifier alone handles a humidistat call. |
| Indoor humidity (high / emergency) | 65 % | At or above this indoor humidity, the AC runs on high to dry the house, whatever the thermostats say. |
| Dehumidifier max runtime | 20 min | If the dehumidifier runs this long without clearing the humidity call, the AC takes over on high. |
| Fresh-air vent minutes per hour | 10 min | How many minutes of each hour the fresh-air vent opens on its timer. |
| Theater zone enabled | Off | Off = theater damper always open and theater thermostat ignored. |
| Downstairs zone enabled | On | Off = downstairs damper always open and downstairs thermostat ignored. |
| Mode override | auto | **off** stops all heating and cooling (fan only). Set back to **auto** for normal operation. |
| MCU hang threshold | 60 s | Maintenance setting: how long the control chip can go silent before it is flagged unhealthy (amber light). |
| MCU auto-recover | Off | Maintenance setting: automatically restart the control chip when it hangs. |

The defaults are what a freshly installed controller starts with; the values on your
screen are the ones in use.

## 4. History tab

Tap **History** at the top to see charts of temperature, humidity and current. Use
**Day**, **Week** or **Month** to change the time span. Readings are recorded every
20 seconds and kept for 32 days.

## 5. Common tasks

| I want to… | Do this |
|------------|---------|
| Turn heating and cooling off for a while | Settings → **Mode override** → **off**. The fan keeps circulating air. Set it back to **auto** afterwards. |
| Stop a room's thermostat from affecting the system | Turn that zone's **enabled** setting off. Its damper stays open. |
| Let in more fresh air | Raise **Fresh-air vent minutes per hour**. The vent still stays shut when it is very humid outside. |
| Check whether the system is responding to a thermostat | Watch the **Thermostat Inputs** tile for that thermostat light up, then the **Outputs** tiles. |

## 6. Testing with forced inputs

Each Thermostat Inputs tile has **AUTO / FORCE ON / FORCE OFF** buttons. Forcing an
input makes the controller act as if that thermostat were calling (or not), without
touching the thermostat. It is meant for testing.

- While anything is forced, a yellow **Simulation mode active** banner lists the
  forced inputs, and each forced tile shows a **FORCED** badge.
- **Return all inputs to AUTO** on the banner undoes every force at once.
- Forces are held by the control chip, so they are cleared automatically if it
  restarts (for example after a power cut).
- All the equipment protections still apply while inputs are forced: for example the
  3-minute wait before the heat pump switches between heating and cooling.

**Always return inputs to AUTO when you finish testing.** A forced input keeps
overriding the real thermostat.

## 7. When something looks wrong

| What you see | What to try |
|--------------|-------------|
| Page will not load | Make sure your device is on the home Wi-Fi. If it still fails, the controller may be off or restarting; wait two minutes and reload. |
| Red light | The app cannot reach the controller. Check the controller has power. A power cycle of the controller is safe; it restarts everything on its own. |
| Amber light | The control chip has stopped answering. Power-cycling the controller usually fixes it. If it keeps happening, see `docs/deployment.md`. |
| STALE on Indoor or Outdoor | A temperature/humidity sensor is not answering. The system keeps running on its last readings. Report it for maintenance. |
| STALE on House Main | The current monitor (a separate Wi-Fi device) is not reporting. This does not affect heating or cooling. |
| Simulation banner showing | Someone left an input forced. Tap **Return all inputs to AUTO**. |
| System will not heat or cool | Check **Mode override** is **auto**, then check the thermostat's tile lights up under Thermostat Inputs. |
| Monitor next to the controller is blank | Tap it (screensaver). If it stays blank, see `docs/deployment.md` §6.5. |
| Yellow "Main-house damper has not confirmed open" banner | The main-house damper was told to open over 3 minutes ago but its switch has not reported open. Heating and cooling keep running at reduced airflow. Check the damper actuator, its 24 V supply and the switch wiring. |

---

# Part 2 — Working with the repository

## 8. Where things are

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

## 9. Three copies of the code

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
| `desktop-hmi/server.py`, `desktop-hmi/static/*` | `~/hvac-controller/desktop-hmi/` | `sudo systemctl restart hvac-hmi` |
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

## 10. Baselines and going back

The tag `baseline-2026-11-27` marks the point where GitHub, your computer and the
controller were checked and found identical.

- See everything changed since then: `git diff baseline-2026-11-27`
- Restore one file to that point: `git checkout baseline-2026-11-27 -- <path>`

Before a big change, it is worth adding a new tag the same way, after checking the
controller matches.

## 11. Things not to commit

- `.claude/settings.local.json` holds Claude Code settings for one computer.
- `desktop-hmi/config.json` holds the HMI's per-machine settings (already ignored by
  git).
- Passwords, keys and tokens. **This repository is public**: anything committed can be
  read by anyone.
