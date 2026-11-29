"""Generate docs/wiring-diagram.svg — Uno Q HVAC controller wiring.

Header order and MCU port names follow the Arduino UNO Q (ABX00162) full
pinout, page 1 (last update 17 Feb 2026).  Signal assignments follow
mcu/hvac_controller/hvac_controller.ino and docs/system-design.md.
"""
import sys
from xml.sax.saxutils import escape

OUT = sys.argv[1]
W, H = 2000, 1660
parts = []

C = {
    "v33": "#1f6fd1",      # 3.3 V logic / input signals
    "v5": "#c62828",       # 5 V
    "v12": "#a67c00",      # 12 V DC (amber, distinct from output orange)
    "gnd": "#212121",
    "vac": "#7b1fa2",      # 24 VAC
    "out": "#e65100",      # MCU output signal
    "rs485": "#00897b",
    "usb": "#546e7a",
    "board": "#0f7c80",
    "planned": "#9e9e9e",
    "text": "#1a1a1a",
    "dim": "#5f6368",
    "box": "#ffffff",
    "boxedge": "#5f6368",
}


def add(s):
    parts.append(s)


def text(x, y, s, size=13, anchor="start", weight="normal", fill=None, mono=False, italic=False):
    fam = "Consolas, 'DejaVu Sans Mono', monospace" if mono else "'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    st = ' font-style="italic"' if italic else ""
    add(f'<text x="{x}" y="{y}" font-family="{fam}" font-size="{size}" text-anchor="{anchor}" '
        f'font-weight="{weight}" fill="{fill or C["text"]}"{st}>{escape(s)}</text>')


def line(x1, y1, x2, y2, color, w=2.2, dash=None):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    add(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" stroke-width="{w}"{d} stroke-linecap="round"/>')


def poly(points, color, w=2.2, dash=None):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    pts = " ".join(f"{x},{y}" for x, y in points)
    add(f'<polyline points="{pts}" fill="none" stroke="{color}" stroke-width="{w}"{d} stroke-linejoin="round" stroke-linecap="round"/>')


def rect(x, y, w, h, fill=None, stroke=None, rx=6, dash=None, sw=1.5):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill or C["box"]}" '
        f'stroke="{stroke or C["boxedge"]}" stroke-width="{sw}"{d}/>')


def dot(x, y, color, r=3.5):
    add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color}"/>')


def flag(x, y, label, color, anchor="start"):
    """Net label: a small tag meaning 'connects to the same-named net elsewhere'."""
    wpx = 8 + 7.4 * len(label)
    x0 = x if anchor == "start" else x - wpx
    add(f'<rect x="{x0}" y="{y-9}" width="{wpx}" height="18" rx="9" fill="#fff" stroke="{color}" stroke-width="1.6"/>')
    text(x0 + wpx / 2, y + 4.5, label, size=11.5, anchor="middle", weight="bold", fill=color, mono=True)
    return x0, x0 + wpx


