# Scaling widgets across device types and screen sizes (2026-12-13)

The owner opened a design cycle on poster and text size with a research round: "how to scale
widgets on various device types and screen resolutions. I'll bet that it's not a linear
relationship." What they saw: a Fire TV's Silk reports 960x540 CSS px on a 1080p panel (device pixel
ratio 2) viewed across a room. A MacBook Air's Chrome is about 1470 CSS px wide at arm's length.
Both show 10 posters a row at the same setting, but on the TV the chrome looks bigger relative to
the posters. Posters below about 60% of default are hard to see, and caption text below about 80%
of its 14 px is hard to read. At 135% a TV shows 4 posters and one row, and a 65-inch TV at the
defaults showed a row and a half. The owner means to add a "posters per row" stepper (−, +,
Default) with limits partly set by screen pixels, plus a floor for caption text. That design is
theirs. This document gathers the evidence for it and proposes no final design.

- **Date:** 2026-12-13. Every source below was read on this date.
- **Requested by:** the owner, through the lead.
- **Scope:** legibility and visual angle; TV vendor guidance; what services and media servers do;
  scaling techniques and their WCAG limits; whether the relationship is linear; detecting the
  device class. No code changed.
- **Cache:** fetched pages and two source clones are in `/yoloai/cache/research-scaling/`.
- **Labels:** **[M]** measured fact (a study or a measurement); **[V]** vendor guidance or a
  standard, in its own words; **[P]** common practice (what shipped software does, read from its
  source or its documentation); **[I]** inference, mine; **[S]** second-hand (a forum, a search
  summary or a secondary write-up), not confirmed from a primary source.

The current mechanism: [tokens.css](../../../../web/apps/web/src/tokens.css),
[magnification.ts](../../../../web/apps/web/src/magnification.ts),
`input-mode.ts` (now [device-description.ts](../../../../web/apps/web/src/device-description.ts), D914) and the browse grid in
[browse.css](../../../../web/apps/web/src/browse.css). The decisions are D688, D692, D694, D695 and
D696 in [working-notes.md](../../decisions/working-notes.md).

## Summary

1. **The browser cannot see the viewer's visual angle.** It knows the CSS width and the device
   pixel ratio, but not the panel's size or the sitting distance [V]. At a fixed 960 CSS px, one
   CSS px on a 43-inch TV and on a 65-inch TV differ by 1.5 times in size, and so in angle at the
   same distance [I, arithmetic in §3]. No rule keyed only on what the page can read will be right
   on every TV.
2. **The 960 is the platform, not Silk.** Android and Fire TV lay out every TV on a 960x540 dp
   canvas, whatever the panel's resolution, and Chromium on Android maps one CSS px to one dp [V].
   Chromecast receivers report 1280x720 [S]. webOS and Tizen apps are authored at 1920x1080 or
   1280x720 [V]. So one TV can be 960, 1280 or 1920 CSS px wide depending on which software draws
   the page.
3. **Vendors size TV text far above desktop text in their own units**, but in CSS px at 960 the
   gap is smaller. tvOS body is 29 pt, minimum 23 pt, on a 1920 pt screen. Fire TV body is at least
   14 sp at 960 dp. webOS text is at least 20 px at 1920. Windows TV main text is at least 15
   effective px at 960 or 1280 [V]. At 960 CSS px these come to about 11.5 to 15 px, close to our
   14 px caption [I].
4. **Legibility is not linear.** Reading speed is flat across about a tenfold range of letter size
   above a critical print size of about 0.2 degrees of x-height, and falls steeply below it [M].
   Platforms now scale large text less than small text: Android 14 and iOS Dynamic Type both do
   [V]. A floor for small text matters more than any slope.
