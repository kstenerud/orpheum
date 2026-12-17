# Orpheum web client: playback, casting and Watch together

Design handoff for one coherent UI around the three ways to play a video in
the web client (`web/apps/web`):

1. **Here**: play on this device.
2. **Cast**: play on another device; this screen becomes its remote.
3. **Watch together**: play in step with people elsewhere, with voice.

The three combine (a host can cast *and* watch together), and a Watch together
session outlives any single video.

## Build it once: shared components

**Do not build parallel implementations of the same thing.** The boards show
one set of components seen from many places: host and guest, desktop and phone,
title page and player, video and music. Each component must be built once and
used everywhere it appears, with the differences passed in as data, such as the
session, the guest's permissions or the screen size. It must not be a second
copy that drifts. If two screens look alike in the boards, they are meant to
be the same code.

In particular:

- **One Play button and destination picker** for movie, episode and series
  pages, the player's "Play on" panel (board 25) and the guest's "where to
  watch" (board 8). It is the same device list in all of them.
- **One player overlay** for host, guest and solo. The guest overlay (board 37)
  is that overlay with permissions applied (controls greyed or removed). It is
  not a separate guest page; the current guest page in the web client should
  go away.
- **One now-playing bar** that adapts to the medium (video, music, casting,
  idle session). The phone mini bar and the cast remote (boards 33, 35, 36) are
  the same component at a different size, or opened up.
- **One session panel**: the desktop popover, the phone sheet and the player's
  Watch together panel are one component, with host or guest actions decided by
  role.
- **One person chip and one person row**, used in the bar, the overlay, panels
  and sheets. Colour, talking ring, dashed "not joined yet", the "(you)" and
  device rules and future portraits all live in that one place.
- **One sliding volume control** for the film and for each voice.
- **One session state source.** Who is here, who is talking, who did what,
  permissions and position come from one client-side store that every view
  reads, never from per-page copies.
- **Shared rules as shared code**: colour roles via tokens, permission checks
  as one function ("can this person do X?"), name display as one function.

If a board seems to need a one-off variant, extend the shared component and say
why in the code. Don't fork it.

## What's in the package

| Folder | Contents |
| --- | --- |
| `renders/` | One PNG per board, numbered. **The visual reference.** |
| `boards/` | The board source (`*.dc.html`) and `canvas.json` (board order, titles, layout). |

The boards are static mockups with inline styles. Read them for exact sizes,
colours, copy and ARIA labels. They load a design-tool runtime (`support.js`)
that isn't included, so open the PNGs to look and the HTML to measure. Picture
areas (`data-picture-slot`) stand in for posters, stills and video.

Colours and sizes use the repo's tokens (`web/apps/web/src/tokens.css`) except
where **Token changes** below says otherwise.

## Boards

