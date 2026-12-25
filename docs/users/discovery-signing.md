# Signing keys: the ceremony, lost keys, and releases

Two things in Orpheum are trusted because a key you hold signed them:

- **Which service a core trusts.** A core finds the paid service through its *address document*,
  and takes it only when one of your *discovery* keys signed it. Someone who takes over the website
  cannot point cores somewhere else.
- **Which software a core installs.** Each release has a *release record*, and a core installs a
  release only when one of your *publisher* keys signed its record.

Each of the two has its own keys, so a signature for one never counts for the other. The same
YubiKey holds one key of each. The reasons behind this are in the
[root key audit](../contributors/design/research/root-key-audit-2026-10-31.md).

Your keys come in two kinds:

- **Everyday keys** sign the routine things: the address document and each release. You carry
  one (`e1`) and may keep a second at home (`e2`). The one change to the keys an everyday key can
  sign is suspending another everyday key, so a thief holding one can never add a key of their own
  or remove yours.
- **Recovery keys** can sign anything: adding and removing keys of either kind, and replacing the
  everyday keys. They are locked away, one at a bank (`r1`) and one at a second site (`r2`). A thief
  who steals an everyday key never holds them, so the recovery keys can always cancel a stolen key.

A stolen YubiKey is useless without its PIN: every signature needs both the key and its PIN.

## What you need

- A Mac with the Orpheum source and Go (macOS's own OpenSSH is new enough).
- Three YubiKeys or more with firmware 5.2.3 or later (`ykman info` shows it), and a sticker on each.
- A PIN of 8 or more characters on each YubiKey, different on each: `ykman fido access change-pin`.
- A **records folder**, kept in a private git repository (`orpheum-security`). Nothing in it is
  secret: it holds what was signed, the keys' public halves, and the files to publish. What matters
  is that it is not lost or changed.

Every command below is run from the Orpheum source as `go run ./cmd/discovery-sign …`. The tool asks
plain questions and runs `ssh-keygen` itself; you type no signing commands. It checks every signature
with the same code a core runs before it keeps anything, so a mistake is caught on the spot, not by a
core later.

**A Mac is not a key.** Its signatures cannot show a core that Touch ID was asked for, so it
protects less than a YubiKey and its PIN. The tool makes no Mac key and asks no question
about one.

## Day one: the ceremony

```sh
go run ./cmd/discovery-sign ceremony --folder ~/orpheum-security
```

It takes about an hour. You can stop at any point and run the same command again: it carries on
from where it stopped, and never makes a key twice. It walks you through:

1. **Which keys you have:** how many YubiKeys, what each is called, and whether each is everyday or
   recovery.
2. **Making the keys:** for each YubiKey, plug in that one alone, then touch it and type its PIN when
   it blinks. Each YubiKey makes two keys, one for discovery and one for publisher. Only the public
   halves leave the YubiKey.
3. **The address document:** the service's address and the addresses it lists, which you confirm or
   change.
4. **The first statement of each set of keys:** the list of keys allowed to sign. Every key signs it
   once, which proves that key and its PIN work before anything depends on them.
5. **Signing the address document** with an everyday key.
6. **Writing the files to publish,** including the install script.

At the end it prints what is left to do by hand:

- paste the two first statements into `internal/core/discovery/suggested.go` and commit them, with
  the identities and fingerprints it prints in the commit message;
- copy the files to publish to the server, so it serves them under `/.well-known/`;
- commit the install script to the orpheum repository: in a checkout of it, run
  `make install-script FOLDER=<the records folder>`. It renders the script from the ledger as
  `deploy/bootstrap/orpheum-install.sh`, writes each publisher statement after the first beside it
  under `deploy/bootstrap/publisher-root/`, checks the script trusts the keys every core trusts
  (following the chain from the first statement in `suggested.go` through those), and commits
  whatever changed; run again with nothing changed, it commits nothing. Push the commit before the
  next release's tag. Each release attaches the script, the address households fetch it from
  (D811), and signs its SHA-256 into the release record as the line `install <tag> sha256:…`
  (D812). Run it again after every change to the publisher keys. Once one release has named an
  install script, a release without one fails;
- write each key's fingerprint on paper and keep the paper with that key;
- take the keys where they live: carried, at home, at the bank, at the second site;
- commit the records folder.

Then start the watcher on the production NAS, every 15 minutes:
`go run ./cmd/discovery-watch --expected ~/orpheum-security/ledger/expected --place https://<each place>`.
It checks every place serves exactly what you signed, and a non-zero exit is an alert.

**To check an install script someone fetched** against what you signed: its SHA-256
(`sha256sum orpheum-install.sh`) is the `install` line of its release in the signed record, served
at `/.well-known/orpheum/release` beside its `.sig`, which `ssh-keygen -Y verify -n
orpheum-release-v1` checks with the publisher's keys.

**If a computer loses a YubiKey's key file** (the small "stub" file that points at the key inside
the YubiKey): plug the YubiKey in and run `ssh-keygen -K`, which gets the stub back. This is not yet
confirmed on a real YubiKey.

**Every year:** sign the address document again before it expires, and check each key still
signs (see "By hand" below).

## When a key is lost, stolen, or turns up again

Each of these changes a key in both sets at once, shows you exactly what changes, offers only the
keys allowed to sign it, checks the result as a core would, and writes the files to publish. Name the
key by the name the ceremony gave it.

| What happened | Command | Who signs |
| --- | --- | --- |
| A key is missing but may turn up | `suspend --folder ~/orpheum-security --key e1` | any other key (a recovery key, when the missing one is a recovery key) |
| The missing key turned up | `resume --folder ~/orpheum-security --key e1` | a recovery key |
| A key is gone for good, or stolen | `remove --folder ~/orpheum-security --key e1` | a recovery key |
| A new key replaces it | `add --folder ~/orpheum-security --key e3` | a recovery key |
| Every key is lost | a new ceremony, which is a new identity: every core enrols again, and installs a release by hand | nothing can |

