# How Orpheum keeps your home, your server and your viewing safe

You want to share your videos with friends and family, and view them from remote, but how can you
know that the software you use for this won't expose your system and data? You should know what
any such software can do, what it can't do, and what would happen if any part of it failed.

This page explains how Orpheum approaches security. Each section lays out what the danger is, what
Orpheum does about it, and where its limits are.

**Note:** Some of these protections are switched on by hand, and some are planned but not built.
Each section says which.

---

## Summary

- **Nothing about you is collected:** Orpheum sends no telemetry and no usage statistics. It shows
  no ads and keeps no viewing profile for anyone else. Your library stays on your machine.
- **No need to open ports:** Your server connects *out* to find your devices when you are away from
  home. The connection to the film itself is encrypted from your server to your browser, and the
  service that helps the two find each other cannot read it.
- **Files and services are treated as hostile:** Any file Orpheum reads (videos, NFO files, etc),
  and any service it talks to (for subtitles, movie info, etc) is assumed likely to contain a
  malicious payload, and so is kept isolated until it is sanitized. FFmpeg is particularly
  vulnerable, and so it's kept sandboxed with no privileges (can't access outside of its minimal
  sandbox, can't start other programs, can't make network calls, etc).
- **Passwords are stored the way security experts recommend** (argon2id). Guessing is slowed
  down. Sessions can be ended. No credential ever goes in a web address.
- **Guests are not accounts:** A Watch Together link lets one person watch one session. It
  expires, and they cannot browse your library.
- **Updates are signed with hardware keys** held by the publisher. Your server believes an update
  notice only if that key signed it. It never installs anything by itself.
- **One fault does not take the server down:** A bug in one request or job fails that job alone.

---

## 1. What runs where

Orpheum has three parts:

1. **Your server**, on a machine in your home (a NAS, a mini PC, any Linux box running Docker). It
   holds your accounts, your settings and your library's catalogue. It is split in two:
   - **The core.** It signs people in, serves the app and decides who may see what. It holds the
     passwords and keys. **It never opens a video file and never runs FFmpeg.** This is checked by
     automated tests every time the code changes.
   - **The media node.** It reads your video files and runs FFmpeg to convert them. It holds no
     passwords and no accounts. In the standard install, the node's container **has no network at
     all** and sees your media folders **read-only**.
2. **The app**, in your browser, your phone or your TV. Your own server serves it.
3. **The discovery service** (optional). It helps your devices find your server when you are away
   from home. It is described in section 4.

The core and the node talk over a private local socket that only they can open. A fresh key is made
at every start, and a request without the key is refused.

```mermaid
flowchart LR
  subgraph machine["Your machine"]
    core["<b>Core</b><br/>accounts, passwords, keys<br/>never opens a video"]
    node["<b>Media node</b><br/>reads videos, runs FFmpeg<br/>no network, no passwords"]
    media[("Your media folders<br/>read-only")]
    core <-->|"private socket,<br/>a new key at every start"| node
    node -->|"reads"| media
  end
  app["<b>The app</b><br/>browser, phone, TV"] <-->|"encrypted"| core
  disc["<b>Discovery service</b><br/>optional"] -.->|"connection requests only,<br/>never video"| core
  app -.->|"from away"| disc
```

---

## 2. Your video files: treated as hostile

**The danger.** Video formats are complicated, and the programs that read them have had many
security holes. A carefully crafted file, perhaps one downloaded from somewhere you trust a little
less than you thought, could try to take over the program reading it.

**What Orpheum does:**

- **The part that reads videos is not the part with your secrets.** If FFmpeg were taken over, it
  would be inside the media node, which holds no passwords, no accounts and no keys.
