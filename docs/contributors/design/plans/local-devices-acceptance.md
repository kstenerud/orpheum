> **ABOUTME:** What must be true when Local devices (D875) is done, by test and by device walk. Read
> before calling any part of it done.

# Local devices: done when (D875)

- **Status:** IN-PROGRESS — 2026-12-28. Part of [`local-devices.md`](local-devices.md).
- **Depends on:** local-devices.md

## Tests

**The list**

- [x] This device is first and shows its film, though the core's list leaves it out.
- [x] A cast shows two rows, "on" and "from", with one film.
- [x] Rows keep their place as devices start, stop, come and go while the sheet is open.
- [ ] A paused film says Paused, with no end time.
- [x] Two devices of one name are told apart, by the same number on every device.
- [ ] Each client shows the search buttons it should: Chrome one, Safari one with a film on, Firefox
      none.
- [x] ~~Look for more devices shows only while an open device of mine is unmatched.~~ Not built (D875 §18).
- [ ] A change of network on any device brings every open list up to date.

**The buttons**

- [x] Every row of [`local-devices.md`](local-devices.md) §3 offers those buttons and no others.
- [ ] Move here from a device that casts ends that cast and plays on this screen, though the cast
      could have followed.
- [ ] Move here while casting ends my cast.
- [ ] **While this device casts**, the list still offers Take over cast for another's Orpheum or Chromecast
      cast, read from the core, not from made-up data.
- [ ] Take over cast leaves the receiver playing: no break in picture or sound, its position never
      back.
- [ ] A refused take over changes nothing: my cast plays on.
- [ ] Cast to a device that itself casts ends its cast and stays there, for an Orpheum and a Chromecast
      receiver.
- [x] While this device is on AirPlay, every device offers AirPlay controls alone.
- [ ] Stop casting brings a playing film back playing, a paused one paused.
- [ ] A device taking a cast: each line of [`local-devices.md`](local-devices.md) §3.2.
- [ ] A device taking a cast that moves a third device's film here: the cast coming in ends, and its
      sender is told so, not that the film was cast onward.
- [ ] A take over while casting never shows my old film on the receiver taken over, nor puts it into the
      session taken over.
- [ ] Move to plays on my receiver, and the other device's receiver stops.
- [ ] Cast to while casting stops the first receiver and starts the second with the same film and
      position, pressed from the home page too.
- [ ] A paused film stays paused through each.

**Asking**

- [x] Each row of [`local-devices.md`](local-devices.md) §5 asks, and goes ahead, where it says.
- [ ] A question names every film that stops, and where.
- [ ] A question closes when what it names changes.
- [ ] The core refuses a request whose film or receiver has changed.

**Hosting**

- [ ] A host taking over a film, by each of the three buttons, keeps every guest, who see that film.
- [ ] The guests are not told the host left, and no session is left behind.
- [ ] Take back returns the film to the other device, and the guests stay in the host's session.
- [ ] Take back goes, and is refused by the core, once the host has put on another film or ended the
      session.

**The network**

- [ ] A cast to a device on another network is refused by the core and not listed.
- [ ] A device that goes quiet stops matching once its old network lapses ([`local-devices-same-network.md`](local-devices-same-network.md) §2).
- [ ] A device seen at home keeps its other networks beside `home`, so it matches, through a third, a
      device that reaches the core by its public address.
- [ ] A Chromecast just picked in Chrome's picker is never refused for its network.
- [ ] A cast whose sender is asleep or away is listed while its receiver is on my network.
- [ ] No check runs but by a press, nor for a pair the core matches.
- [ ] The page offers no server-reflexive or relayed candidate, and drops what §3.3's filter names, in
      the form you keep it.
- [ ] One page's word alone does not match a pair.
- [ ] Another person's device is never paired, nor sent a message.
- [ ] A match is forgotten as either device is seen on a new network, and not as one address family
      lapses.
- [ ] No answer in 3 seconds says No other device answered. An answer at 20 seconds still lists the
      device, and the line goes.
- [ ] No client is sent a message its protocol version does not have.

Containers cannot look up `.local` names, so tests there prove the messages and the filter, not that two
devices find each other. That is the walk's.

**The interface standard**: `ui.md`'s checklist, with a remote through list, details and question, and
Back from each.

## Device walks

Each is a VQ item.

- [x] The trial in [`local-devices-same-network.md`](local-devices-same-network.md) §3.7, first, and the choice it led to recorded. The checks here on
      Look for more devices and on matching hold if the browser check is what you chose. *Done
      2026-12-28 (VQ620): not built, so they do not apply.*
- [ ] A phone takes over a computer's Chromecast cast: no break in the picture or the sound.
- [ ] A phone moves that film to its own screen: the television stops.
- [ ] While casting from the phone, a film on the computer is moved to the phone's television.
- [ ] Two computers and a phone, each with a film, on the house's Wi-Fi: each list shows the other two,
      with the same names and films.
- [ ] The phone, playing on its own screen, leaves the house's Wi-Fi: it goes from the others' lists, and
      theirs from its own.
- [ ] The phone, casting to a television at home, leaves: its cast stays listed and can be taken over.
- [ ] Cast to an iPad that is on AirPlay: AirPlay ends ([`local-devices.md`](local-devices.md) §7.4).
- [ ] A film paused on an iPad through AirPlay is moved to a computer, and waits there paused.
- [ ] A host with a guest on another network takes over a film: the guest sees it. Then Take back.
- [ ] Which browsers show a permission prompt, and when. Tell the owner.
