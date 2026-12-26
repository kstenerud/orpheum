> **ABOUTME:** The plan for a Safety and security page among the server's admin pages: every
> setting that bears on who can reach the server and what they can do, gathered on one page, each
> with its state, what that state means, and a link to where it is changed. The owner's to decide.

# Safety and Security View

- **Status:** DEFERRED — 2026-12-25, by the owner, the day it was written: it needs research and much design. The page is to edit each setting on it directly, not point to where it is set; some settings are not to be editable there; and some likely want better defaults
  (§0). Nothing decided, nothing built. Taking it up again starts from that research, not
  from §3–§8 as written.
- **Depends on:** [D856](../../decisions/working-notes.md) (administration from away, decided and
  not yet built) for one line of §3.
- **Decisions:** none of its own. It applies [D130](../../decisions/working-notes.md),
  [D194](../../decisions/working-notes.md), [D278](../../decisions/working-notes.md),
  [D297](../../decisions/working-notes.md), [D312](../../decisions/working-notes.md),
  [D538](../../decisions/working-notes.md), [D830](../../decisions/working-notes.md) and
  [D836](../../decisions/working-notes.md), and would need the owner to amend ui.md rule 16 and
  D830 (§7, question 1).

## 0. Deferred

> OK, it sounds like this security page is going to take a lot more work. Let's defer it, because
> it's going to take research and a lot of design as I'll want it to support editing things
> directly, not pointing to where they are set. And there are probably things that I don't want
> editable there. And there are probably settings that could use btter defaults.

The sketch below points to where each setting is changed; the page the owner wants changes it in
place. Which settings it may change, and which defaults to change first, are the research it waits
on. The D859 capabilities this sketch lists left the server on 2026-12-25.

## 1. The owner's request

> I want a plan built around the idea of making a safety & security view that shows the important
> settings that impact security. It would be one of the top-level server admin menus.
>
> — the owner, 2026-12-25

Today the settings that bear on security are spread over five homes: People, Network, Settings,
Advanced settings and the config file, which no page shows. An admin who asks "is this server
safe?" has no one place to read the answer. This page is that place.

## 2. Inventory

Every setting that bears on security, by the group the page would show it in. "Who" is who can
change it: an admin on a page, or whoever edits the config file (the person who installed the
server). Paths are from the repository's root.

### 2.1 Who can get in

| Setting | What it controls | Default | Who, where | Governs | Where in the code |
| --- | --- | --- | --- | --- | --- |
| The people and their roles | who has an account, and which are administrators | the first admin, made with the setup code | an admin, People | D125, D130 | `web/apps/web/src/people*.tsx`, `internal/core/auth/auth.go` |
| A role's capabilities | what each role may do: administer, watch from outside the house, host Watch Together, link Trakt, edit details, delete media, download | admin: all seven; user: away, Watch Together, Trakt | an admin, People, a role | D130, D610 | `web/apps/web/src/role-dialog.tsx`, `internal/core/auth/roles.go`, `internal/store/migrations/0086_baseline.sql`, `0106_trakt_link.sql` |
| Open invitations | links that make an account | each lives 7 days (`registrationInvitationLifeDays`) | an admin, People; the life in Advanced settings | D218 §1 | `internal/core/settings/registry.go` |
| Open password reset links | links that set a person's password | each lives 60 minutes (`passwordResetLinkLifeMinutes`) | an admin, People; the life in Advanced settings | D466 §3 | `internal/core/settings/registry.go` |
| Each person's devices | the signed-in sessions and paired devices | — | the person, or an admin, People | D292 §4, D321 | `web/apps/web/src/locales/en-people.ts` |
| Session idle expiry | how long a session unused stays signed in; sessions end on idle only, never absolutely | 2160 hours (90 days); 1 hour to 10 years | an admin, Settings, Household | D154 §3 | `internal/core/settings/registry.go`, `internal/core/auth/auth.go` |
| Sign-in failures allowed | failures in a window before an account, an address or everywhere is slowed | 5 in 900 s; ×4 a network, ×10 everywhere; an answer held 2 s | an admin, Advanced settings, Accounts | D194 §2, D312 §8, §17 | `internal/core/settings/registry.go`, `internal/core/auth/limiter.go` |
| Password hashing | Argon2id's memory, passes and threads | 65536 KiB, 3, 4; least 8 KiB, 1, 1 | an admin, Advanced settings, Accounts | D194 §2 | `internal/core/settings/registry.go` |
| Pairing codes | how many device codes a network, and the whole site, may have open; how long before a code shows | 5, 20; 15 s | an admin, Advanced settings | D288 §6, D321 | `internal/core/settings/registry_sweep.go` |
| Media token idle expiry | how long a link to a stream stays good unused | 4 hours | an admin, Advanced settings | D217 §2 | `internal/core/settings/registry.go` |
| The setup code and `reset-admin` | making the first admin, and recovering one, from the machine | `SETUP-CODE.txt` in the data folder while no admin exists | whoever has the machine | D294 | `cmd/orpheum/doc.go` |

