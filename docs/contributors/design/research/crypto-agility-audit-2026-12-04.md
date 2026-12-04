# Crypto agility and post-quantum audit, 2026-12-04

Read-only audit of every key, secret, token, hash and signature in orpheum, orpheum-connect,
orpheum-ops, orpheum-security and orpheum-site. Nothing was changed. "Verified" means read from a
primary source cached under `/yoloai/cache/pq-research/`; "secondary" means a news or vendor page;
"remembered" means from prior knowledge, not checked today.

## Summary

**Most of what Orpheum protects is not exposed.** Everything symmetric is safe against a quantum
computer at its present sizes: the sealed secrets (XChaCha20-Poly1305, 256-bit key), the HMACs, the
bearer tokens (128 bits or more, stored as SHA-256), argon2id and PBKDF2. Grover's algorithm halves
their security margin at most, and none is near the line. Short codes (setup, pairing, device) are
held by online rate limits, which a quantum computer does not help with.

**The one real exposure today is confidentiality over WebRTC.** Away from home, the whole HTTP
API runs over WebRTC data channels (`internal/core/rtcapi/doc.go`). That includes sign-in with a
password, session tokens, and each person's library and history. DTLS there is classical ECDHE
(pion/dtls v3.1.10, `go.mod:34`), so it can be recorded now and decrypted later ("harvest now,
decrypt later"). HTTPS and TURN-over-TLS already agree the hybrid X25519MLKEM768, and tests pin it
(`cmd/orpheum/key_exchange_test.go:97,115`, `internal/relay/key_exchange_test.go:37,47`).

- **What has changed since the plan was written.** Pion's own DTLS 1.3 stack now does
  X25519MLKEM768 by default, in pion/dtls v4 (secondary: its lead implementer's post of 2026-11-06).
  Chrome's libwebrtc has it only behind a field trial (secondary).
- **What that means.** The plan's "waited for … until pion and the browsers have one" is half met.
  The browser half is the gate, and it is not ours.

**Signatures are exposed only once a quantum computer exists, and the formats are mostly ready.**

- **Ready already:**
  - the core identity key carries a type (D617 (a), built);
  - the root and release chains are SSHSIG and name their key type;
  - passkeys are COSE, so each names its algorithm;
  - password hashes are PHC strings.
- **Have no room for a second algorithm:**
  - the own relay's pinned key (`own-relay.json`, a bare `ed25519.PublicKey`);
  - the device-code seal (a fixed HPKE suite with no suite id);
  - the sealed-secret blobs (no algorithm byte; the key file is versioned, and the cipher is
    symmetric, so this hardly matters).

**The hardest item is the owner's root and release keys.** All six are hardware
`sk-ssh-ed25519@openssh.com` keys (`orpheum-security/keys/*.pub`). OpenSSH 10.6 (2026-10-06) made
the hybrid `ssh-mldsa44-ed25519` a standard algorithm (verified, release notes), but only as a
software key. No hardware security-key form of it exists that I could find. CNSA 2.0 sets software
signing as the earliest deadline (exclusive by 2030; secondary). This is a long lead item, because
the root of trust is compiled into every build.

**Disagreement between code and record.** D617's Status line
(`docs/contributors/decisions/working-notes.md:34392`) and the plan
(`navigation-and-widgets-answers-2026-10-27.md:5912`) both say "not built". D617 part (a), the
typed key, the fingerprint over the encoding, the closed registry and the browser twin, is in fact
on this branch: "feat(proof): a core's key is a typed encoding, Ed25519's its 32 bytes bare" and
the three commits after it. Re-keying, part (b), is not built.

**Top recommendations:**

1. Decide what to do about WebRTC confidentiality until browsers ship post-quantum DTLS. Options
   are: upgrade to pion/dtls v4 so the server is ready, steer password sign-in to HTTPS when it is
   reachable, or accept the exposure.
2. Correct D617's status.
3. Build D617 (b), re-keying, before any post-quantum algorithm is admitted.
4. Give the own relay's pin a type.
5. Decide the roots' post-quantum path (software ML-DSA hybrid, hash-based keys, or wait for
   hardware) and the finding's option 4 (compile a recent root statement into each build).

---

## Part 1. Inventory

The "Id" column says whether the stored or wire format names its algorithm or version. Lifetimes
are approximate.

### 1a. Asymmetric keys and signatures

| Item | Algorithm and parameters | Where, how long | Verified by | Id |
|---|---|---|---|---|
| Core identity key | Ed25519. Generated `internal/core/identity/identity.go:34`; signs answers :59/:64 and the client manifest :70 | `identity.key`, 0600, header `orpheum-identity-key v1` (:19, :23). For the core's life | Browsers (sdk), discovery, Connect (`core.public_key` BLOB, `orpheum-connect …/0018_baseline.sql:7`) | Yes, since D617 (a): bare 32 bytes means Ed25519, otherwise an SSH-typed string (`discovery/proof/key.go`; registry empty, `typedAlgorithms()`); fingerprint SHA-256 over the encoding (`discovery/proof/proof.go:76,89`); signed text prefix `orpheum-discovery-v1:` (:15) |
| Root and release keys (D393) | `sk-ssh-ed25519@openssh.com` hardware keys, 6 of them (`orpheum-security/keys/*.pub`); SSHSIG with SHA-512/SHA-256 (`discovery/trust/sshsig.go`) | Hardware tokens; genesis compiled into builds; release records expire in about 30 days (`discovery/release`) | Every core, the discovery | Yes: SSH key type plus `orpheum-signed release 1`; an unknown type counts for nothing (trust tests) |
| Allowed root types | `isAllowedType`: sk-ssh-ed25519, sk-ecdsa-sha2-nistp256, ssh-ed25519 (`discovery/trust/sshsig.go`) | Code | — | Closed list |
| Own discovery keys | Ed25519 recovery and everyday software keys as SSH signers (`cmd/orpheum/own_discovery_keys.go:99–139`) | Files on the core | Its cores | SSH type |
| Own relay pairing key | Ed25519 (`internal/relay/state.go:121`, `household.go:49`) | Relay state; pinned by the core in `own-relay.json` (`internal/core/ownrelay/pair.go:24,69`) until paired again | Core | **No**: a bare `ed25519.PublicKey` with no type field |
| Device-code seal | HPKE base mode, DHKEM(P-256), HKDF-SHA256, AES-128-GCM (`discovery/proof/devicecode.go:167,175`); browser: WebCrypto ECDH P-256 + AES-GCM (`web/packages/sdk/src/device-code.ts`) | In flight, minutes | Browser opens it | **No** suite id; the info string carries the `orpheum-discovery-v1:` prefix |
| TLS certificate | ECDSA P-256 (`internal/core/certificate/certificate.go:290`), ACME, renewed a month before expiry | 90 days | Browsers | X.509 |
| ACME account key | ECDSA P-256 (`certificate.go:455`); Connect keeps the cores' account URI in `core.acme_account_uri` | Long-lived | The CA | JWK |
| WebRTC DTLS certificate | pion's default (`internal/core/rtcapi/rtcapi.go:477`, none set; ECDSA P-256 inferred, not confirmed); its fingerprint is bound by the Ed25519-signed answer and the HMAC offer proof (`internal/core/discovery/signal.go:498`) | Per process | Browser via the signed answer | SDP fingerprint names its hash |
| Passkeys (Connect) | Its own verifier accepts ES256 -7, EdDSA -8, Ed25519 -19, RS256 -257 (`orpheum-connect internal/webauthn/cose.go:29–32`); offers -7, -8, -257 (`panel/pages/passkeys.js:45`) | `account_passkey.public_key`, raw COSE (`0018_baseline.sql:116`), for the account's life | Connect | Yes (COSE `alg`) |
| WireGuard (ops) | Curve25519, **no PresharedKey** (`orpheum-ops edge/*.conf`) | Config files | Peers | Protocol-fixed |
| Machine SSH keys | Named in `orpheum-ops/machines.md`; not read further | — | Hosts | SSH type |
| Mac app signing (D601) | Apple code signing | Platform | macOS | Platform's |

### 1b. Key exchange in transit

| Path | Key exchange | Evidence |
|---|---|---|
| Core HTTPS, own discovery, relay TLS, TURN/TLS, relay pairing (TLS 1.3) | X25519MLKEM768 by Go's default; no `CurvePreferences` set anywhere | `cmd/orpheum/https.go:212`, `own_discovery_tls.go:52`, `internal/relay/relay.go:211`, `household.go:174–188`, `ownrelay/pair.go:47`; tests named above |
| WebRTC data channels (whole API away from home) | Classical ECDHE (DTLS 1.2, pion/dtls v3.1.10) | `go.mod:34`, `rtcapi/doc.go` |
| Node to core | Local Unix socket plus a 32-byte key; no network | `cmd/orpheum/socketkey.go:19`, `internal/platform/unixsocket/key.go` |
| Connect public TLS | Terminated by the Cloudflare tunnel (cloudflared 2026.10.2) | Connect deployment |
| Connect backup | Litestream to S3 with SSE-C, 32-byte key | `litestream.example.yml` |

### 1c. Symmetric keys, MACs and derived keys

| Item | Algorithm | Where | Id |
|---|---|---|---|
| Secret-sealing key (D194) | XChaCha20-Poly1305, 256-bit key, 24-byte nonce, AD = scope, user, name | `secret.key` header `orpheum-secret-key v1` (`internal/core/secrets/key.go:25`); key id SHA-256 domain-separated (:76); `secret` table (`0086_baseline.sql:253–259`) | Key file versioned and the row has `key_id`; no algorithm byte in the blob |
| Bound values (Trakt tokens D610, invitation links) | Same cipher, 8-byte key id, nonce, ciphertext, AD `"bound\x00"+identity` (`internal/core/secrets/bound.go`) | `0106_trakt_link.sql`, `auth/locators.go` | Key id only |
| Sealed third-party secrets | tmdb_api_key, opensubtitles_username/password, dns_provider_token, turn_secret, own_relay_secret (`secrets/store.go:34–40`) | `secret` table | As above |
| Realm key, person key | PBKDF2-SHA256, 600,000 rounds, 32 bytes, salt with a purpose string (`discovery/proof/realm.go:16`); person key "version 2", 16-byte salt; realm tag HMAC-SHA256 (:58); browser twin `web/packages/sdk/src/realm.ts` | `realm_key` (`0086:226`), `person_key` (`0093`) | Version on the person key |
| Offer proof | HMAC-SHA256 (`discovery/proof/proof.go:130–137`) | In flight | Prefix |
| Nonces | HMAC-SHA256 (`discovery/proof/nonces.go:51`) | Discovery | — |
| TURN credentials | HMAC-SHA1 per the TURN REST convention (`discovery/relaycred/relaycred.go:120`); core side HMAC-SHA256 (`internal/core/turn/credentials.go:100`); announcements HMAC-SHA256 (`announcement.go:75`) | Short-lived | Convention |
| Relay pairing proof | HMAC-SHA256 over the TLS exporter (`relaypair.go:139–142`) | In flight | — |
| Hosted relay household name | HMAC-SHA256, key at least 32 bytes (`orpheum-connect hostedrelay.go:226`) | Connect secret `relay_household_key` | — |
| Connect clients salt | HMAC-SHA256 (`orpheum-connect internal/clients/salt.go:67`) | — | — |

### 1d. Passwords, bearer tokens and codes

| Item | Strength | Storage |
|---|---|---|
| Core passwords | argon2id, costs from settings, salt 16, key 32 (`internal/core/auth/password.go:33`, `policy.go`) | PHC string `$argon2id$v=19$…` (self-describing) |
| Connect passwords | argon2id m=65536 t=3 p=4 (`orpheum-connect internal/core/auth/service.go:67`); pwned check SHA-1 k-anonymity (`internal/pwned/pwned.go:51`) | PHC |
| Core session token | 32 bytes (`internal/core/auth/auth.go:74`) | SHA-256 (:725) |
| Grants | — | `secret_sha256` (`0086:91`) |
| Playback token | 24 bytes (`playback/tokens.go:23`) | — |
| Watch Together, cast, link secrets | 32 bytes (`together/hub.go:21`) | SHA-256, constant-time compare |
| Media cookie | SHA-256 (`api/media_cookie.go:222`) | — |
| Node attempt token | 16 bytes | — |
| Setup code / relay pairing code / device code | 60 / 60 / 40 bits (`auth/setup.go:116`, `relaypair.go:102`, `safe32code.DeviceBytes=5`) | Short-lived, rate-limited |
| Connect core key | 80 bits, an hour, 5 a day (`orpheum-connect internal/core/auth/corekeys.go:26`) | — |
| Own discovery single key | 80 bits, SHA-256 verifier (`discovery/single/key.go:67`) | — |
| Connect recovery code | 130 bits, unsalted SHA-256 (`orpheum-connect internal/cores/enrol.go:28,189`) | `recovery_code_sha256` |
| Connect sessions, CSRF, other tokens | 32-byte sessions as SHA-256 (`sessions.go:22,30`); core session 24, clients 24, link 16, device codes 24 bytes | — |
| Connect deployment secrets | Docker secrets: tunnel_token, dns_token, mail_token, relay_secret, relay_household_key (names only) | Host |

### 1e. Backups

`internal/core/backup` writes an unencrypted tarball. The database inside holds ciphertext for sealed
secrets. `secret.key`, the identity key and the certificate and ACME keys go in only when asked.
D595 puts Windows backups, keys included, beside the compose file. Encryption at rest is not a
quantum question, but a backup kept for years is the longest-lived object here.

### 1f. orpheum-site

Static. Nothing cryptographic of its own.

---

## Part 2. Quantum exposure and migration

### Threat models

- **Harvest now, decrypt later.** This applies to key exchange: ECDHE in TLS or DTLS, and DH in the
  HPKE seal. Traffic recorded today is read once a cryptographically relevant quantum computer
  (CRQC) exists. The exposure is set by how long the content must stay secret.
- **Forgery.** This applies to signatures. It needs a CRQC at the time of the attack, so it matters
  only for keys still trusted after that date. Long-lived roots matter most.
- **Grover.** Symmetric keys and hashes lose at most half their bits. A 256-bit key is fine; a
  128-bit bearer token stays above any practical bound. Online guessing of short codes is unchanged.

### Ranked by likelihood times cost of not being ready

| # | Item | Exposure | How long it must hold | Whose | What migrating takes | Room for a second algorithm |
|---|---|---|---|---|---|---|
| 1 | WebRTC DTLS (whole API away from home) | HNDL now. Passwords, session tokens, viewing history and library names cross classical ECDHE | Passwords: until changed, often years. History: indefinitely | Browsers first; pion second; we pick the pion version | Move to pion/dtls v4, whose DTLS 1.3 defaults to X25519MLKEM768 (secondary), via the pion/webrtc major that adopts it. Then wait for Chrome/Firefox to enable it (Chrome: field trial `WebRTC-EnableDtlsPqc`, secondary). A test like the TLS ones pins it once browsers agree it | Negotiated in the protocol; no format change |
| 2 | Root and release keys | Forgery once a CRQC exists. Compiled-in genesis plus statements | As long as any build in the field trusts them | Ours, blocked on hardware | Admit a post-quantum or hybrid SSH type in `isAllowedType` (x/crypto has `ssh-mldsa-65` under Go 1.27, `keys.go:57`; OpenSSH chose `ssh-mldsa44-ed25519`, verified). Sign a hand-over with the old roots. Option 4 of the signing finding (compile a recent statement into each build) shortens how long an old genesis matters | Yes: SSHSIG names the type; unknown types count for nothing |
| 3 | Core identity key | Forgery once a CRQC exists: impersonating a core to its browsers and Connect | The core's life | Ours | D617 (a) done. Still to do: (b) re-keying (statement both keys sign, chain served by the discovery); admit `ed25519-mldsa65` after Go 1.27; browser verifier (WebCrypto ML-DSA is in Chrome 155 beta, secondary; else `@noble/post-quantum`, a new dependency); Connect's `core.public_key` comment and size (BLOB, fine) | Yes, since D617 (a) |
| 4 | Device-code seal | HNDL, but low value: the outcome holds core id, fingerprint, realm, a short-lived hand-off code (D308 §4) and the person's name | The name: indefinitely. The rest: minutes | Ours, browser-bound | Go 1.26 `crypto/hpke` has hybrid ML-KEM KEMs (verified, release notes). The browser needs ML-KEM: Chrome 155 WebCrypto (secondary) or a dependency. Add a suite id first | **No**. Smallest change: one suite byte in front of the encapsulated key, with the current suite as value 1 |
| 5 | Own relay pin | Forgery once a CRQC exists | Until paired again | Ours | Re-pair with a new key; the core reads the new type | **No**. Smallest change: add `key_type` to `own-relay.json`, absent meaning Ed25519 (the D617 pattern) |
| 6 | TLS certificates and ACME | Forgery once a CRQC exists, but certificates last 90 days | 90 days | Let's Encrypt and browsers | Follow Let's Encrypt: ACME profiles, ML-DSA, Merkle Tree Certificates, GA target early February 2027 (verified, LE 2026-12-03). It now recommends P-384 by default; we request P-256 (`certificate.go:290`) | X.509 names the type; `x/crypto/acme` support for profiles and MTC is unknown |
| 7 | Passkeys (Connect) | Forgery once a CRQC exists | The account's life | Authenticator vendors | Add ML-DSA (-48/-49/-50, RFC 9964, verified) to `cose.go` and to the offered list, when authenticators ship it (none confirmed) | Yes (COSE) |
| 8 | WireGuard (ops) | HNDL for the tunnel's outer layer | Inner traffic is TLS, which is hybrid | Ours | Add a `PresharedKey` per peer (WireGuard's own documented post-quantum hedge, remembered) | Config field exists |
| 9 | Connect public TLS | HNDL | — | Cloudflare | Cloudflare edges agree hybrid by default (remembered) | — |
| 10 | Symmetric secrets, MACs, password hashes, tokens | Grover only; not material | — | Ours | Nothing. HMAC-SHA1 for TURN is a convention, not a quantum concern | PHC is self-describing; sealed blobs have a key id |
| 11 | Short codes | Online guessing, rate-limited | Minutes | Ours | Nothing | — |

