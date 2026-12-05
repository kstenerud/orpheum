> **ABOUTME:** A household's own discovery in place of the paid one. It covers what runs today (by
> a run on 2026-11-30), what is decided, and the gaps to a household really using one: install,
> certificates, reachability, sign-in, how each device learns the address, updates and failure.
> Then the security model, an initial design, the phases that would build it, and the owner's open
> questions. Nothing in it is decided until the owner answers.

# A Household's Own Discovery

- **State against the code (2026-12-05):** decided (D603, D608) and its command built (`orpheum discovery`, `cmd/orpheum/own_discovery.go`); the Status below is from before both.
- **Status:** PROPOSED. Written 2026-11-30 by an agent at the owner's request: research and an
  initial design for a household's own discovery and its own relay. Every choice that no decision
  already makes is a proposal, marked as one, with its alternatives; §9 asks the owner. Its
  companion for the relay is [household-relay.md](household-relay.md).
- **Depends on:** [discovery-mode.md](discovery-mode.md), W4b: the `discovery/single` package
  and its build steps. This plan does not repeat them; it says what a household needs beyond them.
  Also [discovery-core.md](discovery-core.md), the core's side, and
  [the discovery protocol](../discovery-protocol.md).
- **Related:** [household-relay.md](household-relay.md),
  [the self-hosted discovery research](../research/self-hosted-discovery-2026-11-13.md) (the
  evidence this plan updates), [hosted-relay.md](hosted-relay.md).

**Why this is a file of its own, not a section of `discovery-mode.md`.** That plan builds the
`single` package step by step, W4b.1 to W4b.8. This one is about a household running the result:
the command, the install, names, devices and failure. Where a W4b step already covers a piece, this
plan names the step and does not restate it.

**Standalone already works, and is not this plan's subject.** A core alone needs no discovery: it
is reached over the LAN by its own address, with its own sign-in, and shows no banner at home
([D527](../../decisions/working-notes.md) §3). A household's own discovery is for reaching that
core from **away**, without the paid service.

## 1. What exists and runs today

The run was on 2026-11-30, from this repository:

- in a scratch directory under `/tmp`;
- on localhost only, with no media;
- with every process killed by its pid, and the directory removed after.

| Command | Outcome |
| --- | --- |
| `go build -o /tmp/hhresearch/orpheum ./cmd/orpheum` | builds (15 s) |
| `orpheum discovery` | refused, exit 2: `orpheum: unknown subcommand "discovery"`; the usage list has no discovery mode |
| `orpheum dev discovery` (release build) | refused: `orpheum: unknown subcommand "dev"` |
| `go build -tags dev -o /tmp/hhresearch/orpheum-dev ./cmd/orpheum` | builds |
| `orpheum-dev dev discovery --listen 127.0.0.1:18080 --state dstate` | refused, exit 1: `orpheum: no web client: this binary was built without one, or ORPHEUM_DEV_WEB_CLIENT names a directory holding none` |
| the same, with `ORPHEUM_DEV_WEB_CLIENT` naming a directory holding a stub `index.html` | started: `serving the discovery at http://127.0.0.1:18080` |
| `curl …/.well-known/orpheum-discovery` | 200: a signed address document made for the run (`orpheum-signed address 1`, `name Development`, `issuer http://127.0.0.1:18080`, `core-api …/core/v1`, …) |
| `curl …/client/v1/locate` without the protocol header | 400 `{"code":"unsupportedVersion","message":"Orpheum-Discovery-Protocol : this discovery serves 1.x"}` |
| `curl -H 'Orpheum-Discovery-Protocol: 1.0' …/core/v1/status` | 401 `No session: open one first` |
| `orpheum pair --help` | the flag `-discovery`: "the issuer of the discovery to connect to … (default \"https://orpheum.cc\")" |

What this shows:

- **A release binary has no discovery mode.** `orpheum discovery` is an unknown subcommand, by the
  run above.
- **The single-target discovery is a built, tested library**, `discovery/single`. It covers:
  - one core, its session and its signalling;
  - offers, and locating by hashes and locators;
  - the core's ACME challenge records;
  - the signed well-known files, served byte for byte;
  - compat ([D586](../../decisions/working-notes.md) §6).

  Its invariants and their tests are in `discovery/single/doc.go`, for example
  `TestOffer_PassesTheOfferToTheCoreAndReturnsItsAnswer`.