### 2.2 From where

| Setting | What it controls | Default | Who, where | Governs | Where in the code |
| --- | --- | --- | --- | --- | --- |
| Administration from away | whether an admin's session administers from outside the house | off, for the server (the setting `shouldAdministerFromAway`, D866) | an admin, Network, asked first when turned off from away | D302, D606, D856, D860, D866 | `web/apps/web/src/network.tsx` |
| HTTPS and its name | whether the server answers the internet at all, under which name | off: `domain` empty | the config file (`[https]`, written from `values.toml`) | D243 §6, D261 §5 | `cmd/orpheum/config.go`, `internal/deployment/templates/values.toml` |
| The certificate | the HTTPS certificate, and when it is renewed | renewed 30 days before expiry (`certificateRenewBeforeDays`) | automatic; shown on Network | D243 §6, D834 §5 | `web/apps/web/src/network-warnings.tsx` |
| The away port | an HTTPS port whose every request counts as away | none | the config file (`https.away_listen`) | D593 §1–§3 | `cmd/orpheum/config.go` |
| Opening the router's port | whether the server asks the router (UPnP, PCP, NAT-PMP) to forward the HTTPS port | on (`shouldMapPorts`) | an admin, Network | D273 §7 | `web/apps/web/src/network.tsx`, `internal/core/settings/registry.go` |
| What counts as home | the networks from which a request is at home; the networks never home (a tunnel's) | every private range, loopback and the server's /64, less its own bridges | the config file (`home_networks`, `not_home_networks`, `address_at_home_from_default_route`) | D297 §6, D300 §3, D452, D454 §5 | `cmd/orpheum/config.go` |
| This machine's own port | plain HTTP on the machine's loopback, counted as home | as the install writes it | the config file (`this_machine_listen`) | D334 §4 | `cmd/orpheum/config.go` |
| Host names answered | the names the plain-HTTP listener answers; others are refused, against DNS rebinding | the IP addresses and the HTTPS name | the config file (`host_names`) | S15 | `cmd/orpheum/config.go` |
| The voice relay | a TURN relay for Watch Together, and its credentials' life | off: `public_address` empty; 24 hours | the config file (`[turn]`); the life in Advanced settings | D243 §8 | `cmd/orpheum/config.go` |
| The household relay | a relay of the household's own | off | an admin, Network | D604 | `web/apps/web/src/network.tsx` |
| WebRTC connections | how many connections the server takes, and from one network | 64, 64 | the config file; Advanced settings | D300, D348 | `cmd/orpheum/config.go`, `internal/core/settings/registry.go` |
| Discovery | the addresses the server publishes, and to whom | as the install writes them | the config file (`[discovery]`) | D312 §15, D437, D618 §3 | `cmd/orpheum/config.go` |
| The scan route | a route open from home with no credential, rate-limited | open at home | — | D619 | `internal/core/api/` |

### 2.3 What guests can do

| Setting | What it controls | Default | Who, where | Governs | Where in the code |
| --- | --- | --- | --- | --- | --- |
| Hosting Watch Together | which roles may make a session, whose link admits strangers | admin and user roles | an admin, People, a role | D130, D346 | `internal/core/auth/auth.go` |
| A Watch Together link's life | how long a link admits, and how long an idle session lasts | 3600 s; 6 hours | an admin, Advanced settings, Watch Together | D346 | `internal/core/settings/registry_together.go` |

### 2.4 Secrets and outside services

| Setting | What it controls | Default | Who, where | Governs | Where in the code |
| --- | --- | --- | --- | --- | --- |
| The server's keys | `secret.key`, which seals every secret, and never enters the database | made at install | nobody; a lost or refused key is a warning | D194, D618 §3 | `internal/core/secrets/store.go` |
| Secrets entered | the TMDB key, the OpenSubtitles account, the DNS provider's token | none | an admin, Settings, Services | D194, D224 | `web/apps/web/src/settings-services.tsx` |
| Secrets the server makes | the voice relay's and the household relay's | made when needed | nobody | D243 §8, D604 | `internal/core/secrets/store.go` |
| Digits of a secret shown | how many last characters of a secret a page shows | 4 (`secretLastCharsShown`) | an admin, Advanced settings | D194 §3 | `internal/core/settings/registry.go` |
| Trakt | whether people may link Trakt, which sends what they watch out of the house | on (`shouldUseTrakt`) | an admin, Settings, Services | D610 | `web/apps/web/src/settings-services.tsx` |
| Backup copies | a folder each backup is copied to, with the server's keys | none, but on Windows installs | the config file (`backup_copies`) | D594 | `cmd/orpheum/config.go` |

### 2.5 This server's exposure

| Setting | What it controls | Default | Who, where | Governs | Where in the code |
| --- | --- | --- | --- | --- | --- |
| Checking for updates | whether the server learns of new releases, security fixes and withdrawn releases | on (`shouldCheckForUpdates`), hourly | an admin, Updates and backups | D184, D852, D861 | `internal/core/settings/registry.go` |
| Debugging endpoints | pprof and metrics, on loopback only | off, off | an admin, Advanced settings, Diagnostics | D91 | `internal/core/settings/registry.go` |
| The pages for development | shows the UI gallery while on | off (`shouldShowDeveloperPages`) | an admin, Advanced settings | D830 | `web/apps/web/src/app-shell.tsx` |
| The node's confinement | whether the media node must run confined, or may run without it | `available` in a release, `report` on staging | the config file (`node.confinement_policy`); an admin lets a locked node run | D112, D273, D450 §1, D454 §3 | `cmd/orpheum/config.go`, `internal/deployment/templates/node.toml` |
| The version running | whether this release has a security fix waiting, or was withdrawn | — | an admin, Updates and backups | D835 §4, D852 | `internal/core/api/needs_attention_pages.go` |

## 3. What the view shows

One page, five sections in the order of §2. Each line is one setting or one fact: its state in a
few words, what that state means for the household in one plain sentence, and a link to its home.

| Section | Example line |
| --- | --- |
| Who can get in | "3 people, 1 administrator. 2 invitations open." → People |
| Who can get in | "A session unused for 90 days signs out." → Settings |
| From where | "Reachable from the internet as [the server's name]. Certificate good until 14 March." → Network |
| From where | "Administrators can change settings from outside the house." → (the config file; §7 question 5) |
| From where | "The router forwards the internet to this server." → Network |
| What guests can do | "Anyone with a Watch Together link can join for an hour." → Advanced settings |
| Secrets and outside services | "TMDB, OpenSubtitles and the DNS provider's token are set. Trakt is on." → Settings |
| This server's exposure | "The server checks for updates, and this release has no fix waiting." → Updates and backups |

Problems come first (ui.md rule 13, principles §40): a line in trouble leads its section and wears
the warning sign; everything working follows, in the quiet style.

### 3.1 Edit in place, or show and link

- **Show and link (recommended).** Each line shows its state and links to its home, the page that
  already changes it. Each setting keeps one home (principles §39); the page cannot drift from the
  page that changes it, because it changes nothing; it is one read and one page to build. A change
  takes one more click.
- **Edit in place.** Each line carries its own switch or field (a `SettingLine`, D844). The admin
  changes what they read without leaving. Each setting then has two homes, which ui.md rule 16
  allows only Advanced settings; the page needs every writer the others have; and a person who
  changes "Watch from outside the house" here will not see the role it belongs to.

The recommendation is show and link. A line that the config file alone changes says so in words
("set in the server's config file") and links to the setup guide, since no page can change it.
Administering from away was one such line until D860 made it a setting on Network.

### 3.2 What the interface standard asks

- **One home.** ui.md rule 16 says each fact has one home, and only Advanced settings repeats; it
  also says working is silent. This page shows working states and repeats facts other pages own.
  It needs the owner's amendment, as Advanced settings has one (§7, question 1).
- **A page answers a question** (D830). Its question: "Who can reach this server, from where, and
  what can they do?"
- **The words are the household's.** No "TLS", "ACME", "UPnP" or "Argon2" on the page; Advanced
  settings keeps those names.
- **An admin's page.** Only an admin sees it, and the read is admin-only.

## 4. Where it sits

Server's list today (`web/apps/web/src/app-shell.tsx`, D830):

1. Overview
2. Libraries
3. People
4. Network
5. Updates and backups
6. Settings
7. Diagnostics

The new page goes **after Network, as "Safety and security"**: most of its lines link to People
and Network, and it reads as the summary of the two. Its alternatives are last before Diagnostics,
or as a section of Overview (which keeps the list at seven, but Overview answers "is everything
working?", not this question).

## 5. Warnings

The admin warning sign (D278, D280, D538 §12, D723 §7) already carries the security problems, from
`GET /needs-attention` (`internal/core/api/needs_attention_pages.go`): certificateMissing,
keyRefused, keyMissing, secretNeedsReentry, securityFix, releaseWithdrawn, stoodAside,
copyRefused, rekeyEquivocated, homePortExposed, wrongLinks, scansLimited and machineLocked.
Each has its home page today.

- **The page reads them; it does not own them.** Each shows on the page as a problem line linking
  to its home. The sign's count is unchanged, and no kind moves page.
- **New kinds, only for a real problem.** Three states deserve the sign and are not in it today:
  - password hashing set below its starting value (§6);
  - a role that ticks a capability nothing enforces (§6);
  - the update check unanswered or off, since then the server learns of no security fix.
- **A choice is not a problem.** Administration from away, HTTPS on, Trakt on and the router's port
  opened are the owner's or the admin's choices: the page shows them as states, never as warnings.

Whether a new kind's home is this page or the page that changes it is §7, question 4.

## 6. What looks wrong today

Found while taking the inventory, and kept as found. Since fixed (2026-12-25): the unchecked
capabilities by D859; the hashing floor, a session's year, the port mapping off, the keys apart from
the copies and the failed sign-ins' trace by D861 §1–5; administration from away as the server's
setting by D860.

- **"Watch from outside the house" is enforced nowhere.** The `remoteAccess` capability is offered
  on every role, labelled so, and granted by default; nothing in the core checks it. An admin who
  unticks it for a role believes those people cannot watch away, and they can. `deleteMedia` and
  `download` are offered the same way, though their features may not exist yet.
- **Password hashing can be weakened to nothing.** Advanced settings lets Argon2id's memory go to 8
  KiB and its passes to 1; every password set while they are that low is hashed weakly.
- **Sessions never end on their own.** Sessions end on idle only (D154 §3), after 90 days, and the
  limit goes to 10 years; a stolen session used once a month never ends.
- **The router's port is opened by default.** `shouldMapPorts` starts on, so a discovery that
  publishes the server opens the house's router to it without a question.
- **A backup copy holds the keys.** `backup_copies` writes the server's keys beside the backup
  (D594): whoever has the copy can unseal every secret.
- **Failed sign-ins leave no trace.** They are counted in memory only, so neither a page nor the
  log can say someone tried.
- **Security fixes stop if an admin turns the update check off.** `shouldCheckForUpdates` starts
  on (D861 §6): the server checks at its start and hourly. Turned off, it learns of no fix and no
  withdrawn release until an admin presses Check now.
- **Administration from away will start on.** D856, once built, lets every admin session
  administer from anywhere by default; the per-admin switch it replaces started off.

## 7. Open questions for the owner

Each with the recommendation first.

1. **May this page repeat facts and show what works?** Recommended: yes, amend ui.md rule 16 and
   D830 to name this page beside Advanced settings as the second that repeats, and as the one page
   where working is shown. Otherwise: show only the problems, which the warning sign already does.
2. **Show and link, or edit in place?** Recommended: show and link (§3.1).
3. **Where in Server's list, and what name?** Recommended: "Safety and security", after Network.
   Otherwise: "Security"; or last before Diagnostics; or a section of Overview.
4. **Which states earn the warning sign, and where is their home?** Recommended: the three in §5,
   each homed on the page that changes it (Advanced settings, People, Updates and backups), with
   this page listing them. Otherwise: home them on this page.
5. **Should the config file's settings show, though no page changes them?** Recommended: yes,
   those in §2 that decide exposure (HTTPS, administration from away, the away port, the voice
   relay, backup copies, the node's confinement), each saying it is set in the config file.
6. **What of the findings in §6?** Recommended: fix "Watch from outside the house" first (enforce
   it, or take it off the role page); raise the Argon2id floors to the starting values; ask the
   owner whether sessions take an absolute limit and whether `shouldMapPorts` asks first. Each is
   its own change, before or beside this page.
7. **Should failed sign-ins be shown?** Recommended: yes, a count of the last day's on this page,
   which needs them recorded (§6). Otherwise: leave them in memory, as D312 §8 has them.

## 8. Build steps

1. **The read.** `GET /security`, admin-only (`callableBy(capabilityAdmin)`), one body built from
   the config, the settings registry, the people and roles, which secrets are set (never their
   values, D194), the certificate, discovery, and the attention items of §5. Its types in
   `internal/core/api/`, its route beside `needs_attention.go`. It writes nothing.
2. **The page.** `web/apps/web/src/security.tsx`, lazy-loaded, its screen in `adminScreens`
   (`navigation-places.ts`), its entry in `destinations` (`app-shell.tsx`), its route
   (`router.ts`), its words in a new `locales/en-security.ts`. Built from `Page`, `Section`,
   `Needs you` and `StatusNote`; each line a link.
3. **The tests.**
   - Go: the read is refused a non-admin; it carries no secret's value; each state it reports
     follows its source (a setting changed, a role changed, HTTPS off).
   - A registry test: every setting the registry marks as bearing on security appears in the read,
     so a new one cannot be forgotten (rule 10; its `TestArch_` name cited in the package's
     `doc.go`).
   - Web: the page puts problems first; each line links to its home; a non-admin never sees the
     entry.
4. **The new warning kinds**, if question 4 is answered: their checks, their words, and tests.
5. **The decision** that records the owner's answers, written when they are given.

Rough size: the read and its tests about a day; the page and its tests about a day; the warning
kinds half a day each. Two to three days, without the fixes of §6.