5. **Posters a row is set by width; text is set by angle.** Vendors and media servers give a TV 5
   to 7 posters a row (Android TV cards top out at 6; Jellyfin's TV layout is 6; tvOS grids allow
   up to 9; Kodi's wall shows about 6 at 1080 units) and a desktop 7 to 10 (Jellyfin) [V, P].
   Every product that offers a user control offers a poster size, not a text size: Plex Web's
   slider and Emby's Image Size [S].
6. **Why the TV chrome looks bigger.** Chrome is sized in CSS px and posters fill the width. On a
   960-wide page a fixed-size banner takes 1.5 times the share of the width it takes on a
   1470-wide page, while 10 posters take the same share of both [I, §3].
7. **Recommendation, the owner's to decide:** keep three scales apart. Posters a row comes from the
   CSS width, bounded and stepped by the person (the owner's stepper). Text has a floor in CSS px
   per device class that magnification never goes below. Chrome stays at the class's own size.
   Detect TV by user agent as now, and let a setting override the guess (§9, option B).

## 1. What earlier research already settles

- [ui-toolkit-2026-11-03.md](ui-toolkit-2026-11-03.md) §3.2, "Ten-foot figures", has the tvOS
  insets (60/80 pt), tvOS body 29 pt (minimum 23), Fire TV's inner 90% and body of at least 14 sp,
  and Xbox's six clicks. Its recommendation 8 is "ten-foot tokens, not ten-foot forks": a 5% safe
  area and body at least 24–28 px at 1080p. Not repeated here except where a number is used.
- [ui-design-practice-2026-10-05.md](ui-design-practice-2026-10-05.md) §2.2, "Poster grids,
  sizing and density", has Netflix's artwork at 82% of the focused size, Apple's tvOS grid table,
  Jellyfin's breakpoints, Plex's requested art size, Kodi's wall slot and what users say about
  density. §3.1 is the media-server table. This document adds the source-level numbers.
- [ui-audit-2026-11-04-inventory.md](ui-audit-2026-11-04-inventory.md) records the Fire TV's Silk
  page at 960x540 under Silk's own 120 px toolbar.
- [ui-competitors.md](ui-competitors.md) found no peer-reviewed study of ten-foot UI. This round
  found none either: the legibility numbers below come from reading research and from display
  standards, not from TV menus.
- D688 measured the 960x540 page: 100% gave 6 posters across, 90% gave 7, 80% gave 8, and 70% gave
  9 with the smallest text under 10 px. D696 narrowed magnification to posters and their captions
  and left the least caption size to this cycle.

## 2. Visual angle and legibility

**The CSS reference pixel is an angle.** "The reference pixel is the visual angle of one pixel on a
device with a device pixel density of 96dpi and a distance from the reader of an arm's length. For
a nominal arm's length of 28 inches, the visual angle is therefore about 0.0213 degrees. For
reading at arm's length, 1px thus corresponds to about 0.26 mm (1/96 inch)." The spec's own example:
a screen at 3.5 m should make 1 px about 1.3 mm. It also says that on screens the px is the anchor,
so physical units "may not match their physical measurements" [V]. Source:
<https://www.w3.org/TR/css-values-4/> (§ absolute lengths). 0.0213° is 1.28 arcminutes.

**Browsers do not honour that angle on TVs.** Media Queries 4 defines `resolution` as the density
of the output "taking into account the page zoom but assuming a scale factor of 1.0"; it is not a
physical size [V]. Source: <https://www.w3.org/TR/mediaqueries-4/>. No API reports panel size or
distance [I, from the absence of one in Media Queries 4, CSSOM View and UA Client Hints].

**Critical print size.** Legge and Bigelow (2011, J Vision 11(5):8) review reading studies:
reading speed is flat over a "fluent range" of about 0.2° to 2° of x-height, a tenfold range, and
falls steeply below a critical print size of about 0.15° to 0.3° (they place it near 0.2°, which is
1.4 mm of x-height at 40 cm) [M]. Source: <https://pmc.ncbi.nlm.nih.gov/articles/PMC3428264/>.
This is the nonlinearity the owner expects: above the critical size, bigger text buys nothing;
below it, small losses cost a lot.

**Character height for displays.** Human-factors guidance puts display character height at about
16 to 22 arcminutes (a common rule is 1/200 of the viewing distance, about 17 arcminutes) [S, a
secondary chapter found by search; the FAA HF-STD-001 primary was not read].

**Viewing distances.**

- Living-room TV: the BBC's R&D White Paper 287 (Noland and Truong, 2015, a survey of 2014
  households) found a median distance of 2.63 m, little changed from a 2004 survey [S: from a
  search summary; the PDF is cached as `bbc-whp287.pdf` but its text was not extracted].
- Fire TV designs for "10 or more feet away"; Apple says tvOS viewers are "often 8 feet or more"
  away [V]. Sources:
  <https://developer.amazon.com/docs/fire-tv/design-and-user-experience-guidelines.html>,
  <https://developer.apple.com/design/human-interface-guidelines/designing-for-tvos>.
- Phones: Bababekova et al. (2011, Optom Vis Sci 88(7):795) measured a mean of 36.2 cm for text
  messages and 32.2 cm for web pages [M]. Source: <https://pubmed.ncbi.nlm.nih.gov/21499163/>.
- Laptops and monitors: the spec's nominal 71 cm (28 in) [V]. 50 to 70 cm for a laptop is my
  assumption [I].

## 3. Device classes and the angle of one CSS px

**The arithmetic, shown once.** A panel W mm wide that reports C CSS px across has a CSS px of
s = W / C mm. At distance d mm one CSS px subtends 2·atan(s / 2d), which for these sizes is
s / d radians. Arcminutes = degrees × 60. For a 16:9 panel of diagonal D inches,
W = D × 25.4 × 16 / √(16² + 9²) mm. Example: a 55-inch panel is 1217.6 mm wide; at 960 CSS px,
s = 1.268 mm; at 2630 mm, 1.268 / 2630 rad = 0.0276° = 1.66 arcmin, 1.30 times the reference
pixel's 1.28 arcmin.

The x-height of a caption is taken as 0.52 em, typical of the system sans fonts [I]. 11.2 px is
the owner's "about 80% of 14 px".

| Device class | CSS width | dpr | Panel width | Distance | 1 CSS px | × reference | 14 px x-height | 11.2 px x-height |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Phone, 5.6 in | 392 | 2.75 | 62 mm | 34 cm | 1.60′ | 1.25 | 0.195° | 0.156° |
| Laptop, MacBook Air 13.6 in | 1470 | 2 | 290 mm | 50 cm | 1.35′ | 1.06 | 0.164° | 0.131° |
| Laptop, same | 1470 | 2 | 290 mm | 71 cm | 0.95′ | 0.75 | 0.116° | 0.093° |
| Monitor, 27 in | 2560 | 1 or 2 | 598 mm | 65 cm | 1.23′ | 0.96 | 0.150° | 0.120° |
| TV 43 in, Silk | 960 | 2 | 952 mm | 2.0 m | 1.70′ | 1.33 | 0.207° | 0.165° |
| TV 43 in, Silk | 960 | 2 | 952 mm | 2.63 m | 1.30′ | 1.01 | 0.157° | 0.126° |
| TV 55 in, Silk | 960 | 2 | 1218 mm | 2.63 m | 1.66′ | 1.30 | 0.201° | 0.161° |
| TV 55 in, Silk | 960 | 2 | 1218 mm | 3.5 m | 1.25′ | 0.97 | 0.151° | 0.121° |
| TV 65 in, Silk | 960 | 2 | 1439 mm | 2.63 m | 1.96′ | 1.53 | 0.238° | 0.190° |
| TV 55 in, Cast receiver | 1280 | 1.5 | 1218 mm | 2.63 m | 1.24′ | 0.97 | 0.151° | 0.121° |
| TV 55 in, webOS/Tizen app | 1920 | 1 | 1218 mm | 2.63 m | 0.83′ | 0.65 | 0.101° | 0.080° |

Panel sizes and distances are examples, not the owner's devices [I]. The phone and laptop
dimensions are nominal for their class [I].

What the table shows [I]:

- On Silk, the TV's CSS px is close to the reference pixel's angle, which is why the 960 canvas
  works at all: Android chose it so a dp would look about as big on a TV as on a phone.
- The same 960 page varies 1.5 times in angle between a 43-inch and a 65-inch panel at one
  distance, and as much again with distance. The page sees none of it.
- A 14 px caption sits at or just below the critical print size on every device in the table but
  the larger TVs; 11.2 px sits below it on all of them. That matches the owner's "under about 80%
  is hard to read": the floor is a property of the eye, roughly the same everywhere in CSS px,
  because the CSS px itself was designed to be roughly constant in angle.
- **The posters.** Ten posters a row take a tenth of the screen's width in angle. The 55-inch TV at
  2.63 m spans 26°, so a poster is about 2.6° wide. The laptop at 50 cm spans 32°, so a poster is
  about 3.2°. The chrome, sized in CSS px, is 1.2 times larger in angle on the TV (1.66′ against
  1.35′). The posters are about 20% smaller and the chrome about 20% bigger: the owner's
  observation, explained by arithmetic.
- A page that reports 1920 (webOS, Tizen apps) needs about 1.5 to 2 times the CSS px sizes of a
  960 page for the same look; that is why those vendors' minimums are 20 px.

### The owner's televisions (the owner, 2026-12-13)

The owner gave their three after reading this document; the arithmetic is the table's, each on a
960 CSS px page [I].

| Television | Panel width | Distance | 1 CSS px | × reference | Screen's width | 14 px x-height |
| --- | --- | --- | --- | --- | --- | --- |
| 32 in, the weak Fire TV stick | 708 mm | 2 m | 1.27′ | 0.99 | 20° | 0.154° |
| 55 in | 1218 mm | 3 to 4 m | 1.45′ to 1.09′ | 1.14 to 0.85 | 23° to 17° | 0.176° to 0.132° |
| 65 in | 1439 mm | 4 to 5 m | 1.29′ to 1.03′ | 1.01 to 0.81 | 20° to 16° | 0.156° to 0.125° |

What they change of the example rows above [I]:

- All three sit at or under the reference pixel's angle, and under the laptop's 1.35′ at 50 cm. On
  these televisions the chrome is not larger in angle than on the laptop; it is the same or a
  little smaller.
- The screen is 16° to 23° wide against the laptop's 32°. Ten posters a row are 1.6° to 2.3° each
  against 3.2°: the posters are a third to a half smaller in angle, and that, not larger chrome, is
  most of why the chrome looks big beside them. The same angle a poster has on the laptop at ten a
  row comes at five to seven a row on these televisions, the vendors' own range (§5).
- A 14 px caption is under the 0.2° threshold on all three, and at the far seats well under it. A
  floor chosen on the laptop is not enough for a television: the television's floor wants to be
  its own, and higher.

## 4. TV vendor guidance, and why 960, 1280 or 1920

| Platform | Layout canvas | Text guidance | Safe area | Grid or cards |
| --- | --- | --- | --- | --- |
| Android TV | "Always design at MDPI resolution at 960px * 540px", 1 px = 1 dp, assets for 1080p | Roboto, a 15-style type scale | 5% overscan: 48 dp sides, 27 dp top and bottom; "most modern TVs no longer have overscan issues" | 12 columns of 52 dp, 20 dp gutters; card widths 844, 412, 268, 196, 124 dp |
| Fire TV | "about 960 x 540 dp on every canvas" (xhdpi 320 for 1080p, tvdpi 213 for 720p) | body at least 14 sp | keep focus and text in the inner 90% | (none given) |
| Fire TV web apps | "The resolution for Amazon Fire TV apps is 1080p"; a 720p page fills it at `initial-scale=1.5` | | | |
| tvOS | 1920x1080 pt | Body 29 pt (min 23); Caption 1 25, Caption 2 23; Title 1 76 | 60 pt top and bottom, 80 pt sides | 2 to 9 columns: 860, 560, 410, 320, 260, 217, 184, 160 pt; 40 pt horizontal spacing |
| Windows / Xbox | 960x540 effective px for XAML (200%), 1280x720 for HTML (150%) | main text at least 15 epx, non-critical at least 12 epx | a TV-safe area | controls at least 32 epx tall; six clicks edge to edge |
| LG webOS | apps 1920x1080 (default) or 1280x720 | text at least 20 px at 1920, 14 px at 1280 | | buttons at least 75x75 px at 1920 |
| Samsung Tizen | 1920x1080 on UHD models, 1280x720 on FHD; a viewport meta width for others | | | |
| Chromecast receiver | 1280x720 | none in the design checklist | | images limited to 720p |
| Roku | not read (its pages need JavaScript and the fetch returned nothing) | | | |

All [V]. Sources:
<https://developer.android.com/design/ui/tv/guides/styles/layouts>,
<https://developer.android.com/design/ui/tv/guides/components/cards>,
<https://developer.android.com/design/ui/tv/guides/styles/typography>,
<https://developer.amazon.com/docs/fire-tv/display-and-layout.html>,
<https://developer.amazon.com/docs/fire-tv/design-and-user-experience-guidelines.html>,
<https://developer.amazon.com/docs/fire-tv/customizing-your-web-app.html>,
<https://developer.apple.com/design/human-interface-guidelines/typography>,
<https://developer.apple.com/design/human-interface-guidelines/layout>,
<https://learn.microsoft.com/en-us/windows/apps/design/devices/designing-for-tv>,
<https://webostv.developer.lge.com/distribute/app-self-checklist>,
<https://developer.samsung.com/smarttv/develop/guides/fundamentals/managing-screen-resolution.html>,
<https://developers.google.com/cast/docs/media>,
<https://developers.google.com/cast/docs/design_checklist/receiver>.

Notes on the table:

- The Android TV card widths: 124 × 6 + 20 × 5 = 844, so the smallest card is six to a row, not
  five as its label says. Android TV's own cards stop at **6 a row** in its content width [I from
  [V] numbers].
