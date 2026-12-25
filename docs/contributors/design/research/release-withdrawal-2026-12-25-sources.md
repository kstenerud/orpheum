# Withdrawing a release: the sources (2026-12-25)

The research notes behind [release-withdrawal-2026-12-25.md](release-withdrawal-2026-12-25.md),
gathered 2026-12-25 by two research passes. Most pages were read through a summarising fetch tool,
so a quote is as that tool returned it: check it against the page before a decision rests on its
exact words. Each pass marks its own inferences as such.

## 1. Mechanisms: how ecosystems withdraw a published release


Research only, gathered 2026-12-25. Every claim cites its URL. "Not answered" means the source I read did not say. Pages were read through a summarising fetch tool, so quotes are as that tool returned them; re-check a quote before relying on it in a decision record.

### Summary table

| Mechanism | Artifact stays downloadable | Already-installed clients | Signed / who | Interaction with rollback / expiry |
| --- | --- | --- | --- | --- |
| TUF | Spec silent; consistent snapshots keep old files by hash | Spec silent | Targets-role keys | No target revocation defined; version numbers never decrease |
| Uptane | Not addressed | Not addressed | Director/Image repos | Only key revocation; release counters stop rollback |
| Go `retract` | Yes | Warned by `go list -m -u` | Module author, via a new, higher version | Retraction only works from the `@latest` version |
| PyPI yank | Yes | Pins still work, with a warning | Not specified in PEP; Warehouse per release | Reversible (unyank) |
| Cargo yank | Yes | Lockfiles keep working | Not stated on pages read | Reversible; not for security |
| npm deprecate / unpublish | Deprecate: yes. Unpublish: no, but restricted | Deprecate: warning on install | Maintainer | Version numbers never reused |
| Sparkle | Up to the publisher | Nothing; no downgrade | Appcast signing | Refuses apparent downgrades |
| Google Play halt | Yes | Keep the update | Developer | No rollback; ship a fix |
| App Store pause | Yes | Not addressed | Developer | Pause up to 30 days total |
| Mozilla Balrog | n/a | Not covered in sources read | Release engineering | Rules serve a chosen release |
| Home Assistant | Removed from stable channel | Not answered | Maintainers | Replacement release follows |

### 1. TUF (The Update Framework)

Spec: https://theupdateframework.github.io/specification/latest/

- **No per-target revocation.** The spec defines no way to revoke a single target. The only revocation it names is of delegations ("Any delegation can be revoked at any time", section 2.1.2) and of keys, by root rotation (section 6.1).
- **A disappearing target is not specified.** The spec does not say what happens when a target is dropped from targets metadata. If no metadata describes a requested target, the client aborts and reports there is no such target (section 5.7, steps 1-2). A targets object may have no entries, which "can be used to indicate that no target files are available" (section 4.5).
- **Snapshot guards against silent removal of metadata files.** In snapshot checking, listed targets-metadata versions cannot decrease and listed targets filenames must persist (section 5.5, step 5). That protects whole metadata files, not entries inside a targets file.
- **Rollback.** Metadata versions are integers above zero, and "Clients MUST NOT replace a metadata file with a version number less than the one currently trusted" (section 4.3, VERSION). A new timestamp must have a higher version than the trusted one (section 5.4, step 3.1).
- **Freeze.** "Clients MUST NOT trust an expired file" (section 4.3, EXPIRES). The timestamp is "frequently re-signed to limit the amount of time a client can be kept unaware" (section 4.6). An expired timestamp or snapshot aborts the cycle and reports a possible freeze attack (sections 5.4 step 4, 5.5 step 6).
- **Key compromise recovery.** If timestamp or snapshot keys were rotated, clients delete their trusted timestamp and snapshot files to recover from fast-forward attacks (section 5.3, step 11). Compromise of a threshold of root keys needs out-of-band recovery (section 2.1.1).
- **Consequence for withdrawal (my reading).** In TUF the way to withdraw is to publish new, higher-versioned signed metadata that omits or changes the target. Version monotonicity is never broken. What the client then does (offer nothing, keep what is installed) is the client's choice; the spec does not decide it. Already-installed clients: not answered by the spec.

