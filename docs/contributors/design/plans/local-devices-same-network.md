> **ABOUTME:** Which of a person's devices count as on this device's network (D875 §6–§7, §18): the rule
> the core judges by, and the browser check for devices it cannot match. Read before changing that
> judgement or the browser check.

# Local devices: on the same network (D875)

- **Status:** IN-PROGRESS — 2026-12-28. Part of [`local-devices.md`](local-devices.md).
- **Depends on:** local-devices.md

## 1. The rule

Orpheum lists, casts to and takes over only devices on this device's network. **The list and the core
use one judgement**: what is not listed is refused, with `otherNetwork`.

- **For a film**: `onAskersNetwork`, unchanged. A device is near where it, *or the receiver it casts to*,
  is on my network (D874 §1), so a cast whose sender is asleep or has left the house stays listed.
- **For casting to a device**: `deviceNetworks.sharingWith`.
- **For a Chromecast picked in this browser's own picker**: neither. The picker has shown it is near.

## 2. Which devices are listed

| The other device | How it is known | Listed | Cast and take over |
| --- | --- | --- | --- |
| At home with the core, as this one is | Both are on `home` | At once | Allowed |
| At the same public address | IPv4 whole, IPv6 by its /64 | At once | Allowed |
| Linked by a third device of mine | Each shares a network with the third (D874 §2) | At once | Allowed |
| Open, but the addresses do not match | The browser check, by Look for more devices (§3) | At the end, once it answers | Allowed once it answers |
| Checked, with no answer | – | No | Refused |
| Asleep or elsewhere, its cast playing on this network | By its receiver (D874 §1) | At once | Take over only |
| Matched by neither, and not open | There is no page to check | No | Refused |
| On this network, no film open and no tab in front | Nothing to take over or cast to | No | Refused |
| A Chromecast or AirPlay device one of mine casts to | By the device casting to it | While that cast is on | Allowed; Cast to opens the client's picker, where it has one |
| Any other Chromecast or AirPlay device | The client's picker, or its own listing | In the picker, or as a row | Cast only |

The first three are `deviceNetworks.sharingWith`, with two corrections to the core first:

- **An old network lapses by time.** *(Corrected 2026-12-28: there is no ten-minute lapse today.)* A
  device's old network stays on record until its next request replaces it (`device_networks.go`), so a
  device that goes quiet stays matched indefinitely; only a bridging third device is held to ten
  minutes. Make the lapse a time for every network, so a device that leaves for mobile data and goes
  quiet drops out of the lists.
- **`home` sits beside a device's other networks.** *(The night's Q7.)* Today a device seen at home has
  every other network replaced by `home`, so a device at home over IPv6 and another reaching the core
  over IPv4 by its public address cannot match through a third. Keep the networks the device was seen
  on beside `home`; `home` replaces only those seen before it.

A device that leaves for mobile data can then stay matched only until its old network lapses. It is loose on purpose (D874 §3): every
device is the person's own, so a wrong match harms little. What people notice is a **missing**
device, from a VPN, iCloud Private Relay, or one device seen over IPv4 and the other over IPv6.

## 3. The browser check

**Status: a proposal, not proven on devices.** Try it on real ones early, then choose (§3.7).

Two pages try to open a WebRTC data channel to each other by local addresses alone. If it opens, they
are on one network.

### 3.1 When

**Only as the person presses Look for more devices** (the owner, 2026-12-28), since it may bring up a
permission prompt. It runs for each of the person's devices that has a live connection and that the core
cannot match with this one. The core decides which pairs; the pages do not guess. The button shows only
where there is such a device.

One tab answers for a device: the one last in front.

### 3.2 How

1. The core tells both pages, on their live connections, to try, with a one-time id for the pair.
2. Each makes an `RTCPeerConnection` with **no ICE servers**, so no STUN and no TURN, with a data
   channel and no media. It never asks for the microphone.
3. The offer, answer and candidates go through the core, by the live connection, between those two
   devices and for that id alone.
4. As the channel opens, each sends the id and tells the core it heard the other's. **The core counts
   the pair once both have said so.**
5. Both close the connection. It carries nothing else.