- Converted to CSS px on a 960 page [I]: tvOS body 29 pt of 1920 is 14.5 px, minimum 23 pt is
  11.5 px; webOS 20 px of 1920 is 10 px; Fire TV 14 sp is 14 px; Windows 15 epx is 15 px (or
  11.25 px if counted on the 1280 HTML canvas). Vendor TV body text, on our 960 page, is 10 to
  15 px. Ours is 16 px body and 14 px small text, at the top of that range.
- **Why the widths differ** [I, from [V] above]: Android-based TVs (Fire TV, Google TV, Android TV)
  report the dp canvas, 960x540, because Chromium on Android equates the CSS px with the dp; Silk's
  960 is the platform's, and an Android TV browser or WebView will report the same. Microsoft chose
  1280 for HTML apps on Xbox. The Cast receiver runs at 1280x720 whatever the output [S: community
  reports that `innerWidth` is 1280 even on a 1080p output and a viewport meta does not change it].
  webOS and Tizen hand web apps a 1920 or 1280 canvas set by the app or the model, with no dp
  layer, so their minimums are in raw 1080p pixels.
- Microsoft states the linear model outright: "As long as UI elements are appropriately sized for
  other devices, they will be appropriately sized for TV" [V]. It holds when the canvas is chosen
  so that a unit subtends about the same angle, which is what 960 and 1280 do.
