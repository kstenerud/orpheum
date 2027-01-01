# Groundwork for outside systems: a proposal (2026-12-05)

Where it stands: [status.md](../../status.md), row `integrations-groundwork`.

The owner asked, after the research in
[event-bus-and-integrations-2026-12-05.md](../research/event-bus-and-integrations-2026-12-05.md),
for the direct evidence of what people hold a media server unusable without, and for a proposal
of the groundwork to support outside systems properly, with effort against payback at different
levels of support. Each level ends with what the owner would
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
  Bazarr writes subtitles beside the video, which Orpheum reads, but in a library whose folder
  is not watched one shows only after a scan; Bazarr can send the path of the video whose
  subtitle arrived by its post-processing command (its own webhook is a GET).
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

The owner's direction (2026-12-05): the tools integrate with Orpheum, not Orpheum with them;
start restricted and relax as a need shows; a scan request may be open to the home network
behind a generous limit; reading takes a key, so that a rogue reader on the home network gets
nothing and the exposure is the devices a key was copied to.

What the tools need, from their own sources:

| Tool | Needs to send | Needs to read |
| --- | --- | --- |
| Sonarr, Radarr | the paths that changed | nothing |
| Bazarr | the path of the video whose subtitle arrived | nothing |
| Homepage, a dashboard | nothing | what is playing now; counts of films, series, episodes |
| Home Assistant, by its generic sensors | nothing at first (pause and stop later, if asked) | what is playing now, on which device, in what state |
| A request tool | nothing | whether the title with a given outside id is here, and which seasons |
| A statistics tool | nothing | every person's play history, the people, the devices |

So three steps, each wider than the last, built in this order and only as asked for:

1. **A scan of paths, open to the home network.** One route taking a list of paths, and
   Sonarr's and Radarr's own webhook body as they send it, since neither will add a connection
   for a new server. "Home" is the rule the core has (`internal/core/home`), which already
   excepts a tunnel's and a relay's private addresses. A scan looks only under a library's
   folders and removes nothing outside the path. The answer does not say whether a path exists.
   A generous limit per calling address; tripping it raises a Needs attention item naming the
   address. Small. The design question: turning a path as the tool sees it into a node and root
   (roots are each node's own, D107).
2. **A key for local clients, and the reads that name no person.** The key is D154's `api_key`:
   made and revoked by an admin, shown once, sent in a header, good from the home network
   alone, each with a named scope. First scope, "library": counts, a title by its outside id
   with the seasons held, what was added lately. Medium, most of it the key: no schema change,
   but each route's check must honour the scope, and the same limit and alert apply per key.
3. **A second scope, "activity"**: what is playing now, then the play history. It names people
   and devices, so it is its own scope, off unless the admin grants it, and the Privacy page
   says what a key so scoped can read. Medium with the history route (whether a play was direct
   or transcoded is not stored today).

Not offered at this level: control of playback, any write but the scan, a key that works from
away.

- Payback: step 1 alone makes a new file show at once everywhere, where today a library on a
  network filesystem waits up to a day. Steps 2 and 3 serve the generic consumers at once
  (Homepage, Home Assistant's sensors, Grafana); the named statistics and request tools read
  Plex's or Jellyfin's API and will not read ours until someone writes that.
- Risk: each route opened is one a household's set-up comes to depend on. D313 §7 would be
  amended to promise these routes and no others.
- To decide: step 1 as written; the scopes' names and contents when step 2 is wanted.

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

Not outside systems, but what section 1 ranks highest among what Orpheum lacks: sign-in by OIDC
(large, a dependency, D20) and the history page above. Automatic subtitle fetching is not
proposed (the owner, 2026-12-05): it would spend the server's one OpenSubtitles allowance on
files nobody asked subtitles for, to save a couple of presses.

**Decided since (D620, 2026-12-05):** no history page. What a person watched shows on the title's
own page; figures naming no one may come if people want them. The history rows below are kept as
written, and are not to be built.

## 4. Effort against payback

| | Effort | Who gains | When worth it |
| --- | --- | --- | --- |
| Level 0 | small | every tester with Sonarr or Bazarr | now |
| Level 1, step 1 | small | every household with Sonarr or Radarr | now |
| Level 1, steps 2 and 3 | medium each | households with a dashboard or Home Assistant | on a tester's ask |
| Level 2 groundwork | medium, twice | nobody directly | when the second listener is asked for; item 1 sooner, for the bug |
| A second tracker | medium | few | if Trakt's policy turns, or on a tester's ask |
| Webhooks | medium to large | enthusiasts with Home Assistant or Discord | on a tester's ask |
| History page | medium | most households | on its own merits, any time |
| Level 3 | large, lasting | households that share with friends (requests), enthusiasts (statistics) | only if the beta shows the tools are what keeps people away |

## 5. Recommendation

1. Level 0 with the release that carries Trakt.
2. Level 1's step 1 (the open scan of paths) with it or straight after: small, and it fixes a
   real wait. Steps 2 and 3 when a household wants a tool to read.
3. From level 2, only item 1 now (one way to tell listeners, with the sign-out fix). The rest
   when a second listener is asked for.
4. The history page weighed as a feature in its own right, ahead of webhooks or a second
   tracker.
5. Level 3 not now. Ask the two beta households what they run beside their server; that answer
   is better evidence than any count here.

## 6. Not verified

Which calls Trakt's Jellyfin sync makes; Home Assistant's generic doors (from its analytics, not
its source); whether Seerr runs with no server set; the newer servers' claims for their Jellyfin
subsets; Simkl's size. The Reddit counts are by keyword over threads chosen for the subject, and
all the votes and surveys are of enthusiasts.