- **Only a development build serves it**, as `orpheum dev discovery`
  (`cmd/orpheum/dev_discovery.go`, build tag `dev`). That command:
  - makes a one-key root chain for the run;
  - claims the core by the core's own code, through `/dev/claim`;
  - serves the web client on the same origin.

  The end-to-end browser test `web/e2e/through-discovery.spec.ts` drives a core through it (W4b.6).
- **The core's side is built for any discovery.**
  - The Network page takes an issuer (`web/apps/web/src/system-discovery-connect.tsx`).
  - `orpheum pair --discovery <issuer>` takes one on the command line
    ([D334](../../decisions/working-notes.md)).
  - A discovery that is not the suggested one is enrolled only by the identity its admin confirms
    (`TestConnect_AnOwnDiscoveryIsEnrolledOnlyByTheIdentityItsAdminConfirms`).
- **A household's own TURN already reaches its devices through either discovery.** The core puts
  its relay in the heartbeat's `turn` (`relayForFound` in `cmd/orpheum/discovery.go`). `single`
  appends it to every found answer (`discovery/single/client.go`), and so does the paid service.
- **These are not in `single`:**
  - the claim by the key the account, or the command, makes (`/core/v1/claim`;
    [D310](../../decisions/working-notes.md) §5, §7–8);
  - the link token ([D527](../../decisions/working-notes.md) §2.1, `/core/v1/link-token`);
  - device codes ([D293](../../decisions/working-notes.md) §2);
  - STUN (W4b.3);
  - the `lan` path and rate limits (W4b.4);
  - the conformance suite `discovery/discoverytest` (W4b.7).

  This list comes from reading which `discoveryproto.Path…` constants `discovery/single/*.go`
  uses, 2026-11-30.
- **ACME is already in the binary.** `internal/core/certificate` obtains certificates by DNS-01
  with `golang.org/x/crypto/acme`, an allowed dependency (`deps/go.allow`). `pion/stun` is allowed
  too. That answers the research's question: ACME needs no new dependency.

## 2. What is decided

- **[D273](../../decisions/working-notes.md) §3**: the free alternative to the paid service is the
  household's own discovery: single-target, one VPS for one core.
- **[D274](../../decisions/working-notes.md) §5**: it has the paid tier's shape, WebRTC first and
  direct paths later. Its "serves the web app, taking the files from the core" is out of date: see
  D308 below.
- **[D275](../../decisions/working-notes.md) §1**: the public building blocks live under
  `discovery/`, and the closed service imports them.
- **[D298](../../decisions/working-notes.md)**: no realm when self-hosting.
- **[D308](../../decisions/working-notes.md)**: the discovery's origin serves a small loader, and
  each core serves its own client.
- **[D310](../../decisions/working-notes.md) §1, §7**: an own discovery comes with the open beta
  (§1). It enrols its core the same way the paid one does (§7):
  1. the discovery's command line gives a one-time key;
  2. the core is pointed at the household's domain;
  3. the admin enters the key at home.
- **[D391](../../decisions/working-notes.md) §2, §8**: a discovery is a key set. An own discovery
  depends on nothing of the owner's, except the software and, by choice, the release record's
  published locations.
- **[D394](../../decisions/working-notes.md)**: a self-hoster's keys are made by software.
  **[D395](../../decisions/working-notes.md)**: the recovery key.
- **[D465](../../decisions/working-notes.md), [D467](../../decisions/working-notes.md)**: a Cast
  receiver is served at the loader's origin, the one address Google's console names.
- **[D527](../../decisions/working-notes.md)**: the core links to the paid discovery through the
  discovery's account page. Standalone works at home with no banner (§3).
- **[D586](../../decisions/working-notes.md)**: compat, the "are we compatible?" answer, which
  `single` gives (§6).
- **[D461](../../decisions/working-notes.md)**: a pasted compose file keeps working.
  **[D594](../../decisions/working-notes.md)**: Windows has its own compose file.

**Not decided anywhere I found:**

- the command's name and config;
- how the discovery gets its own certificate;
- how TVs sign in through it;
- Cast;
- its install route.

§9 asks about each.

## 3. The gaps to real household use

### 3.1 Install route

**The install is a small VPS, whatever the core runs on.** The discovery must answer on a public
address that the core and every device reach. A household behind CGNAT or DS-Lite has no such
address at home; the owner's own house is one (`deploy/vps/README.md`).

**OMV, Synology and Windows are where the core runs, and need nothing new.** The core points at the
discovery from its Network page.

