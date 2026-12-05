# An event bus, and the outside systems others support (research, 2026-12-05)

The owner asked two things after Trakt went in (D610): how much of Orpheum would work better as
an event bus, and what outside systems besides Trakt the competitors support. Nothing is built;
this is the finding and a recommendation for each. Part 1 is from a survey of the code by an
agent, whose main claims the lead then checked by grep (marked *checked*); part 2 is from the
competitors' own documentation and plugin lists.

## Part 1: an event bus

### The short answer

A small part. Of 31 places where something happens that another part reacts to, about 7 would be
simpler on a bus, about 8 could move but would gain nothing, and about 16 would be worse.

The premise is half right. Several things do care about the same playback events, but they are
not wired to the producer: they read what it wrote. A playback report writes the play log, the
position and the watched mark in one transaction (`internal/core/playback/report.go`), and
everything else (Home, Next up, the badges, interest, Trakt) reads the database. Trakt's sending
touched no file that produces a playback event (*checked*: the commit "feat(trakt): what a person
plays is sent to their own Trakt (D610, stage b)" changes only Trakt's package, its queries, a
migration and documents). It reads the play log on its own one-second tick and sends stops from a
query against a mark of what was sent (`trakt_sent`), which is a durable outbox by another name.
So the database already is the bus for playback, and a durable one: an in-memory bus would have
lost a stop on a crash and needed that table anyway.

That was decided, several times: play state is an append-only log (D81, D165), work is derived
from state and never from a message (D231), a cache is invalidated and not maintained by updates
(D161), a notice may always be lost (D168), and a page pulls what it needs (D325).

### What the survey did find wrong

The server tells listeners that something happened in three different ways, where rule 11 allows
one:

1. A hook with one slot (`OnX`, `SetOnX`, `AfterPass`): 20 in the core (*checked*).
2. A hook field in a package's `Parts`.
3. A list of subscribers: `settings.OnChange` (4 subscribers) and `secrets.OnChange` (2)
   (*checked*). These two are already small buses.

The one-slot kind is where the faults are:

- **Sessions ended, and nobody told.** `Live.SignedOut` has one caller, removing a device
  (`internal/core/api/devices.go:295`, *checked*). A change of password, "sign out elsewhere", a
  reset of the admin and a registration end sessions and tell the live socket nothing; the socket
  checks its session only at hello. Whether a page so signed out keeps its live socket was read,
  not run.
- **A cast's end is paired by hand at four sites** (the hub's `EndCast` and the live registry's
  end, in `api/casts.go`, `api/together.go`, `assembly.go`, `cmd/orpheum/casts_gone.go`), where
  D555 says a cast has one end.
- **Links changed** has two producers (auth and the Watch Together hub) wired by hand to one
  consumer, and the hub calls it holding its lock where its other hooks run after it.
- `Hub.OnSessionEnded` is wired in no production code, only a test (*checked*).

In the web client the same shape repeats: 37 hand-written `new Set<() => void>()` listener sets
(*checked*) and no shared store helper. That is one small helper, not a bus.

### Where a bus would be worse

- Playback and watched marks: transactional, and already a durable log.
- Anything that needs an answer or runs inside a write: retiring a folder (the count of cancelled
  work is returned), a rescan's forgetters, a changed probe's droppers, a node's hello, the
  routing of a job's answer, the hub's asks.
- Needs attention: worked out on each request from state (D161).
- The core and node: already messages with a durable outbox on the node (D233, D234).
- Scans and identification: each has one consumer, and its job is to wake a sweep that would run
  anyway.

### Recommendation

Not an event bus as the architecture. Two smaller things, each a decision of the owner's:

1. **One way to tell listeners** (a new decision, under rule 11). A typed topic per fact in one
   package (`internal/core/events`): `SessionsEnded`, `CastEnded`, `SettingChanged`,
   `SecretChanged`, `LinksChanged`, `KeyChanged`. Delivery synchronous, after the commit, never
   under a lock, so the held clock's tests stay deterministic; subscribing only at assembly, so
   the wiring stays in one place a reader can grep; one publishing package per event, pinned by an
   architecture test like the one for a table's one writer. It replaces the three mechanisms for
   notices only: asks stay interfaces, wakes stay wakes, and what runs inside a write stays where
   it says so. It would fix the unsaid sign-outs and give a cast its one end. Risks to design
   against: a publisher no longer sees who reacts, reentrancy (a subscriber that ends a cast
   publishes during delivery), and the order of subscribers becoming behaviour.
2. **Name Trakt's pattern as the way to feed an outside system**: a durable log or a "sent" mark,
   read on the consumer's own tick. A second outside consumer of playback (part 2) reuses the
   pattern; a generic outbox is worth building when there are two, not before.

Before either: the unsaid sign-outs are a bug whichever way the design goes, and want a walk to
confirm (next batch).

Not checked: events inside the node, the cast receiver and the player's own emitters, the plugin
decisions (D12, D15, D20), the cost of Trakt's one-second read.

## Part 2: the outside systems others support

Compared: Jellyfin, Plex, Emby, Kodi, Stremio, Infuse, and the tools that live on their hooks.
The agent's fetched pages are in the sandbox's cache (`integrations-research/`); the lead checked
the Trakt items and the two webhook lists against them. "Paid" is Plex Pass or Emby Premiere.

### First, a risk to what we have: Trakt is restricting other services

- On 2026-09-16 Trakt disabled MDBList's API access on purpose, as "a service-to-service
  integration" (trakt-api issue 933, read).
