"""Controller credentials for the scripts in tools/.

The controller's password is never stored in the repository. It is read, in
order of precedence, from:

  1. the HVAC_PASSWORD environment variable, or
  2. "controller_password" in desktop-hmi/config.json (git-ignored; copy
     desktop-hmi/config.json.example to create it).

SSH login itself uses your SSH key when one is set up (paramiko tries keys in
~/.ssh automatically). The password is still needed for commands the scripts
run with `sudo -S`.

Usage in a script:

    from controller_auth import PASS
"""

import json
import os
import sys
from pathlib import Path

_CONFIG_PATH = Path(__file__).resolve().parent.parent / "desktop-hmi" / "config.json"


def _load_password():
    env = os.environ.get("HVAC_PASSWORD")
    if env:
        return env
    try:
        with open(_CONFIG_PATH, encoding="utf-8") as f:
            pw = json.load(f).get("controller_password")
        if pw and pw != "REPLACE_ME":
            return pw
    except (OSError, ValueError):
        pass
    print(
        "controller_auth: no controller password found. Set HVAC_PASSWORD or add "
        f'"controller_password" to {_CONFIG_PATH}. SSH may still work with your '
        "key, but sudo commands will fail.",
        file=sys.stderr,
    )
    return None


PASS = _load_password()
