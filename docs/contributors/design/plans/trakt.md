> **ABOUTME:** The plan for Trakt: each person links their own Trakt account, their plays are
> sent to it, and what they watched there marks what is here, also what is added later.

# Trakt

- **State against the code (2026-12-05):** built, as D610's stages a to c and the resume points (`internal/core/providers/trakt`); the Status below is from before the build.
- **Status:** SKETCH. Decided to be built within the next few batches
  ([D610](../../decisions/working-notes.md)); the stages and the rules are here, the questions
  at the end are the owner's, and nothing is built. An independent audit (2026-12-02) found
  four things that stand in the way of building: "What the audit found" lists them with the
  change each asks, and the design is not PLANNED until the owner has answered them.
- **Depends on:** [play-state.md](play-state.md) (what a play and a watched mark are),
  [identification.md](identification.md) (the ids an item is matched by)
- **Research:** [trakt-support-2026-12-02.md](../research/trakt-support-2026-12-02.md).

## What a person meets

1. **Link.** In their own settings, Trakt: a code and trakt.tv's address to type it at. Once
   linked, the card names the Trakt account, says what is sent and what is read, and offers
   *Unlink* (no *Bring in what I watched before*: stage c reads it with no button, below). The line Trakt asks for is shown there: Orpheum uses Trakt but
   is not endorsed or certified by Trakt.
2. **Watch.** A film or an episode played here, on any device, appears at Trakt as it plays and
   as watched when it is finished.
3. **Elsewhere.** What they mark watched at Trakt (a film seen at the cinema) is watched here
   too: within the hour for what the library has, and as it is added for what comes later.

## The stages

| Stage | What | Needs first |
| --- | --- | --- |
| a (built) | Link: the `trakt` provider and its client, the device-code flow, refresh, revoke; a token per person, sealed; the settings card | the project's Trakt app and the privacy page (the owner's) |
| b (built) | Plays out: a scrobble at start, pause, seek and stop, by the item's own ids; a queue while Trakt is down | a |
| c (built) | Watched in: Trakt's watched, history and resume points, on a schedule and as each item is added | a, and the play count |

Two-way sync (an unmark sent either way), ratings, the watchlist and lists are not in this plan.

**Stage a is built** (2026-12-04; `internal/core/providers/trakt`, its doc.go names the tests;
VQ464 walks it against the real Trakt). What differs from the table, or was chosen where the plan
is silent, each the owner's to change:

- One package, `providers/trakt`, with no provider service or job: a link is polled and refreshed
  by its own one-second tick in the server's loops.
- A started link and how one ended are held in memory alone: a restart forgets a code not yet
  entered, and the person starts again. One per person; a new start replaces it.
- A poll's 429 lengthens the interval by 5 s; 420 is read as the account's limit of connected apps
  (not verified against Trakt).
- A refresh sends no client secret (the app has none) and is sent within a day of the token's
  expiry, again after 10 minutes when Trakt fails; one Trakt refuses marks the link "link again".
- Unlink deletes the link whatever Trakt answered to the revoke, and says when Trakt did not
  revoke it; while the admin has Trakt off it deletes without revoking. Removing a person unlinks
  them first.
- The switch is the setting `shouldUseTrakt`, on from the start, in the Metadata section; both
  built-in roles were given `linkTrakt` by migration 0106.
- The card polls at the screens' background pace, so a linked code shows within that pace.
- The privacy page's `traktSends` and `traktToken` describe stages b and c; stage a sends Trakt
  nothing a person watched and reads only the account's name.

**Stage b is built** (2026-12-04; `internal/core/providers/trakt/scrobble.go`, the doc.go names
the tests; VQ465 walks it against the real Trakt). It follows the audit's changes 1, 2 and 4 and
the owner's answers. What differs from the table, or was chosen where the plan is silent, each the
owner's to change:

- No seek is sent: Trakt has none (finding 8). A start is sent for a play's start, a pause for its
  pause, finish or end.
