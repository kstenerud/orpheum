#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Fails the build when the cast receiver's bundle calls a method Chromium 90 lacks and
# ABOUTME: old-engine.ts does not fill: the 3rd-generation Chromecast would throw on it in the field.
"""The cast receiver's built bundle calls nothing Chromium 90 lacks, but what old-engine.ts fills.

    check_receiver_engine.py [ROOT]

The 3rd-generation Chromecast's firmware runs Chromium 90 (browser-support-2026-10-09.md). The
receiver's build lowers the syntax to it (vite.config.ts's target), never the methods: a method
newer than that engine, called from the receiver's own code or from the SDK and player code it
shares with the web client, is a TypeError on that television alone, which no test's browser
shows. `web/apps/cast-receiver/src/old-engine.ts` fills the few the bundle calls; this scan is
what finds the next one (the owner's go, 2026-12-07, with playback-assembled-once.md §5 question
3, as more shared code moves into the receiver). The first run found `throwIfAborted`.

Read from the built bundle (`web/apps/web/dist/cast/assets/*.js`), after the build: each call of a
method in NEWER, the methods and functions added to Chromium after 90, by the release that added
them. Read from old-engine.ts: each name a `fill(…, "<name>", …)` fills. A call passes when its
name is filled, or `scripts/receiver_engine.allow` lists it with why it is safe there (a call the
bundle guards itself, as a library's try around `crypto.randomUUID`).

It reads calls by name, so it cannot tell `signal.throwIfAborted()` from a method of ours given
the same name: name ours otherwise. Left out, as names too plain to read this way: `with`,
`union`, `intersection`, `difference`, and properties (`AbortSignal`'s `reason`, Chrome 98).
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

BUNDLE = Path("web") / "apps" / "web" / "dist" / "cast" / "assets"
FILLS = Path("web") / "apps" / "cast-receiver" / "src" / "old-engine.ts"
ALLOWED = Path("scripts") / "receiver_engine.allow"

# Methods called on a value, `.name(`, with the Chrome release that added each.
METHODS = {
    "at": 92,
    "randomUUID": 92,
    "findLast": 97,
    "findLastIndex": 97,
    "showPicker": 99,
    "throwIfAborted": 100,
    "checkVisibility": 105,
    "toSorted": 110,
    "toReversed": 110,
    "toSpliced": 110,
    "isWellFormed": 111,
    "toWellFormed": 111,
    "fromAsync": 121,
    "withResolvers": 119,
    "symmetricDifference": 122,
    "isSubsetOf": 122,
    "isSupersetOf": 122,
    "isDisjointFrom": 122,
    "groupBy": 117,
    "toBase64": 140,
    "toHex": 140,
    "getOrInsert": 145,
    "getOrInsertComputed": 145,
}
# Functions named whole, `Owner.name(` or `name(`, the name a fill would carry after the colon.
FUNCTIONS = {
    "Object.hasOwn": 93,
    "reportError": 95,
    "structuredClone": 98,
    "AbortSignal.timeout": 103,
    "AbortSignal.any": 116,
    "URL.canParse": 120,
    "URL.parse": 126,
    "Promise.try": 128,
    "Iterator.from": 122,
    "RegExp.escape": 136,
    "Uint8Array.fromBase64": 140,
    "Uint8Array.fromHex": 140,
}


def filled(fills: str) -> set[str]:
    """The names old-engine.ts fills."""
    return set(re.findall(r'\bfill\(\s*[\w.]+,\s*"(\w+)"', fills))


def allowed(text: str) -> set[str]:
    """The names the allow file lists: one a line, then why; `#` starts a comment."""
    names = set()
    for line in text.splitlines():
        words = line.split("#")[0].split()
        if words:
            names.add(words[0])
    return names


def calls(bundle: str) -> dict[str, int]:
    """Each newer method or function the bundle calls, by the name a fill would carry, with its release."""
    found = {}
    for name, release in METHODS.items():
        if re.search(rf"\.{name}\(", bundle):
            found[name] = release
    for whole, release in FUNCTIONS.items():
        if re.search(rf"(?<![\w.$]){re.escape(whole)}\(", bundle):
            found[whole.rsplit(".", maxsplit=1)[-1]] = release
    return found


def unfilled(bundle: str, fills: str, allow: str) -> dict[str, int]:
    """The newer calls of the bundle that nothing fills and nothing allows."""
    passing = filled(fills) | allowed(allow)
    return {name: release for name, release in calls(bundle).items() if name not in passing}


def main(argv: list[str]) -> int:
    root = Path(argv[1]) if len(argv) > 1 else Path()
    bundles = sorted((root / BUNDLE).glob("*.js"))
    if not bundles:
        print(f"check_receiver_engine: no built receiver in {BUNDLE}: build the web first", file=sys.stderr)
        return 1
    bundle = "\n".join(each.read_text(encoding="utf-8") for each in bundles)
    allow = root / ALLOWED
    lacking = unfilled(
        bundle,
        (root / FILLS).read_text(encoding="utf-8"),
        allow.read_text(encoding="utf-8") if allow.exists() else "",
    )
    for name, release in sorted(lacking.items()):
        print(
            f"check_receiver_engine: the cast receiver's bundle calls {name}(), which Chromium 90 lacks "
            f"(Chrome {release}): fill it in {FILLS}, or call what that engine has",
            file=sys.stderr,
        )
    return 1 if lacking else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