| # | File | What it shows |
| --- | --- | --- |
| 1 | `Main` | Title page: one Play; picker = device + Watch together |
| 2 | `Casting` | Same title while it is casting |
| 3 | `Series` | Series page plays straight to the destination |
| 4 | `Together` | Title page during Watch Together |
| 5 | `NotStarted` | Title not started: plain Play |
| 6 | `SeriesNew` | Series with nothing watched: Play S1 E1 |
| 7 | `HostCastTogether` | Host casting and watching together at once |
| 8 | `Guest` | Guest from a link: where to watch, or Leave |
| 9 | `PhoneTitle` | Phone: title, picker as a bottom sheet |
| 10 | `PhoneNotStarted` | Phone: not started |
| 11 | `PhoneSeries` | Phone: series |
| 12 | `PhoneHost` | Phone: host casting + together |
| 13 | `PhoneGuest` | Phone: guest from a link |
| 14 | `FlowInvite` | Watch together: one step to invite (session starts on Make link) |
| 15 | `FlowLink` | Send the link (QR + copy/share) |
| 16 | `FlowWaiting` | Session on, guest not here yet |
| 17 | `FlowSession` | Session panel opened from the bar |
| 18 | `PhoneFlowInvite` | Phone: invite |
| 19 | `PhoneFlowLink` | Phone: send the link |
| 20 | `PhoneFlowWaiting` | Phone: guest not here yet |
| 21 | `PhoneFlowSession` | Phone: session sheet |
| 22 | `PlayOverlay` | Playback overlay in a session: film controls \| who and where |
| 23 | `PlayVolume` | Volume grows out of its button: film + each voice |
| 24 | `PlayTogether` | Watch together panel during playback |
| 25 | `PlayCast` | Play on: same device list as the title page |
| 26 | `PlayEnded` | Episode ends; the session carries on |
| 27 | `SessionIdle` | Between videos: the bar keeps the session in reach |
| 28 | `SessionBrowse` | Now-playing bar, video in a session |
| 29 | `PhonePlayOverlay` | Phone landscape: overlay in a session |
| 30 | `PhonePlayVolume` | Phone landscape: volume and voices as a side sheet |
| 31 | `CastBrowse` | Now-playing bar while casting |
| 32 | `MusicBrowse` | Now-playing bar for music: full transport in the middle |
| 33 | `PhoneMiniBar` | Phone: the bar as one card above the tabs |
| 34 | `Colors` | Colour roles: one job per colour |
| 35 | `CastRemote` | Cast remote: the bar opened up |
| 36 | `PhoneCastRemote` | Phone: cast remote |
| 37 | `GuestOverlay` | Guest's playback overlay: what the host allowed, Leave instead of End |
| 38 | `SessionEnded` | Guest: the host ended the session |
| 39 | `PhoneLinkExpired` | Phone: invite link used up or expired |
| 40 | `SameName` | Same name twice: "(you)" and the device tell them apart |
| 41 | `TVTitle` | TV: title page, narrow rail, focus on Play |
| 42 | `TVRail` | TV: the rail opens out when focus reaches it |
| 43 | `TVPlayer` | TV: the player bar with remote focus |
| 44 | `TVCastPicker` | TV: Play on, one heading |
| 45 | `TVCastReceiver` | TV receiving a cast: Stop casting here, focus on Full screen |
| 46 | `TVHostTogether` | TV hosting Watch together: QR invite |
| 47 | `HostFromHere` | Host from here: move hosting to this device |
| 48 | `PhoneGuestTVRemote` | Phone: a guest's remote for their own TV |

Desktop boards are 1280×800, phone boards 390×844, the phone landscape
boards (29, 30) are 844×390, and TV boards (41–47) are 960×540.

**Titles are invented.** Every film, series, episode and track name in the
boards (Far Meridian, Night Desk, The Casebook of Edwin Marsh…) is made up, and
so are the synopses. Real data comes from the library.

**The left rail** (desktop and TV) follows D722: Home, then as many favourite
libraries as fit, then Libraries, then Server, Manage and the account at the
bottom. The boards show Movies, Shows and Musicals as the favourites. Phone
tabs are unchanged (Home / Movies / Shows / Libraries / More).

## Core patterns

### One Play button, one picker

A title page has one split button. The left part does the action ("Play",
"Resume at 33:45", "Play for everyone", "Open remote"). The right part says and
picks where it goes ("on this device", "on Living room TV · with Ana"). The
picker lists this device, Orpheum devices, a **Chromecast or AirPlay…** row that
opens the browser's own device list, and Watch together. A series page uses the
same button, aimed at the next episode.

### Now-playing bar (desktop)

This bar is the same on every page whenever anything plays, or a session is on
with nothing playing.

- 76px tall, `#1c1c20`, with a 3px salmon progress line along the top. With
  nothing playing there's no line.
- **Left, what's playing**: picture, title and a blue sub-line saying where and
  with whom ("On Living room TV · with Ana · 33:45"). The whole zone is one
  button that opens the player, or the remote when casting.
- **Middle, transport** sized to the medium: back 10 / play-pause / forward 10
  for video, full transport for music, none in an idle session. This middle
  slot is the only thing that changes per medium: music is not a separate bar.
- **Right, where and with whom**: people chips, mic, cast button (blue when
  casting) and **Session ▴** (blue outline) which opens the session panel.
- When the page already has its own filled main button, the bar has none
  (board 2). Invite and Leave / End session live in the session panel, not the bar.

### Phone mini bar

A rounded `#26262c` card above the tab bar, with a 2px salmon progress line
along its bottom edge, a picture, the title, a blue sub-line and play-pause.
Tapping it opens the player or remote, and the session controls are in the
sheet it opens (board 33).

### Playback overlay