- **Every FFmpeg run is locked in a box** (on Linux, which is where Orpheum's server runs). Before
  FFmpeg starts, Orpheum:
  - limits it to the files that one job needs, using the kernel's Landlock feature;
  - blocks it from opening network connections and from starting other programs, using seccomp;
  - stops it from ever gaining more privileges;
  - starts it with an empty environment, so no outside setting can change what it loads.
- **FFmpeg does not even open the film itself.** It asks the node for pieces of the file through a
  narrow pipe. The node checks every request, on the assumption that FFmpeg may already be taken
  over, and stops the run at the first request that breaks the rules.
- **FFmpeg may only read files and pipes.** It is told to refuse every network protocol, so a
  crafted file cannot make it fetch from or send to the internet.
- **Stalled or runaway jobs are killed.** Each run has a time watchdog and an output limit, and
  stopping a job ends every process it started.
- **Your media folders are read-only to Orpheum.** It opens them read-only. It follows a shortcut
  (symlink) only if the target is inside one of your media folders. Nothing in Orpheum deletes
  your media.
- **Text from files is cleaned before the core sees it.** File names, tags, subtitles' metadata
  and answers from online databases are cleaned as they come in.
- **Fonts embedded in subtitles are off by default.** The code that draws such fonts has a history
  of security holes.

```mermaid
flowchart LR
  film[("The film<br/>read-only")] --> node["<b>Media node</b><br/>checks every request,<br/>stops the run at the first bad one"]
  subgraph box["Locked box: Landlock and seccomp"]
    ff["<b>FFmpeg</b><br/>no network<br/>cannot start programs<br/>sees only this job's files"]
  end
  node <-->|"narrow pipe:<br/>'send me bytes X to Y'"| ff
  ff --> out["This job's output<br/>time watchdog, size limit"]
```

**If your kernel cannot lock FFmpeg in.** Some older or unusual Linux kernels lack Landlock or
seccomp. Orpheum then says so on its This machine page, rather than pretending. If the kernel has these
features but locking fails, the node stops and waits for an admin to choose **Run without
confinement**. An admin who wants the stricter rule can set the server to refuse unconfined runs
altogether.

---

## 3. Accounts, passwords and signing in

**Passwords:**

- Stored only as **argon2id** hashes, the method recommended by the current standard (RFC 9106),
  each with its own random salt. Orpheum never stores your password, so a stolen copy of its
  database does not reveal it.
- When the hashing strength is raised, your password is upgraded the next time you sign in.
- Changing your password needs your current one, and signs you out everywhere else.

**Guessing:**

- A failed sign-in never says whether it was the name or the password that was wrong.
- Every failure takes the same 2 seconds to answer, so timing reveals nothing. A success is
  answered at once.
- Repeated failures are slowed by person, by network and overall. Someone trying to lock you out
  only slows themselves, and a device you have signed in on before is not slowed.
- Limits on how many password checks run at once keep a flood of guesses from overloading your
  server.

**No strangers can sign up:**

- There is no "create an account" button. Only an admin adds people, or sends an invitation. An
  invitation works once, expires in 7 days and can be withdrawn.
- A brand-new install prints a one-time setup code in the server's log. Only someone who can read
  that log, normally you at the machine, can create the first admin.
- There is no "forgot password" e-mail, and so no e-mail account an attacker could use to take
  yours over. An admin issues a reset link instead. Only one is live at a time, it expires in an
  hour, and it can be cancelled.

**Sessions:**

- When you sign in, your device receives a long random token. The server stores only a
  fingerprint (hash) of it.
- Tokens are sent only in a request header, **never in a web address**, so they cannot leak
  through browser history, logs or links you share.
- A session unused for 90 days ends by itself. Signing out on a device removes that device.

**Pairing a TV:**

- The TV shows an 8-character code that lasts 10 minutes. You type it on a device where you are
  signed in.
- Then **both screens show a check code**, and the TV is let in only when you confirm they match.
  This stops someone across the room, or across the internet, from pairing their device in your
  name.
- A TV paired this way can never do admin tasks or change account security.

**Roles and admin:**

- Everyone has a role, and a role lists exactly what it may do and which libraries it may see. A
  role gives no right it does not list.
- Every part of the server's API declares the right it needs. An automated test fails the build if
  any part forgets.
- **An admin can keep admin tasks to the home network.** Each admin has a switch on their account
  page to allow admin tasks from away (on by default) or to keep them to the home network only. The
  switch can be changed only from home, and the server checks it on every request, so a stolen admin
  session used from outside your home cannot turn it back on.
- Only admins see where files are stored on disk.
- Orpheum gives admins no screen that shows what other people are watching. (The server's log
  records plays, as any server's log does, and whoever runs the machine can read it.)

---

## 4. Watching from away: how the connection works

**The danger.** Reaching a home server from outside usually means opening a port on your router,
which exposes the server to the whole internet. Or it means handing your traffic to a service that
can read it.

**What Orpheum does:**

- **You open no ports.** Your server makes only outgoing connections. When you open the app away
  from home, a small *discovery service* passes a short connection request between your device and
  your server. It carries a few kilobytes, never video.
- **The film flows directly and encrypted.** Once connected, everything goes straight between your
  device and your server: the app's requests, the pictures and the video. It is encrypted end to
  end, by WebRTC's DTLS, or by HTTPS when a direct address works.
- **The discovery service cannot sit in the middle.** Your server checks every connection request
  against a secret the discovery service never sees. It signs its answer with its own identity key,
  and your device checks that signature against the key it remembered the first time. A discovery
  service that tried to swap in its own encryption keys would be refused.
- **When a direct path is blocked**, as on some office, school and mobile networks, the connection
  can go through a *relay*. A relay passes along encrypted traffic it cannot read. It is used only
  after a direct connection has failed.
- **HTTPS everywhere.** Your server gets its own certificate automatically and keeps its own
  private key; nobody else holds a copy. Old encryption is refused (TLS 1.2 is the minimum). HTTPS
  and relay connections already use the new hybrid key exchange that resists future quantum
  computers.

```mermaid
sequenceDiagram
  participant D as Your device
  participant S as Discovery service
  participant H as Your server
  H->>S: connects out, so no port is opened
  D->>S: asks to reach your server
  S->>H: passes the request on
  H->>H: checks it against a secret the service never sees
  H->>S: answers, signed with the server's identity key
  S->>D: passes the answer on
  D->>D: checks the signature against the key it remembered
  D->>H: connects directly, encrypted end to end
  H->>D: the app, pictures and video
  Note over D,H: If no direct path works, an encrypted relay carries the traffic. It cannot read it.
```

**What the discovery service knows, and what it never sees:**

| It knows | It never sees |
| --- | --- |
| That your server exists, and its version | Your library, titles or catalogue |
| The network addresses your server can be reached on | What anyone watches |
| That a device asked to connect | Your video, pictures or app traffic |
| A one-way fingerprint of your sign-in links | Your password (it stays on your device) |

When you sign in away from home by your household name, user name and password, your device and
your server prove themselves to each other with a key made from your password. **The password
itself never leaves your device**, and the discovery service learns nothing it could use to guess
it.

You do not have to use the discovery service at all. Orpheum works on your home network without
it, and a household can run its own.

---

## 5. Guests and Watch Together

- **A guest is not an account.** A Watch Together link lets one person into one session. It works
  once, expires after an hour if unused (the host can set up to 7 days) and dies when the session
  ends. A session left idle for 6 hours ends by itself.
- **A guest sees only the film on screen**, not your library, and cannot browse or search it.
- **A guest starts with no control.** The host gives and takes back the remote, and only the host
  can remove someone.
- **Links cannot be guessed.** A link carries a 145-bit random secret, well above the 128 bits
  security standards ask for. Your server stores it only in sealed form. A wrong link gets a plain
  "not found", and the address that sent it must wait before trying again.
- **Casting is limited the same way.** A Chromecast or other screen you cast to receives a pass
  for that one film. The pass works once and expires within a minute if unused. The screen can
  play only what was cast, and cannot browse.

---

## 6. Your secrets on the server

Orpheum stores a few secrets for you: keys for the film database, the subtitle service login, a
DNS token for certificates, and each person's Trakt link if they make one.

- **They are encrypted in the database** (XChaCha20-Poly1305), under a key kept in a separate
  file that only Orpheum's user can read. Copying an encrypted value elsewhere in the database
  does not decrypt it.
- **They never print.** Orpheum's code holds them in a type that shows only `[redacted]`
  everywhere: logs, error messages and debug output. Only the small pieces of code that talk to
  each provider can read them. A test plants a known secret and checks it appears nowhere except
  encrypted.
- **Logs hide credentials.** Sign-in failures are logged without the name or password. Web
  addresses are logged with any secret in them hidden.
- **Backups leave your keys out unless you ask.** A backup holds secrets only encrypted. Restore
  one without its keys and you simply re-enter those secrets; nothing else is lost.
- **Problem reports stay with you.** A problem report is made on your server and kept for your
  admin. Nothing is sent anywhere automatically. Its shareable version replaces titles, file
  paths, names, addresses and e-mails with meaningless tags before you send it to anyone.

**The limit:** someone with full root access to the machine your server runs on could read the
key file and so the secrets. Root access to your machine means control of everything on it, and
Orpheum does not pretend otherwise.

---

## 7. In your browser

- **The app runs only its own code.** A strict Content Security Policy tells the browser to load
  scripts only from your server, with no outside scripts, no plug-ins and no framing by other
  sites. The only exception is Google's own Cast library, on the screens that cast.
- **Other websites cannot act as you.** The app signs its requests with a header, not a cookie, so
  a malicious page you visit cannot make your browser send them. The one cookie Orpheum sets is
  locked to your server, is invisible to scripts and is accepted only for loading video and
  pictures.
- **Only named sites may call your server.** No other website's page may read answers from it.
- **Protection against "DNS rebinding"** (a trick that makes a website seem to be on your home
  network). Your server answers only to its own names.
- **When you reach your server from away**, the browser checks the app before it runs any of it:
  every file must match a list signed by your server's own key.
- **Each household's app runs at its own web address**, so one server's code can never run where
  another household's sessions are kept.

---

## 8. A server that stays up

- **One fault fails only its own task.** Every request and every background task runs inside a
  guard. If a bug crashes it, the crash is caught and logged, that one task fails and everything
  else carries on. A background loop that crashes restarts by itself, waiting a little longer each
  time. An automated check refuses any code that starts work outside a guard.
- **Strict input checks.** Every piece of data sent to the server is checked strictly. Duplicate
  fields, invalid text, hidden characters and oversized or deeply nested data are refused before
  any code acts on them.
- **No SQL injection.** Database queries are fixed in advance and filled in safely, never built
  from text. Only one part of the code can touch the database at all.
- **Floods are limited.** Requests are limited per caller, and the busiest public pages have their
  own limits.
- **Database upgrades are careful.** A snapshot is taken before each upgrade. Each step completes
  on its own or not at all, and a database from a newer version is refused rather than damaged.

---

## 9. Containers and your machine

The standard install runs Orpheum in Docker containers set up to give it as little as possible:

- It runs as an ordinary user, never as root, and it can never gain extra privileges.
- All special Linux privileges ("capabilities") are dropped.
- The media node has **no network**, a **read-only** system, and sees your media **read-only**.
  Its scratch space cannot run programs.
- Logs are capped in size so they cannot fill your disk.

---

## 10. Updates you can trust

**The danger.** An attacker who could publish a fake update, or trick your server into thinking an
old version is new, could reach every household at once. Code-hosting sites themselves are a target.

**What Orpheum does:**

- **Every release is signed by hand, with hardware keys.** The publisher signs each release on a
  physical security key that needs both a PIN and a touch. Nothing is signed automatically, and
  the build system holds no signing key.
- **Your server trusts only that signature.** The publisher's root key is built into Orpheum
  itself. A release notice that key did not sign is ignored. Versions may only go up, and a
  version's contents can never change after it is published.
- **Signatures expire**, so an old notice cannot be replayed forever.
- **Your server checks for updates every hour** and shows you when one is ready, marking security
  fixes. It **never updates itself.** You choose when to install.
- **The first install checks the same signature.** The install script checks the signed release
  notice before it installs anything, and fetches the server by its exact fingerprint. The
  script's own fingerprint is in the signed notice too, so anyone can check the copy they
  downloaded.
- **If a key is lost or stolen,** the publisher has separate recovery keys kept off-site, which can
  suspend or replace a compromised key. Your server follows a key change only when both the old
  and the new key prove it.
- **The publisher's keys and statements are public.** A watcher checks every 15 minutes that what
  is served is exactly what was signed.

```mermaid
flowchart TD
  key["<b>Publisher's hardware key</b><br/>PIN and touch, never online"] -->|"signs by hand"| notice["<b>Release notice</b><br/>version, image fingerprint, source commit,<br/>parts list and install script fingerprints"]
  notice --> check{"<b>Your server, every hour</b><br/>signed by the key built into Orpheum?<br/>a higher version?"}
  check -->|"no"| ignored["Ignored"]
  check -->|"yes"| told["Your admin is told an update is ready"]
  told -->|"when you choose"| install["<b>Install script</b><br/>checks the signature again,<br/>fetches the image by its fingerprint"]
```

---

## 11. How the code itself is protected

A lot of today's breaches come not from a product's own code but from what it is built with. Here
is what Orpheum does about that.

- **Every outside library is approved by name.** Each one Orpheum uses, including the libraries
  those libraries use, is on an allow-list, with the reason it is needed. The build fails on any
  library not listed. This blocks look-alike and hijacked package names.
- **No install scripts.** The web app's packages are installed with their install scripts turned
  off, a common route for malicious packages.
- **Exact versions.** Every library, tool and build step is pinned to an exact version or
  fingerprint. The build machines' own steps are pinned to exact commits.
- **Known holes are checked for** on every build, against Go's and npm's vulnerability databases.
- **Every release lists what it is made of.** Each release publishes a parts list (a software bill
  of materials, in the CycloneDX format) naming every Go and web library and every system package
  in it, so a newly announced hole can be checked against any release without running it. FFmpeg,
  which is pinned by its fingerprint rather than installed as a package, is named apart. The
  list's fingerprint, the exact source code the release was built from and the build that made it
  are all in the signed release notice, and a released version's source can never be changed
  afterwards.
- **Automated rules hold the design in place.** Dozens of tests fail the build if, for example:
  - the core ever runs a program or reads a video;
  - any code starts a process outside the locked box;
  - a secret could be printed;
  - code reaches the network without going through Orpheum's one checked way of doing so.
- **Every change must be proven.** Each change to behaviour comes with a test that fails if the
  change is undone. Removing or weakening a test is caught by an automated check and must be
  explained.
- **Tests never touch the internet or anyone's real library.**
- **Regular security reviews.** The design and code are audited adversarially, and what the audits
  find becomes a new automated check, so the same mistake cannot come back.

---

## 12. What leaves your home

Only what is listed here, and only when the feature is in use:

| To | What | When |
| --- | --- | --- |
| The film database (TMDB) | Search words taken from file names, then picture downloads | When you match a title |
| OpenSubtitles | The film's id and a fingerprint of the file | When you ask for subtitles |
| Trakt | What *you* watch | Only if *you* link your own Trakt account |
| Your DNS provider and the certificate authority | Proof that you own your server's name | When certificates are renewed |
| The discovery service | Version, reachable addresses, connection requests | Only if your server is linked to it |
| Orpheum's release notice | Nothing but a request for the latest notice | Hourly |

Every request Orpheum makes says it is Orpheum. The server fetches metadata itself, so your
browser never contacts these services. Nothing is ever sent "home" to the publisher.

---

## 13. Honest limits

- **Root on your server's machine is beyond any app's protection.** Keep that machine updated, and
  do not give others accounts on it.
- **FFmpeg's locked box works on Linux only.** The server is meant for Linux. On a Mac or Windows
  host it runs unconfined, and Orpheum says so.
- **Installs from the ready-made setup files do not check the signature yet.** The Synology,
  OpenMediaVault, Mac and Windows setup files fetch the newest release without checking the
  publisher's signature. Your server checks every update after that. The install script is the
  route that checks from the start.
- **Whoever serves the app's code is trusted.** When you connect from away through the hosted
  service, that service delivers the small loader that starts the app. A compromised service could
  deliver a bad loader. The loader checks the app against your server's signature, but the loader
  itself is the trusted step. Running your own discovery service removes this.
- **WebRTC encryption is not yet quantum-resistant.** Connections relayed through WebRTC use
  today's standard encryption. HTTPS and the relay's own links already use the quantum-resistant
  kind. WebRTC will follow when browsers support it.
- **Admins are trusted with what admins do.** An admin can add people, change roles and see file
  paths. Give that role only to people you trust with your server.