The research's price for the VPS is Hetzner's CX23: €5.99 a month, with at least 20 TB of traffic
in the EU. That figure is from [relay costs](../research/relay-costs-2026-11-06.md), which sources
it to Hetzner's pages, 2026-11-06.

**Built in H1 and H2:** the command, `deploy/discovery/compose.yaml` for the VPS, and the guide
`deploy/discovery/README.md` (Docker, or the program under systemd).

**Missing:** the compose file's frozen copy (D461's freezing applies from its first release, when
`scripts/check_released_compose.py` takes the file into its list).

A home server with a real public IPv4 address could host the discovery too. The 2026-11-13 research
left that shape out of the first release, and so does this plan.

### 3.2 Certificates and names

**The discovery needs a name with a certificate.** An issuer must be https, or http only on the
machine itself (`TestConnect_RefusesAnIssuerThatIsNotAnHTTPSOrigin`). There are two routes
(discovery-mode Q5):

- its own ACME: HTTP-01, or TLS-ALPN-01 on its own port 443. x/crypto/acme is already in the build.
- plain HTTP on the loopback, behind a reverse proxy the household already runs.

**The signed address document names the client origin and the loader origin.** On one VPS each can
have a name of its own, or both can be the discovery's own name, as the dev discovery serves one
origin.

**The core's own direct names under a zone (`<coreId>.<zone>`) need a DNS provider's token on the
discovery.** Until then the core is reached by WebRTC alone, as `single`'s code says: "WebRTC alone
until single publishes direct names".

### 3.3 Reachability and CGNAT

**The core's side works behind CGNAT.** The core dials out to the discovery and holds its
signalling connection open.

**A device reaches the core by WebRTC, through the discovery's signalling.** Where both ends are
behind symmetric NATs, the connection needs a relay; that is
[household-relay.md](household-relay.md).

**`single` does not serve STUN yet (W4b.3).** Until it does:

- the discovery's address document names public STUN servers, or none;
- the core's own `[webrtc] stun_servers` apply.

**One VPS cannot measure a NAT's mapping the paid way.** It has one IPv4 address, and the
measurement needs two (discovery-mode Q7).

### 3.4 Accounts and sign-in

**An own discovery has no accounts.** The household's people sign in to the core with the core's
accounts, as at home, and no realm sits on the discovery (D298). The admin's only credential on the
discovery is the VPS's shell.

**What is missing is the link step.**

- The paid service's Connect button sends the admin to an account page (D527 §2.1). An own
  discovery has no such page.
- D310 §7 has the command print a one-time key instead. `single` does not yet take one.

### 3.5 How each device learns the address

| Device | Today on the paid service | On an own discovery |
| --- | --- | --- |
| Phone or computer browser | the person's link, `https://<client origin>/#<coreId>.<secret>.<fingerprint>` (`discovery/link`) | the same link, at the household's origin; it works once the command exists, since the dev run serves it |
| TV browser, or TV app with no link | a device code through the service (D293 §2) | **missing**: `single` has no device codes, and a device with no link cannot locate the core to ask for one (discovery-mode Q6) |
| Chromecast | the receiver at the loader's origin, registered with Google (D465, D467) | **missing**: see below the table |
| Any device at home | the core's own address (standalone) | unchanged |

**Why Chromecast is missing.** Google's console names one receiver address, and a household's loader
origin is another. So either:

