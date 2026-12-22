> **ABOUTME:** The naming standard for whatever crosses a seam between Orpheum's systems (SQL, Go,
> the API's JSON, the node protocol, TypeScript, browser storage, log keys): one stem per concept,
> one meaning per word, the unit in the name. The language standards defer to it at a seam.

# Naming across the seams

Decided by D783, from the audit
[naming-audit-2026-12-21.md](../design/research/naming-audit-2026-12-21.md), whose finding ids
(A1, W1, H1, S1, N1, K1) the rules below cite. Inside one language, [go.md](go.md) §3,
[typescript.md](typescript.md)'s Naming and [sql.md](sql.md) §1 still govern; where a name crosses
a seam, this file wins.

## 0. A name is understood without its context

Above every rule below (the owner, 2026-12-22, D784 §4): a reader who sees a name alone, in a
column, a JSON key, a setting form or a log line, knows what it holds and what kind of value it is,
without opening its declaration ([go.md](go.md) §3). The rules below are the mechanical part of
that test, never a way past it: a name they produce that a reader would misread (`soundRange`, which
reads as a number, for a choice of three modes) is wrong, and is put to the owner.

## 1. One concept, one stem

A concept that crosses a seam has one name, its **stem**, made of whole words. Each side spells the
stem in its own case and changes nothing else.

| Side | Form | Example |
| --- | --- | --- |
| SQL column | `snake_case` | `limited_network_cap_kbps` |
| Go identifier | `PascalCase` / `camelCase`, Go's initialisms (`ID`, `URL`) | `LimitedNetworkCapKbps` |
| JSON key, nodeproto key, TypeScript, log key | `camelCase`, an initialism as a word (`Id`, `Url`) | `limitedNetworkCapKbps` |
| A key that is data in a column: a setting key, a preference axis (S9) | `camelCase` | `limitedNetworkCapKbps` |
| Browser storage key | `orpheum.<area>.<stem>` (§6) | `orpheum.dataCap.limitedNetworkCapKbps` |
| TypeScript constant naming a storage key | `<stem>Key` | `limitedNetworkCapKbpsKey` |

The map is mechanical: split the stem at its case boundaries, lower-case, join. A rename at a seam
(`json:"size"` on `SizeBytes`, H12) needs a reason beside it: another program's format, or a field
kept for an old reader.

A key renamed in a file a service keeps on disk is read once under its old name, as a browser
storage key is (§6): the strict decoder passes over a key it does not know (D456 §6), so without
that reading the value silently reads as absent, its zero, with no error to show it (D783 §7, as
D786 §7 corrects it).

