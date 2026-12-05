# Groundwork for outside systems: a proposal (2026-12-05)

The owner asked, after the research in
[event-bus-and-integrations-2026-12-05.md](../research/event-bus-and-integrations-2026-12-05.md),
for the direct evidence of what people hold a media server unusable without, and for a proposal
of the groundwork to support outside systems properly, with effort against payback at different
levels of support. Nothing here is built or decided; each level ends with what the owner would
decide.

Sources: two agents' reports, one of the web and one of this repository, whose main claims the
lead checked against the fetched pages (in the sandbox's cache, `integrations-research/musthave/`)
and the code. A number without a check is marked.

## 1. What people call must-have

No survey asks a media server's users about integrations. The nearest evidence, strongest first:

**What people say when they switch servers.** In 17 Reddit threads about leaving or staying with
a server (2,453 comments, counted by keyword, *checked*): client apps come up in 20 % of the
comments, remote access and sharing in 8 %, music in 3 %. Every integration is under 2.5 %:
request tools 2.4 %, live TV 1.9 %, subtitle download 1.2 %, intro skip 0.7 %, Sonarr and Radarr
0.4 %, sign-in by SSO 0.3 %, home automation 0.2 %, statistics 0.1 %, webhooks 0.1 %, Trakt 0.1 %
(2 comments).

**Votes on the servers' own feature boards** (a board undercounts what a plugin already gives):

| Wanted | Votes |
| --- | --- |
| Plex: Google Home | 2,460 (third of 600) |
| Jellyfin: OIDC sign-in | 1,221 |
| Jellyfin: two-factor sign-in | 1,113 |
| Jellyfin: intro skip (done) | 1,089 |
| Jellyfin: a watched history | 837 |
| Plex: automatic subtitle sync | 687 |
| Plex: full Trakt integration | 376 (fortieth of 600, *checked*) |
| Jellyfin: Home Assistant (done) | 355 |

**What self-hosters run.** In r/selfhosted's 2024 survey about half ran Sonarr; in selfh.st's
2026 survey about two thirds ran Home Assistant. Both are surveys of enthusiasts.

Read together:

| Kind | Reading | Orpheum today |
| --- | --- | --- |
| Intro and credits skip | must-have, a feature of the server | has it (chapters, its own detection, by hand) |
| Subtitle download | must-have | has it on request (D224); automatic is deferred |
| New files from Sonarr and Radarr show up | must-have, and cheap | yes where the folder is watched; up to a day on a network filesystem |
| Sign-in by OIDC or LDAP | strong want among enthusiasts | no |
| Voice and home automation | strong want, mostly voice | no |
| Request tools | strong want where a server is shared with friends | no |
| A watched history, statistics | strong want | the data is kept; no page, no route |
| Live TV | matters to one group | no |
| Trakt and other trackers | strong want of a devoted minority | Trakt |
| Webhooks, notices | a want of enthusiasts; the cheap way to feed tools | no |

So the tester was right about themselves and not typical: a person whose history lives at Trakt
cannot move without it, and such people are a few in a hundred. The larger lesson is the first
line: what decides a switch is the client apps and reaching the server from outside, not an
integration.

Two facts found on the way bear on the levels below:

- **A new server cannot make a tool support it.** Seerr, Jellystat, Home Assistant's media
  players and Trakt's own sync know Plex, Jellyfin and Emby by name; Tautulli knows Plex alone.
  Only some tools have a generic door: Sonarr and Radarr (a webhook they send, a custom script),
  Homepage (any JSON address), Home Assistant (webhooks, REST sensors, MQTT; not read in source).
  Bazarr needs nothing from a server that reads subtitle files beside the video, which Orpheum
  does.
- **Speaking part of Jellyfin's API is a known way round that.** At least four newer servers do
  it (by their own account), and since 2026-11-16 Trakt syncs a Jellyfin server itself
  (*checked* in Trakt's changelog). Which calls Trakt makes is not known.

## 2. What exists and what is missing

From the code (*checked* unless marked):

- No long-lived key for a tool. The grant table allows an `api_key` kind and D154 designed it
  "for the `*arr` stack", scoped to named capabilities; no code makes or accepts one. Today a
  tool would hold an admin's password and appear as a device.
- A scan of one path exists inside the server (`library.Scans.RequestUnder`, which the node's
  watcher feeds) and has no API route.
- No route finds a title by its TMDB, IMDb or TVDB id; the table, its index and the queries
  exist. A season has no outside id.
- No route gives the play history, and whether a play was direct or transcoded is not stored.
- Trakt is wired by hand, off the shared provider layer; about a third of it is reusable (the
  matching by id, the "sent" mark, the backoff per person), as logic to lift out, not code to
  call. Its cursor over the play log is in memory: what is played while the server is down is
  not sent as a start.
- No outbound request is refused for going to a private address. Harmless for the fixed
  services called today; an address an admin types needs a guard.
- There are three ways of telling listeners inside the server (the research note, part 1).
- No place in the interface for "connections"; Trakt's card is on the Account page.
- The API has no promise to outsiders (D313 §7: "not wanted for now"), and no check that a
  release does not break it.
- Already decided, and bearing: D20 (provisional) names webhooks and an event bus as core
  infrastructure and OIDC and LDAP as needed for a first version; D18 (provisional) says a
  Jellyfin-compatible surface would be an adapter; D151 withdrew notifications; D325 says the
  server pushes nothing to a page.

## 3. The levels

Sizes are small, medium, large, by what the work touches.

### Level 0: say what already works

A page in the guides: files from Sonarr and Radarr appear by the folder watch; subtitles from
Bazarr are read from beside the video; what to set for a library on a network filesystem.

- Effort: small, a document. A walk with a tester who uses the tools.
- Payback: answers the commonest question before it is asked.
- To decide: nothing.

### Level 1: a door for tools

1. **Keys for tools** (D154's `api_key`): made and revoked by an admin or a person, each with a
   named subset of capabilities, a new capability for "ask for a scan" that is less than
   administering. Medium: no schema change, but every route's check must honour the subset.
2. **A scan of a path**, and a route that takes Sonarr's and Radarr's own webhook as they send
   it, so they need no change. Small; the one design question is turning a path as the tool sees
   it into a node and root (roots are each node's own, D107).
3. **A title by its outside id**, and the ids listed on an item. Small.

- Effort: medium in all.
- Payback: a new file shows at once everywhere, where today a library on a network filesystem
  waits up to a day; no tool holds an admin's password; Homepage and Home Assistant's generic
  sensors can read the server; and everything in the later levels needs the keys.
- Risk: every route a key reaches becomes something a tester's set-up depends on. D313 §7 would
  be amended to promise these few routes and no others.
- To decide: the capability names; whether a person may make keys or an admin alone.

### Level 2: one way to feed a listener

1. **One way to tell listeners inside the server** (the research note's first recommendation),
   and with it the sign-outs that tell nobody and a cast's one end. Medium.
2. **Lift the tracker's shared parts out of Trakt**: the cursor over the play log made durable,
   the matching by id, the "sent" mark per destination, the backoff. Medium, a refactor with
   Trakt's tests holding it.
3. **A guard on outbound requests to typed addresses**: private addresses refused unless an
   admin allows them (Home Assistant is on the home network), no redirects, bounded time and
   size. Small to medium.
4. **A place for connections** in the interface, a person's and the server's. A design cycle.

On that groundwork, each of these is then its own decision:

| Built on it | Effort | Payback |
| --- | --- | --- |
| A second tracker (Simkl first) | medium: a client, a card, an app registered, privacy text | a hedge if Trakt's policy turns; few ask |
| Outbound webhooks, about ten events, signed | medium to large: the configuration, retries, the admin's page, privacy | Home Assistant, notices to Discord and the like, the statistics tools that take webhooks; a want of enthusiasts |
| A watched history page and route, with how each play was delivered | medium: a migration, a route, a page | the fourth most voted of Jellyfin's wants; needs no outside tool |

- Risk: a webhook sends everyone's playing to an address an admin typed. The Privacy page must
  say so, and whether a person can see it or refuse is a design question. It amends D151.
- To decide: whether items 1 to 3 are built ahead of a second consumer or with it. Rule of
  thumb from the research note: a generic outbox earns its keep at two consumers.

### Level 3: speak part of Jellyfin's API

An adapter (D18) answering the calls the tools make: sign-in and keys, users, libraries, items
with their outside ids, sessions, "media updated". No playback.

- Effort: large, and it does not end: the surface follows another project's API, tool by tool,
  found by running each tool against it.
- Payback: the largest of any level. Seerr, Jellystat, Homepage's and Home Assistant's own
  integrations, Sonarr's and Radarr's own connection, and probably Trakt's own sync, all without
  those tools knowing Orpheum.
- Risk: Jellyfin's tools put a key in the address, which D154 forbids; the adapter would be the
  one exception, on a path of its own. Its sign-in differs from ours (passkeys, devices). A tool
  that half works is worse than none. And it invites the next question, the client apps, which
  need the playback half of that API: a much larger thing, and the native apps are decided
  already.
- To decide: whether this is ever wanted. It does not change how level 1 is built.

### Beside the levels: features the evidence puts above any integration

Not outside systems, but what section 1 ranks highest among what Orpheum lacks: automatic
subtitle fetching (small to medium, D217 §9), sign-in by OIDC (large, a dependency, D20), and
the history page above.

## 4. Effort against payback

| | Effort | Who gains | When worth it |
| --- | --- | --- | --- |
| Level 0 | small | every tester with Sonarr or Bazarr | now |
| Level 1 | medium | the same, and it carries every later level | before the beta widens |
| Level 2 groundwork | medium, twice | nobody directly | when the second listener is asked for; item 1 sooner, for the bug |
| A second tracker | medium | few | if Trakt's policy turns, or on a tester's ask |
| Webhooks | medium to large | enthusiasts with Home Assistant or Discord | on a tester's ask |
| History page | medium | most households | on its own merits, any time |
| Level 3 | large, lasting | households that share with friends (requests), enthusiasts (statistics) | only if the beta shows the tools are what keeps people away |

## 5. Recommendation

1. Level 0 with the release that carries Trakt.
2. Level 1 as the next groundwork batch after it: it is the one piece every later choice needs,
   and it fixes a real wait.
3. From level 2, only item 1 now (one way to tell listeners, with the sign-out fix). The rest
   when a second listener is asked for.
4. The history page and automatic subtitles weighed as features in their own right, ahead of
   webhooks or a second tracker.
5. Level 3 not now. Ask the two beta households what they run beside their server; that answer
   is better evidence than any count here.

## 6. Not verified

Which calls Trakt's Jellyfin sync makes; Home Assistant's generic doors (from its analytics, not
its source); whether Seerr runs with no server set; the newer servers' claims for their Jellyfin
subsets; Simkl's size. The Reddit counts are by keyword over threads chosen for the subject, and
all the votes and surveys are of enthusiasts.
