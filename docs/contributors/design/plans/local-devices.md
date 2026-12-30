> **ABOUTME:** The session sheet's one list of a person's local devices (D875): its rows, details and
> buttons, when it asks, its words, and what the core must do. Read before changing the sheet's
> Local devices, Take over, Move here or casting from it.

# Local devices: the sheet (D875)

- **Status:** IN-PROGRESS — 2026-12-28. The core's outcomes (§7), the one list read and the sheet are
  built; the browser check and Look for more devices are not, by the trial's outcome (D875 §18,
  [`local-devices-same-network.md`](local-devices-same-network.md) §3.7); the device walks are not done.
- **Depends on:** —

The owner approved this design on 2026-12-28 (D875). Which devices are listed, and the browser check:
[`local-devices-same-network.md`](local-devices-same-network.md). What must be true when it is done:
[`local-devices-acceptance.md`](local-devices-acceptance.md). The mockups and prototype stay out of
the repo: they name films the media-names list does not hold.

## 1. The list

The session sheet has two sections: **Local devices**, then **Watching with**, which does not change.

**Rows**, in this order:

1. **This device**, always, drawn from what this tab knows, not from the core's list. Today
   `/me/playing` can leave it out while a film is open here (seen by the owner, 2026-12-28).
2. The other devices with a film open, then the idle ones, each in the core's order.
3. Devices found later ([`local-devices-same-network.md`](local-devices-same-network.md) §3) and devices that appear while the sheet is open go at
   the end. **Rows never change place while the sheet is open**, so a tap never lands on the wrong
   one. A device that goes away leaves its place.

**A row says:**

| Part | Content |
| --- | --- |
| Picture | The film's poster; for an idle device, a screen icon |
| Icon and name | The kind's icon (§1.1), then the device's name |
| Film | Its title; no line where idle, but on This device's row the film the bar shows it last played, its State `Idle` (D880) |
| State | `Playing`, `Paused` or `Idle`, then in the status blue ` on ‹receiver›` where it casts, or ` from ‹device›` where it takes a cast |