**Enforced by:** tagliatelle (the JSON key's case); `TestArch_WireFieldsKeepTheirGoName` (a `json`
tag is its field's name in camelCase, or carries a `Wire name:` reason); otherwise review.

## 2. A word means one thing in the whole system

| Word | Means | Not |
| --- | --- | --- |
| `user` | a signed-in account (D416) | `person` |
| `person` | a credited actor | a user |
| `device` | one browser profile or one app install, as the `device` table and `orpheum.session.deviceId` mean | a disk, a machine |
| `disk` | a node's storage device (`disk_key`) | `device` |
| `node` | a media machine | `machine` |
| `core` | the server | |
| `route` | how a playback's bytes go, in one vocabulary (§5) | a WebRTC pair's kind |
| `connectionWay` | a WebRTC pair's finer kind (`directIpv6`, `relayed`, …) | `path` |
| `path` | a file's path | a connection's way, a request line |
| `rung` | a place on the quality ladder; its rate is `…Kbps` | `level`, a bare `quality` |
| `loudness` | a sound level 0–1 | `level` |
| `logLevel` | a log record's level | `level` |
| `session` | always qualified: `togetherSession`, `signInSession` | bare |
| `invitation` | a sign-up offer | `invite` |
| `link` | a shareable URL | an invitation |
| `durationMs` | a length measured from the file | `lengthMs` |
| `runtimeMs` | a length a catalogue states | |

A new word that two sides share is added to this table in the commit that adds it. A sense retired
by a rename goes in [retired-names.md](../retired-names.md). **Review-only** (agent-failures A8: no
gate reads meaning).

## 3. A quantity carries its unit in its name

The unit is in the name, from the list below, unless the type carries it (`time.Duration`, and
`time.Time`, inside Go).

**The unit is the one the value is realistically worked in** (D784): the smallest step anyone would
set or read it by, not the finest the list holds. A sound's rate is `chunkSoundKbps` (96), an
upload is `serverUploadMbps` (50), an artwork cache `artworkCacheCeilingGib` (20). The list says how
each unit is spelled, not which to use.

| Suffix | Means | Not |
| --- | --- | --- |
| `AtMs` / `_at_ms` | an instant: milliseconds since the epoch, on the server's clock (UTC by construction) | `At`, `_at`, an RFC 3339 string |
| `MonoMs` / `_mono_ms` | a client's monotonic clock (D165) | |
| `Ms` / `_ms` | milliseconds: a duration, or a place in the film (`…PositionMs`) | `Millis`, `Milliseconds` |
| `Seconds` / `_seconds` | seconds, where milliseconds would mislead a person typing the value | `S`, `Secs` |
| `On` / `_on` | a calendar date as `YYYYMMDD` (`released_on`) | an instant |
| `Kbps` / `_kbps`, `Mbps` / `_mbps` | kilobits / megabits per second, 1000 bits / 1000 kilobits | `Bps`, `Kbit`, `Mb` |
| `Bytes` / `_bytes`, `BytesPerSecond`, `Gib` / `_gib` | bytes; a disk's throughput; gibibytes, 2³⁰ bytes | `Gb` for gibibytes, a bare `size` |
| `Share` / `Percent` | a fraction 0–1 / a number 0–100 | a bare `confidence`, `progress` |
| `Count` / `Limit` | a count / the most allowed | |
| `Db`, `Lufs`, `Pixels` | as written | |

- **An instant is `…AtMs` everywhere it is a number** (D783 §2): a column, a wire key, a setting
  key, a storage key, a log key. The suffix leaves room for an instant held more finely to say its
  own unit. Inside Go a `time.Time` is `…At`.
- **Never an instant as a string on the wire** (H6), and never a place in the film named `At` (H7):
  `framePositionMs`, not `frameAtMs`.
- **One unit per family of settings** (S12). A cadence is `…Ms` unless a person types it.
- **Inside a program a side may hold another unit** (the player's seconds), converted at one place
  and named for the unit it holds.
- **`BitRate` is two words** (`bitRateKbps`), as ffprobe's `bit_rate` (H13).

**Enforced by:** revive `time-naming` (no unit on a `time.Duration`); `TestArch_WireUnitsAreInTheirNames`
(a unit word in a field's `doc:` tag with no unit in its name); `TestArch_WireInstantsAreAtMs` (an
integer instant on the wire not ending `AtMs`; a `time.Time` with a `json` tag); otherwise review.

## 4. A boolean is a predicate

From one list on every side: `is`, `has`, `can`, `should`, `was`, `did`, `will`, `needs`,
`allows`, `shows`, `may`. It holds for JSON keys, query parameters, preference axes, setting keys
and storage keys too (H15, S10, K4). A boolean in storage is `"1"` or absent.

**Enforced by:** `@typescript-eslint/naming-convention` (TypeScript); otherwise review.

## 5. An enumeration has one vocabulary

A Go type with constants, which the TypeScript union is generated from, never written twice (H1).
Its values are camelCase words. A word another program defines (an FFmpeg encoder, a codec's
profile) is kept as that program spells it and said to be its (H17). A word for "the rest" is
`unknown…` or `other`, chosen once per vocabulary.

**Enforced by:** exhaustive ([go.md](go.md) §6); the generator; otherwise review.

## 6. A browser storage key

`orpheum.<area>.<stem>`: the area one word from a short list (`session`, `together`, `sound`,
`debug`, `dataCap`, `loader`, `cast`, `sdk`, …), the stem the server's name where the key holds a
copy of a server value (A1, A2). Its constant is `<stem>Key` (K1), and dots only (K3). Its comment
says *this browser* where the scope matters. The registry of keys is `client-keys.ts`
([page-state.md](page-state.md)).

A renamed key is read once under its old name: the new code moves an old key's value to the new
key and removes the old, and the mover is removed after one release (D783 §5).

**Enforced by:** `make check-storage-keys` (constant and key; dots only).

## 7. A log key

The JSON stem of what it holds: ids `<thing>Id` ([go.md](go.md) §10), durations `…Ms`, instants
`…AtMs`, one key per concept (`tookMs`, `waitedMs`, K7), and never one key for two things on one
line (K6). A reason the code chose is `reason`, an error `err`; the other free-text keys fold into
them where they mean the same (K10).

**Review-only.**

## 8. A translation key follows the field it labels

`system.wrongLinkSecrets` labels `wrongLinkSecretsLastHour` (A3). **Review-only.**