### Uptane

Spec: https://uptane.org/docs/2.1.0/standard/uptane-standard (first 100,000 of about 104,000 characters read)

- No recall or image-blacklisting mechanism. The only explicit revocation is of keys, distributed in root metadata (section 5.2.2).
- Removing an image from metadata is not addressed. With no targets metadata for an image, the ECU must "abort the update cycle and report that there is no such image" (section 5.4.3.3).
- Rollback is defined (section 4.3.3). Release counters "can be used to prevent rollback attacks even in cases where the Director repository is compromised" (section 5.2.3.1.1). An image's counter in the latest metadata must not be lower than in the previous metadata (sections 5.4.3.4 step 5, 5.4.4.2 step 10.3).
- Freeze is defined (section 4.3.2) with expiry checks on root, timestamp, snapshot and targets.
- The word "downgrade" is not used.
- Relevance: a recall must be expressed as newer signed metadata. Uptane adds nothing beyond TUF here.

### 2. Go modules: `retract`

Source: https://go.dev/ref/mod#go-mod-file-retract

- **Meaning.** "A `retract` directive indicates that a version or range of versions of the module defined by `go.mod` should not be depended upon", for a version "published prematurely or a severe problem was discovered after the version was published."
- **How published.** The author adds `retract` to `go.mod` and publishes a new version containing it. "The new version must be higher than other release or pre-release versions; that is, the `@latest` version query should resolve to the new version before retractions are considered." The go command reads retractions from the version shown by `go list -m -retracted $modpath@latest`. A version may retract itself; then `@latest` resolves to a lower version.
- **The withdrawal is itself a later release, so it is monotonic.** Only the `go.mod` at the version `@latest` resolves to applies. Retractions in an older `go.mod` do not take effect until a higher version carries them.
- **Still downloadable: yes.** Retracted versions "should remain available in version control repositories and on module proxies to ensure that builds that depend on them are not broken." The page describes no proxy-side filtering. Builds continue to work, "but users will be notified of retractions."
- **Existing users.** `go list -m -u` prints `(retracted)` for the currently selected version (page example: `golang.org/x/net v0.1.0 (retracted) [v0.2.0]`). `go get` and `go mod tidy` will not upgrade to a retracted version automatically, and `go get` prints a warning for each retracted version it selects. Retracted versions are excluded from `@latest` and `@>=` queries and hidden from `go list -m -versions` unless `-retracted` is given. Nothing downgrades anyone; the user must act.
- **Rationale comment.** An optional comment may be shown in warnings and `go list` output.
- **Who.** The module author, by publishing. The page says nothing about a signature on the retraction itself; I did not read the checksum database docs.
- **Criticism.** Not answered by this page. Limits visible on it: it needs a new higher release to carry the retraction, and it is advisory. The page was read to character 100,000 of about 215,000.

### 3. PyPI yank: PEP 592, with PEP 691 and 700

PEP 592: https://peps.python.org/pep-0592/ ; PEP 691: https://peps.python.org/pep-0691/ ; PEP 700: https://peps.python.org/pep-0700/

- **Meaning.** A yanked file carries a `data-yanked` attribute on its link in the Simple Repository API. It "effectively deletes the file for most users without breaking anyone who has pinned to that exact version." The mark can be rescinded, so clients must handle yank, unyank, yank again.
- **Motivation.** Deleting breaks pinned users. A typical case is a release missing a `python_requires` constraint.
- **Installer behaviour.** Installers must ignore yanked files when the constraints can be met by a non-yanked version, and may refuse them entirely. Suggested: use a yanked file only when it is the sole match for an exact `==` pin (no wildcard) or `===` pin; or only when a lock file names it, never when creating or updating a lock file. Installers should warn when installing one.
- **Reason string.** `data-yanked` may carry an arbitrary string, which tools may show.
- **Mirrors.** May omit yanked files, or include them with the attribute copied.
- **Who.** The PEP does not say who may yank. Warehouse yanks at release level and journals yank and unyank.
- **JSON form.** PEP 691 gives an optional `yanked` field, a boolean or a non-empty reason string; a truthy value means treat the file as yanked under PEP 592. PEP 700 does not mention yanking in the text read; it adds `versions`, `size` and `upload-time`.
- **Already-installed.** The PEP covers resolution only; installed environments are not touched. Not answered further.
- **Known problems.** The PEP lists none.