- the household registers a receiver of its own, a developer registration whose fee and terms are
  UNVERIFIED (the research's "Not tried"); or
- it uses the owner's published receiver, which D391 §8 allows only by choice.

### 3.6 Updates

**The discovery is the same `orpheum` binary and image as the core**, so it updates by the same
pull. Compat (D586) says when a core's client and the discovery's loader no longer speak the same
version, and `single` answers it. Whether the discovery trusts Orpheum's release records is its
operator's choice (D391 §8).

**Built in H2:** the guide (`deploy/discovery/README.md`) states that the household keeps the
discovery at the core's release or newer, and has the update step.

### 3.7 What breaks when it is down

- **Away from home, finding the core and starting a connection fail.** Locating and the offer both
  go through the discovery. A connection already open should continue, since the media flows from
  device to core; UNVERIFIED, not run here.
- **At home, nothing breaks.** Standalone works on the LAN (D527 §3).
- **Direct names keep working** while their DNS records stand, once a household publishes them.
- **The discovery's identity is its key state on the VPS.** Lost without its recovery key (D395),
  every core and every link must be enrolled again. No guide covers backing it up yet.

## 4. The security model, in plain terms

**What the discovery holds:**

- its own signing keys;
- the core's public identity and its current addresses;
- the hashes of its links, never the links' secrets (`discovery/link`);
- for a while, the offers and answers it passes.

It holds **no media, no passwords and no accounts.**

**What a stolen VPS can do:**

- stop the household's remote access;
- see when devices connect, and from which network: it keeps the asking prefix (`ClientPrefix`);
- serve a forged loader page to a person opening a link. This is the serious one, since that page is
  code the person runs.

**What a stolen VPS cannot do:**

- pass as the core: a device checks the core's identity against the fingerprint in its own link at
  first contact;
- read the media: WebRTC encrypts it end to end;
- sign a new address document without the keys. With the keys stolen too, the recovery key moves
  the identity (D395).

**What the owner of Orpheum can do to it: nothing** (D391 §8). The software is the household's to
update.

**What is open to abuse from outside: the discovery's public endpoints.** The paid service rate
limits them; `single` does not yet (W4b.4).

## 5. An initial design (proposed)

### Components

**One new release subcommand: `orpheum discovery --config <file>`.** It serves:

- `discovery/single`;
- the loader, from the web client built into the binary (the dev discovery's `webClientFiles`).

It keeps the root chain in its state directory, rather than making one for each run.

**Two helper subcommands:**

- `orpheum discovery key` prints a one-time enrolment key (D310 §7). A new key replaces the old.
- `orpheum discovery recovery` is the D395 step: it prints the recovery key once, at first start.

### Config keys

TOML, with unknown keys refused, as `orpheum relay` does:

| Key | Default | Meaning |
| --- | --- | --- |
| `issuer` | required | the https origin that devices and the core reach it at |
| `state_dir` | required | the key set, the core's record, the published files |
| `listen` | `":443"` | where it serves |
| `certificate` | `"acme"` | one of three settings, below the table |
| `acme_email`, `acme_directory` | none; Let's Encrypt's | as the core's `[https]` |
| `client_origin`, `loader_origin` | the issuer | written into the signed address document |
| `stun` | `false` | serve STUN Binding on UDP 3478 (W4b.3) |
| `[zone]` | none | later: a DNS provider and token for the core's direct names |
| `log_format`, `log_level` | json, info | as the relay's |

The three settings of `certificate`:

- `"acme"`: TLS-ALPN-01 on `listen`.
- `"files"`: with `certificate_file` and `key_file`.
- `"none"`: plain HTTP behind a proxy, which then requires `listen` on the loopback.

### Flows

1. **Install.** The household starts the VPS's compose file. The first start:
   - makes the key set;
   - prints the recovery key once (D395), and the discovery's identity fingerprint;
   - gets its certificate.
2. **Enrol.**
   1. On the VPS, `orpheum discovery key` prints a key.
   2. At home, the admin opens Network and types the issuer.
   3. The admin confirms the fingerprint the page shows against the one printed. The core already
      asks this (§1).
   4. The admin enters the key.
   5. The core enrols, sends the key to `/core/v1/claim`, and is claimed.

   `single` gains the claim by key. `single.Claim`, by the core's own code, stays for tests and the
   dev discovery.
3. **Link.** On an own discovery, the Connect button is that enrolment: no account page and no link
   token. The core's links, made as today, name the household's client origin.
4. **Reach.**
   1. A person opens their link.
   2. The loader at the household's origin locates the core.
   3. It takes the paths and the ICE servers, the core's own relay among them.
   4. It offers WebRTC.
5. **TVs.** `single` takes a device code and passes the request to its one core over the signalling
   connection: discovery-mode Q6, option two. §9 Q3 asks.

## 6. Build order

Each phase is one batch, and carries the tests its behaviour needs (Rule 4).

1. **H1, the command.**
   - `orpheum discovery --config` in release builds: `single`, and the loader from the binary.
     **Built** (`cmd/orpheum/own_discovery.go`).
   - The key set, kept in `state_dir`; the recovery key printed once. **Built**, printed at the
     first start of `orpheum discovery` rather than by a `recovery` subcommand.
   - Certificate files, or none behind a proxy. **Built**; files are read at start, so a renewed
     certificate needs a restart; `"acme"` is H2's.
   - `orpheum discovery key`, and the claim by key in `single`. **Built** (`discovery/single/key.go`).
   - A VQ walk with a real core enrolling from its Network page. **Written** as VQ453, not
     walked.
   - One origin: `client_origin` defaults to the issuer, and the loader takes one origin with no
     `{core}` place as its one core's client origin, bound to the core its link names (D603;
     `web/apps/web/src/loader-config.ts`). A pattern holding `{core}` still works, as the paid
     service's does. **Built.**
2. **H2, its own certificate and the install.**
   - ACME TLS-ALPN-01 on `listen`. **Built** (`cmd/orpheum/own_discovery_tls.go`, by
     `internal/core/certificate`'s `TLSALPN`): the account key and certificate kept in `state_dir`
     at 0600, and renewed while running, with no restart. A real CA's check is VQ455. `"files"` is
     still read at start alone.
   - The VPS compose file, and the bare-Linux guide (the binary under systemd). **Built**
     (`deploy/discovery/`). The compose file is not yet frozen by the release gate (D461), whose
     list of published files is the owner's to extend.
   - The guide's backup of `state_dir`, and its update step. **Built** (`deploy/discovery/README.md`),
     with the rule that the discovery is kept at the core's release or newer.
3. **H3, devices without a link, and abuse.**
   - Device codes through the signalling connection.
   - W4b.4's rate limits.
   - The conformance suite `discovery/discoverytest`, so that `single` and the paid service are held
     to the same tests.
4. **H4, STUN and the `lan` path**: W4b.3, and the rest of W4b.4.
5. **H5, Cast and direct names**, by the owner's answers to Q4 and Q5.

## 7. What the research of 2026-11-13 says that no longer holds

- **"Nothing was run, since no `orpheum discovery` exists."** Still true of release builds, but a
  dev build now serves `single` (§1).
- **Its ACME dependency question** is answered: x/crypto/acme is already used (§1).
- **Its "core pushes its signed files by `PUT /core/v1/published`".** `single` already serves the
  well-known files byte for byte. Whether the push is still the route is W4b's to settle, not this
  plan's.
- **Its loader and client files, taken from the core**, are replaced: by D308 (each core serves its
  own client) and by the loader from the binary.
- **Its relay sections** are replaced by D558 and [household-relay.md](household-relay.md).

## 8. Not tried

- No Docker, and no network beyond localhost.
- No real core enrolled against a running discovery in this run; the browser test does that in CI.
- No ACME.
- No phone, TV or Chromecast.
- No web searches.

**UNVERIFIED:** the Cast registration's terms and fee, and whether an open connection survives the
discovery going down.

## 9. Questions for the owner

**Answered** (2026-12-01): the owner took every recommendation below, recorded as
[D603](../../decisions/working-notes.md).

I searched the decisions first; none of these is answered there.

1. **Is a household's own discovery for the open beta, or later?** D310 §1 puts it with the open
   beta; nothing names which batch.
   - *Recommendation:* H1 and H2 in the batch after the current one, since they reuse what is
     built; H3 to H5 after the beta's first households have used it.
   - *Alternatives:* all five phases before the open beta; or H1 alone, as a developer's preview.
2. **How does the discovery get its certificate?**
   - *Recommendation:* ACME TLS-ALPN-01 by default, with files, or none behind a proxy, as the other
     two settings. A household with a bare VPS then needs no other software.
   - *Alternatives:*
     - proxy only: Caddy or similar does ACME, so the binary carries one thing less and the
       household runs one thing more;
     - DNS-01 through a provider's token: needed anyway for direct names, but a token per provider.
3. **TVs on an own discovery: device codes through the signalling connection?**
   - *Recommendation:* yes. The discovery passes a device-code request to its one core, which sees
     the device's address as the paid route does.
   - *Alternatives:* paths without a locator, for this purpose alone (an unproven connection,
     protocol §2.5); or, on an own discovery, a TV signs in only at home.
4. **Cast on an own discovery.**
   - *Recommendation:* the household registers its own receiver, by the guide's steps, and the
     owner's receiver is not offered (D391 §8).
   - *Alternatives:* offer the owner's receiver as an opt-in; or no Cast away from home on an own
     discovery in its first release.
5. **The core's direct names on an own discovery.**
   - *Recommendation:* later, in H5. WebRTC carries everything, as `single` does today.
   - *Alternatives:* Cloudflare's API alone first, as the core's `[https]` already uses; or several
     providers.
6. **One VPS for the discovery and the household's relay?** It is the cheapest install, but both
   want port 443 (§5 here; household-relay.md §5).
   - *Recommendation:* yes, one VPS. The relay's TLS goes on 5349 in its first step, and shares 443
     only if devices are shown to need it.
   - *Alternatives:* two VPSs; or the 443 demultiplexer of the 2026-11-13 relay research.