- Whether Silk on a Fire TV honours a `<meta name="viewport" content="width=1920">` was not found
  in any source. Amazon documents `initial-scale` for its older web-app runtime only [V, S].

## 5. What services and media servers do

- **Jellyfin web** [P, source at commit 4e5fd39, cloned 2026-12-12]:
  - `src/styles/fonts.scss` sets the root font size to 93%, `.layout-tv` to 125% with the comment
    "Per WebOS and Tizen guidelines, fonts must be 20px minimum", and `.layout-mobile` to 90%. A
    whole-page root scale per class.
  - `card.scss` steps portrait cards by width in em: 3 a row on small screens, up through 4, 5, 6,
    7 and 8 to 10 a row at 131.25em (2100 px at 16 px).
  - In the TV layout portrait cards are 16.67% wide, **6 a row**, whatever the width.
  - `browser.js` takes TV from the user agent ('tv', 'viera', 'titanos', webOS, netcast); `silk`
    makes it mobile. `layoutManager.js` lets a saved "Display mode" setting (auto, desktop, mobile,
    TV) override detection.
- **Kodi, Estuary skin** [P, source at commit d1c9a25, cloned 2026-12-12]: authored in
  1920x1080 coordinates and scaled to the output. The wall view's poster item is 300x445 (about 6
  a row), poster view 317, focused 490. Fonts are 23 to 37 units at 1080. The user setting
  `lookandfeel.skinzoom` runs from −30% to +30% in steps of 2: a global, linear zoom.
