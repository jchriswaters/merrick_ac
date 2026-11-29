// HVAC HMI — frontend
//
// One page app with four views chosen by the URL hash:
//   #status   (default) system status, inputs/outputs, diagnostics — read only
//   #test     force inputs ON/OFF/AUTO (drives real equipment)
//   #settings controller configuration
//   #history  sensor charts
//
// Connects to the FastAPI WebSocket at /ws and re-renders every view from
// each status snapshot.  Commands (override, set_config) go back over the
// same WebSocket, with REST fallbacks.

(() => {
  const $ = (id) => document.getElementById(id);

  // The bridge loop takes ~10 s, but ~57 s while the unwired SDM120 meters
  // time out; flag only after about two missed cycles.
  const STALE_SECONDS = 120;         // sensor data older than this is flagged
  const CALL_WAIT_WARN_S = 300;      // call without compressor longer than this → warning
  const SAVE_CONFIRM_S = 15;         // wait this long for the controller to echo a saved setting
  const IDLE_RETURN_MS = 3 * 60 * 1000;   // back to Status after this long untouched
  const SS_TIMEOUT_MS = 10 * 60 * 1000;   // screensaver

  let metadata = null;               // {outputs, inputs, config_fields, controller_host}
  let lastSnap = null;
  let ws = null;
  let wsOpen = false;
  let wsReconnectDelay = 1000;
  let callWaitingSince = null;       // client time a call was first seen without the compressor
  let uiVersion = null;              // server's page-file version when this page loaded
  let reloadTimer = null;
  const RELOAD_SETTLE_MS = 5000;     // wait for a multi-file copy to finish

  // ────────────────────────────────────────────────
  // Layout definitions
  // ────────────────────────────────────────────────

  // kind: io = ON/OFF; damper = output on means open; damper_main = output on
  // means closed; switch = input on means confirmed open.
  // needs: "main_damper" (only meaningful when installed), "downstairs" /
  // "theater" (ignored when that zone is disabled).
  const INPUT_GROUPS = [
    { title: "Main thermostat", items: [
      { key: "input_main_low_cool",  short: "Cool 1 (Y1)" },
      { key: "input_main_high_cool", short: "Cool 2 (Y2)" },
      { key: "input_main_heat",      short: "Heat (W)" },
    ]},
    { title: "Downstairs thermostat", items: [
      { key: "input_downstairs_cool", short: "Cool (Y)", needs: "downstairs" },
      { key: "input_downstairs_heat", short: "Heat (W)", needs: "downstairs" },
    ]},
    { title: "Theater thermostat", items: [
      { key: "input_theater_cool", short: "Cool (Y)", needs: "theater" },
      { key: "input_theater_heat", short: "Heat (W)", needs: "theater" },
    ]},
    { title: "Humidity controller", items: [
      { key: "input_high_humidity", short: "Humidistat" },
      { key: "input_vent_in",       short: "Vent timer" },
    ]},
    { title: "Main-house damper", items: [
      { key: "input_main_damper_open", short: "Open switch", kind: "switch", needs: "main_damper" },
    ]},
  ];

  const OUTPUT_GROUPS = [
    { title: "Heat pump", items: [
      { key: "low_cool",        short: "Low stage (Y1)" },
      { key: "high_cool",       short: "High stage (Y2)" },
      { key: "reversing_valve", short: "Heat mode (B)" },
      { key: "high_heat",       short: "Electric heat" },
    ]},
    { title: "Air", items: [
      { key: "fan_on",            short: "Fan (G)" },
      { key: "main_damper_close", short: "Main-house damper", kind: "damper_main", needs: "main_damper" },
      { key: "downstairs_damper", short: "Downstairs damper", kind: "damper" },
      { key: "theater_damper",    short: "Theater damper",    kind: "damper" },
    ]},
    { title: "Fresh air & humidity", items: [
      { key: "vent_open",       short: "Fresh-air vent", kind: "damper" },
      { key: "dehumidifier_on", short: "Dehumidifier" },
    ]},
  ];

  const SETTING_GROUPS = [
    { title: "Operation", keys: ["mode_override", "downstairs_enabled", "theater_enabled"] },
    { title: "Heating",   keys: ["main_damper_installed", "high_heat_outdoor_temp_f", "heat_pump_min_temp_f"] },
    { title: "Fresh-air vent", keys: ["vent_minutes_per_hour", "free_cool_max_temp_f", "high_humidity_pct"] },
    { title: "Humidity",  keys: ["indoor_humidity_low_pct", "indoor_humidity_high_pct", "dehum_max_minutes"] },
    { title: "Controller watchdog", keys: ["mcu_hang_threshold_s", "mcu_auto_recover"] },
  ];

  // Settings that only apply in one heating rule set.
  const SETTING_ACTIVE_WHEN = {
    high_heat_outdoor_temp_f: { key: "main_damper_installed", value: true,
      note: "Not used while Main damper installed is off." },
    heat_pump_min_temp_f:     { key: "main_damper_installed", value: false,
      note: "Not used while Main damper installed is on." },
  };

  const ENUM_LABELS = { mode_override: { auto: "Auto", off: "Off (fan only)" } };

  // ────────────────────────────────────────────────
  // Helpers
  // ────────────────────────────────────────────────

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
    }[c]));
  }

  function fmt(v, digits = 1) {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    return Number(v).toFixed(digits);
  }

  function inputLabel(key) {
    const m = metadata && metadata.inputs.find((f) => f.key === key);
    return m ? m.label : key;
  }

  function sendWS(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  async function sendCommand(obj, restPath) {
    if (sendWS(obj)) return true;
    try {
      const resp = await fetch(restPath, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(obj),
      });
      const j = await resp.json();
      return j && j.ok !== false;
    } catch (e) {
      console.error("command failed", e);
      return false;
    }
  }

  function releaseAll() { sendCommand({ type: "clear_overrides" }, "/api/override"); }

  // ────────────────────────────────────────────────
  // Derived state
  // ────────────────────────────────────────────────

  function zoneEnabled(cfg, zone) {
    if (!cfg) return true;
    if (zone === "downstairs") return cfg.downstairs_enabled !== false;
    if (zone === "theater") return cfg.theater_enabled !== false;
    return true;
  }

  function itemApplies(item, cfg) {
    if (item.needs === "main_damper") return !!(cfg && cfg.main_damper_installed);
    if (item.needs === "downstairs" || item.needs === "theater") return zoneEnabled(cfg, item.needs);
    return true;
  }

  // What the system is doing, for the big status panel.
  function describeSystem(snap) {
    const o = snap.outputs || {};
    const cfg = snap.config || {};
    const known = snap.connected && Object.values(o).some((v) => v !== null && v !== undefined);
    if (!known) {
      return { state: "unknown", icon: "?", headline: "NO DATA",
               detail: snap.connected === false ? "Controller unreachable" : "Waiting for the controller…" };
    }
    const comp = !!(o.low_cool || o.high_cool);
    const heat = comp && !!o.reversing_valve;
    const parts = [];

    if (heat || (o.high_heat && !comp)) {
      let detail;
      if (!comp) detail = "Electric heat only";
      else if (cfg.main_damper_installed && snap.heat_mode) {
        detail = { zone: "Zone heat · heat pump at low airflow",
                   whole_house: "Whole-house heat · heat pump",
                   high: "High heat · heat pump + electric" }[snap.heat_mode] || "Heat pump";
        if (snap.heat_mode === "whole_house" && !o.high_cool) detail += " (waiting for main damper)";
      } else {
        detail = (o.high_cool ? "High stage" : "Low stage") + " · heat pump";
        if (o.high_heat) detail += " + electric";
      }
      return { state: "heat", icon: "🔥", headline: "HEATING", detail };
    }
    if (comp) {
      parts.push(o.high_cool ? "High stage" : "Low stage");
      if (cfg.main_damper_installed && !o.high_cool && !o.main_damper_close) parts.push("waiting for main damper");
      if (o.dehumidifier_on) parts.push("dehumidifier on");
      if (o.vent_open) parts.push("fresh-air vent open");
      return { state: "cool", icon: "❄", headline: o.high_cool ? "HIGH COOLING" : "COOLING", detail: parts.join(" · ") };
    }
    if (o.dehumidifier_on) {
      if (o.vent_open) parts.push("fresh-air vent open");
      if (o.fan_on) parts.push("fan on");
      return { state: "dehum", icon: "💧", headline: "DEHUMIDIFYING", detail: parts.join(" · ") || "Dehumidifier only" };
    }
    if (o.vent_open) {
      return { state: "vent", icon: "🌬", headline: "VENTILATING",
               detail: o.fan_on ? "Fresh-air vent open · fan on" : "Fresh-air vent open" };
    }
    if (o.fan_on) {
      return { state: "fan", icon: "🌀", headline: "FAN ONLY",
               detail: cfg.mode_override === "off" ? "Mode override is Off" : "Circulating air" };
    }
    return { state: "idle", icon: "⏸", headline: "IDLE",
             detail: cfg.mode_override === "off" ? "Mode override is Off" : "No calls" };
  }

  // Which areas are receiving air.
  function describeAreas(snap) {
    const o = snap.outputs || {};
    const moving = !!(o.low_cool || o.high_cool || o.fan_on);
    const areas = {
      main: moving && o.main_damper_close !== true,
      downstairs: moving && o.downstairs_damper === true,
      theater: moving && o.theater_damper === true,
    };
    let text;
    if (!moving) text = "No airflow";
    else if (areas.main && areas.downstairs && areas.theater) text = "Whole house";
    else {
      const names = [];
      if (areas.main) names.push("Main house");
      if (areas.downstairs) names.push("Downstairs");
      if (areas.theater) names.push("Theater");
      text = names.length ? names.join(" + ") + " only" : "All dampers closed";
    }
    return { areas, text, moving };
  }

  function lampValue(item, snap) {
    const src = item.key.startsWith("input_") ? snap.inputs : snap.outputs;
    const v = src ? src[item.key] : undefined;
    const kind = item.kind || "io";
    if (v === null || v === undefined) return { lit: false, text: "···", unknown: true };
    if (kind === "damper")      return { lit: v,  text: v ? "OPEN" : "CLOSED" };
    if (kind === "damper_main") return { lit: !v, text: v ? "CLOSED" : "OPEN" };
    if (kind === "switch")      return { lit: v,  text: v ? "OPEN" : "NOT OPEN" };
    return { lit: v, text: v ? "ON" : "OFF" };
  }

  // ────────────────────────────────────────────────
  // Lamps (status + test pages)
  // ────────────────────────────────────────────────

  function buildLampGroups(container, groups) {
    container.innerHTML = "";
    groups.forEach((g) => {
      const box = document.createElement("div");
      box.className = "lamp-group";
      box.innerHTML = `<div class="lamp-group-title">${escapeHtml(g.title)}</div>`;
      g.items.forEach((it) => {
        const el = document.createElement("div");
        el.className = "lamp unknown";
        el.dataset.key = it.key;
        el.title = inputOrOutputDesc(it.key);
        el.innerHTML = `
          <span class="dot"></span>
          <span class="lamp-label">${escapeHtml(it.short)}<span class="lamp-tag"></span></span>
          <span class="lamp-val">···</span>`;
        el._item = it;
        box.appendChild(el);
      });
      container.appendChild(box);
    });
  }

  function inputOrOutputDesc(key) {
    if (!metadata) return "";
    const m = metadata.inputs.concat(metadata.outputs).find((f) => f.key === key);
    return m ? m.desc : "";
  }

  function updateLamps(snap) {
    const cfg = snap.config;
    const ovr = snap.input_override || {};
    document.querySelectorAll(".lamp[data-key]").forEach((el) => {
      const it = el._item;
      const val = lampValue(it, snap);
      const applies = itemApplies(it, cfg);
      const forced = ovr[it.key] && ovr[it.key] !== "auto";
      el.classList.toggle("on", !!val.lit && applies);
      el.classList.toggle("unknown", !!val.unknown);
      el.classList.toggle("na", !applies);
      el.classList.toggle("forced", !!forced);
      el.querySelector(".lamp-val").textContent = applies ? val.text
        : (it.needs === "main_damper" ? "NOT USED" : "ZONE OFF");
      el.querySelector(".lamp-tag").textContent = forced ? "FORCED" : "";
    });
  }

  // ────────────────────────────────────────────────
  // Status page
  // ────────────────────────────────────────────────

  function updateSystemPanel(snap) {
    const sys = describeSystem(snap);
    $("sys-panel").dataset.state = sys.state;
    $("sys-icon").textContent = sys.icon;
    $("sys-headline").textContent = sys.headline;
    $("sys-detail").textContent = sys.detail;

    const ar = describeAreas(snap);
    document.querySelectorAll("#area-map .area").forEach((el) => {
      el.classList.toggle("on", !!ar.areas[el.dataset.area]);
    });
    $("area-text").textContent = sys.state === "unknown" ? "—" : ar.text;

    const o = snap.outputs || {};
    const chips = {
      compressor: !!(o.low_cool || o.high_cool),
      electric: !!o.high_heat,
      fan: !!(o.fan_on || o.low_cool || o.high_cool),
      vent: !!o.vent_open,
      dehum: !!o.dehumidifier_on,
    };
    document.querySelectorAll("#chips .chip").forEach((el) => {
      el.classList.toggle("on", sys.state !== "unknown" && chips[el.dataset.chip]);
    });

    $("test-sys").textContent = `${sys.headline} — ${sys.detail} · Air: ${ar.text}`;
  }

  function sensorsStale(snap) {
    if (!snap.sensors || !snap.mqtt_ts || !snap.ts) return true;
    return (snap.ts - snap.mqtt_ts) > STALE_SECONDS;
  }

  function updateReadings(snap) {
    const s = snap.sensors || {};
    $("indoor-temp").textContent  = fmt(s.indoor_temp_f);
    $("indoor-hum").textContent   = fmt(s.indoor_humidity_pct, 0);
    $("outdoor-temp").textContent = fmt(s.outdoor_temp_f);
    $("outdoor-hum").textContent  = fmt(s.outdoor_humidity_pct, 0);
    $("main-current").textContent = fmt(s.main_current_a, 1);
    $("main-kw").textContent      = s.main_current_a != null ? fmt(s.main_current_a * 230 / 1000, 1) : "—";
    const stale = sensorsStale(snap);
    $("rd-indoor").classList.toggle("stale", stale);
    $("rd-outdoor").classList.toggle("stale", stale);
    $("rd-main").classList.toggle("stale", !snap.sensors || !!s.main_current_stale);
  }

  // Build the list of conditions worth showing.  sev: fault | warn | info
  function collectDiagnostics(snap) {
    const d = [];
    const cfg = snap.config || {};
    const o = snap.outputs || {};
    const i = snap.inputs || {};

    if (!wsOpen) {
      d.push({ sev: "fault", title: "Lost connection to the HMI server",
               detail: "This screen is not updating. Reconnecting automatically." });
      return d;
    }
    if (snap.connected === false) {
      d.push({ sev: "fault", title: "Controller unreachable",
               detail: snap.last_error ? String(snap.last_error) : "No reply from the controller's RPC router." });
    }
    if (snap.mcu_healthy === false) {
      const sil = snap.mcu_silence_s != null ? ` for ${Math.round(snap.mcu_silence_s)} s` : "";
      d.push({ sev: "fault", title: "Controller chip not responding",
               detail: `The bridge has had no reply from the MCU${sil}. ` +
                       (cfg.mcu_auto_recover ? "Auto-recover will restart it." : "Restart arduino-router, or turn on MCU auto-recover in Settings.") });
    }
    if (snap.main_damper_fault) {
      d.push({ sev: "warn", title: "Main-house damper has not confirmed open",
               detail: "Driven open for over 3 minutes without the open switch closing. Whole-house heating and cooling are held at zone airflow. Check the actuator, its 24 V supply and the switch wiring." });
    }

    const forced = Object.entries(snap.input_override || {}).filter(([, m]) => m !== "auto");
    if (forced.length) {
      d.push({ sev: "warn", title: `Test mode: ${forced.length} input${forced.length > 1 ? "s" : ""} forced`,
               detail: forced.map(([k, m]) => `${inputLabel(k)} ${m.toUpperCase()}`).join(", ") + ". Real equipment is running from these.",
               actions: [["Release all", "release"], ["Test Inputs", "goto:test"]] });
    }

    if (!snap.sensors) {
      d.push({ sev: "warn", title: "No status from the bridge service",
               detail: "Temperatures and humidity are unknown. Check that hvac-bridge is running." });
    } else if (sensorsStale(snap)) {
      const age = snap.mqtt_ts && snap.ts ? Math.round(snap.ts - snap.mqtt_ts) : null;
      d.push({ sev: "warn", title: "Sensor readings are stale",
               detail: (age != null ? `Last update ${age} s ago. ` : "") + "The bridge normally updates them at least once a minute." });
    } else {
      if (snap.sensors.indoor_temp_f == null)
        d.push({ sev: "warn", title: "Indoor sensor not reporting", detail: "Indoor temperature and humidity are missing." });
      if (snap.sensors.outdoor_temp_f == null)
        d.push({ sev: "warn", title: "Outdoor sensor not reporting",
                 detail: "Outdoor temperature is missing; free cooling and cold-weather heat decisions fall back to safe defaults." });
      if (snap.sensors.main_current_stale)
        d.push({ sev: "info", title: "House main current sensor not reporting", detail: "House power reading unavailable." });
    }

    // Thermostat call with the compressor off: usually the restart lockout.
    const calls = [
      "input_main_low_cool", "input_main_high_cool", "input_main_heat",
      ...(zoneEnabled(cfg, "downstairs") ? ["input_downstairs_cool", "input_downstairs_heat"] : []),
      ...(zoneEnabled(cfg, "theater") ? ["input_theater_cool", "input_theater_heat"] : []),
    ].filter((k) => i[k]);
    const comp = !!(o.low_cool || o.high_cool);
    if (snap.connected && calls.length && !comp && cfg.mode_override !== "off") {
      if (callWaitingSince === null) callWaitingSince = Date.now();
      const waited = (Date.now() - callWaitingSince) / 1000;
      d.push({ sev: waited > CALL_WAIT_WARN_S ? "warn" : "info",
               title: "Thermostat calling, heat pump not running yet",
               detail: `${calls.map(inputLabel).join(", ")} for ${Math.round(waited)} s. ` +
                       "Normally the 3-minute compressor restart lockout." +
                       (waited > CALL_WAIT_WARN_S ? " This is longer than expected." : "") });
    } else {
      callWaitingSince = null;
    }

    if (cfg.main_damper_installed && comp && !o.high_cool && !o.main_damper_close && i.input_main_damper_open === false && !snap.main_damper_fault) {
      d.push({ sev: "info", title: "Main-house damper opening",
               detail: "Running at zone airflow until the damper reports fully open (about 95 s)." });
    }
    if (snap.connected && cfg.main_damper_installed && o.main_damper_close == null) {
      d.push({ sev: "warn", title: "Controller firmware is out of date",
               detail: "It does not report the main-house damper. Flash the current firmware together with bridge_daemon.py." });
    }
    if (cfg.mode_override === "off") {
      d.push({ sev: "info", title: "Mode override is Off",
               detail: "The system runs the fan only and ignores thermostat calls.",
               actions: [["Settings", "goto:settings"]] });
    }
    const hum = snap.sensors && snap.sensors.indoor_humidity_pct;
    if (hum != null && cfg.indoor_humidity_high_pct != null && hum >= cfg.indoor_humidity_high_pct) {
      d.push({ sev: "info", title: "Indoor humidity high",
               detail: `${fmt(hum, 0)}% is at or above the ${cfg.indoor_humidity_high_pct}% limit, so high cooling runs to dry the house.` });
    }
    if (snap.config) {
      if (!zoneEnabled(cfg, "downstairs"))
        d.push({ sev: "info", title: "Downstairs zone disabled", detail: "Its damper is held open and its thermostat is ignored." });
      if (!zoneEnabled(cfg, "theater"))
        d.push({ sev: "info", title: "Theater zone disabled", detail: "Its damper is held open and its thermostat is ignored." });
    }
    return d;
  }

  const SEV_ORDER = { fault: 0, warn: 1, info: 2 };
  const SEV_ICON = { fault: "✖", warn: "⚠", info: "ℹ", ok: "✔" };

  function updateDiagnostics(snap) {
    const list = collectDiagnostics(snap).sort((a, b) => SEV_ORDER[a.sev] - SEV_ORDER[b.sev]);
    const ul = $("diag-list");
    const problems = list.filter((x) => x.sev !== "info").length;
    const count = $("diag-count");
    count.textContent = problems ? `${problems} need${problems > 1 ? "" : "s"} attention` : "all normal";
    count.className = "diag-count " + (list.some((x) => x.sev === "fault") ? "fault" : problems ? "warn" : "ok");

    if (!list.length || !list.some((x) => x.sev !== "info")) {
      list.unshift({ sev: "ok", title: "All systems normal", detail: "No faults or warnings." });
    }
    ul.innerHTML = list.map((x) => `
      <li class="diag ${x.sev}">
        <span class="diag-icon">${SEV_ICON[x.sev]}</span>
        <div class="diag-body">
          <div class="diag-title">${escapeHtml(x.title)}</div>
          <div class="diag-detail">${escapeHtml(x.detail || "")}</div>
          ${(x.actions || []).map(([label, act]) =>
            `<button class="diag-btn" data-action="${act}">${escapeHtml(label)}</button>`).join("")}
        </div>
      </li>`).join("");
  }

  // ────────────────────────────────────────────────
  // Test page
  // ────────────────────────────────────────────────

  function buildTestRows() {
    const box = $("test-rows");
    box.innerHTML = "";
    INPUT_GROUPS.forEach((g) => {
      const head = document.createElement("div");
      head.className = "lamp-group-title";
      head.textContent = g.title;
      box.appendChild(head);
      g.items.forEach((it) => {
        const meta = metadata.inputs.find((f) => f.key === it.key);
        const row = document.createElement("div");
        row.className = "test-row";
        row.dataset.key = it.key;
        row.innerHTML = `
          <div class="lamp unknown" data-key="${it.key}">
            <span class="dot"></span>
            <span class="lamp-label">${escapeHtml(it.short)}<span class="lamp-tag"></span>
              <span class="test-desc">${escapeHtml(meta ? meta.desc : "")}</span></span>
            <span class="lamp-val">···</span>
          </div>
          <div class="seg">
            <button data-mode="auto">AUTO</button>
            <button data-mode="on">ON</button>
            <button data-mode="off">OFF</button>
          </div>`;
        row.querySelector(".lamp")._item = it;
        row.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
          sendCommand({ type: "override", key: it.key, mode: b.dataset.mode }, "/api/override");
        }));
        box.appendChild(row);
      });
    });
  }

  function updateTestPage(snap) {
    const ovr = snap.input_override || {};
    const forced = Object.entries(ovr).filter(([, m]) => m !== "auto");
    document.querySelectorAll("#test-rows .test-row").forEach((row) => {
      const mode = ovr[row.dataset.key] || "auto";
      row.classList.toggle("forced", mode !== "auto");
      row.querySelectorAll(".seg button").forEach((b) => {
        b.classList.toggle("active", b.dataset.mode === mode);
        b.disabled = !snap.connected;
      });
    });
    $("release-all-btn").disabled = !forced.length;
    $("test-forced-sub").textContent = forced.length ? `${forced.length} forced` : "none forced";

    const badge = $("nav-badge-test");
    badge.hidden = !forced.length;
    badge.textContent = forced.length;

    const strip = $("test-strip");
    const showStrip = forced.length && (currentPage === "settings" || currentPage === "history");
    strip.hidden = !showStrip;
    if (showStrip) {
      $("test-strip-text").textContent =
        `Test mode: ${forced.map(([k]) => inputLabel(k)).join(", ")} forced. Real equipment is running.`;
    }
  }

  // ────────────────────────────────────────────────
  // Settings page
  // ────────────────────────────────────────────────

  const settingRows = {};   // key → {field, el, server, pending, saving, savingSince, failed}

  function buildSettings() {
    const root = $("settings-groups");
    root.innerHTML = "";
    const fields = metadata.config_fields || [];
    const used = new Set();
    const groups = SETTING_GROUPS.map((g) => ({ title: g.title, keys: g.keys.filter((k) => fields.some((f) => f.key === k)) }));
    groups.forEach((g) => g.keys.forEach((k) => used.add(k)));
    const rest = fields.filter((f) => !used.has(f.key)).map((f) => f.key);
    if (rest.length) groups.push({ title: "Other", keys: rest });

    groups.forEach((g) => {
      if (!g.keys.length) return;
      const sec = document.createElement("section");
      sec.className = "panel settings-group";
      sec.innerHTML = `<h2 class="panel-title">${escapeHtml(g.title)}</h2>`;
      g.keys.forEach((key) => {
        const f = fields.find((x) => x.key === key);
        const el = document.createElement("div");
        el.className = "setting-row";
        el.innerHTML = `
          <div class="setting-label">
            <div class="setting-name">${escapeHtml(f.label)}</div>
            <div class="setting-help">${escapeHtml(f.help || "")}</div>
            <div class="setting-inactive"></div>
          </div>
          <div class="setting-control"></div>
          <div class="setting-actions">
            <span class="setting-status"></span>
            <button class="s-btn s-undo" hidden>Undo</button>
            <button class="s-btn s-save" hidden>Save</button>
          </div>`;
        const row = { field: f, el, server: undefined, pending: undefined, saving: undefined, savingSince: 0, failed: false };
        settingRows[key] = row;
        buildSettingControl(row);
        el.querySelector(".s-undo").addEventListener("click", () => { row.pending = undefined; row.failed = false; renderSetting(row); });
        el.querySelector(".s-save").addEventListener("click", () => saveSetting(row));
        sec.appendChild(el);
      });
      root.appendChild(sec);
    });
  }

  function buildSettingControl(row) {
    const f = row.field;
    const ctl = row.el.querySelector(".setting-control");
    if (f.kind === "bool") {
      ctl.innerHTML = `<div class="seg seg-bool"><button data-v="false">OFF</button><button data-v="true">ON</button></div>`;
      ctl.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => setPending(row, b.dataset.v === "true")));
    } else if (f.kind === "enum") {
      const labels = ENUM_LABELS[f.key] || {};
      ctl.innerHTML = `<div class="seg">${(f.choices || []).map((c) =>
        `<button data-v="${escapeHtml(c)}">${escapeHtml(labels[c] || c)}</button>`).join("")}</div>`;
      ctl.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => setPending(row, b.dataset.v)));
    } else {
      ctl.innerHTML = `<button class="value-btn"><span class="value-num">—</span><span class="value-unit">${escapeHtml(f.unit || "")}</span></button>`;
      ctl.querySelector(".value-btn").addEventListener("click", () => openNumpad(row));
    }
  }

  function shownValue(row) {
    if (row.pending !== undefined) return row.pending;
    if (row.saving !== undefined) return row.saving;
    return row.server;
  }

  function setPending(row, v) {
    row.failed = false;
    row.pending = (v === row.server) ? undefined : v;
    renderSetting(row);
  }

  function renderSetting(row) {
    const f = row.field;
    const v = shownValue(row);
    const ctl = row.el.querySelector(".setting-control");
    const avail = row.server !== undefined;
    if (f.kind === "bool" || f.kind === "enum") {
      ctl.querySelectorAll("button").forEach((b) => {
        const bv = f.kind === "bool" ? b.dataset.v === "true" : b.dataset.v;
        b.classList.toggle("active", v === bv);
        b.disabled = !avail;
      });
    } else {
      ctl.querySelector(".value-num").textContent = (v === undefined || v === null) ? "—" : v;
      ctl.querySelector(".value-btn").disabled = !avail;
    }
    const dirty = row.pending !== undefined;
    row.el.classList.toggle("dirty", dirty);
    row.el.querySelector(".s-save").hidden = !dirty;
    row.el.querySelector(".s-undo").hidden = !dirty;
    const st = row.el.querySelector(".setting-status");
    st.className = "setting-status";
    if (row.failed) { st.textContent = "Not applied"; st.classList.add("bad"); }
    else if (row.saving !== undefined) { st.textContent = "Saving…"; }
    else if (dirty) { st.textContent = "Changed"; st.classList.add("warn"); }
    else st.textContent = "";
  }

  function saveSetting(row) {
    const value = row.pending;
    if (value === undefined) return;
    row.saving = value;
    row.savingSince = Date.now();
    row.pending = undefined;
    row.failed = false;
    renderSetting(row);
    sendCommand({ type: "set_config", key: row.field.key, value }, "/api/set_config").then((ok) => {
      if (!ok) { row.pending = value; row.saving = undefined; row.failed = true; renderSetting(row); }
    });
  }

  function updateSettings(snap) {
    const cfg = snap.config;
    $("settings-note").classList.toggle("bad", !cfg);
    $("settings-note").innerHTML = cfg
      ? "Settings are stored on the controller. Tap a value to change it, then press <b>Save</b>."
      : "Settings are unavailable until the controller reports its configuration.";
    Object.values(settingRows).forEach((row) => {
      const key = row.field.key;
      row.server = cfg && key in cfg ? cfg[key] : undefined;
      if (row.saving !== undefined) {
        if (row.server === row.saving) row.saving = undefined;
        else if ((Date.now() - row.savingSince) / 1000 > SAVE_CONFIRM_S) {
          row.pending = row.saving; row.saving = undefined; row.failed = true;
        }
      }
      if (row.pending !== undefined && row.pending === row.server) row.pending = undefined;
      const dep = SETTING_ACTIVE_WHEN[key];
      const inactive = !!(dep && cfg && !!cfg[dep.key] !== dep.value);
      row.el.classList.toggle("inactive", inactive);
      row.el.querySelector(".setting-inactive").textContent = inactive ? dep.note : "";
      renderSetting(row);
    });
  }

  function handleAck(ack) {
    if (!ack.key || !settingRows[ack.key]) return;
    const row = settingRows[ack.key];
    if (ack.ok === false && row.saving !== undefined) {
      row.pending = row.saving; row.saving = undefined; row.failed = true;
      renderSetting(row);
    }
  }

  // ────────────────────────────────────────────────
  // Numeric keypad
  // ────────────────────────────────────────────────

  let numpadRow = null;
  let numpadVal = "";

  function openNumpad(row) {
    const f = row.field;
    numpadRow = row;
    const v = shownValue(row);
    numpadVal = v === undefined || v === null ? "" : String(v);
    $("numpad-title").textContent = f.label;
    $("numpad-range").textContent = (f.min != null || f.max != null)
      ? `Range ${f.min ?? "—"} to ${f.max ?? "—"}${f.unit ? " " + f.unit : ""}` : "";
    $("nk-neg").disabled = !(f.min != null && f.min < 0);
    renderNumpad();
    $("numpad-overlay").hidden = false;
  }

  function renderNumpad() {
    const f = numpadRow.field;
    const disp = $("numpad-display");
    disp.textContent = numpadVal === "" ? "0" : numpadVal;
    const n = parseFloat(numpadVal);
    const bad = numpadVal !== "" && Number.isFinite(n) &&
      ((f.min != null && n < f.min) || (f.max != null && n > f.max));
    disp.classList.toggle("invalid", bad);
    $("numpad-ok").disabled = numpadVal === "" || !Number.isFinite(n) || bad;
  }

  function numpadPress(val) {
    if (val === "bksp") numpadVal = numpadVal.slice(0, -1);
    else if (val === "neg") numpadVal = numpadVal.startsWith("-") ? numpadVal.slice(1) : "-" + numpadVal;
    else {
      if (numpadVal === "0") numpadVal = "";
      if (numpadVal === "-0") numpadVal = "-";
      if (numpadVal.replace("-", "").length < 4) numpadVal += val;
    }
    renderNumpad();
  }

  function numpadCommit() {
    const n = parseFloat(numpadVal);
    if (!Number.isFinite(n) || !numpadRow) return;
    setPending(numpadRow, Math.round(n));
    closeNumpad();
  }

  function closeNumpad() {
    $("numpad-overlay").hidden = true;
    numpadRow = null;
  }

  // ────────────────────────────────────────────────
  // Connection + snapshot
  // ────────────────────────────────────────────────

  function updateConnection(snap) {
    const led = $("led");
    const text = $("connection-text");
    led.className = "led";
    if (!wsOpen) { led.classList.add("bad"); text.textContent = "HMI server disconnected"; }
    else if (!snap) { text.textContent = "Connecting…"; }
    else if (!snap.connected) { led.classList.add("bad"); text.textContent = "Controller unreachable"; }
    else if (snap.mcu_healthy === false) { led.classList.add("warn"); text.textContent = "MCU unresponsive"; }
    else { led.classList.add("on"); text.textContent = "Connected"; }
    if (snap && snap.ts) $("last-update").textContent = new Date(snap.ts * 1000).toLocaleTimeString();
  }

  // Reload when new page files are deployed, so the kiosk never keeps
  // running an old version.  Waits until the files stop changing, and
  // until nobody is editing a setting.
  function checkUiVersion(snap) {
    if (!snap.ui_version) return;
    if (uiVersion === null) { uiVersion = snap.ui_version; return; }
    if (snap.ui_version === uiVersion) return;
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(function tryReload() {
      const editing = !$("numpad-overlay").hidden ||
        Object.values(settingRows).some((r) => r.pending !== undefined || r.saving !== undefined);
      if (editing) { reloadTimer = setTimeout(tryReload, RELOAD_SETTLE_MS); return; }
      location.reload();
    }, RELOAD_SETTLE_MS);
    uiVersion = snap.ui_version;
  }

  function applySnapshot(snap) {
    lastSnap = snap;
    checkUiVersion(snap);
    if (!metadata) return;
    updateConnection(snap);
    updateSystemPanel(snap);
    updateReadings(snap);
    updateLamps(snap);
    updateDiagnostics(snap);
    updateTestPage(snap);
    updateSettings(snap);
  }

  async function fetchMetadata() {
    try {
      const resp = await fetch("/api/metadata");
      metadata = await resp.json();
      buildLampGroups($("st-inputs"), INPUT_GROUPS);
      buildLampGroups($("st-outputs"), OUTPUT_GROUPS);
      buildLampGroups($("test-outputs"), OUTPUT_GROUPS);
      buildTestRows();
      buildSettings();
      if (lastSnap) applySnapshot(lastSnap);
    } catch (e) {
      console.error("metadata fetch failed", e);
      $("connection-text").textContent = "Metadata failed — reload";
      setTimeout(fetchMetadata, 5000);
    }
  }

  function connectWS() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(`${proto}//${location.host}/ws`);
    ws.addEventListener("open", () => { wsOpen = true; wsReconnectDelay = 1000; updateConnection(lastSnap); });
    ws.addEventListener("message", (ev) => {
      let data;
      try { data = JSON.parse(ev.data); } catch { return; }
      if (data.type === "ack") { handleAck(data); return; }
      applySnapshot(data);
    });
    ws.addEventListener("close", () => {
      wsOpen = false;
      updateConnection(lastSnap);
      if (lastSnap && metadata) updateDiagnostics(lastSnap);
      setTimeout(connectWS, wsReconnectDelay);
      wsReconnectDelay = Math.min(wsReconnectDelay * 2, 10000);
    });
  }

  // ────────────────────────────────────────────────
  // Pages
  // ────────────────────────────────────────────────

  const PAGES = ["status", "test", "settings", "history"];
  let currentPage = "status";

  function showPage() {
    const p = location.hash.replace("#", "");
    currentPage = PAGES.includes(p) ? p : "status";
    PAGES.forEach((name) => { $("page-" + name).hidden = name !== currentPage; });
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.page === currentPage));
    if (currentPage === "history") loadHistory(activePeriod);
    if (lastSnap && metadata) updateTestPage(lastSnap);
    window.scrollTo(0, 0);
  }

  function goto(page) {
    if (location.hash === "#" + page) showPage();
    else location.hash = page;
  }

  // ────────────────────────────────────────────────
  // Idle return + screensaver
  // ────────────────────────────────────────────────

  let idleTimer = null, ssTimer = null, ssDrift = null, ssClock = null;

  function resetIdle() {
    clearTimeout(idleTimer);
    clearTimeout(ssTimer);
    idleTimer = setTimeout(() => {
      // Don't drop an unsaved setting or an open keypad.
      const editing = !$("numpad-overlay").hidden || Object.values(settingRows).some((r) => r.pending !== undefined);
      if (currentPage !== "status" && !editing) goto("status");
    }, IDLE_RETURN_MS);
    ssTimer = setTimeout(ssShow, SS_TIMEOUT_MS);
  }

  function ssShow() {
    closeNumpad();
    if (currentPage !== "status") goto("status");
    $("screensaver").hidden = false;
    tickClock();
    ssClock = setInterval(tickClock, 1000);
    const content = $("ss-content");
    const drift = () => {
      content.style.left = Math.floor(window.innerWidth * (0.2 + Math.random() * 0.6)) + "px";
      content.style.top = Math.floor(window.innerHeight * (0.2 + Math.random() * 0.6)) + "px";
      content.style.transform = "translate(-50%, -50%)";
    };
    drift();
    ssDrift = setInterval(drift, 20000);
  }

  function ssDismiss() {
    $("screensaver").hidden = true;
    clearInterval(ssDrift);
    clearInterval(ssClock);
    resetIdle();
  }

  function tickClock() {
    const now = new Date();
    $("ss-time").textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    $("ss-date").textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  }

  // ────────────────────────────────────────────────
  // History charts
  // ────────────────────────────────────────────────

  let activePeriod = "day";
  const charts = {};

  function fmtAxisTick(ms, period) {
    const d = new Date(ms);
    if (period === "day") return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (period === "week") {
      return d.getHours() === 0 && d.getMinutes() < 30
        ? d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })
        : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  }

  function buildOptions(minX, maxX, yLabel, period) {
    return {
      responsive: true, maintainAspectRatio: false, animation: false,
      plugins: {
        legend: { labels: { color: "#8b949e", boxWidth: 14, padding: 16, font: { size: 12 } } },
        tooltip: {
          mode: "index", intersect: false,
          backgroundColor: "#161b22", borderColor: "#30363d", borderWidth: 1,
          titleColor: "#e6edf3", bodyColor: "#8b949e",
          callbacks: {
            title: (items) => {
              const ms = items[0]?.parsed?.x;
              if (!ms) return "";
              const d = new Date(ms);
              return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })
                + "  " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            },
          },
        },
      },
      scales: {
        x: { type: "linear", min: minX, max: maxX,
             ticks: { color: "#6e7681", maxTicksLimit: 8, maxRotation: 0, callback: (v) => fmtAxisTick(v, period) },
             grid: { color: "rgba(48,54,61,0.6)" } },
        y: { title: { display: true, text: yLabel, color: "#6e7681", font: { size: 11 } },
             ticks: { color: "#6e7681" }, grid: { color: "rgba(48,54,61,0.6)" } },
      },
    };
  }

  function makeDataset(label, color, data) {
    return { label, data, borderColor: color, backgroundColor: color + "22",
             borderWidth: 1.5, pointRadius: 0, tension: 0.3, fill: false };
  }

  function rowsToXY(rows, field) {
    return rows.filter((r) => r[field] != null).map((r) => ({ x: r.t * 1000, y: +r[field].toFixed(2) }));
  }

  function initChart(canvasId, datasets, yLabel, minX, maxX, period) {
    const canvas = $(canvasId);
    if (!canvas || typeof Chart === "undefined") return;
    if (charts[canvasId]) { charts[canvasId].destroy(); delete charts[canvasId]; }
    charts[canvasId] = new Chart(canvas, { type: "line", data: { datasets }, options: buildOptions(minX, maxX, yLabel, period) });
  }

  async function loadHistory(period) {
    const view = $("page-history");
    view.setAttribute("data-loading", "1");
    try {
      const resp = await fetch(`/api/history?period=${period}`);
      const json = await resp.json();
      const rows = json.rows || [];
      view.removeAttribute("data-loading");
      const now = Date.now();
      const spans = { day: 86400e3, week: 7 * 86400e3, month: 32 * 86400e3 };
      const minX = rows.length ? rows[0].t * 1000 : now - spans[period];
      const maxX = rows.length ? rows[rows.length - 1].t * 1000 : now;
      initChart("chart-temp", [
        makeDataset("Indoor °F", "#58a6ff", rowsToXY(rows, "indoor_temp_f")),
        makeDataset("Outdoor °F", "#ff7b72", rowsToXY(rows, "outdoor_temp_f")),
      ], "°F", minX, maxX, period);
      initChart("chart-hum", [
        makeDataset("Indoor %RH", "#3fb950", rowsToXY(rows, "indoor_humidity_pct")),
        makeDataset("Outdoor %RH", "#d29922", rowsToXY(rows, "outdoor_humidity_pct")),
      ], "%RH", minX, maxX, period);
      initChart("chart-current", [
        makeDataset("House Main (A)", "#f0883e", rowsToXY(rows, "main_current_a")),
        makeDataset("AC (A)", "#58a6ff", rowsToXY(rows, "ac_current_a")),
        makeDataset("Dehum (A)", "#bc8cff", rowsToXY(rows, "dehum_current_a")),
      ], "Amps", minX, maxX, period);
    } catch (e) {
      console.error("History fetch failed", e);
      view.removeAttribute("data-loading");
    }
  }

  // ────────────────────────────────────────────────
  // Bootstrap
  // ────────────────────────────────────────────────

  document.addEventListener("DOMContentLoaded", async () => {
    window.addEventListener("hashchange", showPage);
    showPage();

    // Buttons anywhere with data-action (diagnostics, strip, test page).
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-action]");
      if (!b || b.classList.contains("nk")) return;
      const act = b.dataset.action;
      if (act === "release") releaseAll();
      else if (act.startsWith("goto:")) goto(act.slice(5));
    });

    $("screensaver").addEventListener("touchstart", (e) => { e.preventDefault(); ssDismiss(); }, { passive: false });
    $("screensaver").addEventListener("mousedown", () => ssDismiss());
    ["touchstart", "mousedown", "keydown"].forEach((ev) =>
      document.addEventListener(ev, () => { if ($("screensaver").hidden) resetIdle(); }, { passive: true }));
    resetIdle();

    document.querySelectorAll(".period-btn").forEach((btn) => btn.addEventListener("click", () => {
      document.querySelectorAll(".period-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activePeriod = btn.dataset.period;
      loadHistory(activePeriod);
    }));

    document.querySelectorAll(".nk").forEach((btn) => btn.addEventListener("click", () => {
      if (!btn.disabled) numpadPress(btn.dataset.action || btn.dataset.val);
    }));
    $("numpad-ok").addEventListener("click", numpadCommit);
    $("numpad-cancel").addEventListener("click", closeNumpad);
    $("numpad-overlay").addEventListener("click", (e) => { if (e.target === $("numpad-overlay")) closeNumpad(); });

    await fetchMetadata();
    connectWS();
  });
})();
