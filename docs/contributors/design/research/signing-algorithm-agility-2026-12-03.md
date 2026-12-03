> **ABOUTME:** Whether the signing design can move to a post-quantum or hybrid signature after a
> beta install has pinned it: the publisher's root, the discovery's roots and the core's identity
> key, read in the code, with the smallest change to make before the first beta install.

# Signing Algorithm Agility (2026-12-03)

Item 2 of the post-quantum batch in
[the plan's answers](../plans/navigation-and-widgets-answers-2026-10-27.md) (the owner,
2026-12-03). A finding and a proposal: nothing here is built, and no decision is amended.

Each statement below is marked **verified** (read in the code at the commit this document lands
in, with the file named) or **inferred** (reasoned from the code or from outside knowledge, not
run). No test was written or run for this document.

## 1. The plain answer

- **The publisher's root** can change algorithm by a signed transition by the old keys, with no
  re-install: every verifier of it updates with a release, and an older build already tolerates a
  key and a signature of a type it does not know.
- **The discovery's roots** (the hosted one and a household's own) can change the same way, with
  no re-install and no re-enrolment: the pinned identity is a hash, not a key.
- **The core's identity key** cannot change algorithm today without breaking every link, QR code
  and remembered key that names the core, and its enrolment at the discovery: nothing carries the
  key's type, and the re-keying signed by the old key that
  [D290](../../decisions/working-notes.md) §3 decided is not built.

## 2. The publisher's root and the discovery's roots

Both are root chains of `discovery/trust` ([D393](../../decisions/working-notes.md); the
[root key audit](root-key-audit-2026-10-31.md) §3), so one reading answers both.

**Algorithm.** Every root key in use is `sk-ssh-ed25519@openssh.com`, a hardware key (verified:
the public keys' type fields in the owner's security records, and the genesis in
`internal/core/discovery/suggested.go`). The verifier takes `sk-ssh-ed25519`,
`sk-ecdsa-sha2-nistp256` and `ssh-ed25519`, nothing else (verified: `isAllowedType` in
`discovery/trust/sshsig.go`). A household's own discovery makes plain Ed25519 keys at its first
start (verified: `cmd/orpheum/own_discovery_keys.go`).

**Where the algorithm is named.**

- Each key line in a root statement carries its SSH key type: `key <role> <uv|-> <type> <base64>`
  (verified: `parseRootKey` in `discovery/trust/root.go`).
- Each signature is an SSH signature, whose blob names its key and so its type (verified:
  `discovery/trust/sshsig.go`).
- Every signed object begins `orpheum-signed <type> <format>`, and a format this build does not
  read is refused (verified: `Schema.Parse` in `discovery/trust/format.go`).
- The signature namespaces end in `-v1`: `orpheum-publisher-root-v1`, `orpheum-discovery-root-v1`,
  `orpheum-release-v1` (verified: `discovery/trust/root.go`, `cmd/discovery-sign/bootstrap.sh`).
- An identity is `op1-` or `od1-` and the SHA-256 of the genesis statement (verified:
  `IdentityOf` in `discovery/trust/root.go`): the digit is room for a second scheme.

**Room for a second algorithm, already in the code.**

- A key line of a type this build does not know is kept, with no key: the statement is still
  taken, and the key counts for nothing (verified: `parseRootKey` leaves `Public` nil when
  `ParseKey` refuses the type, and `Root.check` and `usable` count only keys with one).
- A signature file holds any number of armoured blocks; a block by a key of a type this build
  does not take is refused alone, and the others still count (verified: `verifyBlocks` in
  `discovery/trust/sshsig.go` collects such a block's error and goes on). The publisher's genesis
  is already signed by two blocks.
- A line a build does not know is skipped, and a line beginning `!` refuses the object, so a rule
  that takes trust away can be added as a critical line that an older build refuses rather than
  ignores (verified: `Schema.fields`; `!suspended` is the precedent).

No test states either tolerance. The first two are what the transition below rests on, and today
only the code's shape keeps them.

**What a core pins, and for how long.**

- The publisher's genesis is compiled into every binary; the core follows the chain from it and
  keeps what it accepted in trust-publisher (verified: `Publisher` in
  `internal/core/discovery/suggested.go`, `loadPublisher` in `internal/core/discovery/release.go`).
  A later build may hold another genesis, and the core then starts again from it, logging that the
  state held does not match (verified: `loadPublisher`).
- The hosted discovery's genesis is compiled in for enrolment; a core enrolled with any discovery
  keeps its identity in trust-discovery for as long as it stays enrolled, and every signature the
  core makes to it is bound to that identity (verified: `openFirst` in
  `internal/core/discovery/document.go`, `loadTrust` in `trustfile.go`, `Message` in
  `discovery/proof/proof.go`).
- The install's bootstrap holds the publisher's keys as an `ssh-keygen` allowed-signers list, but
  only for the one install it runs; it is fetched again for the next (verified:
  `cmd/discovery-sign/bootstrap.sh`). Whether `ssh-keygen -Y verify` takes a signature file of
  more than one block is **UNVERIFIED**.
- No browser checks a root chain: the web client holds only the core's fingerprint (verified: no
  `SSHSIG` or `orpheum-signed` in `web/packages` or `web/apps`).

**What a change of algorithm would take.** Possible with no re-install, by a transition signed by
the old keys (inferred from the code above):

1. A release whose build takes the new key type in `isAllowedType` and in its signature check.
2. A root statement, signed by the current Ed25519 recovery keys as any change of the set is,
   adding keys of the new type. A build from before step 1 takes it and ignores the new keys.
3. Records and documents signed by both: an older build counts the Ed25519 block, a newer one
   both.