- What is still to send is worked out from the play log and the watched marks, as finding 1
  proposed. Only a stop is kept to send after an outage or a restart (`trakt_sent`, migration
  0107: a person's titles and the watched time Trakt was told). A start or a pause is sent once,
  as it happens; while Trakt fails for a person, or across a restart, it is dropped.
- A stop is sent once a title became watched here by playing (D615 §3), with the person's real
  progress, never under 80 (the owner, 2026-12-04: *"give the real progress (at least 80)"*): their
  position in the title's file they read last, as a share of its length, read as the stop is sent;
  80 where it is not known. Since stage c a mark's source is a column (`work_watched.source`), and
  only a last watch by playing is sent. Marks made before linking are not sent; marks made since
  linking under stage a are (the owner, 2026-12-04: leave as built).
- A rewatch is sent as any play: a start and pauses, and once it is watched again here, another
  stop (the owner, 2026-12-04: *"whichever is the more efficient way"*; chosen as the least work
  beside the play count: a stop is due whenever the last watch by playing is not the one Trakt was
  told). A file filed as several titles sends no start or pause.
- A pause is sent for unattended watching too; only its watched mark is withheld, by the playback
  package.
- While the admin has Trakt off, what is played and marked is passed over, never sent later.
- Sending runs in the link's own one-second tick: a write a second per person, at most 8 a tick.
  A refused token marks the link "link again"; any other failure waits a minute, doubling to an
  hour; a 429 waits what Trakt says. A 404 (Trakt knows no title by the ids) is not tried again.
- A role losing `linkTrakt` does not stop sending for a link already made.
- A refresh keeps when the person linked.
- The privacy page's `traktSends` and `traktToken` were made true by stage c.

**Stage c is built** (2026-12-04; `internal/core/providers/trakt/watched_in.go` and `history.go`,
the doc.go names the tests; VQ466 walks it against the real Trakt), with the play count below.
Resume points were added after (the owner, 2026-12-04: "A Trakt resume point is taken only where
there is no position here, or the one here is older"; `resume_in.go`; VQ468). What differs from
the plan, or was chosen where it is silent, each the owner's to change:

- No *Bring in what I watched before* button: a link reads the person's whole history at once, and
  again whenever it changes; the card says so.
- The import runs in the link's tick and shares stage b's pacing and backoff: a request a second
  per person, sends first, at most 4 reads a tick. Each linked person's Trakt is asked within the
  hour whether their watching changed (`/sync/last_activities`); the stamp kept is its `movies` and
  `episodes` as Trakt gave them, so no field inside is relied on. When it changed, both histories
  (`/sync/history/movies`, `/episodes`, 100 a page) are read to an empty page, a page a request,
  and kept whole in `trakt_play` (migration 0108) in place of the last, with the stamp, in one
  write. A read cut short (a restart, an unlink, a new link) is dropped and done again whole.
- Every quarter of an hour every linked person's kept history is matched again with no request
  to Trakt, so a title added later is watched within it (finding 9). A play matches a film or an
  episode of the same kind with one of its own TMDB, IMDb or TVDB ids (rule 4).
- What a match does (rule 5, 6): a title not watched here becomes watched, from its first play at
  Trakt; its count is the higher of here and Trakt's plays; its last watch the later of the two.
  A play at Trakt from before a mark unwatched here was not counted (rule 5) until D622's settled
  list ended that: an entry at Trakt watches the title whenever it was unmarked here. A
  mark from Trakt is never sent back (rule 7): its source is `trakt`.
- D615's watched rule cannot apply to a play at Trakt: Trakt's history is plays it already counts.
- A refused token on a read ends the link, as a refused send does; a 429 waits what Trakt says.
- Unlinking deletes the history read and the stamp; the titles it marked watched here stay
  watched (the card says so).
- Resume points (`/sync/playback`, films and episodes in one list, 100 a page to an empty page) are
  read after the two histories in the same read, so a pause at Trakt is noticed by the same check:
  Trakt's documentation puts `paused_at` inside `last_activities`' `movies` and `episodes`, which
  the stamp holds whole, so a pause changes it and no field is relied on by name. A pause at Trakt
  therefore also reads both histories again, as before.
- A resume point is matched by the same one matcher as a play (`MatchTraktTitles`, rule 4). A
  title takes the latest of its pauses, at Trakt's percentage of the length here of the file it
  takes it in: of its files known in length, of one part and filed as that title alone, the one
  played here last, else its first. A title with none such takes nothing.
- It is taken only where no file of the title has a position watched at or after Trakt's
  `paused_at`, and the title was not watched or marked (watched or unwatched) here at or after it.
  A watched title so takes only a pause after its last watch: a rewatch, which a play here would
  also make in progress; it stays watched. A pause dated later than now is taken as now, so a play
  here afterwards moves it again.
- It is written as a play report's position is, through the same guard, as of `paused_at`, and
  logs no play: it marks nothing watched and is never sent back (rule 7).
- Nothing of a resume point is kept with the link: it is taken in the write that keeps the history,
  and a title added later takes none until Trakt's watching changes again. Unlinking so has nothing
  more to delete; the positions taken stay.

**Not verified against Trakt** (its API documentation, cached in the session, confirms the rest):
the field names inside `/sync/last_activities` (none is relied on); `/sync/history/movies` with no
id after it; the largest `limit` the history takes (100 is asked; the guide calls 250 common);
`/sync/playback` asked with `page` and `limit` (its documentation calls pagination optional and
returns everything without them); `progress` read as a percentage from 0 to 100 and `paused_at`
as its time, as documented and never seen from the real Trakt; and `last_activities`' `paused_at`
changing on a pause (the stamp relies on it).

## The rules, each from what went wrong elsewhere

The evidence for each is in the research, by issue number.

1. Each person links their own account; no admin does it for them.
2. A scrobble is sent on a change of state only, never for each progress report.
3. The import needs no setting up: a scheduled job that first asks Trakt whether anything
   changed, and a match of each item as it is added to the library.
4. An item is matched by its own ids, each episode's included, never by season and episode
   numbers. An item with no id Trakt accepts is not sent and not matched.
5. An import only adds: it never unmarks here. Orpheum never removes anything at Trakt.
6. The later of two dates wins, for a watched mark and for a resume point.
7. An import causes no scrobble, and nothing Trakt already has is sent again.
8. Every list Trakt returns is read to its last page.
9. Refreshing a person's token happens one at a time: Trakt's refresh tokens are single-use.

## The play count

Decided to be added to Orpheum (D610 §4); Trakt counts each watch, and Orpheum kept only when a
title became watched (the first watch since it was last unmarked). **Built** 2026-12-04 as
proposed, in migration 0108 (`work_watched.play_count`, `last_watched_at`, `source`,
`unmarked_at`): a playback counts once however many of its reports pass the point (its start is
the guard); `watched_at` stays the first watch, which Next Up orders by. Existing marks start at 1
(the log's earlier completions are not counted). A mark by hand and then a play counts 2. Proposed,
for the owner's approval:

- **Where:** a count on a person's watched mark of a title (`work_watched`), beside the date.
- **What counts:** each play that reaches the point where Orpheum marks it watched counts one. A
  mark by hand of something unwatched makes it one; a mark by hand of something already watched
  changes nothing. Marking unwatched sets it to zero.
- **From Trakt:** the higher of the two counts is kept, as Jellyfin's plugin does.
- **Shown:** on the title's page, "Watched 3 times", only from two.

## What the audit found

An agent that wrote none of the above checked it against the code and Trakt's documentation
(2026-12-02); the lead confirmed the first four in the code. The rules and the play count above
stand as first written; where a finding changes one, the change is proposed here and is the
owner's to approve.

**In the way of building**

1. **One person's dead token would stop Trakt for the household.** A host that refuses its
   credentials parks every job on it until a person changes them (`internal/core/providers`
   invariants), and a person can revoke the app at trakt.tv. Also, jobs live in cache.db, so "a
   queue while Trakt is down" cannot be job rows. *Proposed:* each link has its own state,
   "needs linking again", which never parks the host; what is still to send is worked out from
   the play log against a mark per person of what was sent, kept in persistent.db.
2. **Orpheum and Trakt call different things watched.** Here it is the credits' start where they
   are known, else `finishedAfterPercent`, 90 by default and an admin's from 50 to 100 (D615); at Trakt a stop past 80 % is a play. A stop at 85 % is
   a play there and not here, comes back by the import, and is counted again when the person
   finishes. *Proposed, as rule 10:* Orpheum's rule decides. Below it a pause is sent, never a
   stop; when a title becomes watched here, a stop is sent with at least 80.
3. **A title Trakt knows could never be unmarked here.** "An import only adds" with "the higher
   count wins" marks it again within the hour. *Proposed:* an unmark here is dated, and beats
   every watch at Trakt older than it, for the mark and for the count.
4. **A loop, if a mark by hand is sent.** `work_watched` does not say where a mark came from, so
   an imported mark would go out again, and Trakt does not deduplicate history. A series marked
   by hand would also send hundreds of plays dated today that undo cannot take back.
   *Proposed:* a mark records its source (play, hand, Trakt); an import is written by a function
   of `internal/core/playback`, the one writer of the table; marks by hand are not sent in these
   stages (question 4 below becomes: no, until two-way sync is designed).

**To settle in the design**

5. **The play count.** A watched mark is written once (`MarkWatchedByPlay` changes nothing once
   `watched_at` is set), and the check runs on every report past the threshold: a plain "add one"
   would count each report. Completions are already logged (`play_event` kind `completed`, and
   `purged_watching.completed_count`), but finishing by the threshold logs none. Next Up orders
   by when a title was finished, so taking a later date from Trakt would reorder it. *Proposed:*
   count once per playback; keep the first watch's date for ordering and the last watch's beside
   it; say whether the logged completions make the starting count.
6. **Watch Together.** Nothing of a Watch Together viewer's watching is kept today (the playback
   package's invariant, D253 §1, D243 §2), so a member's own part cannot be sent without
   changing that first. *Proposed:* Watch Together sends nothing in these stages. A cast is
   credited to the person casting, and is sent.
7. **Trakt's limits.** A free Trakt account has a limit of connected apps: the link card says so
   when linking is refused for it. A development app serves its owner and 16 invited people and
   has another client id than the production app. If Trakt blocks the shipped client id, every
   install stops, and Trakt's policy forbids routing around a block with a person's own key.
   *Proposed:* a server-wide switch, every call capped and backed off, and the risk written in
   the guide.
8. **The API, read more closely.** Lists are read until an empty page. Trakt has no scrobble for
   a seek: start, pause and stop only, and a stop under 1 % is refused. A scrobble sent late is
   dated when sent, so what a long outage held back goes to the history with its own date. An
   episode with no id of its own is neither sent nor matched (rule 4), which the card says.
9. **A large library and a large history.** Matching each added item costs no request only if
   the person's watched set from Trakt is kept here, in persistent.db. Unlinking, or removing
   the person, deletes it and revokes the token at Trakt.
10. **Secrets.** `OpenBound` returns a plain string, which neither the lint nor the canary test
    guards: the token is held as a `secrets.Value`, revealed in the Trakt client alone, and the
    canary covers it. `secret.user_id` restricts a person's removal, so removal unlinks first. A
    restored backup, or a crash between Trakt's answer and the commit, leaves a spent refresh
    token: the link then needs linking again, and says so. The address shown for typing the code
    is shown only when its host is trakt.tv. An admin sees that a person is linked, never to
    what account.
11. **Roles.** There is no "restricted role": a role is a set of capabilities and libraries
    (D130). Question 2 below needs a capability, "may link Trakt", an admin gives a role.

**Not verified by anyone:** linking live with no secret; how many of a real library's episodes
lack an id; the number of the free limit; whether a Trakt history is public by default.

## For the owner

**Answered 2026-12-04** (the plan file navigation-and-widgets-answers-2026-10-27.md, "The owner's
answers of 2026-12-04", has his words): 1, 2, 4, 5 and 6 as recommended. 3 changed: a signed-in
Watch Together member's watching is recorded first (D191), and is then sent as any other. The
watched rule of finding 2 waits on his answer about the credits' start. 7: he registers the app
now; the privacy page is added with a link from About. Registered 2026-12-04 as a Development
app; its client id, which ships in the source as the TMDB key does, is
`DsIhvdxQxhgQbkXcU7gpxvnL--ehNiF7hY4i-EG2v4Y`.

1. Is it each person's own choice to link, with an admin's switch to turn Trakt off for the
   whole server? Recommended: yes to both.
2. What is sent: recommended films and episodes only; never extras or other videos, never an
   unattended play, never a restricted role's.
3. Watch Together: recommended, changed by the audit: nothing is sent from it in these stages
   (finding 6).
4. Does a mark made by hand here go to Trakt as a watch? Recommended, changed by the audit: no
   in these stages (finding 4).
5. The play count as proposed, with finding 5's changes?
6. The audit's proposed changes 1 to 4, which the build waits for.
7. Which batch.

## Trakt's API Use Policy, set against the build (2026-12-05)

Trakt's policy (merged 2026-09-29, its page updated 2026-10-20; read 2026-12-05 in Trakt's
`trakt-api` repository, `projects/developer/src/lib/guides/api-use-policy.md`) lists "a self-hosted
tool syncs a user's media server activity with their own Trakt account" as permitted with the
user's authorization. What it asks of a permitted app, and where Orpheum stands:

| Asked | Orpheum |
| --- | --- |
| OAuth for a person's data, never their password | the device-code link, a token per person |
| Only what the chosen features need | sign-in, scrobble, history, playback progress, last activities, the person's settings; none is marked Limited Access in Trakt's contracts |
| Stop when authorization is withdrawn | unlinking revokes the token and forgets what was read |
| Privacy information of our own: what, why, how long, how to disconnect and delete | the Privacy page's Trakt part; "why", "how long" and "delete" added 2026-12-05 (`traktKept`) |
| "[App] uses Trakt but is not endorsed or certified by Trakt" on an About or Settings page | on the Trakt card |
| No harvesting, resale, feeds to other services, shared credentials, evading limits | none is done |

What stays a risk, none of it about the kind of use:

- **An unused registration is deleted**: after 30 days with no usage, and one "only used for
  testing during their first 30 days". The app was registered 2026-12-04, so real use, not walks
  alone, should begin before 2027-01-03. A deleted registration breaks every household's link
  until a release carries a new client id.
- **One registration serves every household** (D610): a block on it, as MDBList met with no
  warning, falls on all of them.
- **A person's "Community Apps limit"**: a Standard app counts toward it. The number was not
  found in Trakt's repository.

Removing a person's account here forgets their link and token but does not revoke the token at
Trakt; it lapses there by its own expiry. Noted, not changed.

## The rework of D622: Trakt as the truth (2026-12-05)

D622 replaces rules 5 and 6 above and the play count's section: for a linked person a play here
references the entry at Trakt that holds it, and what Trakt does to the entry is done to the play.

**Measured against the real Trakt (the owner's free test account, 2026-12-05).** A time sent is
kept as sent, cut to the whole minute, and never checked. The account held one entry a title, a
film and an episode alike: a second mark watched answered "updated 1" with the same history id
and the date moved, whoever made the first. A finished play answers the entry's history id; inside
the title's length of the last watch it answers 409 with the held entry's time and no id. A mark
watched answers counts alone. A read straight after a write shows the write. `last_activities`
moves on every change, a removal too. A revoke at the sign-in host shows within a minute. Other
accounts are reported to hold several plays a title; nothing tells an app which kind it has.

**Stages**, each committed with the gate green; stages 1–7 built (2026-12-05), the walk against the
real Trakt of stage 7 still owed:

1. **The client and the store, side by side.** The client answers what Trakt said (a stop's
   history id, a held stop's entry, an add's added and updated) and gains the calls to add,
   remove, list what is watched and read one title's entries; the fake Trakt holds state in both
   kinds of account. Migration 0110 adds `work_play` (a play a person holds, with Orpheum's time,
   and Trakt's history id and time once referenced), `trakt_write` (the queue of §8) and
   `trakt_work` (per title: Trakt's id, its line in the watched list as last read, Trakt's time
   of what was last sent), and carries each mark as its plays.
2. **Plays are written, for everyone**: a play per playback to its finish, a mark by hand, an
   unwatch that removes them; the count shown is the plays held (§6).
3. **Writes go out through the queue** (§2–§5, §8): supersede, held, read back, refused for good.
3b. **Plays are retired, not deleted** (D622's settled list): a retired-at time and a reason on
   `work_play` in the step after the queue's, readers over the live plays alone, Undo that
   un-retires, the 30-day removal of plays an unwatch retired.
4. **Reads come in** (§5, §7): `last_activities`, the watched list, the changed titles' entries.
   What stays and what differs since D748 (2026-12-18): `last_activities` is still asked first,
   hourly or on opening Home, and a changed title's entries are still read by its Trakt id, a page
   at a time, with the resume points when their stamps move. The shows' list comes without
   episodes (`?extended=noseasons`), and a title's line is its plays, last watch and
   `last_updated_at`. A show is matched by its own ids to a series here (`MatchTraktShows`) and is
   read only when it matches one or held titles here; its line keeps the mark of that series'
   episodes (`trakt_show.series_mark`, migration 0120). The library's mark moving reads the list,
   and a title's entries only where its line changed, a film now matches a title it held none of,
   or a show's series mark moved; the matcher's version moving reads every title again.
5. **Resume by Trakt's own times** (§11).
6. **Linking and unlinking** (§9, §12, §13) and the web: the offer to send earlier plays, the
   unwatch confirmation, a waiting write, the privacy wording.
7. **Migration 0114** drops `trakt_sent`, `trakt_play` and the four columns 0108 added to
   `work_watched`; both packages' invariants; the walk against the real Trakt (VQ466 step 2 and
   VQ468 rewritten).

**Asked of the owner (2026-12-05), with the lead's recommendation for each. Answered the same day; the answers are in D622's "Settled while planning the build", and differ from the recommendations in 2's wording, 3 (dropped, not kept) and 5 (the source's time):**

1. A held stop (409) names its entry by time alone, so the play is tied to the entry of that
   time among the title's entries: Trakt's time against Trakt's time, which §10 allows though §4
   says "never by a time". *Recommended: allow it, §4 amended to "never by Orpheum's time".*
2. Which sends carry Orpheum's time. *Recommended: the first try of a finished play is a stop,
   which Trakt dates itself; any later try is a history add with Orpheum's time for the play.*
3. While the admin's switch is off. *Recommended: writes wait in the queue and go when it is
   back on, as in an outage.*
4. Undo. *Recommended: a mark watched keeps Undo (its play is removed, at Trakt too); a linked
   person's mark unwatched has the confirmation and no Undo; an unlinked person's keeps Undo and
   has no confirmation.*
5. The Orpheum time of a play first seen at Trakt. *Recommended: when Orpheum read it; dates
   shown to the person are Trakt's.*
6. Trakt's time of a pause Orpheum sent (§11) is not in the answer. *Recommended: read the saved
   pauses once after sending one.*
7. Opening Home asks Trakt at most once a minute a person; marking a season is one request.
   *Recommended as written.*
8. Migration 0111 raises the compatible version: after it, a server cannot go back to v0.8.28
   without a restored backup. *Recommended: drop the columns.*
9. Wording: the unwatch confirmation, the offer at linking, a write that is waiting.