After **3 seconds** with no answer the sheet says so, but the pages keep trying for **30 seconds**, as a
permission prompt may be waiting. Pressing again starts afresh. Try at most four pairs at once. What the person sees is in
[`local-devices.md`](local-devices.md) §1.3.

### 3.3 Local addresses alone

**A wrong match is acceptable** (the owner, 2026-12-28): "Guessing wrong and taking from a device in
another building isn't the end of the world. All of the devices are owned by the logged in user". So
this filter is a nicety, for a list that makes sense, and not a safeguard. Build the simplest form that
works, and drop any part that costs more than it gives.

Without this the check can match distant devices: two devices with public IPv6 addresses, or on one
Tailscale network, can connect from different places.

**What protects what.** A page without the microphone usually gives a `.local` name in place of an
address. The filter cannot see what is behind it, a public or Tailscale address included. There the
protection is that such names are looked up by multicast, which does not leave the network. The filter
is for real addresses: a page allowed the microphone gives those (`idiosyncrasies.md`), as Watch
Together's voice does, and Chrome on Android may too. Trial both (§3.7).

**Drop every candidate that is not local, on the page that makes it:**

- Keep: names ending `.local`; `10/8`, `172.16/12`, `192.168/16`; `fe80::/10`; `fc00::/7` except the
  next line.
- Drop: every other address, among them public IPv6, `100.64/10` (carrier networks and Tailscale) and
  Tailscale's `fd7a:115c:a1e0::/48`.
- Drop server-reflexive and relayed candidates whatever their address. There should be none.

Filter the candidates inside the offer and answer, as well as those sent apart. Do not rely on the
connected pair's address in `getStats`: browsers can leave it out.

Two houses that both use `192.168.1.x` do not match by accident: another machine at that address
fails ICE's own password check.

A work VPN that hands out `10.x` addresses can still look local. That is accepted (D874 §3).

### 3.4 What the core keeps

A success links the two devices in `deviceNetworks`, so `sharingWith` counts it for the list, casting,
taking over and whether a cast can follow. It is used as a shared network is, so it links through a
third device too.

- Keep it as a **pair of devices**, apart from the networks each was seen on.
- Forget it as **either device is seen on a new network of a family it was matched on**, or comes home
  or leaves it. A first sight of the other family is no change, and a network that only
  drops out of its record is none either: a direct request replaces one address family and the other
  lapses by time (§2), so a device with both would lose its match for nothing.
- Forget it as either's live connection has been gone two minutes.
- Keep it in memory alone. After a restart it is tried again.

Only a signed-in person's own devices may be paired, and the core checks that for every message it
passes. A page never sees another person's candidates.

### 3.5 What it cannot do

- Wi-Fi that keeps its devices apart, as guest and hotel Wi-Fi often does: no answer, not listed.
- A device whose tab is asleep: no answer.
- A Chromecast or AirPlay device: never checked. The client's picker finds only nearby ones.

### 3.6 Permission prompts

A browser or system may ask the person before the check can work. As read on 2026-12-28:

- **macOS 26 and later** can show its "find devices on your local network" prompt for WebRTC's
  `.local` names. Whether that comes from making a candidate or from looking one up was not settled:
  <https://github.com/w3c/webrtc-pc/issues/3109>
- **Chrome** asks for local network access for other requests since version 142. Reports say WebRTC is
  exempt for now and is meant to be included later.
- **Firefox** has the same planned for WebRTC, not shipped:
  <https://bugzilla.mozilla.org/show_bug.cgi?id=1969916>

**The check is likely to be prompted for in time.** The Firefox proposal's cases include a connection
left with local candidates alone, which is what this makes on purpose. The prompt may also show on the
**other** device, where nobody pressed anything. That is why it waits for a press.

So: a refusal or an unanswered prompt is "no answer", never an error. Put each browser's behaviour in
`idiosyncrasies.md` as it is seen. If a prompt shows to someone who pressed nothing on either device, that
is a bug.

### 3.7 Try it on devices first, then choose

**It may miss the case it is mainly for.** A page without the microphone is normally given only the
address of the device's default route. With a VPN that takes all traffic, that is the VPN's, not the
Wi-Fi's. This is unproven either way.

