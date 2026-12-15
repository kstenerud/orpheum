#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Stop hook: tells the owner how many tool calls the lead made since their last message, when a
# ABOUTME: turn passed the lead's mark (lead_calls.py). It says only; the gate is on_stop.py's.
from __future__ import annotations

import json
import sys

import hooklib
import lead_calls


def main() -> None:
    event = hooklib.read_event()
    if event.get("agent_id"):
        return
    said = lead_calls.report(str(event.get("session_id") or ""))
    if said:
        json.dump({"systemMessage": said}, sys.stdout)


if __name__ == "__main__":
    main()
