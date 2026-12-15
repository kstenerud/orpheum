> **ABOUTME:** A household's own TURN relay, working with the household's own discovery and with
> the paid one. It covers what runs today (by a run on 2026-11-30), what is decided, the gaps to a
> household really using one, the security model, and an initial design in which the core pairs its
> relay and makes the relay's credentials. It goes through the three pairings of relay and
> discovery, gives the phases, and ends with the owner's open questions. Nothing in it is decided
> until the owner answers.

# A Household's Own Relay

- **State against the code (2026-12-05):** decided as D604; how much of it is built was not checked. The Status below is from before the decision.
- **Status:** PROPOSED. Written 2026-11-30 by an agent at the owner's request: research and an
  initial design for a household's own discovery and its own relay. Every choice that no decision
  already makes is a proposal, marked as one, with its alternatives; §10 asks the owner. Its
  companion for the discovery is [household-discovery.md](household-discovery.md).
- **Depends on:** [hosted-relay.md](hosted-relay.md), the relay as built for the paid service,
  whose code this reuses. Also [D558](../../decisions/working-notes.md) and
  [D438](../../decisions/working-notes.md).
- **Related:**
  - [the household relay research](../research/household-relay-2026-11-13.md);
  - [the official relay research](../research/official-relay-2026-11-26.md) §4.4;
  - [relay costs](../research/relay-costs-2026-11-06.md);
  - [household-discovery.md](household-discovery.md).

**Why this is a file of its own, not a section of `hosted-relay.md`.** That plan is the build of
D558's first step, the relay the paid service runs, and it ends: "Not in this step: the pairing of a
household's own relay". This plan is that next step's design. It reuses the relay, the credential
and the one-household rule, and does not restate them.

**The relay is the last resort** (D558 §5). Standalone at home needs none. Most connections from
away go direct, and a relayed attempt starts only after 3 s
([D559](../../decisions/working-notes.md)).

## 1. What exists and runs today

The run was on 2026-11-30, in a scratch directory under `/tmp`:

- localhost only;
- a self-signed certificate made by `openssl`;
- a throwaway 48-byte secret;
- every process killed by its pid, and the directory removed after.

The config:

```toml
name = "relay.test"
public_address = "127.0.0.1"
listen = "127.0.0.1:13478"
listen_tls = "127.0.0.1:14443"
relay_port_min = 40000
relay_port_max = 40010
certificate_file = "/tmp/hhresearch/cert.pem"
key_file = "/tmp/hhresearch/key.pem"
secrets_file = "/tmp/hhresearch/secrets"
log_format = "text"
```

| Command | Outcome |
| --- | --- |
| `orpheum relay` | refused, exit 2: `orpheum relay: --config is required, and nothing after the flags` |
| `orpheum relay --config relay.toml`, secrets file at mode 0644 | refused, exit 1: `orpheum: the relay's secrets file /tmp/hhresearch/secrets: others than its owner may read or write it: chmod 600 it` |
| the same, at mode 0600 | started: `level=INFO msg="the relay is serving" logEvent=relayStarted name=relay.test listen=127.0.0.1:13478 listenTls=127.0.0.1:14443 secrets=1`; `ss` showed UDP 13478, TCP 13478 and TCP 14443 bound by its pid |
| with `[[announce]] url = "http://127.0.0.1:19999/…"` | refused: `orpheum: the relay announces to "http://127.0.0.1:19999/core/v1/relay-announcement", which is no https URL` |
| with `secret_line = 2`, in a file of one secret | refused: `orpheum: [[announce]] … names secret_line 2, which holds no secret` |

What this shows:

- **`orpheum relay` runs in release builds, in the hosted shape only.** It admits credentials made
  under a secret it shares with the discovery that makes them (`discovery/relaycred`). It announces
  itself to that discovery ([D567](../../decisions/working-notes.md)). It requires a CA's
  certificate and key files.