- A device casting and the device it casts to are **two rows with the same film**, but for this
  device's own cast: the device it casts to has **no row**, since This device's row already says
  ` on ‹receiver›` and its details offer Stop casting. Two rows of one cast, one of them this device's,
  read as two films (the owner, 2026-12-28: "it looks confusing to have both this device and the
  device I'm casting to"). The row comes back, at the end, when the cast ends. So too AirPlay while
  this device plays on it: no AirPlay row, This device's saying ` on AirPlay` (the owner, 2026-12-28).
- `Ready on ‹receiver›` and `Ready for ‹device›` are a cast with no film yet.
- Use the words the app already has for a cast being connected, loading, waiting for OK or not heard
  from, in the State line. The mockups do not draw these.
- No position or end time in a row. In details, `3:40 / 12:14 · Playing`. Never "Ends" for a paused
  film, as the sheet says today.
- A row is a button, with a `›`, only where its details offer something (§3). This device playing on
  its own screen, or idle, is plain.
- On a television, This device is `This TV`.

### 1.1 Icons

| Kind | Icon |
| --- | --- |
| Orpheum, this device included | The laurel (`laurelMark`, `/favicon.svg`), in its coral |
| Chromecast | `GoogleCastIcon`, as today |
| AirPlay | Apple's own AirPlay icon, under Apple's guidelines. The prototype's is a stand-in |

Each has an accessible name: "Orpheum app", "Chromecast", "AirPlay".

An AirPlay device's row is named **AirPlay**: a page never learns which device it is. A client that
does know says its name.

### 1.2 Two devices with one name

The second gets ` (2)`, the third ` (3)`, by the order the devices were first signed in. Only
signed-in devices count. The number is part of the name everywhere the person sees one: rows, details,
questions, "took over your film", a cast's receiver and sender (`castNames`), and "Now hosting on". It
must be the same on every device, so the core gives it. Renaming a device removes it. A number may
change as a device signs out, but not in a sheet that is open.

### 1.3 The search buttons

Under the rows, one for each kind this client can only reach through a picker of its own:

- **Find Chromecast…** in Chrome
- **Find AirPlay…** in Safari, where a film plays here that AirPlay is offered for, as today
- Both, in an app that has both; neither in Firefox

A client that can list these devices itself lists them as rows and shows no button for that kind.

*Not built: the trial found nothing the core's list misses (D875 §18).* **Look for more devices** stands above them, only while one of my devices has Orpheum open and the core
cannot match it with this one. Pressed, it runs the browser check ([`local-devices-same-network.md`](local-devices-same-network.md) §3): the button
is busy for up to 3 seconds. A device found joins the list. The button goes once no device is left
unmatched. With none found it stays, and a line says `No other device answered.` A device that answers
after that, as someone allows a permission prompt, still joins, and the line goes.

### 1.4 No other device

`Any device on this network that has Orpheum open and is signed in as you will show up here.` The
buttons of §1.3 stay under it.

### 1.5 The connection to the core down

As the Cast menu does today (D564 §4): it says it is reconnecting, rows stay but cannot be pressed,
and after 30 seconds it says the server could not be reached.

### 1.6 Guests

- A guest by link: This device and the search buttons, as today.
- A signed-in guest, on the device that holds their seat: This device and what they can cast to, as
  today. No take over: that device's own session is suspended while it holds the seat.
- A signed-in guest's other devices keep the screen they have today, in place of every page (D871 §10).
  Its own Move here is how a seat moves. The list never offers a seat, and VQ594's row for one goes.

## 2. Details

Pressing a row replaces the sheet with that device's details: a card for each device, then **Back**
alone at the foot (the owner, 2026-12-28).

1. **The device opened**, with the buttons that act on its film.
2. **This device**, always second, with **Cast to ‹device›**. In this device's own details, its card is
   the only one.

A card's head is laid out as the device's row and says what the row says: its picture, its icon and
name, its film's title, and its State line, with the time before it where the film's length is known
(`4:20 / 9:56 · Paused on Attic TV`). A device with no film says what its row says. The device opened's
name is the dialog's heading, and this device's, below it, a heading a level down. A screen reader finds each
card by its device's name.

Each button has its name, and under it one line saying what it does and which other film stops. The
buttons are in the body at full width, on a computer too. "Last seen" and "Plays on" go.

Details stay live. If the device closes its film, details show what is true now. If the device goes
away, the list comes back.

## 3. Which buttons

"I" is this device.

| The device | Take over cast | Move here | Move to ‹my receiver› | Cast to ‹device› | Stop casting |
| --- | --- | --- | --- | --- | --- |
| Idle | – | – | – | Yes | – |
| Plays on its own screen | – | Yes | While I cast | Yes | – |
| Casts, and the cast can follow | Yes | Yes | While I cast | Yes | – |
| Casts, and the cast cannot follow (AirPlay) | – | Yes | While I cast | Yes | – |
| Takes another device's cast | As its sender | As its sender | As its sender | Yes | – |
| Casts to this device | – | Yes | – | – | – |
| Has a film open, but no Orpheum tab in front | If it casts | Yes | While I cast | – | – |
| Hosts my Watch Together session | As above | As above | As above | – | – |
| Is asleep or elsewhere, its cast playing on this network | Yes | Yes | While I cast | – | – |
| A Chromecast or AirPlay device this client has no picker for | As its sender | As its sender | As its sender | – | – |
| **Any, while this device plays on AirPlay** | – | – | – | – | AirPlay controls (§3.1) |
| This device, casting | – | – | – | – | Yes |
| This device, taking a cast | – | – | – | – | Stop casting here |
| This device, otherwise | – | – | – | – | – |

- **"Can follow"** means it could if my own cast ended first. Today's `receiver.isReachable` does not
  say that: `FollowingCastsOf` gives nothing while this device casts, so it is always false then (§7).
  An AirPlay cast never can (D871 §7).
- **"While I cast"** is a cast to an Orpheum device or a Chromecast, never AirPlay.
- **Cast to a Chromecast or AirPlay row** opens the client's own picker, within the press. A page
  cannot choose the device in it. A Chromecast that is one of the person's own devices (D465 §4) is
  cast to from any browser, with no picker, as an Orpheum device is. Keep that.
- A device in my Watch Together session is not cast to, as today (D384 §3), and one that casts to me
  is not (`casting_here`).

### 3.1 This device on AirPlay

A page cannot end AirPlay (D523 §6), and the owner wants one cast at a time (D523 §7). So while this
device plays on AirPlay:

- This device offers **AirPlay controls** alone, which opens AirPlay's own picker.
- Every other device's details show what it plays, and AirPlay controls with `Bring the film back here
  first. Then this device can cast, or take over what plays there.`
- No search buttons.
- AirPlay started from Control Center looks the same: the page knows by the flag (D523 §2).

### 3.2 This device taking a cast

Its film is the one it shows, and counts as open here (§5). It is the sender's.

- **Stop casting here**, as today.
- **Take over cast, or Move here, of a third device's film** ends the cast coming in. Its
  sender gets its film back paused (§7.8). Move to is never offered: a device does not send and take a
  cast at once (D809). Its question says so:
  `{{own}} goes back to {{sender}}, paused.`
- **Cast to a third device** casts the film onward, as today (D809).
- **Move here, of the device casting to me**: the film stays on this screen and this device controls it.
  Losing the cast sends a receiver home (`sendHome`), which could race the Play page this opens. Test
  it.

## 4. What each does

| Button | Outcome |
| --- | --- |
| Cast to | This device's film plays there from where it is, paused if it was. Already casting, the cast moves with its film, whichever page this is pressed on: the old receiver stops. That device's own cast ends too. With no film here, it waits, ready for the next one |
| Take over cast | The receiver plays on without a break, controlled from here. A cast of mine ends. The other device goes home and says who took over |
| Move here | The film stops there, its cast ended too, and carries on on **this screen**. A cast of mine ends |
| Move to ‹my receiver› | The film stops there and carries on where I cast, in place of what plays there |
| Stop casting | The film comes back to this device as it was: playing on, or paused (D564 §1) |

- A film taken over keeps its state: paused stays paused (D874 §6).
- The film replaced keeps its place, as any film left does.
- The dialog on the device taken from, OK and Take back, does not change (D872 §5, D874 §9), but where
  a host took the film over (§6). Take back does what Take over cast does where the cast can follow,
  and otherwise what Move here does. It asks nothing further.
- The offer to cast to a receiver again after a move (D871 §8) does not change.

## 5. When it asks

**Only where another film would stop**, one other than the film the button moves.

| Button | Asks where | Goes ahead where |
| --- | --- | --- |
| Cast to | A film is open on that device | It is idle |
| Take over cast, Move here | A film is open on this device | None is |
| Move to ‹my receiver› | A film is open on it | It is ready, with no film |
| Stop casting | A film is open on the receiver (D822) | It is ready, with no film |
| Find Chromecast…, Find AirPlay… | Never: picking the device is the answer | Always |

A paused film counts as open. The question is the app's `ConfirmDialog` with `isHarmless`: Cancel
first and focused, then the action in the accent. It replaces details, and Cancel goes back to them.

**Stop casting keeps its own look** (D822 §2): Keep casting, first and focused, then Stop casting in
red, by `stopCastingQuestion`. Only its consequence line is reworded (§9).

The rule changes D822 §1, under which every press that ends a cast asks. Casting on to an idle device
and moving a film to a device with nothing open go ahead, though a cast ends.

**A question answers for what it showed.** If the film, the cast or the receiver it names changes
while it is open, it closes and details show what is true now. The core checks too: the request
carries the session, the film and the receiver it was shown for, and is refused if any has changed. A
refusal changes nothing: my own cast plays on.

## 6. Hosting Watch Together

**Taking over a film while hosting is a change of film.** The guests stay in the session and see the
film taken over. Take over cast, Move here and Move to all do this. Where it asks, it adds that they
come along. A cast changes nothing for guests.

A device that hosts my session is taken over with its guests, as today (D872 §6).

**Take back, after a host took the film over** (the owner, 2026-12-28): the film goes back to the
other device, from where it now stands and as it is, with its cast where that can follow. **The guests
stay with the host.** The host's session stays open with nothing playing, until the host picks a film.
The host's device says who took the film, with OK and Take back, as any device taken from does.

Take back is offered only while the host's session still has the film taken over. Once the host plays
another, or the session ends, the dialog has OK alone. The request names the film, and the core refuses
it if that has changed.

## 7. What the core must do

1. **One read for the list.** Today the web joins three things: `/me/playing`, the list of my devices
   and the live connection's in-front ids. Give one answer, with for each device: id, name and number,
   kind, whether it can be cast to now, film, position, playing or paused, its receiver or sender, and
   whether the cast can follow. Which devices are in it: [`local-devices-same-network.md`](local-devices-same-network.md) §1. Tell pages when it
   changes, **a change of network included**, which `playing` does not tell today. Position runs on in
   the page.
2. **"Can follow" worked out as if my own cast had ended.** `FollowingCastsOf` returns nothing where the
   asking device sends a cast, and `/me/playing` reads it. So while this device casts, no other cast
   reads as reachable, and today's choice of two receivers (D874 §7) does not appear for an Orpheum
   receiver. Test the listing while the asker casts, not only the move.
3. **`startCast` refuses a device on another network**, with `otherNetwork`. No such check was found in
   it, nor in the web's Cast to list. **Not for a guest receiver** the sender has just made by its own
   picker: Chromecasts come through `startCast` too, and the picker has shown it is near.
4. **`startCast` ends the receiver's own outgoing cast first.** `Registry.Cast` ends the sender's old
   cast and the one the receiver showed, not one the receiver sends. The receiver's page then sees
   itself sending and receiving, and lets the new cast go as cast onward (`useLetsGoOnceItCastsOnward`,
   D809): it would bounce straight back. For a receiver on AirPlay, taking a cast puts its own player
   away, which should end AirPlay as a move does (D871 §7). Walk that one; if AirPlay plays on, do not
   offer Cast to for a device on AirPlay.
5. **`startCast` carries the film when a cast moves.** It plays only the film the request names, and the
   web names one only from a Play page. With none named and the sender already casting, carry the old
   cast's film, position and state. A film played to its end moves to where a Resume starts it: put
   at its very end, the new receiver stood past its picture's last frame and showed nothing (staging,
   2026-12-28).
6. **A move that keeps neither cast.** `castKept` is `theirs`, `mine` or absent, and absent lets each
   cast that can follow do so. Move here needs a value that ends both, or it would leave the film on
   the television. Take over cast is `theirs`; Move to is `mine`.
7. **Check first, then change, as one step.** Today `followingKept` ends the asker's casts before
   `HostHere` can refuse. *(Confirmed 2026-12-28: a live bug, `together.go` builds the ask, ending
   the cast, before `HostHere` runs. It is fixed first, on its own, with its test.)* `HostHere` and
   `Live.End` share no transaction, so the one step must be built. Check everything first: the session, film, receiver and network. Then, with
   nothing able to refuse any more, end my cast and move. My cast must end **before** the move, or
   `castsGoAlong` takes it, with my old film, into the session taken over. For Move to (`mine`), my cast
   goes along and must be given the film taken over, not the one it had. The same order holds for item
   4: end the receiver's own cast only once the new one can no longer be refused.
8. **A take over by a device taking a cast ends that cast**, in the same step. `followingKept` skips
   casts this device does not send, and the page lets an incoming cast go only when it sends one of its
   own, so after Move here it would live on. The sender has its film back paused and is told
   `{{device}} is playing something else now.` That is a new end reason: `receiverCastOnward` would say
   the film was cast onward.
9. **A film taken over while hosting.** `hostOwnHere`'s comment says the asking device's own session "is
   left to its idle end". Where that session has guests, they would be left in it. Write the failing
   test first. The film, its position and state, and for Take over cast the cast, go into the host's
   session. Two things follow:
   - A cast that changes session is told `castMoved` and given a new credential, and says hello again
     (`moveIntoPart`). That is allowed here, an exception to D871 §3 and §5. What must hold is no break in picture or sound.
     *(Corrected 2026-12-28.)* `moveIntoPart` today tells a cast it moved only where the cast is not
     in its own session, and the invariants in `internal/core/together/doc.go` and
     `internal/core/live/doc.go` say so. They change with this, in the same commit.
   - Take back finds the film by the **old** session's id (`session-sheet.tsx`, `host-here`). Used as it
     is, it would find nothing, or move the whole Watch Together session. It needs a way to ask for the
     film alone (§6).

The wire changes. *(Corrected 2026-12-28.)* Protocol 14 is unreleased, so the changes fold into it
with no new version; re-make its record. Beta allows breaking changes to the wire and the API where they
make the design better (the owner, 2026-12-28): change server and web together, no shim.

## 8. What goes

- The sheet's Playing, Playing on and Cast to, with the check mark on This device.
- Take over's facts, its warning (`takeOver.unreachable`, Play here instead) and the two "Continue on
  ‹receiver›" buttons. Move here and the other buttons are the answer to both.
- The rule that shows no other device while a cast is on. The list is always whole.

`openSessionSheet("playingOn")` is called from the bar's pill and the hand-over note's Pick another;
both open the sheet at Local devices. *(Corrected 2026-12-28.)* So does `openTakenOver`
(`session-panel-open.ts`), and the pill passes a film (`now-playing-chips.tsx`), which picks the row.

Likely files: `session-sheet.tsx`, `session-playing.tsx`, `take-over.ts`, `cast-dialog.tsx`,
`cast-to.tsx`, `cast-devices-open.ts`, `browser-cast-entry.tsx`, `chromecast-entry.tsx`,
`airplay-entry.tsx`, `my-playing.ts`, and `en-take-over.ts`, `en-cast.ts`, `en-now-playing.ts`.

## 9. The words

`{{film}}` is the film moved, `{{own}}` this device's film, `{{there}}` where the film plays now: the
receiver, or the device itself.

| Where | Words |
| --- | --- |
| Headings | Local devices · Watching with |
| Take over cast | Keeps playing on {{there}}, controlled from here. |
| Move here | Stops there, and plays on this device. / Stops there, and waits here, paused. |
| Move to {{mine}} | Stops there, and plays on {{mine}}. / Stops there, and waits on {{mine}}, paused. |
| …with a film here | adds: {{own}} stops here. / {{own}} stops on {{mine}}. (Move to: {{own}} stops.) |
| Cast to {{device}} | Plays there, controlled from here. / Moves there from {{mine}}. / What you play next plays there. |
| …with a film there | adds: {{film}} stops. |
| Stop casting | {{own}} comes back to this device, and plays on. / …, paused. / with no film: {{mine}} disconnects. |
| AirPlay controls | Choose another AirPlay device, or bring the film back here. / on another device: Bring the film back here first. Then this device can cast, or take over what plays there. |
| Look for more devices (not built, D875 §18) | after none: No other device answered. |

| Question | Lines | Button |
| --- | --- | --- |
| Cast to {{device}}? | {{own}} plays on {{device}}, controlled from this device. (Casting: {{own}} moves from {{mine}} to {{device}}. With no film: What you play next plays on {{device}}.) Then: {{film}} stops there. Its place is kept. (It casts: {{film}} stops on {{there}}. Its place is kept. It takes a cast: {{film}} stops there, and {{sender}}'s cast ends.) | Cast |
| Take over the cast to {{there}}? | {{film}} keeps playing on {{there}}, controlled from this device instead of {{device}}. | Take over cast |
| Move {{film}} here? | It stops on {{there}} and plays on this device, from where it is. (Paused: … waits on this device, paused, …) | Move here |
| Move {{film}} to {{mine}}? | It stops on {{there}} and plays on {{mine}}, controlled from this device. (Paused: … waits on {{mine}}, paused, …) | Move |
| Stop casting? | {{own}} stops on {{mine}}, and comes back to this device, playing on from where it is. (Paused: …, paused.) | Stop casting; the other is Keep casting |

The three that take a film over then say `{{own}} stops here. Its place is kept.`, or `…stops on
{{mine}}…`, and while hosting, `Gran and Sam come along, and watch it with you.` by the guests' names.

## 10. Look

The mockups use `tokens.css`'s values. A row and a button have a 1px edge and `--radius-control`:
`--color-control-edge` on a row that can be pressed, its only boundary at 3:1 (D890 §2), and
`--color-border` on one that cannot. A poster is 40 by 60 px and an icon 20 px, in a row and in details. State is `--font-size-small` in `--color-muted`, with ` on` and ` from` in
`--color-status`. Everything in ui.md holds, the remote and the 44 px targets included.

The rows stand out from the sheet, and this device's row from the others (the owner, 2026-12-28). On
the sheet's `--color-surface-raised`, every row's ground is `--color-surface`, and this device's is
`--color-background` with its name in `--font-weight-strong`, whether it is a button or plain. It stays
one list, with no heading, divider or gap around this device. Find Chromecast… and Find AirPlay… stand on `--color-surface` too. A pointer's hover shows on every
pressable row. On a television, a focused row shows the focus fill under its ring, and its State and ›
take `--color-text`, since `--color-muted` is 3.5:1 on the fill. The muted State is 6.8:1 on a row and
7.7:1 on this device's.

Details' cards follow the rows (the owner, 2026-12-28). A card has a 1px `--color-border` edge,
`--radius-control` corners and `--space-3` padding, with `--space-3` from its head to its buttons and
`--space-4` between cards. The device opened's card is on `--color-surface` and this device's on
`--color-background`, as their rows are. The device opened's name is `--font-size-h2`, this device's
below it `--font-size-body`, both `--font-weight-strong`. A button in a card keeps its own
`--color-surface-raised` ground, with a 1px `--color-control-edge` edge (3.3:1 on it). Its label is
strong and its lines are at normal weight, in `--color-muted` (6.0:1). A pointer's hover shows on each
button. On a television, a focused button shows the focus fill and its lines take `--color-text`.

One departure from ui.md rule 6: details' main actions are in the body, and only Back is in the foot,
since there can be four of them, each with a line of its own. Record it beside the part.
