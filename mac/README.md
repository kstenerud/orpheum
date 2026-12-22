# mac: Orpheum's menu-bar program

The Mac install's one native piece (D601 §2): a menu-bar program in Swift, built with SwiftPM and
Apple's command line tools alone, with no Xcode project and no package from outside Apple's SDK. It
targets macOS 14 and later on Apple silicon. This is step 1 of the
[Mac app's plan](../docs/contributors/design/plans/mac-app.md): the icon, the server's state in
words, the server's version, Open Orpheum and Quit. Starting the server, Restart, updates and the
signed bundle are later steps.

The package has two targets and the tests of one:

- `OrpheumMenuCore`, a library with no AppKit in it: the state read from the server's health
  answer (`ServerState`), the menu's lines and icon for a state (`MenuText`), the server's address
  (`ServerAddress`), one look at the server (`Probe`), and every word a person sees (`Words`).
- `OrpheumMenu`, the program: an `NSStatusItem` and its menu, which shows what the library decides.
- `OrpheumMenuCoreTests`, XCTest tests of the library.

## Invariants

- **It knows the server only as any client does** (mac-app.md, The pieces): its address, its
  unauthenticated health answer at `/api/v1/health` (`internal/core/api/health.go`) and its
  release from the compatibility answer at `/.well-known/orpheum/compat` (D586 §3, §6), asked as
  version 2 and read in any version, each of which names the release (D785). It reads
  no database, holds no secret and signs in to nothing. `ProbeTests`.
- **The menu says one of four states in words**: running (the server answers ready), starting
  (starting, or updating its database, with its step), stopped (nothing listens: the connection is
  refused) or a problem with a short reason (degraded, an unexpected answer, or no answer in time),
  cut to one line. Before the first answer it says it is checking. `ServerStateTests`,
  `MenuTextTests`.
- **Quit closes the icon, not the server.** The server is not this program's child: it is started
  by hand in this step and by launchd later (D601 §3). `StatusMenu.quitMenu` ends this process
  alone.
- **Every word a person sees is in `Words`**, in English. The AppKit shell writes no string of its
  own.
- **The AppKit shell decides nothing**: what it shows comes from `MenuText` and `Probe`, which the
  tests cover; it holds the menu, the timer and the browser's opening.
- **Its tests touch no network** (AGENTS.md rule 16): `Probe` takes its request as a function,
  which the tests answer.

## Read before changing

- [D600](../docs/contributors/decisions/working-notes.md), a Mac as a server, natively.
- [D601](../docs/contributors/decisions/working-notes.md), the Mac install: one signed app, this
  program in it, the server under launchd.
- [The plan](../docs/contributors/design/plans/mac-app.md), its steps and what is open.

## The address

The program asks `http://127.0.0.1:8441`, the port at which a browser on the server's own machine
is at home (`internal/deployment/values.go`, `thisMachinePortDefault`). The environment variable
`ORPHEUM_MENU_ADDRESS` names another, `http://127.0.0.1:9000` for one; it is the only way to
change it. An address that is not http or https with a host makes the menu say a problem, and Open
Orpheum is then off.

## Building and running it on a Mac

With the command line tools installed (`xcode-select --install`), on Apple silicon:

```sh
cd mac
swift build          # builds .build/debug/OrpheumMenu
swift test           # runs the XCTest tests
```

To run it beside a server started by hand, start the server with its plain HTTP on this machine's
port, for one in `config.toml`:

```toml
[server]
listen = "127.0.0.1:8441"
```

then, in another terminal:

```sh
cd mac
swift run OrpheumMenu
# or, for a server elsewhere:
ORPHEUM_MENU_ADDRESS=http://127.0.0.1:9000 swift run OrpheumMenu
```

The icon appears in the menu bar and its first line says the server's state, asked every five
seconds. Stop the server and it says stopped within that; start it again and it says starting, then
running. Ctrl-C in the terminal, or Quit Orpheum's Menu, ends the program; the server goes on.

Run from a terminal, the program is not a bundle: it has no `Info.plist` and its icon in the Dock
is hidden by its activation policy alone. The bundle comes in step 2.

The tests run only on a Mac: no gate runs them yet (mac-app.md, Open).