The controls fall into two groups (board 22). On the left are the film's
controls: transport, volume, subtitles, sound track and settings. On the right
are where and with whom: Watch together (with count badge), cast and full
screen. The mic shows only in a session. Panels grow out of the button that
opened it, and that button gets a cream ring while its panel is open.

The volume panel has the film's volume plus one slider per voice, and each
voice slider changes that voice for you only.

### Cast remote

The remote is the now-playing bar opened up (boards 35, 36): transport, the
TV's volume, subtitles, sound track, and Stop casting. The bar hides while the
remote is showing.

**There is no "Move to this device" or "Move to another device".** Moving
playback could only work for Orpheum devices, not Chromecast or AirPlay, and a
button that comes and goes by device type is confusing. Instead there's one path
for every cast target: **Stop casting** keeps your place, and the page's Play
button then reads "Resume at 33:45", with its picker choosing where. The
playback position is always tracked while casting, so this holds for
Chromecast and AirPlay too. (This keeps D388.)

### Watch together flow

1. **Invite**: one dialog asks who it's for (the name only labels their link).
   The session starts when **Make link** is pressed.
2. **Link**: a QR code plus Copy link / Share. The full link is folded away
   behind "Show the link". Each link works once, for one person, while the
   session lasts.
3. **Waiting**: the invited person shows as a **dashed** chip until they join,
   when it turns solid.
4. **Session panel**: people with their status and per-person voice sliders,
   Invite someone, your mic and film volume, and **End session for everyone**.

A session survives the end of a video (board 26: "Not now" keeps everyone
there) and browsing (boards 27, 28).

### Guests

A guest chooses only **where** they watch (this device or their own cast
device), never what plays. Their overlay (board 37) drops what the host didn't
allow: buttons the guest can't use are greyed and labelled "(Ben only)", and the
seek knob is removed. Leave session replaces End session.

**Permissions** are set per invite under "What they can do" (boards 14, 18).
Permissions start at none: the first time, a guest can only watch (and talk).
After that each new invite starts with whatever the host allowed last time.
"Last time" is stored on the server, once per host account, so it follows the
host across devices. This replaces D271 §4 and D471.

**Action notices.** When someone else plays, pauses, moves or changes
episode, a short notice in the top bar says who and what, for example "Ben went
back 10 s · 33:45" (board 37). It shows for about 4 s, uses `role="status"`,
and is never shown for your own actions. Without it the picture jumps for no
visible reason.

**Names.** A link guest is shown with the name the host typed on the invite.
If two people in a session still share a name (for example one account on two
browsers), yours reads "name (you)" and the other adds its device, such as
"admin · Firefox" (board 40). Their colours differ as usual.

**What a guest doesn't see:** codec and stream details (those live under the
player's settings ⚙ for anyone who wants them), the host's devices, or a raw
event log.

When the host ends the session the guest sees board 38, and an old or used-up
link gives board 39.

**A guest watching on their own TV** (board 48) joins on their phone and casts
with "Play on…", as any guest can (D722 §6). The phone stays their remote and
keeps the mic: the TV only shows the picture. Play, pause and seeking stay the
host's.

### Host from here (board 47)

The host can move hosting to another device they are signed in on, for example
from Firefox on the Mac to the TV. Opening Orpheum on the new device shows
"Hosting on Firefox on Mac · Host from here". Choosing it:

- keeps every guest connected; they see one notice, "Ben moved to TV · 33:45";
- turns the old device into a normal one, which shows "Now hosting on TV".

Only the host's own account can do this.

### TV (boards 41–46)

The TV is the same web client with a TV layout, built from the same shared
components. It is not a separate build. It was measured on a Fire TV stick
(Silk browser) on a 32-inch TV:

- **Size**: 960×540 CSS px at DPR 2. The browser toolbar takes the top 60 px,
  so 960×480 is visible. Keep about 48 px clear at each side and 27 px at top
  and bottom.
- **Text**: body at least 14 px; nothing below 10 px.
- **Focus** (arrow keys and OK): a white ring plus a lighter fill. A salmon
  button keeps its fill and gains the ring. Exactly one thing is focused.
- **Rail**: narrow, icons only (board 41). When focus moves onto it, it opens
  out over the page with names (board 42) and closes again when focus leaves.
  Focus lands on the current page.