- **Suspending** stops the key's signatures counting until a recovery key resumes it. A key cannot
  sign its own suspension, and only a recovery key can resume one, so a thief holding an everyday key
  cannot undo it.
- **Removing** is for good: a removed key can never be added back. If the key may turn up, suspend
  it instead. Removing and adding need a recovery key, so when an everyday key goes missing, suspend
  it at once with your other everyday key, and remove or replace it at the bank when convenient.
- **After a change,** whichever key it was and whether the change adds, removes, suspends or resumes
  one, every change to a key list needs the newest release record and the address document signed
  again under the new version, not only a change to the key that signed them. A core that follows
  the list to its new version passes over a record under an older one, and so offers no release. The
  tool says what it did and what is left. It signs the address document again itself only when the
  key that signed it stopped counting; otherwise sign it again under the new version with the
  `address` command. The release record is always yours: make a new unsigned record
  (`release-record --root-version <n>`, the new version of the publisher's key list) and sign it
  with `release <version> --record <the record>`; the next release's workflow reads the version from
  the list served, and orpheum-ops' `make release-check` refuses a release while the address
  document is under an older list than the one served. A record under an older version than the folder's
  key list is raised to the list's by `release` itself, which says so.
- **Then** copy the files to publish to the server, check the watcher shows every place the same,
  commit the records folder, and look for cores whose heartbeat names an older root version.

**A key stolen together with its PIN** is worse: the thief can sign. Suspend it at once with another
key, then remove it with a recovery key. If the
watcher shows the thief already signed a statement, the next statement must jump past the thief's
with a recovery key; that one is done by hand (below, `--skip`).

## Releases

The release workflow writes an unsigned release record and attaches it to the tag's GitHub release
as `release-record`. Once the workflow has finished, sign it with one command:

```sh
go run ./cmd/discovery-sign release v1.2.3 --folder ~/orpheum-security
```

It fetches the record from the release and shows the version, whether the release fixes a security
problem, and the digest (the fingerprint of the exact software cores will install) twice: the
record's, and the one the image registry serves for the tag. It refuses when they differ, and
before that when the record names another registry than the last release you signed, as a record
changed on its way from GitHub could. If you moved the image on purpose, add `--new-registry`. A record
under an older version of the publisher key list than the records folder holds, as the workflow makes
after a key changed, is raised to the list's version and said: a core that follows the list to its
newest version takes no record under an older one. Answer
`yes` to sign it with a publisher everyday key. It then checks the signature, copies the files to
publish to the server with `scp` and reads the record back from where cores read it, refusing one that
is not the file just signed. Last, it commits the records folder and pushes it. A push that fails is
only said, since the release is out by then: push it yourself once that is mended.

The first time, it asks where the files go: the server, and the folder it serves as `/.well-known/`
(`user@host:/path/`). It keeps the answer in the records folder's `local/`, which git leaves out.
With `--record <file>` it signs a record you have instead of fetching one, such as a record made
again before the last one expires.

A version's digest never changes: a rebuilt release takes a new version.

### Withdrawing a release

When a release turns out to do harm, withdraw it. Every server on it then shows its admins a banner
saying why, and your advice on what to do. No server goes back or changes its database by itself.

1. Fetch the record servers read now:
   `curl -fsS -o ~/withdraw-record https://orpheum.cc/.well-known/orpheum/release`
2. Withdraw the release, here v1.2.3, from the Orpheum source:
   `go run ./cmd/release-record --record ~/withdraw-record --withdraw v1.2.3 --why "<one line an admin reads>" --advice <advice>`.
   The advice is required; choose one:
   - `wait`: stay on it, a fix is coming;
   - `update`: update to the newest release, which must be newer and not withdrawn;
   - `back=v1.2.2`: go back to that older release. The banner adds the steps to restore the database,
     when going back needs them;
   - `stop`: stop the server until a fix is out;
   - `own`, with `--advice-text "<your words, one line>"`: your words alone.

   `--advice-text` may also follow any of the others. It prints the latest release now offered.
3. Sign and publish it:
   `go run ./cmd/discovery-sign release <the latest it printed> --record ~/withdraw-record --folder ~/orpheum-security`.
   Check that the `withdrawn:` and `advice:` lines it shows are what you meant, then answer `yes`.
4. Release the fix as a new version, as usual. A withdrawn version is never released again. Once the
   new version is out, every withdrawn release before it is advised to update to it.

To undo a withdrawal made by mistake, do steps 1 and 3 with step 2 as
`go run ./cmd/release-record --record ~/withdraw-record --restore v1.2.3`.

## Staging and self-hosters

Staging (`orpheum.dev`) has its own keys, plain key files with no YubiKey, so a leaked
staging key reaches staging alone. They are made by the same ceremony:

```sh
go run ./cmd/discovery-sign ceremony --folder <records folder> --software <keys directory>
```

The keys directory must be outside the records folder and outside every repository; back it up.
Staging's was made on 2026-10-31: records in `orpheum-security/staging`, keys kept apart.

## By hand

Underneath, the tool has plain commands for what the guided ones do not cover, each writing a
statement and checking a signature, run in a ledger directory: `genesis`, `root` (with `--skip`,
`--threshold`, `--location` as well as the key changes), `address`, `drill` (each key signs a test
statement, proving it and its PIN still work), `bootstrap`, `check` and `publish`.
`go run ./cmd/discovery-sign` with no arguments lists them. You sign their output with
`ssh-keygen -Y sign -n <namespace> -f <the key's stub> <file>`, the namespace and file each command
names, and then run `check`.