- **Plex** [S, forums and search results]: Plex Web has a poster size slider beside the library's
  display mode; it is per view, and absent from the TV and Fire TV apps, which use a fixed grid.
  Users report it misbehaves at browser zoom other than 100%. The support article
  (<https://support.plex.tv/articles/200392126-using-the-library-view/>) refused the fetch.
- **Emby** [S, forum moderators]: an "Image Size" option in each user's display settings sets the
  default for that client, and each library view's menu overrides it. Per client, not per account.
  Source: <https://emby.media/community/topic/137223-picturesize-of-my-media-on-frontpage>.
- **Apple tvOS** [V]: the grid table above, 2 to 9 columns; the focused item grows.
- **Netflix** [S]: no primary source was found for the resolution its TV app lays out at, nor for
  posters a row on TV. Its 82% artwork figure is in ui-design-practice §2.2.

Pattern [I]: TV layouts fix posters a row at about 5 to 7 and size by width. Desktop layouts step
the count with the width. The user control, where there is one, sizes posters, not text, and is
bounded (Kodi ±30%; Plex and Emby a few discrete sizes).

## 6. Scaling techniques and their failure modes

| Technique | What it does | Fails when |
| --- | --- | --- |
| Root font size per class (Jellyfin's 125% on TV; ours before D696) | scales everything in rem together | chrome and posters grow together, so a TV loses rows; text and posters cannot be tuned apart (what D696 undid) |
| Viewport meta width or `initial-scale` | the browser scales the whole page | Silk's support is unknown; it fights the person's own zoom; Tizen and Fire TV web apps document it, Chromium on a phone ignores `user-scalable=no` |
| CSS `zoom` | scales an element's layout, Baseline since May 2024 | old engines on TVs may lack the standard behaviour; it compounds with rem [V, MDN <https://developer.mozilla.org/en-US/docs/Web/CSS/zoom>] |
| `transform: scale()` | scales the rendering without layout | the layout does not reflow; blurry text; overflow |
| Viewport units for text (`vw`) | text follows the window | fails WCAG 1.4.4 when it is the primary sizing method, since browser zoom cannot change it (failure F94) [V] |
| Fluid type, `clamp(min rem, rem + vw, max rem)` (Utopia) | interpolates between two sizes at two widths | a TV at 960 gets the small end, the opposite of what it needs; Utopia itself warns the bounds can cap user text zoom [V, <https://utopia.fyi/blog/clamp/>] |
| Container queries / auto-fill grid (`minmax(min, 1fr)`, ours) | count follows the space | count is set by a minimum width, so the person sets a size, not a count; jumps at each fit |
| Per-element scale variables (ours since D696) | posters and captions scale alone | each new scaled thing needs its own variable; a floor must be added by hand |

WCAG 2.2 limits [V], from the Understanding documents at <https://www.w3.org/WAI/WCAG22/>:

- **1.4.4 Resize Text (AA):** "text can be resized without assistive technology up to 200 percent
  without loss of content or functionality." Scaling is "primarily a user agent responsibility"; an
  on-page control that resizes all text up to 200% is a sufficient technique (G178). Our 50–200%
  stepper is poster magnification, not text resize, so browser zoom must still work [I].
- **1.4.10 Reflow (AA):** no two-dimensional scrolling at 320 CSS px wide, "equivalent to a
  starting viewport width of 1280 CSS pixels wide at 400% zoom." A grid that drops to 2 or 3 posters
  meets it; a fixed posters-a-row count that does not drop would not [I].
- **1.4.12 Text Spacing (AA):** content survives line height 1.5, paragraph spacing 2, letter
  spacing 0.12 and word spacing 0.16 times the font size. A caption clamped to two lines at a fixed
  height breaks under it [I].
- **2.5.8 Target Size Minimum (AA):** pointer targets at least 24 by 24 CSS px, or spaced so a
  24 px circle on each does not overlap another. **2.5.5 Target Size Enhanced (AAA):** 44 by 44.
  Our `--size-control` is 44 px. A poster shrunk to 50% stays far above 24 px [I].

## 7. Is the relationship linear?

- **Geometry is linear.** Angle is size over distance; doubling the distance needs twice the
  size [V, css-values-4].
- **The CSS px absorbs most of it by design.** Platforms choose a canvas (960, 1280) so one unit
  has about the reference angle at the expected distance. Within that design, a linear model works
  for chrome, as Microsoft says [V].
- **Legibility is not linear.** It is a threshold with a plateau: below about 0.2° of x-height
  reading slows sharply; above it, size buys little [M]. A floor, not a slope.
- **Platforms scale text nonlinearly.** Android 14: "large text doesn't scale at the same rate as
  smaller text", up to 200% [V] (<https://developer.android.com/about/versions/14/features>). iOS
  Dynamic Type takes Body from 14 to 40 pt across its sizes while Large Title goes only from 31 to
  52 [V, Apple typography tables]. tvOS body 29 against macOS 13 and iOS 17: TV text is 1.7 to 2.2
  times phone text in points, but a tvOS point is a 1080p pixel, so per unit of screen width it is
  close to phone size [I].
- **Posters are not text.** How many posters a row is a choice of density, set by width and by
  taste, and the products bound it rather than derive it [P].
- **The owner's numbers** fit a threshold [I]: posters stop being recognisable below about 60%
  (artwork about 80 px wide on a 960 page), and captions stop being readable below about 11 px,
  near the critical print size on most devices in §3.

So the answer [I]: the relationship between a device and the right size is piecewise. Linear in
the CSS px within a class, with a floor (text) and bounds (posters a row) that do not move with it,
and a factor between classes that the browser cannot measure (panel size and distance).

## 8. Detecting the device class

- **What the page can read** [V]: CSS width and height, `devicePixelRatio`, `(pointer: coarse)`,
  `(hover: hover)`, `prefers-reduced-motion`, and the user agent string.
- **User agent** [P]: Jellyfin and we both match TV markers in the UA (ours: Fire TV, Android TV,
  Google TV, CrKey, Tizen, Web0S/webOS, BRAVIA, SmartTV, HbbTV, AppleTV, in
  `input-mode.ts` (now [device-description.ts](../../../../web/apps/web/src/device-description.ts), D914)). Jellyfin treats `silk` as mobile,
  so it does not see a Fire TV's Silk as a TV unless the UA carries "tv" [P].
- **Client hints:** `Sec-CH-UA-Form-Factors` lists "Desktop", "Automotive", "Mobile", "Tablet",
  "XR", "EInk" and "Watch". There is no TV value [V]. Source:
  <https://wicg.github.io/ua-client-hints/>.
- **Width classes:** Android's window size classes are compact under 600 dp, medium 600–840,
  expanded 840–1200, large 1200–1600, extra-large 1600 and up [V]
  (<https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes>).
  A TV at 960 is "expanded", the same class as a small laptop window: width alone does not find a
  TV [I].
- **Pointer:** a TV with a remote reports no fine pointer and usually no coarse one; a phone
  reports coarse. Pointer and hover together separate mouse, touch and neither, but a TV and a
  game-pad laptop can look alike [I].
- **The escape hatch** [P]: Jellyfin's "Display mode" setting overrides the detected layout; Emby's
  image size and Kodi's zoom are per client. A per-device setting is the established answer to a
  wrong guess [I]. We already store magnification per device (`orpheum.magnification`, in our code).
- **What the page cannot know:** panel size, sitting distance, the person's eyesight, and whether a
  desktop browser is on a TV through an HDMI cable [I].

## 9. What this means for us

Each option below is weighed by its cost, what it fixes of the observations, and its risk on weak
hardware such as the Fire TV stick. None is a design; they are inputs to the owner's.

### Option A: one scale per device class (root size or viewport)

A per-class factor applied to the whole page: the root font size (Jellyfin's 125% on TV), a viewport
meta width, or CSS `zoom`.

- **Cost:** small; D688 built one, and D696 took it apart.
- **Fixes:** a TV can be made to look like a laptop in total; one knob.
- **Does not fix:** chrome and posters move together, so the TV's chrome still looks bigger relative
  to the posters (§3), and more posters means smaller text. This is the trouble D696 fixed.
- **Fire TV risk:** low for a root size; unknown for a viewport meta or `zoom` on Silk, which needs
  measuring. Any change to the root size relays out everything.

### Option B: three scales kept apart, with a count, a floor and bounds

Posters a row is the person's choice, stepped by the owner's stepper and bounded by the CSS width
(for example, the count whose poster would fall under a least width in CSS px is the most; the
count whose poster would exceed a most width is the least). The caption follows the poster but
never goes below a floor in CSS px per class (on the evidence, about 12 px; the owner's 11.2 px is
the edge). Chrome (banner, controls, body text) keeps its class size and does not follow the
stepper. The Default for each class comes from the vendor figures: about 6 a row on a TV, a count
that follows the width elsewhere.

- **Cost:** moderate: the grid takes a count instead of a minimum width, the caption needs a
  `max()` with its floor, and the bounds come from the width at layout time. Most of the parts are
  in place since D696.
- **Fixes:** posters and chrome stop moving together (the TV's chrome no longer grows with
  posters); captions can never fall below legibility; the owner's 60% and 80% become bounds
  instead of advice; WCAG 1.4.4 is untouched because text stays in rem.
- **Does not fix:** the 43-inch against 65-inch difference. The person corrects it with the
  stepper, once per device.
- **Fire TV risk:** low. A CSS grid with a fixed count (`repeat(n, 1fr)`) is cheaper to lay out
  than `auto-fill` with `minmax`; the count changes only on a press. Whether a larger Default (fewer
  posters, bigger artwork) costs image decode time on the stick is open (§10).

### Option C: a visual-angle model with a declared screen

The person tells the device its screen size and distance (or picks "TV across a room", "TV
close", "desk"), and the page sets one CSS px to a target angle, then lays out by angle.

- **Cost:** high: a setup question, a model, and every size computed from it. Few people know
  their distance.
- **Fixes:** the 43 against 65-inch difference in principle; the one option that does.
- **Does not fix:** eyesight differences; it replaces a stepper with a form, and the person still
  needs the stepper when the model is wrong.
- **Fire TV risk:** low at run time (a few variables); the risk is in the onboarding on a remote.

### Option D: fluid type and spacing by viewport width

`clamp()` interpolation between a small and a large width, as Utopia generates.

- **Cost:** moderate; a rewrite of the token scale.
- **Fixes:** smooth growth from phone to desktop.
- **Does not fix:** the TV, which reports a small width and needs larger sizes, the opposite of
  what width-fluid type gives; it fails F94 if `vw` is the main term without rem bounds.
- **Fire TV risk:** low; but it gets the TV wrong by construction.

### Recommendation (the owner's to decide)

Option B, with Option C's idea kept as a possible later "distance" preset should the stepper prove
not enough. B matches what the evidence says is nonlinear: a floor for text (legibility is a
threshold), bounds for posters a row (products bound density rather than derive it), and a linear
CSS px for chrome within a class (the platforms already chose canvases for it). It keeps the
person's control where every other product puts it, on poster size, and it leaves text zoom to the
browser as WCAG asks. Keep TV detection by user agent, add a per-device override of the class in
the same dialog, and measure the open points below before fixing the numbers.

## 10. What could not be established, and what to measure on the owner's devices

- **Silk and a viewport meta: measured, it honours it** [M] (the lead, on the Fire TV stick,
  2026-12-13). The page as served reads `innerWidth` 960 and `devicePixelRatio` 2. With the meta's
  content set to `width=1920`, and again to `width=device-width, initial-scale=0.5`, `innerWidth`
  and the document's width read 1920 at once. So a page can ask Silk for the panel's own pixels,
  and Option A's viewport route is open on it; what a 1920 page costs the stick to lay out and
  draw was not measured.
- **Other TV browsers' widths.** The 960 for any Android TV browser or WebView is my inference from
  the dp canvas; the Chromecast receiver's 1280 is community-reported. Read `innerWidth` on the
  Chromecast and on any other TV browser available.
- **The owner's distances and panels.** The table uses a 2.63 m median and example panels. The
  owner's sofa distance and the 65-inch TV's size give the real angles.
- **The caption floor in px.** The owner's 80% of 14 px was seen on one device; check it on the TV
  and the laptop with the same text, since the table predicts it differs by up to 1.3 times between
  them.
- **The font's x-height.** 0.52 em is assumed; measure the shipped font's.
- **Posters a row the owner likes per device**, at Default, to set the class Defaults.
- **Cost on the stick.** Layout time of a fixed-count grid against `auto-fill`, and image decode
  time for larger posters, on the Fire TV stick.
- **Roku's guidance**, which could not be read (its pages need JavaScript).
- **The BBC median distance** and the 16–22 arcminute character-height range rest on second-hand
  summaries; their primaries were not read.
- **Netflix's TV layout width** and posters a row: no primary source.
- **Plex's slider** bounds and the apps it ships in: forum evidence only.
