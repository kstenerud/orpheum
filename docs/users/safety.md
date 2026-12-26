# How Orpheum keeps your home, your server and your viewing safe

This page is for anyone deciding whether to run Orpheum at home, or whether to let friends and
family watch through it. It says what Orpheum protects, what it cannot, and what is yours to
choose. Each section ends with a link to [the detail](safety-in-detail.md): how it works, for
anyone who wants to check.

## In short

- Nothing about you is collected. Orpheum sends no telemetry or usage statistics, shows no ads, and
  keeps no viewing profile for anyone else. Your library stays on your machine.
- You open no ports on your router. Watching from away is encrypted from your server to your
  device, and the service that helps them find each other cannot read it.
- Every video file and every outside service is treated as possibly harmful. The program that
  reads videos is locked in, away from your passwords.
- Passwords are stored the way security experts recommend, guessing is slowed down, and no one can
  sign up unless you add them.
- A guest sees one film, not your library, and only for one session.
- Updates are signed by hand by the publisher, and never install themselves.
- A bug fails one task, not the whole server.

## What Orpheum cannot protect you from

- **Anyone with full control (root) of the machine your server runs on can read everything on it**,
  your stored keys included. No app can stop that. Keep that machine updated, and give no one
  else an account on it.
- The lock on the program that reads videos works on Linux only. On a Mac or Windows host it runs
  without it, and Orpheum says so. On a Linux kernel that lacks the lock's parts, it runs without
  the missing part, and the This machine page says so.
- The ready-made setup files for Synology, OpenMediaVault, Mac and Windows do not yet check the
  publisher's signature when they fetch the first release. Your server checks every update after
  that. The install script checks from the start.
- When you connect from away through the hosted discovery service, you trust it to deliver the
  small loader that starts the app. The loader checks the app, but a compromised service could
  deliver a bad loader. Running your own discovery service removes this.
- Connections that go through WebRTC are not yet protected against future quantum computers. HTTPS
  and relay connections already are. WebRTC will follow when browsers support it.
- Admins are trusted with what admins do: they add people, change roles and see where files are
  stored. Give that role only to people you trust with your server.
- The server's log records what is played, as any server's log does. Whoever runs the machine can
  read it. Orpheum itself gives admins no screen showing what others watch.

## What is yours to choose

| What | Status | Where |
| --- | --- | --- |
| Admin tasks from away | on unless you turn it off | Each admin's account page; it can be changed only from home |
| Watching from away, through the discovery service | off unless you turn it on | Server › Network; at home Orpheum works fully without it |
| Sending what you watch to Trakt | off unless you turn it on | Your account; you link your own Trakt account, and no one else can do it for you |
| Keys in a backup | off unless you turn it on | When you make a backup |
| Installing an update | off unless you turn it on | Your server says when one is ready; it never installs by itself |
| Letting the video program run unlocked when locking fails | off unless you turn it on | An admin chooses Run without confinement on the This machine page |
| Refusing ever to run the video program unlocked | off unless you turn it on | `confinement_policy = "require"` under `[node]` in the node's configuration file |
| The setup files checking the publisher's signature | not built yet | |
| WebRTC protected against future quantum computers | not built yet | |

## Your server and your files

### Videos are read apart from your passwords

Your server is split in two. One part signs people in and holds the passwords and keys; it never
opens a video. The other reads your videos; it holds no passwords and, in the standard install,
has no network and sees your media folders read-only. The two talk over a private connection with
a new key at every start. [In detail](safety-in-detail.md#videos-are-read-apart-from-your-passwords).

### A harmful video file stays locked in

A crafted video file can attack the program that reads it, FFmpeg. So every FFmpeg run is locked
in: it sees only the files of its own job, cannot reach the internet and cannot start other
programs. Orpheum never changes or deletes your media, and it does not use fonts embedded in
subtitles, whose drawing code has a history of holes.
[In detail](safety-in-detail.md#a-harmful-video-file-stays-locked-in).

### Stored secrets are encrypted and never printed

The few secrets Orpheum keeps, such as the subtitle service's login, are encrypted in its database.
They never appear in logs or error messages, and a backup leaves their key out unless you ask.
Problem reports stay on your server, and their shareable version hides names, titles and addresses.
[In detail](safety-in-detail.md#stored-secrets-are-encrypted-and-never-printed).

### One fault does not take the server down

A bug fails only the request or task it happened in, and everything else carries on. Everything
sent to the server is checked strictly before any code acts on it. A snapshot is taken before each
database upgrade. [In detail](safety-in-detail.md#one-fault-does-not-take-the-server-down).

### The containers get as little as possible

In the standard install Orpheum runs as an ordinary user, never as root, with every special
privilege removed. Its logs are capped so they cannot fill your disk.
[In detail](safety-in-detail.md#the-containers-get-as-little-as-possible).

## Who can get in

### Only people you add can sign in

There is no sign-up button: an admin adds each person, or sends an invitation that works once.
There is no password-reset e-mail for an attacker to use; an admin issues a short-lived reset link
instead. Guessing passwords is slowed, and a failed sign-in never says which part was wrong. A TV
is let in only when you confirm that the code on both screens matches.
[In detail](safety-in-detail.md#only-people-you-add-can-sign-in).

### Guests see one film, not your library

A Watch Together link lets one person into one session. They cannot browse or search your library,
and they get no control until the host hands it over. The link dies with the session, and cannot
be guessed. A screen you cast to may play only the film you cast.
[In detail](safety-in-detail.md#guests-see-one-film-not-your-library).

### Other websites cannot act as you

The app runs only code from your own server. A harmful website you visit cannot make your browser
act on your server, nor make a website seem to be on your home network.
[In detail](safety-in-detail.md#other-websites-cannot-act-as-you).

## What leaves your home

### Watching from away opens no door

Your server only connects out, so you open no ports. A discovery service passes a short request
between your device and your server; the film then flows directly between them, encrypted. The
service cannot read it or step into the middle, and your password never leaves your device.
[In detail](safety-in-detail.md#watching-from-away-opens-no-door).

### What is sent, and when

Orpheum contacts outside services only for features you use, such as the film database when you match a
title, OpenSubtitles when you ask for subtitles, Trakt if you link it, and a check for updates
every hour. Your browser never contacts them, and nothing is sent to the publisher.
[In detail](safety-in-detail.md#what-is-sent-and-when).

## Trusting the software

### Updates are signed by hand and never install themselves

The publisher signs each release on a physical key. Your server believes an update only if that
key signed it, and only if its version is higher. It tells you when one is ready, and you choose
when to install. [In detail](safety-in-detail.md#updates-are-signed-by-hand-and-never-install-themselves).

### The code is guarded against what it is built with

Every outside library Orpheum uses is approved by name, pinned to an exact version and checked for
known holes on every build. Each release lists what it is made of. Automated tests stop a change
that would break these protections.
[In detail](safety-in-detail.md#the-code-is-guarded-against-what-it-is-built-with).