### 4. Cargo, npm

### Cargo yank

Sources: https://doc.rust-lang.org/cargo/commands/cargo-yank.html ; https://doc.rust-lang.org/cargo/reference/publishing.html#cargo-yank

- "The yank command removes a previously published crate's version from the server's index. This command does not delete any data, and the crate will still be available for download via the registry's download link."
- "Cargo will not use a yanked version for any new project or checkout without a pre-existing lockfile, and will generate an error if there are no longer any compatible versions." Existing lockfiles are unaffected. `--undo` reverses it.
- Design intent: "One of the major goals of crates.io is to act as a permanent archive of crates that does not change over time, and allowing deletion of a version would go against this goal." Publishes are permanent: "The version can never be overwritten, and the code cannot be deleted."
- Explicitly not a security tool. For vulnerabilities, RustSec "is typically a less disruptive mechanism to inform users and encourage them to upgrade." For leaked credentials, "yanking cannot stop further spreading", so revoke them.
- Who may yank: not stated on these pages. The crates.io policies page (https://crates.io/policies) returned no readable text, so policy is not confirmed.
- Warnings to existing users: none described. Not answered.

### npm deprecate vs unpublish

Sources: https://docs.npmjs.com/policies/unpublish ; https://blog.npmjs.org/post/141577284765/kik-left-pad-and-npm

- **Unpublish policy.** Within 72 hours of publishing, allowed if no other packages depend on it. After 72 hours, all must hold: no public dependents, under 300 downloads in the last week, and a single owner or maintainer. Version numbers are never reusable. Unpublishing cannot be undone. If every version is unpublished, no new version of that name for 24 hours.
- **Deprecate.** `npm deprecate <pkg>@<version> "<message>"` "allows the package to be downloaded but publishes a clear warning message" on install and on npmjs.com. Deprecating a whole package removes it from search.
- **Why the policy changed.** On 22 March 2016, after a naming dispute, the author unpublished `kik` and 272 other packages, breaking many projects including `left-pad` for about 2.5 hours. npm said it would "make it harder to un-publish a version of a package if doing so would break other packages", and replace fully unpublished packages that have dependents with a placeholder that blocks immediate adoption of the name.
- Already-installed: a deprecation warns at install time; installed trees are not changed. Not answered further.

### 5. Sparkle (macOS)

Sources: https://sparkle-project.org/documentation/publishing/ ; https://sparkle-project.org/documentation/ ; https://github.com/sparkle-project/Sparkle/blob/2.x/CHANGELOG ; one third-party issue found by search (weaker): https://github.com/withmarfa/marfa-browser/issues/206

- **Official docs do not cover removing an item or downgrading.** Both documentation pages say nothing on pulling a bad update. The documentation page requires an incrementing `CFBundleVersion`.
- **No downgrade.** CHANGELOG, 1.5.0-beta6: "For security reasons, Sparkle will refuse to install updates which appear to "downgrade" the app." So deleting an appcast item only stops new offers; people already on the bad build cannot be moved back. (That deletion leaves them in place until a higher version ships is the search summary's reading of third-party reports, not a Sparkle statement.)
- **Critical updates.** Shown "more promptly" and the user cannot skip them; phased rollouts do not apply to them (publishing page). CHANGELOG 2.0.0: critical and informational-only updates can be chosen by app version (#1862). 1.17.0: skip buttons are disabled for critical updates.
- **`minimumAutoupdateVersion`.** Oldest version that may update silently; older versions always see the update dialog.
- **Phased rollout.** A hardcoded 7 groups, each getting the update one interval after the previous, measured from `pubDate`. Whether a phased rollout can be halted: not covered by the pages.
- **`generate_appcast`.** Since 2.3.0 it removes updates no longer needed from the generated feed (CHANGELOG).
- **Pattern.** Fix forward with a higher version, marked critical for older builds, and drop the bad item.

### 6. Staged rollout halts

### Google Play

Source: https://support.google.com/googleplay/android-developer/answer/6346149
- Halting means "no additional users will receive the app version in your existing staged rollout." Users who already received it "will remain on that version." The page offers no revert to the prior version; its fix is "create and roll out a new release with a fixed app bundle."

### Apple App Store

Source: https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases/
- Pause Phased Release; "you may pause the release for up to 30 days, with no limit on the number of pauses", the 30 days being a total. Resuming "will pick up on the day it was left off."
- "Apps and app updates in phased release can be manually downloaded from the App Store by anyone at any time", so a pause does not stop those who ask for it.
- Already-updated users and rollback: not addressed. Removing from sale ends the phased release for that version.

### Firefox / Mozilla

- The Mozilla wiki page was blocked (Access Denied by bot protection), and the Firefox source-docs update page 404'd after redirect. I found no Mozilla page describing a "watershed" block or pulling a released build, and will not claim one.
- What was found: Mozilla's Balrog update server uses per-channel rules; a `NO-UPDATE` rule means "stop all updates temporarily", and for Beta one may "serve the `No-Update` release, or to pin to the last supported beta." Source: https://github.com/mozilla-releng/relengdocs/blob/main/explanations/balrog/os-de-support.rst (written for de-supporting an OS, not for bad releases).
- Takeaway (my reading): the server, not the client, decides which release each channel and platform gets, by a rule that can be changed.
- The Firefox blocklist covers add-ons, plugins, certificates and graphics drivers, not browser builds (secondhand, from a web-search summary).
- Chrome: not researched.

### 7. Self-hosted software

- **Home Assistant OS.** Maintainer reply in a community thread: for OVA image users "the update 13.0 got removed from stable", with a linked pull request "Revert OS to 12.4 on OVA" and "There will be a new release HAOS 13.1 soon." The thread does not give the reason or say what happened to users already on 13.0. https://community.home-assistant.io/t/haos-13-update-not-available/761922 . A search summary also reports HAOS 18.0 "removed from the stable channel", with some users still seeing it offered (https://github.com/home-assistant/operating-system/discussions/4780; I did not open this page). Pattern: a server-side channel record is edited so the update stops being offered.
- Synology DSM, Ubiquiti, Plex, Jellyfin, Docker moved tags: not researched, no sources read. Do not infer anything for them.

### Observations for the proposal (my reading, not source claims)

1. Every mechanism withdraws by publishing newer state, not by deleting history: Go (a higher version carries the retraction), TUF (higher metadata version), PyPI and Cargo (a flag in the current index), Home Assistant (edit the channel record). None lowers a version counter. A withdrawal carried by a record with a higher sequence number fits that pattern.
2. Registries keep the artifact (Go, PyPI, Cargo, npm deprecate) because pinned and locked users must not break. npm's 2016 breakage drove its restrictions.
3. Handling of clients that already have the release is weak everywhere: a warning (Go `list -u`, PyPI install, npm install), or nothing (Cargo, Google Play, Sparkle). No source here auto-downgrades. Sparkle explicitly refuses downgrades for security.
4. Freeze protection depends on short-lived signed metadata (TUF timestamp expiry). A withdrawal that works by removing something, rather than adding a signed statement, cannot be told apart by a client from a freeze or a dropped entry. Flag-style withdrawals keep the fact visible.
5. Gaps I could not fill: TUF behaviour on target removal in practice (the spec is silent); who may yank on PyPI and Cargo; Firefox and Chrome practice; any signed-withdrawal precedent beyond TUF key and delegation revocation.

## 2. Expert opinion


Research notes for a proposal, compiled 2026-12-25. Text in quotation marks was returned by a fetch of the URL beside it. Most fetches went through a summarising tool, so re-check a quote before publishing it. Section 6 lists what I could not find.

### Summary

- No source I found treats "a publisher withdraws a release from a signed, anti-rollback update system" as its own problem. The update-security literature (TUF, Mercury) defends against an attacker presenting old files. It does not discuss a legitimate publisher doing something similar. A withdrawal has to be built from the pieces those sources give: monotonic metadata versions, and newer signed metadata that stops offering a target.
- The reliability literature agrees on the order: stop the spread first, mitigate before diagnosing, and use staged rings with bake time so a withdrawal reaches few installs. It says much less about irreversible schema changes. For those, practitioners prefer expand/contract and rolling forward over rolling the schema back.
- Post-mortems repeat one lesson: the withdrawal must be fast, and it must not destroy the record.

---

### 1. Update-security researchers (Cappos and colleagues, TUF)

### 1.1 TUF on rollback and freeze

Source: https://theupdateframework.io/docs/security/

- Rollback attack: "An attacker presents files to a software update system that are older than those the client has already seen."
- "With no way to tell it is an obsolete version that may contain vulnerabilities, the user installs the software."
- Fast-forward attack (related): the attacker inflates version numbers so later legitimate updates look like "trying to rollback the package to a previous, out-of-date version." Relevance: a record published with a too-high sequence number is hard to recover from, so a withdrawal procedure must never burn sequence numbers by mistake.
- Freeze attack: "An attacker continues to present files to a software update system files that the client has already seen."
- Principle: "Never accepting files older than those that have been seen previously."
- That page never uses "downgrade" or "recall".

### 1.2 TUF specification

Source: https://theupdateframework.github.io/specification/latest/

- Goal: a client cannot be tricked into installing software older than what it "previously knew to be available".
- Timestamp and snapshot: a new metadata version "MUST be less than or equal to" its version in the newer file, and entries "MUST continue to be listed in the new snapshot metadata file". Versions never go backward.
- Root: the new version "MUST be exactly the version in the trusted root metadata (version N) incremented by one".
- Revocation is done by publishing newer signed metadata: "Any delegation can be revoked at any time: the delegating role needs only to sign new metadata that no longer contains that delegation."
- "It is allowed to have a TARGETS object with no TARGETPATH elements. This can be used to indicate that no target files are available." This is the nearest thing in the spec to "withdraw everything": newer, higher-numbered metadata that offers nothing.
- Key compromise: "If less than a threshold of Root keys are compromised, the repository should revoke trust on the compromised keys."
- The fetch tool reported that the spec gives no dedicated procedure for removing target files. That is the tool's statement, not a quote.

Reading: in TUF you withdraw by publishing newer metadata that no longer lists the target. Metadata versions never move backward, so anti-rollback is not violated.

### 1.3 "A Look in the Mirror" (Cappos, Samuel, Baker, Hartman, CCS 2008)

Sources: https://theupdateframework.io/papers/attacks-on-package-managers-ccs2008.pdf and a search summary of it.

- The PDF text was garbled two-column text. The threat model defines "Replay Attack An attacker replays older versions of..." and "Freeze Attack Similar to a replay attack, a freeze attack...".
- Paraphrase only, because I did not get a clean sentence: most package managers will not downgrade an existing package, so a replay attack works only in limited cases. The authors suggest checking the order of timestamps against replay, and an expiration time on root metadata against freeze.

### 1.4 Mercury (Kuppusamy, Diaz, Cappos, USENIX ATC 2017)

Source: https://www.usenix.org/system/files/conference/atc17/atc17-kuppusamy.pdf

- From the garbled abstract: attackers can revert users to older versions, and it is "equally trivial to prevent such" attacks. The paper is about doing so at low bandwidth.
- Section headings "Recovering from a repository compromise" (5.3) and "Securing out-of-date package managers" (5.4) exist. I could not read their bodies.

### 1.5 "Survivable Key Compromise in Software Update Systems" (CCS 2010)

Source: https://theupdateframework.io/papers/survivable-key-compromise-ccs2010.pdf. The PDF did not extract to readable text. No quotes.

### 1.6 The tension between publisher downgrade and attacker downgrade

I found no paper by Cappos and colleagues that addresses a publisher-initiated downgrade, "safe downgrade" or "recall".

My inference, not an expert quote: the client's anti-rollback check is on the signed metadata's sequence, not on which software it points to. A publisher can sign a newer record that points at a fixed or older build without breaking anti-rollback. An attacker cannot, because he cannot sign a higher-numbered record.

---

### 2. Reliability engineering

### 2.1 Google SRE Book, "Release Engineering"

Source: https://sre.google/sre-book/release-engineering/

- Release engineers and SREs develop strategies for "rolling back features that demonstrate problems".
- "A typical canary deployment involves starting a few jobs in our production environment"
- A rollout tool "can roll out a new binary to successive clusters over a period of several hours".
- Cherry-picking: "Bug fixes are submitted to the mainline and then cherry picked into the branch for inclusion in the release." This is the roll-forward route: a fix on the release branch.

### 2.2 Google SRE Workbook, "Canarying Releases"

Source: https://sre.google/workbook/canarying-releases/

- Canarying is "a partial and time-limited deployment of a change in a service and its evaluation."
- It lets the pipeline "detect defects as quickly as possible with as little impact to your service as possible."
- If the canary's error rate is far from the control's, "pause and roll back the deployment, or perhaps contact a human to help troubleshoot the issue."
- Smaller artifacts "make it cheaper and easier to roll back any given release artifact" (the fetch tool's rendering).

Relevance: the 24 h auto-install delay is a time-based canary. The workbook's point is that a canary helps only if someone evaluates a signal during it and can pause the rollout.

### 2.3 Google SRE Book, "Managing Incidents"

Source: https://sre.google/sre-book/managing-incidents/

- "Stop the bleeding, restore service, and preserve the evidence for root-causing."
- In the worked example the first response is to revert: "you decide to revert the servers to the previous release." In the unmanaged version the revert fails and nobody has a plan. In the managed one the result is logged: the scribe "updates IRC to say that this attempted fix didn't work."
- Communications role: "This person is the public face of the incident response task force."

I could not find the exact phrase "roll back first, ask questions later" in Google SRE material. Do not attribute it to them. The substance is the first quote above.

### 2.4 Google SRE Book, "Postmortem Culture"

Source: https://sre.google/sre-book/postmortem-culture/

- "the SRE had the presence of mind to roll back the change immediately" (praised, in an example where tested code still caused a four-minute outage).
- "You can't 'fix' people, but you can fix systems and processes."

### 2.5 Schema migrations: roll back or roll forward

Source: https://martinfowler.com/bliki/ParallelChange.html (Martin Fowler, "Parallel Change", also "expand and contract").

- Expand: "you augment the interface to support both the old and the new versions". Migrate: "you update all clients using the old version to the new version". Contract: "you perform the contract phase to remove the old version".
- The pattern "allows your code to be released in any of these three phases".
- "If the contract phase is not executed you might end up in a worse state than you started"
- The article does not use the word "rollback" (the fetch tool's statement).

Practitioner sources (blogs, not authoritative bodies; known only from one search's summaries, not read in full):
- https://www.tim-wellhausen.de/papers/ExpandAndContract/ExpandAndContract.html: each step can be reversed, but reverting several steps at once is not guaranteed.
- https://blogs.reliablepenguin.com/2025/11/16/database-migrations-without-drama-expand-contract-in-practice: undo migrations are unreliable, so write a corrective migration and keep history forward-only; keep data paths rollback-compatible for a short period.
- https://ifleon.com/blog/zero-downtime-database-migrations: a bad deploy usually means a fix forward, or rolling back only application code to a version that still reads the old column.
- https://scopeforged.com/blog/deployment-rollback-strategies: deploy the contract migration separately, after old code is gone, and document that its rollback is destructive.

Self-hosted evidence: Home Assistant. Search summaries (not read directly) report users forced to roll back after a failed recorder migration (https://github.com/home-assistant/core/issues/127258), a guide advising not to assume an old runtime reverses newer persistent-state migrations, and that on Home Assistant OS "the usual path is to restore a backup made while you were running the version you want back" (https://shop.zimaspace.com/blogs/support-tips/roll-back-home-assistant-safely-after-incompatible-release). The last is the summariser's wording, not a verified quote. I found no Home Assistant release that was formally pulled.

Reading: with a one-way migration the default is to roll forward with a fixed release, and to treat "downgrade" as "restore the pre-upgrade backup". That implies the installer should take, or at least name, that backup before applying such a release.

---

### 3. Post-mortems of pulled or reverted releases

### 3.1 CrowdStrike, July 2024 (channel file 291)

Sources: https://www.crowdstrike.com/en-us/blog/falcon-content-update-preliminary-post-incident-report/ and https://www.crowdstrike.com/wp-content/uploads/2024/08/Channel-File-291-Incident-Root-Cause-Analysis-08.06.2024.pdf

- The update was released at 04:09 UTC and reverted at 05:27 UTC on 19 July 2024 (78 minutes, my arithmetic). Hosts that came online afterwards, or did not connect in the window, were not affected.
- Preliminary report lessons: "Implement a staggered deployment strategy for Rapid Response Content", "starting with a canary deployment", and "Provide customers with greater control over the delivery of Rapid Response Content updates", so customers choose "when and where these updates are deployed". It also adds "content update and rollback testing" to the test plan (the fetch tool's rendering).
- RCA finding 6: "Each Template Instance should be deployed in a staged rollout."
- RCA: "New Template Instances that have passed canary testing are to be successively promoted to wider deployment rings or rolled back if problems are detected."
- RCA: "Promoting a Template Instance to the next successive ring is followed by additional bake-in time, where telemetry is gathered".
- RCA: "Customers can choose where and when Rapid Response Content updates are deployed."
- The widely known fact that the revert did not repair hosts that had already crashed is not stated in the pages I read. I have no source for it here; do not cite it from this file.

Lesson: the vendor concluded it needed rings, bake time, customer control of timing and tested rollback. The revert helped only machines that had not yet taken the file.

### 3.2 Microsoft, Known Issue Rollback

Source: https://techcommunity.microsoft.com/blog/windows-itpro-blog/known-issue-rollback-helping-you-keep-windows-devices-protected-and-productive/2176831

- "When Windows developers code a non-security bug-fix, they keep the old code intact and add the fix." If the fix causes a serious problem, Microsoft changes a policy so the device falls back to the old code at the next reboot.
- It is used only for non-security fixes because "older code is typically more vulnerable or exploitable".
- It lets users "recover from regressions without the risks associated with rolling back critical security protections."
- I did not find Microsoft's wording on pulling a whole cumulative update.

Idea for this project (mine): the signed record could carry a switch that disables a feature, withdrawing a behaviour without moving binaries.

### 3.3 npm, left-pad (2016)

Source: https://blog.npmjs.org/post/141577284765/kik-left-pad-and-npm

- "Unrestricted un-publishing caused a lot of pain."
- "We will make it harder to un-publish a version of a package if doing so would break other packages."
- npm "took the unprecedented step of re-publishing the original 0.0.3." and "This required relying on a backup, since re-publishing isn't otherwise possible."
- "npm needs safeguards to keep anyone from causing so much disruption."

Lesson: withdrawal should hide or mark a release, not delete it.

### 3.4 Mozilla, add-on certificate expiry (May 2019)

Source: https://blog.mozilla.org/addons/2019/05/04/update-regarding-add-ons-in-firefox/

- The problem was an expired certificate that prevented "existing and new add-ons from running or being installed."
- The short-notice fix used another channel: "To provide this fix on short notice, we are using the Studies system", which required Studies to be enabled. The permanent fix came in Firefox 66.0.5 and ESR 60.6.3.
- Mozilla updated one post repeatedly with timestamps and pointed to social media, a support article, a forum thread and a technical write-up. "We are very sorry for the inconvenience caused to people who use Firefox."

Lesson: keep an emergency channel that does not depend on the thing that broke, and one canonical timestamped status page.

### 3.5 Apple, stopping signing of an iOS version

Search results only, from SEO and tool-vendor sites: Apple signs each version for a limited period, after which restores of it are refused; reasons given are encouraging current software and security. I found no Apple primary source and no statement of intent. Do not cite.

### 3.6 Ubuntu and Debian

Fetches of https://wiki.ubuntu.com/StableReleaseUpdates and https://wiki.ubuntu.com/PhasedUpdates returned 404. Nothing found.

### 3.7 Synology, Ubiquiti, Plex

Not searched. Nothing found.

---

### 4. Communicating a withdrawn release

### 4.1 OSV schema

Source: https://ossf.github.io/osv-schema/

- "The `withdrawn` field gives the time the entry should be considered to have been withdrawn,"
- "as an RFC3339-formatted timestamp in UTC (ending in "Z")."
- "If the field is missing, then the entry has not been withdrawn."
- "Any rationale for why the vulnerability has been withdrawn should go into the summary text."

Pattern: a timestamp field plus a reason on the record, which is kept.

### 4.2 GitHub advisories and CVE

The GitHub pages I fetched (the edit-advisory docs, the about-the-database docs, and the advisory-database repository) did not mention withdrawal. The CVE rules page returned only a title. No guidance found on GHSA "withdrawn" or CVE "REJECTED".

### 4.3 In-product notices

Only Mozilla (3.4) and Google's communications role (2.3) bear on this. I found no standard prescribing in-product notices for self-hosted software.

---

### 5. Mapping to the project (my inferences, not expert quotes)

1. Stop offering: publish a new record with a higher sequence number that names the previous good release or a fix. This matches TUF's "sign new metadata that no longer contains" approach and leaves anti-rollback intact.
2. Never delete the old record or artifact (npm).
3. The 24 h delay is a canary. Pair it with a pause action and a signal someone watches (SRE workbook), and let admins choose the delay (CrowdStrike).
4. For servers that already installed it: mark the release withdrawn with a timestamp and reason (OSV), then offer roll-forward to a fix. Offer downgrade only where the migration is reversible or a pre-upgrade backup exists.
5. Keep one timestamped status page (Mozilla).

---

### 6. Not found

- Anything by Cappos and colleagues on publisher-initiated downgrade, "safe downgrade" or "recall".
- Readable bodies of the CCS 2010 paper, the Mercury recovery sections, and a clean text of the CCS 2008 rollback discussion.
- The phrase "roll back first, ask questions later" in Google SRE material.
- Primary sources for Apple, Ubuntu, Debian, Synology, Ubiquiti and Plex.
- GitHub and CVE rules on withdrawn or rejected records.
- A source for CrowdStrike's revert not repairing already-crashed hosts.

---

### Points the experts agree on

- Mitigate first and diagnose after: "Stop the bleeding, restore service, and preserve the evidence for root-causing." (Google SRE)
- Stage releases in rings with bake time and a way to pause or roll back (Google SRE workbook, CrowdStrike's own conclusions).
- Test the rollback path itself (CrowdStrike's "rollback testing").
- Clients must not accept metadata older than what they have seen (TUF, CCS 2008, Mercury), so withdrawal is a newer statement, never a reversion of an old one.
- Do not destroy the record or artifact (npm; OSV keeps the entry and adds `withdrawn`).
- Make schema changes undoable by expand/contract, and treat the contract step as the point of no return (Fowler and the practitioner blogs).
- Keep one canonical, updated, timestamped notice (Mozilla; Google's named communications role).
- Do not undo security fixes casually: Microsoft limits Known Issue Rollback to non-security changes.

### Points of disagreement

- Roll forward or roll back: Google SRE and CrowdStrike treat revert as the quick mitigation. The migration practitioners favour fixing forward once a one-way migration has run. No source I read resolves this for a client-installed product, and Home Assistant users end up restoring backups.
- Revert the artifact or flip a switch: Microsoft's Known Issue Rollback moves no binaries. Google's and CrowdStrike's tooling replaces the artifact. Which suits a small server depends on whether the bad behaviour can be gated.
- Who controls timing: CrowdStrike concluded customers should choose when and where updates land. Apple-style signing windows (weak sources) put the vendor in control of which versions are allowed. These pull in opposite directions.
- How long to keep a bad release restorable: npm moved toward restricting unpublish, but I found no source that says how long a withdrawn artifact should stay downloadable.
- Source quality: the migration-practice and Apple items rest on blog and search-summary material, so they weigh less than the TUF, Google, CrowdStrike, npm and Mozilla items.

## Not tried

Both passes list what they could not read or did not try: §1 "Gaps" in its observations, §2.6
"Not found". Neither pass contacted anyone.
