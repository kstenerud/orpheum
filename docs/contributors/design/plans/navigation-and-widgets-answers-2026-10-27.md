# The owner's answers on navigation and widgets (2026-10-27)

Where it stands: [status.md](../../status.md), row `navigation-and-widgets`.

The owner's answers to the questions of two reports,
[navigation-back-up-2026-10-27.md](../research/navigation-back-up-2026-10-27.md) and
[ui-widgets-audit-2026-10-27.md](../research/ui-widgets-audit-2026-10-27.md), kept here until the
decisions they feed are written (the Up decision's revision; the widget set's).

## Widgets

1. **Icon buttons' sizes:** the owner read it as a question of the icons' format: "The icons should be
   SVGs so that they can be sized without quality loss." They are (the `Icon` component). The question
   was of the button around an icon (its touch target, 2.75rem; the status tray's narrower 2.25rem); put
   plainly, the owner answered: "Let's try sizing them the same as the others and see how that feels."
   One size, 2.75rem, the tray's too, to be looked at on devices.
2. **Every top-bar pop-up is modal**: "This makes it easier to get out of a menu by clicking anywhere,
   without accidentally activating something else." And: "maybe watch together and cast should be their
   own screens rather than a popup. Research the implications. The warning sign should also take you to
   its own page."
3. (Answered in 2.) The warning sign leads to a page of its own.
4. **"Approve removals"** ("Remove what the last scan did not find", D208) was explained to the owner;
   the lead recommends it ask first, since one press removes many files (nothing deleted under D363).
5. **Play is a button like every other**, "a special color since it's the most important button on the
   page".

## Navigation

- Silk's fake history after a reload exists already (so Back does not ask to quit); it works on the
  owner's Fire TV.
1. **One series page with a season picker: yes**, "ideally when coming back it preselects the season of
   the episode you're coming back from."
2. **Choosing a season replaces the history entry.**
3. **Leaving Watch Together's page by Back keeps the session, if signed in**, the tray leading back. "If
   you're just a transient participant, there's nowhere for you to go. I wonder if it's a good idea to
   allow a transient guest who's followed a link or QR code to come back in via that same code? Only the
   browser that redeemed it would be able to." (To research.) Then: "Remember the threat model here. The
   stakes aren't very high": the design keeps rejoin simple, its protections proportionate.
4. **Up is named by the parent's name.** And: "don't some competitors show where you are in the
   drill-down, for example Series / [a series] / s1e1 blah blah." The lead proposed both, and the owner
   agreed: on computers and phones a trail (`Series › Show › S1E1 Pilot`, each part a link, the one
   before last the Up); on a TV only "‹ Show", one stop for focus.

The owner agreed every other answer and recommendation above (2026-10-27).

## Screens, casting and Watch Together (answers to screens-and-guest-rejoin-2026-10-27.md §5)

1. **Leaving the film no longer stops it for the group:** correct; Stop, or the host playing another
   film, ends it.
2. **No mini player and no picture-in-picture**, "without a very compelling reason".
3. **What Watch Together and Cast lead to, by what is on** (the owner's table):

   | Watch Together | Casting | Watch Together leads to | Casting leads to |
   | --- | --- | --- | --- |
   | off | off | the session setup page | the casting setup page: the devices one can cast to |
   | on | off | the session's page | the casting setup page; once a cast is set up, the session's page (as on/on) |
   | off | on | the session setup page | the casting page: playback controls and a way to end the session |
   | on | on | the session's page, with an extra button to stop casting | the same: the session's page |

4. **The Watch Together icon shows for anyone in a session, host or guest, unless a transient guest**;
   a signed-in guest browses freely and returns by the icon. **No Watch Together or Cast items in the
   top bar:** the two icons are always shown, white when off, blue while their function is on (perhaps
   pulsing), and they are the entry points.
5. **The uncertain-match page explains nothing of why**: "The user won't care. All they want is options
   for making it certain": "Yes, this is right", or a choice of the candidates that would be right.
6. **The guest's words: agreed** (the owner, shown the full picture). New or changed:
   - A used link opened in another browser: "This link has already been used, maybe in another app's
     browser. Open it there, or ask ‹host› for a new one." (The server says "used" apart from the other
     refusals; never by whom.)
   - Under Leave: "To come back, open your link again in this browser."
   - Leave asks first: "Leave the session? You'll need a new link from ‹host› to come back." [Leave], the
     irreversible red, [Stay].
   - After leaving: "You left the session. To join again, ask ‹host› for a new link."
   Every other word the guest sees stays as it is (web/apps/web/src/locales/en-together.ts).
7. **A guest away from the session's page** (D372 §9–§10, the owner, 2026-10-28): a signed-in guest stays
   a member while elsewhere, even playing another film only they see, shown away in the roster, and
   catches up to the shared film on coming back; a guest by link alone may leave the page and come back
   while the session lasts and they are not removed. Builds on item 4; D372 §1–§8 are this batch's.
   Evidence (the owner, 2026-10-29): a signed-in guest's page has no banner, so the guest cannot reach
   Your account even to turn Show debug tools on; a second tab was the way round. Again for VQ103 (2026-10-29): the guest's page has no tray, so a signed-in guest cannot cast from it (D371 §4) but from a second tab. Its device check, with it (the owner, 2026-10-29): a guest by link alone, not signed in, closes the
   tab and opens the same link again in that browser, and is back as the same member; from another
   browser the spent link is refused.

## Seen on staging (the owner, 2026-10-28)

- Fixed in the batch: the banner covers half the trail; from the Play page no one press reaches the info
  page ("the last part of the trail should also be selectable to get back to the info page"); the choice
  boxes look like plain buttons.
- Then, revising D367 §2: "it always leaves a trail that goes back to the info page before going any
  further back ... because you go through an info page to get to the playback page in all cases,
  including episodes. ... The only exception is direct-play links, such as continue watching. These
  leave a different 'back' trail that goes directly back to the continue watching page." A Play page's
  parent is what plays' own page on every device; Back stays the history. Built in the batch.
- **Next batch:** "I'm not sure I like having the season selection done as a choice box. Jellyfin actually
  shows posters for the seasons in the season page" (revises D367 §9's picker). And "these
  unlikely-to-be-used UI items should be under a vertical '…' selector so that they don't clutter the UI"
  (Identified incorrectly, Rescan this, ordering, …); "when selecting an item from a choice box (which is
  modal), if that selection also opens another modal, the new modal should not stack on top of the other
  modal; they should swap in/out, such that a single click outside of any modal view dismisses and returns
  the user to normal functionality" (stacking today, if found, is a bug for this batch).
- **Research now:** the playback UI across competitors and experts, desktop, touch and d-pad; "the volume
  widget should be vertically oriented" (playback-ui-2026-10-28.md).

## The player's controls (answers to playback-ui-2026-10-28.md, the owner, 2026-10-28)

1. **On a computer, the volume is a vertical pop-up** from the sound button.
2. **No volume slider on touch devices** (as Jellyfin); the device's own buttons.
3. **On a computer, Up and Down change the volume**, as the others do; Tab enters the bar.
4. **On a TV with the bar hidden, OK pauses**, as the others do.
5. **One 10 s step** everywhere.
6. **The two panels** (asked what they are; the lead: "Audio & subtitles" — the audio track, the subtitle
   track and language — and "Settings" — dialogue boost, levelling, the sound and subtitle offsets — opened
   from the player's own bar, so a remote reaches them in full screen): **yes, move them** (the owner).
7. **Thumbnails while seeking: eventually**, on the wanted-features list; earlier "if it can be pulled out
   as part of the revamped single video file scan".
8. **Holding Left or Right speeds up by growing steps** (Kodi's), not by rates.
- **Next batch (the owner, 2026-10-29, VQ116's run):** a cast's remote on the sender has no sound
  controls: dialogue boost, levelling and the sound track can be changed only on the receiver itself,
  which a Fire TV's remote reaches with difficulty. The sender's remote gets them, sent to the receiver
  as commands. (Related: the item below on what the controller side should show.) While the receiver
  is controlled its own controls are hidden too, so today the sound changes only after taking control
  back (the owner, VQ116's run).
- **Next batch:** "when playing back via remote control: The controller side should get information
  about playback, such as the transcoding and bandwidth choices" (the receiver's decision, quality and
  link, shown on the controlling device).
- **Next batch (a bug, found 2026-10-28):** a series with no name or year on staging (series 2405,
  a sitcom whose folder read `Show.Complete.Series.Plus.Christmas.Specials.DVDRip.H264(...)`),
  is taken for a specials folder (`identify.isBonusFolder` matches "Christmas Specials" anywhere in the
  name), so `seriesFromFolders` passes over it and names the series "", and TMDB finds no match for an
  empty name. Fix: a bonus folder is one whose whole name is specials or extras, and a series' name
  never comes out empty while a folder above it has one. The owner adds (2026-10-28): "If a folder
  contains a bunch of subfolders that look like seasons, it must be the parent folder of a series, so
  it shouldn't be subject to the specials naming rule; only its children." The parser reads one path
  at a time, so the path's own evidence is used: a folder holding a season folder ("…/Series 1/…") is
  the series' folder, never its specials; where a scan has the siblings, several season folders under
  one folder say so the more surely. **Built (11-01 batch):** `seriesFromFolders` takes a folder above a
  season folder (or a season pack) for the series' own, and falls back to the outermost specials
  folder's name rather than ""; series 2405 is named at its next scan.
- **Next batch (the owner, 2026-10-28, "yes, file it"):** the banner's Libraries icon opens a menu
  listing the person's libraries, rather than going to the Libraries page with one chosen: "make the
  libraries icon a menu that lists the libraries under it". Built on the shared chooser/menu widget of
  this batch. As agreed: (1) with one library, the icon goes straight to its page, no one-item menu;
  (2) "All libraries" stays as the menu's last item; (3) the library chooser at the top of a library's
  page goes (its view and sort choosers stay), changing library being the icon's, the trail leading
  back to the library's list; (4) on a TV it closes as any chooser does (Back, Left/Right) and scrolls
  within its height cap. A household with many libraries (15 or more) may later want a grid page instead.
  **Built 2026-10-30**: `web/apps/web/src/app-shell.tsx`'s `LibrariesMenu` over `drop-down.tsx`
  (`libraries-reached.ts` the one read of the person's libraries, shared with the library's page), the
  library's page's chooser removed and its heading the library shown (`library-browse.tsx`); tests
  `libraries-menu.test.tsx`, `library-browse.test.tsx`, `input-pages.browser.test.tsx`; on a TV, VQ181.
- **Next batch (the owner, 2026-10-28):** "When I send out an invite link for someone to create an
  account on my core, it only shows the invite link once ... it would be nice to be able to see the
  currently issued link." Chosen: "Keep invite links like Watch Together links" (D267 §5): the core
  keeps each unused invitation link (today only its SHA-256, `invitation_link`), and the people page
  shows it again with a Copy button until it is used or withdrawn. A copy of the database can then use
  an unused link; withdrawing or using it ends that. Unused links expire after 7 days (the owner,
  2026-10-28: "unused invitation links expire after 7 days"). **Built 2026-10-31**: each link's
  secret was already kept sealed in its grant (`grant.link_sealed`, secrets.Store's `SealBound`, for
  the person's own link, discovery-core.md K7), so no migration: `ListLiveInvitationLinks` opens each
  waiting invitation's live links for `GET /invitations` (`InvitationBody.links`), the people page
  shows each with Copy (`share.tsx`, so a just-issued link and a Watch Together link have Copy too),
  and withdrawing, or using one link, forgets the others' sealed secrets in the same write
  (`RevokeInvitationLinks`). The used link stays sealed as its person's own link (K7), never shown on
  the invitation. The 7 days were already `registrationInvitationLifeDays`' default. Tests
  `TestInvitation_ItsLiveLinkIsShownAgainUntilUsed`,
  `TestInvitation_AWithdrawnOrEndedLinkIsNoLongerShown`,
  `TestInvitations_TheListShowsEachLiveLinkAgainUntilOneIsUsed`, `people-invitations.test.tsx`; VQ201.
- **Later (the owner, 2026-10-28, "Some other issues to deal with later"):**
  - "When I first connect with a fire tv, I get a message 'Your browser is asking to reach devices on
    your network', but the browser doesn't surface anything asking for permissions." The local-network
    note (local-network-note.ts, D354) shows on Silk, which asks nothing: the note should show only
    where the browser will ask (or say what to do on a browser that asks nothing).
  - "Adding a device should be a role privilege." (To settle when taken up: which act it means, signing
    a new device in by a code or a link, and the default for each role.)
  - Translated titles: "We need a way to solve the problem of translated titles. For example [a film]
    and [another]." A file named by an English translation of a
    foreign film's title finds no match by its original title: search TMDB's alternative and translated
    titles too, or the English title.
  - "[A film] is an interesting problem because the scan's extracted title puts a space
    between the D and C." A dotted name's initials ("Name.D.C.") come out spaced; a run of single
    letters should join back ("D C" → "DC", as "S.H.I.E.L.D." would).
  - "For the name scanner, we should as a last resort allow them to manually enter in an ID, for example
    tt0000001. The system brings up the quick data for verification and the user confirms." Entering an
    id or a TMDB/IMDb address exists since 2026-10-21 (candidate-chooser.tsx's PastedLink,
    `POST /items/{id}/match-by-link`), but it matches at once. Add the check: the id looked up first,
    its card shown (poster, name, year, kind, a line of overview, as a candidate is), and the match
    made only on the person's confirm.

## Reaching production from outside (the owner, 2026-10-28)

- **Next batch (the owner: "It's fine for now"):** a phone in Australia, on mobile data, opening an
  invitation to the production NAS was told it could not reach the network; on Wi-Fi it got in. Production has no
  IPv4 way in from outside: its config has no tunnel (`domain = ""`), so no relay either (D314 §4), and
  the home is DS-Lite, so a network without IPv6 cannot reach it. Two items: (1) put the production NAS on the edge
  VPS's tunnel (orpheum-ops edge runbook; peer 10.77.0.2 was kept for it; the VPS step is the owner's,
  over his laptop's WireGuard), after this batch's the production NAS deploy; (2) a page that cannot reach its core
  reports why to the discovery (its network, whether it has IPv6, the ways tried) so the failure is seen
  on prod-api, and tells the person in words ("this network has no IPv6, and the server has no IPv4 way
  in yet"). Nothing reached the production NAS's log from the failed attempt; the core cannot log what never arrives.

## A black blip at the start of a film on the Fire TV (the owner, 2026-10-28)

- **Next batch (the owner: "something I can live with, but I'd rather it not be there"):** a film
  and another film showed 2–3 black frames near their start on the Fire TV (Silk). Both
  switched to their top quality at the moment playback began (12205 kb/s at +0.02 s; 15635 kb/s at
  0 s), from a low first rung the server chose at 70% of the remembered link (startsOnLadderKbps 2489
  and 2000, rememberedLinkKbps 11923 and 9281: the first film's ladder has nothing between 2.5 and 12.2 Mb/s).
  Films whose switch came before playback began (file 5908 −0.75 s, file 5670 −1 s) showed none: a new
  init segment resets Silk's decoder. Fix: the player, which now receives `rememberedLinkKbps`,
  chooses its first rung itself before loading anything (D257's start choice moved or matched on the
  page), so the first chunk is of the rung it plays and no switch lands at the start.

## Reaching the core at home, and WebRTC's cost (the owner, 2026-10-28: "go with your recommendations on all four")

From research/network-stack-audit-2026-10-28.md and research/webrtc-throughput-review-2026-10-28.md
(the old Fire TV: 15–30 Mb/s over data channels, 190–224 Mb/s over HTTPS at the LAN name):
1. **Next batch, a decision first:** at home, the whole tab moves to the core's LAN origin, the sign-in
   carried over (D308's hand-off, a variant taking the signed-in session), asked before the first move
   (a router blocking public names for LAN addresses shows the browser's error), WebRTC kept as the
   fallback when the LAN name does not answer. The owner is "not against" it; write the D-proposal.
2. **This batch:** the efficiency audit's cheap fixes (research/web-client-efficiency-audit-2026-10-28.md
   findings 1, 2, 3, 4-defer-up-next, 5, 7).
3. **Next batch:** WebRTC tuning for Chromium browsers, tested on the Mac in Chrome (target: Firefox's
   figure on the same Mac) and the Fire TV: pacing in the core with larger per-channel queue limits, the
   window-growth step for direct paths, and a log line of each connection's SCTP figures at its end.
4. **Next batch too** (the owner, 2026-10-28, "yes", revising "only if the LAN origin is not enough"):
   asking for an unused video stream so Chrome enlarges the data channel's receive buffer (2.5–3× on a
   desktop in the review).
5. **Next batch, to look at:** in Safari the relay's leg ran at 80 Mb/s against 108 for the page's own
   requests, its first byte after about a second: whether Safari needs the relay at all on the LAN name.

The devices' own Throughput runs (staging, 2026-10-28, 32 MiB, Mb/s, app requests / film pieces):
Mac Safari over HTTPS at the LAN name 108 / 80; Mac Firefox over WebRTC 106 / 102; Mac Chrome over
WebRTC 23 / 18; old Fire TV (Silk) over WebRTC 36 / 29, over HTTPS at the LAN name 190 / 204. Only the
Chromium browsers are slow over WebRTC, on a fast Mac as on the stick: Chrome's data channel (its fixed
64 KiB receive socket buffer with pion's unpaced bursts), not the device's processor, which the review
had leaned on.

## Example text in text boxes (the owner, 2026-10-28)

- **Fixed in the batch (the owner: "fold it into this batch"):** "The example text in text boxes is too bright. At first I mistook it for a pre-filled
  field and tried to delete its contents." Placeholders are drawn in `--color-muted` (#a3a3ad on the
  field's #1c1c20, web/apps/web/src/base.css `input::placeholder`), the same grey as secondary text.
  Give them their own token, clearly dimmer than any real value (and perhaps italic), checked on the
  TV at a distance as well as on a computer.

## A first film after an update freezing on the Fire TV (the owner, 2026-10-28)

- **Next batch, to investigate:** file 5671, the first film cast to the Fire TV 22 s after its
  page reloaded onto a new staging build (18:23:39), froze twice for seconds while its sound played on:
  135 frames shown in a 10 s report where 240 were due, then 25 of 186 dropped; its first data took
  7.4 s (pieces not yet made). Its picture is ordinary (H.264 High, level 4.0, 4 reference frames,
  1.8 Mb/s, 1920×1036). Played again later, and after plain reloads, it dropped 2% or less; earlier
  first films after a deploy (13:22, 15:33) were also the worst of their runs. So a cold start after an
  update — new code to compile, a new service worker installing, the server's pieces cold — not the
  film. Find what the page and service worker do in the minute after an update and defer it while a
  film starts; a start after a plain reload shows small hiccups at most (3% of frames dropped in its
  first 8 s, file 5670, 18:39).
- **Looked into (2026-10-29), nothing removed yet.** The run of 08:13 to 08:36 (file 5671, device 60, the
  discovery's page on WebRTC, the first film after the 02:43 deploy) dropped frames in 11 of its 138
  reports, 3 to 7 of about 240 each, eight of them between 08:19:29 and 08:21:18 and none in the 15
  minutes after; the drops follow neither the loading (08:13:58 to 08:14:48 loaded 5 to 7 MB per 10 s,
  about 5 Mb/s, with no drop; the rest about 2 MB per 10 s, the film's own rate) nor any other
  request in the core's log. What the page does while a film plays on the TV, from the code, after
  the audit's fixes: the frame timing samples 48 frames at each `playing` only; the bar reads no
  `timeupdate` while hidden; nothing else renders on a tick (the quality poll's `setState` gets the
  same hls.js level object and bails; Up next's `useEnding` runs only for an episode); the timers
  left are the controller's 500 ms look, the standstill and link meters' 1 s, the report's 10 s and
  `GET /me`'s 60 s (code-debt.md), each a few reads; the console logs nothing per chunk; no endless
  animation runs on the Play page; and the service worker caches nothing ahead (its `install` only
  skips waiting): under a loader it fetches each client file through the page's WebRTC and hashes it
  at its first use, so after a deploy the film page's and the Play page's scripts (hls.js's 577 KiB
  among them) come over the link and are compiled afresh at the first film's page and Play, which
  can explain a first film's first seconds, not its twentieth minute. What does run for the whole
  film and is not cheap: **its sound through Web Audio** (`isThroughWebAudio=true`, levelling on, as
  dialogue boost was off), a second audio path on the stick for the film's length (audit, "Not
  covered"); **hls.js's demuxing on the main thread** (audit finding 6); and the WebRTC relay, each
  chunk's bytes crossing the main thread twice. Next: on the Fire TV, the same film from the same
  point with levelling off and on, compared by `a player dropped frames`; then finding 6's worker,
  measured the same way. Warming the Play page's scripts while the person browses (an idle
  `import()` under a loader) would move a deploy's fetch and compile out of the first start, if the
  first seconds are what the owner sees.
- **Done (2026-10-31), the code-side candidates.** (a) **Warmed:** under the discovery's loader, the
  home page and a cast's ready page import the Play page's code (hls.js with it) once per page load,
  5 s after they show and then at the browser's idle (`web/apps/web/src/warm-play.ts`), so a deploy's
  fetch over the link and its compile come while the person browses, not as the first film starts.
  Not measured here: the browser-mode timing tooling runs no loader nor a deploy, so the effect is
  the owner's device's to show (VQ226). (b) **Web Audio not bypassable in the client alone:** a sound
  goes through Web Audio only while a gain or a later sound is wanted (`gain.ts`), and an element once
  handed to Web Audio stays so for its life (`createMediaElementSource` cannot be undone). File 5680's
  cast (2026-10-29, 22:34:55) shows why it was on with the boost off: it started on the film's own
  picture and its own sound (`ladderSound=sound0-own`, no gain carried), which levelling raises
  through Web Audio; the step to the common quality at 22:35:13 moved it to the levelled sound
  (`sound0-96k-ownlevel`, its gain carried, none to add), but the element stayed routed. **Owner to
  decide:** on a television, with levelling on, start on the ladder's levelled sound rather than the
  film's own, so no gain is ever added and no Web Audio is made (the 96 kb/s AAC for the original's
  sound); or keep it. **The owner (2026-10-31): start on the already-levelled sound whenever
  levelling ("Level loudness") is on**, not only on a television; filed for the batch after token
  use. (c) **Left for the device (VQ226):** the first film after a deploy with the
  warming in, against one cast within 5 s of the home page (before it warms); and the same film from
  the same point with levelling off and on, compared by "a player dropped frames" (a film's own sound
  with levelling off takes no Web Audio).

## From the owner's VQ89 check (2026-10-28), next batch

- **The watched check on an episode's row** sits beside it; the owner: "I think the checkmark should be
  over the screenshot" (the episode's still, as on a poster's tray).
- **The check inside a chooser's items** "looks awful"; moot once seasons are chosen by posters (the
  season posters item above), so not fixed in the chooser.
- **Fixed in the batch (the owner: "yes, fold it in", 2026-10-29): the scrub bar:** "Clicking on the
  scrub bar doesn't move the marker until the movie actually starts playing from there, which makes it
  feel like it didn't work." The marker (and the time shown) should move to the pressed place at once
  and stay there while the seek loads. With it the owner's Fire TV report of 2026-10-29: a held Right
  seeked the film at each of the key's repeats (~150 seeks in a minute), the marker moving only as
  each landed, so "I have to guess how long to hold left or right down". Now a seek is shown before it
  is made (`web/apps/web/src/seek-ahead.ts`): a held or repeated arrow moves the marker and time
  alone, 10 s steps, then 30 s from 2 s on and 60 s from 4 s, and the film seeks once, there, half a
  second after the presses rest (a key's after its release); a press on the timeline shows its place
  at once; the place shown stays until the seek lands; a cast remote's drags and Back 10 s / Forward
  10 s presses in a row are one command the same way, so a leading player's or a remote's seek is the
  one final seek. VQ85 on the Fire TV.
- **A full VoiceOver pass** once the UI is final (the owner, 2026-10-28), VQ89's "Watched" among it.

## From the lead's overnight checks (2026-10-28), next batch unless the owner folds one

- **Owner to decide: a given-up chunk's sample (D352).** A chunk given up counts as a sample of the bytes
  that came over the time waited, at least 1 B; one such sample among four at 16 Mb/s makes the harmonic
  mean about 20 bit/s for the next five chunks. File 5671 on the Fire TV fell from 9018 to 696 kb/s 2.3 s into
  play on a 69 kb/s estimate and stayed 75 s (staging, 15:33:05). The switch's note now carries the
  controller's `why` and `linkSamples`, so the next case says which sample did it.
- **Owner to decide: a film's first seconds before its second keyframe.** In 17 films on staging (14
  films, 3 episodes) the first keyframe sits before the film's start, discarded, and the chunk grid starts
  at the next one, 1–10 s in, so those seconds never play (VQ119's agent, 2026-10-28).
- **Owner to decide: the series ordering** stays a native select (it saves a preference, with its own
  busy and failure states) or becomes a chooser like the others.
- **The Mac's Firefox refused file 5667's own HEVC picture** (`bufferAppendNoProgress`, nothing held)
  where Firefox on Linux plays it; the fallback to 800p worked. Find why, and whether other HEVC films
  do the same there.
- **The remembered link is lost at each deploy** (done: kept in the store since "feat(player,playback): the link a device remembers is a prior of its estimate, and the core keeps it across restarts"; see the 11-02 batch, item 6) (`rememberedLinkKbps=0` on the first start after one);
  and a start waited 10 s on a confident estimate of 753 kb/s (18:24:01) where the film before had
  measured 17 Mb/s.
- **After a throttle is lifted, a desktop playback stayed at 360p for 50 s and once stood still at
  1231.3 s for 50 s** (headless Chromium with DevTools throttling; a second run played on). Partly
  fixed in the batch (2026-10-29): held low after a drop, it had loaded 450 s of 360p ahead, as hls.js
  loads ahead by bytes; a playback now loads at most 60 s ahead at any quality (the 60 s for the owner
  to confirm). Its step up after a drop waits D352's hold, one quality at a time.
- **Fixed in the batch (the owner agreed the rule, 2026-10-29):** a drop-down in a short window (1920×600)
  moved up to stay on screen, its choice no longer over its button's centre, with nothing to scroll.
  Where the screen's edge would cut a list opened at its button, it is now cut there and scrolls within
  itself, as a select's list, its choice staying over the button, while the cut list keeps at least half
  its own height; past that it is moved to stay on screen as before (`drop-down-place.ts`; VQ97 (9)).
- **Fixed in the batch (the owner: "fold in whatever fixes will help", 2026-10-29):** a WARN "a request
  that only reads wrote to the database" from `forgetAttempt` when the boost stopped an own-sound run
  (20:57:08), where every other such line is DEBUG with a reason. The store's list allows it, with why:
  it is the cancel's hook, as the cancel is.
- **Fixed in the batch (the owner: "fold in whatever fixes will help", 2026-10-29):** pages kept asking
  every 5 s for a Watch Together session that no longer exists (`GET /together/73`, 404, staging
  2026-10-28): the host's screen said the session was over but kept the tab's membership, so its
  background check asked again. It now forgets the membership once the server says the session is over.
- **Fixed in the batch (the owner: "fold in whatever fixes will help", 2026-10-29):** a remote opened
  just as its cast ends said only "The cast is over." Its hello reached a session already gone ("no such Watch Together session"), so it never hears that the receiver took control
  back, though the core logged `reason=takenBack` the same millisecond (browser tier, 2026-10-29). The
  refusal could carry a recently ended session's reason. It does now: for a minute after a cast ends,
  a hello with one of its credentials is sent the same `ended` message, with its reason, before the
  socket closes as for no session.

## The SWAG audit's research, next batch (the owner agreed the recommendations, 2026-10-29)

- **Starts, stalls, chunks and the remote** (research/starts-chunks-remote-2026-10-29.md): the slow-start
  rule at 8 s counting only waits on the link; Watch Together's refill after a stall sized to about a
  minute of play; merging small back-to-back chunks into one link sample in place of the 128 KiB floor;
  the held seek moving by time held, scaled to the film's length; the seek rest at 750 ms; "Still
  watching?" with Netflix's 90-minute floor on TVs; WebRTC started 250 ms in when no direct address has
  answered (Happy Eyeballs), each address's time logged. The owner agreed the report (2026-10-29). Two numbers want the owner at the TV: the Fire
  TV's key-repeat rate and a deliberate double press's gap (the lab's button test). Its three bugs are
  folded into this batch.
- **Sharing the upload and the ladder** (research/upload-and-ladder-2026-10-29.md): the "slow" line at
  110%, the crowding controller's step at 20 s, sending a member away only after 60 s and only past the
  whole upload, the presets (x264 `faster`, Quick Sync `medium` after a speed check on the production NAS, NVENC
  `p6`); the simulation and the VMAF plan on the GPU test machine. The owner's answers (2026-10-29): (1) yes, the
  house's other traffic gets some sharing priority, and may send a Watch Together member away; (2) no
  fixed reserve (the admin sets the upload Orpheum uses), but detect contention on the line and give way
  for a while, as a setting that can be turned off; (3) yes, a TV keeps its quality ahead of a phone when
  lowering; (4) Quick Sync's settings were all accidental: choose by picture quality and UX (the report's
  `medium` after the speed check on the production NAS).
- **Climbing back after a recovered link** (VQ86's run, 2026-10-29): one quality a minute after drops;
  with clean samples after a throttle is lifted, climb as far as they agree (D352 §3 allows it).
- **"Play the original file" as a debug tool** (the owner, 2026-10-29: "I'm not even sure I want to
  expose that option to the users tbh. It's useful as a debug tool though."): to decide whether it moves
  behind an admin or Diagnostics switch (diagnostics-design) rather than sitting under every player. It
  keeps reloading the source when used; the player's common switching path leaves it out. **Decided
  (the owner, 2026-10-29), next batch:** a "Show debug tools" option that shows every control on any
  screen marked as a debug tool, hidden otherwise; "Play the original file" is the first so marked.
  Candidates to mark with it: the lab's device tests, the picture-timing and sound-offset lines, the
  tracks note's technical detail.
  **Pulled into this batch (the owner, 2026-10-29)** as a per-person option, with Watch Together's
  leader view (who leads, this device) as its first readout.
- **Choosing another audio track (language) in place** (the boost agent, 2026-10-29): it still asks the
  server for a new decision, which restarts playback; a switch in place needs the API to give each
  sound its own carried gain and levelling (D226, D368), the owner's call. The boost now goes through
  the player's common switch.
- **Decided (2026-10-29): D373, no one's stall holds a Watch Together group** (a leader stalled past a
  short grace passes the lead; the group waits only to start). This batch (the owner, 2026-10-29).
- **Next batch (the owner, 2026-10-29, VQ101's run):** seeking file 5680 cast to the Fire TV,
  twice the film jumped back and then played 2-3 s at 2-4x speed with no sound before going on normally.
  Log, staging 22:35:23-27 UTC, the receiver (device 21 / app device 68): a seek to 863.8 s, one to
  875.2 s, then 22:35:27.097 `seeked` back to 866.2 s (`fromPositionMs=876522 toPositionMs=866181`), a
  seek the remote did not send; find who sought back (a stale seek-ahead target? the leader's own
  undo, `GroupLeader.undo`?) and why the picture then raced its sound.
  Again in VQ110's run, file 5908: the remote's second jump, 22:38:56 UTC, to 3549.2 s
  (`readyAfterMs=4033 pictureAfterMs=1431 soundAfterMs=150`), then the same fast silent play.
  **Looked into (2026-10-31).** Staging's log of 22:35:08–27 shows every seek of the receiver
  (device 21 / app device 68) made on the receiver itself, as a person's: each was sent to the group
  afterwards as the leader's own command (`leaderCommand`, its seeking unmarked), and none was the
  remote's (no `sought` note, `why=command`, all session long; the Mac's panel sent no seek). The
  four, 858.8 → 851.9 (17.5), 854.0 → 863.7 (23.1), 865.7 → 875.2 (25.4), 876.5 → 866.2 (27.1), are
  each a 10 s step from where the film stood 560–575 ms before its seeking: a key's press, its release
  and seek-ahead's 500 ms rest (`seekBy` → `SeekAhead.step`). So the two jumps back were steps back
  the receiver's input layer was asked for, `left` or `seekBack`: from a key (Left, Rewind), a paired
  controller's arrow, or the media session's `seekbackward` (`hearMediaSeeks`), which nothing logged.
  Ruled out by the log or the code: the leader's undo and its carrying out of a command, the follower's
  corrections and a leader's catch-up (each marks its seek and notes `sought`; none), hls.js (its start
  seek only moves forward; its steps over a hole say `skippedBy`), the timeline's slider (it seeks to
  whole seconds; 866181 is not), a rate (no `nudged` note; nudges are a few percent, not 2–4×).
  **Done:** a seek a page's command asks says what asked it, `soughtBy` (`right-key`, `seekBack-media`,
  `timeline-bar`) on its "a player's play state changed … kind=seeked" line, so the next one names
  its source. **Fixed beside it:** a leader that sent two seeks of its own before the group's change
  for the first came took that change for another device's and jumped back to the first
  (`GroupLeader`, which remembered only its last own seek); it now remembers each. Not this run's
  cause (it would have noted `sought`), but the same jump back. **The fast silent play:** not found in
  the code: no rate is changed (none but the group's 1 here), and the picture's and the sound's
  buffers both held the place sought (`videoBuffered=850.10-896.73 audioBuffered=849.75-900.68`). The
  sound played through Web Audio (`isThroughWebAudio=true`, see the section on a first film after an
  update), where Chromium's element runs its clock by how fast the audio graph pulls its sound
  (createMediaElementSource: an element whose node is not connected does not play); a graph that
  pulls in a burst after a seek would race the picture with the sound not heard. Unverified: VQ225
  asks for the same seek with levelling off.
- **Next batch (the owner, 2026-10-29):** the core and its discovery must find each other again whatever
  order they restart in ("It should be able to figure itself out either way"). Staging, 22:19:56: the
  core restarted, then connectd; the core's signalling said it connected (22:19:58), yet every offer then
  timed out at connectd ("wait for the core's answer: context deadline exceeded") until the core was
  restarted again (22:21:38). A signalling link that answers nothing must be noticed and redialled.
- **Next batch (the owner, 2026-10-29, VQ139's run):** Firefox took ~45 s to come back after the Mac's
  Wi-Fi returned; Chrome far less. Find why (Firefox's ICE state machine, D-numbers in idiosyncrasies.md's
  Firefox entry; the re-offer's backoff) and bring it in line.
- **Next batch (the owner, 2026-10-29):** a Play page navigated away to another site should give up the
  lead at once, as closing the tab does: on `pagehide`, close the session's sockets (the page may sit in
  the back/forward cache with them open, and the core waits out its silence limit), and reconnect on
  `pageshow`.
- **Next batch (the owner, 2026-10-29, cosmetic):** the notice that a Watch Together session ended is a
  modal popup (the shared ModalDialog), not the top-of-page note.
- **Next batch (the owner, 2026-10-29, cosmetic): a title page's misidentification actions, one entry.**
  "Identified incorrectly", "Rescan this" and "Report filed wrongly" all stem from a wrongly identified
  file: keep only "Identified incorrectly", which opens a modal (the shared ModalDialog) offering
  Rescan, Enter manually, and Report this. And Play is the page's first button, not its last.
- **Next batch (the owner agreed 2026-10-29): a page says when developer tools bypass its worker.**
  With DevTools' "Bypass for network" ticked, a client script's failure already says so
  (`loader-client-failed.tsx`), but posters and films 404 silently (idiosyncrasies.md, the Bypass
  entry; A51). At start, the page asks the worker for a probe address only the worker answers; a reply
  from the network means it is bypassed, and the page shows one line: "Developer tools are bypassing
  the service worker; media won't load." Reported once to the core's log.
- **Next batch (found 2026-10-29, VQ126's fix; the owner agreed):** the `live:` socket (`web/apps/web/src/live-connection.ts`)
  has its own ping and reconnect, separate from the session connection's, and so still waits out its
  silence limit after a phone is unlocked (the S23: live socket reconnected 20 s after the unlock).
  Route it through the session connection's shown-again check (`web/packages/sdk/src/shown-check.ts`),
  one mechanism for both (the owner: one kind of decision, one path).
- **Not scheduled — the major UX rewrite** (the owner, 2026-10-29): deferred until enough features are in,
  so it is done once, coherently; until then only small UI changes, and fixes where things get too ugly.
  The Watch Together page's way back to watching (VQ104: the host missed it) is one of its inputs.
  Another (the owner, 2026-10-29, "beginning to think"): Watch Together and Cast as pop-up modals over
  wherever the person is, not pages to navigate to, being "functions of playback circumstances, so you
  shouldn't have to navigate away from where you are just to activate their controls". Would replace
  D364 §13's sign-to-page table; a signed-in guest's own page and the cast receiver are unaffected.
  The modal still needs "Back to the playing film" when Watch Together plays on this device (no
  cast): someone browsing other films while the shared one plays has no easy way back otherwise (the
  owner, 2026-10-29).

## Security (the owner, 2026-10-30)

- **Done:** pion/stun v3.1.5 (the TURN relay's remote panic), on staging and the production NAS; check-vulns first
  in check-pr and the nightly run; every Action pinned by commit (research/security-pins-2026-10-30.md,
  research/github-integrity-2026-10-30.md).
- **This batch, the owner's part first:** signed tags (github-integrity recommendation 3). The owner
  makes an SSH signing key on a FIDO hardware key (`ssh-keygen -t ed25519-sk`), with a second key as a
  spare; then the lead adds `allowed_signers` on the production NAS and prod-api, outside the clone, and
  `deploy/release/build.sh` runs `git verify-tag` before it builds.
- **This batch, to the owner for a yes:** the audit's "in the batch" bumps: Vite 8.3.5, vitest 5.0.5,
  happy-dom 21, x/net v0.62.0, Node 22.23.4, a fresh Debian digest, a lockfile refresh, FFmpeg 8.1.3
  (jellyfin v8.1.3-1), and staging's Mailpit 1.30.4.
- **Before the public release:** each release's image digest signed with the owner's key and published
  off GitHub, with a bootstrap install on orpheum-app.com that checks it and pulls by digest (the owner
  to choose ssh-keygen or cosign, and whether the household install command changes; recommendation 4);
  a second remote the owner controls, compared with GitHub's refs, which the production NAS clones from
  (recommendation 5); the connect package signed; the image and FFmpeg reproducible, rebuilt on the GPU test machine
  before signing. The account's own hardening (hardware keys as the only 2FA, old keys and tokens
  pruned, no force-pushes, `v*` tags for the owner alone) is the owner's to do in GitHub's settings.
- **Done (2026-10-30): CVE-2026-98432** (a Linux TCP use-after-free that Go's default MPTCP listeners
  expose to remote code execution; golang-announce): `godebug multipathtcp=0` in Orpheum's and
  connect's go.mod, tested (`TestSockets_UseNoMultipathTCP`), on staging and the production NAS; the prod connect
  package `connect-production-6f0ec54-276ef290.run` waits for the owner. The fix proper is the hosts'
  kernels: the production NAS's Proxmox host (7.0.14-25-pve), prod-api, the edge VPS, the owner's to update. The
  Docker daemon's own embedded DNS listens with MPTCP too (seen in staging's container).
- **Once in beta (the owner, 2026-10-30):** a way to ship a security fix in hours while a batch is
  half built: a fix branch from what production runs (the production NAS's commit, the last connect package), its
  own narrow gate (the fix's tests, check-vulns, the build), deployed, then merged into the batch.
  Tonight's pion/stun and MPTCP fixes were made on main with the batch's other work in it.
- **If the restart-order fault comes back (the owner agreed 2026-10-30):** the core's link to connectd now
  finds a dead connection within about 48 s, but the staging fault's cause was not seen; if
  a proxy answered the core's pings for connectd, only a ping connectd itself answers would find it: a
  `discovery/single` protocol change, with connect's re-pin and a deploy order.
- **Later (the owner agreed 2026-10-30): D380's cap, everywhere.** The debug link cap does not reach a
  film played as its own file (the browser loads it) nor the film page's warm-up before a Play page has
  mounted in the tab; and its drop leaves the loader's WebRTC connection open (refusing what is sent),
  as closing it needs the loader's interface.

## The week's security report (research/security-week-2026-10-30.md), next batch (the owner agreed 2026-10-31)

- **Done (the owner, 2026-10-31):** `net.mptcp.enabled=0` in `/etc/sysctl.d/` on prod-api, the edge,
  the production NAS's Proxmox host and LXC 102, all rebooted; the connect package with connect's own
  `godebug multipathtcp=0` (`connect-production-eb6c283-e39602fe.run`) on prod-api.
- **MPTCP off in every container (report §1).** `sysctls: {net.mptcp.enabled: "0"}` on every service
  of `internal/deployment/templates/compose*.yaml` and connect's compose files, with a test that the
  rendered compose carries it: the setting is per network namespace, and a household's kernel is not
  ours to patch.
- **The SSH keys a sandbox holds work only from the sandbox VM (report §2a), the owner's:**
  `from="192.168.1.199"` on the production NAS and the GPU test machine keys' `authorized_keys` lines. A hook refusing
  commands that print keys (§2b) is not wanted: the keys' reach is the defence.
- **Claude Code is not pinned (the owner, 2026-10-31):** new versions bring better models and are taken
  as they come.
- **The household image by digest (report §3).** The install script resolves its tag to a digest once
  and writes `repo@sha256:…` to `.env`; `release-image.yml` runs in an `environment: release` the owner
  approves, and a ruleset leaves `v*` tags to the owner alone.
- **No npm install scripts (report §4).** `ignore-scripts=true` in `web/.npmrc` (lfa-ponyfill then keeps
  the `fonts.json` of its tarball, not one fetched at install), the Mac dev loop checked without
  fsevents' script, and a check that fails when the lockfile gains an install-script package not on a
  short list.
- **Plex2Shell's lessons as tests (report §5).** an architecture test that home and this
  machine's port are conditions on a session, never one; a test that FFmpeg's library and output
  paths are set by the node alone, never from a request; every token check validates the token, not
  its presence; `noexec` on the node's writable mounts, to look into.
- **Before the public beta: a security update reaches households (report §7).** The discovery publishes
  the latest version with a security flag, a core's admin sees a banner, and security updates may be
  installed automatically by the admin's choice. Design first.
- **A false "developer tools bypass" note after a deploy (the owner's Mac, Firefox, prod, 2026-10-31).**
  The page probes its worker as it loads; the worker still in control is the previous release's, which
  does not know the probe, so it goes to the network, 404s, and the note says the worker is bypassed
  while media plays. The new worker takes over a moment later (skipWaiting, clients.claim), but the
  page asks again only when a poster fails. Fix: probe again on `controllerchange`.

## The 10-31 batch's security and testing work, built (2026-10-31)

- **Built:** MPTCP off in every compose service, Orpheum's and connect's, and none
  named on a kernel without MPTCP (12e606fc), which Docker would refuse; the household image pinned by
  digest at install; `release-image.yml` in the environment `release`; no npm
  install scripts and a lockfile check for new ones; being at home is never a
  credential (02c55fd1); FFmpeg's environment and paths the node's alone, and every token check
  refusing a wrong token (an earlier commit: no hole found); the false DevTools-bypass note after a
  deploy (VQ194); revert-red's R1–R3, R5 and R6, background probing
 ; security updates designed (design/plans/security-updates.md, the owner's four
  questions owed).
- **Deferred until the repository is public (the owner, 2026-10-31):** the environment `release`'s
  required reviewer and the `v*` tag ruleset. A private repository on GitHub's free plan offers
  neither; until then the environment `release` holds no publish.
- **The owner's, on the machines:** `from="192.168.1.199"` on the production NAS and the GPU test machine keys'
  `authorized_keys` lines (report §2a).
- **The DevTools-bypass note asks the browser for a new worker first (next batch; A53, VQ194 failed).**
  Nothing in the client calls `registration.update()`: Firefox checks for a new worker only at a
  page load, and one made during connectd's restart for a deploy (the owner's Mac, 07:32,
  2026-10-31) kept the old worker, which does not know the probe, for every in-app move after; a
  reload cleared it. Fix: a failed probe asks `registration.update()`, and probes again if a newer
  worker takes over; only the same worker failing again shows the note. **Built (11-01 batch):**
  `probeWorker`'s `isNewerWorkerComing`; VQ194 again.
- **Security updates (the owner, 2026-10-31, yes to the recommendations), next batch:** Parts A and B
  of design/plans/security-updates.md (the release record, written by the release workflow, and the
  admins' banner); Part C, the opted-in timer, once signing exists.
- **noexec (the owner, 2026-10-31, yes), next batch:** step 1 (the node's root read-only, `/tmp` a
  noexec tmpfs) first; step 2 (noexec volumes for `./node` and `./run`) once tried on the production NAS.
  **Step 1 built for the 11-01 batch:** both compose templates give the node `read_only: true` and
  `/tmp` a tmpfs `rw,noexec,nosuid,nodev,size=64m` (TestCompose_TheNodesRootIsReadOnlyAndItsTmpRunsNothing).
  Nothing needed moving: the node writes only its instance (`./node`) and its socket (`./run`), and
  FFmpeg runs with an empty environment and its working directory `/` (execx), so no HOME, cache
  (fontconfig's, Mesa's shader cache) or temporary file is asked for; the drivers load from the
  image. Tried in the sandbox: a deployment written by the new templates, its node in software
  (x264, Landlock and seccomp in force), played all seven of hwplay.py's generated films (2026-10-31;
  its encoder check named `libx264` against the node's `x264`, a naming mismatch, and no film failed),
  the node's log with no read-only error; a write to `/` failed
  read-only and a file in `/tmp` would not run. A GPU's driver under the read-only root (QSV on
  the production NAS, VAAPI on the amd box) is VQ196.
- **noexec, as looked into (report §5):** Landlock's EXECUTE right governs
  `execve` alone, never a `dlopen`'s `mmap(PROT_EXEC)`, and confines FFmpeg's runs, not the node. A
  noexec mount blocks both, for every process in the container. Proposed: (1) the node's root
  `read_only: true` with `/tmp` a tmpfs `noexec,nosuid,nodev`, which any Docker takes; (2) `./node` and
  `./run` as local-driver volumes `o: bind,noexec,nosuid,nodev`, Linux hosts alone (a plain bind
  mount cannot take noexec; Docker Desktop and OrbStack may not), tried on the production NAS's LXC first; (3) a
  deployment test that the options are there. FFmpeg, its libraries and drivers load from the image's
  read-only paths, so nothing is expected to break.

## check-pr's time (research/test-regime-audit-2026-10-31.md), next batch (the owner agreed 2026-10-31)

- **Done: R4.** test-dom.tsx no longer imports the modules of lazy screens; `vitest related
  film-player.tsx` ran 141 files, now 27 (7 s). home-imports.test.ts keeps the shared helpers off them.
- **Gate changes, the owner's yes given:** R1, a file with a valid claim (`Verified-By:`,
  `Refactor-Only:`) takes only its cheap runs in check-pr, the nightly run probing it whole; R2, a
  stylesheet first runs its own direct browser-mode tests, in parallel, halving kept for the browser
  tier alone; R3, a TypeScript file's probe runs its direct importers, then the type check, then the
  whole related set; R5, the "nothing reverted" run of a browser-mode red reruns only the tests that
  failed, shared across the probe trees.
- **R6, the owner's direction:** revert-red probes each commit in the background as it is made, so
  check-pr mostly reads results kept from the batch's own commits.
- **No mechanical recurrence (the owner, 2026-10-31):** "We don't need audits to recur mechanically.
  I'll say when it's needed."

## From the owner's device round (2026-10-30), next batch

- **Who am I signed in as: folded into the 2026-10-30 batch at the owner's word ("so that it's
  easier for me to test").** "There's nothing anywhere to tell me who I'm logged in as. We should at
  least have this on the account page" (the owner, Mac Firefox as tester, VQ181). The account page now
  says "Signed in as ‹name›" under its heading. The menu's top line already holds the bare name, in
  small grey type, and went unnoticed; whether it should say "Signed in as" too is the owner's.
- **VQ181's one-library case has no account to show it.** Every staging person (tester, tester2,
  lead-tests) has four libraries and admin five, so "the icon goes straight to its page" was
  checked by its tests only; a device check needs a role with one library.
- **The decoder's own limit (D382's sequel; the owner, 2026-10-30).** File 5664 (HEVC, 15.6 Mb/s) on
  the Fire TV dropped 6 of its first 101 frames, H.264 file 5766 2 of 185. Design, after a one-off
  probe page on the Fire TV that reads MediaCapabilities `decodingInfo` (smooth, powerEfficient) and
  Compute Pressure for each of our rungs: a decode ceiling beside the link's (a rung dropping more
  than a share of its frames is capped for that device and codec, remembered by the server as the
  link and steadiness are), and, the owner's: "consider dropping to a simpler codec without changing
  quality, even if it increases the bandwidth requirement (provided we are confident the pipe can
  handle it)", e.g. HEVC to H.264 at the same resolution. Amends D352.
- **The Fire TV's focus stuck once on a series' season row (the owner, 2026-10-30, VQ180's run).**
  The first time a series of many seasons was opened that day, season 1 highlighted and no arrow moved it, until after
  many presses it moved on; not seen again. The core's log has the TV's live connection silent from
  about 16:22:45 UTC and dropped at 16:23:28, which fits a frozen page (many season posters decoding
  on a 1 GB device is a guess), but the owner cannot place the time. The owner: pass, and watch for
  it. Owed so the next one explains itself (digging means missing logs): a page's main-thread
  freezes of a second or more noted on every page, not only while a film plays
  (`web/packages/player/src/main-thread.ts`), with what the page was doing.
- **Changing the audio track restarts the whole film (the owner, 2026-10-30, VQ175's run).** "When I
  switch audio tracks, the whole video stops and restarts. Is there a way to make this more
  seamless?" Each playback carries one sound rendition (`ladderSound`), so another track is a new
  playback from where it stood. Proposal: the playlist lists the film's sound renditions as
  alternate audio (EXT-X-MEDIA), and a track change switches the sound alone (hls.js's `audioTrack`),
  the picture playing on and the new track's chunks made from where it stands; the boost and
  levelling likewise where they are renditions. A design for the owner (core playlist, player).
- **Changing the audio track restarts the whole film (the owner, 2026-10-30, VQ175's run).** "When I
  switch audio tracks, the whole video stops and restarts. Is there a way to make this more
  seamless?" Each playback carries one sound rendition (`ladderSound`), so another track is a new
  playback from where it stood. Proposal: the playlist lists the film's sound renditions as
  alternate audio (EXT-X-MEDIA), and a track change switches the sound alone (hls.js's `audioTrack`),
  the picture playing on and the new track's chunks made from where it stands. A design for the
  owner (core playlist, player).
- **A link refused in another browser should say so before the join form (the owner, 2026-10-30,
  VQ172(3)).** "This works, but ideally it should tell them right off the bat rather than letting
  them try to fill out the form uselessly first."
- **D384 §3: no device in the same Watch Together session is a cast target** (the owner, 2026-10-30,
  after casting from the S23 to the Mac hosting the session ended the cast).
- **A ladder's H.264 rung as costly as its HEVC original (the owner, 2026-10-30, VQ177's run).**
  "When stepping back up, it eventually hit 2.0 Mb/s h264, even though the original HEVC was also at
  the same bitrate." File 5664's ladder as Chrome read it: level 3 (H.264) 3096 kb/s peak, 2096 average;
  level 4 (the HEVC original) 15635 peak, 2224 average. On average the rung costs the link what the
  original does and looks worse; it is chosen because the controller weighs the original by its peak.
  Options for the owner: the ladder leaves out a transcoded rung whose average comes within a margin
  of the original's (the server knows both), or the controller judges a rung by its average with the
  buffer ahead (D265 §4's share), so the original is reached wherever a rung of the same average is.
  Sits beside D382's sequel (the decoder's limit, a simpler codec at the same quality).
  **The owner chose the second (2026-10-30): the controller judges a rung by its average, deferred to
  a later batch** ("It works well enough for an edge case for now").
- **A checkbox on the Fire TV's sign-in submits the form (the owner, 2026-10-30, VQ160's run).** "As
  soon as I select the checkbox, it acts as though I'd pressed the log in button and attempts a
  login." OK on a checkbox is clicked by the input layer (`focus-navigation.ts` `pressFocused`) and
  its keydown default-prevented (`input-commands.ts`), so on a desktop Enter does not submit; Silk
  must do something more (its OK's keyCode 23, or a click of its own on key up). Owed: reproduce on
  the TV with the device lab's remote probe (`lab-remote.tsx`), log the OK's events on a form, then
  fix. Also seen: clearing Silk's site data sends it to bing.com, so VQ160 (the local-network note
  on a fresh visit) needed the address typed by the remote; it passed so (no note shown).
- **No way to mark a guessed film "identified correctly" (the owner, 2026-10-30).** A guessed match
  (D301, D307) can be corrected ("Identified incorrectly") but not confirmed. The store already has
  the step, `ConfirmTitleMatch` (`internal/store/queries/identify.sql`: "A person confirmed the match:
  permanent, and never moved by a later pass", D172), but no API or page calls it. Owed: an
  "Identified correctly" beside "Identified incorrectly" under a guessed title's "…" (D379's menu),
  confirming the match through an endpoint, and the guessed mark gone once confirmed. **Built
  2026-10-31**: `POST /items/{id}/confirm-match` (editMetadata, reaching the item, as "Identified
  incorrectly"'s own requests), `identify.Chooser.ConfirmGuess` (a film, an episode placed by its name
  or a series; `ConfirmSeriesMatch` beside `ConfirmTitleMatch`), and `identifiedCorrectlyAction` in
  `match-correction.tsx` on the title's and the series' "…" while `isGuessed`; tests
  `TestChooser_AGuessConfirmedIsAPersonsMatch`, `TestIdentification_APersonConfirmsAGuessedMatch`,
  `title.test.tsx`, `identified-correctly.test.tsx`.
- **A source whose B-frames have no display times plays choppily in Chrome (the owner, 2026-10-30,
  after a cast's takeover; not the cast's fault).** File 5667 (MP4, HEVC `hev1`, `has_b_frames=2`):
  every packet's pts equals its dts (`-100099,-100099 | -50050,-50050 | 0,0 …`) where a sound file's
  differ (file 5664: `0,-2002 | 5005,-1001 | 3003,0 …`); our remux copies that, its chunks' `trun` with
  no composition offsets, and Chrome renders in "low delay mode", dropping each reordered frame
  ("Decoded frame … is out of order", freezing ratio 0.60, 14–16 fps). **The owner, option 1, a later
  batch:** detect it at scan (B-frames, yet pts = dts) and rebuild the display times "as if it never
  had one": each frame's display order is in the bitstream itself (HEVC/H.264 picture order count in
  the slice headers), so the remux re-times frames by it; to settle at design: whether FFmpeg gives
  the order without decoding (its parser) or one decoding pass at scan is needed, and whether the
  table is kept with the file's probe or worked out per chunk.
- **Sign out asks first (the owner, 2026-10-30).** "Selecting 'sign out' should open a confirmation":
  the menu's Sign out opens a dialog (the standard modal, `modal-dialog.tsx`) asking to confirm, Sign
  out and Cancel, before the session is signed out (`app-shell.tsx` `MenuPlaces`' onSignOut).
- **Signing out lands on two different sign-in pages (the owner, 2026-10-30).** "When I sign out from
  the fire tv, it goes to the discovery server's login page. When I do so from the s23, it goes to
  the core's login." The two reach the core by different paths: the Fire TV (Silk, local-network
  permission `prompt`) over WebRTC through the discovery's client origin; the S23 (Chrome, permission
  `granted`) over plain https to the core's own LAN name (`a page chose its path … over=http
  isLanNameUsed=true localNetwork=granted`). Sign out sends each to the sign-in of where its page now
  is. One place to land is owed, for the owner to choose: the discovery's sign-in (where a person
  first arrives, and which finds their server again from anywhere) is the lead's recommendation.
  **The owner chose (2026-10-30): the discovery's sign-in, except where there is no discovery**; for
  the closed beta one is assumed. Three operating modes are coming: standalone (no discovery: the
  core's own sign-in), a self-deployed discovery server, and our paid discovery server.

## The owner's answers of 2026-10-31 (the 11-01 batch)

- **Seamless audio switching: agreed** (design/plans/audio-switch-and-retiming-2026-11-01.md, Part 1,
  every recommendation). The owner asked whether a film played as it is (`DirectUnder`) could switch
  between its own tracks in place too. On the ladder every sound is its own rendition already, the
  original's copied tracks as much as transcoded ones, so any track to any track switches in place.
  Off the ladder the browser plays the whole file, and switching its tracks is the element's
  `audioTracks`, which Safari alone ships (Chrome and Firefox keep it behind a flag): there, Safari
  switches in place and the others move onto the ladder once, as a track change does today.
- **Re-timing B-frames: agreed** (Part 2, every recommendation: `dts2pts` per run, encodes too, every
  H.264/HEVC file checked, the mark in the probe record, a fixed 0.5 s margin).
- **Easy addresses: agreed, a clean break now** (the owner: "If there's a best time for a clean break,
  it's now"; sign-ins and passkeys lost are acceptable, two people use production). The owner bought
  orpheum.cc, orpheum.dev and orpheum.mov. The app moves to `orpheum.cc` itself (not a redirect), the
  service's other hosts (api., account.) under it; the website to `orpheum.mov`; `orpheum.dev` redirects
  to the website for now; `orpheum-app.com` redirects to the new homes. `orpheum-core.com` and
  `orpheum-client.com` stay (no one types them; their separation is the isolation). A TV types
  `orpheum.cc`. Owed: the owner's Cloudflare zones, tunnel hostnames and HSTS preload; connect's
  production configuration, the panel's pages and passkeys' relying party; Orpheum's install
  template's discovery address and the production NAS's core configuration. **Superseded by D390** (the outside
  audit, the owner's yes): the API stays on `orpheum-app.com` and staging moves to `orpheum.dev`.
- **Built (11-01 batch): Firefox's recovery (5ae59ff9, VQ197)** — desktop Firefox fires no `online`
  (Mozilla bug 654579), and the transport cut its backoff short only on that; an offer that reaches no
  server now retries every 2 s. **Next batch, left open:** a page on a core's direct HTTPS name still
  hears the network's return only from `online` (its session socket may wait 30 s), and the direct
  mode's WebRTC signaller (`transport-choice.ts`) does not mark its failures `Unreached`. Freezes of a
  second or more are told to the core's log on every page (VQ198); they share the page's 20
  failure reports.
- **Built (11-01 batch): B-frame re-timing (VQ207).** The owner approved both departures
  from the design (2026-10-31, "1: ok. 2: ok"): a read 1 s past each run's last boundary, not 0.5 s
  (an H.264 keyframe at a boundary needed about 0.65 s), and an encode shifting the re-timed stream
  (`setts`) as well as `dts2pts`. Files already scanned are marked by D392's full rescan. **Next batch:**
  a run's last chunk is accepted though it runs past its boundary, which hid the 0.5 s fault.

## Token use (the owner, 2026-10-31), next batch

"In the next batch I want to look at token use, and how we can optimize it." The 11-01 batch's agents,
as their reports gave them (tokens, tool calls, minutes): the audio/B-frame design 214k, 94, 11; the
security updates and noexec 397k, 248, 49; the small UI fixes 429k, 341, 70; Firefox's recovery and
freezes 230k, 131, 28; the domains audit 183k, 70, 12; the domain-assumptions audit 207k, 78, 10;
audio switching 365k, 129, 38; B-frame re-timing 271k, 198, 36; "Identified correctly" and invite
links 266k (the part after a login lapse), 11. Agents' own `make check` runs, rereads of large files,
VQ-number clashes between parallel agents and cherry-pick conflicts in verification-queue.md were
visible costs. Look at: brief size and what each agent rereads (AGENTS.md, decisions, plan files),
gate runs per agent, model choice per task, the lead's own context (standing orders and memory
injected every prompt), and file layouts that make parallel agents conflict.

**Measured (the lead, 2026-10-31), from the session transcripts of 10-26 to 10-31** (one lead session,
190 agents; cost weighted as input 1, cache write 1.25, cache read 0.1, output 5):

- **Cache reads are the bill.** Every model call re-reads the whole context, so a session costs about
  (calls × average context). The lead read 1.96 billion cached tokens over 4,888 calls (average
  context about 400k, peak 895k); the agents read 5.8 billion. The agents were 77% of the cost, the
  lead 23%.
- **Contexts were allowed to grow to 1M.** Agents inherit the lead's 1M-context model, so a build
  agent ran 200–640 calls with its context climbing to 400–960k before any compaction. An agent starts
  at about 42k (system prompt, tools, AGENTS.md); everything above that is its own tool output carried
  to every later call.
- **What fills an agent's context:** many small shell reads, not big files. Of the carried cost,
  `cat`/`sed`/`head` 38% (6,048 calls, about 1k each), `grep` 27% (9,740 calls, 0.5k each), whole-file
  reads 23% (mostly one research agent's PDFs), test and gate output only 3% (outputs are already
  short; their cost is in the calls and minutes).
- **Simulated: compacting at 160k** would have cut the lead's input by about 70% and the agents' by
  about 50%; at 300k, 55% and 30%. Compaction loses detail and adds some rereads, so take roughly half
  of that as the real saving.
- **Small fixed costs:** MEMORY.md is 25 KB (about 6k tokens on every lead call); the standing orders
  (3 KB) are injected on every prompt.

**Proposed, in order of effect:**

1. **A compaction window of 200k tokens** for the lead and every agent: `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000`
   in Claude Code's environment (the user-level `~/.claude/settings.json` `env`, or `.claude/settings.json`,
   a gate file). The biggest single lever; the model stays the same.
2. **Agents sized to about 150 calls**: a build that needs more is split, or done by the lead; a brief
   names the files and the mechanism, so the agent does not search for them.
3. **Sonnet unless the brief says Opus**: `CLAUDE_CODE_SUBAGENT_MODEL=sonnet` makes the cheaper model the
   default, so Opus is a choice made per brief rather than a rule that is forgotten (it was, all batch).
4. **Fewer, fuller calls**: related reads and greps in one shell command; a section read with a range
   rather than reading a file, then grepping, then reading it again.
5. **The lead: a fresh session per phase** with a handoff memory, never a day on one context; agents
   end at `make spot`, the lead runs one `make check` at the merge.
6. **MEMORY.md pruned** to the live entries (old "READ FIRST" handoffs folded into one), about a third
   of its size.

**Agreed with the owner (2026-10-31):**

- **Environment, set by the owner through yoloai** (everything in the sandbox but the work
  directories is ephemeral): `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000`, `CLAUDE_CODE_SUBAGENT_MODEL=sonnet`,
  `ENABLE_CLAUDEAI_MCP_SERVERS=false`, `BASH_MAX_OUTPUT_LENGTH=10000`,
  `CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS=10000`. The first session after checks each takes effect.
- **Memory moves to the repos.** Operating rules go to `docs/contributors/lead.md` (or the standards
  where they belong), machines and access to `orpheum-ops`, platform quirks to `idiosyncrasies.md`;
  stale handoffs are dropped (the standing orders and this plan carry the state). `MEMORY.md` keeps
  pointers and sandbox-only facts. Always-loaded files hold pointers, never the rules themselves;
  nothing is added to `AGENTS.md`.
- **Enforced, not remembered** (gate edits, drafted by the lead as one patch for the owner): the
  standing orders injected only when they change; a context meter in the prompt hook (above 120k:
  write the handoff, ask for a restart); an agent past about 150 tool calls told to commit, report and
  stop; an agent launch refused without a model or as a fourth running agent; `scripts/token_usage.py`
  (the measurement above) run at each batch's end.
- **After the token work:** the Stop hook's fallback (a tree changed by a shell commit) runs the full
  `make check` without looking at what changed; it should classify the diff since the last pass with
  `scripts/documentation_only.py`. The owner: checks are limited to the kind of change made; a code
  problem is caught by the next code change, or the nightly run.

**The first trial, reviewed (the lead, 2026-10-31, at the owner's request).** The D394 work ran under the
limits above: a lead and two build agents, one Sonnet sharing the main tree and one Opus in a worktree.
The ledger (`token_usage.py --since 15:00`) gave 3.3M weighted tokens over 197 model calls: the Sonnet agent
35% (61 calls, peak context 162k), the lead 34% (peak 155k), the Opus agent 31% (80 tool calls, peak 139k).

- **What worked:** both agents finished well under the 150-call limit (62 and 80); the launch limits held;
  the worktree agent's work cherry-picked cleanly; the ledger answered in one command.
- **What did not:** the agent sharing the tree left half-written files, so the Stop hook's `make check`
  failed on them three times (each failure's output shown twice), followed by about 20 minutes of waiting
  loops. Agents' contexts still peaked at 139–162k. The lead's context refilled to 143k. Four full gate runs
  went to fixing line lengths that a lint of the one package would have found in seconds. After `/compact`
  the prompt hook still reported the context from before it. The ledger weights every model alike, so an Opus
  call and a Sonnet call look the same.

**Accepted by the owner (2026-10-31: "I agree with your recommendations and accept the gate changes"),**
each built with a `Gate-Changed:` trailer:

1. **Code-editing agents run in worktrees, and the lead cherry-picks** (`lead.md` §2 already said so, and it
   was not followed): `pre_agent.py` refuses an editing agent's launch without `isolation: "worktree"`
   (built: An earlier commit).
2. **The Stop hook holds back** with one line while a running agent edits the main tree, instead of gating
   its half-written files. **Dropped (the owner, 2026-10-31: "yes, drop change 2"):** with change 1 no
   agent that can edit shares the main tree, so the only uncommitted work there is the lead's own, which the
   gate should check.

   **The 120k warning, reworded (the owner, 2026-10-31, "yes go ahead"):** after a compaction the context
   restarts near 53k (system prompt, tools, `CLAUDE.md`, the memory index), and re-caching it costs about
   $0.50 against about $0.02 saved per later call, so a compaction pays back only over about 25 calls. The
   prompt hook now asks for one at the next phase boundary rather than at once; the 120k line stays. Big
   reference reads go to a cheap agent that returns only the answer (one 46k read filled half this stretch).
3. **`token_usage.py` weights by model price**, so the ledger shows what each session cost (built:
   An earlier commit; dollars at API prices, from the claude-api skill's table).
4. **The prompt hook reports no context size right after a compaction** (built: An earlier commit).
5. **`make spot`, which every commit runs, golangci-lints the changed Go packages** (built: b93bb2b8). The
   owner pointed out that "lint the one package first" was a habit, not a check.

## D391's Orpheum side, built (2026-10-31)

Built on D391 (and D390 before it), from the domain-assumptions audit's §4–§6. The outside audit of
the root keys and signed objects runs as this is written: every signature and check is behind
`discovery/trust` (OpenDocument, OpenRecord, Advance, Sign), so its corrections land there, and the
root set's rotation rules are left at the plain one until it reports.

- **Root key set and signatures** (`discovery/trust`): SSH signatures (`ssh-keygen -Y sign`, verified
  with `golang.org/x/crypto/ssh`, a vector from ssh-keygen in the tests), keys `sk-ssh-ed25519`,
  `sk-ecdsa-sha2-nistp256` or plain `ssh-ed25519`, any one root key signing. A namespace per kind:
  `orpheum-root-set-v1`, `orpheum-delegation-v1`, `orpheum-address-document-v1`,
  `orpheum-release-record-v1`. A signed object is `{"payload": "<exact bytes>", "signature":
  "-----BEGIN SSH SIGNATURE-----…", "delegation": {…}}`, the delegation only on a document an online
  key signed. A set is `{"version", "issuedAt", "keys": [authorised keys' lines]}`, the first signed
  by one of its own keys, each later one by a key of the one before, taken in order of version. A
  delegation is `{"key", "issuer", "notBefore", "notAfter"}` (Unix ms), for documents alone.
  **Waiting on the audit (the owner's addition):** a removed key never accepted again by that core
  (sticky), two sets of one version both refused and the admin told; today a removed key signs
  nothing only because it is not in the current set, and sets at or below the core's version are
  ignored.
- **The address document** (`discovery/addressdoc`) at `/.well-known/orpheum-discovery`:
  `{"document": <signed {issuer, coreApi, clientApi, loaderOrigin, clientOrigins, accountOrigin,
  homepage, support, locations, issuedAt}>, "rootSets": [<every set's statement from the first>]}`.
  Taken only for exactly the issuer asked, every address https or on this machine, `{core}` a whole
  label. `discovery/single` serves the operator's file (`Parts.AddressDocument`); the development
  discovery signs one with a key of its own at each start.
- **The core enrols by issuer** (`internal/core/discovery`): `POST /system/discovery {issuer,
  password}`; for the suggested issuer the compiled set, for any other the set the document shows, at
  first use, the System page showing its fingerprints; `discovery.json` keeps the issuer, the set and
  the document, and one with no issuer is no discovery (no adoption). Origins come from the document
  alone (the status no longer names them); hourly the core reads the issuer and every location and
  takes the newest document that holds, the last good one kept otherwise. Signatures bind to the
  issuer (`proof.Message`), so a newer document moves the API.
- **One default** (`internal/core/discovery/suggested.go`): `https://orpheum.cc`, root keys an empty
  list the owner fills (enrolment refuses it until then, asking nothing). The System page and `pair`
  take it from the core; `serviceDiscoveryUrl` is gone. `TestSuggested_IsTheOnlyShippedSourceThatNamesTheOwnersDomains`
  scans Go, TypeScript, shell, HTML, YAML and TOML outside tests, the browser tests and docs. The
  install script prints the loader its discovery named (`pair`'s `loader:` line); the lab placeholder
  and comments use reserved names.
- **Signed release records** (`discovery/release`, `cmd/release-record`): `{"issuedAt", "latest",
  "locations": [repositories], "releases": {"v0.3.2": {"digest", "security", "summary", "fixedIn"}}}`,
  signed by a root key only, served at `/.well-known/orpheum-release-record` by every discovery; the
  session's `POST /release` is gone. The core reads it at its issuer and locations, verifies against
  its pinned set, and the update command pulls `<location>@<digest>`. `orpheum verify-release` checks
  an image's digest in Go; the install script runs it on `--release-record <file> [--root-keys
  <file>]`, from the previous image on an update. security-updates.md says so.
- **The signing helper** (`cmd/discovery-sign`): root-set (add and remove), delegation, document,
  record, seal, through the ssh-agent (`ssh-add -K` loads a YubiKey's resident key), or `--key-file`.
  It does not run ssh-keygen: starting a process is `execx`'s alone (forbidigo's exec rule), so a
  hand-made `ssh-keygen -Y sign` signature goes through `seal`. Guide: docs/users/discovery-signing.md.

**Owed by the owner:** the three YubiKeys' public keys in `suggested.go`; the install script's default
check (today only with `--release-record`): `scripts/tests/test_install_script.py`'s fake docker
answering `run … verify-release` (a gate file), then the flag made the default; the release workflow's
step running `release-record` (a gate file). **Owed by connect** (a separate task), all from the
public `discovery/` packages: serve `addressdoc.Served` at the issuer's and each location's
`/.well-known/orpheum-discovery` (`addressdoc.WellKnownPath`), the document signed by an online key
under a root key's delegation (`trust.Sign`, `trust.Delegation`) or by a root key, built from its
names file; serve the signed record at `release.WellKnownPath`; verify a core's enrol and session
signatures with `proof.Verify`/`Nonces.Spend` bound to the issuer (`proof.SignedNonce.Issuer`), not
the API's URL; stop naming `clientOrigin`/`loaderOrigin` in the status (the fields are gone from
`discoveryproto.StatusResponse`) and drop `POST /release`; its tests take keys from
`discovery/trust/trusttest`. VQ210 (staging's core by issuer), VQ211 (signing with a YubiKey).

## D393's root key design, built (2026-10-31)

The audit's §3 replaces the root key set, the JSON envelope, the online key's delegation and the
discovery-signed release record of the section above; the rest of it (enrolment by issuer, one Go
file for the suggestion, the domain-name test, the install's closing line) stands.

- **Formats** (`discovery/trust`): the strict line format (header `orpheum-signed <type> <format>`,
  LF lines, keys in order, unknown lines skipped, `!`-critical ones refused, a format number unknown
  refused), a payload and its detached `.sig` of one or more SSH signatures; namespaces
  `orpheum-discovery-root-v1`, `orpheum-discovery-address-v1`, `orpheum-publisher-root-v1`,
  `orpheum-release-v1`, reserved `orpheum-discovery-freshness-v1` and `orpheum-drill-v1`. A root
  statement: `chain`, `id` (none in the genesis, whose SHA-256 in base32 is the id, `od1-`/`op1-`),
  `version`, `issued`, `key <role> <uv|-> <type> <base64> <label>`*, `threshold <role> <n>`*,
  `removed <fingerprint>`* (cumulative), `location`*; a `delegate` line is reserved and ignored (D393
  §9). The address document and release record are the audit's §3.1 lines.
- **Verification** (§3.2): the namespace from the type expected, SHA-512 or SHA-256, the key byte for
  byte one expected, of three types, and for a `uv` key the user-verified flag, checked by Orpheum.
- **Following a chain** (§3.4): the next version by an everyday key when only the everyday tier
  changes, else by a recovery key; any later version, skipping, by a recovery key alone; removed keys
  stay named; a leaving signer has the new set sign too; two statements of one version refused unless
  one is a recovery key's, a later recovery skip resolving it; a statement differing from one accepted
  is a conflict said. Every row of §3.6 is a test (`TestRotation_*`).
- **The core** (§3.3, §3.5, §3.8): `trust-discovery` and `trust-publisher`, statements as received,
  checked again at each start; enrolment by issuer and identity (`POST /system/discovery/identify`
  shows it, the admin confirms; the suggested one from the compiled genesis); every place used in the
  past year asked hourly, floors `(root version, sequence)`, equivocation and changed digests refused
  and said, expiry warned; `caught-up` per run; the heartbeat's `rootVersion` and `rootHash` (F17);
  signatures bound to the identity (F14). The publisher root's genesis is compiled in
  (`suggested.go`, empty until the ceremony: a release build then reads no record, and says so).
- **Automatic installs wait 24 hours** from first sight (`Release.MayInstallAutomatically`); Part C
  is not built, and security-updates.md's Part C says it must ask the core.
- **The tools:** `cmd/discovery-sign` (genesis, root, address, drill, check, publish, bootstrap; it
  prints the `ssh-keygen -Y sign` command rather than running it, since starting a process is
  `execx`'s alone, and never uses an agent, F16), `cmd/discovery-watch` (every signature at every
  place against the ledger), `cmd/release-record` (the line format, `--id`, `--root-version`,
  `--pull`). The install verifies before it runs anything through the bootstrap `discovery-sign
  bootstrap` writes (§3.9); `orpheum verify-release` and `install.sh --release-record` are gone.

**D394 built (2026-10-31):** the forbidigo exclusion letting `cmd/discovery-sign/keygen.go` alone run
`ssh-keygen`, the release workflow's `release-record` step (VQ231), the guided
`ceremony`, `sign-release` and `test-key`, suspend and resume in the root format,
the guided `suspend`, `resume`, `add` and `remove`, the address document signed again when
its signer stops counting, and the owner's guide in plain words. Staging's own
software chain was made with the tool on 2026-10-31 (issuer `https://orpheum.dev`, identity
`od1-npmxozq3…`): records in `/yoloai/files/orpheum-security/staging`, keys in
`/yoloai/files/orpheum-staging-keys`, published into connect's `.staging/published`. Its address
document names D390's planned staging addresses (`api.orpheum.dev`, `account.orpheum.dev`,
`{core}.orpheum-client-test.com`), which no DNS serves yet: staging cores enrol with it only after
the move to `orpheum.dev` (D390 §5). The owner confirmed those addresses (2026-10-31).

**Owed by the owner:** the day-one ceremony (VQ211) and the genesis statements in `suggested.go`;
`-published=/published` and its read-only mount in production's compose file. On the Mac and a real
YubiKey, unconfirmed: the Secure Enclave provider's flags, `-O user=`'s spelling, `ssh-keygen -K`
getting a stub back. **Owed by connect:** see the batch report.

**Next batch (the owner's Mac, 2026-11-01):** `test-key` failed on the Mac: its `ssh-keygen -t ecdsa-sk -w
/usr/lib/ssh-keychain.dylib` refuses to enrol a key ("requested feature not supported"; idiosyncrasies,
"macOS's ssh-keychain.dylib cannot enrol a key"). An agent on the Mac confirmed the route that works
(`sc_auth create-ctk-identity -k p-256-ne -t bio`, then `ssh-keygen -w … -K`), and that its signatures
carry user presence but **not** the user-verified flag (flags 0x21), with the application always `ssh:`.
So the Mac cannot be a key D393 §3 requires to verify its user: building the `mac` kind on that route
would mean listing it without the requirement, trusting Touch ID no core can check. That is the
owner's decision, asked before anything is built. The ceremony goes ahead with the YubiKeys alone.
The owner, 2026-11-01: no key without a second factor a core can check, so the Mac stays out; a
YubiKey Bio (its fingerprint sets the hardware-signed user-verified flag) is the way to fingerprint
signing, unconfirmed on a real one. The owner holds three YubiKeys, so the ceremony makes one everyday
key (`e1`) and two recovery keys (`r1`, `r2`); a second everyday key is added later with `add`, signed by a
recovery key (below).

**This batch (the owner, 2026-11-01, "I don't want an everyday key to have that power"; "Suspend only"):**
as built, an everyday key could sign a root statement adding, suspending or removing an everyday key. Now
the only change to the set an everyday key may sign is suspending another everyday key; adding, removing,
re-marking, thresholds and locations take a recovery key. **Done: D395** (amending D393 §1, D394 §4
and §7). The rule lives in the code cores run (`discovery/trust`, `judgeAfter` and `Root.onlySuspends`),
not in the statements, so the ceremony need not wait; no deployed core holds D393's code, so it lands
before the deploy. The rotation tests now suspend with the other everyday key and replace with a recovery
key, `TestFollow_TheTiersRulesHold` refuses an everyday key adding, removing, re-marking or moving the
chain, and the guided `add`/`remove` offer only recovery keys (`rootChange.next`, `changeStanding`). The
root key audit (research, a dated record) is left as it was; D395 §1 says how its §3.6 rows 1–3 change.
Still to do: the ceremony still asks whether a Mac is an everyday key, and `test-key` and the `mac` kind
remain (D395 §3 says the Mac is no key): removing them is the next small change, asked of the owner first.
**The production address document (the ceremony, 2026-11-01):** issuer and location
`https://orpheum.cc`, as `suggested.go` compiles them into every core (D391 §7); name `Orpheum`; the
API unmoved at `https://api.orpheum-app.com/core/v1` and `/client/v1` (D390 §4); the loader still
`https://app.orpheum-app.com`, accounts `https://account.orpheum-app.com` and cores
`https://{core}.orpheum-client.com`, as production connect serves them today, a new document (an
everyday key's) moving them when D390's move happens; homepage `https://orpheum.mov` (D390 §6). On
2026-11-01 neither `orpheum.cc` nor `orpheum.mov` resolved, so **before the deploy the owner points
`orpheum.cc` at production connect** (Cloudflare zone and tunnel hostname), which serves the published
directory at `/.well-known/orpheum-discovery`; until then no core can enrol with the suggested issuer.
The ceremony's address defaults (`addressDefaults`, each field the issuer plus a path) fit no real
deployment; offering the paid service's addresses instead is a small follow-up.
**Next batch, today (the owner, 2026-11-01: "I actually want to move to the new URLs now. It can be
next batch, but I want this move to the new URLs done today"):** D390's move, in its §8 order: the
relying-party setting and mail hygiene, staging onto `orpheum.dev`, then production's app at
`orpheum.cc` and accounts at `account.orpheum.cc` (the API stays `api.orpheum-app.com`), mail from
`noreply@orpheum.cc`, the old loader's retirement and the redirects, the website at `orpheum.mov`. Owed
by the owner: the Cloudflare zones and tunnel hostnames, mail DNS. The production address document is
therefore signed with the new addresses (loader `https://orpheum.cc`, accounts
`https://account.orpheum.cc`), so it needs no re-signing after the move, and the deploy follows the move.
The owner asked (2026-11-01) that an everyday key can never suspend itself by a wrong pick in a list. Two
guards hold it already and are kept through the change: the guided tool never offers the key being
suspended as its signer (`chooseSigner`; `guidedchange_test.go`), and a core refuses a statement signed
only by the key it suspends (`ErrNotHeldByNewSet`; `suspend_test.go`).
**The ceremony is done (the owner, 2026-11-01):** run on the Mac with three YubiKeys (`e1`, `r1`, `r2`)
into `~/orpheum-security` and committed there. The sandbox is rebuilt so that `~/orpheum-security` is a
working directory of its own; the staging chain made on 2026-10-31 (`staging/`, an earlier commit) lived in
the shared-files copy and is merged into it, while staging's software keys stay outside every repository
(D394). **Next, in order:** `make check` and one full `make check-pr` on D395 (not yet run);
the genesis statements from `~/orpheum-security`'s ledger pasted into `suggested.go` (the discovery and
the publisher); D390's move above, staging first; then the deploy order (the published directory on the
production host, `-published=/published` in production's compose file, `orpheum.cc` pointed at
connect, connect, then the production NAS).

**Left, small (from the agents' notes):** `TestServe_ThisMachinesPortAdministersWhereTheHousesPortDoesNot` can collide on a
port when runs overlap; `test-key` leaves its temporary directory (it says where; removing it would need forbidigo's delete rule to allow it, principles §2); the first release in a record
keeps no security note; each signing attempt's copy stays under `ledger/pending/<name>.parts/`. **Done (2026-11-03):** `test-key` and the `mac` kind are gone (D395 §3), which ends its temporary
directory; the test retries on a taken port. Still open: the first release's security note (no design says what it holds) and
`ledger/pending/*.parts` (**done 2026-11-04:** removed once its signatures are written; the delete rule allows `cmd/discovery-sign/parts.go`, the owner's go). VQ210, VQ211
(rewritten for D393), VQ220 (the bootstrap), VQ221 (the watcher).

## From the production deploy (2026-11-01), next batch (the owner agreed 2026-11-01)

**Done (2026-11-01):** check-pr passed on "refactor(web): reportReloadForNewerClient is reportReloadNote"; connect re-pinned to it (connect an earlier commit, up.sh's
tests an earlier commit); production serves `orpheum.cc` and `account.orpheum.cc` with the ceremony's published
chain; the production NAS runs "refactor(web): reportReloadForNewerClient is reportReloadNote"'s tree, re-enrolled with `orpheum.cc`, realm `karls` (`karl` is refused:
D298 §2 wants 5 to 32 characters). Each household member signs in once with a password on the production NAS itself,
which makes the core's key for the renamed realm; until then the realm's sign-in at `orpheum.cc` is
refused.

- **Connect's up.sh checks `published/` as the `connect` user.** The first tarball kept uid 1000 and 750
  directories; up.sh, checking as root, passed it, and connectd crash-looped with "read the discovery
  chain's genesis: open /published/orpheum/root/1: permission denied", every name answering 502.
- **A realm renamed needs one password sign-in on the core**, which nothing says: up.sh's `realm`
  command and the household's docs say so, or the core makes the new realm's key without it (realm keys
  are per master realm: `RealmKeyOfPerson`, `keepRealmKey`).
- **check-pr took 352 s** on "refactor(web): reportReloadForNewerClient is reportReloadNote", over its 300 s budget (a warning).
- **check-pr takes its lock after web-deps**, so the Stop hook's `npm ci` raced it (a gate, the owner's).
- **Revert-red takes a stored hint naming a deleted test for a broken environment** (a gate bug, the
  owner's): the stale main.tsx hint in `.git/revert-red/known-red` had to be removed by hand.
- **`e2e/discovery.spec.ts:92` flaked once**: "route.fulfill: Fetch response has been disposed".
- **An empty Home tells an admin to add a library** (seen on staging before its libraries were made). **Done already** in the 11-02 batch ("feat(web): an empty Home says how it fills", "an empty Home says how it fills"), found 2026-11-01.
- **The core logged HeadlessChrome as `browser=safari`.**
- **The production NAS logs warnings for setting rows nothing reads** (`prepare_progress_every_seconds`,
  `scan_*_extensions`, `together_*`, …): remove the rows or the warning.
- **An AbortError goes uncaught in the page** (the owner's console, the production NAS, Chrome on the Mac,
  2026-11-01): `Uncaught (in promise) AbortError: signal is aborted without reason at MessagePort`
  in transport-choice's bundle, four times, after a film page's warm-up was dropped. A cancelled
  request's promise is left unhandled; find which and catch the abort.
- **The console calls every line sent to the core's log "a request failed"** (VQ198's run,
  2026-11-01: "Orpheum: a request failed the page froze 2.0 s"): reportFailure's console prefix fits
  failures alone; a freeze report wants its own words. Seen in `page-freezes.ts`, which reports through the SDK's `reportFailure` (`web/packages/sdk/src/problem.ts:133`); the core's own log line reads right.
- **Connect's side of D398** (from the 11-02 batch's item 5, 00393430): at connect's next Orpheum pin,
  `deadEnd` in `internal/clients/offers.go` must pass `asked.PathsRequest` (it does not compile
  otherwise) and log the reason with the source's family taken from CF-Connecting-IP, never the
  address. VQ235 passes on a connect discovery only after that. For the owner: whether connect also
  stores the reason (a migration), whether the System page's count shows causes, and an IPv6-only
  probe name so the page can tell "no IPv6" from "IPv6 got no answer" on more networks.
- **orpheum-ops' README §6a names an old core ID**: the production NAS's core on production is
  `f3k5n8g0ktf2f8bjrd6rs6v6qt` (`c2zd1gwvgx1wmp3hsx7b77y81b` is a stale core of 10-15).
- **`sw.browser.test.ts` hangs under load** (make check, 2026-11-01): "carries the load of a page of the release before" timed out at its 5 s `hungAfterMs` with the machine's load average at about 24 (two agents building). Alone it passes in 0.7 s. Look at why a loaded machine stretches one relayed load past 5 s before widening anything (rule 5).
- **A seek's playback stops again 1 s after it starts** (the owner, Chrome on staging, a film at 29:04, 2026-11-01 14:29 UTC). After the timeline seek, the film started at 1744.0 s once one chunk was loaded (1742.1–1748.9 s), played 1.2 s, then waited 2.1 s with 3.7 s still loaded ahead. The seek's steps show "video flushed from 0.00; audio flushed from 0.00" and "ceiling 0 to 1: stepped up" at the same moment. Likely cause, not yet confirmed: the step up after the seek switched at once, flushing everything, including the chunk that had just started playing. The fix to check: a step up never flushes what is playing.
- **A track switch's cut has a gap a second after the choice** (the owner, same session, at 56:01, 14:31:17 UTC). The 232 ms wait at the choice itself is fine, the owner says, but not a second gap about 1 s later, at the point where the old track hands over to the new one (VQ204's "old language plays on for 1–3 s"). The log shows no stall at the cut, so the gap is in the sound itself at the seam. Options for the owner: cut at once (the gap comes at the choice, which they accept), or keep the delay and make the seam clean.
- **The Stop hook's `make check` keeps no record of how long it ran** (the owner, 2026-11-01: "why is make check taking so long? … we've been waiting over 30 mins this turn"). Only the last log stays, and the hook keeps no start time or length per run, so a slow turn can't be explained after the fact. In that turn, staging was transcoding and the background revert-red probe kept restarting after each of about eight commits (load average 13–24). The proposal: record each run's start, length and load, and say at the start of a run when an FFmpeg job is running ("staging is transcoding; the gate will be slower"), since the owner wants to know so they can stop it. Both are gate changes, the owner's to order.
- **Does the boost's switch have the same gap at its seam as the chosen track had?** (the glitch agent, 2026-11-01, after D400). The boost still switches with `nextAudioTrack`; check by ear on the next device test.
- **A rescan that keeps reading its library as changing says nothing of why** (the stuck rescan, fixed in "fix(identify): an episode its name placed is marked a guess once, not every pass", 2026-11-01: one `MarkGuessedMatch` upsert per pass kept library 2's rescan waiting for hours, logging only "a rescan waits for its library to stop changing"). `filesSayOf` could keep the refused write's error from inside its closure and attach it to `errLibraryKeptChanging`, so the log names the statement and title. No fixture library keeps writing now, so its test needs a seam. *Built (11-05 batch):* the log's `cause` names the refused write (`TestRescan_ALibraryThatKeepsChangingIsLoggedWithTheWriteThatChangesIt`).
- **A confirmed by-name episode placement is marked a guess again** (the same agent, a question under D307 §2). Confirming one clears its `guessed_match` row, but the next pass places the episode by its name again and marks it a guess again. The owner to say whether a confirmation should stick. **The owner, 2026-11-01: "Agreed on D307"** to the lead's proposal: a confirmation sticks; a pass that places the episode at the place confirmed leaves it unmarked, and only a new place is a new guess (as D172 keeps a confirmed film). Next batch, recorded as a decision amending D307 §2.
- **Titles beginning with "The" are filed under T** (the owner, 2026-11-01: "feels weird"; research the same day, from forum and SDK sources). Plex, Jellyfin and Emby skip leading articles in sorting by default, and Kodi has an option. All keep the full title on screen, and each has a per-title sort name. Their article lists are global, mostly English (Plex adds das, der, el, la). Here the sort key is the raw name (`internal/core/identify/text.go:34`, `internal/core/textindex/sortkey.go`), and the letter rail follows the key (`internal/core/library/letters.go`). The NFO's `<sorttitle>` is parsed (`nfo.go`) but never used. `names.go`'s `isArticle`/`withoutArticle` serve only matching. `data-timeliness.md:458` already plans a rail that skips articles, but no decision records it. Proposal for a decision refining D47: key the name without its leading article, from a list per sort locale (en the/a/an; de der/die/das/ein/eine; fr le/la/les/l'/un/une; es el/la/los/las/un/una); an NFO `<sorttitle>` wins; the shown title is unchanged; a name that is only an article stays whole; every `sort_key` row is rebuilt through `rekeyName`. **The owner, 2026-11-01: "Agreed on sorting"**: build it next batch, recorded as a decision refining D47.
- **An episode in Continue Watching had no poster** (the owner, a series' first episode on the production NAS, 2026-11-01). Fixed in "fix(library): an episode in Continue Watching shows its series' poster": its series' poster. To deploy with the next batch.

## The 11-02 batch (the owner agreed 2026-11-01): networking, and the beta made solid

The owner's device checks run alongside, in the order of `/yoloai/files/testing-plan-2026-11-01.md`.

1. **The iPhone's full-screen button** (the owner, 2026-11-01: "The full screen button doesn't work on
   iphone (safari)"). An iPhone has no element full screen (`requestFullscreen` is iPad-only, WebKit
   bug 206854), so `film-fullscreen.ts`'s `fillTheScreen` only fills the window under Safari's bars.
   The button opens the video in iOS's own player (`webkitEnterFullscreen`), as
   `together-viewer.tsx` already does, the two sharing one function; Apple's controls show there
   (the owner: "OK to use iOS's own player").
2. **The LAN origin, a decision first:** the lead writes the D-proposal (the plan's "Reaching the core
   at home" item 1); built once the owner decides. **Proposed (2026-11-01):**
   [lan-origin-2026-11-01.md](lan-origin-2026-11-01.md), waiting on the owner.
3. **WebRTC for Chromium:** that section's items 3–5.
4. **Recovery:** the core and its discovery find each other again in either restart order; a Play
   page gives up its sockets on `pagehide` and reconnects on `pageshow`; Firefox's leftovers (a page
   on a core's direct HTTPS name hears the network's return only from `online`; the direct mode's
   signaller marks no failure `Unreached`). **Found done (2026-11-01):** the first two were built in
   the 10-30 batch: a link left open by a restarted discovery is found dead within about 48 s and
   dialled again, whatever the restart order ("fix(discovery): a link left open by a restarted discovery is found dead within a minute and dialled again"), and the session connection closes its socket
   on `pagehide` and connects again on `pageshow` ("fix(together): a Play page navigated away gives up its session's socket at once", VQ170). Firefox's two leftovers remain.
5. **A page that cannot reach its core says why**, to the discovery and in words (the plan's "Reaching
   production from outside" item 2). The edge tunnel (item 1 there) is not this batch's: see the
   owner's question of 2026-11-01 below.
6. **Playback's start:** the remembered link kept across a deploy; the player choosing its first rung
   before loading anything (the Fire TV's black blip). **Found done (2026-11-01):** both were built before this
   batch was written: the core keeps each device's link in the store (`link_memory`, "feat(player,playback): the link a device remembers is a prior of its estimate, and the core keeps it across restarts"), and
   the production NAS's held device 2's link of 23.6 h before through the 11-01 restart; its three
   `rememberedLinkKbps=0` starts since were devices 31, 33 and 34 at their first playback, new devices
   after the realm change. The first rung by the remembered link is D381 (35822125), VQ176 ticked.
7. **The production deploy's small items** (the section above): HeadlessChrome's browser name, the
   empty Home's hint to an admin, the setting rows nothing reads, the realm rename's note, connect's
   `up.sh` checking `published/` as the connect user, the ops README's core ID.
8. **Gate fixes, the owner's yes (2026-11-01):** check-pr takes its lock before web-deps; revert-red
   tells a stale known-red hint from a broken environment. Not check-pr's 352 s (the owner).

9. **The People page in three sections** (the owner, 2026-11-01, before testing VQ201: "The people page
   is just too messy"), D399:
   - Above the sections, side by side: *Create Role*, *Create Account* and *Invite Someone* (the owner wrote
     "2 buttons" and named three; built as three), each opening a modal dialog with its controls. A new
     invitation opens its detail dialog at once; a new account or role opens nothing.
   - **Invites:** each row shows its admin note, role and date issued. A row opens a dialog with its
     details, the QR code, the link and *Withdraw* at the bottom. "Send another link" is removed.
   - **Accounts:** each row shows name, admin note and role; a row opens that account's page (the
     existing person page), where it is viewed and changed.
   - **Roles:** each row shows name and how many people have it; a row opens a new role page to change
     its permissions and library access, each change taking effect at once with no Save button, and to
     delete the role while no one has it.

**Not this batch:** the cosmetic UI items (the UX rewrite), the decoder-limit codec drop, the
average-bitrate rung, inventory features.

**The owner's question (2026-11-01):** "I don't understand why this requires me to open a tunnel on
the vps. The vps is the paid discovery server, and we can't be opening tunnels to every customer's
cores." Answered: the edge VPS (`198.51.100.139`, orpheum-ops `edge/`) is not the discovery server
(prod-api, `178.84…`); it is the owner's own forwarder for the production NAS, whose DS-Lite line has no IPv4 way
in. No customer's core gets a tunnel (D314: a connection that needs a relay fails, and is counted);
item 5 is the counting. Whether the production NAS uses the edge again is the owner's own choice, not product work.

**The owner's idea (2026-11-01), to be designed later, not the 11-02 batch:** a household may run its
own proxy on its own VPS, which the discovery then names as a way to its core: the service still
carries no one's traffic (D314), but a household behind DS-Lite or CGNAT can give its core an IPv4
way in. The production NAS's edge VPS (orpheum-ops `edge/`) is the test bed when it is designed. The production NAS's own
use of the edge waits until then (the owner: "We'll hold off on the production NAS's edge server for now").

## The 11-03 batch (the owner agreed 2026-11-01): playback you feel, small visible things, the beta's setup

The lead's proposal from the next-batch list above (the owner, 2026-11-01: "Go with your
recommendations"). The owner holds off on the testing plan's sound steps until this batch changes them.

1. **A seek's playback stops again 1 s after it starts** (a film at 29:04). Found 2026-11-01 in
   the 11-02 batch already: "fix(player): a seek's report says where each flush ends and how old each choice is" showed the step up came 501 s before the seek and the flushes were
   hls.js trimming the back buffer, so neither caused the wait. The cause is still unknown (the sound
   running out, or hls.js's 2 s wait before nudging over a hole); VQ236's next report, with every
   `audioBuffered` range, tells them apart. Nothing to build until then.
2. **A track switch's second gap, at the old track's seam.** Found 2026-11-01 to be in the 11-02 batch
   already: "fix(player): another audio track chosen cuts in at the choice, not a second later with a gap" (D400) cuts a chosen track in at the choice, waiting on VQ237. The boost still
   switches late and likely has the same seam (hls.js writes the new sound over sound Chrome is
   already decoding, `audio-stream-controller.ts`); cutting it at once froze the picture 2.2 s at the
   top quality (2026-10-29), and a clean seam needs hls.js patched or an audio controller of our own,
   a dependency decision. The owner's call after VQ237.
3. **The uncaught AbortError** after a film page's warm-up is dropped.
4. **Titles sort without their leading article**: D402, refining D47 ("feat(library): titles sort without their leading article (D402)"), as agreed above.
5. **A confirmed episode placement sticks**: D401, amending D307 §2, as agreed above.
6. **An empty Home tells an admin to add a library**: done already, in the 11-02 batch ("feat(web): an empty Home says how it fills").
7. **A page's freeze has its own console words**, not "a request failed".
8. **The Continue Watching poster** ("fix(library): an episode in Continue Watching shows its series' poster", verified on staging by the owner) ships with it.
9. **Connect's up.sh checks `published/` as the `connect` user** (orpheum-connect). **Done already** in connect an earlier commit (found 2026-11-01).
10. **A renamed realm's one password sign-in** is said where it is needed, or made unneeded. It cannot be made unneeded: the key comes from the password, which the core keeps only as a hash (D297 §3). It is now said in up.sh's `realm` usage and orpheum-ops' README §6a (connect an earlier commit), and in `docs/users/setup-problems.md` for the household.

End: one check-pr, the owner's go, the production NAS. Quick visible fixes go to staging for the owner as they
land. **Not this batch:** connect's side of D398 (at its next pin), the gate items, the ops and logging
items above.

## The 11-04 batch (the owner, 2026-11-01): from VQ201 and the night's testing

The owner, 2026-11-01, going to bed: "Maybe you should finish this batch and start another one
overnight", with VQ201 passed and these comments. No the production NAS release is wanted soon.

1. **A redeemed invitation leaves the People page** (the owner: "When an invitation is redeemed, it
   should be removed from the people page"). Its account is in Accounts already.
2. **A role opens in a dialog, not a page, the same dialog creating and editing it** (the owner: "On
   second thought, the role info should be a popup rather than a page. It should be the same dialog
   for creating and editing a role"). Amends D399's role page.
3. **A series nobody has started plays season 1 first; its specials are optional** (the owner, of a
   series: it "shows 'Play S0E0'. It should always start at season 1, leaving the specials
   optional"). Built in "fix(library): a series nobody has started plays season 1 first, its
   specials optional": a special is Next Up only while its person is partway through it, and
   finishing one does not move their place.
4. **An episode's sound is out of sync, on staging and on the production NAS** (the owner, 2026-11-01).
   Folded in as seriously hurting use. The file is an episode's AVI: XviD
   with packed B-frames (most video packets carry no pts) and CBR MP3 in AVI, both starting at 0 and
   both lasting 1797 s by their own counts. Not yet known: the offset's size, whether it grows, and
   whether the source is off in other players.

End: one check-pr. Quick visible fixes go to staging for the owner as they land.

## The owner's comments of 2026-11-02

1. **A letter jump puts the letter's first title at the top** (the owner: "When jumping to a letter
   on a listing, it should aspire to jump such that the first entry of that letter is at the top of
   the page"). Built in "fix(web): a letter jump shows the letter's first title at the top, loading what the page needs below it", a quick fix on staging: where the letter's first title was in the
   last page loaded, the page ended too soon below it to scroll it up, and it stayed low (the owner's film
   at 693 px of 1080); the jump now loads the next page and shows it at the top again. A title near
   the list's very end still stops where the end allows.
2. **A film has no sound** (the owner: "I think the file is damaged ... it would be great if
   orpheum could compensate for that"). The file, a 720p MP4, holds no sound at
   all: a fragmented MP4 whose one track is H.264 video, its 1022 fragments all video (579 MB at
   about 860 kb/s), as a video-only DASH download whose sound part was never merged in. Nothing is
   there to recover. It is the only file without sound in the sandbox's copy of the library.
   **Next batch (the owner, 2026-11-02: "We don't need to fold the [film's] sound thing into this
   batch, but I do agree that videos without sound should be included in the list of problem
   films"):** a video with no sound track is listed among the problem films. The note on the film's
   page and its player, proposed beside it, was not taken up.
3. **The letter rail never scrolls** (the owner: "When I scroll to the bottom of a list, the letter
   rail starts to scroll as well. It should never scroll"). Built in "fix(web): the alphabet rail never scrolls, at the list's end too" and "fix(web): the shell's notes over a list keep clear of its fixed alphabet rail", quick
   fixes on staging: the rail is fixed to the window rather than sticky in the layout, and the
   shell's notes over the list stop short of its gutter.
4. **A film whose name has an 'and' is found** (the owner: its name does not match its IMDb id). Built in
   "fix(identify): a name's 'and' is also searched as '&', and its '&' as 'and'": TMDB's search finds its name with '&' and not with 'and', and no spelling tried after
   a failed search swapped the two; one now does, both ways.
5. **A film of the owner's is the well-known one of its name, not a Korean film of 2014** (the
   owner, 2026-11-02). The file, a 148.8-minute cut against TMDB's 137, contradicted the well-known
   film's runtime, and TMDB knows no runtime of the 2014 film, so the unknown ranked over the
   contradicted. An interim fix in "fix(identify): with no year, an unknown runtime does not lift a
   film's candidate over the oldest": with no year, an unknown runtime ranks with the contradicted.
   **Next batch (the owner agreed, 2026-11-02), a decision amending D365:** a name with no year was
   enough for whoever named it, so the well-known title is the likely one. With no year, in order:
   1. A candidate whose original title matches the name wins a tie over one matched only by a
      translated title; it never knocks a candidate out (a film of the owner's is named in English,
      the original German).
   2. An unknown runtime counts as a contradicting one, with a year too.
   3. TMDB's vote count (not its daily popularity score) decides, but only by a wide margin (10×).
   4. Runtime fit, in tiers: a close fit (a few minutes) over an edition's fit (the file up to about
      30% longer, more where the name says Extended, Director's Cut, Special Edition or Unrated)
      over a contradiction. The close tier keeps remakes of near lengths apart (Sabrina's 1954 at
      113 minutes would otherwise fit the 1995's 127-minute file as a longer cut).
   5. The oldest.

   A series: every season and episode number on disk must exist at the provider (missing ones do
   not count against it); where the files carry episode names, names wildly unlike the provider's
   count strongly against it. A match is not re-ranked when only the vote counts drift, and a close
   call between the top two is flagged for checking. The test with no year, Alcazar (a stand-in for
   a Disney film: 1992's against the 2019 remake), gives the remake 15,000 votes and Disney's none;
   its votes become near each other's, as the real films' are, so the oldest still wins.
   **Built (D412), the films' rules:** the original name settles only what the votes and the fit
   leave tied (D412 §6 says why), and the series' rules wait for their own change.
6. **A DVD image fails to seek past 59 minutes** (found by the agent running VQ73, 2026-11-02;
   folded into this batch as a bug that seriously hurts using the app). The owner's concert film's
   DVD title starts its clock again at 0 at 1:28:39, and FFmpeg, seeking a program stream by its
   timestamps, landed in the wrong half or at the stream's end. Built: the node finds where a DVD
   title's clock starts again from its navigation packs and serves the title restamped onto one clock
   (D404, amending D350 §3). Checked on the real disc: seeks to 3000, 4432, 5330 and 8000 s land
   within a frame, and a transcode across the restart runs clean. VQ73's seek is re-run on staging.
   Re-run on staging in Chrome: seeks to 1:13:55 and 1:50:49 play. The owner asked for research on
   what others do (`design/research/dvd-playback-2026-11-02.md`); its gaps, checking every VOBU join
   and the sound at a join, are proposed to the owner, not started.
7. **Fixed in this batch (found by the agent running VQ11, 2026-11-02):** a refused OpenSubtitles
   login said "Something went wrong on the server", as OpenSubtitles answers it 400. VQ11 itself waits
   for the account's username (the one given is an email address, which OpenSubtitles refuses).
8. **Next batch (found by the agent running VQ50, 2026-11-02):** a film measured while it plays says
   "Its loudness is not measured yet" once measuring ends, and levels nothing until it is played again:
   the player learns the level only when it starts, and nothing asks for it again. VQ50 expects the
   switch to say within minutes that the film was raised or lowered. And the wait said "about 55
   minutes" for a read-through that began 15 s later, as the playing film's moved ahead of the 17 queued.
9. **Next batch (found by the agent running VQ238, 2026-11-02):** a role one person holds says
   "1 people" on the People page (`roles.holders` has no singular form).
10. **DVD clocks (the owner, 2026-11-02, "yes go ahead" to the research's proposals):** D405, a DVD
    title's clock checked at every VOBU with a frame's slack, is **done** in this batch. **Next
    batch:** the sound at a join (D405 §4): drop an AC-3 frame that repeats or is cut short where the
    clock was restamped, as FFmpeg's `dvdvideo` demuxer does.
11. **Fixed in this batch (found by the agent running VQ61 on the Fire TV, 2026-11-02):** a series
    opened from far down the Series list opened scrolled down, its name hidden ("fix(web): a series opens at its top, its row of seasons scrolled sideways alone"); and OK on
    the video opened the hidden player overlay with nothing focused, so OK never paused and no arrow
    reached its controls ("fix(web): OK on a television's hidden player overlay puts focus on play").
12. **Fixed in this batch (found running VQ61; the owner, 2026-11-02: "Yes put that in"):** Back
    from a film opened from Films' or Series' search showed the whole list again: the search and the
    sort were held in the page (`browse.tsx`), not in its address as the Libraries page's are, so the
    history entry did not keep them, and on a TV a search typed by the remote was lost after looking
    at one result. Now `/films` and `/series` carry `sort`, `order` and `query` as `/browse` does.
13. **Next batch (found running VQ61):** the arrows' search prefers a control in line with the press
    over a nearer one beside it, so some are reached only the other way: Down from *‹ Series* goes to
    the season row past *Play S5E1* and *Mark all … as watched*; Down from the banner goes past Play
    to *Mark Season 5 as watched*; Down from This device's Rename goes past the game controller's
    choices to the account link; Right at the end of the series page's buttons or of Continue Watching
    jumps into the banner; Up from the banner's Menu moves sideways to *Cast to a device*. And with
    the film paused, the player's first Back does nothing visible, as the whole overlay stays while
    paused; the second leaves.
14. **This batch, fixed (found running VQ69):** an episode stood a frame short of its end for good,
    never ended, and no next episode came: hls.js's end check misreads a hole behind the playhead
    (idiosyncrasies.md, "hls.js never ends a stream with a hole behind the playhead"); the player now
    ends the stream itself ("fix(player): an episode with a hole behind the playhead reaches its end", "fix(player): a video stalled at its end while seeking is ended too"). **Next batch:** the hole was ours. An
    episode's (file 5674) chunk 230, listed from 1280.785 s where 229 ends, loaded from 1280.826 s with
    video from 1280.868 s, and later chunks sat 42–83 ms off the playlist: a chunk that starts a frame
    or two late. Find why in the node's chunking (the segment muxer's stop, dts2pts) and close the
    hole at the join. **11-05 batch, fixed:** not a late start: file 5674 is HEVC, open GOPs, and
    FFmpeg's copy begun at a keyframe crushed the times of the pictures shown before it
    (idiosyncrasies.md, "A copy begun at an open GOP's keyframe…"); a copied picture's run is now
    led in from the chunk before, as a sound's is (`MakeChunks.LeadInMs`, protocol 58).
15. **A Watch Together guest in Berlin could not reach the production NAS** (the owner, 2026-11-02; a test of how
    voice and playback fare on her very bad home connection). The production NAS's core log, 14:24–14:26 UTC:
    - **This batch:** from her IPv6 network (`3fff:2455:8119:5200::/56`, likely her Wi-Fi) the page
      connected twice by a punched IPv6 path (363 and 463 ms), the core held each, and each closed
      about 100 ms later with no request and no sign-in. The path works; the page dropped it. **Not yet
      found.** A first guess, a browser with no service worker (Firefox's private window), was
      wrong: she used Safari in an ordinary tab (the owner, 2026-11-02). That case fails the same
      way and is fixed ("fix(web): a browser with no service worker is told it cannot play, not that its network failed"). Playwright's WebKit joins on staging; next, the owner's iPhone in
      Safari against prod, as a guest.
    - **Her second try, on staging (16:46–16:51 UTC):** she opened the link from Telegram, whose
      built-in browser runs no service worker: the page said "This browser can't play from the
      server", and the core logged the connection held and ended after 92 ms with no request, the
      same signature as the first try's. A cause that fits the first try too, not confirmed. In
      Safari she joined. The voice call failed 13 times over 90 s (each about 5 s after "accepted")
      before it connected at 16:49:15, then held at about 35 ms with 1 packet lost; her core
      connections all ended at 16:48:04 after 100 s, their send windows down to one packet, and the
      page reconnected; her video stopped twice "hidden" (Safari in the background); she left by
      Leave at 16:51:17, the call still healthy (her earphones' battery ran out). **This batch:** the
      no-service-worker page tells a page inside an app to open the link in Safari or Chrome, with
      the link to copy. **Next batch:** why the first voice call takes 90 s to connect; what ended
      her connections at 16:48:04.
    - **Why the voice call took 90 s (found and fixed 2026-11-02, D406; device check VQ241):** every failed try was the
      owner's browser failing the connection 5.0 s after "accepted"; the try that connected came 5 s
      after her microphone first opened (16:49:10.020), and connected in 143 ms. Staging and prod
      run with no relay, so `GET /together/{id}/ice` gives no ICE servers, not even STUN. A page with
      no STUN server and no microphone permission offers only an mDNS `.local` name, which no one
      outside its network can resolve. In the sandbox, WebKit, Chromium and Firefox each did
      exactly that, and each added its public address once given `stun:stun.cloudflare.com:3478`.
      So a listener who has not pressed talk cannot be reached; the owner's home firewall drops her
      checks, since nothing went out to her first. **Fixed (D406, the owner: "yes, use your
      recommendation for STUN"):** the core's `/together/{id}/ice` hands its own STUN servers and its
      discovery's before the relay's, relay or not. The discovery's are Cloudflare's today
      (`connectd -stun`), so Cloudflare sees members' public addresses until Connect runs its own.
    - **What ended her connections at 16:48:04 (found 2026-11-02):** her side went quiet, not the
      core. Her last message was at 16:47:24; the core ended both connections, with SCTP's window
      down to one packet, some 30–40 s later, about ICE's consent timeout. The owner's Firefox on
      Android did the same at 16:48:02.8 (hidden), its connections ending at 16:48:33.1. She
      reconnected at 16:48:22 and was hidden 1 s later, so the likeliest cause is Safari in the
      background, frozen before its "hidden" note went out; a network gap of her bad connection
      fits too. The core's "rtc connection ended" names no cause; one that did (ICE failed, the
      browser closed it) would tell these apart. *Built (11-05 batch):* the line's `cause`.
    - From her IPv4-only network (`198.51.100.108`, likely LTE, no IPv6 candidate) every pair failed
      with nothing sent or received: the house is DS-Lite with no IPv4 way in and the beta has no relay
      (as "Reaching production from outside" above).
    - **Next batch:** the core's port mapping asks Docker's bridge gateway (`pcp: the router at
      172.18.0.1:5351 … connection refused`; `upnp: no UPnP router answered`), never the router, so in
      the published compose setup it cannot map for any household. Find the gateway past the bridge,
      or let the admin name the router.
    - **To design and decide later (the owner: "This will be something to design and decide over
      later"):** an IPv4 way in for houses like this one: (a) a relay on a VPS the user supplies;
      (b) possibly a relay through the paid discovery, which has potential legal issues.
16. **Next batch (the owner, 2026-11-02): the screen locked during a film.** "I was playing a movie on
    firefox in linux mint, fullscreen. It suddenly got very choppy, and when I got out of fullscreen I
    noticed that linux mint had gone to the lock screen while I was watching a movie." The player holds
    a screen wake lock already: `keepScreenAwake` (`packages/player/src/wake.ts`, D287, "fix(together): a phone's screen locking no longer pauses its group, and a playing film keeps the screen awake"), held
    while the video plays on a shown page and asked again when the page is shown. The lead's first
    reading here, that the client asked `navigator.wakeLock` nothing, was wrong: it searched the app
    and not the player package. So the lock was asked for, or the page could not ask: the API exists
    only in a secure context, so a page opened at a plain-http LAN address holds none. Firefox on
    Linux turns both a page's lock and its own "video-playing" lock into one desktop inhibit, and
    that is known to fail: Mozilla bug 1935914 (Linux Mint 21.3, Xfce, Firefox 128, the screen slept
    during a full-screen video until Firefox was restarted), and the labwc and Ubuntu reports of the
    inhibit going to an interface the desktop does not honour.
    **To find which:** the address the film was opened at (https or not), and Firefox started from a
    terminal as `MOZ_LOG="LinuxWakeLock:5" firefox`, a film played full screen past the lock's
    timeout: the log says whether a lock was asked and by which interface it went. If Firefox's
    inhibit fails, the page cannot fix it, and it goes into `idiosyncrasies.md` with the way around
    (Cinnamon's own inhibit applet). The choppiness is to be checked once the lock no longer comes,
    as the locker's compositing may be its cause.
    **Found (the owner's test, 2026-11-02, staging, https):** the desktop is MATE, not Cinnamon
    (`systemd-inhibit --list`: `mate-power-manager`, `mate-screensaver`). Firefox's log shows the
    page's lock and its own taken through the desktop portal and held throughout, yet at a 5-minute
    timeout the screen blanked while the sound played on: MATE's screensaver does not heed the
    portal's inhibit. Not ours to fix; in `idiosyncrasies.md` with the way around (the screensaver's
    idle activation off while watching). **Closed**, but for the choppiness, to be looked at if it
    comes again with the screensaver off.
17. **Next batch (the owner, 2026-11-02): fast-forward and rewind do nothing in Silk's full screen.**
    "I reopend silk browser on fire tv, which was already on a play page with video player. I
    navigated to the play button, pressed select, then navigated to the fullscreen button and pressed
    select to bring it to full screen. Now when I press fastforward or rewind, they do nothing. Maybe
    because of where the focus is?" To check: which element holds focus once the full-screen button
    is pressed, and whether the remote's media keys reach the page's key handler then.
    **Not reproduced (the lead, 2026-11-02, on staging, Silk 138, file 241):** the owner's session
    was on prod (file 309, 15:29), whose build has the same key handling, full screen and controls as
    staging's. The lead repeated the owner's steps over adb: Silk reopened on the paused play page, the
    D-pad to Play, Select, to Full screen, Select; then fast forward and rewind (keycodes 90 and 89),
    sent as the remote's sources (keyboard and D-pad: the remote, WOBLE_INPUT_DEVICE, is both). Every
    press moved the film, with focus on the video, on Pause or on "Leave full screen". Two things seen
    on the way, for the next batch: once the film plays, the bar can hide between presses, and the
    D-pad's Right then seeks the film rather than reaching Full screen; and a fast forward sent as a
    gamepad's key left the film paused (a controller, not the remote). **Next:** the owner tries again
    with the remote, and if it happens, leaves the TV as it is and says so: the page's focus and full
    screen can then be read over adb as they are.
    **Fixed by the overlay (D407, 2026-11-02; plans/player-overlay.md step 5, VQ243):** the bar's 5 s
    hide is gone, and whether the overlay shows decides what Right does, so Right on a shown overlay
    always walks to ⤢. Two caveats stay: Silk never delivers Rewind or Fast forward to the page
    (research §5.1), so "FF did nothing" cannot be fixed in the page; and while playing, the
    overlay's 3 s hide can still change what Right does between presses (paused, it stays).

## Staging's Connect: an account of the lead's own (the owner, 2026-11-03), next batch

The lead cannot test staging's Connect without using the owner's account, and a passkey lives on the
device that made it, so neither can use the other's. As on the core (`admin` is the owner's,
`lead-tests` the lead's, agent-failures A50), the lead gets an account of its own, made by an
operator's invitation, its passkey a virtual authenticator's kept in the sandbox's cache. What stops
it today is mail: making an account and resetting a password send a link, staging sends real mail
(Scaleway, `orpheum-connect/deploy/staging/compose.yaml`), and the lead has no mailbox. **The fix the
owner agreed ("the email fix sounds good"):** staging's connectd writes mail for one reserved test
domain to a file the lead reads, instead of sending it; every other address is mailed as now, and
production never turns it on. A change in orpheum-connect's mailer (`internal/mail/mail.go`), S.
The owner's account and password stay as they are; starting staging's Connect afresh is done together
with the owner.

## The scanner reads a year out of a series' name (the owner, 2026-11-03), next batch

"Iron Ledger 1992: The Iron Ledger Story" (an invented name) is taken for a series named "Iron
Ledger" from
1992: the scanner reads the number in its name as the year. The owner: "the scanner likely reads
1992 as the year of a series '[name]', but it's actually '[name] 1992: [the rest]'". To
look at: when a number like a year is part of the title (with the name before and after it, or with
no match for the shortened name, or a year far from the files' own dates), the whole name is
searched too. Not yet seen on staging; the folder's exact name is to be found first.

**Built (2026-11-03), the parse only:** the owner's paths are shaped `Iron Ledger 1992/Iron Ledger
1992 - The Iron Ledger Story (2020) S01 Hindi (1080p WEBRip x265 10bit) -
[Musafirboy]/Iron.Ledger.1992.The.Iron. Ledger.Story.S01E01….mkv`. A year ending a series' folder's
name, not in brackets, is now part of the name where a season pack's folder or an episode's file
beneath it carries on past it with more of the name; that name is the series', with its own later
year (2020) if it gives one (`seriesName`, `filename.go`). The fallbacks for a name nothing beneath
carries on (no match for the shortened name, a year far from the files' dates) are not built.

## A reload keeps the older client after a deploy (the owner, 2026-11-03), next batch

After a staging deploy ("feat(web): the overlay hides when idle while playing, however it was shown (D411)", D411), the owner's tab still ran the client from before it: a
plain reload of the Play page did not bring the new one; navigating away and back did. "Simply
reloading the page didn't reset its state sufficiently." Staging's page is `Cache-Control:
no-cache` and its scripts are named by their hash, so the browser's own cache is not the cause on
its face; to look at: the service worker's answers to a navigation and the loader's cache
(`sw.ts`, `loaderCache`), and when `watchForNewerClient` (client-main.tsx) notices a newer client.
Not yet reproduced; it makes every deploy's test unreliable until it is understood.

**Tried (the lead, 2026-11-03):** Chrome 156 on Linux, through orpheum.dev's loader with its
service worker, a Play page held open across `./staging quick`: the first plain reload ran the new
client (`index-Tn3tmHJe.js` to `index-CylJ3mgd.js`), as did two more and a navigation. Not seen
there. The owner's was Firefox (2026-11-03). Playwright's Firefox (build 1543) on Linux, the same way, reloading every
6 s through `./staging quick` and after it: each reload ran the old client until the core restarted
and the new one (`index-Dsb0GqG2.js`) from the first reload after, as did a navigation. Not seen
there either. The owner's tab was on orpheum.dev's client origin, under the loader and its
service worker, as always unless they say otherwise (2026-11-03), the path both tries took. Left
open until it is seen again; the owner reports it if it is, and `about:serviceworkers` as it
happens would narrow it.

**Seen again, on prod (the owner, 2026-11-03), across a Connect deploy:** the owner's iPhone
(Safari, iOS 18.5) opened orpheum.cc about three minutes after prod's Connect went from
connect-production-9cbe6f0-d35c68e1 to the "docs(orders): the 11-05 batch, a beta that holds up for other households" build (16:52 UTC). The home page came up and
the page chose the core's LAN name (`over=http`), but none of its media reached the core: the
playlist of the film it played answered 404 three times, as orpheum.cc itself answers that path,
and the production NAS's core logged no request for it; each poster of the Movies library said "No poster",
as orpheum.cc answers an image path with its page. So the service worker the page ran did not
carry its media loads to the core, and they went to the client origin. After the owner closed the
tab and opened it again, it played and showed its posters. A tab opened across a change of the
loader's worker is the case to reproduce (a WebKit page held open across a staging Connect deploy).

**Corrected (the lead, 2026-11-03, after reproducing):** no worker changed: `sw.js` is
byte-identical in "refactor(web): reportReloadForNewerClient is reportReloadNote"'s build and "docs(orders): the 11-05 batch, a beta that holds up for other households"'s, so the deploy swapped only the loader. And no tab
was held across it: the core logged a session begun at 16:55:37 and the playback with
`pageStarts=1`, a freshly opened page. The worker answers the loader's own page and files as kept
and fetches them again behind, so the first page opened after a Connect deploy runs the old loader
with the core's new client, and the next the new loader: a fit for "closing and reopening fixed
it", though the loader's code changed between the two builds only in its `noteStep` words. Not
reproduced: a WebKit page in the sandbox held open across a staging Connect deploy from "refactor(web): reportReloadForNewerClient is reportReloadNote"'s
client to "docs(orders): the 11-05 batch, a beta that holds up for other households"'s, its worker updated, then reloaded, carried every poster over WebRTC. The
sandbox cannot take the iPhone's path: the core offers its LAN name only to a device proven at home
(`directOffered=0 lanOffered=0`), and only that path failed (the owner's Firefox, over WebRTC, opened
a page at 16:53 and played). So a device at home reproduces it: staging's Connect switched between
the two clients while the iPhone opens a page after each.

## A leaving page's report always arrives (the owner, 2026-11-03), next batch

A report sent as the page goes travels with `keepalive`, which the browser caps at 64 KiB of body;
one larger (a long diagnosis) is sent without it and may be cancelled as the tab closes ("fix(player): the last position survives a page closing",
`keepaliveBodyMost` in `web/apps/web/src/play-state.ts`). The owner: "Maybe as a future enhancement,
we always make sure we have a smaller report that's guaranteed to make it, and then also
optimistically put the larger report just in case? Also gzipping might help? There are also likely
more efficient ways to send the data (or data that we don't actually have to send)." To weigh: a
small report (position, the leaving event) always under the cap, then the full one optimistically;
compressing the body (`CompressionStream`, and the core taking `Content-Encoding: gzip`); and what a
report carries that the core does not use or could have more compactly.

## The 11-05 batch (the owner agreed 2026-11-03, "yes, as proposed"): a beta that holds up for other households

After the prod deploy of the 11-03 work. First, the older "next batch" sections above (10-28 to
11-01) are read for what is still open, and anything that belongs here is brought to the owner.

**Then the stale client after a deploy** ("A reload keeps the older client after a deploy",
above; folded in by the owner, 2026-11-03, "yes agreed"): a beta household's open tab would stop
loading media at every Connect deploy, with no word, until it is closed. Staging's Connect is first
brought to prod's build, and the case reproduced in WebKit with a page held open across a staging
Connect deploy; then fixed, with a test failing on revert.

1. **The core's port mapping asks the router, not Docker's bridge** (item 15 of the owner's comments
   of 2026-11-02): find the gateway past the bridge, or let the admin name the router.
2. **The §28 review's S2, L1, L2 and D1**
   ([messages-get-lost-audit-2026-11-03.md](../research/messages-get-lost-audit-2026-11-03.md);
   toolkit.md's next batch): "Reconnecting…" on a group's buttons, the last position sent as a page
   closes, a playback report sent again under its own `reportSeq`, Cast's device list shown as
   reconnecting.
3. **Core and node record their own CPU and memory use** (toolkit.md's next batch), shown on the
   Diagnostics page beside what was running.
4. **The hole at a chunk's join** (item 14): a chunk starting a frame or two late, file
   5674; found in the node's chunking and closed.
5. **A loudness measured while the film plays is taken up** without playing it again, and the wait
   says the right time (item 8).
6. **A DVD's sound at a join** (D405 §4, item 10): the repeated or cut-short AC-3 frame dropped.
7. **A name with no year matches the well-known title** (the D365 amendment of item 5), and **the
   scanner reads no year out of a series' name** ("Iron Ledger 1992", above).
8. **Small:** a video with no sound is listed among the problem films (item 2); "1 people" (item 9).
9. **The lead's own account on staging's Connect** ("Staging's Connect", above): mail for a reserved
   test domain written to a file; orpheum-connect's mailer. **Built 2026-11-04** (orpheum-connect, an earlier commit; staging
   redeployed): `-test-mail-domain=lead.test` writes that domain's mail to `.staging/connect-data/lead-mail/`;
   the lead's invitation (staging invitation 2) is redeemed (2026-11-04): `lead@lead.test`, realm `leadtest`,
   its mail verified from that folder and a virtual authenticator's passkey added, which signs in alone from
   a fresh browser. Its password and passkey stay in the sandbox's cache. **Done.**
10. **A Chromecast's first test away from home** (the owner, 2026-11-03: "let's slip initial
    chromecast support into this batch", choosing the test receiver first): the owner tests a
    Chromecast 3rd gen and a TV's own Cast in Berlin. The lab's receiver is served publicly by
    Connect (staging first), built for the 3rd gen's older engine, and reaches the core the way the
    web client does, so the test settles whether a Cast receiver away from home can play
    ([casting-2026-10-25.md](../research/casting-2026-10-25.md) §5.2 step 2, §6 Q4–Q5; VQ58). The
    Cast button and the remote follow, on what it finds. The owner registers the app and the
    device in Google's Cast console.

**Step 0's outcome (the owner, 2026-11-03).** The stale client: the owner's iPhone on staging, a
fresh page over the LAN name on the old client and again 19 s after the switch to the new one,
played and showed its posters both times, so the loader's skew does not cause it; the iPhone had not
opened orpheum.cc for days, so its kept worker may have been far older. The owner: "We can leave it
and revisit if it happens again." Folded in ("yes"), from the older sections: a rescan stuck on a
changing library says why; the core's "rtc connection ended" names its cause; the flaky
`e2e/discovery.spec.ts`; `sw.browser.test.ts` hanging under load (its cause, not a wider wait);
D393/D394's small leftovers (the test's port collision, `test-key`'s temp directory, the first
release's security note, `ledger/pending/*.parts`). The owner's decisions, each "Agreed":
- **`test-key` and the `mac` kind leave discovery-sign** (D395 §3), and the ceremony stops asking
  whether a Mac is an everyday key: this batch.
- **D398's dead ends in Connect** ("do all of that, with a sensible maximum entries"): Connect stores
  each reason (a migration), keeping a bounded number of entries; the System page's count shows the
  causes; an IPv6-only probe name lets a page tell "no IPv6" from "IPv6 got no answer": this batch.
- **The Stop hook's `make check` records each run** (start, length, load) and says at a run's start
  when an FFmpeg job is running, so the gate will be slower: this batch, a gate change on the
  owner's word. *Built (the record):* `.claude/.cache/gate-runs.jsonl`, a line a run with
  the FFmpeg jobs running as it started. *Open:* a Stop hook speaks only when it ends, so "at a run's
  start" needs the owner's choice of how (asked at the batch's end).
- **A film's first seconds before its second keyframe play** (17 files on staging): the first chunk
  starts at the discarded keyframe and is cut to the film's start; a playback batch, not this one.
- **The boost's seam** is decided by ear after VQ237: no change unless a gap is heard.
Still filed: the SWAG research's starts, stalls and remote, and the upload and ladder (their own
batch); the Mac's Firefox and file 5667's HEVC; a run's last chunk past its boundary; signed tags;
noexec step 2; the ceremony's address defaults; a security-fix branch process for the beta.

**Not this batch:** the arrows' search on the TV (item 13); the gallery's pop-ups and player bar,
the scrub bar's time, `ModalDialog`'s `className` (one review with the owner); exact cut times for
a re-timed copy (the margin stays for now). End: one check-pr, the owner's go, the production NAS.

## The 11-06 batch (the owner agreed 2026-11-04, "yes that sounds good"): playback holds up, and the UI audit's research

After the 11-05 batch (deployed to the production NAS 2026-11-04). Bugs a beta household would feel, and the
research for the UI revamp. The owner changed item 7 the same day: *"it might be time to do a full
UI audit since the majority of the UI-affecting functionality is now in place. We'll do only a
research run in this batch … The actual UI revamp will be done next batch."*

1. **A film's first seconds before its second keyframe play** (17 files on staging; the 11-05
   batch's step 0, "a playback batch"): the first chunk starts at the discarded keyframe and is cut
   to the film's start. *Built 2026-11-04 ("fix(node): a film's keyframe before its start counts at its start, so its first seconds play", VQ259):* the 14 MP4s' keyframe flagged
   discarded, about 83 ms before the start, counts at the start, and chunk 0's picture runs those
   few frames late; the owner, 2026-11-04: *"That's an acceptable compromise. The very beginning of
   a video is rarely interesting anyway."* The 3 MKVs of a series are another shape (no picture
   before 2 s; their sound is led in already) and stay as they are. Their stored keyframe lists are
   read again only once forgotten: on staging the 17 rows were deleted by hand (2026-11-04); on
   the production NAS, the only deployed system, they are deleted by hand at its deploy (the owner, 2026-11-04:
   "clear them by hand. The production NAS is the only deployed system"), not by a migration step. The owner saw
   both films play from their start in Firefox on a Mac (VQ259).
2. **A run's last chunk past its boundary** (11-05's "still filed"). *Built 2026-11-04
   ("fix(chunks): a chunk listed ending past its bound by more than a few frames is refused"):* a chunk listed ending more than 250 ms past its bound is refused, the run's last
   too; the start keeps its 500 ms. Measured first: 270 chunks of 30 of staging's films ended
   within 85 ms of their bounds.
3. **Why Firefox on a Mac cannot append file 241's own picture** (toolkit.md; the symptom fixed
   by "fix(web): a film given up on its own picture before its first frame opens again playing", the cause open), and **file 5667's HEVC** with the Mac's Firefox. *Tried
   2026-11-04* (the owner, Firefox 157.0.1 on an aarch64 Mac, staging): file 241's own picture
   plays from its start. File 5667 (an episode, MKV, HEVC Main `hvc1`, open GOP: CRA
   keyframes, RASL pictures after some) played its own picture 36 s, then Firefox held no picture at
   all (`videoBuffered=""`, four chunks appended and not held, `bufferAppendNoProgress`) and the
   player stepped to 720p, the owner's "hiccup". Its chunks read whole with the pinned FFprobe: each
   starts with a CRA, decode times rise, no chunk carries parameter sets of its own, the run one
   (0–55). **Cause found** (Firefox's media log from the owner's Mac, 2026-11-04, and Gecko's
   source): on macOS Firefox counts an HEVC picture a keyframe only when it is an IDR, never a CRA
   (`MP4Demuxer.cpp`'s `GetNextSample`, under `MOZ_APPLEMEDIA`, because VideoToolbox can fail
   starting at a CRA), and MSE reads appended chunks through that same demuxer. An open-GOP x265
   film (5667: one IDR, then CRAs; file 241 the same) then has one random access point, its
   first picture. hls.js's removal of the played 0–4.96 s removed the whole picture buffer
   (0.08–96.77 s: the MSE removal runs to the next random access point, and there is none), and
   every chunk appended after, each starting at a CRA, was skipped whole ("skipping sample",
   waiting for a random access point): `bufferAppendNoProgress`. A start or seek past chunk 0 fails
   at its first chunk the same way (the resume at 2:09). The owner took the lead's proposal (2026-11-04,
   "and also we should check from time to time to see if this issue has been fixed in firefox"):
   D413, Firefox on a Mac up to 157 offered no HEVC, a later release offered it again so the check
   happens at each release. **Built 2026-11-04**; VQ260 for the Mac.
4. **The SWAG research's starts and stalls** (11-05's "still filed"; the upload and ladder stay
   their own batch). D414: a slow load counts at 8 s; a Watch Together refill after a stall by the
   seek's rule, a minute's play where the link is slower than the lowest quality; small chunks
   loaded back to back measure the link together; WebRTC starts 250 ms into the race for the core's
   names; the index read's time logged; the chunk length's help says it is a floor its keyframes
   decide. **Built 2026-11-04**; VQ262 for the slow-link lab run.
5. *(Moved to the revamp, 2026-11-04:)* the SWAG research's remote (the held seek, the seek rest,
   "Still watching?") is input to item 7's research and built with the revamp.
6. *(Not this batch, the owner, 2026-11-04, "go with your recommendation":)* a re-timed copy cut
   at exact times stays filed in toolkit.md; the 400 ms margin stays until a film fails past it.
7. **The UI audit's research, research only** (the owner, 2026-11-04): consulting experts,
   studies and competitors on
   - what information should be reachable in how many clicks or presses, on each kind of page;
   - where focus lands when a page opens, and where it goes on Back;
   - how a page's controls are laid out for the best flow, on a computer, a phone and a TV remote.

   The pages have grown over time with little regard to layout, flow or where a person starts
   (the owner's examples: the video's info page, and most "leaf" pages off the menu). The run
   walks every page as it is (staging, the Fire TV, the Pixel), builds on the research already
   done rather than repeating it (ux-principles-2026-10-09, competitor-ux-rationale-2026-10-09,
   ui-competitors, ui-design-practice-2026-10-05, playback-ui-2026-10-28,
   navigation-back-up-2026-10-27, back-navigation-2026-10-24, ui-widgets-audit-2026-10-27,
   starts-chunks-remote-2026-10-29), and ends in one report with a recommendation per page for the
   owner. Item 13's arrow cases (the arrows' search passing a control in line, the paused player's
   first Back) are its evidence; the arrows' rule is decided with the revamp, not before.
   **Report done** (ui-audit-2026-11-04.md). The owner's answers, 2026-11-04: Q3, Q4, Q6, Q7, Q8 as
   recommended; Q5 every setting saves at once, admin forms too; Q1 and Q2 wait on research into the
   phone's bottom bar (who uses it, how their users feel, a mock-up); and the search dialog is
   revamped now to search by genre and the like, after research into what competitors offer and
   what people use (the audit's §4, the owner's answers). Research in: phone-bottom-bar-2026-11-04
   and search-by-more-2026-11-04 (genres and people are not kept at all; they come first).
   **The revamp is the next batch, in two waves** (the owner, 2026-11-04): the first is everything
   but what depends on Q1 and Q2; the second, the shell's navigation, is design loops trying the
   approaches on real devices (design-cycle.md). The first wave reads and keeps each title's genres
   and people (cast and crew) from TMDB and the NFOs, for search by them (the owner, 2026-11-04,
   "yes, include reading and keeping genres and people").
8. *(Moved to the revamp, 2026-11-04:)* the paused player's first Back, with item 7's evidence.

**Next batch (the owner, 2026-11-04):** the UI revamp, from item 7's report, as m5.md's B4.

**Not this batch:** the UI review with the owner (the scrub bar's time, the gallery's pop-ups per
widget and its real player rows, `ModalDialog`'s `className`), folded into the revamp; the
Diagnostics page; AirPlay, recorded in [airplay.md](airplay.md), its spike scheduled by the
owner. End: one check-pr, the owner's go, the production NAS.

## The UI revamp's first wave (the owner, 2026-11-04: "start the UI revamp batch")

Built from [ui-audit-2026-11-04.md](../research/ui-audit-2026-11-04.md) with the owner's answers, and
[search-by-more-2026-11-04.md](../research/search-by-more-2026-11-04.md). Everything but the shell's
navigation (Q1, Q2), which is the second wave's design loops on real devices. VQ262's result, if it
asks for a quick fix, is folded in (the owner, 2026-11-04).

1. **Genres and people, kept.** TMDB's stored responses already carry `genres` and `credits` (asked
   with `append_to_response=credits`); the NFO reader (`internal/core/identify/nfo.go`) gains
   `<genre>`, `<actor>` (name, role, order) and `<director>`/`<credits>`. A new migration keeps
   genres, people and each title's credits (role, character, order); identification fills them, and
   a one-time pass fills them from the responses already stored, with no new request. People and
   genres join the text index.
2. **One search, grouped** (built, "feat(web): the search's dialog shows grouped results and recent searches"; taken out of the web app by D417 §2, the server's
   endpoint kept). Results at each keystroke from the first letter: Titles, People, Genres.
   A person or genre opens the list filtered by it. Recent searches. No result cap.
3. **Filters on the list:** Genre, Decade and Unwatched chips on Films and Series.
4. **A title's people:** its cast and director on its page, each one press from their titles.
5. **Arrival and Back (R3–R6):** each page focuses its main action on arrival, with no ring for mouse
   and touch (Q6); a screen reader hears the page's heading; Back restores the last focus and a
   closed dialog returns focus to its opener; the arrow search falls back to the nearest control off
   the line, and a test walks every page's controls by arrows and fails on one it cannot reach. A
   grid's short last row keeps "stay" (Q3). Up stays within the page's content before it leaves for
   the shell: where nothing in the page is straight above a poster, as over a Films, Series or
   Libraries list shorter than a row, Up goes to the list's tools first, then, Up again, the bar (the
   owner, 2026-11-04, "Agreed on the too few posters fix"; `focus-engine.ts`'s `containerAround`).
   It holds for a full first row too: Up from any poster with nothing straight above it reaches the
   tools before the bar (the owner, 2026-11-04, "Agreed: (a)"). The list's chips, search and sort
   move into one pop-up (the owner, 2026-11-04: "What if we put all of those things inside the sort
   popup? It's all criteria that filters what gets shown, and all of that including the search are
   additive to that filter"; built as D417's Sort and filter). `/ui-gallery` is left out of the arrow walk (the owner, 2026-11-04).
6. **The pages (§3 of the audit):** Sign in, Home, the lists, a film's page (R8, the actions row with
   Play first), an episode's and a series' pages, the player (full window, controls over the
   picture, Back never a third state, item 8), the Watch Together and Cast dialogs, Your account,
   This device, About, and Manage's pages (a library, Create a library, a person, Settings, Jobs,
   System, How to update). No poster grows on focus (Q4).
7. **Every setting saves at once** (Q5), the admin's forms too; a creation (a library, an invitation)
   keeps its one Create.
8. **One name per library** (Q7): Films and Series stay the places, filtered by library; `/browse` is
   "Libraries".
9. **For testers** (Q8): the player's diagnostics and Device tests move behind it.
10. **Folded in:** the SWAG research's remote (the held seek, the seek rest, "Still watching?"),
    the UI review's items (the scrub bar's time, the gallery's pop-ups per widget and its real
    player rows, `ModalDialog`'s `className`).

End: one check-pr, the owner's go, the production NAS.

**Changed after the wave began (the owner, 2026-11-04, D417):** the list's search, chips and sort
become one pop-up of filters that narrows the posters of that list only; the grouped search across
titles, people and genres comes out of the web app until it has its own plan.

**Paused after item 5 (the owner, 2026-11-04: "pause this batch once the last running agent finishes
its task and changes are brought in"):** agents' test runs outside the gate lock (`make spot`, direct
vitest and go test runs, the background revert-red probe) loaded the machine to 70 on 8 cores and failed
each other's browser tests. The gate change that makes them take the repository's lock comes first, in
a session the owner starts with `ORPHEUM_ALLOW_GATE_EDIT=1`; then this wave resumes at item 6. Left:
items 6–10 and the full-screen scrub-bar test's overlay hide under load (`useOverlayHiding`'s 3 s wall
clock outrunning slow key presses).

**The lock, done ("build(gate): every test run holds the repository's one lock, and the background probe gives way", the owner's ORPHEUM_ALLOW_GATE_EDIT session, 2026-11-04):** make spot, a
test command typed in a session (pre_bash.py runs it through `scripts/gate_lock.py`) and each
background probe pass hold the repository's one test lock beside the gates; the holder names itself,
the probe gives way to any other run, and the Stop hook waits behind a spot check or a test run. The
background probe is on again. Before the wave resumes, the queued flakes (the owner, "If there were
other test changes queued that would help make the tests run better, I want them as well"): the
scrub-bar overlay hide, `lab-pad-input`'s stick test, `sw.browser.test.ts` under load,
`together-leader`'s leftover group, `listeners_test.go`'s closed port and `session_uses_test.go`'s
sleep.

**The owner's answers to the Manage agent's questions (2026-11-04):**
- **The settings' labels** (`web/apps/web/src/locales/en-setting-labels.ts`, about 150): "Accept them
  for now. I'll look later." Kept as written; the owner reviews them later.
- **A dialog's choices:** D421, for every dialog this wave touches.
- **Jobs' filters:** "Option A. We need to rethink this anyway because there are so many jobs that
  it's hard to make any sense of them." The page filters the newest `jobViewMaxJobs` jobs in the
  browser; the server neither filters nor pages.

**Next batch, for the owner to order:**
- **Rethink the Jobs page** (the owner, 2026-11-04, above): there are so many jobs that it is hard to
  make sense of them. What an admin needs from it, and whether the server filters and pages, is a
  design question for the owner first.
- **A browser test's page shows an earlier test's details in Firefox** (the series agent,
  2026-11-04): a page mounted in one test showed the details an earlier test left under the same
  title id; the agent's tests use distinct ids (104, 22, 23) to avoid it. Likely a cache the browser
  tests' setup does not reset between tests; find which and reset it.
- **A season poster whose season has no group is fetched again on every pass** (schema R6,
  2026-11-05, "refactor(store): make a series' members its aired order's places"): artwork only looks groups up now (identify owns `grp`, the owner,
  2026-11-05), so a poster for a season the provider's listing does not name stays owed and is
  fetched and encoded each pass. Record it as refused (missing group) instead, or skip it before
  the fetch.
- **Gate-script tests flake under load** (schema R6, 2026-11-05): `scripts/tests/test_gate_lock.py`
  and then `test_branch_gates.py` each failed one full `make check` and passed alone. A gate, so
  the owner's to fix.

## The owner's answers to the System and player agents' questions (the owner, 2026-11-04)

1. **A held arrow:** "I'm not strongly opinionated on this. I just wanted the problem solved. … I'd
   prefer a solution that doesn't require us to keep chasing devices and depending on user reports for
   devices we don't have." The research (starts-chunks-remote-2026-10-29.md §3.1) found that steps per
   key repeat move at the device's repeat rate, which differs 8× between devices; moving by the time
   held does not. So the held seek moves by time (5.1, built "feat(web): a held arrow moves the seek by the time held, not by its key's repeats (5.1)"), amending answer 8 under "The
   player's controls" ("growing steps (Kodi's), not by rates").
2. **Audio and subtitles are two menus, not one panel**: each opens on its current value, with at
   least one choice above it and one below it in view where there are any.
3. **"Audio" or "Sound":** "Use sound track" (the owner, after each use was explained): the app says
   "Sound" throughout, the track menu is "Sound track", and the technical line reads "Sound: …".
4. **A controller's held stick:** handled a layer down: drivers we provide turn each controller's
   events into one uniform API ("this button was pressed", "this button is held"), and the UI knows
   nothing of any controller's quirks.
5. **Back up now** opens a dialog holding the "Put the server's keys in it" checkbox and a "Create
   backup" button. The contents row's margin and no links for the sections that come and go: agreed.
6. **The Manage and dialogs agents' other questions:** their suggestions, as given.
7. **The trigger-repeat agent's questions** (the owner, 2026-11-04, "Agreed on the questions"): a held
   play/pause (Start) never repeats, as OK and Back do not; a pad whose triggers report only as an axis
   is left until VQ264 says whether the Fire TV's pad does. If one is handled, try the axis's amount as
   the seek's speed (the owner: "we might test using the axis amount to control seek speed").

## The API batch (the owner, 2026-11-04, D416)

The batch after the first wave, alone: "Do everything in one batch, nothing else in the batch, then
deploy." The whole API renamed in place per D416 and the route table of
[api-greenfield-2026-11-04.md](../research/api-greenfield-2026-11-04.md), the loader's endpoints
and pairing included where a better shape exists, Connect changed with it; then staging and
production. The API's compatibility check starts once it lands.

D426's schema rebuild rides in it (steps 0073–0080, each migrating in place). Before the production NAS
deploy, the migration is rehearsed on a read-only copy of the production NAS's database, with no export/import
tool, and the steps stay appended: no fold this batch (D430, the owner, 2026-11-05).

**Rehearsed (the lead, 2026-11-05, at "docs(plans): defer the API compatibility gate, with how to build it later")** on the persistent.db in the production NAS's core backup of
14:13 UTC, copied by reading the backup (nothing on the production NAS changed). It was at schema 67, and 13 steps
took it to 80 in 1.8 s, with the integrity and foreign key checks clean. Users, grants, devices,
resume positions, watched marks and preferences come through row for row. Hidden items (none on
the production NAS), play events, play spans and places come through too, and a film's or series' language
preferences take the scope `item`. Two counts fall, both as designed. `file` goes from 15,222 to
15,218, because the four recorded copies (`copy_of`) join their originals and no watching named
them. `link_memory`'s six rows go, because step 0070 moves telemetry out and step 0073 brings the
table back empty: a player measures its link again at its next play. The core then starts on the
copy and reports ready. The rehearsal runs again on the newest backup just before the deploy, by
`/yoloai/cache/d430-rehearsal/rehearse.sh` (lead's cache, not the repository).

Nothing new deploys to the production NAS until after 2026-11-06: it goes down that afternoon for the rest of
the day (the owner, 2026-11-05). This batch goes to staging, and to production at the owner's go;
the production NAS or the development NAS takes it after that, at the owner's word.

The owner's answers on API step C3 (2026-11-05): a season's episodes and search move to the `/items`
cursor in this batch, with the same limits, search's carrying its rank and the id ("Unify now"); the
Jobs list keeps its `jobViewMaxJobs` cap ("Keep the cap"); backups, libraries, nodes, devices,
secrets, roles, now-playing, casts, together, needs-attention, candidates, waits, system, config,
folders and letters stay unpaged, and the expansion audit checks each against music, photos and DVR.

The owner's answers on API step E (2026-11-05), amending D425 §6's list: `manageUsers` is renamed
`accountSecurity` (it guards changes to the caller's own account's security, refused to a device
activated by a code, D292 §4); starting Watch Together gets a capability of its own, `hostTogether`.
cut-a.md §5 says CI diffs the document with oasdiff, but no such gate exists. The owner
(2026-11-05) defers it: "An API diff won't tell us anything we don't already know" while the API and
schema rebuild takes a few cycles to settle, and the beta's last features land fast. Deploys are not
to need tags for it ("it slows velocity to satisfy the bureaucracy").

When the owner asks for it, the gate as tried and dropped that day:
- Pin oasdiff in `scripts/fetch_tools.py` like sqlc (1.35.0 then; macOS ships one `darwin_all`
  archive, so `Tool` needs a per-platform arch name), copy it into the image beside sqlc
  (`deploy/Containerfile`), and name it in `check-tools`' and `tools`' help.
- A check-pr fast step, `check-api-compat`, running `oasdiff breaking <base> <head> --fail-on ERR`
  on `api/openapi.json`; a change rated an error fails unless a commit in the range carries the
  owner's `API-Breaking: <why>` trailer (read as `Gate-Changed:` is, `check_test_weakening.trailers`).
  Warnings print, never fail. A missing oasdiff fails.
- The baseline is the owner's to choose then, and must not need a tag at each deploy: check-pr's
  own base (`$(RESOLVE_BASE)`) needs nothing new, but weighs each batch alone, not what clients
  meet across batches.
- Tests with a stand-in oasdiff in a scratch repository (`scripts/tests/gitrepo.py`): a removal
  fails, the trailer lets it through, an addition passes, a missing binary fails.

**Where the batch ends (the owner, 2026-11-05: "Tag that commit so that we don't lose it"):** tag
`batch-2026-11-05-api` on "test(web): one note on the menu walks' wait, keeping the file at 800 lines". check-pr passed at "fix(hwtest): find the films by GET /files?library=, page by page"; the two commits after it change a
test only. Staging runs it, migrated 67 → 83 with every person's row kept. The production NAS gets this tag
after 2026-11-06 at the owner's word, not main, which goes on with the next batch. Main may go
instead if it has passed its own check-pr and been tried on staging.

## UI issues the owner saw (2026-11-05), recorded only: after the API batch

The owner: "I only want these recorded for now because I want to get the API revamp out of the way."
Not started; the owner orders them after D416. Check each against
[ui-audit-2026-11-04-research.md](../research/ui-audit-2026-11-04-research.md) and
[ui-competitors.md](../research/ui-competitors.md) before designing.

1. **A title's cast list (seen on a film's page; `credits.tsx`, `title.tsx`)** is messy and
   follows none of the research's guidelines:
   - the grid's entries are not vertically aligned;
   - too many columns;
   - every credit is shown, though most people want the main cast only: look at what competitors
     and sites like IMDb do (a short top-billed row, the full cast one press away);
   - **a bug:** the clickable area does not match what is drawn. The top two rows cannot be clicked
     at all, and the third becomes clickable only halfway down. Likely an overlapping element over
     the grid; the fix needs a browser test pressing each entry's centre (`elementFromPoint`).
2. **The other grids** need the same treatment: the "needs a match" list, the accounts list and the
   roles list (`match-correction.tsx`, `accounts.ts`, `roles-section.tsx`).
   The owner (2026-11-05): "Likely we're going to need a grid UI widget for alignment, which supports
   some columns wrapping and some not." One shared widget, then, for every such list (rule 11: one way
   to do each job): its columns line up across rows, each column declares whether its text wraps or
   stays on one line (truncated, or the column sized to it), and each row is one pressable target
   covering exactly what is drawn. Search for an existing grid or table mechanism in `web/` first.
3. **The System page is a wall of text** (`system-*.tsx`).
4. **The account page is messy** (`account.tsx`).
5. **Next or Previous episode leaves full screen** (the owner, 2026-11-05): "Pressing next or
   previous episode while in fullscreen removes fullscreen." The next episode should play on in
   full screen. Likely the Play page remounting its player (a new route, a new element) drops the
   document's full-screen element; keep the stage mounted across the episode change, or re-enter.

## A series of the owner's starts grey (the owner, 2026-11-05), after the API batch

The owner: "When playing any episode of [the series] from the start, it looks like the initial keyframe
is missing - the screen starts off grey and only the dynamic changes in the video are shown." Seen on
the production NAS, the day after the 11-05 batch's deploy. A grey picture that fills in only where things move is
a decoder starting without its keyframe: the first chunk begins on a non-key frame. Look first at the
11-06 batch's "a film's first seconds" work and the 37 keyframe rows cleared at that deploy (first
keyframe ≥ 500 ms): whether the series' files start on a late keyframe or open GOP, and whether chunk
0 is cut from 0 s rather than from the first keyframe. Not started.

The owner, later the same day: "Note that [the series] used to play perfectly, so it's a recent
change that broke it." A regression, then: bisect over the 11-05 batch's playback commits (the
first-seconds work) and the cleared keyframe rows before reasoning about the files themselves.

## The expansion audit of the API and database (the owner, 2026-11-05), after the API and schema rounds

The owner: "Once the API and DB batches are done, let's do one more audit of the API and database.
Make sure they're sound according to expert best practices, and are able to handle the expansion that
will be necessary when we add the features we have planned. Music would likely cause a lot of churn if
not properly planned for."

- **Scope:** the API (D416, D425) and the schema (D426) as they stand once their rounds are built,
  judged against expert practice, and against every planned feature: the B0–B5 items, the queued
  items, "Later", "Maybe", and music.
- **Unwanted features too:** live TV and DVR, and photos. The owner does not want them, but
  competitors have them, and they may be forced if customers insist. The owner expects demand for TV
  and DVR to fall as cable dies out; the question is how fast. The audit asks what each would need
  of the schema and the API, and leaves room for it where that is cheap.
- **Input:** an earlier agent's feature inventory and its comparison with Plex, Jellyfin and Emby
  (pasted by the owner, 2026-11-05). It is dated, and its feature columns came largely from a
  model's knowledge up to about 2025. The audit re-checks the current gap from sources, and weighs
  the gap, not the table.
- **Relocation (the owner, 2026-11-05: "We also need to make sure the DB schema allows for this kind
  of thing"):** the schema must let a library move without losing anything hung on it. That covers a
  move to another folder, another disk, another node or another machine (see "Repointing a library"
  below). The audit checks the following:
  - every stored path can be rewritten by prefix in one transaction (D429 §4);
  - nothing people own or identification found keys on a path, a node's name, or a device and inode;
  - a node can be renamed or replaced;
  - a file found at a new place joins its existing `file` row, matched by hash, keeping its
    watching, choices and fetched subtitles.

  Where it does not, the change goes in before the greenfield deploy.
- **Its findings:** each says what change it proposes now, and what churn that change saves later.
- **Timing (the lead's proposal):** run it once the API and schema rounds are built, but before
  check-pr and the deploy. The batch's deploy regenerates the database on the production NAS (greenfield,
  D426). That is the last point where a schema change costs nothing. After it, every change is
  an appended migration.

## Repointing a library (the owner, 2026-11-05), the batch after the API and schema batch

The owner, while moving the media off the production NAS for its memory tests (a copy on the development NAS at
`/aitank/mediabackup/video`): "this will likely become a use case: Relocating where a library lives.
We should have the ability to repoint a library. … once the API and DB work is done I want to do this
in the following batch."

- **The need:** a library's folders move (a new disk, a new NAS, a different mount point or node), and
  the household keeps everything that hangs off the library: identification, artwork, overrides, and
  people's watched state, resume positions and preferences.
- **What exists:** a library's roots are paths on a node (`library_root`), and each `place` records a
  path on a node. Today the stand-in is to show the new disk at the old path, so nothing changes.
- **To design with the owner:** what the person states (an old root → a new root, on the same node or
  another); how the move is confirmed (the files at the new root are matched by path suffix, then by
  hash, since step 0078's `file`/`place` split lets a file gain a place and lose one); what happens to a
  file not found at the new root; and whether the old root is kept as a fallback until it is gone.
- **The schema allows it before the feature is built** (the owner, 2026-11-05). The expansion audit
  checks it, and fixes the schema while it is still greenfield (see that section's "Relocation").
- **The model (D429, the owner, 2026-11-05, after a wargame):** paths stay absolute; a repoint is one operation, "folder X on node A is now folder Y on node B", which rewrites every stored path under X in one transaction, at any level, carrying every library over it. It may be slow: moves are rare (the owner).
- **The spec (the owner, 2026-11-06):** [repoint-library.md](repoint-library.md), "The spec": a dry
  run first, an audit record instead of a rollback, files not found left missing, and a target that
  already holds known places refused.
- **Seen during the development NAS stand-in:** libraries are tied to their node. A moved database finds its
  libraries only if the new machine's node keeps the old node's name.

**Measured for it** ([visibility-at-scale-2026-11-05.md](../research/visibility-at-scale-2026-11-05.md)):
252,000 places rewrite in about 2.5 s in one transaction. What the feature must handle: SQLite checks
UNIQUE row by row, so moving `/nest` to `/nest/sub` fails partway and needs a temporary prefix; a
target already holding the same paths is a real conflict; raw and NFC prefixes are rewritten
separately; `file_filing.identified_from_path` has no node id and is reached through `place`. Paths a
prefix rewrite cannot reach, for the expansion audit (D429 §4): cache.db `job.destination`
(`root:3:/media/films`) and `scan_batch.files_json`; free text that may quote a path
(`place.error_detail_json`, the `filing_reason`s, `person.picture_ref`, `file_nfo.body`).

## The 11-07 batch (the owner agreed 2026-11-05, "yes go ahead")

After the API batch, tagged `batch-2026-11-05-api`. Built on main while the production NAS waits for that tag.

1. **The series starting grey** (above): a regression on the production NAS. Bisect over the 11-05 batch's
   first-seconds work and the cleared keyframe rows first.
2. **Watch Together over the film opens the tray's dialog** (D433): End, Leave and what it tells,
   with the session's panel under them.
3. **Next or Previous episode keeps full screen** ("UI issues the owner saw", item 5).
4. **The cast list's dead click area** ("UI issues the owner saw", item 1's bug only): a browser
   test presses each entry's centre.
5. **Repointing a library, its design questions** ([repoint-library.md](repoint-library.md)): written for the owner,
   with the development NAS rehoming tests of 2026-11-06 as input; built after the owner's answers.
6. **/needs-attention's true totals:** its counts stop at 500 films and 5000 files (D432).

Held for the batch after: the shared grid widget (the cast list, needs-a-match, accounts, roles), and
the System and account pages. End: one check-pr, the owner's go, staging; the production NAS at the owner's word.

**Progress (2026-11-05, evening):** items 2, 3, 4 and 6 are on main ("feat(web): Watch Together's sign over the film opens the tray's dialog (D433)" with "fix(web): Watch Together's dialog loads apart from Cast's, ending an import cycle", "fix(web): Next and Previous episode keep full screen"
VQ267, "fix(web): the title's backdrop no longer takes the clicks of the cast under it", "fix(api): /needs-attention counts are true totals, not where the reads stopped"); item 5 is written and waits on the owner's answers. Item 1: no commit
found at fault (the agent's bisect over the node's recent work); the episodes have no stored keyframes
on the production NAS either, so they are encoded with no seek. The production NAS's stored first chunk of three episodes
(read-only) opens on a keyframe at 9.92 s, which is right: every stream's timeline starts the film
at 10 s (`TimelineOffsetMs`), less the two frames a picture decodes before it shows. So the node's
chunks look sound, and the next look is the player, on the device that showed the grey (not yet
known: the owner's to say). Three Firefox tests that failed
about one run in three, from before this batch, were fixed in their tests ("test(web): the Libraries search walk waits for the narrowed list before arrowing into it", "test(web): the scrub bar's fade test holds the overlay's time instead of retrying its walk",
"test(web): the modal dialog's browser tests take down what a failed test left mounted").

**Filed for the next batch (found 2026-11-05):**
- A list asked again while focus is in it (text typed, then Down within 200 ms, `typingRestMs`)
  replaces the focused poster, and focus falls to the page's body. One fix: the pop-up's text is sent
  at once when it closes. Found by the search walk's flake ("test(web): the Libraries search walk waits for the narrowed list before arrowing into it").
- D433's three choices for the owner to confirm: over the film the host's dialog has no Talk or film
  volume of its own (the panel under it has them); the guest's has no "Back to the film"; the dialog
  closes when the panel goes.
- A test command run from a script is outside the shared test lock and the machinery report (the
  flake agent's five-run loop, 2026-11-05): a gate question for the owner.

## The 11-08 batch (the owner, 2026-11-05: "put together more batches and run them until I'm back")

The owner's questions wait for the morning; this batch holds what is specified or a bug.

1. **The shared grid widget** ("UI issues the owner saw", item 2, the owner's own description): one
   widget whose columns line up across rows, each column declaring whether its text wraps or stays
   on one line, each row one pressable target covering what is drawn. Used by the cast list, needs a
   match, accounts and roles. What each list shows is unchanged: the cast list's top-billed row and
   its column count are design questions, written for the owner, not built.
2. **A list asked again while focus is in it drops focus to the page** (filed above): the pop-up's
   text is sent at once when it closes.
3. **A season poster with no group is fetched on every pass** ("Next batch" above): recorded as
   refused instead.
4. **A Firefox browser test's page shows an earlier test's details** ("Next batch" above): find the
   cache the setup does not reset, and reset it.

End: one check-pr; staging and the production NAS wait for the owner.

## The grid widget: the owner's questions

Built in the 11-08 batch (item 1): `GridList` (`web/apps/web/src/grid-list.tsx`) draws the cast
list, needs a match (`identify.tsx`), the accounts list, the invitations list and the roles list,
each showing what it showed before. These are left for the owner; each has a recommendation.

1. **Should a title's cast show a top-billed row, the full cast one press away?** The cast is now
   every credit, several to a line, lined up. Recommendation: yes. Show the first eight to ten
   billed on the title's page (one line on a laptop, two on a TV), then "Full cast and crew", which
   opens the whole list, cast, directors and writers. The research puts cast below the first screen
   and keeps secondary detail behind a disclosure, not in tabs (ui-audit-2026-11-04-research.md
   §4.1), and the owner's own note above names that shape (a short top-billed row, the full cast
   one press away). Neither research file surveys how competitors list a cast, so this rests on
   those two.
2. **How many columns should the cast take?** Each entry is now at least 15rem wide, as many to a
   line as fit. Recommendation: keep "as
   many as fit". A top-billed row (question 1) fixes the count on the title's page. The full list
   is better as one person a line, in two columns (the person, then their part), so the parts line
   up as a list's should (§4.7 rule 2: a column's entries share a left edge).
3. **Should a needs-a-match row be one pressable target?** Its name opens the title, and Choose and
   Look again sit beside it, so the row is three controls in aligned columns, not one target as the
   other lists are. Recommendation: keep the three controls. Choosing or looking again is the
   page's job, and nesting them in a row that opens the title would put a control inside a control,
   which the research moves to a menu (§4.7 rule 6). The title's own page already has "Identified
   incorrectly".
4. **Which accounts-list columns wrap?** Now the name is cut to one line with an ellipsis, the
   admin's note wraps, and the role takes its widest word. Recommendation: keep this. A name is
   short and known, and a note is free text that is worth reading whole.

## The 11-09 batch (the owner, 2026-11-05: "put together more batches and run them until I'm back")

1. **The expansion audit of the API and database** (the owner's, above), research only: its
   findings go to `design/research/expansion-audit-2026-11-05-research.md` for the owner, each with
   the change it proposes and the churn it saves. Nothing is built from it before the owner reads it;
   it runs now because the production NAS's greenfield deploy (tag `batch-2026-11-05-api`) is the last point
   where a schema change costs nothing.
2. **Two page caches no test resets** (the cache agent, 2026-11-05): `episode-reached.ts`'s `reached`
   and `hosted-details.ts`'s `knownDetails` survive from one test to the next, as the title and
   series pages' did ("fix(web): each test's walk forgets the title and series pages an earlier walk remembered"). Each is reset through `resetOnEachTestMount`, with a test that
   fails without it.

**The 11-07 to 11-09 batches passed check-pr (2026-11-05, at "test(web): the invitations' alignment test derives each issue time from its id"),** over base "fix(hwtest): find the films by GET /files?library=, page by page". Staging
and the production NAS wait for the owner's go. Found on the way and filed for the next batch:

- **Other latest values kept in a passive effect** (the flake agent, "fix(web): a command is heard by the handler of the page as drawn"): `useCommands` heard a
  command with the handler from before the last render; `useLatest` in `cast-receiver.tsx`, the
  overlay's `stateRef`/`isMenuOpenRef` for picture taps, `popover.tsx`, `cast-dialog.tsx` and
  `up-next.tsx` keep theirs the same way and could meet the same race. Nothing has shown them
  failing; one shared helper would end the pattern.
- **`title_found` is recomputed over all of a title's files on each filing** (file_filing's triggers),
  quadratic in files per title: harmless at real sizes, seen building "test(api): a series' unplaced files are counted past the 5000 the read once stopped at"'s test. For code-debt.md.

**Found on the owner's TCL TV in Berlin (TV Bro, staging, 2026-11-06), filed for the next batch:**

- **Web Audio puts the sound 400–500 ms behind the picture on this TV.** With a ruler clip (staging
  library 5, "Sync tests"), sound sent through Web Audio was 600–700 ms late in every format (H.264 or
  HEVC, AAC or Opus). Level loudness sends it there: −11.6 dB on the clip. With Level loudness off and
  the page reloaded, the direct H.264 AAC file played 200 ms late. The audio context reports base 96 ms
  and output 240–330 ms. The browser never moves the picture to match, and the original file has no
  way to move the sound earlier. Proposed for the owner: level without Web Audio where it lags, and set
  the remaining offset with the built-in sound timing test (Diagnostics).
  **Options researched 2026-11-06 (lead, the owner's "go ahead" to stop it lagging); nothing built,
  for the owner to choose.** Where Web Audio is used now: `gainAfterVolume` (`gain.ts`) routes the
  element only for a gain other than 0 dB. A ladder's sound is the server's mix and already carries
  the film's levelling gain (D226 §4, "fix(chunks): a person without levelling hears the ladder's sound unlevelled, not undone through Web Audio"), and the boosted mix is made on the server (D222,
  D336 §2), so a ladder playback with levelling on needs Web Audio only for a gain its sound was made
  without (made before the film was measured). The lag comes from (1) a film playing its **own file**
  (D336 §1) with levelling on, the clip's −11.6 dB; (2) a prepared copy with levelling off (left as
  it is, the owner, 2026-10-25); (3) a positive sound offset, which is a Web Audio delay.
  - **(a) Level on the server only.** Already so on the ladder. For an own file it means leaving
    direct play whenever levelling wants a gain: every playback with levelling on goes to the ladder,
    on every device, a remux of the picture and a sound made per film. Costs the server for devices
    that have no lag; against D336 §1's least work. Not recommended on its own.
  - **(b) Detect the lag and bypass Web Audio there.** The device already keeps its Web Audio latency
    (`orpheum.sound.latencyMs`, `sound-latency.ts`): base + output, 336–426 ms on this TV, 331–347 ms
    on a Fire TV, tens of ms on a desktop. Where it is above a bound (say 100 ms), levelling takes no
    Web Audio: a **lowering** (most films against −23 LUFS, and this clip) is the element's own
    volume, the slider's 100 mapped to the gain's factor; a **raise**, which the element cannot give,
    moves an own-file playback to its ladder, whose sound carries it, by D336 §3's move as the boost
    does (a cause beside `boostChosen`). A device that has never measured plays its first levelled
    film through Web Audio once, as now, and learns. Cost: about a day's client work (`gain.ts`, the
    volume control's mapping, which the cast receiver and Watch Together share), a little core work
    for the move's cause, and tests; a decision amending D226 §4 ("the web player routes the sound
    through Web Audio's gain").
  - **(c) Better automatic compensation.** Built already for the ladder: its sound chunks move earlier
    by the measured latency (`audio-shift.ts`), and the latency reported (base + output, about
    420 ms) is close to the lag measured (400–500 ms), so it undercounts by 0–100 ms at most. It cannot
    help an own file, whose sound cannot be moved earlier, which is the case measured.
  - **Recommendation: (b)**, with the remaining element-path lag (about 200 ms on this TV, with no Web
    Audio) set once per device by the sound timing test. It is not within an existing decision's
    mechanism (it changes how D226 §4 applies the gain), so it waits on the owner.
- **HEVC on the ladder fails to decode on this TV**: "Failed to execute 'appendBuffer' on
  'SourceBuffer': The HTMLMediaElement.error attribute is not null" (files 12286 and 12287, 06:56–07:05
  UTC). Sync HEVC Opus played twice, then failed on every try. Sync HEVC AAC never played. The playable
  formats should drop HEVC for this device, or the cause should be found.
  **Built 2026-11-06 (lead's brief), within D266:** the element had failed to decode; hls.js rebuilt
  its media source, and the player's one recovery (decode-recovery.ts) rebuilt it again at the same
  quality, so the second failure ended the playback, H.264 qualities below it unused. hls.js's own
  switch to another codec found none, the master playlist naming no CODECS. A second decoding error
  within 30 s of the recovery now gives the quality up as unplayable here (D266), loading again below
  it, and D266 §4 and D323 §2 then start the device's later playbacks of the film at its H.264 twin.
  The cause on the TV is unverified (idiosyncrasies.md, "A TCL TV in TV Bro says it plays HEVC and fails
  to decode it"); on the TV, VQ268. **For the owner:** D266 named two signs of a quality the device
  cannot play (standing still, chunks not held); this adds a third, a decoding error a rebuild did not
  mend. Say if it needs a decision of its own. Still open: the give-up is per film, so each other HEVC
  film hiccups once on this TV (a recovery and a give-up, a few seconds). Dropping HEVC from the
  device's playable formats after one such give-up (kept in the device's storage, as the sound latency
  is) would stop that; it is a design choice, not built.
- **Watch Together screens ignored the device's sound offset; cast receivers did not** (corrected,
  agent-failures A61): a receiver renders the Play page, so it applies the offset and has the control.
  Built 2026-11-06 at the owner's word ("Put a control in watch together and cast"): a viewer has the
  control under the film, starting from the offset of the device it is signed in on ("feat(web): a sound timing control for Watch Together viewers"), and
  a cast's remote shows and moves the receiver's ("feat(web): the cast remote moves the receiver's sound timing").
- **The built-in sound timing test, built 2026-11-06 at the owner's word** (VQ269): This device →
  For testers → Sound timing test (`/lab/sound`, while Device tests are on), on any device however
  it signed in. A flash and a rising beep each second, four in a loop (the owner's sync-clip design
  of 2026-10-26); the beeps are a WAV made in the page and played through a video element, levelled
  as the person's Level loudness says, so they take a film's path through Web Audio or straight out.
  The device's sound offset control sits under it, so each press moves the beep and is kept with the
  device for every film. An earlier move, which a film's chunks would make and a file played whole
  cannot, holds the flash back by as much instead. Its Level loudness switch is the person's own.
  Left for the owner: a film played as its own file still cannot take an earlier offset.

## The TCL TV round (2026-11-06), closed

Built over "test(web): the invitations' alignment test derives each issue time from its id" on the owner's TCL TV in TV Bro (staging): the HEVC give-up ("fix(player): a decoding error a rebuild did not mend gives its quality up", VQ268
passed), the sound timing test and the cast and Watch Together timing controls, repointing a folder
("feat(library): repoint any folder, checked by a dry run first (D429 §2)"), the paused start ("fix(web): a television's film keeps the press for its start before going full screen", VQ270) and the resume with Level loudness on that it broke
("fix(web): the pause that keeps a television's press is not told to the server as the person's", VQ271; both passed on the TV), and the device report's HDR and surround codecs
("feat(web): the device report asks of DTS, TrueHD, AC-4 and Dolby Vision, and of the screen's HDR"). The owner's checks on the TV: Home and back resumes; 24p pans are smooth; the picture is
clear at 1080p (no 4K film to judge); a film's silent start is its own (its first 30 s
below −50 dBFS). The remote's buttons as the page hears them: the digits (`0`–`9`), the colours
(`ColorF0Red`, `ColorF1Green`, `ColorF2Yellow`, `ColorF3Blue`, keyCode 0) and `ChannelUp` and
`ChannelDown` (keyCode 33 and 34); TV Bro keeps select, the arrows and Back for its pointer, and the
TV keeps the volume. The remote has no media keys.

The round passed check-pr at "test(web): the device page shows the screen's high dynamic range and colours" (base "test(web): the invitations' alignment test derives each issue time from its id", 2026-11-06), after two fixes revert-red
asked for: VQ272 for the refused start's note ("docs(web): a refused start's note in the core's log is checked on a device, VQ272"), and a test of the device page's HDR row
("test(web): the device page shows the screen's high dynamic range and colours"). Not deployed to the production NAS: that waits for the owner.

## The 11-10 batch (the owner, 2026-11-06: "go with B for that. Also the hidden system video")

1. **Web Audio's lag, option (b)** (above, "Found on the owner's TCL TV"): where the device's kept
   Web Audio latency (`sound-latency.ts`) is above a bound, levelling takes no Web Audio. A lowering
   is the element's own volume; a raise moves an own-file playback to its ladder, a cause beside
   `boostChosen` in D336 §3's move. A device not yet measured plays its first levelled film through
   Web Audio once and learns. It amends D226 §4: the decision is written with the build.
   **Built** (2026-11-06) as D436, the bound 100 ms (the owner to confirm); device check VQ273.
2. **D435, the server's own videos in one hidden system library**, built as the decision says. **Built**
   (2026-11-06); device checks VQ274 (the real FFmpeg makes them) and VQ275 (the TCL plays the clip).

**Passed check-pr at "test(node): a node serves its system folder beside its media"** (2026-11-06, base "test(web): the device page shows the screen's high dynamic range and colours"). The owner's word (2026-11-06): deploy
to the production NAS once it passes, then rehearse the failover to the development NAS (orpheum-ops
`production/`).

Still the owner's to answer: which of the TCL remote's buttons (colours, channel, digits) control
playback; D266's third give-up sign as its own decision or not; giving HEVC up device-wide after one
give-up; the repoint spec's questions 1–7; `isTelevision` not knowing "Smart TV Pro"; and the core
planning for a paused player whose chunk asks run far past its position (the cause of VQ271's
stall, made sturdy on the core's side). End: one check-pr; staging and the production NAS wait for the owner.

- **Next batch (the owner, 2026-11-06, the failover rehearsal on the development NAS: "The UX in this flow is
  terrible. We'll need to look at that later"):** moving a library's folder to another node. The
  repoint sits on the library's own page, behind each folder's "…" ("This folder moved…"), where the
  owner did not find it. In its dialog, choosing a folder inside a node's root ("Choose a folder
  inside one…", browse, "Choose this folder") only fills the "It is now at" box; nothing then says
  to press "Check what moves", and "Use the new place" appears only after it. A failover moves every
  folder of every library this way, one at a time.
- **Next batch (the owner, 2026-11-06, prod failed over to the development NAS while the production NAS runs memtest86: "We
  should probably handle this case where two cores disagree over who should be running"):** build
  D437, slim: the ping answered by the core's health; a refused copy stops asking the discovery until
  an admin says so; both copies warned under the top menu's exclamation icon; the last holder's
  installation is let back in first, other installations waiting a few minutes (§5). In the core and in
  orpheum-connect. Split brain with no referee is accepted, not guarded.

## The 11-11 batch (the owner, 2026-11-06: "memtest will run overnight, so you'll have a very long time to do more batches")

1. **D437, built as decided**, in two steps, since orpheum-connect builds against this repository's
   `discovery/discoveryproto` (its `replace ../orpheum`):
   1. **The protocol and the core** (this repository): the session request carries the
      installation id; a new refusal, the last holder's window, carries how long to wait; the
      serving copy is told of a refused newcomer on its signalling connection; the ping answered by
      the core's health; a refused copy stops asking until an admin asks again on the System page;
      both warnings under the exclamation icon; the installation id kept in the instance directory,
      never in a backup; asking at once when the network comes back.
   2. **The discovery** (orpheum-connect): the last holder's installation kept in its database,
      accepted at once; others wait the window (6 minutes, the owner confirmed 2026-11-06), then the ping
      decides; the serving copy told of the refused newcomer's address and time.
2. **The repoint flow's UX** stays for the owner ("we'll need to look at that later"): not this
   batch.

End: one check-pr in each repository, staging deployed (core and discovery); the production NAS and the
production discovery wait for the owner.

**Done 2026-11-06.** Orpheum passed check-pr at "docs(decisions): the owner agrees D438's pairing, the core enrols its relay" (186 s, after a first run found two files
whose revert broke nothing; "test: D437's database health and the retired another-copy check go red when reverted" adds their tests); orpheum-connect passed its check-pr and pins
"fix(web): Ask again carries the click's idempotency key". Staging runs both: the core on the staging host (`./staging quick`, 19:06 UTC) and the
discovery, migrated to its step 13. Connect's steps were folded to a baseline at 10 for the window
test; the production discovery (connect-production-9cbe6f0) is at step 11, past the baseline, so it
steps on to 13 as staging did.
The production NAS and the production discovery wait for the owner.

## The 11-12 batch (the owner, 2026-11-06: "no deploying to nas or the development NAS until memtest is finished tomorrow. Meanwhile, do more batches")

What is specified or filed, with no design left to the owner:

1. **One way to keep a latest value** (filed after the 11-09 batch, the flake agent's "fix(web): a command is heard by the handler of the page as drawn"):
   `useLatest` in `cast-receiver.tsx`, the overlay's `stateRef`/`isMenuOpenRef`, `popover.tsx`,
   `cast-dialog.tsx` and `up-next.tsx` keep theirs in a passive effect, the race "fix(web): a command is heard by the handler of the page as drawn" fixed in
   `useCommands`. One shared hook keeps it in a layout effect, and each of them uses it (rule 11).
2. **`title_found` recomputed over all a title's files on each filing** goes into code-debt.md.
3. **VQ270's third check, the Fire TV's Silk** (a device of the lead's): a film still starts at once,
   full screen, without a stall at the start.

End: one check-pr, staging. The production NAS and the development NAS wait until memtest ends (the owner, 2026-11-06).

## The 11-13 batch (the owner, 2026-11-06: "continue for the rest of the night with batches that don't require my input")

Rows of code-debt.md whose fix the row names, no design left to the owner; each fixed row leaves
code-debt.md in its commit.

1. **A migration's pre-snapshot trusts a leftover file of its name** (`store/migrate.go`,
   `snapshotBeforeMigrating`): removed on any failure and checked before it is trusted, as
   `backup.write` does (D181).
2. **A folder retired from a library cannot be added to it again** (`AddRoot`, D359 §3): the retired
   row comes back, its scan asked for.
3. **A hidden film's progress comes back after a rescan merges it** (`joinExisting`): `progress_hide`
   rows move with the merge, as the versions do.
4. **An MP4 index puts a keyframe under an edit a picture late** (`container.trakKeyframesMs`): agree
   with ffprobe.
5. **Manage › Libraries is marked current only at `/libraries`** (`app-shell.tsx`): a destination
   names the screens beneath it.
6. **Every page asks `GET /me` every 60 s** (`signed-out-watch.ts`): the poll rests while the live
   connection is open.

End: one check-pr with the 11-12 batch, staging. The production NAS and the development NAS wait until memtest ends.

**Passed check-pr with 11-12 and 11-14 at "refactor(discovery): the reach probe has its own file"** (2026-11-06; an earlier pass at "fix(container): an MP4 edit between pictures starts at the first one it keeps" did not
count: `make check` had not run first, and its archtests then found 11-13's second writer of
`item_hidden`, fixed in "fix(playback): a merged title's hidden progress is moved by playback, its one writer"). On staging (`./staging quick`, 2026-11-06).

## The 11-14 batch (the owner, 2026-11-06: "continue for the rest of the night with batches that don't require my input")

Rows of code-debt.md whose fix the row names, as the 11-13 batch's; each fixed row leaves
code-debt.md in its commit.

1. **Where the video stands is read twice per `timeupdate`** (`player-controls.tsx`, `up-next.tsx`):
   one reading both take.
2. **A tab moved to WebRTC by `?transport=webrtc` does not say its path** (`transport-choice.ts`):
   it tells `PathMoves.isOverWebrtc`, so a film page there no longer preloads twice.
3. **The first page loads 691 KiB of script**: the admin and system screens and the lab's and
   gallery's words load lazily, as `later-screens.tsx` does.
4. **The subtitles' fetch-on-request flow has no package tests** (`internal/core/subtitles`): tests
   with a fake Subtitler.
5. **A learnt house network is written to `discovery.json` at every witnessing**
   (`learnHouseNetwork`): only a new network, or a witnessing a day or more after the last kept.
6. **`Matcher.Handle` reads `rematch` before every fetch**: skipped while no rescan runs, from an
   in-memory count the rescans keep.
7. **`internal/core/api/errors.go` is 427 lines**: split by error family.

End: one check-pr, staging. The production NAS and the development NAS wait until memtest ends.

**Passed check-pr at "refactor(discovery): the reach probe has its own file"** (2026-11-06, 662 s), after four fixes: app.test waits for the
lazily loaded page ("test(web): the warning sign's test waits for the page it opens to load"), the invalid_request detail back in errors.go ("refactor(api): the invalid_request detail stays in errors.go"), the
subtitles test's forwarding goroutine bounded ("test(subtitles): the conversion's forwarding goroutine ends with the test"), and discovery.go split at reach.go
("refactor(discovery): the reach probe has its own file"). On staging (`./staging quick`, 2026-11-06).

## The 11-15 batch (the owner, 2026-11-06: "If you run out of things do to, do some rounds to reduce the technical debt")

Rows of code-debt.md whose fix the row names, as the 11-13 and 11-14 batches'; each fixed row leaves
code-debt.md in its commit. Rows that are the owner's call, need a measurement first or change a
gate are left.

1. **The Play page polls the quality playing every second** (`film-player.tsx`): it listens to
   `playerSwitchedQualityEvent` instead.
2. **A game controller connected polls the Gamepad API each animation frame**
   (`input-pad-poll.ts`): only while a page listens for it.
3. **A chunk given up on its way is sampled from its ask** (`measureGivenUp`): from its first byte
   where any arrived.
4. **A later move to WebRTC tells the core nothing of that connection's pairs**
   (`reportPathChoice`): the pairs of each transport the keeper moves to are told, once per
   transport.
5. **"The client's end is in the house" is judged twice** (`isHomeOverWebRTC` in `api`,
   `provenAtHome` in `rtcapi`): one judgement in `rtcapi`, kept on the connection.
6. **`NewExchanges` is built by hand in 8 test files**: one helper.
7. **Tests make Unix sockets under `t.TempDir()`, near the path limit**: one helper that makes a
   short socket directory.

End: one check-pr, staging. The production NAS and the development NAS wait until memtest ends.

**Passed check-pr at "style(web): film-player-follow.test.ts carries its licence line"** (2026-11-06, 326 s; base "docs(plans): the 11-12 to 11-14 batches passed check-pr and are on staging"). On staging (`./staging quick`).
Done: items 1 ("perf(web): the Play page hears its quality switches instead of polling them"), 3 ("fix(player): a chunk given up feeds hls.js's estimator from its first piece"), 4 ("fix(web): a page's move to another WebRTC transport tells its pairs"), 6 ("test(nodes): build the nodes' exchanges in tests through nodestest.NewExchanges"), 7 ("test(testutil): make tests' Unix sockets in a short directory, SocketDirectory"). Waiting on the
owner, not built:
- **Item 2:** input-pad-poll.ts already stops its frame loop with no listener, but the app-wide input
  layer (`startInput` → `listenToPadHolds`) listens on every page, so it never stops. The owner's
  choice: the pad stops driving some pages, or polls less often during playback.
- **Item 3's other half** (a chunk with no bytes past its first piece timed from its ask) would undo
  D382 §2, which makes it no sample on purpose; only an amended D382 builds it.
- **Item 5:** api's `isDirectPath` counts a punched pair from a home address as home (admin rights,
  D300 §3); rtcapi's `provenAtHome` takes direct pairs only (D356 §1). One judgement needs the owner
  to say whether a punched pair from home is home.

## The 11-16 batch (the owner, 2026-11-06: "If you run out of things do to, do some rounds to reduce the technical debt")

Two code-debt rows whose fix the row names:

1. **The store's own tests build their rows** (code-debt: "`internal/store`'s own tests insert raw
   SQL"): a store-internal builder set beside `storetest`, and the 8 files moved onto it.
2. **Log assertions match by key** (code-debt: "~47 log assertions match English sentences"): each
   matched line carries a `logEvent` key, and its test matches the key, as `together` does
   (`together/logs_test.go`'s `lineWith`).

End: one check-pr, staging. The production NAS and the development NAS wait until memtest ends.

**Item 1 passed check-pr at "docs(architecture): the map names rowstest among the test packages"** (2026-11-06, 164 s; base "docs(plans): the 11-16 batch") and is on staging: the store's
own tests build their rows through `internal/store/rowstest` (19937311). **Item 2 waits on the owner:**
its five commits ("refactor(testutil): one log event key and one matcher for the whole tree"…"test(cmd): match the binary's log assertions by their event, not their English", the agent's branch `worktree-agent-a8564e2e5e2834868`) move ~110
log assertions onto `slogx.EventKey` and `testutil.LineWith`, but the first carries a `Test-Weakened:`
trailer the agent wrote (the gate counts a helper's check moved from `together/logs_test.go` to
`testutil`; nothing is dropped), which rule 5 leaves to the owner's word.

**The owner's yes (2026-11-07):** item 2 merged ("refactor(testutil): one log event key and one matcher for the whole tree"…"test(cmd): match the binary's log assertions by their event, not their English"; the row reworded to
`capturedLog`'s ~12 waits, "docs(code-debt): cmd/orpheum's capturedLog waits stay as a row"). With it, a fix the owner found on staging: starting the sound
test answered 500, the playback's start reading the name of the system library, which no page shows
("fix(library): a system video starts playing, naming no library"; the owner: it must play for anyone, to diagnose a far household's TV). Passed check-pr at
"docs(code-debt): cmd/orpheum's capturedLog waits stay as a row" (211 s) and on staging.

## The 11-17 batch (the owner, 2026-11-07: the 11-15 batch's open items answered, and the test lock)

1. **Decision 4, D439:** a punched pair is from away; one home judgement, in rtcapi ("fix(core): only a direct pair from home is home, judged once in rtcapi"; its
   `Test-Weakened:` trailer covers api's two tests of the removed functions, whose cases moved to
   rtcapi with the punched ones now away).
2. **Decision 2:** a controller is polled 15 times a second, not every frame (the owner: "Poll 15x per
   second and we'll see if people complain. Also measure.").
3. **Decision 3:** agreed: D382 §2 stands, a chunk with no bytes past its first piece is no sample. The
   row was closed by "fix(player): a chunk given up feeds hls.js's estimator from its first piece"; nothing to build.
4. **The test lock for any run** (the owner: "make each of the direct methods of invoking tests ...
   invoke a common script that checks the lock"): `gate_lock.py --for-pid`, called by vitest's and
   Playwright's global setup and by `go test`'s `-exec` (`make setup` → `go-test-lock`, which writes
   the user's own GOFLAGS: Go reads no setting from a repository) ("feat(gate): a test run started any way takes the test lock", `Gate-Changed:`).

End: one check-pr, staging. The production NAS and the development NAS wait until memtest ends.

**Passed check-pr at "perf(web): poll game controllers 15 times a second, and show the polls' cost"** (2026-11-07, 338 s, over its 300 s budget). On staging (`./staging
quick`). Item 2 is "perf(web): poll game controllers 15 times a second, and show the polls' cost": a held seek by a controller now counts its travel up to the release, so
the 66 ms polls cost it nothing; the polls' cost shows on the button test's controller line alone, and
nothing reports it to the core yet.

- **Next batch (the owner, 2026-11-07):** "some .rm files end up with their sound out of sync by maybe
  200-300ms. For example video 14983." On production that is file 14983 (place 14983, node 1), a
  RealMedia file of 2004 under `/tank/media/p/`, 57.7 MB. Not yet probed: the node image carries no
  ffprobe to run by hand. Another RealMedia file on production (item 5362) fails its still with
  rv20 decode errors ("early B-frame", "Impossibly sized packet"), so RealMedia demuxing is the first
  suspect: compare the streams' start times and the audio's first timestamps against what the
  prepared copy carries.

## The 11-18 batch: the playback redesign's overlay (the owner, 2026-11-07: "go ahead", D440)

D440 §8's first step, from playback-redesign-2026-11-07.md: nothing stays over the film (§1); the
slider row, which shows a level only where sound mixes (§2; the owner, 2026-11-07: "Only audio levels
when mixing. With desktop, everything is by definition mixing."); Talk in the overlay on a device
with a microphone (§3); the Watch Together sign shown with no session to a person who may host
(§6). End: one check-pr, staging.

**Passed check-pr at "docs(web): the player's step up or down names where its step is kept"** (2026-11-07). On staging (`./staging quick`). The shell
(app-shell.tsx) gives its screen who may start a session, as its tray already does; the volume step
lives in volume-step.ts so the home page does not load the player. Owed by the owner: VQ277.

- **Left for batch 2:** the host's session panel over the film still shows a volume per person; it
  moves to the cast controls page (D440 §5). Cast for guests needs nothing new: a signed-in guest
  has it already, and a guest by link alone has nothing to cast to until Chromecast and AirPlay
  (the owner, 2026-11-07; playback-redesign-2026-11-07.md §4).

## The 11-19 batch: the cast controls page (the owner, 2026-11-07: "go ahead", D440)

D440 §8's second step, from playback-redesign-2026-11-07.md §5 and §9: the cast page sets the TV's
film level and mute through a channel choice that batch 3's voices will reuse (VQ278); it chooses
subtitles, Play original and ⏮ through a new `picture` message, each carried out by the TV's own
control (VQ279–281); it carries Watch Together, with one row of sliders (the film first, then each
person), Talk and the Watch Together button; a cast started from full screen leaves full screen; the
per-person volumes leave the session panel over the film (amends D281 §5) (VQ282). End: one
check-pr, staging.

**Passed check-pr at "fix(web): the cast's remote draws one row of sliders, the film's first"** (2026-11-07). On staging (`./staging quick`). Owed by the owner:
VQ278–282.

- **Open, for the owner:**
  - Quality: the player has no quality menu, only Play original (a debug tool), so the remote
    mirrors only that. A real choice of quality needs a design.
  - ⏮ goes only to the previous episode, as the player's does; D440 says "restart or previous",
    and a restart is not built.
  - A guest who casts (together-viewer.tsx) gets play, seek and Watch Together on the cast page,
    but no subtitles, sound choice or film level.
  - Talk appears twice in the host's session dialog: beside the button and in the voice controls.
  - Unmuting from the phone may pause the film on a Chromium TV (VQ278 watches for it). The remote
    follows volume changes made on the TV. Slider moves are not throttled.
- **Folded in (the owner's test on staging, 2026-11-07):** starting a session from the film remounted
  the whole page (fixed, "fix(web): starting a session from the film no longer remounts the page"); the dialog over the film read as two dialogs, offered Back and
  Stop on the film's own page, and showed the debug list mid-dialog (fixed, "fix(web): Watch Together's dialog over the film reads as one dialog"). A session
  hosted on the Mac was handed to the phone as it opened Orpheum (D267 §2), so both hosted it and Cast
  left the phone out (D384 §3). **The owner's answer:** a hosted session stays on the device that
  started it, surviving a reload there; the person's other devices do not host it: their Watch
  Together button says it is on, on that device, and offers to move it here; Cast lists them as any
  other device. To build in this batch, recorded as a decision amending D267 §2.
- **Folded in (the owner's report, 2026-11-07): Firefox 158 on the ThinkPad could not sign in to
  orpheum.cc** ("can't reach the server from this network"); Chromium on it and Firefox on the Mac
  could. A capture on the production NAS (the owner's consent; its tools removed after) showed checks succeed
  over IPv6 and no DTLS: pion's UDP mux gave every host candidate of a family one socket, so the
  core's pairs disagreed and it never started DTLS. Fixed at "fix(rtcapi): one host candidate of each family on the LAN port" (D441, amending D300 §1; the
  idiosyncrasies entry; VQ283). Reaches the production NAS with the batch, on the owner's go.
- **Passed check-pr at "docs(plans): the 11-19 batch folds in the ThinkPad's Firefox sign-in fix"** (2026-11-07), the owner having tested the fix on staging from the
  ThinkPad; **deployed to the production NAS** at GitHub's 57f34e2d (the same tree) on the owner's go ("go
  ahead with the deployment"). Seconds after the core started, the ThinkPad connected over direct
  IPv6 in 82 ms. Owed by the owner: VQ283. Still to build in this batch: a hosted session stays on
  its device.
- **Built: a hosted session stays on its device** (D442, amending D267 §2; "feat(together): the session a person hosts stays on the device that started it", "feat(web): another device says where the hosted session is and moves it here",
  "refactor(web): Watch Together's offers with no session here in one hook each"). /me/together gives no host credential: the starting tab hosts on across a reload; the
  person's other devices say "Your session is on, on ‹device›" and offer Move it here
  (`POST /together/{id}/host-here`), which cuts off the old device, told it moved. Cast lists those
  devices as any other. **The batch passed check-pr at "refactor(web): Watch Together's offers with no session here in one hook each"** and is on staging. Owed by the
  owner: VQ284. Points for the owner: a new tab on the starting device counts as another device
  (membership is per tab); Move it here while casting cuts the receiver off too; the old device goes
  home rather than staying on its page.
- **Deployed to the production NAS** at GitHub's 3e864b96d (the same tree as "docs(vq): VQ284 passes: a hosted session stays on its device") on the owner's go
  ("pushed. Deploy it to nas.example"), 2026-11-07. The batch is done; VQ283 and VQ284 passed.

## The 11-20 batch: the owner's three-device session on orpheum.cc (2026-11-07)

The owner, on prod at 3e864b96d: Firefox on the Mac hosting a session and casting to Firefox on
Linux, with Firefox on Android in the session. Reported:

1. **Android, full screen:** Android's own full screen, with none of our controls.
2. **Android, the Watch Together dialog** offers only "Back to film": the device cannot leave the
   session.
3. **The device cast to** offered no way to take over the session (D442 §2's Move it here); the
   owner started a new session there instead, which ended the other.
4. **A receiver with nothing playing** cannot leave full screen except by Esc, which ends the
   session. With something playing it can.
5. **A receiver out of full screen** shows nothing in the top icons saying it is being cast to.
6. **The receiver's Cast dialog lists the Mac casting to it** as a target; choosing it leaves each
   side believing it casts to the other.

**The owner's answers ("Agreed", 2026-11-07), to the lead's proposals:** (1) our controls stay in
full screen on Android; (2) a device that is not the host gets Leave beside Back to film; (3) a
device being cast to offers Move it here, which ends the cast and makes it the host, playing on its
own (a decision amending D442 §2); (4) Esc and leaving full screen never end a cast, playing or not;
ending it stays with the device that cast; (5) a receiver out of full screen shows a sign in the top
icons that it is cast to, by which device; (6) a receiver's Cast dialog does not list the device
casting to it, and the server refuses the cast back.
7. **The owner, 2026-11-07:** "When casting, the controlling device should show a similar set of
   controls to the fullscreen controls rather than its own sprawling set of controls." The cast
   controls page (D440, the 11-19 batch) is to take the full-screen overlay's set and layout; to be
   recorded as a decision amending D440 where it says otherwise.
   **The owner's answers (2026-11-07), to what the change would lose:** how the receiver plays (as it
   is or converted, the quality, the link's speed) goes in ⁝ ("yes, add it to the ... menu"), and
   the same read-out is in ⁝ when playing locally too ("This should be available in local fullscreen
   as well since it's useful"). Carried over as the lead proposed: "Playing on ‹TV›" and the film's
   name as a sign, "Ready on ‹TV›" while nothing plays, Up Next at an episode's end, Stop casting in
   the Cast control; the bare player and Start over (⏮ covers it) left out of the remote's ⁝.

**The owner, 2026-11-07, going to bed:** "make batches with whatever you can do on your own." The
lead's order: finish the 11-20 batch (items 1–7), then the filed "Next batch" items that need no
design call (the dead end's missing "Copy what happened"; WebRTC failures read as "couldn't tell
why"; a message for a browser whose WebRTC fails), each batch through check-pr and onto staging,
never the production NAS.
**The owner, 2026-11-07, later:** "if there's time to add some initial chromecast support, we can do
testing tomorrow since I now have a chromecast device." The lead's plan: after the 11-20 batch, (a)
bring the lab spike (`/cast/`, `/lab/cast`, VQ58; tv-device-tests.md §3) up to date and find the
HTTPS receiver URL staging can give the Cast console; (b) the start of real support, a Chromecast in
our Cast control through Chrome's Cast picker, our receiver handed the cast as a browser receiver
is (B-10, D88, D135, D434). Anything needing the owner (the console, the device's serial, Google's
sender script beyond the lab page as a dependency) is written down, not guessed.

## Chromecast test steps for the owner (2026-11-08)

What is built (on main since "docs(cast): the Chromecast test steps for the owner, VQ286 and VQ287", on staging): our receiver at `/cast/` can now also
become a **cast target**: asked from the lab, it pairs as one of your devices by D288's pairing
(its code carried over the Cast channel, the check code compared by you), keeps that session on
the Chromecast, connects as a device, and so is listed in the Cast control of every page beside
your other devices. A cast handed to it plays as a browser receiver plays one (D434: it accepts,
joins the cast's session by its credential, plays the session's film and follows its play, pause
and position), so the remote page works it. Listing it through Chrome's own Cast picker on the
main pages is **not** built: it needs your two calls below.

**Once, in Google's Cast Developer Console** (cast.google.com/publish, US$5 once):

1. Add New Application → Custom Receiver. Name: Orpheum (staging). Receiver application URL:
   **`https://orpheum.dev/cast/`** (checked live 2026-11-07: Cloudflare's public certificate; the
   receiver's CSP allows Google's CAF and the core's names). Save; note the **app id** (8
   characters).
2. Add New Device: the Chromecast's serial, description "staging". Registration takes up to 15
   minutes. The serial is the one the TV shows and reads aloud when the console's own page is cast
   to it from Chrome (Google's registration page, read 2026-11-11); a Google TV model has more than
   one serial, and only that software (Cast) serial works.
3. Reboot the Chromecast after the device shows Ready (unplug it). An unpublished app runs only
   on a registered device.

**On the Mac, in Chrome** (the sender SDK is Chrome's; Safari and Firefox cannot cast):

1. Open **`/lab/cast` at the client origin** (`https://<core id>.orpheum-client-test.com/lab/cast`, where `orpheum.dev` sends the browser; corrected 2026-11-11), signed in as yourself. "Ready to cast" shows.
2. Type the app id under Our receiver; tick Send this device's sign-in. Press Cast to our
   receiver and choose the Chromecast. Passes: the TV shows our receiver's page, and Ask for its
   report logs what the Chromecast plays (VQ58).
3. Choose a film, press Play the film on it. Passes: it plays on the TV from away, through the
   discovery (VQ286); Pause or play on it works.
4. Press **Make it a cast target**. The page enters the Chromecast's pairing code itself; the TV then notes a
   check code, and this page shows
   "Check code: …". Press The TV shows the same only when they match. Passes: the page says
   "‹name› is a cast target" and the TV says it is ready.
5. Leave the lab's cast running (Stop casting closes our app on the Chromecast). In another tab,
   open a film, press Cast in the top icons and choose the Chromecast. Passes: the film plays on
   the TV, this tab shows the cast's controls, and play, pause and a seek on the remote move the
   TV within a few seconds; Stop casting ends it (VQ287).
6. Relaunch: Stop casting in the lab, cast to our receiver again, press Make it a cast target.
   Passes: no new pairing (the kept session is used) and it is ready at once.

Report the lab's log (Stop casting and send gives its short name) for any step that fails.

**Owner calls this needs** (nothing below is done):

- **Chrome's Cast picker on every page.** Listing the Chromecast in the main Cast dialog without
  the lab means loading Google's sender script (`https://www.gstatic.com/cv/js/sender/v1/cast_sender.js`)
  on the main app's pages: (1) Google's script as a dependency (it runs in our page's origin,
  under our session; today only `/lab/cast` loads it); (2) the CSP gate change in both servers:
  in the core, `internal/core/webclient/webclient.go` serves `castSenderLabPolicy` (script-src
  and connect-src with `https://www.gstatic.com`) for `lab/cast` alone, and would serve it for
  every client page; in Connect, `internal/webclient/webclient.go`'s `clientPolicyOf` adds
  `castSDKOrigin` for the lab's page alone, and would add it for all, with the tests that pin it
  to the lab (the core's, since google-cast.md step 3 `TestHandler_OnlyTheScreensAndTheReceiverMayLoadGooglesCastSDK`, and Connect's
  test of the sender on the lab's probe alone) changed to match.
  Without it the Chromecast is still a target once paired, listed as your device.
- **The Chromecast's sign-in route.** D337 left casting to a device that is not signed in for
  later; this pairs it as your device (D288) over the Cast channel. Confirm, or name another
  route, before it leaves the lab.
- **Unknown until the device:** whether the core takes the paired device's requests over a WebRTC
  transport opened under the sender's session (from away); on the core's own name it reaches the
  core directly. A cast is taken at once, without D358's Use question; the receiver follows only
  the film, play, pause and position (no sound or subtitle choices yet).

## The overnight batches, for the morning (2026-11-08)

On main and passed by check-pr, then put on staging with `./staging quick` (nothing went to the production NAS):

- **The 11-20 batch, items 1–7.** (1) our controls stay in a guest's full screen on Android
  ("fix(web): a Watch Together guest's full screen keeps the page's pieces over the film"); (2) Leave beside Back to film in the tray's Watch Together dialog ("fix(web): a guest leaves from the tray's Watch Together dialog"); (3) the
  device cast to offers Move it here, ending the cast first (D443, "feat(together): the device a hosted session is cast to moves it here"); (4) no press on a
  receiver ends a cast, and leaving full screen only leaves it (D445, "fix(web): no press or full screen left on a cast's receiver ends the cast"); (5) a receiver
  shows a blue Cast sign, "Cast from ‹device›"; (6) a receiver's Cast dialog leaves out the device
  casting to it, and the server refuses a cast back, 409 `casting_here` (25302022–"refactor(web): the Cast list reads the device casting here itself"); (7)
  the cast remote is the full-screen overlay's rows and menus, How it plays in ⁝ there and in
  local full screen (D444, "feat(cast): the cast's remote is the full-screen overlay's rows and menus, How it plays in ⁝").
- **The dead end and WebRTC messages** ("fix(web): a secure connection that never completed is said as that, and what happened is on the page" and two refactors). Copy what happened sat just
  below the screen's bottom; it is now inside every gate page that names it. A WebRTC connection
  the server answered but whose secure connection never completed (Firefox 158) is said as that,
  "This browser couldn't finish connecting to the server", suggesting another browser such as
  Chrome or Edge; it is a new dead-end cause, `secureUnfinished`, and what is copied says how far
  the connection got.
- **Chromecast, first support** ("feat(cast-receiver): the lab's receiver becomes a cast target, a device of its sender's person"–"docs(cast): the Chromecast test steps for the owner, VQ286 and VQ287"): the steps above.

**For the owner to test:** VQ285 (Android full screen, the Pixel or your phone), VQ286 and VQ287
(the Chromecast, steps above); and by hand on staging items 2–7 above, the three-device session
you reported them from.

**Questions for the owner:**

1. Wording: "Cast from ‹device›" on a receiver's sign; the refusal of a cast back; the error's
   name `casting_here`; the secure-connection page naming Chrome and Edge.
2. Test-Weakened sign-offs: D442's together-mine tests; item 1's removed cast-receiver-held-ok test
   and inverted take-back tests; item 7's two removed tests of the remote's own Stop and its retry
   (the Cast dialog's tests still cover both).
3. A receiver can no longer end a cast at all (item 4, by your answer): confirm that is wanted.
4. The ⤢ button on a receiver's ready page is new UI (item 4's way out of full screen).
5. D443's risks: the receiver may name itself as the host's device; a Move it here whose host-here
   call fails after the cast has ended leaves no session. Also: a new tab on the starting device
   counts as another device, and Move it here while casting cuts off the receiver.
6. Item 7: should the guest's casting page get the same layout? With no film sound but voices, the
   remote shows no 🔈 at all. The voice tap and the hidden Watch Together panel now sit inside the
   black 16:9 box. Opening one of the remote's menus does not yet close another.
7. The secure-connection cause: orpheum-connect is not changed, so it counts it as "other" until
   it is; it wins over "no IPv6" (the network did reach the server): right? Should the WebRTC entry
   in the tried list say how far it got too? A real Firefox 158 check as a VQ?
8. Chromecast: the two calls above (Google's sender script on every page; the pairing route).
9. Two Firefox browser tests (modal-dialog, poster-row) failed once under load with three agents
   testing at once and pass alone; noted, not changed.

- **Next batch (the owner, 2026-11-08, during the failover to the development NAS):** "When logged in as admin,
  'manage this library' should be an option via the gear icon in the library page (the one that
  shows the actual contents for playback)." An admin reaches a library's settings (its folders, and
  so the repoint the failover needs) from the library they are browsing, by its gear; others never
  see the entry. **Built** ("feat(web): Manage this library under a library's gear, for admins"): "Manage this library" in the gear's dialog, for admins.
- **Next batch (the owner, 2026-11-08, testing VQ288 on the Fire TV):** "When I cast to the TV from
  a paused playback, it starts playback on the TV. It should maintain the paused status of the
  caster." A cast started from a paused film opens on the receiver paused at the same place; one
  started from a playing film plays. Today the cast's start carries only the position
  (`cast-to.tsx`, the cast's start in `internal/core/api/casts.go`), so the receiver always plays.
  Mind the 11-06 finding that a TV opening a film paused in full screen ate the first press.
  The owner's condition (2026-11-08): "We'll only keep it if it doesn't require a second press on
  the cast-to device." Their idea to weigh: open the receiver on a tiny looping video of the paused
  frame. First find why the 11-06 paused start lost its press (the receiver's key handling, which
  is ours), since a player paused with its still showing may need no stand-in.
  **Found and built (2026-11-08):** the 11-06 lost press was the TV's own Play page, whose full
  screen spent the press before `play()` (fixed by VQ270's `keepThePressForTheStart`). A cast
  receiver gets no press at its start: it leads its session, and the remote's Play reaches its
  `play()` by the same muted-if-refused path every cast start already takes, so a paused start adds
  no press and needs no stand-in video. The sender sends `isPaused` with the cast's start; the
  server hands it on in the receive; the receiver opens paused at the place and puts the film on
  its session paused. On the Fire TV: VQ289.

## From the compose file's happy path (2026-11-08), next batch

- **SETUP-CODE.txt names the wrong port when the compose file maps another.** In the Docker-in-Docker
  run of `deploy/omv/compose.yaml` (D447, D449 §3) with `ORPHEUM_HTTP_PORT=28440`, the file
  `orpheum start` writes in the deployment's directory told the person to open port 8440, the port
  inside the container, which the host did not publish. Everything else on the path held: the file
  was 0600, a wrong code answered 403 and the right one 201 and removed the file, the node connected
  with Landlock and seccomp in force, both libraries scanned, and `/system/update` answered
  `installRoute: "compose"`. The fix: the compose file hands the published port to `orpheum start`
  (an environment variable it already sees), and the file names that one. Found by the lead.
  **Done** in "fix(start): the setup code's file names the HTTP port the compose file publishes": the
  core shares the machine's network (D454 §5), so `--http-port`, which the compose file already fills
  from `ORPHEUM_HTTP_PORT`, is the published port; the file and the log line now name it, and no
  compose file changes.

## From the staging rehearsal of a household install (2026-11-09), next batch

The OMV compose file on the host's network, enrolled with staging's discovery and claimed by a test
account, signed in at orpheum.dev and played a film. Found by the lead:

- **Leaving the discovery can enrol the core again at once.** `Leave` asks the discovery to delete
  the core and then forgets it; a step of `Run` already in flight is refused with "enrol again" and
  `enrolAgain` enrols a new pending core (seen on staging as a pending core seconds after the Leave).
  The owner, 2026-11-09: enrolling again after the admin's own Leave is not wanted; enrolling again
  when the discovery has dropped a core the admin still wants stays. The fix: Leave and a step take
  turns, and a step begun before a Leave changes nothing; a test leaves while a step is in flight.
  **Done** in "fix(discovery): a Leave and a step take turns, so leaving never enrols the core
  again": a Leave waits for a step under way and then takes out what it enrolled, and a step that
  comes during a Leave does nothing.
- **The core published Docker's bridge gateways as home addresses.** Beside the address at home
  (172.17.0.2 in the sandbox), its published names included 172.18.0.1, 172.19.0.1 and 172.20.0.1, so a
  NAS running Docker would publish each of its bridges. Only the address at home should be published.
  **Done** in "fix(discovery): a core on its machine publishes the address at home, not its bridges'":
  the heartbeat of a core on the host's network (`send_interface_addresses`) sent every interface's
  address; it now sends the public ones and, of the private ones, the address at home alone. WebRTC's
  host candidate at home was already the address at home alone (rtcapi's address rewrite). Left for
  the owner: a house's private IPv6 (ULA) address is no longer sent either, D452 §3 naming only the
  IPv4 address at home. The owner, 2026-11-09: "I'm fine with leaving ULA as it is."

## Wire names made consistent before v0.3.3 (the owner, 2026-11-09)

A read of every JSON key the Go code sends found the keys camelCase throughout (tagliatelle), and five
places where one kind of thing is named two ways. The owner chose the fixes ("Yes go with the picks
above") and they land before v0.3.3 is tagged: once a tester runs a release, a renamed field is one an
older peer quietly ignores (the strict decoding allows unknown fields), so each rename would need a period of both.

- **item, not title.** The owner: "We switched from title to item before so that we'd be forward
  compatible with some future plans, so those fields were probably missed in the revamp." The routes
  are `/items/{id}` and casts, jobs and now playing send `itemId`; Next Up, plays, watched and films
  without sound still send `titleId`, and the item endpoint answers a `TitleBody`.
- **film, not movie.** Every key says film (`filmMs`, `filmOfExtra`, `filmsWithoutSound`); the `kind`
  values say `"movie"`.
- **Value strings are camelCase**, as the keys are: snake (`file_name`, `slow_links`, `direct_ipv4`,
  `node_away`, the job kinds) and kebab (`network-filesystem`, `watch-limit`, `sound-timing`) values
  change. FFmpeg's encoder names (`h264_qsv`) and the codec ladders' names (`h264-aac`, `hevc-hdr10`)
  stay, as other tools' identifiers.
- **A true-or-false field starts with is, has or can**, as 131 do: `playing`, `buffering`, `behind`,
  `pageHidden` and `held` take it. The verb forms (`showsDebugTools`, `remembersPlace`, `usesGpu`) and
  the browser's own `ctrlKey` and kin stay.
- **A duration names its unit**: the discovery protocol's `expiresIn` (seconds) becomes
  `expiresInSeconds`. The discovery's state file's `namedAt`, a date string where every other time is
  Unix milliseconds, follows the rest.

The web client's HTTP types are generated and follow; the together and live messages' hand-written
types change with them.

## JSON strictness follows who controls the sender (the owner, 2026-11-09), amending D456

The owner: "The strictness of our decoder depends on who controls the sender. When we control both
sender and receiver, we use maximal strictness. When another system controls the sender, we must make
allowances for their quirks, trusting instead based on provenance (we trust TMDB's SSL certs, for
example, and we trust the ffmpeg binary we've pinned - to a point)." **Built** (2026-11-09) as D458.

- **Both ends ours** (API bodies, node and core, core and discovery, our own stored files): D456 as
  built.
- **Only the receiver ours** (TMDB, OpenSubtitles, Cloudflare, the certificate authority, ffprobe):
  anything JSON allows, then an edge check per source that fixes that source's known quirks (D211's
  NUL cleaning among them). A key said twice follows the source's own rule: ffprobe's first wins, as
  FFmpeg's `av_dict_get` returns the first of the `AV_DICT_MULTIKEY` entries its tag conversion makes
  (ASF's `WM/EncodingSettings` and `WM/Tool` both become `encoder`, libavformat/asf.c); a source whose
  rule is unknown takes last wins, the common behaviour. Each source's mode is written in its package's
  doc. The owner said yes to keeping the size limits in this mode, to invalid UTF-8 becoming U+FFFD
  rather than refusing the reply, and keys still match in their own case.
- **One public decoder, no twin:** the strict decoder moves to a public `pkg/strictjson`, and the
  whole-file writer (`atomics`) moves the same way, replacing both twins under `discovery/internal/`
  (the owner: "use pkg/strictjson and move atomics too"). `pkg/` joins the public tree that imports
  nothing internal, a gate change on the owner's word.

## The 11-21 batch: the testers' first day (the owner, 2026-11-09: "OK sounds good")

Overnight, nothing to production; staging only. Then a round from code-debt.md, one check-pr at the end.

1. D460's Status to built, its clauses read back against the code.
2. Leaving the discovery logs no "signalling connection ended; dialling again" when no dial follows.
3. A Synology rehearsal: the arm64 v0.3.3 image under emulation, from `deploy/omv/compose.yaml`
   (install.md gives Synology the same file), with no Landlock as on DSM 7's kernel 4.4: setup code, enrolment, claim, a library, sign-in
   at orpheum.dev, a film plays. What emulation cannot show (the DS218's kernel, the community
   Container Manager script) is left to the tester.
4. install.md walked as a newcomer, OMV and Synology: invitation, account, server key, Discovery,
   claim; whatever stops a newcomer is fixed.
5. **Up next sits in the film's top-right corner** (the owner, 2026-11-09): "The up-next tile when a
   show is nearing the end is right in the middle of the screen and covers where the action is (some
   shows like [a series] have little skits at the end, and half of the middle of the screen is
   covered). It should be in the top-right corner, where it's unlikely to cover anything important."
   up-next.css and D407 §1 already place the offer at the end of the overlay's top row, so what the
   owner sees is a fault to find, not a new place; a browser test checks the card's box sits in the
   top-right corner and covers little of the middle.

**Item 3, the Synology rehearsal (the lead, 2026-11-09):** running the arm64 image as a container
needs qemu registered in binfmt_misc, which is the host kernel's and so the owner's machine: not done.
Instead, checked without it:
- The release builds the arm64 image natively but never runs it. Under qemu in user mode, v0.3.3's
  arm64 `orpheum version` answers `v0.3.3`, and its FFmpeg 8.1.3 encodes a test clip with libx264.
- A DS218's kernel 4.4 has no Landlock: `landlock_create_ruleset` answers ENOSYS (or EPERM where an
  older Docker's seccomp profile blocks it), and the node runs and says so, `confinement_policy`
  starting at `report` (D273 §5). Seccomp filters load on 4.4. `SECCOMP_RET_KILL_PROCESS` is newer
  (4.14); an older kernel kills only the thread, and only on a foreign architecture's system call.
- Nothing else in internal/, cmd/ or pkg/ calls a system call newer than 4.4.
- Minor: a 4.4 kernel behind an older Docker gets the EPERM remedy, "upgrade the container runtime",
  although the kernel would also need upgrading for Landlock. Filed here, not changed.
- Left to the tester: the real kernel, Container Manager from the community script, and the speed of
  software transcoding on the RTD1296's four Cortex-A53 cores (expect direct play to be the good case).

**Items 2, 1 and 4, done (2026-11-09):** "fix(discovery): a Leave's own ending of the signalling
connection is no warning"; "docs(decisions): D460 is built, its clauses read back against the code";
"docs(users): install.md walked as a newcomer, from the invitation to watching away from home". The
walk found the orpheum.cc account page sending people to System → Discovery, which the server heads
Remote access: fixed in orpheum-connect, "fix(panel): the account page names the server's Remote
access section, as the server heads it" (for the owner to apply and deploy to production's discovery).

**For the owner, from item 4:**
1. The Synology screen labels in install.md (Container Manager's wizard, the DSM firewall) are written
   from DSM 7.2 as known, not seen on a device; the Synology tester is the first check.
2. A `.env` file is the hardest step on a Synology (File Station makes no text file; a Mac will not
   save a name beginning with a dot). The doc's way: save `env.txt`, upload, rename. A Synology
   compose file needing no `.env` would remove the step: yours to call.
3. A mistyped realm cannot be changed on orpheum.cc; the doc can only say to choose it with care.
4. The server's setup page names only OpenMediaVault's log path for the code (`en-people.ts`), not
   Synology's.
5. From item 1's read-back: with `LIVE` committed, `TestSteps_KeepTheMigrationWindow` accepts any set
   of steps; a fold or an edit of a committed step is now stopped by the checksum test and the
   pre-edit hook alone, as designed.

**Item 5, done (2026-11-09):** "fix(player): Up next shown without the rest of the overlay sits in
the film's top-right corner". Shown alone, or through a seek's scrub bar or the pause sign, the card
sits `--space-5` from the stage's top and right, in full screen and on a cast receiver too; with the
full overlay up it is back at row 0's end (D407 §1), where Up, Down and Right reach it as before. A
browser test (`up-next-place.browser.test.tsx`, a Fire TV at 960×480) goes red when reverted (the
card's top at 249 px against 72). For the owner: the card jumps to row 0 when Up or Down brings the
whole overlay, and back on Back; should it stay in the corner then too? Also seen, older than this
change: a card shown alone does not take focus (the overlay is hidden for one render when it tries);
OK presses it anyway.

**Item 6, the code-debt round:** "refactor(orpheum): capturedLog waits by a line's event, never its
message" (its row leaves code-debt.md).

**The batch's end (2026-11-09, ~21:10 UTC):** check-pr passed on the batch (one revert-red finding on
the way, two files whose change was a comment alone, given `Refactor-Only:` trailers); on staging by
`./staging quick`. Nothing went to production. For the owner to apply: Orpheum's batch, and
orpheum-connect's "fix(panel): the account page names the server's Remote access section, as the
server heads it", with production's discovery deployed after it.

**Two gate faults seen tonight, the owner's to fix (gates):**
1. An agent's worktree running `make go-test-lock` (through `make setup`) appends its own
   `-exec=<worktree>/scripts/go_test_exec` to the user-wide `GOFLAGS` (`go env -w`). The last `-exec`
   wins, so once the worktree is removed every `go test` typed anywhere fails with "fork/exec …: no
   such file or directory". The lead set it back to the main tree's script. A fix: write the main
   tree's path whatever tree runs it (`git rev-parse --git-common-dir`), or replace an older `-exec`
   rather than append.
2. A `make check` run while `./staging quick` builds sees the web client copied into
   `internal/core/webclient/dist` (Makefile's build copies it there), so
   `TestServe_AnswersTheClientsAddressesAtTheRoot` fails, finding a client where a test binary has
   none. Passed alone afterwards. A fix: build the embed in its own tree, or have the build take the
   test lock while the copy is in place.

**Fixed (the owner, 2026-11-16, "Go ahead"):** "fix(gate): go-test-lock names the main tree's script,
and a build holds the test lock while the web client is in the tree". `make go-test-lock` is
`scripts/go_test_lock.py`, which writes the main tree's path and replaces any older `-exec`; both
embedding builds (`make build`, the browser tier's) copy, build and clear under the test lock, kind
`build`.

**The owner's answers (2026-11-09):**
1. Up next in the corner with the whole overlay up too: "yes". Done: "fix(player): Up next stays in
   the film's top-right corner with the whole overlay shown", in place of D407 §1's row 0's end. Up
   and Down still reach the card, the overlay's parts being walked in their order, not by where
   they are drawn; the browser test checks the corner through the whole overlay.
2. A Synology compose file needing no `.env`: "yes". Done: "feat(deploy): a Synology compose file
   that needs no .env, its three values in the file", `deploy/synology/compose.yaml`, the OMV file
   with the media folder, user and time zone as anchors under `# Yours` and its data in the
   project's `data/`; both are now rendered from one template, held by `TestHouseholdComposeFiles_AreTheTemplatesRenderingAtEachRoutesPath` (D462 §10.2).
   Run here in Docker with v0.3.3: the folders were made and owned, the setup code written, the node
   said hello. install.md's Synology steps drop the data folder and the `.env`. Unseen on a device:
   that Container Manager's project runs relative paths from its Path, and its **YAML
   Configurations** tab, which install.md names for a later change.
3. The Synology screen labels: the owner asks the tester, who can probably try on 2026-11-10.

## From releasing v0.4.0 (2026-11-10), next batch

v0.4.0 published, and a core installed from its OMV file reported v0.4.0, but no signed release record
had ever been put on orpheum.cc: the workflow's record steps were skipped because the repository's
`PUBLISHER_PLACE` was unset (VQ231). The lead made the unsigned record by hand for the owner to sign.
Found by the lead:

- **The Update page's data says nothing when no record holds.** With orpheum.cc answering 404 for
  `/.well-known/orpheum/release`, `GET /system/update` and Check now both answered
  `{"version":"v0.4.0","checkedAt":0,"installRoute":"omv"}`, with no `problem`, so an admin cannot tell
  "no record reached" from "never checked". It should say what the reading found.
- **The release record expires after 30 days** (`recordLasts`, the audit's F9): v0.4.0's, issued
  2026-11-10, expires 2026-12-10. Without a release before then the owner re-signs it, and nothing yet
  reminds anyone (principles §17): a check or a reminder that names the date is wanted.
- **A core's start did not read the record.** Once the signed record was on orpheum.cc, a fresh
  v0.4.0 core (OMV file, not enrolled) still answered `checkedAt` 0 some 50 seconds after its start;
  Check now read it at once. `checkRelease` is said to run at the core's start: find what holds it back.
- **The Fire TV upstairs feels very sluggish** using the app (the owner, 2026-11-10).

Done, 2026-11-10 (the owner: "ok go ahead"): a core with no discovery now reads the record at its start
("fix(discovery): a core with no discovery reads the release record at its start": the step read it
only once enrolled, after a session opened), and a reading that finds no record says which places
served none ("fix(discovery): a reading that finds no release record says so"; the Update page shows it
as "The last check for updates failed: no release record is served at …", wording for the owner to
approve). The expiry reminder is a scheduled workflow, a gate: drafted for the owner in
`/yoloai/files/release-record-expiry/release-record-expiry.yml` (daily, fails from 7 days before
the served record's expiry, so GitHub mails the owner), to add with a `Gate-Changed:` trailer. The Fire
TV's sluggishness goes into the web app's architecture audit the owner ordered the same night.

- **Next batch (found 2026-11-10, a make check run under load):**
  `TestLeave_TheSignallingConnectionItEndsIsNoWarning` (internal/core/discovery) waited its 60 s for
  the signalling connection to close after the Leave and failed. The log ended at "discovery: left",
  with no `signallingClosedForLeave`. It passed 200 times in a row alone, and the next make check
  passed. The Leave does not end `holdSignalling` itself; the loop ends only when the discovery closes
  the connection, so a missed close leaves it reading. Find the race; don't widen the wait.

- **Next batch (found 2026-11-11, the end-of-turn make check after the full-screen next-episode fix):**
  `input-walk.browser.test.tsx`, "the app by a game controller, on a desktop's window > moves focus by
  its D-pad, shown as a key's is, …", failed in Firefox alone: after the D-pad moved focus to Film 2,
  `:focus-visible` did not match the focused tile (line 278, expected false to be true). The file
  passed three runs in a row alone, both browsers. Find why focus-visible is sometimes missed after a
  pad move; don't add a retry.
  - **Covered (2026-11-15), by reading:** by "fix(web): each browser test's frame takes back the
    focus a new Firefox page takes", made the day after this failure (item 10 of the answers below).
    The failure is what that fix's cause shows: `focusedTile` (`test-walk.tsx`) reads
    `document.activeElement`, which named Film 2, while `:focus-visible` did not match it, as in a
    Firefox frame whose focus a page opened beside it took. The fix's setup file
    (`e2e/frame-focus-setup.ts`) is in `vitest.browser.config.ts`'s `setupFiles`, so it runs in this
    file's frames. The file then passed six runs in a row alone, both browsers (24 tests each); as item 10 says, a
    run alone cannot reproduce the flake, which needs Chromium's files ending beside Firefox's, so a
    Firefox failure of this test in a full run is a new cause.

- **Done (2026-11-11): the Fire TV's slow and runaway presses.** The measurement is
  `/yoloai/files/focus-trace/fire-tv.md`. All built in the order the owner approved ("ok go ahead"),
  with the two additions they approved later ("yes to both"):
  - "fix(web): a list asks for its next page two screens ahead, so Down from its last row stays in it"
  - "perf(web): an arrow reads no box inside a grid item the browser skips": the widened search's
    48 forced layouts and the per-row ones are now 0.
  - "perf(web): a page more of a list renders as a transition, so a key press runs between its tiles"
  - "perf(web): a poster card mounts one translation, not three"
  - "feat(web): Down from a list's last row stays in its grid while the next page loads"
  - "feat(web): a held arrow moves focus once a drawn frame, and stops at its release" (the
    approved held-key skip): a first press is never skipped. An arrow something answers, the
    player's held seek among them, hears every repeat, so its travel, from the time held
    (`seek-ahead.ts`), is unchanged; the test pins that the answerer hears each one.
  - **On the stick:**
    - In held Down, the key handler's max went from 270–840 ms to 29–47 ms.
    - Focus no longer leaves the grid.
    - Nothing moves after the release.
    - Stepped Down's press to screen went from 168 (632) to 156 (184) ms, median (max).
  - **Left, for the owner to choose:** at the grid's last row, focus waits about 0.8–1.1 s for a
    page. The page's answer comes in about 0.1 s; the rest is the transition committing while
    keys keep coming.

- **Next batch, the owner's request (2026-11-11, "Can we pre-cache the beginning of the next episode
  when the 'up next' thing pops up?"):**
  - When Up next appears, warm the next episode so that its start is already fetched.
  - Today only a press on Continue watching or on a series' next episode warms a film. Up next's
    autoplay was left out because warming the next episode might release the playing film's
    tokens (`watching.ts`).
  - Find whether it does. If it does, warm without releasing them.
  - Also open: whether to fetch the first segments themselves or only the decision and the
    playlist.
  - **Found:** it did. `Watching.warmUp` makes the film it warms the one watched, and so lets go of
    the playing film's playbacks with `replaced`; their runs stop at once, in the film's last half
    minute.
  - **The owner's choice (2026-11-12, "Decision only while playing"):** while the film plays, Up
    next's warm-up asks for the next episode's decision alone, so the server starts its chunks. No
    hidden muted player preloads its first buffer, on any transport: it could take a television's
    hardware decoder from the episode playing. Continue watching's warm-up keeps its preload.
  - **Built** ("feat(web): Up next warms the next episode as it shows, the playing film kept", and
    the follow-up that drops its preload):
    - `Watching.warmUpNext` asks the decision (cause `upNext`) beside the playing film, whose
      playbacks it keeps.
    - The next episode's Play page, or its own page, plays on that decision without asking again.
      Only then is the playing film let go of.
    - Another film chosen lets go of it, and a later next replaces it, so at most one is held.
    - Up next asks it each time it comes to show, except on a cast's receiver, whose cast moves on
      by itself.

## The 11-22 batch: the owner's answers on the list's blanks and Google's web guidance (2026-11-11)

The questions, and the guidance compared, are in `/yoloai/files/focus-trace/modern-web-guidance.md`.
The owner's answers:

1. **Every page of a list carries the list's total, except a page asked from a letter.** "Knowing how many
   there are in total would help planning the offscreen items in general, because you'd know that
   changes happened while the user was scrolling, and where the end of the list currently is. I can't
   imagine a simple DB query adding any significant latency."
2. **Technique 4, rebuilt to yield on a 50 ms deadline** (`scheduler.yield`, with a `setTimeout`
   fallback), so that posters fill in while Down is held. Re-measure on the stick. Its test is replaced
   by one that pins tiles arriving during the hold, with `Test-Weakened:` citing this answer.
3. **The blank poster:**
   - A blank poster with a faded clock or spinner in it, not animating.
   - The text parts are shown at once: "since it's cheap to fetch. Screen readers should be reading the
     text portion anyway, since the poster itself wouldn't add any useful information beyond that."
   - Confirmed (the owner, 2026-11-11): "yes, I mean the up-front fetch of the whole library's text. Even
     at 1000 titles it should still be pretty light overall. If we get issues with larger libraries, we
     could split up fetching to 1/2 or 1/3 of the library later." The whole list's names and years
     come at once; only the posters' images follow as they near the view.
4. **Edge fades on poster rows that scroll:** "Let's try it and see. If it hurts performance too much
   then we find a different way." The fades never dim the focused card (D189). Measure on the stick.
   Built: a 2rem mask fade at each end with more beyond it. On the stick, a press costs nothing
   measurable (Home, Right along a row: median 105 ms from press to screen, against 110 ms before).
   The owner: "Fade looks good." Rows snap only on a touch screen, because elsewhere the snap
   pulled a poster focus had just brought in back under the fade.
5. **One Tab stop per poster grid and row** (roving tabindex, `role="grid"`): "yes, do it now."
   - Built: roving tabindex on each poster grid and row, and on the alphabet rail ("When tab takes
     you to the alphabet bar, it shouldn't then go into the individual letters").
   - `role="grid"`: closed, not built (the owner, 2026-11-11: "good UX over some particular rule",
     then "Agreed" to the recommendation). Rows and grids stay lists. A grid role would add little
     over the roving stop, and it would cost a screen reader's browse mode the plain reading of a
     list.
   - The rail is entered at the letter of the poster just left, by an arrow or by Tab (the owner,
     2026-11-11). Each entry in a list by name now carries its rail letter from the server.
6. **Every other recommendation in the report is taken**:
   - Long Animation Frame attribution in the freeze reports.
   - Download priorities: `fetchpriority` on the first row's posters, `priority: "low"` on background
     fetches. Found before building (2026-11-11), for the owner: on the public path, where the
     owner's devices are, a poster, a chunk and an API call never reach the browser's own fetch
     queue. The service worker takes each load and has the page fetch it over its WebRTC data
     channel (rtc-media.ts, W2b), and `fetchpriority` and `priority` order only the browser's HTTP
     requests. They would act on a LAN address alone, where the stick already loads quickly. The
     order that matters on the data channel is the page's own: item 8's poster window already
     loads outward from the focus. Asked: build it for the LAN path anyway, or drop it? The owner,
     2026-11-11: "drop it." Dropped.
   - `:user-invalid` needs a colour for a field marked wrong, which tokens.css does not have
     (`--color-warning` is the yellow of a notice). Asked: which colour, or the field's edge in the
     problem line's own colour? The owner, 2026-11-11: "a red color, like we do for destructive
     operations." Built: a field left wrong (`:user-invalid`), or marked wrong by the server's answer
     (`aria-invalid`), has its edge in `--color-invalid`, in two rules so a browser without
     `:user-invalid` keeps the second (base.css, stylesheet-choices.test.ts). Its own token: the
     owner, 2026-11-11, "they are only incidentally the same, and I may change my mind later as to
     their hue", so D278 §4's red keeps its one meaning.
   - `aria-invalid` and `:user-invalid` on failing fields; the `role="alert"`s reviewed for polite
     status.
   - The Trusted Types CSP, report-only first. Built: the client's pages, the core's and Connect's,
     are sent `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'`, and the page
     notes each violation to the core's log (`policy-violations.ts`, VQ299). Connect's page carries
     the client's half at its next pin of Orpheum. Enforcing it waits for the log's list of sinks.
   - `dvh`, `text-wrap: balance` and `<search>`. Built: the four `100vh` are `100dvh` (the shell,
     the sign-in page, the Watch Together viewer and a pop-up's tallest), `h1`–`h3` balance their
     lines (`stylesheet-choices.test.ts`), and a list's Sort and filter and the server settings'
     search are `<search>` landmarks.
7. **High contrast, because the browser says when it is wanted:** the focus ring and the three
   `outline: none` sites keep a full indicator under `forced-colors: active` and
   `prefers-contrast: more`. Built: the three take the ring away only inside
   `@media (forced-colors: none) and (prefers-contrast: no-preference)`, so with more contrast the
   whole ring shows on the dialog, the scrub bar and the mute, and under forced colours, which drop
   the ring's white shadow, its outline is `Highlight` (`focus-ring-contrast.test.ts`).

8. **Posters fill in off screen as well** (the owner, 2026-11-11): "Can we make the browser continue
   filling out posters for offscreen items so that it's not fetching on navigation? Even if it's on a
   lower priority, it's still nicer than having to scroll and wait. Ideally we'd fetch from where the
   cursor is, in the up/down direction they last scrolled." The posters off screen are fetched at a low
   priority, outward from the focused poster, in the direction of the last scroll first. Measured
   on the stick for memory and for the cost to a press.
   - A window, to bound memory (the owner, 2026-11-11): "make sure that, say, the 100 items before and
     100 items after are filled (giving a good buffer of scroll room). Every time the user scrolls,
     that fill window changes, so if they're not scrolling faster than it can fill, it looks
     infinite." Posters outside the window may be let go.
   - The order (the owner, 2026-11-11): "Fill the next 100 posters in each direction, filling first
     in the vertical direction they last moved, or if they haven't moved, alternate 1 row down, 1
     row up, until we fill both windows."
   - Built. On the stick, the window costs about 7 MB more memory, and a press costs the same as
     before.
9. **Heavy stretches are cut into shorter pieces, so a device's buffer holds them at full quality**
   (the owner, 2026-11-11, "Agreed with option 1", after: "I just want to make sure we're not
   locking away full quality unnecessarily"). Found on the owner's second Fire TV (AFTSSS, 922 MB),
   on /play/1504 at about 200 s:
   - At the 1080p rung (average 10.7 Mb/s, peak 41.5 Mb/s), the 10 s pieces are up to 21.4 MB.
   - Silk on a 1 GB device holds 30 MiB of picture, which can't take the playing piece and the
     next. It refuses with bufferFullError, the player flushes and fetches again, and the picture
     runs out: a 2 s hitch, or a stop that never recovered (item 10).
   - Stepping down a rung is only the safety net, for a piece that can't fit even cut at every
     keyframe.
   - The design question the owner asked (2026-11-11): "Are we able to pre-emptively get the bitrate
     at each point of the video in a quick scan? Then the device could tell us its buffer size and we
     could intelligently feed it appropriately sized pieces." Agreed (the owner, 2026-11-11, "agreed with
     your plan"):
     - The grid's local rule gains a cap on a piece's bytes. A piece whose bytes would pass the cap
       ends at the next keyframe, so each boundary still depends only on what is near it.
     - The bytes are the read-through's bytes in each second, which the core already stores, so
       neither the node nor the schema changes. The cap is 5 MiB, a sixth of Silk's 30 MiB, so the
       playing piece, two ahead and the room behind fit.
     - One grid serves every device, sized for the smallest buffer (Silk's 30 MiB). The device's
       limit decides how many pieces it keeps ahead, not how they are cut. A grid per device would
       multiply every film's stores and re-cuts.
     - A changed grid is a new store, so films with heavy stretches are cut again once.
     - The grid must not move under a playback: one begun before the read-through found the bytes
       stays cut on its keyframes alone to its end, as one begun on time stays on time.
10. **The player recovers after the buffer is full, and says so when it can't** (found 2026-11-11 on
    the same Fire TV; each seriously hurts playing, so they are folded in):
    - (a) After bufferFullError and its flush, a 0.12 s hole was left at the play position
      (position 200.66 s, the next picture at 200.78 s), and playback stood still for good. The
      player steps over a hole it is stopped at. Built: hls.js steps a hole only within a piece it still
      tracks, which the flush had taken; the player now steps one of at most 1 s after a second
      standing in it (`holes.ts`, VQ298).
    - (b) The page's WebRTC to the core closed at 12:42:51 UTC and the page neither reconnected nor
      said anything. **Found: the page itself left then, and nothing is to be built.** The core logged
      the end as "the browser closed it", which it says only when the browser ends the SCTP
      association cleanly (`endWithItsSCTP`, rtcapi/ended.go): the page's own close at `pagehide`
      (`transportsUsed`, kept-path.ts) or its document torn down. A renderer killed outright closes
      nothing, and its end reads "ice failed" some 30 s later. A connection lost while the page lives
      is replaced, and the time without one is told once one is back (rtc-reopen.ts, W2d); the page
      Silk restored afterwards connected and told its refused start (c). Left for the owner: whether
      a leaving page should tell the core's log that it left (`pagehide`, persisted or not), so a
      close like this one reads as the page's going and not as a lost connection. Its message has to
      go before the close, which may drop what is still queued, so it is not certain to arrive.
    - (c) When Silk restored the page after Fire OS had killed it, the browser refused to start
      playback on its own (NotAllowedError). The page showed a paused picture with no prompt, so it
      looked stuck. Proposed: the page says playback is paused and puts focus on Play. The wording
      and look are the owner's to approve.

### From the 11-22 batch, next batch (the owner agreed 2026-11-11)

- **One icon library.** The 55 icon drawings sit in 25 files, most beside the one screen that uses
  them, so a second screen can draw a near copy with other line widths. Every icon outside the
  player moves into one `icons.tsx`; the player's set stays in `player-icons.tsx`. Each drawing is
  kept as it is: a refactor with no visible change. The UI gallery shows them all side by side. One
  file costs the page nothing: the client is one bundle, and the build drops an icon nothing uses.
- **A film of the owner's matches the wrong film** (the owner, 2026-11-11): "'[The film]' is still
  being matched to the 2014 Korean film whose name translates to [its name] rather than the 1986
  film." Find why the identification prefers a film whose translated title matches over the far
  better-known 1986 film, and fix the ranking.
- **A Firefox walk failed once under load** (the gate, 2026-11-11 15:50 UTC, load 5.6 to 8.9):
  `input-walk.browser.test.tsx`'s "keeps the focused film in view as it moves down a long list"
  found focus out of view (`isFocusInView` false) after a press; alone it passes 12 of 12. Focus
  scrolls by `scrollIntoViewGently` (`focus-navigation.ts`), at the press: find what moves the list
  after the scroll under load (more posters drawn, the banner), as the rail's flake was found.
  **Again, after the frame-focus fix (CI, 2026-11-17 11:31 UTC, the v0.8.2 tag's push):** the
  desktop window's case, `isFocusInView` false at line 122, in Firefox; the same commit passed on
  main's push. So a third cause, not the frame's focus. Not yet ruled out: a row's height changing
  after the press (the grid's columns read by a ResizeObserver, `grid-columns.ts`) and the banner's
  height (`--banner-height`, read by one too, `app-shell.tsx`); not it: D495 §4's row shapes, as every
  film's card is upright.
  **Found and fixed (2026-11-17):** it failed on every run of the tag's CI (3 of 3), not now and
  then. The grid's rows are skipped while off screen (`content-visibility: auto`, guessed
  `18rem` tall, browse.css). Firefox scrolls by the guessed size, and the rows the scroll brings into
  view are laid out at their own size a frame later, moving the focused film past the window's
  bottom (43 px, the desktop's 6 columns' cards being taller than the guess). On two CPUs here
  the walk failed 6 of 10 runs, and 0 of 10 once `scrollIntoViewGently` scrolled again as the list was
  laid out over the next three frames (idiosyncrasies.md, "Firefox scrolls by a skipped item's
  guessed size"). Main's push had passed because its CI ran no browser test the change reached.

## The 11-23 batch: Chromecast (the owner, 2026-11-11)

Before the 11-22 batch's next-batch list (the owner, 2026-11-11: "before we start on those, I want
to do some work on chromecast as the next batch"). The owner has set the Chromecast up in Google
Home and cast to it from YouTube; Google's Cast Developer Console is still to do (the steps under
"Chromecast test steps for the owner (2026-11-08)", walked through again 2026-11-11: the serial is
the one the TV shows when the console page is cast to it), and then VQ286 and VQ287 can run.
Corrected 2026-11-11: the lead had written that the console was already done.

1. **An Experimental page, gated by Show debug tools** (the owner, 2026-11-11: "What I want
   initially is a way to navigate to the chromecast pages of ours. So first step in the next batch
   will be to make an 'Experimental' page that's gated off the 'show debug tools' account setting.
   This will be where we put all of the links to things we're experimenting with."). Today the lab
   (`/lab`, lab.tsx: its probes, the Cast lab, the UI gallery) has no link in the rail, by test
   (app-shell's and app's `not.toContain('href="/lab"')`), but This device's "For testers" section
   links it (Device tests, and the Sound timing test) while the server's admin setting Offer Device
   tests (`shouldOfferDeviceTests`, off by default, the owner, 2026-10-25) is on; off, every lab page
   says "Device tests are turned off on this server." So two gates would meet: the server's setting
   and the account's Show debug tools. Corrected 2026-11-11: the lead first told the owner the lab
   had no link at all.
   **Superseded the same day (the owner, 2026-11-11):** "We'll leave the existing lab things alone.
   I'm fine with just having 'Experimental' take you to the /lab page and leaving everything else
   as-is. I'm the only one using these tools right now anyway." So the entry links `/lab`, the lab
   keeps its own gate (Offer Device tests) and every probe, and nothing moves or is retired (this
   replaces the owner's earlier "c", and the question of retiring the remote and extend probes).
   **Its entry (the owner, 2026-11-11):** "Put it as an entry right after 'Your account', visible
   only when show debug tools is on." Who sees it follows from the gate: any account with Show debug
   tools on.
2. **Noted (the owner, 2026-11-11):** YouTube's Android app casts to the owner's Fire TVs.
3. **Found on the first run (2026-11-11, the owner's 3rd-generation Chromecast "Attic TV", CrKey
   1.56, Chromium 90, 1280×720):** our receiver launched (*CAF started*, nothing blocked, its report
   in the core's log, WebRTC's loopback connected in about 1 s; H.264 to High 4.2, no HEVC, VP9 or
   AV1; AAC, AC-3, E-AC-3, Opus, FLAC). Three faults of the lab, for this batch:
   (a) the Cast SDK's failures are logged as a bare "failed": `requestSession`, `loadMedia` and
   `sendMessage` reject with a bare code, which `failureText` drops (fixed in the lab's
   cast SDK adapter, with `lab-cast-sdk.test.ts`);
   (b) opened at the core's own name, the lab sends the receiver no way to its core, and the
   receiver, served from `orpheum.dev/cast/`, asks `orpheum.dev` for the film, which answers 404;
   (c) the receiver's own log of a play (how it reached the core, "playing", a failure) shows only
   on the TV, never in the sender's log or report. Also: "Start a playback of it" casts nothing (it
   fills the address), and the page's order does not say so; the order is the owner's.
   (d) **Why the film never started from the client origin (18:15 UTC):** the receiver reached the
   core directly at its LAN name and asked for the playlist, then only stalled at 0.0 s. The
   receiver runs on `https://orpheum.dev`, the loader's origin, and the core's `crossOrigin`
   (internal/core/api/cross_origin.go) lets the loader's origin call only `/health` and the
   sign-in's hand-off (D308 §4): so the path race's health check answered, the direct path was
   chosen, and every byte request was refused by the browser (a preflight from orpheum.dev is
   answered 204 with no Access-Control-Allow-Origin, checked from the sandbox). The client origin
   serves `/cast/` too, with CAF's policy. To unblock the test: the console's receiver URL set to
   `https://<core id>.orpheum-client-test.com/cast/`, which the core allows. Owner's call for
   real use: one receiver URL serves every core, so either the core allows the loader's origin
   the byte paths, or the receiver from the loader's origin goes over WebRTC only (no CORS).
   **Then (the owner, 2026-11-11, 18:25 UTC):** "it's playing now" with the receiver URL at the
   client origin: the receiver reached the core directly and the film played (VQ58 passes).
   (e) **Make it a cast target passes at home** (the owner, 2026-11-11: "#1 passed"; the core
   logged Attic TV activated by a code, its session begun direct from home, its live connection).
   **A cast to it is taken but never played** (the owner: "it said on the tv 'cast 1 from Chrome on
   MAc: [the film]', but it didn't stop playing [the one already playing]"). The core logged the cast (file 1504),
   the receiver's Use and its joining the cast's session as its video, then nothing: no `/playback`
   from the Chromecast. The cause, in web/apps/cast-receiver/src/device.ts: `CastDevice.receive` only
   joins the session and follows its group (`stepsToFollow`), but in a cast the receiver leads the
   session (casts.go `startCast`), so the group has no film until the receiver plays one; the web
   app's receiver instead opens the handed film itself (live.tsx `useReceiving`, `receivedRoute`).
   Also: a cast handed again with a new film under the same cast id is ignored (`handed.castId !==
   this.castId`), and the lab's own film (lab.ts `LabReceiver.playback`, on the same video) is not
   stopped, so it kept playing and the receiver told the session its position (185 s) as a player of
   no film. The fix: play the handed film (`fileId`, `positionMs`, `isPaused`) on each hand whose
   film changed, stop the lab's film first, then follow the sender's commands.
   **The owner, 2026-11-11:** "We'll do the code changes after this batch completes. I don't want
   to turn orpheum.dev into a relay server, so I guess webrtc is the only way for chromecast?" The
   lead answered that neither way of 3(d) relays through orpheum.dev (its page only runs the
   receiver; the film goes from the core to the Chromecast either way); the owner's choice between
   them was then made (the owner, 2026-11-11: "ok, we try webrtc only then"): **the receiver from
   the loader's origin reaches the core over WebRTC only**, at home too; the core's `crossOrigin`
   is unchanged. Owed with it: whether a Chromecast and a core behind each kind of router open the
   link without a relay. Built after the 11-22 batch, with 3(e).
   **3(e) built (2026-11-12, "fix(cast-receiver): a Chromecast plays the film a cast hands it"):**
   the receiver plays each handed film itself (where the sender stood, else where the person left
   it), puts it on the session it leads, follows the session only once the group is on it, puts on
   a new film handed under the same cast, and stops the lab's own film first. VQ287 shows it.
   **3(d) built (2026-11-12, "fix(cast-receiver): a Chromecast served from the loader reaches the
   core over WebRTC only"):** the lab's sender names its page's origin, the core's client origin, in
   the reach it hands the receiver; the receiver tries the core's own names only where it is served
   at that origin, and otherwise connects over WebRTC through the discovery at once, its screen
   saying so. A sender that names none (an older client) has it go over WebRTC too. Still owed: the
   routers question above, which VQ286's relaunch begins to answer.

4. **A heavy stretch plays at full quality wherever it fits, and steps down only for the chunks that
   do not** (the owner, 2026-11-11, on VQ294's run: "how can we handle a situation where a heavy
   stretch makes a 21mb chunk? I'm not interested in just making VQs pass for the sake of passing
   them. I want a good user experience."; then, of the lead's way 1, "OK, that sounds good"). Built
   after items 1 to 3. What the run showed: the film's own picture is copied, so a chunk starts only
   at the source's keyframes, 10.4 s apart in /play/1504's heavy stretch (and in many downloaded
   films), and a run between two keyframes cannot be cut or partly evicted, every frame of it
   depending on its first. At a chunk's end the browser must hold the whole chunk playing and the
   next one's start: the bound is a pair of neighbours against the device's picture buffer (about
   30 MiB in Silk on a 1 GB Fire TV), not any one chunk's size; 23 MB chunks beside small ones
   played without a stall. The sized grid's 5 MiB (`largestChunkBytes`) is therefore the wrong
   measure where keyframes are far apart. The way agreed: where the chunk playing and the next
   would not fit together in the device's buffer, the player takes that one chunk from the encoded
   rung just below the film's own picture, at its height (the rungs' keyframes are the copied
   picture's, slow-links.md §10), then goes back up; a device with room never steps down. Owed in
   the design: how the player knows its buffer (the device's memory, or its first bufferFullError)
   and each chunk's bytes at each rung (the copied picture's from the read-through; an encoded
   rung's bounded by its peak rate). The ways not taken: re-encoding the heavy stretches for every
   device, spliced into the copy (H.264 8-bit only, so not for HEVC or HDR films, and a decoder
   restart at each splice); and handing a heavy chunk to the browser in pieces of about a second
   (best on paper, but it rests on how Silk and hls.js evict mid-chunk, hls.js's support for it is
   experimental, and a single run over about 28 MB still cannot fit). VQ294 is rewritten with it:
   the heavy stretch plays at 1080p without a stall, stepping down only for the chunks that cannot
   fit. VQ298 (a hole a buffer-full flush cut) waits on it too, and is run on film 1504 around 3:30,
   where the owner's Fire TV stood still (the owner, 2026-11-11). **What was owed is D464**
   (2026-11-12): each chunk of the copied picture says its bit rate in its playlist; the buffer is
   the table, a Fire TV by its name, and the first refusal, remembered; a pair passing 0.9 of it
   takes the next chunk from a lower rung, each rung counted by its own bytes.

## From releasing v0.5.0 (2026-11-12), next batch

v0.5.0 tagged by the owner after a full `make check-pr BASE=v0.4.0`; the owner, on film 1504's run
below: "agreed. Release anyway". Found by the lead:

- **A tab never gives up on a playback the server no longer has.** On staging a signed-in Chrome on
  a Mac has asked for chunk 457 of one playback, picture and sound, about once a second for 11 hours
  (still at 07:13 UTC: some 470 requests in 10 minutes), each answered 404 `playbackGone` ("the
  server restarted since it began, or it ended; start it again"). The player should stop asking on
  that code and say so, or start the playback again, not retry it forever. **Done in the 11-23
  batch (the owner, 2026-11-12: "agreed. go ahead"):** "fix(player): a chunk the core answers 404
  ends the playback at once, where it was asked for again forever"; the failure's report learns
  the playback is gone and the page opens it again where it was.
- **Go 1.26.11, for GO-2026-6859** (net/http's MaxBytesReader racing the request's headers crashes
  an HTTP/1 server; check-vulns says our code reaches it). **Done in the 11-23 batch:** "build(go):
  Go 1.26.11, for GO-2026-6859, an HTTP/1 server crash our code reaches", and Connect's toolchain
  line with it.
- **Film 1504 played through on the testing Fire TV at v0.5.0** (1080p throughout, 80 of 28,937
  frames dropped), with two stalls, both item 4 of the 11-23 batch: 2.2 s at 0:13, a
  bufferFullError (the player assumed a 157 MB picture buffer where Silk holds about 30 MiB) whose
  flush left a 0.13 s hole that the hole-skip stepped over; and about 15 s at 3:22, standing still
  with 9.2 s loaded ahead until the core judged the top rung unplayable and stepped down one. VQ298
  stays unticked: the stand-still at 3:30 now ends, but not by the hole-skip.
- **A chunk lost with its WebRTC connection lowers the quality for a minute and can leave a hole.**
  The owner's Firefox 157 on a Mac, on staging (2026-11-12, 09:04 UTC, film 1504 at about 7:07), on
  Wi-Fi that was dropping out ("bad enough for SSH sessions to break"): the connection carrying the
  picture had no bytes for 8 s, the page took it as gone and opened another within half a second, and
  the chunk on its way failed (`fragLoadError`). hls.js took that as reason to force the ceiling from
  level 5 to 4 ("forced by hls.js"), held for a minute until the step-up, and a 0.17 s hole it left at
  8:30 was stepped over with a 252 ms stand-still. The film did not stall: 30 s was loaded ahead. A
  chunk lost because its connection was lost should be asked for again on the new connection at the
  same quality, neither lowering it nor leaving a hole. **Fixed (2026-11-12):** hls.js asks a chunk
  again online only after a status it takes as the server's, and took the lost chunk's status 0 for
  its quality's failure; the player's load policy now asks a chunk nothing answered again twice in a
  row at its quality, 1 s and then 2 s later, on the connection up then, before hls.js tries a lower
  one (`unansweredAskAgainCount`; idiosyncrasies.md, "A chunk whose connection was lost, the browser
  online, is taken for its quality's failure").
- **A cast can take a while to start playing on the Chromecast** (the owner, 2026-11-12, after VQ287
  passed: "Some of the casts can take multiple [seconds] to start playing video"). On staging's log,
  each cast from 09:39 to 09:41 UTC was taken within 0.25 s, and its group began playing 2.6 to 4.5 s
  after the cast was made (the receiver asking for the film, loading it at the sender's place and
  playing it). Where those seconds go (the playback decision, hls.js's first chunks at the sender's
  place, the receiver's play) is to be measured on the TV before it is worked on.
- **Firefox's browser tests flake under the full run** (the owner, 2026-11-12: "We've had a lot of
  firefox flakes in recent times"). The latest: `make check` at the end of the 11-23 batch failed
  only in Firefox's player-widgets.browser.test.tsx, "draws the focused scrub bar with no ring, and
  fades it a little while a key's focus is on a button", at `scrub.matches(":focus-visible")`
  (line 362), false; `make check-pr` had passed on the same tree minutes before, and the file alone
  passed three runs of three. Focus that a key's press is to give, read while the whole run loads
  the machine, is the likely common cause. The same test failed in the next `make check` too. What
  brings it on (2026-11-12): the file alone under twelve busy-looping processes passed three runs of
  three; four key-walking files together in Firefox alone passed two of two; the whole suite in
  Firefox alone passed (355 tests); the whole suite in both browsers at once, as the gate runs it,
  failed once in two, in Firefox again but another test (input-walk.browser.test.tsx, "keeps the
  focused film in view as it moves down a long list, clear of the banner"). So the failures come
  with Chromium running beside Firefox, not with load alone. **Found and fixed (2026-11-12):** in
  Firefox a page opening takes the focus from the test frame of the page opened before it, and
  vitest opens more Firefox pages mid-run as Chromium's files end; every test frame now takes its
  focus back on its window's blur (idiosyncrasies.md, "A page opening in Firefox takes the focus from
  the test frame opened before it"). Running the browsers one after the other was tried and dropped:
  30 s slower, and it still lost one Enter.
- **The lab says the Chromecast is a cast target before the core has taken it.** On the owner's
  Chromecast (2026-11-12), its Orpheum device removed, Make it a cast target used the TV's kept
  sign-in and the page said "Attic TV is a cast target" at once; the core then refused the sign-in,
  the TV forgot it, and nothing told the page. The lab's `device` message goes as the receiver
  starts connecting (`lab.ts`, becomeDevice); it should go once the live connection is welcomed, and
  a refusal should tell the page so, which then offers to pair afresh.
- **check-pr's time, two gate changes (the owner, 2026-11-12: "put those two fixes in the next
  batch").** The Chromecast batch's check-pr took 14 minutes, 711 s of it revert-red, whose worst
  files were three in `internal/core/api` at 250 to 300 s each, most of it `go test` on the whole
  package. The owner asked whether a passing `make check-pr-failed` could stand for a full check-pr;
  as it is, no: it skips every step that passed whatever the fixes changed, probes only the files
  that failed (not the fixes' own), and skips the commit steps for the new commits. Its safe form
  would re-run what a full check-pr with kept passes already re-runs, so the time is cut instead:
  1. **The background probe keeps running beside a session's test runs.** It was stopped by each
     of the lead's test runs and commits in turn (`scripts/background_probe.py`, the lock in
     `scripts/gate_lock.py`), so check-pr found few files already probed.
  2. **Revert-red runs the tests that name a file before its package.** A probe that goes red on
     the named tests stops there; the whole package (and its dependents) runs only when they stay
     green (`scripts/check_revert_red.py`).

- **A discovery test failed once under a full run** (the gate, 2026-11-12 03:02 UTC): `make check`
  failed only in `TestSignal_ADiscoveryRestartedBehindALinkLeftOpenIsFoundAgainAndAnswered`
  (internal/core/discovery), after 0.87 s; the next `make check` passed, and the test passes alone.
  It restarts a fake discovery behind a link left open and waits for the redial, the logged return
  and an answered offer: find which of the three it reads before it has happened under load.

## Two casting requests, pending (the owner, 2026-11-12)

- **Important: a cast to one's own device asks nothing on that device.** The owner: *"Chromecast
  doesn't require any kind of confirmation on the cast-to device, so we should also not confirm on
  the cast-to device. We're actually more secure even if we do this, because we can only
  orpheum-cast to devices logged in as the same user."* This reverses D358 §1, §3 and §4 (the
  "‹Device› wants to play ‹Film› here" prompt, Not now, and the minute's timeout), as a new decision.
  To settle with the owner before it is built: D358 added the prompt for the browser's activation,
  not for safety. A browser receiver (the Fire TV's Silk, Chrome on a computer) plays sound only on a
  page pressed since it loaded, and goes full screen only within moments of a press
  (idiosyncrasies.md, "A cast receiver is started by a message, so the browser gives it neither sound
  nor full screen"). Without the prompt, a receiver page not pressed since it loaded plays muted
  until a press (D358 §5's prompt), and none goes full screen by itself. Our Chromecast receiver is
  unaffected: CAF's page plays with sound and fills the screen.
- **Less important: a temporary sign-in for one cast, by "Get a code".** The owner: the person opens
  orpheum.cc on the device, presses "Get a code" and scans it with the phone, whose page then offers
  two paths, **Claim this device** (today's sign-in) and **Cast to this device**. Cast to this device
  starts a cast to it at once, and when the cast ends the device is dissociated: the same life as
  D465's guest receiver, which is listed nowhere and keeps nothing, but reached through the device
  code sign-in (D293's device codes) instead of Google's picker.

## A password reset link, for a later batch (the owner, 2026-11-12)

The owner: *"On a user's info page, I press the button 'New reset password link', which creates a
link that's valid for one reset or can be cancelled, similar to the invite link process. I then
pass that to the user, who can follow it to enter a new password. Until they complete the password
reset, the link remains valid, up to its expiry date (let's make it 1h for starters)."*

Most of it is built: a person's page has **New link** (`user.tsx`, `POST
/users/{id}/registration-invitation`), which makes a registration link shown as a link and a QR
code (`IssuedInvitationView`). Following it, the person chooses a new password (`register.tsx`,
D218 §5). Using it ends the person's other links and signs them out everywhere (D218 §5's 2026-10-13
amendment, D318 §2), and until then their old password still works. What the request changes:

- **The name:** "New reset password link" in place of "New link", and wording that says a reset.
- **Its life:** 1 hour, where a registration link lives `registrationInvitationLifeDays` (7 days by
  default, `settings/registry.go`), the same setting as a first invitation's.
- **Cancelling it:** the person's page shows the outstanding reset link and a Cancel, which revokes
  it (D318 §3 already provides the revoke; no screen offers it for a registered person).

Decided (D466, the owner's answers 2026-11-12): a new reset link cancels any outstanding one; its
life is a setting of its own, 1 hour to start; the page shows until when one is live, with Cancel
and Renew (a new link and code in its place), and never the outstanding link again.

A small mismatch in the meantime: the route's summary says "withdrawing the old"
(`internal/core/api/accounts.go`), but the earlier links stay live (D318 §1). Fixed with D466: a
reset link does replace the outstanding one, and the summary says so for it alone.

## The 11-24 batch: overnight (the owner, 2026-11-12)

The owner, after releasing past v0.5.0: *"You'll run as many as you can autonomously. If you run out
of things, find technical debt to fix, and do a code and architectural audit, then fix anything you
can do without my input. Then do research runs for any future plans that aren't well fleshed out."*
The numbers are those of "From releasing v0.5.0 (2026-11-12), next batch" and the list given to the
owner; X1 to X4 are the owner's. Deploys go to staging only; production waits for the owner.

**High priority:**

- **X1. No confirmation on the cast-to device** (D468, the first of "Two casting requests,
  pending"). Asked what a browser receiver does with no press since its page loaded, the owner chose
  that it waits for one press, "Press OK to start", with no Not now and no time limit.
- **1.** A chunk lost with its WebRTC connection is asked for again on the new connection at the
  same quality, neither lowering it nor leaving a hole.
- **2.** Where a Chromecast cast's 2.6 to 4.5 s go, measured and cut. The owner allowed about ten
  casts tonight to the Attic TV Chromecast from the testing Pixel 3a, on staging, knowing they may
  switch the TV on over HDMI-CEC.
  - **Not measured yet (2026-11-13, 00:15 to 00:40 UTC): the Pixel found no Cast device. No cast was
    made (0 of the ten).** Chrome on the Pixel, signed in to orpheum.dev as lead-tests, opened the
    picker from the Cast menu's Chromecast three times, once after the Pixel's Wi-Fi was turned off
    and on, and each time said "No devices available". Chrome's own menu offered no Cast either.
    The Pixel and Attic TV are on the same network ("st"), the Pixel pings it, and nuc7, on the
    wire, finds it by mDNS at once (192.168.111.129, Cast firmware 1.56.291998). The Pixel's log
    shows its mDNS discovery failing about once a second ("AOSP-MdnsDiscoveryManag: Error while
    decoding multicast packet", over 157,000 so far). A restart of the Pixel, to clear it, left the
    phone at its PIN, which no agent has: the owner unlocks it before the next run.
  - **The stages, from the code, and where each is read on the next run.** The core makes the cast
    only once the receiver has launched, traded its grant and been welcomed (`castToAGoogleCastDevice`
    in `web/apps/web/src/google-cast.ts`), so the 2.6 to 4.5 s leave out the launch; it is timed
    apart, from the press. After the cast is made: (1) the receiver takes it (`POST
    /me/casts/{id}/accept`, the 0.25 s seen); (2) it asks the playback decision (`POST /playback`,
    the core's "a playback started"); (3) hls.js loads the master and the quality's playlists, the
    init chunk and the first chunk at the sender's place, at the decision's `startAtBps` (the node's
    log says whether a chunk was made on request); (4) the receiver puts the film on the session
    (`changeItem`) only once the decision is back, the group waits for its leader, the receiver
    calls `play()`, and the group plays once the receiver reports playing and not buffering
    (`followLeader`), which is about the first frame on the TV. The core's debug log holds each
    player's change ("a device's player changed"); the receiver keeps its own timed notes from its
    start, its video's `loadedmetadata`, `canplay`, `playing` and `waiting` among them, even with
    its log hidden, and Attic TV opens its remote debugging on port 9222 while a receiver runs, so
    the notes and each load's timing (the page's resource timings) are read after each cast.
- **4.** check-pr's two gate changes (the background probe beside a session's test runs; revert-red
  runs the named tests before the package), each with a `Gate-Changed:` trailer.
  - **And a third, found by the release's check-pr (2026-11-12, 19:05 UTC):** revert-red failed in
    `apps/cast-receiver/src/main.test.ts` and `device.test.ts`, "Failed to resolve import
    \"@noble/ed25519\"", in a kept probe tree. A kept tree links the working tree's installed
    packages only when it is first made (`scripts/revert_red_trees.py`, `set_kept_tree`), so a
    package installed after that is missing from it. The lead removed the four trees, which are made
    afresh, and re-ran the step; the fix is to link the packages each time a tree is set.
- **5.** Film 1504's stalls on the testing Fire TV (the picture buffer Silk holds; the stand-still
  at 3:22 until the step down).
  - **Measured (2026-11-13, 00:27 to 00:37 UTC), staging at dev-7477c2b9 (main's code), Silk 138
    on the AFTSSS over orpheum.dev, from 0:00 to 9:23,** sampled each second over Silk's remote
    debugging beside the core's log. The player took the table's buffer: "device memory 1 GB, video
    buffer 31.5 MB … (lowMemory)", nothing learnt. Silk then died (the system killed it under
    memory pressure at 00:36:59) while the lead was reading the page's 142 event listeners over the
    debugging link, which may have caused it; it is not counted as the player's.
    - **Both of v0.5.0's stalls are gone as they were.** No `bufferFullError` in 9 minutes. At 0:13
      chunk 1 (24.4 MB) played and chunk 2 stepped down ("20.3 MB beside 24.4 MB held is over the
      room's 28.3 MB; level 2's 2.4 MB"), back up at chunk 3: no flush, no hole there. Near 3:22 the
      stand-still is 3.2 s at 3:13, not about 15 s.
    - **What remains, in 563 s played:** a 1.3 s stall at 0:03 (the start: play began with 3.2 s
      loaded and the 24.4 MB chunk 1 took 8.8 s to come); 2.3 s at 1:25 (0.2 s ahead, the next
      level-5 chunk still on its way); and 3.2 s at 3:13, standing with 7.4 s of picture loaded
      ahead (165.21–200.87), where chunk 40 had stepped down ("22.9 MB beside 10.4 MB … level 4's
      6.8 MB") yet a 22.79 MB level-5 chunk loaded in the stall and the picture from 192.24 on was
      removed before it refilled; 77 frames were dropped in it. Why chunk 40 came at level 5 after
      its step-down is not yet known (it needs hls.js's own events, not the 400 characters of steps
      a stall report keeps). 434 of 13,306 frames dropped in all. Ten rung changes after the start
      at 1080: to 480 at 14 s, 1080 at 24, 720 at 92, 1080 at 114, 540 at 201, 720 at 212, 1080
      at 229, 720 at 330, 1080 at 339, 720 at 524.
    - **New: a hole at every switch between the copied picture and an encoded rung,** both ways,
      skipped by the player's hole-skip (D464 §3 makes two switches a heavy chunk): nine in 563 s,
      at 22.4, 22.7, 26.0, 113.0, 113.2, 122.8, 218.0, 232.0 and 348.9 s, each 0.08 to 0.46 s
      wide, the picture and sound both, standing 0.2 to 0.9 s. The cause, from FFmpeg's probe of
      the chunks and hls.js 1.7.3's passthrough remuxer: the copied picture's MP4 track counts in
      1/16000 (the Matroska source's 1/1000, doubled by the MP4 muxer until past 10,000), every
      encoded rung's in 1/24000 (the encoder's frame rate). When a chunk's timescale differs from
      the one hls.js holds, hls.js maps the chunk's first decode time onto its playlist start and
      takes a new time offset for the whole stream; the copy's first picture is decoded 0.083 s
      before shown and an encoded rung's 0.042 s, so each switch moves the timeline by tens of
      milliseconds and leaves a gap. The chunks themselves agree: the keyframes and display times
      of every rung line up with the copy's to the millisecond.
    - **Proposed, not built (the owner's call): every encoded rung keeps its source's time base.**
      FFmpeg's `-enc_time_base:v -1` gives the encoder the demuxer's time base, so the MP4 muxer
      makes the same timescale as for the copy: on a synthetic Matroska film, copy 1/16000,
      encode 1/24000 as now, encode with the option 1/16000; on an MP4 source all three 1/24000.
      Two reasons it is not built here: an MPEG-TS source's encode with the option ran past three
      minutes at full CPU on a 6-second clip and was killed (not understood yet), and a store's
      init is written by every run, so a store made at 1/24000 and continued at another timescale
      would mistime its old chunks: the change needs every encoded store made again, by a new
      store key (D392 §3). The other way, all on one fixed timescale such as 90000, re-makes the
      copies too and rounds a 1/24000 source's times.
    - **Built (the 11-25 batch's item 5), and why MPEG-TS ran away.** With the node's own command
      line (`-f segment`, x264, `-force_key_frames` at the bounds) on a synthetic 6 s lavfi film
      at 24 fps, H.264 in MPEG-TS, `timeout 60` on each run: `-enc_time_base:v -1` alone wrote
      129,727 pictures for 1.44 s of film before it was killed at 60 s, FFmpeg logging
      `*** 3753 dup!` at each picture. The cause is FFmpeg's `-fps_mode auto`, not the source:
      the `segment` muxer lacks `AVFMT_VARIABLE_FPS`, so auto picks a constant frame rate, and a
      constant frame rate at the encoder's time base fills every tick: 1/90000 is 3,750 ticks
      a picture at 24 fps. The same run on an MP4 source (1/24000) wrote 48,000 pictures a 2 s
      chunk, and on a Matroska source (1/16000 in the MP4, 1/1000 at the encoder) 2,000 a chunk,
      41 times over, which the measurement above did not see. Writing straight to an `.mp4`, no
      `segment` muxer, auto picks a variable rate: 96 pictures in 547 ms. So the option goes
      with `-fps_mode:v vfr`, on every encoded rung whatever the source (spelled `demux`, -1's
      undeprecated name; `internal/node/chunks/arguments.go`, `encodeTimeBase`). The integration
      test now counts in the copy's timescale for a Matroska (1/16000) and an MPEG-TS (1/90000)
      source, every picture once; with `-enc_time_base` alone it made 147,456, 12,040 and
      1,081,920 pictures of the films' 288, and with neither option the MPEG-TS film's encode
      already repeated one picture (289; `vfr` drops it). A quality's store key is now its
      grid's id and the first 16 hex characters of the SHA-256 of its picture's facts key and
      `;encode=sourceTimeBase` (`internal/core/chunks/streams.go`, D392 §3), so every encoded
      store is made again once, at its next play; the copies' and sounds' keys are kept. The
      hardware encoders at the source's time base are untested here: VQ314.
    - **Built (the 11-25 batch's item 5): a heavy first chunk is waited for by its size.** The
      start gate's wait, margin × the next chunk's reckoned load, is the floor; where more, it
      waits for the next chunk's bits over 20 Mb/s (`heavyChunkLoadKbps`, a little under the
      22 Mb/s the 24.4 MB chunk 1 came at), never more than `refillAheadMs` (10 s) nor what hls.js
      loads ahead: 24.4 MB waits 9.8 s, 10 MB 4 s, 2.4 MB 1 s, under the bound's wait for most.
      It is in the SDK's `readyAheadOf`, so a seek, a follower's refill and a refill after a stall
      take it too (`web/packages/sdk/src/ready-ahead.ts`). It amends the start gate's rule (the
      owner, 2026-10-28; D352 §5): the wait no longer rests on the bound alone.
- **9.** Up next warms the next episode, without releasing the playing film's tokens.

- **X7. A password reset link from a person's page (D466), wanted by 2026-11-13** (the owner,
  2026-11-12: *"I'd like to have that by tomorrow if we can"*), folded in from "A password reset
  link, for a later batch" above: the button reads New reset password link, the link lives its own
  setting's time (1 hour to start), a new one cancels any outstanding one, and the page shows until
  when one is live, with Cancel and Renew, never the link again.

**Medium priority:**

- **6.** The discovery test that failed once under a full run.
  - **Found (2026-11-12): the test's clock driver moved the fake time past a timer not yet armed.**
    `signalOverTime` called `AdvanceToNext` every 100 ms of real time, which jumps to the earliest
    timer armed *then*. Under load, a pong's wait not yet armed when the tick came let the time jump
    to the next health check, and the wait counted from there, so the dead link was found seconds
    late, past the bound; a delay of 150 ms before the pong's wait is armed fails both silent-link
    tests every run, "dialled again 1m1s after it opened" (0.7 s each, as the failure's 0.87 s).
    And `holdSignalling` returned without waiting for its ping and health goroutines, whose armed
    timers outlived the connection into the next dial. **Fixed:** `clocktest.Fake.AwaitArmed`, and
    the driver moves the time only once both of a connection's timers are armed; `holdSignalling`
    waits for both goroutines; `pingsUnanswered` counts a ping until its pong's wait is stopped.
    The same injected delay passes now. The other `AdvanceToNext` users (the node's agent,
    byteserver and diskwatch tests, subtitles' fetch) step until an answer comes and measure no span
    of fake time, so a timer armed late cannot fail them.
- **7.** One icon library: the 55 icon drawings in one `icons.tsx`, with no visible change.
- **8.** Film matching ranks a 2014 film with a similar translated title above the 1986 one.
  - **Found (2026-11-12): no ranking bug.** D412's ranking (`rankFilms`, settle_film.go) already puts
    the 1986 film first for this file's shape: no year, 148.8 minutes, votes 11,339 to 1, the 2014
    film named so only in translation; a first match, a rescan, and a rescan of a guess made under the
    old rules all take the 1986 film (a throwaway test with invented names). The likeliest cause: the
    title still follows a guess made before D412 reached the library, and only a rescan matches a
    guess again (D357 §3). **For the owner:** press Rescan this on the film; if it still takes the
    2014 film, the rescan's log names each candidate's year, runtime, votes and fit (D365 §5), which
    would show a real bug. The other way, re-settling on their own every guess the current rules
    would rank otherwise (amending D357, and keeping each candidate's original name in cache.db), is
    the owner's to choose.
- **10.** Confirm the two Firefox focus flakes are covered by "each browser test's frame takes back
  the focus a new Firefox page takes"; confirming, not new work.
  - **Confirmed (2026-11-12), by reading:** the two flakes are the ones the entry "Firefox's
    browser tests flake under the full run" (earlier in this file) names: `player-widgets.browser.test.tsx`,
    "draws the focused scrub bar with no ring..." (`scrub.matches(":focus-visible")` false), and
    `input-walk.browser.test.tsx`, "keeps the focused film in view..." (its focused tile read as not
    shown). Both are browser-mode files in `vitest.browser.config.ts`'s `include`, so the fix's setup
    file (`e2e/frame-focus-setup.ts`, calling `window.focus()` on the frame's own blur) runs in each
    of their frames, and the cause the fix names is what both failures show: a new Firefox page,
    opened as Chromium's files end, takes the focus from the frame, so `:focus-visible` stops
    matching though `document.activeElement` still names the element. `e2e/frame-focus.browser.test.ts`
    opens a page beside a kept frame and fails in Firefox without the fix. One targeted run of these
    three files in Firefox alone passed (27 tests). It does not reproduce the flake, which needs
    Chromium's files ending beside Firefox's; only the gate's full runs over the next batch show
    that, and a Firefox failure there is then a third cause.
- **11.** `TestLeave_TheSignallingConnectionItEndsIsNoWarning` (discovery), timed out once under
  load.
  - **Done already (found 2026-11-12):** the fake discovery set its ending only after the handshake,
    so a Leave right after the core saw the connection open found none to end; fixed by "test(discovery):
    the fake discovery can end a signalling connection from its handshake on", earlier the same day.
- **12.** The upstairs Fire TV's sluggishness: what more can be cut.
  - **Raised to high (the owner, 2026-11-12, on production, a Fire TV):** in the films list, for the
    first few minutes the page was open, pressing right past the first row's last poster left the
    highlight where it was, and then as many presses left as there had been rights were needed
    before the posters moved again; the alphabet rail could not be reached. After those minutes
    right reached the rail, but every move was very sluggish. The lead's guess, to check on the
    testing Fire TV against staging: the presses moved the focus onto something not yet drawn (the
    rail before it is laid out, or posters still loading), each left stepping back over one.
  - **Found (2026-11-12): Silk lays the page out each time a key focuses a `<button>`**, and the
    rail's letters were `<button>`s. Reproduced on the testing Fire TV against staging's 332 films:
    the first Right onto the rail after a load took 5–6 s in one task (3 of 3 runs), each later move
    on the rail 300–600 ms, a move between posters 45–100 ms. The page's script took about 20 ms of
    it; the rest was Silk's own, with no script on the stack: about 12,500 forced style and layout
    updates, the first time 308 full layouts, one for each poster `content-visibility` was
    skipping. While the list is still being drawn (about 40 s here, longer for a larger library)
    the posters keep changing, so each move onto the rail paid again, and the presses queued: the
    "minutes" the owner saw. A `<div role="button">` in the same place costs what a link does
    (47 ms). Not the lead's guess: focus moved where it should, only late.
    (idiosyncrasies.md, "Silk lays the page out each time a key focuses a button".)
  - **Built (2026-11-12):** "perf(web): the alphabet rail's letters are buttons by role, not
    `<button>`s". Other `<button>`s on a long list (the banner's Libraries, the list's criteria)
    still cost about 300 ms a move onto them; left as they are, moved to far less often.
  - **Built (2026-11-13), the 11-25 batch's item 8:** "perf(web): every button a key moves onto
    over a long list is a button by role". One `ButtonByRole` draws the rail's letters, every
    pop-up's opener and choices, the chips' Unwatched, Clear and the blank posters (VQ313). The
    status tray's and the player's icon buttons stay `<button>`s. The drawing: its pieces cost about
    0.6 s of the stick's time in all, so the 40 s is the pages and pictures coming, not the drawing;
    what each piece cost a move was a `<button>`'s focus, the blanks' and the openers', now gone.
    Larger pieces, two-line blanks or posters drawn only near the view change what the person sees,
    and are the owner's choice.
- **X2. A temporary sign-in for one cast, by "Get a code"** (the second casting request). After
  Cast to this device the phone goes to its home page with the device chosen as its cast target.
  The owner chose that it ends like a Chromecast session: when the phone stops casting, when the
  page on the device is closed, or after 30 minutes with nothing playing; then the device is
  dissociated.
  - **Built (2026-11-12):** D469: Cast to this device on the scanned code's page signs the device
    in as a guest receiver of the phone's (D465's machinery, reached by the device code); VQ311 is
    the owner's check, and D469's status lists the questions left open.
- **X3. An AirPlay lab for the owner to try in the morning** (airplay.md's spike), on staging alone
  (the owner's choice): a lab page behind Show debug tools, the playback grant in the media path for
  the lab alone, lasting 24 hours and revoked on Stop, trying both ways past hls.js's
  `disableRemotePlayback`. The D154 §6 amendment stays the owner's, after the spike. The owner turns
  on AirPlay Receiver on the Mac (System Settings, General, AirDrop & Handoff).
  - **Built (2026-11-12):** `/lab/airplay`, behind `shouldOfferAirPlayLab` (staging's admin turns it
    on); airplay.md's spike section says what it is, and VQ310 is the owner's check.
- **X4.** Ways to cut `make check`'s time.
  - **Proposed (2026-11-12):** [make-check-time-2026-11-12.md](../research/make-check-time-2026-11-12.md):
    batch the api tests' seeding, stamp `check-generated` and seed the lint caches, split the browser walks.
- **X6. A film's or series' page shows the no-poster still as its list card does** (the owner,
  2026-11-12: *"We display a screencap in the 'no poster' version of the poster in the listing, but
  not in the info page. We should do it in both."*). The list's card takes `noPosterStillSha256`,
  the backdrop or a frame of the video or a series' first episode (`withNoPosterStills`,
  `internal/core/library/art.go`; D362 §2); the title and series pages are sent no such picture and
  draw `Poster` without one (`title.tsx`'s TitleArt, `series.tsx`). The pages' answers carry the same
  pick, by the one function, and pass it on.
  - **Built (2026-11-12), two looks for the owner:** a posterless page with a backdrop shows the
    backdrop twice, as the page's ground and in the poster's place (the card's own pick); and the
    still is drawn at the card's small size, which may look soft at the page's larger poster.
- **X5. A library's sort is kept on the account** (the owner, 2026-11-12: *"When I choose a sort
  order in a library, it should save that ordering to my account."*). Today the sort and its way
  live only in the address (`router.ts`, `sort-choices.ts`, D366 §2). The lead's reading, for the
  owner to correct: each library keeps its own sort and way among the person's preferences
  (`internal/core/preferences`), so every device the person signs in on opens it so; an address
  naming a sort still wins, so Back and a shared link show what they showed.
  **Built** (2026-11-12): a sort chosen in one library's Sort and filter is kept for that library and
  that person (`PUT /libraries/{id}/preferences`, a `library_sort` preference at `library` scope, no
  schema change), and `GET /libraries` gives it back as the library's `sortChoice`; the library
  opened with no sort in its address opens so, on every device. A kept sort the library's kind no
  longer offers falls to the kind's default; All libraries keeps none, and Films and Series keep
  theirs in the address alone, as before. A deleted library's stays, read by nothing; a removed
  person's goes with their preferences. For the owner: whether Films, Series and All libraries
  should keep theirs too.
  **Withdrawn** (the owner, 2026-11-13, the 11-25 batch's item 5): removed, and in its place a list's
  sort and filters are kept for the way back to it, by Back or up the chain, in its address alone, the
  banner opening it at its defaults ([D470](../../decisions/working-notes.md#d470--a-lists-sort-and-filters-are-kept-for-the-way-back-to-it-in-its-address-alone-the-banner-opens-it-at-its-defaults)).

**Low priority:**

- **3.** The lab says "is a cast target" before the core has taken the TV's sign-in, and a refusal
  is never told to the page.
  - **Built (2026-11-12):** the lab's receiver sends its `device` message with `isReady: true` once
    the core has welcomed its live connection (`CastDevice`'s `onConnected`, as the guest receiver
    already did), no longer as it starts connecting. A refusal, of the live sign-in (the close frame's
    reason now reaches `LiveSnapshot.refusalReason`, over a WebSocket and over WebRTC) or of the
    reaching or pairing before it, goes to the page as `isReady: false` with a `refusal`; the page
    (`lab-cast-target.tsx`) shows it, logs it, and a refusal after readiness takes the target back.
    The words chosen, plain status text (`locales/en-lab.ts`): "Waiting for the core to take the
    Chromecast's sign-in.", and "{name} is not a cast target: {reason}. Press Make it a cast target
    to try again." The button is the offer to pair afresh: a refused sign-in is forgotten by the
    receiver (as before), so the next ask pairs. Tests: `lab-cast-target.test.tsx`,
    `apps/cast-receiver/src/lab.test.ts`, `live-connection.test.ts`, `rtc-together.test.ts`. The
    core's close reason for a sign-in it does not take is only "sign in first"; the core is
    unchanged. Only a device shows the whole.
- **13.** The release record's expiry reminder: already in, "ci: a daily run fails from a week
  before the release record expires" (2026-11-11).

**Then:** technical debt (code-debt.md), a code and architecture audit (audit-checklist.md) and what
it finds that needs no input from the owner, then research for the plans not yet fleshed out.

## Audit of the 11-24 batch (2026-11-13)

The batch's commits since 2026-11-12 08:00, read against audit-checklist.md's "At every commit"
(names, comments that drifted, one way to do each job) and for the new routes' security. Fixed
without the owner, each in its own commit: "fix(auth): the AirPlay lab's grant ends with the session
that made it" (the grant went on serving the person's film for up to its day after a sign-out or a
new password: it served as its session with no check that the session still lived); "fix(api): a
guest receiver's refusal names no Google Cast device"; "refactor(player): the chunk load policy's
names say what they decide and count"; "refactor(library): a series page's still is asked for under
series, not swapped in". For the owner, most serious first:

1. **`POST /pairings/cast` skips a typed code's check code.** `isEnteredForThemselves`
   (`internal/core/auth/guest_receivers.go`, under `CastToPairing`) takes any code the person
   claimed for themselves, a typed one too, whose check code D288 §3 says must be matched before a
   device signs in; `CastToPairing` then confirms it as matched. The web offers Cast only on a
   scanned code, which has no check code (`Checking`, `device-activation.tsx`), and D469's status
   leaves the typed path's Cast open, but the core does not hold the line: any client of the
   person's can make a device whose code it typed a guest receiver without the match. Both D469
   tests (`TestCastToPairing_SignsTheDeviceInAsAGuestReceiverOfTheSender`,
   `TestGuestReceiver_ByCodeIsCastToByTheDeviceThatAnsweredTheCodeAlone`) cast to a typed code, so
   closing it changes what they prove. **Proposed:** refuse a code with a check code
   (`known.checkCode != ""`, ErrNoPairing) and move the tests to a scanned service code; with no
   paid service, then, nothing is cast to by code. Or, if typed codes should cast, take Cast as the
   answer to the check (`POST /pairings/check` with the match and a cast choice).
   **Fixed 2026-11-13** as proposed, in "fix(auth): a typed code is cast to by no one, its check code
   Claim's": `isEnteredForThemselves` refuses a claim with a check code (ErrNoPairing), so only a
   scanned code is cast to, and `CastToPairing`'s branch for the core's own codes, unreachable since,
   is gone. Both D469 tests claim by the scanned path, the device's session taken by the service's
   hand-off, their assertions kept; `TestCastToPairing_RefusesATypedCodeWhoseCheckCodeIsClaims` casts
   to a typed code and wants it refused and still answered by Claim.
2. **A guest receiver's page asks for routes the core refuses it** (D469 §4's page, `GuestReceiving`
   in `app.tsx`, reusing the person's Play and ready screens): Stop casting here
   (`stop-casting-here.tsx`, `POST /me/casts/{id}/end`, `requireSignedIn` in `endCast`,
   `casts.go`) answers 403 "signed in for one cast alone" on the TV, so only the phone or closing
   the page ends the cast; Up next's read once the video played (`useAroundFile`, `around-file.ts`,
   `GET /files/{id}/up-next`); the levelling's waits (`useFileWaits`, `GET /files/{id}/waits`);
   a sound choice (`sound.tsx`, `PUT /me/preferences`); and, before `SignedIn` sees it is a guest,
   `GET /client-settings` and `haveBackMySessions` (`GET /me/together`) in `app.tsx`'s `SignedIn`.
   Each fails quietly but Stop. **Proposed:** `endCast` takes a guest receiver for its own cast, as
   `acceptCast` does (requireSignedInOrGuest, the registry holding it to that cast); `SignedIn`
   decides a guest before its reads (the guest's page a component of its own from `GET /me` on);
   Up next, the levelling's waits and the sound choices are not offered on a guest's page; and a
   test renders the guest's play screen against an API that refuses each route the core refuses a
   guest, failing on any request it makes to one.
   **Stop fixed 2026-11-13** as proposed, in "fix(api): a guest receiver ends its own cast, Stop
   casting here": `endCast` takes a guest receiver through `requireSignedInOrGuest`, its operation
   callable by `signedInOrGuest`, the registry's `End` holding it to the one cast it receives
   (`TestGuestReceiver_EndsItsOwnCastAloneAsAReceiverDoes`). The rest stays the owner's: `SignedIn`'s
   reads before it sees a guest, and whether Up next, the levelling's waits and the sound choices are
   offered on a guest's page.
3. **Three wait helpers** (rule 11, already past two): `elapsed` (`google-cast.ts`, the Chromecast
   batch), `waitFor` (`reopen.ts`, exported for D469's `device-activation.tsx`) and `waitMs`
   (`part-load.ts`), each a `setTimeout` in a promise. **Proposed:** one, `waitMs`, the others
   importing it; left for the owner as the rule says to stop at a third.
4. **The RTC end message is written twice with nothing tying the two:** `rtcapi`'s `End` encodes
   `{"end":true}` and its test compares it with a Go literal, while the SDK sends its own
   `endMessage` (`web/packages/sdk/src/rtc-request.ts`); the test's comment says "as the SDK reads
   it". **Proposed:** a golden file both tests read.
5. **Names for the owner (they reach the API):** `cancelResetLink`, `DELETE
   /users/{id}/registration-invitation`, cancels every outstanding registration link, a person's
   first registration links too, not only a reset link (`CancelResetLink`'s comment says so); and
   `Auth.ResetLink` gives the link's expiry, never the link (`ResetLinkExpiresAt` would read
   right). Go's `preferences.LibrarySort` is a sort and its way, where the web's `LibrarySort`
   (`router.ts`) is the sort alone and its pair is `SortChoice`, as the API's `SortChoiceBody` is:
   `preferences.SortChoice` would read the same in both.
6. **Low, for the watch list:** `lab-cast-target.tsx` reads its messages' fields with its own
   `typeof … Reflect.get` in three functions (`pairingCodeOf`, `isTargetReady`, `refusalOf`) where
   `cast-sdk.ts` has `at`; Up next's `NextWarm.warm.preload` (`watching.ts`) is never set for the
   next episode since "Up next's warm-up asks the next episode's decision alone, preloading
   nothing". **The first done** (the lead, 2026-11-13): the three read through `at`. The second left:
   `Warm` is shared with the film page's warm-up, whose preload is set, and splitting the type for
   the next episode's alone costs more than the field.

Checked and sound: a guest receiver's session reaches only `GET /me` (its trimmed body), its cast's
accept, its playback and reports, its media and the live socket, each holding it to its cast;
`castToPairing` refuses a guest sender and a code entered for someone else; the reset link is one
at a time, cancels the earlier in the same write, and shows only its expiry; the alphabet rail's
letters keep Space and Enter; `Fake.AwaitArmed` wakes on every arming; no commit prints a secret or
names a film.

## The 11-24 batch's check-pr (2026-11-13)

`make check-pr`, based at the 11-23 batch's last passing commit ("docs(plan): check-pr's time, two
gate changes for the next batch"), over the batch's 62 commits. Lint, integration, acceptance,
commits and test weakening passed first time. What failed, and what was done:

1. **The browser tier: three cast tests.** `web/e2e/cast.spec.ts` still waited for the receiver's
   question D468 took away ("wants to use this device for playback", Asking, Use); `make check`
   runs no browser spec, so it showed first here. Fixed by "test(e2e): a cast between two devices
   asks the receiver nothing, as D468 has it"; the tier now passes (34 and 4).
2. **Revert-red, `internal/core/api/playback.go`:** Up next's new `upNext` cause had no test, and
   without it the core refuses every Up next warm-up with a 422. Fixed by "test(api): Up next's
   warm-up cause is one the core takes and logs", red on revert.
3. **Revert-red, `web/apps/web/src/cast-dialog.tsx`:** D468 changed only its comment; claimed
   `Refactor-Only:` on the cast-spec commit.
4. **Revert-red, `web/apps/cast-receiver/src/reach.ts` (D467) and `web/packages/player/src/chunked.ts`
   (the lost chunk asked again):** each wiring has no test of its own (the policy it wires does).
   Fixed by "test(cast-receiver): a receiver at the loader's origin goes to its core's own name
   where it may" and "test(player): a chunked playback's hls.js settings ask again for a chunk
   nothing answered", each red on revert.
5. **For the owner, a gate: `scripts/background_probe.py` cannot settle.** With it reverted, its
   test `test_a_pass_waits_behind_the_gates_own_run_and_goes_beside_a_spot_check` waits for ever
   (the old probe waits behind any holder of the lock, the test holding it as a spot check), so
   revert-red runs past its 900 s twice, the second time alone. The test needs a bounded wait
   that fails, which is a gate edit (`scripts/tests/`): proposed, not made. Until then check-pr
   fails on this file alone.
6. **A gate idea for the owner:** a UI string an e2e spec waits for, removed from the catalogue,
   could fail `make check` (a lint over `web/e2e/` against the locales) rather than wait for
   check-pr's browser tier.

## The 11-25 batch: the owner's answers on the 11-24 batch's questions (2026-11-13)

The owner answered the questions of the three sections above, in their numbering as the lead put
them (2026-11-13). Deploys go to staging; production waits for the owner.

1. **Item 5, the hole at each switch: the lead's picks.** Every encoded rung keeps its source's time
   base (`-enc_time_base:v -1`), its stores made again under a new store key (D392 §3), once the
   MPEG-TS encode that ran past three minutes is understood; play waits for more than about 3 s
   loaded when the first chunk is heavy, scaled to its size; and a second instrumented run over
   2:30–4:00 on the testing Fire TV, with hls.js's own events, for why chunk 40 came at level 5.
2. **Audit finding 2, a guest receiver's page: as proposed.** `SignedIn` knows a guest before its
   reads; Up next, the levelling's waits and the sound choices are not offered on a guest's page; a
   test fails on any request the guest's page makes to a route the core refuses a guest. The owner
   asked whether Watch Together's guests follow the same rule, e.g. Up next shown only to a guest who
   may go to the next or previous video. Today a guest's rights are play/pause and seek alone
   (`nextRights`, D271 §4), and the guest's player shows no Up next, so it already holds; a right to
   change the film would be new (amending D271), for the owner.
   **Done 2026-11-13** in "fix(cast): a guest receiver's page asks for nothing the core refuses
   it": the signed-in page draws once GET /me answers, so the shell's tests now answer it as a
   person's (the owner's option (a)). The audio track and subtitles a guest's remote chooses play
   but are kept for no one, as `PUT /files/{id}/preferences` is refused a guest too.
   `guest-receiving.test.tsx` checks it against the API document's capabilities.
3. **X2 (D469): as proposed.** The wording stays until VQ311; a typed code is never cast to.
4. **X7 (D466):** Cancel and Renew keep their confirmation; 60 minutes stays. **New:** the page a
   reset link opens says "Choose your new password" (a first registration's keeps "Choose your
   password"); and **a bug:** the owner, re-using a used link, reached the password's entry before
   any refusal. A used or voided link is to say at once, as its page opens, that it is no good.
5. **X5 withdrawn, and in its place a list's choices are kept for the way back** (the owner:
   *"remembering the sort order could lead to confusing UX if the person doesn't remember setting
   the order"*; filters would have to be kept too, and a library could then open showing few or no
   titles with no sign why). The sort kept on the account is removed. Instead, a list's filters and
   sort are kept when the person comes back to it from what they opened from it: by Back, or up the
   chain (episode 5 → season 2 → the series → Series). The top bar's buttons open the list at its
   defaults.
6. **X6:** both looks are fine.
7. **Item 3:** the lab's words are fine.
8. **Item 12: the lead's picks, "even if it was a large change I'd still want better UX".** Every
   other `<button>` on a long list a key moves onto becomes a button by role; and the list's drawing
   in 50 ms pieces, which kept the posters changing for about 40 s on the Fire TV, finishes sooner
   or stops costing a move.
9. **X4: agreed.** One gate change for options 2, 3, 5 and 6 (check-generated stamped, the lint
   caches seeded, the web's static steps stamped, each step's time recorded), and the go for option
   4 (the two browser walks split).
10. **Audit findings 3 to 5: as proposed.** One wait helper, `waitMs`; the RTC end message in one
    golden file both sides' tests read; the names: `Auth.ResetLink` → `ResetLinkExpiresAt`,
    `cancelResetLink` named for what it cancels, every outstanding registration link
    (`preferences.LibrarySort` goes with X5).
11. **Item 8: not a matching bug, a rescan that never runs.** The owner pressed Identified
    incorrectly, then Rescan, on staging's title 13, and it still showed the 2014 film. Staging's
    log from 05:43 UTC: "a rescan waits for its library to stop changing … the write its last read
    would make: clear item 112's credits" (and 183's, in turn), every 10 s: the read-only pass would
    write those items' credits, and the filing between reads does not settle them, so library 1's
    rescans never run. A serious bug, folded into this batch.
12. **Connect's operator console:** the questions are §5 of orpheum-connect's
    `docs/plans/operator-console.md`.
13. **Item 2: on the testing Pixel**, which the owner has unlocked.
14. **The e2e strings gate: agreed.** A UI string an e2e spec waits for, gone from the locales,
    fails `make check`.

### The owner's answers on the 11-25 batch's reports (2026-11-13, later)

1. **Scanning for nearby Chromecasts and AirPlay devices: withdrawn**, left as it is.
2. **The rescan that never settles: the lead's pick.** A shared person's name and picture follow
   the newest TMDB answer that names them, recorded on the person, so every pass settles. A scan
   that can never settle is a bug: it records the error and gives up rather than waiting for ever,
   and the development cycle looks for it happening.
3. **Together guests: a next and previous right.** A client sends only the requests its rights
   allow, and the core refuses the rest. A watch-together guest has fewer rights than the host. A cast
   target has a subset of the caster's, by what it can do and where each action makes most sense: on
   one side, or on both. A Chromecast has no remote, so it shows Up next on screen, but Up next is
   picked from the caster.
4. **The scan warning for a root the node was not given** stays: a library whose folder is missing
   is a setup someone may have. The lead is to say if there is a better way to handle it.
5. **Audit finding 2, the guest's page: the lead's pick (a).** The four `App` tests' `/me` answers as
   a person; the guest's page knows it is a guest before any other read.
6. **The link page's words: agreed.** "This link no longer works", and the reason names a cancelled
   link too.
7. **The missing root's warning: the lead's pick** (the owner, 2026-11-13). A library folder the
   node was not given is logged once when it goes missing and once when it comes back, not at every
   scan; the library's row says so ("This folder is not available to the media node"); the rest of
   the library scans as now.
8. **Title 13's match: "Rescan everything" is enough** (the owner). A guess no person confirmed is
   matched again under the current rules (D357 §3), once the rescan settles; old guesses are not
   re-settled on their own, and D357 stands.
9. **A cast target's rights** (the owner): *"if the cast-to device is capable of performing the
   action, it should have permission to as well. Then the action can be performed by caster or
   castee alike."* A target without input, as a Chromecast, only shows.
10. **The operator console's WireGuard peers: the owner's laptop and phone;** the UDP port on
    prod-api is to be opened (orpheum-connect's `docs/plans/operator-console.md` §6).

## Help for a person's own AI agent at orpheum.cc, next batch (the owner, 2026-11-13)

The owner: "a user tells his agent 'I want to set up orpheum, which is at orpheum.cc'. The agent then
goes there, sees the agent metadata, and quickly knows what to ask the user to help him set up";
"If we require the user to point them to orpheum.cc/agent-help, that's special knowledge they likely
won't have. We'll put this in the next batch." The GitHub repository is public (the owner,
2026-11-13), so the help may point into its documentation.

- **Found from the bare `orpheum.cc`.** An agent that fetches the apex gets the loader's page, which
  without its script says nothing. That page itself names the help, in what an agent reads without
  running a script: a `<link rel="help">` and an `alternate` `text/markdown` link in its head, and a
  short plain-text paragraph in the page's body for one that reads only the text, saying where the
  setup help for an agent is, hidden from a person once the client draws. `/llms.txt`, the
  convention some agents look for, points to the same.
- **One source.** The help is a Markdown file beside `docs/users/install.md`, so it cannot drift from
  the guide: what to ask the person (the machine and its system, a NAS's make, Docker, x86 or arm64;
  where the films and series are and how they are arranged; a graphics card for hardware encoding;
  watching away from home, which needs an invitation), which section of the install guide each
  answer leads to, and the rules for the agent (it never asks for a password; an invitation link is
  a secret, not pasted into a chat it shares).
- **Served by connectd** at `orpheum.cc` (its `internal/webclient`, which serves the loader), as
  plain text; a core's own client page may name it too.

## AirPlay out of the lab, next batch (the owner, 2026-11-13, D473)

Once VQ310 shows AirPlay plays from the lab:

- **D154 §6's exception** (D473 §1), its test asserting the one exception under `/g/`.
- **The grant among the person's devices with a Revoke**, ending also with its sign-in (D473 §2).
- **The grant bound to its first request's address** (D473 §3): the IPv4 address and the IPv6 /64
  prefix, each family bound at its first request; another address is answered as an unknown grant.
  The address is the one the core already takes for a sign-in (the connection's, as
  `internal/core/api/session.go` reads it); the core trusts no proxy's header today, so behind a
  reverse proxy the binding guards nothing (D473 §3's risks), and trusting one is not part of it.
- **The player offers AirPlay** as the element's alternative source, the lab's setting removed
  (D473 §4).
- **The lab page's own fixes**, found in its first runs: it says when the lab is off; its ways stay
  off until a grant is held; after Stop, way B fetches a new grant instead of needing the menu
  reopened.
- **A request whose client went away under a grant is answered 500** and logged "internal error"
  (staging, 2026-11-13: the grant's session lookup sees the cancelled context); it should be logged
  as the client gone, as other handlers do.

## The lapse on the Orpheum side (the owner, 2026-11-13)

Built this batch: the System page's frozen line takes U7's words (connect's spec §3.10) without
its steps, ending "Renew it with the discovery's operator."

- **Waits for the self-hosted discovery (E-10), not next batch** (the lead, 2026-11-13): a user
  guide to running one's own discovery, which frozen's line then points to as U7's `<steps>`. No
  household can run one from public parts today: only `orpheum dev discovery` serves
  `discovery/single`, in development builds alone; `orpheum discovery` (discovery-mode.md W4b.8),
  the web client at the household's domain (W4b.5), its own STUN (W4b.3) and the home core sending
  its signed files to the VPS (D394 §2) are not built. The frozen line keeps "Renew it with the
  discovery's operator." until then, so it offers nothing no one can do.
- **With billing:** the admins' banner in grace ("Discovery ends on <date>") and a client's own
  message for a paused server none of whose direct paths answers. In the beta nothing lapses by
  date and only the owner lapses a server, by hand, so neither has a date or a case to show.

## The settings words loaded with their pages (the owner, 2026-11-13)

The 11-25 batch's check-pr spent ten minutes of revert-red on each of `locales/en-setting-labels.ts`
and `locales/en-settings.ts`, for a one-line change to each: `en.ts` spreads them into the shared
catalogue, which `i18n.ts` imports and 192 modules import in turn, so reverting either re-runs nearly
every web test and the type check. The owner asked whether they should be split by area; they
already are, and the cost is the merge, not the size.

The owner moved it into the 11-25 batch ("we might as well put the text file changes in now"), as
its check-pr runs again anyway.

- **Built: the settings words move to a `settings-words.ts`** that adds them with `addWords`, the way
  `lab-words.ts`, `people-words.ts`, `gallery-words.ts`, `system-words.ts` and `libraries-words.ts`
  already do, imported by the modules that ask for a `settings.` word (`settings.tsx`,
  `server-settings.tsx`, `system-unused-settings.tsx`, `your-devices.tsx`, `confirm-button.tsx`,
  `loader-at-loader-origin.tsx`; check each: only `settings.tsx` and `server-settings.tsx` ask for
  them). The two files keep their names, so the Go test holding a
  label and a description for every server setting reads them as now. The settings words also leave
  the first page's load.
- **Next batch: the other merged parts are looked at the same way** (`en-play.ts`, `en-cast.ts`,
  `en-devices.ts`, `en-together.ts`, …): a part asked for only by its own area's modules moves; one
  asked for everywhere (navigation, status) stays in `en.ts`.
  - **Built: two moved.** `en-credits.ts` (`credits-words.ts`, imported by `credits.tsx` alone) and
    `en-devices.ts` (`devices-words.ts`, imported by `this-device.tsx`, `your-devices.tsx` and
    `sound-delay.tsx`); none of those loads at start, and the first-page test lists both parts.
  - **The rest stay, as a module the first page loads asks for each:** `en-play.ts`
    (`reload-when-outdated.tsx`, in `app.tsx`), `en-cast.ts` (`cast-start.tsx` and `live.tsx`, through
    `google-cast.ts`), `en-together.ts` (`together-voice.tsx`'s `HostVoiceProvider`, in `app.tsx`),
    `en-orderings.ts` (`episode-place.ts`, on Home's continue watching), `en-update.ts`
    (`security-update-note.tsx`, in the shell), `en-watched.ts` and `en-warning.ts` (the poster
    cues on Home, `warning-sign.tsx` in `app.tsx`), `en-find.ts` (`browse.tsx`'s listing tools),
    `en-discovery.ts` (`client-main.tsx`, `loader-main.tsx`), `en-status.ts` (`status-tray.tsx`) and
    `en-navigation.ts` (`poster-row.tsx` on Home). Moving one of these would load its words at start
    anyway and leave revert-red's reach nearly as wide; a part whose one start-time key moved out
    (`play.updateAfterFilm`, `cast.start.*`) could move after it, for the owner to choose.

## The alphabet rail's slow jump, next batch (the owner, 2026-11-13)

**What the owner saw:** pressing a letter in the alphabet rail takes 1 to 3 seconds to move the
poster list to it.

**The likely cause, from the code:** `useLetterJump` (`alphabet-rail.tsx`) asks the server for the
letter's first title (`GET /items`, `limit: 1`, `from` the letter), then `loadUntil`
(`use-pages.ts`) reads the list a page at a time from the last one loaded, 60 titles a page
(`entriesPerPage`, `library-browse.tsx`), each read waiting for the one before and each page drawn
as it comes, until that title is among them. A letter far down a large library is many requests in
a row, each a round trip, more so away from home over WebRTC.

**To measure first:** the number of reads and their times for a far letter (S, T) in the owner's
largest library, at home and away, and which device the owner used.

**Ways to fix it, for the owner to choose:** the server answers the found title's place in the
list with it, and the client reads the titles up to it in one request, or reads only the pages
around it and leaves the gap above to fill as the person scrolls up.

**The owner asked (2026-11-13) why the app does not keep track itself**, since the whole list's
text is fetched up front (item 3 of the 11-11 answers above). What was built differs from that in
two ways:

- Films and Series read the whole list (`isReadWhole`, `browse.tsx`), but as every page in a row,
  60 titles and then 120 a request, each waiting for the one before, not in one request. A library's
  own page (`library-browse.tsx`) does not read it whole at all.
- A jump never looks at what is loaded. It always asks the server for the letter's first title,
  then waits for the reading to reach it (`loadUntil` waits on the read in flight first).

**Recommended, as the owner meant it:** the whole list's text comes in one request on every list
with a rail, a library's page included, and each title carries the letter the server files it
under, so the client finds a letter among what it holds, in the server's order, the articles and
the locale's collation included. A press then moves at once, with no request; the posters' images
follow as they near the view, as now.

## The client-server audit (the owner, 2026-11-13)

The owner saw the rail's slow jump on **Films**. The general rule they gave is principles §30: what a
person waits on comes in as few requests as it can, and what is only cosmetic (posters) follows on
a lower "eventual consistency" rung. They asked for an audit of the architecture from the
client-server side, to find where it falls short. Its report is
`design/research/client-server-audit-2026-11-13.md`; the fixes it proposes are the owner's to
order, the rail's jump above among them.

**Ordered (the owner, 2026-11-13: "Yes those sound good. Do your recommended ones in the next
batch, and then the rest in the batch after"):**

- **Next batch:** the audit's findings 1 to 4.
  - **1 and 2:** Films, Series and a library's page get the whole list's text in one answer. The
    rail jumps by each entry's `Letter`, which every entry already carries, with no request. The
    list stays held in the tab for Back. Those three together fix the rail's slow jump above.
  - **3:** sign-in's own answer feeds the first screen, and `/me` carries what the shell then reads
    separately.
  - **4:** `GET /home` answers all three of Home's rows, so Home makes one read and runs one poll.
- **The batch after:** the audit's findings 5 to 12.
  - 5: the second read on the series, episode, film and person pages.
  - 6: posters waiting in one queue with the data.
  - 7: the chain of requests before playback starts.
  - 8: reads of what the client already holds.
  - 9: the five menus that should not fetch when opened.
  - 10: the admin pages' sections.
  - 11: code loading before data.
  - 12: polls that read whole answers.

## The loader gives up on one lost connection, this batch (the owner, 2026-11-13)

**What the owner saw.** On a train's WiFi, production, Firefox on Android: "Orpheum could not reach its
server … the channel for /api/v1/client-manifest closed before its response ended", with "Addresses
tried: none".

**What the core's log shows** (read on the production host):
- **The train's network all but stopped carrying data from about 17:33 to 17:37 UTC.** Every connection from its address lost its SCTP send window down to one packet (`cwndBytes=1191`).
- **Not a packet-size limit.** The owner's other phone had carried 3 MB of video over full-size packets just before, then stalled at the same moment.
- **The loader's two tries both stalled.** The core handed over the whole 26 KB manifest each time, and about 150 bytes of it reached the phone in 33 s (`bufferedAtClose=25922`) before the train dropped the connection.

**What was wrong on Orpheum's side** (principles §28): the loader ended for good on that one lost channel and drew its failure page. The network came back within minutes, and the owner had to load the page again by hand.

**The fix the owner chose this batch** ("This batch", 2026-11-13):
- While the page is open, the loader keeps trying on a new connection, with a bounded backoff.
- While it tries, it says it is waiting for the network, with a way to try again at once.
- It carries on by itself when a try gets through.
- A request whose channel is lost is asked again on the new connection; the loader's reads are all safe to repeat.
- "Addresses tried: none" in the failure report says what it means when the page is away from home and tried no address.

## A tap on the film pauses it on a phone, this batch (the owner, 2026-11-13)

**What the owner saw** on a phone in the player: "half of my taps pause playback", and stray jumps to another part of the film as they tried to find their place again. The owner: "it's generally a bad idea to make tapping the video frame pause."

**The cause found:**
- `usePressesOnTheFilm` (page-controls.tsx) plays or pauses on every `click` on the `<video>` that `pressOf` (cast-start.tsx) does not see as a touch.
- A tap whose click reaches the page without a touch `pointerType` therefore toggles play.
- A paused overlay does not hide (D407 §6), so the taps alternate between pause and play.
- The `dblclick` listener has no touch check at all.
- The jumps are most likely a second tap landing on the full-width scrub bar, which the first tap's overlay put in the bottom half of the screen.

**The fix the owner chose** ("yes that works", 2026-11-13):
- Only a click known to come from a mouse plays or pauses, and only a mouse's double click goes full screen; a touch never does either.
- A mouse click still pauses, as the common web players do (D407 §9 narrowed to a mouse, as D415 §4 has it).
- The scrub bar's stray seeks go to the next batch's player layout on phones.

## The core's data link goes quiet on a lossy network, this batch (the owner, 2026-11-13)

**What the owner saw.** On the same train at about 18:00 UTC, playback stopped and the page would not load again. Other sites loaded, slowly.

**What the core's log shows.**
- From 17:55, every connection from the owner's phone carried about 25 KB in about 50 s, through Tailscale and without it, and was then given up by the phone.
- Each ended with its SCTP send window at one packet (`cwndBytes=1191`). The round trip was 100–200 ms, so small packets passed and nearly every full-size one was lost.

**Orpheum's part in it.**
- The core never set SCTP's retransmission timeout ceiling, so pion's default of 60 s applies (`rtcapi.go`, `newSettingEngine`).
- On a lossy link each lost packet doubles the wait before the next resend: 1, 2, 4 … 60 s.
- The core then goes quiet past the client's 40 s silence limit, and the client gives up the connection.

**The fix the owner chose this batch** ("This batch", 2026-11-13):
- Cap the core's SCTP retransmission timeout at a short ceiling.
- Keep its send window from collapsing below a few packets (`SetSCTPRTOMax`, `SetSCTPMinCwnd`).
- Both are tested.

A network that throttles UDP itself still needs a TCP path. This train is evidence for the household relay that D438 defers until the beta's data asks for it.

## From the 11-25 batch's end, next batch (the owner, 2026-11-13)

The owner: "Wait for the next batch" (the cast receiver), and no release today: the batch stays on
staging, production waits.

- **The cast receiver pauses on a tap.** `pauseOrPlayAtAClick` (`cast-receiver.tsx`) still uses
  `pressOf(event) === "click"`, the check the phone's player gave up this batch; it takes the
  player's mouse-only rule (`TouchClock`, `player-taps.ts`).
  **Built:** `isAMousesClick` moved beside `TouchClock` in `player-taps.ts`, and the receiver's click
  takes it (`cast-receiver.test.tsx`, a tap's click that says a mouse made it).
- **The scrub bar's stray seeks** on a phone, with the player's layout on phones (the tap section
  above).
- **The browser walks' stand-in servers** answer `/me?shell=true` without its shell (D476), so the
  walks still read the shell's parts apart, as no real core makes them.
  **Built:** `walkServices` (`test-walk.tsx`) answers `/me?shell=true` with the shell's parts, built
  from each walk's own answers (`shellOf`, typed by the SDK's `ShellBody`; `test-walk.test.tsx`).
- **The scrub bar** waits on the owner's layout of the player on phones.
- **check-pr took 522 s** against its 300 s budget, most of it the browser tier and its revert-red:
  find the step that grew (standards/makefile.md).
- **AirPlay out of the lab** waits for VQ310, which is not yet ticked.

**The owner's word on the open items (2026-11-13, night):** "Go ahead with the moves and removals.
It shouldn't be necessary to render the admin things separately. The client should have all of that
info from the account in the initial info data." And: "continue doing batches until you can't
continue without my input."

- **The two catalogue moves:** `play.updateAfterFilm` and the four `cast.start.*` keys go into the
  shared list, so `en-play.ts` and `en-cast.ts` move to their areas' words modules.
  - **Built:** the start-time keys went into the first page's `en.ts`: `play.updateAfterFilm` is
    `shell.updateAfterFilm` (`reload-when-outdated.tsx`) and `cast.start.*` are `castStart.*`
    (`cast-start.tsx`), with `cast.stoppedBeforeTaken`, which `live.tsx` also asks at start, as
    `castStart.stoppedBeforeTaken` (the four were these, not `soundOn`, which only `cast-receiver.tsx`
    asks). `en-play.ts` is now added by `play-words.ts` and `en-cast.ts` by `cast-words.ts`, each
    imported by the 28 and 12 modules that ask for one of its words; the first-page test lists both
    parts, and the catalogue test reads those modules' keys from the words they bring.
- **The two removals:** `GET /items/letters` and `GET /items?home=true` have no caller since D475 and
  D476; they go, with their mocks, their tests' reliance on them and the comments that name them
  (`list-filters.ts`).
- **The admin's menu items and signs draw with the rest of the shell:** the account in the first
  answer says the person is an admin, so the items need not wait for a second part to arrive.
  **Built:** the banner stays empty and inert until the shell's first read answers, then draws
  whole (D476 §3, as amended); the batch passed check-pr and went to staging.

### The client-server audit's findings 5–12 (the owner, 2026-11-13: "the batch after")

- **Built, 5 (D477):** a series', an episode's, a film's and a person's page each wait on one read:
  the series' answer carries its shown season's first page, an episode's its next and previous, each
  file its resume position; a person's two reads start together.
- **Built, 6 (D479):** over WebRTC a freed room goes to a read before the posters, and images and
  interest notes hold at most half of a connection's rooms. The owner to confirm the half.
- **Built, 8 (D478):** a read's latest answer is kept for the tab by key; `/me`'s readers, the
  libraries, the role dialog, Needs attention and the cast remote ask for nothing the client holds;
  `POST /together` answers the session's details.
- **Built, 11:** a film's and a series' pages' code loads ahead on idle from Home and the lists
  (`useLoadsAhead`), as Play's does from them.
- **Built, 9 (D480):** a menu's or a dialog's contents come with the page's essential data: a list's
  first page names its genres for the chips (`GET /genres` has no web caller left; whether to retire
  it is the owner's), `/me` carries the person's choices and the device's sound offset, the Cast menu
  and the role dialog read nothing on opening. On one library's page the genre chip offers that
  library's genres alone (it offered every library of the kind): the owner to confirm.
- **Built, 10 (D481):** a System, Users or a user's page waits on one first read carrying what its
  other sections read; each section still polls its own endpoint. The discovery, invitations and
  secrets stay their own reads, since a gzipped answer carries no credential (D342), so Settings is
  not folded: an uncompressed page read would fold them, the owner's call.
- **Waits on a device:** 7 (playback's chain of media requests) is measured first.
- **Next batch:** a Watch Together guest's group film read (together-playback.ts's
  useGroupFilmDecision) is single-use (D478) with no test that a page come back to never plays an
  earlier visit's decision; revert-red counts the file only as load-bearing at compile time, as the
  function moved there. The test is test-dom's mountToRevisit's shape.
- **Next batch:** in full screen, Next and Previous show the app's top bar for a moment as the
  next episode's Play page draws (the owner, 2026-11-14, VQ267 on the Android phone: "whenever it
  switches to the next or previous video I see a brief flash of the orpheum top bar"). Full screen
  itself holds. Likely the shell's bar showing while no stage fills the window between the pages.
- **Next batch, the owner's request (2026-11-14, "a button to deliberately drop to a bandwidth
  rung for people on limited usage plans"):** data-timeliness.md C6 already decided (the owner,
  2026-10-22) a per-device "Mobile data" setting (Automatic, Save data, Unrestricted) that caps
  quality visibly and liftably and stops the client's prefetch ahead, built "only if cheap" for the
  beta; none of it is built. The ladder's rungs (registry.go `chunkQualities`) run from
  400k@360p (about 180 MB an hour) to 3000k@720p, or 6000k@1080p with hardware (about 2.7 GB an
  hour). **Decided** (the owner, 2026-11-14):
  - The control is in the player's **⋯ menu**, and the choice **holds per device**.
  - It offers a list of **GB per hour** to choose from, "which is what people will understand
    since they want to optimize how much they can view in a month in their 20gb plan"; each entry
    is a rung's video and sound together.
  - **D487's deeper load after a drop stays**: "that's a different problem from a data quota".
  - Still to settle when it is built: the list's entries (one per rung of the ladder the core
    offers, or rounded figures), what the entry with no cap is called, and whether C6's stopping
    of prefetch ahead still applies, which by the same reasoning as D487 it may not.
- **The owner's:** 12 (polls that read whole answers) is D237's.

## A black page once at the client origin after a deploy, next batch (the lead, 2026-11-15)

Filed under the batching rule: a reload mends it. After `./staging quick` at 10:50 restarted the
core and rebuilt Connect staging's web client, the owner closed Firefox's tab on the phone (device
139), typed orpheum.dev, was handed to the client origin and saw a black page; a later reload worked.
Neither Connect nor the core saw a request from the device until 11:27:22, when the page reported
*"the page reloaded, once: the code of its loader's role at a client's origin did not load, asked
twice (error loading dynamically imported module: …/assets/loader-at-client-origin-D4tYUb8s.js)"*.
The file was served (200) when fetched afterwards, and a fresh sign-in in Chromium and Firefox under
Playwright loaded each time. Suspects to look at first: the worker before the deploy still holding
the first navigation (idiosyncrasies: "A page and its service worker run different releases across
a deploy"), and Firefox keeping a failed dynamic import failed ("A dynamic import that failed fails
again without a request"), which would explain why one automatic reload did not mend it. Beta
testers would meet it once per release.

## The 11-26 batch: after v0.8.0, while the owner is away (the owner, 2026-11-15)

The owner: "I'd pick a for that. Just go ahead with whatever batching makes the most sense." v0.8.0
is released and on production (core and Connect). The batch takes the next-batch items that need no
device of the owner's at home, each one the owner can check on the Android phone on staging:

1. **The black page after a deploy** (the section above): reproduce on staging under Playwright with a
   page and its service worker from before a deploy open, then fix what leaves the page black.
2. **The scrub bar's stray seeks on a phone** (the tap section above). **Decided** (the owner,
   2026-11-15, option a of three): a tap on the scrub bar does nothing for about half a second after
   the controls appear; a tap after that still seeks, and a drag is unchanged. Not chosen: seeking
   by drag only (b), and a thinner bar at the bottom edge (c).
   **Widened** (the owner, 2026-11-15, VQ347 on the Android phone): "it only works in non
   fullscreen mode. Also: it should stop all interaction with all overlay controls for 0.5s, not just
   the scrub bar." Every control of the overlay over the film does nothing for half a second after
   the overlay appears, and the hold must work in full screen.
3. **Full screen's flash of the top bar on Next and Previous** (VQ267's report, the client-server
   audit's section).
4. **The test of a Watch Together guest's single-use group film read** (the same section).

**Settled, not built:** a data cap does not stop the load ahead. D488 §3 keeps the normal load ahead
and D487's deeper one, as the owner's "a different problem from a data quota" has it; C6's stopping
of prefetch is not built.

### The original chosen on a link too slow for it, next batch (the owner, 2026-11-15)

VQ337's run on staging, the owner's Android phone on a station's Wi-Fi of about 1.9 Mbps: "Play the
original file" on a file of 1.7 Mbps loaded nothing for 8 s, the player was offered a lower quality
and moved to its 360p rung, and the picture came back 23 s after the choice; the owner saw "blank
for 10s before showing the film again". The owner: "it shouldn't blank for that long. Better to start
on a lower rung and then go back up later."

The start of a film already does this (D230 §5): one the browser can play as it is starts on its
ladder where the link known is short of the file (`startsOnLadderKbps`). The choice of the original
forces the file (`preferredDelivery: "direct"`), whatever the link. **Proposed, not decided:** the
original chosen where the link known is short of its file's rate starts on the highest rung the link
carries, says so in ⋯, and moves to the original once the link has carried the file's rate for a
while, from where the film stands. Open for the owner: whether it moves up by itself or the person
is offered the move, and what a link with no measure yet does.

**Decided in part** (the owner, 2026-11-15): "it should do it automatically": the move up to the
original is the player's own, unasked. Then, of a link with no measure yet: "When we haven't
measured, try the original first": the original plays as chosen, and the player moves down only as
it does today, when the link proves short.

### The black page's wait, this batch (the owner, 2026-11-15)

Item 1's fix leaves the page black for up to about half a minute while it asks again for its code.
The owner, of a "Loading…" note, a Reload button or neither: "show loading". The page shows a
loading note while it waits.
Built for the loader's role; the shell's own first code, which loads no translations, waited black
still. The owner, of an untranslated note there, a bigger first load or none: "Untranslated is
fine".

### VQ347's second run (the owner, 2026-11-15)

After the hold was widened to every control and made to work in full screen: "it seems like it's
not stopping any taps at all". Reproduced on the Pixel 3a next.
Then, on the same build: "The overlay works, but the delay feels a little too long. Let's try
0.3s". The hold is 0.3 s.
Then, on the shield at 0.3 s: "Let's try 0.2s". The hold is 0.2 s.

### The home page left empty by a network hiccup, next batch (the owner, 2026-11-15)

On VQ350's run (staging, the owner's Android phone, Firefox 160, device 139), a reload of the core's
own address over a link that kept dropping drew the home page's title alone, no rows and no
message, and it stayed so until the owner reloaded by hand: "It stayed empty, then I reloaded and
it worked". The core's log from 16:23 to 16:24 UTC shows its WebRTC connections slow (the core's
answer up to 4 s, a connection back after 56 s with none) and four ended by ICE failing at 16:24:40.
A home page whose rows' asks failed should ask again when the connection is back, or say what
failed; which, the owner's. Filed, not folded in: a reload mends it.
The owner: "Yes have the home page reload": the home page asks again by itself when the connection
is back. (Its rows come in one read, GET /home, over the connection to the core, after the page's
code; the libraries reached are a read of their own.)

## The 11-27 batch (the owner, 2026-11-15: "Go ahead")

1. The home page left empty by a network hiccup asks again when the connection is back ("The home
   page left empty by a network hiccup").
2. The original chosen on a link measured short of it starts on the highest rung the link carries
   and moves up to the original by itself; with no measure yet, it tries the original first ("The
   original chosen on a link too slow for it").

End: make check-pr, then staging, where the owner checks each VQ item.
3. Folded in (it hurts using the scrub bar): the owner, 2026-11-15: "When I hold and slowly swipe the
   scrubber bar, the overlay disappears from under me after a short delay. The hide timer should not
   be running while I'm holding the scrubber bar". A drag on the scrub bar notes no press
   (useOverlayHiding counts only commands, taps and a seek landing), so the overlay hides 3 s after
   it showed, under the finger. A finger, pen or mouse held on the scrub bar holds the overlay, as a
   menu open does, and its lift counts as a press.

### The 11-27 batch, folded in: a film getting ready to play shows it

The owner, 2026-11-15: "when the video is first getting ready to play, put a spinner over the video so
that the user knows we're still getting ready to play. Otherwise it's hard to tell the difference
between a video that is paused, hasn't started yet, or is having trouble filling the initial buffer",
then "At the moment when I start a video playing, I have a black screen. If I tap to bring up the
overlay, it shows the play button, so it looks like it's paused. That's confusing." Folded in as
hurting use. Built as the lead proposed, and the owner confirmed it ("Yes it should show the spinner whenever it should be playing but can't"): one rule for a film meant
to play but waiting for data (its start, the start gate's hold after a seek, a stall): a spinner
over the picture, and the overlay's button says the film is playing (Pause), so a press pauses it
for real; a pause the person asked for shows neither. VQ355.

Also folded in (item 4): word that the connection cannot keep up shows for 10 s, once a playback
(the owner: "The message should only show for 5 seconds and then never again on that playback",
then "Actually let's make it 10 seconds"). VQ354.

### A playback whose first chunk is given up fails to start, next batch (the lead, 2026-11-16)

Before D500's fixes, file 17099's chunk 0 was given up (its copy cut a keyframe interval late), and
each start after was answered 500 ("Something went wrong on the server"), the core's `start a
playback` failing with the chunk's failure, where a start past a given-up chunk could step over it as
a playing film does, or say the film cannot be played. D500 §2 now gives a copied picture's new
playbacks its encode, so this is left to an encoded picture whose chunk 0 is given up. Evidence:
staging's core log, 2026-11-16 22:09 UTC, `action="start a playback"` with `err="… chunk 0: FFmpeg
failed on the film at this chunk each time it was made …"`.

### sign-release makes the folder it is given, next batch (the lead, 2026-11-17)

The owner ran `discovery-sign sign-release --folder ~/orpheum-security` on the Mac, the path the
lead had given; the records are in `~/Projects/orpheum-security` (`ceremony.json`'s stub paths).
`openFolder` (`cmd/discovery-sign/ceremony.go`) makes a folder that is not there, so the command read
the record, asked for the digest, and only then said "the folder's ledger holds no publisher chain:
run the ceremony first", and left an empty folder behind. Proposed: only `ceremony` may make the
folder; `sign-release` and the other commands refuse a folder with no `ceremony.json`, before
asking anything, naming the path they were given.


### Production updated to v0.8.2 by the Update page's command (the lead, 2026-11-17)

On the owner's word ("Deploy prod using the official method so that we can see it in action"),
production on ainas was updated by the command the Update page gave, as the user who installed it,
with `-s -- --dir /srv/orpheum` added: the script pulled the image, wrote the deployment again (its
`.env` now names the image by the signed record's digest in place of the image built there),
restarted both services and pruned nothing it should not. The core was ready, claimed and signalling
in under ten seconds. It went without a fault; the one rough edge was step 3, which said in words
where `--dir` goes. Now the page shows the command written out with it, for a server in
`/srv/orpheum` (the owner, 2026-11-17).

### The Update page names the server's own folder (the owner, 2026-11-17)

The core never learned the folder on the machine that holds its deployment: `write-deployment` was
given it (`--directory`, the install script's `$dir`) but handed it to no service, so the page could
only say where `--dir` goes. The owner: "Can we pass in the server-side paths so that we can give
them an exact command?" Built: `write-deployment` writes the folder into the core's config
(`server.install_directory`), and the update's command ends with `-s -- --dir <folder>`, quoted for
the shell when it needs it, so it is right as copied; the page then shows no step to change it. A
deployment written before this names no folder until its next install-script run, so its page keeps
the step, with the command written out for `/srv/orpheum` as an example. The first update that
shows the exact command is the one after the next release, since the command comes from the version
running.

### A film played to its end with nothing next goes back to its page, next batch (the owner, 2026-11-17)

The owner: "When a movie plays all the way to the end, it just sits there on a black screen.
Pressing the select button causes it to play over again. When a video finishes and there's nothing
left in the set for it to play next, it should go back to the info page." Today the end screen and
its Up next offer count down to the next video (`up-next.tsx`, `offerState`), and where nothing plays
next nothing is offered, so the player stays on its last frame, black after the credits, and a press
plays the ended video again. To build: a video that ends with nothing next leaves the player for
its item's page. The owner's answers (2026-11-17): "It should leave at once. Autoplay shouldn't
matter since there's nothing left to autoplay to (it's the last video in the set/series)." A Watch
Together group "just brings you back to the same view you'd see if the host hasn't selected a video
yet." A cast follows Google's design checklist for a non-touch receiver
(developers.google.com/cast/docs/design_checklist/receiver), as the lead proposed and the owner
took ("yes sounds good", 2026-11-17): the sender goes to the item's page as a local play does; the
receiver shows its idle screen and the cast stays connected, so something else can be cast from
that page without connecting again; after 5 minutes with nothing playing the cast ends and the
device goes back to its own home screen. Ours is started never to close for being idle today
(`web/apps/cast-receiver/src/main.ts`), so the 5 minutes are new.

**Built (2026-11-17):** local play and Watch Together; the cast is not built yet. A video that ends
with nothing next, whatever the autoplay, leaves the player the way its own Up does
(`LeavesAtTheEnd` in `web/apps/web/src/up-next.tsx`, `navigation.up`): a film for the film's page,
an episode for the episode's own page (not its series'), back to that entry where it is behind,
else in the player's place, never a new entry; an up-next answer that cannot be read counts as
nothing next. `web/apps/web/src/play-end.test.tsx`. A host's film ending so stops the group's film
as Stop does, and a guest's Play page then goes to `/together`, the page before the host played
anything (`web/apps/web/src/together-end.test.tsx`). A host who left the player before the end:
the core chooses a new leader and the group plays on as if the host watched passively (the owner,
2026-11-19), its film's end on that leader's player stopping the group (D516).

**Built (2026-11-18):** the cast. A Chromecast whose cast's film ends with nothing next has its cast
play nothing, as a browser receiver waits ready (D364 §5): its black screen, still connected
(`waitsReadyAtTheEnd` in `web/apps/cast-receiver/src/device.ts`, `src/device-end.test.ts`); a guest
receiver too, the core taking that of it for its own cast alone (D515's question,
`TestGuestReceiver_PlaysNothingInItsOwnCastAlone`). The receiver closes itself by CAF's stop after 5
minutes with nothing playing, or 20 with its film paused (`src/idle.ts`, `src/idle.test.ts`,
`src/main.test.ts`). The sender's remote, its cast's film then nothing, leaves for the page above
as a local play does (`useLeavesAtTheCastsEnd` in `web/apps/web/src/cast-remote.tsx`,
`cast-remote.test.tsx`). A device shows the whole: VQ359. Open: where the cast had moved on to
another episode, the remote leaves for its own page's film's page, the cast saying no item.

### Production on v0.8.3; the lost-artwork sweep against the ceiling's evictions, next batch (the lead, 2026-11-17)

Production was updated to v0.8.3 by the install script at 18:46 UTC, at the owner's go ("Once that
is done, I want to deploy to prod to see if it handles this"; "Go ahead when ready"). Step 0089
migrated; the config names `/srv/orpheum`. The start sweep (D510 §2) found 6164 images recorded as
stored with no WebP in the art directory, on 6203 items: the cache was made again on 2026-11-16 and
held 1447 images. It retired them, and the passes queued 4321 artwork fetches and 63 frame stills
in the first minute. To look at: an image a sweep of the ceiling (`ceiling.go`) evicts whole, an
unlisted live item's under pressure (`classUncovered`) or a removed item's past its grace
(`classRemoved`), is then recorded as stored with nothing held, so the hourly lost-artwork sweep
retires it and its pass fetches it again, which under pressure is evicted again each hour. Either
an eviction of an image's last file retires its records as it goes, or the lost sweep passes over
images the ceiling evicted.

**Built (2026-11-17), the second way:** the ceiling evicts an image whole only where no live item a
library lists shows it (`classRemoved`, `classUncovered`), and every listed item keeps its smallest
size and the poster wall's; so the lost-artwork sweep now looks only at images a listed live item
shows (`SweepLost`, reading the ceiling's own `ListArtworkSourceSha256s`; the unused
`ListStoredArtworkImages` is gone). An evicted image's records stay until a library lists its item
again, when the sweep after finds it lost and its pass makes it again.
`TestSweepLost_AnImageTheCeilingEvictedOfAnItemNoLibraryListsIsLeftAndOwesNoPass` fails with it
undone.

### A focused poster's ring goes off the bottom when moving down, next batch (the owner, 2026-11-17)

The owner: "When I press down, the highlight around the poster isn't fully on screen (it goes off
the bottom). Going up it stays fully on screen." The lead's reading, not yet confirmed: the focus
moves by `scrollIntoViewGently` (`focus-navigation.ts`), whose `block: "nearest"` brings the
poster's own box to the window's bottom edge, and the ring is drawn outside that box; across a row
the room is kept by `scroll-padding-inline` (`--focus-ring-room`, `poster-row.css`), and nothing
keeps it at the bottom. At the top, clearing the banner and the header leaves room. To check first:
on which page and device it shows, and whether a `scroll-margin-block` of the ring's room on the
focused tile (or a `scroll-padding-block-end` on the page) is what keeps it. Where: "It happens
on all pages that show posters (home, films, series, etc)" (the owner, 2026-11-17), so the fix
belongs to the one way focus scrolls, not to a page. Seen "on firefox and on the fire tv" (the
owner, 2026-11-17): a desktop browser's arrow keys as well as a TV's remote.

**Built (2026-11-17):** in the one way focus scrolls (`scrollClear`, `focus-navigation.ts`). Where
an arrow, a controller or the rail moves focus (`focusAndShow`) to an element not already whole in
view below, the page is scrolled on past "nearest" by the room kept under the banner, so the ring is
whole above the bottom edge; the browser test "shows the poster's focus ring whole above the edge"
(`focus-navigation.browser.test.tsx`, Chromium and Firefox) fails with it undone. Focus given back
to a dialog's opener is left as it was: the modal dialog's and the drop-down's browser tests hold
that such an opener comes in at the very edge and that one already in view moves no page. **For the
owner:** whether an opener given focus back at the bottom should keep the ring's room too; that
changes those tests, so it waits for the owner's word.

### A seek in a long file waits 6–11 s, and the "connection isn't fast enough" dialog blames the link, next batch (the owner, 2026-11-17)

The owner, playing file 15497 on production in Firefox: it "takes a long time to jump to a new
location (admittedly, the video is long, but it's at a low bitrate). It also sometimes triggers
'Your connection isn't fast enough for even the lowest quality playback. The player will keep
trying.' - which is not the cause because I'm on a solid connection that plays much higher bitrate
content without trouble." Asked what the server tells the client on a seek, the owner expects it to
behave as a fresh start does: "I'm preparing the bytes to send you", "I'm about to send the bytes",
then "here are some bytes", repeated.

What the logs and the code show (a read-only diagnosis, plays at 18:56–18:59 UTC):

- **File 15497:** an MP4 of 4.54 GB and 45.6 h (about 221 kb/s), H.264 with a keyframe every 10 s
  and mono AAC. It has one quality only ("level 0 of 0-0"), and its index (`moov`) of 179 MB sits
  at the end of the file.
- **Every run of it takes 5–8 s to make its first chunk wherever it starts, then makes 30 chunks in
  about 150 ms.** The start took 5.3 s; the seek to chunk 1823 was ready after 8.8 s and the seek
  to chunk 5495 after 11.1 s. Other files on the same disk in the same minute took 0.5–1 s. The
  suspected floor is FFmpeg reading the index at the end of the file before it writes anything,
  paid by the picture run and the sound run each; not yet timed.
- **A seek is sent as paused** (`interest.ts` sends `isPaused: video.paused` while seeking), so the
  core wants only 30 s ahead (`chunks/interest.go`) and cuts the run there. The run is then queued
  again a chunk later and pays the 5–8 s again. The 425's `Retry-After: 1` polling
  (`api/playback.go`) adds about a second to each wait.
- **The dialog counts time the spinner shows while the lowest quality loads**
  (`too-slow-at-lowest.ts`), not the link. The player already knows a 425 wait is the server
  making the chunk (`link-wait.ts`, `#isMaking`), but only the bar uses that. A file with one
  quality is always at its lowest, so 11 s of 425s raised the dialog.
- **The signals:** a fresh start's request queues the run and returns the playlists; each chunk
  request is then answered 425 with `Retry-After: 1` while it is being made, then a 200 head with
  its length, then the bytes. A seek skips the start request: its first chunk request queues the
  run, then the same 425s, head and bytes follow. A seek into chunks already made gets only the
  head and the bytes. Neither has an "about to send" of its own; the head plays that part.

The lead's proposals, for the owner:

1. The dialog counts only waits the link-wait puts on the link, never a 425's. Revert-red test:
   "is not told while every chunk waited on is answered 425".
2. A seek made while the film is meant to play is sent as playing, so its run is not cut at 30 s
   ahead. Revert-red test in `interest.test.ts`.
3. The node logs FFmpeg's time to its first output, so an index at the end of a file is measured
   before it is designed for (idiosyncrasies.md when confirmed). Shortening the 425's retry for the
   first chunk after a seek is also open.
4. On the owner's sequence: the 425 is "preparing", the head is "about to send" and the bytes
   follow, so a seek already has the three. What it lacks is the dialog telling the server's
   preparing apart from the link, which (1) fixes.

The owner's answers (2026-11-17): (1) and (2) are folded into the current batch ("Sure, fold them
in"), and are on main: "the too-slow dialog counts only the link's wait, never the server's 425s"
and "a seek made while the film is meant to play is said to the core as playing". On a faster seek
in such a file the owner asked whether our own index could be used rather than FFmpeg reading the
file's. The lead's options: a run served a virtual MP4 through fdproxy whose index covers only the
stretch around the seek (as a DVD's title is served, D350, D404; `container/keyframes.go` refuses a
`moov` over 64 MB today), or the index's bytes served from memory. "Agreed we should measure first";
making far ahead once a run is open is not wanted until the measurement says what slows it ("I'm
not so sure about option 2. Let's wait and see what is slowing things down").

Measured (2026-11-17), at the owner's go for a probe on production ("yes go ahead"): on a file of
the same shape made in the sandbox (178 MB `moov` at the end, 4.9M picture and 7.1M sound samples),
the pinned FFmpeg (8.1.3-Jellyfin) opens it in 0.55 s on an i3-1315U, nearly all parsing: reading
the index cold took 0.15 s, the seek nothing measurable, the same with `+faststart`, and a 2-hour
cut of the same shape opens in 0.05 s. On production (a Celeron J3455, 4 cores, 7 GB, ZFS ARC at
most 3 GB, load near 6 with frame stills running), the node's `ffprobe` of file 15497 with its
index already cached took 4.0–4.7 s (less 0.37 s for the exec), and reading the 171 MB of its index
on the host, cached, 1.0 s. So the parse dominates, paid by the picture run and the sound run each:
an index of only the stretch around a seek (the virtual MP4 above) is what would remove it; holding
the index's bytes in memory would not.

### A library just made is not in the libraries menu until the page is loaded again, next batch (the owner, 2026-11-17)

The owner: "When I create a new library, the libraries menu doesn't get updated unless I reload
the page." The lead's reading, not yet confirmed in a browser: `CreateLibraryPage`'s `onCreated`
(`create-library.tsx`) only moves to the new library's page; the menu reads the shell's one shared
reading of the libraries (`useLibrariesRead`, `libraries-reached.ts`, D476, D478), which is read
again only when the background-changes poller says so, and nothing asks it to (`readAgain`) after
the POST. The likely fix: `onCreated` reads the shared libraries again before it moves, with a
test that the menu lists a library made in the page. To check at the same time: a library renamed
or deleted, whether the menu follows those either.

**Built (2026-11-17):** the reading was as the lead read it, and a library deleted stayed in the
menu the same way (a library cannot be renamed). Creating one and deleting one now read the shell's
libraries again (`useReadLibrariesAgain`, `libraries-reached.ts`) before moving on; the tests "a
library just made is in the banner's Libraries menu at once" and "a library deleted leaves the
banner's Libraries menu at once" (`library-pages.test.tsx`) fail with it undone.

### Eight titles on staging misidentified or left unidentified, next batch (the owner, 2026-11-17)

The owner named eight of staging's titles, each with the provider's entry it should be (kept out
of the repo): titles/1679 (an episode, matched to a 1995 series though "2019" is in its folder and
file names), series/1815 (matched to a 1994 series under a translated name), titles/13 (still the
2014 film of item 8 above), and titles/32, 130, 170, 180 and 184 (unidentified). A read-only
diagnosis on staging (2026-11-17; the provider asked live, the ranking traced by hand on the real
names, not run) found:

- **Stale, a rescan fixes it: 13, 32, 180.** No rescan has matched anything again since 2026-11-02:
  the newest `guessed_at` in staging's database is from that morning, before D412 (13's guess) and
  before "fix(identify): a name's 'and' is also searched as '&', and its '&' as 'and'" (32 and 180,
  each recorded as nothing found, which `matchTitle` then skips, D170). The owner's earlier Rescan
  of 13 never ran (the pass that would not settle). Today's code settles all three clearly.
- **A series with no year takes the oldest: 1815, and 1679's last step.** `likeliest` (settle.go)
  still picks the oldest of a series' same-named candidates; D412's order (votes by 10×, the
  original name over a translated one, then the oldest) was built for films alone. 1815's right
  series has 120 votes against none; the one taken has only a first season, and the files are its
  second.
- **The parser drops a series' year written only beneath its folder: 1679.** `seriesName`
  (filename.go) takes the series folder's name and its year, none here, and never reads the year in
  the season pack's folder or the episode's name, both starting with the folder's name.
- **The search's exact year hides a film the provider dates a year later: 130.** The file's year
  goes to the search as the provider's year filter (providers/tmdb/works.go), which finds nothing,
  and no search is made again without it, so `filmsToRank`'s year-either-side rule never sees the
  film.
- **A trailing "Movie" in the name: 170 and 184.** `cleanTitle` keeps it, the search finds nothing,
  and `spellingVariants` has no spelling without it; 184's folder, the plain name, is not searched
  either, since `ParsePath` takes a folder's name only when it gives a year.

Proposed fixes, each with its test, the owner to choose: series take D412's order, and a season on
disk the provider lacks counts against a candidate; `seriesName` takes a year from a name beneath
the folder that starts with its name; a search with a year that finds nothing is made once again
without it; a spelling without a trailing "Movie" (a fallback only: some titles end in it), and the
folder's name searched when the file's finds nothing; and, a question for the owner, titles found
to match nothing searched again when the search rules change. Separately, kept candidates
(`keptCandidates`, match.go) drop the original name, which cache.db has no column for, so a settle
from them could not apply the translated-name rule.

**The owner's answers (2026-11-17, at night):** the eight titles' fixes go to the next batch;
titles found to match nothing are searched again whenever the search rules change; staging is
rescanned now. D512's 16 MB threshold and minute's margin stand. For the night, the lead runs the
seek tests on staging itself, builds the next batches' UI parts on the app's patterns for the
owner's review in the morning (each in its own commit, its strings listed), and closes each batch
with check-pr, going on to the next while it can without the owner.

**D512 on staging, under load (2026-11-17 21:17 UTC; the lead, by the API as lead-tests):** five
seeks into file 15497's twin on staging (staging's file 18204, the same bytes) at a tenth, half,
nine tenths, three tenths and seven tenths, during a rescan of every library (load average about 2
on staging's four cores). Every run was served its index cut down (`indexCutDown=true`); the film
opened in 4–30 ms once its index was read (the first open, which reads it, 236 ms), and the first
chunk came 0.25–0.57 s after the run's slot, picture and sound alike. Before D512 staging's FFmpeg
spent about 1.75 s of each open parsing the index alone (ffprobe, warm). Seen from the client each
seek took 1.33–1.45 s, one 425 each: the chunk was ready in about half a second, and the client
asked again only when `Retry-After: 1` said to. With the open now this short, the second's wait is
most of what is left of a seek; whether to answer sooner (a shorter Retry-After, or the request held
until the chunk is ready) is the owner's question.

**D512 on staging, idle (2026-11-17 21:27 UTC; the lead, by the API as lead-tests):** five seeks
into the same file at fifteen hundredths, thirty-five, fifty-five, seventy-five and ninety-five
hundredths, points not sought before (a first try at the earlier points found their chunks already
made, 0.12–0.16 s, no 425), once the rescan had settled (load average 0.24). Every run was served
its index cut down; the film opened in 6–12 ms and the first chunk came 0.22–0.59 s after the run's
slot, the same as under load. From the client each seek took 1.25–1.37 s, one 425 each: as under
load, the second of `Retry-After: 1` is most of a seek.

## The 11-19 batch (the owner, 2026-11-18)

The owner: "For next batch, I want the one signing command, and help for a person's AI agent at
orpheum.cc. The help is important because my friend will be attempting to install tomorrow. After
that I'll be busy most of the day, so you can batch however you like." Also: "Make me a command to
open an SSH tunnel to connect to the operator's panel" (built: orpheum-ops' `bin/operator-panel.sh`).

**The agent's help was built on 2026-11-13** ("feat(webclient): serve the agent's setup help as
Markdown, gzipped as other text" and the commits beside it): orpheum.cc names `/agent-setup.md` in
its head and in a line of text a person does not see, and `/llms.txt` lists it. A dry run
(2026-11-18), by an agent told only "orpheum.cc" and "an OpenMediaVault box", found it, and found the
guide's OpenMediaVault opening gave no way to install omv-extras, the compose plugin or Docker, and
nothing on a lapsed invitation; both fixed in "docs(users): OpenMediaVault's guide installs Docker
and the compose plugin, and a lapsed invitation is said". The friend installs on OpenMediaVault with
Claude.

**The owner's answers:**

1. The signing command fetches the unsigned record from the GitHub release, which the release
   workflow attaches (`Gate-Changed`), not a workflow artifact.
2. It shows the digest from the record and from the registry, and asks yes or no, not the digest's
   first 12 characters; it copies to the server, reads the record back, commits in the records
   folder, and tries to push: "don't fail the process if something breaks in the push (like
   out-of-sync repos). If something goes wrong there we can fix it together."
3. A playback whose first chunk is given up skips it, as a playing film does. Built: the start's
   runs begin at the first chunk not given up (`notGivenUpFrom`, as an init's run does), and its
   player, refused the chunks before it, steps over them as it does mid-film, the sign under the
   film saying so; with every chunk ahead given up the start is refused 422 `cannotConvert`, as a
   chunk is, not a 500. VQ357.
4. A paused cast closes after 20 minutes; the receiver's idle screen stays black.
5. D516's wire name `isAtTheEnd` stays.

**The batch passed check-pr at "docs: the skipped first chunk's answer names VQ357 again, and the
receiver's idle line is said once"** and is on staging. Owed by the owner: VQ356–359.

**The owner's answers to the batch's report (2026-11-18):**

1. Chunks made before the start-gap fix keep their old first-picture times: "Can we surgically
   remove the files so that they get regenerated automatically? I'd rather not build something into
   the app itself." So the encode's recipe is not changed. On staging, a scan of every quality
   store's chunks for a first picture decoded more than four frames before it is shown (the old
   encode of a run after a gap) found six chunks of five films beside file 17477's; they were moved
   out of the cache, which makes a chunk its node no longer has again (D392 §4). The same scan runs
   on the production NAS once a release with the fix is deployed there, on the owner's go.
2. A Watch Together guest who is not signed in casts (D515 §1): "if someone redeems a watch
   together session and is not logged in, they have the option to cast the video to any chromecast
   device they have permission for. Furthermore, that chromecast session can act with their
   permissions for the duration of their watch together membership (play/pause and all that)."
   Being built (VQ360).
3. A cast's film ended with an episode next: the existing rules come first ("if they have autoplay
   on, it does so, and it asks them to confirm they're still watching if a few episodes have played
   with no input from them"). The receiver's 20 minutes count only while it stands at the end with
   nothing moving it on; with nothing next, the film is taken off and the black screen waits 20
   minutes too: "yes, 20 minutes for all of those chromecast cases". Built: "feat(cast-receiver): a
   receiver whose film ended with nothing next waits 20 minutes, as a paused one" (5 minutes only for
   a receiver no film was ever put on).
4. The signing command refuses a record naming another registry than the last release signed:
   "yes". Built: "feat(discovery-sign): release refuses a record naming another registry than the
   last release signed" (`--new-registry` for a move made on purpose).
5. The friend's invitation, the strays on the connect server and the push: done by the owner.

**The owner's answers on D518 (2026-11-18), the guest's cast:** its server half is on main ("feat(together): a Watch Together guest by link casts to a Chromecast as another device of their membership"); its web half is being built.

1. A guest who is not signed in casts to AirPlay too, as D515 §1 says: "yes". To build: an AirPlay grant asked under the membership credential, its playback playing as the membership.
2. Each cast a guest starts replaces the credential their previous cast's receiver was given, so many casts cannot push the guest's own browser out of the membership's newest 16: "agreed".

**The owner's answers on D519 (2026-11-18), asked after its build:**

1. One cast slot or one of each kind: "One device can cast to one other device at a time. If a device
   is being cast to, it must end the cast in order to cast itself (when possible). So caster -> castee
   is always 1:1." D519 §2 built one slot per guest's membership; the slot is to be per sending device
   instead (a guest's phone and laptop may each cast to one receiver), and a device being cast to
   casts only after ending that cast.
2. A replaced Chromecast told `movedAway`, as a device whose place a new link took: "yes".
3. The panel's "Casting to {{name}}. It plays what the group plays.": "yes".
4. AirPlay offered to a guest by link whose link gives no controls: "If airplay ignores the control
   rights, then we'd need to make sure the server ignores requests they don't have rights to. So we
   always offer airplay, but if they don't have the rights, the controls will do nothing." AirPlay is
   always offered; the server refuses what the link does not allow, and a control pressed on the
   AirPlay device (its remote, the phone's lock screen) changes nothing for the group.
5. The signed-in Cast menu waiting for the old AirPlay grant's revoke before offering the new film's: "Fine".

### AirPlay from the page, back to basics after the release (the owner, 2026-11-18)

After VQ364 passed on D522, the owner found two faults (VQ366): a sound changed on the iPhone while
AirPlay played did not reach the Mac until AirPlay ended, and after Stop AirPlay, with the iPhone
not chosen in the picker, the page said AirPlay played when it did not. The owner: "What we have is
a hacky, brittle solution", and "Let's push this mostly-working solution out in a release, and then
go back to basics to find a proper solution. Research, competitor analysis, experiments, the works."

- **First:** the 11-19 batch's check-pr, then the release with D521 and D522 as they are.
- **Then, as its own piece of work:** research how web players and native apps hand a film to
  AirPlay and keep their own state honest (what WebKit tells a page, the Remote Playback API,
  AVFoundation's media selection, how others choose the sound and end the route), with
  experiments on the iPhone and the Mac, and a design for the owner. The lead's proposal so far
  (not chosen): the page shows AirPlay only from Safari's own wireless-target signal, never from
  what was pressed, and a sound changed while AirPlaying gets a new grant and reloads the
  receiver where it was.
- **Filed with it, from this batch's runs:** the pause on the way to the Mac before D522 §2; a
  guest's join that sent nothing for 45 s and was dropped before it caught up (16:32 UTC); the
  live socket's hello still logs `client=""` under the loader (`live.tsx`, the same change as the
  together hello's); a grant asked with no track follows the playback's current sound, not
  strictly the starting track (`asPlayed`); a moved-down ladder's sound cannot be changed.

## A household's first install on OpenMediaVault (the owner's friend, 2026-11-19)

The friend's AI agent installed v0.8.5 on an OpenMediaVault box (Docker by the compose plugin and
Portainer, the media on a mergerfs pool) from orpheum.cc's help, and reported what it met. The
owner agreed the lead's proposals ("yes to both, go ahead"):

- **Built:** "feat(web): the realm sign-in links to the install guide"; "docs(install):
  OpenMediaVault's steps fit a box with no global environment, mergerfs and either Add" (the four
  values in the file's own Environment box when the global file is empty; an existing user other
  than root or admin is acceptable, `appuser` still the best; mergerfs named; a shared folder for an
  inner folder to read its path; both Add forms, the Show environment file tickbox, paste don't
  type).
- **Next batch:** the node's device report shows a mergerfs pool's mount as kind unknown,
  filesystem `fuse.mergerfs` (`internal/node/hardware/storage.go`, which knows `fuse.sshfs` and
  `fuse.rclone` as network filesystems and every FUSE one as "may wait forever"). Recognise it as a
  pool and, where its branches can be read, follow them to their disks. **Built in the 11-20
  batch**, below.
- **Next batch:** the end-to-end test "the group plays on from one episode into the next together"
  (`web/e2e/together.spec.ts`) failed once in check-pr on 2026-11-30 and passed twice after with
  no change: its `host.locator("video")` found two videos, the player's and a hidden one with a
  blob source, as the first episode ended. Find what the hidden video is and whether the spec or
  the page is wrong. **Built:** the page was wrong, inferred from reading, not reproduced: the hidden
  video is a warm-up's preload, and a press's warm-up (warm-on-press.ts) waits on its code's import,
  which the Play page's own decision can beat; the late warm-up asked again and preloaded the
  episode beside the one playing, to its end. A press's warm-up now stands aside where the Play
  page asked after the press (`Watching.warmUp`'s `pressedMs`).
- **Next batch:** the browser test "draws the controls under the picture on a phone held upright,
  never over it" (`web/apps/web/src/play-layout.browser.test.tsx`) failed once on CI in Firefox,
  2026-11-30, on a push that changed nothing of the Play page, and passed on the two runs after:
  the controls under the picture were drawn, but held no button named Play at the moment the test
  looked, with no wait. Find what the controls show before Play (another name, or nothing yet) and
  whether the test or the page is wrong. **Built:** the button was named Pause: the test waited for
  the video's `error`, which Firefox sets a task before it fires the `error` event the page reads,
  and between the two the page still waits to start, as it should (idiosyncrasies.md); the test now
  waits for the event (9 of 25 Firefox runs showed Pause before, none of 25 after).

## The 11-20 batch (the owner, 2026-11-19: "do the next batch")

What the plan left for the next batch that needs no answer from the owner:

- **A mergerfs pool's device:** "feat(node): a mergerfs pool is the devices its branches are on,
  where the node sees them". mergerfs names a pool's folder's branches in its
  `user.mergerfs.allpaths` attribute, through a bind mount too (tried on mergerfs 2.40 in the
  sandbox). Where the node sees every branch, on a machine running it directly, the pool is the
  devices they are on together: their disks, spinning when one spins, the most waiting of their
  shares, one key (`mergerfs:<key>+<key>`) for every root on it
  (`TestDevices_AMergerfsPoolIsItsBranchesDevicesWhereTheNodeSeesThem`). In a container, as on the
  friend's OpenMediaVault, the branches are the host's and not there, so the pool stays a FUSE
  mount of unknown kind: harmless, as the report said, one reader as for a spinning disk.
- **The live socket's hello:** "fix(web): the page's live connection names the client it runs under
  a discovery's loader", as the together hellos do (`together-client-name.test.tsx`).
- **A cast moved on to another episode:** "fix(web): a cast moved on to another episode leaves, at
  its end, for that episode's page", the case "A film played to its end with nothing next goes back
  to its page" left open. The remote notes the episodes its reads of what plays around each film
  name, and leaves for the one that ended (`cast-remote.test.tsx`). Where it read none for the
  file, the page's own way up, as before.

Left for the AirPlay piece of work, where they were filed: the guest's join that sent nothing for
45 s (2026-11-18, 16:32 UTC), and the grant's sound. The host who left the player before the end,
listed here as open, was already settled by D516: the owner, 2026-11-19, "whenever the host leaves
the player, the core chooses a new leader (as we already designed), but otherwise the whole
playback proceeds as if the host were present and only passively watching."

## Loop playback, later (the owner, 2026-11-19)

Recorded as [loop-playback.md](loop-playback.md), UNSPECIFIED: a video or a set looping without
end, never asking Still watching. "To do at a later time, possibly after beta."

## The second install agent's report (2026-11-20), next batch

An agent asked to install Orpheum from what is public, on a Linux machine with Docker, at v0.8.7
(the owner, 2026-11-20, after deploying both v0.8.7 and Connect). Its pull from ghcr.io was refused
by its own sandbox, so it stopped before the first start. The owner runs a walkthrough test next;
its report joins this one before the batch is cut.

- **Done, not ours:** F1 (orpheum.cc says nothing to a plain fetch): a summarizing fetch of the live
  page returns the description and "Install a server" first, and the sign-in a browser draws links
  "How to install your own server"; the agent missed them (agent-failures A86). F2 (the name shared
  with an unrelated package in search): the owner has set the GitHub description and topics. F9
  (ghcr.io refused): the agent's sandbox; a setup-problems.md entry for a refused pull is still worth
  adding; a second registry is the owner's call.
- **Documentation fixes, no answer needed:** F3, one sentence near the top of the README and
  install.md: anyone can install and use Orpheum at home; only watching away from home needs an
  invitation. F7, F10, F15, a copy-paste quick start for each platform and a "Before you start"
  check (Docker and Compose versions, the daemon running, `uname -m`) above the detailed text. F8,
  say `id -g` gives the group and 100 suits OpenMediaVault and Synology only. F11, the
  install-script command names a real tag, not `<tag>`. F12, install.md's v0.3.x and the compose
  file's v0.4.0 examples become neutral or current. F13, name which user "the docker group" means
  in each place. F14, offer to read the install script before running it. F16, the shipped compose
  files carry no decision numbers (`deploy/docker/compose.yaml` has seven), as the user guides
  already do not.
- **The owner's answers (2026-11-20):**
  - **F4, invitations:** "Invitations are by me, via the paid discovery service. I create an invite
    link and send it to the person I want to invite. Closed beta will be max 10 people or so, and
    then once I'm satisfied at the quality of both orpheum and orpheum-connect (and probably also
    the self-hosted discovery), I'll open the beta to the public." The guides say so: invitations
    come from the project's owner during the closed beta, about ten people, and the beta opens to
    the public later.
  - **F5, Mac and Windows:** "I'm not explicitly supporting mac or windows yet. We'd likely support
    those only via Docker, but haven't done any research yet." The guides say they are not
    supported yet.
  - **F6, "a single go binary":** "It is a single go binary, but deployment is always via docker,
    which is more than just a binary - there's also our own ffmpeg that we call. We can say that the
    implementation itself resolves to a single go binary, but it's not our preferred method of
    running the software." The README's Features line says that: one Go binary, with its own
    FFmpeg, run through Docker.

### The owner's walkthrough install on OpenMediaVault 7 (2026-11-20), next batch

The owner's agent installed v0.8.7 on a fresh OpenMediaVault 7 (no omv-extras, no SSH user), with
the media on another NAS's NFS share (omv-extras' remotemount, `nfs4`, `vers=4.2,hard`) and appdata
first on a mergerfs pool. It worked in the end, at home and through orpheum.cc. Fifteen findings
(the report is the owner's, in the shared files as `orpheum-setup-report.md`); the lead's triage:

- **Serious, first in the batch (W1):** appdata on a mergerfs pool mounted `cache.files=off`
  (OpenMediaVault's plugin mounts so) cannot hold the database: WAL needs a shared mmap of the
  `-shm` file, which mergerfs refuses there, and the core stops with `read PRAGMA journal_mode: disk
  I/O error (5386)` (`SQLITE_IOERR_SHMMAP`); compose shows only "unhealthy". install.md says "a pool
  works as a disk does", true for the media and wrong for appdata. The workaround was the branch disk
  that held the folder. Fixes: install.md's OMV step and variables table say appdata goes on one disk
  (or a pool mounted `cache.files=partial`, `auto-full` or `per-process`); setup-problems.md keyed on
  5386; idiosyncrasies.md; the store names 5386 in plain words; `orpheum-folders`, which runs before
  the core, tries a shared mmap in appdata and stops `Up` with that message. The friend's install
  (2026-11-19) had only the media on the pool, which is why it was not met.
- **Documentation, no answer needed:** W2, a fresh OMV needs a shell once, for omv-extras: say so
  first, with the web steps (Services → SSH, a user in `_ssh` and `sudo`; `admin` cannot SSH), and
  that with Compose already there no shell is needed. W3, a subsection for films on another NAS:
  appdata on a local disk, remotemount's options (setup-problems.md's `soft,timeo=100,retrans=3`),
  Shared Folders' permissions do not govern a remote mount, `sudo -u <user> ls <path>` to check. W4,
  the wait at `orpheum-core Waiting` is normal for up to a minute; on failure, the core's log. W6,
  ticking **Show environment file** is its own step. W9, the UID column is hidden: turn it on from
  the column menu; GID 100 for every user OMV makes. W10, `sudo -v` first (wget's progress hides the
  password prompt) and the new user's "Could not chdir to home directory" is harmless. W11 = F8 and
  F12 (PGID 1000 against 100; v0.3.3/v0.4.0 examples). W12, make the shared folders before the
  prerequisites refer to them. W13 = F16 (decision numbers in the shipped compose files). W14, the
  guide's prose: one action a step, the expected result after each, plainer words.
- **Small code fixes, no answer needed:** W5, the first-admin link said on its own line, plainly, at
  INFO, besides the structured WARN (`cmd/orpheum/serve.go`). W7, the plain-HTTP note's Dismiss is
  `useState` only (`web/apps/web/src/plain-http-note.ts`), so it is back at every load: remember it
  in localStorage. W4's other half, the healthcheck saying the health endpoint's reason, so compose
  and OMV show why.
- **To check:** the node's hello logged the NFS share with an empty `WhenGone`, though `whenGone`
  (`internal/node/hardware/storage.go`) makes an `nfs`/`nfs4` mount without `soft` wait forever, and
  the doctor's "network shares" check would then warn. Find which device that line was (the share,
  or another) before calling it a bug.
- **The owner's call:** W8, after Claim, a link to the server from anywhere (realm filled in) and a
  QR code for phones, on the System and account pages: a new feature. W15, discoverability: orpheum.cc
  served its title, description and visible noscript from 12:15 (build 13d1825-bbc0d08fc, checked
  again at 13:50); when the report's agent fetched it is not known, so nothing is concluded from its
  "only app config" (agent-failures A86). Serving install.md from orpheum.cc itself is the open
  question.

## The 11-21 batch: the install reports (the owner, 2026-11-20: "Go ahead and start now")

The two install reports above, in whatever order works; one deploy when all is done. The owner's
answers to the walkthrough's questions:

- **W8:** "After they connect their home server to the discovery service, they don't need to
  connect via http over lan anymore. I just wanted a link that takes them to https://orpheum.cc so
  that it auto-forwards them to their server (they're already logged in so this should work)." A
  link to the discovery after Claim, no QR code.
- **W15:** "I'm fine with hosting a copy of it if that's a real problem, but I'd prefer not to have
  copies that can drift." No copy unless an agent is shown failing to read GitHub; llms.txt and
  agent-setup.md already give install.md's raw.githubusercontent.com address, which is plain text.
- **W1's preflight in `orpheum-folders`** is not built: the folders step is a shell command in a
  versioned compose file, and a failed step stops `Up` with "didn't complete successfully", which
  sends the reader to a log as the core's does. The core says the cause plainly instead.

## A made thing's recipe, next batch (the owner, 2026-11-22: "ok sounds good. That goes into the next batch")

The owner: "Cache is one of those tricky things were a bad assumption makes it serve bad data
forever." A store of made chunks is keyed by the probe facts it was made from (`chunks.StoreKey`,
D392 §3), and D535 re-reads a file whose probe is older, so a change to what is *read* of a file
reaches every store. A change to how a thing is *made* does not, unless someone remembers:

- An encoded quality's key holds `encodeRecipe` (`internal/core/chunks/streams.go`), raised by hand,
  with no test that demands it.
- A sound's store has no recipe at all: D533 changed how a sound is made (silence filling a gap),
  and a sound store of a file whose facts did not change would be served as it was made before.
  D533's change matters only for a sound with gaps, which mostly failed to play before, so no one is
  known to be stuck on such a store.

**Proposed:** each made thing (a quality, a sound, the copied picture, a loudness measurement, the
frame stills) carries a recipe version in its key, and a test records the FFmpeg arguments the node
builds for a fixed set of commands and fails when they change without that thing's recipe being
raised, as `TestProtocolVersion_IsRaisedWithAnyChangeToTheWire` does for the wire and D535 §1's test
for the probe. Mechanical, not remembered (principles §17).

A rescan stays selective meanwhile (D535 §5): revisited if a report shows someone stuck on bad data.

**Built under D536** (2026-11-22): every thing above carries its recipe in its key, each recipe's
first version leaving today's keys as they were. The loudness measurement's key gained its recipe
with migration step 0100, after the offsets' 0099, which the owner ordered for this batch
(2026-11-22: "add the migration for loudness"): every measurement made before it is recipe 1, so the
deploy measures nothing again, and the step raises the compatible version, since an older binary's
write of a measurement names the key it had.

## A video's own sound offset, and a number input, next batch (the owner, 2026-11-22)

**Scheduled (the owner, 2026-11-22):** "put it in the next batch, along with the new widget that
we'll need for it (the number input one with up and down arrows)". The batch is this section and
"A made thing's recipe" above; the widget is built first, since the offset's settings use it.

Found by VQ377: film 20597's file lost about 1.2 s of sound before its picture starts, which no
timestamp says (D534 places it as well as the file can tell); the owner had it in sync only with the
device's "Sound on this device: 1200 ms earlier", which shifts every video on that device. The
owner: "yes. We'll implement this in a later batch."

The owner's design, in their words: "I think it's getting time to have a new number input widget for
this kind of thing, where we have a field to enter a number, with an up and down arrow to step
up/down. Then we could have in the gear icon in the play menu a "Device" setting and a "This file"
setting under an advanced fold, which displays to the user the combined device and file offset
rather than having them puzzle it out. The per-file setting should default to whatever the admin put
it, but also allow users to set their own. Then they can solve the problem for themselves and tell
the admin "This file needs this offset" so the admin can fix it for all users."

- **A number input widget:** a field for a number with up and down arrows that step it; the gallery
  shows it (one way to do each job: the existing offset buttons move onto it).
- **The player's gear:** "Device" (today's sound on this device) and, under an advanced fold, "This
  file"; the sound's total offset, device plus file, is shown, so no one adds them up.
- **This file's offset:** an admin's, kept with the video, for every person; a person may set their
  own over it, which defaults to the admin's. A person's way to tell the admin "this file needs this
  offset" is part of it (shape to propose when the batch is planned).
- A rescan, discarding or not, keeps both: a person entered them (D535 §6).

**The owner's answers on its shape (2026-11-22, each the lead's recommendation):**

- **Where an admin sets it:** in the player's gear, under the advanced fold. An admin sees "This
  file" (their own, as anyone does) and a "Make it everyone's" button that sets it for every person.
  No new page: the admin fixes it while watching, where the sound is heard.
- **How a person tells the admin:** a "Tell the admin" button beside "This file" sends the existing
  problem report with the file and the offset filled in; the admin's view of that report gets an
  "Apply to everyone" button. One way to do the job (rule 11): no second channel.
- **Each setting is a row, not a button** (the owner, 2026-11-22): "the "device" and "this file"
  things should be text with the new widget beside them, not buttons that pop up a dialog box".
  The label is text, and the number input sits beside it in the menu itself.
- **Kept per file,** not per video: the lost sound is in that file.
- **The two are shown apart, not as a total** (the owner, 2026-11-22, amending the design above):
  "Modifying the device offset would automatically change the per-file offsets, and every file
  offset would look like it has an offset chosen if the device has an offset." "Device" shows the
  device's offset and "This file" the file's (0 when none is set); the sound plays with both applied. A video's other version, or a
  file that replaces it, starts at 0.
- **Every control of this nature takes the number input, after the owner tests it** (the owner,
  2026-11-22): "yes, all controls of this nature should use the new widget, but I want to test it
  before we do the rest". The number input is built ("feat(web): a number input, typed or stepped
  by its arrows, sets the sound's timing", VQ378) and on "Sound on this device"; the rest, starting
  with the subtitles' Earlier and Later (subtitles.tsx), whose Later a remote cannot reach in ⁝,
  wait for the owner's walk of it on staging.

**Server side built under D537** (2026-11-22): every person's offset (`PUT
/files/{id}/sound-offset`, an admin's), a person's own (`PUT /files/{id}/preferences`,
`soundOffsetMs` or `isSoundOffsetEveryones`), both in a playback's start (`fileSoundOffset`), and a
report's `soundOffset` suggestion, listed for the admin. The gear, the number input and the report's
"Apply to everyone" are the web client's.

## The UI revamp (the owner, 2026-11-22)

A design agent reviewed the interface and proposed a revamp: a design system (interface rules 1–15,
16 parts, tokens) and specs for the player's menus, the dialogs, the forms, the admin pages and the
player. The handoff is kept outside the repo (`orpheum-ui-handoff.zip`, in the lead's cache); what
the repo keeps is the standard, the principles and D538 written from it. The owner's order: "When
sources disagree, a rule beats a spec, and a spec's words beat a mockup. The specs cover visual
design and interaction only." The lead reviewed it against the code and the decisions first; the
owner's answers to that review, each recorded in D538:

- **Dialogs carry no ✕** (amends D408 §2): the header and footer stay on screen while the body
  scrolls, so no dialog leaves the person without a way out.
- **A press outside closes a dialog, every dialog,** and a dialog holds **at most one text field**
  unless a strong exception is made (the owner: "This minimizes information loss on a stray tap").
- **Every dangerous action asks first, and the question's own focus is on not doing it** (the owner:
  "make sure this is the case"). With that true, a dialog's focus starts on its main action, even a
  dangerous one (amends D421).
- **A dialog opened from a dialog replaces it,** never stacks; going back brings the first one back.
- **The scrub bar takes the usual focus ring and no longer fades** (amends D410 §3).
- **Watch Together and Cast move to the end of the buttons row** (amends D422 §1, D423 §1).
- **Everything about the sound is in the Sound menu** (the owner: "Put everything sound related into
  the sound menu"): the tracks, levelling, dialogue boost, "This device" and "This file" with D537's
  "Make it everyone's" and "Tell the admin", and the timing notes. The gear's advanced fold goes.
- **The Stepper is the number input's next form** (the owner: "the stepper is an evolution of the
  number input we just built"): −/+, a caption, an arrow at its limit marked disabled but kept in
  the focus order. It goes on the menus' timings first; VQ378 is reworded to walk it.
- **The Quality picker** is Automatic plus today's Data use choices in GB per hour (D488, D490,
  D493); "Original file" stays a debug tool chosen per playback, shown only with debug tools on.
- **The warning sign leads to the Needs attention page,** not a pop-up (D280 §4 kept).
- **Remote access becomes Network** (amends D528 §1); `/remote-access` redirects.
- **The data the pages need is added to the API** (the owner: "Can we get this data? If so, let's
  add the functionality we need"): what needs attention beyond libraries (the menu marks), a
  person's last watch and whether their link was used, a job queue's failures, the versions on
  About. An addition only: no existing call changes what it does.
- **The handoff's wrong facts are fixed:** "Use the default" calls the existing reset; a password
  shows nothing of itself (D194 §3), an API key its last four characters; the match hint stays cut
  short; menus size to their content within the screen (D408 §7); hours between update checks
  1–168 in the client and the API (the owner: "I'm fine with the 168h cap"); an unmeasured file's
  levelling shows no number; the info line's speed is the last measured; the bare player and the
  timing notes keep their places.
- **Batches** (the owner: "Put them in batches, structured such that you're unlikely to need my
  input until after the last batch. Then just keep doing batches until you need my input"): one
  check-pr and one owner walk at the end.
  1. The standard, the principles, the tokens, the input-mode module and the parts.
  2. The player's menus, every dialog and confirm, every form.
  3. The API additions and the pages (pages-spec 1–3), and the file browser (D539).
  4. The player's overlay and banners (player-spec).
- **The file browser** (the owner, 2026-11-22, with a second handoff holding the first and
  `file-browser-spec.md`: "Fit it in whatever batch makes the most sense"): D539. It goes in batch 3,
  since it is built of batch 1 and 2's parts (Dialog, PickerScreen, Menu, StatusNote, Field), needs
  API additions as the pages do, and replaces Create a library's Machine chooser, which the pages
  rebuild there.
- **A whole number is a Stepper only where stepping it makes sense** (the owner, 2026-11-22: "whole
  number fields should become steppers only if it makes sense to step the value up and down. If
  the range is just too big and the step value too low, then no"): a wide range with a small step
  stays a number field.
- **Every settings field saves on change** (the owner, 2026-11-22: "All settings fields should save
  on change"), not when the page closes or the field goes.
- **A library's hours between checks has no starting value in the client** (D200): the owner asked
  for it again at the end, with why it is so and what the hours are for.

## The 11-24 batch: the queue audit's fixes and the revamp's answers (the owner, 2026-11-23)

The owner, 2026-11-23: "I have answers to your previous questions and would like to get the plan
for these done along with those fixes you just mentioned, together in the next batch." The answers
are to the six revamp questions put first (1, 13, 14, 16, 20 and 21 of the 31); the other 25 stay
open.

### The queue audit's fixes (the owner: "OK, sounds good")

An independent audit of the queueing (2026-11-23) found work that is dropped or waits forever,
each proven by a test that fails because of it; no deadlock. The three causes, fixed in this order,
each fix committed with its proof test:

1. **The queue** (`internal/platform/jobqueue`, `internal/core/jobs`). The queue cannot tell that
   its record wrote nothing, and it keeps a claimed job as its own whatever goes wrong.
   - `Record` says whether it wrote; when it did not, the runner sends, counts and parks nothing,
     and calls the cancel hook again.
   - Any error after a claim gives the job back to the queue.
   - Unwritten outcomes are kept in a guarded list, not one field.
   - The attempt limit is read before the claim, and every early return ends its probe.
   - The backstop is a sweep that requeues `running` rows no runner holds.
   - A destination's signal that comes before its parking is remembered.
   - This is recorded as a new decision amending the queue's.
2. **The nodes** (`internal/core/nodes`, `internal/node/agent`).
   - An attempt kept as its job is cancelled is forgotten.
   - "Assigned" is written before the work is sent.
   - Paused work that becomes play-driven continues beside another's play (D240 §6).
   - A result the core always refuses resolves the job as failed.
   - A long-poll meeting a removed node, an attempt whose kind has no handler, and a kept attempt
     that no longer decodes are each resolved, not left.
3. **The chunks** (`internal/core/chunks`).
   - An ask covered by a run whose job is not running on a node sends its request to the queue
     again.
   - Cancelled marks are pruned later, not cleared at once.
   - The capacity watch takes "no such job" as done.
   - A seek cuts a queued run only when its own plan queues one, under one lock.
   - `StopUnwanted` goes on past a cancel error.
   - Two cases are checked while there: a run picked up after a restart with no store id, and a
     run parked for disk room with no probe.

### Up next's ✕ (question 1)

The owner: "Why does the Up Next thing even require a close gadget on the card? I don't think
anyone else does this? Check."

What others do (2026-11-23):
- **Netflix** shows two text buttons, Watch Credits and Next Episode.
- **Apple TV** and **Emby** put the offer away with the remote's Back.
- **PBS's Android TV app** has a text Dismiss.

None puts a ✕ on the card. The proposal:
- The ✕ goes.
- The play button takes the focus.
- Back or Escape puts the offer away.

The owner, on a device with no Back key: "There should already be a back key, as well as next and
previous buttons even in the screen where there's no up next offering." So the card adds no button
of its own:
- The player's own Back puts the offer away first, then leaves the film on a second press.
- Next and previous stay where they are.

### A library's checks (questions 13 and 14)

The owner, on 13: "We should have an enumeration deciding how a library is checked, and make a
default of once every 6 hours for the periodic check value (minimum 1, and a guard making any value
< 1 effectively equal 1 in case a weird value gets into the database somehow), which is not used
unless the enumeration is set to periodic. We also need to ensure that a new scan doesn't get
enqueued when an old scan is still running. If it can't queue because one is already running, it
drops it and lets the next periodic scan try again later."

On 14: "Max time between scans should be a round number that's near a week, and all parts should
agree on that."

- **The enumeration** exists: `changeDetection` is `watch`, `interval` or `manual` (D184).
- **The hours** are kept for every library, whatever its enumeration, and used only for `interval`.
  - A new library starts at 6.
  - The least is 1, and a stored value below 1 is read as 1. That reading is the owner's exception
    to D200 for this field, recorded in a decision.
- **The most is 168 hours (7 days)** for every part: the library's field, the API, and
  `newLibraryDefaultScanEveryHours` (now 8760). That setting stays, and its default becomes 6
  (the owner: "yes, default of 6").
- **A scan asked for while the same scan runs is dropped.** The queue already drops a request a
  running job covers. This batch checks that the scan kind's cover holds for a periodic scan, and
  proves it with a test.
  - The queue fix above (a job left `running`) is what keeps a stuck scan from absorbing every
    later one.

### Putting a setting back (question 16)

The owner: "No. We should have a button beside each one for resetting it, with a confirmation."
- Each setting's row gets a "Use the default" button beside it, which asks first.
- The button shows only while the setting differs from its default (the owner: "yes, only when
  different").
- The dialog's "Use the default" goes.

### The focus on a section page (question 20)

The owner: "yes". A section page opened without naming a setting puts the focus on its first
setting.

### The number control (question 21)

The owner: "I only see an OS stepper control (two arrow buttons aligned vertically near the end of
the text area of the box). If we can leverage the operating system's controls for this, that might
work better. I'd need to verify on the various devices though."

- Settings → General's "Most titles in Continue watching" is a browser number field, because its
  bounds are more than 200 apart (`mostSteps`). The Stepper with − and + is drawn only for narrower
  bounds.
- The proposal is to put the browser's number field and the Stepper side by side in the gallery,
  for the owner to walk on each device before one is chosen.
- One risk to walk on a TV: in a focused number field, Up and Down change the number instead of
  moving the focus.

The owner, on the Stepper in the gallery: "it looks bad. The - and + buttons are different sizes and
have weird gaps between them that were not present in the mock-ups."
- The Stepper is redrawn to the design system's mock-up (`components/Stepper/preview.html` in the
  UI handoff).
- The forms spec bars `type=number` everywhere: "Native `<select>` and `type=number` are not used
  anywhere". The owner's walk of the two side by side decides between the spec and the
  browser's own control.

### The owner's second answers (2026-11-23)

- **No room is an error, never a wait.** The owner: "Lack of disk space is a real error and must be
  handled as such. We can't wait for space to clear up because that could take days." A run of
  chunks refused for lack of disk room no longer parks waiting for space (the chunks audit's 6b).
  - The player's ask gets a "no room" refusal of its own type, and the player says so in words of
    its own.
  - The admin is alerted that the disk is too full, in Needs attention.
- **The disk's floor of free space is 5 GiB.** The owner: "I believe that we use up to a max of 95%
  of the disk space, but I think that's too aggressive because other processes could fill up the
  remaining space before we can react. Maybe a hybrid max that ensures there's at least 5gb free or
  something like that?"
  - The hybrid exists already: the node stops at `node.prepared_disk_used_limit_percent` (95) or
    at `node.prepared_disk_min_free_mib`, whichever comes first.
  - The floor's default goes from 100 MiB to 5120 MiB (5 GiB). The 95% stays.
- **Every page puts the focus on its first control when it opens**, not Settings' section pages
  alone (the owner: "All pages should get the focus fix"). The pages that marked no arrival: About,
  Account, Jobs, Needs attention, Network, People and a person's page, Watch Together, Update,
  Welcome, Settings' front page. For lab and play, which start at their first arrow, see whether
  they need it.
- **The number control is the Stepper everywhere.** The owner: "The OS stepper component is
  inconsistent, so we can't use it. On phones and on the fire TV it renders as a text box that
  accepts only numeric input. We'll use the one designed by the agent instead."
  - Settings draws a Stepper for every whole number, wide bounds too, and no `type=number`
    anywhere (forms-spec.md's bar).
  - The gallery's side-by-side goes, and VQ382 is answered.
- **The watched library's scan** (`watchedLibraryScanEveryHours`) is capped at 168 hours too (the
  owner: "yes").

## Overnight, 2026-11-23: test metrics, and the page-arrival test (the owner, 2026-11-23)

The owner, 2026-11-23: "My goal for overnight tonight is to have solid metrics for the tests such
that we can quickly diagnose which tests are slowing things down whenever a slow run happens. And
also for any slowness you discover, options to improve test performance." And: "We'll schedule the
test fixes for you to run overnight tonight, because it's already taken up more than half the day."

Why: `make gate-times` says how long each gate ran and its longest step, but not which test inside
a step took the time. Over the week to 2026-11-23, passing `make check` runs had a median of 167 s
against a 90 s budget. In the runs over budget, the browser tier was most often the longest step,
and nothing says which of its files.

1. **Per-test durations, kept for every run.** Every run of `make check`, `make spot`, check-pr and
   revert-red records each test unit's time, beside what `.claude/.cache/gate-runs.jsonl` keeps:
   - each browser test file, per browser;
   - each vitest file, Go package and Python test module.

   A report then names the units that made a run slow: each unit against its own median, with the
   load and the FFmpeg jobs running as the run started. This lives under `scripts/` and changes a
   gate, so it needs the owner's `Gate-Changed:` trailer.
2. **A quiet baseline.** Run `make check` with nothing else running, three times. Record each
   browser test file's time per browser, the Go packages' and vitest's slowest units, and the
   machine's load.
3. **Options, not changes.** For each slow unit found, give the owner options to speed it up, each
   with its expected saving, for the owner to choose from. Examples: a wait that polls a timer it
   could step, a file walking more cases than its claim needs, a file better in check-pr's tier.
   No test is weakened or moved without the owner's go (AGENTS.md rule 5).
4. **The page-arrival test** (the focus on every page; the owner, 2026-11-23: "All pages should get
   the focus fix").
   - The owner approved the arrivals (2026-11-23, "OK on those three"):
     - the Settings index arrives on its first row;
     - Keys and passwords on the first key's field;
     - the Lab and the player on nothing.
   - Its unfinished work is parked outside the repository. Known so far, in Chromium:
     - Opened at its address, each page arrives right except `/welcome`.
     - Every case opened from Home hits the 10 s test timeout.
     - The file runs over 15 minutes.
   - It lands passing in both browsers, short enough for `make check`.

## The cast remote's harder parts, and casting's bugs, next batch (the owner, 2026-11-23)

*Taken up by the three batches under "The cast remote's own layout" below (the owner, 2026-11-24, D548): items 1 to 6 in the redesign's, item 7 in the Chromecast's, 8 and 9 in D547's; item 10 is fixed.*

The owner, 2026-11-23, during the design cycle on the player's menus: "Schedule the harder work for
the next batch, and do the rest now. I want the interfaces to look as similar as possible, aside
from things that can't be done due to a device or circumstances. Any button that would have nothing
in its submenu should not display at all." The design cycle drew the cast's remote as the player is
where the receiver already takes the choice (🎧 with its track, Level loudness, boost and That
device's timing; 💬 as the player's pop-up; ⁝ with the original and How it plays; ⏭; Ends at; no
film's name). What needs a receiver or the cast's session to carry something new is here:

1. **This file's sound timing on the remote** (D537): the person's own offset for the file the
   receiver plays, under Sound timing beside That device, with Make it everyone's or Tell the admin
   as the player's has. The receiver must play with the file's offset and the remote set it.
   *Removed by the owner's decision, 2026-12-08: dead on the remote since the 3x3 pad's return
   (2026-11-26) stopped drawing what said it, and the Chromecast receiver never offered it. The
   remote's Sound timing is That device's alone; the player's own "This file" stays.*
2. **Subtitle timing on the remote:** the player's 💬 timing (OffsetControl), sent to the receiver
   as a picture choice it carries out; no such choice exists (playback-picture.ts has subtitles and
   original alone).
3. **Find subtitles on the remote:** the player's dialog, the subtitle fetched for the file then
   offered to the receiver, which must read its tracks again.
4. **Report a problem from the remote:** ⁝'s report, taking the receiver's playback as the player's
   takes its own (D524 §2).
5. **A paused Watch Together start plays the film** (the owner, 2026-11-23: "When I start a watch
   together session with the video paused, it starts the video playing again. It should remain
   paused."). A first try (the host's first put-on paused where its video was paused after playing,
   together-host.tsx) did not work on staging (agent-failures A92); another path sets the group
   playing. Diagnose first; the design cycle's edit is reverted or replaced with the fix.
6. **Stopping a cast is uneven on some devices** (the owner, 2026-11-23): after Stop, the casting
   device sometimes goes home, sometimes resumes where the receiver left off, sometimes restarts at
   0:00; once the remote showed every control disabled at 0:00 with the cast on a Fire TV's Silk.
   "This can be sorted out later."
   *Decided as D549 (the owner, 2026-11-24: "agreed on the uneven stop."): after any Stop the film
   resumes here where the receiver last stood, taking the server's answer to Stop casting first,
   home only where nothing was on, never 0:00 by default; the Silk case waits for a device log.*
7. **The Chromecast takes the remote's sound, subtitles and volume** (the owner, 2026-11-23: "yes,
   add it to the next batch"). The Chromecast's receiver (apps/cast-receiver's device.ts) follows
   play, pause and position alone and reports no playback, so the remote draws no 🔊, 💬, 🎧 or ⁝
   for it. It is to report its playback as the browser's receiver does (cast-receiver.tsx's
   PlaybackReport) and carry out the sound and picture choices; the volume perhaps by the Cast
   session's own (Chrome's sender sets the device's volume).
8. **The remote's key frame runs a few seconds ahead of the TV** *Replaced by D547 (the owner, 2026-11-24), which is next batch's in its place.* (the owner, 2026-11-23: "It seems
   to be grabbing a screenshot a few seconds into the future"). The node takes the keyframe at or
   before the place asked (D545), so the place the remote asks is likely ahead of the picture shown:
   the remote's guess is the receiver's last report plus the time since, which runs on while the
   receiver buffers, stalls or shows late. Measure first: the receiver's reported place, the
   remote's place and the frame's time, side by side.
9. **The remote's picture from trickplay, not FFmpeg each 3 s** *Replaced by D547 (the owner, 2026-11-24), which is next batch's in its place.* (the owner, 2026-11-23: "I'm
   thinking about ways to dovetail this such that we don't need to make so many ffmpeg calls"). When
   trickplay (design/plans/trickplay.md, D530) is built, the remote shows the trickplay picture at
   or before the receiver's place and D545's frame route goes. A stopgap if the cost bites before
   then: the first frame of the chunk the receiver plays (a transcode's or remux's segment, on the
   node's disk, one picture per segment kept), today's frame for a direct play.

10. **A Settings test fails now and then in Firefox** (found 2026-11-24, in `make check`):
    settings-pages.browser.test.tsx's "saves a text field on Enter and on leaving it, never as the
    page closes" saw three saves where it expects two. Run alone, it passed three times out of three.
    A third save probably comes from the field's blur as the page closes, under load. Find out where
    that blur comes from in Firefox.
### The way up at the film's top: what it collided with (the owner, 2026-11-24)

The cycle moved the overlay's way up into its top row, at the film's top, where two things already stood. The browser tests found both.

1. **The Play page's alert** ("Where you are is no longer being kept…") is drawn over the picture's top in full window, and it covered the way up, so the way up took no press. The owner chose: "Below the top row". The alert now drops by the top row's measured height (overlay-measure.ts sets `--player-overlay-drop` on the Play page as well, and play.css reads it).
2. **The sound-on Pill** stood at the film's top centre, and on a phone, 360 wide, it overlapped the way up. The owner chose: "Below the top row". On a phone layout the Pill now stands under the top row (sound-on-pill.css); wide screens keep it at the top centre.

   On a phone, no arrow reaches the Pill there. Arrows search the overlay's own buttons first, and the Pill is drawn outside the overlay. The owner chose "Keep it; tap and Tab only": a phone's layout is driven by touch, and a TV never lays out 360 wide. The 360-wide test still checks the Pill by a mouse, a finger, Tab and Enter, but not by arrows.

## The test fixes after a design cycle, next batch (the owner, 2026-11-24)

The fixes after the 11-23 design cycle took about eight hours. The reds came out one kind at a time: unit, then browser, then end-to-end, the last only in check-pr. Two slips that the commit's checks do not look for cost a check-pr round each. The owner agreed to items 1–3, all gate changes ("OK, I agree to changes 2-4"). Item 4 is the owner's proposal, and its details wait on the owner's answer.

1. **The end-to-end specs of the screens a change touches run before check-pr.** `make check` runs them for a change to the web client, chosen by reach, as `make spot` chooses unit tests. Ten stale specs were first seen in check-pr's browser tier.
2. **The commit's check runs the web lint and type check on the changed files, and the unit tests that import them.** A needless `!` (lint) and a gallery test reading the changed markup (`vitest related`) each cost a check-pr round.
3. **The browser tests' lock, `.git/browser-mode.lock`, gets a lease.** A gate finding it held past the lease says the browser tests did not run, and does not hang. An orphaned run held it for about 12 hours, and every `make check` in that time hung at the browser tests.
4. **An inventory run at a design cycle's end** (the owner's proposal): every test of every tier runs to its end with nothing stopping early. That means no `--fail-fast` from `make check`, no stop at a failed quick tier (D424), and the end-to-end specs included. It writes one list of failures, each with its file and its first failing line. Every fix starts from that list. The owner, 2026-11-24: the cycle stays free of tests while designing; the tests are run and fixed in one big sweep at its end. The end-to-end specs run both passes, normal and timed (the owner, 2026-11-24: "yes both passes").
5. **Revert-red runs only once the tests are trusted** (the owner, 2026-11-24: "shouldn't we leave that out of the earlier full test run at the start, and only run it once we're confident the tests are correct?"). A probe is meaningful only against tests that pass. The inventory run has no revert-red. The fix sweep turns off the background probe after each commit (`.git/revert-red/background-off`), and a passing check-pr turns it back on. Check-pr itself also skips revert-red's browser part when its browser tier failed. Today that part runs anyway, against red specs (Makefile, check-pr-verbose). Revert-red's code part already runs only after the quick and medium tiers pass.

The owner moved these into this batch (2026-11-24: "We're already heading towards that 2.5h mark
now. I think we should just do the test changes now since we've already lost the time"), and asked
for a stock-take of every check that is trivially detected but placed where it can waste test time
("lint issues are the most likely outcome of any code change an LLM makes"). The owner agreed to
these from it, built with items 1–5:

6. **Every tier but revert-red runs before revert-red.** Revert-red's code part ran before the
   acceptance and browser tiers so that a change no test notices was found in minutes (2026-10-15);
   it now takes an hour, so a red browser test waited an hour behind it.
7. **A test run put off by the lock runs as the lock frees.** The Stop hook's `make check` waits out
   a running check-pr, and a commit made meanwhile was linted by nothing until the next check-pr.
8. **`check-pr-failed` re-runs the quick and medium tiers whenever HEAD moved**, not only the steps
   that failed: a commit made for a revert-red fix went through it unlinted.
9. **A stopped run takes its whole process group with it.** Stopping a check-pr left its revert-red
   running without the lock, and the `make check` beside it timed out ten Firefox browser tests.
10. **Why one run's revert-red did not probe a file the next found untested** is diagnosed first: run
   #2's browser part never probed `title.css` and `up-next.css`, and run #3 found `title.css`
   untested, unchanged between them, a whole run spent. The inventory run can miss files the same way
   until it is known.

## The cast remote's own layout: the next batch, and the two after it (the owner, 2026-11-24: "agreed. continue.")

The design agent drew the cast remote again (the handoff's `cast-remote-spec.md` and
`cast-remote-plan.md`, drawn against the tree at `test(web): a page opening in Firefox no longer
blurs a test frame's focused field`'s batch, so it saw the remote as the 11-23 cycle built it): its
own layout in the place of the player's view with a still, recorded as D548. It overlaps nearly all
of "The cast remote's harder parts" above, so it takes that batch's place and the owner ordered the
three batches so:

1. **This batch, the remote's redesign** (D548): the layout, the pad, the volume buttons, the states,
   the keys and the three layouts, with the harder parts' items 1 to 4 (the buttons row behaving as
   the player's: this file's sound timing, subtitle timing, Find subtitles, Report a problem) and the
   bugs 5 and 6, which are independent of it. Up next's card says "Play now" everywhere, as it does
   on a Chromecast; its ✕ acts on this device alone. It is a design cycle
   (standards/design-cycle.md): the owner walks the look on staging, a phone upright and on its side
   being the cases that matter, and the gate runs once at the end. Removing the volume pop-up and the
   frame's darkening removes their tests, with the owner's `Test-Weakened:` words; the three layouts'
   browser tests add to the browser tier, the gate's longest step.
2. **Then D547:** the plan, the live state, and from it the remote's Up next countdown and the ✕'s
   message that stops the TV's countdown, and the card's picture from trickplay in the 3 s frame's
   place. Built once, there, not first on the remote.
3. **Then the Chromecast batch:** item 7 (the Chromecast reports its playback and carries out the
   sound and picture choices), the film's level through the Cast SDK, and the server moving a
   Chromecast cast on at the end, after which its Up next counts as an orpheum receiver's.

Item 10 (the Settings test's third save in Firefox) was fixed in the 11-24 batch (`test(web): a page
opening in Firefox no longer blurs a test frame's focused field`).

## A guest's pages are the solo ones, and a guest's Chromecast plays nothing, next batch (the owner, 2026-11-25)

Filed during the D553 walk (VQ403), not started (standing orders: batching).

- **A Watch Together guest sees the same Play page and the same cast page as playing alone** (the
  owner, 2026-11-25: *"When I'm in watch together as a guest, it shows a different video page and a
  different cast page. It should show the same page as it does when playing solo. The extra controls
  would be in the watch together popup and in the audio popup (the voice and film volume
  controls)."*). Today a signed-in guest's film plays on its Play page (D384 §2) under the group's
  wrapper (`together-viewer.tsx`, `GroupFilmPage`), and a guest's cast is worked by its own remote
  (`session-remote.tsx`), not `CastRemote`. The change: one Play page and one `CastRemote` for a
  guest, the session's controls in the Watch Together pop-up, and the voice and film volume controls
  in the sound pop-up. A decision to record before building: what of a guest's page is the group's
  (the leader's play, pause and seek; `mayPlayPause`, `maySeek`, `mayNext` of the link) and how the
  shared pages show it.
- **A signed-in member who joined their own account's session by its link casts to a Chromecast: the
  receiver shows black** (staging, 2026-11-25 14:32Z, session 12, cast 25). From a guest's film page
  a cast carries no film (`useNotesTheGroupsFilmShown`, D371 §4) and the receiver is meant to take
  the guest's part by a session credential; the cast carried none (`startCast` sends
  `togetherCredential` for a by-link guest's membership alone, `cast.ts`; the registry's
  `togetherPart` gave none for a signed-in member of their own user's session), so the receiver
  joined the cast's own session with nothing to play. Fix with the item above, or alone: a signed-in
  member's cast from the group's film carries their membership's part as a by-link guest's does.
- **Silk on the Fire TV reloaded its Play page by itself, twice, while it held a cast for its
  press** (staging, 2026-11-25 14:49–14:51Z, device 140, cast 55; the owner pressed nothing on the
  Fire TV). The page loaded at 14:49:56 on the film it had been playing, autoplay refused, played
  muted at 14:50:28; the cast arrived at 14:50:17 and was held for OK (D468 §2); at 14:50:43 and
  again at 14:50:53 every connection of the page ended as "the browser closed it" and a fresh load
  of the same page followed, taking the cast again from the tab's mark, none of our reload paths
  leaving its note. Look for Silk restoring a crashed renderer (an HEVC film decoding under a held
  cast's second player) before anything else; and decide what the sender's remote says while the
  receiver holds for its press, which the server does not know today (the remote said "isn't
  answering", D554 §1 now says nothing for it): a held cast reported in the receiver's snapshot, and
  "Waiting for OK on ‹TV›" on the remote.

## The rework batch: playback, casting and Watch Together as one (the owner, 2026-11-25)

The D548 batch was capped on 2026-11-25 with D554 built and VQ404 unwalked: the cast remote's
ends had grown rule on rule (D550 §3, D552, D553, D554) over three overlapping code paths. The
next batch reworks playback, casting and Watch Together together. It **starts with a design
conversation** that settles the model below and the open points, and planning begins only once
the owner agrees with everything (the owner, 2026-11-25). The model, in the owner's words,
condensed:

- **A device plays content itself or passes the task to another device (casting).** The cast
  belongs to the device, not to any Watch Together session. The castee has no effect on the
  session beyond what the caster would have as the playback device: a playback detail.
- **Watch Together modifies the device's behaviour slightly.** When a cast ends, however it
  ended, the caster goes to the video playback screen: paused when watching alone, playing on
  when in a session. No message explains why; the person can see the cast device for themselves.
  Position: the simple approach, the last position known, with no anticipating where playback
  might have been (a rare case; the person scans; never too far ahead, the worse outcome).
- **Portrait: the player or the cast screen, alike.** The one big difference is that one plays
  video and the other shows key frames; the controls sit in the same places and behave alike.
  The overlay never hides in portrait; it hides only where it would sit on the video.
- **Landscape, fullscreen and desktop: today's fullscreen player,** with a bigger play/pause
  button.
- **The top bar is visible when not fullscreen.** It carries the cast and Watch Together
  buttons, so the bottom bar shows them only when the top bar is not visible.
- **Kinds of castee:** AirPlay probably stays local only, its functionality too limited; made
  to fit without sharp edges, good, but not required.
- **Tap, D-pad and mouse:** a good interface for the idiom in use comes first; layout
  allowances for each are fine; similarity is the aim, never at the cost of the experience.
- **The lab pages** (`lab-*.tsx`) are a hodgepodge of pieces worked on; they go, unless a part
  has a good reason to stay.

Open points for the conversation, found in the code on 2026-11-25: the server's two cast
homes (the live registry's held cast and the Watch Together hub's session per cast with one
membership shared by caster and castee), to become one, the castee taking the caster's seat in
a session; the four signals that a receiver is gone (the server's silence limit, the live
roster, the session's leader, the Cast SDK's session loss), to become one heartbeat the remote
reflects; the caster's own connection lost, which is not the cast failing (the remote holds with
a reconnecting sign); the receiver held for its OK press (D468 §2), which the server cannot see;
a guest's cast carrying no film, and the session credential reaching the receiver only for by-link
guests; the two further castee kinds (a signed-in Fire TV page, a guest Chromecast device the
server removes at its cast's end); voice on the caster with the film's ducking on the castee, so
sound commands flow through the cast; the gallery's remote; and the decisions to supersede by one
design decision: D385, D446, D468, D548–D554, with the cast-remote tests of this week to be
replaced, explained to the test-weakening gate.

Agreed in the design conversation (the owner, 2026-11-25), to be carried into the design decision:

- **One mechanism on the server: a member with a playing device and, when casting, a remote.**
  Casting alone stays a hidden session of one (D88). In a Watch Together session the caster's
  page is the remote and the castee the playing device in that same session, with no second
  session for the cast; the live registry keeps presence and the hand-off only. This is what
  "the cast belongs to the device" means.
- **A session's end leaves a member's cast playing on alone, while the caster has rights to the
  film without the session.** A guest whose rights came from the session loses the cast with it.
- **The server alone decides a castee is gone,** and the caster reflects it. Two minutes
  (D364 §6) is too long to sit before a screen that looks dead: the limit becomes shorter, its
  number still to agree.
- **A castee silent for 20 s is gone; one that closes or leaves its page ends its cast at once.**
  While the castee is silent the caster shows a reconnecting sign on the key frames, never a
  dialog to dismiss.
- **A bottom-bar control shows only where it has a use,** and of a control's parts only those
  that do something in the situation: so the cast screen has the castee's volume, and a phone
  playing itself has none.
- **A by-link guest's top bar** carries the session's name, cast and leave.
- **Joining or leaving a session mid-cast** takes the castee along; the cast does not end.

## A missing key stub says what to do, next batch (the owner, 2026-11-27: "ok sounds good")

The owner ran a release's signing on a computer other than the ceremony's. `discovery-sign` asked
for the key "e1", then failed with ssh-keygen's own words, "Couldn't load public key
…/stubs/publisher-e1: No such file or directory" and "Refused: ssh-keygen did not finish: exit
status 255", and offered to try the key again, which cannot help. `stubs/` is kept out of git, so
it is only on the computer the ceremony ran on.

To build: before running ssh-keygen, `discovery-sign` checks that the key's stub is there, and
where it is not says that this computer has no stub for that key, and that the owner either signs
on the computer that has it or writes it back from the key with `ssh-keygen -K` (the keys are
resident, `cmd/discovery-sign/keygen.go`), under the name the tool expects. It does not offer to
try again.

Built 2026-11-28.

## A record signed under an older key list, next batch (found 2026-11-27)

The owner added a second everyday key (`discovery-sign add`), which made version 2 of both key
lists, and signed v0.8.15 the day after. The release record was signed with `root-version 1`: the
release workflow carries the number over from the record served unless the repository's
`PUBLISHER_ROOT_VERSION` says otherwise, and nothing between the workflow and the signature
compares it with the key list. A core that follows the list to version 2 lifts its floor to it
(`internal/core/discovery/release.go`, "a new root lifts the floor") and passes over a record
under version 1 without a word, so it would never have offered v0.8.15. Read from the code, not
yet shown by a test. Mended for that release in orpheum-ops (`release-resign` raises the record to
the list served).

To build, each with its test:

1. `discovery-sign release` refuses a record whose root version is below the folder's chain's, or
   raises it and says so (the owner's choice), so no record cores will pass over can be signed.
   Built 2026-11-29: raises and says so (`TestRelease_ARecordUnderAnOlderKeyListIsRaisedAndSaid`).
2. The release workflow reads the version of the key list the publisher serves, in place of the
   repository variable, which a person must remember after each change.
   Built 2026-11-29 (`scripts/key_list_version.py`, the workflow's record step; the variable
   `PUBLISHER_ROOT_VERSION` is read no more). First run on the next release: VQ432.
3. `discovery-sign add`, `remove`, `suspend` and `resume`, and discovery-signing.md's "After a
   change", say that every change to a key list needs the newest release record and the address
   document signed again under the new version, not only a change to the key that signed them.
   Built 2026-11-28.
4. The address document after a change: a running core keeps the one it holds, but whether a new
   install takes a document under version 1 once the list is at 2 is not checked. Check it; if it
   does not, `refreshSigned` signs the document again after every change.
   Built 2026-11-28. Found: a new install **accepts** it. `openFirst` follows the chain to version 2,
   then `addressdoc.Open` refuses a document only for a signature the list does not count, another
   id, an issuer or address wrong, or a root version *ahead of* the chain (`ErrAheadOfChain`); one
   under version 1, signed by a key the list still counts, passes, and the install's floor is the
   document's own. `TestDocument_ANewInstallTakesAnAddressDocumentSignedUnderAnOlderKeyList` is the
   record, so `refreshSigned` does not sign it again after every change; it still does when the
   document's key stopped counting. Found beside it: `higherFloor` returned the lower floor, so
   "a new root lifts the floor" lifted nothing, for records and documents alike, and a core took a
   release record under version 1 with a higher sequence once the list was at 2, so the section's
   "passes over a record under version 1 without a word" was not what the code did. Mended
   (`TestRelease_ANewKeyListLiftsTheFloorAboveARecordUnderTheOldOne`), on the owner's order of
   2026-11-29: the address document served is still under version 1 with the list at 2, and a core
   with the mend takes no newer document under version 1, so the document is signed again under
   the list's version before the release that carries the mend, which orpheum-ops' release-check
   holds to: it fails while the document served is under an older list than the one served.
5. A core says, in its discovery status, when the newest record served is under an older key list
   than it holds, instead of passing over it in silence.
   Built 2026-11-28: said in the release's problem line, which the Update and needs-attention pages
   show (`TestRelease_ARecordUnderAnOlderKeyListIsPassedOverAndSaid`).

## A cast to the Chromecast starts in 10 to 20 seconds, next batch (the owner, 2026-11-27)

The owner: the Chromecast "can sometimes take a long time (15-20 seconds) to start playing", on a
first playback or on moving to the next of a series. Production's log of one cast (v0.8.15, file
1738, minutes after a restart, its scans still running) shows where the time goes:

- The Chromecast cannot play the file's picture as it is (`notDirectReasons` names the container
  and the video codec), so the node makes it: `q8000k1080p`, the top quality, since a cast's
  receiver signs in as a new device each time and has no remembered link.
- The node made that picture at 1.3 to 2.2 times real time, and its first chunk came 2.7 to 5.6 s
  after the run was queued (8.7 s once, for the lowest quality while another run was going). The
  lowest quality ran no faster (0.8 to 2.1), though the node measured 471 % for encoding it at its
  start: the encoder is not what is slow. The node never asks FFmpeg to decode on the GPU (no
  `-hwaccel` anywhere in `internal/node`), so the four Atom cores decode the source, and that is
  the likely limit. Not measured apart: nothing was run on production.
- The sound's runs came at 4 to 11 times real time, first chunk in about a second.
- A player starts once it holds enough to outlast its next chunk's loading (`readyAheadOf`). At
  1.4 times real time and chunks of about 4 s, that took 5 s at the cast's start and 10 to 11 s
  after each of two seeks in the log; the Chromecast said `readyState=4`, 2.2 s loaded ahead, 7 s
  after a seek, and played 3 s later.
- Casting cancels the phone's own run and queues the receiver's, and a seek does the same again;
  each pays the first chunk's wait.

Proposals, for the owner to choose among (none built):

1. **Decode on the GPU where the node encodes on it** (VAAPI here): the whole picture stays on the
   GPU. The largest gain, and the largest change: a matrix of sources and drivers, each to prove.
   A measurement on the production machine comes first, with the owner's leave.
2. **A cast starts at a quality the node can make fast**, and climbs: the receiver takes the
   sender's remembered link, or the node's measured speed for this source caps the first quality.
3. **Up next is made ahead on the cast as it is in a browser**: check whether the warm-up reaches
   a cast's receiver, whose device is new each time.
4. The node's measure of its speed is of encoding alone; measure a decode of the hard codecs too,
   so the core knows what the machine can do before a person waits.

### Measured on production (2026-11-27, with the owner's leave)

File 1738's picture is HEVC Main 10, 1920x1080, 23.98 frames a second. One minute of it from
13 minutes in, on the production machine (Celeron J3455, its GPU by VAAPI) with nothing else
running, the node's own FFmpeg, sound and output left out:

| Run | Speed | CPU seconds |
| --- | --- | --- |
| As the node does it now, 1080p at 8000k: decode and scale on the CPU, encode on the GPU | 2.65x | 73.6 |
| Decoding alone, on the CPU | 4.24x | 41.6 |
| Decode, scale and encode all on the GPU, 1080p at 8000k | 5.94x | 6.8 |
| Decoding alone, on the GPU | 20.3x | 1.7 |
| As now, 432p at 700k | 3.09x | 61.7 |
| All on the GPU, 432p at 700k | 11.4x | 4.7 |

So decoding on the CPU, and turning its 10-bit picture into the 8-bit one the encoder takes, are
what is slow: the same run kept on the GPU is 2.2 times as fast at 1080p and 3.7 times at 432p, on
a tenth of the CPU. The 2.65x is the machine idle and all four cores free; a scan or a second run
took it to the 1.3 to 2.2 the log showed. The owner (2026-11-27): go ahead with the proposals,
"We should be using the hardware available to us for as much as we can", and production stays on
this machine for now, to prove it there.

### Warming the next film stops the playing film's runs (found 2026-11-27, for the owner)

Any new playback on the ladder marks its player's playbacks of other films as replaced and stops
their runs (`goneToAnother`, D309 §7), and an Up next warm-up is such a playback: so warming the
next episode stops the runs of the one playing, in its last half minute, against what
`warmUpNext` says it keeps. The next chunk fetched starts them again, and by then the player has
usually read ahead, so nothing has been seen to stall from it; a browser's warm-up has done this
since it was built, and the Chromecast's now does too. Proposed: a playback asked for as Up next
replaces nothing; the playing film's playback is let go of by its player when it moves on, as a
browser's is today. It makes the request's cause more than a word for the log, so it was asked
first; the owner (2026-11-27): "yes go ahead". Built the same day.

## A card's "…" is not a stop for a remote, a later batch (the owner, 2026-11-28)

Found in a walk of staging on the Fire TV, 2026-11-28: on Home opened by its address, the first Down
from the banner lands on the first Continue Watching card's "…" (its Hide), which sits above the
poster's link, and only the next Down on the poster. The owner: *"the ... buttons over each item in
the home page is a problem I intended to deal with at some point. I'm wondering if we can put that
functionality into a long select press, and have a ... thing over the poster when in touch or mouse
mode? That would be for a later batch, though."*

To design, not started: what a card's "…" holds is opened by a long press of select on the poster
for a remote and a keyboard, the "…" then no stop for focus; the "…" is drawn over the poster only
where a pointer or a finger is in use. Open: how a person learns of the long press; what a
screen reader and a keyboard without a held key use; whether it holds for every card's "…" or
Continue Watching's alone.

- **The receiver's play reports are a second wiring of the video's events** (2026-11-28): the Google
  Cast receiver's `play-reports.ts` repeats, slimmer, the Play page's `play-state-video-events.ts`.
  One wiring belongs in `@orpheum/player`, which both can import; moving it pulls several of the web
  app's modules with it. Also seen there: the receiver never tells the core it left a playback, as
  the Play page does, and a film only guests by link play is never raised, since they report stalls
  alone (D243 §2). The receiver's letting go of its playback is **Built** (2026-11-30, VQ446): it
  lets go by the SDK's `leavePlayback` as its film is replaced, taken off, or its cast ends; the one
  shared wiring of the video's events is still to do.

## Work pauses for a playback where it is stopped today, next batch (the owner, 2026-11-28)

The audit D580 owed, recorded in D581 §3–6, to design as one decision and walk on a busy machine:

- A hold-back (a playback behind) and a bump pause the work in the way and resume it, where today
  they stop it and a read-through, a hash or an examine batch starts again. A scan's listing gets a
  place to pause.
- Holding back for CPU where the node encodes on a GPU, and before a 20 s window shows a playback
  behind.
- A looked-at film's work keeps its place in the queue and loses the bumping, the pass of a scan's
  quick pass and the kept reader.
- A played film with no trickplay job queued gets one from the play.
- Whether a starting player waits for the frame still, which a play does not raise.

## After what is batched: six things soon, in the lead's order (the owner, 2026-11-30)

The owner: *"after the stuff that's currently batched, I want the following things done soon (you
choose the best order)"*. The order, and why; none started.

1. **The cast receiver tells the core it left a playback** (the bullet above, 2026-11-28). First:
   it is small, it is a gap and no design, and the core holds a playback's work until its idle
   drop where the Play page ends it at once. The one wiring of the video's events in
   `@orpheum/player` is the larger job beside it, and is not needed for this.
2. **A long press of select opens a card's "…"** ("A card's '…' is not a stop for a remote",
   above). Every walk with a remote meets it. **Decided 2026-11-30 (D597)**: the long press, a
   badge at the poster's top where a pointer or a finger is in use, none with a remote, a hint,
   every card. **Built**.
3. **Night mode** (inventory A-3; D336 §2, §5; audio-presentation.md: full range, light
   compression, night mode, kept per device). Designed and decided, size M, a build alone.
4. **Choosing among several GPUs** (inventory A-13; D332 §4: VAAPI takes the first render node).
   Decided that it is wanted, with no design of the choice: proposed to the owner first, size S–M.
   **Built** (D599, VQ450; 2026-11-30): automatic tries VAAPI on each card, an admin names one per
   node on the System page, a named card that fails gives software. Quick Sync and NVENC still take
   their library's first device: asked of the owner, not built.
5. **A design for parental controls, profile switching and PINs.** A document, not a build:
   parental-controls.md (D84, D125) and b2.md's Phase H (D150 §4, question 9's answers) are its
   start, and what it adds is the owner's to decide. Written beside the builds above, since it
   waits on the owner's reading and not on them.
6. **Uptime checks and the status page** (orpheum-connect: service.md M-S6, the spec's §7.1). Built
   in Connect beside the rest, after the off-site backup, with which it shares the owner's part: an
   account outside Cloudflare and Hetzner for each.

Added by the owner the same day (*"Yes put them in the queue. Research and initial design"*), after
correcting the lead (A109): standalone, a core alone on the LAN with its own sign-in, works today;
what is missing is the discovery and the relay a household runs itself. Both are documents, not
builds, written beside the builds above as item 5 is, after it:

7. **A household's own discovery: research and an initial design.** Its start is
   [discovery-mode.md](discovery-mode.md) (`orpheum discovery`, in progress: the packages are
   built, the command and its web serving are not) and the research of 2026-11-13
   (design/research/self-hosted-discovery-2026-11-13.md), which proposes and decides nothing. The
   document says what runs today, checked by running it, and what is the owner's to decide.
8. **A household's own relay: research and an initial design.** The relay runs today as the hosted
   one (`orpheum relay --config <file>`, [hosted-relay.md](hosted-relay.md)); for one household it
   is researched alone (design/research/household-relay-2026-11-13.md,
   official-relay-2026-11-26.md §4.4). The owner's requirement: it works with the household's own
   discovery, and can also connect to the paid discovery service.

**Where the eight stand, 2026-11-30 (evening).** On main and on staging, `make check` passed,
`make check-pr` owed at the batch's end: 1 **Built** (VQ446), 2 **Built** (D597, VQ448), 3
**Built** (VQ447; its filter numbers, its words, the re-ask at a change and its joining the boost
are the lead's, for the owner to confirm), 5 **Written**
([profiles-pins-parental-controls.md](profiles-pins-parental-controls.md), eleven questions), 7
and 8 **Written** ([household-discovery.md](household-discovery.md),
[household-relay.md](household-relay.md)). 4 waits on the owner's word on the lead's
recommendation; 6 is not started.

### Next batch: what the builds of 2026-11-30 found

Found by the agents building the above, none of it built. **Open.**

- **A Watch Together guest by link never lets go of their playback**, on the web's guest page or
  on a Chromecast taking their part (`together-viewer.tsx`, cast-receiver's `guest-part.ts`): the
  core keeps its work until the idle drop. No decision says a guest leaves; it is the owner's.
- **The receiver's guest part sends no stall reports.** Looked into (2026-12-01), not built: it
  is a design choice. D243 §2 says only that an anonymous membership records nothing; a stall's
  report is D247 §2's, whose answer offers a lower version the page then moves to. The
  receiver's own playback reports no stalls either, and the one reporter lives in `apps/web`
  (`useStallReports`), which the receiver cannot import. The owner's: whether a receiver
  reports stalls, its own playback's and a guest part's, and acts on the answer; the build is
  then moving the reporter into a shared package. **Open.**
- **Other browser tests wait on `video.error?.code`** as the upright Play page's did, and can meet
  Firefox's gap between the error and its event: up-next-place, segments, arrival,
  play-next-full-screen, input-player. **Built** (2026-12-01): `mountApp` (`test-walk.tsx`) now
  hears the error event of the page's video from the mount, the upright Play page's mechanism moved
  there, and every one of these waits for `isVideoFailureHeard`, then checks the error is set.
- **The end-to-end specs name the player by a bare `locator("video")`** (`together.spec.ts`,
  `isPlaying` in `e2e/pages.ts`, `offsetMs` in `e2e/together-pages.ts`), so any hidden video
  beside it fails them. **Built** (2026-12-01): `playerVideo` (`e2e/pages.ts`) names it by the
  class the player gives the video it plays in, its own or a session's kept one
  (`film-player__video`), and every spec reading the playing video, or counting one, uses it. The
  three that expect no video at all (`toHaveCount(0)`, in `cast.spec.ts` and `together.spec.ts`)
  still count every video: narrowed to the player's, they would claim less.
- **A removed device leaves its `sound_range` preference behind**: no query deletes a device's
  preferences with the device. **Built** (2026-12-01): removing a device, however it is removed,
  deletes the choices kept at its scope in the same transaction (`preferences.ForgetPreferencesOfDevice`,
  run by `auth.RemoveDevice`); a query, not a cascade, as the scope's id names no one table.

### Next batch: a beta tester's install on a Mac, 2026-11-30

A tester installed v0.8.22 on an Apple Silicon Mac mini with an assistant running as an account
without administrator rights (colima, not Docker Desktop), UPnP off on the router by choice, and
sent eight frictions. Each was read against the code and the guide. The owner (2026-11-30): 1
and 3 are built, **Built**; 2 is reproduced first; 4 and 6 wait on the owner's design; 5 and 7
are **Open**.

1. **The port mapper asks PCP of a router it does not know.** Where the Mac's or Windows's file
   names the machine's address but no router is named on the System page, `mapIPv4`
   (`internal/core/portmap/portmap.go`) still dials PCP at an invalid address, and the log says
   `pcp: reach the router at invalid AddrPort: dial udp: … missing port in address` beside the
   line that already says to name the router. A bug of the log's words alone: nothing could have
   been mapped. The lead proposes PCP and NAT-PMP are not tried while no router is known.
2. **Away from home, the film did not start on a phone whose page had slept**: the core ended
   the connection (`ice failed: the browser stopped answering`), the page came back after 115 s
   unrun and reconnected over the relay, and the person saw a connection failure. Whether the
   Play page then recovers or stays failed is not known from the report: to be reproduced on the
   lead's Pixel before anything is proposed. The one item here that may hurt use. **Not
   reproduced** (2026-11-30, the Pixel through staging's public address, on Wi-Fi: it has no SIM):
   a playing film kept playing through 150 s in the background, and a page idle on Home through
   180 s of a dark screen was never suspended, the phone being on USB power with a debugger
   attached. What the tester's page showed after it reconnected is what is missing: their
   problem report ("Report a problem") from the phone, taken as it fails, would say.
3. **The guide's Mac section** says nothing of: Docker without administrator rights (colima
   worked, publishing the ports as the file expects); that a Mac never encodes in hardware
   (Docker's VM has no VideoToolbox), so a 4K HEVC film that needs converting will not keep up;
   that with UPnP off on the router only a forward made by hand works. Its line that the server
   asks the router once it is named is the design for a Mac too (D588, D593: PCP is asked of the
   router by its address, which the VM routes); the tester did not name one, so this install
   does not say whether it works there.
4. **No way to administer a server from a script**: with setup done, the assistant could not
   sign in, and wrote the libraries into `persistent.db` by hand with the core stopped. The
   schema's `api_key` kind of grant has no way to be made. Design, the owner's: an admin's API
   key, or a local command.
5. **Which name and password orpheum.cc's sign-in wants** (the server's own person, not the
   orpheum.cc account) cost two refused tries. Connect's page; a line under the form.
6. **The first scan's later work looks like a hang**: the node held a processor about 15 minutes
   on scrub pictures, intro and credits detection and reading files through, with nothing on a
   page saying so.
7. **Small**: `ORPHEUM_NAME` set the container's host name, yet the node was shown as `orpheum`;
   the setup link in the log names the VM's own address (the guide says so); the API says `film`
   where the table says `movie` (inside the server alone, and seen only by editing the database).

### D598 §3, the sound's features on a cast: what each way needs (2026-11-30)

D598 §2 is **Built** (VQ449). §3 was looked into as §2 was built, and is **Open**, about a day
and a half in all, with no change of a protocol version:

- **Orpheum's own cast devices**: the range in the receiver's sound panel and in the sound a
  cast's remote chooses (the SDK's and the core's `PlaybackSound`, an optional field as D537's
  offset was), offered on the remote, kept by the receiver as its own device's preference, the
  film asked for again. About a day.
- **A Chromecast**: its playback already reads its device's range; what is missing is the remote
  keeping the range for that device (PUT `/me/devices/{id}`), the panel's message and the
  receiver's asking again.
- **A Chromecast taking a guest's part**: the guest's remote relays the choice and the receiver
  keeps it; after the first of these.
- **AirPlay**: nothing; it plays the sending page's stream.

**Built** (2026-12-01): all of §3. The first two shipped with VQ451 and D602 §1 (VQ452). For a
Chromecast taking a guest's part (VQ456), no protocol or schema changed: the guest's cast controls
(together-on-the-remote.tsx's CastingStage) show the Sound menu's Dynamic range, its words and rows
the cast remote's, where the Chromecast says a range. A guest by link's range is kept in their
browser, in the sound value D598 §2 keeps, by the Chromecast's name (`castSoundRanges`), and handed
with the grant in the launch message; a signed-in guest's is kept by `PUT /me/devices/{id}` as the
cast remote keeps it, which D602 §1 keeps by the person and the Chromecast's name. The choice goes
as a `sound` message, which the session relays to the guest's other devices; the Chromecast asks
`POST /together/playback` for the group's film again at that range from where the group is, the
group told nothing, and says the range its film was made at.

### Next batch: what the owner settled on 2026-12-01

- **Before the next release is tagged: `deploy/discovery/compose.yaml` joins the released-compose
  freeze** (the owner, 2026-12-01: at its first release). `scripts/check_released_compose.py`'s
  published files are all started by `orpheum start`, and this one runs `orpheum discovery` and,
  by its `relay` profile, `orpheum relay`: the freeze's test needs a start of its own for it.
  **Built** (2026-12-01): frozen as `cmd/orpheum/testdata/released/discovery-v1/discovery.yaml`,
  with versions of its own, since nothing tells a discovery its file's version: the published
  file must be the highest frozen one, and `make freeze-compose` adds the next once a release
  tag carries the highest. `TestReleasedCompose_EveryReleasedDiscoveryFileStillStartsThisDiscoveryAndRelay`
  holds the discovery and the relay to each: the command lines, the config the file's comments
  spell out, and the state, port and certificate where the file mounts or publishes them.
- **The lint tools' updates for the ten moderate `minimatch` advisories** (the owner agreed to the
  two plain ones, 2026-12-01): eslint 10.16.0 and typescript-eslint 8.74.0. Held until they are
  two weeks old (2026-12-11): they were four and about seven days old when looked at, too large
  to read as cross-spawn's was, and the advisory is a slow glob in a tool that reads only this
  repository's own patterns. `eslint-plugin-jsx-a11y-x`'s fix is a major version, a batch of its own.
- **The operator console's sign-in title stays "Sign in · Orpheum account"**: the page names
  nothing but the service by design (orpheum-connect's operator-web plan §4.5, held by a test of the panel's there). The lead had listed it
  as a thing to change without reading that; nothing was changed.
- **The end-to-end test "the group plays on from one episode into the next together"
  (`web/e2e/together.spec.ts`) failed on CI on 2026-12-01**, host and guest 293 ms apart against
  its 200 ms. Reproduced on one core (3 runs in 18; none in 6 on two cores). Both players'
  states recorded through the wait: the guest sat a steady 216–229 ms behind the host in one run
  and 241–256 ms in the other for the whole 20 s episode, both playing at rate 1, neither
  seeking, nothing corrected. So the page takes that for in step: each player is left alone
  within 150 ms of where it takes the group to be (`leaveDriftUpToMs`), and the two can stand
  either side of it. Not yet found: where the host's own distance from its group comes from
  after the episode changes (the group placed from the host's report, late under load, is the
  guess). The owner's to choose: the test's bound for this case, or the placing made tighter.
  **Built** (the owner, 2026-12-01: tighten the product): the guess was wrong. The host stood
  within 25 ms of its group; the guest was never nudged, counted as refilling for the whole
  episode because a browser fires no `progress` once a short film has all loaded. The nudge now
  reads what the player has loaded. One core: 4 failures in 24 before, none in 24 after.
- **The Fire TV lags from time to time on production** (the owner, 2026-12-01). Read from
  production's log, 15:07–15:58 UTC that day, files 2910–2912 on the Fire TV Stick (Silk 138):
  it plays over the WebRTC channel, never the direct LAN name (Silk's local-network permission
  stays still to ask, idiosyncrasies.md), at the full picture, each chunk 2–5 MB taking 0.8–2.8 s
  to load; the page reported 514 long tasks in those 50 minutes (median 88 ms, a tenth over
  186 ms, the longest 689 ms), nearly one per chunk as it arrives; frames dropped were few (2–13
  in each 240 reported); one stall, at a resume. The machine's load was 0.01. Not shown: that
  the long tasks are the lag the owner sees, nor what in the page they are (taking a chunk off
  the channel is the guess). Open: what the lag looks like, then a profile on the lead's Fire TV.
  **Looked at** (2026-12-01; the owner: the picture stops for half a second, the sound plays
  on). Reproduced once on the lead's Fire TV against staging, played as production plays (over
  WebRTC, the source's picture copied): in ten minutes of file 12185 (HEVC, 6.7 Mbps on
  average, 27.5 at its most) the screen showed no new frame for 1535 ms while the clock and
  sound ran on, then the picture skipped ahead. Measured at it: the hardware decoder was given
  nothing for 1.5 s (the device's log said so), a 16.9 MB chunk was arriving, the system had
  called low memory 5 s before and the processor passed 95%; the stick has 922 MB of memory,
  60–85 MB free. Ruled out by the same run: the page's long tasks (29 of 300 ms or more showed
  no gap on screen), the appends, a gap in the chunks' times, the compositor, a short buffer.
  One freeze does not prove the chain (large chunks and buffers, memory short, the decoder
  starved); production's chunks are 2–5 MB, so its half second would be the milder form. Not
  tried: a lower picture, boost and levelling off. Proposed, none built: the player reports a
  picture that stood still while its clock ran, so production counts them; less held ahead
  and behind on a device of 1 GB; smaller chunks over WebRTC; the top picture capped by
  bitrate on such a stick.

## Logging a vague report can be answered from (the owner, 2026-12-01)

The owner, on the Fire TV's freezes: "let's get better logging to find out exactly what's
happening before we start changing things", then, of the audit's findings: fix logging "to follow
best practices and give us the best chance of figuring out what happened from vague reports by
users"; v0.8.23 waits for it. The findings are
[the audit](../research/logging-audit-2026-12-01.md) and
[the drill](../research/logging-drill-2026-12-01.md); the rules a line now keeps are go.md's
Logging section. **Built** (2026-12-01, on main; walked on staging on the lead's Pixel and Fire
TV, where every line carried its event and each playback's lines its number):

- **Every line names its event** (`logEvent`), held by `TestArch_EveryLogLineNamesItsEvent`.
- **A playback is one story**: its number on its start, reports, sound, chunks queued and its
  end; the start answer gives the page the number, which a problem report and a player's
  failure send back; an end line says why it ended (left, idled out and how long since its last
  report, stopped, the core stopping).
- **A scan is one story** by its `scanId`, with how many files it left to read; the node's
  runs of chunks name their film and stream.
- **Less said twice**: a port mapping's lasting failure once an hour, a link's notes sorted
  (the first chunk a long task excused at info, the rest at debug and counted on the end line).
- **The recent log outlasts a restart** ([D609](../../decisions/working-notes.md)), so "it was
  down this morning" has lines from before.
- **A copied "what happened"** says when, and which request failed.
- **Orpheum Connect** (its own repository): a request ID on every answer and line, one line per
  request answered, each refusal a person or server meets by an event and a closed outcome,
  mail by its kind and account with none of the provider's words, a reference on the failure
  page.

**Decided by the lead, for the owner to overrule:** the key table and the keys refused (go.md);
a film that cannot be converted for want of a picture stays at info; a node's silence is
noticed up to a minute late; a sign-in refusal's line carries no user id; an HTTPS handshake
error is a warning; the copied text's two new lines are plain English, in no locale file;
Connect's `slogx` is a look-alike of this one, not its twin.

**Open, the owner's** (none started):

- Root paths off the info lines, which needs root ids in the node protocol (the audit's C8).
- A cast receiver's failures on Watch Together, against D590 §3.
- The discovery's and relay's logs, the device table, the device's clock and its skew, and the
  house's zone in a problem report.
- The node's lines from before its restart in the in-app report; the node cannot name the file
  on an open it refused.
- A job's id on "queued a run of chunks"; Watch Together's `signedInBy`; a scan's library and
  its counts of new, changed and removed.
- A page's freeze and a casting problem report carry no playback number; "could not reach its
  server" lacks the line saying when.
- Connect: the reference on its pages for a refused request (wording), the operator console's
  refusals, the passkey routes, one line per sweep.

### Next batch: an app's browser on an iPhone that says it is Safari (the owner, 2026-12-03)

A friend of the owner's in the USA opened a link on an iPhone and was told "This browser can't
play from the server", in its general wording; Chrome on the same phone got in. They called it
Safari. The screenshots show an app's own browser (a close button, a menu and an "open in Safari"
compass around the page, none of which Safari has), and the copied report's user agent is a
whole Safari one, `Version/… Mobile/… Safari/604.1`, naming no app. WebRTC connected and the
core held the connection; the page stopped at "service worker: the browser has none". The owner
(2026-12-03): the link was opened from Telegram, as the guest of 2026-11-02 opened hers; so
Telegram's browser on an iPhone now sends Safari's user agent and no longer names itself.

- **Cause:** `browserPlaceOf` (`web/apps/web/src/open-in-browser.tsx`) finds a web view on an
  iPhone by its user agent lacking `Safari/` or naming an app. This one does neither, so the
  page took it for an ordinary browser and showed the general text instead of "open this link in
  Safari" with its Copy link button.
- **Built** (approved by the owner, 2026-12-03: *"yes sounds good"*): on an iPhone or iPad, a page with no service worker is treated as
  inside another app whatever its user agent says: Safari, Chrome and Firefox there all run one,
  so its absence is the better sign. The page then says to open the link in Safari, names no app
  where none is named, and keeps the Copy link button. Checked first on the test iPhone
  (iOS 18.5, 2026-12-03): Safari has `navigator.serviceWorker` in an ordinary tab and in a
  private one. Lockdown Mode was not tried, since it may cut the phone's developer connection:
  Apple's list has it turn off WebRTC's data channel, without which a page there fails before
  this text is reached. `OpenInBrowser`, `open-in-browser.test.tsx`.
- **Also:** the copied report begins "Orpheum could not reach its server." under a page saying
  "The server was reached": for this failure the report's first line should say what the page
  says. **Built** (`fix(web): a copied report's first line is the heading of the page it is copied from`):
  `CredentialsForm`'s `after` is given the page's heading, and the gate puts it first in the
  report, for every page that offers one; `whatHappened` no longer has a line of its own.

### Next batch: an invitation link kept as a bookmark (the owner, 2026-12-03)

The owner: a friend bookmarked the invitation link she was sent (or the address after it, not
known which) and, coming back by it, was told the link had expired. *"I think we should expect
users to do that."*

- **What she met:** `register.tsx` shows a used link "This link no longer works … it was used,
  cancelled, replaced by a newer one, or has expired. Ask the person who made it for a new one."
  For the person whose account it made, that is the wrong way on: she needs to sign in, not a
  new link.
- **Proposed, not built, the owner's to approve:**
  1. A link that was used says so and leads on: "This link was already used to set up an
     account. Sign in with the name and password you chose", with the sign-in form or a button
     to it. Only a used link says this; a cancelled, replaced or expired one keeps today's text.
     It tells whoever holds the link's secret nothing but that it was used. **Built** with the
     owner's settled words below (`fix(web): an invitation link kept as a bookmark sends its person
     to sign in`): the link's read answers 410 `linkUsed` for the link an invitation was used by,
     for as long as the invitation names its account, and `authRequired` for every other dead link
     as before; the page's two links lead to `/`, the sign-in page when signed out.
  2. A device still signed in that opens a used link goes to Home, with no page between.
  3. After the form is sent, the address shown is the server's own, never the link's, so what a
     person bookmarks next is a place that works. To check first: what address the browser
     shows today after registering.
  4. (The owner, 2026-12-03: *"We should probably also tell them not to bookmark that page."*)
     The invitation's page says it beside "works once": this link is for setting up the account
     only, and the page to keep is the one they arrive at after. Wording proposed:
     "This invitation is yours, and works once. Don't bookmark this page: bookmark the one you
     arrive at after signing in." Points 1 to 3 stay, since some will keep it all the same. **Built**
     (`fix(web): the invitation's page says not to bookmark it`): `register.invitedExplain` says it
     after "works once", before asking for the name.
- **The used link's page, settled by the owner** (2026-12-03): *"You've already registered.
  [Sign in]. If you bookmarked this page, bookmark the [sign-in page] instead."* Two links, both
  to the sign-in page. His first words had "log in"; the app's "sign in" was put to him:
  *"sign-in is fine."* This is his yes to point 1.
- **Not known:** which address she kept.


### Next batch: what the owner's look at the browser's own captions found (2026-12-03)

The owner looked D611 over on staging, in Chrome and Firefox on a Mac and on Android. What lay on
the scrub bar is fixed (`fix(web): a caption lifted above the controls stands clear of the scrub
bar`). What was left; the first three are cured by the page's own caption, built (D612):

- **A caption dims with the picture while the controls show.** The owner: *"not a huge deal but
  it would be nicer if they didn't."* The browser draws its caption as part of the video, under
  the controls' scrim.
- **On a phone held upright, a caption stands in the black far under the picture**, at the bottom
  of the video's box, which fills the screen (the owner's screenshots).
- **Chrome on a Mac draws a dark box behind a caption** (the owner's screenshot). Most likely the
  Mac's own caption style, which the browser follows; unverified.
- **Proposed, the owner's to approve:** the page draws a plain caption itself, as text over the
  scrim placed against the picture, reading the same WebVTT track with its mode `hidden`. That
  cures all three and needs no browser's placing rule. It is a small element, not JASSUB's
  full-picture canvas, but whether Silk on a Fire TV drops frames under it is measured on the
  stick first, the same minute replayed as for D611; if it does, the stick keeps the browser's
  own captions. **Approved by the owner and built (D612):** on the stick the text element dropped
  0 and 1 frames of about 1435, the browser's captions 2 and 0, so it applies everywhere; the
  video's own fullscreen keeps the browser's captions (VQ460).
- **A player that stood at "Getting ready to play" for good.** Firefox 161 on a Mac, a copied
  HEVC picture resumed mid-episode: each chunk appended to no effect and the player gave nothing
  up (its log: not judged unplayable, too little loaded ahead), so the person waited with no way
  on. The release's limit is raised (`fix(web): Firefox on a Mac is offered no HEVC up to release
  161`), which hides it there. Proposed: appends that make no progress for a set time count as
  unplayable whatever is loaded ahead, so D266's give-up asks for another form. To be read in the
  player first; no decision amended yet.

### Next batch: post-quantum cryptography, after the NSA's notice (the owner, 2026-12-03)

The owner asked whether the NSA's notice of 2026-12-02, telling National Security Systems to
hasten the move to post-quantum cryptography, asks anything of us. Read from press coverage only
(nsa.gov refuses the sandbox): no algorithm is named as broken. What stands today: TLS to the
core and to the front agrees X25519MLKEM768 with a client that offers it (Go's default, checked
on both staging endpoints with OpenSSL; no code of ours sets the key exchange); WebRTC's DTLS is
classical, with nothing post-quantum to choose in pion or the browsers yet; the signing keys are
Ed25519 and ECDSA. The owner: *"yes add to next batch"*, to these two:

1. **A test that the TLS endpoints still agree the hybrid key exchange**, so that a later change
   to a `tls.Config` cannot drop it unseen. **Built**: `test(core): the TLS listeners agree the
   hybrid post-quantum key exchange`.
2. **Read whether the signing design can change algorithm**: the publisher's and discovery's
   roots and the core's identity, before a beta install pins them. A finding and a proposal, not
   a build. **Finding written; the owner answered (2026-12-04): build it, the next batch**:
   [signing-algorithm-agility-2026-12-03.md](../research/signing-algorithm-agility-2026-12-03.md).
   What is built, in order, after one decision the owner approves first covering both: (a) a key
   of any algorithm but Ed25519 travels typed (an algorithm word and the key) and every
   verifier, the fingerprint and the wire fields take that form, an Ed25519 key keeping today's
   bare bytes and fingerprint, so nothing stored changes and a v0.8.26 core and today's Connect
   go on working in either order; (b) the re-keying D290 §3 decided, its statement naming the new
   key's algorithm, followed by Connect, a household's own discovery and each browser. Not in
   v0.8.27: (a) breaks nothing whenever it ships, and its encoding is the one (b)'s statement
   signs, so the two are designed together. An inventory of what holds the key (2026-12-04)
   corrected the finding's "every link, QR code and enrolment": links sent are short-lived, the
   lasting holders are each browser's remembered household, Connect's `core.public_key` and an
   own discovery's record, and the client origin's name comes from the core's id, not its key.

**The decision is D617** (the owner, 2026-12-04: *"Go with your recommendations to the 5
questions"*): SSH-style typed keys, a re-key statement both keys sign, Ed25519 alone at first, the
hybrid when a post-quantum algorithm is admitted, the chain served to whoever names the core's id.
Built 2026-12-04: how a key travels (the typed encoding, the fingerprint over it, the closed list of
algorithms, the browser's reading of it, Connect's). Not built: re-keying (the statement, the chain,
the System page's action).

**The audit of every key and secret for a post-quantum change** (the owner, 2026-12-04) is
`design/research/crypto-agility-audit-2026-12-04.md`: proposals only, its questions the owner's.
The owner's answers so far (2026-12-04): on WebRTC, *"We don't upgrade pion until they have an
official release with the fixes in"*; on the other six questions he asked for the experts' views,
each side's case and a recommendation, each claim read at its source (the note's "Second pass"),
and then decided (2026-12-04): *"OK, go with your recommendations then."* So: the roots wait for
hardware and the next root ceremony; a recent root statement is compiled into each build; the
core's reserved hybrid stays ML-DSA-65; the own relay's pin gains a key type and the device-code
seal a suite byte, the byte with the next protocol change; certificates are asked for on P-384,
after the Fire TV and the Chromecast are seen to connect; WireGuard's preshared keys go in at the
next ops change. With it, a rule for all of this code: *"make sure this kind of code follows DRY
principles. I don't want multiple implementations of the same thing, which can drift and end up
fixed in one place but not another."* One reader of a typed key and one place naming the
algorithms, used by every format; where two repositories or two languages must each have one, a
shared vector file holds them together, as `key-encoding.json` does. **Built 2026-12-04:** the own
relay's pin (its type inside the key's bytes, read by `proof.ParseKey`, as D617 §1 has a core's
key, since a field an older core ignores would be read as Ed25519) and P-384 certificates (VQ467).
**Designed, not built:** the seal's suite byte (the discovery protocol 1.1 to 1.2 and a Connect
migration, so a device says which suites it opens) and the root statement compiled into each build
(both chains are at their first statement, so it changes nothing until a root changes; it needs
gate changes in the release tag's step, and the owner's word on where the statements are read from
and whether a build behind the published head blocks the tag). Found by the rule and not yet
mended: the seal's test vector is pasted in the Go and the web test, and the SDK's
`protocolVersion` says 1.0 where Go's says 1.1.

**The owner, 2026-12-04, on the questions the night's builds left (*"follow your
recommendations"*).** The seal's suite byte is built with the next batch that changes Connect's
schema. The root statement compiled into each build is built before the first root change: the
release step reads the statements from the local `orpheum-security`, and a build behind the
published head blocks the tag. Trakt (stage c built 2026-12-04, VQ466): a Trakt resume point is
taken only where there is no position here, or the one here is older; a mark from before migration
0108 keeps a play count of 1. D617's re-keying is built in both repositories through the browser's
chain walk; its System page action waits on the owner's word on the proposed wording. P-384:
staging's certificate is on a P-384 key since 2026-12-04 (read with openssl); VQ467's device steps
remain.

**The owner, 2026-12-04, on the System page's change of key and what D617 left unsaid (*"go with
your recommendations, including wording"*). Recorded as D618, amending D617; its §1–2 built (2026-12-04), §3–4 not yet.**
The words: the button "Change this server's key"; under it "Makes a new identity key for this
server and moves its address to it. Devices that know this server follow the change on their next
visit. Do this if you think the key was copied."; the confirmation "Change the key? This can't be
undone: the old key stops working at once." with "Change key" and "Cancel"; the errors "Your
discovery service doesn't support changing keys yet. The server keeps its key.", "The discovery
service refused the change. The server keeps its key." and "The change didn't reach the discovery
service. Try again." With it: (1) once a change completes the core renews its certificate, its
realm tags and its Let's Encrypt account binding by itself; (2) a second, conflicting statement
from the old key is a notice on the System page, not a log line alone; (3) Connect serves a core's
chain to browsers (`GET /cores/{id}/rekeys`, as an own discovery does), built with the button,
since without it a browser of a Connect household cannot follow the change; (4) the core's own
address serves its chain too, read-only, for when the discovery is unreachable; (5) the discovery
protocol's minor version rises so a core can tell a discovery that takes a change of key, with the
seal's suite byte, not before.

**Trakt, the owner's answers to stage b's questions (2026-12-04):** the stop sent as a title becomes
watched carries *"the real progress (at least 80)"*, not 100; a rewatch is sent *"Whichever is the
more efficient way to implement it"*; marks between a stage-a link and stage b are left as built
(*"It's only on staging so it hardly matters, and I won't release until we have trakt support in a
good place"*). So no release is proposed before stage c is built and walked.

Waited for, not built: a post-quantum key exchange for WebRTC, until pion and the browsers have
one.

### Next batch: a subtitle's style is Automatic, Simple or Full (the owner, 2026-12-03)

The owner, on whether JASSUB is still needed once the page draws plain captions (D611's rule,
and the page-drawn caption being built): what matters is an ASS track that makes no real use of
its features, shown simply; and a choice where it uses some. *"How about 3 options: Automatic,
Simple, Full. We default to automatic, and let them choose per-film or per-series."*

- **Automatic** (the default): the rule decides, as `doesStylingMatter` does today, widened to
  read the styles' definitions: a track whose styles differ only in font, size, colour, italic
  or bold is simple. **Simple:** the page's caption, whatever the track asks for. **Full:**
  JASSUB, as its author styled it.
- **Proposed by the lead, the owner's to settle before it is built:**
  1. Where it is kept: with the subtitle choice, which is kept per file and follows a series'
     unwatched episodes (D219, D230), so "per film or per series" needs no new mechanism. It
     is then the person's on every device, a Fire TV included, where Full costs frames.
  2. What Simple shows of a typeset track: its lines that are placed on the picture (signs)
     would otherwise all stand at the bottom as speech. Proposed: Simple leaves out a line that
     is placed by `\pos` or `\move`, and shows the rest.
  3. The menu shows the choice only for a text track; a picture subtitle has no styles.
- Recorded as a decision when the owner has answered; built after the page-drawn caption lands.

### Built: the invitation form calls its note optional, and the server requires it (found 2026-12-04)

Walking the invitation's wording on staging: Invite Someone with the note left empty answers
"The server did not accept what was entered in Note". The field is drawn "(optional)"
(`InviteDialog` in `web/apps/web/src/people-dialogs.tsx`, `isOptional`), and the API refuses an
empty note (`minLength:"1"`, which `TestAccounts_TheAdminMakesAPersonWhoRegistersByLinkAndAddsATelevisionByCode`
pins).

- **The owner (2026-12-04): the note is required.** The list of invitations names each by it
  alone, so the form drops "(optional)" and the browser asks for the note before it sends.
  **Built.**

### Next batch: a receiver's last reports are refused at Stop casting (found 2026-12-03)

Walking the Chromecast's next-episode fix on staging, the core answered the receiver's
`leavePlayback` and `reportPlayback` with 401 as the sender chose Stop casting: the cast's guest
credential is removed before the receiver's own goodbye arrives. Nothing a person sees fails;
the playback's last position report is lost, and the log carries two refusals per stop.

- **Intermittent:** a second walk the same evening, stopping a cast the same way, drew no
  refusal.
- **Not diagnosed further.** To read: the order in which ending a cast removes the receiver's
  credential and tells the receiver to stop, and whether the last report matters to where the
  film is resumed (the sender's page reports its own view of the position too).
- **The owner (2026-12-04): fix it in the next batch.** Proposed: the receiver is told to stop first and its credential ends
  once it has left or a short while later, whichever comes first.

**Found.** The receiver is told first already: the sender's end request ends the cast in the
registry and the hub tells the receiver `ended` in one go; the receiver then sends its leaving and
its last report. The core's once-a-second look for guest receivers whose cast is over
(`cmd/orpheum/casts_gone.go`, `live.Registry.EndGuests`) removed the receiver's device and session
at its next tick, up to a second later, so a goodbye arriving after it was refused. The last report
carries up to ten seconds of the resume position (the receiver reports every ten seconds) and the
play log's `abandoned`.

**Built.** `EndGuests` keeps a guest receiver whose cast ended while its page is still connected, for
`live.GuestLeavesWithin` (10 s) at most, and ends it at once once its page has gone; its cast gone, it
starts nothing and reads no segments meanwhile (`TestGuestReceiver_ItsLeavingAndLastReportAreTakenAfterStopCasting`).
**Left:** the sender ends the Google Cast session as soon as it hears its cast ended
(`useEndsTheCastSessionWithItsCast`), which can close the receiver's page before its goodbye is
sent; and an already started playback's byte paths are not checked against the cast in the window.

### Next batch: a guest leaves and rejoins the session at each next episode (the owner, 2026-12-04)

**Reported.** Watching together, each time playback goes on to the next episode the owner sees the
other participant disconnect and reconnect, and cannot hear them for a while.

**Found** (read in the code, not walked on devices). A signed-in guest's session connection, voice
and voice devices are made inside the Play page (`ViewerSession` and `GroupFilmPage` in
`web/apps/web/src/together-viewer.tsx`). The Play route is keyed by its file (`app.tsx`), and the
guest's page goes to the next film by `navigation.replace`, so the page is unmounted and made
again: both of the guest's sockets close, the roster holds no device of theirs for a moment, and
the call is built again from nothing, waiting where the browser asks for it on a press. The
host's voice sits above the routes (`HostVoiceProvider`), which is why only the guest drops. A
guest who came by link alone stays on the Together route and is not expected to drop.

**Built.** A signed-in guest's connection, voice and voice devices are held above the keyed Play
route by `GuestSessionHolder`, inside the provider the host's voice already used, renamed
`SessionVoiceProvider` (`web/apps/web/src/together-voice.tsx`); each Play page claims the session
while it shows, and the next film's page, told at once by the held session that the film is the
group's, claims it in the same commit, so nothing closes. Leaving, the session's end and going
elsewhere still close both sockets. `src/together-viewer-shell.test.tsx` drives the route through
the app and counts the sockets; on devices, VQ462. A guest by link alone stays on the Together
route and never dropped; it now goes through a holder of its own. Still not determined: whether the server's roster waits before it drops a device, and how long
the call takes to come back.

### Next batch: a signed-in guest joins, leaves and joins again as they arrive (found 2026-12-04)

Found by the lead's walk of VQ462 on staging, two headless browsers: the episode change itself held
(no session channel closed, no notice, the same voice connection), but at the join the guest's
session channels opened and closed twice within 0.4 s, and the host saw joined, left, joined, left,
joined, and made and closed two voice connections before the one that stayed.

- **Not diagnosed.** Likely (inferred, not run): the join passes through pages that each claim the
  session in turn (the invitation's page, the guest's own page, the film's page), and a claim let go
  in one commit and taken in a later one closes the connection between them
  (`GuestSessionHolder` in `web/apps/web/src/together-voice.tsx`). Whether v0.8.27 did the same is
  not known: before the holder, each page made its own connection, so at least one such pair is old.
- **Also seen there:** the signed-in guest's join form had no name filled in after the Connect
  click; and at the episode change the host's own session channel closed on one connection and
  opened on the other (the host's page still reopens its own, known when the fix was built).
- **Proposal:** the holder keeps a claim let go for a moment (or until the route settles) before it
  closes, with a test that walks the join through the real routes and counts the connections made.
- **Built.** The cause was not the holder: each page of the join's way (/together, then the film's
  Play page) asked what the group plays by a panel socket of its own, opened and closed, and the
  server counts a panel as a voice device. `AsksWhatPlays` now claims the held session instead, and
  `ToTheGroupsFilm` asks until the Play page takes it over (a page whose code loads under Suspense
  stays mounted meanwhile, so the claim passes in one commit); `src/together-viewer-shell.test.tsx`
  walks the join through the app and finds no session socket closed.
- **Open, a design question for the owner: the empty name.** The join form shows the person's name
  once `/me` has loaded, but its field's first focus fixes what it shows then (`JoinNameField`'s
  `onFocus`, kept so a name loaded late is not joined to what they type); the page's arrival focus
  is likely what puts focus there, so a form drawn before `/me` loads keeps its name empty. Read in
  the code, not reproduced on staging. Which should win is not decided.


### This batch: the Up next offer runs off an upright phone's screen (the owner, 2026-12-04)

The owner's report with a screenshot, production v0.8.27, Chrome on an Android phone held upright,
not in full screen: near an episode's end the Up next offer shows at the foot of the controls' panel
under the picture, but its box starts left of the screen, so its first characters are cut off, and it
ends at a little over half the screen's width. Folded into the batch for v0.8.28: an agent finds the
cause and fixes it with a geometry test in a real browser.

### Built: a signed-in person joins without being asked a name (the owner, 2026-12-04)

Joining by a link, someone signed in had the name field filled in with their account's name,
theirs to change (the owner, 2026-10-06). The field came empty when the account loaded after it
was focused (seen at the walk of VQ462 above), and the server knows who they are anyway. The
owner: "Drop it". Signed in, the form now has no name field: it says "You'll join as ‹name›, the
name the others will see", and Join sends the account's name, which the route still requires;
while the account is still being read, Join is busy and sends nothing. Someone not signed in, or
whose account could not be read, is asked as before. A refusal is told in the form's own note.
`web/apps/web/src/together-join.test.tsx`.

### Next batch: Up next opens a partly watched episode in its middle (the owner, 2026-12-04)

The owner, walking Watch Together on staging: "letting the up next expire on s1e1 jumped me to the
middle of ep 2. Not sure if that's because it was partially watched? It should have started at the
beginning."

It was. Staging's log has the group's change to the next episode's file at 4:38, where the owner's
account had left that episode before; the three episodes after it, never watched, started at 0:00.
The cause is not Watch Together's: Up next, its offer pressed or run out, and the next and previous
buttons all open the Play page with the episode's file and nothing more (`up-next.tsx`), so the
server starts it where the person left it, as it does for a title's Play (`playback/resume.go`).
Watching alone does the same.

Proposed: an episode reached from the one before it (the offer, its running out, the next button)
starts at 0:00 whatever the person's place in it; the previous button likewise. Open for the owner:
whether an episode opened this way that the person had nearly finished should still start at 0:00
(proposed: yes, one rule).

**Built** as proposed, one rule, nearly finished included (the owner approved it, 2026-12-04), in
"fix(web): next, previous and Up next start an episode at 0:00". Up next, its offer pressed or
run out, and the next and previous buttons open the Play page at 0:00 (`atMs: 0`, the address a
title's Start over uses), so a Watch Together host puts its guests on at 0:00 too; a title's Play
and Continue watching resume as before. The next episode's warm-up is asked from 0:00 and kept for
that start, so the next episode still starts on it. `up-next.test.tsx` (next, previous, the offer
run out, the warm-up), `watch-together-player.test.tsx` (the host's next put on at 0:00).
**Left, for the owner:** two other routes still resume, each by a design that says so. A cast's
next and previous (its receiver's Up next and its remote's ⏭ ⏮, `POST /me/casts/{id}/next` and
`/previous`) hand the receiver the episode with no position, from where its person left it, which
`TestCast_MovesOnToTheNextEpisodeAndItsReceiverIsHandedIt` asserts. A Watch Together guest's ⏭ ⏮
and Up next send the session `next` or `previous`, which puts the episode on where the host is
partway through it (D471 §2; `neighbourFor` in `internal/core/assembly/assembly.go`). Both are
small server changes once the owner says the rule covers them.
**Built since** (the owner's "Yes", below): both start at 0:00, and the remote's ⏮, which went by
`POST /me/casts/{id}/play` with no position, with them; D471 §2 carries the amendment. Not yet
walked on a device.

### Next batch: Connect's record of production's database version sets itself (the owner, 2026-12-04)

At v0.8.28's deploy the Connect preflight said a migration was due, 21 against 17, and production's
own check then said the database was at 21. The preflight read orpheum-connect's
`internal/store/migrations/PRODUCTION`, set by hand after a migration and last set at 17. Built the
same day: the preflight asks production's connectd (orpheum-ops, `bin/connect.sh`), and the file was
set to 21 with the fold to 18 its window test then asked for.

**Built** the same day, the way the owner chose ("ok we can go with looking it up") over the
deploy writing the file, which would have had the deploy machine fold and push: Connect's `/health`
gives its database's version, and Connect's `make check-pr` fails while the file differs from
production's answer (`scripts/check_production.py`), saying what to write and that a fold may follow
(principles §17). Walked on staging, whose health answer says 21. Until a Connect package with it is
deployed to production, the step says it was not checked.

### The owner's answers of 2026-12-04, to the questions that waited on him

Put to him as a numbered list that day; his words are quoted where they change a proposal.

- **Subtitle style (Automatic, Simple, Full).** Kept with the subtitle choice (D219, D230): agreed.
  Shown in the menu for a text track only: agreed. What Simple shows of a placed line, changed by
  him: *"Can we allow basic placement in simple mode? Say, up to 4 items with specific positions?
  Since they don't animate, this shouldn't negatively affect performance, right?"* So Simple draws
  a line placed by `\pos` at its place, up to four at once; a line that moves is not basic
  placement. Open, put back to him: what a fifth placed line and a `\move` line do (proposed: left
  out), and the stick is measured as for D612 before it is taken as free. The decision is recorded
  when that is settled.
- **A used invitation link.** Point 2 (a signed-in device goes to Home) and point 3 (the address
  after registering is the server's own): agreed. **Built** (`fix(web): a device still signed in
  that opens its used invitation link goes Home`): a used link's read on a signed-in device puts
  Home in its place, its secret leaving the address and the history; a link not yet used still
  shows its form there (D218 §2). Point 3 already held: a registration puts Home (`/`) in the
  page's place, at the origin the link was opened on, the core's own client origin for a
  discovery's link (`discoveryLink`) and the admin's page's origin for one made without a
  discovery; the invitation's test now says so.
- **A player that stands at "Getting ready to play".** Appends that make no progress for a set
  time count as unplayable: agreed; the player is read first and the time proposed. **Built
  (D266 §5):** 20 s standing still with three chunks arrived and no load failed, whatever is held
  ahead; the owner: *"That's fine"*, and nothing more for the lowest quality.
- **The Fire TV's freezes.** *"I have not seen freezes recently."* The three unbuilt proposals
  (less held on a 1 GB device, smaller chunks over WebRTC, a bitrate cap) are dropped, not parked:
  production's log never pointed at them.
- **The voice levelling's noise cap.** Closed as built.
- **Trakt** ([trakt.md](trakt.md)). Each person links their own, with an admin's switch: agreed.
  Films and episodes only: agreed. A mark by hand is not sent: agreed. The play count: agreed. The
  audit's changes 1 to 4: agreed. Two changes of his:
  - Watch Together: *"I'd like watch together to record the viewing for all logged in participants
    regardless, so let's get that in and also trakt support."* D191 already says a signed-in
    viewer's watching is recorded; the build did not (the playback package's invariant, D253 §1,
    D243 §2, and the test of a viewer's report, which pinned the fault, principles §42). **Built**
    in "fix(core): a signed-in Watch Together viewer's watching is kept as their own": the play
    log, the place and the watched mark are the person's
    (`TestReport_ASignedInViewersWatchingIsKeptAsTheirOwn`), ending the deferral of D246 §4 and
    D261 §3; a guest by link, who has no account, still keeps nothing
    (`TestReport_AGuestByLinksReportKeepsNothingAndTheirStallsAreAnswered`). Left: a cast started
    from a signed-in viewer's membership records nothing yet.
  - What watched means: *"I'd like to tweak the 90% rule. Since we're able to find the point for
    offering 'up next', can't we also apply this to the 'watched' state?"* Proposed back: where a
    title's credits are known, reaching their start is watched; where they are not, the admin's
    percentage stands. A decision of its own, amending `finishedAfterPercent`'s rule.
  - He registers the project's Trakt app from the lead's instructions, and the privacy page is
    added, *"linked off the about page"*.
- **proposals-2026-12-02.md.** A (the Mac's launchd job): *"We'll test this later."* B (`make
  check-mac` against the M4 now, a CI runner later), C (the receiver reports its stalls), D
  (Connect's log, all four) and E (Orpheum's log, all six, with the lead's answers to E1, E2, E3,
  E5 and E6): agreed.

**Later that day, his answers to what was put back:** Simple's placed lines (up to four at their
places; a fifth and any moving line left out): *"Agreed."* The rule that next, previous and Up next
start at 0:00, for a cast and for a Watch Together guest too: *"Yes"* (so
`TestCast_MovesOnToTheNextEpisodeAndItsReceiverIsHandedIt` changes under `Test-Weakened:`, and
D471 §2's place for a guest is amended). The project's Trakt app is registered; its client id is in
[trakt.md](trakt.md). Watched at the credits' start: he asked how a title can be watched at Trakt
and not here; answered (with the plan's pause and stop rule it cannot differ for a play through
Orpheum), and his word: *"yes, admin percentage if we can't find the credits"*, and, asked whether
credits decide only where Up next would show or wherever they are known, films too: the second
(D615 §1).

The next-episode fix was walked on the Pixel on staging (files 1284 to 1286): next, Up next left to
run out and previous each started at 0:00, and the title's Continue resumed. Seen on the way, to
look at: a seek made by script (not the player's controls) was followed by stalls, a step down in
quality and a picture that stood still for two minutes on file 1285.

### Later: three ideas from a competitor's pages, and a rail for the app's places (the owner, 2026-12-04)

From the analysis of a competing media server
([competitor-pixelbrite-2026-12-04.md](../research/competitor-pixelbrite-2026-12-04.md)), the
owner: *"Those other 3 sound interesting. In particular, the demo server would be nice. These would
be for later, though."* None is designed or started.

1. **A demo server** anyone can try before installing: a public instance with a library of freely
   licensed video, a guest sign-in, and nothing a visitor can change that the next sees.
2. **Importing a library's watched state** from another media server (the two most used), so
   moving does not lose it.
3. **Published benchmarks** with their test conditions (hardware, files, what was measured).

Dropped by the owner: guests of Watch Together playing their own copy at a per-person offset
(different cuts and frame rates make one offset wrong, and Orpheum's guests play the host's file).
The competitor's approval code for a TV is not an idea to take: D288 and D321 are that and more.

The same day he wondered about the app's places moving from the banner to an expandable rail on the
left, as that server and others have: *"I just worry about real estate on small screens like
phones."* Not decided. The lead's first view, for when it is taken up: a rail from a tablet's width
up only, where width is spare and the banner's height is not (a TV's left key reaches it, as
viewers of such apps expect), the phone keeping its banner of two rows, which costs no width; to be
weighed against the alphabet rail the lists already have at an edge, the focus rules the banner's
tests pin, and the revamp just settled. A look to try on staging in a design cycle, not a change to
write down first.

The rail was then looked into (2026-12-04,
[a proposal](../research/rail-proposal-2026-12-04.md) and
[a static mock](../research/rail-mock-2026-12-04.html) handed to the owner; the design cycle is his to open, tomorrow at the earliest). What it found that
stands whatever is chosen: a phone's banner is one row of about 57 px, not two, as the lead had
said; a rail of 64 px costs an upright phone one of its three poster columns and an upright tablet
one of five, and costs the Fire TV none while giving back the banner's height. Its recommendation
is a rail only where the window is at least 600 px wide and wider than tall.

### Walked on staging, 2026-12-04 evening, and what the walks left for the next batch

Walked by an agent on the lead's devices and browsers, staging on main: D615's watched rule (a
credits segment under 90 %, one past it, none, one at 0 s of a short clip, and Up next from the
credits); a cast from the Pixel to the Chromecast (a resume kept; ⏭ and ⏮ starting at 0:00; the
remote's Up next card from the credits' start, with no count, its press moving the cast on at
0:00); a Watch Together guest's ⏭ and ⏮ starting both at 0:00; and a signed-in viewer's play
recorded (a resume after leaving partway, watched after the credits; the host's own still
recorded; a guest with no account leaving no row). All passed.

**Next batch**, each seen once in those walks, none investigated:

1. A viewer's play reports are logged with `userId=0` though their rows are saved under the
   viewer's id: the log line names the wrong field.
2. A viewer leaving sent no `abandoned` (nor `completed`) report that the log shows; the last
   position kept was the 10 s report's, about 8 s before leaving.
3. A cast paused itself once at 665.6 s of file 3231 with nothing pressed, and once showed 0:00
   for a sample and seeked back to where it was, unprompted.
4. After a cast moved on by the Up next card, an offer card with no buttons stayed on the remote.
5. After a cast was stopped and the phone left the player, a playback of the same file started
   from the title page (`cause=filmPage`).
6. A signed-in guest's title page showed the resume only on a fresh visit, not 6 s after leaving.
7. Rejoining a session by the same link after leaving did nothing in the walk's script (not seen
   by hand; compare "a signed-in guest joins, leaves and joins again" above).

## Found on the night's walks and builds, 2026-12-04 (the lead; none started)

- **Next batch (bugs, the lead's walk of the skip card and the P-384 certificate on staging):**
  1. Staging's libraries 3 and 4 keep a root the node is no longer given (the NUC7's `values.toml`
     names two roots, neither it), so the core logs a refused listing for each scan and their
     films say "Cannot be played". Staging's data, not the code's: retire the two libraries or
     give the node the root. Asked of the code: whether a library whose root its node refuses
     should say so on the Libraries page rather than at each film.
  2. The cast menu's popover on a phone leaves an empty gap under its last row.
  3. The Cast sender's script logs a Trusted Types warning in Chrome's console.
  4. The skip card's ground is nearly invisible over a dark picture (the press and focus faults
     of the same walk are being mended).
  5. The role the lead's accounts on staging have cannot link Trakt
     (`internal/core/auth/auth.go`), so the Trakt card is walked as staging's admin.
- **The log proposal E, what is left** (the agent's report): E1 a and b wait on a schema golden
  the lead regenerates (migration 0109, node protocol 89); E3 c (a report's Devices section) and
  E3 d (the discovery's and the relay's logs in a report) are not built. One check of
  `internal/core/rtcapi` (a connection past its network's share is told why) failed once in the
  agent's commit hook and passed on the next run: watched as a possible flake. Not reproduced in
  140 runs (2026-12-07); a likely cause, the 2 s real-clock close of a connection turned away, and
  what would settle it are in `design/research/flaky-tests-2026-12-07.md` §3.
- **The Trakt resume points' choices, for the owner to overrule** (the agent's, where the answer
  was silent): any later position here keeps a Trakt pause out; a watched title takes a pause
  only when it is later than its last watch here, and stays watched; a title added to the
  library later gets no resume point until the person's Trakt activity next changes.
- **Walked on staging, 2026-12-04 22:00Z to 22:30Z (the lead and its walk agent, the lead's
  devices):** the skip card's tap on the Pixel passes in landscape full screen at the card's
  middle and at its edge with the controls shown (they stay), and in portrait; on the Fire TV
  (Silk 138) Down then Up reaches the card and OK skips, from Play/Pause two Ups reach it, and
  after its time alone the first Up shows the controls and the second reaches it. The fault of
  the earlier walk (Ups staying on the timeline) was not seen again. One press of OK at about
  the card's tenth second did not skip (22:05:51Z), the focus by then on the timeline: probably
  the press and the card's hiding crossing, not proven. The change of key's button and its
  confirmation show the owner's wording as an admin at 400 px, and Cancel closes it; the key was
  not changed. The Trakt card shows on the account page of an admin.
- **Next batch (a bug, the same walk):** the Network page at 400 px wide scrolls sideways (the
  document 488 px wide); nothing inside the page's main part is wider than the screen, so it is
  the banner or something laid outside it. Not the new button's doing as far as the walk shows.
- **On staging, 2026-12-04 22:45Z:** the log proposal's E1 (a folder by its id, node protocol 89,
  migration 0109) and E3 c (a report's Devices section) run there: after the restart the core's
  and the node's lines carry `rootId`, a folder's path at DEBUG alone but for the hello's line,
  the proposal's allowed exception. Left of E1, for the next batch: an error's own text on a
  node's line can still carry a path, and the node's folder browser says its path at WARN when it
  refuses (`foldersListRefused`). E3 d is not built.
- **Next batch (a flaky test, 2026-12-04):** `TestSession_TheLastHolderIsAdmittedAtOnceAndAnotherWaitsItsWindow`
  (`discovery/single`) failed once in `make check` under the gate's load (another installation
  answered `holderAway` where `anotherInstance` was wanted) and then passed fifteen times alone:
  it gives the holder's ping 200 ms of the real clock to be answered. To mend with a held clock or
  a wait on the answer, not a longer time. **Done, 2026-12-07:** not the ping: the test's wait for
  its second signalling connection matched the first's log line, so a session was asked before the
  discovery held the new connection; the wait now counts the lines ("test(discovery): the holder's
  test waits for its second connection, not the first's line";
  `design/research/flaky-tests-2026-12-07.md` §1).
- **On main and staging, 2026-12-04 23:50Z:** D618 §3, the notice of a key changed twice from the
  same old key, its wording provisional until the owner's word. Not walked: making it show needs a
  real change of a key.

- **The lead's walk of VQ473 on the Fire TV stick, 2026-12-05** (file 3131, steps 1 and 2 only).
  Simple: spoken lines stand at the foot and placed signs near their places, drawn by the page's
  caption with no canvas; Full draws the signs as their author styled them. Found and mended: a
  sign placed right of centre ran past the picture's right edge in the caption's larger lettering
  ("fix(player): a line Simple places stays on the picture (D616 §3)"), walked again after.
  **Next batch:** while the controls show, the foot caption is lifted above them and can stand
  across a placed line, and the "Paused" notice across another; nothing moves a placed line away.
  Frames: one reading of 31 dropped in about 330 while Full drew signs straight after a seek,
  against none added in Simple; too short to say Full costs frames. Steps 3 to 6 not walked.
- **Next batch (a flaky test, 2026-12-05):** in `apps/web/src/up-next-place.browser.test.tsx`, "is
  put away by the player's own Back, the film playing on, whose next press leaves the film" failed
  once in `make check` on Firefox (a click timed out waiting for its element to be stable, 35 s)
  and passed in the next run of the same tree. Reproduced (2026-12-07) in 1 of 4 runs of the
  Play-page files together under load, never alone: the click hit the link's heading and the
  overlay then hid; what moved the link is not settled (`design/research/flaky-tests-2026-12-07.md`
  §4).

**The lead's look at Simple's amended rule on the Fire TV stick (2026-12-05, file 3131, staging).**
With no canvas on the page, the lines that only fade (at 309, 442, 456, 520 and 837 s) are each
drawn at the foot, still, in their own italics; before the amendment each was left out. Looked at
paused; the fade itself is not drawn, as D616 §3 now says. VQ473's steps 3 to 6 are not walked.

**The lead's walk of VQ472 on the Fire TV stick (2026-12-05, staging, a test account).** The
stick's page on Home, and the other session an API session of the same account. A change of
password sent the stick's page to sign in within about five seconds, without a press, and the
session that changed it stayed signed in (step 1). "Sign out everywhere else" did the same within
about four seconds (step 2). Another session's own sign-out left the stick signed in (step 3's
second half). Not walked: a page going to sign in on its own sign-out (step 3's first half), and
any of it on a phone. No error showed. The owner's walk still stands open.

**The lead's walk of Trakt's sending on the Fire TV stick (2026-12-05, staging, the owner's
`admin` and their test Trakt account, at the owner's word).** Read from Trakt's public API by the
account's slug. A film's start showed as watching at Trakt within ten seconds, and a pause cleared
it (VQ465 step 1). Sought to four minutes before its end and played, the film became watched
here, and Trakt's history of films had it once, dated that minute (VQ465 step 3, VQ466 step 4;
the history gives no progress). Played again from the start and sought to the end two minutes
later, staging counted two plays and sent a second stop, and Trakt's history still had it once:
Trakt answers a second stop so soon with 409 (idiosyncrasies.md), so step 5 of VQ466 wants a
real second watch, or a wait of the film's length, to show. Not walked: anything taken from
Trakt (VQ466 steps 1 to 3, VQ468), which wants a sign-in at trakt.tv; the pause Trakt saved,
which only the account itself can read; an episode. The owner's first try showed nothing because
the pause was under 1 % of the film (the commit "fix(trakt): a pause in a title's first
hundredth is not sent, and a scrobble Trakt ignores holds back nothing").

**The owner's walk of what is taken from Trakt, and of unlinking (2026-12-05, staging, `admin`
and their test Trakt account).** A film added to the history at trakt.tv was watched here after
the next read (VQ466 step 1). The play removed at trakt.tv, the film stayed watched here, as
rule 5 of plans/trakt.md has it. Added at trakt.tv again and marked unwatched here, it stayed
unwatched after the next read (VQ466 step 3). A title marked watched by hand was not sent (VQ465
step 4). An episode finished while Use Trakt was off was not sent once it was on again (VQ465
step 5). Not walked: VQ466 step 2, since trakt.tv's pages offer no second play of a title the
history already has; VQ468 and every step wanting another app that scrobbles, since the owner
has none, so resume points from Trakt rest on the tests alone. Two faults: after Unlink the
card offered Link Trakt and the marks stayed, but Orpheum was still among the account's
connected apps at trakt.tv, though Trakt answered the revoke with 200 (its documentation asks a
client secret with the token, and a server anyone hosts has none); and a link refused with No at
trakt.tv left the card on its code until a reload (the commit "fix(trakt): a link refused at
trakt.tv shows on the card as its tab comes back, and an unlink is logged"). The first is open:
what unlinking says is the owner's to word, and whether Trakt revokes without the secret is
being looked up.

**The owner on the design (2026-12-05): "Our current design tries to support two sources of
truth and then reconcile them with data that can't resolve."** The walk showed it: a play
removed at Trakt stays watched here, a mark unwatched here stays watched at Trakt, a mark by
hand and a play made while Trakt was off never reach Trakt, and the counts part. The owner's
direction: for a linked person Trakt is the source of truth and Orpheum holds a copy, since a
person with a Trakt account watches in several places and takes Trakt as the record; a mark
unwatched removes every play of the title wherever it is done. To be written as a decision
amending D610 and rules 5 and 6 of plans/trakt.md, for the owner's approval before any code,
after a look at how other servers' Trakt syncs decide truth, removals, counts, resume points and
clocks.

**The owner (2026-12-05): "We wait for trakt before releasing."** v0.8.29 is not tagged until
the Trakt rework is built and the owner is satisfied with it. The owner also agreed a clock rule
for it: a record carries Orpheum's time and Trakt's, read back after a write; Trakt's times are
compared only with Trakt's and Orpheum's only with Orpheum's, and no rule reads both.

Measured against the real Trakt on the owner's test account the same day: a time Orpheum sends
is stored as sent but cut to the whole minute, with no check against the future or the title's
release; a read straight after a write shows the write; `last_activities` keeps seconds and
moves on a removal as on an add; a play sent seconds after another for the same title replaced
the first one's date and kept its id, where whether plays sent further apart stay two is being
measured; a revoke answered 200 at the sign-in host and the token still answered two seconds
later, so the unlink fault is not cured by the host alone.

### Next batch: where a play's start time goes, and whether it can be shorter (the owner, 2026-12-05)

The owner: "What if, when we know from experience that the connection is likely to handle it, we
started playing a bit earlier before the normal requisite amount of data has been buffered?" and
then: "once that batch starts, check for where in the code we'd need to log, make sure the
necessary logging is in place, and measure where the time goes. Then see if there are ways we can
improve the playback start latency. It's actually not too bad now, but I'd like to see if we can
make it even better."

In that order, after the Trakt rework:

1. Find each phase of a start in the code (the play asked, the node's FFmpeg started and its
   first chunk written, the chunk's download, the browser holding data, the first frame) and what
   the play log records of each already.
2. Add the log lines that are missing, so one start can be read as a line of phases.
3. Measure on staging: a copied picture and a transcoded one, a start at 0:00 and a resume, a
   browser on the LAN, one through the relay, and the Fire TV stick.
4. Propose what the numbers support. Unexamined guesses, not findings: the player seems to hold
   no buffered amount of its own before starting and to play once the browser has the first whole
   chunk of picture and sound, so starting earlier would mean playing a chunk as it arrives (the
   node sending it in pieces, hls.js feeding each piece on), only where the session's measured
   throughput is above the stream's rate; if the node's preparation is the larger part, the answer
   is there instead.

**A title Trakt refuses is logged with no reason (found walking D622 on staging, 2026-12-05).** In
the send of a person's earlier plays, two episodes of one season (works 3701 and 3702) were
refused for good; neither holds a provider id of its own. The line `traktTitleRefused` names the
work alone, so the log cannot tell "Trakt knows no such title" from "nothing here to name it by".
To do: the line says which, and why the two episodes had no id is looked at.

**Trakt ignores a pause late in a film (found walking D622 on staging, 2026-12-06).** A pause
scrobble at 30 % was taken; one at 85 %, and the two that follow a film's end (the player's end and
the leaving of the page), were answered 422, each a `traktScrobbleIgnored` line at INFO. After a
finished play nothing is lost, as the play is already written. After a leaving at 85 % Trakt was
last told "start", so it may show the person as watching until its own timer ends: not seen, as the
lead holds no token to read it. Find from Trakt's documentation what it takes late in a title, send
no pause for a play already written, and decide what a late pause should send.

**CI's race detector failed `internal/core/rtcapi` once (the run of 2026-12-05, 11:21Z). Done:**
pion/webrtc is moved from v4.2.23 to v4.2.29, which locks both sides of the race (the owner's go,
2026-12-06; `idiosyncrasies.md`). Walked on staging, 2026-12-06: the Pixel's Chrome through the
discovery connected over WebRTC (`directIpv4`, 159 ms), had a request answered and moved to the
core's own name. Watch Together's voice is not walked: the relay's modules (pion/turn/v4 and its
stun and transport) did not move, only the dtls they share.

**A page under the loader, open across an update, never learns of it over the core's own name
(the owner's Chrome, production, 2026-12-06 05:30Z).** The account screen's code was the older
client's, gone from the core, and the page said it could not load; a reload mended it. The page
reloads itself when the core's answers name another client (`X-Orpheum-Client`, app-update.ts), and
the loader's page runs the core's client (D308), but the core does not expose that header to the
client's origin (`cross_origin.go`, from when a discovery's page ran the discovery's own client),
so over the core's name the page never reads it; over WebRTC it does. The worker's kept list of
the client's files is renewed only as a page loads, so it still named the file. Proposed, awaiting
the owner as `TestCrossOrigin…` pins the header as unexposed: expose it, so such a page reloads at
the first safe moment as elsewhere. **Done** (the owner, 2026-12-06: *"1: yes"*): the header is
exposed.

**A relay test fails where its port is taken again (the gate, 2026-12-06, once).**
`TestService_LeavesAFailingRelayOutAndTakesItBackAtThePass` closes its relay and starts another
on the same address; the address lies in the range the relays of tests running beside it take
their relay ports from (40000 to 49999), and the start failed with "address already in use". It
passed three times alone. Not fixed: the test wants an address nothing else can take.

**Found measuring a Fire TV's starts after D627 (the lead, 2026-12-06). None fixed; each awaits
the owner.**

- **A start's player loads the chunk before the one its start is in, on some chunks. Cause found
  and fixed (2026-12-06): hls.js is told to start 20 ms inside the chunk.** hls.js gives each chunk its start by adding the playlist's lengths up
  as floating-point numbers, and at a start it allows no tolerance in choosing the chunk
  (`lookupTolerance` is 0 until the first chunk is asked for). Where the sum for the resume's chunk
  lands a hair above the resume point (film 453's chunk 206: 910.6590000000002 against 910.659),
  the point lies in the chunk before, hls.js loads that one, and the stick's decoder works through
  all of it before the video's seek ends (3.3 to 4.5 s, where a right choice seeks in 0.65 to
  0.95 s). Where the sum lands at or below it (film 12186's chunk 238), the right chunk is loaded.
  It is the chunk that decides, not the film: 276 of film 453's 1255 chunk starts sum above
  (22%), 2 of film 12186's 682. The chunk asked ahead (D627) is the right one, so its load is
  wasted in the bad case. Proposed: hand hls.js a start a hair past the chunk's start (half a
  frame), or the larger of the resume point and the playlist's own float sum.
- **Film 219 starts its player twice. Cause found (2026-12-06), not fixed.** The stick refuses the
  film's own picture as it is appended ("video SourceBuffer error"); hls.js recovers by stepping
  down to the 480p encode and attaching the video again (the second start, and waits while that
  encode's chunks are made). Some 42 s in it steps back up to the refused picture and is refused
  again, interrupting the film. Nothing remembers that this device refused that picture.
  failing-files.md has the file.
- **What a clean start's 2.1 to 2.9 s is made of** (the stick, a resume, the right chunk chosen):
  press to the start's request 0.15 s; the answer to the video element 0.35 to 0.45 s; the first
  chunk appended to the seek's start under 0.1 s; the seek 0.65 to 0.95 s; the seek's end to
  playing 0.3 to 0.5 s. A profile has the page's main thread busy without a break from the answer
  until over a second after playing starts: during the seek, 139 ms handing hls.js the playlists the
  answer carried (parsing each quality's, 55 ms of it), hls.js's own loading and appending of the
  next chunks, and drawing; after playing, translations 155 ms of 1.2 s and the player's menus
  drawn again (`SoundMenu`, `TracksNote`, `OverlayOver`). Whether the seek waits on the decoder
  alone or also on the busy thread is not separated.
  **Measured again before building the thinning the owner approved (2026-12-06): dropped (the
  owner, 2026-12-06, on this measurement).** Of the seek's 984 sampled ms in that profile, hls.js's own start chain (the
  playlists handed over, its first loads and appends) is 321 ms and the browser's native work 354 ms;
  the page's drawing of the player's controls and menus is about 60 ms, translations 25 ms. Both
  playlists parsed there are the ones the start plays, so none can wait. Putting the drawing off
  until playing would save under 0.1 s of a 2 to 3 s start.
- **Film 219's refused picture is dropped for the playback (2026-12-06).** The stick refuses at the
  picture's init, which the first fix did not count; with the init counted the player notes
  "ceiling 3 to 2: refused by the browser" once and plays on at 480p (126 s walked). Each later
  start of the film still tries its own picture first and is refused once: whether the core should
  remember the refusal for the device (D266 §4's report) is the owner's to decide.
- **D628's solo start walked on the stick (2026-12-06)**: film 453 left 0.3 s before chunk 223's
  start began on chunk 223.
- **Under a discovery's loader every chunk hls.js loads waits for the page's code twice**: the
  worker asks the page for it, and the page sends it by its own path (D308). A load asked for while
  the page draws leaves only as the drawing ends. D627 §4 took the start's first chunks past the
  worker; the player's own loader could send every load that way.
- **The built `watching` chunk imports hls.js's whole chunk** (717 KB) for the start gate's and the
  step-down's helpers, and a title's page imports `watching`, so a title's page loads hls.js.
- **Home froze 1.7 to 2.8 s on the stick as the player was left** (the page's own freeze line,
  `screen=home`, 560 to 900 ms of it drawing).
- **Smaller costs in a start's drawing, from a profile**: moving focus to the picture 67 ms
  (`focusThePicture`), the history's two writes at the press 41 ms, translations about 75 ms.

**D629 walked on the stick (staging, 2026-12-06).** Film 219 started twice on the Fire TV stick
after the build: the first start asked its own picture, was refused and told the core; the second
asked its own picture not at all and played the 720p quality from its first chunk.

**D628 §4 walked (staging, 2026-12-06).** Two headless Chromium pages on film 453: a viewer joining
a playing group asked a point 2 s ahead of it and was within 0.1 s of the host from the first
sample; a viewer joining a paused group stopped at the group's own place. On the Fire TV stick,
four joins of a playing group:

- The stick asked a point 2.0 to 2.1 s ahead each time, and the core answered the chunk starting
  there. In one join it was ready first and waited; in three the group had passed by the time it
  could play, so it began 1.4 to 2.3 s behind and closed that at the 1.1 rate in 15 to 25 s, with
  no seek. The 2 s lead of a first join is about what the stick needs and no more.
- A host's pause after the join held the stick at the group's place (a seek of 1.7 s to it).
- **Once, not repeated in three further joins:** 150 ms after the stick began playing, a `pause`
  the follower had not made was sent as the stick's person's, and the whole group paused. The
  `play` before it was not the follower's either, and the stick's screen saver started soon after;
  the join was made by a scripted click, not a key. Filed here as a sighting; what made the two
  events is not known.
- Not walked on the stick: a join of a paused group.

**Proposed by the owner, not designed (2026-12-06): a registry of device types and how they cope.**
*"We could also make a registry of device types and how they tend to cope, so that we can start
from better defaults. We could ask admins to allow sending this kind of anonymized data (default
off) to help us build a db."* It touches D13 (zero telemetry by default, opt-in only when added;
a promise in the README), which allows it as an opt-in. To be written up as a decision before
anything is built: what a row holds (a device type, a browser, the measures: D631's start time, a
refused picture, D629), who sends it and where, what the admin is shown before agreeing, and how
a server with the switch off still gets the defaults (shipped with a release).

The owner, the same day, of how it would work: *"have the core record whenever it encounters a new
device, and how it fared. Then if it's not in the registry, ask the admin if it can send an update
(how is not determined yet)"*. So: the core keeps the record by itself, sending nothing; the
registry ships with a release; and the question is put to the admin only when the core holds a
device type the registry lacks, about that one update. How the update travels is open.

And of when the admin is asked: *"There would be motivation to say yes, because one of their users
are having issues. We could do the same if the core records a device type behaving very
differently from what the device registry says"*. So two occasions: a device type the registry
lacks, and a known one faring far from its row. The question is best put where the trouble shows
(a user of theirs is having it), and says so.

**D630 and D631 built and walked on staging (2026-12-06), on the stick (Silk) and the Pixel
(Chrome), a headless Chrome hosting film 453.**

- **D631, the stick, three joins of a playing group.** The first, with nothing kept, asked 2 s
  ahead, was 3.9 s behind as it could play and caught up by a seek; it kept its start as 7.2 s (the
  new build's first load). The second asked that and 0.5 s ahead, was able to play about 6 s before
  its group arrived, waited paused, and played within 0.2 s of the host from the first sample. The
  third, the device's measure still the larger of 7.2 and 3.1 s, began 0.4 s behind and closed it
  by rate. Kept after: 3.1 and 3.4 s, so the next asks about 3.9 s ahead.
- **D630, the stick.** A pause no control made (the video's own `pause()`, called from outside the
  page's commands) was undone: the stick played on, the host played on, and the core logged
  `devicesMove move=pause` with the page's state. The remote's play/pause key paused the host and
  the stick together, and played them again.
- **D630, the Pixel.** Its screen locked while the group played: the Pixel's video paused, its page
  hidden, and the host played on (`devicesMove move=pause`, `hidden=true`). Unlocked, it was back
  with the group, 0.3 s off, within 6 s. The media play/pause key paused and played the group.
- Not walked: a Chromecast's own remote, AirPlay, an iPhone's full-screen player, picture in
  picture (their rule is the old one, by tests alone), and a join of a paused group on the stick.

**Home's freeze as the player is left, profiled on the stick (staging, 2026-12-06 night).** Back from a
playing film, twice, by the remote, with the sampling profiler and the built sources' maps. The page
was busy for about 2.8 s around the route's change, and none of it is the player's leaving:

| What | Time |
| --- | --- |
| The player's own teardown (hls.js's destroy, the playback's stop) | under 0.1 s |
| React rendering Home again from nothing (57 cards, 1,028 elements) | about 1.1 s |
| The browser's first layout of it, forced by the focus memory's first look (it would come at the frame anyway) | about 0.6 s |
| Style and paint after it, and a second render as the lists' answers come | about 0.5 s |

Inside the render: i18next's `t` 0.24 s (each card asks for several texts), a card's poster and
details 0.18 s and 0.14 s, a date formatter built at each call 0.04 s (`dateTimeText`, `dateText`;
`timeText` keeps its own already). No single call is the freeze: Home is built again whole each
time, at about 20 ms a card on this device.

**Proposed, for the owner (not built):** the screen under the player stays mounted and hidden while
the film plays (React's `Activity`, which the app's React has), so leaving the player shows it
again with no render: its effects stop while hidden and its state, scroll and focus stay. What it
changes beyond speed: Home's rows are then as old as the film is long until they refresh, so
Continue watching must take the watched film's new place as the page shows again; and the page's
memory holds both trees. Smaller and separate: keep the two date formatters as `timeText` does.

### The night of 2026-12-06: walks, and what the builds found (the lead; none of the findings started)

**Walked on staging.** A join to a paused session on the Fire TV stick (D630): the host paused at
608.8 s by its Pause button, the stick joined, stood paused at 609.3 s and never played. A walk's
script must press Pause: a script's `video.pause()` is not a person's pause under D630, and the
first run, which called it, left the host playing. Watch Together's voice under pion v4.2.29, two
headless browsers: both peers connected and about 33 audio packets a second went each way for 60 s,
with no page error.

**Next batch, found by "every way into a film says where it starts" (audit item 6):**

- `firstAskOf` (`play.tsx`) logs every given place with the cause `castOver`: Start over's 0, Up
  next's 0, a folder's place and an address's `at`. The cause names one of five.
- A library's folders pass the list's own `resumePositionMs` as a given place, where every other
  list lets the server resume.
- An address's `paused=1` without `at` is ignored.
- A castee's move to a new episode opens it with `resumes`; Up next opens one `fromTheStart`.
- A navigation Watch Together or a cast makes says `resumes`, and the session's own place then
  governs: the word is nominal there.

**Next batch, found by "rules twinned between Go and TypeScript read one set of vectors" (item 9):**

- A link's note is cut by UTF-16 units in the player and by characters on the server, so the two
  differ past the Basic Multilingual Plane.
- Not twinned yet: `highestSteadiness` (Go drops a negative, TypeScript clamps and rounds), the
  skip-unmade rule against `notGivenUpFrom`, and the schema's length bounds.
- Seven aliases D425 §3 kept from v0.3.0 have no caller left; removing them removes their own
  tests, which is the owner's word to give (the change is kept outside the repository).

**Found by "the hub's mutex is let go in one place" (item 8), and fixed in it:** a session's parts
were keyed by person, so a host who joined their own session by a link held two parts under one key,
map order chose between them, and a part's change was sometimes told that nobody made.

**Next batch, focus (item 11):** every focus now goes through `focus-navigation.ts`, as it went
before. Which of the 34 moved calls should show a ring on a television (a control) and which never
(a dialog's own box, a heading) is a question for a device and the owner, one call at a time.

**Walked, every hls.js load by the page's own path (D627 §4, extended):** on the Fire TV stick under
the discovery's loader, four starts from Home reached a playable picture in 2.0, 1.5, 1.0 and 1.1 s;
a film played 55 s in 55 s, and a seek 15 minutes ahead had 40 s loaded there within 8 s, with no
error in the page or the core's log. Headless, a Watch Together host played through the same build.

**Seen once, not diagnosed:** the stick, opened at staging's client address after the redeploy, was
sent to the sign-in list with its household called gone (the discovery's lookup answered not found
to a core that was connected, or the page held nothing to ask with). Signing in again by the
household's name worked at once and the address has opened since. Next batch: what the stick held,
and whether a page with a household kept but no sign-in should be told "gone" at all.

**Next batch, from the cast on production (2026-12-07):**

- **A seek on a hidden page stays stuck.** The Pixel's own player, its page hidden as the screen
  dozed, its requests over WebRTC: 7 of 10 far seeks stood at `seeking`, readyState 1, paused, with
  the place already loaded, the page logging `AbortError: The play() request was interrupted by a
  call to pause()`; brought to the front, it played with no new seek. Not the television's case.
- **The cast icon stayed lit after the television went off while the phone was locked**, until the
  page loaded again. With the phone unlocked through the same end, the remote said it could not
  reach the server and became the phone's own player, as it should. To find: what a page returning
  from a locked phone keeps of the cast its live connection last said it sends.
- **A cast ended as its phone's page returned.** The evening before, the core logged the cast
  stopped by the phone two seconds after its page came back, the owner having pressed nothing; the
  phone then played the file itself. Locking and unlocking for 5 to 12 minutes on staging did not
  end a cast.
- **That television's browser counts no frames** (`framesNotCounted`, absent): its dropped frames
  need another measure, such as how often its picture stands still.
- **A chunk asked for on a WebRTC connection just opened answered 404** on the phone at a cast's
  start (`fragLoadError`, the connection up 0 s); the page recovered.

- **A flaky test:** `TestPortBinds_RefusesAPortHeldAndHoldsNoneItTried` (`cmd/orpheum`) failed once
  in `make check` (2026-12-07) with "address already in use" on the port it had just found free,
  and passed on the next run: it picks a free port, lets it go and binds it again, and another
  test's listener can take it between. **Done, 2026-12-07:** the cause was the UDP port of that
  number, which nothing checked and any socket could hold all along; the test now holds both
  ("test(orpheum): portBinds' test holds its port's UDP twin too, not only the TCP port";
  `design/research/flaky-tests-2026-12-07.md` §2).
- **Why the cast icon stayed lit (found with D634, not fixed):** a page marked left at `pagehide`
  reconnects its live connection only on a `pageshow` that says it was kept
  (`web/packages/sdk/src/live-connection.ts`, `#leftPage`, `#returned`); `#shownAgain` does nothing
  while it is marked left. A locked phone that returns with any other `pageshow`, or none, keeps
  its connection closed, the tray shows the last `sending`, and D634 never acts there. Proposed: a
  page marked left reconnects when it becomes visible, by `visibilitychange` or any `pageshow`.

### Left by the kept page and the reconnect on showing (2026-12-07)

- **A page a phone hands back may have no WebRTC transport.** `kept-path.ts` (`transportsUsed`)
  closes every WebRTC transport for good on a `pagehide` that is not persisted, taking it for an
  unload. If a locked phone sends that and keeps the page, the live connection now reconnects
  ("fix(sdk): a page put away reconnects its live connection however it is shown again") over a
  path that is closed. Unverified on a phone; to check with VQ477 whether the phone reaches the
  server over WebRTC then. Making the close reversible is a design question for the owner.
- **The tray's cast icon while the live connection is down** shows the last word it had, full
  blue. Proposed to the owner: dimmed, or the connecting look, while `isSendingToldNow` is false.
- **After a reconnect, `isSendingToldNow` is true for a moment about the old cast**: `devices`
  sets `isConnected` before the fresh `sending` arrives. It can only keep a Cast session a moment
  longer.
- **`isDrawn(selector)` in `test-walk.tsx` asks only whether an element exists**, so a hidden kept
  page's element satisfies it (D637). `drawnAll` beside it asks `checkVisibility`; moving
  `isDrawn` onto it touches every walk, and the file is at 800 lines.
- **A Play page whose code fails to load shows its error note over the kept page too**; Back
  draws the page again.
- **The kept page still takes about 1.4 s to show on the stick** (the lead's walk on staging,
  2026-12-07, Fire TV stick .150, one film from Continue watching, Back after 20 s): the same
  card's element, focus on it, the window where it was, no arrow on a hidden element; one long
  task of 1382 ms on Back, where D637's context measured 1.7–2.8 s. A profile of a second return
  (1 ms samples, 5 s) shows the page's script nearly gone (React and hls.js under 100 ms each)
  and the time in the browser itself: 650 ms inside `scrollTo` (`KeptScroll`'s restore, which
  makes the browser lay the shown page out at once) and about 1450 ms of the browser's own work
  outside script (layout, paint, the pictures' decoding, the player's teardown; the profile does
  not divide it). A tree hidden by `display: none`, as Activity hides it, keeps no layout and no
  painted picture, so showing it lays out and paints all of it. Not yet tried, each a proposal:
  keep the page laid out while hidden (`content-visibility: hidden`, which keeps its rendering
  state, on the kept page's own element); `content-visibility: auto` on rows below the fold so
  only what shows is laid out; restore the scroll after the first paint.
- **Ordered by the owner (2026-12-07, "Go with your recommendations"):** the tray's cast icon
  dimmed while the live connection cannot vouch for it; and the kept page's next tries on the
  stick, the scroll put back after the first paint, then the page kept laid out while hidden.
- **Accepted by the owner (2026-12-07, "those recommendations are accepted"), to build:**
  - *Focus rings* (the report of 2026-12-07, its entry numbers): no ring for #33
    (`system-contents.tsx` `goToHeading`) and #11 (`jobs.tsx`); #23 and #24 (`player-commands.ts`)
    use `focusWithNoRing`; one helper for focusing a place on the page in the scattered variants'
    stead.
  - *A cast taken back to the phone is a mid-play restart* for D633's start window: one new cause.
  - *The WebRTC transports closed on a page put away:* measured first, on the Pixel with VQ477
    (which events Chrome fires on lock and unlock); a reversible close is proposed only if it
    fires the one that closes them.
- **The kept page, cards off the side of a row (the owner, 2026-12-07: "go ahead. If it's better
  then keep it"):** a row's cards beyond its sides are not laid out either; kept only if Back to Home
  on the stick measures better with it than with the two steps before it, and a card scrolling in
  shows no blank frame worth the name.
- **The kept page on the stick after its two steps (the lead, 2026-12-07, staging, three walks of Back
  from a film to Home):** the longest task was 550, 714 and 476 ms (1382 ms before them, 1.7 to
  2.8 s before D637), the longest frame 751, 934 and 667 ms; the same card's node, focus on it and
  the scroll (45) kept each time. Both steps were deployed together, so their shares are not told
  apart. The cards off a row's side come next and are judged against these numbers.
- **Found by the page-state research (2026-12-07,
  [page-state-lifetimes](../research/page-state-lifetimes-2026-12-07.md),
  [hidden-tab-interest](../research/hidden-tab-interest-2026-12-07.md)); proposed to the owner, not
  started:** (1) the learnt picture limit's key (D494) is not in `clientKeys`, so each client start
  deletes it and the limit is learnt again; (2) three tab caches (titles with resume places, series,
  kept lists) are not forgotten at sign-out, so a second account in the same tab sees the first's
  until each read answers; (3) the library folders list passes its resume place as a place picked;
  (4) `paused=1` without `at` opens playing; (5) the walk's `isDrawn` counts a kept page's hidden
  elements as drawn; (6) Play's code failing to load replaces the kept page with the error note;
  (7) Up next counts down in a hidden tab; (8) "D341" is cited for the Diagnostics page in two
  places though it is reserved for a hidden page's interest.
- **The cards off a row's side: built, measured, taken out (the lead, 2026-12-07, by the owner's
  "if it's better then keep it").** With the commit "perf(web): a row of posters lays out only the
  cards near its window" on staging, three walks of Back from a film to Home on the stick had a
  longest task of 665, 532 and 728 ms and a longest frame of 951, 734 and 918 ms: no better than
  the 550, 714 and 476 ms without it. Chromium draws a card marked far until it is about one and a
  half windows off, so on a row at its start only its last few cards were skipped. The commit is
  reverted; what is left of the half second is not the layout of cards off the side.
- **The owner on the hidden page's research (2026-12-07):** D341 accepted and written; Up next waits
  with its countdown paused while the tab is in the background; picture-in-picture or the media
  controls up is interest, muted too; the folders list's resume and `paused=1` without `at` are
  fixed now ("go ahead"); the Diagnostics page's two "D341" citations are taken out.
- **The owner on the rules written twice (2026-12-07,
  [go-ts-twin-rules](../research/go-ts-twin-rules-2026-12-07.md)); to build:** "For text, restrict
  on characters not bytes. If you need an absolute limit somewhere, make it big enough for a
  reasonable amount of encoding bloat." So a bound on text a person or a file wrote counts
  characters on both sides, and a byte cap, where one is needed against abuse, is several times the
  character bound. "Stop skipping at 120s": the server's start stops skipping chunks not made at
  the player's 120 s, from one constant both read.
- **The owner on the open questions of 2026-12-07's research (2026-12-07, "Agreed" to each
  recommendation); to build:**
  - *Page state* ([page-state-lifetimes](../research/page-state-lifetimes-2026-12-07.md)): fix the
    two defects (the learnt picture limit lost on every load; a second account in the same tab
    seeing the first's data); the six lifetimes and the draft standard of its section 4 are
    accepted; the cross-account test is a gate now, the lint on module-level state after the
    breaches it would find are fixed; Home's count of placeholder rows is kept per account.
  - *Rules written twice* ([go-ts-twin-rules](../research/go-ts-twin-rules-2026-12-07.md)): the
    constants kept in step only by a comment each get a test. How the other limits are held in
    step, the owner asked: "Which is the more correct solution? Remember that we don't restrict
    changes simply because they would require gate or testing changes." The lead's answer:
    generating the web's constants from the API description, as they then cannot differ; a test
    only finds that they do.
  - *Network page* ([network-page-sideways-scroll](../research/network-page-sideways-scroll-2026-12-07.md)):
    the line-breaking rule goes on the whole app; key fingerprints are shown in monospace.
  - *Refused folders* ([refused-roots](../research/refused-roots-2026-12-07.md)): a scan a person
    asks for skips a folder the node was not given, and says so; the four folder paths leave the
    warning-level log lines; the path stays in a failed job's error text on the Jobs page;
    staging's libraries 3 and 4 are retired.
  - *Node work* ([node-work-design](../research/node-work-design-2026-12-07.md) §7): a held job's
    priority is read from the job row, no copy; the 24-hour ceiling stays; a slow run of chunks is
    cancelled, not paused; work lost to a node restart counts no attempt, and is given up only
    after several losses in a row, shown on System; one protocol bump for phases 5 and 6; "Run
    again" is the admin's alone; phases 0–3 are built now, beside the playback work. Whether a
    core restart may forget a run cancelled in the last hour is not answered: the lead owes a
    recommendation.
  - *Small:* the settings fold the page opens shows no focus ring; the tray's cast icon keeps its
    1 s before dimming; the focus-rings report stays out of the repository; the `Gate-Changed:`
    on the old-Chromecast build scan and the `Test-Weakened:` on the row-cards removal are
    accepted.
- **The owner's second round of answers (2026-12-07, "Agreed" to each recommendation); to
  build:** a resume's window allows nothing ahead of the place (amends D628 §3's half second);
  Up next counts down and autoplays while picture-in-picture is open, and waits only when nothing
  of the player shows (amends D341 §3); a cast received paused with no position opens paused; the
  track and subtitle bounds are lowered until a playback at every bound fits the data channel's
  64 KiB; the six web cuts that count UTF-16 units use the sdk's character helper; the player's
  code and the kept Home get an error boundary each; the walk helper's "is it drawn" counts a
  hidden element as not drawn; the core's 2 s close of a turned-away WebRTC connection runs on
  the injectable clock; D345 is folded into the node-work design. The rail and Watch Together
  design cycle waits until the architectural cycle is finished and released. v0.8.34 is released
  and deployed (the owner).
- **The owner's third round of answers (2026-12-07):**
  - A cancelled run's mark goes on the job's row in the node work's phase 2, and the hour's memory
    in the core goes (node-work-design §7 question 5: "Agreed").
  - `make check-mac` (proposals-2026-12-02 B) is held until the owner has decided how the homelab
    is set up for it and the Apple developer programme enrolment is sorted.
  - The discovery's and relay's logs in a problem report (proposals-2026-12-02 E3 d): agreed, to
    build before a beta tester runs their own discovery or relay.
  - Of the inventory's unclassified items: the lead confirms and closes the `userId=0` lines, the
    missing abandoned or completed report and the `castOver` cause; measures two plays far apart
    at Trakt, and GPU decode on staging's node before bringing start quality by node speed back;
    re-reads the episode orderings' and m5's open questions and brings those still open. Uptime
    checks wait until there are testers.
  - **The sound offset's clip becomes a calibration page, in its own design cycle.** The owner:
    the set of clips grew into one common clip, which "was never examined for UX overall, and I
    want to make sure the video and supporting tool were as easy to use as possible (i.e. make
    this a calibration page)": one clip and one tool by which a person finds and compensates a
    lasting sound offset, as a television's browser can have. Not started; it follows the
    architectural cycle, as the rail's does.

- **The owner's fourth round of answers (2026-12-07).** Both of the lead's recommendations agreed:
  (1) a playback names 64 sound tracks and 64 subtitles again, their titles and labels cut to 40
  characters, **done** (D371's note of the day); (2) a core knows its discovery is the household's
  own by a marker the discovery states of itself, recorded as a decision, replacing what
  `Status.IsOwnDiscovery` infers; a discovery that states none, the hosted one, is never asked for
  its log. **Built** (D638), and walked on staging: a report there reads
  "own relay: absent" and "own discovery: absent", staging being on the hosted discovery.
- **Node work, phase 3 (one lease) is built (2026-12-07).** An attempt given to a node holds one
  lease of three status intervals (30 s by default), in memory, renewed by each status listing it;
  one sweep settles a lapsed one. The owner (2026-12-07) took the lead's recommendations on the two things the design left: the lease stays three status intervals, not the 2 min its §3.2 proposed, and is never under 30 s, the smallest silence setting (3 s) otherwise giving a lease shorter than the node's 10 s kill grace. **Built** (`leaseFor`, `TestLeaseFor_IsNeverUnderItsFloor`).
- **Node work, phase 4 (one preemption) is built (2026-12-07).** Only `nodes` preempts node work
  for room: chunks asks `Exchanges.CancelForRoom` to cancel a slow run, and the per-node marks of
  room given moved there (`TestArch_OnlyNodesPreemptsNodeWork`). Two preemptions judged at once on
  one node now do one thing. No wire change. Left as they are, the lead's call: a hold placed just
  after a cut may still pause unplayed work inside the cut's settling window, and a paused run can
  still be chosen to cut. Phases 5 and 6 (their wire and server side, one protocol bump) are being
  built; phase 6's page work waits for a design cycle with the owner.
- **Node work, phases 5 and 6 are built on the wire and the server (2026-12-07), node protocol
  90.** The core and the node read one table of limits (`nodeproto.Limits`); a frame still holds a
  reader of its video's disk; a node says how far any work is (`Progress.Fraction`), measured by
  bytes for a whole-file hash, sheets for trickplay, images for artwork, videos for repeats and
  files for examining, and the core keeps it as the job's progress, which the jobs API already
  gives. **Open**, the lead's to propose: a scan id on listing and examining results (it needs a
  definition, and the next bump); a fraction for subtitle extraction; chunks and read-through on
  the one fraction path (phase 7). **Open**, a design cycle with the owner: the jobs page showing
  the fraction for every kind, and "Run again" for a failed job of any kind.
- **Node work, phase 7, and the decision (2026-12-07, the owner's go): D639.** A read-through and
  a run of chunks say their fraction as every other kind does (inside protocol 90, not yet
  released: `readThroughMs` left the wire); two more timers are pinned at their values. Found by
  it and fixed by the lead: the queue kept progress only for a running row, and a job given to a
  node is assigned, so no node job's fraction ever reached the jobs page; it is kept now, and the
  page's bar shows for every kind that measures itself. **Built since (2026-12-07):** the owner's answer that work lost to a node costs no attempt,
  with five losses in a row giving the job up and the count shown on System's work line per
  machine (D640; five, the doubled delay and the count kept in memory are the lead's details);
  the three timers left (`GivenBackDelay`, `ConversionMaxSilence`, now the subtitles package's
  own, and the moment before `UnheldRunningGrace`) are pinned; the clear-away sweep is done.
  Walked on staging: a ladder playback's chunk jobs show a rising fraction in the jobs API.
  **Closed, moot:** the design's Q5 (may a core restart forget a run cancelled in the last hour):
  no such memory is left; what a restart forgets is when a node last gave room, a settling
  window of seconds. **Open**, the lead's: a scan id; a fraction for subtitle extraction; D345
  (sweeps as job kinds) is not covered by D639 and stays reserved. **Open**, a design cycle with
  the owner: "Run again".
- **Node work's leftovers, built (2026-12-07):** a listing and an examining name their scan (its
  id and when it started) and an examining its batch, inside protocol 90 (not released; its shape
  recorded again), and each is recorded by them whatever attempt it answers; a run of chunks' end
  records the chunks it made the same way, its speed and failure counting by its attempt alone, so
  every kind of node work now has a recorder (D3). A listing measures itself by its start
  directory's entries and the system videos by the videos made. A subtitle extraction from a video
  measures itself by FFmpeg's position through the video's length, which the core now sends from
  its probe (`ExtractSubtitle.durationMs`, inside protocol 90, its shape recorded again; 0 when
  unknown, and then it says no fraction), each track read on its own its share; a sidecar's or a
  fetched subtitle's conversion, seconds of work, says none. **Still open:** the lint findings the
  brief named come only from golangci-lint 2.15 (`/usr/local/bin`), not the gate's pinned 2.13.2,
  which finds none.
- **Seen on the D640 walk (2026-12-07, staging; the lead's to look at):** the node restarted with
  two chunk runs a player waited for: each went back to the queue with no attempt spent and was
  done on its next attempt, as decided. Two things beside it, neither new with D640: the runs
  waited the first retry delay, about half a minute, though a player waited for their chunks and
  the node was back in seconds; and a job back in the queue still shows the fraction of the
  attempt it lost. **Both fixed and walked the same day:** the first loss of a run is tried again at
  once (the runs were back at work about six seconds after the node's restart), and a job back in
  the queue shows no progress.
- **The node stopped mid-run (2026-12-07, staging; phase 3's walk):** two chunk runs stayed
  running about half a minute, went back to the queue with no attempt spent and no fraction, and
  were at work again five seconds after the node started. Seen beside it: two false
  `brokenInvariant` lines, "a node does not hold work given to it", 2.4 s before the core said the
  node went silent: a lease that lapsed was judged as the node's word. **Fixed, the lead's change
  to how B3's one lease is judged:** work is lost only on its node's word, a status that does not
  list it; a lapsed lease alone gives it up only when the node is away, or after two leases. **Walked
  the same day**, once staging's media was back on nas.lan: the node stopped with two
  read-throughs and a repeats run at work; they stayed running half a minute, went back to the
  queue as the core said the node went silent, with no `brokenInvariant` line, and node work ran
  again within fifteen seconds of its start.
- **check-pr over the batch since v0.8.34 (2026-12-07), passed at the tests commit:** revert-red found ten files no test
  protected. Six have a test now (the queue's hooks to the exchanges joined in one function, the
  own services a report asks, the app-wide word break in a browser, texts cut by characters in
  two places, the episode reached forgotten with the session); four changed no behaviour and are
  claimed so. Walked for it on staging: a problem report names the own relay ("no own relay is
  paired") and the own discovery ("a hosted service, never asked").

**The file browser's wheel, and a series gone from Next Up (the owner, 2026-12-07).** The wheel is
fixed and on staging ("fix(web): the wheel scrolls the file browser's rows, not only its scroll
bar"). The series (sequence 2071 on production, user 1, its fourth season's episode 14 just
finished) is diagnosed, read-only, and **built** (D641, the owner's yes, 2026-12-07; no tolerance
before the credits for now, his word too; production has it at the next release): two of its
episodes, watched nine days before under the percentage rule, hold positions at 95 % of their
files, past `finishedAfterPercent` and short of their credits' start. Since D615 a position short
of known credits is partway, so `MembersOf` says the person is partway through those two, and
`nextUpOnHome` offers no series its person is partway through; Continue Watching counts them as
rewatches from nine days ago. A third episode holds a position 2.6 % in, under
`inProgressAfterPercent`, which is not partway. Proposed: a position in a title already watched
is partway only short of both finishes, the credits' start and the percentage, so a rule that
moves the finish later never turns a watched title into one stopped in the middle; one rule read
by Next Up, Continue Watching and resume alike.

### Next batch: a Chromecast's reports never carry a link speed (the phase 2 walk, 2026-12-07)

**Seen** on staging, device 1232, film 9's file 214, a cast of four minutes: about 25 reports, the
steadiness kept, no speed and no spread. **Cause, read from its notes:** every chunk stepped down
to level 0 for the picture's room (D464), its chunks of about 170 kB are each under the 128 KiB a
sample needs once the first piece is taken off, and the run that joins small chunks (D414 §3)
takes only chunks asked for within 50 ms of the last one's end; a full buffer asks seconds apart,
so no run ever fills. The notes hold 76 step-downs, no sample and no excused chunk. **Proposed,
the owner's to decide (it amends D414 §3):** a run adds each chunk's bytes after its first piece
and that chunk's own arriving time, whatever the rest between them, so the rest counts neither
way; the 128 KiB floor and the two samples before a report stay. **Open.**

### Next batch: from the phase 3b walk on the Pixel (2026-12-08)

- **Phase 3b's walk on the Pixel (2026-12-08, staging), what it found.** A guest by link passed: the
  ask by the membership with its start, sound range and boost; reports from 1 for each playback, the
  first with the start position; the interest said; a new sound range asked at the group's place;
  the host's seek, pause and resume followed; stalls under a capped link reported and the lower
  quality taken. Not shown: no stall report after a failed player (the capped player always
  recovered), and B5 (a node's restart loses no playback in the core). Found, each **open**:
  1. **After the node restarts, a film stands still for good**, host's and guest's alike.
     Diagnosed (2026-12-08), and older than the playback session (its lines are from 2026-09 to
     2026-11): a chunk read in the gap is answered 503 `nodeSilent` at once; the player stops
     loading for good and the page asks once whether the film can be read; the core says yes, as a
     node counts as connected for 30 s after it was last heard, so the page never reopens the
     film, and a failed page reports no stall. **Being built:** the core holds a chunk read met by
     a silent node while the node still counts as connected. **Open:** the page's own part (a
     fatal 503 with the film readable reopens it, a bounded number of times), with phase 3c.
     **The core's half is built and walked** ("fix(api): a read of a node's bytes is held while its
     node is silent but its film can still be read"): on staging (2026-12-07 21:23Z) a browser
     played file 214 through a restart of the node's container, its position advancing second for
     second, no failure shown; the core logged `nodeReadHeld` three times ended `askAgain` at the
     restart and twice `answered` after 4.0 s, at the node's hello. The page's half, asking again
     after a load that failed for good while the film can be read, is built too ("fix(play): a load
     that failed for good while its film can be read is asked again, three times at most"). Walked
     with it (staging, 2026-12-07 21:45Z): the node stopped for 62 s mid-film; the browser played
     what it held, stood still as that ran out, and played on 6 s after the node started, with no
     failure shown. **Done**, but for a walk on a television.
  2. Back to the full range, the guest's picture was black with the bar at 0:00 for about half a
     second (the film is kept shown while asking; the player's own swap blanks it).
  3. `playbackStarted` says `delivery=ladder` where the answer and `decidedDelivery` say direct.
  4. A host's seek makes the guest say its interest twice or three times in one millisecond, paused
     and not.
  5. A paused guest sends no interval report (24 s between two).
  6. The guest's own requests log `sessionRefused outcome=unknownSession` beside their
     `playStateChanged userId=0`.
  7. The walk left one signed-in session of `lead-admin` on staging (its browser closed before it
     signed out).

### Next batch: from the phase 3a walk on the Chromecast (2026-12-08)

Walked on staging, file 214: the cast's start, reports, seek, pause, its interest (a pause
stopped the chunk runs past what it keeps) and a range chosen on the remote (a new playback in
the same cast, about 3 s) all held.

- **A core restart ends a guest receiver's cast, and the phone taking it back is refused once
  and never asks again.** The core removes every guest receiver as it starts (D465), so the
  receiver is signed out, not asked again for its playback: the lost-playback re-ask (§4 B5)
  cannot be shown on a receiver that joins as a guest. The phone then took the film back two
  tenths of a second after the core was ready, seven seconds before the node had reconnected,
  was refused `mediaUnreachable` (`nodeAway`), and stayed on its failure page. **Open:** a play
  refused for a node away just after a start should wait for the node, not fail.
- **The Play page's content policy, report-only, notes the Cast sender's script** at each load
  (`pageNoted`, debug). **Open:** name the script's source in the policy, or the note is noise.
- **B5 on a signed-in receiver: not walked.** It needs a playback lost with the sign-in kept.

### Next batch: the scanner while a series is copied in (the owner, on production, 2026-12-08)

The owner, after v0.8.35: "We'll need to fix the scanner after this release. It auto-scanned the
first 4 eps, then got up to ep 8 I think but had them marked 'not on disk', and then didn't scan
anymore when I copied the rest in. This might have been due to permissions as they were copied in."

Production's log (v0.8.34, root 5, the scans of 2026-12-07 20:38Z to 2026-12-08 07:24Z), not yet
diagnosed:

- Scan 84 (20:38Z) found 3 new files and ended `complete` with `errorCount=1`; scan 85 (20:43Z)
  found 4 more and removed 1; scan 86 (20:46Z) found nothing.
- Scan 87 (20:51Z) listed 14 files fewer than scan 85 (11630 against 11644), examined nothing and
  removed 14, with two `placeMovedToCopy` (files 3133 and 3134): the files just found were taken as
  gone, which is probably the "not on disk".
- No scan ran from 20:51Z to 05:54Z, nine hours, though files arrived; scans 88 (6 new), 89 (19 new,
  1 changed) and 90 (17 new) then found them. Whether those three were asked for by hand, and why
  none started by itself in between, is the question; the node's log named no permission error in
  those hours.

To look at: what scan 84's one error was; why scan 87 listed fewer files (files still being
written, a folder renamed or its permissions changed mid-copy, so the listing could not enter it);
whether a folder the listing cannot read is told apart from one that is gone (a removal there must
not mark its files "not on disk"); and what starts a scan when files arrive, and why it did not.
The earlier offer of a size-and-time-stable check before a scan first reads a file belongs here.

The owner, the same day: "Files being progressively copied in will be the most common way new items
are added, so we'll need to deal with them intelligently. I fixed the earlier problem by ordering a
manual scan, but I'd like these things to be fixed automatically if we can."

Found since, on production's node (started 2026-12-07 09:02Z), still not a diagnosis:

- **Root 5 is not watched at all.** The node logged `folderWatchStarted` for roots 2, 3 and 4 at
  its start and nothing for root 5, neither a start nor `folderNotWatched`: `setState`
  (internal/node/watch/watcher.go) says nothing when a folder was not watched before for the same
  cause. So every scan of root 5 was a periodic one or the owner's, which fits the nine hours with
  none; why it is not watched (the causes are a network file system, the watch limit, unavailable,
  unreadable) is the first thing to read, and a root not watched should say so on the System page.
  *Built (2026-12-09), the saying half:* the one refusal the node never said was a first one whose
  cause equalled the placeholder's, `unavailable` (no inotify instance, or no inotify at all), since
  `setState` compared against Watch's "has not started"; every wanted folder now says its first
  state from the kernel layer and each change of cause once
  (`TestWatcher_SaysEachFoldersFirstRefusalAndEachChangeOfItsCauseOnce`). That path does not fit
  production, where roots 2 to 4 started on the same instance, and every other refusal path
  (unconfigured, unopenable, a failed walk) already warned: so the node was most likely never given
  root 5 (`HelloReply.WatchFolders` names only folders of libraries set to watch, and only the
  outermost, so one inside another watched folder is watched through it and has no line of its
  own), or its start never finished. Still unknown until production's log is read after a release
  carrying this. The state reaches the core in the node's status (`RootWatch`), and the Libraries
  page already shows it for a watched library's root (`RootWatch` in library-manage.tsx); a root
  its node never named shows nothing there, which is the owner's to rule on.
- **A new folder that cannot be watched ends the whole root's watch.** In `inotify_linux.go` a
  folder created or moved in is added with `addTree`, and any error but "gone" calls
  `unwatchFolder` for the root: one folder copied in before its permissions are right, and the
  library stops hearing changes. The watcher does ask for attribute changes (`IN_ATTRIB`), so a
  later `chmod` is heard by the parent's watch, but nothing then adds the folder that was refused.
  *Built (2026-12-09):* a folder below a library folder that fails for a cause of its own (EACCES,
  EPERM, ENOENT, ENOTDIR) is left unwatched alone, at the start or made since, said once at WARN
  (`folderLeftUnwatched`), and watched again on any event naming it, as the chmod; that event's
  notice of the folder holding it scans what arrived meanwhile. The watch limit and the library
  folder itself gone or unreadable still end its watch. Left: a folder whose files are readable
  only later (a folder open, its files not) is the scanner's, not the watcher's, and is the
  earlier bullet's question.

**Scans when the disks spin anyway (the owner, 2026-12-08, "yes" to filing it here).** The owner:
"I'm wondering if we can do opportunistic quick scans when the disks are spinning anyway." The node
knows a disk's kind (spinning, SSD, network), not whether it sleeps. Proposed, to design with the
copying-in work: a folder is scanned when its disks have just been busy, known without waking
them from the kernel's per-disk read and write counters and from the node's own reads (a film
served, a job run); silence is never taken as leave to wake a disk. Asking the drive its power
mode (ATA check power mode) needs raw device access the node's container does not have, and some
USB bridges and SAS drives answer it wrongly: not proposed. To settle: mapping a library folder to
the disks under it, where on a pool (ZFS, mergerfs) every disk a scan would touch must be awake;
and that a listing not in the kernel's cache reads the disk, so the check comes first.

The owner, the same day: "We could make opportunistic search a setting so that people can turn it
off if it becomes problematic." So it is a setting, to design with the rest: on or off, and
whether for the server or for each library folder.

**Diagnosed and built 2026-12-10 (the listing's side, without production's log).** What the core did
with what a listing could not read:

- A folder the node could not enter (a subtree error) and a library folder it could not open (a root
  error) were already kept: nothing under them was removed (D40).
- A folder copied in with read but not search permission lists its names, and every entry's stat
  fails; the node collapses those failures into one entry error naming the first file with a count
  (D40's collapse). The core kept only that first path, refiled it errored with its filings dropped
  ("not on disk"), and removed every sibling. Fixed: an entry error counting more than one keeps its
  whole folder, and a file the core knows that a listing could not stat keeps its row and filings.
- A file in a place the listing could not read could still be taken as moved out of it, by its inode
  (D304 §5) or by its payload (D179), and its place removed, a `placeMovedToCopy` among them. Fixed:
  no file moves out of a place the scan could not read.
- The scan's end logs `scanKeptWhatItCouldNotRead` at WARN by root id with the count kept; the places
  at DEBUG only. No change to the wire.

Not built, proposed: a folder moved during the listing from a place not yet read into one already
read is missed without an error, and its files removed (a directory's change time taken before and
after its read would hold removals there); a scan that could not read somewhere still ends
`complete` (a "partial" outcome would tell it apart); a file still being written that reads well is
stored at its partial size and read again only by the next scan that sees its size or time changed,
and root 5 has none unwatched (the size-and-time-stable check before a first read is the mend).
Whether scan 87 was this fault or a real removal (the old folder deleted after its copy, which fits
the two `placeMovedToCopy`) needs production's `nodeScanFinished` for scan 87: `errorCount` 0 says
the listing saw those folders without the files.

The owner chose the four mends (D669). *Built (2026-12-10):* the size-and-time-stable check before a
first read and the follow-ups (§1), and a failed read keeping its filings (§2). *Built (2026-12-10),
§3:* the node stamps each directory by its change and modified times before reading it, stats each
again at the listing's end and names those that differ (`changedWhileListed`, node protocol 93);
the core removes nothing under one, as under a place it could not read, counts them
(`changedPlaceCount` on `nodeScanFinished` and `scanKeptWhatItCouldNotRead`) and follows the scan
up. Left open by it: a folder moved out of a directory not yet read into one already read holds
removals under the directory it went into, which the listing marks changed, not under the one it
left, whose files are then removed if that one stayed as it was from its own read to the listing's
end; the follow-up finds them at their new place. Holding every removal of a
scan in which any directory changed would close that, at the cost of no removal while a copy goes on.
*Built (2026-12-10), §4:* a scan that ran to its end but could not read somewhere, held removals
back, left a video for later or had a file fail while read ends `partial`: its log line's outcome,
`root_state.is_last_scan_partial` (step 0116; the stored outcome stays `complete`, as its facts are
the known-good ones) and the API's `lastScanOutcome` say so, and the libraries page shows "partly
scanned; the rest will be updated automatically in a later scan" (the owner's words, 2026-12-10) where a complete one
shows "scanned".

### Next batch: an interlaced picture its file does not say is one (the owner, 2026-12-08)

D645 trusts the one field order FFprobe reports for the stream. The owner, when told other servers
misread files that say progressive and are not, or that turn interlaced part-way: "Regardless of how
common it is in my library, this is going to be used by the public which means that any edge case
will happen out there." Proposed, for the owner's yes: the probe reads how the pictures are coded at
several places along the file (FFprobe's per-frame `interlaced_frame` over short intervals, a few
frames each, no full decode), and a picture is interlaced where the stream says so or any sample is;
a file of both kinds is converted whole. Not covered by it, to decide apart: fields woven into
pictures coded progressive, which only measuring the pixels (`idet`) finds, and which a browser
plays without dropping frames.

The owner's answers (2026-12-08): the sampling goes "in after", not into v0.8.35, which only has to
get that series playing properly. And for where a check on a file belongs, the owner's policy: "If
something's a common enough occurrence, then we put it in the standard scan. If not, then it goes
into the background scan provided it's not going to bloat the scan time by much. Otherwise maybe we
have a 3rd level of scan that happens at play time and corrects when it notices the particular edge
case happening?" So three places, by how common the case is and what the check costs: the scan,
the background work after it, and the play itself. To design with this batch: the sampling's place
by that rule (proposed: the scan, a few frames a file), woven fields in a progressive picture
(proposed: the play, since only measuring pixels finds it), and what a play notices and corrects,
which the players' reports of dropped frames could start (file 3133 dropped a quarter of its
frames; nothing acted on it).

### Next batch: one frame per field, tried and perhaps a setting (the owner, 2026-12-08)

v0.8.35 deinterlaces at the source's frame rate (D645). The owner, having seen file 3133's copy play
on staging: "After, we can test at 50 and if it's a good enough improvement offer it as a config
value." So: build one frame per field (`bwdif`'s `send_field`) for the owner to compare on staging,
its encoding time and bytes measured beside it; a setting only if the owner finds it worth it.

### Next batch: a release that changes the cache's schema makes every scrub bar's pictures again (found 2026-12-08)

Production's deploy of v0.8.35 threw `cache.db` out, as any change to its schema does (it is
versioned by discard, store's `doc.go`): this release's was the node work's `job_holder`. With it
went the record of which files have their scrub bar's pictures, so the sweep queued 6,172 of them
again at the first start, each a read of its whole file, and the record of the chunk stores. The
release's notes said "no migration" and nothing of this. To propose to the owner: what is dear to
make again (the scrub bar's pictures' record, perhaps the chunk stores') is kept where a schema
change does not discard it, or the cache's tables are discarded each on its own; and a release's
notes say when the cache is thrown out and what that costs.

A file an older probe read is read again only once no scan runs, and a start queues every library's
scheduled scan first: on production the interlaced series' files (D645) still had probe version 3
minutes after the deploy and played copied as before. To propose: the files of what a person plays
are read again first (as a play raises its film's other work, D582), so the fix reaches what is
watched without waiting for the whole library.

### Next batch: the Fire TV's page froze 1.7 s while a file played (the owner, on production, 2026-12-08)

The owner reported "a major slowdown" on production's Fire TV stick (device 39, v0.8.35) and paused
at once. Production's log, read only:

- **14:43:12 UTC, file 18521 at 739.7 s:** the page's own freeze line, "the page froze 1.7 s (long
  animation frame: no script; rendering 3 ms)", `screen=play`; the picture stood still 1.5 s
  (`pictureStoodStill`), and the next report counted 63 dropped frames of 108. The play state then
  says `started` at 741.9 s, three seconds before the owner's pause.
- **14:30:43 and 14:30:49, file 18520 at 1389.5 s and 1395.7 s:** freezes of 1.0 s and 1.7 s, each
  with a script of 6 to 9 ms and 15 to 25 ms of rendering: no work of the page's that long.
- File 18520 dropped frames steadily before that too (828 of 31,277 decoded, playing level 2 at
  8.9 Mb/s); file 18521 played level 1 at 6.6 Mb/s.
- **Not the server, not the link:** its picture runs were made at 800 to 1900 times real time, 57 s
  were loaded ahead at each freeze, the upload sent 2.3 Mb/s against 0.7 needed, and the page's heap
  was 18 MB of 254.

**Not known:** what held the main thread. The player's note lists buffer flushes "before" each
freeze, but a flush of what is played follows every chunk, and the ones listed were 8.8 s and
13.8 s earlier: no evidence that they caused it. A frame that long with no script and no rendering
is work outside the page: the browser's own, or the stick's (1 GB, Silk 138 on Android 9). Three
such freezes in production's log, which begins at 11:14 UTC that day with the container's start,
so how often it happened before is not known; a fourth freeze line while playing, at 13:51, was a
script's (1.1 s in a message handler, with forced layout), a different matter. Staging's log,
which begins at its last update, has none while playing.

**To do:** try it on the test stick against staging with the same kind of file; record what the
stick itself was doing (`adb shell dumpsys meminfo`, `top`) when the page's freeze line next comes;
ask the owner what the slowdown looked like, and for how long.

**A first try to see it again did not (2026-12-08).** The walk film (staging file 214) played 30
minutes on the test stick, the same model, against staging: no freeze, no stalled main thread, no
picture standing still; one or two frames of 240 dropped in 14 of about 180 ten-second counts. The
stick's available memory stayed between 147 and 241 MB and its swap never ran out (39 MB free at
the least), Silk at about 3% of a core. So neither this film's coding nor a plain half hour of play
brings it; what differed on production (the file, its bit rate of 8.9 Mb/s, how long the page had
been open, the other stick) is still to be tried.

### Next batch: a report's Apply to everyone leaves the admin's own sound offset (found 2026-12-08)

The Sound menu's Make it everyone's sets the file's offset for every person and then forgets the
admin's own (`file-preferences.ts`, D537 §3), so the admin hears what everyone does. A problem
report's Apply to everyone (`everyones-sound-offset.ts`, from `system-problem-reports.tsx`) only
sets it: an admin with an offset of their own for that file goes on hearing their own, and a later
change for everyone does not reach them.

**To do:** ask the owner which is meant; if the Sound menu's, both go through one action.

### Next batch: a change redoes more of a library than it concerns (the owner, 2026-12-08)

The owner: people will not like their caches invalidated for a small change, when making them
again takes days. D646 keeps `cache.db` by parts; the other versions that redo derived work are
each all or nothing still: the probe's (`nodeproto.ProbeVersion`), the scrub pictures'
(`trickplay.Version`, `nodeproto.TrickplayRecipe`), the repeats' measurement's, the search rules',
the chunk records'. Proposed to the owner, awaiting the answer: a raise names the files it
concerns, by what the probe knows of them; the old result stays in use until the new one replaces
it, made again in the order of use; the pictures' rows are found again from the sheets on disk,
not the sheets made again; and the release says what each raise redoes.

**Built 2026-12-08 as D649.** Left for later, each recorded there (§9) or here:

- A raise of the scrub pictures' size or spacing still leaves a file without pictures until made
  again. The release that first changes the layout sends each file's layout with its pictures, so
  the old serve meanwhile (D649 §9).
- Built 2026-12-10: the start's count of files owing a repeats measurement counts only the videos
  measured at an older version, not those never measured, as the stills' count does.
- Built 2026-12-10: the node's probe and `raises` tell a cover from a picture by one check,
  `nodeproto.ProbeStream.IsPicture`, the stream type both read (rule 11).


### Next batch: styled subtitles drawn low on the owner's Fire TV (found 2026-12-09)

The owner's upstairs Fire TV, production v0.8.37, file 18522 at 13:24–13:30: a bottom dialogue
line of a styled track was drawn about half a row too low, its second row cut by the screen's
edge, the picture filling the screen. After the television slept and playback resumed, the same
line sat inside the frame. Not the television's overscan (A120). Not reproduced on the test stick:
JASSUB's canvas matched the picture's box before and in full screen. To look at: JASSUB lays its
canvas out again only when the video's box changes size (its `ResizeObserver`), not when the box
moves, the picture's own size changes, or the stick's output changes; whether the page's own
controls were low too when it happened (the owner to say at the next sighting); and a log line
where the canvas's box and the picture's differ.

### Built: the draw-time reads the compiler audit left (2026-12-09)

The eight reads the React Compiler kept that broke D650 §3
([compiler-stale-reads-2026-12-09.md](../research/compiler-stale-reads-2026-12-09.md)) are state,
an updater's read as their key changes, or `useSyncExternalStore` (`useIsTouchPointer`,
`useInputMode` in `input-mode.ts`). Three could show a person something stale and carry red
tests: Cast's menu showed a failure while the tab held the devices, a tablet whose pointer became a
finger's kept moving at a phone overlay's first tap, and a hold of OK that left focus on a card
kept its hint. The others were kept once per key by the compiler, as
meant, and are refactors. The thirteen files the compiler declines are as they were.

### Next batch: the Chromecast plays nearly every chunk at the lowest level, and reports freezes that are not (found 2026-12-09)

The lead cast film 9 (file 214) from the Pixel to the Chromecast on staging twice, the second time
with the owner watching the television.

1. **Nearly every chunk is stepped down to the lowest level.** The receiver's link notes say
   "video buffer 31.5 MB, 0.4 MB learnt", and of chunks 1 to 84 all but two were stepped down from
   level 4 (13.6 Mbit/s) to level 0 (0.7 Mbit/s): "1.7 MB beside 0.0 MB held is over the room's
   0.3 MB". A room of 0.4 MB learnt against a buffer of 31.5 MB holds no chunk of any level but
   the lowest. The owner saw the compression in the opening's logo and nothing else amiss. To
   find: where the 0.4 MB was learnt (one refused append?), whether it is kept across casts, and
   what bounds a learnt room from below.
   **Closed by D651** (the owner agreed, 2026-12-10): a refusal writes no limit, and a limit is
   worked out only where refusals of two playbacks agree on one above the most the device held
   (§3), which is the bound from below.
2. **The receiver reports freezes the television did not show.** Both casts reported the picture
   standing still at the same places (4.0 s from the start, 17.4 s from 2.98 s, 3.3 s from
   20.4 s), frames decoded at the film's rate throughout; the owner saw the film play from its
   start with no freeze. The Chromecast's frame callback goes quiet while its picture plays, so
   `pictureStoodStill` from it says nothing as it is. What a freeze must show besides a quiet
   callback (frames decoded standing too?) is the owner's to decide: the measure is the evidence
   asked for on the Fire TV, where the freezes were real.

Pause, resume and two seeks from the phone's remote each took about a second, and the owner saw
them so.

How the room came to 0.4 MB, as the code reads (`picture-room.ts` `PictureRoom.refused`): at the
first refusal of a chunk of picture for the buffer's memory, the limit becomes the most the room
was seen to hold at once, and is kept in the receiver's storage for seven days (D494). A refusal
that comes while one chunk of the lowest level is held teaches 0.4 MB, and from then on the room
admits nothing larger, so it never holds more and never learns better until the week is out.
This one was learnt on 2026-12-04 at 17:42 UTC, as 371 065 bytes (read in the receiver's own storage over its debugging port, which is open while the receiver runs: machines.md); the lead removed it on 2026-12-09, so the next refusal can be watched as it comes. Production's
receiver is another origin with its own storage, and its log since 2026-12-08 holds no cast to a
Chromecast, so whether it has learnt the same is not known either. What bounds a learnt limit
from below is a design question for the owner (the lead's proposal: a refusal teaches nothing
unless the room held at least a top-level chunk's worth, since a refusal with almost nothing held
says something else than the buffer's size was wrong).

**Fixed (2026-12-09), with its cause.** Two commits on main: "fix(player): the picture buffer's
limit is worked out from kept evidence, never kept itself (D651)" and "fix(player): a chunk loaded by
a given fetch counts its bytes in the stats hls.js took". The second is why 0.37 MB was ever "the most
held": the fetch loader (every load over WebRTC, a cast receiver's and a browser's through discovery)
made new stats in `load`, after hls.js had made the loader's first stats the chunk's, so every chunk
past a start's first two counted no bytes, since 2026-11-03. Read through the debugging ports before
the fix: 17 held chunks of no bytes on the Chromecast, 30 of 32 on the Pixel. After it, on the
Chromecast: the top level for four minutes, 28.8 MB kept as the most held, no refusal. What refused a
chunk on 2026-12-04 is still not known. Item 2 (the false freeze reports) is open.

**Item 2 measured on the Chromecast (2026-12-09, ten minutes of the walk film, a recorder put in
the receiver through its debugging port).** `requestVideoFrameCallback` fired twice in all: once
after each of two seeks, never in plain play. So the freeze measure's gap is the time between two
seeks, and its one presented frame the callback's own. `getVideoPlaybackQuality().totalVideoFrames`
counts truly, 24 to 26 a second with none dropped, standing still through a pause and a seek, but it
moves only about once a second, in a lump; read each second it shows a second of nothing every 37 s
or so, a beat between its step and the reading, not a freeze. `currentTime` moves in steps of a
quarter second. So on this device a freeze under about two seconds shows in no signal found; one of
two seconds or more shows as the clock moving while the count stands. Proposed to the owner: a
callback's gap is a freeze only where the count did not rise across it, and a device whose callback
is quiet is measured by the count alone, at two seconds. Also settled the same day: a finger's tap on
Play starts the film with sound on the test iPhone (the owner); a scripted press does not.

**Built (the owner, 2026-12-09: "go").** A gap in the frames told of is a freeze only where the
count did not rise as a playing picture's, and where no frame is told of the count alone is watched,
at two seconds (`picture-freeze.ts`; the player's README).

### Next batch: the test iPhone's Safari had emptied the site's storage (found 2026-12-09)

The iPhone, last driven about 2026-11-30, showed the sign-in page with no local storage and no
cookie at all for the site: not the session alone, the remembered household too. That is what
Safari's seven-day cap on script-written storage does to a site nobody touched for a week of use
(a script's drive is no touch); a site added to the Home Screen is exempt. Not confirmed: Safari
says nothing of it. A person who opens the site weekly and taps it is not hit; one away for
longer on an iPhone or iPad signs in again. To do: confirm from WebKit's own description, record
it in idiosyncrasies.md, and say so in the install guide if it holds.

**Wrong, and settled (2026-12-09).** The phone was signed out again four hours after a sign-in, so
no seven-day cap did it. Its Safari was on a Private tab (the owner looked): a Private tab's storage
goes when Safari is started again, and the lead's driving starts Safari each time. The owner closed
the tab; the phone is on an ordinary one. Nothing to change in the product or the install guide.
Recorded in idiosyncrasies.md.

### Next batch: a step up to a quality the node makes slower than playback froze a cast for 16 s (found 2026-12-09)

The owner's cast to the Chromecast on production (v0.8.37), file 2966, stood still for 16 s at
88.6 s. Read from production's log:

1. The cast started on the 540p quality (`ladderStartBound=nodeSpeed`), whose run the node made at
   1.68 times playback. Eleven seconds in, the player stepped up to the 1080p quality and a new run
   was queued for it from chunk 15.
2. A second viewer's playback (file 350) was running, and nine seconds later it queued a third run.
   The node has four processors and decodes on them; its load average reached 14. The 1080p run's
   first chunk took 9.7 s and it ran at 0.7 to 0.87 times playback.
3. The player had 540p loaded to 88.7 s and asked for chunk 19 at 1080p only. The request was held
   30 s (`chunkWaited heldMs=30161 outcome=askAgain`), the picture ran out and stood
   (`stallsReported`, `stoodMs=16171`), and it started again once chunk 19 at 1080p was made.
4. `keepRunsFast` did act, seven seconds into the freeze, but cut the newest run in use, the other
   viewer's 432p run at 2.2 times playback, not the 1080p run that was the slow one.

To decide: whether a step up waits until the higher quality's run is measured faster than playback
(the player staying on the quality it has meanwhile); whether a chunk a too-slow run is asked for is
answered at once with the quality below; and whether `keepRunsFast` cuts the run measured too slow
before the newest.

Built (D662, the owner's "yes to all 3, provided they are demonstrated to help"): §3 `keepRunsFast`
cuts the newest run measured too slow before the newest; §2 a chunk asked of a run measured too slow
moves its quality's players down and is answered 425 at once with the ceiling of the quality below,
which the player obeys (`chunkAskMovedDown`, `chunkWaited outcome=movedDown`). §1 is not built: it
needs a run kept with no player on it, options put to the owner.

## Next batch: an interlaced film at double rate, compared on staging (the owner, 2026-12-11)

D645 §3 keeps a deinterlaced picture at its source frame rate. Double rate (`send_field`) moves more
smoothly, costs no more bytes and 1.4 to 3.5 times the encode time
([interlaced-sampling-2026-12-11.md](../research/interlaced-sampling-2026-12-11.md)). To do: one
interlaced film of the owner's made both ways on staging, for the owner to judge by eye; with it,
which devices play 50 or 60 pictures a second well, and the speed trial and the ladder's capacity
(D250 §6) measured on the double-rate run if it becomes a setting. A new decision if the owner
chooses it.

## Next batch: woven fields found by a background look at the picture (the owner, 2026-12-11)

A film whose pictures are really interlaced but coded as progressive plays with comb lines on
movement, and nothing finds it today: the probe says progressive, and D676's look at a play sees no
dropped frames. The owner's yes (2026-12-11) to the lead's recommendation in
[interlaced-sampling-2026-12-11.md](../research/interlaced-sampling-2026-12-11.md) §2: a background
job looks at the pixels (`idet` at five places, about 2.5 s for a 1080p film), and a film found
telecined is deinterlaced like the rest for now. The note's thresholds are the start; its record is
a new decision when built. **Built (2026-12-14), as D721:** a background job after the scan looks at
films coded progressive once per bytes, and a picture found woven or telecined is recorded and
logged by its file's id; nothing converts until the owner has judged the films named (the owner,
2026-12-14, D721 §7). Its unsettled choices are D721's proposals; not yet walked (VQ493).

## Next batch: the reference scale judged by SQLite's steps, not the wall clock (found 2026-12-12)

`TestReferenceScale_ListsStayAsFastWithTheDeepestFolderOwningAPlace` compares two wall-clock timings,
best of nine. Step 0117's view was 8% slower on the development machine and 29% slower on CI's, so
the test passed here and failed there three times (agent-failures A121); step 0118 fixed the view.
The measure itself is still the machine's. Proposed, not started: count the virtual machine's steps
SQLite reports for each page (`sqlite3_stmt_status`, where the driver gives it) and compare those,
which are the same on every machine, keeping the wall clock as a log line. To find out first: whether
modernc's driver exposes the counter, and whether steps follow the cost that hurt here, which was
string work inside one step. If they do not, the alternative is a mean of many interleaved runs.

## Next batch: the player's spinner shows only after a second (the owner, 2026-12-12)

The owner, after jumping about a film on staging: "We shouldn't show the spinner until it's taken more
than a second to start. Otherwise it looks like noise as it appears for 100ms and disappears again."
For later; not built. What the code says now: a film waiting for data shows its spinner after 500 ms
(`spinnerAfterMs`, web/apps/web/src/film-waiting.ts). Which path showed it for 100 ms on a jump (a
seek's or a start's own spinner, not that wait) is to find first, then every path takes the one
second. The owner, told of the 500 ms (2026-12-12): "I think even 500ms is too quick. Let's make it 1s all
around." So the waiting film's 500 ms becomes one second too. **Built (2026-12-12; the owner: "If it's a small change, just put it in
now"):** the player has the one spinner, the waiting film's, and `spinnerAfterMs` is one second. A
wait that ends just past the second still shows it briefly; a least time on screen is not built.

## Next batch: posters drawn too big on some screens (the owner, 2026-12-12)

The owner, 2026-12-12: "The posters are drawn too big on some screens (such as TVs) and so not
enough posters are visible within the horizontal space. We'll need to do a design cycle for this."

Not started. It is a look, so it goes through a design cycle with the owner
(standards/design-cycle.md): the poster's width comes from `--size-poster-min` (tokens.css, with a
step per screen width, and browse.css's own), which the rows and the grid share.

**A first proposal is built, 2026-12-12, as D688** (the owner's idea of a magnification with a
default per kind of device): on staging for the owner's look, the design cycle still to come.

## Next batch: a carried watch's source lost to a purge (the owner, 2026-12-11)

After a watch is carried from a film to an episode, or the reverse (D671 §7), the offer at linking
finds the title it came from through the file's filings. If the file itself is purged, its filings
go (`DeleteFilingsOfPurgedFiles`), and a later history backfill would send both plays: the old
title's and the carried one. Closing it needs a nullable column on `work_play` naming the title a
play was carried from, set by `CarryWatched`, in an appended migration (rule 8). Filed for later by
the owner's word; nothing built.

## Design cycle next: posters a row in place of a magnification (the owner, 2026-12-13)

The owner, having looked at D696 on staging ("The magnification is working as expected, but now I
think we should use a slightly different approach"), closed the batch as it is and ordered a design
cycle (design-cycle.md) "to figure out the sizing limits, and how the text is resized". What the
owner said, for the cycle to start from:

- **The setting is how many posters a row holds, not a percentage:** "This doesn't need a numeric
  input, as there likely won't be much range of possibility." The control: "Poster magnification:
  [-] [+] [Default]".
- **The limits come partly from the screen:** "Below 60% magnification it gets hard to see the
  posters. At 135% and you now have 4 posters and only room for 1 row on the TV, and at 200% chrome
  on my mac looks the same way. I think we'll need to somehow partially base the decision on how big
  the screen is in pixels."
- **The text under a poster has a floor:** "the text below 80% becomes difficult to read, so we'll
  need to set a floor on text sizing."

Open until the cycle answers them: the least and most posters a row by the screen's size; what a
row of posters on Home, which scrolls sideways, takes from a number of posters a row; the text's
floor and whether it grows at all; what a kept percentage (D694) becomes. D688's default by the
kind of device, D694's bounds and D696's factor stand until then.

**The research round is done, and its basis chosen (the owner, 2026-12-13).** The owner asked the
cycle to start with research on scaling widgets across device types and resolutions:
[widget-scaling-across-devices-2026-12-13.md](../research/widget-scaling-across-devices-2026-12-13.md).
Asked whether its option B is the cycle's basis, the owner said "yes": posters by a count a row,
bounded by the page's width; the text under a poster with a floor; the controls at their class's
size, apart from both. The owner's televisions (32 in at 2 m, 55 in at 3 to 4 m, 65 in at 4 to
5 m) are in the document with what they change. Still to measure before the numbers are fixed, its
§10: whether Silk honours a viewport width, the Chromecast receiver's width, a fixed-count grid's
cost on the stick, and the count the owner likes on each device.

**The cycle is closed (the owner, 2026-12-13: "I think this design phase is good now").** What it
settled is D697: a count of posters a row by the kind of device, a poster's width fixed for the
device, the text under it, the control's words and its Done, and a television's arrow keys. Left
for a device to show: a tablet's range (a guess until one is on hand), a phone turned sideways, and
the text on the owner's larger televisions from their seats. Not measured: the Chromecast
receiver's width (it draws no posters) and a grid's cost on the stick beyond the moves timed.

## Next batch: a synthetic video with subtitles that tries every cue (the owner, 2026-12-13)

The owner: "Do the torture test video before we decide on the per-device setting. We can do that in
a separate batch though." A generated file, no film of the owner's, whose picture shows the time
and whose subtitles try what a cue can do (close starts and ends, overlaps, long and short lines,
styled and placed cues), so the clock's step by device (open since D691) is chosen from what each
device shows.

**Built (2026-12-13):** `make subtitle-trial` (`scripts/subtitle_trial.py`) writes "Subtitle trial",
3 min 17 s of nineteen trials at 720p and 60 pictures a second, with two subtitle tracks: "Every
effect" (ASS) and "Words only" (SRT, the trials of timing, overlap and length). Burned into the
picture: each trial's number, name and what to look for; a box lit while each cue of a timing trial
is due; the video's time to the millisecond; and, top right, the whole picture small with the same
track drawn by libass, which is what the file means. A tick sounds each second. It is on staging in
the "Sync tests" library, which the tester role now reaches.

**The owner's first viewing (2026-12-13) and what came of it:** lines a transform reveals did not
show (trials 12 and 19): Simple drew them in the unseen alpha they start with, and now draws them in
the alpha they are revealed to. The sign in layers did not show (16) and the sign set frame by frame
stood at one spot (18): Simple told lines apart by their words and length alone, the first one's way
standing for all, and now by their order among the track's cues too (the owner: "Agreed"). The box of
trial 15 is a drawing, left out as decided (D616 §3; the owner: "Agreed"). Rotation "didn't work"
(14): on the lead's stick the four lines at fixed angles are turned; the line turning the whole time
is not animated, as decided; which the owner saw is not known. The owner, 2026-12-14: "rotation is
working now". A hand going round every two seconds
was added to the picture (the owner: "a clock thingy ... which spins smoothly"), to show a picture
dropped or held.

**Measured on the lead's stick (2026-12-13), for the clock's step:** the owner asked whether a
caption stepping 20 times a second over a film of 24 or 30 frames makes the screen be drawn more
often, and whether the step could be taken from the film's frames instead of a timer. A copy of
the trial at 24 frames a second (staging item 21000, the lead's, for measuring) dropped no frame in
28 seconds of moving and fading lines, with Simple's captions on or off, twice each, and
`requestVideoFrameCallback` told of every frame. The trial itself, at 60 frames a second, cannot
be measured on the stick (idiosyncrasies.md, "A Fire TV stick's count of dropped frames means
nothing for a video of 60 frames a second"). Not built: a clock on the frame callback with the
timer where the callback is absent or wrong, the timer's step scaled to the film's rate (the
owner's thought). **Closed (the owner, 2026-12-13):** "I don't think we need to try taking the clock
from the film's frames." The timer stays.

**The owner's look at the batch (2026-12-13):** the trial on a Chromecast, in Chrome and on a Fire
TV, after the caption's lift went, the strike-through (D709), the drawing's outline (D710) and the
swept line's last word: "everything in them looks fine". The trial's words for its drawing now say
Simple draws it; staging's three copies keep the old words until made again.

**The trial at three rates (the owner, 2026-12-13):** "Let's make 3 subtitle trials: 24, 30, 60fps.
I know that > 30 is pretty rare, but I'd rather be ready for it." The generator makes a film at each,
its rate written beside its clock; on staging they are items 21004 to 21006 of Sync tests (24, 30
and 60; remade 2026-12-13 from the batch's last generator and scanned in, the first making's items
21001 to 21003 standing beside them, their files replaced). The
owner's lag in file 18551 at 12:17 to 12:21 "with full subtitles": the file is of 24 frames a
second, and on the lead's stick the half minute from 12:13 dropped 1 frame of 671 in Simple and 29
and 7 in the full style, the page once held 46 refreshes: the full renderer's cost over a fading
sign (idiosyncrasies.md, "Silk on a Fire TV stick drops frames under a full-picture canvas over a
playing video"), not the clock's.

**The remade trials on the lead's stick (2026-12-14):** the trial of 30 pictures a second (file
59129) lost 31 to 121 pictures of 900 in half a minute with subtitles off, the trial of 24 (file
59128) none with Simple on: not the captions. Whether the stick or the converted stream is not yet
known; the counts, what would tell, and the recommendation for the clock's step by device (one
step, 50 ms, for all) are in
[stick-pictures-by-rate-2026-12-14.md](../research/stick-pictures-by-rate-2026-12-14.md).

## Next batch: the buttons of the QR sign-in's confirmation stand too close, and the layout parts lay out every row of controls (the owner, 2026-12-13)

The owner: "on the QR code sign in flow confirmation on the device, the buttons are too close to
each other. This should also be handled by the layout component automatically, without us having
to keep hand-tuning the spacing everywhere. There are probably other widget layouts that have this
problem. This is a fix for next batch."

To build: the confirmation's buttons in a `Cluster` (layout.tsx), and a sweep of every row and
column of controls that sets its own gap or margin in CSS, each moved onto `Stack` or `Cluster`
(D695 §3 did the tools of Home and of a listing), with a check that refuses a new hand-set gap
between controls if one can be written without false alarms. Seen on the same walk and belonging
here: Left from the gear, a listing's leftmost tool, drops focus to a poster.

## Next batch: what the gear's walk on the stick found besides (found 2026-12-13)

Filed by the owner's word ("Also file those other issues you found. We'll tackle them later");
nothing built. Each was seen on the lead's Fire TV stick, on staging.

- **An arrow key nothing handles costs about 400 ms on Silk.** Fixed in D697 §7: it was Silk's own
  spatial navigation, and a television now keeps every arrow key.
- **Left from a listing's gear drops focus to a poster.** The gear is the leftmost tool; Left
  there should stay. It is in the layout sweep's entry above too, since the tools' row is its
  ground.
- **Home's heading ends under the top bar.** After Down and then Up through Home's rows, the
  "Home" heading is hidden under the banner: the scroll that brings the focused control into
  view does not leave the banner's height above it.
  **Fixed 2026-12-14:** measured headless at the stick's size, Up to Home's first row left the page
  100 px down, the row clear of the banner and the heading 22 px above the window's top. The scroll
  now goes to the page's top where the focused control shows whole there (`scroll-into-view.ts`).
  Seen on the same walk and not changed: going Up, each row's own heading ends under the banner
  too (24 px above the row, the banner's room being 12 px); a proposal is in the morning's note.

## This batch: what the Chromecast draws of quick subtitle lines (the owner, 2026-12-13)

The owner, of the subtitle trial cast to their Chromecast: "It feels like it's refreshing too slowly
to keep up, and misses a lot of quick things at the start of the video. That might be fine though
since things are unlikely to disappear quickly, although for karaoke mode it could be problematic."
Not diagnosed, no cause claimed. Owed (D706 §5): the lead measures on its own Chromecast, at each of
the screen's refreshes as for D704 §3, how many of the trial's quick lines the receiver draws and
how late, and how late each karaoke syllable lights, then proposes.

## Next batch: an Install button by the Web Install API (the owner, 2026-12-13)

The owner pointed at Microsoft's post of 2026-12-10, "Making the web a better place to discover and
install apps": an `<install>` element and `navigator.install()`, on by default in Edge and Chrome
158 and later on Windows, macOS, Linux and ChromeOS. A page can offer its own installation, or
another site's app's by its manifest's address; the browser keeps the prompt, and nothing installs
unasked. The client has a manifest already (`web/apps/web/public/manifest.webmanifest`), and the
only way to install it today is the browser's own menu.

- **Proposed first:** an Install button in the client for its own origin, where the browser has
  the API, the browser's menu staying the way everywhere else.
- **To answer before the second:** the loader, or the site, offering a household's client by its
  manifest needs the origin the installed app should belong to (the loader's or the core's).
- **Not helped:** a Fire TV's Silk, Android TV, Safari and Firefox have none of it; Chrome on
  Android is not named by the post and is unconfirmed.
- **To look up first:** whether a press is required, and where the proposal stands as a standard;
  the post says neither.

From the Hacker News discussion the owner pointed at (item 50871407, read 2026-12-13), as its
commenters said and not checked further:

- **Safari stays out:** WebKit closed its standards-position issues on it (463 and 619), so an
  iPhone and an iPad keep "Add to Home Screen" alone. Commenters' own reports are that people do
  not find it there, and that iPadOS gives full screen only to an installed app: the client's own
  instructions for that route would help more people than this button.
- **Firefox:** no position was cited, only a guess that it never will.
- **Asking is what people resent:** several expect sites to nag as they did with notifications. The
  button belongs where a person goes looking (This device), never a prompt on arrival.
- **Support:** caniuse's page for the `<install>` element is the one to read; one commenter found
  an origin trial's mark in the post's own demo, so "on by default" is to confirm on a real Chrome.

Filed by the owner's word ("Yes, file it under Next batch"); nothing built.

## Next batch: a second person's cast to a Chromecast already casting never starts (found 2026-12-09)

The owner's report, 2026-12-09: "I tried to cast to the chromecast that your device was already
casting to. It went to a black screen like it normally does while preparing to cast, but it never
actually started. Eventually the chromecast went back to idle mode." Staging: the lead's phone
(account 10) cast file 18556 to the Chromecast; the owner's Mac (Chrome, account 1) then cast
file 18553 to it. What the core's log holds:

1. 17:05:17.9Z the receiver closed the first cast's sockets itself (a close frame without a
   status: the page stayed, so the second sender joined the running receiver, as `RegularCasts.heard`
   expects), traded the owner's grant and was connected live as the owner's device by 17:05:18.6Z.
   The receiver answers `ready` then (`takePersonsDevice`), yet the Mac's page never cast to it and
   reported "the Google Cast device did not say it was ready in time" 60 s on. **Not explained**:
   the receiver's own log went with its page. To split: a cast from the Mac with nothing else
   casting (is it the second sender, or Chrome on a computer?), read on the receiver's log.
2. 17:05:36.6Z the hub ended the first cast (`receiverGone`), the phone's page took the film back
   (`cause=castOver`), and 0.35 s later the receiver's page was closed (`StatusGoingAway`), the
   owner's device with it. To confirm in the code path: the first sender, its cast over, ends its
   Google Cast session with `endSession(true)` (cast-sdk.ts `end`), which stops the receiver
   application for every sender. A sender whose receiver went to another should leave the session
   without stopping the application.
3. The Mac's page was not told its session had ended either: it waited out the 60 s.

The owner's second try, 2026-12-09, from the same Mac with nothing else casting: "I had to
manually stop casting in the chrome menu, but after that I could cast fine." So:

4. A cast from Chrome on a computer alone works: fault 1 is the second sender's joining of a
   receiver that runs for another, not the browser.
5. After the failed cast, Chrome still held its Cast session (its own menu showed "Stop casting"
   for the device) though our page had given up, and the page could not cast again until the
   owner stopped it there. A page that gives up on a cast must leave no session behind; where the
   end it asks for does not take (the receiver's application gone already), a session found still
   held at the next cast is ended first.

Reproducing 1 and 2 needs two senders; the lead has one (the phone).

Reproduced the other way round, 2026-12-09 17:13Z: the owner's Mac was casting, the lead's phone
cast onto it. The phone's cast was taken and played (its `ready` was heard, the cast started
0.4 s after the sign-in); 16 s on the hub ended the Mac's cast (`receiverGone`), the Mac took its
film back, and 0.3 s later the receiver's page was closed under the phone's cast. So 2 is
confirmed, from either sender; 1 did not recur with the phone as the second sender and stays
unexplained (the Mac may have held a Cast session from before, item 5). The fix for 2 is to be a decision of its own:
a sender done with a session says so and leaves, and the receiver alone stops its application.

Built 2026-12-09 (D661) and walked on staging with two senders, the owner's Mac and then the Pixel
over it: the receiver noted the displaced sender done with its device and stayed, the second cast
played on, and Stop casting on the Pixel sent the Chromecast home. The Mac's page showed its cast
ended and Chrome's Cast menu held no session (the owner). Still open: the first fault, the second
sender's `ready` unheard on the Mac, which did not recur; and the stale Chrome session after a
give-up, not seen again, its proposed cure (waiting on the leave, and leaving a held session before
the next request) not built.

## A play notices an interlaced picture and corrects itself (the owner, 2026-12-11)

The scan samples each file for pictures coded as fields (the 12-13 batch's item 3), which finds the
common case. A film that turns interlaced between the places sampled is found by nobody. The
proposal is [interlaced-sampling-2026-12-11.md](../research/interlaced-sampling-2026-12-11.md) §3;
the owner's answers to its questions:

- **The play switches on its own:** "Yes, it switches on its own."
- **The window is short:** "I think a minute might be too long, as someone would give up playing
  after 10 seconds of the choppiness I saw from interlaced video. If we can't reliably check within
  that period, pick the lowest threshold where we'd expect few false positives, then if the client
  sees choppiness followed by the user stopping the video (frustration signal), proactively check
  for interlacing." A player reports every 10 s (`reportEveryMs`) and once more as it stops, so the
  lead's reading, to confirm when it is built: one report of a play that copies the picture, with
  more than a tenth of its frames dropped and its buffer full, asks the node for a sample where the
  person is; a wrong guess costs one sample. The report a stop sends counts the same, so a person
  who gives up inside the first 10 s still has the film checked for the next play.
- **The finding is kept** for every later play.
- **No sample at a jump's target:** it would add a wait to every seek; the report after it catches
  the case.

Built in this release (the owner, 2026-12-11: "We can put all of these in for this release"), as
[D676](../../decisions/working-notes.md#d676--a-play-that-copies-a-picture-and-drops-frames-with-its-buffer-full-has-the-film-sampled-for-fields-where-it-is-and-moves-to-its-twin-if-they-are-found-amending-d645),
the lead's reading as above; its device check is VQ484.

Checked first, as asked: the node's deinterlace does **not** run on every encode. It runs only for a
picture the probe marked interlaced (`encode.Picture.IsInterlaced`, from the make-chunks command's
flag, from `ProbeVideo.FieldOrder`; trickplay and frame stills follow the same flag), and as
`deint=all`, which deinterlaces every frame. Running it always, as `deint=interlaced`, would pass a
progressive frame through at little cost, but `bwdif` is a CPU filter: every encode would decode on
the CPU, and the VAAPI and NVENC nodes would lose their GPU decode and scale (D663). The GPU
deinterlacers (`deinterlace_vaapi` with `auto=1`, `bwdif_cuda`, `vpp_qsv`) are UNVERIFIED in the
pinned FFmpeg. And it would help only a play the node encodes: a play that copies the picture is not
encoded, so detection is needed for it all the same. Proposed for the owner, not built.

## Next batch: every node's picture on its GPU end to end (D663, found 2026-12-09)

Production decoded and scaled every picture on its processors because its node chose Quick Sync,
and only a VAAPI encode decodes on the card. D663 records the sources read and the measure on
production's chip.

- **Built:** §1, VAAPI tried before Quick Sync; §5, the i965 driver in the image (tried on a Haswell
  chip, 8 of 8); §3, NVENC's decode and scale on its card (the GPU test machine, 8 of 8, every run
  decoded on the card); of §4, a codec the speed trials found the card decodes no kind of (HEVC on that
  chip) is decoded on the processors from each video's first run, logged once as `cardDecodesNot`;
  the rest of §4, where two or more GPU encoders work, the node measures each at the whole pipeline
  on H.264 8-bit and HEVC 10-bit at the top quality and chooses the one decoding the most of them on
  its card, then the fastest at its slower kind (`nodeEncodersMeasured`), x264 chosen only when no
  GPU works (the owner, 2026-12-09). The first measure, H.264 alone at the lowest quality, chose the
  Haswell graphics over the AMD RX 6600 XT on the owner's old PC though the Haswell cannot decode
  HEVC; corrected, and tried there again: the AMD card chosen, 8 of 8.
- **At the next release:** production's node should log `chosenEncoder=h264_vaapi` and its runs
  `decodedOn=gpu`; deploy/hwtest's run on the production NAS then expects `h264_vaapi`. Read the
  runs' speeds under two viewers.
- **To build:** §2, retire the Quick Sync path once production has run on VAAPI.
- **Found 2026-12-09, a card's encode sessions run out (built 2026-12-09, D663 note a):** the GPU test
  machine's RTX 3090 on driver 580.196 opens eight NVENC sessions at once and refuses the ninth
  (`OpenEncodeSessionEx failed: incompatible client key (21)`), with or without its decode on the card.
  With eight held by another program the node's run failed, was taken for a card decode failure, made
  again with the processors' decode, failed again, and the player got no chunk: nothing falls back to
  x264, and the video is wrongly remembered as one the card cannot decode. Each quality being made is
  one session, so three viewers can reach eight. Built: the refusal is no decode failure and marks
  nothing; a run refused before its first chunk, into a fresh store, is made again at once by x264 on
  the processors, and the node logs `encodeSessionRefused`. Left: the start's trials and the measured
  choice still count a refused NVENC as not working, and a run refused into a store that already
  holds the card's chunks fails, not made again. Tried on the GPU test machine with eight sessions
  held by another program: all seven films played, twelve runs refused and each made again by x264.
- **Found 2026-12-09, one store's chunks from two encoders (built 2026-12-09, D663 note b):** every
  run writes its store's `init.mp4` anew, and the core's store key (`encodeRecipe`, D392 §3) names no
  encoder, so a node whose encoder changes continues the stores the old one made. Measured on the
  owner's old PC: the two VAAPI cards write the same init byte for byte; VAAPI's chunks decode after
  x264's init; x264's chunks after VAAPI's init do not (50 of 96 frames, 272 error lines). Quick
  Sync's against VAAPI's could not be tried: it runs only on production's chip. Built, under the
  owner's *"go with your recommendation"*: `QualityRecipe` 5 (node protocol 91), changing no
  argument and concerning every file, so every quality's store is made anew once, where next played.
  Left: the key still names no encoder, so the stores of the software fall-back (D663 note a) rest
  on the node's memory of which encoder made them, lost at a restart.
- **Measured 2026-12-09, nothing to do:** Mesa's shader cache, which a confined run on the AMD card
  cannot write, costs about 20 ms a start (258 ms against 237 ms for a two-second run).
- **Leftovers looked at 2026-12-09, not built:** no code builds the `/play/undefined` request (the
  browser may be resolving an undefined relative address on the play page; read the request's
  initiator on a device); Watch Together's sound-choice kind `fileSoundOffset` is accepted by the
  server and sent by no client (the owner's: build the remote's per-file offset, or remove the kind
  and its test). The owner, 2026-12-10: "yes remove it"; removed 2026-12-10, with its `isEveryones`.
- **The owner's direction for later (2026-12-09; design, not scheduled):** a node keeps an inventory
  of its working cards and its processors as resources, not one chosen encoder; each path's measured
  speed while running is an input to the next request, a path too slow or full refusing it, the run
  then going to the next device, another card or the processors where they are free enough; "or maybe
  allow the admin to configure how many simultaneous sessions are allowed, and how much CPU usage is
  allowed before balking." The session limit above is the first case of it.
- **For that design, noted 2026-12-10:** it must count each card's NVENC sessions open at once (eight
  on the GPU test machine's RTX 3090, across every program using the card), so a run is sent to a card
  with a session free rather than refused by it. It replaces the stop-gap built under the owner's
  *"Do A now"* (2026-12-10): a refused session taken as a busy card, not a broken one, at the start's
  trial (NVENC kept, `nvencTrialSessionRefused`) and at a run (made again by x264 where its store
  allows, `encodeSessionRefused`).
  Where it does not, the run ends busy and the core tries it again later, never counting it as a
  failure (D667).
- **Seen on the 3090, 2026-12-10, proposed for the next batch:** a start with the card's sessions all
  open warns `encodeSpeedMeasureFailed`, the speed measure refused a session as the trial was: by the
  logging rule (go.md) a busy card is INFO. Where the trial passed and only the measure was refused,
  nothing measures again (D668 retries trials alone). And after D667's give-up, whether a browser
  player's asks start the making again once the card is free is not walked.
- **The owner on the inventory, 2026-12-10:** "each node has an inventory of GPUs + CPUs that are
  capable of decoding and encoding various types of data (plus user policies regarding the hardware),
  and then routing resources based on availability." So the inventory is of decoding as well as
  encoding, by kind of data, and an admin's policies on the hardware are part of it. Two pieces
  built ahead of it feed it: a run the card refuses a session ends "busy", which the core retries
  and does not count as a failure (his "Go with b"), and a start's trial the card refused is run
  again later, so the node learns what the card can do and does not guess (his "I like the third
  option").
  Built as D668: tried again from a minute after the start, the wait doubling to a quarter of an hour.

### Later: Simple's remaining effects, and animation at a reduced rate (the owner, 2026-12-10)

Asked which further effects of a styled subtitle file Simple should honour beyond colour, karaoke
and placement (D656), the owner: "For now let's leave them be." His thought for a later batch, not
decided: a weak device might show a file's animations at all if they were worked out at a reduced
master rate, such as one update each 100 ms, in place of every frame. Still owed from D656: its
karaoke lighting and file colours have not been seen on a device, which needs a file with karaoke
timing.

**Rotation in Simple (the owner, 2026-12-12, for later, "possibly after the poster thing"):** "Can
we support rotated subtitles on the simple path (not animated)? Would it hurt performance?" Not
built, not decided. What is known from the code: Simple draws each line as an element of the page
placed by a CSS `transform` (`page-caption.ts`), and a line's rotation is read nowhere, so a rotated
sign is drawn level. A rotation that does not change over the line (a style's Angle, `\frz`) would
be one more term in that transform, set once as the line appears and worked out again by nothing
while it shows, so it should cost a weak device no more than the placement does; unmeasured. To
settle with the owner then: the point a line turns about (`\org`, else its alignment point), and
whether `\frx` and `\fry`, which tilt a line out of the screen and need a perspective to match
other players, are in or left level. The owner's case to build and check against (2026-12-12): file
18551 on staging, 12:17 to 12:22, where rotated text fades in and switches with text in black; "the
way we currently render it in simple mode looks weird because there's no rotation."

**Built 2026-12-12 as D687** for the owner's look: a turn about the screen's axis alone, about
`\org` else the line's own point; `\frx`, `\fry` and a changing rotation stay level.

### The owner's rulings of 2026-12-10 on what waited

- **A Fire TV stick joining a Watch Together session, after the socket's messages moved to schemas:** "Do the
  test." Walked on staging the same day: the lead's stick opened an invitation link in Silk, connected, joined a
  session a desktop browser hosted ten minutes into a file, and played in step with the host (within a second
  over fourteen samples a minute long); the core refused no message. A scripted click must carry a user
  gesture, or the page asks for a tap before it plays.
- **The `/play/undefined` request no code builds:** "ok leave it for now."
- **VQ475, the cast at the away TV:** "this waits till I'm in Berlin again."
- **A key the Watch Together socket does not know:** "The client should either do a reload on its own, or tell
  the user to reload if it can't. We'll also need to deal with issues like this when we have native apps."
  Being built; its decision is recorded with the build.

### Walked on staging: a file copied in while its root was scanned (D669, 2026-12-10)

Half of a test file was written into the lead's own test root on staging as the core restarted and scanned
it, and the rest 50 s later. The scan that met the half-written file ended `partial` with one file left for
later and read nothing of it; a follow-up the core asked for by itself 54 s later found the file changed
since and left it again; the next, two minutes after, read it, and the scan ended `complete`. No person
asked for either follow-up, and the root had no watch. Not walked: a file whose read fails, a folder
changed while listed, and a folder moved during a scan (the owner, 2026-12-10: the gap where a folder moves
from a directory not yet listed into one already listed stays as built).

Seen on the way, for the next batch: the node started no watch on that root and four others, and said of
none of them that it is not watched; only the three roots on a network filesystem were refused aloud. The
same was filed of one root on production. Until it is understood, a copy into such a root is found by its
periodic scan alone.

For the next batch (the owner, 2026-12-10: "We'll save the arm32 work for later"): the binary does not
compile for 32-bit ARM, which a router of the owner's would need. The first failure left is
`internal/core/instancedir/netfs_linux.go`, where a filesystem's type is 32 bits wide there; more may
follow it. A MIPS router cannot run it at all: the SQLite library has no MIPS port.

## The 12-11, 12-12 and 12-13 batches: what was filed since 2026-12-07 and is still open (the owner, 2026-12-10)

The owner, with v0.8.39 on production: "Schedule them and allocate to batches in whatever way makes the
most sense." The lead's allocation of every item filed above since 2026-12-07 that is still open; none
started. Items above that are built or settled are not here: the picture room's limit (D651), the freeze
measure on a quiet frame callback, the test iPhone's storage (a Private tab), a displaced sender's leave
(D661), a too-slow run's cut and answer (D662 §2–3, its §1 settled as relying on §2), Apply to everyone
forgetting the admin's own offset (D666), the Quick Sync path's retirement (D663 §2), a run refused into
a store holding the card's chunks (D667), the scanner's four mends (D669). Each batch ends as
usual: `make check`, staging, a walk, one check-pr, the owner's go, a release.

**The 12-11 batch: a library hears what arrives, and a page says what is wrong.** First, since it is
what v0.8.39 shipped and what the owner met on production; small and in code just changed.

1. Read production's log, read-only, now that it runs v0.8.39: whether root 5 says why it is not
   watched (the saying half built 2026-12-09), and D663's check (`chosenEncoder=h264_vaapi`, the runs'
   `decodedOn=gpu`, deploy/hwtest's run expecting `h264_vaapi`, the runs' speeds under two viewers).
2. Why the node starts no watch on staging's roots 1, 8, 14, 15 and 16 and production's root 5, and
   says nothing of them; the mend; and a root its node never named says so where the owner rules it
   should (the Libraries page shows a watched root's state only).
3. The follow-ups' waits: 54 s and then 120 s were seen where 30 s and a minute were meant.
4. Walk what D669 left unwalked: a file whose read fails, and a folder changed while listed.
5. D649's leftovers: the start's count of files owing a repeats measurement counts videos never
   measured; the cover check lives twice (`dataend.go` and `raises`, rule 11).
6. D670's rough edges: a current page whose hello is refused reloads once and then says it is "older
   than the server"; a failing `/health` makes a stale page report a bug; the live channel is silent
   on a key it does not know.

*Items 1 to 3 read (2026-12-10, production's core and node logs since the v0.8.39 start, and both
databases, read-only).* **Nothing is broken in the watching; no mend.** Every unwatched root is
unwatched by its library's own setting or by a cause the node says:

- Production: libraries 1, 4 and 5 are set to `watch` and the node started a watch on each (roots 4,
  2 and 3: `folderWatchStarted`, 188, 1 and 1 folders). Libraries 2 (the series, root 5) and 3
  (root 1) are set to `manual`, so the core never sent them. Root 5 is silent because nothing was
  asked of it.
- Staging: roots 1, 8, 14, 15 and 16 are libraries 5, 6, 7, 9 and 8, all `manual`. Its three `watch`
  libraries (roots 10, 11 and 7) are refused by the node, which says so: `folderNotWatched
  cause=networkFilesystem` (the media is NFS from nas.lan). So nothing on staging is watched, and a
  watch cannot be walked there.
- What is left of item 2 is the saying: a `manual` folder says nowhere that it is not watched. D671
  §11 (every folder says its watch state) builds that; nothing more here. Open with the owner:
  whether the series library should be `watch`, and whether a new library's form should start at
  `watch` rather than `manual`.
- D663: `nodeEncoderChosen chosenEncoder=h264_vaapi` on `/dev/dri/renderD128`, measured at 1190 % of
  real time. No run has encoded a picture since the start (the three plays' picture runs were
  copies, at 840 to 1470 times real time), so `decodedOn=gpu` and the speeds under two viewers are
  still unseen: on a sighting.
- Item 3: staging's log holds no `scanFollowUpOwed` line since its start, so the waits are settled
  in item 4's walk of a failed read, which owes a follow-up.
- Seen beside, and looked at on the owner's yes (2026-12-10):
  - The Fire TV's picture "stood still" 27.8 s at the start of file 18527's play. Nothing froze: the
    page had come back after the server's restart (`cause=playbackGone`), showed its first frame
    paused and waited for the press (`startedAfter=play`, `clockRanMs=43`). Mended in "fix(player): a
    start waiting for its press is no frozen picture". The owner also set the series library to
    `watch`, and a new library's form now starts there.
  - One Firefox tab (the MacBook Air, device 63) reported sixteen "background refresh had no answer
    within 60 s" failures in the same 100 ms at 15:21:19Z. The reports are true and arrived late:
    the tab was open across the core's restart at 15:09:41Z, its asks hung a full minute each on
    the dead WebRTC link, and the reports were delivered together when a new connection came up at
    15:21:19Z (26 requests in 147 ms, then the page reloaded for the new build). **So the page took
    eleven and a half minutes to reach the restarted core**, though signalling was open again at
    15:09:52Z. Not diagnosed further: walked on staging with item 6 (a page open through
    orpheum.dev, the core restarted, the time to the new connection and what starts it), since it is
    the same stale-page ground as D670's edges.

*Item 6 read (2026-12-10).* One edge is mended and two are the owner's to rule:

- **Mended:** a page whose `/health` ask failed took the failure for "this page runs the client the
  server serves" and reported its own age as a bug in the client. The asking now says when it
  learned nothing, and the key is reported as of a page whose age is not known ("fix(together): a
  page that cannot ask which client is served calls a refused key no bug").
- **For the owner, the hello's edge:** a hello refused for a key ends the session as
  `versionMismatch`, so the page reloads once and then says "This page is older than the server;
  reload it.", which is false on a page of the client served. It happens only where a client ships
  with a bug in its hello, so nobody has seen it. Proposed: before the reload, ask which client is
  served as D670 §3 does; on a current page reload nothing, report the bug, and end with a sentence
  of its own that sends nobody to reload. The sentence is the owner's.
- **For the owner, the live channel:** it reads its messages with the lenient decoder (D456 §6), so
  a key it does not know is dropped unsaid, which is what D670 ended for Watch Together. Proposed:
  the same rule there, as a decision amending D456 §6: the core refuses the message and names the
  key, and the page answers as it does a session's. It is a change to the live protocol on both
  sides, so a build of its own, not a mend.

*Items 3 and 4, the failed read, walked on staging (2026-12-10).* A copy of a test video nobody may
read, put in the scratch library (library 5, on the NUC7's own disk) and its scan asked for. The
scan ended `partial` with `readFailedCount=1`, kept the file and owed a follow-up, as D669 §2 and
§4 say. Two faults showed, both mended:

- The follow-ups never spaced out nor stopped: each said `tries=1`, one a minute without end. A read
  that failed was counted as a file read, which sets the tries back ("fix(library): a video that
  never reads is not scanned for ever").
- Item 3's waits: the follow-ups' sweep is asked for every ten seconds, and the loop that runs
  sweeps looked once a minute, so each follow-up waited for the minute's turn ("fix(core): the
  sweeping loop looks as often as its quickest sweep is asked for").

Walked again on the build with both mends: the follow-ups said `tries` 1 to 4 and came 12 s, 64 s,
140 s and 260 s apart (a sweep is up to two looks late), and the one after the file was made
readable read it and ended `complete`.

*Item 4, the folder changed while listed, walked on staging (2026-12-10).* A folder of 40 000 small
files, so its listing takes time, written to without pause while a video in it was removed and the
scan asked for: the scan said `changedPlaceCount=1`, kept the removed video (`keptFileCount=1`,
`removedCount=0`), ended `partial` and owed a follow-up, which, the writing over, removed it and
ended `complete` (D669 §3 and §4). The scratch library is as it was.

*The page that took eleven and a half minutes to reach the restarted core: as decided, not a
fault.* A page hidden for two minutes tries its WebRTC connection no more until it is shown (D482
§2), and tries at once when shown (§3): the tab was behind from the restart until 15:21:19Z, when
it connected in 165 ms. The log holds no count of failed tries to prove it, so it is the likely
cause and not a seen one. What D482 does not say is what becomes of an ask made meanwhile: the
transport queues it for a connection it is not trying for, and the background refreshes, which go
on while hidden, each hang their full minute and report a failure, sixteen here. **For the owner:**
proposed, the transport refuses an ask at once while it tries no more (a refresh then fails
quietly and asks again, and nothing is reported), rather than the refreshes resting while hidden,
which would also rest them on a direct connection, where they work.

*The owner's answers (2026-12-10), "yes" to each of the three proposals above.* The hello's edge is
D672, the live channel's unknown keys D673 and a request made while a hidden page tries no more
D674: built in this batch, each with its proof named in its decision. D672 §3's sentence stands as
the lead proposed it until the owner words it. Two more, settled the same day: `nodeproto`'s doc
said it holds no logic beside `ProbeStream.IsPicture`, and now says a type may read its own fields
(the owner: "go with your suggestion"; the architecture test forbids free functions and imports,
never a method); and the sandbox's ssh keys, kept in the sandbox's cache and trusting a machine's
host key at first sight, stay as they are, since each machine accepts the key from the sandbox's
address alone (the owner: "good enough").

**D675, decided and not built (the owner, 2026-12-11):** on being asked D672's open points, the
owner replaced the asking of D670 §3 and D672 §2 with a design of his own: one protocol version for
all a client speaks to the core, said in each hello and on each API request with the client's name
and release, and one error shape for ever (the API's own, used on the sockets too; `failedHop` goes). D672's open points fall
with it: its sentence is D675 §10's, "You can close this page." is §11's, and the three askings of
`/health` go (§12). D586's `speaks` names the one boundary (the owner agreed). Being checked against the code before it
is scheduled (the owner, 2026-12-11). It breaks the wire; its build is scheduled by
the owner.

**Research scheduled (the owner, 2026-12-11, "schedule research to see if that other approach would
make sense and be workable"), with D675's build:** whether the discovery's Cast receiver can be a
shell that loads the receiver's code from its sender's core, as the loader does the web client, so
that receiver and core are always of one release: what Google's receiver SDK and the page's content
policy allow, how the code is reached over the paths a receiver has (the core's names, WebRTC), what
a cast's start costs in time, and what a Chromecast keeps between casts. Its report goes under
`design/research/`. Found on the way, for the same batch: a discovery's page is taken for a
development page by D672's answer, and the `versionMismatch` sentence says the page is the older
whichever is; both fall to D675 §9–10.

**The order of what is left, and one release at its end (the owner, 2026-12-11: "we'll do all of D675's
build with the receiver research, D671's build, 12-12 and 12-13, in whatever ordering and batching makes
the most sense. Once all of that is done, we release").** (1) D671's build, with the receiver research
beside it, which reads and builds nothing; (2) D675's build, which breaks the wire of Watch Together,
the live connection and casting, taking the research's answer if it changes the receiver's part;
(3) the 12-12 batch, so that its casting walks are made once, on the new wire; (4) the 12-13 batch.
Each ends with `make check` and staging; one full check-pr and one release close the four, so D671
has no release of its own.

**The D671 batch: a place belongs to one library (the owner, 2026-12-10, on where its build goes:
"According to your recommendations").** After the 12-11 batch, whose watch work it builds on, and
before the 12-12 batch. D671 whole: the view's one condition and the unique index, with the lists
measured on a database of production's size; the library that files an item; the warnings before a
change (plain, loud, a kind's change, a folder inside one film's or series'); the action giving a
folder to another library; the record of a file no library owns in the cache database; the upgrade
(nested folders by the rule, a shared folder left with the older library, the warnings page's lines);
the Libraries page's lines, the watch line among them, which settles the 12-11 batch's item 2's "says
so where the owner rules". A release of its own, since it changes what libraries show.

**Its walk on staging (the lead's agent, 2026-12-14, 12:15 UTC):** a library asked for over a folder
inside library 3 was previewed (`losesCount` 3 for library 3, `gainsCount` 3 for the new one,
`changesKindCount` 3, `isInsideOneTitle` false), created (201) and scanned complete, its three files
filed with it and gone from library 3's counts, its root's watch line naming the folder above and
its library; the library was removed after. Not walked: the action giving a folder to another
library, the upgrade's lines, and the pages by eye.

**The 12-12 batch: casting's and the playback session's leftovers.** One area, one set of devices (the
Chromecast, the Pixel, the stick), so one round of walks.

1. A Chromecast's reports carry no link speed: walked again first, since its cause was every chunk at
   the lowest level, which D651 ended; D414 §3 is amended only if the reports still lack it.
2. A play refused for a node away just after the core's start waits for the node, and does not fail.
3. A second sender's `ready` unheard on a computer's Chrome, and the Cast session Chrome keeps after
   our page gave up: the cure proposed above (wait on the leave; leave a held session before the next
   request), built, since neither fault can be made to recur at will.
4. The Play page's content policy names the Cast sender's script.
5. From the phase 3b walk, items 2 to 7: the half second of black at a new sound range; `delivery=ladder`
   logged for a direct play (done, the owner's go 2026-12-11: the log's `delivery` is the answer's
   word, and `isOnLadder` says the ladder); the interest said twice at a host's seek; a paused guest's interval
   reports; `sessionRefused` logged beside a guest's own requests; the walk's signed-in session left.
6. Walks owed: a node's restart mid-film on a television; a playback lost and asked again (B5) on a
   signed-in receiver.

**Item 5's black at a new sound range (B2), as built (2026-12-11):** a playback asked for again
mid-film is readied in a second, hidden video and takes over once it holds the film where the one on
screen stands (play-handover.ts; VQ485), on every browser but an iPhone's. On the test iPhone the swap
to a second video dropped iOS's own full screen (the only full screen an iPhone has) and left the new
video paused, its play refused with no press, so an iPhone (no element full screen, the video's own:
film-fullscreen.ts's isEveryFullScreenAVideosOwn) asks again in its one video as before, the black
second kept (the owner, 2026-12-11: "Can we put it in but not for iphone?").

**B2's iPhone exception removed (2026-12-11, the owner: "Yes, build both"):** the cause was iOS
ending a video's full screen once the video is out of the document across a task (idiosyncrasies.md,
"iOS ends a video's full screen once it is out of the document across a task"), not the second video
as such. Inline, an iPhone now hands over to a second video as every browser does, its Play press
readying two again. In iOS's own full screen (`isInItsOwnFullScreen`), an ask-again asks in that one
video, which is parked in the page in the same task as its view goes and placed in the next playback's
view from there, never out of the document, so full screen is kept; the black second stays there.

**The 12-13 batch: the node's picture.** All in the node and FFmpeg, tried on the GPU test machine and
the owner's old PC; last, since nothing a person meets today waits on it.

1. A busy card's leftovers: `encodeSpeedMeasureFailed` at INFO; a refused speed measure run again as a
   refused trial is (D668); whether a browser's asks start the making again after D667's give-up (a
   walk).
2. A store's key names its encoder, so the software fall-back's stores rest on no memory of the node's.
3. An interlaced picture its file does not say is one: the probe's sampling, placed by the owner's rule
   of three places (the scan, the background work, the play); woven fields and what a play corrects are
   designed with it, built only on the owner's yes.
4. One frame per field (`bwdif`'s `send_field`) on staging for the owner to compare, its time and bytes
   measured; a setting only if the owner finds it worth it.
   **Compared (the owner, 2026-12-14):** not told apart on file 3119 of staging; the figures are in
   [interlaced-sampling-2026-12-11.md](../research/interlaced-sampling-2026-12-11.md) §4. No setting.

**The 12-13 batch as built (2026-12-11):** item 1's two code parts are on main (a refused speed
measure is said at INFO as `encodeSpeedMeasureSessionRefused`, the trial's name for the same thing,
and is measured again by D668's loop, after a refused trial's answer where one is owed). Its walk is
owed on the GPU test machine: hold the card's eight sessions until a store is given up
(`chunkRunCardBusyGivenUp`), free them, and watch whether the player's next asks start the making
again, that the wait starts from 2 s, whether the player plays on, and the time to the first chunk.

**Item 1's walk, walked (an agent, the GPU test machine, Playwright's Chromium, the hardware test's
scratch deployment at main's "docs(vq): VQ486's last step passed on the Pixel", 2026-12-12; its logs
in the sandbox's cache, `gpu-walk/`):** two generated 40-minute films played at 720p on `h264_nvenc`,
the card's eight sessions held by eight encodes of the image's FFmpeg.

- **The waits are as D667 says.** A held card's first refusal waits 2 s, then 4, 8, 16 and 16 after
  (`chunkRunCardBusy`), given up at 133 s (`chunkRunCardBusyGivenUp`, 11 refusals). A second hold
  of the same store, after it had recovered, started again from 2 s.
- **Freed before the give-up, the player plays on by itself** at the core's next try: the first
  chunk 5.2 s and 3.6 s after the sessions were freed, the picture moving within a second of it.
  The wait is the try's, up to 16 s; a player's asks do not bring it forward.
- **While it waits the player says "Getting ready to play"** over the last frame, paused, with no
  error, for the whole two minutes.
- **At the give-up the person is told nothing.** The player's asks were answered 429 twice and
  hls.js stepped down to 540p, which the node made on the processors with x264 while the card was
  still held (`encodeSessionRefused isMadeAgain=true`, `decodedOn=cpu`), 150 chunks in 15 s. The
  "too busy" message never showed and the player never left.
- **Then it stood 30 s more.** It played one chunk and stalled: its ask for the 540p chunk before
  its place (599, the run made from 600) queued a run of that one chunk, stopped 24 ms later as
  unwanted (`unwantedChunkRunStopped`), and the ask was held its full 30 s before being told to ask
  again. It played from there, on 540p. The same fault as file 18554's resume (failing-files.md).
- **720p never came back.** With the card free the player asked for 720p twice and was answered 429
  both times; no 720p run was queued for the rest of the walk, and a later seek was made at 540p on
  the processors.
- **Seen on the way:** a film just scanned answered `stillReading` for 40–60 s, where a play is
  said to ask for the read at once (D304 §4), and the hardware test's own run passed 4 of 8 for it
  (8 of 8 on 2026-12-10). Not looked into.

Not built, for the owner: whether a store given up is tried on the card again once a player asks
(now it answers 429 for the rest of the playback), and whether a give-up that ends on a lower
quality should say anything.

**The owner on these waits (2026-12-12):** "Ideally, the user should not be kept waiting for longer
than 5 seconds, 10 at the most. By that point, most people get impatient and start fiddling with
things." Against it, what the walk and file 18554 showed: a held card keeps a person 133 s before
anything else is tried; an ask no run covers is held 30 s (`chunkHoldLongest`); a card freed is
tried again up to 16 s later; a film just scanned is refused 40–60 s. Proposed to the owner, not
decided, not built: a refused card's run is made on the processors after about 6 s (the 2 s and 4 s
tries) instead of at the give-up, and the card is tried again for the next run.

**The owner, refining it (2026-12-12):** "It's ok to leave the client waiting if there's nothing we
can do. But if there is something we can do to give them a result (even if it's a lower quality), we
should take that decision and have the result presented to them well within the 10s window (6s as
you mentioned before would be good). GPUs under contention will also be a part of the encoder
decoder inventory system I was mentioning earlier." So the limit binds where another result can be
made, and a held card is one input of the node's inventory (the owner, 2026-12-10, above). The
proposal as first put cannot be built as worded: x264's chunks do not follow a card's init (D663
note b), so a store already holding the card's chunks cannot take the processors' at the same
quality. What can be done within the window is put to the owner as a decision amending D667 §3.

**D682's walk (an agent, the GPU test machine, Playwright's Chromium, a scratch deployment at main's
"fix(web): the player's spinner shows after a second of waiting, where it was half a second",
2026-12-12; its logs in the sandbox's cache, `gpu-walk/out3/`):** two generated 40-minute films at
720p on `h264_nvenc`, the card's eight sessions held; walk A freed them after the minute, walk B
held them about three minutes.

- **The give-up comes at 7.1 s, not 6.** Each refused try takes about 0.55 s of its own on top of
  the 2 s and 4 s waits: tries at 0, 2.58 and 7.14 s, then `chunkRunCardBusyGivenUp` (3 refusals,
  `offeredAgainAt` a minute on), the same in both walks.
- **The picture moves 9.0 s after the first refusal, 9.5 s after the jump** into the held card: the
  player's 720p ask is held 7.9 s and answered 429, hls.js steps to 540p, the node makes it with
  x264 and the picture moves about 1.6 s later. Inside the owner's 10 s, over the 6 s called good.
- **No stall followed.** The one-chunk run stopped as unwanted (`unwantedChunkRunStopped`) happened
  again, and was queued again 13 ms later and done in 0.4 s. A jump after the give-up, the card
  still held, took 2.0 s at 540p with no 720p ask.
- **720p comes back by itself.** Walk A: the player asked 8.7 s after the sessions were freed, a
  720p run was made on the card and the picture stayed there. Walk B: with the card still held past
  the minute, each of the player's asks after it started a new round and a new give-up (7.4 s, the
  ask held 8.1 s) while playback ran on from the 540p buffer unseen; asks inside a minute are
  answered 429 at once, so after the sessions were freed the climb waited for the last give-up's
  minute to end, 56 s.
- **Seen again:** a film just scanned answered `stillReading` for 26–39 s, and the hardware test's
  own run passed 4 of 8 for it.
- **Not measured:** whether a spinner showed during the 9 s, and a jump made just as the quality is
  offered again with the card still held.

**Item 2 waits on the owner:** the core builds a store's key and the node decides the software
fall-back mid-run, into the same folder, so the core cannot name an encoder it never learns of. Three
ways: (i) the key names the encoder the node's hello reports, which makes stores anew after a
re-choice (amending D668 §2) and still leaves a fall-back's store under the card's key; (ii) the
core decides the fall-back: the node ends a refused run with no chunk as refused, and the core asks
again with a key and command naming the software encoder, a change to the wire; (iii) the node
writes the store's encoder in a file beside its `init.mp4` and reads it at each run, which survives
a restart with no change to the wire, though the key names nothing. The lead recommends (iii): it
ends the fault the item names (a memory lost at restart) at the least cost. **(iii) is built
(2026-12-11; the owner chose it, 2026-12-11):** a quality's store names its encoder in `encoder.json`
beside its `init.mp4` (`{"encoder":"x264"}`, or a card's encoder with its card), written through the
shelf as each run starts, the fall-back's too, and read at each run while the store holds an init; a
store with no file, begun before this release, is the node's encoder's as before, and a file
unreadable or naming an encoder the node cannot run now is said at warn (`storeEncoderUnknown`) and
taken as none; the file goes with its store. No wire or key change (internal/node/chunks doc.go).
2026-12-11, the owner: an unreadable file's store is made anew. A store holding an init whose file
cannot be read, or names an encoder the node cannot run now (the same risk: the node's encoder would
continue another's init), is dropped whole through the shelf and begun again by the node's encoder
from a fresh init, with a new file; a store with no file is still the node's encoder's.

**Items 3 and 4 (2026-12-11),** measured and proposed in
[interlaced-sampling-2026-12-11.md](../research/interlaced-sampling-2026-12-11.md): the probe's
sampling is built in the scan (five places, three pictures each; ProbeVersion 5, node protocol 94, so
every file is read again once), at about three times a probe's cost, which the owner may judge too
dear for the scan; woven fields and what a play corrects are proposals there, none built. One frame
per field keeps the bytes (every rate is an average) and costs 1.4 to 3 times the encode; the smallest
staging build for the owner to compare is proposed there, not built.

**The owner's small calls (2026-12-11),** each keeping what is built or settling a walk:
`encodeSpeedMeasureSessionRefused` is kept as the refused speed measure's name; the Cast sender's
Trusted Types policy is kept; the 250 ms look for a node's first hello and the 1 s wait to leave a
held Cast session are kept; D671's best-effort carry of what was watched and its §5 rule for which
library's setting scans a watcher's notice are accepted as built; W4 is skipped, as D465 forbids
what it needs and the signed-in receiver passed; W7 may run on the GPU test machine at a time the
owner is not using its card.

**A carried watch reaches Trakt once (2026-12-11).** D671 §7's carry queues nothing, but the offer at
linking (D622 §9) sent every unsent play from before the link, the carried one among them, so a film
filed anew as an episode put one viewing at Trakt twice: at a first link, and at a link made again
after the film had been sent when played. The offer now sends a carried play only where the title it
came from cannot hold the viewing (not a film or episode, no id Trakt takes, refused); the source is
found through the file's filings, which outlive the title's removal, so no schema changes. A play
migration 0110 made "carried" has no other filing to come from and is sent as before; other video to
film is sent once, at its time. Open for the owner: which title Trakt should hold (built: the one
first watched; the other way needs a remove at Trakt), and a file purged since the carry, whose
filings go, which only a column naming the source would close. The invariant and its tests are in
`internal/core/playback`'s doc.go.

**The sweeps' panic guard, as built (2026-12-11; the owner: "let's make it solid"):** a pass's nil
map took the core down at every start, from the sweep that runs every library's pass, on a goroutine
nothing recovered. One recover, `jobqueue.Guard`, now serves the job runner, each sweep and the
identification pass after a scan: a sweep that panics fails as one that errs does, logged at error
(`sweepPanicked`) with its name, the panic's value and its stack, the sweeps after it still run and it
runs again when next due; the pass after a scan, run on the node's request that ended it, logs
`identificationFailed` with the panic and the scan's result is still taken. A rescan's end held the
rescans' count across its write without a deferred unlock, so a caught panic there would have stopped
every sweep's next round; it is let go on every way out now. A panic is seen by a person only through
the log, and so the problem report's recent log: no count or health field of failed sweeps exists.
Left for the owner, not built: a panicking library's pass ends its round of every library's passes
(each round, so a library after it waits on the scan pass and the owed passes); the node channel's
server recovers a panic per request but logs it through Go's default log, not slogx; the job runner's
loop outside a handler, the node lease watch, the job-queue upkeep loops and the other upkeep
goroutines recover nothing.

**Linked again, a viewing sent before is not sent again (2026-12-11).** A play sent while linked, then
an unlink and a link again answered yes, put the viewing at Trakt twice on an account holding every
play, and here twice on any: unlinking forgot the play's entry, so the offer sent the play again,
and the new link's first read held Trakt's entry as a second play. The rule built is that one
viewing is at Trakt once and in the history here once. Unlinking forgets the entry's id but keeps
Trakt's time of it (`work_play.trakt_watched_at`); the new link's first pass ties an entry Trakt
dates at that time to the play rather than adding one, Trakt's times alone compared (D622 §10); and
the offer's plays are queued only once that pass is kept, a yes before it waiting for it. Another
account holds no entry at those times, so the history goes to it; Trakt's time a play keeps after
unlinking counts as no play sent to it for resume points. No schema change. Open for the owner: a
first link where another app scrobbled the same viewing still sends it (matching it would compare
Orpheum's clock with Trakt's, which §10 forbids), and an entry whose time moved at Trakt while
unlinked (an account holding one play a title, watched again elsewhere) is not matched. The
invariants and tests are in `internal/core/providers/trakt`'s doc.go.

**The owner's call on a re-filed watch (2026-12-11):** after a film is filed anew as an episode, or
the reverse, Trakt holds the title first watched, and nothing is removed at Trakt.

**Panic guards at the work edges and the goroutine tops, as built so far (2026-12-11; the owner:
"nothing can bring the server down except for a fundamental problem that makes continuing
impossible"):** `jobqueue.Guard` moved to `pkg/guard`, which is public so the discovery packages
can use it too. `guard.Call` and `guard.Run` guard a unit of work. `guard.Go`, `Group`,
`AfterFunc` and `AfterContext` start a one-shot goroutine, which is logged and counted if it
panics. `guard.Loop` restarts a loop the core needs after waits of 1 s doubling to 1 min, on an
injected clock. `guard.HTTPServer` answers a request that panicked, the core's API in the D675 §8
shape. Built:

- each library's pass in `IdentifyAll` and `IdentifyOwed` fails alone, which closes the first
  item left above;
- an event listener's panic is logged with its stack;
- every server in `cmd/orpheum` logs through the program's logger, which closes the second item;
- every loop and goroutine `cmd/orpheum` starts is guarded, including the job runners, the node
  lease watch, the sweeps and the upkeep loops, which closes the third item.

The starts still bare in the core, the media node, the relay, the store, the dialler and the
discovery packages are listed one by one in
[panic-inventory-2026-12-11.md](../research/panic-inventory-2026-12-11.md). So are what no
recover catches (runtime fatals, library goroutines; Docker's `restart: unless-stopped` covers
them) and the gate proposed to keep every new start guarded.

**Beside the batches, as documents for the owner to read (none a build):** scans when the disks spin
anyway, as a setting (2026-12-08), after the 12-11 batch, whose watch work it rests on; the node's
inventory of cards and processors with an admin's policies (2026-12-09 and 12-10), after the 12-13
batch, which settles what it would replace.

**On a sighting, in no batch:** the Fire TV's page frozen 1.7 s with no script (not seen again in half
an hour on the test stick: the same file kind at 8.9 Mb/s and a page open for long are still to try,
beside the 12-12 batch's walks); styled subtitles drawn low on the owner's upstairs Fire TV (a log line
where the canvas's box and the picture's differ goes into the 12-12 batch, so the next sighting is
evidence); D656's karaoke and file colours, which need a file with karaoke timing.

**Not scheduled, by the owner's word:** the 32-bit ARM build ("saved for later"); the `/play/undefined`
request ("leave it for now"); Simple's remaining effects ("leave them be"); VQ475 (the owner in Berlin).

## The owner's answers of 2026-12-14, and what they leave to build

Every question open on the morning of 2026-12-14 was answered that day. Closed with nothing to
build:

- **A cue's start and end off the clock:** left as it is.
- **D702's line in layers for a soft edge:** left, Simple drawing a line once (D702's Status).
- **The steady time following the furthest reading:** within D708 §1, now said there.
- **D686:** the receiver's wait kept, the `Test-Weakened` wording accepted as committed, the sixth
  round on the Mac dropped (the takeover case is VQ490), no report to Chromium (D686's Status).
- **A tablet's range** stands as a guess, and **a turned phone keeps its poster's size** (D697 §1,
  §3).
- **A television's text from a far seat:** the numbers stand. The owner looked at the 55 inch
  television ("it still looked fine"); the 65 inch one in Berlin waits for the next visit (VQ491;
  the owner, 2026-12-14: "I can't check the berlin tv until later. We let it stand for now.").
- **The QR confirmation's gap** stays 12 px (D716 §3).
- **The clock's step by device:** one for all (D711).
- **Later that day, of the 12-14 batch:** the `Test-Weakened` trailer on the woven fields' record
  (D721 §7) accepted; VQ90 and VQ118 closed unwalked; VQ81's disk case deferred; staging's root 1
  given its 40,005 withheld removals; the runbook of the owner's checks waits ("I've actually
  effectively tested a lot of these, and don't have time right now so they'll have to wait").

To build, in this order unless a fault found on the way comes first:

1. The tokens `--duration-fading-mark` and `--easing-fading-mark` renamed by their role,
   `--duration-linger` and `--easing-settle`; nothing seen changes.
2. A click or a tap outside the overlay's frame shows no overlay (D712).
3. The row's heading going Up (D713): built; to walk on the lead's stick.
4. Home's gear at the far right, and Down from a page's top line (D714).
5. The layout parts' remains (D716): `Cluster`'s element, the rows that then fit, the seven rows
   widened to 12 px, then the check.
6. The gallery's pause mark frame, stretched by its row, set to 16:9.
7. check-pr's time (D717).
8. The Install button (D715).
9. The stick's lost pictures at 30 a second: the converted stream played in Silk without our
   player, and the stream's timing read
   ([stick-pictures-by-rate-2026-12-14.md](../research/stick-pictures-by-rate-2026-12-14.md) §2).

Not measured, to propose when there is room: the Pixel and the Chromecast at the three rates; the
stick by subtitle style on the remade trials.


## Next batch: a film in a window that already fills the screen (the owner, 2026-12-14)

- **Seen by the owner** on their Mac, in the installed client (D715) put in the Mac's own full
  screen: Esc does not leave that full screen, and on every page but one it is Back. On the Play
  page it takes the film out of the page's full screen instead, to the smaller layout, in a window
  that still fills the screen.
- **Chosen by the owner** ("Option 1, next batch"): where the window itself already fills the
  screen, the Play page's player fills the window as it does on a television (D418 §1,
  `keepFillingTheWindow` in `web/apps/web/src/film-fullscreen.ts`), its controls over the picture,
  and uses the page's full screen for nothing, so Esc is Back there as everywhere. Not chosen:
  keeping Esc by the browser's keyboard lock (Chrome and Edge alone, and a held Esc still leaves).
- **To check before the decision is recorded:** whether a page can tell that its window fills the
  screen, in a tab and in an installed window, in Chrome, Safari and Firefox (unverified: a
  `display-mode` media query is believed to say so); and what the full-screen button then does.
- **Checked (the lead, 2026-12-25): a page can tell, in each of them, and the client already does.**
  `isBrowserFullscreen` (`web/apps/web/src/input-mode.ts`) reads `(display-mode: fullscreen)`,
  which Chromium matches in F11 and a Mac's full-screen window, and otherwise a window exactly its
  screen's size, which covers Safari, whose query does not match a full-screen window (WebKit bug
  216395, open since 2020), and Firefox, whose query follows the window's size mode (Mozilla bug
  1104916, Firefox 47). It was seen right on the owner's Mac (2026-10-25), and the Play page already
  acts on it: `useFullscreenAsTheBrowserIs` (`play-video.ts`) asks the page's full screen as it
  opens, which is the full screen Esc then leaves. The change is there: `keepFillingTheWindow` in
  its place, as a television's player. Left for the owner: what the full-screen button does in
  that window (the lead's offer: it moves between the player filling the window and the page's
  smaller layout, asking no full screen of the browser).
- **Recorded as [D862](../../decisions/working-notes.md)** (2026-12-26): the owner took the lead's
  offer for the button. Built 2026-12-26; the owner's Mac to confirm (VQ577).
- **Not possible, as far as is known (unverified):** a client that opens in full screen by
  itself; a browser gives full screen to a press alone.

## Next batch: Down past a row shorter than the one above (the lead's walk, 2026-12-14)

Found walking D713 and D714 on the Fire TV stick, not asked for by the owner and not started.

- **What was seen.** On Home, Continue watching held twenty posters and Next up one. Down from the
  seventh poster of Continue watching did not move focus: the page scrolled most of a screen, and
  the poster with focus was left above the window. The next Down moved focus to the newest films,
  two rows down. Up from there did the same in reverse. From the first column every row was
  reached.
- **Why.** An arrow weighs a step across twice a step along (`acrossWeight`,
  `web/apps/web/src/focus-engine.ts`), so the poster straight below in a later row beats the one
  poster of the short row far to the left. That poster is then more than half a screen away and
  off the screen, so the reading step scrolls the page first (`isReadOnTheWay`,
  `web/apps/web/src/focus-navigation.ts`), which was written for text between two controls.
- **It is older than D714.** D714 §2 made Down from a page's top line land in the row under it
  whatever the row's length; rows of posters under each other were not in it.
- **Proposed, for the owner to decide:** Down and Up from a row of posters land in the next row
  that way, on its nearest poster across, as D714 §2 does for the top line; so no row is skipped
  and focus never stands outside the window.

## Next batch: a player that starts again after a chunk's 404 gets the film from its beginning (found 2026-12-14)

Found on staging when the lead put main's build back under the owner's open page (the send_field
comparison, file 3119, Chrome on the Mac). Not started; the cause is not found.

- **13:39:22.275 UTC** the page asked for a chunk of the store the build before made and got 404
  ("the player failed: it could not be fetched from the server (networkError fragLoadError: HTTP
  Error 404"); only a swap of builds that changes a store's key under a watcher does that.
- **13:39:22.301** the playback it started again (`cause=mediaBack`, playbackId 1) queued a run at the
  owner's place (`wantedChunk=148 firstChunk=148 lastChunk=298`).
- **13:39:22.433** the player's first request was `wantedChunk=0 isInit=true`, answered `askAgain`;
  at **.544** a run was queued `wantedChunk=0 firstChunk=0 lastChunk=149`, and at **.553** the node
  cancelled the run at chunk 148 with nothing made.
- **13:39:23 to 13:39:31** the player asked for chunks 0 to 29 in turn, each served, then asked for
  nothing more; the owner saw the film stuck at 4:56 until a reload.
- **To find:** whether an init's request on a store with no init yet should start a run at chunk 0
  beside the one at the place, and why the player loaded from the beginning and stopped.
- **The owner (2026-12-14):** "The lockup might have happened because I didn't reload the page."
  The log agrees: the page was the one open across the swap, and a reload played. So this is what a
  watcher's open page does when a deploy changes its store's key under it, not a fault of a fresh
  start.

## Next batch: a look at the pixels of a file gone from disk is an error of unknown cause (found 2026-12-14)

On staging at 13:30:06 UTC two looks (`kind=look_at_fields`, files 59123 and 59134, test files
removed from the folder while their rows wait on root 1's withheld removals) logged `level=ERROR
"work failed for an unknown cause" logEvent=unknownFailure unexpected=true` with "no such file or
directory". A file that is gone is an expected failure of the look, to be kept as one and said
below ERROR. Not started.

**Fixed (2026-12-23):** the node refuses such a look `RefusedGone`. The core retried it as any
refusal, and at the attempt limit the runner gave it up as a failure of unknown cause. Now a field
sample refused `RefusedGone` ends its job, said at Info (`fieldSampleFileGone`;
`TestSampleOutcome_AFileGoneEndsTheLook`). It is not kept as looked at by its bytes, as this item
first said, because a file moved keeps its bytes and would never be looked at; while the row stands,
a later sweep may queue the look again, which ends the same way.

## Next batch: the films the look at fields found, for the owner to judge (the owner, 2026-12-14)

Carried from the 12-14 batch at its close (the owner: it goes "into whatever batch is open"). The
look of D721 was sweeping staging's 6,147 files when the batch closed, due to end about 18:00 UTC on
2026-12-14; it records and converts nothing (D721 §7).

- **To do:** when the sweep has ended, list every file it found, by id with its finding and field
  order and its page on staging (`/play/<fileId>`), for the owner to judge by eye (VQ493). The
  lines are the core's `logEvent=wovenFieldsFound`, on the NUC7 and, before 13:38 UTC, in the
  sandbox's kept logs; or the table `field_look` of the core's cache database.
- **Listed (the lead, 2026-12-25):**
  [woven-fields-found-2026-12-25.md](../research/woven-fields-found-2026-12-25.md): 376 files of
  131 titles in seven classes of picture, with the few to play first. Their field order is lost:
  the log lines rotated out and `field_look` does not keep it.
- **Found when the batch closed:** files 17274, 3701, 3913, 3922, 4731, 4765, 4895, 5112, 5147 and
  5179.
- **The owner's verdicts then settle** D721's open points: the threshold, the parity fix, where
  `field_look` lives, what a failed look counts as, and whether a found film is converted.

## Next batch: even times for pictures of a constant rate (the owner, 2026-12-14)

The owner's "go with your recommendation, next batch", on the choice the measurements of
[stick-pictures-by-rate-2026-12-14.md](../research/stick-pictures-by-rate-2026-12-14.md) §2 put:
the node gives a file's pictures even times where its rate is constant, in place of the times
Matroska rounded to a millisecond. Not started, and a design of its own before it is a decision:

- **What it must keep.** The one timescale hls.js sees across a copied and a converted rung, and
  the film's grid of chunk bounds (`encodeTimeBase`, `internal/node/chunks/arguments.go`, which
  closed holes of 0.08 to 0.46 s).
- **What it must settle.** How a rate is known to be constant; what a file of a varying rate
  gets (its own times, as now); whether a copy's times are rewritten or only a conversion's; and
  sound's and subtitles' times beside pictures that moved by up to half a millisecond.
- **What it is measured by.** The plays of the research's §2 again, on the stick and the Pixel, at
  30 and 60 a second and at 29.97 and 59.94, which were reasoned and not played; the Chromecast,
  not measured yet; and a film of 24 a second, which must lose nothing as now.

## Next batch: a television whose remote moves a pointer cannot take a cast back (the owner, 2026-12-14)

The owner, on the 65 inch TCL TV in Berlin, in TV Bro, on staging, the phone casting to it: "The
select button on the remote does nothing when it's receiving a chromecast. Pressing home takes it
back to the TV's home screen, and the phone notices and ends the cast."

TV Bro moves a virtual pointer with the remote, and its select is a click at the pointer, not a
key (../orpheum-ops/machines.md, "Devices for testing"). So D338 §6's "OK twice" is never heard
there, and a single select opened no controls either. Leaving by Home ends the cast as it should.

Not known yet: whether the remote's Back takes control back there, and where the pointer stood
when select was pressed. To decide with the owner: what a click on a receiver's picture does (show
the receiver's controls, as a tap does on a phone's player), and what takes control back where
there are no keys (two clicks, or a button among the controls). Design is the owner's; nothing is
built until asked. The record of the walk is under VQ65.

The owner, later the same day, casting by code (orpheum.cc, Get a code) to the same television:
"I could take control back by clicking the take back control button with the virtual pointer." So
a cast by code can be taken back there by the pointer.

The owner, asked about Back: "The remote's back button brings up the tab control on the browser
only. The only way to take back control is via the button in the top left corner of the overlay."
So on TV Bro neither Back nor select reaches the page as a key, and the overlay's button, clicked
with the pointer, is the one way back; it works. **Closed (the owner, 2026-12-14): "The button is
enough."** Nothing is built.

## Next batch: Mute then Volume down sticks on a cast's remote (the owner, 2026-12-14)

**Decided and built (2026-12-24): D819.** The step 8 of VQ543 checks it on the TCL.

The owner, the phone casting by code to the 65 inch TCL TV in TV Bro, on staging, working the
film from the phone's pad: "All the other controls worked, except if I pressed mute and then
pressed down volume from the phone, the mute button would get stuck, and the volume down button
would stop working until I pressed the mute button a few times." The owner's screenshot shows the
pad with Mute drawn pressed.

Not diagnosed. Where to look: the pad's Volume down sends the film's channel whole, its level and
its mute together (`web/apps/web/src/receiver-film-sound.ts`, `stepSound` in `volume-step.ts`), and
shows its own choice until the receiver says a channel other than the one it said when the choice
was made. The receiver says its channel at the video's `volumechange`
(`web/packages/player/src/film-channel.ts`). If the television's browser sends no `volumechange`
for a level set on a muted video, or the level it says back is the one it said before, the remote
shows its choice for good and each later press starts from it. To do first: reproduce it with a
desktop browser as the receiver, then on the TCL; the test is of the remote's hook with a
receiver that says nothing after a level set while muted. It does not stop a film being watched,
so it is filed, not started (the batching rule).

## Next batch: a signed-out page asks for one poster every 30 seconds (found 2026-12-14)

Found in staging's core log while reading a cast's lines: from the deploy of 18:01 UTC on
2026-12-14 until at least 19:34, one client asked for the same poster
(`GET /api/v1/bytes/art/…/portrait-s.webp`) about every 30 seconds and was answered 401 each time,
186 times in the log read. No account's connection was open from that client over that time, so
the page is signed out, or its session ended under it, and something on it keeps asking.

Not diagnosed. Where to look: what of the client asks again on a timer or at a failed load (a
poster's retry, the screen-saver's or a waiting receiver's art, the service worker), and whether
a 401 for art should end the asking and take the page to sign in, as a 401 for the API does. To
do first: find the page (the log's device and agent for those lines, and whether it is the
television's left-over tab of the cast that ended 18:36 `why=receiverGone`), then reproduce it by
ending a session under an open page. It costs a request every 30 seconds and stops nobody
watching, so it is filed, not started (the batching rule).

Still asking at 20:03 UTC: 77 more of the same request, each answered 401, from 19:25 to 20:03.

**Read, not yet reproduced (2026-12-23):** the asker is almost surely `useArtShown`
(`web/apps/web/src/art-shown.ts`). A poster whose image failed is asked for again on the
background changes' schedule, which backs off to `backgroundChangeWaits.longestMs`, 30 s, and asks
until the image loads or the poster leaves the page. Its ask is an `Image`, which cannot see the
answer's status, so a 401 is retried as a size not yet made would be. A page signed in to an account
goes to sign in within a minute of its session ending (`checkSessionWhileShown`, `watchForSignOut`).
The art endpoint also takes a Watch Together membership (the viewer cookie or `Orpheum-Viewer`,
`media_cookie.go`), and a membership ends with its session without signing anything out. That fits
"no account's connection was open": a guest's page, or the television's left-over receiver tab with
the cast's poster on it (`now-playing-idle.tsx`, `player-back.tsx`). The fix waits on the owner's
answer: should a poster's retry stop at a 401 (it would need to `fetch` the image to see the status,
and a page on the discovery's origin would need CORS for that), or should the page whose membership
ended leave the screen showing the poster? Staging had no such 401 in the 4 hours before this note.

**Likely answered (2026-12-24):** the same 401 every 30 s on one image's portrait-s came from the
test iPhone in Safari, signed in, and it was the end of the core's 307 from portrait-m and
portrait-l, sizes that image cannot make, to portrait-s (see "a poster an iPhone never shows" below).
The 30 s was `useArtShown`'s retry, as read above. A signed-in page met it, so neither a session
ending nor a membership is needed. The retry's own question stays open, smaller now.

## Next batch: a failed read of the libraries empties the rail (found 2026-12-14)

Found while writing slice 7's browser test of the rail
(`web/apps/web/src/navigation-rail.browser.test.tsx`): the shell's libraries are polled
(`useLibrariesRead`, the background-changes poller), and a poll that fails leaves the read
`failed`, which the navigation draws as no libraries at all (`useLibraries` in
`navigation-parts.tsx` answers an empty list for any state but `loaded`). In the test, whose
server at first answered nothing, the rail lost its five favorites a few seconds after it drew
them, and Libraries became a plain link to the libraries' page, until the test's server was made
to answer `/libraries`.

Not confirmed on a device. If a real blip on the way to the core does the same, the rail, the
tabs and the panel lose a person's libraries until the next poll succeeds. Proposed: the
navigation keeps the last libraries it read while a later read fails. Whether that belongs in
`useResource` for every polled read (a failed poll keeping the value it shows) or in the
navigation alone is to be looked at first. It hides nothing a person cannot reach again in
seconds, so it is filed, not started (the batching rule).

Seen again 2026-12-18, likely the same cause: Your libraries draws its rows from
`useLibrariesSorted` (`libraries-reached.ts`), which also answers an empty list for any state but
`loaded`. Under `make check`'s load, `your-libraries.test.tsx`'s "moves a row by its menu's named
actions…" once found every row gone and only the line left ("|"), passing five runs of five
alone. So the fix is wider than the navigation: a page of the libraries empties too, and that test
fails now and then until it is made.

**Fixed (2026-12-23):** the shared reading of the libraries keeps what it read through a failed
poll, by useResource's own `isKeptThroughFailure`, as Cast's menu keeps its devices, so the rail,
the tabs, the panel and Your libraries all keep them ("fix(web): a failed poll of the libraries
keeps them in the navigation and Your libraries"). The admin's Libraries pages read their own,
and still say a failure.

## Next batch: what a phone's walk of the new navigation showed that stops nobody (found 2026-12-15)

Found walking VQ495, VQ496 and VQ499 on the Pixel 3a's Chrome on staging (touches injected by
`adb`, the page read over CDP; screenshots on the NUC7 under `~/walk/shots/`, named `px-49x-…`).
Each leaves everything in reach, so each is filed, not started (the batching rule).

1. **The rail is taller than a phone on its side.** With eight libraries reached, five of them
   favorites, the rail's items stood 397 px tall in a window 309 px tall (365 with Chrome's
   toolbar away): Manage and Account were out of sight until the rail was scrolled, which it can
   be. The handoff's drawing of a phone on its side shows the whole rail. To look at: what the
   rail gives up first on a short window (the gap, the favorites past the third, its items'
   height), which is the owner's to choose. An iPhone 11 Pro Max's Safari, the same day: with
   Safari's top bar showing the window is 364 px tall and Account runs 21 px past its foot, its
   label out of sight, and the walk's touches did not scroll the rail; with the bar away nothing
   is cut off.
2. **Two tabs read as current at once.** While the drawer is open the Menu tab and the page's own
   tab are both marked; while the list of libraries is open, Home stays marked beside Libraries.
3. **A row's highlight stays after it is dropped.** Twice, a library's row dropped after a drag
   kept its pressed look until the next touch: likely the browser's `:hover` or `:active` left on
   the element the finger last rested on. Read again after the drag's fix: after a drag up the
   row's link matches `:hover` and holds focus (not `:focus-visible`), two seconds on; after a
   drag down it is plain.
4. **The drawer's rows are not aligned alike.** Its Libraries row, "Report a problem", "Switch
   household" and "Sign out" are centred, its other rows start at the left.
5. **"6 things need attention" heads a page of twelve items.** The drawer's count and the page it
   opens count different things (the page listed twelve rows, four with a warning's icon). Which
   is right is to be read from `attention` first; it may be the page's list that is loose.
6. **Where the build differs from the handoff's drawings of a phone:** the drawer has no header
   and no dividers, and its libraries are not a list under their row; the current tab has no bar
   over it; Manage's rows read otherwise than the drawing's "Needs a match" and "Files that
   failed", and there is no pill for an update; the list of libraries has a "…" where the drawing
   has a grab handle, a dashed outline where it has a raised card, its line's label at the left
   where it is centred, and its hint tells a mouse's way ("Drag to reorder…") where the drawing
   tells a finger's ("Press and hold…"). The hint is the one that misleads on a phone.
7. **An iPhone turned on its side and back is not where it was.** A library's page scrolled to
   6000 px, the phone turned and turned back, stood at 7548, and at 7928 on a second try: several
   rows of posters further on (Safari on iOS 18.5; the Pixel's Chrome kept its place, though from
   193 px only). Not diagnosed. Safari anchors no scroll, and the rows above the window change
   height twice as the posters a row change: where to look is what the grid does at a resize, and
   whether it should hold the row at the window's top itself.
8. **Lesser, on the iPhone:** the drawer's attention row has only its icon amber, its words plain;
   "‹ Manage" is 69 by 20 px, small for a finger; Home's rows open part scrolled, a card cut at
   the left edge; on its side the rail marks Libraries current on a library's page, where the
   drawing marks the library; a held row fires the browser's own `dragstart` at about 670 ms, to
   no harm seen.
9. **Another tab's count of what needs attention stays as it was.** With one of six things
   cleared in one tab, that tab's rail read five within a second; a second tab left on Home read
   six for the twenty seconds watched (a desktop Chromium, staging). It reads the count again
   only when it next reads the server.
10. **Ending a session from a title's page leaves the host on Home.** Seen once on the desktop
   walk of VQ498: End the session, pressed in Watch Together's dialog opened over a film's page,
   left the host at `/`. To read first: whether that is the lobby's leaving meant for the Play
   page, applied where the person never left the film's page.
11. **A cast from the Pixel stood paused on the stick after its "Press OK to start".** VQ498's
   step 6, the Pixel 3a's Chrome casting film 2 to the stick's Silk: after OK on the stick the
   Play page stood paused at 18.5 s for about fifteen seconds, the Pixel's bar offering Play;
   Play there started it. A cast from the desktop the same day played at once, Silk's question
   not asked. To read first: what the receiver reports while Silk's question waits, and whether
   the sender's state is paused by it.
12. **The drawer's last row is under the tabs until it is scrolled.** The Pixel upright, 675 px
   tall: "Sign out" stood from 598 to 642 px, the tabs' top at 603, and a tap there reached the
   Home tab. The drawer scrolls, and the row is reached so.
13. **The bar's Pause is not a button element.** On a phone it is a `div` with `role="button"`,
   to be read against how the app's other buttons are made.
14. **A reload spends about 480 ms setting the connection up before the loader's first request.**
   Staging over WebRTC from home, 2026-12-15, by the page's own clock: the loader's code ran to
   105 ms, the connection was up at 585 ms, and some 320 ms of that passed between the answer to
   `/client/v1/paths` and the offer being sent, where `rtc-connect.ts` waits for the browser to
   have gathered every candidate. To read first: whether the offer can go with the candidates it
   has and the rest follow. Apart from D723, which is about the requests made once it is up.
15. **Right from the rail's Admin or Manage reaches nothing where the frame's list is short.** A
   desktop's window and a television's, 2026-12-15, in `input-pages.browser.test.tsx`'s walk of
   the person's own pages: after OK on the rail's Manage, focus stays on the rail's item at its
   foot, and twelve presses of Right never entered the frame's list, no row of which is level
   with the item (an arrow keeps to its line, `focus-engine.ts`). The walk goes Up, then Right.
   To read first: whether OK on the rail's item should carry focus into the list, as a
   television's panel does into a page.
16. **Down from the open panel's chevron lands on the first row in view, not on Home, where the
   panel's places have scrolled.** A phone's window on its side, 760 by 360, at the sixth
   library's page, 2026-12-15, in `navigation-rail.browser.test.tsx`: the area between the
   panel's head and foot opens scrolled to where the person is (D724 §2), and Down takes the
   nearest row under the chevron, the first in view. Up from there reaches Home.
17. **Activate wraps under the code where the Manage frame leaves the form no room, and no arrow
   from the device's name reaches it.** Firefox, a window 960 px wide, the account page in the
   frame of the person's own pages (D724 §4), 2026-12-15, in
   `input-pages-person.browser.test.tsx`: the code and the name fill the line, Activate stands
   under the code, and from the name neither Right nor Down finds it; Left then Down does.
   Chromium at the same width keeps all three on one line.
18. **Watch Together's sign on the cast's remote is not found.** The owner, 2026-12-15, casting in
   a session: "I have no way to get from the cast page to the watch together controls." The way
   is there: the last button of the remote's row of menus, blue while the session is on, opens
   Watch Together's dialog with the session's panel (`page-controls.tsx`, `TogetherButton`). An
   icon alone among four others, it was not read as that. Proposed, not decided: on the cast's
   remote, with no film under it and room to spare, the button says "Watch together" in words.
   Not checked on a device.
19. **One page joins a session as several devices, and the others call devices that never
   answer.** Found 2026-12-15 while walking voice on staging, Android Chrome hosting and an
   iPhone joining: the host's one page connected three devices of the role `panel` in the same
   millisecond, twice, the second time with every other tab closed. Only one takes part in
   voice; the joiner's page made a call to each of the other two, which was never offered and
   failed at the connect timer with `iceState="ice new, gathering new"` and no candidates, again
   and again. Production's log of the same day shows the same: two `panel` devices of the host
   connecting at once, and offers to four more devices that no one answered. The call that
   matters connects all the same, so this hurts no one's use; it costs a timer and log lines for
   each extra device. Not diagnosed: why one page holds more than one panel connection.

20. **More moves to the right in portrait.** The owner, 2026-12-15, while testing on a phone:
   "I think we should move the more button from the left side to the right in portrait mode",
   and that it can wait. A phone's tab bar has More as its first tab (D725); this puts it last.
   It amends D725's placing, so it is recorded as a new decision when built. To settle then:
   whether the drawer More opens comes in from the right as well.

21. **Watch Together and a cast as the overlay other screens have: a design cycle.** The owner,
   2026-12-15, asked about "Watch together" beside Play during a cast (VQ498 step 2) and Watch
   Together's button on the cast's remote (item 18): "I'm not sure about the watch together and
   cast stuff. I think probably it would be best to have them as the same overlay you get on
   other screens, with the actual watch together or cast page showing the remaining controls (if
   any). But I'd need to see some examples first, so we can do that as a design cycle." Not
   started. It begins with examples for the owner to look at
   ([design-cycle.md](../../standards/design-cycle.md)), and it answers item 18 and VQ498 step
   2, which stay open until then.

22. **The overlay leaves at once when playback resumes.** The owner, 2026-12-15, for later: "I
   think that when resuming playback, the overlay should disappear immediately." Not started. To
   read first: how long the controls over the film stay after Play is pressed now and what
   decided that wait, and whether it holds for every way of resuming (the button, a tap on the
   film, a key, a remote).
23. **What a relayed voice call says of itself is partly wrong.** Seen in the walk of D727 on the
    Pixel and the iPhone on staging (2026-12-15, sessions 1 and 10), not started; causes not
    looked for. (a) A `voiceMeasured` line read zero in every value while the relay's own record
    and the receiving phone counted some 470 packets of voice arriving; whether a call never made
    again reads right was not compared. The other direction, walked later the same day once the
    iPhone took a real tap on Talk: the Pixel counted 239 packets and 18 kB of the iPhone's voice
    through the relay in some 25 s, and its own count of the sound's energy stayed zero, so
    whether it was heard is for an ear to say. (b) In each session one side's `voiceMeasured` line said
    `path=direct` for a call the relay carried. (c) The account of session 1 listed both its
    pairs as in progress beside an ICE state of connected; session 10's named the pair that
    succeeded. (d) D727 §2's memory is kept by the partner's device id, which changes with each
    session, so the second session waited its 3 s again. The owner, 2026-12-15, on what should remember it: not the page, a person or a
    device, since the fact is of two networks; "Can't we have a cache of facts server-side,
    saying 'connections between these networks requires a relay', which expires after a time?
    When connected clients together would form that relay-requiring connection, the core could
    tell them." And of its worth: "I'm not really that concerned over the 3s setup time, since
    people are unlikely to notice it unless it's happening all the time." So it waits for the
    accounts of D727 §5 to show relayed pairs repeating. To read first when it is taken up:
    whether the core sees each client's public address on every path it is reached by (one
    reached through the relay may show the relay's), else what names a network to it; how a
    fact is keyed without an address being kept (D727 §5 keeps none); and how long one lasts. The owner, later the same day: a fact might last "maybe a day? or 3 days? Not sure. Since a
    direct connection is always tried, a long timeout isn't so much of a problem", and "This
    could also be used to identify relay-requiring connections between the core and the client
    for video." For the second, to read first: a device's connection to its core keeps its own
    memory for the page's life (`rungNeededHere`, `rtc-ladder.ts`), and a device that needs the
    relay to reach its core at all cannot be told by that core before it has reached it, so who
    tells it (the discovery, which answers first, or the device's own storage) is part of the
    question. Sound from the iPhone to the Pixel
    through the relay was not tried: Safari's microphone prompt needs a real tap, and the
    iPhone's WebDriverAgent signature has lapsed.

## Next batch: installed web apps on other platforms (the owner, 2026-12-15)

The owner: "One thing for a later batch: I want to explore supporting PWAs on other platforms."
An exploration, not ordered: which platforms beside the ones the installed client runs on now
(D715) can install it, and what each lacks.

## The navigation's second pass (the owner, 2026-12-15, ordered for the night)

The owner, on going to bed: "Continue with whatever you can tonight, with whatever batching works
best. I have some other changes I want regarding the UI revamp". Ordered, so built now and not
filed for a later batch; each in the owner's words:

1. "Rename 'Admin' to 'Server'."
2. "The '>>' button opens the wide rail, which is fine. On the wide rail, remove '<<' and make the
   Orpheum logo tappable, bringing you to the about page. Later, we'll make that a general info
   page about Orpheum with important links, followed by what's in the about section now." The
   info page is for later, not ordered.
3. "The phone view should show the same rail widget as the desktop (right now it has a bespoke
   rail), as a popup from the 'More' button (like it does now), but with the 'More' button on
   the far right instead of left." This takes in item 20 of the batch above.
4. "Libraries shouldn't be editable from the popup. Instead make an edit button at the top that
   brings you to a library edit page where you can set the ordering, hide from the home page,
   etc."
5. "rename 'n things need attention' to 'n issues'. Then the expanded rail can be made thinner
   since the orpheum logo can start at the same point as the icons now that the '<<' button will
   be gone."

Also decided the same evening, of D723's first slice: the count of what needs an admin is the
server's to work out ("Agreed. The server should be the one to compute it."): the answer of what
needs attention carries the total the shell's read does, and the client reads it, summing for
itself only an older server's answer.

What the lead chose where the words were silent is listed under each as it is built, for the
owner to overrule.

**Built, items 1, 2 and 5 (2026-12-15, on main, `make check` passed; not on staging):** the place
reads Server in the rail, the open panel and the phone's drawer; the open rail has no "<<", its
wordmark is a link named "About Orpheum" that closes the panel, and focus lands on it at opening;
the count reads "n issues" or "1 issue"; the open rail went from 280px to 208px (13rem), the
wordmark setting the width, a library's name getting some 110px before its ellipsis. What the lead
and the agent chose where the words were silent, for the owner to overrule:

- The address stays `/admin`; only the word changed. The television's navigation has no such place.
- With "<<" gone the open rail closes at Escape, at Back, at a press outside it and at any choice,
  as it did; the phone's drawer shares the panel, so it lost the button too.
- The libraries list beside the rail keeps its 280px; only the open rail narrowed, by a width of
  its own.
- A library's name is cut at about 110px on the open rail: narrow, if the owner's libraries have
  long names; the width is one value to raise.

**Built, item 3 (2026-12-15, on main; its lint, unit and browser tests passed, the whole gate runs
with the batch):** on a phone More is the last tab, at the far right, and opens the rail's own
panel from the right edge, down to the bar of tabs: the wordmark leading to About at its top, the
same places in the same order, who is signed in at its foot. What the phone's own panel had and the
rail's lacks, and where each went, for the owner to overrule:

- Account is reached through Manage, and About through the wordmark.
- Switch household and Sign out are on "Switch user or sign out", from the row of who is signed in;
  the two tests of the phone's own Switch household row went with the row (`Test-Weakened:`).
- This device, the UI gallery and Report a problem stay under Manage.

**Also built the same night:** the answer of what needs an admin carries the server's total (D723
§7), and the client starts from the first read a page's start hands it (D723 §2, §6), which weighs
1 kB on each of the three page-size ceilings, raised with the reason in the test.

**Built, item 4 (2026-12-15, on main and staging):** the libraries list only leads to libraries: no
row menu, no drag, no hint. At its head is Edit ("Edit your libraries" to a screen reader), which
opens the page Your libraries at `/your-libraries`, framed as the person's other pages are. Each
row there is the library's icon, name and kind in words, a Show on Home switch and the "…" of
moves; ordering is by drag, by a finger's hold and carry, by the keys after Move and by the named
moves, across the line of favorites as before. What was chosen where the words were silent, for
the owner to overrule:

- "Hide from the home page" is the Show on Home each library's settings dialog already had; the
  dialog keeps its own, and the switch applies at once, with no Save.
- The page is reached by the list's Edit alone, with Manage marked as where one is; it has no row
  under Manage.
- The line between the favorites and the rest reads "Only in Libraries"; the kinds read Films,
  Series and Other videos; the page's words of explanation are the agent's.
- The move keys listen on the whole page while a row is carried, since a press does not focus a
  row on Safari.
- Owed: the verification queue's entries that walk moving a row in the list describe the old
  place, and no device has walked the page.

**D723 measured on staging (the Pixel, through the public name, Home reloaded four times):** one
start request of some 350 ms, and none for who is signed in, Home or the sessions; first content
at about 0.4 s and Home's largest paint at about 1.3 s.

### After the night (the owner, 2026-12-16)

- "'About' should be its own page, not under manage." Built: About is no row of Manage's list and
  stands in no frame; at it, no place of the rail is marked. It is reached by the open rail's
  wordmark and a phone's panel's (item 2), and by its address. This amends D722 §10's list of the
  person's own rows. A closed rail has no way to it but opening the rail first.
- "under Manage, 'Account' should be 'Your account'". Built: the row of Manage's list says what
  its page's heading does. A television's panel and tab still say Account: the words were of
  Manage, and a television frames no Manage.
- "Use this for the server icon" (an upload: a storage box of four bays, a status light, two feet).
  Built: Server's row in the rail and the panel draws it in place of the gear it kept from the name
  Manage. The listing tools' gear is another icon and stays. A television draws no icon for Server.

### The design cycle of 2026-12-16 (the owner's looks, judged on staging)

- "The 'Attention' link on the rail should be moved under 'Server' as 'Needs attention'. When there
  are issues, the 'Server' icon on the rail should have a small ! icon badge on the top-right."
  Built: the rail and the panel have no Attention place; Needs attention is the first row of
  Server's list, always listed, with the count of what needs the admin beside its name while there
  is any; Server's icon carries a "!" at its top right while anything does, and its name says so to
  a screen reader. This amends D722 §8, which made Attention a place of its own.
- "Actually it should always go to needs attention." Built: Server opens Needs attention, whether
  or not anything needs the admin; on a phone Server still opens its list alone.
- "'Your libraries' ... should be called 'Library ordering', and should also have its own entry
  under 'Manage'". Built: the page's heading and Manage's new row say Library ordering. The list's
  Edit button still says "Edit your libraries" to a screen reader: open with the owner.
- "The 'Your favorites stand in the menu...' part should be changed to say 'Drag to reorder'
  instead", with "two line separators: 'Show in side bar' and 'Only in libraries'". Built: the
  page's explaining line says Drag to reorder; a line over the favorites says Show in side bar, and
  the line under them Only in libraries. The hint for the keys shows only once a row is moved by
  them.
- "The 'Switch user or sign out' page should have the same alignment as the 'About' page. Put more
  space between the user name and the buttons." Built.
- "I don't see the staging household next to the avatar": a page learned its household only from a
  household sign-in's hand-off, so one reached by a link, or from a session kept before, said
  none. Built: the shell's first read carries the realm the server is found by (`household`), and
  the navigation says it where the sign-in gave none. This shows the household at the local address
  too, which amends the owner's answer of 12-15 (the name alone there): open with the owner.
- "The phone is still showing extra things in the rail." Built: a phone's panel has no own rows
  under Manage; its Manage opens the list of the person's own pages alone, as Server does, each
  page with "‹ Manage" over it.
- "On the phone, it only shows two favorites even if there's room." The panel is one component, but
  a phone's was handed the tabs' places. Built: a phone's panel lists the favorites by the rail's
  rule, as many as its own height has room for, five at most. The tabs keep their two.
- "When the phone is sideways, the username widget is floating, not part of the rail." Built: who
  is signed in is the panel's last row and scrolls with it; it no longer stays over the rows in a
  short window. Not seen on a phone on its side.

Closed the same day at the owner's word. What the close-out found:

- **A short window is a phone's, whatever it is.** Manage's list stands alone in a window under
  500 px tall (phone-width.ts), which is how a phone on its side is told from a tablet. A Fire TV's
  page in Silk is 960 by 480, so it has the list alone too, with "‹ Manage" over each page, where
  it had the list beside the first page. It works by a remote's keys
  (input-pages.browser.test.tsx); whether a television's browser should have it is open with the
  owner.
- A television's Manage, which draws no frame, had stopped opening its first page in such a
  window; it opens it again (app-shell.tsx, useAdminFramed).

## The direction-key cycle (opened 2026-12-16)

The owner's answers to what the last cycle left open (2026-12-16): the household showing at the
local address too is wanted; the Edit button's label and Needs attention's row, always listed and
first, are fine; Manage's Library ordering row gets no icon of its own; the landscape phone is "as
good as we can get it"; a window under 500 px tall counting as a phone, which a Fire TV's Silk page
is, stays ("Leave it as is.").

The cycle's first look (the owner, 2026-12-16: the television is "showing 'This device' and
'Account' rather than the same things the other devices do", and its closed rail's items "look
off-center because there's too much padding on the left"), built and on staging, uncommitted:

- A television's rail and panel end as the other forms' do: Server for whoever has it, Manage, and
  who is signed in, in the panel with the household. Server's and Manage's pages stand in their
  frames on a television too. This amends D722 §11, which gave a television no Admin and no Manage
  list; the decision is owed at the cycle's close.
- The rail's items stand in its middle: 32 of 1920 from the left, where the handoff drew 48. The
  panel's rows start there too.
- Not walked with a remote yet: whether the direction keys move through a frame's list and page.
- For the owner: the panel's Update note for an admin ("where they administer") still stands,
  though Server's list now says the same on a television.

The second look (the owner, 2026-12-16), built and on staging, uncommitted:

- "A longer delay when moving left opens the expanded rail": making the page inert restyled every
  element of it. Timed in the browser tier over a page of 1,500 cards, opening took 22 ms in
  Chromium and 41 ms in Firefox, of which the inert mark alone was 10 and 27. A television's page
  is now hidden from what reads it aloud and not inert, its panel holding the arrows and its
  backdrop taking a press; opening then took one frame in both. Not timed on a television.
- The panel's wordmark is a link to About, as the rail's panel's, and the household is no longer
  under it, being beside who is signed in.
- What has focus in a television's navigation is drawn as where the person is: the raised ground
  and a bar at the left, white where the place's is the accent's, and no ring. Where the person is
  has its bar on the closed rail too. Where the browser asks for more contrast the ring stays.
- An icon is one size on the rail and in the panel: 24 of a Fire TV's 960.
- The Update note showed only for an admin while an update waited, so none was seen with the
  server current.

The third look (the owner, 2026-12-16), built and on staging, uncommitted:

- The panel's Update note is removed ("ok, remove the note"): Server's list says an update waits.
- On the closed rail the bar is at both sides of an item, where the person is and at focus.
- The panel's wordmark is as tall on a Fire TV's 960 as on any other device, 26, where the handoff
  drew 26 of 1920 ("still smaller than the others").
- The owner: "This feels a lot like there are different versions of the rail that don't share
  code." They are: `navigation-television.tsx` draws its own rail, foot and panel beside
  `navigation-rail.tsx`'s, sharing the panel's row, foot and wordmark and `navigation-rail.css`,
  and its stylesheet sets each size again as a share of the width. Proposed to the owner: one
  rail component for both, the television's differences being how it opens and its sizes' unit.

The owner's answer (2026-12-16): "yes. We'll do the direction-key walk in the next round after
this is closed", and, while it was built, "Also check the phone version of the rail. They all have
similar behaviors, and somewhat different presentation methods". Built, and the cycle closed (D729):

- `navigation-place-items.tsx` draws every form's items: Home, the favorites and Libraries for a
  rail, a phone's tabs and a television's rail, and a rail's foot for a desktop and a television.
  What differs between the forms is one table there: the item's class, whether its name shows, and
  whether Home is where the app's focus starts.
- `navigation-panel.tsx`'s places and foot are the panel's in all three; a television's panel keeps
  only its own box, which hears its keys.
- Each form's file keeps what is its own: how its parts open and close.
- Two things changed that a person may see. A television's rail has the two dividers a desktop's
  has, above Server and above who is signed in, as its panel had already. And a television's
  Server is marked while the person is at one of its pages: its places had no Admin, so nothing
  marked it.
- `navigation-television.css` still sets a television's sizes one by one as shares of the width.
  Not done: one set of size variables for both stylesheets.
- Next round: the direction-key walk with the owner.

The direction-key walk (the owner, 2026-12-16), built, on staging and the cycle closed (D730):

- A desktop's rail takes arrows as a television's does, and its focus is drawn the same way.
- An arrow leaving the navigation lands on the topmost poster, not the page's top controls.
- Only Left reaches the navigation's rail; Up and Down from a control never open it.
- A panel never stays open under focus on the page, and its closing never puts focus on the rail.
- An arrow between posters and the alphabet rail goes to the nearest in height, with the way back
  to the list's tools from the rail's first letter.
- The person's circle is marked on Switch user or sign out.
- A page chosen in the navigation takes focus, on a desktop as on a television.
- Awaiting the owner's word: a desktop's collapsed rail stays collapsed under arrows; Right from a
  rail item with nothing level with it goes to what the page remembers, else its arrival.
- Known and told: Tab into the alphabet rail goes to the focused poster's letter; Down from a
  grid's last row into the alphabet rail lands on its first letter.
- Next, at the owner's word: the audit of how the rails, the posters and the other pages differ
  between a television, a browser and a phone, and where their code repeats
  (docs/contributors/design/research/).

### After the audit of the forms (the owner, 2026-12-16)

The audit is docs/contributors/design/research/ui-form-differences-audit-2026-12-16.md. Of its
two questions the owner answered: "1: yes. 2: Let's see it in action on the tv, then I'll decide."

1. **Done, D731:** a desktop's and a phone's panel opens on the place the person is at and closes
   onto the page, the list of libraries opened from it closes back to it, and the browser's and a
   phone's Back closes what is open. The lead's reading in D731 §3 (a pointer's close moves nothing
   on the page) the owner agreed to, with D730's two (2026-12-16).
2. **Kept (the owner, 2026-12-16):** a library's page draws a blank poster for each entry whose
   page has not come ("feat(web): a library's page draws a blank poster for each entry whose page
   has not come"). The owner, after the look on the television: "The blank poster thing is useful,
   and improves performance on the TV. I even noticed it kicking in on the phone when I scrolled
   really fast."

3. **Done, D732 (the owner, 2026-12-16):** entering Server or Manage puts focus on its menu's
   first row; Select on a row, the one shown too, or Right moves it to the page.

**Ordered (the owner, 2026-12-16):** the audit's proposals 2 to 6, all of them, on the lead's
explanation: "Agreed with all, except the remaining duplication should be done now. Anything that
doesn't have a mechanical check on it will be missed by an LLM, so this would effectively never be
done." (A130.) The order: 2 with 4, then 3, then 5 page by page, then 6 as a pass of its own, each
with a check that fails if what it removed comes back.

- **2, done, D733:** a page that marks no arrival takes focus past a dangerous action and past the
  way up; Switch user's Sign out is marked dangerous.
- **4, done:** the rule that sized nothing in a library's page is removed, and the two comments
  naming Attention's row corrected.
- **3, done, D734:** the device's two answers are on the document's root and every stylesheet reads
  them; `device-on-root.test.ts` fails a stylesheet that asks the pointer or the width for itself.
- **5, done, D735:** the settings pages draw their head through `Page` and the one link up sets
  Back; `page-heads.test.ts` fails a heading or a way up written beside it. Four pages not yet on
  it are in `code-debt.md`.
- **6, done:** the navigation's behaviour is written once (the room for favorites, the press
  that closes, the memory of focus on the page, the answer to a command, the browser's Back) and
  `navigation-duplications.test.ts` fails any written again. So is its drawing (§4's 6 to 8): one
  component draws the places of a bar and of a panel, one frame the `nav` and the list of
  libraries, and the stylesheets say what two parts share in one rule naming both, a television
  setting its sizes as custom properties alone; the same test fails a second copy of each. The
  panel's Server row now says how much needs the admin (the audit's N8). The posters (§4's
  11): one drawing of the poster not yet here and one scroll of a row to a poster, so a season
  scrolled to stands clear of the row's fade (the audit's P6); `poster-duplications.test.ts`
  fails a second. The ring's room and what is left undrawn (9, 10) differ for a reason and are
  a row of `code-debt.md`. The pages (12, 14, 15): a frame's list is drawn by the panel's row's
  rules, the question Sign out asks is said once, and a setting's row and a key's are where
  focus arrives by one rule, so the keys' page arrives on its first key;
  `page-duplications.test.ts` fails a second of each.

### Next batch: whoever signs in as an admin administers, wherever they are (the owner, 2026-12-16)

The owner: "I don't think there's any point in restricting administration based on where you are.
It's just been a pain in the ass and I've always turned on the override. If someone logs in as
admin, they are an administrator. If they don't want that, they make a regular user for
themselves. Same security model as people logging in as root." Filed, not started: it ends the
home-network condition on administration and its override, and needs a decision naming what it
amends.

### Next batch: Trakt's production access (the owner, 2026-12-17)

A beta tester could not link Trakt: Trakt refused him, the app being in development, which serves
its owner and 16 people invited. The owner adds him as a tester on trakt.tv for now, and files for
later: "put in a task for later to get production access". Filed, not started: ask Trakt for
production access (what it asks is in trakt.md and research/trakt-support-2026-12-02.md: a
description, the privacy page, the attribution line, the users expected). A production app has
another client id, which ships in the source, so it reaches households only in a release; the lead
offered, not ordered, to take the id at run time so the switch needs none. The development
registration is deleted after 30 days unused (trakt.md: real use before 2027-01-03).

### Next batch: a signed-in guest moved to the next film is not told by whom (the owner, 2026-12-18)

Found by D740's slice 8b: when an action moves a Watch Together session on to the next film, a
signed-in guest's page follows without the action notice (slice 9) saying who did it; a link guest's
does. Older than the batch. The owner: file it. Filed, not started.

### Next batch: the core and the node each keep their own list of idle work (the owner, 2026-12-18)

Found while making idle work give way to a waiting listing: the core's `isIdleWork` (`internal/core/nodes/bump.go`, D739) names a look at
pixels and a trickplay that play did not ask for as idle work. The node decides the same thing again
from its makers' own constants (`probe.LookRunsIdle`, `trickplay.RunsIdle`). The two can drift: a
maker moved out of the idle class would still be treated as idle by the core. One way to do each job
(AGENTS.md rule 11): one list, which the other reads or is told over the wire. The owner: file it
for the next batch.

**Built** (2026-12-25): "refactor(nodeproto): one list of idle work, which the core and the node both read".

### The walk of D732–D735 on staging (the owner, 2026-12-18): what failed, fixed now

The owner walked D732–D735 on a desktop, a phone and the TV. Everything not listed behaved as decided.
The owner: fix these now. D751 records the three answers on the menu's focus.

1. Desktop: Left from a Manage or Server page goes to the menu's bottom row (D751 §1: to the row of
   the page shown).
2. Desktop: Down from Switch user, the rail's last row, jumps into the open page, onto a control that
   looks random. It should go nowhere.
3. Desktop: Up from a page's top control goes to the menu (D751 §2: nowhere); Down at the bottom
   already goes nowhere.
4. Desktop: focus on the menu's row of the page shown, the lighter one, is not drawn (D751 §3).
5. Desktop: Enter on "Sound timing test" in This device opens Sound timing with focus on the
   menu's "This device" row, not in the page (D732 §2).
6. Desktop: Continue watching's row arrows always show; Next up's and New films' show only under the
   mouse, as decided (D734 §3).
7. Phone: Account opened by its address, with nothing behind it, leaves the app at Back (D735 §3:
   it should go to the settings list).
   *Not a failure (the owner, 2026-12-18):* D367 §1 and §6 leave a phone's and a computer's Back to
   the browser's history, and only a television lays a page beneath one opened by its address.
   Asked whether phones should get it too, the owner kept D367. D735 §3 is a remote's and a
   keyboard's Back.
8. TV: Manage entered draws no focus; Down then draws it on the first row (D732 §1).
9. TV: Switch user draws no focus on arrival; the first arrow, whichever, draws it on "Switch
   household" (D733 §1).

### Later: a technical overview of how Orpheum is secured, for households (the owner, 2026-12-17)

A beta tester asked for one: "I would need a technical overview how this works. And I think others
would too. I need to feel I can trust that the technical implementation is secure." The owner: "This
is for later, though." Filed, not started: a document for households, not contributors, saying
what runs where, what the discovery at orpheum.dev holds and never sees (D297's away sign-in, whose
password stays on the device), how the connection from away is made and encrypted, and what leaves the
house and what does not. Its sources are the decisions and
`docs/contributors/design/`, written for a reader who runs servers but has not read them.

### Later: a whole OS for a dedicated Orpheum device (the owner, 2026-12-19)

The owner: *"Have a look at https://libreelec.tv/ . It might be worthwhile to offer a complete OS for
low-powered devices to use them as dedicated Orpheum systems."* The owner, the same day: *"I'm only
interested in it as a server appliance"*, and *"this is a distant plan, long after native clients.
I'm not even sure I'll go through with it."* What it would take and the devices people might use,
honestly assessed: [libreelec-appliance-2026-12-19.md](../research/libreelec-appliance-2026-12-19.md).
Information only; not ordered.

### Next batch: play-group-session's test file fails at teardown under load (found 2026-12-20)

Every test in `web/apps/web/src/play-group-session.test.tsx` passes, but now and then vitest fails the
file anyway with `EnvironmentTeardownError: Closing rpc while onUserConsoleLog was pending`. It happened
about 3 times in 20 runs of the file in parallel, and not at all when the file ran alone. Just before the
failure, React warns that "A suspended resource finished loading inside a test, but the event was not
wrapped in act(...)". That means one of the lazy screens is still loading when a test unmounts, and it
finishes after the file's environment has started closing. The console write that warning makes is the
"pending" call. The fix is to find which test leaves the lazy screen loading, and have it wait until the
screen has loaded (or unmount it inside `act`) before the test ends. Found during the check-pr batch of
the slow-test journal. It was not fixed then: it never failed in check-pr itself.

**Done (2026-12-26).** Logging each load of the session-ended pop-up's code showed two tests, "tells
a viewer the host ended the session" and "…idle for hours (D346)", unmount while that load is under
way; it finished during a later test. Both now wait for the pop-up, as the link guest's test beside
them did, and the register's entry F1 is gone.

### Next batch: a guest on Firefox for Android now and then hears no voice after Join (the owner, 2026-12-20)

The owner joined a Watch Together session by link on Firefox 162 for Android (Android 17, autoplay at
the default "Block audio only"). The Mac's voice reached the phone, but it was not heard until the
phone opened its mic or played the film. The phone's voice reports said `elementSuspended`: Web Audio
stayed suspended after Join, and Firefox did not refuse the voice's audio element (it was not
`elementRefused`, so no "Tap to hear" showed), yet nothing was heard through it. The Pixel (Android 12,
same Firefox, same setting) heard the voice at Join every time, and the owner's next two sessions
also did ("both times it just worked"). It is intermittent, and the cause is not known: the
mic and the film's playing both have Android give Firefox its audio focus, which points away from a
missing tap.

The next step is diagnostics, not a fix. `voiceMeasured` should record whether the page has had a tap
(`navigator.userActivation.hasBeenActive`) and whether the voice's element is playing or paused, so
the next time it happens the report shows the cause. Whether a "Tap to hear" should also show while
Web Audio stays suspended after Join is the owner's to decide once that is known.

### Next batch: two web tests time out only under the commit hook's load (found 2026-12-20)

Two tests, at their settleUntil's 12 s, failed in `make spot`'s run of about 170 related files at a
commit. Each passed alone and beside the heaviest test files, and in `make check`:

- `play-group-reports.test.tsx`, "reports a viewer's stall by the membership, and moves to the lower
  quality offered (D247 §2)": no stall report was heard. Its waits were widened twice on 12-17 and
  12-20, for the same load. This was fixed (flakes.md F11, removed with the fix), its cause in the
  test's stand-in server: it answered the reports in turn, the second with the lower quality, meant
  for the stall's. Under load the test's loop says playing before the interest is heard, a report
  more, which took that answer: the player moved before its stall, and the stall, on a page the
  move had left failed (`hasFailed`), was recorded by no report. A `playing` before the stall failed
  it 5 runs of 5. The server now answers the report by what it carries (`servedBy` takes an answer
  chosen by the request's body), the stall's alone with the lower quality.
- `loader-path-lost.test.tsx`, "waits out a discovery that never answers its first ask, and connects
  on the next (D551)": this was fixed, its cause found. D767 had the page ask with no Connect click,
  so the 15 s advance of the clock could come before the ask was out; the test now waits until the
  ask is out.

### Next batch: with no sound output, the player's sound routing throws (found 2026-12-20)

On staging, B7 was checked in the sandbox's WebKit, which has no sound device. There, pressing the
bar's ▶ threw an uncaught `IndexSizeError: Channel count exceeds maximum limit`, three times. The
Play page then opened and played. Loading the same Play page directly, with no press, threw nothing.
The cause is in `web/packages/player/src/gain.ts`'s `route`: it sets `destination.channelCount` to
`Math.max(maxChannelCount, channelCount)`. That is 2 when `maxChannelCount` is 0, so the setter
throws. The gain is then never routed. A computer with no sound output at all is the only case
known to reach this. The fix to propose is to raise the count only when `maxChannelCount` is above
it, with a test that fails without the fix.

**Fixed (2026-12-23):** the count is raised only when the maximum is above it ("fix(player): a
machine with no sound output routes its sound, its channel count never set past the maximum").

The same walk found that Playwright's Firefox 155 has Document picture-in-picture on a secure origin.
The bar's ▶ there opened the film's window, as in Chromium, and not the Play page. D766 §2 keys on
the capability, not the browser, so this is correct. The plan's "Firefox opens the Play page" holds
only for a Firefox without it.

### Next batch: a change to the probe re-reads only what it must (the owner, 2026-12-22)

A raise of the probe's version that concerns every file (D649) reads every file again, which spins
the library's disks for a change that may not need them. In the D784 §6 wire slice, `bitRateBps`
became `bitRateKbps` in the kept probe, and `probeShapeByVersion[5]` was re-recorded rather than
raised, because a raise would have re-probed the whole library. `library.DecodeProbe` reads the
older shape. The owner agreed a later batch builds both of the following, recorded as a decision
amending D535 and D649:

1. **The kept probe's shape has its own version.** A change in how the probe is spelled (a rename, a
   unit, a moved field) adds an upgrade step from the older shape, with a golden per shape, and never
   reads the file. A change in what is read still raises `ProbeVersion`.
   The probe's one version test splits into one test for each (built: D868 §1). The first step
   is this slice's bit rates.
2. **The node keeps ffprobe's raw output, compressed, beside the parsed probe.** A change to the
   parse re-reads the stored output. Only a change to how ffprobe runs (its flags, frame counting, a
   new FFmpeg) reads the media, scoped by its concerns. Files probed before this have no raw output
   until they are next read. Whether to fill them in by a slow pass at idle is the owner's call.

Not in the next release (the owner, 2026-12-22, agreeing the lead's proposal); the release after. That release already carries the D783
renames, compat v2 and migrations 0124–0126, and nothing in it needs this.

**Ordered (the owner, 2026-12-26), recorded as D868:** files probed before it are filled in by a slow
pass at idle (*"use a slow pass at idle"*). It ships in the release after v0.11.0, with D867.

### Next batch: a film whose picture is upright (the owner, 2026-12-22)

On a phone, full screen turns to landscape today, which the owner finds fine. Orpheum's code locks no
orientation, so the browser or the phone's own player does it. The one case the owner wants full
screen to stay upright is a film whose picture is itself upright, and its whole design is still to do:
its full screen, and its picture and controls on the Play page and the remote. Raised while answering
the "player's way back" fit report's P8, which this leaves alone: a landscape film has no upright full
screen to lay out. To design with the owner, not yet ordered.

### Next batch: a plan for when a provider stops working or ends our contract (the owner, 2026-12-23)

The owner: "I want a game plan document for when a provider we use ceases to work or terminates our
contract. I want alternative providers, inventories of things we'd need to move, and how to move
them. I also want a trigger every month to make an update of this document owed. This would go in
the ops repo." So: a document in orpheum-ops naming each provider the project depends on (Cloudflare's
DNS, Worker and Tunnel, the edge VPS, GitHub, the domain registrar, the subtitle and metadata
services, and whatever else the inventory finds), for each its alternatives, what lives there to
move, and the steps to move it. And a mechanical monthly reminder that its review is owed (a check,
never a "remember to", as the session-start token-audit notice is). Not yet ordered.

### Next batch: a pulsating "!" pill a person presses to see what is wrong (the owner, 2026-12-22)

Raised in answer to the gate audit's point 1: "In future we could maybe come up with a pulsating
"!" pill that they can press to see what's wrong." To design with the owner; not yet ordered.

### Next batch: a television's screen froze as its cast ended over an HDMI hand-over (the owner, 2026-12-23)

The owner: "Actually the TV didn't handle it well. The UI is now completely frozen up". The owner's
Fire TV (AFTSSS, Silk) had cast to Chrome on a Mac, and the Mac cast the film on to a Chromecast on
the same television. Evidence from the stick:

- At 08:17:06–09 UTC its log shows the HDMI link go down and up (a CEC routing change as the
  Chromecast took the input). At 08:17:10 the cast ended (its receiver silent, CastSilentAfter) and
  the television started its own playback again (cause castOver), which never reported playing.
- The page itself ran on: requestAnimationFrame at about 60 frames a second, key presses arriving
  and moving focus within the session sheet. But Silk's screen stayed on the old frame, and the
  owner switching inputs to the Chromecast and back did not bring it back.
- Its logcat repeats `eglGetFrameTimestampsANDROID error 3002 (EGL_BAD_ACCESS)` from Silk's GPU
  process; the lead's Fire TV shows none.
- A reload of the page (DevTools' Page.reload, with the owner's go) brought the screen back, the
  player paused where it stood.

Hypothesis, unconfirmed: a video started while the HDMI link renegotiates leaves Silk's GPU surface
broken. Not reproduced on the lead's stick; one search found no matching report (the nearest is
Amazon's "Handling HDMI Events"). Worth trying: hold a playback the page starts within a few seconds
of the page being hidden and shown again, or reload the player when it never reports playing.
Whether the television should resume at all when its receiver moved the film to another device is
the owner's question, raised with the fix to the Mac's lingering Stop casting here (2026-12-23).

### Next batch: a browser casting has no way to set the volume where the film plays (the owner, 2026-12-23)

**Decided (2026-12-24): D820**, the remote's 🔊 holds the film's level on every device.

The owner, after the revamp's retest: "When casting from a browser, there's no way to control
volume on the casted-to device." To fix after the release. Where the code stands, not yet
confirmed on a device: the film's level on the receiver is the Pad's alone (D548 §6, kept by D753:
`remote-pad.tsx`'s Volume down, Mute and Volume up, moving `chooseSound({kind: "channel"})`), and
the Pad is drawn by `phone-player.tsx` only; the remote's 🔊 (`cast-remote-choices.tsx`'s
`ReceiverSoundMenu`, D774 §12) holds the Voices ↔ Film slider only while others' voices are mixed,
and "never the film's level alone". So a computer's browser casting is offered no level at all.
A Chromecast's own level needs the Cast SDK's path (D548 §6). The design of where a computer's
volume for a castee stands is the owner's.

### Next batch: the revamp's points left unbuilt at its release (the owner, 2026-12-23)

The owner, of D773 §4–§5 and D774 §9–§10: "If not they can go in the next batch." Checked against
the code at the revamp's close (2026-12-23): D773 §5, a guest's own screen, is built (its Proven by).
Left: **D773 §4**, Name this screen (R22): a name per receiver the account keeps, asked once on the
first accepted cast to a screen with none. **D774 §9**, a computer's player fills the space above
the bar, the picture and its controls together. **D774 §10**, a phone held upright keeps the remote
view, its pad filling down to the bar. D774 §3 and §11 keep what is built and need nothing.

### Next batch: a receiver that casts the film onward leaves its sender out (the owner, 2026-12-23)

D809, decided at the release and left to this batch by the owner ("Next batch"). As built, a Mac
that took a television's cast and cast the film on to a Chromecast left the television to play the
film again itself about 20 s later (`CastSilentAfter`, `internal/core/together/cast.go`; the
sender's `castOver`), beside the Chromecast. D809: the television's cast ends as the Mac casts on,
the film back on it paused, and the television has no part in the onward cast after.

**Built** (2026-12-23, "feat(cast): a receiver that casts the film onward ends its sender's cast at
once, the film back there paused"): the receiver ends the cast it took as `receiverCastOnward`,
protocol 10. Owed: VQ542, the walk of the owner's own case, the television, a Mac's Chrome and a
Chromecast.

### Next batch: the pre-bash hook refuses a wait loop on `pgrep -f` (the owner, 2026-12-23)

A gate change, agreed by the owner ("ok sounds good"), so it carries their `Gate-Changed:` trailer.
Twice on 2026-12-23 a wait loop, `while kill -0 $(pgrep -f "<pattern>") …; do sleep 5; done`,
never ended: `pgrep -f` matched the loop's own `bash -c` command line, which holds the pattern.
The lead's cherry-pick waiter was one. The other was the "Guests skip intro and credits" agent's
wait for `make spot`, which outlived the agent by two hours; the stopped-agent sweep killed only
its `sleep` each time, not the loop. The hook is to refuse a command that waits on `pgrep -f`,
naming Monitor, or a wait on a pid the command itself started, as the route.

**Built** (2026-12-24): "build(hooks): the pre-bash hook refuses a loop that waits on pgrep -f".

### Next batch: a server restart starts a paused film playing again (the owner, 2026-12-24)

Found walking VQ553 on staging: the owner had a film's Play page open in Chrome, and the lead
restarted staging's core (09:15:15 UTC). The bar kept its way back, but the film, which was not
playing, started playing again as the server came back. A reconnect must leave the film as it
stood. The owner: "We'll put the fix for that in a later batch". Built (2026-12-24): neither reconnect path. The
core's restart failed the film's loads, the player rebuilt its media in place (hls.js
`recoverMediaError`), and the fresh `loadstart` had the start gate (`useStartsWithEnoughAhead`)
play the film without asking whether its person had paused it. The gate now holds off while the
person's pause stands ("fix(web): a film its person paused stays paused as its player rebuilds its
media, so a server restart no longer plays it"). Two edges left as they are: a pause pressed
before the gate's first start cancels the gate without a `pause` event, and AirPlay's hand-back
keeps its own paused rule in `ladder-playback.ts`.

### This release: a beta tester's casting feedback (2026-12-24)

A beta tester's four reports, with the owner's word on each:

1. **A Chromecast connected with nothing played showed only black**, so the TV looked off. The
   owner: in this release. Decided and built (2026-12-24): D821, "feat(cast): a Chromecast with
   nothing on it shows Orpheum's wordmark and that it waits for something to play"; VQ548.
2. **The remote's ✕ stopped the film and disconnected the Chromecast.** Intended (D446), but the
   owner (2026-12-24): *"The confirmation dialog I want in this release. Anything that would cause a
   cast to end should have a confirmation."* **Built** (2026-12-24): D822, "feat(web): every press that
   ends a running cast asks first, Stop casting? naming the screen", its confirm red ("fix(web): a
   confirm that ends a cast confirms by a red button"). Owed: VQ547.
3. **The bar at the foot changes height as a film is chosen**: the idle pill is `--size-bar-idle`
   (3rem) and a film's bar `--size-bar-desktop` (4rem), as the revamp drew them (tokens.css). A
   design choice, not a fault; the owner's to say whether the two should match.
4. **The cast stopped and did not restart**: the remote said "On this device" and Play played in the
   browser, while Chrome still said it was casting and the TV held a still frame with its subtitle;
   after Chrome's own Stop casting, Orpheum's cast button did nothing until a reload. **Built**
   (2026-12-24): D823 and D824, "fix(cast): a Chromecast that loses its cast's connection takes its
   film off, and a stalled film counts toward its idle close", "fix(cast): a Chromecast times its
   lost cast from the last it heard, and reads a stall by its film's clock" and "fix(web): a Cast
   request that fails sets the Cast context up afresh for the next press, and is logged"; D826, "fix(core):
   a guest receiver whose cast's connection closes cleanly ends its cast at once, stopped" (narrowed by
   "fix(core): only a guest receiver's page shut down, going away, ends its cast at once") and "fix(cast-receiver):
   a cast receiver pings every 5 s, so a dropped connection is noticed inside its cast's 20 s". Owed:
   VQ549 and VQ550. Item 3 stays the owner's to say, not in this release.

   **What his core's log showed (an excerpt he sent, 2026-12-23 15:01–15:02 UTC):** the Chromecast was
   at his parents' home, not on his server's network (the owner, 2026-12-24), so it reached the core
   over the internet, `path=punchedIpv4`, as expected. That link was failing: as the connection
   ended after 31.6 min it had a round trip of 238 ms, 8805 packets lost, 6 retransmission timeouts and
   a send window of 4.7 KB, and 222 MB had gone in all, about 0.9 Mbit/s. The data channel closed at
   15:02:24, the core ended the cast `receiverGone` with it, removed the guest receiver 11 s later and
   saw ICE fail at 15:02:38: the core's side in order. Three "Script error." reports from `/cast/` in
   the half-minute before carry nothing: an error thrown in a script of another origin is hidden,
   most likely the Cast framework's from gstatic, which sends no `Access-Control-Allow-Origin`, so
   `crossorigin` cannot unhide it. The stall is the link's; what the sender showed after it is what
   D823, D824 and D826 mend. Not read from the excerpt: which quality the receiver played over that
   link, and whether it stepped down as the link failed; the lines of his log for that playback
   would say.

### This release: a cast to a Fire TV with nothing playing ended itself after 20 s (found 2026-12-24)

Walking VQ547 from the test iPhone to the Fire TV stick: a cast with nothing playing reached the
stick's ready page, and 20 s after its Use the core ended it `receiverGone`, the stick going home,
with no press. The ready page says hello as a panel, as it plays nothing, and pings; the hub counted
a castee heard only by a playing role (D555 §3), so it never heard the ready page after the Use and
ended the cast at its silence deadline (`CastSilentAfter`). A serious bug of a cast's every start
with nothing chosen, so in this release.

**Built** (2026-12-24): "fix(core): a cast's ready page keeps its cast, the device it was sent to
heard by whatever it says". Each cast keeps the device it was sent to, and anything that device
says, signed in, counts as its castee heard; the remote is another device, and still keeps nothing
on. The ready page pings every 15 s, inside the 20 s. Owed: VQ547's ready-page leg, walked on the
stick.

### Next batch: a phone tab's current-tab bar at its foot, not its top (the owner, 2026-12-24)

On a phone, the short accent bar marking the current tab stands at the tab's top
(`navigation-tabs.css`, `.navigation__tab--current::before`, D722 §12), right under the now-playing
bar's foot, where it looks odd beside the bar's own edge (the owner's screenshot, 2026-12-24). The
owner: "Let's make the highlight come from the bottom instead". The bar moves to the tab's foot
(above the safe-area padding), its rounding flipped; the focus bar with it. Amends D722 §12: a new
decision.

**Built** (D827, 2026-12-24): "fix(web): a phone's current tab carries its bar at its foot, clear of the bar of what plays".

### Next batch: a poster an iPhone never shows, the core's redirect to its nearest size refused (found 2026-12-24)

On the test iPhone (Safari, staging), the bar's poster of one film stayed blank. That image's
portrait-m and portrait-l are never made, its source too small, so the core answered them with a 307
to portrait-s (D212 §5), and the followed request met a 401 every time: Safari carried no media
credential the core takes across the redirect (idiosyncrasies.md, "Safari on an iPhone met a 401 at
the end of the core's same-origin 307 to an image's nearest size"). The same portrait-s asked for
directly is answered. Every size an image cannot make was blank on an iPhone, wherever it was drawn.

The fix (D828): the core redirects no image. It answers a size not held with the nearest size's
bytes, marked `no-store`, and the service worker keeps only an answer marked `immutable`, so the
stand-in is never kept as the size asked for. VQ554 asks the iPhone.

### Next batch: a logo that is an SVG named `.png` is refused as no image (a beta tester, 2026-12-25)

A beta tester's agent read three refused images on his core (his items 7, 48 and 99; jobs 6649–6651,
each a clearlogo, kind `logo`): each file is an SVG saved with a `.png` extension. The bundled FFmpeg
(8.1.3) has no SVG decoder, so the node refuses each as "not an image FFmpeg reads: no picture in
it", and the refusal is reported although those films have other artwork. Not serious: nothing a
person sees is missing but the logo.

Proposed, the owner's to choose: the node knows an image's kind by its content, not its name, so an
SVG is told apart from a broken image; then either (a) an SVG logo is skipped quietly, as artwork it
does not take, or (b) it is rasterised to the logo's sizes (FFmpeg cannot: a new rasteriser would be
a dependency, the owner's decision), or (c) it is served as an SVG, sanitised. And a refused image is
not reported as a problem while the item has artwork of that kind from another source.

**The owner (2026-12-25): "Skip svg"**, option (a): no rasteriser, no new dependency. To build: the
node tells an SVG by its content and skips it, reported to no one but logged (the owner, 2026-12-25:
"It should still log the skip").

Built: "fix(artwork): an SVG named as any image is skipped, logged and reported to no one". The skip is
held as a refusal is, so it is not fetched again until a person's refresh asks; an SVG beside the
media is asked again once a scan sees its file after the skip, as any refused image there is.

### This release: a beta tester's Chromecast feedback (2026-12-25)

1. **His Chromecast's remote did nothing while a film was cast.** Built: "fix(cast-receiver): a Google
   TV remote works the cast film through CAF's media session"; VQ570 asks his device. The remote keeps
   working while the phone that cast sleeps (the Pixel locked 4+ min, on the Attic TV).
2. **The cast's card names no film.** The owner (2026-12-25), on sending the title and poster to
   Android's cast card and Google TV: "yes". **Built (2026-12-25), the title alone:** D851 §3; the
   poster is left for later (the owner: "leave the poster alone for now"). VQ572 asks a device.
3. **The cast notification's Stop is ignored.** The owner (2026-12-25) first said it should ask to
   confirm, as Orpheum's own presses that end a cast do (D822); told that every Cast app stops at
   once on the platform's Stop, chose that: *"Go with your recommendation"*. A Stop from outside
   Orpheum ends the cast at once, as its remote's stop would (D851 §2). **Built (2026-12-25):** VQ571 asks
   a device.
4. **Data saver and For testers are not on the cast's remote.** The owner (2026-12-25): they are
   about the device cast to. What is there now: the remote's ⚙ has Report a problem alone
   (cast-remote-choices.tsx, ReceiverMore); a receiver's start never says its network is limited
   (D769), so a cast always plays with no cap; its playback report carries its delivery, quality,
   link, sound and picture, not its frame timing. Proposed, the owner's to say:
   - **Data saver over the TV.** The remote's ⚙ opens the same Data saver pop-up, its switch "This
     network is limited" for the TV's network, not the phone's: kept by the core for the network it
     sees the TV at (D769 §3), so it holds for every device of the person's there; where that
     address names no network (a relayed TV), for this cast alone. The quality is the person's one
     quality for limited networks, as on every device (D769), so a change there changes it
     everywhere. The core applies it to the receiver's starts from what it remembers of the TV's
     network, and a change while the film plays is sent to the receiver, which keeps to the new cap
     from its next chunk, as a phone does.
   - **For testers over the TV.** The remote's ⚙ opens For testers with the TV's lines from its
     playback report: what it plays (its own file or converted), the quality and link in kbit/s, the
     tracks it plays; read-only. Frame timing is left out: the receiver would have to report it
     first.
   **Built (2026-12-25):** the owner chose each device's own quality (D850, amending D769 §1);
   Data saver on the remote is D850 §3 and §6 (VQ573), For testers D851 §1. The receiver's notes
   are logged at info (D851 §4).

### Play pressed while a Chromecast is still connecting plays in the browser (a beta tester, 2026-12-25; folded into the batch, D854)

The beta tester, on v0.10.0 from a desktop browser: *"Initially, it started playing in the browser
even though the cast was connected both according to the TV and the browser. But stopping the
playback and trying again worked."* His problem report (kept at /yoloai/cache/jim-report-3/, not in
the repository) shows, in UTC: his browser's playback of file 1973 started at 16:55:24.1, cause
`playPage`; the receiver signed in at 16:55:25.4 and the core made the cast at 16:55:25.6 with no
film; the browser played on for about ten seconds. He pressed Play again at 16:55:39, and at 16:55:44
the film moved onto the cast, cause `castOver`, and played there.

The likely cause: Play decides by whether a cast exists (`play-button.tsx`'s `actionOf`, from
`usePlayGoes().castTo`), and a cast exists only once the television's app has signed in, a second
or two after Chrome's Cast session is up and both ends say connected. `startChromecastConnecting`
knows a connection is under way, but only the player's own controls read it, not Play or the Play
page (`play-or-send-on.tsx`). A cast made with no film while the Play page plays here does not take
the playback over. Not confirmed: the page's cast log would show when the device was picked.

Not serious: a second press works. Proposed, the owner's to choose: Play pressed while a Chromecast
is connecting waits for it, saying so, and then sends the film; and a cast made with no film while
a Play page plays here takes that film over, as a cast started from the remote does.

### After v0.10.0: a proposal for withdrawing a release (the owner, 2026-12-25)

Asked whether a bad release can be unpublished, the lead answered no: the signed release record
only moves forward (the writer refuses an older release, a core a lower sequence), and the remedies
are a quick next release or a backup restored. The owner: *"After this release I want a proposal for
withdrawing a release. It's fine if it requires something that we build into next release. This
needs to be researched properly before a proposal is made, including consulting expert opinion."*
**Queued for after v0.10.0 ships.** The research covers The Update Framework (TUF) and its rollback
and freeze attacks, yanking elsewhere (PyPI's PEP 592, `cargo yank`, npm's deprecate and unpublish),
Sparkle's appcast, staged rollouts and halts on the app stores, and expert writing on withdrawal; it
fits the answer to the record's forward-only sequence and the 24-hour hold of security-updates.md
Part C. **Written (2026-12-25), after v0.10.0 shipped:**
[release-withdrawal-2026-12-25.md](../research/release-withdrawal-2026-12-25.md), its §6 the
owner's questions.

### Next release: the owner's picks from the after-release list (the owner, 2026-12-25)

The owner, of the 22-item list and the three questions left open: *"Whether the cast notification's
second line should show the year or series instead of the stream address: Show year or series.
Whether to drop data-saver quality levels that come out nearly the same size: No. A Look again entry
in the admin ⋮ menu: YEs. 1-5, and 7: Put them in. 6: Let's make it dependent upon the config
setting. Also, I want a plan built around the idea of making a safety & security view that shows the
important settings that impact security. It would be one of the top-level server admin menus. Also for
ops and paperwork, build any plans that haven't been built yet."*

In this release, **all built** (2026-12-25 and 26) and on staging; the release follows the owner's
go of 2026-12-26:
- **D855**, the cast notification's second line: a film's year, an episode's series.
- **D857**, Look again in an admin's ⋮ on a title's page.
- **D820**, the remote's 🔊 holds the film's level on every device.
- **D817**, Rename this screen from the cast's ⚙; nothing asks as a cast starts.
- **D818**, a page whose membership ended leaves; a poster stops asking. Reproduced on staging first.
- **A film in a window that fills the screen** (this file, 2026-12-14): built as D862 and D865,
  walked in each browser by the owner (VQ577, VQ578).
- **The core and the node's one list of idle work** (this file, 2026-12-18).
- **D856**, administering from away is the config's `admin_from_away`, allowed unless set false;
  since D860, a setting an admin changes on Network, and since D866 starting off.
- Item 7, the hook against a wait on `pgrep -f`, was already built on 2026-12-24.

Plans to write, the owner's to decide:
- **A safety & security view**, a top-level server admin page gathering the settings that bear on
  security. Written (2026-12-25): [safety-and-security-view.md](safety-and-security-view.md).
  **Deferred by the owner** (2026-12-25): it needs research and much design. The page is to edit each setting on it directly, not point to where it is set; some settings are not to be editable there; and some likely want better defaults. Its findings wait with it.
- **Ops and paperwork:** the provider plan (this file, 2026-12-23) with its monthly reminder, in
  orpheum-ops; the request for Trakt's production access (this file, 2026-12-17); the list of films
  the frame scan found, for the owner's eye (VQ493). Written (2026-12-25): the provider plan in
  orpheum-ops, providers.md, with the exact change to the session-start hook that makes its
  monthly review owed, for the lead to make (a gate file); the Trakt request,
  [trakt-production-access.md](trakt-production-access.md), with text to paste into Trakt's form
  and its open questions for the owner. The VQ493 list was already done:
  [woven-fields-found-2026-12-25.md](../research/woven-fields-found-2026-12-25.md).

Not taken: dropping data-saver rungs near the same size.

### This release: Android's cast panel greys out next and previous over a series (the owner, 2026-12-25)

The owner, casting an episode: "Android has its own view of the cast that's available through the
os. Unfortunately we don't have next and previous hooked up for when I'm watching a series. Any way
to do that?" Their screenshots show the Google Home app's "Now playing" panel with ⏮ and ⏭ greyed.

Why: the panel draws from the receiver's media status, and the receiver advertises only PAUSE and
SEEK (`setSupportedMediaCommands` in `web/apps/cast-receiver/src/caf.ts`) and takes only PLAY, PAUSE
and SEEK (`remoteCommands`). Proposed, the owner's to decide: over an episode, the receiver
advertises QUEUE_NEXT and QUEUE_PREV and takes them (CAF sends a QUEUE_UPDATE with a jump of ±1),
⏭ playing the next episode as Up next does (`up-next.ts`) and ⏮ the one before; over a film, both
stay grey. Unverified: whether Android enables the buttons from the commands alone or also wants
queue items in the status; a spike on a Chromecast settles it before the decision is recorded.

The owner, 2026-12-25: "yes put it in this release." The spike settled the question: the commands
alone enable the buttons, and a press arrives as a QUEUE_UPDATE (idiosyncrasies.md). Built as D858.

### Next batch: Watch Together status, links and devices (D867; the owner, 2026-12-26)

A session on production lost its voice after about an hour while the host's view still said
"Connected", and the guest was then shown only as "Away" (D867 gives the log's evidence). The owner
set out the model D867 records. Read against the code (2026-12-26), sorted by size:

**Already so:** one session per account (D867 §6); a host may wander, a guest may not, signed in or
not (`together-guest-hold.ts`, D787); a browser returning by its own link is the same person
(`play-join.tsx`, D267 §1); Remove ends the person's links and Invite makes a new one (§9).

**Small:**
- The pill's dialog's two lines (§11): new keys under *Cast to* (`cast-to.tsx`) and *Watching with*
  (`together-watching-with.tsx`), replacing `cast.none`'s instructions and `watchTogether.explain`
  where they say the same.
- The person dialog (§10, `together-people.tsx` `PersonDialog`): heading "name (host's name)";
  "Voice loudness" for Adjust volume, without Reset; "Show invite link"; Remove; no `relinkExplain`,
  no New link (`RelinkButton` and the server's `AnotherLinkFor` go, D311 §5).
- Status words (§1) in place of `presenceOf`'s "away"/"here", and the stale `isAway` comment (A151).

**Medium:**
- The leaving message on `pagehide` (§2): a new client message (a client protocol bump), and the core
  removing a member who left while keeping one whose connection was lost, with the time it was lost
  for "Connection lost · N min".
- "Can't hear them" (§3): a connected call's inbound audio read from the call's statistics, no audio
  for a few seconds being the signal, so "Connected" never stands over silence again.
- The pop-up (§3): the talking circle over the picture for a few seconds on poor, lost, can't hear,
  back and left.

**New:**
- A link reusable until the session ends (§4): `links.go` loses single use, expiry and the ending of a
  place's other links; `checkTogetherLink`, D780's spent hashes and VQ172(3) change with it.
- Moving a place by its link, and a signed-in guest's new device asking on opening (§5), the old
  device's pop-up naming what happened; the guest's casts follow, or a confirmation says they end
  (today `partHere` ends them, `CastMovedAway`).
- One host device at a time (§7, confirmed by the owner 2026-12-26; it reverses D771 §10 and D842 §1): the inactive pill,
  the take-over question, the old device's pop-up, its casts following, and the confirmation where a
  cast cannot.
- The last cast to a receiver winning (§8, confirmed by the owner 2026-12-26; it reverses D386 §1, where an Orpheum
  receiver refuses a second cast; the owner believed last-wins already the behaviour).

**The audit (2026-12-26) and the owner's answers (D867 §12)** change the sizes above:
- §2 becomes "closed, place kept": the core keeps a closed member as it keeps a lost one, and only
  Leave or Remove ends the place (`Hub.Leave` today ends their casts, `castsLeave`). `pagehide` is
  unreliable on iOS app switches and Android tab discards, and a WebSocket send inside it may never
  leave: a page closed so reads as lost, which is acceptable; cast receivers already close with 1001
  and are not people.
- §3's "can't hear them" reads the call's transport (candidate-pair bytes or STUN), not audio: a
  closed microphone sends nothing (`#closeMicrophone`), and DTX sends little in silence.
- §5 and §7 are core-model changes, not dialog work: a session belongs to its device (`ownDevice`,
  `hub.own`), so taking over moves it; `castsGoAlong` moves only the joining device's casts, and
  `moveTo` resets name and control (`links.go`), which §12 now keeps; the old device's "moved"
  pop-up gains Take back.
- §8 brings back D364's replacing cast and changes the wire (`ErrReceiving`, 409
  `receiving_a_cast`, `receivingDeviceIds`, `cast-to.tsx`'s "Showing another cast"); its tests change
  with `Test-Weakened` citing D867 §8.
- The links (§4) take `togetherLinkLifetimeSeconds` out (`registry_together.go`, `sections.go`,
  `lifetimes.go`, the locale labels) and change the users' safety pages (`safety-in-detail.md`,
  `safety.md`: "works once, expires after an hour").
- Every wire change refuses every older client (`OldestProtocolVersion == ProtocolVersion`), the Mac
  app and a separately deployed cast receiver included; `protocol-surface.json` is a gate baseline.
- Answered (§12): everyone sees "Connection poor" pop up; Show who's talking off hides the status
  pop-ups too; status follows the device the person joined on (the one holding voice), so a castee,
  which counts among their devices in `roster.go`, never keeps them "Watching".

**D867 §14 (the owner, 2026-12-26 evening), built in two parts after C3:**
- *Seat* (core and web): a signed-in guest in a session holds one seat; another of their devices
  signed in shows a screen offering to take it and nothing else; taking it moves their part there
  (`GuestHere`), only the old device told, and offered it back. It replaces a signed-in guest's
  "Joined elsewhere" and Move it here (D555), and the no-link Take back gap.
- *Host's other device and Take back* (web, little core): a host's other device shows no session (no
  "Together on ‹device›" pill) until a Watch Together action there, which asks "You have a session
  on ‹device›" with Host from here; declined, nothing happens. The question names the one cast that
  ends. Take back brings back the cast the move ended: an Orpheum receiver by itself, a Google Cast
  or AirPlay one by one press.

### Next batch: a signed-in guest's other device asks for the library at Home (the overnight walk, 2026-12-27)

On staging, lead-guest held a seat in lead-tests' session on the Pixel. Their desktop, signed in as
the same person, opened Home and fetched `/libraries`. The core refused it, because a guest reads no
library, and the page logged that as a failure. The person saw nothing wrong; only the log was
noisy. Home should not ask for the library on a device whose person reads none, or it should treat
that refusal as an empty library.

**Built (2026-12-29):** "fix(web): a device that may not browse reads no library, not a failed reading": a
refused reading of the libraries is none, since the shell asks before the device's rights are read.

### Next batch: a Local devices row's edge is below 3:1 (found 2026-12-28, the rows' look)

A pressable row in Local devices (local-devices.css) is bounded only by its 1px `--color-border` edge,
which is 1.3–1.7:1 against the sheet. ui.md rule 10 asks for 3:1 where an edge is a control's only
boundary, which `--color-control-edge` gives. The rows' new grounds (plans/local-devices.md §10) help,
at 1.1:1 and 1.3:1 against the sheet, but do not meet it. This is the owner's to decide: change the
edge to the control-edge token, or let the › and the ground count as the boundary.

### Next batch: signing up from an invite says nothing of the household (the owner, 2026-12-28)

A person who creates an account from an invite link is not told which household they are joining.
Nor are they told that they need its name to sign in. The sign-up should say both, for example on
the page that confirms the account.

**Built (2026-12-29):** "fix(web): an invitation's page says to keep the household's name, typed to
sign in". The page already named the household where the server is found by one (since 2026-12-04);
it now says to keep that name, typed to reach the server at sign-in. Said on the invitation's page,
since registering signs in at once and no page confirms the account; a server found by no name is
reached without one, and its page says nothing of it.

### Next batch: a Fire TV stick missing from the phone's Local devices after its screensaver (the torture walk, 2026-12-28)

On staging, the Pixel cast to a Chromecast while a Fire TV stick sat in Silk on Home, both signed in
as one person. The stick's screensaver came on and went off. Afterwards the stick's own sheet listed
the Pixel, but the Pixel's sheet left the stick out, even when reopened. Reloading the stick's page
brought it back. In the core's log, the stick's live connection was remade 2 s apart as it woke, and
a minute earlier the Pixel had moved its path to the core from HTTP to WebRTC. The Pixel lists
another device only where `sharingWith` judges the two on one network and the device has a tab in
front (`local_devices.go`), so one of those two judgements went stale. Ruled out: sending Silk
behind the home screen and back, which the Pixel follows at once, and the core's ordering of a hello
and a front message on one connection. Not reproduced since: the screensaver would not start on
command (Android refuses the permission) nor while a script polled the page. A test that drops a
device's connection while its tab goes behind and back, and one that moves a device's peer to
WebRTC, would tell which judgement it is.

Later the same evening it happened a second time. The stick went into its screensaver by itself
while the Pixel's page was being reloaded and its sheet reopened. Once the stick woke, its page was
visible again and its own sheet listed the Pixel, but the Pixel's open sheet still left the stick
out. A visibility event fired by hand on the stick did not change that. Reloading the Pixel's page
and reopening its sheet then listed the stick, so the core had it in front and on the Pixel's
network: the open sheet was the stale part, not the core. That rules out the network judgement, and
the WebRTC theory with it. The Pixel's reads over WebRTC and over HTTP both left the stick out
while it dreamt, and none of the Pixel's reported failures was a Local devices read.

Five later cycles, with the Pixel's page and the stick's recording every live "devices" message,
every Local devices answer, and every visibility change and front message, all worked. Each time the
stick dreamt or woke, the Pixel heard a devices message with the stick out of or back in front, read
Local devices again, and changed its list within a second. Three cycles had the Pixel left alone;
two had it reloaded and its sheet reopened three times while the stick dreamt.

The one thing that differed in the failing case is the Pixel's live connection. About once a minute
its WebRTC connection went disconnected "as the browser's network changed", and its live socket was
remade each time, often a new one connecting a tenth of a second before the old one dropped.
Candidates:

- a devices message sent on the socket being replaced, and never heard;
- a socket that opens again and is told devices identical to the stale list it had, so no read
  follows.

A test that replaces a page's live socket while another device goes in front would tell. So would a
read of Local devices whenever the live socket opens again.

**Built (2026-12-29), the cause found in the web's reads:** a read of a key begun again while one was
under way (`readAgain`, which each devices message starts, and a poll) did not join it, and whichever
answer landed last was kept. As the Pixel's path flapped, a slow read begun while the stick dreamt
could land after the newer one that listed it, and the open sheet kept the stale list. Now a read
overtaken by one begun after it gives that one's answer (`use-resource.ts`'s `newestOf`), in
"fix(web): a read of a list overtaken by a newer one no longer overwrites its answer".

### Next batch: a paused phone plays by itself when its person's shared session ends elsewhere (the torture walk, 2026-12-28)

Seen twice on staging, the second time on purpose:

1. A guest's phone (the Pixel) is paused on an episode, its Play page open.
2. The same person, on a desktop, joins another person's Watch Together session through a link. The
   session plays the same episode, further on.
3. The phone shows "Move here", as it should: its person is watching on another device.
4. The host ends the session for everyone. The desktop goes home and offers "Keep watching on your
   own".
5. Within four seconds the phone plays by itself, at the desktop's place (984 s, where it had stood
   paused at 1066 s), its sound on. Nobody pressed anything.

The core's log shows the phone's part. When the person joined, the phone's run in the person's own
session closed (`leaderGone`, `goneBecause=closed`), and the group stood paused with
`heldPlaying=false`. When the host ended the session, the phone's player attached again and became
the leader, then sent `played` at its old place. The group then played from the person's newer
place (`leaderPlays`).

A device that stood paused should not start playing; it might be in a pocket or a bag. What it
should do instead is the owner's call:

- keep offering "Move here";
- stand paused at the new place;
- stand paused at its own place.

A test: a Play page given up to another device while paused, whose person's session elsewhere then
ends, stays paused.

**Answered by the owner (D878):** every device offering Move here, or Take back, goes home when the
session ends; nothing plays by itself. Built in "fix(together): a guest's devices offering Move here
go home when the session ends".

### Next batch: `make check-pr` loses its checked mark after `yoloai apply` (found 2026-12-28)

A passing `make check-pr` records the commit it checked as `refs/orpheum/checked`, and the next run
starts from it (`scripts/branch_base.py`). `yoloai apply` gives every commit a new hash, so after an
apply the mark is no longer an ancestor of `HEAD`. Then `implicit()` falls through to `origin/main`,
644 commits behind on 2026-12-28, and refuses to run. The base had to be found by hand, as the
commit on `main` with the marked commit's subject, and named with `BASE=`.

A proposal: where the mark is not an ancestor, `branch_base.py` takes the commit on `HEAD`'s
history with the same patch id (`git patch-id`). That is the same commit, applied, so no subject
match is needed.

**Built, with the owner's go (2026-12-29):** "build(gates): check-pr finds its checked mark again
after yoloai apply, by patch id".