The containers cannot show this: `idiosyncrasies.md` says `.local` names do not resolve there, so the
tests run with them turned off. Build a bare trial and run it on the owner's devices before the rest:

- Chrome, Firefox and Safari on a Mac; Chrome on Android; Safari on an iPhone or iPad; a television.
- On one Wi-Fi: with neither on a VPN, one on a VPN, and an iPhone with Private Relay on.
- One on Wi-Fi and one on mobile data, both with IPv6: should not match. Note it if they do.
- Each of these again with the microphone allowed.

Write down the candidates each browser gives.

**The choice is yours** (the owner, 2026-12-28: "We can have the orpheum agent check this and pick a
good solution"). The check in this section is a proposal: keep it, change it or use something better.
What to weigh:

- **The aim is devices in one building.** "The idea with casting and taking playbacks is that all of
  the devices are physically proximate." Reaching a distant device is never a goal. The problem is a
  device in the same room that looks distant, as one on a VPN does.
- **Prefer listing a device wrongly to leaving out one that is near.** A VPN can also make devices in
  different buildings look near. That is fine: "if someone does some VPN shenanigans that confuse
  things, it's on them." Build nothing to prevent it.
- Leaving a device on a VPN out of the list until the VPN is off is an acceptable answer, if nothing
  simple does better. Then keep the check only if it earns its place on Private Relay, and on IPv4
  against IPv6. If it does not, leave it and its button out.
- What holds whatever you choose: §1, the list and the core agreeing; nothing that prompts for a
  permission unless the person pressed something; and no other person's device ever paired.

Record what the trial showed and what you chose in the decision, and tell the owner.

If a browser never connects by local addresses, leave it out and tell the owner which.

**What the first round showed** (2026-12-28, staging, VQ620; addresses are not recorded). The owner
ran it on Chrome, Firefox and Safari on a Mac, Chrome on Android and Chrome on Linux. Not run: an
iPhone or iPad, a television, Private Relay (the owner has none).

- One Wi-Fi, microphone off and then on: every pair opened, 16 of 16, in 0.1 to 1.2 s. Chrome and
  Safari gave only `.local` candidates without the microphone, and those connected
  (`idiosyncrasies.md`). Safari's microphone was refused by the page's audio session.
- One Wi-Fi, the Mac on a VPN (Tailscale: its candidates included a 100.64/10 and a Tailscale
  address beside the Wi-Fi's): every pair opened, by the Wi-Fi's addresses.
- Android on mobile data against the rest on Wi-Fi: none opened, 8 of 8, each tried for 30 s. Android
  offered a private IPv4 on mobile data, so the addresses alone would have matched it wrongly.

So the check is reliable where it was tried: it never missed a near device and never matched a
distant one. Not yet shown: that it finds a device the core's own judgment (§2) misses. A VPN that
leaves the Wi-Fi's addresses in place, as this one did, likely left the Mac's public address the
same too, so §2 lists it anyway. The case that decides is a VPN that takes all traffic (an exit
node, or a commercial VPN) with the microphone off.

**The second round, and the choice** (2026-12-28). Firefox on the Mac with Mozilla VPN on connected
to every other device on the Wi-Fi, in 0.8 to 1.5 s, microphone off. But its own connection to the
core went direct over the home network (an IPv6 path, a peer-reflexive candidate), so the core
already saw it at home and §2 lists it: the VPN carried its web requests, not its WebRTC. The same
holds for any page that reaches the core over WebRTC: that connection is itself a check by local
addresses, and the core is on the network. A device the core would miss is then one whose
connection to the core leaves through the VPN while its local addresses still reach the room; no
such device appeared. Away from home (two devices in one room, the core elsewhere) the check could
find a device on a VPN or Private Relay, which the owner accepts leaving out (§3.7 above).

**Chosen: not built**, under D875 §18: neither the check nor its button. The trial page, its two
endpoints and its mailbox are removed. Revisit if a guest reports a near device missing from the
list while on Private Relay or a VPN.

The wire messages are new. *(Corrected 2026-12-28.)* Protocol 14 has not been released (production
speaks 12), so they fold into 14 with no new version, and the record is re-made (`make record-protocol`).
Beta allows breaking changes, APIs included, where they make the design better (the owner,
2026-12-28): change both ends, with no shim.