add(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">')
add(f'<rect width="{W}" height="{H}" fill="#fafafa"/>')

# ── Title ──────────────────────────────────────────────────────────
text(30, 48, "Merrick AC controller — wiring diagram", size=28, weight="bold")
text(30, 76, "Arduino UNO Q (ABX00162). Header order and MCU ports from the official full pinout, page 1. "
     "Pin functions from hvac_controller.ino (firmware 2026-11-28).", size=14, fill=C["dim"])
text(30, 98, "Dashed outlines = planned hardware (main-house damper, not yet installed). "
     "Items marked ‘verify’ are not documented in the repo.", size=14, fill=C["dim"])

# ── Legend ─────────────────────────────────────────────────────────
lx, ly = 1440, 30
rect(lx, ly, 540, 150, rx=8)
text(lx + 14, ly + 24, "Legend", size=15, weight="bold")
items = [
    ("+3.3 V / MCU input signal", C["v33"], None), ("MCU output signal (3.3 V logic)", C["out"], None),
    ("+5 V", C["v5"], None), ("+12 V DC (incl. output relay coils)", C["v12"], None),
    ("Ground / DC return", C["gnd"], None), ("24 VAC control wiring", C["vac"], None),
    ("RS485 A+ (solid) / B− (dashed)", C["rs485"], None), ("USB / video", C["usb"], None),
]
for i, (lab, col, _) in enumerate(items):
    cx = lx + 14 + (i % 2) * 265
    cy = ly + 50 + (i // 2) * 24
    line(cx, cy, cx + 34, cy, col, w=3)
    text(cx + 42, cy + 4.5, lab, size=12.5)
fx0, fx1 = flag(lx + 14, ly + 147 - 9, "NET", C["dim"])
text(fx1 + 8, ly + 147 - 4.5, "net label: joins every tag with the same name", size=12, fill=C["dim"])

# ── Uno Q board ────────────────────────────────────────────────────
BX, BY, BW, BH = 770, 250, 400, 660
add(f'<rect x="{BX}" y="{BY}" width="{BW}" height="{BH}" rx="22" fill="{C["board"]}" stroke="#0a5558" stroke-width="2"/>')
rect(BX + 165, BY - 26, 70, 34, fill="#cfd8dc", stroke="#78909c", rx=5)
text(BX + 200, BY - 4, "USB-C", size=12, anchor="middle", weight="bold")
text(BX + 200, BY + 46, "Arduino UNO Q", size=22, anchor="middle", weight="bold", fill="#fff")
text(BX + 200, BY + 68, "ABX00162", size=13, anchor="middle", fill="#d7f1f1")
rect(BX + 120, BY + 90, 160, 44, fill="#102a2b", stroke="#0a5558", rx=4)
text(BX + 200, BY + 110, "QRB2210 (Linux)", size=12, anchor="middle", fill="#fff", weight="bold")
text(BX + 200, BY + 126, "bridge, HMI, MQTT, Wi-Fi", size=10.5, anchor="middle", fill="#b2dfdb")
rect(BX + 120, BY + 590, 160, 44, fill="#102a2b", stroke="#0a5558", rx=4)
text(BX + 200, BY + 610, "STM32U585 (MCU)", size=12, anchor="middle", fill="#fff", weight="bold")
text(BX + 200, BY + 626, "all D/A header I/O", size=10.5, anchor="middle", fill="#b2dfdb")
text(BX + 200, BY + 300, "All MCU pins: 3.3 V logic.", size=12, anchor="middle", fill="#fff")
text(BX + 200, BY + 317, "5 V tolerant except A0, A1.", size=12, anchor="middle", fill="#ffe082", weight="bold")


def pin(x, y):
    add(f'<rect x="{x-7}" y="{y-7}" width="14" height="14" fill="#263238" stroke="#cfd8dc" stroke-width="1"/>')


# Right header (top → bottom as drawn on the pinout)
RX = BX + BW - 20      # pin centre
right = [("D21", "PB10", "SCL"), ("D20", "PB11", "SDA"), ("AREF", "", ""), ("GND", "", ""),
         ("D13", "PB13", ""), ("D12", "PB14", ""), ("~D11", "PB15", ""), ("~D10", "PB9", ""),
         ("~D9", "PB8", ""), ("D8", "PB4", ""), None,
         ("D7", "PB2", ""), ("~D6", "PB1", ""), ("~D5", "PA11", ""), ("D4", "PA12", ""),
         ("~D3", "PB0", ""), ("D2", "PB3", ""), ("D1", "PB6", "TX1"), ("D0", "PB7", "RX1")]
RY = {}
y = 300
for p in right:
    if p is None:
        y += 14
        continue
    name, port, alt = p
    pin(RX, y)
    lab = f"{name:<5} {port}" if port else name
    text(RX - 14, y + 4.5, lab, size=12, anchor="end", fill="#fff", mono=True)
    RY[name.strip("~")] = y
    y += 28

# Left header
LX = BX + 20
left = [("BOOT", ""), ("IOREF", ""), ("RESET", ""), ("+3V3", "OUT"), ("+5V", "OUT"), ("GND", ""), ("GND ", ""),
        ("VIN", "7–24 V IN"), None,
        ("A0 D14", "PA4"), ("A1 D15", "PA5"), ("A2 D16", "PA6"), ("A3 D17", "PA7"), ("A4 D18", "PC1"), ("A5 D19", "PC0")]
LY = {}
y = 412
for p in left:
    if p is None:
        y += 14
        continue
    name, port = p
    pin(LX, y)
    lab = f"{name:<6} {port}" if port else name
    text(LX + 14, y + 4.5, lab, size=12, fill="#fff", mono=True)
    LY[name.strip()] = y if name.strip() not in LY else LY[name.strip()]
    if name == "GND ":
        LY["GND2"] = y
    y += 28

# Warning callouts next to A0/A1
text(BX + 205, LY["A0 D14"] + 4.5, "⚠ 3.3 V only", size=11, fill="#ffe082", weight="bold")
text(BX + 205, LY["A1 D15"] + 4.5, "⚠ 3.3 V only", size=11, fill="#ffe082", weight="bold")

# ── Right side: spare pins and outputs to the left relay board ─────
x0 = RX + 8
line(x0, RY["D21"], x0 + 30, RY["D21"], C["dim"], w=1.4, dash="3 3")
text(x0 + 36, RY["D21"] + 4.5, "spare (SCL)", size=12, fill=C["dim"])
line(x0, RY["D20"], x0 + 30, RY["D20"], C["planned"], w=1.4, dash="3 3")
text(x0 + 36, RY["D20"] + 4.5, "spare (SDA) — proposed: electric heat stage 2 relay → Unico S2 (not fitted)", size=12, fill=C["dim"])
text(x0 + 36, RY["AREF"] + 4.5, "n/c", size=11, fill=C["dim"], italic=True)
text(x0 + 36, RY["GND"] + 4.5, "n/c", size=11, fill=C["dim"], italic=True)
for p, net, what in (("D13", "D13", "high_heat → Unico W/W2"),
                     ("D12", "D12", "low_cool → Unico Y1"),
                     ("D11", "D11", "high_cool → Unico Y2")):
    line(x0, RY[p], x0 + 28, RY[p], C["out"])
    a, b = flag(x0 + 30, RY[p], net, C["out"])
    text(b + 8, RY[p] + 4.5, f"{what} (opto #1, left)", size=11.5, fill=C["out"])

# ── Right side: input relays ───────────────────────────────────────
IRX, IRW = 1290, 180     # relay box
RAIL = 1262              # +3.3 V rail
CBUS = 1500              # 24 VAC C bus
SRCX = 1560              # field source boxes
inputs = [  # pin, signal, source terminal
    ("D10", "vent_in", "Vent timer out"),
    ("D9", "high_humidity", "Humidistat out"),
    ("D8", "downstairs_heat", "W"),
    ("D7", "downstairs_cool", "Y"),
    ("D6", "theater_heat", "W"),
    ("D5", "theater_cool", "Y"),
    ("D4", "main_heat", "W"),
    ("D3", "main_high_cool", "Y2"),
    ("D2", "main_low_cool", "Y1"),
    ("D1", "main_damper_open", "S2A switch"),
]
top_in = RY["D10"]
bot_in = RY["D1"]
# +3.3 V rail
line(RAIL, top_in - 5, RAIL, bot_in + 22, C["v33"], w=2.6)
flag(RAIL - 22, bot_in + 31, "+3V3", C["v33"])
for p, sig, term in inputs:
    yy = RY[p]
    planned = p == "D1"
    # pin → relay contact (NO)
    line(x0, yy + 4, IRX, yy + 4, C["v33"], dash="6 4" if planned else None)
    # rail → relay COM
    line(RAIL, yy - 5, IRX, yy - 5, C["v33"], w=1.6, dash="6 4" if planned else None)
    dot(RAIL, yy - 5, C["v33"], 3)
    rect(IRX, yy - 12, IRW, 24, rx=3, dash="5 4" if planned else None, stroke=C["planned"] if planned else None)
    text(IRX + 6, yy - 1.5, "11", size=9.5, fill=C["dim"], mono=True)
    text(IRX + 6, yy + 9, "14", size=9.5, fill=C["dim"], mono=True)
    text(IRX + IRW / 2, yy + 4, sig, size=11, anchor="middle", fill=C["v33"], mono=True, weight="bold")
    text(IRX + IRW - 6, yy - 1.5, "A1", size=9.5, anchor="end", fill=C["dim"], mono=True)
    text(IRX + IRW - 6, yy + 9, "A2", size=9.5, anchor="end", fill=C["dim"], mono=True)
    # coil A2 → C bus, A1 → field source
    line(IRX + IRW, yy + 5, CBUS, yy + 5, C["vac"], w=1.6, dash="6 4" if planned else None)
    dot(CBUS, yy + 5, C["vac"], 3)
    line(IRX + IRW, yy - 5, SRCX, yy - 5, C["vac"], dash="6 4" if planned else None)
    text(SRCX + 8, yy - 1, term, size=12, weight="bold", fill=C["vac"])
line(CBUS, top_in + 5, CBUS, bot_in + 22, C["vac"], w=2.6)
flag(CBUS - 30, bot_in + 31, "24VAC C", C["vac"])

groups = [  # label, first pin, last pin, planned
    ("Humidity controller", "D10", "D9", False),
    ("Downstairs thermostat", "D8", "D7", False),
    ("Theater thermostat", "D6", "D5", False),
    ("Main thermostat", "D4", "D2", False),
    ("Belimo aux (planned)", "D1", "D1", True),
]
for lab, a, b, planned in groups:
    y0, y1 = RY[a] - 16, RY[b] + 12
    add(f'<rect x="{SRCX}" y="{y0}" width="300" height="{y1-y0}" rx="5" fill="none" '
        f'stroke="{C["planned"] if planned else C["vac"]}" stroke-width="1.4"'
        f'{" stroke-dasharray=\"5 4\"" if planned else ""}/>')
    text(SRCX + 292, y0 + 14, lab, size=12, anchor="end", weight="bold", fill=C["dim"])
text(SRCX, RY["D1"] + 34,
     "Each source switches 24 VAC R onto its call wire → coil A1.", size=11.5, fill=C["dim"])
text(SRCX, RY["D1"] + 50, "Coil A2 → C. Thermostat R/C source: verify", size=11.5, fill=C["dim"])
text(SRCX, RY["D1"] + 66, "(assumed the Unico SCB 24 VAC).", size=11.5, fill=C["dim"])
text(1236, RY["D1"] + 58, "10 HF41F slim relay modules, 24 V coil.", size=11.5, fill=C["v33"], weight="bold")
text(1236, RY["D1"] + 74, "Active HIGH (INPUT_PULLDOWN), +3V3 only.", size=11.5, fill=C["v33"])
text(1236, RY["D1"] + 90, "HF41F coils are DC: module must rectify 24 VAC.", size=11.5, fill="#c62828", weight="bold")

# ── Main-house damper relay (D0) + Belimo actuator (planned) ───────
DRY = 960
poly([(x0, RY["D0"]), (x0 + 50, RY["D0"]), (x0 + 50, DRY - 50)], C["out"], dash="6 4")
flag(x0 + 32, DRY - 40, "D0", C["out"])
text(x0 + 72, DRY - 36, "→ opto #2 IN2 (left)", size=10.5, fill=C["out"])
rect(IRX, DRY - 20, IRW, 92, rx=4, dash="5 4", stroke=C["planned"])
text(IRX + IRW / 2, DRY - 3, "spare HF41F (12 V, 1 Form C)", size=11.5, anchor="middle", weight="bold")
for i, (t, net, col) in enumerate((("A1+", "+12V", C["v12"]), ("A2−", "DMP-A2", C["out"]))):
    yy = DRY + 30 + i * 22
    text(IRX + 6, yy + 4, t, size=9.5, fill=C["dim"], mono=True)
    line(IRX, yy, IRX - 20, yy, col, w=1.6, dash="6 4")
    flag(IRX - 22, yy, net, col, anchor="end")
for i, t in enumerate(("11 COM", "12 NC", "14 NO")):
    text(IRX + IRW - 6, DRY + 8 + i * 22 + 4, t, size=10, anchor="end", fill=C["dim"], mono=True)
AX = 1590
rect(AX, DRY - 50, 300, 138, rx=5, dash="5 4", stroke=C["planned"])
text(AX + 150, DRY - 30, "Belimo LMB24-3-T actuator", size=13, anchor="middle", weight="bold")
text(AX + 150, DRY - 14, "main-house trunk damper (planned)", size=11.5, anchor="middle", fill=C["dim"])
ycom, ync, yno = DRY + 12, DRY + 34, DRY + 56
poly([(IRX + IRW, ycom), (1530, ycom)], C["vac"], dash="6 4")
flag(1532, ycom, "24VAC R", C["vac"])
line(IRX + IRW, ync, AX, ync, C["vac"], dash="6 4")
line(IRX + IRW, yno, AX, yno, C["vac"], dash="6 4")
text(AX + 8, ync + 4, "drive OPEN terminal (relay off)", size=11.5, fill=C["vac"])
text(AX + 8, yno + 4, "drive CLOSE terminal (relay on)", size=11.5, fill=C["vac"])
text(AX + 8, DRY + 78, "wire 1 (common) → 24 VAC C · fail-open", size=11.5, fill=C["vac"])
text(AX, DRY + 106, "Set the 0/1 switch so NC opens (~95 s). S2A switch feeds D1.", size=11.5, fill=C["dim"])

# ── Left side: optocoupler modules + HF41F slim output relays ──────
FX, FW = 20, 200            # field boxes
RBUS = 240                  # 24 VAC R bus
SRX, SRW = 255, 140         # slim relay column
V5BUS = 420                 # +5 V bus -> relay coil A1
OPX, OPW = 455, 165         # optocoupler modules
out_rows = [("D11", "high_cool", "Y2", "net"), ("D12", "low_cool", "Y1", "net"), ("D13", "high_heat", "W/W2", "net"),
            ("A0 D14", "reversing_valve", "O/B", "pin"), ("A1 D15", "theater_damper", "theater", "pin"),
            ("A2 D16", "downstairs_damper", "downstairs", "pin"), ("A3 D17", "vent_open", "vent", "pin"),
            ("A4 D18", "dehumidifier_on", "dehum", "pin"), ("A5 D19", "fan_on", "G", "pin")]
OY = {"D11": 412, "D12": 440, "D13": 468}
for k in ("A0 D14", "A1 D15", "A2 D16", "A3 D17", "A4 D18", "A5 D19"):
    OY[k] = LY[k]
D0Y = LY["A5 D19"] + 28     # opto #2 channel 2 (planned damper)

rect(OPX, 396, OPW, 380, rx=6, stroke=C["out"])
text(OPX + OPW / 2, 372, "Optocoupler #1", size=13, anchor="middle", weight="bold")
text(OPX + OPW / 2, 387, "8-ch, 3.3 V in → NPN sink out", size=10.5, anchor="middle", fill=C["dim"])
rect(OPX, 778, OPW, 54, rx=6, stroke=C["out"])
text(OPX + OPW / 2, 848, "Optocoupler #2 (ch 3–8 spare)", size=11, anchor="middle", weight="bold")
text(SRX + SRW / 2, 372, "HF41F slim relays", size=13, anchor="middle", weight="bold")
text(SRX + SRW / 2, 387, "12 VDC coil · 6 A contacts", size=10.5, anchor="middle", fill=C["dim"])

for i, (p_, sig, tgt, kind) in enumerate(out_rows):
    yy = OY[p_]
    ch = f"{i+1}" if i < 8 else "1"
    text(OPX + OPW - 6, yy + 4, f"IN{ch}", size=9.5, anchor="end", fill=C["dim"], mono=True)
    text(OPX + 6, yy + 9, f"OUT{ch}", size=9.5, fill=C["dim"], mono=True)
    text(OPX + OPW / 2 + 4, yy - 1, sig, size=10, anchor="middle", fill=C["out"], mono=True)
    if kind == "net":
        line(OPX + OPW, yy, OPX + OPW + 18, yy, C["out"])
        flag(OPX + OPW + 20, yy, p_, C["out"])
    else:
        line(LX - 8, yy, OPX + OPW, yy, C["out"])
    line(OPX, yy + 5, SRX + SRW, yy + 5, C["out"], w=1.8)
    line(V5BUS, yy - 5, SRX + SRW, yy - 5, C["v12"], w=1.6)
    dot(V5BUS, yy - 5, C["v12"], 3)
    rect(SRX, yy - 12, SRW, 24, rx=3)
    text(SRX + SRW - 5, yy - 1.5, "A1+", size=9, anchor="end", fill=C["dim"], mono=True)
    text(SRX + SRW - 5, yy + 9, "A2−", size=9, anchor="end", fill=C["dim"], mono=True)
    text(SRX + 5, yy - 1.5, "11", size=9, fill=C["dim"], mono=True)
    text(SRX + 5, yy + 9, "14", size=9, fill=C["dim"], mono=True)
    text(SRX + SRW / 2 - 2, yy + 4, "HF41F", size=10, anchor="middle")
    line(RBUS, yy - 5, SRX, yy - 5, C["vac"], w=1.6)
    dot(RBUS, yy - 5, C["vac"], 3)
    line(SRX, yy + 5, FX + FW, yy + 5, C["vac"])

# opto #2 channel 2 -> spare relay (main-house damper, planned)
text(OPX + OPW - 6, D0Y + 4, "IN2", size=9.5, anchor="end", fill=C["dim"], mono=True)
text(OPX + 6, D0Y + 9, "OUT2", size=9.5, fill=C["dim"], mono=True)
text(OPX + OPW / 2 + 4, D0Y - 1, "main_damper_close", size=10, anchor="middle", fill=C["out"], mono=True)
line(OPX + OPW, D0Y, OPX + OPW + 18, D0Y, C["out"], dash="6 4")
flag(OPX + OPW + 20, D0Y, "D0", C["out"])
line(OPX, D0Y + 5, OPX - 14, D0Y + 5, C["out"], w=1.8, dash="6 4")
flag(OPX - 16, D0Y + 5, "DMP-A2", C["out"], anchor="end")

# opto grounds (gap between the D13 and A0 rows)
line(LX - 8, LY["GND"], OPX + OPW, LY["GND"], C["gnd"])
text(OPX + OPW - 6, LY["GND"] + 4, "IN GND", size=9.5, anchor="end", fill=C["dim"], mono=True)
text(OPX + 6, LY["GND"] + 4, "OUT GND", size=9.5, fill=C["dim"], mono=True)
line(OPX, LY["GND"], OPX - 18, LY["GND"], C["gnd"])
flag(OPX - 20, LY["GND"], "GND", C["gnd"], anchor="end")
text(OPX + OPW / 2, LY["+5V"] + 4, "both modules:", size=10, anchor="middle", fill=C["dim"])
text(OPX + OPW / 2, LY["+5V"] + 18, "same wiring, common GND", size=10, anchor="middle", fill=C["dim"])
text(OPX + OPW / 2, LY["GND2"] + 6, "terminal names: verify", size=10, anchor="middle", fill=C["dim"], italic=True)

# header power pins as net labels
text(LX + 104, LY["+5V"] + 4.5, "not used", size=11, fill="#b2dfdb", italic=True)
for nm, col, net in (("+3V3", C["v33"], "+3V3"), ("VIN", C["v12"], "+12V"), ("GND2", C["gnd"], "GND")):
    line(LX - 8, LY[nm], LX - 40, LY[nm], col)
    flag(LX - 42, LY[nm], net, col, anchor="end")

# +12 V bus to relay coils (from the 12 V supply), R bus to relay COM
line(V5BUS, 400, V5BUS, OY["A5 D19"] - 5, C["v12"], w=2.6)
flag(V5BUS - 22, 390, "+12V", C["v12"])
line(RBUS, 384, RBUS, OY["A5 D19"] - 5, C["vac"], w=2.6)
flag(RBUS + 4, 376, "24VAC R", C["vac"], anchor="end")

text(FX, 884, "Output chain: pin HIGH → opto LED on → opto transistor pulls coil A2 to GND → relay on.", size=11.5, fill=C["out"], weight="bold")
text(FX, 900, "Active HIGH, as the firmware drives it. Coils on the 12 V supply: HF41F/12 ≈ 14 mA (848 Ω); 9 ≈ 0.13 A.", size=11.5, fill=C["out"])
text(FX, 916, "Relays must be the 12 VDC-coil version (a 5 V coil is rated 7.5 V max) — check marking. Flyback diode: verify.", size=11.5, fill="#c62828")

# Field: Unico SCB + loads
rect(FX, 392, FW, 280, rx=6, stroke=C["vac"])
text(FX + 10, 412, "Unico SCB", size=14, weight="bold")
text(FX + 10, 428, "thermostat terminals", size=11, fill=C["dim"])
for p_, sig, tgt, kind in out_rows[:4]:
    yy = OY[p_] + 5
    text(FX + FW - 10, yy + 4, tgt, size=13, anchor="end", weight="bold", fill=C["vac"], mono=True)
text(FX + 10, 504, "R → 24VAC R bus", size=11.5, fill=C["vac"], mono=True)
text(FX + 10, 520, "C → 24VAC C", size=11.5, fill=C["vac"], mono=True)
text(FX + 10, 544, "S2 ← proposed D20", size=11, fill=C["dim"], mono=True)
text(FX + 10, 566, "SCB outputs:", size=11, fill=C["dim"], weight="bold")
text(FX + 10, 581, "Y1, Y2, O/B → Bosch", size=11, fill=C["dim"])
text(FX + 10, 596, "S1 (+fan prov.) → heat stg 1", size=11, fill=C["dim"])
text(FX + 10, 611, "S2 → stg 2+3 via jumper (as", size=11, fill=C["dim"])
text(FX + 10, 626, " found); to do: remove it,", size=11, fill=C["dim"])
text(FX + 10, 641, " wire SCB S3 out (rule S8)", size=11, fill=C["dim"])
loads = [("A1 D15", "Theater damper", "on = open"),
         ("A2 D16", "Downstairs damper", "on = open"),
         ("A3 D17", "Fresh-air vent", "on = open"),
         ("A4 D18", "Dehumidifier ctrl", "on = on"),
         ("A5 D19", "Unico SCB", "G")]
for p_, lab, note in loads:
    yy = OY[p_] + 5
    rect(FX, yy - 12, FW, 24, rx=3, stroke=C["vac"])
    text(FX + 8, yy + 4, lab, size=11.5, weight="bold")
    if note == "G":
        text(FX + FW - 10, yy + 5, "G", size=13, anchor="end", weight="bold", fill=C["vac"], mono=True)
    else:
        text(FX + FW - 6, yy + 4, note, size=10, anchor="end", fill=C["dim"])
text(FX, OY["A5 D19"] + 34, "Load returns → 24 VAC C.", size=11, fill=C["dim"])
text(FX, OY["A5 D19"] + 48, "Load voltages: verify.", size=11, fill=C["dim"])

# ── Bottom: power, USB, RS485 ──────────────────────────────────────
TOP = 1110
add(f'<line x1="20" y1="{TOP-30}" x2="{W-20}" y2="{TOP-30}" stroke="#cfd8dc" stroke-width="1.5"/>')
text(30, TOP - 6, "Power, USB and sensor bus (Linux side)", size=17, weight="bold")

# 12 V PSU and block
rect(40, TOP + 20, 200, 70, rx=5)
text(140, TOP + 44, "12 V DIN-rail PSU", size=13, anchor="middle", weight="bold")
text(140, TOP + 62, "Mean Well HDR/DR-30-12, 2 A", size=11, anchor="middle", fill=C["dim"])
text(140, TOP + 78, "← AC mains", size=11, anchor="middle", fill=C["dim"])
rect(320, TOP + 20, 230, 70, rx=5)
text(435, TOP + 40, "12 V terminal block", size=13, anchor="middle", weight="bold")
text(330, TOP + 60, "+12V row", size=11.5, fill=C["v12"], mono=True, weight="bold")
text(330, TOP + 80, "GND row", size=11.5, fill=C["gnd"], mono=True, weight="bold")
line(240, TOP + 45, 320, TOP + 56, C["v12"])
line(240, TOP + 70, 320, TOP + 76, C["gnd"])
# outputs of 12 V block
line(550, TOP + 56, 600, TOP + 56, C["v12"])
flag(602, TOP + 56, "+12V", C["v12"])
line(550, TOP + 76, 600, TOP + 76, C["gnd"])
flag(602, TOP + 76, "GND", C["gnd"])
text(320, TOP + 112, "+12V feeds: Uno Q VIN, output relay coils (A1+), buck converter, both SHT30 V+, NCD sensor.", size=11.5, fill=C["dim"])
text(320, TOP + 127, "GND row: Uno Q GND, SHT30 V−, RS485 GND, cable shields (this end only).", size=11.5, fill=C["dim"])

# buck + hub
rect(40, TOP + 160, 200, 54, rx=5)
text(140, TOP + 183, "12 → 5 V buck (LM2596)", size=12.5, anchor="middle", weight="bold")
text(140, TOP + 201, "from +12V / GND rows", size=11, anchor="middle", fill=C["dim"])
rect(320, TOP + 150, 230, 74, rx=5)
text(435, TOP + 172, "Powered USB hub", size=13, anchor="middle", weight="bold")
text(435, TOP + 190, "supplies VBUS (Uno Q port is a sink", size=11, anchor="middle", fill=C["dim"])
text(435, TOP + 204, "when powered from VIN)", size=11, anchor="middle", fill=C["dim"])
line(240, TOP + 187, 320, TOP + 187, C["v5"])
text(280, TOP + 180, "5 V", size=11, anchor="middle", fill=C["v5"], weight="bold")
line(550, TOP + 175, 610, TOP + 175, C["usb"], w=3)
flag(612, TOP + 175, "USB-C", C["usb"])
text(700, TOP + 179, "to Uno Q USB-C (upstream)", size=11.5, fill=C["dim"])
# FTDI
rect(320, TOP + 260, 230, 58, rx=5)
text(435, TOP + 283, "USB-RS485 adapter (FTDI)", size=12.5, anchor="middle", weight="bold")
text(435, TOP + 301, "/dev/ttyUSB0 · 9600 baud", size=11, anchor="middle", fill=C["dim"], mono=True)
line(435, TOP + 224, 435, TOP + 260, C["usb"], w=3)
# monitor
rect(40, TOP + 260, 200, 58, rx=5)
text(140, TOP + 283, "Kiosk monitor", size=12.5, anchor="middle", weight="bold")
text(140, TOP + 301, "1920×1080 · HDMI from hub", size=11, anchor="middle", fill=C["dim"])
poly([(370, TOP + 224), (370, TOP + 240), (140, TOP + 240), (140, TOP + 260)], C["usb"], w=3)
text(250, TOP + 236, "DP alt mode → HDMI", size=10.5, anchor="middle", fill=C["usb"])

# RS485 block
RB = 700
rect(RB, TOP + 250, 220, 96, rx=5)
text(RB + 110, TOP + 270, "RS485 terminal block", size=13, anchor="middle", weight="bold")
for i, (t, col, dash) in enumerate((("A+", C["rs485"], None), ("B−", C["rs485"], "6 4"), ("GND", C["gnd"], None))):
    yy = TOP + 290 + i * 20
    text(RB + 10, yy + 4, f"{t} row", size=11.5, fill=col, mono=True, weight="bold")
    line(550, yy, RB, yy, col, dash=dash)
text(RB - 75, TOP + 362, "from adapter A+, B−, GND", size=11, anchor="middle", fill=C["dim"])
devs = [("Eastron SDM120 · addr 0x03", "AC system circuit · CT on live · A/B only, AC-powered"),
        ("Eastron SDM120 · addr 0x04", "Dehumidifier circuit · CT on live · A/B only, AC-powered"),
        ("SHT30 RS485 · addr 0x01 · indoor", "Red V+ (+12V) · Green V− (GND) · Yellow A+ · Blue B−"),
        ("SHT30 RS485 · addr 0x02 · outdoor", "same colours · 120 Ω across A+/B− (end of bus)")]
DX = RB + 300
for i, (a, b) in enumerate(devs):
    yy = TOP + 20 + i * 66
    rect(DX, yy, 430, 54, rx=5, stroke=C["rs485"])
    text(DX + 10, yy + 22, a, size=12.5, weight="bold")
    text(DX + 10, yy + 40, b, size=11, fill=C["dim"])
    line(DX - 20, yy + 27, DX, yy + 27, C["rs485"])
line(DX - 20, TOP + 47, DX - 20, TOP + 310, C["rs485"], w=4)
line(RB + 220, TOP + 310, DX - 20, TOP + 310, C["rs485"], w=4)
text(RB + 230, TOP + 330, "bus: A+, B−, GND", size=11, fill=C["rs485"], weight="bold")
text(RB + 230, TOP + 346, "(SDM120: A, B only)", size=11, fill=C["dim"])

# Wireless
rect(DX + 470, TOP + 20, 260, 86, rx=5, stroke=C["usb"])
text(DX + 480, TOP + 42, "NCD Wi-Fi current sensor", size=12.5, weight="bold")
text(DX + 480, TOP + 60, "house main · CT clamp", size=11, fill=C["dim"])
text(DX + 480, TOP + 76, "power from +12V row", size=11, fill=C["dim"])
text(DX + 480, TOP + 92, "data: Wi-Fi → MQTT (no wires)", size=11, fill=C["dim"])
rect(DX + 470, TOP + 120, 260, 70, rx=5, stroke=C["usb"])
text(DX + 480, TOP + 142, "Uno Q Wi-Fi (WCBN3536A)", size=12.5, weight="bold")
text(DX + 480, TOP + 160, "HMI :8000, local MQTT,", size=11, fill=C["dim"])
text(DX + 480, TOP + 176, "cloud MQTT status", size=11, fill=C["dim"])

# ── Safety notes ───────────────────────────────────────────────────
NY = TOP + 390
notes = [
    "Never put 5 V (or 24 VAC) on an MCU pin. Input relay contacts switch the Uno Q +3V3 only.",
    "A0/A1 (D14/D15) are not 5 V tolerant: they drive only optocoupler inputs (3.3 V side).",
    "Do not power from VIN and USB-C at the same time (USB-C carries data through the hub only).",
    "Output relay coils run from the 12 V supply (~0.13 A), not the Uno Q 5V pin. Opto output GND = 12 V supply GND (common).",
    "JCTL connector pins are 1.8 V logic — not used here.",
]
rect(30, NY - 4, 1000, 26 + 18 * len(notes), rx=6, stroke="#c62828")
text(44, NY + 16, "⚠ Safety notes", size=13, weight="bold", fill="#c62828")
for i, n in enumerate(notes):
    text(44, NY + 36 + i * 18, "• " + n, size=12)

text(W - 30, H - 16, "docs/wiring-diagram.svg · generated 2026-11-29 · source: tools/gen_wiring_diagram.py",
     size=11, anchor="end", fill=C["dim"])
add("</svg>")
open(OUT, "w", encoding="utf-8").write("\n".join(parts))
print("wrote", OUT)
