# Withdrawing a release: research and a proposal (2026-12-25)

The owner asked (2026-12-25), after v0.10.0: *"I want a proposal for withdrawing a release. It's fine
if it requires something that we build into next release. This needs to be researched properly
before a proposal is made, including consulting expert opinion."* This is that proposal. Nothing in
it is decided; §6 lists the owner's questions. The sources behind §2 and §3, with their quotes, are
in [release-withdrawal-2026-12-25-sources.md](release-withdrawal-2026-12-25-sources.md).

## 1. What we have today

- **The release record** (`discovery/release`, security-updates.md Part A,
  [D393](../../decisions/working-notes.md#d393--the-root-key-design-corrected-by-its-audit-two-tiers-of-single-keys-a-separate-publisher-root-user-verified-signatures-versioned-formats)
  §2) is signed by the publisher root. Its `(root-version, sequence)` only rises: a core refuses a
  record at or below the one it holds, and another record of the same sequence
  (`internal/core/discovery/release.go`). It expires a month after it is issued; past that a core
  keeps it and says it cannot confirm it is current.
- **The writer only moves forward.** `Record.Released` refuses a version older than `latest`
  (`ErrOlder`) and a new digest for a version already named (`ErrDigestChanged`). There is no
  command that withdraws anything.
- **A core is told of its own version alone** (`Record.For`): the latest when it is newer than the
  core's own, and a security fix its version lacks (`pending`), which raises the admin's banner.
- **The bootstrap installs `latest`.** A new household's install reads the record's `latest` line
  and its `image` digest with `awk` (`cmd/discovery-sign/bootstrap.sh`).
- **Auto-install is not built** (security-updates.md Part C). Its 24-hour hold is:
  `Release.MayInstallAutomatically`, which restarts its clock whenever the latest a core knows
  changes (`LatestSince`).
- **A migration keeps the database it replaces.** The store's migration runner keeps a snapshot
  before it migrates, those copies are never pruned, and a restore can take one
  ([D181](../../decisions/working-notes.md), D305 §2; `internal/core/backup/doc.go`).
- **The format is extensible.** A line a schema does not know is skipped, so an older core reads a
  record with new kinds of line; a line whose name carries the critical mark is refused instead
  (`discovery/trust/format.go`).

So today a bad release can only be answered by a quick next release, or by the admin restoring a
backup by hand. Nobody who has not installed it yet is stopped from installing it.

## 2. What others do (research, 2026-12-25)

Every system studied withdraws by **publishing newer state**, never by reverting or deleting old
state:

| System | What "withdrawn" means | The artifact | Those who already have it |
| --- | --- | --- | --- |
| TUF | Newer, higher-versioned metadata that no longer lists the target | Spec silent | Spec silent |
| Go `retract` | A higher release's `go.mod` names the bad versions, with a reason | Kept | Warned by `go list -m -u`; never upgraded to it |
| PyPI (PEP 592) | A `yanked` mark, with an optional reason, in the current index | Kept; exact pins still work | Untouched; warned at install |
| Cargo `yank` | Removed from the index | Kept | Lockfiles keep working |
| npm | `deprecate` with a message; `unpublish` restricted after left-pad | Kept (deprecate) | Warned at install |
| Sparkle | The item dropped from the appcast; a higher fix marked critical | The publisher's | Nothing; Sparkle refuses a downgrade "for security reasons" |
| Google Play / App Store | Halt or pause a staged rollout | Kept | "Remain on that version"; ship a fix |
| Home Assistant OS | The release removed from the stable channel, a fix released after | Not stated | Not stated |
| OSV advisories | A `withdrawn` timestamp, the reason in the summary, the entry kept | Kept | n/a |

Sources and quotes: the sources file, §1.

## 3. What the experts say

Expert writing does not treat "a publisher withdraws a release from a signed, anti-rollback update
system" as its own problem. The answer has to be built from what they do say:

- **Withdrawal is a newer statement, never the old one again.** TUF's whole defence against
  rollback and freeze attacks is that a client never accepts metadata older than it has seen, and
  that metadata expires. TUF revokes by signing *newer* metadata that no longer contains what is
  revoked, and allows signed metadata that offers nothing. An attacker cannot sign a higher record;
  the publisher can, so a withdrawal carried by the next sequence keeps every protection we have.
  (The TUF specification and security pages; Cappos et al., CCS 2008.)
- **Stop the bleeding first.** Google's SRE book: "Stop the bleeding, restore service, and preserve
  the evidence for root-causing." A withdrawal must be quick to make, and must not wait on CI.
- **Stage, bake, and be able to pause.** The SRE workbook's canarying and CrowdStrike's own
  root-cause analysis of July 2024 both ask for rings, bake time, a way to pause or roll back, and
  *tested* rollback. Our 24-hour hold is a time-only canary; it helps only if someone can act during
  it.
- **Never delete.** npm after left-pad: "Unrestricted un-publishing caused a lot of pain"; restoring
  the deleted version took a backup. Withdraw by marking; keep the artifact and the record.
- **Roll forward once a one-way migration has run.** Fowler's expand/contract makes the contract
  step the point of no return; practitioners write a corrective migration rather than an undo.
  Going back across a migration means restoring the copy taken before it.
- **Don't casually undo security.** Microsoft limits Known Issue Rollback to non-security fixes,
  because "older code is typically more vulnerable".
- **One canonical, timestamped notice**, through a channel that does not depend on what broke
  (Mozilla, the 2019 add-on certificate expiry).

Where they disagree: revert (SRE, CrowdStrike) or roll forward (migration practice); and who
controls timing, the vendor or the operator (CrowdStrike concluded customers should choose).

**Not found:** any writing by TUF's authors on publisher-initiated downgrade or recall; readable
bodies of the CCS 2010 and Mercury papers' recovery sections; primary sources for Apple, Ubuntu,
Debian, Synology, Ubiquiti, Plex, Chrome and Firefox's own update blocking. The sources file, §2 and
"Not tried", has the full list.

## 4. Proposal

### 4.1 A withdrawal is the next signed record

The owner withdraws `v<x>` by signing a record of the next sequence that:

1. **adds `withdrawn <version> <time> <why>`**, the time RFC 3339 UTC and the reason one line of at
   most 280 bytes, as a security summary is (OSV's shape);
2. **moves `latest` to the newest release not withdrawn**;
3. **keeps the withdrawn release's `image` line**, so its digest still never changes and a core still
   detects equivocation (npm's lesson: mark, never delete).

The writer gets `release-record --withdraw <version> --why "<one line>"` and `--restore <version>`
(PyPI's unyank: a mistaken withdrawal is undone by the next record). It refuses to withdraw the only
release, and refuses to release a withdrawn version again: a fix always takes a new version, so
v0.10.0 withdrawn is fixed by v0.10.1. `ErrOlder` counts withdrawn releases, so a version number is
never reused. Signing is the owner's usual `ssh-keygen -Y sign` and `discovery-sign check`; no CI
run, no image, so a withdrawal is minutes from the owner's decision.

### 4.2 What it does with the cores already in the field

Moving `latest` back works with every core from v0.10.0 down, and with the bootstrap, unchanged:

- a core **below** the withdrawn release is offered the newest good one instead, or nothing; an
  update not yet installed by hand is no longer suggested;
- a **new install** gets the newest good release, because the bootstrap reads `latest`;
- Part C's **auto-install, when built, never installs it**: `latest` changed, so the 24-hour hold
  starts again for whatever `latest` now is.

These cores skip the `withdrawn` line, so a core **on** the withdrawn release learns nothing: its
`latest` is older than itself and `For` tells it nothing. Only the next release can tell it.

### 4.3 Built into the next release: the core on a withdrawn release says so

- `Record.For` also tells a core that its own version is withdrawn: when, why, and the newest
  release not withdrawn, newer or older.
- The admin sees a banner on every page, as for a pending security fix (security-updates.md Part
  B): "This version, v0.10.0, was withdrawn on <date>: <why>." Then, by case:
  - **a newer good release exists:** the update command, as the security banner gives (roll
    forward, which every source prefers);
  - **only an older one exists, no migration in between:** the command for that older release,
    which then runs as it did;
  - **only an older one exists, across a migration:** going back needs the copy the migration kept,
    and loses what was written since. The banner says so and links the How to update page's steps
    for it; it does not offer a one-press downgrade. Most often the right advice will be "a fix is
    coming; stay on it".
- **The core never goes back by itself**, not even when Part C is built. Every system studied
  refuses an automatic downgrade; ours would also undo migrations and, for a security release,
  security fixes.
- The release record says whether a release crossed a migration: a `migrates <version>` line the
  writer adds from the release's migrations, so the banner's case is decided by the record, not
  guessed.

### 4.4 Optional: a pause for auto-installs (for Part C)

Mozilla's update server can serve "no update" to a channel. When Part C is built, a `hold` line in
the record would stop every auto-install until a later record drops it, without naming a version:
the owner's brake while they find out whether a release is bad. Proposed for Part C's build, not
now.

### 4.5 Optional: a shorter expiry

A core that cannot reach any place serving the record goes on believing the last one it took for up
to a month (freeze). TUF's answer is a short-lived, frequently re-signed timestamp. Ours would mean
the owner re-signing often, by hand, with a key that needs a touch: a cost to weigh when Part C is
built, not before.

### 4.6 The owner's runbook (once built)

1. Decide the release is bad. Write the reason in one line, for an admin to read.
2. `go run ./cmd/release-record --record <file> --withdraw v<x> --why "<the line>"`.
3. Sign it and check it, as at a release (docs/users/discovery-signing.md).
4. Publish it, as at a release.
5. Say it on the releases page and to the testers: the one canonical notice.
6. Release the fix as v<x+1>, as any release.

### 4.7 What it costs

- The writer: one command, its tests. Small.
- The core: one more field in what it is told, the banner's three cases, a `migrates` line. Medium.
- Nothing new to sign with, nothing new to host, no new dependency.
- What it does not do: reach a core of v0.10.0 or older that already installed the bad release
  (they get only the next release's offer), or a core cut off from every place serving the record.

## 5. Why not the alternatives

- **Delete the release, or its image.** Breaks installs pinned to its digest, and destroys the
  record that equivocation is detected against (npm, left-pad).
- **Re-sign an older record.** Refused by every core, by design: that is the rollback attack.
- **Push a downgrade.** Undoes migrations and possibly security fixes; refused by Sparkle, never
  done by Go, PyPI, Cargo, npm or the app stores.
- **A feature switch in the record** (Microsoft's Known Issue Rollback). Useful only where the bad
  behaviour sits behind a switch; a different mechanism, for another day.

## 6. Questions for the owner

1. **The shape (§4.1–4.3):** a `withdrawn` line, `latest` moved back, the image kept, and a banner
   on the withdrawn release from the next release on. Agreed?
2. **The banner:** the same rules as a pending security fix's (every page, admins only, snoozed for
   a day, never dismissed while it stands)?
3. **Going back across a migration (§4.3):** say it and link the steps, never one press. Agreed, or
   should the core offer the restore itself?
4. **§4.4 and §4.5:** leave them for Part C's build?
5. **Consulting experts directly:** the writing studied does not address a publisher's withdrawal.
   Should I ask the TUF maintainers (their public forum) whether they see a flaw in §4.1? That
   publishes the question, so it is your call.

### The owner's answers (2026-12-25)

1. *"yes"*: the shape is agreed.
2. Asked how the security banner is surfaced; answered, open.
3. *"Are you talking about backing out of a migration automatically? I'm not comfortable with that,
   as we could cause even more damage."* Nothing here backs out a migration by itself; the question
   was whether the core should offer a restore on a press, or only say it. Open.
4. *"I thought we hadn't built automatic installs yet?"* Right: §4.4 and §4.5 are for Part C's
   build. Open.
5. *"no"*: no expert is asked directly.

Decided as D852, with the advice the owner gives at each withdrawal (decisions/working-notes.md).

## Not tried

- No reading of TUF's implementations (python-tuf, go-tuf) to see what a client does in practice
  when a target disappears.
- No primary sources for Apple, Ubuntu, Debian, Synology, Ubiquiti, Plex, Jellyfin, Chrome, or
  Firefox's blocking of a bad build (fetches refused or not attempted).
- The CCS 2010 ("Survivable Key Compromise") and Mercury papers' recovery sections were not
  readable; their views are not represented.
- No expert was asked directly (§6, question 5).
- Nothing here was built or tested; §4.2's claims about existing cores rest on reading
  `Record.For`, the core's record selection and `bootstrap.sh`, not on a run.