- **It has no pairing, no household mode and no way to learn a secret except its file.** That is
  from reading `cmd/orpheum/relay.go` and `internal/relay/doc.go`, and from the run.
- **Its rules are built and tested.** Each is enforced by a named test in `internal/relay/doc.go`:

  | Rule | Test |
  | --- | --- |
  | one household's ends only ([D558](../../decisions/working-notes.md) §4; its two clients too since D727 §1) | `TestRelay_ReachesNoOtherHouseholdNoCoreFromACoreAndNothingNotAnAllocation` |
  | every permission granted ([D560](../../decisions/working-notes.md)) | `TestRelay_GrantsAPermissionForAnyAddressAndCarriesNothingThere` |
  | idle allocations ended ([D561](../../decisions/working-notes.md)) | `TestRelay_EndsAnAllocationItsOwnerSendsNothingThroughForAMinute` |
  | the rate | `TestRelay_DropsWhatIsBeyondTheHouseholdsRate` |
  | the limits | `TestRelay_RefusesPastEachLimit` |
  | several secrets at once | `TestRelay_AdmitsACredentialUnderAnyOfItsSecretsAndRefusesAnyOther` |

  The last matters here: the relay already holds one secret a line.
- **Both discoveries already pass a core's own relay to its devices, first.** The core sends TURN
  servers in its heartbeat's `turn`.
  - `single` appends them to every found answer (`discovery/single/client.go`).
  - The paid service appends them, then its hosted relay after: "a household with a relay of its
    own uses that first" (orpheum-connect, `internal/clients/clients.go`, read 2026-11-30).
  - Today the core fills `turn` from its embedded voice relay (`relayForFound`,
    `cmd/orpheum/discovery.go`; `TestRelay_AdmitsTheDiscoverysCredentialsUntilTheyExpire` in
    `internal/core/turn`).

  I found no bound on the size or number of `turn` entries in either discovery (a grep, 2026-11-30;
  UNVERIFIED beyond it).
- **The core's embedded TURN, behind the owner's VPS and WireGuard tunnel, is a household-run relay
  of a kind today** (`deploy/vps/README.md`, [D243](../../decisions/working-notes.md) §7–8). It
  is built for Watch Together's voice, and it relays only to peers on the public internet
  (`TestRelay_ServesTCPAndRelaysOnlyToThePublicInternet`). I did not establish whether it can carry
  a device to its own core: not run here.

## 2. What is decided

- **[D438](../../decisions/working-notes.md)**, deferred 2026-11-06, then amended by D558:
  - one core, one relay (§2);
  - **the core enrols its relay, and the discovery learns of it only from the core**; the relay
    holds no discovery key (§3);
  - relayed playback is capped (§4).
- **[D448](../../decisions/working-notes.md) §10**: the relay stays the household's, and works with
  the owner's own discovery as with the paid one, "the core telling either of it".
- **[D558](../../decisions/working-notes.md)**:
  - a household may run its own relay, with its own discovery, or registered with orpheum.cc. If
    registered, it is uncapped by the owner and handed out before the hosted relay, which stays the
    capped fallback (§2);
  - it pairs by a printed code, and registering takes no step beyond that (§3);
  - one household's two ends only (§4, §9);
  - it is the last resort (§5);
  - logs are kept 7 days (§11).
- **[D559](../../decisions/working-notes.md)**: a device asks the relay late; the core allocates
  only for an offer that carries a relayed candidate.
- **[D560](../../decisions/working-notes.md)**, **[D561](../../decisions/working-notes.md)**,
  **[D567](../../decisions/working-notes.md)**: permissions, idle allocations, announcements.
- **[D391](../../decisions/working-notes.md) §8**: an own discovery depends on nothing of the
  owner's.

**Not decided anywhere I found:**

- how the pairing code travels and what it protects;
- who makes the own relay's credentials;
- whether the own relay serves `turns:`, and on which port;
- what the paid service checks in a heartbeat's `turn`.

## 3. The gaps to real household use