---

## Part 3. Best practice

| Practice | Source | Orpheum | Matters here? |
|---|---|---|---|
| Algorithm agility: protocols name their algorithms and can add one, with a mandatory-to-implement set and a way to retire one | [RFC 7696 / BCP 201](https://www.rfc-editor.org/rfc/rfc7696) (verified exists, Nov 2015; contents remembered) | Partly. Typed keys (D617), SSHSIG, COSE and PHC follow it. The own relay pin and the device-code seal do not | Yes, cheap where missing |
| Crypto agility as an organisational practice: inventory, ownership, a way to swap | [NIST CSWP 39 upd1](https://csrc.nist.gov/pubs/cswp/39/upd1/considerations-for-achieving-crypto-agility/final) (verified exists; content via fetch summary) | This audit is the first inventory; none is kept | Yes, lightly: keep this table current |
| Hybrid key exchange first, against HNDL | [RFC 10024](https://www.rfc-editor.org/rfc/rfc10024) X25519MLKEM768, Standards Track, Aug 2026, codepoint 4588 (verified) | Yes for every TLS path, with tests. No for WebRTC | Yes, item 1 |
| Signatures can follow key exchange, but long-lived roots first | NIST IR 8547 final (2026-10-27): deprecate after 2030, disallow after 2035 (dates secondary; PDF unreadable here) | Roots not yet planned | Yes, item 2 |
| Software and firmware signing moves first: prefer by 2025, exclusive by 2030 | NSA CNSA 2.0 (secondary; nsa.gov refused the sandbox) | Not started | Orpheum is not a national security system; it is a useful clock, not a rule |
| Use hybrid (composite) signatures during the transition | [RFC 10073](https://www.rfc-editor.org/rfc/rfc10073) composite ML-DSA, Nov 2026, incl. `id-MLDSA65-Ed25519-SHA512` (verified); OpenSSH 10.6 `ssh-mldsa44-ed25519` (verified, [release notes](https://www.openssh.com/releasenotes.html)) | D617 reserves `ed25519-mldsa65` | Yes. Note that OpenSSH chose ML-DSA-44, D617 reserves -65 and x/crypto names `ssh-mldsa-65`; pick for interop with the roots' tooling |
| Standard algorithms only | FIPS 203/204/205, final 2024-08-13 (verified, csrc) | Yes | — |
| ML-DSA in COSE for WebAuthn | [RFC 9964](https://www.rfc-editor.org/rfc/rfc9964), May 2026, -48/-49/-50 (verified) | Not yet; verifier is COSE-agile | Later |
| Post-quantum file encryption for long-kept data | [age v1.3.0/v1.4.0](https://github.com/FiloSottile/age/releases): hybrid ML-KEM recipients; v1.4.0 (2026-12-01) defaults to them and warns on classical keys (verified) | Backups are unencrypted | Only if backups gain encryption; then use a hybrid KEM from the start |
| SSH key exchange post-quantum by default | OpenSSH 9.9 added `mlkem768x25519-sha256`, 10.0 made it default, 10.6 warns server-side on non-PQ key exchange (verified) | Ops hosts: not checked (no ssh allowed) | Small |
| Certificates: short-lived, P-384 default, plan for MTC | [Let's Encrypt, 2026-12-03](https://letsencrypt.org/2026/12/03/crypto-algorithms) (verified) | 90-day ECDSA P-256 | Medium: P-384 is a one-line choice; MTC follows LE |
| WebRTC post-quantum | [pion DTLS 1.3 post](https://joturk.net/posts/dtls) (secondary, author leads it); [mediasoup #2092](https://github.com/versatica/mediasoup/issues/2092) on libwebrtc's field trial (secondary); [w3c/webrtc-extensions #207](https://github.com/w3c/webrtc-extensions/issues/207) | Not yet | Yes, item 1 |
| Browser post-quantum primitives | [WICG webcrypto-modern-algos](https://github.com/WICG/webcrypto-modern-algos); [Chrome 155 beta](https://developer.chrome.com/blog/chrome-155-beta) lists ML-KEM, ML-DSA, X-Wing (secondary summary) | Not used | Removes the need for `@noble/post-quantum` in Chrome; Safari and Firefox unknown |
| Passkeys post-quantum | FIDO allowed-algorithms draft with ML-DSA, May 2026 (secondary, [Corbado](https://www.corbado.com/blog/are-passkeys-quantum-safe)) | Not yet | Wait |
| WireGuard PSK as a quantum hedge | WireGuard protocol paper (remembered) | No PSK | Cheap |
| Hash-based signatures (LMS/XMSS, SLH-DSA) for code signing | CNSA 2.0 (secondary); FIPS 205 (verified) | Not considered | An option for the roots if no hybrid hardware key appears |

Not researched for lack of budget: BSI/ANSSI/NCSC/EU timelines, Signal PQXDH/SPQR, Sigstore,
`@noble/post-quantum`'s audit status.

---

## Part 4. Recommendations (proposals only)

| # | Proposal | Cost | Timing decided by | Owner's decision? |
|---|---|---|---|---|
| 1 | Correct D617's Status and the plan: (a) built, (b) not | Small | Now | No (record) |
| 2 | WebRTC confidentiality: (i) move to the pion/webrtc major with pion/dtls v4 so the server offers the hybrid as soon as browsers do; (ii) until then, prefer HTTPS for password sign-in and password changes when it is reachable; or (iii) accept the exposure and record it | (i) Medium (a major-version upgrade, beta risk); (ii) Small to medium; (iii) Small | (i) pion v4's stability and any browser enabling it; (ii) now | Yes |
| 3 | Build D617 (b), re-keying, before any algorithm is admitted; it is also how a lost or leaked key is replaced | Medium | Before Go 1.27 lands, or sooner for key loss | Already decided; scheduling is the owner's |
| 4 | Add a type field to `own-relay.json`, absent meaning Ed25519 | Small | Any batch | No beyond review |
| 5 | Add a suite byte to the device-code seal | Small | Any batch; needs a node and web protocol bump | Small yes (wire change) |
| 6 | Roots: choose the path (software `ssh-mldsa44-ed25519` or -65 held offline; SLH-DSA; or wait for a hybrid hardware key), and decide the finding's option 4 | Large over time; deciding is small | CNSA's 2030 clock and hardware availability; the next root ceremony | Yes |
| 7 | Choose which hybrid name D617 reserves to match what the root tooling signs (OpenSSH chose `ssh-mldsa44-ed25519`; x/crypto exposes `ssh-mldsa-65`) | Small | Before admitting one | Yes |
| 8 | When Go 1.27 is adopted, admit the hybrid core key, with WebCrypto ML-DSA where present and a fallback | Medium | Go 1.27 release; Chrome 155 stable; others | Yes, if a dependency is needed |
| 9 | Request P-384 certificates as Let's Encrypt now recommends, and track ACME profiles and MTC | Small, then medium | Now; MTC GA target Feb 2027 | Small yes |
| 10 | Add WireGuard PresharedKeys on the edge and operator peers | Small | Any ops change | Yes (ops) |
| 11 | If backups gain encryption, use a hybrid KEM (age-style) from the start | Medium | When backup encryption is designed | Yes |
| 12 | Keep this inventory as a maintained table with an algorithm-agility check in the audit checklist | Small | Next milestone audit | Yes (process) |
| 13 | Add ML-DSA to Connect's COSE list when an authenticator ships it | Small | Authenticator availability | No |

## Questions for the owner

1. WebRTC: upgrade pion now, steer password sign-in to HTTPS, or accept and record the exposure?
2. Roots: which post-quantum path, and is a software key held offline acceptable while no hardware key
   signs ML-DSA?
3. Option 4 of the signing finding (a recent root statement compiled into each build): adopt?
4. Hybrid choice: ML-DSA-44 (OpenSSH's) or ML-DSA-65 (D617's reservation)?
5. Are the device-code suite byte and the relay pin type acceptable in the next batch?
6. P-384 certificates: switch?
7. WireGuard PSKs on the ops peers: add?

## Not verified

- The final text of NIST IR 8547: the PDF could not be parsed, so its dates are from secondary
  reports.
- CNSA 2.0 primary documents: nsa.gov refused the sandbox.
- Whether stock Chrome or Firefox enable post-quantum DTLS today, and Chrome 155's stable date.
- pion/dtls v4's exact release and which pion/webrtc major uses it.
- Any hardware key signing ML-DSA under OpenSSH.
- pion's default DTLS certificate curve.
- Cloudflare tunnel and edge hybrid defaults.
- The paid discovery's own handling of realm keys.
- The ops hosts' SSH configuration.

## Second pass: read from the sources (2026-12-04)

The owner asked that the six open questions rest on sources read, not on memory (*"I want everything
verified from sources, not your memory"*). What each source says, read in the sandbox that day:

| Claim | Source read | Result |
|---|---|---|
| Today's signatures (ECDSA, EdDSA, RSA) are deprecated after 2030 and disallowed after 2035 | NIST IR 8547 final (October 2026), the PDF's own text, its table of signature algorithms | Confirmed. It adds that EO 14412 and OMB M-26-15 require the US government's most sensitive systems to use post-quantum signatures by 2031-12-31 |
| ML-DSA-44 is the weakest set, ML-DSA-65 the middle | The same report's table 3 | Confirmed: 44 is 128 bits and category 2 (category 1 with a weaker random source), 65 is 192 bits and category 3, 87 is 256 bits and category 5 |
| A hybrid is a hedge, and costs complexity | The same report, §3.2 | Confirmed, in those words |
| Signature sizes | RFC 10073's table | 2420 bytes for 44, 3309 for 65 |
| The composite standard pairs both 44 and 65 with Ed25519 | RFC 10073 | Confirmed: `id-MLDSA44-Ed25519-SHA512` and `id-MLDSA65-Ed25519-SHA512` |
| OpenSSH has a hybrid key type | OpenSSH's release notes | Confirmed: `ssh-mldsa44-ed25519`, first experimental, then enabled for all. The notes name no hardware-token (`sk-`) form of it |
| Go reads that type | `golang.org/x/crypto` v0.58.0, `ssh/keys.go` | **No.** It has `ssh-mldsa-44`, `-65` and `-87`, ML-DSA alone, and not OpenSSH's hybrid. The audit's table said only that the two differ |
| Which set an agency recommends | UK NCSC, "Next steps in preparing for post-quantum cryptography" | ML-DSA-65 "for most use cases"; a hybrid "as an interim measure" |
| A hardware key that signs ML-DSA | Yubico's PQC beta page | A beta of new hardware since 2026-11-03, FIDO2 and PIV, "not production use". The page says nothing of SSH |
| A protocol carries an algorithm identifier | RFC 7696 §2.1 | Confirmed: "a minimal step toward cryptographic algorithm agility" |
| Let's Encrypt recommends P-384 | Its post of 2026-12-03 | Confirmed: "default to requesting 384 bit certificates". It gives no reason beyond its own roots being 384 bits |
| A longer curve is no defence against a quantum computer | NIST IR 8547's table | Confirmed: every strength of ECDSA has the same two dates |
| WireGuard's preshared key adds post-quantum secrecy | wireguard.com, the protocol and known-limitations pages | Confirmed: "not, by default, post-quantum secure … the pre-shared key parameter can be used to add a layer of post-quantum secrecy" |
| A client walks from a compiled-in root to the newest, each step signed by the old and the new keys | The Update Framework's specification, §5.3 and §6.1 | Confirmed as the established pattern. Compiling a *later* statement into each build is this project's own step on top of it, not something a source recommends |

Still not read at the source: the NSA's advisory of 2026-12-02 and CNSA 2.0 (nsa.gov and
media.defense.gov refuse the sandbox; two press reports say it requires ML-DSA-87 and puts firmware
signatures and roots of trust first); Germany's BSI TR-02102-1 and France's ANSSI (unreadable here);
whether Yubico's beta works with OpenSSH.