- Its draft API Use Policy (trakt-api pull request 941) at first forbade continuously
  synchronising account data into another tracking platform; the revision after the objections
  forbids harvesting, resale and redistribution, and adds explicit allowed examples for
  self-hosted tools. Merged 2026-09-29; the page as it stands (updated 2026-10-20, read
  2026-12-05 in Trakt's repository) lists "a self-hosted tool syncs a user's media server
  activity with their own Trakt account" as permitted with the user's authorization. (This
  note first said "not merged", which was wrong.)
- Kometa removed all its Trakt support that month, and says Simkl was blocked as well (Kometa's
  word only).

Orpheum's link (a household's own server, a person's own account) is the kind the revision names
as allowed. What the policy asks of such a tool, and where Orpheum stands on each, is still
to be set against the build before the release that carries Trakt. Simkl is the field's usual second tracker.

### What they connect to, by kind

| Kind | Who has it | How | Served by a stream of events? |
| --- | --- | --- | --- |
| Metadata and artwork (TMDB first; TVDB, OMDb, Fanart.tv, the anime databases) | all | built in or official plugins | no, a pull each |
| Subtitles (OpenSubtitles first) | all six | built in or official plugin | no, a pull |
| Library tools: Sonarr and Radarr, the request tools (Seerr, Ombi) | Plex, Jellyfin, Emby | outside tools on the server's API | partly: "item added", plus a "scan this path" call and a lookup by TMDB id |
| Statistics and monitoring (Tautulli for Plex, Jellystat, Tracearr; Prometheus in Jellyfin) | the three servers | outside tools on the server's WebSocket or event stream | yes |
| Notices (Discord, Slack, Telegram, ntfy, Gotify, Pushover, mail, MQTT) | the three servers | Jellyfin's Webhook plugin, Plex's webhooks (paid), Emby's (paid), Tautulli | yes |
| Home automation (Home Assistant; lights on play and pause) | Plex, Jellyfin, Kodi, Emby | Home Assistant's own integrations; webhooks | yes |
| Trackers besides Trakt: Simkl; MyAnimeList, AniList, Kitsu; Letterboxd | Jellyfin most (official Simkl, third-party the rest), Emby (Simkl) | plugins | yes, the same stops and marks Trakt takes |
| Watched state between servers | Plex (its account), others by an outside tool | | yes |
| Sign-in: LDAP, OIDC | Jellyfin (LDAP official, OIDC third-party), Emby (LDAP, paid); Plex has only its own account | | no |
| Intro and credit markers | Plex built in (paid), Jellyfin and Emby by plugins and a shared database | | no |
| Live TV (HDHomeRun, M3U, XMLTV) | the three servers | built in | no |
| Voice assistants | Emby (paid); Plex withdrew its Alexa skill in 2026 | | no |

How much each is used, by the only numbers found: Home Assistant's own count of installs lists
Plex at about 20,000, Jellyfin 9,300, Kodi 7,100 and Emby 800 of 753,000; Tautulli, the request
tools and Sonarr are the most starred and pulled of the outside tools. The ranking beyond that
is the agent's reading, not a measurement.

### The events their webhooks send

- **Plex** (12): a play, pause, resume and stop; watched past 90 %; a rating; new in the library;
  on deck; and for the owner a new device, a shared user's start, the database backed up or
  corrupt.
- **Jellyfin's Webhook plugin** (24): playback start, progress and stop; item added and deleted;
  a person's data saved (watched, favourite); sign-in passed and failed; a session's start; the
  person events; a task completed; a restart pending; the plugin events.
- **Emby** publishes no list; the community's code shows playback start, pause, unpause and stop,
  marked played and unplayed, a rating, new in the library.

Both forms exist side by side: a webhook sender with chosen events, and a stream a tool stays
connected to (Plex's event source, Jellyfin's WebSocket).

### What follows for Orpheum

The second question answers the first better than the code did. Outside systems split in two:

1. **Pulls** (metadata, subtitles, markers, sign-in, live TV): each is its own client. No bus
   helps.
2. **Listeners** (notices, home automation, statistics, other trackers, request tools'
   "available now"): all want the same dozen events, and every competitor serves them with one
   feature, outbound webhooks, rather than an integration each.

So if Orpheum is to reach beyond Trakt, the thing to design is **one outbound webhook feature**
fed the way Trakt is: from the play log and the marks, by a "sent" mark per destination, on its
own tick, so a send survives a restart and a dead receiver costs nothing. That is the generic
outbox of part 1's second recommendation, and the point at which it earns its keep. Its events
would be about ten: playback started, paused, resumed, stopped; watched and unwatched; item
added; a scan finished; a sign-in refused; something needs attention.

Against it, to weigh: D151 withdrew notifications ("its UI is the notification"), a webhook sends
what a household watches to an address an admin types, so it is a privacy decision as well as a
feature (the Privacy page would say so), and nobody has asked for it. The two beta households'
wants are the evidence to wait for.

### Recommendation, in order

1. Read Trakt's final policy before the release that carries Trakt.
2. Decide the one way to tell listeners (part 1), and fix the unsaid sign-outs with it.
3. Do not build a bus, a webhook feature or a second tracker now. When a tester asks for the
   first listener (a Discord notice, Home Assistant, Simkl), build webhooks once on Trakt's
   pattern rather than that integration alone. A "scan this path" call for Sonarr and Radarr is
   the likeliest first request from a tester who uses them, and is an API route, not an event.

Not verified: Emby's event names beyond those listed, whether Trakt blocked Simkl, the state of
Jellyfin's own Trakt plugin since September, and several per-product cells the agent marked
unknown.