### 3.1 Install route

**A relay needs a public IP address, so it runs on a VPS, as the discovery does.** A household
behind CGNAT cannot run one at home. The cheapest install is one VPS for both
([household-discovery.md](household-discovery.md) §9 Q6).

The research's price for a VPS: €5.99 a month, at least 20 TB of traffic in the EU
([relay costs](../research/relay-costs-2026-11-06.md), Hetzner's pages, 2026-11-06). A VPS with
less traffic, outside the EU, can run over.

**OMV, Synology and Windows run the core and need nothing new, beyond the pairing step on the
core's page.**

**Missing:**

- the relay's household mode;
- its compose file;
- a firewall list (UDP and TCP 3478, the TLS port, the relayed range);
- a guide.

### 3.2 Certificates and names

**Browsers take `turn:` by IP address, with no name and no certificate.** `turns:`, TURN over TLS,
needs a name and a CA's certificate, for networks that pass only TLS. Whether a browser checks a
`turns:` certificate the way it checks https is UNVERIFIED.

**The relay requires certificate files today.** A household relay needs one of:

- its own ACME (the binary already speaks it: household-discovery.md §1);
- a first step with `turn:` alone.

### 3.3 Reachability

**The relay's public address must reach both ends:**

- the core, which dials out;
- the device, from any network that passes UDP 3478, TCP 3478 or TLS.

**Port 443 is the discovery's on a shared VPS**, so the relay's TLS needs another port, such as
5349, TURN's registered TLS port, or a demultiplexer (household-relay research §4).

### 3.4 Accounts and sign-in

**No accounts.** The household's people sign in to the core. The relay knows only the cores paired
with it. Its operator's only credential is the VPS's shell.

### 3.5 How devices learn the relay

**Already built, on both discoveries.** The core names the relay in its heartbeat's `turn`, and the
discovery hands it to each device it finds the core for (§1). No device needs configuring.

### 3.6 Updates

**The relay is the same `orpheum` image as the core.** The pairing's wire must carry a version, so
a core newer than its relay can say so on its Network page.

### 3.7 What breaks when it is down

- **Only the connections that need a relay fail.** Direct connections and home are untouched.
- **On the paid service, the hosted relay is the fallback**, for households it admits (D558 §2).
- **The core should stop naming a dead relay.** Without that, devices wait on it before the hosted
  one: the core's own self-test in §5.

## 4. The security model, in plain terms

- **The relay carries one household's traffic between its core and its devices, and nothing else.**
  That is D558 §4 and §9, built and tested (§1).
- **It sees only the encrypted packets.** It sees sizes and times, and the devices' addresses, which
  it logs shortened to their /24 or /48, kept 7 days (D558 §11).
- **Its secret is shared with the one core it paired, and with no discovery.** So no discovery,
  paid or own, can make credentials for it.
- **A stolen relay can:**
  - stop relayed connections;
  - see when the household's devices connect, and from where.

  It cannot read the media or pass as the core: WebRTC's DTLS, and the fingerprint in the link,
  stop it.
- **A pairing code overheard is worth nothing after its one use, or its hour.** The pairing binds
  the code to the TLS connection it travels in (§5), so a code passed on to a wrong address fails.
- **What the paid discovery sees: short-lived device credentials.** In the design below it holds the
  client credentials the core sends in its heartbeat, each lasting a quarter of an hour. With one,
  it could open allocations on the household's relay until it expires. Those could reach only the
  household's own core (D558 §9), and spend only the household's bandwidth. §6.2 and §10 Q3 give
  the alternative that closes even this.

## 5. An initial design (proposed): the core pairs its relay and makes its credentials

This is D438 §3 and D558 §3: the core enrols the relay, and the discovery learns of it only from
the core. One design then serves both discoveries with no change to how either hands out ICE servers.

### Components

**The relay: `orpheum relay --config <file>`, with `mode = "household"`.** It reuses everything in
`internal/relay`. In household mode:

- **No `[[announce]]` and no `secrets_file`.** Its secrets are the paired cores', one each, kept at
  mode 0600 in `state_dir`.
- **A credential under a core's secret is admitted only if its username names that core's
  household.** So one relay may serve a few cores (D438 §2 keeps it at one; Q5) without one core's
  secret making another's credentials.
- **Certificate files optional.** Without them, the TLS listener serves the pairing alone, under a
  key the relay makes at first start, and the relay's URLs are `turn:` by IP. With them, it adds
  `turns:`.
- **`orpheum relay code --config <file>` prints a one-time pairing code.** It is 12 safe32
  characters (`discovery/safe32code`), good for an hour, and a new one replaces the old. The relay
  also prints its public address, and the fingerprint of its TLS key.

**The core** gains:

- a **"Your own relay"** section on Network: the relay's address and the code;
- the relay's secret, sealed as the core's other secrets are
  ([D194](../../decisions/working-notes.md));
- one setting, the relayed rate.

### Config keys (relay, household mode)

| Key | Default | Meaning |
| --- | --- | --- |
| `mode` | `"hosted"` | `"household"` for this design |
| `state_dir` | required in household mode | the paired cores' secrets, the pairing key, the open code |
| `public_address`, `listen`, `relay_port_min`, `relay_port_max` | as today | unchanged |
| `listen_tls` | `":443"`; the guide sets `":5349"` beside a discovery | the pairing, and `turns:` when a certificate is given |
| `certificate_file`, `key_file` | optional in household mode | for `turns:` |
| `max_allocations_per_household` | 64 | today's limit, made a setting for a household's own relay |

### Flows

1. **Pair.**
   1. On the VPS, `orpheum relay code` prints the code, the address and the fingerprint.
   2. On the core's Network page, the admin types the address and the code.
   3. The core dials the relay's TLS listener, with ALPN `orpheum-relay-pair/1`.
   4. Each side proves the code by an HMAC over the TLS exporter, as the household relay research's
      §4 proposed.
   5. The relay makes a 32-byte secret bound to the core's household name, and sends it.
   6. The core seals it and pins the relay's key.

   The household name is the core's id, hashed into relaycred's 8 to 32 characters. No discovery
   is told, and no step follows (D558 §3).
2. **Name it.**
   - With each heartbeat, the core makes client credentials (relaycred's form, role `client`, a
     quarter of an hour) and sends the relay's URLs with them in `turn`, as it does its voice relay
     today.
   - The core makes its own credential (role `core`) for its own gathering, and adds the relay to
     its ICE servers itself. It does not take it from a discovery.
3. **Test it.**
   - Each minute, the core makes one allocation on the relay, as the relay tests itself for D567.
   - While the test fails, the core leaves the relay out of `turn`, and says so on its page.
   - The core takes the relay back at the first pass.
4. **Unpair.** The admin presses Remove on the core, and the core tells the relay over the pairing
   ALPN; `orpheum relay unpair` does the same from the VPS. Either side forgetting the secret ends
   it.

## 6. The three pairings

### 6.1 Own relay with own discovery

**Works with §5 as it stands.** `single` already passes the core's `turn` to devices (§1). Nothing
in the discovery changes, and the discovery holds no secret of the relay's.

The alternative is the hosted shape as built: the own discovery makes the credentials and the
relay announces to it, the two sharing a secret, probably on one VPS. It is less new code for this
pairing alone. But it serves no other pairing, and it puts a credential maker in `single` that the
paid route must not have.

### 6.2 Own relay with the paid discovery

**What the paid service already does:** it passes the core's `turn` first and its hosted relay
after (orpheum-connect, read 2026-11-30).

**What it must accept or check** (orpheum-connect's work, proposed):

1. **A bound on `turn`:** at most a few servers, each with a few URLs, each URL `turn:` or `turns:`
   only, of a bounded length. A core cannot otherwise make the service hand its devices large or
   odd lists.
2. **A household with its own relay in `turn` is marked as having one**, for D558 §2's order and
   cap. The mark is read from the heartbeat, so it takes no step (D558 §3).
3. **Nothing else.** The service does not reach or test the relay. The core's self-test (§5 flow 3)
   keeps a dead relay out of `turn`.

**What it must never learn, or be able to do:**

- learn the relay's secret or the pairing code;
- make a credential for the household's relay;
- be told the relay by anyone but the core.

**What it does see:** the quarter-hour client credentials, as §4 says.

**The alternative that closes even that: client credentials sealed under each link's secret.** The
devices hold that secret, and the discovery holds only its hash (`discovery/link`). That is more
work for the core and the client, for a risk bounded to the household's own bandwidth (Q3).

### 6.3 Paid relay with own discovery

**This does not make sense in the first steps.** The hosted relay admits credentials only the paid
discovery makes, for households it knows (hosted-relay.md §3). An own-discovery household has no
account there. Using the hosted relay would take:

- an account;
- a second kind of enrolment, for credentials alone;
- the owner's bandwidth for a household that pays for nothing else.

All of this reintroduces the dependence on the owner that an own discovery exists to avoid
(D391 §8). A household that wants the hosted relay gets it with the paid discovery. If the owner
later wants a "relay only" product, it is its own design (Q6).

## 7. Build order

Each phase is one batch, and carries the tests its behaviour needs (Rule 4).

1. **R1, the household mode and the pairing.**
   - `mode = "household"`, `state_dir`, `orpheum relay code`. **Built** (`cmd/orpheum/relay.go`,
     `internal/relay/state.go`).
   - The pairing over ALPN, with its tests (a wrong code, a replayed one, an expired one).
     **Built** (`internal/relay/relaypair`, `internal/relay/household.go`; the core's client is
     `internal/core/ownrelay`, which R2 calls).
   - The secret bound to the household's name. **Built** (`internal/relay/secrets.go`).
   - Certificate files optional. **Built**: without them the TLS listener pairs alone, and TURN is
     by `turn:` (D604 §2).
2. **R2, the core's side.**
   - The Network section; the sealed secret. **Built**: `GET`, `POST` and `DELETE
     /system/own-relay` (`internal/core/api/own_relay.go`), the section **Your own relay**
     (`web/apps/web/src/own-relay.tsx`), the secret sealed by `internal/core/ownrelay`.
   - The credentials made each heartbeat; the core's own ICE server. **Built**
     (`internal/core/ownrelay`, `cmd/orpheum/serve.go`).
   - The self-test, and leaving a failing relay out of `turn`. **Built**: at once after a pairing
     and each minute (`TestService_RunTestsAtOnceAfterAPairingAndEachMinute`).
   - A VQ walk through `single` with a real phone away from home. **Written, not walked**: VQ454.
3. **R3, the paid service's checks.** The bound on `turn`, and the own-relay mark (orpheum-connect).
   **Built** (orpheum-connect's `internal/cores/turn.go`: at most 4 servers of 1 to 4 `turn:` or
   `turns:` URLs, 256 bytes each, a server breaking it dropped and the heartbeat kept; the mark is
   `core.has_own_relay`, shown on the operator's Servers and account pages). A VQ walk through the
   paid discovery. **Written, not walked**: VQ457.
4. **R4, the install and `turns:`.**
   - A compose file running the relay beside the discovery: TLS on 5349, ACME for `turns:`.
     **Built**: the service `orpheum-relay` in `deploy/discovery/compose.yaml`, under the profile
     `relay`, on the host's network, reading the discovery's ACME certificate read-only (TLS-ALPN-01
     is validated on 443 alone, which the discovery holds); a relay whose certificate is not there
     yet pairs and serves TURN over TLS once it is (`internal/relay/certificate.go`). The core hands
     out `turns:` at the name the relay's certificate proves, learnt at each passing test
     (`internal/core/ownrelay/secured.go`, `internal/core/turn/own_relay.go`).
   - The firewall list; the guide. **Built**: `deploy/discovery/README.md`, "Your own relay".
   - A VQ walk on a real VPS. **Written, not walked**: VQ458.
5. **R5, by the owner's answers to Q3 and Q5**: sealed credentials, or more than one core.
   **Not built, by the answers**: the quarter-hour credentials suffice for now (D604 §3), and one
   relay serves one core (D604 §5).

## 8. What the research says that no longer holds

- **The household relay research (2026-11-13), §4.5's permission rule** is replaced by D558 §9's
  one-household rule and D560's every permission granted.
- **Its control connection kept open from the core** (a WebSocket at `/control/v1`, keepalive) is
  not needed in this design. The core makes the credentials, and its self-test stands in for the
  relay's reports. The connection comes back only if the owner wants the relay's counts on the
  core's page (Q4).
- **Its 443 demultiplexer** is not needed if TLS takes 5349 (§3.3).
- **The official relay research (2026-11-26), §4.3's limits** (2 a client credential, and so on)
  were replaced by D559 §3's 16, 64 and 128.
- **Its §4.4, "registered with orpheum.cc, no further step because the core sends its relay in the
  heartbeat"**, still holds. It is the route §6.2 builds on.

## 9. Not tried

- No relayed connection was made in this run; the tests named in §1 carry that.
- No VPS, no ACME, and no browser against the relay.
- No web searches.

**UNVERIFIED:**

- whether a browser checks a `turns:` certificate;
- whether a symmetric-NAT household gains from 5349 over 443.

## 10. Questions for the owner

**Answered** (2026-12-01): the owner took every recommendation below, recorded as
[D604](../../decisions/working-notes.md).

I searched the decisions first; none of these is answered there.

1. **Who makes the own relay's credentials: the core, or the discovery?**
   - *Recommendation:* the core (§5). It is D438 §3's and D448 §10's "the core telling either",
     it serves both discoveries with one code path, and no discovery holds the relay's secret.
   - *Alternatives:* the discovery, as built for the hosted relay. That is simpler for own with own,
     but it needs a secret pasted into the paid service for own with paid, which D558 §3's "no
     carrying keys" rules against.
2. **TLS for the own relay's first step?**
   - *Recommendation:* `turn:` by IP in R1–R3, and `turns:` on 5349 with ACME in R4.
   - *Alternatives:* `turns:` from the start, with a certificate the household provides; or 443 with
     the demultiplexer.
3. **Do the quarter-hour client credentials in the heartbeat suffice on the paid service?**
   - *Recommendation:* yes for now. What the paid service could do with one is bounded to the
     household's own core and bandwidth, for a quarter of an hour.
   - *Alternatives:* credentials sealed under each link's secret (§6.2), so the paid service sees
     none; or the core hands them out over the WebRTC data channel once a first path exists, which
     does not help the device that has none.
4. **Does the core show the relay's traffic on its page?**
   - *Recommendation:* not in the first steps. The relay's own log holds it (D558 §11).
   - *Alternatives:* a control connection from the core, as the 2026-11-13 research proposed,
     carrying the counts.
5. **One relay for one core, or a few?** D438 §2 says one.
   - *Recommendation:* keep one in the guides, and let the code hold one secret a core (it costs
     nothing, since the relay already reads several), so friends sharing a VPS is a later
     decision, not a rewrite.
   - *Alternatives:* refuse a second pairing.
6. **A paid relay for an own-discovery household?**
   - *Recommendation:* no (§6.3).
   - *Alternatives:* a "relay only" subscription, as its own later design.
7. **Is the relayed rate on an own relay the core's setting, with no default cap?** D558 §2 says
   uncapped by the owner; D438 §4's cap was for the hosted relay.
   - *Recommendation:* the core's setting, unlimited by default.
   - *Alternatives:* a default cap for households on small VPS plans.