- **Player** (board 43): the desktop bar with remote focus. Left and right move
  along the row; up reaches the timeline, where left and right seek by 10 s.
- **Play on** (board 44): the same device list under one heading. The
  Chromecast or AirPlay row shows only where the browser offers one.
- **Receiving a cast** (board 45): the normal player plus a "From Chrome on
  Mac" pill and **Stop casting here**. Focus starts on Full screen. Stopping
  keeps the place for the sending device.
- **Hosting Watch together** (board 46): the desktop session panel, with a QR
  code in place of the link, since nobody types a link on a TV.

## Colour roles (board 34)

| Colour | Job | Never |
| --- | --- | --- |
| Salmon `#ffa891` | The next thing to do and where you are: the one filled main button per screen, progress, the current choice ✓, links | State, people, danger, "panel is open" |
| Blue `#7cc8ff` | Live and reaching beyond this screen: Watch together, casting, who's talking, Session ▴, "Playing for everyone" | The main action; anything that stays on this device |
| Red `#ff5a5f` | Ends something for other people: End session, Remove from session. Text or outline only | Filled buttons; anything quietly undoable (Stop casting and Leave are grey) |
| People (eight, see below) | Who someone is: chips, talking ring, their voice slider. Given out in join order and kept for the session | Buttons, outlines, text |
| Grey and cream | Everything else, including secondary buttons, panel edges and the open-panel ring (`#f3eee4`) | — |

**Person colours, in join order:**

| # | Colour | Hex |
| --- | --- | --- |
| 1 | yellow | `#f6c445` |
| 2 | green | `#8be28b` |
| 3 | magenta | `#f08ad8` |
| 4 | violet | `#c79bff` |
| 5 | teal | `#5fd4cf` |
| 6 | orange | `#ffb26b` |
| 7 | lime | `#c5e46a` |
| 8 | rose | `#ff8fa3` |

Colours 5–8 sit closer to the theme colours (teal to blue, orange and rose to
salmon), which is fine: people colours only ever fill a lettered circle, a
talking ring or a voice slider, so they can't be read as a button or state.
From the ninth person the colours repeat, and the letter or portrait tells
people apart.

**Shape rule**: only people are drawn as a filled circle with a letter. Blue
never fills anything bigger than a count badge, so a person chip can't be
mistaken for live state.

**Portrait rule (future avatars)**: someone with an avatar shows their portrait
in place of the letter, with their colour kept as a thin ring around it. Guests
and people without an avatar keep the letter.

Colour never carries meaning by itself: blue things also have an icon or a word,
and red things say what they end.

## Token changes against `tokens.css`

- `color-irreversible-text`: `#ff4d4d` → `#ff5a5f`.
- `color-status`: widen the usage note from "on, in the status tray" to "live
  and reaching beyond this screen", as above.
- Person colours in join order: `person-3` → `#f08ad8` (magenta),
  `person-4` → `#c79bff` (violet). Keep `person-5` `#5fd4cf` and `person-6`
  `#ffb26b`, and add `person-7` `#c5e46a` and `person-8` `#ff8fa3`.

## Decisions

| # | Decision |
| --- | --- |
| 1 | No Move buttons when casting. Stop casting keeps your place, then Resume (keeps D388). |
| 2 | Guest permissions start at none (watch and talk). Replaces D271 §4 and D471. |
| 3 | "Same as last time" is stored on the server, once per host account. |
| 4 | One now-playing bar for every medium; only its middle slot changes. No separate music bar. |
| 5 | TV is a layout of the shared components (boards 41–46), not a separate build. |
| 6 | The rail follows D722; phone tabs unchanged. |
| 7 | Titles and synopses in the boards are invented. |
| T1 | Host from here: guests stay, see one notice; the old device becomes normal; host account only (board 47). |
| T2 | A guest watches on a TV by casting from their phone; the phone keeps the mic (board 48). |

Record these as D736 (see `ANSWERS.md`).

## Notes for the implementer

- **"Keep watching on your own"** (board 38) only makes sense for guests with an
  account on the server. Link-only guests get just Close.
- **Talk** needs headphones to avoid echo. The boards only hint at this ("Use
  headphones…" in the session panel), and real echo cancellation is out of scope.
