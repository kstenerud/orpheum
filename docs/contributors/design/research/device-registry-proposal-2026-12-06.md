> **ABOUTME:** The lead's proposal of a registry of device types and what each has needed (2026-12-06),
> from the owner's idea.

# Proposal: a registry of device types and how they cope (would be D632)

- **Status:** Decided as [D635](../../decisions/working-notes.md#d635--a-device-registry-what-a-kind-of-device-has-needed-shipped-with-the-release-as-versioned-json) (the owner, 2026-12-07); not built.

Status: proposed by the lead from the owner's idea (2026-12-06). Nothing is built. It would
amend nothing; it is the first use of D13's "opt-in only when added".

## What it is for

Today a device learns its own limits by failing once: the stick's first Watch Together join asks
2 s ahead and is 4 s behind (D631 fixes the second join, not the first); its first start of a film
whose picture it refuses loses some seconds (D629 fixes the second). A registry lets the first
time start from what that kind of device has needed elsewhere.

## 1. A device type

Make, model and browser with its major version, as the browser states them (for the stick: Amazon,
its model code, Silk and its version). Nothing finer: no serial, no account, no address, no screen
size. Where a browser states no model (desktop browsers, iPhones), the type is the operating
system and browser alone.

## 2. What the core records, sending nothing

Per device type, on the owner's own server, always on, shown on an admin page:

- how long its starts took (D631's measure), as a middle value and a spread, and how many starts;
- which picture formats it refused (D629): codec, profile, level, bit depth. Never which file;
- how often it stalled per hour played.

This needs the page to tell the core D631's measure, which today stays in the browser. The start
report the page already sends carries a time to playing; whether that one serves is to be checked
in the build.

## 3. The registry ships with the release

A file in the repository, one row per device type: the start lead to begin from, the formats not
to offer, each with the spread seen. A server that never sends anything still gets every row. A
device's own measure, once it has one, wins over its row.

## 4. When the admin is asked

Never by a switch that stays on. Each time, about one row, on two occasions (the owner's):

- the core holds a device type the registry lacks, with at least 5 starts measured;
- a known type fares far from its row: outside the row's spread on 5 starts in a row.

The question appears on the admin's page beside that device, says that someone on their server
is having trouble with it and that sending helps the next release, and shows the exact text that
would be sent. No is remembered for that row and release; nothing asks again until the next.

## 5. How it travels: open, three candidates

1. **The admin copies it.** The page shows a block of text and a link to the project's issue
   form. Nothing is sent by the server at all; D13 is untouched in the strictest reading.
   Cost: a GitHub account and three clicks, so few will do it.
2. **The core sends it** on the admin's yes, to an endpoint of ours, that one row, that once.
   Cost: an endpoint to run and guard against invented rows; the README's promise needs a
   sentence added.
3. **Through Connect**, for servers that use it, on the admin's yes. Same as 2 with an existing
   sign-in to rate-limit by; servers without Connect fall back to 1.

Recommended: 1 now, since it needs no service and proves whether the rows are useful; 3 once
there are more servers than the owner can read reports from.

## 6. What comes in is not trusted

A row enters the registry by a commit, read by a person. A type is taken up when two servers
agree, or one server and the lead's own device. This holds for every transport.

## Questions for the owner

1. Is the device type of §1 coarse enough, and is the model code acceptable in it?
2. Are §2's three measures the right first set, or start time alone to begin with?
3. The numbers of §4 (5 starts, outside the spread 5 times in a row) are the lead's. Agreed?
4. Transport: candidate 1 first, as recommended?
5. Does the always-on local record of §2 need its own admin switch, though nothing leaves?