4. Once the cores have updated, a statement with a critical line that requires the new type's
   signature. A build that does not know the line refuses the statement and keeps the head it
   has, so the requirement cannot be stripped by a build that never saw it.

**What it does not cover** (inferred). The transition is safe only while Ed25519 still holds:
anyone who can forge the recovery keys' signatures before step 4 can write the chain's next
statement. A core enrolling later follows the chain from the genesis, so a forger could offer
it a fork; a build that compiles in a recent statement of each chain, not the genesis alone,
would close that. The root keys are hardware keys; whether any security key the owner could buy
signs with a post-quantum algorithm under OpenSSH is **UNVERIFIED**, and OpenSSH's `-Y sign` and
`golang.org/x/crypto/ssh` would both need such a key type before step 1 could be built as the
design stands.

## 3. The core's identity key

**Algorithm.** Ed25519, made at the first start and kept in `identity.key` (verified:
`internal/core/identity/identity.go`; [D273](../../decisions/working-notes.md)).

**Where the algorithm is named.** Nowhere on the wire.

- The file's header is `orpheum-identity-key v1` and its body is the 32-byte seed, refused at any
  other length (verified: `ParseKeyFile`). The `v1` is room for a second format on disk.
- On the wire the key is bare bytes, `publicKey`, with no type (verified: `discovery/discoveryproto`).
  Every check refuses a key that is not 32 bytes (verified: `Verify`, `VerifyAnswer` and
  `VerifyClientManifest` in `discovery/proof/proof.go`); the web client checks Ed25519 alone
  (verified: `web/packages/sdk/src/ed25519.ts`).
- The fingerprint every link and QR code carries is the SHA-256 of the key's bytes (verified:
  `Fingerprint` in `discovery/proof/proof.go`); a link's fragment is
  `<coreId>.<secret>.<fingerprint>`, the fingerprint 43 characters (verified:
  `web/packages/sdk/src/discovery.ts`).

**What is pinned, and for how long.**

- Every link and QR code the core has made, and every client that holds one or remembers the
  key, pins the fingerprint, for as long as the link is kept (verified: the fingerprint is
  checked against the answer's key before its signature, `discovery.ts`).
- A household's own discovery keeps the key from enrolment and, once the core is claimed, refuses
  an enrolment under another key (verified: `discovery/single/single.go`, `errAnotherCore`). The
  paid discovery was not read; that it holds the key the same way is inferred.

**What a change of algorithm would take.** Impossible without breaking every link and enrolment
today (inferred): a key of another algorithm has another fingerprint, which no link holds, and
nothing lets the old key vouch for a new one. With the re-keying [D290](../../decisions/working-notes.md)
§3 decided (a new key signed by the old, the web client remembering the key on first contact), it
becomes a transition signed by the old key, provided the re-key statement names the new key's
algorithm. Grep finds no re-keying in the Go code (verified: no match for "rekey" or "re-key" under
`internal/` or `discovery/`).

The verifiers themselves are not the obstacle: the web client is served by the discovery and
updates with it, and the discovery and the core update with releases (inferred). The obstacle is
what people hold: links, QR codes and remembered keys, made by a beta install and kept for years.

## 4. Proposal

The smallest change before the first beta install that keeps the door open. Each option is the
owner's to choose; none is built.

1. **Pin the two tolerances with tests** (recommended, now). A test that a root statement naming
   a key of an unknown type is taken with that key counting for nothing, and one that a signature
   file with a block by an unknown type still holds by its other block. Cost: two tests in
   `discovery/trust`, an hour. Without them a tidy-up that makes `parseRootKey` strict closes the
   publisher's and the discovery's door unseen, as the TLS test of item 1 guards the key exchange.
2. **Say in the core identity's format what a later key looks like** (recommended, now). A
   decision that a key of any algorithm but Ed25519 is sent as a typed encoding (an algorithm word
   and the key), never as 32 bare bytes, and that its fingerprint is the SHA-256 of that encoding,
   so a link's 43 characters still fit. Cost: a decision and a line in each package's doc, no code:
   today's keys and links are unchanged.
3. **Build D290 §3's re-keying with an algorithm word in its statement** (recommended before
   post-quantum signatures are needed, not before the beta). It is the only route by which a beta
   install's links survive a new core key, and it also serves the lost-key recovery D290 §11
   describes. Cost: the core, the discovery (single and the paid one), the web client and a
   format, the size of a feature.
4. **Compile a recent statement of each root chain into each build**, not the genesis alone, so a
   core enrolling later does not follow an old chain from its genesis (optional). Cost: a build
   step and a test; it narrows the window in §2's "What it does not cover".

Deferred: choosing the post-quantum algorithm (ML-DSA or a hybrid with Ed25519), until OpenSSH,
`golang.org/x/crypto/ssh` and a security key the owner can buy support one; the critical line that
requires it; and a second identity scheme (`op2-`, `od2-`), which the transition in §2 does not
need.

**Recommended:** options 1 and 2 before the first beta install, since together they cost a
day and leave every pinned identity able to move by a signature from its present key. Option 3
is the real work for the core's key and can wait until a post-quantum signature is chosen.

## Not tried

- No code was run: every "verified" above is a reading of the code, not a test.
- The paid discovery in the Connect repository was not read; that it uses `discovery/trust` as a
  building block is inferred from `discovery/trust`'s doc.
- `ssh-keygen -Y verify` on a file of two signature blocks.
- Which security keys, if any, sign with ML-DSA under OpenSSH, and when `golang.org/x/crypto/ssh`
  will parse such a key.
- The TLS certificates (ECDSA, renewed every few months by ACME) and the relay's pairing key were
  left out: a certificate is replaced at each renewal, and the pairing key is pinned only by the
  cores a household pairs.
