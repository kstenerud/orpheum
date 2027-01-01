> **ABOUTME:** Behaviour of platforms and tools Orpheum depends on but cannot change — browsers,
> hls.js, WebRTC, FFmpeg and codecs, the Linux kernel and its traffic shaping, Docker, SQLite and
> sqlc, Go, test and dev tooling — that is buggy, flaky, surprising or contrary to its own
> documentation, and what we do about each. Read it before diagnosing a platform problem; the
> symptom index maps what you see to an entry.

# Idiosyncrasies

Durable facts about **technology we depend on but cannot fix**, where it contradicts its docs,
behaves surprisingly, or forced a non-obvious workaround. The first reference when a browser, a
library or the kernel misbehaves (the owner, 2026-10-08, after the yoloAI document of the same kind).

**The inclusion test.** If every line of Orpheum's code were deleted, would the surprising behaviour
still exist in the tool? If yes, it belongs here; the entry documents the external constraint, not
our workaround. Our own bugs do not belong: they live in commit messages, decisions and
[agent-failures.md](agent-failures.md).

**How to use.** Scan the symptom index, then read the entry.

**When you suspect a new one, search for it before building on it** (the owner, 2026-10-08). Look up
the symptom and the error text online: the project's issue tracker and changelog, browser bug
trackers (Bugzilla, WebKit, Chromium), the spec, forums. Find whether others know it, what causes
it, which versions it affects, and what they tried and what worked. Someone else's diagnosis and
workaround can save hours of chasing ghosts, and a known bug may already have a fix to wait for or
a version to pin. Cite what you found as **[web]** evidence; a search that found nothing is worth a
line too, so the next agent does not repeat it.

**When you find a new one,** apply the inclusion test, add the entry under its technology with **Symptom**, **Cause** (say "unverified"
where it is), **What we do** (code paths or decision IDs) and **Evidence** (owner's test, staging,
measurement, source, or web), and add its row to the index, in the commit with the workaround.
Tags in Evidence: **[owner]** the owner's test, **[staging]**, **[measured]** here, **[source]** the
project's own code, **[web]** docs or issues only, **[doc]** documented but surprising.

Behaviour browsers differ on is designed for per browser, by feature detection, never by
User-Agent (D263; the User-Agent is logged only).

---

## Symptom index

| Symptom | Entry |
|---|---|
| A copied or encoded picture's run was refused "cut elsewhere", its raw file a second or more short of its chunk, and the chunk given up on; the film (RealMedia) had no picture for that second before the next chunk's keyframe. | [A picture timed by each frame's own length leaves a hole before a keyframe out of the chunk before it, where MP4 spans it](#a-picture-timed-by-each-frames-own-length-leaves-a-hole-before-a-keyframe-out-of-the-chunk-before-it-where-mp4-spans-it) |
| Buttons in a grid column at the right were drawn 0 px wide, each word on its own line, the main one a tall coloured bar. | [A query container is no wider than nothing to the layout around it, so an `auto` grid column holding one gets none](#a-query-container-is-no-wider-than-nothing-to-the-layout-around-it-so-an-auto-grid-column-holding-one-gets-none) |
| On an iPhone in Safari, a poster stayed blank, the core logging a 401 on the nearest size it redirected to. | [Safari on an iPhone met a 401 at the end of the core's same-origin 307 to an image's nearest size](#safari-on-an-iphone-met-a-401-at-the-end-of-the-cores-same-origin-307-to-an-images-nearest-size) |
| Back from a film in Firefox, Home stood 14 px lower in its window than it was left; its page was 14 px shorter while the rows above the window were skipped. | [Firefox drops a skipped scroll container's own padding from its height](#firefox-drops-a-skipped-scroll-containers-own-padding-from-its-height) |
| A copied H.264 picture played jittery, frames dropped, in Chrome or Firefox with plenty loaded ahead. | [A browser plays an H.264 picture coded as interlaced fields with frames dropped and judder, and never deinterlaces it](#a-browser-plays-an-h264-picture-coded-as-interlaced-fields-with-frames-dropped-and-judder-and-never-deinterlaces-it) |
| Chrome on a Mac gave up a film's own picture at a seek: the video errored, hls.js said `mediaSourceRequiresReset`, "The HTMLMediaElement.error attribute is not null". | [Chrome on a Mac errors the video on an H.264 picture coded as fields, where elsewhere it plays it with judder](#chrome-on-a-mac-errors-the-video-on-an-h264-picture-coded-as-fields-where-elsewhere-it-plays-it-with-judder) |
| On a phone upright, a row carried by a held finger snapped back as it crossed a line in its list, and the page scrolled or pulled to refresh. | [A touch whose element left the page tells the page nothing more, and the browser takes the gesture](#a-touch-whose-element-left-the-page-tells-the-page-nothing-more-and-the-browser-takes-the-gesture) |
| A mouse's wheel over a list's rows scrolled nothing; over the scroll bar beside them it scrolled. | [A scroll container with nothing to scroll holds the wheel](#a-scroll-container-with-nothing-to-scroll-holds-the-wheel) |
| A Document picture-in-picture window's X and its way back to the tab look alike to the page. | [Chrome tells a page no reason a Document picture-in-picture window went, but its way back to the tab brings the opener forward first](#chrome-tells-a-page-no-reason-a-document-picture-in-picture-window-went-but-its-way-back-to-the-tab-brings-the-opener-forward-first) |
| On an Android phone in Chrome, the player's ← "exits chrome": the film went to a small window over the home screen, the browser gone from sight. | [Chrome on Android's picture-in-picture takes the whole browser out to a floating window](#chrome-on-androids-picture-in-picture-takes-the-whole-browser-out-to-a-floating-window) |
| On an Android phone in Chrome, closing the film's picture-in-picture window from the home screen took the person back into the player. | [Chrome on Android tells a picture-in-picture window's close while the page is hidden, before it pauses the video](#chrome-on-android-tells-a-picture-in-picture-windows-close-while-the-page-is-hidden-before-it-pauses-the-video) |
| A fuzz failed "fuzzing process hung or terminated unexpectedly" with no message from the test. | [Go's fuzzing kills a worker whose one input runs 10 s, and the test's own failure message with it](#gos-fuzzing-kills-a-worker-whose-one-input-runs-10-s-and-the-tests-own-failure-message-with-it) |
| On an iPhone, in Chrome too, the Cast menu offers no Chromecast. | [No browser on iOS has Google's Cast sender](#no-browser-on-ios-has-googles-cast-sender) |
| On an NVENC node a run failed at once with exit status 234, "OpenEncodeSessionEx failed", while other runs played. | [A consumer NVIDIA card opens only a few NVENC sessions at once](#a-consumer-nvidia-card-opens-only-a-few-nvenc-sessions-at-once) |
| On an NVENC node a run decoded on the card took 3 s to its first picture, not half a second. | [scale_cuda compiles its kernel at every start unless CUDA_CACHE_PATH names a writable folder](#scale_cuda-compiles-its-kernel-at-every-start-unless-cuda_cache_path-names-a-writable-folder) |
| On a VAAPI node a quality run logged `decodedOn=cpu`, or ran twice, once failing at its first picture with "Impossible to convert between the formats". | [FFmpeg falls back to decoding on the CPU without a word when a VAAPI card cannot decode a picture](#ffmpeg-falls-back-to-decoding-on-the-cpu-without-a-word-when-a-vaapi-card-cannot-decode-a-picture) |
| Production stopped downloading posters a moment after it started: TMDB's image server "down", never back, though the host reached it. | [TMDB's CDN serves some images with no Content-Type](#tmdbs-cdn-serves-some-images-with-no-content-type) |
| A phone that cast was locked; the cast ended meanwhile; unlocked, the tray's Cast sign stayed blue until a reload. | [A phone's browser can hand back a page it said was left](#a-phones-browser-can-hand-back-a-page-it-said-was-left) |
| Back in the browser on a phone after another app: a moment of the page, about 7 s of black, then drawn again; a film page said a failure the app does not expect. | [A phone freezes a page in the background, and hands it back with its WebRTC connection still saying connected](#a-phone-freezes-a-page-in-the-background-and-hands-it-back-with-its-webrtc-connection-still-saying-connected) |
| On a phone in the player, about half the taps on the film paused it, though a touch's click was meant to do nothing there. | [Some mobile browsers give a tap's click a mouse's pointerType, or none](#some-mobile-browsers-give-a-taps-click-a-mouses-pointertype-or-none) |
| A jump to a DVD's middle made runs of a fraction of a second, then "cannot be converted"; it played from the start. | [A DVD title's clock can start again at 0 partway, and FFmpeg's program-stream seek then lands wrong](#a-dvd-titles-clock-can-start-again-at-0-partway-and-ffmpegs-program-stream-seek-then-lands-wrong) |
| In Safari, a text field left by a press on a button was told no `relatedTarget`: the button took no focus. | [Safari moves no focus to a pressed button](#safari-moves-no-focus-to-a-pressed-button) |
| A seek in a very long MP4 (file 15497, 45 h) waited 5–8 s before its first chunk. | [FFmpeg's MP4 demuxer parses the whole index at every open, and says a stream's bit rate from all of it](#ffmpegs-mp4-demuxer-parses-the-whole-index-at-every-open-and-says-a-streams-bit-rate-from-all-of-it) |
| A subtitle search said "Something went wrong on the server" with an OpenSubtitles login set. | [OpenSubtitles answers a wrong login with 400, not 401](#opensubtitles-answers-a-wrong-login-with-400-not-401) |
| AirPlay to the Mac played the English sound though the page played the Japanese one and asked for it; back on the iPhone it played English too. | [Apple's HLS player chooses its own sound over the master playlist's default](#apples-hls-player-chooses-its-own-sound-over-the-master-playlists-default) |
| After Stop AirPlay on the iPhone, the film's sound went on playing on the Mac; the next AirPlay played on the phone, its sound alone on the Mac. | [Safari on iOS keeps AirPlay's sound route after the page ends AirPlay, which only the person can end](#safari-on-ios-keeps-airplays-sound-route-after-the-page-ends-airplay-which-only-the-person-can-end) |
| Chrome's Cast picker listed no device; closed, the page said a failure the app does not expect. | [Chrome's Cast picker, closed having found no device, answers session_error, not cancel](#chromes-cast-picker-closed-having-found-no-device-answers-session_error-not-cancel) |
| OK on a Fire TV's "Up next" offer went to the title's page instead of playing the next episode. | [Silk leaves full screen a moment after its element is taken away and another put there in the same press](#silk-leaves-full-screen-a-moment-after-its-element-is-taken-away-and-another-put-there-in-the-same-press) |
| On the owner's Mac, in a window in the Mac's own full screen, Esc on the home page left full screen; on every other page it was Back. | [A Mac browser's window full screen is left by an Esc the page does not take](#a-mac-browsers-window-full-screen-is-left-by-an-esc-the-page-does-not-take) |
| On the owner's Mac, Safari in the Mac's own full screen was not judged full screen; Chrome and Firefox were. | [Safari's full screen on a Mac with a notch is short of the screen](#safaris-full-screen-on-a-mac-with-a-notch-is-short-of-the-screen) |
| In the Mac's own full screen, the film filled the window but Chrome and Firefox kept their address bars; Safari hid its own. | [Chrome and Firefox on a Mac keep their toolbars in the window's full screen unless told not to, and a page cannot hide them](#chrome-and-firefox-on-a-mac-keep-their-toolbars-in-the-windows-full-screen-unless-told-not-to-and-a-page-cannot-hide-them) |
| A film cast to Chrome or a Fire TV played muted, with no way to turn the sound on by remote, and out of full screen. | [A cast receiver is started by a message, so the browser gives it neither sound nor full screen](#a-cast-receiver-is-started-by-a-message-so-the-browser-gives-it-neither-sound-nor-full-screen) |
| A page said "The server could not be reached" after 40 s with the core there; its report said only "TypeError: Failed to fetch". | [A Response made from a stream that fails reads as "Failed to fetch" or an AbortError, never the stream's own error](#a-response-made-from-a-stream-that-fails-reads-as-failed-to-fetch-or-an-aborterror-never-the-streams-own-error) |
| Firefox on a Linux laptop never signed in to the production core ("can't reach the server from this network"); Chromium on it did. | [pion's UDP mux on every address gives several host candidates one socket, and a connection never chooses a pair](#pions-udp-mux-on-every-address-gives-several-host-candidates-one-socket-and-a-connection-never-chooses-a-pair) |
| A dialog closed on Escape left focus on the page's start, not on the button that opened it. | [A modal dialog removed from the page while open gives focus back to nothing](#a-modal-dialog-removed-from-the-page-while-open-gives-focus-back-to-nothing) |
| A Watch Together guest in full screen, after answering "Keep watching", could touch nothing on the screen. | [A modal dialog inside an element hidden with display none stays modal, drawn nowhere](#a-modal-dialog-inside-an-element-hidden-with-display-none-stays-modal-drawn-nowhere) |
| A name typed in a list's Sort and filter, then Escape, left the pop-up open and the name cleared. | [Escape in a search field with text clears it, and does not close the dialog around it](#escape-in-a-search-field-with-text-clears-it-and-does-not-close-the-dialog-around-it) |
| A film full screen in Chrome on a phone held upright stayed upright; Firefox turned it to landscape. | [Chrome on Android leaves a phone upright when a page goes full screen](#chrome-on-android-leaves-a-phone-upright-when-a-page-goes-full-screen) |
| On a phone held upright, the player's Report a problem showed for a moment and went, with the Settings menu it came from. | [A phone's keyboard turns the page's orientation to landscape](#a-phones-keyboard-turns-the-pages-orientation-to-landscape) |
| In TV Bro, a clicked text field's keyboard came up and went at once; Advanced settings asked its warning again. | [A phone's keyboard turns the page's orientation to landscape](#a-phones-keyboard-turns-the-pages-orientation-to-landscape) |
| Opening a drop-down mid-page scrolled the page up to its top first; closing it scrolled back to the button, not to where the page was. | [A modal dialog given position relative is laid out at the page's top, not the screen's](#a-modal-dialog-given-position-relative-is-laid-out-at-the-pages-top-not-the-screens) |
| In Firefox a click on a control drawn over the film opened no menu; the film popped out, its place saying "This video is playing in Picture-in-Picture mode". | [Firefox's picture-in-picture toggle takes a click through the page's own controls over a video](#firefoxs-picture-in-picture-toggle-takes-a-click-through-the-pages-own-controls-over-a-video) |
| On a Fire TV in Silk, Left and Right in an open drop-down left it open, focus on a place, where Chromium and Firefox close it. | [Silk on Fire TV: Left and Right in an open drop-down did not close it (unexplained)](#silk-on-fire-tv-left-and-right-in-an-open-drop-down-did-not-close-it-unexplained) |
| On a Fire TV in Silk, Back opened the navigation panel and a second Back, with no other key between, left the app for the page before it instead of asking "Leave Orpheum?". | [Chromium's Back skips an entry that pushed another with no press since a Back](#chromiums-back-skips-an-entry-that-pushed-another-with-no-press-since-a-back) |
| A game controller paired to a Fire TV moved Silk's pointer, its D-pad did nothing, and its right stick left Silk for the home screen. | [Fire TV keeps a game controller's D-pad and sticks from a page in Silk](#fire-tv-keeps-a-game-controllers-d-pad-and-sticks-from-a-page-in-silk) |
| On a Fire TV in Silk, the page said the browser was asking to reach devices on the network, and nothing asked. | [Silk on Fire TV leaves the local-network permission still to ask, and never asks](#silk-on-fire-tv-leaves-the-local-network-permission-still-to-ask-and-never-asks) |
| A Firefox browser test found the element it had just focused not `:focus-visible`, or its Enter clicked nothing; alone it passed. | [A page opening in Firefox takes the focus from the test frame opened before it](#a-page-opening-in-firefox-takes-the-focus-from-the-test-frame-opened-before-it) |
| In a loaded machine's Firefox, an Enter on a focused button did nothing: no click, no dialog opened. | [Firefox now and then drops the click of an Enter on a button](#firefox-now-and-then-drops-the-click-of-an-enter-on-a-button) |
| A Tab under load put focus on the overlay's button with no focus ring: not `:focus-visible` in Firefox. | [Firefox counts a script's focus as a key's only when focus was already shown](#firefox-counts-a-scripts-focus-as-a-keys-only-when-focus-was-already-shown) |
| In Firefox, focus on a short window's last rail item left its foot under the window's edge; Chromium scrolled to it. | [Firefox leaves a focused element that shows in part unscrolled](#firefox-leaves-a-focused-element-that-shows-in-part-unscrolled) |
| A Tab stopped on a tall dialog's body, focus drawn round nothing. | [A box that scrolls is a Tab stop of its own, in Chromium and Firefox](#a-box-that-scrolls-is-a-tab-stop-of-its-own-in-chromium-and-firefox) |
| The browser test file after one that went full screen could not size the window. | [A real full-screen window outlasts its test file](#a-real-full-screen-window-outlasts-its-test-file) |
| A browser test file's Play pages drew the top bar over an empty page and timed out, a different file each run, in either browser; each passed alone. | [A browser test file's tab and its storage outlive it, for the files after it in that tab](#a-browser-test-files-tab-and-its-storage-outlive-it-for-the-files-after-it-in-that-tab) |
| On a phone, a slow drag on the player's scrub bar lost the overlay from under the finger. | [Chrome on Android ends a touch drag on a range with pointerup, never pointercancel, and its seeks land only as the drag rests](#chrome-on-android-ends-a-touch-drag-on-a-range-with-pointerup-never-pointercancel-and-its-seeks-land-only-as-the-drag-rests) |
| On a Fire TV in Silk, OK in a text field an arrow had reached brought no keyboard up, and the page heard nothing. | [Silk on Fire TV keeps OK on a text field for itself, and opens no keyboard where inputmode is none](#silk-on-fire-tv-keeps-ok-on-a-text-field-for-itself-and-opens-no-keyboard-where-inputmode-is-none) |
| On a Fire TV in Silk, OK on a sign-in's checkbox signed in, as though Sign in had been pressed. | [Enter on a focused checkbox submits its form, and does not tick it](#enter-on-a-focused-checkbox-submits-its-form-and-does-not-tick-it) |
| On a Fire TV in Silk, holding OK on a cast's receiver took control back, as OK pressed twice. | [Silk on Fire TV sends a held OK's repeats as fresh presses, unmarked and with no key up](#silk-on-fire-tv-sends-a-held-oks-repeats-as-fresh-presses-unmarked-and-with-no-key-up) |
| On a Fire TV in Silk, holding Up left the page for Silk's own address bar and menu. | [Silk on Fire TV takes a held Up for its own address bar and menu](#silk-on-fire-tv-takes-a-held-up-for-its-own-address-bar-and-menu) |
| On a Fire TV in Silk, the remote's arrows moved a pointer and no arrow key reached the page; only play/pause did. | [Silk on Fire TV keeps the D-pad for its pointer unless its spatial navigation mode is on](#silk-on-fire-tv-keeps-the-d-pad-for-its-pointer-unless-its-spatial-navigation-mode-is-on) |
| On a Fire TV in Silk, a film with subtitles on stuttered: the player counted 2 to 14 dropped frames a minute, 1 with them off. | [Silk on a Fire TV stick drops frames under a full-picture canvas over a playing video](#silk-on-a-fire-tv-stick-drops-frames-under-a-full-picture-canvas-over-a-playing-video) |
| On a Fire TV in Silk, the dropped frames counted over one half minute of a 60 frames a second video differed tenfold between plays. | [A Fire TV stick's count of dropped frames means nothing for a video of 60 frames a second](#a-fire-tv-sticks-count-of-dropped-frames-means-nothing-for-a-video-of-60-frames-a-second) |
| On a Fire TV in Silk, a video of 30 frames a second lost 30 to 140 pictures of 900 in most plays, and none in others. | [Silk on a Fire TV stick drops pictures of a 30 frames a second video whose times are rounded to a millisecond](#silk-on-a-fire-tv-stick-drops-pictures-of-a-30-frames-a-second-video-whose-times-are-rounded-to-a-millisecond) |
| On a Fire TV in Silk, a film's own picture was refused as it was appended ("video SourceBuffer error. MediaSource readyState: ended"), and refused again when the player stepped back up to it 42 s later. | [Silk on a Fire TV stick refuses a film's own picture as it is appended, and hls.js keeps no memory of it the player's choosing reads](#silk-on-a-fire-tv-stick-refuses-a-films-own-picture-as-it-is-appended-and-hlsjs-keeps-no-memory-of-it-the-players-choosing-reads) |
| A caption lifted above the play page's controls lay on the scrub bar in Chrome and Firefox. | [No browser tried places a caption by its bottom edge](#no-browser-tried-places-a-caption-by-its-bottom-edge) |
| A TCL TV in TV Bro failed a film's HEVC picture: "Failed to execute 'appendBuffer' on 'SourceBuffer': The HTMLMediaElement.error attribute is not null". | [A TCL TV in TV Bro says it plays HEVC and fails to decode it](#a-tcl-tv-in-tv-bro-says-it-plays-hevc-and-fails-to-decode-it) |
| A TCL TV in TV Bro plays every film's sound about half a second after its picture, whatever the codec; YouTube there is in time. | [A TCL TV in TV Bro plays a page's sound about half a second late, and the browser cannot tell](#a-tcl-tv-in-tv-bro-plays-a-pages-sound-about-half-a-second-late-and-the-browser-cannot-tell) |
| On a TCL TV in TV Bro, opening Devices brought up the keyboard; Back put it away and it came up again. | [TV Bro brings up its keyboard for a field the page focuses, and says it is a desktop computer](#tv-bro-brings-up-its-keyboard-for-a-field-the-page-focuses-and-says-it-is-a-desktop-computer) |
| A run's raw file held 0 to 3.9 s where its chunk was 0 to 2 s, or a copied picture's first frame was shown at its decode time, once a filter lengthening the last packet was added. | [A second `setts` after an encode's moves the segment muxer's cuts, and a `setts` naming no times sets each shown time to its decode time](#a-second-setts-after-an-encodes-moves-the-segment-muxers-cuts-and-a-setts-naming-no-times-sets-each-shown-time-to-its-decode-time) |
| A read-through over a share that dropped mid-film was answered as complete, its loudness that of part of the film. | [FFmpeg whose input read fails part way exits 0 with an answer made of what it read](#ffmpeg-whose-input-read-fails-part-way-exits-0-with-an-answer-made-of-what-it-read) |
| A guest who opened her link from Telegram on an iPhone was told "This browser can't play from the server"; the same link in Safari played. | [An app's built-in browser on iOS runs no service worker](#an-apps-built-in-browser-on-ios-runs-no-service-worker) |
| A guest's link said "Can't reach the server from this network" while the core logged the connection held and ended at once, with no request. | [Firefox runs no service worker in a private window](#firefox-runs-no-service-worker-in-a-private-window) |
| On a phone's Firefox, a client origin's page sat at "Connecting" for minutes, its console clean; a private tab worked. | [uBlock Origin on Firefox for Android holds every request to the discovery's host, never answering](#ublock-origin-on-firefox-for-android-holds-every-request-to-the-discoverys-host-never-answering) |
| At a discovery's page at home, every request failed with "NetworkError when attempting to fetch resource." after a realm sign-in. | [Firefox fails a public page's requests to a LAN name until its local-network prompt is answered, and again after a grant not remembered](#firefox-fails-a-public-pages-requests-to-a-lan-name-until-its-local-network-prompt-is-answered-and-again-after-a-grant-not-remembered) |
| After the kill switch was on and off again, a fresh Chrome tab said "Can't reach the server from this network"; its registered worker had no fetch handler, and incognito worked. | [Cloudflare's Browser Cache TTL rewrites an origin's `no-cache` on a proxied page, and Chrome then served a kept kill worker to new registrations](#cloudflares-browser-cache-ttl-rewrites-an-origins-no-cache-on-a-proxied-page-and-chrome-then-served-a-kept-kill-worker-to-new-registrations) |
| A worker's `client.navigate(client.url)` loaded nothing and left the page under the worker; its next reload spent the hand-off again (401). | [A service worker's `Client.url` is the page's creation URL, so navigating a client to it can move only the fragment](#a-service-workers-clienturl-is-the-pages-creation-url-so-navigating-a-client-to-it-can-move-only-the-fragment) |
| `dig CAA` shows CAs nobody wrote beside the zone's own `issue ";"`. | [Cloudflare adds its own CAA records to any zone with CAA while Universal SSL is on](#cloudflare-adds-its-own-caa-records-to-any-zone-with-caa-while-universal-ssl-is-on) |
| Signing out on a Fire TV in Silk, and in Chrome on the desktop, stayed on "Signed out. Taking you to sign in…" for good. | [A step through the history cancels a link's navigation that has begun](#a-step-through-the-history-cancels-a-links-navigation-that-has-begun) |
| The owner's film (10-bit HEVC by x265) froze at the first frame of any chunk but the film's first. | [Firefox on macOS freezes on HEVC chunks that start on a CRA keyframe](#firefox-on-macos-freezes-on-hevc-chunks-that-start-on-a-cra-keyframe) |
| A re-timed H.264 run's last chunk held the next chunk's start too; a re-timed encode missed every cut. | [`dts2pts` guesses an H.264 IDR's time until it has read about 16 pictures past it, and times a run's first keyframe late](#dts2pts-guesses-an-h264-idrs-time-until-it-has-read-about-16-pictures-past-it-and-times-a-runs-first-keyframe-late) |
| After a jump, the sound's first chunk is asked for only once the picture's has come. | [hls.js asks for a jump's sound only after its picture](#hlsjs-asks-for-a-jumps-sound-only-after-its-picture) |
| A 2 s busy loop typed into Chrome's console froze the page, and the page's freeze report said nothing. | [Chrome reports no long task for code run from DevTools' console](#chrome-reports-no-long-task-for-code-run-from-devtools-console) |
| After a jump onto a chunk's very start, the players asked for the chunk before it, which no run made, for good. | [hls.js steps back to the chunk before the one a seek landed on](#hlsjs-steps-back-to-the-chunk-before-the-one-a-seek-landed-on) |
| A resume on a chunk's very start took 3.3 to 4.5 s to seek on a Fire TV: the chunk before it was loaded and decoded through. | [hls.js starts in the chunk before a start on a chunk's very start](#hlsjs-starts-in-the-chunk-before-a-start-on-a-chunks-very-start) |
| The browser takes a fragment's append without error but adds nothing to the buffer. | [hls.js reports a fragment the browser held nothing of, then does nothing about it](#hlsjs-reports-a-fragment-the-browser-held-nothing-of-then-does-nothing-about-it) |
| An init's 422 read as its chunk's; after a step-over the picture's init showed "loading" and never came. | [hls.js reports an init's failed load with the chunk it was loading, and an aborted init's late failure aborts the next chunk](#hlsjs-reports-an-inits-failed-load-with-the-chunk-it-was-loading-and-an-aborted-inits-late-failure-aborts-the-next-chunk) |
| After a quality is given up at 0:00, only the sound loads again: the picture's loader asks for nothing. | [hls.js leaves its picture loader idle after `recoverMediaError` when a chunk was loading](#hlsjs-leaves-its-picture-loader-idle-after-recovermediaerror-when-a-chunk-was-loading) |
| As the quality stepped down, a Fire TV kept 2.5 s of sound against 38.6 s of picture and stalled on the new sound's chunks. | [On a level in another audio group, hls.js throws all the sound loaded away when the new sound differs in channels or codec](#on-a-level-in-another-audio-group-hlsjs-throws-all-the-sound-loaded-away-when-the-new-sound-differs-in-channels-or-codec) |
| After a minute with Wi-Fi off, Firefox's page never made another WebRTC connection to the core; Chrome's did. | [Firefox's peer connection after a network loss: "disconnected" for half a minute, its states not moved together, and an old connection never comes back](#firefoxs-peer-connection-after-a-network-loss-disconnected-for-half-a-minute-its-states-not-moved-together-and-an-old-connection-never-comes-back) |
| A test that waited for a failed video's `error` found the page not yet told: its play button still named Pause (Firefox only). | [Firefox sets a failed video's `error` a task before it fires the `error` event](#firefox-sets-a-failed-videos-error-a-task-before-it-fires-the-error-event) |
| Firefox came back about 45 s after the Mac's Wi-Fi did; Chrome at once. | [Firefox on the desktop fires no `online` event when the network returns](#firefox-on-the-desktop-fires-no-online-event-when-the-network-returns) |
| `RTCRtpReceiver.getCapabilities("audio")` lists no `audio/red`, so plain Opus is negotiated and voice has less loss protection. | [Firefox offers no RED (redundant audio) for Opus](#firefox-offers-no-red-redundant-audio-for-opus) |
| A Watch Together guest's bar showed no Talk in a Firefox browser test, its microphone there; Chromium's did. | [Firefox lists no devices to a page without the focus](#firefox-lists-no-devices-to-a-page-without-the-focus) |
| Voice hung at "Asking for your microphone" because opening the microphone awaited the context's resume. | [Firefox keeps `AudioContext.resume()` pending until it lets the page play sound](#firefox-keeps-audiocontextresume-pending-until-it-lets-the-page-play-sound) |
| A tab throttled to "Slow 4G" in DevTools still loaded a film at full speed, and its player never stepped down. | [Chrome DevTools' network throttling does not slow a service worker's requests](#chrome-devtools-network-throttling-does-not-slow-a-service-workers-requests) |
| With voice on, the film was turned down and the volume buttons stopped changing its volume. | [Firefox on Android makes a "call" of gain control and noise suppression, even with echo cancelling off](#firefox-on-android-makes-a-call-of-gain-control-and-noise-suppression-even-with-echo-cancelling-off) |
| On Linux Mint with MATE, the screen blanked during a full-screen film in Firefox while the film's sound played on. | [Firefox's inhibit through the desktop portal does not stop MATE's screensaver](#firefoxs-inhibit-through-the-desktop-portal-does-not-stop-mates-screensaver) |
| On Firefox on Linux Mint, a film played but the screen dimmed and locked; the page held no wake lock. | [Firefox refuses a screen wake lock asked for without a user activation and can drop one itself](#firefox-refuses-a-screen-wake-lock-asked-for-without-a-user-activation-and-can-drop-one-itself) |
| A volume slider on an iPhone moves only when the touch lands on its thumb. | [iPhone Safari moves a range slider only by a touch that starts on its thumb](#iphone-safari-moves-a-range-slider-only-by-a-touch-that-starts-on-its-thumb) |
| Turned upright, an iPhone's banner drew the laurel in the wordmark's box, the rest empty under the link's line. | [An iPhone keeps a picture's old box when its source changes as the phone turns](#an-iphone-keeps-a-pictures-old-box-when-its-source-changes-as-the-phone-turns) |
| Chrome on an iPhone, turned sideways on the Play page, left a grey band under the film and the notch's sides empty. Safari was right. | [Chrome on iOS draws its page short of the screen, turned sideways](#chrome-on-ios-draws-its-page-short-of-the-screen-turned-sideways) |
| Chrome on an iPhone opened the Play page black, the film never starting; Safari started it. | [Chrome on iOS refuses a film's start a moment after the press](#chrome-on-ios-refuses-a-films-start-a-moment-after-the-press) |
| The test iPhone's Safari was signed out, its storage empty, hours after a sign-in. | [A Private tab in Safari on an iPhone loses the site's storage when Safari is started again](#a-private-tab-in-safari-on-an-iphone-loses-the-sites-storage-when-safari-is-started-again) |
| One press of a Fire TV remote's rewind moved the film back two minutes. | [Silk on Fire TV gives rewind and fast forward as Media Session actions, one a key repeat](#silk-on-fire-tv-gives-rewind-and-fast-forward-as-media-session-actions-one-a-key-repeat) |
| The play page says the picture is millions of milliseconds behind the sound, in Safari. | [Safari's requestVideoFrameCallback gives a mediaTime that is not the film's](#safaris-requestvideoframecallback-gives-a-mediatime-that-is-not-the-films) |
| The position reads as not advancing, which looks like false drift and causes spurious nudges. | [Safari's `currentTime` stands still for up to about 250 ms after play, seek or a rate change](#safaris-currenttime-stands-still-for-up-to-about-250-ms-after-play-seek-or-a-rate-change) |
| Each rate change may make the sound skip. | [Safari's rate nudges stutter or skip, especially with pitch-keeping on](#safaris-rate-nudges-stutter-or-skip-especially-with-pitch-keeping-on) |
| `window.MediaSource` is undefined on iPhone, so a probe that uses only MSE misses ManagedMediaSource, and hls.js cannot run below 17.1. | [iPhone has no `MediaSource`, only `ManagedMediaSource`, and only from iOS 17.1](#iphone-has-no-mediasource-only-managedmediasource-and-only-from-ios-171) |
| `streaming` goes false at 30 s buffered and back true below 10 s, overriding hls.js's `maxBufferLength`. | [iPhone's ManagedMediaSource decides how far ahead the page may load (about 30 s)](#iphones-managedmediasource-decides-how-far-ahead-the-page-may-load-about-30-s) |
| `element.volume = x` is ignored. | [iOS: an element's volume is read-only to the page, and Web Audio output follows the ring/silent switch](#ios-an-elements-volume-is-read-only-to-the-page-and-web-audio-output-follows-the-ringsilent-switch) |
| IPhone Safari's native HLS cannot be routed through Web Audio, so it cannot be given a gain | [iPhone Safari's native HLS cannot be routed through Web Audio, so it cannot be given a gain](#iphone-safaris-native-hls-cannot-be-routed-through-web-audio-so-it-cannot-be-given-a-gain) |
| Voice goes silent after getUserMedia. | [iOS suspends the AudioContext as the microphone opens](#ios-suspends-the-audiocontext-as-the-microphone-opens) |
| A guest heard no voice, tapping around the page did not bring it, and Talk did. | [A finger's pointerdown does not let a page start its sound](#a-fingers-pointerdown-does-not-let-a-page-start-its-sound) |
| Chrome on an Android phone drew the film black, one line of it left, as soon as a subtitle came up with the overlay hidden; the overlay brought it back. | [Chrome on Android draws a playing video black under a fully opaque canvas over it](#chrome-on-android-draws-a-playing-video-black-under-a-fully-opaque-canvas-over-it) |
| Chrome on an NVIDIA Shield kept its address bar over the film, the full-screen button no help. | [Chrome on Android TV has a window the screen's size, its address bar within, which read as the browser's full screen](#chrome-on-android-tv-has-a-window-the-screens-size-its-address-bar-within-which-read-as-the-browsers-full-screen) |
| A television's browser was taken for a computer's, the remote's arrows perhaps unread. | [Chrome sideloaded onto an NVIDIA Shield asks for desktop sites, its user agent naming no Android and no television](#chrome-sideloaded-onto-an-nvidia-shield-asks-for-desktop-sites-its-user-agent-naming-no-android-and-no-television) |
| Subtitles drawn by JASSUB over the video vanished in fullscreen ("they stop showing when I switch to full screen mode"). | [iPhone video fullscreen is not the Fullscreen API, and it leaves page overlays behind](#iphone-video-fullscreen-is-not-the-fullscreen-api-and-it-leaves-page-overlays-behind) |
| An iPhone in iOS's own full screen dropped back into the page, paused, as the Play page asked again for its sound. | [iOS ends a video's full screen once it is out of the document across a task](#ios-ends-a-videos-full-screen-once-it-is-out-of-the-document-across-a-task) |
| A Watch Together guest on Firefox for Android pressed full screen and got Android's own full screen, none of our controls. | [A video's own controls put the video itself full screen, and Firefox cannot hide that button](#a-videos-own-controls-put-the-video-itself-full-screen-and-firefox-cannot-hide-that-button) |
| Safari's native HLS starts on the first variant listed, whatever start hint is given | [Safari's native HLS starts on the first variant listed, whatever start hint is given](#safaris-native-hls-starts-on-the-first-variant-listed-whatever-start-hint-is-given) |
| The film page's hidden warm-up player loads nothing on iPhone. | [iPhone Safari loads nothing for a media element until the user has tapped it](#iphone-safari-loads-nothing-for-a-media-element-until-the-user-has-tapped-it) |
| A Watch Together guest's iPhone shows one still after another, with no sound. | [iPhone Safari refuses a film's sound that no recent tap started, and a tap long before does not count](#iphone-safari-refuses-a-films-sound-that-no-recent-tap-started-and-a-tap-long-before-does-not-count) |
| Native HLS gives the page no track choice, no quality control and no link measurement | [Native HLS gives the page no track choice, no quality control and no link measurement](#native-hls-gives-the-page-no-track-choice-no-quality-control-and-no-link-measurement) |
| Native-HLS `<video>` (and `<img>`) cannot send an Authorization header | [Native-HLS `<video>` (and `<img>`) cannot send an Authorization header](#native-hls--and--cannot-send-an-authorization-header) |
| IOS Safari with the microphone open sends call audio to the earpiece, quietly (WebKit 230902) | [iOS Safari with the microphone open sends call audio to the earpiece, quietly (WebKit 230902)](#ios-safari-with-the-microphone-open-sends-call-audio-to-the-earpiece-quietly-webkit-230902) |
| Safari supports zstd content-encoding only from 26 (iOS fully from 26.3) | [Safari supports zstd content-encoding only from 26 (iOS fully from 26.3)](#safari-supports-zstd-content-encoding-only-from-26-ios-fully-from-263) |
| Safari needs a copied HEVC picture tagged `hvc1` (FFmpeg's MP4 muxer writes `hev1` by default) | [Safari needs a copied HEVC picture tagged `hvc1` (FFmpeg's MP4 muxer writes `hev1` by default)](#safari-needs-a-copied-hevc-picture-tagged-hvc1-ffmpegs-mp4-muxer-writes-hev1-by-default) |
| The film became barely audible and the side buttons controlled the call volume instead. | [Android: echo cancellation puts the phone in a call, which turns the film down and takes the volume buttons](#android-echo-cancellation-puts-the-phone-in-a-call-which-turns-the-film-down-and-takes-the-volume-buttons) |
| The partner was too quiet even at 400% receiver gain. | [Chrome on Android with processing off captures quietly ("quiet, sometimes silent, streams")](#chrome-on-android-with-processing-off-captures-quietly-quiet-sometimes-silent-streams) |
| Remote voice routed only through Web Audio is silent. | [Chrome plays a remote WebRTC stream into Web Audio only while a media element also holds it](#chrome-plays-a-remote-webrtc-stream-into-web-audio-only-while-a-media-element-also-holds-it) |
| Brave on Android refused the microphone | [Brave on Android refused the microphone](#brave-on-android-refused-the-microphone) |
| A video with `autoplay` that never gets its first frame reports `paused === true` and `readyState` 1 indefinitely. | [An autoplaying video reads as paused until it can play, so a video that never can looks paused forever](#an-autoplaying-video-reads-as-paused-until-it-can-play-so-a-video-that-never-can-looks-paused-forever) |
| A Fire TV resumed a film, played at once with 1.6 s loaded, ran dry a second in and stalled while its next chunk came. | [A browser plays a video as soon as it can show a moment of it, whatever its link](#a-browser-plays-a-video-as-soon-as-it-can-show-a-moment-of-it-whatever-its-link) |
| At `http://devnas.example:5173` every click threw before it sent anything, and sign-in "did nothing". | [Secure-context APIs are simply absent on plain HTTP off localhost](#secure-context-apis-are-simply-absent-on-plain-http-off-localhost) |
| A browser plays only the original file's first audio track | [A browser plays only the original file's first audio track](#a-browser-plays-only-the-original-files-first-audio-track) |
| Browsers other than Chrome play no Matroska, and none plays TrueHD, DTS or most AC-3 | [Browsers other than Chrome play no Matroska, and none plays TrueHD, DTS or most AC-3](#browsers-other-than-chrome-play-no-matroska-and-none-plays-truehd-dts-or-most-ac-3) |
| A browser `WebSocket` cannot send an Authorization header | [A browser `WebSocket` cannot send an Authorization header](#a-browser-websocket-cannot-send-an-authorization-header) |
| Browsers cap a cookie's Max-Age at 400 days | [Browsers cap a cookie's Max-Age at 400 days](#browsers-cap-a-cookies-max-age-at-400-days) |
| An iPhone held 0.26 s of a film's first chunk of its own picture and stopped at the hole. | [iPhone Safari keeps a sliver of a well-formed copied chunk](#iphone-safari-keeps-a-sliver-of-a-well-formed-copied-chunk) |
| A hidden preload player, or one waiting for its first frame, "waited out a whole chunk" on a slow link. | [The abandon rule is skipped while the video is paused](#the-abandon-rule-is-skipped-while-the-video-is-paused) |
| It never aborts a slow chunk when stepping down to level 0 | [It never aborts a slow chunk when stepping down to level 0](#it-never-aborts-a-slow-chunk-when-stepping-down-to-level-0) |
| After an abandon, it resets the estimator to a nominal bitrate | [After an abandon, it resets the estimator to a nominal bitrate](#after-an-abandon-it-resets-the-estimator-to-a-nominal-bitrate) |
| #5826 reads a throttled 1 Mb/s link as 404 MB/s. | [There is no cache-hit filter: a chunk from the browser's cache reads as link speed (hls.js#5826, open)](#there-is-no-cache-hit-filter-a-chunk-from-the-browsers-cache-reads-as-link-speed-hlsjs5826-open) |
| Chrome or Silk on WebRTC never measured its link: no finished chunk in `linkSamples`, `linkKbps=0`. | [Chromium times a service worker's own response as a cache hit](#chromium-times-a-service-workers-own-response-as-a-cache-hit) |
| At a client origin, the client's script 404 (`…/assets/index-….js?client`) after "media now goes over WebRTC", and a black page at every reload while DevTools was open. | [Chrome DevTools' "Bypass for network" sends a client origin's client files to the discovery](#chrome-devtools-bypass-for-network-sends-a-client-origins-client-files-to-the-discovery) |
| After a deploy, one tab at a client origin had every poster 404 from the discovery, though its WebRTC path was chosen; a reload did not mend it, a fresh tab did. | [Chrome can leave a page reloaded as an updated worker activates uncontrolled](#chrome-can-leave-a-page-reloaded-as-an-updated-worker-activates-uncontrolled) |
| A screen whose module failed to load once stays failed: asking again sends no request. | [A dynamic import that failed fails again without a request](#a-dynamic-import-that-failed-fails-again-without-a-request) |
| After a deploy, pages on WebRTC connected and loaded nothing through their service worker: a black page. | [A page and its service worker run different releases across a deploy](#a-page-and-its-service-worker-run-different-releases-across-a-deploy) |
| In a browser-mode test under Firefox, a page whose `controller` is a worker fetched past it, or its iframe never loaded. | [Playwright's Firefox lets loads of a page its worker did not answer pass the worker](#playwrights-firefox-lets-loads-of-a-page-its-worker-did-not-answer-pass-the-worker) |
| The `abrController` config type is nominal, so a custom controller must subclass | [The `abrController` config type is nominal, so a custom controller must subclass](#the-abrcontroller-config-type-is-nominal-so-a-custom-controller-must-subclass) |
| The base constructor calls the virtual `registerListeners()` before the subclass's fields exist | [The base constructor calls the virtual `registerListeners()` before the subclass's fields exist](#the-base-constructor-calls-the-virtual-registerlisteners-before-the-subclasss-fields-exist) |
| `EwmaBandWidthEstimator` is exported as a type only | [`EwmaBandWidthEstimator` is exported as a type only](#ewmabandwidthestimator-is-exported-as-a-type-only) |
| The docs understate the ABR controller's interface, and the setter echoes its own value back | [The docs understate the ABR controller's interface, and the setter echoes its own value back](#the-docs-understate-the-abr-controllers-interface-and-the-setter-echoes-its-own-value-back) |
| A 425 is never retried, and loads give up after about 10 s by default | [A 425 is never retried, and loads give up after about 10 s by default](#a-425-is-never-retried-and-loads-give-up-after-about-10-s-by-default) |
| A held request is counted as download time, so the estimate collapses | [A held request is counted as download time, so the estimate collapses](#a-held-request-is-counted-as-download-time-so-the-estimate-collapses) |
| "a film whose prepare had made 46 s began at 40 s". | [An open (EVENT, no ENDLIST) playlist is treated as live and starts near its end](#an-open-event-no-endlist-playlist-is-treated-as-live-and-starts-near-its-end) |
| A Watch Together host broadcast hls.js's own gap steps as user seeks ("each such step became a jump for everyone"). | [hls.js moves the playhead itself (gap jumps, stall nudges), and the browser reports each as a seek](#hlsjs-moves-the-playhead-itself-gap-jumps-stall-nudges-and-the-browser-reports-each-as-a-seek) |
| An episode stood a frame short of its end for good, never "ended", and no next episode came (Fire TV, 2026-11-02). | [hls.js never ends a stream with a hole behind the playhead](#hlsjs-never-ends-a-stream-with-a-hole-behind-the-playhead) |
| A Fire TV stood still for good 0.12 s short of its next picture, after the browser refused a chunk as its buffer was full (2026-11-11). | [hls.js leaves a hole a flush made](#hlsjs-leaves-a-hole-a-flush-made) |
| After a step-down, a switch up loaded again, at 22.8 MB, the chunk already held (Fire TV, 2026-11-15). | [On a switch of quality, hls.js loads again the chunk the buffer ends in, however near its end](#on-a-switch-of-quality-hlsjs-loads-again-the-chunk-the-buffer-ends-in-however-near-its-end) |
| "Both players held at 0 with 0.04 s to 60 s loaded … held the group up for good." | [A paused player is never stepped over a gap at the start, so it never becomes ready](#a-paused-player-is-never-stepped-over-a-gap-at-the-start-so-it-never-becomes-ready) |
| After an audio-track switch, the audio already decoded in the old mix plays on for 2-4 s | [After an audio-track switch, the audio already decoded in the old mix plays on for 2-4 s](#after-an-audio-track-switch-the-audio-already-decoded-in-the-old-mix-plays-on-for-2-4-s) |
| After the sound moved earlier mid-play, a cast to the TCL stood still: no sound buffered and none asked for. | [A sound flushed mid-play is never loaded again](#a-sound-flushed-mid-play-is-never-loaded-again) |
| A phone reported its link as 500, then 5000 kb/s (hls.js's starting values), and the core remembered that. | [Before any measurement, `bandwidthEstimate` returns its configured default, with no "unknown"](#before-any-measurement-bandwidthestimate-returns-its-configured-default-with-no-unknown) |
| Chrome and Safari use RED only when it is listed first | [Chrome and Safari use RED only when it is listed first](#chrome-and-safari-use-red-only-when-it-is-listed-first) |
| Voice arrived about 1.1 s late under the emulated congested link, about 0.9 s of it in NetEQ. | [No browser API caps the jitter buffer: `jitterBufferTarget` is a floor, not a ceiling](#no-browser-api-caps-the-jitter-buffer-jitterbuffertarget-is-a-floor-not-a-ceiling) |
| `networkPriority` (DSCP) exists in Chrome and Safari but not Firefox, and `setParameters` may refuse it | [`networkPriority` (DSCP) exists in Chrome and Safari but not Firefox, and `setParameters` may refuse it](#networkpriority-dscp-exists-in-chrome-and-safari-but-not-firefox-and-setparameters-may-refuse-it) |
| Two pages in the test container cannot call each other. | [mDNS-obfuscated host candidates cannot be resolved inside a container](#mdns-obfuscated-host-candidates-cannot-be-resolved-inside-a-container) |
| A phone on Wi-Fi cannot connect over WebRTC; the discovery logs "… 11 candidates; at most 10". | [A phone on Wi-Fi gathers more than ten ICE candidates](#a-phone-on-wi-fi-gathers-more-than-ten-ice-candidates) |
| Every offer refused: "gather the core's candidates: context deadline exceeded". | [pion waits 5 s for each STUN server while gathering, and a family with no way out never answers](#pion-waits-5-s-for-each-stun-server-while-gathering-and-a-family-with-no-way-out-never-answers) |
| The race detector fails `internal/core/rtcapi`, naming pion's `GetStats` and `close`. | [pion/webrtc before v4.2.28 races `GetStats` against `Close`](#pionwebrtc-before-v4228-races-getstats-against-close) |
| A sign-in through a discovery takes 25 s or more; each WebRTC offer goes 10 s after the last. | [A browser's ICE gathering completes some forty seconds after its useful candidates](#a-browsers-ice-gathering-completes-some-forty-seconds-after-its-useful-candidates) |
| A WebRTC connection to Chrome carries 50–80 Mb/s on a fast link; Chrome's socket drops packets (`UdpRcvbufErrors`). | [Chrome reads a WebRTC connection through a 64 KiB socket buffer unless it has a video m-line](#chrome-reads-a-webrtc-connection-through-a-64-kib-socket-buffer-unless-it-has-a-video-m-line) |
| Chrome cannot connect through a discovery; the core logs "the core refused the offer: 2 fingerprints". | [Chrome writes a=fingerprint in every m-line, Firefox once for the session](#chrome-writes-afingerprint-in-every-m-line-firefox-once-for-the-session) |
| The core's "rtc connection ended" line reads zero for every SCTP figure after a Chromium page closes. | [Chromium ends a connection with DTLS close_notify and no SCTP ABORT, and pion then closes the whole peer connection](#chromium-ends-a-connection-with-dtls-close_notify-and-no-sctp-abort-and-pion-then-closes-the-whole-peer-connection) |
| Both of a Mac's WebRTC connections died together at each Wi-Fi rejoin, the core logging `ice failed: the browser stopped answering`. | [macOS's temporary IPv6 address renewed on a Wi-Fi rejoin kills every WebRTC connection on the old address](#macoss-temporary-ipv6-address-renewed-on-a-wi-fi-rejoin-kills-every-webrtc-connection-on-the-old-address) |
| On a lossy Wi-Fi every connection carried about 25 KB in 50 s, `cwndBytes=1191`, and the page gave each up. | [pion's SCTP backs its resends off to 60 s and narrows its window to one packet, so on a lossy link it goes quiet past the page's 40 s](#pions-sctp-backs-its-resends-off-to-60-s-and-narrows-its-window-to-one-packet-so-on-a-lossy-link-it-goes-quiet-past-the-pages-40-s) |
| X265 makes every keyframe after the first a CRA (open GOP) | [x265 makes every keyframe after the first a CRA (open GOP)](#x265-makes-every-keyframe-after-the-first-a-cra-open-gop) |
| The `segment` muxer misses a keyframe a hair before the cut time (10.009999 against 10.010) | [The `segment` muxer misses a keyframe a hair before the cut time (10.009999 against 10.010)](#the-segment-muxer-misses-a-keyframe-a-hair-before-the-cut-time-10009999-against-10010) |
| An encode given its source's time base ran at full CPU and wrote thousands of pictures for each of the film's. | [The `segment` muxer repeats each picture once a tick of an encoder given the source's time base](#the-segment-muxer-repeats-each-picture-once-a-tick-of-an-encoder-given-the-sources-time-base) |
| A copied picture's chunks each held the chunk before, retimed: the film jumped back, and chunks overlapped. | [An input seek at a keyframe of a Matroska film lands on the keyframe before it](#an-input-seek-at-a-keyframe-of-a-matroska-film-lands-on-the-keyframe-before-it) |
| An MPEG-TS film's copied picture failed its first chunk, "no init or no fragments", or a run's raw file held the chunk after its own. | [An input seek into MPEG-TS lands on a frame, not a keyframe](#an-input-seek-into-mpeg-ts-lands-on-a-frame-not-a-keyframe) |
| An AVI's copied picture was refused at every run: "raw 00000.mp4 holds 0 to 12400 ms of the run, not its chunk 0's 0 to 10480 ms". | [An input seek into an AVI whose index marks every frame a keyframe lands between keyframes](#an-input-seek-into-an-avi-whose-index-marks-every-frame-a-keyframe-lands-between-keyframes) |
| A RealMedia film's sound run failed, its raw file holding less than its chunk, or its sound came early. | [A seek into RealMedia loses the interleaved sound's super-block it lands in](#a-seek-into-realmedia-loses-the-interleaved-sounds-super-block-it-lands-in) |
| An AVI's sound played half a second ahead of its picture for its first five minutes, then in step. | [An input seek to the start of an AVI with B-frames lands past its first keyframe and its sound's first half second](#an-input-seek-to-the-start-of-an-avi-with-b-frames-lands-past-its-first-keyframe-and-its-sounds-first-half-second) |
| An encode's chunk 0 was refused, "raw 00000.mp4 holds 0 to 2307 ms of the run, not its chunk 0's 0 to 2000 ms (… first cut at 1.950 s)", while the run from chunk 1 made every chunk. | [An encoder's B-frames move every packet later for the segment muxer by as long as its first pictures' gap](#an-encoders-b-frames-move-every-packet-later-for-the-segment-muxer-by-as-long-as-its-first-pictures-gap) |
| A RealMedia film played only once the viewer skipped forward: its chunks were made, but from Play the player never started. | [An encode's first picture is decoded as long before it is shown as its first pictures' gap, and hls.js starts the film that late](#an-encodes-first-picture-is-decoded-as-long-before-it-is-shown-as-its-first-pictures-gap-and-hlsjs-starts-the-film-that-late) |
| A chunk held a fraction of its frames, with a gap after it. | [The segment muxer lists the file it was writing as finished when FFmpeg is stopped](#the-segment-muxer-lists-the-file-it-was-writing-as-finished-when-ffmpeg-is-stopped) |
| A film's own sound copied failed its chunk 0, "raw 00000.mp4 holds 0 to 12267 ms of the run, not its chunk's 10176 to 12262 ms", and the film could not play. | [An MP4 whose first keyframe is before its start, discarded, has its grid start at the next, and a sound copied sought there reads from the film's start](#an-mp4-whose-first-keyframe-is-before-its-start-discarded-has-its-grid-start-at-the-next-and-a-sound-copied-sought-there-reads-from-the-films-start) |
| A film stood at "Getting ready to play" some twenty minutes in: its copied picture's runs failed, "raw 00216.mp4 holds 0 to 5713 ms of the run, not its chunk 216's 0 to 5422 ms". | [A copied picture's run begun on a keyframe shown after it is decoded has its every cut listed that much late](#a-copied-pictures-run-begun-on-a-keyframe-shown-after-it-is-decoded-has-its-every-cut-listed-that-much-late) |
| The `hls` muxer cuts by cumulative time and cannot keep a copied picture to a keyframe grid | [The `hls` muxer cuts by cumulative time and cannot keep a copied picture to a keyframe grid](#the-hls-muxer-cuts-by-cumulative-time-and-cannot-keep-a-copied-picture-to-a-keyframe-grid) |
| Each output file starts its fMP4 times at zero, and upstream has no flag for absolute `tfdt` | [Each output file starts its fMP4 times at zero, and upstream has no flag for absolute `tfdt`](#each-output-file-starts-its-fmp4-times-at-zero-and-upstream-has-no-flag-for-absolute-tfdt) |
| FMP4 init segments differ between runs unless the edit list is off | [fMP4 init segments differ between runs unless the edit list is off](#fmp4-init-segments-differ-between-runs-unless-the-edit-list-is-off) |
| An 8.7 ms seam where two runs meet. | [The AAC encoder adds 1024 priming samples at each run's start](#the-aac-encoder-adds-1024-priming-samples-at-each-runs-start) |
| The sound hiccuped every five minutes, where one run of chunks met the next. | [An input seek of an Opus track to a keyframe decodes it without its pre-roll](#an-input-seek-of-an-opus-track-to-a-keyframe-decodes-it-without-its-pre-roll) |
| Forced keyframes: x264 needs `-sc_threshold 0`, and hardware encoders need "forced IDR", spelt differently per encoder | [Forced keyframes: x264 needs `-sc_threshold 0`, and hardware encoders need "forced IDR", spelt differently per encoder](#forced-keyframes-x264-needs--sc_threshold-0-and-hardware-encoders-need-forced-idr-spelt-differently-per-encoder) |
| The first segment is as long as the source's first GOP (the owner's film: 10.43 s with `-hls_init_time 1`). | [`-hls_init_time` does nothing for copied video](#-hls_init_time-does-nothing-for-copied-video) |
| `[af#0:0] Task finished with error: Invalid argument` / `[out#0/chromaprint] Nothing was written into output file`. | [Chromaprint refuses a 5.1 input](#chromaprint-refuses-a-51-input) |
| FFmpeg's AC-3/E-AC-3 decoder applies DRC by default (`drc_scale = 1`) | [FFmpeg's AC-3/E-AC-3 decoder applies DRC by default (`drc_scale = 1`)](#ffmpegs-ac-3e-ac-3-decoder-applies-drc-by-default-drc_scale--1) |
| The planned head+tail sampling hash broke on every tag edit. | [`-c copy` remux rewrites every Matroska cluster, and mkvpropedit moves grown elements to the end](#-c-copy-remux-rewrites-every-matroska-cluster-and-mkvpropedit-moves-grown-elements-to-the-end) |
| FFmpeg reads an input name as a protocol, and reads stdin by default | [FFmpeg reads an input name as a protocol, and reads stdin by default](#ffmpeg-reads-an-input-name-as-a-protocol-and-reads-stdin-by-default) |
| Ffprobe's output quirks | [ffprobe's output quirks](#ffprobes-output-quirks) |
| A Matroska file's cues may list fewer keyframes than the picture has | [A Matroska file's cues may list fewer keyframes than the picture has](#a-matroska-files-cues-may-list-fewer-keyframes-than-the-picture-has) |
| `delay 80ms 30ms 25%` reordered 47.4% of a 500 pkt/s stream and 22.6% of 50 pkt/s voice. | [netem's jitter reorders packets unless netem also has a `rate`; correlation does not prevent it](#netems-jitter-reorders-packets-unless-netem-also-has-a-rate-correlation-does-not-prevent-it) |
| `limit 100`, meant as about a quarter-second queue, gave CUBIC a 472 ms smoothed RTT with no loss. | [netem's `limit` counts every packet it holds, including packets only being delayed (and on `lo`, both directions)](#netems-limit-counts-every-packet-it-holds-including-packets-only-being-delayed-and-on-lo-both-directions) |
| "a TCP packet of the film held a voice packet behind it for a tenth of a second" at 5 Mbit/s. | [The loopback's 64 KB MTU and GSO make netem and tbf see 64 KB packets](#the-loopbacks-64-kb-mtu-and-gso-make-netem-and-tbf-see-64-kb-packets) |
| 5 Mbit/s is about 2.5 Mbit/s for each viewer, an RTT counts the queue twice, and TURN-relayed voice crosses the link twice. | [One qdisc on `lo` is one shared link for both directions and both browsers](#one-qdisc-on-lo-is-one-shared-link-for-both-directions-and-both-browsers) |
| `tbf`'s `burst` must be at least rate/HZ, or the rate is never reached | [`tbf`'s `burst` must be at least rate/HZ, or the rate is never reached](#tbfs-burst-must-be-at-least-ratehz-or-the-rate-is-never-reached) |
| `setsockopt(TCP_CONGESTION, "bbr")` returns ENOENT as a normal user, while root autoloads the module. | [Mainline Linux has only BBRv1, and `tcp_bbr` must already be loaded for an unprivileged process](#mainline-linux-has-only-bbrv1-and-tcp_bbr-must-already-be-loaded-for-an-unprivileged-process) |
| Iproute2's `ip` drops file capabilities, so `setcap` on `ip` is useless (`tc` keeps them) | [iproute2's `ip` drops file capabilities, so `setcap` on `ip` is useless (`tc` keeps them)](#iproute2s-ip-drops-file-capabilities-so-setcap-on-ip-is-useless-tc-keeps-them) |
| Netem orphans delayed packets (`skb_orphan_partial`), so TCP Small Queues does not hold the sender back | [netem orphans delayed packets (`skb_orphan_partial`), so TCP Small Queues does not hold the sender back](#netem-orphans-delayed-packets-skb_orphan_partial-so-tcp-small-queues-does-not-hold-the-sender-back) |
| A process in uninterruptible disk wait ignores even SIGKILL | [A process in uninterruptible disk wait ignores even SIGKILL](#a-process-in-uninterruptible-disk-wait-ignores-even-sigkill) |
| Pdeathsig fires when the starting *thread* ends, not the process | [Pdeathsig fires when the starting *thread* ends, not the process](#pdeathsig-fires-when-the-starting-thread-ends-not-the-process) |
| A pipe placed where a media file was held a byte request and its goroutine forever. | [Opening a named pipe read-only blocks until a writer appears](#opening-a-named-pipe-read-only-blocks-until-a-writer-appears) |
| `landlock_create_ruleset(...) → -1, errno 95` in an ordinary container. | [Whether Landlock is available depends on the kernel's boot configuration, and the errno says why](#whether-landlock-is-available-depends-on-the-kernels-boot-configuration-and-the-errno-says-why) |
| X32 syscalls share AUDIT_ARCH_X86_64, so a seccomp denylist can be bypassed | [x32 syscalls share AUDIT_ARCH_X86_64, so a seccomp denylist can be bypassed](#x32-syscalls-share-audit_arch_x86_64-so-a-seccomp-denylist-can-be-bypassed) |
| The owner's USB SSD on the development NAS read as spinning. | [The kernel's `rotational` flag is wrong behind a USB bridge](#the-kernels-rotational-flag-is-wrong-behind-a-usb-bridge) |
| Btrfs and ZFS mounts do not name a block device | [btrfs and ZFS mounts do not name a block device](#btrfs-and-zfs-mounts-do-not-name-a-block-device) |
| A UDP socket bound to every address replies from the routing table's choice of source | [A UDP socket bound to every address replies from the routing table's choice of source](#a-udp-socket-bound-to-every-address-replies-from-the-routing-tables-choice-of-source) |
| Unix socket paths are limited to 108 bytes on Linux and 104 on macOS | [Unix socket paths are limited to 108 bytes on Linux and 104 on macOS](#unix-socket-paths-are-limited-to-108-bytes-on-linux-and-104-on-macos) |
| Inotify does not work over SMB/NFS and runs out of watches silently | [inotify does not work over SMB/NFS and runs out of watches silently](#inotify-does-not-work-over-smbnfs-and-runs-out-of-watches-silently) |
| The NFS client's default timeout is 60 s, retransmitted twice | [The NFS client's default timeout is 60 s, retransmitted twice](#the-nfs-clients-default-timeout-is-60-s-retransmitted-twice) |
| Staging's node, reading a hard NFS share through virtiofs, hung with 103 threads when the share's host went away, and could not be stopped. | [A hard NFS share passed on by virtiofs hangs its readers past SIGKILL](#a-hard-nfs-share-passed-on-by-virtiofs-hangs-its-readers-past-sigkill) |
| Reads of an NFS share returned only about 48 s after its server's cable went back in. | [A Linux NFS client resumes reads only tens of seconds after its server is back](#a-linux-nfs-client-resumes-reads-only-tens-of-seconds-after-its-server-is-back) |
| An NFSv4.2 soft mount stopped answering for good after cable pulls; READs never sent, callback state DOWN. | [NFSv4.1 and later clients can deadlock after the server is unreachable](#nfsv41-and-later-clients-can-deadlock-after-the-server-is-unreachable) |
| A `stat` of a share's directory succeeded while its server was gone. | [On a network share, `stat` may answer from cache after the server is gone; `statfs` never does](#on-a-network-share-stat-may-answer-from-cache-after-the-server-is-gone-statfs-never-does) |
| `./staging status` shows the core unhealthy after the tunnel's container restarted on its own. | [A container sharing another's network loses it when that container restarts alone](#a-container-sharing-anothers-network-loses-it-when-that-container-restarts-alone) |
| A second `./dev make dev` ran two dev loops that fought over ports. | [Killing the `docker exec` client leaves the process running inside the container](#killing-the-docker-exec-client-leaves-the-process-running-inside-the-container) |
| The dev container had no `tc` and no right to shape its network, and CI's container lacks `NET_ADMIN` | [The dev container had no `tc` and no right to shape its network, and CI's container lacks `NET_ADMIN`](#the-dev-container-had-no-tc-and-no-right-to-shape-its-network-and-cis-container-lacks-net_admin) |
| `permission denied` from PostUp. | [Ubuntu's AppArmor profile for `wg-quick` refuses PostUp's sysctl and nftables, even as root](#ubuntus-apparmor-profile-for-wg-quick-refuses-postups-sysctl-and-nftables-even-as-root) |
| Ufw silently drops forwarded packets | [ufw silently drops forwarded packets](#ufw-silently-drops-forwarded-packets) |
| The disk reached 97-99% several times; | [Docker's storage is invisible to `du` and grows without bound](#dockers-storage-is-invisible-to-du-and-grows-without-bound) |
| Firefox's WebRTC test: ICE "connected", DTLS never, on a machine running Docker. | [Docker's MASQUERADE rule rewrites what the host sends from its own bridge address to itself](#dockers-masquerade-rule-rewrites-what-the-host-sends-from-its-own-bridge-address-to-itself) |
| "Large pages or videos stall from outside, small ones load." | [DS-Lite needs a smaller WireGuard MTU](#ds-lite-needs-a-smaller-wireguard-mtu) |
| DS-Lite: no public IPv4 and a changing IPv6 prefix | [DS-Lite: no public IPv4 and a changing IPv6 prefix](#ds-lite-no-public-ipv4-and-a-changing-ipv6-prefix) |
| `edited query syntax is invalid: extraneous input ')'` when a comment holds `§`. | [sqlc miscounts a multibyte character in a query file and reports an unrelated syntax error](#sqlc-miscounts-a-multibyte-character-in-a-query-file-and-reports-an-unrelated-syntax-error) |
| `sqlc.slice()` and untyped SQLite columns generate `interface{}` | [`sqlc.slice()` and untyped SQLite columns generate `interface{}`](#sqlcslice-and-untyped-sqlite-columns-generate-interface) |
| Sqlc cannot parse FTS5 `MATCH`, `LIKE … ESCAPE` or SQLite 3.53's new `ALTER` forms | [sqlc cannot parse FTS5 `MATCH`, `LIKE … ESCAPE` or SQLite 3.53's new `ALTER` forms](#sqlc-cannot-parse-fts5-match-like--escape-or-sqlite-353s-new-alter-forms) |
| `sqlc vet` sees a query after `*` is expanded, so a "no SELECT *" rule can never fire | [`sqlc vet` sees a query after `*` is expanded, so a "no SELECT *" rule can never fire](#sqlc-vet-sees-a-query-after--is-expanded-so-a-no-select--rule-can-never-fire) |
| A pragma set by `Exec` reaches only one connection of the pool, and the pure-Go driver's DSN syntax differs from mattn's | [A pragma set by `Exec` reaches only one connection of the pool, and the pure-Go driver's DSN syntax differs from mattn's](#a-pragma-set-by-exec-reaches-only-one-connection-of-the-pool-and-the-pure-go-drivers-dsn-syntax-differs-from-mattns) |
| `SQLITE_BUSY_SNAPSHOT` shares "database is locked" with `SQLITE_BUSY`, but `busy_timeout` retries only the latter | [`SQLITE_BUSY_SNAPSHOT` shares "database is locked" with `SQLITE_BUSY`, but `busy_timeout` retries only the latter](#sqlite_busy_snapshot-shares-database-is-locked-with-sqlite_busy-but-busy_timeout-retries-only-the-latter) |
| `no such table`. | [Copying a live WAL database's `.db` file gives a file that opens cleanly and has no tables](#copying-a-live-wal-databases-db-file-gives-a-file-that-opens-cleanly-and-has-no-tables) |
| SQLite's limits: 1000 OR terms ("Expression tree is too large") and 64 tables in a join | [SQLite's limits: 1000 OR terms ("Expression tree is too large") and 64 tables in a join](#sqlites-limits-1000-or-terms-expression-tree-is-too-large-and-64-tables-in-a-join) |
| Unicode61 makes a CJK run one token and shreds Thai. | [FTS5 tokeniser gaps](#fts5-tokeniser-gaps) |
| `modernc.org/libc` imports `os/exec`, which trips "the core never execs" | [`modernc.org/libc` imports `os/exec`, which trips "the core never execs"](#moderncorglibc-imports-osexec-which-trips-the-core-never-execs) |
| SQLite's locking is unreliable on network filesystems | [SQLite's locking is unreliable on network filesystems](#sqlites-locking-is-unreliable-on-network-filesystems) |
| The core stopped at start with `read PRAGMA journal_mode: disk I/O error (5386)`, its data folder on an OpenMediaVault mergerfs pool; compose said only "unhealthy". | [mergerfs mounted `cache.files=off` refuses the shared memory map SQLite's WAL needs](#mergerfs-mounted-cachefilesoff-refuses-the-shared-memory-map-sqlites-wal-needs) |
| A backup with a row its CHECK forbids passed `integrity_check` | [On a file opened `mode=ro`, `integrity_check` skips CHECK constraints](#on-a-file-opened-modero-integrity_check-skips-check-constraints) |
| `COLLATE NOCASE` folds only ASCII, and temp files follow TMPDIR | [`COLLATE NOCASE` folds only ASCII, and temp files follow TMPDIR](#collate-nocase-folds-only-ascii-and-temp-files-follow-tmpdir) |
| Go regexp's `\w`, `\d`, `\s` and `\b` are ASCII-only and fail silently on names like "Amélie" | [Go regexp's `\w`, `\d`, `\s` and `\b` are ASCII-only and fail silently on names like "Amélie"](#go-regexps-w-d-s-and-b-are-ascii-only-and-fail-silently-on-names-like-amélie) |
| `x/text/collate` is stuck at Unicode 6.2 and sorts Korean by code point (golang/go#19087) | [`x/text/collate` is stuck at Unicode 6.2 and sorts Korean by code point (golang/go#19087)](#xtextcollate-is-stuck-at-unicode-62-and-sorts-korean-by-code-point-golanggo19087) |
| govet's shadow check suddenly flags every `fixture := newFixture(t)` in a package's tests. | [govet's shadow check flags every `x := …` once a later file mentions a type named `x`](#govets-shadow-check-flags-every-x---once-a-later-file-mentions-a-type-named-x) |
| `//nolint:gosec` on `os.MkdirAll` is needed by one `make check` and called unused (nolintlint) by the next. | [gosec's G703 flags the same line in one run and not the next](#gosecs-g703-flags-the-same-line-in-one-run-and-not-the-next) |
| "parallel golangci-lint is running". | [golangci-lint refuses to start beside another run (exit 3) and prints nothing on stdout](#golangci-lint-refuses-to-start-beside-another-run-exit-3-and-prints-nothing-on-stdout) |
| A copy of git's index takes a file edited to the same size in the same second for unchanged | [A copy of git's index with a new time hides a file changed in the second the index was written](#a-copy-of-gits-index-with-a-new-time-hides-a-file-changed-in-the-second-the-index-was-written) |
| The default HTTP transport reads HTTP(S)_PROXY, and Go downloads another toolchain unless `GOTOOLCHAIN=local` | [The default HTTP transport reads HTTP(S)_PROXY, and Go downloads another toolchain unless `GOTOOLCHAIN=local`](#the-default-http-transport-reads-https_proxy-and-go-downloads-another-toolchain-unless-gotoolchainlocal) |
| Go's standard library reads the process's TZ | [Go's standard library reads the process's TZ](#gos-standard-library-reads-the-processs-tz) |
| A kept record lost a field beside an embedded wire type, with no error | [A struct embedding a type with its own `MarshalJSON` is written as that type alone](#a-struct-embedding-a-type-with-its-own-marshaljson-is-written-as-that-type-alone) |
| `tsc -b` says `string[][]` is not assignable to `HeadersInit` in files nobody changed | [TypeScript's incremental check reports a tuple error the full check does not](#typescripts-incremental-check-reports-a-tuple-error-the-full-check-does-not) |
| Vitest strips types without type-checking, so a types-only change can never fail a test | [Vitest strips types without type-checking, so a types-only change can never fail a test](#vitest-strips-types-without-type-checking-so-a-types-only-change-can-never-fail-a-test) |
| Happy-dom does not carry a disabled `<fieldset>` to its controls | [happy-dom does not carry a disabled `<fieldset>` to its controls](#happy-dom-does-not-carry-a-disabled--to-its-controls) |
| A test's answer cut off mid-body failed as an EncodingError, not the stream's failure | [happy-dom rejects a body read whose stream failed with an EncodingError that drops the failure](#happy-dom-rejects-a-body-read-whose-stream-failed-with-an-encodingerror-that-drops-the-failure) |
| A test driving fake timers past a real-time bound with one big `advanceTimersByTimeAsync` call hung to vitest's own test timeout, only on the path where the awaited condition resolved partway through. | [One large `advanceTimersByTimeAsync` call can leave a loop awaiting React's `act()` never resolving](#one-large-advancetimersbytimeasync-call-can-leave-a-loop-awaiting-reacts-act-never-resolving) |
| An iPhone pauses a video as its own full-screen player closes | [An iPhone pauses a video as its own full-screen player closes](#an-iphone-pauses-a-video-as-its-own-full-screen-player-closes) |
| An iPhone in a group paused everyone as its screen locked | [iOS pauses a playing video as its screen locks, before the page is told it is hidden](#ios-pauses-a-playing-video-as-its-screen-locks-before-the-page-is-told-it-is-hidden) |
| A cast's receiver on a Mac played on seconds after its remote paused it | [A computer's browser hides a page whose window is covered, and plays its film on](#a-computers-browser-hides-a-page-whose-window-is-covered-and-plays-its-film-on) |
| Safari sizes a `height: 100%` video in an `aspect-ratio` box wrongly, cutting off its controls | [Safari sizes a `height: 100%` video in an `aspect-ratio` box wrongly, cutting off its controls](#safari-sizes-a-height-100-video-in-an-aspect-ratio-box-wrongly-cutting-off-its-controls) |
| Playwright grants "microphone" only on Chromium; | [Playwright grants "microphone" only on Chromium; Firefox needs prefs](#playwright-grants-microphone-only-on-chromium-firefox-needs-prefs) |
| A browser-mode test's media key press changed nothing | [A media key pressed through Playwright reaches no page](#a-media-key-pressed-through-playwright-reaches-no-page) |
| After the D227 renames the client compiled while still sending the old field names. | [TypeScript checks no excess properties on a body built with a computed key or held in a variable](#typescript-checks-no-excess-properties-on-a-body-built-with-a-computed-key-or-held-in-a-variable) |
| Playwright's browsers are not installed by `npm ci` | [Playwright's browsers are not installed by `npm ci`](#playwrights-browsers-are-not-installed-by-npm-ci) |
| A passed e2e test, or the next one, failed with "route.fulfill: Fetch response has been disposed" or "route.fetch: Test ended" | [Playwright fails a test whose route handler is still running as it ends](#playwright-fails-a-test-whose-route-handler-is-still-running-as-it-ends) |
| Git hooks export GIT_DIR, so a test's `git init` set `core.bare` on the project repository | [Git hooks export GIT_DIR, so a test's `git init` set `core.bare` on the project repository](#git-hooks-export-git_dir-so-a-tests-git-init-set-corebare-on-the-project-repository) |
| `npm ci` through a symlinked `node_modules` empties the link's target | [`npm ci` through a symlinked `node_modules` empties the link's target](#npm-ci-through-a-symlinked-node_modules-empties-the-links-target) |
| Two npm installs at once race | [Two npm installs at once race](#two-npm-installs-at-once-race) |
| A white screen in every browser. | [Vite's dev server misses a `git stash pop` and keeps serving old modules](#vites-dev-server-misses-a-git-stash-pop-and-keeps-serving-old-modules) |
| Python's bytecode cache is keyed on size and an mtime with one-second resolution | [Python's bytecode cache is keyed on size and an mtime with one-second resolution](#pythons-bytecode-cache-is-keyed-on-size-and-an-mtime-with-one-second-resolution) |
| A wait loop waited half an hour on its own command line, and a kill killed the calling shell. | [`pgrep -f` and `pkill -f` match the shell that runs them](#pgrep--f-and-pkill--f-match-the-shell-that-runs-them) |
| A trailing-slash `.gitignore` pattern (`node_modules/`) does not match a symlink | [A trailing-slash `.gitignore` pattern (`node_modules/`) does not match a symlink](#a-trailing-slash-gitignore-pattern-node_modules-does-not-match-a-symlink) |
| "Patch is empty". | [`yoloai apply` replays with `git am`, which stops on an empty patch](#yoloai-apply-replays-with-git-am-which-stops-on-an-empty-patch) |
| `ssh-keygen -t ecdsa-sk -w` on a Mac (the removed `discovery-sign test-key`): "Key enrollment failed: requested feature not supported". | [macOS's ssh-keychain.dylib cannot enrol a key: `ssh-keygen -t ecdsa-sk -w` fails "requested feature not supported"](#macoss-ssh-keychaindylib-cannot-enrol-a-key-ssh-keygen--t-ecdsa-sk--w-fails-requested-feature-not-supported) |
| A Cloudflare-proxied record ends TLS, carries no UDP/TURN, and the terms restrict video | [A Cloudflare-proxied record ends TLS, carries no UDP/TURN, and the terms restrict video](#a-cloudflare-proxied-record-ends-tls-carries-no-udpturn-and-the-terms-restrict-video) |
| There is no publicly trusted certificate for a bare IP, and private-IP DNS answers trip rebinding protection | [There is no publicly trusted certificate for a bare IP, and private-IP DNS answers trip rebinding protection](#there-is-no-publicly-trusted-certificate-for-a-bare-ip-and-private-ip-dns-answers-trip-rebinding-protection) |
| A machine has a public IPv6 address but no IPv6 default route, and IPv6 fails with "network is unreachable". | [A host that forwards IPv6 ignores the router's announcements, and its default route, unless `accept_ra` is 2](#a-host-that-forwards-ipv6-ignores-the-routers-announcements-and-its-default-route-unless-accept_ra-is-2) |
| Inside a Proxmox container there is no IPv6 but Docker's own. | [A Proxmox container has no IPv6 until its `net0` is given it](#a-proxmox-container-has-no-ipv6-until-its-net0-is-given-it) |
| After an interface was taken down and up in a container, IPv4 had no route. | [Taking an LXC container's interface down and up loses its IPv4 default route](#taking-an-lxc-containers-interface-down-and-up-loses-its-ipv4-default-route) |
| Pulling the image fails with "network is unreachable" though IPv6 works. | [GitHub's image registry, `ghcr.io`, has no IPv6 address](#githubs-image-registry-ghcrio-has-no-ipv6-address) |
| A phone on a travel eSIM reaches no server: one IPv4 candidate abroad, no IPv6. | [A travel eSIM's data leaves through its operator's gateway, over IPv4 alone](#a-travel-esims-data-leaves-through-its-operators-gateway-over-ipv4-alone) |
| A Chromecast connected over WebRTC, then its request never completed: "a request over WebRTC did not arrive in time". | [Chrome before 92 neither sends nor receives an empty message on a data channel](#chrome-before-92-neither-sends-nor-receives-an-empty-message-on-a-data-channel) |
| A cast to a Chromecast over WebRTC failed: "the answer is not the server's own: its key or signature does not match its link". | [A Chromecast's Chrome 90 has no Ed25519 in WebCrypto, so no core's answer verifies](#a-chromecasts-chrome-90-has-no-ed25519-in-webcrypto-so-no-cores-answer-verifies) |
| The remote's pad showed no volume for a film cast to a Chromecast, and the page reloaded, none again. | [A Chromecast's volume is the Cast device's, set by the sender's Cast session, which a reloaded page no longer holds](#a-chromecasts-volume-is-the-cast-devices-set-by-the-senders-cast-session-which-a-reloaded-page-no-longer-holds) |
| Casting from a phone's Chrome to a Chromecast, the pad's volume buttons did nothing after the phone was away long enough to reconnect; every other button worked. | [Chrome on Android keeps a Cast session that can no longer send once the phone's network has come back](#chrome-on-android-keeps-a-cast-session-that-can-no-longer-send-once-the-phones-network-has-come-back) |
| Every cast to a Chromecast reported picture freezes of many seconds, the picture playing on. | [A Chromecast's Chrome 90 tells of no frame in plain play, and counts its frames once a second](#a-chromecasts-chrome-90-tells-of-no-frame-in-plain-play-and-counts-its-frames-once-a-second) |
| A receiver change deployed to staging did nothing on the Chromecast after stopping the cast and casting again. | [A Chromecast keeps its receiver page running after a cast is stopped, so a new receiver build does not load](#a-chromecast-keeps-its-receiver-page-running-after-a-cast-is-stopped-so-a-new-receiver-build-does-not-load) |
| The pad's Mute muted a Chromecast and never showed pressed; pressed again, it muted again. | [The Cast Web Sender tells no VOLUME_CHANGED for a mute set through its own session](#the-cast-web-sender-tells-no-volume_changed-for-a-mute-set-through-its-own-session) |
| Google's Cast console would not publish a receiver application: "You must add details about at least one sender application", the Chrome website URL saved and then gone. | [Google's Cast developer console in Chrome loses a sender's details, and publishing refuses](#googles-cast-developer-console-in-chrome-loses-a-senders-details-and-publishing-refuses) |
| On a Mac with Docker Desktop, orpheum-core was unhealthy ("make /run/orpheum/core/core.sock mode 0600: chmod …: invalid argument") and the node never started; no browser on the Mac reached the core. | [Docker Desktop for Mac refuses a socket's chmod in a folder of the Mac, and the host network is its VM's](#docker-desktop-for-mac-refuses-a-sockets-chmod-in-a-folder-of-the-mac-and-the-host-network-is-its-vms) |
| On Windows the core refused its data folder ("…/core/persistent is on 9P, a network filesystem; SQLite's locking is not reliable there"), a media folder's Windows path was no container path, and every request came from 172.17.0.1. | [Docker Desktop for Windows shares a folder over 9P, names it by a Windows path, and hands every connection from its gateway](#docker-desktop-for-windows-shares-a-folder-over-9p-names-it-by-a-windows-path-and-hands-every-connection-from-its-gateway) |
| On Windows the server opened on the PC itself and on no other device, though its ports were published. | [Windows Firewall's unanswered prompt for Docker Desktop Backend leaves block rules](#windows-firewalls-unanswered-prompt-for-docker-desktop-backend-leaves-block-rules) |
| Docker Desktop on Windows said "Docker Desktop is unable to start". | [Docker Desktop for Windows does not start before WSL is installed](#docker-desktop-for-windows-does-not-start-before-wsl-is-installed) |
| On an Intel Mac's old Docker Desktop the core aborted at start: "runtime/cgo: pthread_create failed: Operation not permitted". | [An old Docker's seccomp profile refuses clone3](#an-old-dockers-seccomp-profile-refuses-clone3) |
| Under load, a Go test that stopped a server and started it on the same instance got "the instance is in use by a running server". | [A flock lock outlives its close while a child process the same program is starting has not yet exec'd](#a-flock-lock-outlives-its-close-while-a-child-process-the-same-program-is-starting-has-not-yet-execd) |

---

## Firefox

### Firefox scrolls by a skipped item's guessed size, and the item's own size moves the target after

- **Symptom:** an arrow down the films' grid on a desktop's window left the focused film partly
  below the window's bottom (43 px), on a slow machine: the v0.8.2 tag's CI, 3 runs of 3, and 6 of 10
  runs here on two CPUs (2026-11-17). Nothing moved it back: 300 ms later it was still there.
- **Cause:** the grid's rows are `content-visibility: auto` with `contain-intrinsic-size: auto
  18rem`. `scrollIntoView` scrolls by the size the skipped rows are guessed at; the rows the scroll
  brings into view are laid out at their own size at the next rendering update, which moves what
  is below them, the focused film among them. A fast machine lays them out in time; under load the
  scroll and the layout land in different frames. Chromium kept the film in view in the same test.
- **What we do:** `scrollIntoViewGently` (`web/apps/web/src/scroll-into-view.ts`) watches the list
  around the skipped item with a `ResizeObserver` for three frames after it scrolls, and scrolls
  the focused control into view again as the list's size changes; never later, where it would undo
  the reader's own scroll. `focus-engine-skipped.browser.test.tsx`'s "is kept in view as the rows the
  scroll brings into view are laid out taller than guessed" fails without it.


### Firefox drops a skipped scroll container's own padding from its height

- **Symptom:** Home, left scrolled down for a film and come back to with Back, stood 14 px lower in
  its window than it was left, in Firefox alone (2026-12-12; `kept-page-rows.browser.test.tsx`'s "finds
  Home as tall as it left it on Back, the window where it was", once it compared the places exactly). The
  page was shorter by 14 px for each poster row above the window that Firefox was skipping: a row
  242.8 px tall drawn stood 228.8 px skipped.
- **Cause:** each row was `content-visibility: auto` with `contain-intrinsic-block-size: auto <guess>`,
  and was itself the box that scrolls sideways (`overflow-x: auto`). Firefox gives a skipped box that
  is also a scroll container its remembered content height without its own padding; a box that does
  not scroll keeps it. A probe page, 300 px of content in a box with 6 px and 8 px of padding, its
  height never drawn (the guess of 100 px), drawn, then skipped: not a scroll container, 114, 314, 314
  in both engines; a scroll container, 114, 314, 314 in Chromium and 100, 314, 300 in Firefox 155.
  Block or flex, and `box-sizing`, made no difference. The remembered size is kept through
  `display: none` in both. A search found no report of it (Bugzilla 1979805 is the nearest, another
  symptom).
- **What we do:** the skipped row has no padding above or below of its own. `.poster-row`
  (`web/apps/web/src/poster-row.css`) keeps `content-visibility: auto`; the room above for a focused
  poster's ring and the gap below are its posters' margins, which are content, and Firefox keeps
  them (a second probe, a masked row of posters 250 px tall: with 6 and 8 px of padding, 264 px drawn
  and 250 skipped; with those as the posters' margins, 264 and 264). The test above fails in Firefox
  with the padding back on the row.
- **Not done, and why:** skipping the row's frame, which does not scroll, in place of the row.
  Chromium lays out a `content-visibility: auto` box up to one and a half windows from the screen
  (Firefox half a window), but only one at the screen itself when the box has a `mask-image`, as
  the row has for its edge fades (the probe at 960 by 480: frames at 524, 848 and 1172 px all laid
  out; masked rows at 524 px and below all skipped). The frame has no mask, so a television would
  lay out several rows more as Home is shown again, the cost D637 took away.


### Firefox's picture-in-picture toggle takes a click through the page's own controls over a video

- **Seen:** 2026-11-28, Playwright's Firefox, `play-timing.spec.ts`'s phone-screen case, about one
  run in two when Chromium ran beside it: the click on the overlay's Subtitles button opened no
  menu and the film went to picture-in-picture. It began once the video's box had its settled
  shape from its first frame (16:9, then the film's own from the playback's answer); while the box
  still changed as the film's size arrived it passed 8 runs of 8. With the toggle turned off in
  the browser's preferences it passed 8 of 8 with the settled box.
- **Why:** Firefox draws its own toggle over any video of 45 s or more, with sound, at least
  140 px each way, and a page cannot turn it off: `disablePictureInPicture` is only counted.
  Its mousedown handler (`PictureInPictureChild.sys.mjs`) takes a press inside the toggle's box,
  the page never hearing it, unless something fully opaque covers the video at that point
  (`nodesFromRect` with `aOnlyVisible`, its threshold 1.0); a see-through control over the film
  does not count. Where the toggle's box lay in this run is not established: a new profile's
  first toggle, with its words, is larger than the one a person sees later, and every test
  browser is a new profile.
- **What we do:** the browser tier's Firefox runs with the toggle off
  (`media.videocontrols.picture-in-picture.video-toggle.enabled`, `web/e2e/browsers.ts`). In the
  product, nothing yet: on a desktop Firefox a control of ours lying inside the toggle's box (the
  video's right edge, half way up; more of it for a new profile) can lose its press to it. A
  control with a fully opaque ground would keep it, which is a change of look for the owner.

### Firefox's inhibit through the desktop portal does not stop MATE's screensaver

- **Symptom:** on Linux Mint with MATE, a film played full screen in Firefox went to the lock screen
  (the owner, 2026-11-02, prod); on staging, with the screen timeout at 5 minutes, the screen blanked
  at 5 minutes, not switched off, while the film's sound played on. At 1 minute, three minutes of
  film did not blank it; why the two differ is not known.
- **Cause:** Firefox turns its own `video-playing` and `audio-playing` locks and the page's `screen`
  wake lock into a desktop inhibit. MATE offers neither `org.freedesktop.ScreenSaver` nor
  `org.freedesktop.PowerManagement` (both `ServiceUnknown` in the owner's `MOZ_LOG="LinuxWakeLock:5"`
  log), so Firefox goes through the desktop portal (`org.freedesktop.portal.Inhibit`), which
  succeeded and stayed held while the screen blanked. A foreground lock asks the portal only for
  its idle flag (Firefox's `widget/gtk/WakeLockListener.cpp`). `mate-screensaver` does not heed that
  inhibit; `systemd-inhibit --list` shows only its own and `mate-power-manager`'s. Firefox has no
  path to `org.mate.ScreenSaver`, the one MATE serves.
- **What we do:** nothing in the page can: it holds its wake lock (`keepScreenAwake`,
  `web/packages/player/src/wake.ts`, D287) and Firefox passes it on. The way around is the
  desktop's: turn off "Activate screensaver when computer is idle" in MATE's Screensaver
  preferences while watching.
- **Evidence:** the owner's laptop, 2026-11-02: two `LinuxWakeLock:5` logs, every inhibit through
  the portal succeeding and none released while the film played. **[web]**
  [Mozilla bug 1168090](https://bugzilla.mozilla.org/show_bug.cgi?id=1168090): MATE provides only
  `org.mate.ScreenSaver`, which Firefox does not use; a patch for it was proposed there, not found
  landed. [Ubuntu MATE community](https://ubuntu-mate.community/t/screensaver-during-full-screen-applications/25005)
  and a [Fedora MATE thread](https://discussion.fedoraproject.org/t/automatically-inhibit-screensaver-when-video-playing/118263)
  report the screensaver starting during video. Mozilla bug 1935914 (Mint, Xfce) is a like case.

### Firefox refuses a screen wake lock asked for without a user activation and can drop one itself

- **Symptom:** on Firefox, Linux Mint, an old ThinkPad, a film played and the screen dimmed and
  locked (the owner, 2026-10-17). The screen-locking part may be the MATE entry above; this one is
  what the page can still get wrong.
- **Cause:** the Screen Wake Lock API is on by default from Firefox 126 (124 and 125 had it behind
  `dom.screenwakelock.enabled`), so an older or ESR build has no `navigator.wakeLock`; a page not
  on HTTPS has none either. `request("screen")` rejects with `NotAllowedError` when the document is
  not visible, and Firefox also refuses one asked for by a page with no user activation. The browser
  releases a lock when the page is hidden, and fires `release` on the sentinel when it drops one for
  any reason. On Linux Firefox passes the lock on as a desktop inhibit; when the D-Bus calls fail it
  gives up after a few failures and stops sending them until restarted
  ([Launchpad bug 2047262](https://www.mail-archive.com/desktop-packages@lists.launchpad.net/msg712942.html),
  [Mozilla bug 1305288](https://bugzilla.mozilla.org/show_bug.cgi?id=1305288)). Firefox's own
  `video-playing` inhibit, which normally covers a playing video, is the same path and fails with it.
- **What we do:** `keepScreenAwake` asks again when the browser lets a lock go (the sentinel's
  `release` event, not only `visibilitychange`), and after a refusal at the next click or key press
  as well as the next play event. No NoSleep-style looping hidden video: it is what pages use where
  the API is missing, but Firefox on Linux inhibits for any playing video through the same D-Bus
  path, so it adds nothing where that path is the fault. The restart of Firefox is the way around
  its giving up (VQ652).
- **Evidence:** web search, 2027-01-01: [caniuse](https://caniuse.com/wake-lock),
  [Phoronix on Firefox 124](https://www.phoronix.com/news/Firefox-124-Released). Not seen on the
  ThinkPad itself yet.


### Firefox runs no service worker in a private window

- **Symptom:** a Watch Together guest's link said "Can't reach the server from this network",
  while the core logged the connection held and ended 11 ms later with no request made (staging,
  2026-11-02, Playwright's Firefox with `dom.serviceWorkers.enabled` set to false, looking for the
  cause of a Berlin guest's same symptom; her second visit's like failure was Telegram's built-in
  browser, see [An app's built-in browser on iOS runs no service worker](#an-apps-built-in-browser-on-ios-runs-no-service-worker)).
- **Cause:** Firefox has no `navigator.serviceWorker` in a private window, by design
  ([Mozilla bug 1320796](https://bugzil.la/1320796);
  [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/serviceWorker)); Firefox for
  Android's private tabs are the same. A page carries its media over WebRTC through its service
  worker, so once the core was reached, carrying the media failed, the page closed the connection,
  and the gate took the failure for a network that could not reach the server. Other browsers that
  refuse the registration fail the same way.
- **What we do:** `carryMediaOver` (`web/packages/sdk/src/rtc-media.ts`) fails with
  `NoServiceWorker` where the browser has no service worker or refuses its registration, and the
  gate (`web/apps/web/src/discovery-gate.tsx`) says this browser window cannot play from the server
  and to open the link in an ordinary window, with what happened to copy, and tells the discovery
  of no dead end. Playing with no service worker at all is the owner's to decide.

### uBlock Origin on Firefox for Android holds every request to the discovery's host, never answering

- **Symptom:** on the owner's phone (Samsung SM-S911B, Firefox for Android 160.0.1, build
  20261116; 2026-11-25), a client origin's page sat at "Connecting" for more than 24 minutes. Over
  USB remote debugging, the service worker answered the page's own files in 309 ms, and then no
  request was made at all; the console was clean. In the stuck page's console, WebCrypto's digest
  answered, a fetch of the worker probe answered 200, and a fetch of another site (`www.gstatic.com`) answered (200 in
  `no-cors` mode, a CORS refusal in `cors` mode: both answers); but every request to the
  discovery's host, `api.orpheum.dev`, by `fetch` in `cors` or `no-cors` mode or by
  `XMLHttpRequest`, never settled and never appeared in the Network tab: it never became a request
  on the network. A private tab worked, and disabling the uBlock Origin extension fixed it.
  Desktop Firefox 157 with uBlock Origin is fine.
- **Cause:** uBlock Origin holds the request in its blocking listener and never lets it go. Why is
  not proven. A guess: its CNAME uncloaking, which only Firefox's extension API allows, looks the
  host's name up inside that listener, and on Android the lookup never returns; but
  `api.orpheum.dev` is a plain A record with no CNAME. A private tab works because Firefox for
  Android runs no extension there (nor a service worker, see the entry above).
- **The person's workaround:** disable uBlock Origin for the site, or mark the site trusted in its
  panel.
- **What we do:** every request to the discovery is bounded (D551): `postToDiscovery`
  (`web/packages/sdk/src/discovery.ts`) gives one not answered within `discoveryAnswerMs` (15 s) up
  as `DiscoveryUnanswered`, racing the wait rather than trusting the request's abort to be heard.
  The gate at a client origin takes it as the path's loss: the page says it is waiting for the
  network and tries again by itself (5 s, doubling to a minute), instead of "Connecting" forever.

### Firefox drops every relayed candidate when a TURN server refuses one permission without a 403

- **Symptom:** Firefox for Android 160 on a network that passes nothing direct, and desktop
  Firefox held to relayed candidates (`media.peerconnection.ice.relay_only`), gathered relayed
  candidates from the hosted relay, got the core's answer, and never connected: "ICE checking,
  no pair selected" (2026-11-26). Chromium on the same relay played. The relay's lines showed the
  core's checks delivered to the browser's allocations and not one byte sent back through them.
- **Cause:** a browser asks a permission (TURN CreatePermission) for each remote candidate's
  address as it first sends there. The relay refused all but its own address, and pion/turn's
  refusal is an error response with no ERROR-CODE attribute. A capture showed Firefox ask for the
  core's private address, then its public one, be refused twice, and never ask for the core's
  relayed address. Chromium asks on. That Firefox treats any refusal but a 403 as the server's
  failure is the lead's recollection of its ICE library's source, not looked up; the capture and
  the fix agree with it.
- **What we do:** the relay grants every permission, and its relayed sockets alone decide what a
  datagram may reach (D560; `internal/relay`,
  `TestRelay_GrantsAPermissionForAnyAddressAndCarriesNothingThere`). Walk the relay in Firefox as
  well as Chromium.

### Firefox fails a public page's requests to a LAN name until its local-network prompt is answered, and again after a grant not remembered

- **Symptom:** at app.orpheum-app.com at home, the page signed in by realm and then sat there:
  every request failed with `TypeError: NetworkError when attempting to fetch resource.`, reported
  dozens of times in the core's log as "a page reported a failure"; another time the page signed in
  but chose the public IPv6 name, and showed no admin. A private window behaved differently from a
  normal one.
- **Cause:** Firefox's Local Network Access (on for everyone from Firefox 151; first behind Strict
  tracking protection in 149) asks before a public origin's page reaches a private address, as the
  core's LAN name resolves to. Until the prompt is answered the request does not go through (held
  while it is up, see below); a grant without "Remember" lasts only for a while, after which requests fail again; and
  one the prompt answered "Block" with is kept per site, so a profile that once blocked never asks
  again. The page had chosen the LAN name while it answered, and kept it.
- **What we do:** the page keeps its requests on a path that works (`web/packages/sdk/src/path-keeper.ts`):
  a request that fails for the network's sake moves the page to another path, the next of the core's
  names that answers, else WebRTC, and is sent again; every 30 s, and when the browser comes back
  online, the page asks whether a better path answers now, so the LAN is moved to once the prompt is
  allowed (webrtc-transport.md W2c items 5 and 6). The page reads the permission's state first (W2c
  item 1) and says why the browser asks (item 8), and the discovery offers the LAN name only to a
  device that seems to be at home (the protocol's §3.2).
- **And with a service worker:** even granted ("prompt action: auto_allow" in the console), every
  request a page made to the LAN name failed once the page's service worker controlled it: the
  health check and the sign-in, made before, went through; the core received each request after
  and Firefox closed the connection (the core logging `http2: received GOAWAY`), the console saying
  "CORS request did not succeed", and the page, on the public name, was offered no admin. Setting
  `network.lna.blocking` to false made it work at once; Firefox misjudges a load a worker lets pass
  ([Mozilla support 1594177](https://support.mozilla.org/de/questions/1594177)). The worker
  fetching the load itself fails the same way, and broke the page's other requests besides; it was
  withdrawn. A page in the house reaches its core over WebRTC instead, which the check does not
  touch, and the core counts a direct pair from the house as home (D300).
- **Only a burst, near the start:** with WebRTC at home in place (staging, 2026-10-15), the failures
  came once, as a page began, then stopped: the page moved to WebRTC (a direct pair in the house),
  its 30 s look for a better path found the LAN name answering, and every request after, a film's
  chunks too, went there without one failing. Unconfirmed: the connection opened before the worker
  controlled the page is the one that fails, and a new one does not. The film did not stall.
- **Not only a burst:** on the production NAS (2026-10-18), a host's Firefox on macOS moved from the LAN name to WebRTC
  and back 171 times in a 53-minute Watch Together session, 3 to 5 times a minute from start to end: the
  look for a better path found the LAN name answering each time, and its next request failed. The film
  did not stall, but a request failed at each move. The look for a better path now waits twice as long
  after each move away from a failed path, from 30 s up to 10 minutes, and as at first once the browser
  is back online (`betterPathFirstMs` in `web/apps/web/src/kept-path.ts`).
- **The look proved less than the requests need** (staging and the production NAS, 2026-10-20, the owner's
  Firefox, a private window and a normal one): the look's health check, a bare GET, passed at the LAN
  name, and the requests after it failed there with "CORS request did not succeed"; a fresh tab moved
  to the LAN name and back off it several times in its first minute. A better path is now moved to only
  once a request carrying the session's `Authorization` header, sent the way the page's requests go,
  comes back from it (`carriesRequests` in `kept-path.ts`).
- **But no request predicts the next** (staging, the same day, after that): the confirming request
  passed, `/me` after it passed, and `/home` failed; the client's own files had failed the same way
  minutes before. So it is not the preflight alone: Firefox fails some of a LAN name's requests and
  lets others through, whatever they carry. Once the page has moved away from a path twice for a
  request that failed there, it moves to it no more until a reload (`failuresBeforeGivingUp` in
  `kept-path.ts`); at home it stays on WebRTC, a direct pair in the house, which counts as home (D300).
  The hand-off's redemption carries an idempotency key, so a repeat on another path after its answer
  was dropped is given the same session rather than a spent code. VQ49 asks Firefox at home.
- **While its prompt waits** (every time in a private window, which keeps no permission), Firefox
  holds the request that raised it until the prompt goes, then logs "prompt action: (null)" for one
  never answered and fails it. Requests to the LAN name after it fail too. First read as failing at
  once (2026-10-20); the owner's next run (the same day) showed the page on "Connecting to the
  server…" for as long as the prompt was up, its first race waiting on that request, the line
  explaining the prompt not yet shown. The page now reads the permission (`local-network`, or
  `local-network-access` before): while the browser is still to ask, it asks the LAN name once apart,
  which raises the prompt, races without it (`raced` in `web/apps/web/src/discovery-start.ts`), and
  leaves it out of its look for a better path until it is granted, then looks at once; one denied is
  never tried (`web/apps/web/src/local-network.ts`).
- **So Firefox never uses the LAN name** (the owner's choice, 2026-10-20). With the prompt raised
  only at home and allowed, on the production NAS, the page moved to the LAN name and its API requests went
  through, and the film's chunks, which the service worker fetches, failed there at once, as on every
  test before. Allowing it bought the person a prompt and nothing else, so in Firefox the page treats
  the permission as refused: it never tries the LAN name and never prompts, and WebRTC carries
  everything, a direct pair in the house (`usesLanName` in `web/apps/web/src/local-network.ts`). The
  browser is named because nothing can be tested for in advance; re-check when Mozilla bug 1594177's
  fault is fixed.
- **Evidence:** the production NAS's and staging's logs, 2026-10-15, Firefox 157 on macOS; [Mozilla bug
  2059274](https://bugzilla.mozilla.org/show_bug.cgi?id=2059274) on when Firefox asks;
  undoing a block: the site's permissions in the address bar, or `about:preferences#privacy`'s
  permission settings.

### Firefox on macOS freezes on HEVC chunks that start on a CRA keyframe

- **Technology:** Firefox 154 and later on macOS (156 and 157 seen), MSE with HEVC, and x265's open-GOP keyframes.
- **Symptom:** the owner's film (10-bit HEVC by x265) froze at any start but the film's beginning:
  the player spun, paused at readyState 1, while its chunks kept arriving on a fast link. Safari
  played it everywhere, and so did Firefox from 0:00. Nothing says so in advance: `isTypeSupported`
  says HEVC is playable, and it is, from an IDR.
- **Cause:** x265's keyframes after the first are CRA, not IDR, so every chunk but the first starts on a CRA.
  Since Firefox 154, on macOS only, Firefox's MP4 demuxer demotes a CRA to a non-keyframe (a workaround for
  a VideoToolbox decode failure, Mozilla bug 2049615). File playback falls back to an earlier IDR. An MSE
  append has none to fall back to, so the coded frame group never opens and every sample is dropped
  silently: appends succeed, `readyState` stops at HAVE_METADATA, and `buffered` stays empty. Captured at the
  moment of giving up, the picture's buffer was empty, the sound's held 416.24–501.78, and hls.js reported
  `bufferAppendNoProgress: Fragment append did not increase buffered coverage`.
- **Known upstream:** [Mozilla bug 2065822](https://bugzilla.mozilla.org/show_bug.cgi?id=2065822), "MSE
  silently drops an HEVC coded frame group that starts on a CRA picture (macOS, Gecko >=154)", NEW. A patch
  (treat every IRAP as a random access point, skip undecodable RASL pictures in AppleVTDecoder) was attached on
  2026-08-27 and has not landed. The reporter found **no container-level workaround**: `tfhd`/`trun` flags,
  split init segments, SourceBuffer modes, and relabelling the CRA as IDR_N_LP or BLA_N_LP all failed. Their
  shipped workaround re-encodes to H.264 in the browser. Re-check this entry when Firefox updates; once the fix
  ships, the original picture plays mid-film again and D266 stops firing for it on its own.
- **It fails from the start too** (the owner's profile, Firefox 157.0.1 on a Mac, 2026-11-04, an
  episode, one IDR then CRAs): Gecko's `MP4Demuxer::GetNextSample` under `MOZ_APPLEMEDIA` marks an HEVC
  sample a keyframe only when it is an IDR (`H265::IsKeyFrame`), and MSE's `TrackBuffersManager` demuxes
  through it. The film's picture then has one random access point, its first; hls.js's removal of the
  played 0–4.96 s runs, as MSE's coded frame removal does, to the next random access point, there is none,
  and the whole picture buffer (0.08–96.77 s) went. Each chunk appended after starts at a CRA and was
  skipped whole ("skipping sample"): `bufferAppendNoProgress`, a hiccup a few seconds in.
- **Still so in Firefox 161** (the owner's Mac, staging, 2026-12-03, file 2855, a copied HEVC picture resumed
  at 342.4 s): the sound was held from 342.09 s and the picture only from 360.07 s, each chunk before it
  appended with `bufferAppendNoProgress`, the page left at "Getting ready to play". The player gave nothing
  up ("not judged unplayable, too little loaded ahead"), so the limit was raised by hand from this log.
- **What we do:** D413. Firefox on a Mac up to the last release seen to fail (`lastFirefoxStartingHevcOnlyAtIdr`,
  161) lists no HEVC among the formats it plays, so an HEVC film starts at its twin or a quality made from
  it. **Re-check:** a later release is offered HEVC again on its own. Where the core logs a given-up own picture
  (`logUnplayables`, by device) from a device whose playback started in Firefox on a Mac past the number
  (the start's log names the user agent), raise it to that release and add the
  run here; where a new release plays 5667 from the start and after a seek, the fix has shipped: remove
  the branch. `web/packages/sdk/src/playable-formats.ts` (`startsHevcOnlyAtIdr`).
  Before D413, D266 alone: a quality is given up for the playback, with every quality above it, and the video's
  decoding is built anew (`recoverMediaError`). This happens at once when two of its chunks are held nothing
  of, or after 6 s standing still while two chunks arrive. The core logs the quality, with the video as it
  was. The 6 s count only while what the video plays is loaded where it
  stands, a seek's sound coming late being no sign; the held-nothing count needs nothing loaded, since this
  picture is never loaded anywhere. Requiring it loaded for both left a Mac in a group waiting on
  the owner's film for good (the owner's test, 2026-10-12).
  `web/packages/player/src/abr-choice.ts` (`isUnplayable`, `chunksNotHeld`); `web/packages/player/src/abr.ts`
  (`#lookAtPlaying`, `notHeld`); `internal/core/api/report.go` (`logUnplayables`).
- **Evidence:** D266; [owner] 2026-10-07 (Safari plays it, Firefox from the start only) and 2026-10-08 (the
  empty picture buffer and `bufferAppendNoProgress` above, 05:16 UTC on staging); [web] Mozilla bugs 2065822
  and 2049615, read 2026-10-08.
  **[web]** re-checked 2026-10-08: [Mozilla bug 2065822](https://bugzilla.mozilla.org/show_bug.cgi?id=2065822)
  is still NEW (last change 2026-10-05; marked as regressed by 2049615, release status set so it counts as
  confirmed); [Mozilla bug 2049615](https://bugzilla.mozilla.org/show_bug.cgi?id=2049615), "Seeking in video
  fails", RESOLVED FIXED in 154, is the regressor. Related: [Mozilla bug
  2072130](https://bugzilla.mozilla.org/show_bug.cgi?id=2072130), "MP4+H264 keyframe workarounds likely cause
  more seeking issues than they solve", ASSIGNED, patches attached 2026-09-15/29 that argue for removing the
  MP4 demuxer's keyframe special-casing (H.264 only so far); [Mozilla bug
  2006226](https://bugzilla.mozilla.org/show_bug.cgi?id=2006226), HEVC in MKV freezing after a skip, FIXED in
  158 (file playback, not MSE; does not cover our case).
- **Caution:** agent-failures A22 (2026-10-06) records an earlier wrong diagnosis, "Firefox can't decode
  HEVC". Part of that freeze was our own gap bug. A stall report taken *after* a
  rebuild showed the sound missing instead: that was the new pipeline refilling, not the cause.
- **Firefox on Linux plays the same chunks:** headless Firefox 155 on Linux, through Playwright against
  staging on 2026-10-07/08, played the owner's film's own picture from mid-film chunks, picture and
  sound buffered alike: the demotion is under `MOZ_APPLEMEDIA`, macOS only.

### Firefox on the desktop fires no `online` event when the network returns

- **Technology:** Firefox on the desktop (157 on macOS seen), `navigator.onLine` and the window's
  `online`/`offline` events.
- **Symptom:** with the Mac's Wi-Fi off for about a minute and on again, Firefox's page came back about
  45 s after the Wi-Fi did, where Chrome's came back at once (the owner's VQ139 run, staging,
  2026-10-29), the WebRTC transport's at-once retry on `online` (the entry above) having worked for
  Chrome alone.
- **Cause:** on the desktop, Firefox's `navigator.onLine` is reported false only when the person
  chooses "Work Offline" (a change of Firefox 59, by the reports below; not checked in a Firefox
  here): a network going or coming back moves it in neither direction, so no `online` event comes. The page's transport then had nothing to cut its wait short: its wait between tries had grown
  to `replaceMostMs` (10 s) through the outage, and a try made on no network could run out its own
  bounds (gathering and connecting, `connectTimeoutMs` each) before the next began; the timeline adds
  up to about 45 s. That Firefox fired nothing on the owner's Mac is inferred from the code and the
  timings, not logged.
- **What we do:** never rely on `online` to hear the network back. A try whose offer reached no server
  (its signaller's post failed with fetch's `TypeError`, as with no network) fails as `Unreached`
  (`web/packages/sdk/src/discovery.ts`, `rtc-reopen.ts`), and the transport tries again after
  `unreachedRetryMs` (2 s), its wait not grown and started over, so the tries themselves are how the
  page hears its network back; a connection up after none tells `onBack`, and the session and live
  sockets connect again at once. `online` still cuts a wait short where it comes.
  `rtc-network-loss.test.ts`; VQ197.
- **Not covered:** a page on a core's direct HTTPS name, not WebRTC, hears its way back only by
  `online` (`kept-path.ts`'s pathBack), so in Firefox its session socket waits out its own reconnect
  wait (up to `longestReconnectWaitMs`, 30 s) after the network returns.
- **Evidence:** **[owner]** VQ139's run (Firefox ~45 s, Chrome quicker). **[web]** [Mozilla bug
  654579](https://bugzilla.mozilla.org/show_bug.cgi?id=654579), "navigator.onLine always returns true
  for desktop Firefox unless 'work offline' is manually selected"; write-ups of `navigator.onLine`
  (MDN's page among the results) on the Firefox 59 change, and that macOS gives no event as Wi-Fi is
  turned off (searched 2026-10-31).

### Firefox sets a failed video's `error` a task before it fires the `error` event

- **Technology:** Firefox 155 (headless, Linux, the pinned Playwright's), `HTMLMediaElement.error` and
  its `error` event, for a source that fails to load (a 404: `MEDIA_ERR_SRC_NOT_SUPPORTED`).
- **Symptom:** a test that polled until the video's `error` was set, then read the Play page, found
  the page not yet told of the failure: its play button still named Pause, as for a film waiting to
  start, though the video was paused and had failed. A moment later it named Play. Chromium never
  showed it.
- **Cause:** Firefox sets `error` and fires the `error` event in different tasks, so a timer between
  them sees the error with the event still to come. The HTML standard sets the attribute and fires the
  event in one task; older drafts queued the event, which may be what Firefox keeps. Firefox's own
  source not read.
- **What we do:** the page reads a video's failure at its `error` event (`player-controls.tsx`'s
  standing events, `film-waits.tsx`'s `isPausedAsAsked`), which is right in both orders. A test that
  waits for a failed load waits for the event, not the attribute (`web/apps/web/src/test-walk.tsx`:
  the walk's `isVideoFailureHeard`).
- **Evidence:** **[measured]** 25 runs of the upright Play page in each browser, 2026-11-30: in
  Firefox, in 9 of 25 the poll that saw `error` ran before the video's `error` event and the button
  read Pause; never in Chromium. CI's one Firefox failure of the upright test, 2026-11-30. **[web]** a
  search for a Firefox report found none (2026-11-30); the standard's
  [media element section](https://html.spec.whatwg.org/multipage/media.html) sets the attribute and
  fires the event together.

### Firefox offers no RED (redundant audio) for Opus

- **Technology:** Firefox WebRTC.
- **Symptom:** `RTCRtpReceiver.getCapabilities("audio")` lists no `audio/red`, so plain Opus is negotiated and
  voice has less loss protection.
- **Cause:** Firefox's `DefaultCodecPreferences.cpp` has no audio RED [source].
- **What we do:** RED is preferred where it is listed. A pair with Firefox is held only to best-effort voice
  bounds on the *lossy* profile.
  `web/packages/sdk/src/together-voice-codec.ts:73-86`; `web/e2e/acceptance-server.ts:28`;
  `web/e2e/acceptance.spec.ts:264-276`.
- **Evidence:** D262 §3, D263 §2; `research/voice-bad-links.md` §3 "RED".
  **[web]** [Mozilla bug 1801367](https://bugzilla.mozilla.org/show_bug.cgi?id=1801367), "Support RFC 2198
  redundancy (RED) for audio": ASSIGNED (Philipp Hancke); a patch "implement audio/red for WebRTC" was
  attached 2026-06-18 and has not landed (checked 2026-10-08). The patch enables RED only when it comes before
  Opus in the codec order, as Chrome does, so our "prefer RED where listed" code should pick it up unchanged
  once it ships. Related: [Mozilla bug 1886010](https://bugzilla.mozilla.org/show_bug.cgi?id=1886010), DRED
  and LACE/NoLACE with Opus 1.5, NEW.


### Firefox lists no devices to a page without the focus

- **Technology:** Firefox, `navigator.mediaDevices.enumerateDevices()`.
- **Symptom:** in the firefox browser test of a signed-in guest who joins by the link, the guest's
  bar never drew Talk: its promise from `enumerateDevices()` was still pending 3 s on, though
  `document.hasFocus()` said true; the host's page, brought forward first, listed its microphone.
  The bar's Talk shows only where a microphone is listed (`useHasMicrophone`,
  `web/apps/web/src/has-microphone.ts`); the session panel's Talk it replaced (D782 §2) never asked.
- **Cause:** the spec lets a browser wait to list devices until the document is fully active and
  has focus, and Firefox does; `media.devices.unfocused.enabled` turns the wait off, a pref for
  test harnesses. Playwright's emulated focus is not the focus Firefox waits for.
- **What we do:** the browser test brings the page forward before it presses Talk
  (`turnVoiceOn`, `web/e2e/together-pages.ts`), as a person looks at the page they press on. A real
  page in the background lists its devices once it has the focus, and Talk shows then.
- **Evidence:** [measured] browser tier (Playwright Firefox), 2026-12-21: pending without, passing
  with `bringToFront`. **[web]** [Mozilla bug 1859732](https://bugzilla.mozilla.org/show_bug.cgi?id=1859732)
  (the wait is the spec's foreground step; the pref avoids it);
  [Mozilla bug 1740824](https://bugzilla.mozilla.org/show_bug.cgi?id=1740824) (the pref, added for
  testing) (read 2026-12-21).

### Firefox keeps `AudioContext.resume()` pending until it lets the page play sound

- **Technology:** Firefox autoplay policy + Web Audio.
- **Symptom:** voice hung at "Asking for your microphone" because opening the microphone awaited the context's
  resume.
- **What we do:** `resume()` is fire-and-forget, never awaited.
  `web/packages/sdk/src/together-voice-browser.ts:227-247` (comment at `:236-238`).
- **Evidence:** [measured] browser tier (Playwright Firefox), 2026-10-06; fix 22fba2c0;
  `research/audit-2026-10-06.md` §1.
  **[web]** this is the specified behaviour, not a Firefox bug: the [Web Audio spec's
  `resume()`](https://webaudio.github.io/web-audio-api/#dom-audiocontext-resume) says "If the context is not
  allowed to start, append promise to [[pending promises]] and [[pending resume promises]] and abort these
  steps", so any browser that blocks autoplay may leave the promise pending until a gesture (read 2026-10-08).
  Unrelated open ordering bug: [Mozilla bug 2070740](https://bugzilla.mozilla.org/show_bug.cgi?id=2070740),
  suspend/resume/close promises resolving out of order, NEW. **Contradicts:** the heading frames this as
  Firefox-specific; the spec allows it in every browser, so the never-await rule applies everywhere.


### Firefox on Android makes a "call" of gain control and noise suppression, even with echo cancelling off

- **Technology:** Firefox for Android, getUserMedia.
- **Symptom:** with voice on, the film was turned down and the volume buttons stopped changing its volume.
  Chrome on Android does this only for echo cancelling (see 3.1).
- **Cause:** presumably the audio session switches to communication mode. Unverified for Firefox.
- **What we do:** `shouldTogetherVoiceBrowserLevelMicrophone` (`shouldBrowserLevelMicrophone`) was off by default
  until D747 turned it on: with all three switches off, Firefox 162 on Android 17 sent almost nothing of
  the owner's voice (microphone level about 0.0001), and with it on the film was not turned down and the
  volume buttons still worked (the owner, 2026-12-18).
  `web/packages/sdk/src/together-voice-browser.ts:13-18`; `web/packages/sdk/src/together.ts:109,121`;
  `internal/core/settings/registry.go:296-301`; `internal/core/together/messages.go:262-267`.
- **Evidence:** [owner] 2026-10-07, Firefox 157 on Android 16; VQ23.
  **[web]** [Mozilla bug 1711032](https://bugzilla.mozilla.org/show_bug.cgi?id=1711032), "Android headset
  microphone does not work when EchoCancellation is disabled" (NEW): its comments trace Firefox's input path
  to `passThrough = !(aec || agc || noise)` in `MediaEngineWebRTCAudio.cpp`, and cubeb opens a *voice* input
  only when `passThrough` is false (cubeb_opensl.c, 2021). That sharpens our unverified cause: any one of the
  three processing switches, not echo cancelling alone, selects the voice-communication input. [Mozilla bug
  1839885](https://bugzilla.mozilla.org/show_bug.cgi?id=1839885), "Add APIs for controlling platform/hw echo
  cancellation and other processing on Android", NEW. No report of the film being turned down found (searched
  bugzilla.mozilla.org, 2026-10-08).

### Firefox's peer connection after a network loss: "disconnected" for half a minute, its states not moved together, and an old connection never comes back

- **Technology:** Firefox WebRTC (`RTCPeerConnection`), seen with Firefox 157 on macOS.
- **Symptom:** with Wi-Fi off for a minute and on again, a page's WebRTC connections to the core never came
  back: the core closed them at its consent timeout, and nothing more came from Firefox, no offer and no
  report, for many minutes, its Play page spinning, where Chrome on the same Mac connected again within 50 s.
- **Cause:** partly unverified. What is known: Firefox marks ICE `disconnected` when a consent check goes
  unanswered for 5 s and `failed` only some 25 s later (six unanswered checks, 30 s), so a connection lost
  with the network sits `disconnected` for half a minute; it watches `iceConnectionState` and
  `connectionState` apart and does not move them together; it gathers no new candidates for a connection
  that lives through a network change, so an old connection never recovers by itself (only a new one, made
  on the new network, does); and older releases closed every peer connection themselves on going offline,
  with only a `signalingstatechange` to say so. Which of these left the owner's page with no new connection
  is not known: the page, then, replaced a connection only on a `connectionstatechange` it may never have
  had, and a try to make a new one had no bound on its signaller's post, so one that hung held the
  transport's only opening for good.
- **What we do:** never rely on one state or its event. `watchGone` (`web/packages/sdk/src/rtc-peer.ts`)
  judges `connectionState`, `iceConnectionState` and `signalingState` together, at each of their events and
  every `peerLookEveryMs` (1 s) besides; either state `disconnected` for `disconnectedGraceMs` (5 s), or
  `failed`/`closed`, or signalling `closed`, takes the connection as gone; one whose browser can restart
  its ICE restarts it at once on `disconnected` instead, and is gone only when that fails ([the macOS
  entry](#macoss-temporary-ipv6-address-renewed-on-a-wi-fi-rejoin-kills-every-webrtc-connection-on-the-old-address);
  a Firefox that does not regather, bug 1552402, fails it and is replaced). A try to make its replacement is
  given up after `openTryMostMs`, its signaller's post aborted; failures are tried again after a wait that
  doubles to `replaceMostMs` (10 s), and at once on the window's `online` event, a try under way then given
  up (it began on the network that went). The connection back reports to the core's log how long the page
  had none, why it took the last as gone, and how its tries went. `rtc-network-loss.test.ts`; VQ130.
- **Evidence:** **[owner]** 2026-10-29, staging, VQ128's session: Mac Firefox 157 (`over=webrtc
  localNetwork=denied`) never connected again; Chrome did. **[web]** Mozilla's WebRTC blog, ["ICE
  connected or not"](https://blog.mozilla.org/webrtc/ice-disconnected-not/): consent checks every 5 s,
  `disconnected` after 5 s without a reply, `failed` about 25 s later. [Mozilla bug
  1552402](https://bugzilla.mozilla.org/show_bug.cgi?id=1552402), "WebRTC peer connection does not
  recover from network change using iceRestart" (duplicate of 1548318): Firefox does not regather
  candidates for a live connection after a network change. [Mozilla bug
  1276559](https://bugzilla.mozilla.org/show_bug.cgi?id=1276559), "Changing wifi networks triggers
  offline mode which closes peer connections prematurely": signalling went `closed` with no other state
  event (fixed by bug 1318180, 2017, so not seen since, but the reason the signalling state is watched too).
  [Mozilla bug 852665](https://bugzilla.mozilla.org/show_bug.cgi?id=852665), on transport termination
  being reported late. RTMA's ["Disconnected vs Failed ICE Connection
  States"](https://www.real-time-media-architecture.com/webrtc-protocol-stack-signaling-servers/connection-recovery-ice-restart/disconnected-vs-failed-ice-connection-states/)
  says Firefox flags `disconnected` within about a second of its packets stopping, sits near the 30 s
  ceiling before `failed`, and keeps the ICE and connection states less tightly coupled than Chrome.
  No report found of a data channel's `close` coming for a connection lost with its network: the spec
  closes such a channel without its closing procedure (searched 2026-10-29).

---

## Safari / iOS / WebKit


### Safari moves no focus to a pressed button

- **Technology:** Safari and every WebKit browser, by design (2026-12-29); Chromium and Firefox on
  Linux and Windows focus a pressed button.
- **Symptom:** a text field left by a press on a button tells its `blur` (`focusout`) no
  `relatedTarget`: the button pressed is not where focus goes, so a field judging its leaving by
  where focus goes cannot tell Cancel from a press on nothing.
- **Cause:** WebKit focuses no button, checkbox or other non-text control on a mouse press,
  matching the Mac's own controls; the bug asking otherwise was closed as intended. **[web]**
  [WebKit bug 22261, "Clicking on a non-text input element does not give it
  focus"](https://bugs.webkit.org/show_bug.cgi?id=22261) (filed 2008, RESOLVED WONTFIX, "This is
  behaving as intended", comment 68); MDN's `<button>`, ["Clicking and
  focus"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/button#clicking_and_focus):
  "Most browsers do give focus to a button being clicked, but Safari does not, by design".
- **What we do:** the file picker's path field judges its leaving (file-picker.md §3.3) by what the
  last pointer press inside the picker was on, else by `relatedTarget`, never by a timer:
  `useLeavingJudged` in `web/apps/web/src/file-picker-focus.ts` records the `pointerdown` target in
  the capture phase, which every browser sends before the field's `blur`, and forgets it at a key.
  A press on Cancel, ‹, a row or a suggestion acts as itself and opens nothing typed; a press on
  nothing that acts opens what is typed. `src/file-picker.browser.test.tsx`, "the path field left by
  a press", runs in Chromium and Firefox; no Safari runs in the gate, so the pointer path is the one
  both take there.


### An app's built-in browser on iOS runs no service worker

- **Symptom:** a Watch Together guest in Berlin (2026-11-02, staging) opened her link from Telegram
  on her iPhone and was told "This browser can't play from the server". The core logged the
  connection held and ended 92 ms later with no request. The same link opened in Safari played.
- **Cause:** an app's built-in browser on iOS is a `WKWebView`, which runs service workers only for
  an app that declares App-Bound Domains ([WebKit: App-Bound
  Domains](https://webkit.org/blog/10882/app-bound-domains/)); a messenger opening any link declares
  none. Android's `WebView` (its user agent says `; wv)`) has none either unless the app wires it
  up. A page carries its media over WebRTC through its service worker, so it cannot play there. A
  web view on iOS has no `Safari/` token in its user agent, where Safari, Chrome (`CriOS`) and
  Firefox (`FxiOS`) there all have one.
- **What we do:** the gate's no-service-worker page (`web/apps/web/src/open-in-browser.tsx`) finds
  a web view by its user agent, names the app where the user agent does, and says to open the link
  in Safari (iOS) or Chrome (Android), with a "Copy link" button and the link shown to select where
  the app refuses the copy.
- **Not covered (2026-12-03):** an app's browser on an iPhone whose user agent is a whole Safari
  one, naming no app: Telegram's, by the owner's word (a guest's report, production): the page takes it for an ordinary browser
  and shows its general text. Filed for the next batch in the plan file.


### Chrome on iOS draws its page short of the screen, turned sideways

- **Technology:** Chrome on iOS (158, iOS 18.5, 2026-11-11), which runs on WKWebView. Safari on the
  same phone fills the screen.
- **Symptom:** the Play page, its film filling the window, turned sideways showed grey under the
  film and beside the notch. Pinched smaller, then turned, the page was drawn far larger than the
  screen.
- **Cause:** Chrome's own web view, not the page. The page's log of its sizes on the owner's iPhone,
  896 by 414 points sideways, showed the window itself (`outerWidth` by `outerHeight`) 808 by 275,
  the page filling it at a zoom of 1, and every `env(safe-area-inset-*)` 0: the grey is Chrome's,
  outside the page, and nothing the page draws reaches it. `viewport-fit=cover` changed nothing
  there. Holding the zoom at 1 through the viewport's scale limits as the phone turned made it
  worse: the page stayed zoomed to 2.16 until the tab was closed. **[web]** Others report Chrome
  and Firefox on iOS drawing a page squashed after a turn
  ([piunikaweb](https://piunikaweb.com/blog/chrome-content-on-ios-gets-squashed-on-changing-orientation-for-some),
  [Mozilla bug 1147157](https://bugzilla.mozilla.org/show_bug.cgi?id=1147157)).
- **What we do:** nothing in the page. Full screen (the player's ⤢), which on an iPhone is iOS's own
  player, fills the whole screen in Chrome too (the owner, 2026-11-11).
- **Evidence:** the owner's iPhone, photos and the page's log of its sizes, 2026-11-11 (A68).


### No browser on iOS has Google's Cast sender

- **Technology:** every browser on iOS and iPadOS (2026-11-28), Chrome included, which there is
  WebKit under Chrome's own interface.
- **Symptom:** on an iPhone the Cast menu lists the household's other devices but no Chromecast,
  in Chrome as in Safari.
- **Cause:** Google's Cast Web Sender SDK works through Chromium's own Cast support, on Chrome for
  the desktop and Android (and Edge). **[web]** Google's
  [Web Sender documentation](https://developers.google.com/cast/docs/web_sender) names those
  alone; on iOS a page cannot reach a Chromecast, only an app built with the iOS Cast SDK can.
- **What we do:** nothing more: cast-sdk.ts loads the sender, which never says casting is
  available there, so the menu offers no Chromecast. A device running the web app (a Fire TV, a
  browser) is cast to from an iPhone as from anywhere, since that is our own messages (D434). A
  Chromecast from an iPhone waits for a native app.
- **Evidence:** the owner's question about an iPhone, and Google's documentation, 2026-11-28.

### Chrome on iOS refuses a film's start a moment after the press

- **Technology:** Chrome on iOS (158, iOS 18.5, 2026-11-11), on WKWebView, as every iOS browser is.
  Safari on the same phone starts the same film.
- **Symptom:** Play on a film's page opened the Play page black, nothing over the picture, the film
  never starting.
- **Cause:** the Play page asks its video to play once enough is loaded, after the press that opened
  it, and Chrome no longer counts the press by then: the core's log said `NotAllowedError`,
  `pressLive=false pressed=true lastPress=581 ms ago` (start-refused.ts). WebKit lets a video play
  that was once played during a press, for good. **[web]** WebKit's maintainers hold that a
  navigation carries no press with it ([WebKit bug 254580](https://bugs.webkit.org/show_bug.cgi?id=254580));
  the usual answer is to play inside the press itself, or to show a Play button when play() is
  refused.
- **What we do:** both. On an iPhone or an iPad, the press of a link to a Play page plays and at
  once pauses a new video, and the Play page plays its film in that one
  (video-pressed-for-play.ts, VQ297); a start refused all the same shows the overlay, Play focused,
  and "Paused — press Play to start." (start-refused-shown.tsx, VQ296).
- **Evidence:** the owner's iPhone and the core's log on staging, 2026-11-11.

### An iPhone keeps a picture's old box when its source changes as the phone turns

- **Technology:** `<picture>` with a `<source media>` in WebKit on iOS (Chrome 158 on iOS 18.5,
  2026-11-11).
- **Symptom:** the banner's logo, a `<picture>` whose source is the laurel alone below 600 px and the
  wordmark above, came back from the Play page held upright with the laurel drawn at the start of the
  wordmark's width: "rpheum" an empty space under the link's line, the places pushed under the tray.
  Turning the phone sideways and back drew it right.
- **Cause:** unverified. WebKit swaps the image as the media query changes but keeps the box laid out
  for the image before. **[web]** No report of exactly this was found. The nearest are WebKit bugs
  [277093](https://bugs.webkit.org/show_bug.cgi?id=277093) (a changed image's intrinsic size not
  invalidating its layout) and 266601 ("Image size not being recalculated after image loads").
- **What we do:** two images, the stylesheet showing the one for the width
  (`web/apps/web/src/app-shell.tsx`'s `HomeLogo`, `app-shell.css`), so neither box is resized when
  the phone turns. VQ295.
- **Evidence:** the owner's iPhone, 2026-11-11.


### iPhone Safari moves a range slider only by a touch that starts on its thumb

- **Technology:** `<input type="range">` in Safari on iOS (seen on iOS 18.5, 2026-10-12).
- **Symptom:** the owner's Watch Together volume sliders "wouldn't move unless I hit it just so": a tap on
  the track does nothing, and a slide moves the slider only when the finger landed on its small thumb.
- **Cause:** WebKit's touch handling of a native range starts a drag only from the thumb; a touch elsewhere
  on the track is neither a jump nor a drag.
- **What we do:** every volume slider is one `VolumeRange`, which takes `touchstart` and `touchmove` itself
  (not passive), sets the value where the finger is along the slider and follows it, and is 44 px tall
  with `touch-action: none` so the page does not scroll under the finger. A mouse uses the native slider.
  `web/apps/web/src/volume-range.tsx`, `volume-range.css`. VQ31.
- **Evidence:** the owner's iPhone, 2026-10-12. **[web]** Others met it widely enough that Plyr's author
  wrote a library for it alone, [RangeTouch](https://github.com/sampotts/rangetouch) ("make
  `<input type='range'>` sliders work better on touch devices"), which does the same: it sets the value
  from the touch's position.


### Safari on an iPhone met a 401 at the end of the core's same-origin 307 to an image's nearest size

- **Technology:** Safari on the test iPhone, the web client on staging, 2026-12-24; images loaded
  through the service worker (`sw.ts`'s media answer), whose page fetches them with credentials.
- **Symptom:** the bar's poster of one film stayed blank. Its portrait-m and portrait-l, never made
  for a source too small, were answered with a 307 to portrait-s, and the core logged a 401 on
  portrait-s every 30 s; the same portrait-s asked for directly was answered 200.
- **Cause:** not settled. The followed request arrived without a media credential the core takes:
  either Safari dropped the cookie or the `Authorization` header across the redirect, or it sent a
  `Sec-Fetch-Site` the media cookie is refused with (`media_cookie.go`'s `cookieValue` takes only
  "", `same-origin` and `none`). tcpdump on staging saw nothing readable: the hop from the edge to
  the core is TLS.
- **What we do:** the core redirects no image. A size not held is answered with the nearest size's
  bytes, marked `no-store`, and the service worker keeps only answers marked `immutable` (D828).
- **Evidence:** staging's core log and direct fetches, 2026-12-24.

### A Private tab in Safari on an iPhone loses the site's storage when Safari is started again

- **Technology:** Safari on the test iPhone, driven over USB (`pymobiledevice3`), 2026-12-09.
- **Symptom:** the phone showed the sign-in page with no local storage and no cookie, twice: after
  nine days unused, and again four hours after a sign-in.
- **Cause:** the tab was a Private one. Its storage lasts only while Safari runs, and the lead's
  driving launches Safari anew each time. First taken for Safari's seven-day cap on script-written
  storage, which four hours ruled out.
- **What we do:** nothing in the product. Driving the test iPhone, see that the tab is an ordinary
  one before reading anything into an empty storage.
- **Evidence:** [owner] 2026-12-09, looked at the phone: "The iphone was in a private tab."

### Safari's requestVideoFrameCallback gives a mediaTime that is not the film's

- **Technology:** Safari on macOS (the owner's MacBook Air, 2026-11-04), `requestVideoFrameCallback` on an
  MSE video, an HEVC film's own picture and another film alike.
- **Symptom:** the play page's line said the picture was "-3787722337 ms behind the sound"; a few minutes
  later, on another film, "-3787958372 ms": each frame's `mediaTime` about 3.79 million seconds past the
  element's `currentTime`, growing with the wall clock (236 s more about four minutes later).
- **Cause (likely):** the figure runs with time, not with the film, so it is a clock: about 43.8 days
  against the Mac's 54 days up, the gap of about 10 days fitting the host clock (`mach_absolute_time`),
  which stops while the Mac sleeps. The spec says `mediaTime` is the frame's presentation time in the
  film. No matching report was found: [WebKit bug 316190](https://bugs.webkit.org/show_bug.cgi?id=316190)
  is a huge `mediaTime` for a canvas stream (fixed 2026-06), [WebKit bug
  283448](https://bugs.webkit.org/show_bug.cgi?id=283448) the frame before a seek's.
- **What we do:** a sample whose picture is more than 10 s from its sound is told as not measured, the
  line saying the browser does not say. `web/apps/web/src/frame-timing.ts` (`farthestBehindSoundMs`).
  Re-check when Safari updates: a sane figure on the Mac means it is fixed.
- **Evidence:** [owner] 2026-11-04, staging, two films in Safari on the Mac, and `uptime`; [web] WebKit bugs
  316190 and 283448, read 2026-11-04.

### Safari's `currentTime` stands still for up to about 250 ms after play, seek or a rate change

- **Technology:** WebKit media players (MSE, ManagedMediaSource and native HLS), Safari 18.4-26.x. On 18.3 and
  earlier the value runs ahead and then goes *backwards*.
- **Symptom:** the position reads as not advancing, which looks like false drift and causes spurious nudges.
  It is linked to the iPhone viewer's "still frame every few seconds, film jumping constantly" (2026-10-06).
  That link is inferred, not confirmed from the logs.
- **Cause:** [source] `MediaPlayerPrivateRemote` freezes its time estimate on `rateChanged` until the next
  GPU-process time update (0.1-0.25 s).
- **What we do:** a settling time (`settleAfterChangeMs`, default 300) in which no nudge is made.
  `web/packages/sdk/src/together.ts:96-100,118`; `web/packages/sdk/src/together-follow.ts:272,534-551`;
  `internal/core/together/messages.go:258-260`; `internal/core/settings/registry.go:278-279`.
- **Evidence:** D250 §7 (amended 2026-10-06); `research/safari-versions.md` §3-§4.
  **[web]** [WebKit bug 258945](https://bugs.webkit.org/show_bug.cgi?id=258945), "[HTMLMediaElement]
  currentTime shifts after updating playbackRate": NEW since 2023-07, no fix (checked 2026-10-08). It reports
  the time jumping forward or back after a rate change, the same family; no report of the 250 ms freeze itself
  was found.


### Safari's rate nudges stutter or skip, especially with pitch-keeping on

- **Technology:** WebKit `playbackRate` + `preservesPitch`.
- **Symptom:** each rate change may make the sound skip. Rate and seek land 100-500 ms off, against 2 frames or
  less in Chrome and Firefox (hls.js #7616, shaka #2823). Jellyfin turned SpeedToSync off ("failing on Safari").
- **Cause:** inferred: WebKit swaps AVPlayerItem's pitch algorithm when the rate is not 1 [source].
- **What we do:** the `shouldTogetherNudgeKeepPitch` setting, small and infrequent nudges, and seek-only as
  the fallback. `internal/core/settings/registry.go:281-284`. Each player also learns what its rate going back
  to the group's costs it, and a nudge goes on past the group by that much, so it lands on it: on two iPhones
  each nudge's end cost about 220 ms, beyond the 150 ms allowance, and they were nudged some 40 times in two
  minutes, their sound stuttering at each (the owner's tests, 2026-10-08; `learnedLossMs` and
  `driftCorrection` in `web/packages/sdk/src/together-drift.ts`; each nudge's note logs `returnCostMs`).
  Once two returns have cost it more than the drift left alone, the player stops nudging and corrects
  by seeks alone, beyond `togetherSeekOnlyDriftLeftAloneMs` (400 ms), each seek aimed past the
  group by what its seeks have learned to lose, as MediaSync does on Safari (D268 §2;
  `seekOnlyCorrection`; the log's `a player corrects by seeks alone`). VQ27 checks it on an iPhone.
- **Evidence:** D250 §7, D62; VQ22 (open); `research/safari-versions.md` §3, §5; [web].
  **[web]** [WebKit bug 163433](https://bugs.webkit.org/show_bug.cgi?id=163433), "playbackRate update while
  playing creates a small pause in the playback" (about 80 ms on iOS, 300 ms on macOS): NEW since 2016;
  [WebKit bug 225868](https://bugs.webkit.org/show_bug.cgi?id=225868), "REGRESSION: Distorted audio when
  altering playback-rate on HTMLVideoElement" (since Safari 14.1): NEW;
  [hls.js#7616](https://github.com/video-dev/hls.js/issues/7616) closed 2026-05 with the maintainer's advice
  to send Safari bugs to Apple and to change rate or seek only on muted elements, one element playing sound at
  1x; [shaka-player#2823](https://github.com/shaka-project/shaka-player/issues/2823) closed as WebKit 163433
  (all checked 2026-10-08).


### iPhone has no `MediaSource`, only `ManagedMediaSource`, and only from iOS 17.1

- **Technology:** iOS WebKit (every iPhone browser). iPad has classic MSE.
- **Symptom:** `window.MediaSource` is undefined on iPhone, so a probe that uses only MSE misses ManagedMediaSource,
  and hls.js cannot run below 17.1.
- **What we do:** feature detection only. `isTypeSupported` is used only where `MediaSource` exists, otherwise
  `canPlayType`. Watch Together's floor is iOS 17.1 (the page tells older devices to update), and solo
  playback falls back to native HLS.
  `web/packages/sdk/src/playable-formats.ts:64-73`; `web/packages/player/src/hls.ts:38-45`; the `cannotFollow`
  and `cannotHost` strings in `web/apps/web/src/locales/en.ts`.
- **Evidence:** D250 §7; `research/safari-versions.md` §2; [owner] 2026-10-06 (the iPhone at the airport). This
  is a limitation, not a bug.
  **[web]** [MDN
  browser-compat-data](https://github.com/mdn/browser-compat-data/blob/main/api/ManagedMediaSource.json):
  ManagedMediaSource from Safari 17 and iOS 17.1, `MediaSource` "exposed in Mobile Safari on iPad but not on
  iPhone"; [WebKit bug 309965](https://bugs.webkit.org/show_bug.cgi?id=309965), "MediaCapabilities can't be
  used to query ManagedMediaSource support on iPhone": NEW (2026-03), so a MediaCapabilities probe with type
  `media-source` also reports nothing playable on iPhone (checked 2026-10-08).


### iPhone's ManagedMediaSource decides how far ahead the page may load (about 30 s)

- **Technology:** WebKit ManagedMediaSource.
- **Symptom:** `streaming` goes false at 30 s buffered and back true below 10 s, overriding hls.js's
  `maxBufferLength`. Content may be evicted at any time.
- **What we do:** catch-up arithmetic assumes 30 s can be loaded ahead.
  `web/packages/sdk/src/together-follow.ts:35-41` (`playerLoadsAheadMs`).
- **Evidence:** D250 §4; `research/playback-in-practice.md` §1; [source] WebKit `ManagedMediaSource.cpp`. The
  real thresholds on iOS are not device-confirmed (test T5).
  **[web]** [WebKit bug 326390](https://bugs.webkit.org/show_bug.cgi?id=326390), "ManagedMediaSource doesn't
  fire startstreaming after seeking outside the buffered range": NEW, filed 2026-10-05 against Safari 27.0.1
  on macOS and iOS. After `endstreaming` at about 30 s buffered, a seek past the buffer never sets `streaming`
  true again, so hls.js waits forever and the seek never finishes; its repro shows `endstreaming` at 30.1 s
  buffered. [WebKit bug 305712](https://bugs.webkit.org/show_bug.cgi?id=305712), "REGRESSION (iOS 26.2):
  ManagedMediaSource Cold Start Failure" (simultaneous appends to two SourceBuffers on the first MMS after
  Safari starts fail; sequential appends work): NEW (both checked 2026-10-08).


### iOS: an element's volume is read-only to the page, and Web Audio output follows the ring/silent switch

- **Technology:** iOS Safari.
- **Symptom:** `element.volume = x` is ignored. Routing the film through Web Audio to apply a gain would mute it
  on a phone in silent mode.
- **What we do:** `canSetVolume` writes the volume and reads it back. Where it cannot be set, no gain is
  applied, and only a prepared copy with the gain baked in is levelled.
  `web/packages/player/src/gain.ts:18-33,97-104`.
- **Evidence:** D226 §4; VQ13 (open, device check).
  **[web]** Apple's [Safari HTML5 Audio and Video Guide, iOS-Specific
  Considerations](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/Using_HTML5_Audio_Video/Device-SpecificConsiderations/Device-SpecificConsiderations.html)
  [doc]: "The volume property is not settable in JavaScript. Reading the volume property always returns 1";
  [MDN browser-compat-data](https://github.com/mdn/browser-compat-data/blob/main/api/HTMLMediaElement.json)
  says the same for iOS. [WebKit bug 237322](https://bugs.webkit.org/show_bug.cgi?id=237322), "webaudio api is
  muted when the iOS ringer is muted": RESOLVED CONFIGURATION CHANGED; WebKit's Jean-Yves Avenard (2024-09)
  says the default audio session type is `ambient`, hence muted by the switch. **Better workaround:** since
  iOS 17, `navigator.audioSession.type = "playback"` keeps Web Audio playing with the switch on silent (same
  bug, comment 6); the older workaround was a looping silent `<audio>` element. A gain through Web Audio may
  therefore be possible on iOS 17+, subject to the MSE and HLS Web Audio bugs in the next entry.
  **Not adopted (2026-10-08):** it gives the film nothing, since a streamed film through Web Audio is silent
  on Safari (next entry) and an element's volume stays read-only; and voice, the one thing we play
  through Web Audio, played only once the microphone was open, when iOS has already made the session
  play-and-record, which the silent switch does not mute. Setting "playback" then could disturb the
  microphone. It matters again only if something plays through Web Audio without the microphone.
  **Adopted (2026-10-12):** the page's session is "playback" from its start, as a video app's,
  and "auto" only while a microphone is open (`web/packages/sdk/src/page-audio.ts`). That alone did not
  give an iPhone its sound with the switch on: [WebKit bug 323104](https://bugs.webkit.org/show_bug.cgi?id=323104)
  leaves a tab stuck in the switch-muted category after Safari's GPU process restarts, as iOS does freely
  in the background, while every API says playback; quitting Safari cleared it on the owner's iPhone,
  which then played with the switch on. The page heals it by setting "ambient" and, a tick later, its
  type again, at each tap for sound, each return of the page to visible, and each `emptied` of a film's
  video (`healPageAudio`). design/research/ios-silent-switch-2026-10-12.md. VQ38.


### iPhone Safari's native HLS cannot be routed through Web Audio, so it cannot be given a gain

- **What we do:** the gain is carried in the sound's chunks (`CarriedGainDB`,
  `internal/nodeproto/sound.go`; the whole-film prepare carried it until it was retired, D344).
- **Evidence:** D226 §4-§5; VQ13.
  **[web]** [WebKit bug 180696](https://bugs.webkit.org/show_bug.cgi?id=180696), "createMediaElementSource()
  not working with Hls stream": NEW since 2017; [WebKit bug
  306493](https://bugs.webkit.org/show_bug.cgi?id=306493), "Safari: MediaElementAudioSourceNode outputs
  silence for HLS (TS + fMP4) while playback is audible; progressive MP4 works": NEW (2026-01). [WebKit bug
  266922](https://bugs.webkit.org/show_bug.cgi?id=266922), "MediaElementAudioSourceNode doesn't pass audio
  sample data to subsequent node if based on MSE": NEW since 2023, reproduced on iPadOS and, in a 2025
  comment, with hls.js on ManagedMediaSource. **Contradicts:** the limitation is not only native
  HLS: on Safari an MSE or ManagedMediaSource element also gives Web Audio silence, so hls.js on iPhone cannot
  be given a Web Audio gain either (checked 2026-10-08).


### iOS suspends the AudioContext as the microphone opens

- **Symptom:** voice goes silent after getUserMedia.
- **What we do:** `context.resume()` again once the microphone is open.
  `web/packages/sdk/src/together-voice-browser.ts:236-239`.
- **Evidence:** the code comment only, with no date or device test. Related: WebKit 218012 [web].
  Cause unverified.
  **[web]** [WebKit bug 218012](https://bugs.webkit.org/show_bug.cgi?id=218012), "Audio Volume reduces
  considerably on accepting the mic permissions": RESOLVED CONFIGURATION CHANGED. WebKit's youenn fablet
  (comment 5) says capture changes the audio session category; an AudioContext created before capture plays
  quietly, and suspending and resuming it during capture restores the volume, which matches our resume after
  the microphone opens. The remainder for Web Audio moved to [WebKit bug
  236219](https://bugs.webkit.org/show_bug.cgi?id=236219), "[iOS] Volume of non MediaStreamTrack-based audio
  reduces when capturing microphone": NEW. Workarounds reported there: render Web Audio through a
  `MediaStreamAudioDestinationNode` (youenn, 218012 comment 32), or set `navigator.audioSession.type =
  'play-and-record'` before capture and `'playback'` after (comment 37, iOS 16.4+), though later comments say
  it works only sometimes and routes playback to the receiver. [WebKit bug
  273511](https://bugs.webkit.org/show_bug.cgi?id=273511), "AudioContext stuck on Interrupted" (`resume()`
  does not help): NEW (all checked 2026-10-08).

### A finger's pointerdown does not let a page start its sound

- **Technology:** Firefox for Android, Web Audio; the HTML standard's user activation.
- **Symptom:** a Watch Together guest on Firefox for Android heard nothing of the host's voice, and
  tapping around the page did not bring it; pressing Talk did. Its `voiceMeasured` lines read
  `playback=elementSuspended playedLevel=0` while `receivedLevel` was 0.1 to 0.25, then
  `playback=webAudio` from the Talk tap on. Trying it again a few minutes later, it did not happen.
- **Cause:** the voice's `AudioContext` was made with no gesture just before, so Firefox made it
  suspended. `resumeAtTaps` resumed it only at `pointerdown`, and the standard's activation-triggering
  input events are `keydown`, `mousedown`, a mouse's `pointerdown`, any other pointer's `pointerup`,
  and `touchend`: a finger's `pointerdown` is not among them, so its `resume()` was refused. Inferred
  from the standard; the device's console was not read. Why the voice's audio element, unmuted and
  not refused, played nothing meanwhile is unexplained.
- **What we do:** resume at every event in `resumingEvents` (`pointerdown`, `pointerup`, `keydown`).
  `web/packages/sdk-web/src/together-voice-browser.ts` (`resumeAtTaps`).
- **Evidence:** [owner] 2026-12-21, Firefox on Android, staging, guest joined by a link; the same
  symptom on 2026-12-20, answered then by one context for the page (`pageVoiceContext`).
  **[web]** [HTML, "activation triggering input event"](https://html.spec.whatwg.org/multipage/interaction.html#activation-triggering-input-event).


### iPhone video fullscreen is not the Fullscreen API, and it leaves page overlays behind

- **Technology:** iOS Safari `<video>`. iPhone has no element fullscreen, and its player is always fullscreen.
- **Symptom:** subtitles drawn by JASSUB over the video vanished in fullscreen ("they stop showing when I
  switch to full screen mode"). `fullscreenchange` never fires for the iPhone's player.
- **What we do:** the chosen track is also given to the browser as a WebVTT track, shown only in native
  fullscreen, and toggled on `fullscreenchange` and on WebKit's `webkitbeginfullscreen`/`webkitendfullscreen`.
  `web/packages/player/src/fullscreen-captions.ts:78-123`.
- **Evidence:** D254, [owner] 2026-10-07 (the owner's phone); VQ25.
  **[web]** [MDN browser-compat-data](https://github.com/mdn/browser-compat-data/blob/main/api/Element.json):
  `requestFullscreen` on iOS Safari is "Only available on iPad, not on iPhone"; [WebKit bug
  206854](https://bugs.webkit.org/show_bug.cgi?id=206854), "Add Fullscreen API to iOS": NEW since 2020;
  [WebKit bug 265438](https://bugs.webkit.org/show_bug.cgi?id=265438), "no fullscreen api functions available
  in iOS 17.2": NEW, where a WebKit engineer notes the iOS Fullscreen API was disabled again from Safari 17.2
  beta 3 (all checked 2026-10-08).

### iOS ends a video's full screen once it is out of the document across a task

- **Technology:** iOS Safari `<video>` in its own full screen (`webkitDisplayingFullscreen`,
  `webkitPresentationMode` "fullscreen"); iOS 18.5.
- **Symptom:** a sound-range change on the test iPhone, the film in iOS's player, dropped it back
  into the page, paused; the next playback, readied in a second video, was refused its play there.
- **Cause:** iOS's full screen belongs to the element. A video removed from the document and put
  back in the same task keeps it and plays on; one out of the document across a task (put back
  after a `setTimeout(0)`, or 300 ms later) loses it, its mode going to "inline", and pauses.
  Pausing it keeps full screen, and so does emptying it in place (its `<source>`/`src` removed and
  `load()` called while it stays in the document): hls.js attached again and played on. Why WebKit
  ends it on a task boundary rather than at removal: unverified.
- **What we do:** an ask-again while a press-readied video is in its own full screen
  (`isInItsOwnFullScreen`, `web/packages/player/src/hidden.ts`) asks in that one video
  (`videoKeptAcrossTheAsk`, `web/apps/web/src/play-handover.ts`): the old view's cleanup moves it,
  in the same task, into a page-level park (`.film-player__parked`, `letGoOf` in
  `web/apps/web/src/film-stage-video.ts`), empties it there, and the next playback's view appends it
  from the park into its slot in one step (`placeVideo`). Inline, an iPhone hands over to a second
  video as every browser does (the owner, 2026-12-11, "Yes, build both"). VQ485.
- **Evidence:** **[staging]** the lead's measurements on the test iPhone, iOS 18.5,
  2026-12-11, film 280 on staging, `webkitPresentationMode` "fullscreen": pause kept it; remove and
  re-append in one task kept it and played on; remove, then re-append after `setTimeout(0)` or
  300 ms, lost it (mode "inline", paused); emptying the source with `load()` in place kept it.
  **[web]** searched, none found, 2026-12-11 (WebKit Bugzilla and Apple's developer forums show
  full screen and DOM moves going out of step on other pages, not this rule).


### A video's own controls put the video itself full screen, and Firefox cannot hide that button

- **Technology:** the browser's own `<video controls>` in Firefox (Android and desktop) and Chromium.
- **Symptom:** a Watch Together guest on Firefox for Android, with the rights to play and seek and so
  the browser's own controls, pressed full screen and got Android's own full screen with none of our
  controls (the owner, 2026-11-07).
- **Cause:** the controls' full-screen button asks for the video element itself, and an element full
  screen shows only itself and its descendants: nothing the page draws over the video is inside it.
  Chromium hides the button with `controlsList="nofullscreen"`; Firefox has no `controlsList`.
- **What we do:** no video shows the browser's own controls: a guest plays on the Play page's
  controls too (`hasControls` is false in `play.tsx` and `together-viewer.tsx`), so the button is
  never offered, and our own Full screen asks for the stage. Until then, the guest's page left the
  video's full screen for the stage's on `fullscreenchange`; that workaround went with the browser's
  controls (the owner, 2026-12-08). VQ285.
- **Evidence:** [MDN, `HTMLMediaElement.controlsList`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/controlsList):
  not supported in Firefox; the [Fullscreen API standard](https://fullscreen.spec.whatwg.org/)
  renders the fullscreen element and its descendants alone in the top layer.

### Safari's native HLS starts on the first variant listed, whatever start hint is given

- **What we do:** a lower start quality, chosen from the remembered link speed, is *listed first* in the master
  playlist (D257 §2).
- **Evidence:** D257 [web/research].
  **[web]** Apple's [HLS authoring specification for Apple
  devices](https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices)
  [doc], item 1.32: "Defaults are the first variant listed in the Multivariant Playlist within a group of
  variants having compatible audio", and the default video variant SHOULD be the 2000 kbit/s one (read
  2026-10-08).


### iPhone Safari loads nothing for a media element until the user has tapped it

- **Symptom:** the film page's hidden warm-up player loads nothing on iPhone.
- **What we do:** on such browsers the warm-up only starts the chunks on the server (D260 §3).
- **Evidence:** D260; `research/safari-versions.md` §3 "preload" [source]. This is a
  limitation.
  **[web]** Apple's [Safari HTML5 Audio and Video Guide, iOS-Specific
  Considerations](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/Using_HTML5_Audio_Video/Device-SpecificConsiderations/Device-SpecificConsiderations.html)
  [doc]: on iOS "preload and autoplay are disabled. No data is loaded until the user initiates it", and
  `play()` and `load()` do nothing unless triggered by a user action (archived 2012 guide, read 2026-10-08).


### iPhone Safari refuses a film's sound that no recent tap started, and a tap long before does not count

- **Symptom:** a Watch Together guest on an iPhone saw one still picture after another and heard
  nothing: her player sat paused, each catch-up seek showing its frame, for the 95 s she watched (the
  owner's test, 2026-10-08, iOS 26.6.2). She had tapped Join 35 s before the film started.
- **Cause:** `play()` on a video with sound is refused with `NotAllowedError` unless a user gesture
  started it; the gesture must be recent, and the element that plays is made only when the film
  starts. A muted video with `playsinline` may play without one. Low Power Mode refuses even that.
- **What we do:** the follower plays a refused film muted, fires `playedMutedEvent` and notes
  `playedMuted`; the viewer's page shows **Tap for sound** over it, whose tap turns the sound on and
  plays it (`soundOnAtTap`, `web/packages/sdk/src/together-follow.ts`; the owner's choice,
  2026-10-08). Before, a refused play was swallowed and tried again each second, silently.
- **Evidence:** **[owner]** staging's log of her session: `playing=false` throughout, drift growing a
  second a second between catch-up seeks. **[web]** [WebKit, "New `<video>` Policies for
  iOS"](https://webkit.org/blog/6784/new-video-policies-for-ios/): videos without audio, or muted, may
  autoplay with `playsinline`; `play()` of a video with sound needs a user gesture, and its promise
  rejects otherwise. Apple's guide (above) [doc].

### Native HLS gives the page no track choice, no quality control and no link measurement

- **What we do:** `setAudioRendition` is a no-op and `estimateKbps` is undefined on the native path, so the
  dialogue-boost switch does nothing there. `web/packages/player/src/hls.ts:65-77`.
- **Evidence:** `research/safari-versions.md` §3 "Quality control", §6; `research/audit-2026-09-27.md`. This is a
  limitation.
  **[web]** **Contradicts:** Safari exposes a native HLS stream's `EXT-X-MEDIA` audio renditions as
  `video.audioTracks` (Safari 7+, [MDN
  browser-compat-data](https://github.com/mdn/browser-compat-data/blob/main/api/HTMLMediaElement.json)), so a
  track choice is possible on the native path, though buggy: [WebKit bug
  297904](https://bugs.webkit.org/show_bug.cgi?id=297904), "REGRESSION (iOS 26): video.audioTracks mislabels
  default language and fails to switch audio tracks reliably with HLS": NEW; [WebKit bug
  301928](https://bugs.webkit.org/show_bug.cgi?id=301928), duplicated `AudioTrack` IDs within one group: NEW;
  [WebKit bug 318785](https://bugs.webkit.org/show_bug.cgi?id=318785), AudioTrack objects re-created in Safari
  26.3-26.5: NEW (checked 2026-10-08). No public API for quality control or link measurement on native HLS was
  found.


### Native-HLS `<video>` (and `<img>`) cannot send an Authorization header

- **What we do:** a media cookie only the byte paths under `/api/v1/bytes/` take, while API calls and
  hls.js use the header. Over TLS it is `__Host-` named, at `/`, as that prefix requires, and a byte
  path takes it only when `Sec-Fetch-Site` is absent, `same-origin` or `none`: every core is one site
  under `orpheum-core.com`, so `SameSite` alone let other cores' pages use or set it (the D308
  audit's F-6). `internal/core/api/media_cookie.go`.
- **Evidence:** D154, D216. This is a limitation that forced the design.
  **[web]** no tracker; it is how media elements fetch. [Stack Overflow
  56146913](https://stackoverflow.com/questions/56146913/using-token-based-authentication-for-html5-video) and
  [68483348](https://stackoverflow.com/questions/68483348/how-do-i-provide-token-in-the-query-string-for-every-subsequent-m3u8-file-reques)
  show the usual workarounds: a header only where a JavaScript player (hls.js, video.js) makes the requests,
  otherwise a cookie, or a token in the URL of every playlist and chunk (searched Stack Overflow and
  whatwg/html, 2026-10-08).


### iOS Safari with the microphone open sends call audio to the earpiece, quietly (WebKit 230902)

- **What we do:** headphones are the supported voice set-up (D63). On a device with a touch screen
  and Safari's audio session, without headphones, the first press of Talk on a page opens the
  microphone and pops up a notice, closed by OK, that only headphones carry the film and the voices
  together (the owner, 2026-10-11, whose iPhone's film went to the earpiece each time it talked, playing on); when voice ends, the session is set to `playback`, so iOS leaves the call at once rather
  than some 20 s later (the owner's test, 2026-10-08, where a guest's film went silent on the phone's
  speaker; VQ26 confirms it on a phone). `web/apps/web/src/together-voice.tsx`
  (`movesSoundToTheEarpiece`), `web/packages/sdk/src/together-voice-browser.ts` (`endCallAudio`).
- **Evidence:** D188 [web]. Whether `navigator.audioSession` fixes it is unverified.
  **[web]** [WebKit bug 230902](https://bugs.webkit.org/show_bug.cgi?id=230902), "REGRESSION(Safari 15 -
  iOS15): [WebRTC] MediaStreamTack audio volume too low": RESOLVED CONFIGURATION CHANGED; Twilio and others
  there diagnosed the route as the earpiece rather than a low volume. **Fixed upstream:** WebKit's youenn
  fablet (comment 116) says iOS 15.4 needs no workaround for MediaStreamTrack audio, 15.2-15.3 partly; the fix
  covers MediaStreamTrack rendering only, and the Web Audio and media-element part is [WebKit bug
  236219](https://bugs.webkit.org/show_bug.cgi?id=236219): NEW. On `navigator.audioSession`: a comment on
  [WebKit bug 218012](https://bugs.webkit.org/show_bug.cgi?id=218012) (iOS 18.6) reports that `type =
  "play-and-record"` routes playback to the receiver, so it does not fix the earpiece; youenn (236219 comment
  6) says getUserMedia switches the session to play-and-record at the call ("VC") volume level (all checked
  2026-10-08).


### Safari supports zstd content-encoding only from 26 (iOS fully from 26.3)

- **What we do:** gzip to clients; zstd only between node and core (D129).
- **Evidence:** D129 [web, caniuse 2026-09-21]. This is a limitation.
  **[web]** [caniuse zstd data](https://github.com/Fyrd/caniuse/blob/main/features-json/zstd.json): Safari
  26.0-26.2 decodes zstd but does not request it; 26.3+ supports it, on macOS only with macOS 26.3 Tahoe.
  [WebKit bug 279815](https://bugs.webkit.org/show_bug.cgi?id=279815), "Support zstd content-encoding": still
  NEW; [WebKit bug 311087](https://bugs.webkit.org/show_bug.cgi?id=311087), "Safari hangs on HTTP/1.1
  responses with Content-Encoding: zstd + Transfer-Encoding: chunked over TLS" (Safari 26.3.1; gzip
  unaffected): NEW, a further reason to keep gzip to clients (checked 2026-10-08).


### Safari needs a copied HEVC picture tagged `hvc1` (FFmpeg's MP4 muxer writes `hev1` by default)

- **What we do:** `-tag:v hvc1` when copying HEVC. `internal/node/chunks/arguments.go:84-86`; the
  comment at `internal/nodeproto/chunks.go:49-50`. (The whole-film prepare did the same until it was
  retired, D344.)
- **Evidence:** test `TestArguments_TagACopiedHEVCPicture` (`internal/node/chunks/arguments_test.go`); commit "feat(prepare): the node prepares fMP4 HLS renditions with every audio track, standard and boosted, and serves them on its byte socket" (2026-09-25). **Cause unverified in the
  repo:** the tests cite cut-a §6, which has no hvc1 text, and no Safari failure is recorded. It is
  well-known Apple behaviour [web].
  **[web]** Apple's [HLS authoring specification for Apple
  devices](https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices)
  [doc], item 1.10: "use 'avc1', 'hvc1', or 'dvh1' rather than 'avc3', 'hev1', or 'dvhe'" (parameter sets in
  the sample description, not in the samples); [Stack Overflow
  32152090](https://stackoverflow.com/questions/32152090/encode-h265-to-hvc1-codec): QuickTime needs `hvc1`,
  and `-c:v copy -tag:v hvc1` relabels without re-encoding (read 2026-10-08). No WebKit bug states the
  rejection of `hev1`.

---

---

## Chrome and Android (getUserMedia and audio)

### Chrome on Android TV has a window the screen's size, its address bar within, which read as the browser's full screen

- **Seen:** 2027-01-01, a beta tester's NVIDIA Shield, Chrome installed on it, on production
  v0.15.0: the Play page's film filled the window under Chrome's address bar, and the full-screen
  button never hid the bar. On v0.9.0 the bar went away.
- **Why:** Chrome on Android, a phone's or a television's, gives its window the screen's size
  (`outerWidth`/`outerHeight`), its address bar drawn inside it. The same holds on the owner's S23,
  2026-10-30, but there a coarse pointer kept it from being read as full screen. A Shield with a
  remote has no coarse pointer, and Chrome's user agent there does not name a television. So from
  D862 on, `isBrowserFullscreen` took the window's size for the browser's own full screen: the
  player filled the window and asked the browser for no full screen. This is inferred from the code
  and the tester's photographs. The Shield's numbers have not been read.
- **Seen again:** on v0.15.1, which left the window's size out for Chromium: the bar still showed
  (the owner, 2027-01-01). The page's own size (`innerWidth`/`innerHeight`) is the screen's too once
  Chrome on Android scrolls its address bar away, and the Shield's Chrome was still taken for full
  screen by it (inferred; A159).
- **What we do:** a browser's size says its own full screen only where its main pointer is a
  mouse's (`(pointer: fine)`): only a computer has a full screen of the browser's own, F11's or a
  Mac's. A phone, a tablet and a television are judged by the fullscreen display mode alone, and
  their full-screen button asks the browser for full screen (`isBrowserFullscreen`,
  `web/apps/web/src/device-description.ts`). The window's size is still read only for browsers without
  `navigator.userAgentData` (Safari, Firefox). The Shield's numbers are still unread: a problem
  report from it carries its screen, window and user agent.

### Chrome sideloaded onto an NVIDIA Shield asks for desktop sites, its user agent naming no Android and no television

- **Seen:** 2027-01-01, a beta tester's NVIDIA Shield: the Shield has no browser of its own and its
  store offers none, so the tester installed Chrome for phones and tablets from its package. Chrome
  for phones on a large screen asks for desktop sites by default, with a desktop Linux user agent.
- **Why:** the page took a television by its user agent alone (`isTelevision`), and read a pad
  with no mapping's buttons 12 to 15 as arrows only on Android. A user agent naming Linux and no
  Android is a computer's on both counts. This is inferred from how Chrome asks for desktop sites;
  the Shield's user agent has not been read.
- **What we do:** a browser with no pointer at all (`(any-pointer: none)`) and no touch points is a
  television's, whatever its user agent says, and a television reads a pad with no mapping as
  Android's (D912, D914; `deviceOf`, `web/apps/web/src/device-description.ts`; `readPads`,
  `web/apps/web/src/input-pad-poll.ts`). A computer with a keyboard and no mouse is taken for a
  television too, which the owner accepted.

### Chrome on Android's picture-in-picture takes the whole browser out to a floating window

- **Seen:** 2026-12-20, the owner's Android phone, Chrome, on staging: the player's ← put the
  film in picture-in-picture and the phone went to its home screen, the film in a small window
  over it; the owner read it as the ← leaving Chrome. They had expected the window to float
  over the browser, so they could go about the app while the film played.
- **Why:** on Android, picture-in-picture is the system's mode for a whole activity: Chrome's
  activity itself shrinks into the window, so there is no browser left under it to use. iOS's is
  the system's too, and neither has Document picture-in-picture, the one kind that floats over a
  browser that stays usable (a desktop Chrome's or Edge's).
- **What we do:** the player's ← asks for no picture-in-picture on a phone or a tablet (touch
  points and a coarse main pointer, `isThisHandheld`); it leaves the player, the film stopped and
  its place kept for Resume (`web/apps/web/src/player-back-press.ts`). Since D773 §1 (2026-12-21)
  it asks for none in any browser, until picture-in-picture is redesigned.

### Chrome on Android tells a picture-in-picture window's close while the page is hidden, before it pauses the video

- **Seen:** 2026-12-20, a Pixel 3a, Chrome, on staging: the film put in its window by the player's
  ←, the home screen showing, the window's X closed it. The page heard `leavepictureinpicture`
  with the video still playing and the page hidden, and its `pause` 120 ms later. The window's
  own way back to the tab gave `visibilitychange` to visible first, then `leavepictureinpicture`
  a millisecond later, the video playing. The owner saw the close take them back into the app.
- **Why:** a desktop Chrome pauses the video before it tells the window closed, and the page read
  "paused" as closed and "playing" as the way back to the tab; Chrome on Android pauses after, so
  the close read as the way back, and the page went back to the player.
- **What we do:** a window left while the page is hidden is read as closed too: the way back to
  the tab always shows the page first ("fix(web): a picture-in-picture window closed with the
  browser elsewhere stops the film, and does not return to the player",
  `web/apps/web/src/picture-in-picture-kept.ts`; VQ523). Since D773 §1 (2026-12-21) Orpheum opens no
  picture-in-picture and that file is gone; kept here for the redesign (D773 §2).

### Chrome tells a page no reason a Document picture-in-picture window went, but its way back to the tab brings the opener forward first

- **Seen:** 2026-12-20, Chrome for Testing 153 on Linux (Xvfb, no window manager), a page that put
  its playing video in a Document picture-in-picture window, launched without automation. The
  window's X and its back-to-tab button each fired the window's `pagehide` (`closed` still false),
  its `visibilitychange` to hidden and `unload`. Neither paused the video. With the opener's tab
  behind another, back-to-tab made the opener visible 7 ms before `pagehide`; X left it hidden.
  With the opener's tab in front, back-to-tab gave the opener `focus` 2 ms before `pagehide`; X gave
  it `focus` 80 ms after, as the window system moved focus on.
- **Why:** Chromium's two buttons differ only in that back-to-tab activates the opener's tab
  (`kCloseWindowAndFocusOpener`, `CloseAndFocusInitiator`) before closing; X closes alone
  (`kCloseWindowOnly`) and pauses nothing. The reason goes to Chrome's own metrics
  (`Media.DocumentPictureInPicture.CloseReason`), never to the page. `disallowReturnToOpener: true`
  (Chrome 124) hides back-to-tab. Playwright cannot show any of this: it keeps a page it drives
  visible and focused (`Emulation.setFocusEmulationEnabled`), so both buttons read alike under it.
- **What we do:** the film's own window (D764, `web/apps/web/src/film-window.ts`) reads its going
  as the way back to the tab where the opener became visible or took focus within 250 ms before
  `pagehide`, and as closed otherwise. The order on Windows and macOS, with a window manager, is
  VQ524; should it misread there, the window is opened with `disallowReturnToOpener` and every
  going is a close. Since D773 §1 (2026-12-21) Orpheum opens no such window and that file is gone;
  kept here for the redesign (D773 §2).

### A phone freezes a page in the background, and hands it back with its WebRTC connection still saying connected

**Symptom:** on Android Chrome and Firefox, back in the browser after another app, the page showed
for a moment, then about 7 s of black, then drew again; a film's page showed the words for a
failure the app does not expect. The core had ended the page's connection some 40 s after the page
went still ("ice failed: the browser stopped answering"), and the page, run again, still held it as
up: its requests on it were cut off, and a try to connect begun before the freeze hung to its 25 s
limit (the owner's phone, staging, mobile data, 2026-11-14).

**Cause:** a phone freezes a page in the background: its timers and tasks stop until it is shown
again, and run then, late (the Page Lifecycle API's frozen state; Chrome on Android freezes
background pages, and Firefox stops them too though it implements no `freeze` event). Nothing ran to
see the connection go, and pion's ICE waits, 5 s disconnected and then 25 s failed, had long passed.

**Workaround:** the page's look at a connection's states, every second, measures the time since the
last: a gap of `coreHoldsSilentMs` (30 s) or more says the page was frozen past what the core holds,
and the connection is taken as gone at once (`watchGone`, `web/packages/sdk/src/rtc-peer.ts`). The
page shown again gives up a try to connect under way and makes another at once, as the browser
coming back online does (`onWayBack`, `web/packages/sdk/src/rtc-connect.ts`). A read cut off with its
connection is asked again on the next one (`ChannelClosedError`, `isUnanswered`), and a polled screen
keeps what it drew meanwhile (`web/apps/web/src/use-resource.ts`). A page throttled but not frozen
(a hidden tab's timers slowed to once a minute) could cross the gap too: the cost is one connection
replaced. VQ317. While hidden and before any freeze, a page with no film playing and no cast's
remote tries to connect at most every 10 s, and after two minutes hidden not at all until shown
(D482): the try on being shown is the one that counts.

**Sources:** [Page Lifecycle API](https://developer.chrome.com/docs/web-platform/page-lifecycle-api);
[Intent to Ship: Page Lifecycle, system-initiated discarding and freezing](https://groups.google.com/a/chromium.org/g/blink-dev/c/Na7aTFJOpWs/m/_tpdtav8CAAJ)
(Chrome on Android freezes background pages);
[Freezing on Energy Saver](https://developer.chrome.com/blog/freezing-on-energy-saver) (a page with a
peer connection is not frozen on the desktop, which is why a desktop browser does not show this).

### A phone's browser can hand back a page it said was left

**[unverified]** **Symptom:** a phone casting to a television was locked; the television went off,
the cast ended on the server; unlocked, the app's Cast sign stayed blue until the page was reloaded.
With the phone unlocked through the same end it cleared (the owner's phone, production, 2026-12-06).

**Cause (believed, not seen):** the page's live connection closes its socket on `pagehide` and, until
2026-12-07, connected again only on a `pageshow` with `persisted` set, the mark of a page back from
the back/forward cache. Every other way of coming back left it shut for good, its last word of the
cast standing. The code had that hole; that the phone's Chrome went through it (a `pagehide` as it
was locked or frozen, then the page shown again with a `pageshow` not persisted, or only a
`visibilitychange`) is inferred from the symptom, not logged. No source was found saying Chrome on
Android fires `pagehide` for a lock; one project met an Android browser backgrounding a page without
a reliable `pagehide`/`visibilitychange` sequence and listens to `pagehide`, `visibilitychange` and
`freeze` together.

**Workaround:** a page left is taken as back by any word of it, a `pageshow` persisted or not or the
page turned visible, once (`whenLeftOrReturned`, `web/packages/sdk/src/shown-page.ts`): a page
unloaded or kept in the cache runs nothing, so nothing connects while it is away. VQ477.

**Sources:** [Page Lifecycle API](https://developer.chrome.com/docs/web-platform/page-lifecycle-api);
[MDN: pageshow](https://developer.mozilla.org/en-US/docs/Web/API/Window/pageshow_event);
[a project pausing on Android backgrounding by `pagehide`, `visibilitychange` and `freeze`](https://github.com/mnicodemos/evoluir-english-ai/pull/944).

### Chromium lets go of a paused film's decoders after about 15 seconds, and the resume pays for them

- **Symptom:** a film paused for a short while resumes at once; paused for about a minute it takes
  a second or more to move (the owner, 2026-11-29: about four seconds), with a minute and more
  buffered ahead and `readyState` 4 throughout.
- **Cause:** Chromium suspends the pipeline of a player that is paused and idle, which destroys its
  decoders; the resume makes them again and, as an MSE player's seek is never skipped, decodes
  again from the keyframe before the position. What that costs is the device's and the file's: how
  long a decoder takes to make, and how far back the keyframe is.
- **What we do:** nothing yet: the wait is the browser's, and nothing of ours waits in it. Filed in
  `design/plans/closed-beta.md` with what could shorten it.
- **Evidence:** **[observed]** headless Chromium on staging's public address, a prepared film,
  2026-11-29, the time from `play()` to the position moving: after pauses of 8 and 12 s, 160 to
  220 ms; after 17, 20, 40, 75 and 130 s, 340 to 1230 ms; the page asked the server nothing while
  paused. Not measured on the owner's device. **[web]** Chromium's `WebMediaPlayerImpl` counts a
  player idle-suspended when it is idle and paused and not seeking, restarts the pipeline "in order
  to destruct and reinitialize the decoders", and never elides an MSE seek
  ([webmediaplayer_impl.cc](https://chromium.googlesource.com/chromium/src/+/ed8e7091b5b0a51a8c0781f95813a5929c1f8110/media/blink/webmediaplayer_impl.cc),
  an older revision; checked 2026-11-29). The 15 seconds is what the walk shows (between 12 and
  17), not read from the source.

### Chrome reports no long task for code run from DevTools' console

- **Symptom:** `const t = Date.now(); while (Date.now() - t < 2000) {}` typed into DevTools' console
  froze the page for 2 s, and the page's freeze report (`page-freezes.ts`, through a
  `PerformanceObserver` of `longtask`) told the core nothing; the console showed no report either.
- **Cause:** code DevTools evaluates runs outside the page's event-loop tasks, which are what the
  Long Tasks API times. The same loop run from a task of the page's own is reported.
- **What we do:** a test of freeze reporting runs its loop as a task of the page:
  `setTimeout(() => { const t = Date.now(); while (Date.now() - t < 2000) {} }, 0)` (VQ198).
- **Evidence:** [owner] 2026-11-01, the production NAS, Chrome 156 on the Mac: VQ198's console loop, and nothing
  logged. [repro] headless Chromium (Playwright), 2026-11-01: `page.evaluate` of a 1.5 s loop (the
  console's way, `Runtime.evaluate`) gave no entry; the same loop in a `setTimeout` gave one of
  1500 ms.

### Chrome on Android ends a touch drag on a range with pointerup, never pointercancel, and its seeks land only as the drag rests

- **Symptom:** the owner held the player's scrub bar on an Android phone and dragged slowly; the
  overlay hid under the finger a few seconds in (2026-11-15, staging).
- **Cause:** a drag noted nothing the overlay's time counts. A touch on the scrub bar, a native
  `<input type=range>` whose `touchstart` the page cancels (`useTouchAnywhere`, so the page does not
  scroll), sends `pointerdown` and `touchstart` on it, `gotpointercapture`, a `pointermove` and a
  `touchmove` for each move, and at the lift `pointerup`, `lostpointercapture`, `pointerout` and
  `touchend`, in that order; no `pointercancel`, no `pointerleave` while captured, the same in the
  browser's full screen and with the stage filling the window. Each move seeks, and a seek begun
  while another is under way ends it with no `seeked` (the media element's seeking algorithm): a
  steady drag sends `seeking` after `seeking` and one `seeked` only once the finger rests or lifts.
  The start gate also pauses a playing film at a seek to where too little is loaded and plays it on
  once enough is (`start-gate.ts`), so the film reads paused through much of a drag.
- **What we do:** the scrub bar's own hold (`held-down.ts`, `useHeldDown`) runs from its
  `pointerdown` to that pointer's `pointerup` or `pointercancel` heard on the window, or a `touchend`
  that leaves no finger on the screen; while it is down the overlay does not hide (`hideAfter`), and
  its lift and a seek's landing, paused or not, start the overlay's time again (VQ352).
- **Evidence:** [repro] the Pixel 3a, Chrome 157, staging's build, 2026-11-15: an event log put on
  the page over CDP, a slow drag by `adb shell input motionevent DOWN/MOVE/UP` for 6 to 11 s, in the
  browser's full screen and not; the overlay hid 0.3 s after a seek landed mid-drag, and with the
  link throttled to 1.5 Mb/s the film stood paused 8.5 s after the lift before playing on by itself.

### A touch whose element left the page tells the page nothing more, and the browser takes the gesture

- **Symptom:** on a phone held upright, a library's row pressed, held and carried in the list of
  libraries followed the finger until it crossed the line between the favorites and the rest;
  there the row snapped back, nothing was saved, and Chrome's toolbar slid in or its pull to
  refresh showed (the Pixel 3a, staging, 2026-12-15, three tries of three). Moves that stayed on
  one side of the line were kept.
- **Cause:** a touch's events go to the element the touch began on for as long as the touch lasts
  (Touch Events, "the target of this event must be the same Element on which the touch point
  started"), and an element taken out of the document has no ancestors for them to bubble to: the
  list's `touchmove` listener, which cancels each move so the page does not scroll, heard no more
  of them. The browser then scrolled the page with the finger and took the gesture back with
  `pointercancel`. The row left the document because React keys children within one array only: the
  favorites and the rest were two arrays about the line, so a row crossing it was unmounted and
  drawn again as a new element. A mouse has no such tie to an element, so a desktop never showed
  it; nor did the phone on its side, why not looked into no further.
- **What we do:** the list's rows and its line are one keyed run (`libraries-list.tsx`), so React
  moves a carried row and never remounts it. A list that carries a row by touch keeps the row the
  element it was pressed as: never two arrays, a conditional wrapper or a portal about it.
- **Evidence:** [repro] the Pixel 3a's Chrome over CDP with touches injected by `adb`, staging's
  build, 2026-12-15. [docs] <https://w3c.github.io/touch-events/#event-touchmove>. [others]
  WebKit bug 164875, "Touchmove events do not fire when target is removed"
  (<https://bugs.webkit.org/show_bug.cgi?id=164875>), whose reporter saw the same in Chrome on
  Android; Mozilla bug 1695574 for a pointer's events from a touch.

### A step through the history cancels a link's navigation that has begun

- **Symptom:** signing out at a client origin, whose page then leaves for the discovery's sign-in by
  a link it clicks, stayed on "Signed out. Taking you to sign in…" for good, on the owner's Fire TV
  in Silk 138 and in Chrome 156 on the desktop.
- **Cause:** the sign-out question held a history entry over the page while it was open
  (`navigation.ts`'s `holdBack`). The sign-out ended the session, whose listener clicked the link;
  the question then closed, and its release stepped back off its entry by `history.go(-1)`. The
  same-document step began after the link's navigation to another document and cancelled it, as
  the HTML standard has a traversal end a navigation still under way. Nothing is logged.
- **What we do:** the app's sign-out waits for every held entry to be stepped off before the session
  ends (`signingOutWithNoneHeld`, `Navigation.whenNoneHeld`), so nothing steps the history after the
  page starts to leave.
- **Evidence:** [repro] 2026-11-02, Silk on the Fire TV over DevTools: the page's navigation to
  `https://orpheum.dev/?signedout=…` started at 6.16 s and a `historySameDocument` traversal at
  6.23 s replaced it; clicking the same link again from the console left at once. Chrome 156 under
  Playwright stayed signed out on the client origin for more than 12 s.

### Chromium's Back skips an entry that pushed another with no press since a Back

- **Symptom:** on the Fire TV stick in Silk (Chrome 138), Back at Home opened the navigation panel,
  and a second Back with no other key pressed between left Home for the history's entry before it,
  another document's even, where the app was to ask "Leave Orpheum?".
- **Cause:** Chromium's history manipulation intervention. An entry whose document adds another
  entry (`pushState`, or a navigation) with no user activation it still honours is marked, and
  the browser's Back and Forward buttons skip a marked entry. After a step back or forward, an
  activation from before the step no longer counts until the person presses or taps again, though
  `navigator.userActivation.isActive` still reads true. The first Back stepped off the entry held
  over the page (`navigation.ts`'s `holdBack`); the television's Back then held one again by
  `pushState`, which marked Home's own entry, so the next Back passed over it. Only the browser's
  buttons skip: `history.back()`, `go()` and `forward()` do not, and add no entry.
- **What we do:** a hold laid again after the person's Back stepped off its entry goes forward
  onto that entry, still ahead in the history, by `history.go(1)`, and gives it the page's state
  by `replaceState`; it pushes only where no such entry is ahead (`HeldEntries` in `navigation-held-entries.ts`;
  the test "is gone forward onto, never pushed again, when held again after the browser's Back
  stepped off it").
- **Evidence:** [repro] 2026-12-15, the stick's Silk over DevTools with the history's calls logged
  to `sessionStorage`: Back, a popstate at Home's entry, `pushState` with
  `userActivation.isActive` true, Back, and the document unloaded. A key pressed between the two
  Backs, and the second Back asked. [source]
  <https://chromium.googlesource.com/chromium/src/+/127.0.6533.99/docs/history_manipulation_intervention.md>
  and the intent to ship,
  <https://groups.google.com/a/chromium.org/g/blink-dev/c/T8d4_BRb2xQ>.

### Fire TV keeps a game controller's D-pad and sticks from a page in Silk

- **Symptom:** an 8BitDo SN30 Pro paired to a Fire TV Stick (AFTSSS, Silk 138, spatial navigation
  on) could not move focus on a page. In its D-input mode (`8Bitdo SN30 Pro (Vendor: 2dc8 Product:
  6101)`, no standard mapping) the left stick drove Silk's pointer, A clicked where the pointer was,
  B was not Back, and the D-pad did nothing; the page saw a few raw button presses only. In X-input
  mode it reported a standard Xbox pad (vendor 045e): its face buttons reached the page through the
  Gamepad API, but the D-pad still sent nothing, the left stick still drove the pointer, and the
  right stick sent Silk away to the Fire TV's home screen.
- **Cause:** Fire OS and Silk take the D-pad and sticks for their own pointer and navigation before
  the page; unverified beyond these runs.
- **Beware:** in X-input mode the pad reports Xbox's layout while its labels are Nintendo's (B at the
  bottom, A on the right), so a page that takes a reported layout for the labels swaps OK and Back.
- **What we do:** on Fire TV the remote is the input; controllers there wait for an app shell, which
  gets every button (owner, 2026-10-25: controllers on a Fire TV stick will be rare). The button
  test offers every standard pad the choice of which face button is OK, the reported layout only its
  starting guess.
- **Evidence:** [owner] 2026-10-25, staging, `/lab/input`, runs `ONCULPN4` (D-input) and `QJRWQSNT`
  (X-input); plans/tv-device-tests.md §5.

### Chromium on Android gives a page using the Gamepad API a joystick remote's arrows as buttons

- **Symptom:** on the owner's TCL (Google TV), TV Bro 3.2.0 on Android System WebView 159, its
  Direct navigation mode on: the remote's arrows did nothing on any page of the app, and the Debug
  drawer's Keys heard listed none of them, though the page had the keys; OK reached the page as
  Enter (13). On keyjs.dev, which does not use the Gamepad API, Down was heard as ArrowDown (40).
- **Cause:** Chromium's `GamepadList.dispatchKeyEvent`
  takes `KEYCODE_DPAD_UP/DOWN/LEFT/RIGHT` from any input device whose sources include
  `SOURCE_JOYSTICK` once a page has the Gamepad API active, records them as the device's buttons and
  consumes them: no keydown reaches the page. `KEYCODE_DPAD_CENTER` is not a gamepad button, so OK
  still arrives as Enter. The app polls `navigator.getGamepads()` and listens for
  `gamepadconnected` (input-pad-poll.ts), which turns the API on. TV Bro itself hands the arrows to
  the WebView untouched in Direct mode (its `CursorLayout.dispatchKeyEvent`, 3.2.1).
  [source] <https://github.com/chromium/chromium/blob/main/device/gamepad/android/java/src/org/chromium/device/gamepad/GamepadList.java>
  Seen on the TV: the remote is a controller with no mapping and four axes, its Up, Down, Left and
  Right buttons 12, 13, 14 and 15, the standard mapping's D-pad. The poll read arrows from a
  standard pad alone, so they reached nothing.
- **What we do:** on Android, the poll reads a pad with no mapping's buttons 12 to 15 as its D-pad
  (`dpadIsStandardOf` in web/apps/web/src/input-pad-poll.ts); elsewhere such a pad's numbers mean
  nothing known and are read as no arrow. The Debug drawer's Controllers seen lists what the
  Gamepad API gives, for the next remote that does this.
- **Evidence:** [owner] 2026-12-25, the TCL, Keys heard after Direct-mode presses (only Enter
  listed), TV Bro's About page; then Controllers seen: `BT_RC833A_B5 Consumer Control (Vendor: 0417
  Product: 0304)`, mapping none, 4 axes, the arrows buttons 12 to 15. TV Bro's source at 3.2.1.
  [owner] 2026-12-25, the fix on staging: the arrows move focus on the TCL in Direct mode.

### Silk on Fire TV sends a held OK's repeats as fresh presses, unmarked and with no key up

- **Symptom:** on a cast's receiver, holding OK on the remote took the cast's control back, as two
  presses of OK do (D338 §6), though an earlier commit had made a held key's repeats no second press.
- **Cause:** Silk sends a held OK (Enter) as `keydown`s with `repeat` false, the first 433 ms after
  the press and then about every 35 ms, with no `keyup` between them; Chromium marks a held key's
  repeats `repeat: true`. Seen in the receiver's `takenBack` note: `by=select how="gapMs=433
  upsBetween=0"`, then `gapMs=42`, `38`, `30`, `31` (the owner's Fire TV, staging, 2026-10-29).
- **What we do:** no press on a receiver takes control back any more (the owner, 2026-11-07, the
  11-20 batch's answer 4), so the receiver's own guard (`selectGaps`) is gone. The input layer's key driver (`createKeyHolds` in `web/apps/web/src/input-commands.ts`, the
  owner, 2026-11-04) takes a held key's every keydown before its keyup as its repeat, marked or not,
  so pages read a command's hold (`CommandHold`), never `repeat`; a keydown over a second after the
  key's last starts a new hold, so a lost key up cannot make every later press a repeat.
  A repeat is offered only of a command a hold repeats (an arrow, a seek, a volume step, OK):
  the remote's play/pause sends its repeats the same way, and each was answered as a press, so a
  press held past the repeat delay paused the film and played it again (the owner's Fire TV,
  production, 2026-12-09: one press logged as twelve play-state changes within a second; a long
  press by adb on the test stick did the same, and toggles once since).
- **Evidence:** the core's log of VQ122's run, 2026-10-29; production's `playStateChanged` lines
  and the test stick's key events, 2026-12-09.

### Silk on Fire TV leaves the local-network permission still to ask, and never asks

- **Symptom:** on the owner's Fire TV (Silk 138), the page's note "Your browser is asking to reach
  devices on your network" showed at every first visit and every reload, and Silk showed no prompt
  to answer; the note stayed until dismissed (the owner, 2026-10-28 and 2026-10-29).
- **Cause:** unverified. The page shows the note while the permission reads as still to ask
  (`prompt`) and a request to the LAN name waits on it (`web/apps/web/src/local-network.ts`); in
  Silk it reads so for good, and Silk has no prompt to show. No report of Silk's Local Network
  Access handling was found online.
- **What we do:** on a Fire TV the page reads the permission as one it cannot know (`neverAsked` in
  `web/apps/web/src/local-network.ts`), so the LAN name is raced as in a browser with no such
  permission, and no note is shown. Until 2026-12-03 only the note was hidden
  (`web/apps/web/src/local-network-note.ts`): the LAN name was still asked apart and left out of
  every race, so a stick at home never took the direct path and played over WebRTC.
- **Evidence:** the owner's Fire TV, staging, 2026-10-28 and 2026-10-29. The owner's Fire TV on
  production, 2026-12-03: `pagePathChosen` with `localNetwork=prompt`, the LAN name "left out: asked
  apart", `over=webrtc`. The lead's Fire TV (AFTSSS, Silk 138) on staging the same day: with the
  permission reading `prompt` before and after, three requests from the page to the LAN name's
  health answered 200 in 35 to 170 ms; with the change, `localNetwork=unknown`, the name "answered
  (45 ms)", `over=http`, and a film's first data after 3.3 s where WebRTC took 6.1 s. Frames dropped
  were as few on either path there (4 of 1994 and 2 of 1971).

### Silk on Fire TV takes a held Up for its own address bar and menu

- **Symptom:** on a Fire TV Stick (AFTSSS, Silk 138, spatial navigation on), holding the remote's Up
  moves control out of the page to Silk's own address bar and menu; a held Left, Right or Down
  stays with the page as repeated keys.
- **Cause:** Silk's own gesture for reaching its chrome; the page cannot prevent it.
- **What we do:** nothing on the page may depend on holding Up: a held Up must never be the only way
  to an action, and a repeat of Up is never a scrub or a speed-up (the timeline's held arrows use
  Left and Right only, seek-ahead.ts). Up pressed once reaches the page as an ordinary key.
- **Evidence:** [owner] 2026-10-29, staging, the Fire TV during VQ85's testing.

### Silk on Fire TV keeps the D-pad for its pointer unless its spatial navigation mode is on

- **Symptom:** on a Fire TV Stick (AFTSSS, Fire OS, Silk 138), the D-pad moved a pointer about the
  page and the page heard no arrow key, no OK and no Back; play/pause alone reached it, as a key
  (`MediaPlayPause`, keyCode 179) and never as a Media Session action. Back stepped the page's
  history as the browser's Back does.
- **Cause:** Silk's default is a pointer driven by the D-pad, which takes the keys before the page.
  Silk also has a **spatial navigation mode**, found by the owner by chance: in it, focus jumps
  between the page's focusable elements, the arrows and Enter reach the page as `keydown`s first,
  and a page that prevents an arrow's default moves focus itself, Silk's own move not happening.
- **What we do:** nothing yet; the web client has no focus engine (controller-input-2026-10-25.md
  §6.1). With one, Silk's spatial mode gives the page the D-pad with no app. Silk's own moves there
  are quick (median 69 ms, worst 96 ms over 20 moves) but jump oddly on our pages, whose layout
  gives the nearest-element search nothing to follow.
- **Kept:** Silk remembers the mode across a restart of the Fire TV, and reopens the page it was
  on. Changing the mode reloads the page, so a page's state does not survive the change.
- **The remote's other keys, in spatial mode:** OK arrives as `Enter` with `code` `NumpadEnter`
  (keyCode 13). Back is never a key: each press steps the page's history once, in either
  navigation mode, which a page catches as `popstate`; so a dialog or a chooser's list open over a
  page holds an entry of the same address while it is open, which Back steps off, closing it
  (`navigation.ts`'s `holdBack`, D367 §10; the owner, 2026-10-28: Back had left the page with the
  list). Play/pause arrives as `MediaPlayPause` (keyCode 179). No Media Session
  action fired for any key, the page playing sound. Rewind, fast forward and the volume keys do
  not reach the page at all: a run pressing each once in turn logged nothing for them
  (`6NUMRA2E`). A page on Silk can give play/pause its own meaning; seeking from the remote must be
  by the D-pad.
- **Evidence:** [owner] 2026-10-25, staging, `/lab/input`, lab results `XOSUILPC` (pointer mode),
  `ECD3SZ56`, `6IRKWCYO`, `UGVNKUGU`, `Q5JAAP2N`, `IDDJ6NL7`, `6NUMRA2E`, `FA7WP5SL`, `HSH4M2QQ` and `BHJ6AJ7I` (spatial mode);
  plans/tv-device-tests.md §5.

### Silk on Fire TV gives rewind and fast forward as Media Session actions, one a key repeat

- **Symptom:** on a Fire TV Stick (AFTSSS, Silk 138.22), one press of the remote's rewind while a
  film played moved it back two minutes, the timeline's marker running back for a moment after the
  press: twelve `seekbackward` actions, each a ten-second step (production, 2026-12-09, a seek of
  exactly 120 s told as `seekBack-media`).
- **Cause:** while a page plays with Media Session seek handlers set, Silk gives the remote's
  rewind and fast forward to the page as `seekbackward` and `seekforward` actions and as no key
  event at all, and gives one action at the key's press and one more at each of Android's repeats
  of it while held. A Media Session action says neither that it is a repeat nor when its key went
  up. A press the stick is slow to see end repeats like a held one. (The entry above found these
  keys reaching the page not at all, in October, with no handler set while they were pressed.)
- **What we do:** `hearMediaSeeks` (`input-commands.ts`) takes a seek action within
  `mediaRepeatWithinMs` of the same before it as its key's repeat, so a held one moves by the time
  held as a held arrow does (`seek-ahead.ts`), and tells the release itself once no action follows.
- **Evidence:** [owner] 2026-12-09, production, the upstairs Fire TV. [measured] the same day, the
  lead's stick on staging: `adb shell input keyevent KEYCODE_MEDIA_REWIND` moved the film 10 s and
  reached a `keydown` listener on the window as nothing; `--longpress`, a press and one repeat,
  moved it 20 s.

### A Fire TV stick's count of dropped frames means nothing for a video of 60 frames a second

- **Technology:** Silk on the lead's Fire TV stick, `getVideoPlaybackQuality().droppedVideoFrames`
  and `requestVideoFrameCallback`; 2026-12-13.
- **Symptom:** the same 28 seconds of the subtitle trial (1280 by 720, 60 frames a second), played
  four times with subtitles off, counted 561, 559, 1679 and 1683 dropped frames of about 1680, and
  159 with Simple's captions on. `requestVideoFrameCallback` told of 46 to 58 frames a second in
  those plays, never more than two refreshes apart, while its `presentedFrames` rose by 60 a second
  in each.
- **Cause:** unverified. The count moves with something other than the picture shown.
- **What we do:** a measure of what captions cost the stick is taken on a video of a film's rate.
  A copy of the trial at 24 frames a second counted 0 dropped of 672 in each of four plays of the
  same stretch (lines moving and fading), two with Simple's captions stepping every 50 ms and two
  with subtitles off, and the frame callback told of every frame, 24 a second, in all four. With
  captions on the callback came less evenly (a gap of four refreshes 59 and 67 times, for 7 and 8
  with them off): the page's thread is busier, the picture no later.
- **Evidence:** the lead's page script through Silk's DevTools on staging items 20999 and 21000.

### Silk on a Fire TV stick drops pictures of a 30 frames a second video whose times are rounded to a millisecond

- **Technology:** Silk on the lead's Fire TV stick; 2026-12-14.
- **Symptom:** the subtitle trial of 30 frames a second (1280 by 720, H.264), with subtitles off,
  lost 31 to 121 pictures of 900 in a half minute in most plays and none in one; the trial of 24
  lost none. Each lost picture shows as a frame callback two pictures after the last.
- **Cause:** the pictures' times. A Matroska file's are whole milliseconds, so pictures of 30 a
  second stand 33 or 34 ms apart, and the node keeps a source's times, copied or converted. The
  same chunks on a bare page with sound and no player of ours lost 54 to 140 in six plays of
  eleven; with the times alone rewritten to be exactly even, at most 2 in ten plays. Why Silk
  loses a picture to a millisecond at 30 and not at 24 is unverified.
- **Reach (measured the same day, streams made apart from the node):** a file in MP4 is not
  reached, its times a sixteen-thousandth of a second uneven; 25 and 50 a second are not, 40 and
  20 ms being whole; 60 a second is, harder (165 to 343 of 1,800 beside some 50 with even times);
  Chrome on a Pixel 3a is, a little (up to 14 of 900 at 30, in some plays).
- **What we do:** nothing yet; the choices are in
  [stick-pictures-by-rate-2026-12-14.md](design/research/stick-pictures-by-rate-2026-12-14.md) §2.
  Do not look for it in the player, hls.js or the captions: none has a part.
- **Evidence:** the lead's bare page on the NUC7 and page script through Silk's DevTools, the
  table in the research's §2.

### Silk on a Fire TV stick drops frames under a full-picture canvas over a playing video

- **Symptom:** on a Fire TV Stick in Silk, a film with subtitles on dropped frames where the same
  minute with them off did not. Frames dropped per minute of about 1430, the same minute replayed,
  on the direct path and over WebRTC alike (prod v0.8.25 and staging, 2026-12-03): JASSUB as
  shipped 14, 2, 13, 14, 7, 6; JASSUB's canvas `display:none`, JASSUB still running, 1, 1, 1, 1;
  subtitles off 1; the browser's own captions (the WebVTT `<track>` `showing`) 1, 1, 7; the canvas
  at opacity 1 instead of 0.99 8, 9, 4; the canvas at half resolution 6, 1, 1, 1.
- **Cause:** the canvas JASSUB draws to covers the whole picture, and composing it over a playing
  video costs the stick's compositor frames; libass's own work does not (a hidden canvas drops
  none). Unverified beyond these runs: Silk's compositor is not open to read.
- **What we do:** a track whose styling and placement do not matter is drawn by the page as a
  small text element over the picture, reading the hidden `<track>`'s active cues, and no JASSUB
  is made (D611, D612; `doesStylingMatter` in `web/packages/player/src/subtitle-styling.ts`,
  `drawPageCaption` in `web/packages/player/src/page-caption.ts`), on every browser with text
  tracks, not on Silk alone (the owner, 2026-12-03). The text element dropped 0 and 1 frames of
  about 1435 on the stick, the browser's own captions 2 and 0 (the lead, the same minute
  replayed). A styled track (an anime's, say) keeps JASSUB and its
  dropped frames; half resolution was not taken, as it blurs the text and helped unevenly.
  A styled track's fading signs cost far more than its still lines: libass redraws a fading line
  every frame, over the whole canvas. An episode's mid-episode title card, four typeset lines
  with `\fad(2500,1500)`, dropped 52 frames in half a minute on the test stick and stalled the
  page 752 ms, where the same stretch with subtitles off dropped none (file 18553 on staging,
  HEVC remuxed, 2026-12-09; the owner saw the stutter on production). The Simple style draws no
  such change: a fading line blinks on and off (D653), and the same stretch in Simple dropped no frame at
  the card (the lead, the test stick, 2026-12-09).
- **Evidence:** [owner] 2026-12-03, the owner's Fire TV, the player's dropped-frame count over the
  same minute replayed per variant; VQ459.

### Silk on a Fire TV stick refuses a film's own picture as it is appended, and hls.js keeps no memory of it the player's choosing reads

- **Technology:** a Fire TV Stick's Silk, MSE through hls.js 1.7.4, film 219's own picture (H.264
  Main, level 4.1, copied as it is) at the top of its ladder.
- **Symptom:** hls.js logs "video SourceBuffer error. MediaSource readyState: ended" as a chunk of
  the film's own picture is appended, "triggering recovery"; it switches to the 480p encode and
  rebuilds the media, about a second lost. Some 42 s later the player steps back up to the film's
  own picture, the same error comes, and the film is interrupted again.
- **Cause:** why the stick refuses the picture is unverified (failing-files.md, film 219). hls.js
  turns the SourceBuffer's `error` event into an append error and, the media source ended, into
  `MEDIA_SOURCE_REQUIRES_RESET`, not fatal until the third (`appendErrorMaxRetry`); its error
  controller counts a load error on the quality, switches below it and rebuilds the media
  (`recoverMediaError`) itself. The count is read only by hls.js's own bitrate controller, which ours
  replaces (D265), so nothing kept the refused quality out of the next choice; and the error is never
  fatal, so the decoding recovery that gives a quality up (D266, `decode-recovery.ts`) never sees it.
- **What we do:** a refused append of a chunk of picture (`isAppendRefused`, an append error or
  `MEDIA_SOURCE_REQUIRES_RESET` with its chunk, not a full buffer nor a SourceBuffer's
  `QuotaExceededError` or `InvalidStateError`) leaves its quality, with every one above it, never
  chosen again in that playback (`appendRefused`, `web/packages/player/src/abr-ceiling.ts`), as a
  quality given up is (D266), hls.js's own recovery the one rebuild. It is not reported to the core,
  so the next start is offered the picture again.
- **Evidence:** [lead] staging, 2026-12-06, the Fire TV stick, film 219; test "a quality whose chunk
  the browser refused to append" (`abr-refused.test.ts`). **[source]** hls.js 1.7.4,
  `buffer-controller.ts` (`onSBUpdateError`, the append's `onError` making `MEDIA_SOURCE_REQUIRES_RESET`
  of a source ended) and `error-controller.ts` (`getLevelSwitchAction`, `onErrorOut`). **[web]** the
  same message, on other devices, unresolved: hls.js
  [#6337](https://github.com/video-dev/hls.js/issues/6337),
  [#8035](https://github.com/video-dev/hls.js/issues/8035) (an append refused again after every
  `recoverMediaError`) and [#8208](https://github.com/video-dev/hls.js/issues/8208) (a switch to a
  quality of another codec set, its sound's first chunk refused, the browser ending the media source).
  No report of Silk or a Fire TV refusing an append was found (searched 2026-12-06).
  **[measured]** the stick refuses at the picture's init, before any chunk: counting only a chunk's
  refusal, the player stepped back up at 44 s and 84 s of film 219; counting the init's too, it noted
  "ceiling 3 to 2: refused by the browser" once and played 126 s at 480p with no further ask for the
  own picture (staging, 2026-12-06).

### No browser tried places a caption by its bottom edge

- **Technology:** `VTTCue.line` with `snapToLines` false and `lineAlign` "end", in Chrome on a
  Mac and on Android, Silk on a Fire TV, Playwright's Chromium and Firefox, Firefox on Android.
- **Symptom:** a caption whose line was set to the top of the play page's controls, to stand above
  them, lay on the scrub bar (the owner, 2026-12-03): in Chrome a caption of one line across it, in
  Firefox a caption of two lines with its second line on it.
- **Cause:** Chromium has no `lineAlign` (`"lineAlign" in VTTCue.prototype` is false) and puts the
  point line% down the caption's own box at line% down the video, so the box's bottom is at
  line + (1 - line) x its height. Firefox has the property and puts the box's middle at the line
  whatever it says (a caption of one line and one of two both centred on it, measured from
  screenshots). Unverified in either's source. Safari was not tried.
- **What we do:** the page draws the caption itself (D612): the `<track>` is `hidden` and a text
  element over the picture shows its active cues, placed by the page against the picture's own
  rectangle and above the controls with 16 px clear (`drawPageCaption` in
  `web/packages/player/src/page-caption.ts`; `captionGapPx` in `web/apps/web/src/overlay-measure.ts`),
  so no browser's placing rule is used. Reckoning each browser's rule (D611, removed) left the
  caption part of the video, dimmed with it under the controls, and on a phone held upright at the
  bottom of the video's box, in the black under the picture. Only the video's own fullscreen still
  shows the browser's captions, where the page draws no controls to stand above.
- **Evidence:** [owner] 2026-12-03, screenshots from Chrome on a Mac and Chrome and Firefox on
  Android, staging; the lead's screenshots of Chromium and Firefox before and after, the same day.

### A TCL TV in TV Bro plays a page's sound about half a second late, and the browser cannot tell

- **Symptom:** on the owner's TCL TV, in the TV Bro browser (an Android WebView), every film's voice
  came about half a second after the lips. A clip with a white flash and a 1 kHz beep every **four**
  seconds put the beep about 0.5 s after its flash. The same lag showed played by our chunks through
  hls.js and as the film's own file; clips of H.264 or VP9 with AAC or Opus lagged alike. YouTube in
  the same browser played in time.
- **Cause:** unverified. The lag is after the browser: `requestVideoFrameCallback` put each frame on
  screen 16 ms after it was handed to the compositor and within 10 to 20 ms of the element's sound,
  so the TV's own sound path adds it, unseen by any web API. Why YouTube's page escapes it is not
  known (research/youtube-tv-browser-av-sync-2026-10-24.md looks into it).
- **Beware:** the first clips beeped and flashed every **second**, which can only tell a lag modulo a
  second: a sound 0.5 s late landed 0.5 s *before* the next flash and read as a picture shown late,
  and a sound delay was built and tuned the wrong way (agent-failures A43). A timing clip's period
  must be much longer than any lag it measures, or each mark distinct.
- **What we do:** a sound offset per device, kept by the core (`device.sound_offset_ms`, -2000 to
  2000 ms; `web/apps/web/src/sound-delay.tsx`): earlier moves a streamed film's sound fragments
  forward before hls.js reads them (`web/packages/player/src/audio-shift.ts`); later holds the sound
  back through Web Audio (`soundOffset` in `web/packages/player/src/gain.ts`), counting the context's
  own latency either way. A film playing its own file cannot have its sound moved earlier. A person
  without levelling is offered the ladder's sound unlevelled, so no Web Audio is needed to take its
  gain back out. Under the video, the frame timing (`frame-timing.ts`) says what the
  browser knows; for a film playing its own file, Play in a bare player tests the video alone.
  Each change of the move throws the sound loaded away, and hls.js loads it again: on a Fire TV
  (Silk), whose Web Audio measures 331 to 347 ms (43 ms base), moving the sound as a cast began
  stalled it about 2.5 s, twice in one start as the latency was read again (the owner's casts,
  staging, 2026-10-28; keeping the next 8 s instead, an earlier commit, made the start worse and was
  reverted). So the device keeps the latency last measured in its own storage
  (`orpheum.sound.latencyMs`, `web/apps/web/src/sound-latency.ts`), and a later playback moves its
  sound by it from its first chunk; a latency measured within `soundLatencyChangeIgnoredMs` (40 ms,
  EBU R37's bound for sound ahead of its picture) of the one in effect moves nothing, a larger change
  moves once and is kept, and an output latency of 0, not yet measured, is not read. A device's first
  playback still throws its sound away once, as it learns its latency. The context's latency is read
  only as the film's sound plays through it: read as the context had just started, before the film
  played, the Fire TV reported 83 to 259 ms, so each cast moved its sound from the remembered 339 ms
  to that and back as it played, throwing the sound away each time (the owner's casts, staging,
  2026-10-28, 07:47 to 07:51; unverified why Silk reports a short latency then). Each move is a
  `soundMoved` note in the core's log, with its from, to, cause, latency, what moved it to its from
  (`fromWhy`), the latency remembered (`rememberedMs`, or `none`) and whether it threw the sound
  away (the owner chose this, 2026-10-28; VQ96).
- **Left as it is:** a film playing a *prepared copy* with levelling off still takes the copy's
  carried gain back out through Web Audio, so on such a TV its sound comes out late by the context's
  latency. A prepared copy is played only when the ladder cannot start (no grid within
  `playLadderWaitMs`, a film that cannot be cut, no quality offered), and an unlevelled copy
  would double the prepares and their disk; the owner chose to leave it (2026-10-25). The per-device
  offset can still move a ladder's sound, not a prepared copy's.
- **Note:** on this TV a Web Audio context reported a base latency of 96 ms and an output latency of
  320 to 328 ms, which the element's clock does not count: a sound through Web Audio comes out about
  420 ms later still.
- **Evidence:** [owner] 2026-10-24, staging, synthetic clips (four beeping every second, one
  beeping every four seconds); the staging log's "a playback's sound". **[web]** Chromium's
  [WebAudio high latency on Android (40103372)](https://issues.chromium.org/issues/40103372) reports a
  total of about 330 ms on some Android devices; no report of a TV's sound lagging its element's
  clock in a WebView was found (searched 2026-10-24).

### A TCL TV in TV Bro says it plays HEVC and fails to decode it

- **Technology:** the owner's TCL TV ("Smart TV Pro", Android 14), TV Bro on its WebView (Chrome 156),
  MSE through hls.js 1.7.3, a film's own HEVC picture copied into the ladder's top quality (`hvc1`).
- **Symptom:** "Failed to execute 'appendBuffer' on 'SourceBuffer': The HTMLMediaElement.error
  attribute is not null", and the playback failed. Sync HEVC Opus played twice, then failed on every
  try; Sync HEVC AAC never played; the H.264 clips played. Earlier that morning a film's own HEVC
  picture had played there (06:29 UTC). The browser lists HEVC among the formats it plays
  (`isTypeSupported` on `hvc1.1.6.L120.90`), so the core offered the film's own picture.
- **Cause:** unverified. The media element had failed to decode (its `error` set), and every append
  after that throws; hls.js 1.7.3 reports it as `mediaSourceRequiresReset`, its error controller
  makes it fatal and rebuilds the media source, and the next decode failed alike. The ladder's
  master playlist names no CODECS (`internal/core/chunks/playlists.go`), so hls.js's own switch to a
  quality of another codec finds none, every quality's codecs being the same empty set. Neither the
  probe's level against the clips' nor the decoder's state (a hardware decoder still held by an
  earlier playback would fit "twice, then never") was checked on the TV.
- **What we do:** a second fatal decoding error within `decodingRecoveryWindowMs` (30 s) of the first
  one's rebuild gives the quality up as one the device cannot play (D266), loading again below it,
  where an H.264 quality is; at the lowest quality the playback fails as before. The film's own
  picture given up is offered to none of the device's later playbacks of the film (D266 §4), which
  start at its H.264 twin (D323 §2). (`recoverFromDecodingErrors`,
  `web/packages/player/src/decode-recovery.ts`, given the playback's `Choosing` by `failOrLoadOn` in
  `chunked.ts`.) Another HEVC film still tries HEVC first on the device, and gives it up the same way.
- **Evidence:** [owner] staging, 2026-11-06, 06:56 to 07:05 UTC, files 12286 and 12287 (library 5,
  "Sync tests"); test "a decoding error a rebuild did not mend" (`abr-decoding.test.ts`); on the TV, VQ268.
  **[source]** hls.js 1.7.3, `buffer-controller.ts` (an append with `media.error` set becomes
  `MEDIA_SOURCE_REQUIRES_RESET`) and `error-controller.ts` (`onErrorOut` makes it fatal and calls
  `recoverMediaError`; `getLevelSwitchAction` seeks a quality of another `codecSet`). **[web]** the same
  message on a Samsung TV, unresolved: [Samsung developer forum, "The problem of receiving detailed logs
  from TV"](https://forum.developer.samsung.com/t/the-problem-of-receiving-detailed-logs-from-tv/29313);
  hls.js [#5456](https://github.com/video-dev/hls.js/issues/5456), a decode error on Android Chrome
  only, unresolved; [enable-chromium-hevc-hardware-decoding](https://github.com/StaZhu/enable-chromium-hevc-hardware-decoding):
  Chromium on Android reports HEVC whenever the platform has a decoder, saying nothing of its
  profile, level or free instances. No report of a TCL or MediaTek TV's WebView failing HEVC over MSE
  was found (searched 2026-11-06).


### TV Bro brings up its keyboard for a field the page focuses, and says it is a desktop computer

- **Technology:** the owner's TCL TV ("Smart TV Pro", Android 14), TV Bro on its WebView (Chrome 156).
- **Symptom:** opening Devices, whose code field was the page's arrival, brought up the on-screen
  keyboard. Back put it away and blurred the field, and the page's arrival watcher, finding focus on
  nothing, focused the field again, which brought the keyboard back: the page could not be left
  except by holding Back.
- **Cause:** TV Bro's WebView shows its keyboard for any focus on a text field, a script's
  `focus()` too, as a phone's browser does. Its user agent is a desktop's
  (`X11; Linux x86_64 ... Chrome/156`, staging's log, 2026-12-25), so the app treats it as a
  computer, not a television: no television margins, and so no display calibration (D814).
- **What we do:** no page or dialog puts focus in a text field by itself (D845, `arrivalIn` in
  `web/apps/web/src/focus-navigation.ts`), and a field an arrow reaches holds its keyboard down with
  `inputmode="none"`, which Chrome on Android honours, until OK, a tap or typing chooses it (D846,
  `web/apps/web/src/field-keyboard.ts`). OK shows it with `navigator.virtualKeyboard.show()`
  ([Chrome's VirtualKeyboard API](https://developer.chrome.com/docs/web-platform/virtual-keyboard)),
  not a blur and a focus again, which would trip the field's own blur (closing a device's rename).
  Nothing done about the user agent.
- **Evidence:** [owner] 2026-12-25, Devices in TV Bro; tests "is never Devices' code
  field, which waits for the person" and "is none of the sign-in form's, whose fields wait for the
  person (D845)" (`arrival.browser.test.tsx`), and `field-keyboard.browser.test.tsx`; on the TV,
  VQ567 and VQ568.

### Android: echo cancellation puts the phone in a call, which turns the film down and takes the volume buttons

- **Technology:** Chrome on Android (`AudioManagerAndroid`) + Android audio policy.
- **Symptom:** the film became barely audible and the side buttons controlled the call volume instead.
- **Cause:** [source] an input with platform AEC makes Chrome call `setMode(MODE_IN_COMMUNICATION)`. AOSP then
  caps music near voice volume and sends the volume keys to `STREAM_VOICE_CALL`. Software
  `echoCancellation: "remote-only"` is compiled out on Android and iOS.
- **What we do:** `shouldCancelMicrophoneEcho` is off by default.
  `web/packages/sdk/src/together-voice-browser.ts:13-28`; `web/packages/sdk/src/together.ts:103-107,120`;
  `internal/core/settings/registry.go:288-292`.
- **Evidence:** [owner] 2026-10-06 (an Android host with headphones); D63; `research/voice-apps.md` §0.1, §2.1.
  **[web]** [Chromium issue 243506](https://issues.chromium.org/issues/40319017), "improve webrtc audio on
  Android", FIXED (2013): per a [Stack Overflow
  answer](https://stackoverflow.com/questions/32215497/chrome-on-android-webrtc-volume-slider-doesnt-work-when-using-microphone)
  quoting it, Chrome chose communication mode on purpose so the VOICE stream's volume control works, which is
  why the side buttons move the call volume. No open bug asking to keep media volume found (searched Stack
  Overflow and Mozilla Bugzilla; issues.chromium.org search needs sign-in, 2026-10-08).


### Chrome on Android with processing off captures quietly ("quiet, sometimes silent, streams")

- **Symptom:** the partner was too quiet even at 400% receiver gain.
- **Cause:** [source] Chromium's own comment in `aaudio_stream_wrapper.cc` about the unprocessed preset.
- **What we do:** the comment notes "without gain control a voice is quiet". Levelling is a setting, and VQ23
  tests Chrome with levelling on and echo cancelling off.
- **Evidence:** [owner] 2026-10-07; `research/voice-apps.md` §0.2. **Unsure:** the code workaround is only a
  setting, and the default is still off (see 1.4).
  **[web]** no public report found beyond Chromium's own source comment (searched Stack Overflow;
  issues.chromium.org search needs sign-in, 2026-10-08).


### Chrome plays a remote WebRTC stream into Web Audio only while a media element also holds it

- **Symptom:** remote voice routed only through Web Audio is silent.
- **What we do:** a muted `Audio` element holds the stream.
  `web/packages/sdk/src/together-voice-browser.ts:78-111` (comment at `:79-82`).
- **Evidence:** the code comment only. Cause unverified; it is long-standing Chrome behaviour [web].
  **[web]** [Chromium issue 933677](https://issues.chromium.org/issues/40094084), "MediaStream from RTC is
  silent (in WebAudio, MediaRecorder, etc.) if not attached to a media element": filed 2019-02-20, still
  ASSIGNED, last changed 2026-06-11 (read 2026-10-08). The muted media element is the workaround others use
  too ([Stack Overflow
  41784137](https://stackoverflow.com/questions/41784137/webrtc-doesnt-work-with-audiocontext),
  [53325793](https://stackoverflow.com/questions/53325793/no-audio-from-webrct-stream-on-chrome-without-audio-tag)).
  **[measured]** headless Chromium under Playwright on Linux (2026-12-15) fed Web Audio the remote stream
  with its element refused and paused, so a browser test cannot show this silence; a phone does. An
  Android guest whose element was refused heard no one while Web Audio ran (the owner's test, 2026-12-15):
  a refused element is played again at a tap whatever Web Audio's state (`playWaitingAtTaps`).


### Safari on iOS keeps AirPlay's sound route after the page ends AirPlay, which only the person can end

- **Symptom:** on the iPhone, Stop AirPlay brought the film back to the page, but its sound went
  on playing on the Mac. The next AirPlay to the Mac then played on the iPhone, its sound alone on
  the Mac, and the core's log showed the Mac fetching nothing under the grant (the owner, staging,
  VQ361, 2026-11-18). Ending AirPlay from Control Center put all right. With the element's remote
  playback turned off at Stop, the picture came back and the sound still stayed on the Mac
  (VQ362 failed, 2026-11-18 14:17).
- **Cause:** picking the Mac in Safari's AirPlay picker routes the page's audio there, as well as
  handing the element's video over. Audio may always go to AirPlay; only video can be opted out.
  Turning the element's remote playback off (`disableRemotePlayback`, `x-webkit-airplay`) brings
  the video back to the device and leaves the sound on the AirPlay route. hls.js's playback,
  handed the element back, plays its sound down that route. No web API changes the route: the
  person ends it in the picker, choosing the iPhone, or in Control Center.
- **What we do:** the page never ends AirPlay itself (D523). While AirPlay plays, Cast's menu offers
  *AirPlay controls*, which shows the picker within the press (`showAirPlayPicker`,
  `web/packages/player/src/airplay.ts`), for the person to choose the iPhone, which ends the route;
  AirPlay ends as the element's target has stayed not wireless for 1 s, as it does from Control
  Center (D523 §2, §6). `disableRemotePlayback` is turned on by hls.js under Managed Media Source and
  off again by the page as it offers the alternative, never WebKit's
  `x-webkit-wirelessvideoplaybackdisabled`, which cannot be turned off again. (Before D523, Stop
  AirPlay showed the picker the same way, D521 §1, VQ363.)
- **Evidence:** the owner's runs and the core's log, 2026-11-18. **[web]** Apple,
  [Opting Into or Out of AirPlay](https://developer.apple.com/library/safari/documentation/AudioVideo/Conceptual/AirPlayGuide/OptingInorOutofAirPlay/OptingInorOutofAirPlay.html):
  audio is always available to AirPlay, video can be opted out;
  [video.js issue 9542](https://github.com/videojs/video.js/issues/9542): an AirPlay session
  outlived its element's removal and the page's reload, and `disableRemotePlayback` did not end it;
  Jer Noble (WebKit),
  [public-secondscreen, 2016-05](https://lists.w3.org/Archives/Public/public-secondscreen/2016May/0161.html),
  on wireless video playback returning to the device;
  [WebKit bug 239031](https://bugs.webkit.org/show_bug.cgi?id=239031): the WebKit attribute cannot
  be removed again, `disableremoteplayback` can (read 2026-11-18).


### Safari on AirPlay fires pause and play the page never asked for, and its position reaches the page late

- **Symptom:** a Watch Together guest's iPhone, AirPlaying to a Mac, paused the whole group. Its
  sync sought it 280 ms to where its group was held (`followerCaughtUp by=seek why=hold`); as the
  group played and the page played its element, Safari fired `pause`, then `play`, then `pause`
  and `play` again, all within a quarter of a second (`play@30505 playing@30506 pause@30523
  play@30732 playing@30732 pause@30732 play@30751`). The page sent the pause to the group as the
  guest's. Then each time the guest pressed play, a few frames played and it paused again (the
  owner, staging, VQ364, 2026-11-18).
- **Cause:** unconfirmed. The element's play state and position are the receiver's, told to the
  page late, so the page's own play or seek is answered by the receiver's state of a moment
  before. A press on the AirPlay device or the lock screen arrives the same way, so the page
  cannot tell a press from such an answer by the events alone (D520 §2).
- **What we do:** while the element's target is wireless (`isOnWirelessTarget`,
  `web/packages/player/src/airplay.ts`), a guest's sync leaves its drift alone up to about 2 s
  (`followedTuning`, `web/packages/sdk/src/together-follow-options.ts`), and a pause or play fired
  within `receiverAnswersWithinMs` of the follower's own seek, play or pause is taken for the
  receiver's, not the guest's (`OwnMoves`, `web/packages/sdk/src/together-own-moves.ts`) (D522 §2).
- **Evidence:** the owner's run and the core's log, 2026-11-18. **[web]** no public report of
  this sequence on AirPlay found (searched WebKit's Bugzilla and the web, 2026-11-18); WebKit bugs
  on play and pause firing around a seek exist for local playback only.


### Apple's HLS player chooses its own sound over the master playlist's default

- **Symptom:** a Watch Together guest's page played track 0's Japanese sound and asked its AirPlay
  grant for track 0. The grant's master playlist marked that sound `DEFAULT=YES,AUTOSELECT=YES` and
  the English one `DEFAULT=NO,AUTOSELECT=NO`. The Mac, and the iPhone's own player as it handed
  over, each fetched the Japanese sound's playlist and then, within half a second, the English one's,
  and played English (the owner, staging, VQ364, 2026-11-18 17:05; the core's `airPlayRequest` lines).
- **Cause:** Apple's player (AVFoundation, behind Safari's own HLS and AirPlay) applies its own
  media selection, by the system's languages or a sound chosen before, over the master's default.
  Others report the same, and WebKit's bug is open.
- **What we do:** an AirPlay grant's master lists only the sound its page asked for, one rendition
  in each group, so there is no other to choose (D522 §1). The page's own master, which hls.js
  plays, keeps every sound.
- **Evidence:** the owner's run and the core's log, 2026-11-18. **[web]** WebKit,
  [Bug 188068: Safari HLS playback ignores DEFAULT attribute for audio tracks](https://bugs.webkit.org/show_bug.cgi?id=188068);
  Bitmovin community, [iOS audio played does not match the one selected](https://community.bitmovin.com/t/ios-audio-played-does-not-match-the-one-selected-in-player-audio-settings/2776).
### Chrome's Cast picker, closed having found no device, answers session_error, not cancel

- **Symptom:** a Watch Together guest pressed Chromecast in Chrome on the Mac; Chrome's picker
  listed no device, they closed it, and the page said a failure the app does not expect. The
  console: "the Cast SDK answered session_error" (the owner, staging, 2026-11-18).
- **Cause:** the SDK's `requestSession` answers "cancel" only where the picker listed devices and
  the person closed it; closed having listed none, it answered "session_error", the code it also
  gives a picked device whose session could not start.
- **What we do:** the code alone cannot tell the two apart, so `openCastSession`
  (`web/apps/web/src/cast-sdk.ts`) listens for the context's `SESSION_STARTING`, which comes only
  once a device is picked: a failure with none heard is the person's closing of the picker, and
  the page says nothing (`cast-sdk.test.ts`). The picker listed no device because Chrome lists,
  for an unpublished receiver application (staging's), only a device whose serial is registered for
  development in Google's Cast console, and the owner's Chromecast's registration had been removed
  for VQ303; production's published application listed it at once. An empty picker on staging:
  look at the device's registration first.
- **Evidence:** the owner's console, 2026-11-18. **[web]** the SDK's error codes
  ([chrome.cast reference](https://developers.google.com/cast/docs/reference/web_sender/chrome.cast))
  name "cancel" as the person's but say nothing of a picker closed empty; a Chromium review
  ([2533073002](https://codereview.chromium.org/2533073002)) notes the SDK tells a closed dialog
  from a failed session by the error Chrome gives it (read 2026-11-18).

### Chrome on Android cancels its Cast picker at a step in the history

- **Symptom:** a Watch Together guest pressed Chromecast on a Pixel and nothing opened: no picker,
  no failure said, at every press (staging, 2026-11-30). A signed-in person's press, from a dialog
  that stays open, opened the picker on the same phone.
- **Cause:** the guest's Cast is a pop-up, which a press on a choice closes, and its entry held for
  Back (`navigation.ts`'s holdBack) is then stepped off with `history.go(-1)`. That came 14 ms
  after `requestSession`; Chrome on Android cancelled the picker it was opening, and the SDK
  answered "cancel" 56 ms after it was asked, which the page takes for the person's closing of the
  picker and says nothing of. The guest's device on production, not a phone, opened its picker.
- **What we do:** the guest's Chromecast starts its cast once no held entry is left
  (`GuestsCastChoices` in `web/apps/web/src/together-guest-cast.tsx`, by the navigation's
  whenNoneHeld; `together-guest-cast.browser.test.tsx`). Anything else that opens the picker from
  a pop-up or a dialog that closes at the press must wait the same way.
- **Evidence:** the calls logged in the page on the Pixel, 2026-11-30: `requestSession` once, the
  press's activation still held, no session live, then blur, `history.go(-1)`, popstate, "cancel".
  With that one `history.go` held back the picker opened and the cast ran. No report of it was
  searched for online.

### Chrome DevTools' network throttling does not slow a service worker's requests

- **Symptom:** with "Slow 4G" or "3G" set in a tab's Network panel, a film on the client origin
  went on at 2.3 Mb/s and its player never stepped down (the owner, staging, 2026-10-18).
- **Cause:** throttling is per DevTools target; the page's requests the service worker answers,
  and the worker's own fetches to the network, belong to the worker, which the tab's setting does
  not touch.
- **What we do:** to test a slow link, open the worker from `chrome://inspect/#service-workers`
  and throttle in its own window. Never tick "Bypass for network" under Application → Service
  workers at a client origin: the worker is how the loader runs the core's client there (D308), and
  bypassed, the page stays black (the next entry). Nothing in the code: the worker
  (`web/apps/web/src/sw.ts`) is the client origin's loader.
- **Evidence:** the owner's test on staging, 2026-10-18. **[web]** "Setting network throttle
  doesn't affect requests handled by the worker" ([mswjs/msw discussion
  804](https://github.com/mswjs/msw/discussions/804)); Chrome's own [request conditions
  documentation](https://developer.chrome.com/docs/devtools/request-conditions) throttles per
  panel (read 2026-10-18).

### Chrome DevTools' "Bypass for network" sends a client origin's client files to the discovery

- **Symptom:** at a client origin, after "Orpheum: requests now go over WebRTC" and "media now
  goes over WebRTC", the console said `GET …/assets/index-….js?client net::ERR_ABORTED 404` and the
  page stayed black, at every reload while DevTools was open (the owner's Chrome 156 on a Mac,
  staging, 2026-10-29). The core's log shows the page's WebRTC connection carried three requests,
  the path report, the manifest and the page, and never the script.
- **Cause:** "Bypass for network" (Application → Service workers) sends every load of a page the
  worker controls to the network, and it stays ticked across DevTools sessions. The core's client's
  files come only through the worker, over the page's path (D308 §6); the discovery serving the
  client origin holds none of them and answers 404. Reproduced in Playwright with CDP's
  `Network.setBypassServiceWorker`; with it off, the same profile loads the page.
- **What we do:** the loader shows "Your server was reached, but its page did not load" with what
  happened to copy, which names the file and whether a worker controls the page, when a script of
  the client's does not load (`web/apps/web/src/loader-client-failed.tsx`), never a black page; and
  the worker fetches a client's file the discovery has not through the page that asked, never
  answering with the discovery's 404 (`web/apps/web/src/sw.ts`). Untick the box to use the page.
- **Evidence:** the owner's report and staging's core log, 2026-10-29; the Playwright reproduction
  the same day (Chromium 153, a profile kept across runs: the page loads, then with the bypass on
  every reload is black with the same 404, not answered by the worker).
- **Posters too:** the same afternoon, every poster of one tab 404'd (`/api/v1/bytes/art/…`, answered
  by Cloudflare with the discovery's 19-byte "404 page not found", never by the worker), through
  reloads, while a fresh tab without DevTools showed them. The box was found ticked (the owner,
  2026-10-29), most likely left so by VQ123's step that ticks it. A media load the worker never sees
  said nothing in the page, unlike a client script (`loader-client-failed.tsx`); now the page asks
  its worker for an address only the worker answers, and answered by the network it says
  "Developer tools are bypassing the service worker; media won't load" and tells the core's log
  (`web/apps/web/src/worker-bypassed-note.tsx`).
- **Not the only cause:** the second black page that day (13:13 UTC: the home page loaded, a film's
  page did not, its screens' chunks `title-…`, `play-…`, `film-player-…` 404 at the client origin)
  came with the box unticked, the owner says. The same signature comes from the worker itself when
  the list of the client's files it holds does not name the page's: it answers such a file as one of
  the loader's own, from the discovery, which has none. Reproduced in Playwright on staging by
  replacing the kept list and stopping the worker (CDP's `ServiceWorker.stopAllWorkers`): the next
  screen's chunks 404 and the page is black. That was the first load in that Chrome since staging's
  connectd was rebuilt at 11:43, so a new worker took the page over during the load (the entry on
  releases across a deploy, below); a worker that read the list before the loader named the files to
  the other kept what it read. The worker now reads the list again before taking a file for the
  loader's (`sw.ts`), and a screen that does not load says so (`screen-load.tsx`).

### Chrome can leave a page reloaded as an updated worker activates uncontrolled

- **Technology:** Chrome's service workers (unverified which versions).
- **Symptom:** after a deploy that rebuilt the discovery (a new `sw.js`), one tab at a client origin
  had every poster's `GET /api/v1/bytes/art/…` go to the network, answered by the discovery's
  19-byte "404 page not found" through Cloudflare, though its WebRTC path to the core was chosen;
  an ordinary reload did not mend it and a fresh tab did (the owner's Chrome on a Mac, staging,
  2026-10-29). Not reproduced headless; the tab was gone.
- **Cause:** unverified for our case. Reported elsewhere: reloading a tab while an updated worker is
  waiting or activating can commit the new page under the worker before, which Chrome then stops,
  so the page comes out uncontrolled mid-load and its loads go past every worker to the network.
  Separately, Chrome stops an idle worker after about 30 s and starts a new one with empty globals,
  so nothing a worker keeps in memory alone may decide where a page's loads go for long.
- **What we do:** a page under a loader whose worker does not control it within `controlWaitMs` of
  being asked to claim it rejects its media's carrying (`PageNotControlled`,
  `web/packages/sdk/src/rtc-media.ts`), says its path again to every worker that takes it over, and
  reloads once in the tab, telling the core's log, then shows the failure
  (`web/apps/web/src/loader-at-client-origin.tsx`). The worker keeps no silence as a page's path,
  reads the client's files again when it holds none, and under a loader never sends a media load to
  the network: it waits for a page carrying the path or answers 502 saying so, and tells the page,
  which tells the core's log (`web/apps/web/src/sw.ts`). VQ127.
- **Evidence:** **[owner]** the report above, 2026-10-29. **[web]** found by research the same day,
  not re-read here: [slicc-bios issue 765](https://github.com/ai-ecoverse/slicc-bios/issues/765) (a
  reload during a worker update commits under the old worker, which is then stopped; their fix
  checks the page is controlled and goes back through registration when not), and
  [mswjs/msw issue 2115](https://github.com/mswjs/msw/issues/2115) (an idle worker stopped and
  started again with its globals empty).

### Brave on Android refused the microphone

- **Evidence:** [owner] 2026-10-06/07; `research/voice-apps.md` synthesis row 3. The cause has not been
  researched, and there is no workaround. **Unsure** whether to include it yet.
  **[web]** no report matching ours found (searched brave/brave-browser issues, 2026-10-08). Nearest:
  [brave-browser#37176](https://github.com/brave/brave-browser/issues/37176), Android, the microphone stays
  off after a first "block" is changed to "Ask every time", labelled waiting on Chromium upstream (Chrome does
  the same), open; [brave-browser#3725](https://github.com/brave/brave-browser/issues/3725) is Web Speech
  being disabled (desktop), not getUserMedia.

---

---

### Chrome before 92 neither sends nor receives an empty message on a data channel

- **Symptom:** a cast to a Chromecast connected over WebRTC ("WebRTC: connected" on the TV), then
  its guest receiver's `POST /guest-receivers` never completed: the core logged "a request over
  WebRTC did not arrive in time" after 30 s with `requests=0`, though 924 bytes had come, and the
  sender page said "the channel for /api/v1/guest-receivers closed before its response ended" (the
  owner, production, 2026-11-12).
- **Cause:** in Chrome 90's WebRTC (branch-heads/4430), `SctpDataChannel::Send` returns at once
  for an empty buffer ("the spec is unclear about if the remote side should get the onmessage
  event"), so nothing leaves; and its `sctp_transport.cc` drops a message with PPID 56 or 57, an
  empty one as RFC 8831 carries it, as "an unknown PPID". Branch 4515, Chrome 92, sends and takes
  them. The core's protocol over a channel ended each request and each response with an empty
  message, so on a Chromecast (`CrKey/1.56`, Chrome 90) no request ever ended. The web platform
  tests' `RTCDataChannel-send.html` sends a second message "in case the implementation ignores
  empty messages".
- **What we do:** a request's head declares its body's length (`content-length`, 0 for none), and
  the core takes the request as whole at its last byte; the head names `x-orpheum-end: text`, and
  the core ends the response with the text message `{"end":true}`. The empty messages are still
  sent and taken, for a core or a client from before. Tests:
  `TestChannel_ARequestFromChrome90IsAnsweredWithoutAnEmptyMessageEitherWay`, and
  `rtc-transport.test.ts`'s "ends a response at the core's text end".
- **Evidence:** the core's log and the receiver's screen on production, 2026-11-12; the WebRTC
  sources of branch-heads 4430, 4472 and 4515.

### A Google TV remote reaches a Cast receiver only as media commands to its CAF media session

- **Technology:** the Cast Application Framework (CAF) receiver, on a Chromecast with Google TV or
  an Android TV with Cast built in, and any Cast device's platform controls (Android's cast
  notification, the Assistant).
- **Symptom:** a beta tester's Chromecast remote did nothing while a film was cast to it (the
  owner, 2026-12-25). The receiver page hears no keys from it.
- **Cause:** the device turns its remote's buttons into media messages on
  `urn:x-cast:com.google.cast.media` (PLAY, PAUSE, SEEK), which CAF's `InjectManager` hands to the
  receiver's player manager with the `mediaSessionId` of the last `MEDIA_STATUS` it saw. Our
  receiver plays with its own player on a custom namespace and held no CAF media session, so there
  was no session for them to reach. A local PLAY sent with no session never reached its interceptor.
- **What we did:** `caf.ts`'s `holdMediaSession` has CAF hold a media session over our own video:
  `setMediaElement` takes a proxy of it (`caf-video.ts`) that keeps CAF's loading (its `src`,
  `load()`, and its seek while loading) off the film and tells CAF's listeners alone the film is
  loaded, and each film is told to CAF by a local LOAD at the video's position. CAF's PLAY, PAUSE
  and SEEK then work the video, which the cast's session follows as its person's (D630 §1). Measured
  on the Attic TV (2026-12-25): with no session the local PLAY was dropped; with one, local PLAY,
  PAUSE and SEEK, and Android's cast notification's Play, moved the film and the phone's remote page
  followed. CAF went to BUFFERING once, after the load with the film paused, until its next command.
  The platform's Stop (CAF's STOP) is intercepted and ends the cast at once as its remote's stop
  would (D851 §2), CAF unloading nothing.
- **Sources:** Google's
  [Core features](https://developers.google.com/cast/docs/web_receiver/core_features) ("translates
  input from the device's control inputs (i.e. hand-held remote control) as media playback messages
  defined for the urn:x-cast:com.google.cast.media namespace"), and CAF's own code (its
  `InjectManager`, on `urn:x-cast:com.google.cast.inject`).

### A Chromecast's Chrome 90 has no Ed25519 in WebCrypto, so no core's answer verifies

- **Symptom:** a cast to a Chromecast from orpheum.cc failed with "the answer is not the server's
  own: its key or signature does not match its link", though the core had answered the receiver's
  offer through the discovery (its log opened the connection, then closed it unused) and its key's
  fingerprint was the one held (the owner, production, 2026-11-12).
- **Cause:** a Chromecast (third generation, firmware `CrKey/1.56.500000`) runs Chrome
  90.0.4430.225. Chrome shipped Ed25519 in WebCrypto in 137; before it, `crypto.subtle.importKey`
  with `{ name: "Ed25519" }` throws `NotSupportedError`, and the SDK took that as a key it could not
  take, so every signature the core makes for a client failed there. Staging's casts passed only
  because the receiver reached the core by its own name there, never checking an answer.
- **What we do:** `web/packages/sdk/src/ed25519.ts` checks a signature by WebCrypto, and only where
  it refuses Ed25519 as an algorithm it does not know, by `@noble/ed25519` under RFC 8032's rules
  (`zip215: false`), as WebCrypto and Go check it. Test: `discovery.test.ts`, "in a browser whose
  WebCrypto has no Ed25519".
- **Evidence:** the receiver's screen and the core's log on production, 2026-11-12; the user agent
  staging's log holds for the same Chromecast.

### The Cast Web Sender tells no VOLUME_CHANGED for a mute set through its own session

- **Technology:** the Cast Web Sender SDK in Chrome on Android, with a third-generation Chromecast
  (`CrKey/1.56`).
- **Symptom:** the pad's Mute muted the Chromecast, but the button never showed pressed, and a second
  press did not unmute (the lead's walk, staging, 2026-11-26).
- **Cause:** `CastSession.setMute(true)` mutes the device and `isMute()` then says so, but the
  session raises no `VOLUME_CHANGED` for it. Listening on the phone: two volume steps each raised
  one event, three mutes none, and the next volume step raised two, the first still carrying the
  mute. The page read the volume only as that event came, so it held "not muted" and each press
  asked for mute again.
- **What we did:** `cast-sdk.ts`'s `deviceVolumeOf` told its hearers once the session had answered
  each `setVolume` and `setMute` of its own, and they read it afresh. Since D563 the web app sets no
  volume through the sender's session: the receiver says and sets the device's volume (the entry
  after the next), so nothing of ours meets this any longer.
- **Sources:** Google's
  [CastSession reference](https://developers.google.com/cast/docs/reference/web_sender/cast.framework.CastSession)
  says only that `VOLUME_CHANGED` is the event for volume changes. No report of the missing event
  was searched for; the measurement above is the evidence.

### A Chromecast's volume is the Cast device's, set by the sender's Cast session, which a reloaded page no longer holds

- **Technology:** a Google Cast receiver (third-generation Chromecast, `CrKey/1.56`, Chrome 90)
  and the Cast Web Sender SDK in Chrome.
- **Symptom:** a film cast to the Chromecast showed no volume on the remote's pad, though the TV's
  own remote turned it up and down (the owner, 2026-11-26: "Check what the chromecast is actually
  capable of. Anything it can do, I want.").
- **Cause:** a Cast device's sound is the device's system volume, which its receiver hears
  (`cast.framework.system.SystemVolumeChangedEvent`) but Google's design has the sender set: the Web
  Sender's `cast.framework.CastSession` has `getVolume()`, `isMute()`, `setVolume(0..1)`,
  `setMute()` and the `VOLUME_CHANGED` session event ("Receiver volume and mute status can be
  controlled"), and Google's sender checklist asks every sender for it ("Users must be able to
  control content volume via hardware buttons or software sliders, which stay in sync with the Web
  Receiver"). The receiver page's own `<video>` volume is not the TV's, so the receiver said no film
  channel of its own (until 2026-11-27: see the next entry). Only a page holding the session can set it, and the web app links a session
  only as it casts (google-cast.ts's `linkCastSession`), so a page loaded again holds none for the
  cast it found playing, even where the SDK joins the device's session again on its own
  (`ORIGIN_SCOPED`).
- **What we do:** not the sender's session any longer (D563): the receiver says the device's own
  volume as its film's channel and sets it as the remote chooses, through the cast's session (the
  next entry). The sender route, `cast-sdk.ts`'s `CastDeviceVolume` and `cast-device-volume.ts`, was
  removed; a receiver page from before it said its volume shows no volume on the pad until its
  application is closed or the device restarts.
- **Evidence:** Google's `cast.framework.CastSession` reference and the Web Sender design checklist
  (developers.google.com/cast/docs/reference/web_sender/cast.framework.CastSession,
  developers.google.com/cast/docs/design_checklist/sender), read 2026-11-26.

### Chrome on a computer may keep a Cast session its page left, and casts again only once it is stopped

- **Technology:** Chrome on the owner's Mac as a Cast sender, the Cast Web Sender SDK in the page,
  casting to a third-generation Chromecast; 2026-12-09.
- **Symptom:** after a cast whose receiver never said it was ready, the page gave up, yet Chrome's
  own Cast menu still showed "Stop casting" for the device, and the page could not cast again until
  the owner stopped it there (the owner, staging, 2026-12-09). Again on 2026-12-12 (VQ482, rounds 2
  and 3): the page took over a cast another person's phone had started on the Chromecast, the page
  stopped its cast, the TV went home at once, and Chrome still offered "Stop casting" for the device
  and would not cast to it again.
- **Cause:** Chrome's media router keeps one route per Cast session it knows, and removes a route
  only when the receiver says the session was removed, when a person presses "Stop" in Chrome's
  own menu or chooser, or when the same page launches again; never at a stop a page asks for
  (`endSession(true)`), which `CastActivity::StopSessionOnReceiver` only passes on to the receiver
  (read wrongly until VQ490's walk, 2026-12-14). Its log
  (`chrome://media-router-internals`) showed "Adding non-local route" for the other sender's cast,
  then the page's launch as a second route, then "Session removed by the receiver" for the non-local
  one only. Chrome's source says why: in `chrome/browser/media/router/providers/cast/cast_activity_manager.cc`,
  `LaunchSession` sets `pending_activity_removal_` to the activity already on the device, assuming
  the receiver's next `OnSessionRemoved` is for it, as a launch of another application replaces the
  one running. Joining the same running application removes nothing, so the removal that comes
  later, as the receiver application stops, takes the non-local route and leaves the page's
  launched one for good. A leave (`endSession(false)`, `HandleLeaveSession` in `cast_activity.cc`)
  only detaches the page's client and never removes a route. A plain launch with nothing running
  before is cleaned up correctly when the receiver stops. Nor can the receiver ask the page to
  stop: a message from the receiver is handed to the first entry Chrome finds for the device
  (`OnAppMessage` → `FindActivityByChannelId` in `cast_activity_manager.cc`), the other sender's,
  which has no page, so a page that joined a running application hears nothing from the receiver
  (VQ482's fifth round, 2026-12-12; D684's lost `ready` too).
- **What we do:** the core says, in the live `sending` message that ends a cast, that a person
  stopped it while its guest receiver was still connected, which only a receiver still that cast's
  is (D686 §1); the page, on that word, ends the session with `endSession(true)`, which stops the
  receiver for every sender but, as VQ490's walk showed, does not remove the page's route in Chrome
  (D686 §2; `internal/core/live/registry.go`'s `Registry.End`,
  `web/apps/web/src/google-cast.ts`'s `endLinked`, `web/apps/web/src/cast-sdk.ts`'s
  `CastChannel.stopWithItsCast`; their tests `guest_test.go`, `google-cast.test.tsx` and
  `cast-sdk.test.ts`, "a Cast session finished with"). At any other end the page sends `done` and
  leaves, never stopping another's cast (D661). The page also keeps each session it finished with,
  answered once the SDK says `SESSION_ENDED` or after its wait; before it asks for a session, a
  session it finished with that the context still holds as current is waited on, and left again
  where it is still held (`leaveHeldSession`; `cast-sdk.test.ts`, "a Cast session the page left").
  Not covered: the entry Chrome keeps for a page that left a session it had joined beside another
  sender's (a cast that failed after joining, a session no cast's), and for a cast stopped in the
  moment its receiver's connection was down (D686 §4); and, after a takeover, the entry of a cast
  stopped from the page however it stops, which one press of Chrome's "Stop casting" clears. The
  owner, 2026-12-14: it is left as it is, and reported to Chromium. That press now ends the cast
  at once too (D826 §1): it shuts the receiver application down, whose page closes its together
  connection with a close frame (Going Away, 1001), and the core ends a guest receiver's cast
  `stopped` when that connection closes so, which takes the page home with the film paused here,
  where before it waited out the 20 s of silence (`CastSilentAfter`) saying "Connecting" all that
  while; a connection lost without a close frame still waits them out
  (`internal/core/api/together_socket.go`'s `GoneShut`, the hub's `endShutCast`; their test
  `guest_receiver_shut_test.go`).
- **Evidence:** the owner's report on staging, 2026-12-09 (the plan
  `navigation-and-widgets-answers-2026-10-27.md`, "a second person's cast to a Chromecast already
  casting never starts", item 5); VQ482's rounds 2 and 3 (2026-12-12), with Chrome's
  `chrome://media-router-internals` log and its source read against it; VQ490's walk (2026-12-14),
  two rounds with the same log, each leaving the page's route after a stop with `endSession(true)`.

### The Cast sender SDK, its options set again while a session runs, joins that session anew and can no longer send on it

- **Technology:** the Cast Web Sender SDK (`cast.framework.CastContext.setOptions`) in Chrome on
  Android (a Pixel 3a), casting to a third-generation Chromecast; 2026-12-12.
- **Symptom:** a cast started and played, yet every message the page sent its receiver after the
  first moments failed with "timeout": the `done` at a stop never arrived, and after the stop
  Chrome's Cast state stayed CONNECTED to a session whose receiver was gone.
- **Cause:** each call of `setOptions` has the SDK start over, and with ORIGIN_SCOPED it joins the
  page's own running session as a second session object, saying SESSION_RESUMED. From then a send
  on either object is never acknowledged. The page set its options each time a part of it asked
  for the context, one of them 100 ms after the receiver's `ready`.
- **What we do:** the options are set once a receiver app (`castContextFor` in
  `web/apps/web/src/cast-sdk.ts`).
- **Evidence:** the session hooked by hand in the Pixel's Chrome, 2026-12-12: `setOptions` at
  +11891 ms, a second object SESSION_RESUMED at +11912 ms, each `done` after it failing with
  "timeout"; with the second call suppressed, no second object, the `done` acknowledged, the
  receiver's `stopMe` heard 400 ms later and Chrome's state NOT_CONNECTED after the stop. Whether
  Chrome on a computer does the same is not known.

### Chrome on Android keeps a Cast session that can no longer send once the phone's network has come back

- **Technology:** Chrome on Android (a Pixel 3a) as a Cast sender, the Cast Web Sender SDK in the
  page, casting to a third-generation Chromecast; 2026-11-27.
- **Symptom:** casting from the phone, the pad's Volume up, Volume down and Mute did nothing after
  the phone had been away from Chrome long enough to reconnect; Play, Pause, seeks and every other
  button still worked (the owner, 2026-11-27: "It happens if I bg long enough that it has to
  reestablish the session").
- **Cause:** after the phone's Wi-Fi dropped and came back, the SDK's session is a zombie: the
  context still says `CONNECTED` and `SESSION_RESUMED`, the same session object, no event fired,
  but `setVolume` and `sendMessage` throw "InvalidStateError: Failed to execute 'send' on
  'PresentationConnection': Presentation connection is disconnected". Calling `setOptions` again,
  or `chrome.cast.requestSessionById`, does not revive it; only a page reload rejoins. After a
  rejoin the session's `getVolume()` was a step behind the device's. Every other button went
  through the core's session to the receiver, which the page's own reconnection brings back; the
  volume alone went through the sender's Cast session.
- **What we do:** the Cast receiver says the device's own volume, CAF's system volume
  (`CastReceiverContext`'s `getSystemVolume()`, `setSystemVolumeLevel()`,
  `setSystemVolumeMuted()`, and `cast.framework.system.EventType.SYSTEM_VOLUME_CHANGED`), as its
  film's channel in its state, again at each change (the TV's remote's too), and sets it as the
  remote's channel choice says (`web/apps/cast-receiver/src/caf.ts`'s `systemVolumeOf`,
  `sound-panel.ts`); the pad then works it through the cast's session as every other control
  (D557 §5). The sender's Cast session volume is not used at all (D563).
  Tests: the receiver's `device-follow.test.ts`, "says the Cast device's own volume as its film's
  channel"; the web app's `play-castee-volume.test.tsx`, "works a Chromecast's volume through the
  cast's session". VQ414 checks it on the phone and the Chromecast.
- **Evidence:** the lead's runs on staging with the Pixel 3a and the Chromecast, 2026-11-27; with
  the fix, after the phone's Wi-Fi was off 40 s the sender's session was gone and the pad's Volume
  down, Volume up and Mute still changed the device, the receiver saying each new level. The
  receiver's names are in CAF's own script
  (www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js, read 2026-11-27):
  `getSystemVolume`, `setSystemVolumeLevel` (which throws on a level outside 0 to 1) and
  `setSystemVolumeMuted` on `CastReceiverContext`, and `SYSTEM_VOLUME_CHANGED: "systemvolumechanged"`;
  Google's reference lists the event and `SystemVolumeData` (`level`, `muted`)
  (developers.google.com/cast/docs/reference/web_receiver/cast.framework.system.SystemVolumeData)
  but no longer lists the three methods on `CastReceiverContext`.

### A Chromecast's Chrome 90 tells of no frame in plain play, and counts its frames once a second

- **Technology:** a third-generation Chromecast's receiver page (Chrome 90, CrKey), playing
  through Media Source Extensions; 2026-12-09.
- **Symptom:** every cast reported picture freezes of many seconds (`pictureStoodStill`) while the
  picture played without a fault.
- **Cause:** unverified, the behaviour measured. `requestVideoFrameCallback` exists and is called
  once after a seek, then not again while the film plays: twice in ten minutes across two seeks.
  `getVideoPlaybackQuality().totalVideoFrames` (and `webkitDecodedFrameCount`, the same) counts
  truly, 24 to 26 a second with none dropped, standing through a pause and a seek, but moves about
  every 1.03 s, in a lump. `currentTime` moves in steps of a quarter second.
- **What we do:** a gap between two frames told of is a freeze only where the count did not rise
  across it as a playing picture's; where no frame is told of, the count is read at each
  `timeupdate` and a freeze is the clock run on two seconds while it stood (`picture-freeze.ts`).
  A freeze under about two seconds shows in nothing on this device.
- **Evidence:** the lead's recorder in the staging receiver through its debugging port, ten
  minutes of the walk film, 2026-12-09 (the plan's "Item 2 measured on the Chromecast").

### A Chromecast plays on the old audio track after a switch

- **Technology:** a third-generation Chromecast's receiver page (Chrome 90, CrKey), playing
  through Media Source Extensions with hls.js 1.7.4; 2026-12-31.
- **Symptom:** another audio track chosen from the cast's remote, the new language came in
  distorted, mixed with the old, then the old alone for a while, then the new one clean; on another
  switch the old language played on about 30 s before the new was heard. The receiver's own notes
  said the new track was appended and heard at once.
- **Cause:** the device's audio pipeline keeps the samples it has already decoded and queued when
  the page removes them from the SourceBuffer: hls.js flushes all the loaded sound at a switch of
  track (`flushAudioIfNeeded`) and never seeks, so what plays next is the old track's queue, then
  the new track's chunks. dash.js and Shaka Player meet the same on Chromecast and seek the video to
  its own time after a track switch, which makes the decoder start again from the buffer
  (dash.js merge request 3265 on the Fraunhofer FOKUS GitLab; Shaka Player's issue on audio tracks
  switching on Chromecast; hls.js issue 5756, open, on a switch heard late).
- **What we do:** the cast receiver seeks the video to where it plays once another track chosen is
  heard (hls.js's AUDIO_TRACK_SWITCHED), told first as the player's own move so Watch Together takes
  it for no person's seek and its report names it `skippedBy: soundSwitch`
  (`packages/player/src/sound-switch-seek.ts`, `apps/cast-receiver/src/sound-panel.ts`). The seek
  costs a brief wait at the choice, which a track's switch already makes (D400). The boost's switch,
  the same language, is left as it was. VQ642.
- **Evidence:** the owner's Chromecast on staging, film 215, 2026-12-31: the receiver fetched the
  new track's chunks from its init on and noted it heard, while the old language played on.

### A Chromecast keeps its receiver page running after a cast is stopped, so a new receiver build does not load

- **Technology:** a third-generation Chromecast running our Cast receiver application, launched
  from Chrome on Android; 2026-11-27.
- **Symptom:** a receiver change deployed to staging did nothing on the Chromecast: after "Stop
  casting" on the pad and a new cast from the picker, the receiver still behaved as the build
  before (it said no volume in its state, an hour's diagnosis).
- **Cause:** stopping the cast ends our cast, not Google's Cast session: the receiver application's
  page stays loaded on the device while a sender's session holds it, and the next cast goes to the
  same page. The page is fetched again only when the application is launched anew.
- **What we do:** nothing in the product: a receiver from before a change is one the app must
  already work with (a receiver from before it said its volume shows no volume on the pad, D563). Testing a receiver change, close the application first: from the sender's page,
  `cast.framework.CastContext.getInstance().endCurrentSession(true)`, then reload and cast again.
  The receiver is served by the discovery's site (`/cast/`), so staging needs
  orpheum-connect's `deploy/staging/up.sh`, not the core's deploy alone. Since D661 the page itself
  never calls `endSession(true)`: one sender's stop ended the application for every sender, a
  second person's cast on the same Chromecast with it. It sends the receiver `done` for the device
  it cast to and leaves with `endSession(false)`; the receiver stops itself where that device is
  the one it serves. The `endCurrentSession(true)` above is a tester's step, by hand.
- **Evidence:** the lead's runs on staging, 2026-11-27: the pad's page held a sound with no
  channel through two stop-and-cast rounds, and the channel at once after `endCurrentSession(true)`
  and a new cast.

### A Cast receiver cannot intercept QUEUE_NEXT or QUEUE_PREV; ⏮ and ⏭ arrive as a QUEUE_UPDATE

- **Technology:** the Cast Application Framework (CAF) receiver on a third-generation Chromecast
  (CrKey 1.56), with Android's cast controls (Google Play services' media notification and the
  Google Home app's device view); 2026-12-25.
- **Symptom:** `PlayerManager.setMessageInterceptor` for `QUEUE_NEXT` throws "Unknown message type -
  QUEUE_NEXT", which aborted the receiver's media-session setup. With no queue commands advertised,
  Android shows ⏮ and ⏭ greyed.
- **Cause:** CAF has no interceptable message for those two commands. Android's controls enable ⏮
  and ⏭ from `setSupportedMediaCommands` alone (`QUEUE_NEXT` 64, `QUEUE_PREV` 128), with no queue
  items in the media status, and send a press as `QUEUE_UPDATE` with `jump: 1` or `jump: -1`.
- **What we do:** the receiver advertises the two commands only where the cast can move that way,
  intercepts `QUEUE_UPDATE`, and turns a nonzero `jump` into the cast's move at the core, letting any
  other update through (D858; `caf.ts`'s `remoteCommands` and `supportedCommands`).
- **Evidence:** the lead's runs on staging, 2026-12-25: the exception in the receiver's notes; the
  Home app's ⏭ delivering `{"type":"QUEUE_UPDATE","jump":1,…}`; the buttons enabled once advertised.

### Chromecast subtitles are the receiver's own text over the video, not JASSUB, and its Chrome 90 has no `translate`

- **Technology:** a third-generation Chromecast (Chrome 90, a 1.4 GHz ARM with little memory to
  spare) playing a film the remote gave subtitles.
- **Symptom:** none seen of JASSUB: chosen ahead of one. The Play page draws styled subtitles with
  JASSUB, libass in WebAssembly on a worker's `OffscreenCanvas`, which costs a phone's CPU per
  frame. Shown as the video's own `<track>`, Chrome drew the caption in a dark box about two lines
  above the picture's foot (the owner, 2026-12-03: "1 to 1.5 lines closer to the bottom").
- **Cause:** Chrome 90 has none of CSS's own `translate`, `rotate` and `scale` properties (Chrome
  104 brought them), so a caption lifted by `translate: 0 -100%` would stand a caption's height too
  low, mostly off the screen. Vite's `target: "chrome90"` lowers the script, not a stylesheet
  written in `index.html`.
- **What we do:** the receiver's `picture-panel.ts` reads the core's WebVTT form of the track
  (`vttUrl`, signed in: a `<track>` cannot send an Authorization header, so it is fetched and handed
  over as a blob), moves its cues by the person's timing, and adds it as a `<track
  kind="subtitles">` whose mode is `hidden` and which is not `default`; the player's
  `drawPageCaption` draws its active cues as text (D612 §7), lifted by `transform`, 3% of the
  picture above its foot. ASS styling and placement are lost there. Test: `picture-panel.test.ts`;
  the look, VQ461.
- **Evidence:** the device's user agent in staging's log (`Chrome/90.0.4430.225 CrKey/1.56`);
  JASSUB's own requirements (WebAssembly and a worker per track); MDN's compatibility table for
  `translate`.

### Chrome on Android draws a playing video black under a fully opaque canvas over it

- **Technology:** Chrome on Android (seen on the Pixel 3a, Android's own Chrome, 2026-11-14), a playing
  `<video>` with JASSUB's canvas (an `OffscreenCanvas` drawn by its worker) absolutely placed over its
  picture.
- **Symptom:** with the overlay hidden, as soon as a subtitle came up the picture went black, the
  subtitle drawn on black and only a line of the film left below the canvas (the canvas was 212 px tall
  over a picture 212.06 px tall). Bringing the overlay up showed the film again ("as soon as the subtitle
  appears the video shrinks to 1 line", the owner, 2026-11-14).
- **Cause, as far as seen:** not confirmed in Chromium's source. The canvas's box and the video's were
  right throughout, so it is the compositor: Chrome on Android hands a video with little over it to the
  system as its own surface (an overlay or underlay plane), and a fully opaque layer over it seems to
  make it punch the picture out where the canvas lies. The overlay's scrim, translucent, over the film
  changes how it is composited, which is why bringing it up showed the film.
- **What we do:** the canvas is drawn at `opacity: 0.99` (`.film-player__stage .JASSUB`,
  `web/apps/web/src/film-player.css`). Tried live on the phone: 0.99 shows the film with the subtitle;
  back to 1 the picture is black again; `will-change: transform` changes nothing. The 1% is not visible
  in the subtitles.
- **Evidence:** the owner, 2026-11-14 (title 10 played from its resume point); reproduced on the Pixel
  3a over CDP; VQ319. **[web]** A search found no report of this exact case (2026-11-14); the nearest are
  [a Galaxy S21 WebView green video](https://lovemewithoutall.github.io/it/android-webview-video-green-screen-eng/),
  put down to the video's hardware overlay plane, and [Mozilla bug
  1921168](https://bugzilla.mozilla.org/show_bug.cgi?id=1921168), where an element over a video at
  opacity 0.98 is the workaround.

### Chromium in browser full screen sends a touchstart that cannot be cancelled, so a range slider takes the touch

- **Technology:** Chromium's touch events on an element in browser full screen (`requestFullscreen`),
  on a phone: the owner's Android phone, Chrome (2026-11-15), and Chromium with touch emulated over CDP.
- **Symptom:** the overlay's scrub bar, held for 0.2 s (once half a second, then 0.3 s) after it shows so a second tap meant for
  the picture does not jump the film, held nothing in full screen: the film jumped to where the tap
  landed. Out of full screen the hold worked ("it only works in non fullscreen mode", the owner,
  2026-11-15, VQ347).
- **Cause, as far as seen:** in full screen the trusted `touchstart` arrives with `cancelable` false
  (its `pointerdown` and `touchend` are cancelable), so the slider's own listener's `preventDefault()`
  does nothing, and the native `<input type="range">` sets its value and sends `input` and `change`.
  Out of full screen the same touchstart is cancelable. Reproduced over CDP (`Input.dispatchTouchEvent`
  with touch emulation and a mobile viewport) in Chromium; not confirmed in Chromium's source.
  On the Pixel 3a, Chrome 157, the page full screen (2026-11-15, real touches by `adb shell input`):
  a touchstart on the video was `cancelable` false, and one on the overlay's own ground true, in the
  same full screen, so what decides it is more likely where the touch lands (whether a blocking
  listener is under it) than full screen itself.
- **What we do:** no listener is trusted to cancel a touch. While the overlay is held, a transparent
  shield lies in front of all its controls (`OverlayShield`, `web/apps/web/src/overlay-shield.tsx`, the
  owner's "a second overlay on front that swallows all taps"), so the touch lands on the shield and no
  control sees it, cancelable or not; a touch that came down on it keeps it to its lift and its click.
  `player-overlay-held.browser.test.tsx` checks the hit in Chromium and Firefox,
  `player-overlay-held.test.tsx` what a touch on the shield does. VQ347. On the Pixel 3a, the shield
  build served to Chrome over the DevTools protocol, every event of a second touch 150 ms and 300 ms
  after the first (Forward, the scrub bar) went to the shield.
- **Evidence:** the owner, 2026-11-15; the CDP repro logged `touchstart cancelable=false` and a seek in
  full screen, and no seek with the fix. **[web]** A search found no report tying it to full screen
  (2026-11-15); Chrome's "[Intervention] Ignored attempt to cancel a touchstart event with
  cancelable=false" is met widely ([Ionic issue 21444](https://github.com/ionic-team/ionic-framework/issues/21444),
  [Mapbox GL JS PR 12121](https://github.com/mapbox/mapbox-gl-js/pull/12121)), put down to the browser
  having begun its own handling of the touch.

## Web platform, all browsers

### A query container is no wider than nothing to the layout around it, so an `auto` grid column holding one gets none

- **Technology:** CSS containment as every browser follows it (seen in Chromium, 2026-12-29).
- **Symptom:** the file picker's buttons, in their own grid column at the right (`minmax(0, 1fr) auto`),
  were drawn as a sliver 0 px wide: each word of Cancel and Use on a line of its own, the main
  button's colour a tall bar down the dialog's edge, neither readable nor seen as buttons.
- **Cause:** `container-type: inline-size` applies inline-size containment: the element is sized as
  if it held nothing, so its min-content and max-content widths are zero. The action row
  (`action-row.css`) is such a container, so an `auto` or `max-content` track sized from it is zero.
- **What we do:** a column holding a query container gets a width of its own, never one sized from its
  content (`file-picker.css`, the wide layout's `14rem`).
- **Evidence:** **[ours]** the picker measured in Chromium at 1000×700: the buttons' column 0 px, Use
  34×1010 px. **[web]** [CSS Containment 3, §3.2](https://www.w3.org/TR/css-contain-3/#container-type):
  "Applies layout containment, style containment, and inline-size containment"; and
  [CSS Containment 2, §3.3](https://www.w3.org/TR/css-contain-2/#containment-inline-size): the
  element's intrinsic inline size is computed "as if it had no content".

### A service worker's `Client.url` is the page's creation URL, so navigating a client to it can move only the fragment

- **Technology:** the Service Worker spec's `Client.url`, as Chrome follows it (seen 2026-11-21;
  unverified in Firefox and Safari).
- **Symptom:** walking the kill switch on staging headless (VQ374), the kill worker's
  `client.navigate(client.url)` for a page at a client origin loaded nothing: the address went from
  `/` to `/#handoff=<code>`, the page stayed under the kill worker and said developer tools bypass its
  worker, and its next reload was answered 401 for the hand-off's code and ended on "Can't reach the
  server from this network".
- **Cause:** `Client.url` returns the client's creation URL, not its address now. The page is created
  at `/#handoff=<code>` and drops the one-use code with `replaceState`; to the creation URL the
  navigation differs from the current address in the fragment alone, a same-document navigation with
  no load, and it puts the spent code back in the address.
- **What we do:** the kill worker navigates to the creation URL without its fragment, a real load
  (orpheum-connect `internal/webclient/kill-worker.js`, `reloadOf`). Anything a worker does with a
  client's address takes it as where the page began, not where it is.
- **Evidence:** **[ours]** the headless walk above, 2026-11-21: the navigation's only frame event was
  the fragment's, and with the fragment dropped the page loaded and its worker took it over. **[web]**
  [Service Workers, §4.2.1](https://w3c.github.io/ServiceWorker/#client-url): "The url getter steps
  are to return this's associated service worker client's serialized creation URL" (read 2026-11-21).

### Chrome can miss a waiting worker's skipWaiting() when the old worker is started again, and the navigation that hands over then hangs

- **Technology:** Chrome's service workers (the Playwright 1.63 Chromium headless, and the owner's
  Chrome on a Mac, 2026-11-21; unverified in Firefox and Safari).
- **Symptom:** walking the kill switch (VQ374) on staging, after a page sat idle for 90 s and a new
  build was served, the new build's worker installed and stayed waiting, though it had called
  `skipWaiting()` and the old worker held no open event. It took over only at the next navigation,
  and that navigation hung: the page's reload never loaded. After a 30 s sit, it took over at once.
  The owner's Chrome, walking it by hand, waited about five minutes before the kill worker took over.
- **Cause:** unverified, and possibly our probe's. As seen: Chrome stopped the idle old worker for
  the hand-over, something started it again, and nothing checked the hand-over again until a
  navigation, which had been sent to the old worker as it was made redundant. The walks that showed
  it ran script in each worker every 15 s (Playwright's `worker.evaluate`, which starts a stopped
  worker), and a walk that did not, with the fix below taken out, passed. So the restart may have
  been the probe's, and whether the page's own loads can do the same, as the owner's five-minute
  wait suggests, is not known.
- **What we do:** an installed worker calls `skipWaiting()` again each second until it activates:
  the build's (`takeOverAskMs`, `web/apps/web/src/sw.ts`) and the kill worker (orpheum-connect
  `internal/webclient/kill-worker.js`). Asked again, Chrome found the old worker idle and handed
  over within a second. Asking again costs nothing where the first ask was heard.
- **Evidence:** **[ours]** headless walks, 2026-11-21, each worker's every `respondWith` and
  `waitUntil` traced: with a 90 s sit and the probe, the old worker stopped and started again and
  the new one waited (two of two walks), and the step's reload hung for 30 s. With the repeated
  `skipWaiting()` injected into the waiting worker, it activated within a second of the first repeat
  and every reload after loaded. orpheum-connect's `deploy/staging/kill-switch-walk.mjs`, which
  runs nothing in the workers, passed with the fix and without it. **[owner]** the five-minute wait,
  2026-11-21.

### Some mobile browsers give a tap's click a mouse's pointerType, or none

- **Technology:** the `click` a finger's tap makes, in Safari on iOS from 18.2 and in Firefox on
  Android (2026-11-13).
- **Symptom:** the owner, on a phone in the player, 2026-11-13: "half of my taps pause playback". A
  click on the film played or paused it unless its `pointerType` said `touch`.
- **Cause:** the spec makes `click` a `PointerEvent` whose `pointerType` is the pointer's, and Chrome
  does that. Safari 18.2 made `click` a `PointerEvent` but gives a tap's click `pointerType` `"mouse"`,
  though the tap's `pointerdown` and `pointerup` say `"touch"` (WebKit 282988, reopened after its fix
  was reverted). Firefox gave `click` as a plain `MouseEvent`, with no `pointerType`, until a recent
  release. Which of the two the owner's phone met is unverified.
- **What we do:** a click's `pointerType` is never taken alone for a touch. The film plays or pauses
  only at a click whose `pointerType` is `"mouse"` and that comes more than a tap's click time after a
  finger's or a pen's last pointer or touch event (`TouchClock` in `web/apps/web/src/player-taps.ts`,
  `usePressesOnTheFilm` in `page-controls.tsx`); a double click, a `MouseEvent` in every browser, goes
  full screen only on the same terms. The overlay's own taps are read from `pointerup` (D415).
- **Evidence:** **[owner]** the phone, 2026-11-13. **[web]**
  [WebKit 282988](https://bugs.webkit.org/show_bug.cgi?id=282988), "iOS Safari 'click' events have
  the 'mouse' pointerType when triggered from touch"; MDN's
  [click event](https://developer.mozilla.org/en-US/docs/Web/API/Element/click_event), whose type is
  still a `MouseEvent` in Firefox and Safari in its older text, and caniuse's
  [click is a PointerEvent](https://caniuse.com/mdn-api_element_click_event_type_pointerevent). A
  W3C Pointer Events issue suggests the same remedy: remember the last `pointerup`'s type and read it
  in the click.

### Silk on Fire TV keeps OK on a text field for itself, and opens no keyboard where inputmode is none

- **Technology:** Silk 138 on a Fire TV stick (AFTSSS), spatial navigation mode, measured
  2026-12-25.
- **Symptom:** in a text field an arrow had reached, held with `inputmode="none"` (D846), OK did
  nothing: no keyboard came up, so nothing could be typed by remote.
- **Cause:** Silk takes OK (`KEYCODE_DPAD_CENTER`) on a focused text field as its own, to open its
  keyboard, and hands the page no key down, key up, click or pointer event for it; `inputmode="none"`
  then keeps that keyboard down. On a button the same OK reaches the page as Enter (keyCode 13) and a
  click. Silk raises no keyboard on an arrow's focus by itself: with no `inputmode` set, an arrow into
  the field left it down, and OK opened it.
- **What we do:** a television's browser holds no keyboard (`holdTheKeyboard`,
  `web/apps/web/src/field-keyboard.ts`, D847).
- **Evidence:** [repro] the stick over adb and DevTools, every event type logged on the document:
  OK on the held field logged nothing and `dumpsys input_method` said `mInputShown=false`;
  `KEYCODE_NUMPAD_ENTER` did reach the page as Enter; with the attribute taken away, OK brought Silk's
  keyboard up. VQ568.

### Enter on a focused checkbox submits its form, and does not tick it

- **Technology:** a form's implicit submission (HTML's "implicit submission"), in Chromium (so Silk)
  and Firefox (measured in Playwright's Chromium and Firefox, 2026-10-31).
- **Symptom:** on the owner's Fire TV (Silk), OK on the discovery's sign-in's "remember my realm"
  box signed in at once, as though Sign in had been pressed (2026-10-30).
- **Cause:** both browsers take Enter on a focused checkbox, as on a text field, for the form's
  implicit submission: the form is submitted (its default button's), and the box is not ticked, which
  Space alone does. A required field still empty holds the submission back, so it shows only once the
  fields are filled, as a person fills them before the box. A remote's OK is Enter. The loader's pages
  run no input layer, which otherwise presses a checkbox on OK and keeps the key from the browser.
- **What we do:** `guardFormsOk` (`web/apps/web/src/form-ok.ts`), on the loader's pages and in the
  client's input layer: OK on a form's checkbox or radio ticks it and is kept from the browser, and
  the same key's press and key up, and any submit until that key is up, are stopped, whatever else
  the browser sends (Silk's unmarked repeats among them); each OK in a form is noted for the core's
  log at its debug level.
- **Evidence:** a probe in vitest's browser mode (the realm sign-in filled in, the box focused, Enter
  pressed): unguarded, both browsers submitted the form and left the box unticked; guarded, the box
  ticked and nothing submitted (`realm-sign-in.browser.test.tsx`). VQ199 on the Fire TV.

### An element in an item drawn only near the view has no box in the frame it is added in

- **Technology:** `content-visibility: auto`, in Chromium (vitest's browser mode, every processor
  busy); measured 2026-12-08.
- **Symptom:** Films opened with focus on nothing: the page's arrival was never focused, though its
  cards were drawn. `input-walk.browser.test.tsx` failed so in the CI run of v0.8.35's commit, in
  one test or another, and in most runs here under load; never on an idle machine.
- **Cause:** the grid's items are `content-visibility: auto` (`browse.css`). In the animation
  frame after a card is added, before the browser has drawn that frame and decided which items are
  near the view, the card's link answers `getClientRects()` with no box, so it is no focus target.
  Asked again later in the same callback, after other layout reads, it has one. The arrival's watch
  looked once, in the frame after the tree changed, and nothing changed the tree again. An idle
  machine passes because some later change makes the watch look again.
- **What we do:** the watch looks in the two frames after a change, not one (`focus-memory.ts`
  `watchWhileDrawn`; `focus-memory.test.ts`).
- **Evidence:** a probe inside `isDrawn` (`focus-engine.ts`), adding no layout read of its own: "no
  box, 0" for the first card at the last look of every failing run, while the same lookup asked
  again a statement later gave the card. A probe that read the card's box before the lookup made
  the failure go away.

### React shows a page it held hidden by removing a style, adding no element

- **Technology:** React 19's Suspense, in any browser; measured 2026-12-08 in Chromium (vitest's
  browser mode, every processor busy).
- **Symptom:** as the entry above, and found while diagnosing it: at the watch's last look in some
  failing runs the page's `section` carried `style="display: none !important"`, its cards already
  in the tree.
- **Cause:** while a part of a page already shown still loads, React keeps the page's elements in
  the tree under that inline style, and shows them by removing it: no element is added. The
  arrival's watch looked again only at added elements and at `inert`.
- **What we do:** the watch looks again at a change to any element's own `style` too
  (`focus-memory.ts` `watchWhileDrawn`; `focus-memory.test.ts`). This alone did not stop the
  failures; the entry above did.
- **Evidence:** a probe in the watch's look, printing the first card's ancestors.

### A page opening in Firefox takes the focus from the test frame opened before it

- **Technology:** Firefox (Playwright 1.63's build 1543, headless), vitest 5's browser mode, which runs
  each test file in a frame of a page of its own; measured 2026-11-12.
- **Symptom:** a browser test in Firefox found the tile it had just focused not `:focus-visible`
  (`input-walk`'s gamepad walk), or an Enter on a focused button clicked nothing (`app-shell`,
  `modal-dialog`, `popover`), while `document.activeElement` still named the element. It passed
  alone, and failed in the full browser run mostly when Chromium ran beside Firefox.
- **Cause:** opening a page takes the focus from the frame of the page opened before it: the frame
  gets `focusout` and a window `blur`, its focused element stops matching `:focus` and
  `:focus-visible`, and `document.hasFocus()` stays false. Focusing the same element again is a
  no-op, so it stays that way. Vitest shares its page budget between the browsers running
  (`getPageAllowance`); when Chromium's files end, `grow()` opens more Firefox pages mid-run, robbing a
  running test. `focusmanager.testmode`, which Playwright already sets, does not prevent it. Top-level
  documents, Chromium, a page closing, a viewport change and full screen do not do it.
- **What we do:** every browser test file's frame calls `window.focus()` on its window's `blur`
  (`web/e2e/frame-focus.ts`, a setup file of `web/vitest.browser.config.ts`), which brings back its
  focus, the ring and Enter's click; `web/e2e/frame-focus.browser.test.ts` opens a page beside a kept
  frame and fails without it. The app is unchanged: a person's browser opens no page behind their back.
  Running the browsers one after the other instead (`sequence.groupOrder`) took 143 s against 113 s
  and still lost one Enter in `modal-dialog`. The focus given back still lost the keys a test typed
  before it came back (make check, 2026-11-20: "karl" typed into the sign-in's name, which held "k";
  passed alone three times), so make check now runs each browser in a vitest run of its own, one
  after the other (`scripts/web_tests.py`'s `runs_of`): a run of one browser opens no page mid-run.
  A full run took 217 s against 208 s together. A run of one browser still opens pages mid-run as
  its files end and the next start, and the loss blurs the focused element before the window: a
  settings text field, which saves on blur, saved the half-typed value and its test heard a save it
  never asked for (`settings-pages`, "saves a text field on Enter and on leaving it"; the Stepper's
  typed number likewise), at three or more pages in one Firefox process, in two of two `make check`
  runs on a 12-thread machine (6 pages). So the keeper also stops an element's `blur` and `focusout`
  at the window when no element takes the focus (`relatedTarget` null) and `document.hasFocus()` is
  already false, which is the window's loss alone: a Tab or a click within the page keeps the
  document's focus. `frame-focus.browser.test.ts` counts the blurs a kept field hears: one, the move
  to its button, not the page opening before it. The keeper acts on a blur, so a frame that begins
  without the window's focus is not kept: in the full Firefox run of 2026-12-18,
  `television-arrival-ring`'s frame had `document.hasFocus()` false before its test did anything,
  in about half the runs. Its focused row matched `:focus` but never `:focus-visible`, even with
  `focusVisible: true` asked. Neither `window.focus()` from the frame, nor Playwright's
  `page.bringToFront()`, nor focusing the frame's `<iframe>` from its page gave the focus back. A
  test there that needs the ring a script's focus asks for reads the focus call's options (that
  file's `wasLastFocusShown`) and leaves the drawing to a device.
- **Evidence:** **[measured]** a Playwright probe of two contexts, each a page with a frame: a new
  page made the older frame's focused button lose `:focus` and `:focus-visible` and its Enter's
  click, every time; a blur listener calling `window.focus()` kept all three over three opens. Vitest's
  pool log of a full run: 4 Chromium and 3 Firefox sessions at the start, 4 new Firefox sessions as
  Chromium ended. **[source]** `vitest/dist/chunks/index.*.js`, the browser pool's `getPageAllowance`
  and `grow()`. **[web]** no report of this exact case found (2026-11-12); the nearest are
  [Mozilla bug 1617788](https://bugzilla.mozilla.org/show_bug.cgi?id=1617788) (a frame's focus lost
  when switching away from Firefox) and [vitest#5036](https://github.com/vitest-dev/vitest/pull/5036)'s
  note that parallel tests move focus between frames.

### A pointer left still hovers what is drawn under it later

- **Technology:** Chromium and Firefox (Playwright's, headless), vitest 5's browser mode, where the
  test files a browser runs share its pages and so its pointer; measured 2026-12-18.
- **Symptom:** a television's rail drawn by `navigation-television.browser.test.tsx` found Series's
  ground already raised, `rgb(38, 38, 44)`, where it is at rest, in a full Firefox run on a loaded
  machine; it passed alone.
- **Cause:** a pointer that has not moved still hovers whatever is drawn under it later, a test's
  mount included: the browser updates `:hover` for it without any move. Where a test before left
  the pointer is where an item of the next test's mount may stand. Firefox matched the item's
  `:hover` already as the mount ended; Chromium did a frame after it. The page's own behaviour is
  right: an item under a pointer is hovered.
- **What we do:** a test that reads an item at rest first moves the pointer onto the page, away
  from it (`userEvent.hover(main)` in `navigation-television.browser.test.tsx`), keeping every
  assertion.
- **Evidence:** **[measured]** a probe test hovered a spot where the rail's second item would stand,
  removed the spot and mounted the shell: Firefox read the item `:hover`, its ground raised, as
  the mount ended, a frame later and 300 ms later; Chromium read it unraised as the mount ended and
  raised a frame later.

### React renders a custom event's update later, and runs its effects a task after the change shows

- **Technology:** React 19, in any browser; measured 2026-12-18 in Chromium and Firefox (vitest's
  browser mode).
- **Symptom:** in `navigation-rail.browser.test.tsx`, focus read the moment the rail's panel hid at
  Right was still on the hidden panel's row ("Series"), not on the page ("Sort", "first"); it came
  right 3–5 ms later. Under load a test read it in that gap and failed.
- **Cause:** the input layer turns a key into a command `CustomEvent` (`input-commands.ts`), and
  React gives an update made in a listener of an event it does not know the default priority, not
  a discrete event's: it renders later, and its `useEffect`s run in a task after the commit that
  hid the panel. A browser leaves focus on an element inside a subtree just made `hidden` until
  something moves it, so between the two the hidden row kept focus, and a key arriving then went
  to it.
- **What we do:** focus that must move with what is shown or hidden moves in a `useLayoutEffect`,
  in the commit itself (`navigation-behaviour.ts` `usePanelFocus`; `modal-layer.ts` likewise). The
  rail's test "has focus on the page as the panel hides at a key, never on its hidden row" reads
  focus in a `MutationObserver` of the panel's `hidden` and fails with `useEffect`. The same holds
  for where a thing opened is drawn: a pop-up opened by resting the mouse on its button (a timer's
  update) was drawn and measured a frame at the screen's corner before its `useEffect` laid it
  (flakes F6, 2026-12-21), so `popover-placing.ts` `usePlacedAtOpener` lays it in a
  `useLayoutEffect`; popover's test "is laid at its button in the task that opens it" reads
  `data-placed` in a `MutationObserver` of `open` and fails with `useEffect`.
- **Evidence:** **[measured]** a probe logging `focusin`, the `MutationObserver` callback and a task
  after it: with `useEffect`, at both the observer and the task after it the hidden row had focus,
  and the page's poster took it 3–5 ms later; with `useLayoutEffect`, the poster had it at the
  observer, in both browsers.

### Firefox now and then drops the click of an Enter on a button

- **Technology:** Firefox (Playwright's, headless, in vitest's browser mode), a key press on a focused
  `<button>`, measured 2026-11-04 on a machine with a load average of 80 to 100.
- **Symptom:** a browser test that focused a button and pressed Enter saw no dialog open and no
  handler run, for the 10 s of its poll; it passed alone and failed in about one run in three of the
  browser tier's files together (`app-shell`, `modal-dialog` and `popover`'s tests).
- **Cause:** another page opening had taken the test frame's focus ([A page opening in Firefox takes
  the focus from the test frame opened before
  it](#a-page-opening-in-firefox-takes-the-focus-from-the-test-frame-opened-before-it), found
  2026-11-12). A listener on the window logged the key's `keydown`, `keypress` (not default-prevented)
  and `keyup` on the focused button, and no `click`, which a button's Enter dispatches on its
  keypress. Chromium never lost one.
- **What we do:** the tests of what a dialog gives focus back to, and of the sign-out question,
  open, answer or choose (`popover`'s choosing, dropped in a make check 2026-11-04) by `click()` on the focused button, not by Enter: the Enter's click is the
  browser's, not the app's. Pressing Enter again did not help: four presses over 12 s were all
  dropped once one was. The app presses nothing and waits for nothing.
- **Evidence:** the event log above, from a probe in `app-shell.browser.test.tsx` run with the
  browser tier's other files at once (`modal-dialog`, `popover`, `player-widgets`, `input-walk`) and
  eight busy loops beside; 3 failures in 5 runs, none once the tests clicked.

### Firefox counts a script's focus as a key's only when focus was already shown

- **Technology:** Firefox's `:focus-visible` (Playwright's, headless, in vitest's browser mode),
  measured 2026-11-04 under make check's load.
- **Symptom:** a test pressed Tab in the player's overlay and found the newly focused button not
  `:focus-visible`, so no focus ring was drawn; it passed alone and failed about once in a make check.
- **Cause:** the overlay had hidden between presses, taking focus off its controls; the Tab that showed
  it again moved focus to a control by script. The spec's heuristic, as Firefox applies it, lets a
  script's focus show as a key's only when the element it leaves was itself showing focus; the page
  body was not. Not measured in Chromium under the same load. Possibly instead another page opening
  ([A page opening in Firefox takes the focus from the test frame opened before
  it](#a-page-opening-in-firefox-takes-the-focus-from-the-test-frame-opened-before-it)), whose symptom
  is the same; not measured again.
- **What we do:** the test holds the overlay's time (`overlayTimeHeld` in
  `player-widgets.browser.test.tsx`: its hide timer's interval faked and `performance.now` the
  test's), so the overlay cannot hide during its presses, however slowly the keys come. A first fix
  that started the walk again where the overlay hid still lost three walks in a row under load
  (2026-11-05). The app is unchanged: a person's Tab on a hidden overlay shows it, and the next Tab
  is a key's.
- **Evidence:** "test(web): the browser tests find the gallery's bar, and outlast Firefox's slow runs"; the failure message (focus on Back 10 s, `:focus-visible false`).

### Firefox leaves a focused element that shows in part unscrolled

- **Technology:** Firefox (Playwright's, 2026-12-15): `focus()` and a Tab's focus in a box that
  scrolls.
- **Symptom:** in a window 360 px high the closed rail's last item, who is signed in, took focus with
  its foot 14 px under the window's edge and the rail's `scrollTop` still 0; Chromium scrolled the
  rail the 14 px.
- **Cause:** focus scrolls an element into view only when none of it shows, in Firefox; Chromium
  scrolls one that shows in part too. `scrollIntoView({ block: "nearest" })` moves it in both.
- **What we do:** the rail brings the item that took focus whole into view itself
  (`navigation-behaviour.ts`'s `keepingFocusedItemWhole`); the page's own moves of focus already do, through
  `scrollIntoViewGently`. A new box that scrolls its controls needs one or the other.
- **Evidence:** "feat(web): the closed rail ends with who is signed in, a circle leading to Switch user or sign out, where Switch household now is"; the measurement above, a probe in the rail's browser test; [www-style, Emilio Cobos Álvarez on Firefox not scrolling a partly visible element at focus](https://lists.w3.org/Archives/Public/public-css-archive/2020Feb/0408.html); [Mozilla bug 1848403](https://bugzilla.mozilla.org/show_bug.cgi?id=1848403).

### A box that scrolls is a Tab stop of its own, in Chromium and Firefox

- **Technology:** Chromium from 130 ("keyboard-focusable scrollers") and Firefox, which long did the
  same: an element whose content overflows and scrolls takes keyboard focus with no `tabindex`.
- **Symptom:** in the Cast and Watch Together dialogs, taller than the window, a Tab stopped on the
  dialog's body, focus drawn round nothing, between its choices.
- **Cause:** the browsers make a scroll container with no focusable child in view focusable, so a
  keyboard user can scroll it; a `<dialog>` taller than the window is one.
- **What we do:** `ModalDialog` gives its `<dialog>` `tabIndex={-1}`, which leaves it out of the Tab
  order (`modal-dialog.tsx`). Any other
  scrolling box that holds no control in view needs the same thought.
- **Evidence:** "feat(web): the player's notes for testers are in ⁝'s For testers; a dialog's body is no Tab stop"; [Chrome for Developers, "Keyboard focusable scrollers"](https://developer.chrome.com/blog/keyboard-focusable-scrollers).

### A Response made from a stream that fails reads as "Failed to fetch" or an AbortError, never the stream's own error

- **Technology:** `new Response(stream)` and its `json()`, `text()`, `arrayBuffer()`, `blob()`
  (measured in Playwright's Chromium and Firefox, 2026-10-30).
- **Symptom:** a Play page whose playback's answer came over WebRTC with its head and never its body
  said "The server could not be reached. Check the connection and try again." after 40 s, while the
  core was there; its report said only `TypeError: Failed to fetch`, though the SDK had failed the
  body with a `SilentRequestError` (the owner's Mac Chrome, back on the Play page from the Watch
  Together page, staging, 2026-10-30).
- **Cause:** the Fetch standard's body reading rejects with a `TypeError` of its own when the
  stream errors, not with the stream's error: Chromium says "TypeError: Failed to fetch", though
  nothing was fetched; Firefox says "AbortError: The operation was aborted." Only a reader taken from
  `response.body` sees the stream's own error.
- **What we do:** the SDK's response over a channel (`ChannelResponse` in
  `web/packages/sdk/src/rtc-request.ts`) reads its body with the browser's methods and, when they
  fail, throws the body's own failure, so a request the core answered nothing for is asked again
  (`web/apps/web/src/reopen.ts`'s `askWhileUnanswered`) and is not taken for the network.
  `web/packages/sdk/src/rtc-request-silence.browser.test.ts`, in both browsers.
- **Evidence:** the staging core's log, 2026-10-30 17:12:22 UTC (`attempt 1: 40026 ms (TypeError:
  Failed to fetch)`); a probe in Chromium and Firefox of `new Response(erroringStream).json()`.
  **[web]** "Errors that originate in ReadableStreamDefaultReader.read() do not propagate to Promise
  rejections for Response stream reader … Instead, TypeError: Failed to fetch is propagated"
  ([whatwg/fetch issue 676](https://github.com/whatwg/fetch/issues/676)); Chromium's
  [41233886](https://issues.chromium.org/issues/41233886) on the misleading message.


### A dynamic import that failed fails again without a request

- **Technology:** ES module loading, `import()` (measured in Chromium 153; Firefox does fetch again).
- **Symptom:** a screen whose code is loaded as it is first shown failed to load once, and asking
  again at once or a second later failed the same way, `Failed to fetch dynamically imported
  module: …`, with no request for the file.
- **Cause:** the document's module map keeps a module whose fetch failed as failed, and answers
  every later import of the same address from it; only a new document fetches it again.
- **What we do:** a screen's code is asked for once more after a second, for a browser that does
  fetch it again, and then the page says it could not load, with Reload, which makes a new document
  (`web/apps/web/src/screen-load.tsx`). A different address would fetch the file again, but the
  chunks it imports in turn, which failed with it, would not. A page's part or a loader's role,
  whose failure leaves the page black, is asked for again under an address of its own (the failed
  module's, read from the failure, with `?asked=N`), since a failed module's own fetch is what
  failed and its imports were never asked for; the page reloaded for it asks on so until it comes
  (`web/apps/web/src/part-load.ts` moduleAddressOf; `part-load.browser.test.ts`, the 11-26 batch's
  item 1).
- **Evidence:** **[measured]** 2026-10-29, Chromium 153 under Playwright against a local server: a
  module that 404'd, then was made, imported again from the same page failed again, and the server
  saw no second request for it. **[measured]** 2026-11-15, Chromium and Firefox under Playwright,
  the build's loader at a client's origin against a local server that refused its role's module a
  few times: Chromium's second ask sent no request and the page reloaded for it, refused once more,
  stayed black; Firefox asked again each time (`error loading dynamically imported module: …`),
  and went black only once its asks were spent; with the module asked for under `?asked=N`, both
  fetched it again and the role ran.

### A cast receiver is started by a message, so the browser gives it neither sound nor full screen

- **Technology:** autoplay policy (Chrome, Silk, Firefox, Safari) and the Fullscreen API, both gated
  on user activation.
- **Symptom:** a cast from Firefox on a Mac to Chrome on Linux, and to a Fire TV's Silk, played the
  film muted, with no way to turn the sound on by remote, and out of full screen, though a film
  chosen on the Fire TV itself goes full screen (the owner, staging, 2026-10-27; the core's log
  `logEvent=playedMuted` at 06:54:59 and 07:02:50 UTC, after the casts to devices 37 and 33).
- **Cause:** two rules, which a cast's start meets neither of. **Sound** needs *sticky* activation:
  the page pressed at least once since it loaded (a click, a tap or a key, but Escape, a modifier
  or a shortcut the browser keeps); a page never pressed is refused `play()` with sound
  (`NotAllowedError`) and may play muted. **Full screen** needs *transient* activation: a press
  within the last few seconds (Chromium's lifespan is 5 s), used up by the request. A cast starts
  playback from a message on the receiver's live socket, minutes or never after a press; a film
  chosen on the Fire TV itself is opened by the OK that chose it, so its player's full-screen request
  is within that press's seconds. A reload starts a new page with no activation at all. What the
  logs show: both receivers' pages had loaded shortly before their casts (device 37's sign-in began
  at 06:54:41, 15 s before its cast; device 33's live connection opened at 07:02:04, 23 s before
  its), and the play-state notes' `isUserActive=false` was the transient flag, which says nothing of
  sticky activation. Our code does not reload or navigate away on a cast (a received cast is a
  `history.pushState` to the Play page, which keeps the page's activation), so a page the owner had
  pressed should have kept it; what is not known is whether the Fire TV's page had been pressed at
  all since it loaded. Two Silk habits could leave it unpressed: in pointer mode the D-pad moves
  Silk's pointer, which is no press until OK clicks, and arrow keys never reach the page
  ([above](#silk-on-fire-tv-keeps-the-d-pad-for-its-pointer-unless-its-spatial-navigation-mode-is-on));
  and Silk reloads a page when its navigation mode is changed (cast-to-device.md §4). Unverified
  which; the `playedMuted` note now says.
- **What we do:** D468 (revising D358): a cast arriving on a page pressed since it loaded
  (`navigator.userActivation.hasBeenActive`, else a press the page followed: `hasPageBeenPressed`,
  `start-refused.ts`) plays at once, the page's sticky activation letting it play with sound; on a
  page never pressed, the film is held under one focused button, "Press OK to start", whose own
  handler asks for the page full screen (`document.documentElement`, the player's stage not yet
  made) and opens the film, whose `play()` then has the press's sticky activation (`cast-start.tsx`,
  `live.tsx`). A press is the only reliable way; there is no permission to ask for ahead. Should the sound still be refused, the receiver plays muted and "Press OK to turn
  the sound on" shows over the film, answered by any key but Escape, a modifier, a shortcut or Back,
  or by a click or a tap (`SoundAtAnyPress`, `cast-receiver.tsx`). The log says each step:
  `playedMuted` with `page=hasBeenActive=… isActive=… loadedMsAgo=… navigation=…`
  (`pageActivation`, `together-sound.ts`), `playedWithSound`, `fullScreen answer=entered|refused
  by=key|click|tap`, and `unmutedTap by=…`. VQ76.
- **Evidence:** [owner] staging 2026-10-27, core log as above. **[web]** the [HTML standard, user
  activation](https://html.spec.whatwg.org/multipage/interaction.html#activation-triggering-input-event):
  an activation-triggering input event is a trusted `keydown` ("provided the key is neither the Esc
  key nor a shortcut key reserved by the user agent"), `mousedown`, `pointerdown` (mouse),
  `pointerup` (not mouse) or `touchend`; sticky activation stays for the page's life, transient
  activation lasts "at most a few seconds". [Chrome's autoplay
  policy](https://developer.chrome.com/blog/autoplay): sound is allowed when "the user has interacted
  with the domain (click, tap, etc.)", or by the Media Engagement Index on desktop, or for an
  installed PWA. [MDN, autoplay guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay):
  "playback of any media that includes audio is generally blocked if the playback is
  programmatically initiated in a tab which has not yet had any user interaction", failing with
  `NotAllowedError` (Firefox's rule). [MDN,
  `requestFullscreen`](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestFullscreen):
  "Transient user activation is required." Silk is Chromium and keeps Chromium's rule; its own
  Settings > Advanced > Site settings > Media > Autoplay can block more (read 2026-10-27). iPhone
  Safari wants more still (above, Safari).

### In full screen, a Fire TV's Back and a desktop's Escape leave full screen and never reach the page

- **Technology:** the Fullscreen API in Silk on Fire TV, and in desktop Chrome and Firefox.
- **Symptom:** a cast's receiver on a Fire TV, full screen after D358's Play, took two presses of
  Back to take control back: the first only left full screen, and only the second reached the page
  (the owner, staging, 2026-10-27).
- **Cause:** the browser keeps the press that leaves full screen for itself. In full screen Silk
  answers Back by leaving full screen, with no history step and no key for the page; a desktop
  browser answers Escape the same way (Chrome hands a page Escape only under the Keyboard Lock API,
  the person then holding Escape to leave). The page hears only `fullscreenchange`, with
  `document.fullscreenElement` null.
- **What we do:** full screen left, asked or not, never ends a receiver's cast (the owner,
  2026-11-07, the 11-20 batch's answer 4, amending D338 §6: with nothing playing, Escape was the only
  way out of full screen, and it ended the cast). The receiver's ready page has its own ⤢ to leave
  full screen and go back into it (`cast-ready.tsx`), as the player's overlay has while a film plays;
  the page's own leaving goes through `leaveFullScreenAsked` (`film-fullscreen.ts`). VQ77.
- **Evidence:** [owner] staging 2026-10-27. **[web]** [firetv-key-bridge](https://github.com/xkazm04/firetv-key-bridge)
  (Silk on Fire OS 8 passes the page Play/Pause alone, never Back);
  [itch.io#1721](https://github.com/itchio/itch.io/issues/1721) (Escape in full screen is the
  browser's, a page gets it only with keyboard lock, at the top level); [MDN,
  fullscreenchange](https://developer.mozilla.org/docs/Web/API/Document/fullscreenchange_event)
  (read 2026-10-27).


### Silk leaves full screen a moment after its element is taken away and another put there in the same press

- **Technology:** the Fullscreen API in Silk on Fire TV (Chromium 138).
- **Symptom:** OK on a Fire TV's "Up next" offer went to the title's page instead of playing the
  next episode (the owner, production, v0.8.17, 2026-11-28); Skip intro's OK, which changes no
  page, worked.
- **Cause:** the playing film's own stage was the full-screen element. The press drew the Play page
  again for the next file: the stage went, a new one was asked full screen within the same press,
  which Silk granted, and about 80 ms later Silk left full screen, no one asking. The page heard
  three `fullscreenchange` events, the first two with the new stage as `fullscreenElement`, the
  third with none, and took the third for the remote's Back
  ([In full screen, a Fire TV's Back…](#in-full-screen-a-fire-tvs-back-and-a-desktops-escape-leave-full-screen-and-never-reach-the-page)),
  which left the film. An autoplay, with no press behind it, is refused full screen and showed
  nothing of this. Whether the late leaving is the removed element's own exit arriving after the
  new grant was not determined.
- **What we do:** the full-screen element is never one the next page takes away: a player put full
  screen as it opens asks the whole page (`fillTheScreen`'s `isOpening`, `film-fullscreen.ts`), as
  the full-screen button's press always did. The stage was asked only because its page marks it an
  effect later than the player asks. VQ431.
- **Evidence:** [device] the test Fire TV, staging, 2026-11-28: the events above recorded in the
  page over Silk's inspector, three tries of three before the change, none after. Not looked up
  online.


### A computer's browser hides a page whose window is covered, and plays its film on

- **Technology:** `document.visibilityState` in desktop Chrome on macOS (and other desktop browsers
  for a page in another tab or Space).
- **Symptom:** a cast's receiver, Chrome on the same Mac as its remote's Firefox, went on playing
  seven seconds after the remote paused it (the owner, staging, 2026-10-28; the core's log: the
  receiver's play report `isPageHidden=true`, and `ownMarkExpired move=pause` just after each
  command).
- **Cause:** Chrome on macOS drives `visibilityState` by the window's occlusion: a window covered
  by another is `hidden`, though its video and sound play on. A Watch Together follower held every
  change of its group while its page was hidden, a rule made for an iPhone, whose hidden page has
  its film paused (`pauseWhenHidden`).
- **What we do:** a following player waits on a hidden page only on a handheld
  (`pageThatPausesWhenHidden`, `web/apps/web/src/handheld.ts`); a computer's follows its group
  hidden or not. Each player tells the log how long after a change it followed it
  (`logEvent=groupFollowed`, `heldBy`). VQ92.
- **Evidence:** [owner] staging 2026-10-28. **[web]** [Mozilla 1779559](https://bugzilla.mozilla.org/show_bug.cgi?id=1779559)
  (Chrome's `visibilityState` reflects window occlusion on macOS); [Disable Chrome Window
  Occlusion](https://dev.to/giancarlorocha/disable-chrome-window-occlusion-56l3) (read 2026-10-28).


### Secure-context APIs are simply absent on plain HTTP off localhost

- **Technology:** `[SecureContext]` APIs: `crypto.randomUUID`, `navigator.mediaDevices`, and others.
- **Symptom:** at `http://devnas.example:5173` every click threw before it sent anything, and sign-in "did
  nothing". `navigator.mediaDevices` is `undefined`, a TypeError rather than a permission error. Its sibling
  `crypto.getRandomValues` is *not* restricted.
- **What we do:** keys come from `getRandomValues` (`web/packages/sdk/src/idempotent.ts:13-22`), and a source scan
  bans `randomUUID`. The microphone check throws `NotSupportedError` with a clear message
  (`web/packages/sdk/src/together-voice-browser.ts:31-38`). Playwright reproduces this with
  `--host-resolver-rules`. The guest's voice needs a public HTTPS name (D243).
- **Evidence:** an agent's working note; fix an earlier commit (2026-10-05); D197. [doc]
  **[web]** [MDN, features restricted to secure
  contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts/features_restricted_to_secure_contexts)
  lists the Web Crypto API and `getUserMedia`, and [MDN
  `getRandomValues`](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/getRandomValues) says it is "the
  only member of the Crypto interface which can be used from an insecure context" (read 2026-10-08). For
  testing only, Chrome can treat a named HTTP origin as secure with
  `chrome://flags/#unsafely-treat-insecure-origin-as-secure` ([Chromium, deprecating powerful features on
  insecure
  origins](https://www.chromium.org/Home/chromium-security/deprecating-powerful-features-on-insecure-origins/));
  it does not help real users.


### A modal dialog removed from the page while open gives focus back to nothing

- **Technology:** `HTMLDialogElement.showModal()`, in Chromium and Firefox alike.
- **Symptom:** after the folder browser's dialog closed on Escape, focus was on the page's `<body>`, not
  on the button that opened it, so a keyboard or a remote started again from the page's beginning.
- **Cause:** the browser gives focus back to what had it before `showModal()` only in the dialog's
  close steps, which `close()` runs on a dialog still in the document. A React page closes a dialog by
  unmounting it: the element leaves the document first, and its removing steps take it out of the top
  layer without giving focus back; the `close()` that follows, on a detached element, does nothing.
- **What we do:** `ModalDialog` notes what had focus as it opens and gives it back as it unmounts,
  while that is still on the page and focus is lost (on `<body>` or in the dialog going)
  (`web/apps/web/src/modal-dialog.tsx`, `giveFocusBack`; D361 §3).
- **Evidence:** **[measured]** `web/apps/web/src/folder-picker.browser.test.tsx` failed in Chromium and
  Firefox without `giveFocusBack`, `document.activeElement` being `<body>` (2026-10-27). **[doc]** the HTML
  standard's dialog removing steps remove the element from the top layer and run no focusing steps; only
  its close steps restore the previously focused element.


### A modal dialog inside an element hidden with display none stays modal, drawn nowhere

- **Technology:** `HTMLDialogElement.showModal()`, seen in Chrome on Android (a Pixel 3a, 2026-12-22).
- **Symptom:** a Watch Together guest in full screen pressed the way back, answered "Keep watching" to
  the question to leave, and the screen answered no touch at all, the film playing on (the owner,
  2026-12-22: "the screen no longer responds to touches and I'm completely stuck").
- **Cause:** the player's overlay hid on its time while the question in it was open, and a hidden
  overlay is `display: none`. A modal dialog whose ancestor is `display: none` stays open and stays
  modal, so everything outside it is inert, yet it draws no box (its rectangle 0, 0, 0, 0): nothing on
  the screen could be touched, the dialog included.
- **What we do:** the guest's question to leave holds the overlay shown as an open menu does
  (`useLeaveQuestion`'s `onOpenChange`, `web/apps/web/src/together-leave.tsx`, given the overlay's
  `onMenuOpenChange` in `player-overlay.tsx`), so a dialog's ancestor is never hidden while it is open.
- **Evidence:** **[measured]** on the Pixel 3a in Android Chrome, the open dialog's
  `getBoundingClientRect()` was 0, 0, 0, 0 inside the hidden overlay, and touches anywhere did nothing
  (2026-12-22). `web/apps/web/src/player-overlay-leave.test.tsx` fails without the hold, the overlay
  hiding while the question is open.


### Escape in a search field with text clears it, and does not close the dialog around it

- **Technology:** `<input type="search">` inside a modal `<dialog>`, in Chromium and Firefox alike.
- **Symptom:** in a list's Sort and filter (D417), a name typed and then Escape left the pop-up open
  and the field empty: the list's filter by name was undone, and a second Escape was needed to close.
- **Cause:** a search field's own default action for Escape, with a value, is to clear it; the key is
  then taken, and the dialog hears no cancel. Only an empty search field lets Escape through.
- **What we do:** the Sort and filter's field is `type="text"` (with `enterkeyhint="search"`), so
  Escape, a remote's Back where it is a key, closes the pop-up and keeps what was typed
  (`web/apps/web/src/listing-tools.tsx`).
- **Evidence:** **[measured]** `web/apps/web/src/input-pages.browser.test.tsx`'s walk of the Libraries
  page typed "heat" and pressed Escape: in Chromium and Firefox the pop-up stayed open with the field's
  value `""` (2026-11-04). **[doc]** the HTML standard leaves a search field's look and its clearing to
  the browser; both clear on Escape.


### A modal dialog given position relative is laid out at the page's top, not the screen's

- **Technology:** `HTMLDialogElement.showModal()` and the top layer, in Chromium and Firefox alike (so
  in Silk, a Chromium).
- **Symptom:** on a Fire TV, opening a series' season picker scrolled the page up before the list
  showed, and Back left the picker off the screen (the owner, 2026-10-28); on the Libraries page,
  already at its top, nothing moved. In the browser tests a list opened with the page scrolled
  2473 px down set `scrollY` to 0, and its closing focus scrolled to 2835, the button centred.
- **Cause:** the browser keeps a modal dialog in the screen only by its own stylesheet's
  `position: fixed`. An author's `position: relative` on it (for its Close's absolute place) wins,
  and a top-layer element that is neither fixed nor absolute is laid out as absolute against the
  initial containing block: the page's top, wherever the page stands. Its opening then focuses its
  first control there, and the browser scrolls the page to it. The focus given back on closing,
  without `preventScroll`, scrolled the page again, centring the button.
- **What we do:** the drop-down keeps the browser's `position: fixed`, which is also the containing
  block its Close is placed against (`web/apps/web/src/drop-down.css`); focus moves inside a dialog,
  and the focus `ModalDialog` gives back, never scroll the page beyond bringing a control into view
  as far as it must (`scroll-into-view.ts`'s `scrollIntoViewGently`, `modal-dialog.tsx`'s
  `giveFocusBack`).
- **Evidence:** **[measured]** `web/apps/web/src/input-pages.browser.test.tsx` (a season picker
  opened mid-page) and `modal-dialog.browser.test.tsx` failed in Chromium and Firefox without each
  change (2026-10-28). **[doc]** CSS Positioned Layout 4, the top layer: an element in it whose
  `position` is not `absolute` or `fixed` behaves as `absolute`, its containing block the initial
  containing block unless fixed. **[web]** no search: the session's search budget was spent
  (2026-10-28).


### A phone's keyboard turns the page's orientation to landscape

- **Technology:** the CSS `orientation` media feature (and `matchMedia`), with
  `interactive-widget=resizes-content` in the viewport (D566), in Chrome on Android; Firefox on
  Android resizes the page for its keyboard by default, so it does the same.
- **Symptom:** on the test Pixel 3a, held upright, the player's ⁝ → Report a problem showed its
  dialog for some 160 ms, then the dialog and the Settings button went: the controls had moved from
  under the film to over it and back, drawn anew each time.
- **Cause:** `orientation` compares the viewport's width and height, not the screen's. Focusing the
  dialog's field brought up the keyboard, which with `resizes-content` shrank the window from 392×675
  to 392×383: wider than tall, so `(orientation: portrait)` stopped matching while the phone stayed
  upright. The layout keyed on it unmounted what the dialog was opened from.
- **What we do:** whether the device is held upright is read from the screen
  (`screen.orientation.type`, the Screen Orientation API), on a finger's pointer; the window's query
  only where the browser has no `screen.orientation` (Safari before 16.4)
  (`web/apps/web/src/device-description.ts`, `isScreenUpright`). The same shrink met the window's height: TV Bro
  on the owner's TCL, its window some 540 px tall, went under the 500 px of a phone on its side as a
  clicked field's keyboard came up; You's frame laid its pages out again, the field lost focus and
  its keyboard closed at once, and Advanced settings asked its warning again (the owner,
  2026-12-25). While a text field has focus the height reading from before it holds
  (`web/apps/web/src/device-description.ts`, `isShortWindow`; `keyboard-window.browser.test.tsx`).
- **Evidence:** **[measured]** the Pixel 3a's Chrome 159 through its DevTools (2026-12-11): the
  textarea focused, `resize` to 392×383, then React removed the dialog and the Settings button was a
  new element; no `cancel`, no Back; `upright.test.tsx` fails on the window's query alone. **[web]**
  [csswg-drafts #3587](https://github.com/w3c/csswg-drafts/issues/3587), "Orientation does not
  respect soft keyboard on mobile devices"; Chrome's
  [viewport resize behaviour](https://developer.chrome.com/blog/viewport-resize-behavior) (Chrome 108
  stopped resizing the layout viewport unless the page asks with `resizes-content`).

### Chrome on Android leaves a phone upright when a page goes full screen

- **Technology:** the Fullscreen API's `requestFullscreen()` on an element, in Chrome on Android; the
  Screen Orientation API's `screen.orientation.lock()`.
- **Symptom:** a film put full screen on a phone held upright stayed upright in Chrome, small across
  the screen's middle; turned by hand, Chrome offered a small button in a corner before it turned.
  Firefox on the same phone turned to landscape by itself (the owner, 2026-12-22).
- **Cause:** Chrome turns the screen by itself only for its own video controls' full screen; a page's
  full screen of an element keeps the orientation it had. Chrome lets a page lock the orientation only
  while it is full screen, and Firefox only once the full-screen request has resolved.
- **What we do:** once the browser grants full screen, the player asks `screen.orientation.lock("landscape")`
  unless its film is taller than wide, and calls `unlock()` as full screen ends; a browser that will not
  turn its screen refuses, which is ignored (`turnToTheFilm`, `web/apps/web/src/film-fullscreen.ts`;
  D801).
- **Evidence:** **[reported]** the owner's phone, Chrome against Firefox (2026-12-22). **[doc]** the
  Screen Orientation API's example asks full screen, then the lock
  ([W3C](https://www.w3.org/TR/2022/WD-screen-orientation-20221007/)); Gecko refuses a lock asked
  before full screen has resolved, Blink does not
  ([Bugzilla 1744288](https://bugzilla.mozilla.org/show_bug.cgi?id=1744288)); Chrome once turned the
  screen only for its own video controls ([Bugzilla 1257029](https://bugzilla.mozilla.org/show_bug.cgi?id=1257029)).
  Not yet measured on a device: VQ541.

### Silk lays the page out each time a key focuses a button

- **Symptom:** on a Fire TV Stick (AFTSSS, Silk 138, spatial navigation mode on), in Films with
  332 posters, Right from the first row's last poster to the alphabet rail took 5–6 s the first
  time after the page loaded, and every move onto or along the rail 300–600 ms after; a move between
  posters took 45–100 ms. While the list was still being drawn each move onto the rail paid the 5 s
  again, and the remote's presses queued behind it: Right seemed to do nothing, then the Lefts
  after it were spent undoing Rights (the owner, the 11-24 batch's item 12).
- **Cause:** after the page's own handler (about 20 ms of script, the key prevented), Silk runs
  native work with no script on the stack: a trace showed about 12,500 forced style and layout
  updates in the key's task, and the first time 308 full layouts, one for each poster
  `content-visibility: auto` was skipping (4.4 s). It follows focus landing on a `<button>` by a
  key, not on a link: the banner's Home to Films to Series links took 44–51 ms a move, Series to
  its Libraries `<button>` 322 ms, and the same place as a `<div role="button" tabindex>` 47 ms.
  `focus()` from script alone was quick. No report of it was found online. The part of Chromium
  that does it is, as far as its code today shows (Silk 138's own build is not ours to read),
  `FocusController::NextFocusableElementForIme` (`focus_controller.cc`), which
  answers, for the keyboard's Next and Previous, whether a form field follows or precedes the one
  focused: from a form control, and from nothing else, it walks up to 50 focusable elements each
  way, updating style and layout at each; its own comment says a far neighbour is "signalling CPU
  load". A text field put right after Films' tools ended the forward walk at once, and the move
  onto the gear fell from 325 ms to 194 ms (2026-12-13).
- **What we do:** every button a key moves onto over a long list is a button by role, not a
  `<button>`, drawn by the one `ButtonByRole` (`web/apps/web/src/button-by-role.tsx`): the
  alphabet rail's letters, every pop-up's opener (the banner's Libraries and menu, Sort and filter,
  the player's menus) and its choices, the chips' Unwatched and Clear, and the blank posters of a
  list still being drawn. With the rail's so, the first move onto it took 107 ms and the next
  44–47 ms. Every icon button is one too (`icon-button.tsx`, since 2026-12-13): the gear of a page
  of posters was a `<button>`, and each move onto it over Films' 335 posters took 330 ms, the first
  600–800 ms (the owner: "Navigating to the gear icon in a library is EXTREMELY slow").
- **Evidence:** **[measured]** 2026-11-12, staging's Films on the testing Fire TV over Silk's
  DevTools: key-to-next-task times from a `keydown` logger, a Tracing capture of the 5.9 s key
  (`Document::UpdateStyleAndLayout` ×12,817, `ScrollAnchor::Adjust` in each skipped poster's
  layout), and the rail rebuilt in place as `div`s. **[web]** no report found (2026-11-12).



### Silk searches the whole page for an arrow key the page leaves it

- **Symptom:** on a Fire TV Stick (Silk, spatial navigation mode on), in Films with 332 posters,
  an arrow key at a dead end (Up on the top bar, Left at a grid's left edge) held the page 0.4 to
  0.6 s. After a change of poster size it held it 12.7 s, the remote's presses queueing behind it
  and then moving focus wherever they led (the owner's stick, 2026-12-13: "froze for almost 10
  seconds"). A move the page handled took 40 to 100 ms.
- **Cause:** the input layer prevented a key's default only when it found a move. An arrow it
  found none for went to Silk's own spatial navigation, which looks for a target over the whole
  document and lays out every poster `content-visibility: auto` was skipping; after a change of
  poster size none of them had a kept layout. Measured by a capture-phase key listener and a
  timer of 0 ms after it; Silk's own build is not ours to read, and no report of it was found
  online.
- **What we do:** on a television the input layer prevents the default of every arrow key, a move
  found or not (`isTelevisionsDeadEnd`, `web/apps/web/src/input-commands.ts`): 39 to 42 ms after.
  Off a television an unanswered arrow stays the browser's, which scrolls by it.
- **Still Silk's:** a held Up is Silk's own gesture and reaches no page.

### Silk on Fire TV: Left and Right in an open drop-down did not close it (unexplained)

- **Technology:** Silk 138 on a Fire TV Stick (AFTSSS), spatial navigation mode, a page's modal
  `<dialog>`.
- **Symptom:** with a chooser's list or the menu open and focus on one of its places, the remote's
  Left and Right did nothing; Up and Down moved within it, OK chose and Back closed it (the owner,
  2026-10-28, checking VQ97). In Chromium and Firefox the same keydowns, from a place, close it
  (`input-pages.browser.test.tsx`).
- **Cause:** unverified, and not reproduced off the device. The list's Left and Right are commands
  the app's input layer makes of a `keydown` heard at the document; either Silk kept those keys from
  the page while a modal dialog was open (Up and Down then moved by Silk's own navigation), or the
  page heard them with focus outside the list. That build also laid the list out at the page's top
  ([above](#a-modal-dialog-given-position-relative-is-laid-out-at-the-pages-top-not-the-screens)),
  since fixed, which may have played a part.
- **What we do:** the list hears Left and Right wherever focus is inside it, its Close too
  (`web/apps/web/src/drop-down.tsx`), and tells the core's log, as a client problem, of every Left or
  Right that leaves it open: the key, its keyCode and code, whether something had taken it before the
  app heard it and after, and where focus was (`useStuckArrowTold`). VQ97 (4) on the device says
  whether it closes now, and if not, the log says which layer kept the key.
- **Evidence:** **[owner]** 2026-10-28, staging. **[web]** no search: the session's search budget was
  spent (2026-10-28); search Chromium's spatial navigation with `<dialog>` when the log comes back.


### A browser plays only the original file's first audio track

- **What we do:** choosing any other track forces a prepare (reason `audio_track`, D230).
- **Evidence:** D230. This is a limitation (AudioTrackList is unusable in most browsers).
  **[web]** [MDN browser-compat-data for
  `HTMLMediaElement.audioTracks`](https://bcd.developer.mozilla.org/bcd/api/v0/current/api.HTMLMediaElement.json):
  Safari 7+ only; Chrome and Edge behind `#enable-experimental-web-platform-features`, Firefox behind
  `media.track.enabled` (read 2026-10-08). [Mozilla bug
  1999618](https://bugzilla.mozilla.org/show_bug.cgi?id=1999618), audioTracks not listing all tracks in
  Firefox, UNCONFIRMED.


### Browsers other than Chrome play no Matroska, and none plays TrueHD, DTS or most AC-3

- **What we do:** remux to fMP4 and transcode the sound (D3, D178).
- **Evidence:** working-notes.md; `research/cold-start.md` §4.4. This is a limitation.
  **[web]** [Mozilla bug 1422891](https://bugzilla.mozilla.org/show_bug.cgi?id=1422891), [meta] Support
  Matroska in Firefox: [Mozilla bug 1991752](https://bugzilla.mozilla.org/show_bug.cgi?id=1991752), "Enabled
  matroska by default", FIXED in 145 (H.264, AAC, Opus, Vorbis, VP8/9, AV1, HEVC; FLAC, MP3 and PCM still
  ASSIGNED), but [Mozilla bug 1988447](https://bugzilla.mozilla.org/show_bug.cgi?id=1988447), "Support
  Matroska in MSE", is NEW (read 2026-10-08). **Contradicts:** Firefox 145+ plays Matroska files directly, so
  "other than Chrome" is out of date for file playback; through MSE/hls.js, which is our path, it still does
  not, so the remux stays.


### A browser `WebSocket` cannot send an Authorization header

- **What we do:** the Watch Together socket authenticates in-band or by cookie (D154 bans credentials in URLs).
- **Evidence:** `research/audit-2026-09-27.md`. This is a limitation.
  **[web]** [whatwg/websockets#16](https://github.com/whatwg/websockets/issues/16), "Support for custom
  headers for handshake", open since 2017 (checked 2026-10-08); [Stack Overflow
  4361173](https://stackoverflow.com/questions/4361173/http-headers-in-websockets-client-api) collects the
  usual workarounds (cookie, token in the subprotocol, first message).


### Browsers cap a cookie's Max-Age at 400 days

- **What we do:** `internal/core/api/media_cookie.go:22-31`.
- **Evidence:** plan-deviations P20. [doc] Low priority.
  **[web]** [httpwg/http-extensions#1600](https://github.com/httpwg/http-extensions/issues/1600), "RFC6265bis:
  Standardize maximum Max-Age cookie attribute value/handling", closed; the cap is in RFC 6265bis, and [#2789](https://github.com/httpwg/http-extensions/issues/2789), asking why the limit binds the user agent, was closed in 2024 by PR #2792.

---

### An autoplaying video reads as paused until it can play, so a video that never can looks paused forever

- **Technology:** HTML media elements (all browsers), the `autoplay` attribute.
- **Symptom:** a video with `autoplay` that never gets its first frame reports `paused === true` and
  `readyState` 1 indefinitely, while the page shows it loading; nothing says it was ever asked to play.
- **Cause:** the spec's autoplaying flag starts playback only once the element reaches
  HAVE_ENOUGH_DATA; until then `paused` stays true [doc].
- **What we do:** D266 counts a video as waiting to play when it is not paused **or** is paused short
  of HAVE_FUTURE_DATA (`isWaitingToPlay`, `web/packages/player/src/abr-choice.ts`); stall reports carry
  `readyState` and `isPaused` (`internal/core/api/report.go`).
- **Evidence:** [owner] 2026-10-08: the owner's film resumed part-way in Firefox on macOS sat paused
  at readyState 1, and the first form of D266, which ignored paused videos, never fired.
  **[web]** [HTML spec, media elements](https://html.spec.whatwg.org/multipage/media.html): only on reaching
  HAVE_ENOUGH_DATA, and if "eligible for autoplay", "the user agent may ... Set the paused attribute to
  false"; whereas `play()`'s internal play steps "Change the value of paused to false" at once, whatever the
  readyState (read 2026-10-08). **Better workaround:** starting the video with `play()` instead of the
  `autoplay` attribute makes `paused` false immediately, so a video that never gets a frame reads as waiting
  rather than paused (a check like `isWaitingToPlay` still covers autoplay-blocked cases).

### A browser plays a video as soon as it can show a moment of it, whatever its link

- **Technology:** HTML media elements under MSE (hls.js), all browsers; seen on a Fire TV's Silk.
- **Symptom:** a cast to a Fire TV (Silk), Watch Together off, resumed a series at 1798.9 s
  with its first chunk loaded to 1800.47 s; the browser said `canplay` and played, ran dry 1.1 s in
  while the next chunk (10.4 s of film, about 10 MB) took 2.3 s, and stalled 0.3 s at readyState 2.
- **Cause:** the element's readiness (`HAVE_FUTURE_DATA`, `HAVE_ENOUGH_DATA`) says only that it can
  play a moment on; under MSE the browser loads nothing itself and cannot judge whether the page's
  next append will come in time, so `canplay`, `canplaythrough` and the autoplay attribute fire with
  a second or less ahead [doc]. Unverified on Silk: each pause, play and seek seemed to cost it a
  refill of its own (the owner, 2026-10-28), so a wait made by pausing a playing video and playing it
  again would cost more than it saves.
- **What we do:** a player that is not a follower plays only once what it loaded outlasts its next
  chunk's expected load by `readyAheadOfNextChunkPercent`, waiting before its `play()`: the
  page's video has no autoplay attribute, and a seek of a playing video to where too little is loaded
  is paused as it seeks, before it can play there (`web/packages/sdk/src/start-gate.ts`,
  `ready-ahead.ts`; `web/packages/player/src/next-chunk.ts`). VQ110.
- **Evidence:** **[staging]** the core's log of the owner's cast, 2026-10-28
  (`playerBuffering why=notReady readyState=2 loadedAheadMs=0`). **[web]** [HTML spec, media
  elements](https://html.spec.whatwg.org/multipage/media.html): HAVE_ENOUGH_DATA is the user agent's
  guess that playing on at the current rate will not overtake the data, which under MSE it has no
  way to make (read 2026-10-28).

### A page and its service worker run different releases across a deploy

- **Technology:** service workers, every browser (Chrome 156 and Silk 138 on staging; Chromium and
  Firefox under Playwright).
- **Symptom:** after a deploy that changed how the page and its worker talk, the Fire TV and the
  Mac's Chrome connected over WebRTC and then loaded nothing through the worker, the client's own
  files included: a black page (staging, 2026-10-28).
- **Cause:** documented, and easy to forget: a worker that calls `skipWaiting()` and
  `clients.claim()` takes over pages still running the code before it; a reloaded page is
  controlled by the worker that was active when it navigated, which checks for its update only
  then, so the new page's first loads go to the old worker until the new one claims it. A load
  stays with the worker it went to. Any protocol between a page and its worker meets the other
  release in both directions.
- **What we do:** the media relay works across releases both ways: the page says in its head which
  way it sends a body and the worker grants credit only to a page that says so, pulling a piece at a
  time from any other; the page answers a bare "pull" with one piece
  (`web/packages/sdk/src/rtc-media.ts`). Tested against a frozen copy of the release before
  (`web/apps/web/src/test-pull-relay.ts`) with real workers in `sw.browser.test.ts`. VQ115.
- **Evidence:** **[staging]** 2026-10-28, the core's log: "a page chose its path ... over=webrtc"
  for devices 60 and 30 at 14:20 and no load after. **[measured]** the credit-only relay of
  An earlier commit hung every relayed load across releases, both ways, in Chromium and Firefox, and carried
  every one between pages and workers of its own release. **[doc]**
  [Service Workers, `skipWaiting()` and `Clients.claim()`](https://www.w3.org/TR/service-workers/).

---

### A scroll container with nothing to scroll holds the wheel

- **Symptom:** in the file browser, the wheel over a row scrolled nothing, in Choose's dialog and on a
  library's Folders page; with the pointer over the scroll bar it scrolled (the owner, in Chrome,
  2026-12-07).
- **Cause:** the list was `overflow-y: auto; overscroll-behavior: contain`, but nothing bounded its
  height, so it was as tall as its rows and what scrolled was the box around it (the dialog's body,
  the page). Since Chrome 144 `overscroll-behavior` is honoured on a scroll container with no
  overflow, as the specification says: such a box is always at its scroll boundary, so `contain` on
  it keeps every wheel from the box that could have scrolled. Before 144 it did nothing there.
  Firefox still let the page scroll in the same test; one article says Firefox follows from 150
  (unverified).
  <https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/prevent-page-scroll-under-modal-dialog>,
  <https://www.bram.us/2025/11/25/use-overscroll-behavior-contain-to-prevent-a-page-from-scrolling-while-a-dialog-is-open/>
- **What we do:** `overscroll-behavior: contain` goes only on the box that scrolls. Choose's dialog
  body is the column the browser fills, so its list is that box and its bar stays; Browse's list is
  no scroll container (`file-browser.css`). `file-browser-wheel.browser.test.tsx` turns a real wheel
  over a row of each (the `wheelOver` command, `web/vitest.browser.config.ts`).

### A browser plays an H.264 picture coded as interlaced fields with frames dropped and judder, and never deinterlaces it

- **Technology:** Chrome (158, seen) and Firefox, MSE through hls.js, an H.264 picture coded as
  interlaced fields (ffprobe's `field_order` `tt`; 1080 lines, 25 frames a second), copied into
  fMP4 chunks as it is (seen 2026-12-08, production, file 3133).
- **Symptom:** the picture plays unwatchably jittery: 51 of 231 frames dropped in the first nine
  seconds and 26 of the next 104, with 74 s loaded ahead, so not the link; a progressive file on the
  same page just before dropped none of 42471. Nothing says so in advance: `isTypeSupported` and
  `MediaCapabilities` say the H.264 profile and level play, and they do decode.
- **Cause:** a browser's video element has no deinterlacer. It shows each decoded frame as a
  progressive one, the two fields woven, and a field-coded picture (each field its own picture, PAFF)
  is paced against the frame rate as a frame-coded one is not, so frames are dropped and the motion
  judders. The node's FFmpeg reads the file as `top first`, and its `idet` filter found 98 of 500
  frames interlaced. Others have met it: a Chromium-based player (WebView2) fails or stutters on
  field-coded H.264 through MSE and is fixed by converting
  ([IPTVChecker #291](https://github.com/kristofferR/IPTVChecker/pull/291)); Jellyfin copies an
  interlaced picture unless the client's profile asks for it deinterlaced
  ([plezy #2970](https://github.com/edde746/plezy/issues/2970)). No Chromium or Mozilla bug for it
  was found (four searches, 2026-12-08).
- **Workaround:** the probe records the picture's field order (ProbeVersion 4), the decision never
  copies an interlaced picture (reason `interlaced`), and every encode, trickplay sheet and frame
  still of it is deinterlaced first with `bwdif=mode=send_frame:parity=auto:deint=all`, keeping
  the source frame rate (D645). A person's explicit choice of the original file still plays its
  bytes as they are.

### Chrome on a Mac errors the video on an H.264 picture coded as fields, where elsewhere it plays it with judder

- **Technology:** Chrome 158 on macOS, MSE through hls.js, the film's own H.264 picture copied into
  fMP4 chunks as it is; file 59121, a made test film, progressive at first and coded as fields
  (interlaced) from 15 s to 45 s (seen 2026-12-11, staging).
- **Symptom (observed):** the person sought to 17 s, into the part coded as fields; 76 ms later the
  player gave up the quality: hls.js reported `mediaSourceRequiresReset` with "Failed to execute
  'appendBuffer' on 'SourceBuffer': The HTMLMediaElement.error attribute is not null", the video at
  readyState 0, no frame counted. So the video element had errored before the next chunk was
  appended. The interlaced picture of the entry above played, with judder, in Chrome 158 and
  Firefox (file 3133, production; the machine's system not recorded); on this Mac it did not play
  at all.
- **Cause (inferred, unverified):** the element's error was not logged, so that it was a decode error
  (`MEDIA_ERR_DECODE`) is inferred from its coming at the first field-coded picture. That macOS's
  hardware decoder (VideoToolbox), which Chrome uses there, refuses field-coded H.264 that Chrome's
  software decoder plays is a guess: a WebCodecs bug of Chrome's, hardware decoding failing on
  interlaced content, fixed in Chrome 144, is the nearest report
  ([Remotion's list of WebCodecs bugs](https://www.remotion.dev/docs/mediabunny/webcodecs-bugs)),
  and Apple devices refusing PAFF streams is mentioned in passing in
  [GNOME bug 704214](https://bugzilla.gnome.org/show_bug.cgi?id=704214). No Chromium bug for MSE was
  found (one search, 2026-12-11).
- **What we do:** a chunk of the picture the browser refuses to append gives that quality up for the
  playback and tells the core (`appendRefused`, D629); for the film's own picture the Play page asks
  for the playback again from where the video stands, at the twin (`ownPictureGivenUp`, D323 §2), and
  the core offers the device the film's own picture no more (D493). The decision copies no picture
  it knows interlaced (D645, the entry above); that it copied this one is inferred to be because the
  file is progressive where the probe reads it. Until 2026-12-11 the give-up reported the refused
  chunk's start, a chunk loaded ahead, as where the video stood, and playback 14 opened again at
  65 s, not 17 s (`abr-ceiling.ts`'s `appendRefused`, now `resumePositionOf`).
- **Evidence:** **[staging]** the core's log of playbacks 13 and 14 of file 59121, Chrome 158 on a
  Mac, 2026-12-11. **[web]** as cited above.

### A Mac browser's window full screen is left by an Esc the page does not take

- **Technology:** a desktop browser on macOS in the Mac's own full screen (the green button, Ctrl-Cmd-F),
  which is not the Fullscreen API: the page is told nothing (`isBrowserFullscreen`, `device-description.ts`).
- **Symptom:** Esc was Back on every page, but on the home page, where Back has nowhere to go, it
  left the window's full screen (the owner's walk of VQ577, 2026-12-26).
- **Cause:** the input layer calls `preventDefault` on a key only where something took its command,
  so the home page's Esc reached the browser, whose own Esc there leaves full screen. Which of the
  owner's browsers did so was not recorded. After the change, Chrome and Firefox stay full screen,
  but Safari still leaves it at the home page's Esc, though it goes Back elsewhere (the owner's walk
  of VQ578, 2026-12-26): the page did not judge Safari's window as filling the screen, so its Esc
  was not kept (the entry below, "Safari's full screen on a Mac with a notch is short of the screen");
  a page's `preventDefault` on Esc does keep Safari in full screen
  ([Mozilla bug 1688584](https://bugzilla.mozilla.org/show_bug.cgi?id=1688584)).
- **What we do:** where the window fills the screen, the input layer keeps every Esc from the browser,
  Back or not (`isFullWindowsDeadEnd`, `input-commands.ts`; D865). The person leaves the window's full
  screen the Mac's way.
- **Evidence:** [device] the owner's Mac, staging, 2026-12-26.

### Safari's full screen on a Mac with a notch is short of the screen

- **Technology:** Safari on a Mac whose screen has a camera's notch, in the Mac's own full screen.
- **Symptom:** the page judged Safari not full screen: Esc on the home page left full screen
  (VQ578), where Chrome and Firefox on the same Mac stayed.
- **Cause:** macOS puts Safari's full-screen window under the notch, short of the screen's height:
  a window of 1710 by 1073 at 39 px down a screen of 1710 by 1112, never exactly the screen's size,
  which is how `isBrowserFullscreen` knew a full screen, and Safari has no fullscreen display mode.
  A window zoomed to fill the part of the screen a window is given (`screen.availHeight`, 1072 at
  40 px down) is no full screen and nearly the same size; it differs by reaching no higher than that
  part, where the full screen's window is 1 px taller than it. The earlier claim (2026-10-25) that
  Safari's full-screen window is the screen's size was wrong on this Mac, so a film opened there did
  not fill the window by itself either (D862) until the fix.
- **What we do:** a window the screen's whole width, down to its bottom, and taller than the part a
  window is given counts as full screen (`isBelowTheNotch`, `device-description.ts`; its test in
  `device-description.test.ts` holds the owner's readings both ways).
- **Evidence:** [device] the owner's Mac, staging, 2026-12-26: `outerWidth/outerHeight`, `screenY`,
  `screen.width/height` and `screen.availHeight` read in Safari's console, full screen and zoomed.

### Chrome and Firefox on a Mac keep their toolbars in the window's full screen unless told not to, and a page cannot hide them

- **Technology:** Chrome and Firefox on macOS in the Mac's own full screen; Safari for contrast.
- **Symptom:** the Play page's film filled the window (D862), but Chrome and Firefox kept their tabs
  and address bars over it; Safari hid its own (the owner's walk of VQ577, 2026-12-26).
- **Cause:** each browser's own setting. Chrome's View › Always Show Toolbar in Full Screen keeps
  them; Firefox on macOS keeps them unless "Hide Toolbars" is ticked on the toolbar's right-click
  menu in full screen, off by default
  ([Mozilla bug 1702563](https://bugzilla.mozilla.org/show_bug.cgi?id=1702563),
  [Mozilla support](https://support.mozilla.org/questions/1254683)). A page can hide them only by
  the Fullscreen API, whose Esc the browser always keeps for leaving it, which would end Esc as Back.
- **What we do:** nothing in the page (the owner, 2026-12-26, D865 §2); the setting is told to the
  person in `docs/users/setup-problems.md`.
- **Evidence:** [device] the owner's Mac, staging, 2026-12-26; [web] the pages above.

## hls.js (pinned at 1.7.3)
All except 5.9-5.13 are from reading hls.js 1.7.3's source (`research/abr-controller.md`, tag e5ff3583,
2026-10-07) and are what led to D265's own controller.


### The abandon rule is skipped while the video is paused

- **Symptom:** a hidden preload player, or one waiting for its first frame, "waited out a whole chunk" on a
  slow link.
- **Cause:** `abr-controller.ts:285-290` returns early on `media.paused || !playbackRate || !readyState`.
- **What we do:** our controller looks at the chunk in flight every 500 ms, playing or not.
  `web/packages/player/src/abr-choice.ts:110-118`; `web/packages/player/src/abr.ts:33,243-262`.
- **Evidence:** D265 §3; [staging] 2026-10-07; abr-controller.md:119-123.
  **[web]** no public report found of the paused early return (searched hls.js issues and DuckDuckGo,
  2026-10-08). Nearest: [hls.js#6689](https://github.com/video-dev/hls.js/issues/6689), "Playback stalls in
  case of strong bandwidth fluctuations": closed by [PR #6763](https://github.com/video-dev/hls.js/pull/6763)
  for 1.6.0, which reworked the check but kept the early return; at 1.7.3 the return is also skipped when a
  level change is pending (`levelChange`), so it bites only a paused player with no switch under way.


### A chunk refused (4xx) in every quality is never a fatal error, only asked for again

- **Symptom:** a film with a quality ladder whose chunk the core answers 422 in every quality stood
  still at that chunk for good, hls.js asking for it every 1 to 2 s, with no error the page could act
  on (a film on staging, VQ255, 2026-11-03; item 12's symptom, on file 241).
- **Cause:** a 4xx is not retried (`shouldRetry`), so `getLevelSwitchAction` sends hls.js to another
  quality; with `errorPenaltyExpireMs: 0` (the default) a refused quality's penalty has expired at
  once, so a candidate is always found and the error is never made fatal. Only a film with a single
  quality gets the fatal error.
- **What we do:** our ABR controller, which hears the error after the error controller has chosen
  its action and before `onErrorOut` carries it out, makes the action for a 422 `DoNothing`: the
  quality stays, a fault of the file being no reason to step down (the owner, 2026-11-03), and the
  player steps over the chunk at its first refusal (`web/packages/player/src/abr-controller.ts`,
  `keepTheQualityAtNotMade`; `skip-unmade.ts`). `NetworkErrorAction` is a const enum, which an
  isolated module cannot read, so the code writes its value, 0.
- **Evidence:** [staging] 2026-11-03, the requests `picture`, `q1200k480p`, `q700k432p`,
  `q400k360p` for chunk 8, then `q400k360p` again every 2 s. **[web]** no report found of this case
  (searched 2026-11-03); [hls.js#5153](https://github.com/video-dev/hls.js/issues/5153) and
  [#6323](https://github.com/video-dev/hls.js/issues/6323) are about retries, not this.

### A chunk whose connection was lost, the browser online, is taken for its quality's failure

- **Symptom:** the owner's Firefox 157 on Wi-Fi dropping out, over WebRTC: the connection carrying a
  chunk was taken as gone and replaced within half a second, the chunk failed (`fragLoadError`,
  status 0), and hls.js forced the quality from level 5 to 4, held for a minute until the step-up,
  leaving a 0.17 s hole stepped over with a 252 ms stand-still (staging, 2026-11-12).
- **Cause:** hls.js's default `shouldRetry` asks a chunk again only for a status it takes as the
  server's passing trouble (not 4xx), a timeout, or a status 0 while `navigator.onLine` is false
  (`retryForHttpStatus`, `offlineHttpStatus`, `src/utils/error-helper.ts`); a status 0 online, which
  it reads as a CORS refusal, is not retried, so `getFragRetryOrSwitchAction` switches to a lower
  quality (`getLevelSwitchAction`), a force our controller obeys until a chunk of it loads. On the
  player's paths a status 0 is a load nothing answered: XMLHttpRequest's for a request the service
  worker's relay or the network failed, and `fetchLoader`'s for a fetch that failed.
- **What we do:** `chunkLoadPolicy`'s `shouldRetry` asks a chunk nothing answered
  (`unansweredStatus`) again `unansweredAskAgainCount` (2) times in a row at its quality, 1 s and then
  2 s later, on whatever connection the transport has up then; after that, hls.js tries a lower
  quality as before. The core's own words (404, 422, 429, 503) are untouched
  (`web/packages/player/src/chunk-load-policy.ts`, `isChunkAskedAgain`; `load-again.test.ts`).
- **Evidence:** [staging] 2026-11-12, the owner's Firefox; **[source]** hls.js 1.7.3,
  `src/controller/error-controller.ts` (`getFragRetryOrSwitchAction`), `src/utils/error-helper.ts`.
  **[web]** no report found of this case (searched 2026-11-12); hls.js's own design notes say a
  fragment's load error switches level when it can.

### `startLoad(position)` loads from where the video is, and goes back to fill a hole before it

- **Symptom:** moving past a chunk not made with `startLoad(end)` then a seek, hls.js asked for the
  chunk again; with the seek first, to the chunk's very end, it loaded the next chunk and then went
  back for the one before (staging, 2026-11-03).
- **Cause:** with media attached, the stream controller takes its load position from the video's
  `currentTime`; and where the next chunk's picture starts a little after its listed time, the video
  stands in a hole that the chunk before would fill, so hls.js backtracks to it.
- **What we do:** seek first, half a second into the next chunk, then `startLoad` there
  (`skip-unmade.ts`, `Skipping.moveIfArrived`).
- **Evidence:** [staging] 2026-11-03, VQ255's request log before and after each change.

### It never aborts a slow chunk when stepping down to level 0

- **Cause:** `abortAndSwitch` aborts only if `nextLoadLevel > 0` (`abr-controller.ts:429-433`). The intent is
  undocumented.
- **What we do:** our give-up may choose the lowest quality, with `frag.abortRequests()` and
  `FRAG_LOAD_EMERGENCY_ABORTED`. `web/packages/player/src/abr-choice.ts:111-117`;
  `web/packages/player/src/abr.ts:384-393`.
- **Evidence:** D265 §3 ("the lowest included, which hls.js never gives up for"); abr-controller.md:132-138.
  **[web]** no public report found (searched hls.js issues, 2026-10-08). The guard came with [PR
  #6763](https://github.com/video-dev/hls.js/pull/6763), "Check-in on abandon rules check and switch to lowest
  when stuck on in-flight frag" (2024-10-09, resolves
  [hls.js#6689](https://github.com/video-dev/hls.js/issues/6689), in 1.6.0); its commit message gives no
  reason for `nextLoadLevel > 0`, and the same block logs `nextLoadLevel > 0 ? 'and switching down' : ''`, a
  branch that can never take the empty side, which suggests the level-0 case was not thought through rather
  than chosen.


### After an abandon, it resets the estimator to a nominal bitrate

- **Cause:** `abr-controller.ts:389-392` and `:456` replace the measured history with the lower level's
  BANDWIDTH.
- **What we do:** an overridden `registerListeners` keeps the built-in abandon check from running, and our
  give-up never calls `resetEstimator`. `web/packages/player/src/abr.ts:429-455`. This is not commented in the
  code.
- **Evidence:** abr-controller.md:128-131, :278; D265.
  **[web]** deliberate upstream: [PR #6082](https://github.com/video-dev/hls.js/pull/6082), "Fix regression in
  emergency switch down" (2024-01-05, resolves [hls.js#6079](https://github.com/video-dev/hls.js/issues/6079),
  in 1.5.0), added "Reset estimate when candidate bitrate is lower than adjusted estimate": the reset happens
  only when `estimate × abrBandWidthUpFactor` exceeds the lower level's bitrate, and [PR
  #6763](https://github.com/video-dev/hls.js/pull/6763) (1.6.0) added a second reset to the lowest switch
  level after an in-flight abort. No report found asking to keep the measured history (searched hls.js issues,
  2026-10-08).


### There is no cache-hit filter: a chunk from the browser's cache reads as link speed (hls.js#5826, open)

- **Symptom:** #5826 reads a throttled 1 Mb/s link as 404 MB/s. Here, the film page's preloaded chunks are read
  again by Play.
- **What we do:** a chunk whose Resource Timing entry transferred nothing for its body came from the cache
  and is not counted; one that transferred is counted however fast it came; where the browser says nothing,
  chunks loaded in under 10 ms are not counted. Paced chunks count only at 0.9 of the pace or less. The
  page's timing buffer is emptied each time it fills. `web/packages/player/src/cache-hit.ts`,
  `abr-choice.ts` (`measuresTheLink`), `abr.ts` (`measures`); D265 §7, amended 2026-10-08.
- **Evidence:** D265 §7; https://github.com/video-dev/hls.js/issues/5826; `research/slow-links.md` §2.
  **[web]** [hls.js#5826](https://github.com/video-dev/hls.js/issues/5826), "Cached Fragments increase
  BandwidthEstimate causing suboptimal quality selection": open, labelled "Browser issue" and "Missing
  Feature" (checked 2026-10-08). The maintainer says hls.js cannot filter cache hits because XHR cannot tell
  that a response came from cache, and suggests setting `hls.bandwidthEstimate` (a setter since 1.5.0) or a
  cache buster in `xhrSetup`; no change after 1.7.3 on master. **Better workaround:** [MDN,
  `PerformanceResourceTiming.transferSize`](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceResourceTiming/transferSize)
  is 0 for a resource fetched from a local cache (and for a cross-origin one without `Timing-Allow-Origin`),
  so for our same-origin chunks a Resource Timing entry could mark a cache hit directly instead of the
  under-10 ms guess. Adopted 2026-10-08 (the owner).


### Chromium times a service worker's own response as a cache hit

- **Technology:** Resource Timing in Chromium (Chrome 156 on a Mac, Silk 138 on a Fire TV; Chromium
  1243 under Playwright), for a load a service worker answered with a `Response` it built.
- **Symptom:** a page on WebRTC, whose service worker builds every chunk's response from the page's
  transport (`web/packages/sdk/src/rtc-media.ts`), never measured its link: in every report from the
  Mac's Chrome and the Fire TV, `linkSamples` held no chunk that finished, only one given up, and
  `linkKbps` was 0; Firefox, on the same path, measured every chunk (staging logs, 2026-10-27 and 28).
- **Cause:** the entry for such a response says `transferSize: 0` with its `decodedBodySize`, and
  `deliveryType: "cache"`, as a real cache hit's does; `workerStart` is above 0. `cache-hit.ts` took
  it for a chunk from the browser's cache, and the controller counted none (D265 §7). Firefox gives
  the same response a `decodedBodySize` of 0, which was already read as saying nothing. A page's own
  cache hit, its service worker passing the load on, reads exactly alike in Chromium: nothing in the
  entry tells the two apart.
- **What we do:** a load a service worker took (`workerStart` above 0) that transferred nothing says
  nothing (`fromCacheBy`, `web/packages/player/src/cache-hit.ts`), and the under-10 ms guess decides,
  as for a browser that does not say. A cache hit on such a page loads in a millisecond or two.
- **Evidence:** [staging] 2026-10-27/28, as above. **[source]** a page and worker under Playwright's
  Chromium 1243 and Firefox 1543, 2026-10-28: Chromium's entry for a 300 KB worker-built response
  `transferSize 0, decodedBodySize 300000, workerStart 32.8, deliveryType "cache"`; Firefox's
  `transferSize 0, decodedBodySize 0, workerStart 0`. **[web]** the
  [Resource Timing spec](https://w3c.github.io/resource-timing/) leaves the sizes of a load a service
  worker answered under-specified; Chromium's
  [41494176](https://issues.chromium.org/issues/41494176) has navigation's sizes not working with a
  service worker (searched 2026-10-28).
- **VQ94.**


### The `abrController` config type is nominal, so a custom controller must subclass

- **Cause:** `config.ts:402` types the field `typeof AbrController`, which has private members. A class written
  from scratch needs `as unknown as`, which our lint forbids.
- **What we do:** `class OrpheumAbrController extends AbrController` plus a subclass factory for each playback.
  `web/packages/player/src/abr.ts:379,503-512`.
- **Evidence:** abr-controller.md:18-24.
  **[web]** [TypeScript handbook, "Type
  Compatibility"](https://www.typescriptlang.org/docs/handbook/type-compatibility.html): a target type with a
  private member accepts only a source whose private member originated from the same class, which is why
  `typeof AbrController` is nominal. hls.js has a structural `AbrComponentAPI` type (from [PR
  #4842](https://github.com/video-dev/hls.js/pull/4842), merged 2023-01-16) but `config.ts` does not use it
  for the field. Upstream treats subclassing as the route: [PR
  #7040](https://github.com/video-dev/hls.js/pull/7040), "Separate the calculation of the next level into a
  protected method", merged 2025-02-24 for someone extending `AbrController`. No issue asks to type the field
  structurally (searched hls.js issues, 2026-10-08).


### The base constructor calls the virtual `registerListeners()` before the subclass's fields exist

- **Cause:** `abr-controller.ts:62`.
- **What we do:** listeners are kept in a module-level `WeakMap` keyed by the controller.
  `web/packages/player/src/abr.ts:365-372,429-453` (comment: "hls.js registers them from its own constructor,
  before the controller's fields exist").
- **Evidence:** abr-controller.md:174-180.
  **[web]** [MDN, "Public class
  fields"](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes/Public_class_fields): a
  derived class's fields are defined only after `super()` returns, so the base constructor cannot see them;
  this is the language, not hls.js. No hls.js issue found about it (searched hls.js issues, 2026-10-08).


### `EwmaBandWidthEstimator` is exported as a type only

- **Cause:** `hls.ts:1360,1398` use `export type`, so a from-scratch controller cannot build hls.js's estimator,
  which hls.js's other controllers read.
- **What we do:** subclassing keeps the parent's `bwEstimator` (`web/packages/player/src/abr.ts:374-385`).
- **Evidence:** abr-controller.md:65-68. This is an API limitation.
  **[web]** no public report found (searched hls.js issues, 2026-10-08); still `export type` on master after
  1.7.3. `docs/API.md` says a custom controller needs `abrController.bwEstimator.getEstimate()` for
  `hls.bandwidthEstimate()` to work, without offering a way to build hls.js's estimator.


### The docs understate the ABR controller's interface, and the setter echoes its own value back

- **Cause:** `docs/API.md` lists only `nextAutoLevel` and `destroy`. The core also calls `firstAutoLevel`,
  `forcedAutoLevel`, `bwEstimator` and `resetEstimator`. The level controller writes `nextAutoLevel` back with
  the value it just read on every fragment (`stream-controller.ts:297` → `level-controller.ts:706-709`).
- **What we do:** override all of them. An echo changes nothing; a different value is an outside force.
  `web/packages/player/src/abr.ts:162-165,474-489`.
- **Evidence:** abr-controller.md:55-61, :75. The docs disagree with the behaviour.
  **[web]** [hls.js#3562](https://github.com/video-dev/hls.js/issues/3562), "hls.bandwidthEstimate() uses
  undocumented abrController property": closed 2021-03-08 (fixed for `bwEstimator` only);
  [hls.js#4824](https://github.com/video-dev/hls.js/issues/4824), "Do Custom ABR Controllers really need
  get/set `autoLevelCapping`?": closed 2023-01-16, where the maintainer asked for a typed interface, and [PR
  #4842](https://github.com/video-dev/hls.js/pull/4842) added one, merged 2023-01-16 (checked 2026-10-08).
  That interface is `AbrComponentAPI` in `src/types/component-api.ts` (exported as a type): `firstAutoLevel`,
  `forcedAutoLevel`, `nextAutoLevel`, `bwEstimator`, `resetEstimator`, `destroy`, which matches what we found
  the core calls; `docs/API.md` at 1.7.3 still lists only `nextAutoLevel` and `destroy`. No report found of
  the `nextAutoLevel` echo.


### A 425 is never retried, and loads give up after about 10 s by default

- **Cause:** the default `fragLoadPolicy` does not retry 4xx statuses and times out at about 10 s. As stated in
  the comment; the default values were not re-quoted from hls.js's source.
- **What we do:** our own `LoadPolicy`: a 30 s first-byte wait, 120 s for the load, and many retries every 1-2 s,
  with `shouldRetry` retrying 425. `web/packages/player/src/chunked.ts:26-33,65-99` (comment at `:84-87`).
- **Evidence:** D250 §6, D247 §10. **Unsure:** this is a reasonable default meeting our non-standard use of 425
  ("being made"), not a bug.
  **[web]** deliberate upstream: 4xx has been final since [PR
  #2442](https://github.com/video-dev/hls.js/pull/2442) (2020, "HTTP 4XX responses are now marked as
  'final'"), and `retryForHttpStatus` at 1.7.3 says "Do not retry on status 4xx"; `docs/API.md` documents the
  `shouldRetry` override we use. [RFC 8470](https://www.rfc-editor.org/rfc/rfc8470.html) defines 425 (Too
  Early) for replay risk of TLS early data, so our "being made" meaning is our own. The 1.7.3 defaults, read
  from `src/config.ts`: `maxTimeToFirstByteMs` 10000 and `maxLoadTimeMs` 120000, with a timeout retried 4
  times at once and an error 6 times at 1-8 s; so "about 10 s" is the first-byte wait, and a silent server
  fails the load after about 50 s. No report found of 425 specifically (searched hls.js issues, 2026-10-08).


### A held request is counted as download time, so the estimate collapses

- **Cause:** [source] the sample is `total − min(ttfb, ttfbEstimate)`, and the TTFB EWMA barely weighs one long
  wait (`abr-controller.ts:534-541`, `ewma-bandwidth-estimator.ts:62-68`).
- **What we do:** a chunk that is not ready is answered at once with 425, never held (`chunkHoldSeconds` defaults to
  0). `internal/core/api/chunks.go:35-39,196-201`.
- **Evidence:** D250 §5; `research/playback-in-practice.md` §3; suspected on [staging] 2026-10-06.
  **[web]** no public report found (searched hls.js issues for TTFB and first-byte estimates, 2026-10-08). The
  sample at 1.7.3 is `loading.start` to parse end minus `min(ttfb, ttfbEstimate)` (`abr-controller.ts`
  `onFragBuffered`), as stated.


### An open (EVENT, no ENDLIST) playlist is treated as live and starts near its end

- **Symptom:** "a film whose prepare had made 46 s began at 40 s".
- **What we do:** `startPosition: 0`. `web/packages/player/src/hls.ts:191-197`.
- **Evidence:** [staging] 2026-10-06. [doc] This is live-playlist behaviour that surprises for a growing VOD.
  **[web]** the HLS spec asks for it: [RFC 8216 §6.3.3](https://www.rfc-editor.org/rfc/rfc8216.html), "If the
  EXT-X-ENDLIST tag is not present and the client intends to play the media normally, the client SHOULD NOT
  choose a segment that starts less than three target durations from the end of the Playlist file". hls.js
  `docs/API.md` (`startPosition`, default -1) starts live by `liveSyncDuration`/`liveSyncDurationCount`. No
  hls.js issue asks for EVENT playlists to start at 0 (searched 2026-10-08); `startPosition: 0` is the
  documented route.


### iPhone Safari keeps a sliver of a well-formed copied chunk

- **Symptom:** an iPhone in a Watch Together group, playing an episode's own picture copied as it
  is, buffered 0.08–0.34 s of the first chunk and nothing more of it, the next chunks whole from
  10.22 s; hls.js stepped over the hole, found the playhead still, and gave the playback up as fatal
  (`bufferSeekOverHole (fatal): Playhead still not moving after seeking over hole`). The one before
  it played.
- **Cause:** not known. The chunk is well formed: one fragment, 242 H.264 frames over 10 s, its
  decode time right, its sample sizes filling its `mdat` exactly, presentation times continuous;
  `ffprobe` reads it whole. Safari (ManagedMediaSource, iOS 18.5) held 6 of its frames. Not checked on a
  Mac's Safari.
- **What we do:** a fatal hole is recovered from rather than failed: the quality is given up as
  unplayable here (D266) and loaded again below it, from where the video stands (`passAHole`,
  `web/packages/player/src/abr.ts`; `failOnFatal` passes a recovered error by).
- **Evidence:** [owner] 2026-10-13, staging logs and the chunk taken from the node. Not yet searched
  for in WebKit's tracker.

### hls.js moves the playhead itself (gap jumps, stall nudges), and the browser reports each as a seek

- **Symptom:** a Watch Together host broadcast hls.js's own gap steps as user seeks ("each such step became a
  jump for everyone"). A held follower whose seek was still loading kept being moved, and re-sought forever.
- **Cause:** `BUFFER_SEEK_OVER_HOLE` and `BUFFER_NUDGE_ON_STALL` set `currentTime`, and they surface only as
  non-fatal ERROR events.
- **What we do:** those events are re-dispatched as `orpheumplayermoveditself`
  (`web/packages/player/src/hls.ts:108-122`). The follower ignores the next `seeking`
  (`web/packages/sdk/src/together-follow.ts:176-182`) and tolerates drift while its own seek loads (`:637-639`).
- **Evidence:** [owner] 2026-10-05.
  **[web]** [hls.js#7680](https://github.com/video-dev/hls.js/issues/7680), "Audio gap causing seek events on
  Chrome only": closed (checked 2026-10-08); its logs show a gap jump arriving as `seeking`/`seeked` on the
  media element, as here. No report asks for hls.js to mark its own moves. **Better workaround:** since 1.7.0
  the gap controller is replaceable (`config.gapController`, [1.7.0 release
  notes](https://github.com/video-dev/hls.js/releases/tag/v1.7.0)); a subclass could flag its own
  `currentTime` writes at the source instead of inferring them from non-fatal ERROR events (untested).


### A paused player is never stepped over a gap at the start, so it never becomes ready

- **Symptom:** "Both players held at 0 with 0.04 s to 60 s loaded … held the group up for good."
- **What we do:** a held player is moved onto the first frame it loaded.
  `web/packages/sdk/src/together-follow.ts:640-645`.
- **A hole ahead, too:** a cast's receiver in Firefox on a Mac, held paused for its group's wait,
  had loaded 1547.76-1554.72 s of picture, but its sound had a hole of 60 ms at 1551.21 s, where it
  passed from one sound rendition's chunk to another's; the element's `buffered`, the picture's and
  the sound's in common, ended 1.5 s past it, short of the 3 s a seek is ready on, so it said it
  buffered for as long as it was held, and its group waited on it for good (staging, 2026-10-28).
  What a player has loaded ahead is now read on across a hole no wider than hls.js's `maxBufferHole`
  (0.1 s), which its gap controller steps over as the video plays (`playedAcrossHoleSeconds`,
  `web/packages/sdk/src/together-media.ts`). VQ98. Since D371 no group waits for such a player, and
  a cast's receiver, its session's leader, is never held paused at all: the hole now holds up only
  a follower's own catching up.
- **Evidence:** [staging] 2026-10-06. The cause is stated in the comment, but hls.js's source is not cited.
  **[source]** confirmed in hls.js 1.7.3 `gap-controller.ts`: `pausedEndedOrHalted` (`media.paused &&
  !seeking`) returns before any gap handling, and the start-gap jump itself runs only `if (!media.paused)`.
  **[web]** no public report found (searched hls.js issues for start gaps while paused, 2026-10-08).


### After an audio-track switch, the audio already decoded in the old mix plays on for 2-4 s

- **Cause:** hls.js flushes the buffer but not the decoder ("said plainly it does not flush the decoder").
- **What we do:** a seek in place after the switch. `web/packages/player/src/hls.ts:236-246`.
- **Evidence:** agent-failures A7 (2026-09-26); VQ2 ticked ("works within about a second now"); D217 §3. The first
  diagnosis, segment length, was wrong (an agent error).
  **[web]** [hls.js#5881](https://github.com/video-dev/hls.js/issues/5881), "Audio track switching does not
  apply immediately" (Firefox, old audio plays on for seconds): open, milestone 1.8.0, labelled "Browser
  issue", "Suggested-Workaround" and "seek-to-flush-rendering-pipeline";
  [hls.js#6355](https://github.com/video-dev/hls.js/issues/6355) has the same label for a video level switch
  in Chrome and Edge, open (both checked 2026-10-08). The maintainers' own label names our workaround: a seek
  flushes the browser's rendering pipeline, which a SourceBuffer flush does not.


### A sound flushed mid-play is never loaded again

- **Symptom:** the owner's TCL TV (Google TV, CrKey 1.56, Chrome 140), cast to from production,
  played half a second and froze (2026-12-25). Its log: the sound moved 409 ms earlier as Web Audio's
  latency was first measured, the sound's buffer thrown away (`flush audio 0-end`), the element's
  `buffered` empty while hls.js still counted the sound loaded, no sound chunk asked for again, the
  position standing still. A skip back of 10 s, a seek, recovered it. A Fire TV in Silk recovered the
  same flush by itself in 518 ms (staging, 2026-12-23).
- **Cause:** not found in hls.js's source; a flush of a whole SourceBuffer mid-play leaves hls.js's
  audio stream controller with nothing to load at the playhead until the next seek.
- **What we do:** once the sound is thrown away (`BUFFER_FLUSHED`), seek in place, so hls.js loads it
  again at the playhead (`seekInPlace` in `web/packages/player/src/audio-shift.ts`), as a seek after an
  audio-track switch does for the decoder. VQ566.

### On a level in another audio group, it matches the sound playing by name and channels, not by its place

- **Symptom:** none seen; read in the source when the top of a film's ladder came to play its own
  sound in a group of its own (D368 §3).
- **Cause:** on a level switch to another audio group (`AudioTrackController.switchLevel`), hls.js
  forgets the track playing and looks in the new group for one of its name, language and channels;
  with none, for the first of its language. A copied 5.1 sound and the light stereo track differ in
  channels, so the first of the language is taken: another track's sound where two share a language,
  and the standard mix in place of the boosted one.
- **What we do:** every group lists its sounds in one order under one name per place, and the
  player keeps the place: on `AUDIO_TRACKS_UPDATED`, before hls.js chooses, it sets `audioTrack` to the
  place playing (`keepAudioRendition` in `web/packages/player/src/hls.ts`), which hls.js then keeps.
- **Evidence:** **[source]** hls.js 1.7.3, `src/controller/audio-track-controller.ts` (`switchLevel`,
  `findTrackId`) and `src/utils/rendition-helper.ts` (`audioMatchPredicate`). The audible switch is
  VQ86's to hear.

### On a level in another audio group, hls.js throws all the sound loaded away when the new sound differs in channels or codec

- **Symptom:** a Fire TV playing a film stepped down from the top of its ladder, its own 5.1 sound
  copied, to a quality with the light stereo track: its sound held 3049.13–3051.62 against the
  picture's 3049.46–3088.04, the light track's chunks from there were still being made (425), and
  it stalled 1172 ms (staging, 2026-10-28, D368's revision).
- **Cause:** hls.js moves the sound to a level's audio group when it asks for that level's playlist,
  for the picture's next chunk, loaded far ahead of where it plays (`AudioTrackController.switchLevel`,
  on `LEVEL_LOADING`), and switches with `flushImmediate`; `AudioStreamController.flushAudioIfNeeded`
  then compares the sound loaded with the one switched to by name, language, characteristics, codec
  (its first four letters) and channels, and where any differs flushes every second of sound loaded
  and loads the new one from where the video plays. Two groups' stereo AAC tracks of one name are
  kept and the new one loaded on from the end of the sound loaded. `nextAudioTrack` (no
  `flushImmediate`) only delays the flush: it loads the new sound where the video plays and flushes
  from 0.25 s past it (`nextAudioTrackBufferFlushForwardOffset`) once its first chunk arrives.
- **What we do:** `keepAudioRendition` (`web/packages/player/src/hls.ts`) switches to the rendition at
  the place playing in the form (channels, codec) of the sound loaded, as hls.js last told it in
  `AUDIO_TRACK_SWITCHING`, and gives the rendition its own form back once hls.js has read it, so the
  sound loaded plays out and the new quality's is heard where its picture begins. The browser learns
  the new channels and codec from the new chunks' init segment, as it does after a flush (a codec
  change by `changeType`, which hls.js does either way). A sound the person chooses, the dialogue
  boost turned on or off, is switched by `nextAudioTrack`, so the sound loaded plays on until the new
  one's chunk at the playhead arrives, and is heard from there: switched by `audioTrack`, the boost
  turned on at the top of a film's ladder threw the film's own 5.1 sound away and froze the video
  2.2 s while the server made the boosted mix's chunk (staging, 2026-10-29). A group's place set
  while such a choice is on its way is set by `nextAudioTrack` too, which never flushes at once.
  Another audio track chosen is switched by `audioTrack` instead, and cuts in at the choice: by
  `nextAudioTrack` the old language played on 1 to 3 s and the new one cut in with a gap at the
  seam (Chrome on staging, 2026-11-01), which the owner does not accept, while a wait at the choice
  is fine (D400); a group's place set while it is on its way is set by `audioTrack` too.
- **Evidence:** **[staging]** the stall above; **[source]** hls.js 1.7.3,
  `src/controller/audio-track-controller.ts` (`switchLevel`, `setAudioTrack`),
  `src/controller/audio-stream-controller.ts` (`onAudioTrackSwitching`, `flushAudioIfNeeded`,
  `doTick`'s `targetBufferTime`), `src/utils/rendition-helper.ts` (`matchesOption`,
  `audioMatchPredicate`). Whether the change of channels plays without a gap is VQ116's to hear.

### Before any measurement, `bandwidthEstimate` returns its configured default, with no "unknown"

- **Symptom:** a phone reported its link as 500, then 5000 kb/s (hls.js's starting values), and the core
  remembered that.
- **What we do:** `measuredKbps` is undefined until `FRAG_LOADED`. `web/packages/player/src/hls.ts:143-156`;
  `abr.ts:352`. A `FRAG_LOADED` is no sample, though: a chunked playback's quality notes tell its own
  controller's estimate instead (`tellChunkedLoading`, `chunked.ts`), since a Fire TV whose controller
  had measured nothing told `linkEstimateKbps=5000`, hls.js's default raised to its first level's
  BANDWIDTH up to `abrEwmaDefaultEstimateMax` (`level-controller.ts`), at its first quality
  (staging, 2026-10-28).
- **Evidence:** [staging] 2026-10-07. **Borderline:** this is a documented default.
  **[web]** [hls.js#5949](https://github.com/video-dev/hls.js/issues/5949), "Improving initial video quality
  based on previous sessions": closed, answered (checked 2026-10-08), someone persisting
  `hls.bandwidthEstimate` across sessions, where the default and a measurement look alike. **Better
  workaround:** hls.js's estimator has `canEstimate()` (`ewma-bandwidth-estimator.ts`, true once a sample has
  enough weight), and `getEstimate()` returns the default only while it is false; our subclass holds
  `bwEstimator`, so it could ask that directly rather than inferring from `FRAG_LOADED`.

---

### hls.js asks for a jump's sound only after its picture

- **Technology:** hls.js 1.7.3, `audio-stream-controller.ts`, a picture and a sound in separate playlists.
- **Symptom:** a jump on a quality made on request waited 12.5 s: the picture's first chunk came at 7.4 s,
  and the sound's run was only queued then, taking 5 s more (the owner's test, 2026-10-12, a 10-bit
  HEVC film on a Mac).
- **Cause:** the sound's loader loads at most one fragment past the main one loading
  (`audio-stream-controller.ts:429-461`, "Request audio segments up to one fragment ahead of main
  stream-controller"): a sound fragment that starts past the end of `mainFragLoading` waits. After a jump the
  picture's fragment there is still on its way, so the sound is asked for only once it has come [source;
  that it was the picture's chunk it waited on, the core's log].
- **What we do:** the core makes the sound beside the picture: a picture's file asked for where a seek took
  its player (`Orpheum-Sought`) starts the sound the playback last asked for at the same chunk.
  `internal/core/chunks/files.go` (`WantAlongside`), `internal/core/api/chunks.go`,
  `internal/core/playback/chunks.go` (`SoundOf`).
- **Evidence:** [owner] 2026-10-12, the core's log: the sound's run queued 7.4 s after the picture's;
  `/yoloai/cache/seek-research/hls.js` (v1.7.3-24-gc407464).

### hls.js steps back to the chunk before the one a seek landed on

- **Technology:** hls.js 1.7.3, `stream-controller.ts` (`couldBacktrack`, `backtrackFragment`).
- **Symptom:** a Watch Together jump never played: the group sought to exactly the start of a chunk, its
  run made that chunk and the five after it, and every player then asked for the chunk before, sought,
  every half second for good (staging, 2026-10-30, a cast receiver leading).
- **Cause:** once a fragment's picture starts on a keyframe that is not its discontinuity's first, hls.js
  marks that it could backtrack, and its next load of a fragment not yet buffered loads the one before
  instead (`stream-controller.ts:334-348`); a fragment with dropped frames before its first keyframe sets a
  fragment to step back to as well (`:1319-1330`). A player sought onto a chunk's start, its loaded picture
  beginning a moment after it, then asks for the chunk before [source; which of the two paths it took, not
  known, the core's log showing only the asks].
- **What we do:** a chunk asked for where a seek took a player moves what it wants there, paused or not, so
  the chunk before is made: the core had held a paused player's want at its pause and judged that chunk
  behind it. `internal/core/playback/interest.go` (`wantFetched`).
- **Evidence:** [owner] 2026-10-30, the core's log: `wantedChunk=204 isSought=true`, `planned no run of chunks:
  no player wants one from there` with each player `stopped at` chunk 205's start.

### hls.js starts in the chunk before a start on a chunk's very start

- **Technology:** hls.js 1.7.4, `base-stream-controller` (`getNextFragment`'s `lookupTolerance`), the level
  playlist's parser.
- **Symptom:** a film resumed on its chunk's start (D626) played 5.3 to 5.7 s after the press on a Fire TV
  Stick, three starts of three, where others played in 2.1 to 2.9 s: hls.js loaded the chunk before the
  resume's, and the video's seek took 3.3 to 4.5 s as the decoder worked through all of it.
- **Cause:** hls.js gives each fragment its start by adding the playlist's `EXTINF` lengths up as floats, and
  until a playback's first fragment is asked for it allows the lookup no tolerance (`lookupTolerance` is 0
  while `!startFragRequested`). Where the sum for a chunk lands a hair above its start as the core has it
  (910.6590000000002 against 910.659), a start at that place lies in the chunk before. Which chunks do is
  the sum's accident: 276 of one film's 1255, 2 of another's 682 [measured on staging's playlists].
- **What we do:** hls.js is told to start 20 ms past the place, under half a frame and far over the sum's
  error: `web/packages/player/src/starts-itself.ts` (`insideItsChunkSeconds`). A start at 0 stays 0, the first
  chunk's sum being exactly 0.
- **Evidence:** [measured] 2026-12-06, the lead's Fire TV Stick on staging with hls.js's own log on: a film
  whose resume chunk sums above loaded the chunk before; one whose chunk sums below logged "adjusting start
  position by 0.0834 to match buffer start" and sought in under a second. With the 20 ms, a chunk known to
  sum above started in its own chunk three times of three, playing 2.0 to 3.0 s after the press.

### hls.js puts the video at its start a moment after the start's chunk begins to load, and it can be played before

- **Technology:** hls.js 1.7.4, `stream-controller` (`seekToStartPos`, at a tick after the first append),
  with `progressive` loading.
- **Symptom:** a cast taken back 4.4 s into a film played the film from 0:00 for about a fifth of a second
  before it stood where the cast was (CI's end-to-end job, 2026-12-14, `web/e2e/cast.spec.ts`; one run of
  two there, none of 16 on the lead's machine).
- **Cause:** the chunk a start lies in is appended from its own start, and the video stands at 0 until
  hls.js seeks it at its next tick. In between, the browser holds loaded video from the chunk's start and
  says it can play; a play made then plays from there until the seek.
- **What we do:** the start gate makes no play while its video stands before where its playback starts
  it, until the video seeks: `StartGate.startsAt` in `web/packages/sdk/src/start-gate.ts`, set by
  `attachedStartingItself` (`web/packages/player/src/starts-itself.ts`).
- **Evidence:** [measured] 2026-12-14, Chromium with its processor slowed eight times: playing at 0.00 to
  0.02 with 0.08 to 1.75 loaded, the seek to 5.07 about 40 ms later. With the hold, the cast spec passed 9
  of 9 on two cores, and the lead's Fire TV Stick on staging stood at its place before any play (resumes at
  two places and a start from 0), playing on at the press with no wait.

### hls.js reports a fragment the browser held nothing of, then does nothing about it

- **Technology:** hls.js 1.7.3, `bufferAppendNoProgress`.
- **Symptom:** the browser takes a fragment's append without error but adds nothing to the buffer. hls.js
  raises a non-fatal `bufferAppendNoProgress` error, and its error controller answers with a do-nothing action.
  The player goes on loading chunk after chunk that is never held, and the video never starts.
- **Cause:** `error-controller.ts` groups `BUFFER_APPEND_NO_PROGRESS` with stalls and nudges, which need no
  action [source].
- **What we do:** D266. The bitrate controller counts these for picture chunks while the video stands still.
  Two of them give the quality up at once (`notHeld` in `web/packages/player/src/abr.ts`).
- **Evidence:** [owner] 2026-10-08, the owner's film in Firefox on macOS; `/yoloai/cache/hls.js`
  `src/controller/error-controller.ts` and `buffer-controller.ts` at v1.7.3.
  **[web]** `bufferAppendNoProgress` is new in 1.7.0: [PR
  #7941](https://github.com/video-dev/hls.js/pull/7941), "Mark fragments as gaps after repeated appends
  without buffered range growth", merged 2026-07-27, and [PR
  #7979](https://github.com/video-dev/hls.js/pull/7979) fixed false positives in interstitial assets, merged
  2026-08-19. **Contradicts:** in part. The stream controller does act: it marks a fragment as a gap once the
  *same* fragment has been appended `appendErrorMaxRetry` (default 3) times without growth
  (`stream-controller.ts`, `BUFFER_APPEND_NO_PROGRESS` case). The count is per fragment, so a run of different
  chunks each held nothing of, as with the owner's film, never reaches it; the do-nothing answer in
  `error-controller.ts` is only the error controller's part. Related:
  [hls.js#8035](https://github.com/video-dev/hls.js/issues/8035), "locally determined gaps do not survive
  recoverMediaError()": open (checked 2026-10-08), which matters because D266 rebuilds with
  `recoverMediaError`.

### hls.js leaves its picture loader idle after `recoverMediaError` when a chunk was loading

- **Technology:** hls.js 1.7.3, `recoverMediaError`, any browser.
- **Symptom:** after D266 gave up the film's own picture at 0:00, only the sound loaded again: the steps read
  `detached; error aborted; sound 0/0 loading; attached; sound 0/0 loaded`, then nothing. The picture's loader
  never chose a quality or asked for a playlist or a chunk, and the video held nothing for as long as it was
  left. Mid-film, the same give-up recovered.
- **Cause:** `recoverMediaError` detaches the media, which stops the stream controller (`STOPPED`) and aborts
  the chunk it was loading. The abort's error comes after, and `handleFragLoadAborted` calls
  `resetFragmentLoading`, which sets `IDLE` whenever no chunk is current, as the stop left it. On the new
  attach, `onMediaAttached` restarts only a loader still `STOPPED`, so this one is skipped. It idles with its
  old load position, the end of what it had loaded, and with no metadata yet it looks for a chunk there.
  `recoverMediaError` calls `startLoad(currentTime)` itself only when `currentTime` is not 0, so a give-up
  mid-film was rescued by that call and one at 0:00 was not [source] [measured]. It is a race: a chunk that
  finished loading before the detach left nothing to abort, and the loader restarted.
- **What we do:** `loadAgainFrom` in `web/packages/player/src/abr.ts` starts loading again from where the video
  stood once the new media source is attached, whatever state hls.js left its loader in.
- **Evidence:** [owner] 2026-10-18 on staging, file 5667 from 0:00 in Firefox on macOS, the stall's
  steps above. [measured] headless Firefox on Linux, our player on a stream whose first video SourceBuffer
  silently empties every append (`.dev/hlsrepro/ours.cjs`): three of four trials stuck, the loader `IDLE`
  while detached with `nextLoadPosition` 40.08 s; with `loadAgainFrom`, six of six played. [source]
  `base-stream-controller.ts` (`resetFragmentLoading`, `onMediaAttached`) and `hls.ts` (`recoverMediaError`)
  at v1.7.3. **[web]** searched 2026-10-18: no hls.js issue names it.
  [hls.js#2652](https://github.com/video-dev/hls.js/issues/2652) shows the same `STOPPED`, `IDLE` transitions
  around a `recoverMediaError`, and [hls.js#8035](https://github.com/video-dev/hls.js/issues/8035) is a
  related loss of state across it.

### hls.js reports an init's failed load with the chunk it was loading, and an aborted init's late failure aborts the next chunk

- **Technology:** hls.js 1.7.3, `base-stream-controller.ts` (`loadInitSegmentIfNeeded`, `_loadInitSegment`,
  `stopLoad`), any browser.
- **Symptom:** file 17137's picture in Firefox 157 on a Mac: the core refused chunk 0 and the picture's
  `init.mp4` (422), the player stepped over 0–4 s, and hls.js logged `frag 0/initSegment loading` and nothing
  after. The video stood at 4.5 s, readyState 0, nothing loaded, a stall reported every 8 s.
- **Cause:** two things, the first [source], the second derived from the source and not measured.
  (1) An init loads beside the chunk it is for, and when the init's load fails, `loadInitSegmentIfNeeded`
  replaces the error's `frag` with that chunk (`reason.data.frag = mediaFrag`) before it raises `ERROR`: the
  error reads as the chunk's, with `frag.sn` a number, never `"initSegment"`. Only `response.url`, the init's
  URL, says which load failed. (2) `stopLoad` aborts an init in flight, and the abort's rejection reaches that
  same handler a microtask later. If `startLoad` ran in between, the state is no longer `STOPPED`, so the
  handler calls `fragmentLoader.abort()`, aborting the chunk the restart just began. Loading it again calls
  `_loadInitSegment`, which aborts the init the restart asked for, and that init's failure aborts the chunk in
  turn, so the init never arrives while the server takes longer than a tick to answer it.
- **What we do:** `skipChunksNotMade` (`web/packages/player/src/skip-unmade.ts`) tells an init's failure by its
  response's URL against the chunk's `initSegment.url` (`isInitsLoad`) and leaves it to hls.js. A step-over
  starts loading again through `loadAgainFrom` (`abr-controller.ts`), whose `startLoad` waits for the rebuilt
  media source to attach, after the aborted loads have finished. The core also no longer refuses an init
  because a chunk is given up (`Service.Want`, `internal/core/chunks/files.go`).
- **Evidence:** [staging] 2026-11-16, file 17137, the steps above. [source] hls.js 1.7.3
  `base-stream-controller.ts` and `loader/fragment-loader.ts` (`response: { url, ...response }`).
  **[web]** searched 2026-11-16: no hls.js issue names either.

### hls.js's `mainForwardBufferInfo` can say tens of seconds loaded ahead while the video holds none

- **Technology:** hls.js 1.7.3, `hls.mainForwardBufferInfo`, headless Chrome on Linux.
- **Symptom:** a minute into an outage, every load failing, the video stood at 67.96 s with what it held,
  picture and sound, ending at 68.01 s, and `mainForwardBufferInfo.len` read 33.9 s, steady for as long as it
  stood. D266's rule that a video standing still with 4 s held ahead cannot keep up with its decoder took the
  top quality for unplayable, gave it up for the rest of the playback and rebuilt its decoding.
- **Cause:** not established. `mainForwardBufferInfo` measures the picture's buffer alone where the sound is
  in its own group, from hls.js's `playhead`, which is its load position rather than the video's whenever
  hls.js holds that it has not loaded enough to start (`base-stream-controller.ts`, `getFwdBufferInfo`,
  `playhead`, `getLoadPosition`) [source]. Which of these gave 33.9 s here was not traced.
- **What we do:** D266's judgement reads how far ahead the video holds what it plays from the element's own
  `buffered` (`loadedAheadOf`, `web/packages/player/src/abr-choice.ts`), the lower of that and hls.js's
  figure, and counts its standing still only with at least 1 s of it held ahead and its loads arriving
  (`StandingStill`, `web/packages/player/src/abr-video.ts`).
- **Evidence:** [measured] 2026-10-29, real hls.js and our player in headless Chrome against a local ladder
  whose loads all failed for 70 s: the controller's own reading, 33.896 s, logged at each look while the
  video stood at 67.96 s, and the quality given up 6 s after it stood. **[web]** not searched: the session's
  search budget was spent.


### hls.js leaves a hole a flush made

- **Technology:** hls.js 1.7.3's gap controller, in Silk on a Fire TV (AFTSSS, 2026-11-11).
- **Symptom:** /play/1504 at 1080p, about 200 s in: Silk refused a 21 MB chunk (bufferFullError,
  "cannot free space"), hls.js flushed, and the video stood at 200.66 s with its next picture at
  200.78 s, asked to play, for good, until the page closed.
- **Cause:** **[source]** `gap-controller.ts`: `_trySkipBufferHole`, which steps a hole of any width,
  runs only where the fragment tracker still has a piece appended at the position
  (`appendedFragAtPosition`), and the flush had taken it; the nudge that remains needs the next
  range within `maxBufferHole` (0.1 s) or a tracked piece at the position (`adjacentTraversal`), and
  0.12 s was neither. So nothing moved it. **[web]** No report of exactly this was found.
- **What we do:** the player steps a video standing still in a hole of at most 1 s, asked to play
  and not seeking, over it after a second (`stepOverHoles`, `web/packages/player/src/holes.ts`,
  VQ298); the heavy chunk itself is now cut smaller (the 11-22 batch's item 9).
- **Evidence:** the core's log of the owner's Fire TV, staging, 2026-11-11 12:42 UTC.

### hls.js never ends a stream with a hole behind the playhead

- **Symptom:** an episode (file 5674) stood at 1299.967 of 1300.056 s, playing, `ended` false, with
  all of it loaded; the media source stayed `open`, Up next showed no count and no next episode came (the
  Fire TV, VQ69, 2026-11-02).
- **Cause:** `base-stream-controller.ts` `_streamEnded` (1.7.3, and master at 1.7.4): with `maxBufferHole` set
  and more than one buffered range, it re-measures the buffer from the merged range's *start*
  (`BufferHelper.bufferedInfo(ranges, bufferInfo.start, 0)`), not from the playhead, and with no hole allowed.
  A hole anywhere in the back buffer then reads as "a second buffered range" short of the edge, so it never
  sends `BUFFER_EOS`, and the browser holds back the last frame or two until `endOfStream()`. Here the hole
  was 84 ms of video at 1280.784–1280.868, where chunk 230 began a frame or two after 229 ended (the node's
  fault, filed separately); `fragmentTracker.isEndListAppended("main")` was true, the stream controller IDLE.
- **What we do:** `endAtTheLastFrame` (`web/packages/player/src/end-of-stream.ts`), in both hls.js players,
  triggers hls.js's own `BUFFER_EOS` (no type: every track, then the source) when the video, asked to play,
  seeking or not (hls.js's nudge of the stalled video is a seek that never completes), has stood still for a 500 ms look within 0.5 s of the end of what is loaded, and that reaches within 0.5 s
  of a non-live playlist's edge.
- **Evidence:** [measured] 2026-11-02 on the stick over CDP: the state above, then
  `hls.trigger("hlsBufferEos", {})` by hand gave `ended` at once, the Up next count ran and 5675 played.
  **[web]** no report of this exact check found; near ones: [hls.js#5631](https://github.com/video-dev/hls.js/issues/5631)
  (Chrome stalls after a ~0.07 s gap), [#4975](https://github.com/video-dev/hls.js/issues/4975),
  [#6331](https://github.com/video-dev/hls.js/issues/6331) (checked 2026-11-02).

### On a switch of quality, hls.js loads again the chunk the buffer ends in, however near its end

- **Technology:** hls.js 1.7.3, `fragment-finders.ts` (`findFragmentByPTS`, `fragmentWithinToleranceTest`),
  `base-stream-controller.ts` (`getFragmentAtPosition`).
- **Symptom:** on a Fire TV, a step-down gave chunk 40 a lower quality; its picture ended at 200.77 s in the
  buffer, where the playlist put its end at 200.784. At the next switch up, hls.js asked for chunk 40 again at
  the higher quality, 22.8 MB over a picture already held, and play stalled 6.7 s soon after (file 1504,
  2026-11-15).
- **Cause:** `findFragmentByPTS` takes the chunk after the one it last buffered (`fragPrevious`) only on that
  one's own quality: there within the 0.25 s `maxFragLookUpTolerance`, and else its search finds the chunk it
  last loaded and it takes the one after. On another quality the shortcut is skipped and it searches that
  quality's chunks, whose test first accepts an exact match with no tolerance (`start <= bufferEnd < end`),
  so a buffer ending even 14 ms short of a chunk's playlist end lies in that chunk. The fragment tracker keys
  chunks by quality, so the copy held at the lower one does not count as loaded, and it is loaded again
  [source]. A chunk just after the buffer's end also passes the test within the tolerance, so which of the two
  the bisection returns depends on where it lands [source; the measured switch took the held chunk].
- **What we do:** the stream controller's choice of the next chunk (its `getNextFragment`) is wrapped so a chunk
  its fragment tracker holds buffered whole at another quality gives the one after it, at the quality it loads
  (`loadsNoChunkAgain`, `web/packages/player/src/no-chunk-again.ts`, D503 §4); the step-down judges that next
  chunk (`nextChunkOf`, `web/packages/player/src/picture-room.ts`, D464 §3).
- **Evidence:** [measured] 2026-11-15, the Fire TV over remote debugging, hls.js's own events: chunk 40 asked
  at level 5 at 190.42 (190.357–200.784) after level 4's buffered to 200.77. [source] hls.js 1.7.3 as above.
  **[web]** no report of this case found (searched 2026-11-15); near ones: [PR
  #5013](https://github.com/video-dev/hls.js/pull/5013) (a loop re-trying a loaded fragment with no tolerance),
  and a maintainer's "does not reload media that is already buffered" ([discussion
  #5217](https://github.com/video-dev/hls.js/discussions/5217)), which holds on one quality only.

---

## WebRTC


### Chrome and Safari use RED only when it is listed first

- **Cause:** [source] libwebrtc generates RED but places it after Opus.
- **What we do:** `setCodecPreferences` with RED first.
  `web/packages/sdk/src/together-voice-codec.ts:73-86`; `together-voice-browser.ts:114-128`.
- **Evidence:** D262 §3; `research/voice-bad-links.md` §3 "RED".
  **[web]** [webrtcHacks, "RED: Improving Audio Quality with
  Redundancy"](https://webrtchacks.com/red-improving-audio-quality-with-redundancy/) (the libwebrtc author):
  RED is not enabled by default because of its bandwidth cost; to use it, put it before Opus with
  `setCodecPreferences` or SDP munging. This is by design, not a bug. [Mozilla bug
  1801367](https://bugzilla.mozilla.org/show_bug.cgi?id=1801367) (comment 0) shows Chrome, Edge and Safari
  offering RED second, right after Opus, and its 2026-06-18 patch for Firefox keeps the same "enabled only if
  listed before Opus" rule (checked 2026-10-08).


### No browser API caps the jitter buffer: `jitterBufferTarget` is a floor, not a ceiling

- **Symptom:** voice arrived about 1.1 s late under the emulated congested link, about 0.9 s of it in NetEQ.
  Signal caps NetEQ at 500 ms; a web page cannot.
- **What we do:** remove the jitter instead. The film is paced server-side and capped at half the link while
  voice is live (D262 §2; `internal/platform/pacing`).
- **Evidence:** D262; `research/voice-bad-links.md` §3 [measured + source].
  **[web]** [w3c/webrtc-extensions#199](https://github.com/w3c/webrtc-extensions/issues/199), "Add
  jitterBufferMaximumDelay attribute to RTCRtpReceiver" (2024-02-09): states that `jitterBufferTarget` sets
  only a minimum and the upper bound is not controllable from the page; closed, and no maximum exists in the
  spec (checked 2026-10-08).


### `networkPriority` (DSCP) exists in Chrome and Safari but not Firefox, and `setParameters` may refuse it

- **What we do:** set both priorities and swallow a rejection.
  `web/packages/sdk/src/together-voice-browser.ts:130-143`.
- **Evidence:** D262 §3; `research/voice-bad-links.md` §3. This is a capability difference.
  **[web]** [Mozilla bug 1249575](https://bugzilla.mozilla.org/show_bug.cgi?id=1249575), "Enable dscp support
  for WebRTC": NEW since 2016, no patch (checked 2026-10-08). No public report found of Chrome or Safari
  rejecting it (searched GitHub and Bugzilla, 2026-10-08).


### mDNS-obfuscated host candidates cannot be resolved inside a container

- **Symptom:** two pages in the test container cannot call each other.
- **What we do:** Chromium gets `--disable-features=WebRtcHideLocalIpsWithMdns`, and Firefox gets
  `media.peerconnection.ice.obfuscate_host_addresses=false`. `web/e2e/browsers.ts:3-19`.
- **Evidence:** D252 §3. This is an environment limitation.
  **[web]** [draft-ietf-mmusic-mdns-ice-candidates
  §3.2.1](https://datatracker.ietf.org/doc/html/draft-ietf-mmusic-mdns-ice-candidates): an mDNS candidate that
  does not resolve is ignored, so when both peers obfuscate and multicast does not reach, neither has a host
  candidate for the other and only peer-reflexive learning (which needs one side's address) or STUN/TURN
  candidates remain. No browser bug tracks it: it is the design working as specified (searched Bugzilla and
  GitHub, 2026-10-08).

### pion waits 5 s for each STUN server while gathering, and a family with no way out never answers

- **Symptom:** on staging every offer through the discovery was refused with "gather the core's
  candidates: context deadline exceeded", and a phone with no direct path could not reach the core.
- **What we do:** `rtcapi` sets pion's STUN gather timeout to 2 s (`stunGatherTimeout`), well within
  the 5 s an answer waits for its candidates. `TestUseICEServers_AStunServerThatNeverAnswersDoesNotSinkTheAnswer`.
  Since 2026-10-23 an answer goes `gatherAfterReflexive` (300 ms) after the core's first
  server-reflexive or relayed candidate rather than waiting gathering out: every answer on staging
  took 2.1 s for the 2 s. `TestAnswer_GoesSoonAfterTheCoresPublicAddressNotWhenGatheringEnds`.
- **Evidence:** staging, 2026-10-14. pion/ice v4.4.7 `agent_config.go`: `defaultSTUNGatherTimeout = 5 *
  time.Second`; gathering completes only once every server-reflexive attempt has answered or timed
  out. The core's container had an IPv6 default route to Docker's bridge and no IPv6 beyond its
  host, so the IPv6 binding to the STUN server never came back, and gathering took the answer's
  whole 5 s. pion's `SettingEngine.SetSTUNGatherTimeout` is the knob.

### pion/webrtc before v4.2.28 races `GetStats` against `Close`

- **Technology:** pion/webrtc v4 (seen in v4.2.23).
- **Symptom:** CI's race detector failed six `rtcapi` tests at once, each "race detected during
  execution of test", with one race reported: a write in `PeerConnection.close` and a read in
  `PeerConnection.GetStats`.
- **Cause:** `GetStats` read the connection's `statsGetter` field after letting its lock go, and
  `close` cleared the field under no lock. Here the reader is the connected callback's `GetStats`
  (`rtcapi.go`, `open`), on pion's own goroutine, and the writer `Server.Close`. It needs a
  connection to connect just as the server closes, so it is rare.
- **What we do:** pion/webrtc is v4.2.29; from v4.2.28 both sides hold the lock ("Synchronize
  access to the stats getter"). No lock of our own: it would cover our calls alone.
- **Evidence:** **[measured]** CI's `make check-everything`, 2026-12-05 11:21 UTC. **[source]**
  pion/webrtc `peerconnection.go`, v4.2.23 against v4.2.28.

### A browser's ICE gathering completes some forty seconds after its useful candidates

- **Symptom:** a realm sign-in at staging's discovery took 28.5 s. The browser sent each of its two
  offers 10 s after it was ready to (`connectTimeoutMs`), so each connection waited out the cap.
- **What we do:** the page sends its offer `gatherAfterReflexiveMs` (1 s) after its first
  server-reflexive or relayed candidate, or when gathering completes, whichever is first
  (`web/packages/sdk/src/rtc-connect.ts`, `gathered`). A connection that takes over
  `slowConnectMs` reports its gathering, answer and connecting times to the core's log.
- **Evidence:** staging, 2026-10-23, headless Chromium in the sandbox with
  `stun:stun.cloudflare.com:3478`: the host candidate came after 11 ms and the server-reflexive one
  after 32 ms, and `iceGatheringState` became `complete` after 39.9 s. Gathering completes only when
  every STUN attempt has answered or given up, and one on an interface or family with no way out
  retries for some forty seconds (RFC 5389's seven retransmissions). The core's own pion has the
  same rule, which `stunGatherTimeout` bounds (above).

### A phone on Wi-Fi gathers more than ten ICE candidates

- **Symptom:** a phone on home Wi-Fi got "Can't reach the server from this network" over WebRTC,
  while on mobile data it connected; the discovery logged "refused a client's offer … 11
  candidates; at most 10".
- **What we do:** the page sends an offer through a discovery with only the candidates a core
  outside its network can use, at most ten, relayed and UDP ones first
  (`web/packages/sdk/src/relayed-offer.ts`), so the cap the core and the discovery keep (the
  protocol's §2.5, S16) holds.
- **Evidence:** staging, 2026-10-14, Chrome on Android. The offer's lines were not logged, so which
  candidates made the eleven is not known; a browser gathers one per address and protocol, and a
  Wi-Fi interface holds an IPv4 address and several IPv6 ones (stable and temporary) where mobile
  data holds fewer, and a page granted the microphone gets real host addresses rather than mDNS
  names.

### Chrome reads a WebRTC connection through a 64 KiB socket buffer unless it has a video m-line

- **Symptom:** a data channel from the core to Chrome stalled above about 80 Mb/s: Chrome's socket
  dropped packets (the kernel's `UdpRcvbufErrors`, about 3.7k per 32 MiB load at 5 ms round trip
  even with the core paced), SCTP took each drop for congestion and halved its window, and a
  connection carried 54–75 Mb/s on a link that holds far more.
- **Cause:** Chromium opens every WebRTC UDP socket with a 64 KiB receive buffer
  (`kUdpRecvSocketBufferSize`, `services/network/p2p/socket_udp.cc`; the kernel shows it doubled,
  `rb131072`), about 50 packets. Only a video receive channel raises it, to
  `kVideoRtpRecvBufferSize` (1 MiB since WebRTC's 2024-02 change, capped by the OS's `rmem_max`),
  and a data channel alone has none. This is documented behaviour used for a side effect, not a bug.
- **What we do:** every offer the web client makes carries a video transceiver that only receives
  (`web/packages/sdk/src/rtc-connect.ts`, `offerWith`); the core answers it sendonly with VP8 alone
  and never sends a track (`internal/core/rtcapi/video.go`,
  `TestVideo_AClientsVideoLineIsAnsweredAndNothingSentOnIt`). With the core's pacing, Chrome's
  drops at 5 ms went from about 3.7k to 0 and a connection from 54–75 to about 200 Mb/s (D397).
- **Evidence:** **[measured]** headless Chromium against a pion sender over a veth link with netem,
  2026-10-28 and 2026-11-01 ([webrtc-throughput-review-2026-10-28.md](design/research/webrtc-throughput-review-2026-10-28.md)
  §2, §4.2, §4.5); Chrome's socket showed `rb425984` with the m-line, the 1 MiB request capped by
  the sandbox's `rmem_max`. **[source]** Chromium's
  [`socket_udp.cc`](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/services/network/p2p/socket_udp.cc),
  WebRTC's [`webrtc_video_engine.cc`](https://webrtc.googlesource.com/src/+/refs/heads/main/media/engine/webrtc_video_engine.cc)
  ("Set the RTP recv/send buffer to a bigger size"). **[web]** WebRTC commit
  [2514dd7a](https://webrtc.googlesource.com/src/+/2514dd7a20f187ce230e0d00a24b5fd33d29e0f2)
  (2024-02-27), "Increase WebRTC default receive buffer size to 1MB", from 256 kB, "to reduce packet
  loss at very high or bursty receive rates": for media, not data channels. A search for anyone
  else using a video m-line to grow a data channel's buffer found nobody (2026-11-01); Fire OS's
  `rmem_max`, which bounds the gain on a TV, is unknown.

### Chrome writes a=fingerprint in every m-line, Firefox once for the session

- **Symptom:** with the video m-line (D397), every Chromium page in the browser tier failed to
  connect through a discovery, waiting for "requests now go over WebRTC"; the core logged "discovery:
  an offer was refused … 2 fingerprints; exactly one is taken". Firefox connected.
- **Cause:** Chrome writes its DTLS certificate's `a=fingerprint` in each media section, so an offer
  with a data channel and a video m-line carries the same line twice. Firefox writes it once, at the
  session level. The core's check of an offer a discovery passed on counted the lines and took only
  one, against a discovery adding a second (the security audit's A9).
- **What we do:** the check takes the fingerprint repeated in any number of m-lines when every copy
  is the same, and still refuses two different ones (`internal/core/rtcapi/relayed.go`,
  `checkRelayedOffer`; `TestCheckRelayedOffer_TakesTheSameFingerprintInEveryMediaSection`).
- **Evidence:** **[measured]** the browser tier, 2026-11-01: `through-discovery*.spec.ts` failed in
  Chromium alone with the m-line, passed with it reverted, and passes with the check changed.

### pion's UDP mux on every address gives several host candidates one socket, and a connection never chooses a pair

- **Symptom:** Firefox 158 on a Linux laptop never signed in to the production core: "can't reach the
  server from this network", while Chromium on the same laptop did. A capture on the NAS showed STUN
  checks succeed both ways over IPv6 and no DTLS packet at all; the core closed the connection as "did
  not connect in time", its pair list showing the same remote port succeeded from one local address and
  failed from another.
- **Cause:** [source] pion ice v4.4.7's `UDPMuxDefault`, listening on an unspecified address, names
  every local address (`GetListenAddresses`, without the agent's IP filter), and
  `gatherCandidatesLocalUDPMux` makes a host candidate at each, plus every address-rewrite one, all
  taking the one `udpMuxedConn` the mux keeps per ufrag and family (`GetConn`). Each candidate runs its
  own read loop on it, so a check is credited to whichever reads first. The core, answering and so the
  DTLS client, never had a coherent pair to start DTLS on. pion warns that a `UDPMuxDefault` should
  not listen on an unspecified address (`NewMultiUDPMuxFromPort` instead); no report of the race
  itself was found (searched 2026-11-07).
- **What we do:** the mux is wrapped to name one address of each family, neither loopback nor
  link-local where there is one, and the house's address replaces the container's IPv4 one (D441).
  `internal/core/rtcapi/rtcapi.go` (`onePerFamily`, `ListenLAN`).
- **Evidence:** D441; VQ283. **[web]** [pion/ice multiplexing
  guide](https://www.mintlify.com/pion/ice/guides/multiplexing) (wildcard binding: use
  `NewMultiUDPMuxFromPort`).


### Chromium ends a connection with DTLS close_notify and no SCTP ABORT, and pion then closes the whole peer connection

- **Symptom:** the core's "rtc connection ended" line read zero for every SCTP figure (bytes,
  window, round trip) when a Chromium page closed its connection.
- **Cause:** Chromium closing a peer connection sends a DTLS close_notify and no SCTP ABORT. pion
  closes the whole peer connection on a DTLS close_notify (`peerconnection.go`, "Closing
  PeerConnection from DTLS CloseNotify"), which drops the SCTP association, and its figures with
  it, before anything reads them. `SettingEngine.DisableCloseByDTLS(true)` stops it, leaving the
  end to ICE or to the application.
- **What we do:** `rtcapi` sets `DisableCloseByDTLS(true)` and closes a connection itself as its SCTP
  ends, after logging its figures (`internal/core/rtcapi/ended.go`,
  `TestEnded_AConnectionLogsItsSCTPFiguresAsItEnds`; D397).
- **Evidence:** **[measured]** headless Chromium against a bench core, 2026-11-01: zeros before, and
  `bytesSent=37739624 cwndBytes=1191 srttMs=29.3` at 20 ms after. **[source]** pion/webrtc v4.2.23
  `peerconnection.go` (`internalOnCloseHandler`) and `settingengine.go` ("Setting this to true will
  keep the connection open when dtls transport is closed and relies on the ice failed state").
  **[web]** [w3c/webrtc-pc#3053](https://lists.w3.org/Archives/Public/public-webrtc-logs/2025Jun/0036.html)
  (2025-06), as search summarised it: "You can not move the peer connection to closed as a result of
  receiving a DTLS close alert", which pion's default does. [ex_webrtc v0.15.0](https://github.com/elixir-webrtc/ex_webrtc/releases/tag/v0.15.0)
  met the same alert as "immediate DTLS state change to failed" and changed it; [GStreamer
  webrtcbin #1539](https://gitlab.freedesktop.org/gstreamer/gst-plugins-bad/-/issues/1539) saw
  Chrome's close arrive only as a DTLS close, with no connection-state change (checked 2026-11-01).

### pion's SCTP backs its resends off to 60 s and narrows its window to one packet, so on a lossy link it goes quiet past the page's 40 s

- **Symptom:** on a train's Wi-Fi, a round trip of 100–200 ms, every connection from the owner's
  phone carried about 25 KB in about 50 s and ended with `cwndBytes=1191`, one packet; the page gave
  each up, and playback stopped and would not load again. Other sites, YouTube among them, loaded
  slowly.
- **Cause:** **[source]** pion/sctp v1.12.0 doubles its resend timeout at each T3-rtx expiry up to
  `defaultRTOMax`, 60 s (`rtx_timer.go`, `calculateNextTimeout`), from a floor of 1 s (`rtoMin`), so
  lost resends go at 1, 3, 7, 15, 31 and 63 s: past the page's `silentAtMostMs` (40 s,
  `web/packages/sdk`'s `rtc-request.ts`). At each expiry it sets `cwnd` to one MTU, 1191 bytes from
  pion/webrtc (`constants.go`, `sctpOutboundMTU`), as RFC 4960 §7.2.3 asks (`association.go`,
  `onRetransmissionTimeout`), and on a link that loses most full-size packets it stays there.
  `SettingEngine.SetSCTPRTOMax` caps the backoff (and the measured RTO); `SetSCTPMinCwnd` floors every
  window pion sets (`setCWND`), the one after a timeout included.
- **What we do:** `rtcapi` caps the resend wait at 3 s (`sctpResendCeiling`) and floors the window at
  four packets (`sctpLeastWindowBytes`). `TestSettings_AResponseOverALossyLinkArrivesBeforeThePageGivesUp`
  runs two pion peers over pion's virtual network (`transport/v5/vnet`, a chunk filter dropping the
  core's full-size datagrams for 32 s) inside a `testing/synctest` bubble, so the 40 s pass in
  milliseconds; `TestSettings_PionsOwnGoQuietOverALossyLinkPastThePagesLimit` shows pion's own
  settings miss the 40 s with a one-packet window. `vnet.NewRouter` panics with no `LoggerFactory`, and `vnet` counts MAC addresses in a package
  variable it does not lock (`net.go`, `newMACAddress`), so two tests making virtual networks at once
  race: the tests do not run in parallel. Closing the two peers at once hung the bubble now and then
  for good (**[measured]** one run in six, 2026-11-13): when the other side's ABORT, or pion's own
  close on a DTLS close_notify, has already ended an association's write loop, pion/sctp's `Abort`
  waits out two 200 ms timers (`association.go`, `flushTimeout`) inside `SCTPTransport.Stop`, which
  holds the transport's lock, while the goroutine that accepted data channels blocks on that lock to
  report the close (pion/webrtc v4.2.23 `sctptransport.go`, `acceptDataChannels` → `onClose`). A
  goroutine waiting on a `sync.Mutex` is not durably blocked, so the bubble never idles, its clock
  never moves and no timer in it fires, the test's own bounds included. The tests turn off
  close-by-DTLS on both peers, close the client, wait for the core's `SCTPTransport.OnClose` before
  closing it, and close with `GracefulClose`, which waits for pion's goroutines: the bubble's clock
  stops once the test's own goroutine returns, so a goroutine still waiting on a timer then fails it
  as a deadlock.
- **Evidence:** the core's log, the owner's train, 2026-11-13 (VQ316). **[source]** libwebrtc caps
  Chrome's own backoff at 3 s: `media/sctp/dcsctp_transport.cc`, `kMaxTimerBackoffDuration =
  DurationMs(3000)`, "When there is packet loss for a long time, the SCTP retry timers will use
  exponential backoff, which can grow to very long durations and when the connection recovers, it
  may take a long time to reach the new backoff duration" ([source](https://webrtc.googlesource.com/src/+/main/media/sctp/dcsctp_transport.cc),
  [the change](https://webrtc.googlesource.com/src/+/cebbff7f5851b6a1cf0552b60cba311c64abea89%5E%21/));
  dcsctp's least window on a loss SACKs show is four MTUs (`net/dcsctp/public/dcsctp_options.h`,
  `cwnd_mtus_min = 4`), one after a timeout ([source](https://webrtc.googlesource.com/src/+/main/net/dcsctp/public/dcsctp_options.h);
  checked 2026-11-13).

### macOS's temporary IPv6 address renewed on a Wi-Fi rejoin kills every WebRTC connection on the old address

- **Technology:** macOS IPv6 privacy addresses (RFC 8981) under Chrome's WebRTC; the core's pion.
- **Symptom:** on the owner's Mac, on a flaky Wi-Fi, both of the page's connections to the core, direct
  over IPv6 (the Mac's candidate `prflx`), died together 11 times in 7 hours: the core logged `ice failed:
  the browser stopped answering` with `t3Timeouts=9`, its window at one MTU and a 290-byte answer still
  buffered 17 s later; the page took each as gone after 5000 ms disconnected and connected again within
  half a second, but posters stuck for seconds and a video never started until a reload.
- **Cause:** each rejoin gave the Mac a new temporary address in the same /64 (a new interface id), which
  macOS uses for every new flow; the connection's selected pair still named the old one, which no longer
  answered, and a browser restarts no connection's ICE by itself: it marks it `disconnected` and, some
  25 s later, `failed`. Only the page's `restartIce()` and a new offer gather on the new address.
- **What we do:** a page's connection that goes `disconnected` restarts its ICE at once
  (`web/packages/sdk/src/rtc-restart.ts`, `watchGone` in `rtc-peer.ts`): its new offer goes through the
  signaller it was made by, and the core, which knows it by its DTLS fingerprint and SDP session id,
  restarts that connection's ICE (`internal/core/rtcapi/restart.go`), its DTLS, SCTP, channels and
  requests carrying on. A restart that fails, or does not connect within 5 s of the answer, while the
  connection is still not connected, takes it as gone and a new one is made as before. Restarting on a flap
  that came back by itself costs nothing. `rtc-restart.test.ts`;
  `TestRestart_AReOfferRestartsItsConnectionsICEAndItsRequestsCarryOn`; VQ631.
- **Evidence:** **[owner]** 2026-12-31, the owner's Mac, Chrome, home network, `path=directIpv6`.
  **[web]** No report found of this exact symptom. Apple Platform Security, "Wi-Fi privacy": temporary
  addresses are used by default for new connections. A 2015 NANOG thread ("Question re session hijacking
  in dual stack environments w/MacOS") reports Macs dropping IPv6 sessions as privacy extensions retire an
  address, worked around with `net.inet6.ip6.use_tempaddr=0`. [Mozilla bug
  1661059](https://bugzilla.mozilla.org/show_bug.cgi?id=1661059): Firefox's ICE chose the Mac's temporary
  IPv6 address. Philipp Hancke's ["ICE restarts"](https://medium.com/@fippo/ice-restarts-5d759caceda6) and
  Mozilla's WebRTC blog: the application restarts ICE, on `disconnected` or a moment after; [Mozilla bug
  1525802](https://bugzilla.mozilla.org/show_bug.cgi?id=1525802): an ICE restart invoked twice in Firefox
  failed (searched 2026-12-31).

### A page without the microphone gives only `.local` host candidates in Chrome and Safari, addresses in Firefox

- **Symptom:** the browser check's trial (same-network.md §3.7, 2026-12-28, staging, the owner's
  devices on one Wi-Fi): with no ICE servers, Chrome on a Mac and on Linux and Safari on a Mac gave
  only `.local` host candidates; Firefox on the same Mac gave its private IPv4 and public IPv6
  addresses. Chrome on Android gave its addresses. Once the microphone was allowed, Chrome and
  Safari gave their private IPv4 and public IPv6 addresses too. Every pair on the Wi-Fi opened its data channel all the same, in 0.1 to 1.2 s, the
  `.local` names resolving on the network; no pair between Wi-Fi and mobile data opened in 30 s.
- **Cause:** [web] the mDNS host candidate obfuscation of the WebRTC IP handling rules (RFC 8828
  mode 2 and the mDNS draft), lifted where the page holds a capture permission.
- **Also:** Chrome on Android on mobile data offered a private IPv4 host candidate (the carrier's
  own network), so a private address in a candidate does not show two devices share a network; only
  a connection opening does.
- **What we do:** nothing: the browser check this trial was for was not built (D875 §18,
  same-network.md §3.7).
- **Evidence:** the staging core's log, events `localCheckTrial`, 2026-12-28 (VQ620).

### Safari on a Mac refuses the microphone once the page's audio session is "playback"

- **Symptom:** the trial's Allow microphone on Safari 26 on a Mac failed with "InvalidStateError:
  AudioSession category is not compatible with audio capture." (the staging core's log, 2026-12-28).
- **Cause:** the page sets `navigator.audioSession.type = "playback"`
  (`web/packages/sdk/src/page-audio.ts`), a category that cannot capture.
- **What we do:** the trial, since removed, set the page's audio to `"auto"` (`setPageAudio`,
  `web/packages/sdk/src/page-audio.ts`) before it asked, and back to `"playback"` as it left;
  with that, Safari allowed the microphone. Anything that asks for the microphone on such a page
  must do the same.
- **Evidence:** the staging core's log, 2026-12-28: the refusal, then, after the fix, Safari's
  results with `hasMicrophone: true` (VQ620).

---

---

## FFmpeg, x265/x264, codecs and containers


### x265 makes every keyframe after the first a CRA (open GOP)

This is the encoder half of 1.1. It is listed so the FFmpeg/x265 group is complete. Evidence: D266.
- **Evidence:** **[web]** [x265 CLI docs](https://x265.readthedocs.io/en/master/cli.html): `--open-gop` "allow
  I-slices to be non-IDR", default enabled, so this is documented default behaviour, not a bug (checked
  2026-10-08). **Better workaround:** for pictures we encode ourselves, `-x265-params open-gop=0` makes every
  keyframe an IDR, and libx265's `-forced-idr 1` ([FFmpeg codecs docs](https://ffmpeg.org/ffmpeg-codecs.html))
  makes forced keyframes IDR; copied pictures keep their CRAs.


### The `segment` muxer misses a keyframe a hair before the cut time (10.009999 against 10.010)

- **What we do:** a copied picture is cut 50 ms early (as Kyoo's `hls_time_delta 0.05`).
  `internal/node/chunks/arguments.go:14-18,49-62`.
- **Evidence:** `research/slow-links.md` §10 [measured 2026-10-05]; test
  `TestArguments_ReadTheRunsChunksAndCutAtEachAndAtTheEnd`.
  **[web]** [FFmpeg formats docs, segment muxer](https://ffmpeg.org/ffmpeg-formats.html): documents exactly
  this, "key frame times ... may not be set accurately because of rounding issues", and offers
  `segment_time_delta` (a keyframe starts a segment if PTS >= start_time - time_delta). Related: [FFmpeg
  ticket 9523](https://trac.ffmpeg.org/ticket/9523), "segment_times splits at I-frames that are not
  keyframes": open (checked 2026-10-08). **Better workaround:** `-segment_time_delta 0.05` is the muxer's own
  flag for our 50 ms early cut, so the cut times could stay exact.


### The `segment` muxer repeats each picture once a tick of an encoder given the source's time base

- **Symptom:** an encode with `-enc_time_base:v demux` (or `-1`), cut by the `segment` muxer, ran
  at full CPU and wrote thousands of pictures for each one of the film: an MPEG-TS source 129,727
  for 1.44 s of film in 60 s, FFmpeg logging `*** 3753 dup!` at each picture; an MP4 source
  48,000 a 2 s chunk; a Matroska source 2,000 a chunk, which plays and so passes unseen.
- **Cause:** `-fps_mode auto` picks a constant frame rate for a muxer without
  `AVFMT_VARIABLE_FPS`, and `segment` has none, though the MP4 it writes into would take any. A
  constant frame rate fills every tick of the encoder's time base: the demuxer's 1/90000 is 3,750
  ticks a picture at 24 fps. Writing straight to an `.mp4`, auto picks a variable rate (96
  pictures in 547 ms).
- **What we do:** every encoded rung adds `-fps_mode:v vfr` beside `-enc_time_base:v demux`, so
  its MP4 track counts in the copied picture's timescale, each picture once.
  `internal/node/chunks/arguments.go`, `encodeTimeBase`.
- **Evidence:** measured 2026-11-13 on the pinned FFmpeg 8.1.3, synthetic lavfi films
  (design/plans/navigation-and-widgets-answers-2026-10-27.md, the 11-25 batch's item 5); tests
  `TestArguments_EncodeAQualityInItsSourcesTimeBase`,
  `TestMake_TwoRunsChunksJoinIntoOneStreamAtTheFilmsTimes` (integration tier).

### An input seek at a keyframe of a Matroska film lands on the keyframe before it

- **Symptom:** a copied picture's run asked to start at a keyframe began one keyframe early, and
  every chunk of the run held the chunk before it, retimed to its own place: the owner's film jumped
  back and repeated, and its store had chunks that overlapped (picture chunk 38 held 10.43 s where
  its chunk is 9.30 s; staging, 2026-10-08). Only a stream copy shows it: a decode trims to the seek
  exactly.
- **Cause:** `fftools/ffmpeg_demux.c` moves an input `-ss` 3/23 s (130 ms) earlier for a format
  without `AVFMT_SEEK_TO_PTS`, Matroska, AVI and MPEG-TS among them (MP4 has it), when any stream
  has B-frame delay, and the demuxer then lands on the keyframe at or before that. A seek exactly at
  a keyframe so lands on the one before it.
- **What we do:** a copied picture's run seeks 50 ms before its first keyframe, onto it or one
  before it, and the copy drops every packet until a keyframe shown at or after the seek
  (`-copypriorss:v 0`; D500 §1, `internal/node/chunks/arguments.go`), so it begins at its own keyframe
  wherever the demuxer lands; the muxer's cut times stay relative to that keyframe, where the copy
  begins (`-avoid_negative_ts make_zero`). Until D500 §1 it seeked midway to the next keyframe, as
  the core said (the wire's `PictureSeekMs`, retired at protocol 64), which an AVI whose index marks
  every frame a keyframe cannot use (below). The node also refuses a raw file whose listed span is not its chunk's
  (`internal/node/chunks/listed.go`), which a whole run begun early passes when chunks are as long as
  the stretches between keyframes.
- **Evidence:** **[measured]** on the owner's film with the pinned FFmpeg 8.1.2: `-ss 388.930`, a
  keyframe, wrote 378.503–388.930 as the run's first file; `-ss 391.078`, midway, wrote the grid's
  chunks. `TestMake_TwoRunsChunksJoinIntoOneStreamAtTheFilmsTimes` compares a Matroska copy's
  packets with the film's, and fails without the seek. **[source]**
  [ffmpeg_demux.c](https://github.com/FFmpeg/FFmpeg/blob/release/8.0/fftools/ffmpeg_demux.c)
  (`dts_heuristic`, `seek_timestamp -= 3*AV_TIME_BASE / 23`). **[web]**
  [Kyoo PR #320](https://github.com/zoriya/Kyoo/pull/320): "`-ss` seeks to the keyframe prior the
  given time ... if the given time is a keyframe, this is UB"; Kyoo's `transcoder/src/stream.go`
  seeks midway to the next keyframe for the same reason. FFmpeg's trac refuses automated search, so
  no FFmpeg ticket was checked (2026-10-08).

### An input seek into MPEG-TS lands on a frame, not a keyframe

- **Symptom:** an H.264 MPEG-TS whose only keyframe is its first failed its one copied chunk, "no
  init or no fragments": FFmpeg wrote the init and no picture (the container sweep, 2026-10-27). Any
  MPEG-TS run seeking past its first keyframe, as a Matroska run must, began at the keyframe after
  it, and the node refused its first raw file for holding the chunk after its own; a run of a
  film's last keyframe had none to begin at, and wrote nothing.
- **Cause:** the MPEG-TS demuxer has no index and seeks by `read_timestamp`, `mpegts_get_dts`,
  which answers any packet's decode time, not a keyframe's (its own comment: `/* FIXME keyframe?
  */`), so `-ss` lands on the frame at or before the time, mid-GOP. A stream copy drops what comes
  before its first keyframe, so it starts at the next one. Seeking *before* the keyframe, the copy
  starts at it, but its times then start as far after zero as the seek was before the keyframe, and
  the segment muxer's list times each raw file that much late (its cuts count from the first packet).
- **What we do:** a copied picture's run, an MPEG-TS's as any other's, seeks 50 ms before its first
  keyframe and drops what it lands on before it (`-copypriorss:v 0`; D500 §1). Until then the core
  asked an MPEG-TS film to seek midway back to the keyframe before its run's first, or to the film's
  start for its first keyframe, and said so (the wire's `IsPictureSeekBeforeKeyframe`, retired at
  protocol 64); every copied picture is written with `-avoid_negative_ts make_zero`, so its times start at its first
  keyframe whichever side the seek was (`internal/node/chunks/arguments.go`). Other demuxers seeking
  by `read_timestamp` (MPEG-PS among them) likely behave alike; unmeasured, and `decide.ContainerOf`
  names none of them.
- **Evidence:** **[measured]** with the pinned FFmpeg 8.1.2, a 12 s H.264 film with a keyframe every
  2 s, remuxed to MPEG-TS: `-ss 5 -c:v copy` wrote 144 pictures, 6 s to 12 s; `-ss 11` wrote none;
  with the only keyframe at 0, `-ss 6` and `-ss 0.131` wrote none and `-ss 0` the whole film.
  `TestMake_TwoRunsChunksJoinIntoOneStreamAtTheFilmsTimes` and
  `TestMake_AnMPEGTSWhoseOnlyKeyframeIsItsFirstIsOneChunkMadeWhole` (integration tier) make MPEG-TS
  chunks packet for packet. **[source]** `libavformat/mpegts.c`, `mpegts_get_dts`; `libavformat/seek.c`,
  `ff_gen_search`. **[web]** a search for the behaviour found only general advice that a stream copy
  starts at a keyframe (2026-10-27).

### A seek into RealMedia loses the interleaved sound's super-block it lands in

- **Symptom:** a RealMedia film with RealVideo 4 and cook stereo sound never started in Chrome: the
  player waited on sound chunk 0 (425) while the node failed every run of it, "raw 00000.mp4 holds
  0 to 1818 ms of the run, not its chunk's 0 to 3236 ms", and the core queued it again every 4.4 s
  (file 15102 on the production NAS, 2026-10-27). Where no cut fell in the hole, the run passed and its sound was
  silently moved earlier by what was lost.
- **Cause:** RealMedia carries cook (and ATRAC3, SIPR and RealAudio 28.8) interleaved in
  super-blocks of about two seconds: each packet holds a slice of each of the block's frames, so the
  demuxer decodes a block only once it has every packet, and times it by the first
  (`ff_rm_parse_packet`, `ff_rm_retrieve_cache`). A seek lands on a picture's keyframe from the
  index, partway through a block, and `rm_read_seek` resets the packets cached but not the count of
  packets gathered (`sub_packet_cnt`): the rest of that block is lost, or assembled with the next
  into noise, and at times the next block too. `-ss 0` seeks as well, to the first picture's
  keyframe, past the sound's first packet, so a run from the film's start lost its first block.
  `asetpts=PTS-STARTPTS` then moved the sound that was left to the run's start, or the hole fell
  across a cut and the segment muxer cut early.
- **What we do:** the core says a RealMedia film's cook, ATRAC3, SIPR or 28.8 sound is interleaved
  (`nodeproto.MakeChunks.IsSoundInterleaved`, set in `internal/core/chunks/job.go`); the node decodes
  such a sound from ten seconds before its run, not two, past two of the longest blocks, and trims to
  the run as for any sound, and one within ten seconds of the film's start it reads from the start
  without `-ss` (`internal/node/chunks/arguments.go`). Chunks stay cut at the source's keyframes
  (D247 §10).
- **Evidence:** **[measured]** FFmpeg 8.1.2 (fdproxy) on FFmpeg's own cook samples (fetched for
  diagnosis, never committed): `-ss 0` on a 44.1 kHz stereo cook film with 1.857 s blocks decoded
  0.08 to 1.85 s and then 3.715 s on, and its sound run listed `00000.mp4,0.000000,1.818250` against
  a cut at 3.236 s, the error seen on the production NAS; read without `-ss` it listed `0.000000,3.238934`.
  Seeking two seconds before 16.6, 20 and 24 s, its decode from there was offset and unlike a
  decode from the start; six seconds before, every one matched. A film the test writes, RealVideo 2.0
  with RealAudio 28.8 interleaved as cook is (the pinned FFmpeg encodes no interleaved RealAudio),
  loses its first 2.56 s block at `-ss 0` and the block a mid-film seek lands in:
  `TestMake_AnInterleavedRealMediaSoundIsWholeAndAtItsTimesInEveryRun` (integration tier).
  **[source]** `libavformat/rmdec.c`, `rm_read_seek`, `ff_rm_parse_packet`. **[web]** an audio
  player built on FFmpeg met cook seeking alike and decodes from before the time, counting samples
  ([FFmpegAudioKit#2](https://github.com/enefry/FFmpegAudioKit/pull/2), 2026-10-27).

### An input seek into an AVI whose index marks every frame a keyframe lands between keyframes

- **Symptom:** every copied-picture run of an AVI of H.264 without B-frames was refused at its
  bounds, "raw 00000.mp4 holds 0 to 12400 ms of the run, not its chunk 0's 0 to 10480 ms": each run
  began at the keyframe after its own, its first raw file a keyframe interval long (file 17099,
  staging, 2026-11-16). Its keyframes are where the grid says (0, 10.48, 13.32 s…).
- **Cause:** the AVI demuxer seeks by its index, `idx1`, landing on the last entry flagged
  `AVIIF_KEYFRAME` at or before the time. An index marking every frame a keyframe lands on the frame
  at the seek. A copy's packets have their key flags from H.264's parser, not the index, so they are
  the true keyframes, and the copy drops all before the first of them: from a seek past the run's
  keyframe, as the core asked for every container but MPEG-TS, it starts at the next.
- **What we do:** a copied picture's run seeks 50 ms before its first keyframe in every container and
  drops every packet until a keyframe shown at or after the seek (`-copypriorss:v 0`, an output
  option; D500 §1, `internal/node/chunks/arguments.go`); `-avoid_negative_ts make_zero` starts its
  times at that keyframe, so the muxer's cuts and list are as before. The sound is untouched.
- **Evidence:** **[measured]** with the pinned FFmpeg 8.1.3, a 20 s H.264 AVI keyframed as file 17099
  is, its index then marking every frame a keyframe: ffprobe seeks to 3, 7 and 12 s landed on frames
  that are no keyframe (on keyframes before the index was changed); `-ss 11.900`, a run from 10.48 s
  led in, began at 13.32 s and listed its first file 0 to 4.32 s, where 0 to 2.84 s is its chunk;
  `-ss 10.430 -copypriorss:v 0` began at 10.48 s and listed every chunk at its bounds.
  `TestMake_ACopiedPictureOfAnAVIIndexingEveryFrameAKeyframeStartsAtItsKeyframe` (integration tier)
  fails at the bounds without it. Without `-copypriorss:v 0`, a seek before the keyframe lands, in
  MP4 and Matroska, on the keyframe before it, where the copy then begins, and
  `TestMake_TwoRunsChunksJoinIntoOneStreamAtTheFilmsTimes` fails. **[source]**
  `fftools/ffmpeg_mux.c`, `of_streamcopy`: with `copy_prior_start` 0 a packet shown before the seek
  is dropped, and one not a keyframe is dropped until the copy has begun; `libavformat/avidec.c`,
  `avi_read_idx1` (`AVIIF_INDEX`), and `libavformat/demux.c`, where a parser's key flag replaces
  the demuxer's. Whether file 17099's own index marks every frame a keyframe is unmeasured; its
  symptom is this fixture's.

### An input seek to the start of an AVI with B-frames lands past its first keyframe and its sound's first half second

- **Symptom:** an episode of the owner's (XviD with B-frames, MP3 at 48 kHz, AVI) played its sound
  out of sync, on staging and production (the owner, 2026-11-01): measured, half a second ahead of
  its picture for its first run of chunks, up to five minutes, and in step after. Its first sound
  run had 9.5 s of sound for its 10 s.
- **Cause:** `fftools/ffmpeg_demux.c` moves an input `-ss` 3/23 s (131 ms) earlier when a stream has
  B-frame delay and the format lacks `AVFMT_SEEK_TO_PTS` (see the Matroska entry above), so `-ss 0`
  seeks to −0.13 s. The AVI demuxer, seeking before its first keyframe, lands at the second: the
  copied picture began at its keyframe of 1.32 s, decoding gave 11 grey frames, and the sound,
  interleaved half a second ahead of the picture as VirtualDub wrote it, began at its 21st MP3
  frame (0.504 s). A sound run from the film's start trims to its start and times by samples
  (`asetpts=PTS-STARTPTS`), so it moved what was left to 0: 0.504 s early, for the whole run (up to
  `ChunkRunSpanSeconds`, 300 s). Seeks of 0.13 s and later land correctly; ffprobe's
  `-read_intervals` does not show it.
- **What we do:** no run seeks to the film's start; one starting there reads it without `-ss`
  (`isSeeking` in `internal/node/chunks/arguments.go`), as an interleaved RealMedia sound already
  did.
- **Evidence:** **[measured]** pinned FFmpeg 8.1.3 (fdproxy) on the episode (read in the sandbox,
  never committed): `-ss 0 -c copy` gave audio from packet 21 and video from dts 33; `-ss 0.13`,
  `0.2` and `1.0` gave packet 0. Through the node's Maker, the first run's sound cross-correlated
  with the film's at +0.504 s (0.999) at 10 s and 15 s; runs at 600 s and 1500 s at −0.008 s; with
  the fix, +0.000 s and 469 AAC frames. A twelve-second AVI the test writes, MPEG-4 with `-bf 2` and
  MP3 interleaved half a second ahead, loses the same 21 frames:
  `TestMake_AnAVIsSoundInterleavedAheadOfItsPictureIsAtItsTimesFromTheFilmsStart` (integration
  tier) puts its tone at 2.519 s against the film's 3.023 s without the fix. **[web]** no report of
  `-ss 0` itself found (2026-11-01); [trac #10602](https://trac.ffmpeg.org/ticket/10602) is an AVI
  whose input seek skips the first packet, its palette, and blacks its picture.

### A copy begun at an open GOP's keyframe gets the times of the pictures shown before it wrong

- **Symptom:** a two-frame hole at a picture chunk's join, the picture stopping for 84 ms every
  ten seconds where a run began (file 5674, an episode, HEVC in Matroska, staging, 2026-11-03).
- **Cause:** HEVC's open GOP: a CRA keyframe is followed, in decode order, by leading (RASL)
  pictures shown before it. A copy whose input seek lands on that keyframe has no decode-time
  history; FFmpeg's CLI guesses the keyframe's decode time too late, logs "Non-monotonic DTS …
  changing to", and lifts each leading picture's display time to its new decode time, crushing
  them together just after the keyframe's. The same keyframe reached from the one before it, in
  the middle of a run, keeps the film's times.
- **What we do:** a copied picture's run past the film's first chunk is led in from the chunk before,
  its raw file dropped (`nodeproto.MakeChunks.LeadInMs`; `internal/core/chunks/job.go`,
  `internal/node/chunks/maker.go`). An encoded quality decodes and is not affected.
- **Evidence:** **[measured]** File 5674's chunks 229 and 230, the first two of a run, showed
  leading pictures at 1280.274 and 1280.274063 s where the film has 1280.743 and 1280.701; chunks
  226–228, mid-run, were right. A 12 s libx265 `open-gop=1` film reproduces it with FFmpeg 8.1.3,
  and `TestMake_TwoRunsChunksJoinIntoOneStreamAtTheFilmsTimes` fails on it without the lead-in.
  **[web]** no report of this exact case found; the RASL pictures' dependence on the GOP before is
  known ([Avidemux forum](https://avidemux.org/smif/index.php?msg=92303)), and FFmpeg's rewriting of
  non-monotonic DTS breaking times is [ticket 3553](https://trac.ffmpeg.org/ticket/3553) (searched
  2026-11-03).

### A second `setts` after an encode's moves the segment muxer's cuts, and a `setts` naming no times sets each shown time to its decode time

- **Symptom:** with a `setts` holding a run's last picture to its end (D578) chained after the
  encode's own (`-bsf:v setts=pts=PTS:dts=...,setts=duration=...`), the segment muxer listed
  `0–3.866667` for a chunk cut at 2 s; a copied B-frame picture given `setts=duration=...` alone
  had every packet shown at its decode time (generated films, 2026-11-28).
- **Cause:** not read in FFmpeg's source; measured only. A `setts` whose `pts` and `dts` are not
  given writes both from its `ts` expression, the decode time, so a reordered picture loses its
  shown times.
- **What we do:** an encode's hold is the `duration` of its one `setts`
  (`encodeStartDecodeTimes`); a copy's names `pts=PTS:dts=DTS` (`pictureToItsRunsEnd`,
  `internal/node/chunks/arguments.go`). The hold counts by decode times, as `dts2pts` guesses a
  re-timed run's last shown times seconds off.
- **Evidence:** **[measured]** the pinned FFmpeg 8.1.3: one `setts` with `:duration=` cut at 2 s;
  `setts,null` and `dts2pts,setts=duration=...` cut at their bounds too.
  `TestMake_TwoRunsChunksJoinIntoOneStreamAtTheFilmsTimes`,
  `TestMake_APictureWhoseBFramesCarryNoDisplayTimesIsReTimedWhenMarked`.

### The segment muxer lists the file it was writing as finished when FFmpeg is stopped

- **Symptom:** a chunk held 23 frames of its 10 s, and the stream had a gap after it (the owner's
  film's picture chunk 37, staging, 2026-10-08).
- **Cause:** on SIGINT, FFmpeg's graceful quit, the muxer writes its trailer, closing the file it
  was in the middle of, and adds it to `-segment_list` like any other: the list does not say a file
  was cut short. The node's watchdog stops a stalled run with SIGINT first.
- **What we do:** a raw file is made a chunk only when its listed span is its chunk's, within
  500 ms, and the run's last chunk only once FFmpeg has ended, so whether a cut or the end closed it
  is known (`internal/node/chunks/listed.go`, `maker.go`).
- **Evidence:** **[measured]** FFmpeg 8.1.2 given SIGINT two seconds into a run listed
  `00040.mp4,4.379000,10.927000`, a file whose cut was at 14.68 s.
  `TestMake_NeverMakesAChunkOfAFileNotCutAtItsBounds`. **[web]** no public report found (searched
  GitHub issues of Kyoo and Jellyfin, 2026-10-08).

### A picture timed by each frame's own length leaves a hole before a keyframe out of the chunk before it, where MP4 spans it

- **Symptom:** the 180p encode's runs of file 14660 (production, 2026-12-31) cut chunk 259 short
  twice, its raw file holding 1125 ms of the 2732 planned, and the chunk was given up on; a playback
  stopped there.
- **Cause:** the file's picture has holes: no frame from 1607.157 s to the keyframe at 1608.764 s,
  that chunk's bound. RealMedia, as Matroska does, times each picture by its frame's own length
  (0.125 s at 8 frames a second), so the last picture before the hole ends at the hole's start, and
  the `segment` muxer lists the file as ending at its packets' latest end (`segment.c`,
  `end_time = max(pts + duration)`): the run's span check reads the short file as a cut elsewhere. An
  MP4's sample lasts to the next one's decode time, so the same hole is spanned. An encoder with
  B-frames hides the hole from decode times too: the keyframe after it is decoded a picture or two
  after the one before it.
- **What we do:** each picture packet lasts to the next one's shown time where that is later than its
  own end, so the picture before a hole is held over it (D904; `heldPictureLength`,
  `internal/node/chunks/arguments.go`); not in a copy re-timed by `dts2pts`, whose guessed shown
  times near a run's end would hold a picture past its chunk's bound.
- **Evidence:** **[measured]** ffprobe of file 14660 on production, read-only; a Matroska film with a
  hole cut by `select` before a keyframe at 4 s listed its raw file at 2000 to 3333 ms of chunk 1's
  2000 to 4000 with FFmpeg 8.1.3, copied and encoded alike; held, both at 4000.
  `TestMake_AHoleInAPictureBeforeAChunksBoundIsThePictureBeforeItHeld`. **[web]** not searched: the
  muxer's own source says it.

### An encoder's B-frames move every packet later for the segment muxer by as long as its first pictures' gap

- **Symptom:** an encoded quality of an RV20 film in RealMedia, its run from the film's start, failed
  every time with "raw 00000.mp4 holds 0 to 2307 ms of the run, not its chunk 0's 0 to 2000 ms (the
  run read from 0 ms, its first cut at 1.950 s)" under `h264_vaapi`; the run from chunk 1 made all
  its chunks (file 17137, staging, 2026-11-16).
- **Cause:** the film's first picture is at 52 ms and its second at 388 ms, the pictures between
  missing. An encoder with B-frames gives its first picture a decode time before its shown time by
  as long as its next one (`h264_vaapi`) or two (x264) pictures are after it, here 336 or 347 ms, so
  the first packet's decode time is below zero, and FFmpeg's default `-avoid_negative_ts auto` moves
  every packet of the output that much later before the segment muxer sees it. The forced keyframe
  was where it was asked for, at the first picture from 2 s (2.024 s), but the muxer, its clock moved
  284 ms (VAAPI) or 347 ms (x264), cut and listed it at 2.308 or 2.371 s: past the list's tolerance.
  A film whose pictures are evenly spaced moves only a picture or two (41 to 65 ms), which every run
  did unnoticed, a run after a seek too. The MP4 muxer inside, which writes no edit list here,
  starts each raw file's decode times at zero itself either way: the raw files are the same bytes.
  Why the list's first file starts at 0.000 while its first packet is shown at 0.336 s is
  unverified.
- **What we do:** an encode's output is `-avoid_negative_ts disabled`, so the muxer cuts and lists
  at the times the keyframes were forced at (`encodeCutTimes`, `internal/node/chunks/arguments.go`).
  A copied picture keeps `make_zero`.
- **Evidence:** **[measured]** the pinned FFmpeg 8.1.3 on staging's node, file 17137's first ten
  seconds, chunk 0's cut at 1.950 s: `h264_vaapi` listed `00000.mp4,0.000000,2.307000` and x264
  `2.370000`; with `-avoid_negative_ts disabled` both `2.023000`, every later file at its bound
  within a picture, the raw files' packets unchanged; a run sought to 2 s listed its first file
  ending at 2.044 s before and 2.003 s after. `TestMake_AnEncodeOfAFilmWithAGapAfterItsFirstPictureIsCutAtItsBounds`
  (integration tier) fails without it with "holds 0 to 2467 ms". **[web]** no report found of the
  shift's effect on `-segment_times` (searched 2026-11-16).

### An encode's first picture is decoded as long before it is shown as its first pictures' gap, and hls.js starts the film that late

- **Symptom:** a RealMedia film (file 17477) played on staging only once the viewer skipped forward:
  both its runs, the encoded picture's and the sound's, made their chunks in 4 to 6 s, but from its
  page's Play the player never said it had started (staging, 2026-11-18). File 17137 has the same
  shape.
- **Cause:** two things together. The film's first picture is followed by a gap of 0.53 s. An
  encoder with B-frames, x264 and `h264_vaapi` alike, decodes its first pictures before they are
  shown by as long as its next one or two pictures are after the first, so chunk 0's first picture
  had a composition offset of 0.532 s, where a film of even pictures has one or two pictures' worth
  (83 ms at 24 a second). And hls.js places a fragmented MP4 stream by its first chunk's first decode
  time (`baseMediaDecodeTime`, the start of `getSampleData` in `passthrough-remuxer.ts`), not its
  first shown time, so the film's first picture landed at 0.532 s and its sound at 0.511 s, nothing
  at 0. A hole at the start wider than `maxBufferHole` (0.1 s) is stepped over only by a player playing
  and stalled ([A paused player is never stepped over a gap at the start, so it never becomes
  ready](#a-paused-player-is-never-stepped-over-a-gap-at-the-start-so-it-never-becomes-ready)).
- **What we do:** an encode's output passes a `setts` filter that, when the encoder put the run's
  first picture's decode time more than 0.1 s before its shown time, raises each packet's decode time
  to no less than the first shown time sixteen ticks early, a tick later for each packet: H.264
  reorders at most sixteen pictures, so every packet is still decoded at or before it is shown and
  in order, and the shown times, the muxer's cuts and its list stay the encoder's
  (`encodeStartDecodeTimes`, `internal/node/chunks/arguments.go`). A run of even pictures is left
  as encoded. VQ358.
- **Evidence:** **[measured]** the chunks staging made of file 17477 (q1000k240p, timescale 16000):
  chunk 0's first two samples last 8,512 ticks each, its first composition offset 8,512 (0.532 s),
  chunk 1's 1,072 (a picture). With the pinned FFmpeg 8.1.3 and x264, a 15-a-second clip whose second
  picture is 0.4 s after its first: chunk 0's first offset 0.467 s, and with the filter 16 of 15,360
  ticks, the list and every later sample unchanged; a 24-a-second clip kept its 83 ms and every
  other time.
  `TestMake_AnEncodeOfAFilmWithAGapAfterItsFirstPictureDecodesItAtItsShownTime` (integration tier)
  fails without it with "shown 0.467 s after its decode time". **[source]** hls.js 1.7.3
  `passthrough-remuxer.ts` takes `initPTS` from the first fragment's `start`, the `tfdt`
  (`utils/mp4-tools.ts`, `getSampleData`). **[web]** no report found of an encode's first-picture
  offset as a start gap (searched 2026-11-18).

### A sound copied starts before its seek, and the segment muxer times its cuts from the first packet

- **Symptom:** a film's own sound copied into chunks by two runs, one from the film's start and one
  from a later chunk, held a packet twice at their join, or the later run's lead-in was refused as
  cut elsewhere ("holds 0 to 9920 ms of the run, not its chunk's 0 to 6000 ms").
- **Cause:** two things together. A stream copy from an input seek keeps what the demuxer lands on
  before the seek: `-ss 6` into a 12 s MP4's AAC began at 5.909 s, four packets early, where a decode
  is trimmed to the time exactly. And the segment muxer of the pinned build counts `-segment_times`
  from the first packet it is given (`reference_stream_first_pts`, added to each cut by the
  Jellyfin patch "add fixes for segment muxer"), so a run whose first packet is not known before it
  runs cuts its chunks at times shifted by an unknown part of a frame, a packet more or less than the
  run beside it.
- **What we do:** a sound copied keeps the film's own times (`-copyts -start_at_zero`, nothing
  shifted: `-avoid_negative_ts disabled`), and its first packet alone is put one tick before the film
  (`-bsf:a setts=ts=if(eq(N\,0)\,-1\,TS)`), so every run counts its cuts from the same origin and
  each chunk starts at the first packet at or after its bound, whichever run made it. The first
  packet is a lead-in the run drops, or the film's first (an AAC's priming), which then lasts one tick
  to the next; each chunk is placed by where the muxer lists it ending, less its samples' durations,
  since the list's start of a run's first file is not a packet's. Not at zero: an MP4's AAC has its
  second packet there, and the muxer would move it. (`copiedSoundTimes` in
  `internal/node/chunks/arguments.go`; `startTicks` in `maker.go`.) A film with two packets or more
  before its start would put the first after the second; none is known.
- **Evidence:** **[measured]** with the pinned FFmpeg 8.1.2-5-2: `-ss 6 -c:a copy` of a 12 s MP4's
  AAC wrote 5.909 s first (`-f framecrc` with `-copyts`); with `-copyts` and `-segment_times
  6,8,10,12` the first cut came at 11.925 s, six seconds after the first packet.
  `TestMake_ACopiedSoundIsTheFilmsOwnPacketsBitForBitAtTheirTimes` (integration tier) joins two runs'
  chunks into the film's own packets, each once, and fails without the first packet moved.
  **[source]** `libavformat/segment.c` of the pinned build, `seg_write_packet`. **[web]** a search
  found only that `-segment_times` count from the start of the file (2026-10-27).

### A copied picture's run begun on a keyframe shown after it is decoded has its every cut listed that much late

- **Symptom:** file 2893 (HEVC Main 10 in Matroska) stopped at "Getting ready to play" twenty minutes
  in, for three minutes (production, 2026-11-28). Each run of its copied picture led in from chunk
  216 failed: "raw 00216.mp4 holds 0 to 5713 ms of the run, not its chunk 216's 0 to 5422 ms (the
  run read from 1214789 ms, its first cut at 5.372 s)", and the core gave the copy up (D500 §2).
- **Cause:** 27 of the film's 319 keyframes are shown 251 to 417 ms after they are decoded, pictures
  that lead them in shown order written after them. With `-avoid_negative_ts make_zero` the run's
  zero is its first packet's decode time, so a run whose first keyframe is such a one has that
  keyframe shown at its delay, not at 0, and the segment muxer, which lists shown times, lists
  every cut that much late: only the run's start, which it lists as 0, is where the grid has it.
  The check of each raw file's span took the first file's end, late by 292 ms, for a cut missed.
- **What we do:** the chunk maker reads from the run's first raw file how long after its decoding
  its first picture is shown (`fmp4.Split`, `FirstShownAfterDecode`), and takes that off every
  listed time of the run before comparing it with the grid (`rawTaker.noteListedLate`, `checkSpan`).
  The chunks themselves were always right: each raw file's packets are its chunk's.
- **Evidence:** **[measured]** with the pinned FFmpeg 8.1.3 on a copy of the file: a run led in from
  chunk 216, whose keyframe is shown 292 ms late, listed `0,5.713`, `5.714,7.256`, `7.257,12.303`
  where the grid has 0, 5.422, 6.965, 12.012; one led in from chunk 215, shown 84 ms late, listed
  `0,9.884`, `10.094,15.515`, each 84 ms late.
  `TestMake_ACopiedPicturesRunBegunOnAKeyframeShownLateIsMadeThoughItsListIsThatLate` fails without
  the lateness taken off. **[web]** a search found no report of it (2026-11-28).

### Forced keyframes count from the file's start, the segment muxer's cuts from its first packet

- **Symptom:** file 1282's every encoded run from the film's start failed: "raw 00000.mp4 holds 0
  to 12993 ms of the run, not its chunk 0's 0 to 5714 ms (the run read from 0 ms, its first cut at
  5.664 s)", and the core gave its quality up (staging, h264_vaapi, 2026-11-26). Runs sought into
  the film were cut where they should be.
- **Cause:** the file's picture starts 105 ms after its sound, delayed by an MP4 empty edit; FFmpeg
  shows its first picture at 0.105 s. `-force_key_frames` with a list compares each time to the
  frame's own time on FFmpeg's clock (`forced_kf_apply` in `fftools/ffmpeg_enc.c`; only the `expr:`
  form's `t` counts from the first frame), so the keyframe for chunk 1's bound, 5.714 s, was forced
  on the picture at 5.736 s. The segment muxer adds its first packet's time to every cut
  (`reference_stream_first_pts`, the entry above), so it cut at 5.664 + 0.105 = 5.769 s, past that
  keyframe, and the next forced one, at 12.993 s, ended file 0. Any picture starting after the file
  by more than the 50 ms cut lead, less a frame, misses every cut of a run from the film's start.
- **What we do:** an encode starts its times at its first picture (`setpts=PTS-STARTPTS` before
  the scale, `startAtZero` in `internal/node/encode/encoder.go`), so its forced keyframes and the
  muxer's cuts count from the same picture, as a copied picture's do. A run sought into the film
  starts within a frame of zero already and moves that little. QualityRecipe 2.
- **Evidence:** **[measured]** the pinned FFmpeg 8.1.3, x264 at 1080p, on file 1282 read in place:
  without the filter the list read 0 to 12.993; with it 0 to 5.713, 5.714 to 12.972, 12.971 to
  20.980, 20.979 to 28.070, each file starting on a keyframe. The debug log said "Forced keyframe at
  time 5.631000", relative to the first picture. `TestMake_AnEncodeOfAFilmWhosePictureStartsAfterItsSoundIsCutAtItsBounds`
  (integration tier) fails without the filter with the same message. **[source]**
  `fftools/ffmpeg_enc.c` and `libavformat/segment.c` of the pinned build. **[web]** a search found
  only the advice to force keyframes at the segments' times, nothing on a picture starting late
  (2026-11-26).

### An MP4 whose first keyframe is before its start, discarded, has its grid start at the next, and a sound copied sought there reads from the film's start

- **Symptom:** file 5667 (staging, 2026-10-28) would not play: its own sound copied
  failed chunk 0 twice, "raw 00000.mp4 holds 0 to 12267 ms of the run, not its chunk's 10176 to
  12262 ms", and every start was refused.
- **Cause:** three things together. The film, an x265 MP4, has an edit list that puts its first
  keyframe at -0.083 s, before its start, which FFmpeg flags discarded (`KD`, framecrc's `F=0x5`);
  a read-through counts no discarded keyframe, so the film's grid, and its picture, start at the
  next, 10.176752 s in (10176 ms). A run of chunk 0 was then told to read from 10.176 s and to cut
  only at the bounds after it, the segment muxer cutting at nothing else. And an input seek in an
  MP4, an audio track alone mapped, lands on the picture's keyframe at or before the time: 10.176 is
  a hair before 10.176752, so it landed on the discarded one, and the copy read from the film's
  start. Raw 00000 held all 12.27 s, 577 packets, and was rightly refused as chunk 0.
- **What we do:** a run of a sound copied making the film's chunk 0, which starts more than the
  list's tolerance (500 ms) after the film, reads from the film's start and is cut at chunk 0's start
  as well, what is before it a lead-in it drops (the muxer names it 00000, so each raw file's number
  is its chunk's plus one; `isLedInFromFilmStart` and `rawNumberShift` in
  `internal/node/chunks/arguments.go`). A refusal says where the run read from and first cut. A track
  whose copy FFmpeg still fails on twice at one chunk is offered no more copied, so a start plays the
  sound the server makes (`offerOf` in `internal/core/chunks/offer.go`). The film's first 10.2 s,
  before its first counted keyframe, are not played at all, picture or sound; whether the grid
  should start at the discarded keyframe is the owner's to decide.
- **Evidence:** **[measured]** with the node's FFmpeg 8.1.2-5-2 on the film: `ffprobe` lists the
  picture's keyframes at -0.083416 (`KD_`), 10.176752 and 12.262152 s, and its 5.1 AAC from -0.0427 s
  (two discarded priming packets); the run's command, `-ss 10.176` with `-segment_times
  12.262,22.522`, listed `00000.mp4,0.000000,12.266500`, 577 packets; from `-ss 0` with
  `-segment_times 10.176,12.262,22.522` it listed `00001.mp4,10.197167,12.266500`, chunk 0's. A 12 s
  film copied with `-ss 0.1 -c copy` has the same shape (its first keyframe -0.125 s `KD`, its next
  1.875 s): `TestMake_ACopiedSoundOfAFilmWhoseGridStartsPastItsStartIsCutAtItsFirstChunk`
  (integration tier) fails without the lead-in. **[source]** the FFmpeg CLI seeks an input naming no
  stream (`avformat_seek_file`, stream index -1), and libavformat then seeks by its default stream,
  the picture (`av_find_default_stream_index`); not searched for on the web.

### The MP4 muxer cannot write an init before it has read an AC-3 or E-AC-3 packet

- **Symptom:** a run copying a film's AC-3 sound failed at once: "Cannot write moov atom before AC3
  packets. Set the delay_moov flag to fix this."
- **Cause:** the MP4 muxer describes AC-3 and E-AC-3 in the init from a parsed packet; with
  `empty_moov` it writes the init before any.
- **What we do:** a sound copied's raw files are written with `+delay_moov`, the init written with
  the first fragment (`rawMovFlags` in `internal/node/chunks/arguments.go`); the store's init is split
  from it as from any raw file.
- **Evidence:** **[measured]** pinned FFmpeg 8.1.2-5-2: AC-3 and E-AC-3 5.1 failed without the flag
  and copied with it; Opus and FLAC copied either way. The integration test copies an AC-3 5.1 film.

### The `hls` muxer cuts by cumulative time and cannot keep a copied picture to a keyframe grid

- **What we do:** the `segment` muxer with `-segment_times` (`internal/node/chunks/arguments.go:96-104`).
- **Evidence:** `research/slow-links.md` §10 [measured].
  **[web]** [hlsenc.c](https://raw.githubusercontent.com/FFmpeg/FFmpeg/master/libavformat/hlsenc.c) (read
  2026-10-08): the cut test is `end_pts = recording_time * vs->number`, i.e. cumulative time from the start,
  with no list of cut times. Kyoo hit the same and added an `hls_times` option to its own FFmpeg fork
  ([zoriya/Kyoo#1675](https://github.com/zoriya/Kyoo/pull/1675), merged 2026-08-31); upstream has none.


### Each output file starts its fMP4 times at zero, and upstream has no flag for absolute `tfdt`

- **Cause:** `frag_discont` does not do it, and `absolute_tfdt` exists only in Kyoo's fork.
- **What we do:** the node rewrites every `tfdt` itself. `internal/node/chunks/fmp4.go:121-152`;
  `maker.go:255`.
- **Evidence:** `research/slow-links.md` §10 [measured: 3,533 frames, no gap];
  `TestMake_TwoRunsChunksJoinIntoOneStreamAtTheFilmsTimes`.
  **[web]** [zoriya/Kyoo#1578](https://github.com/zoriya/Kyoo/pull/1578) (merged 2026-07-12) rewrote every
  `tfdt` as we do; [Kyoo#1675](https://github.com/zoriya/Kyoo/pull/1675) (merged 2026-08-31) then dropped it
  because "manually patching tfdt had some issues with some codecs" (E-AC-3 named) and moved to its fork's
  `absolute_tfdt` movflag.
  [movenc.c](https://raw.githubusercontent.com/FFmpeg/FFmpeg/master/libavformat/movenc.c) (read 2026-10-08):
  with `frag_discont` and no edit list, the first fragment's `tfdt` is the packet's own DTS. **Better
  workaround:** (unverified here) `-copyts` with `movflags=+frag_discont` keeps source DTS, which is how
  Jellyfin gets film-time `tfdt` ([jellyfin#18049](https://github.com/jellyfin/jellyfin/issues/18049), open:
  its catch is a negative `tfdt` when the audio starts early).


### fMP4 init segments differ between runs unless the edit list is off

- **What we do:** `movflags=+frag_keyframe+empty_moov+default_base_moof:use_editlist=0`
  (`internal/node/chunks/arguments.go:102`).
- **Evidence:** `research/slow-links.md` §10 [measured].
  **[web]** no public report of the run-to-run difference found (searched FFmpeg trac, 2026-10-08). Related:
  [FFmpeg ticket 11034](https://trac.ffmpeg.org/ticket/11034), "Stream copy with -use_editlist 0 introduces
  delay by default": new; it shows the edit list carrying each output's start offset, which plausibly is what
  varies between runs (unverified).


### The AAC encoder adds 1024 priming samples at each run's start

- **Symptom:** an 8.7 ms seam where two runs meet.
- **What we do:** a sound run starts one chunk early and drops it. `internal/node/chunks/maker.go:35-37,269-290`.
- **Evidence:** `research/slow-links.md` §10 [measured]; `TestMake_TimesASoundBySamplesAfterItsLeadIn`. [doc]
  **[web]** [FFmpeg ticket 10464](https://trac.ffmpeg.org/ticket/10464), "MP4 muxer: muxing with empty moov
  fails to signal audio encoder delay": new; with `empty_moov` (as ours) no edit list says to drop the 1024
  priming samples. [Ticket 11031](https://trac.ffmpeg.org/ticket/11031) fixed the same gap for `cmaf` only
  (checked 2026-10-08).


### An input seek of an Opus track to a keyframe decodes it without its pre-roll

- **Symptom:** watching a film (Opus 5.1 in Matroska) on staging, the sound hiccuped
  every five minutes, at each run of chunks' start. Run 1's sound was 86.0 ms later than its
  timestamps, run 2's 135.3 ms: a 49 ms jump, and a 65 ms gap in the timestamps, where they met.
- **Cause:** a run starts on a keyframe, and `-ss` before `-i` lands at a keyframe there. Opus
  needs 80 ms of what came before it to be settled (its seek pre-roll); the demuxers record it,
  but nothing in `fftools` uses it, so a decode from there comes out 60 to 90 ms later than the
  time it is labelled with. Away from a keyframe the same seek is exact (−1 ms against a decode
  that never seeks, at 4680, 4690, 4697.111, 4700.010, 4708.777 s; +87, +60, +89, +90, +91 ms
  at 4694.273, 4694.300, 4704.491, 4714.710, 4724.929 s, each on or just after a keyframe).
- **What we do:** a sound's decode starts two seconds early and trims to its run's start after
  decoding (`atrim`, then `asetpts=PTS-STARTPTS`): `internal/node/chunks/arguments.go`
  (`soundSeekEarlyMs`). Every start measured −1 ms, and a run holds exactly the samples its span
  has. `TestArguments_StartASoundAChunkEarlyAndCutItAtTheBounds`.
- **Evidence:** measured 2026-10-11 with the node's own command on the staging film. **[web]**
  [FFmpeg's matroskadec.c](https://www.ffmpeg.org/doxygen/trunk/matroskadec_8c_source.html) sets
  `seek_preroll` from the track; others met the same, e.g.
  [onixlabs-media-player#58](https://github.com/onix-labs/onixlabs-media-player/pull/58), "audio
  running ahead of video after seeking" (read 2026-10-11).


### An encode of a sound with a gap in its timestamps closes the gap, and the sound runs early

- **Symptom:** a film (file 18306, staging, 2026-11-22) whose first AAC packet lasts 31.9 s, every
  other 23 ms: the sound made's chunk 0 held 0 to 0.046 s, its chunk 1 started at 31.948 s, and the
  run was refused at its bounds. A run seeking into the gap put the sound after it that much early.
- **Cause:** FFmpeg's filters and encoder pass the decoded samples on one after another; nothing
  fills a gap in their timestamps unless asked. The AAC encoder counts samples, so its packets, and
  the segment muxer's cuts, close the gap. The run's `asetpts=PTS-STARTPTS` after its trim closes a
  gap at the trim's start the same way.
- **What we do:** `aresample=async=1:first_pts=0` first in a sound made's filter, before its trim:
  it fills gaps with silence and puts the first sample at zero, where the seek (or the unsought
  film's start) is, from which the trim counts (D533 §1). `internal/node/chunks/arguments.go`
  (`soundGapFill`). After the trim it would fill the trimmed time with silence instead. A gap past
  where a run stops reading is not filled: the fill needs the sample after it.
  `TestMake_AMadeSoundFillsAGapInTheFilmsSoundWithSilence`.
- **Evidence:** measured 2026-11-22 on the staging node against the file: with the fill, chunks of
  2.020, 1.997, 1.997 s and on, silence over the first 32 s; from a seek to 2 s into a 5 s gap,
  the fill keeps 8 s of a run 4 to 12 s, without it 7 s, with the pinned FFmpeg 8.1.3.


### Forced keyframes: x264 needs `-sc_threshold 0`, and hardware encoders need "forced IDR", spelt differently per encoder

- **Cause:** NVENC ignores `-force_key_frames` without `-forced-idr 1`. QSV's option is `-forced_idr 1`.
  Jellyfin does not trust `-force_key_frames` on QSV.
- **What we do:** `internal/node/encode/encoder.go` (QualityArguments).
- **Evidence:** `research/slow-links.md` §4; `research/playback-in-practice.md` §3 [web/source]; D190; commit
  An earlier commit. Unverified on our QSV hardware.
  **[web]** [FFmpeg codecs docs](https://ffmpeg.org/ffmpeg-codecs.html) list `forced-idr` for libx264 and
  libx265 and `forced_idr` among the QSV common options. [FFmpeg ticket
  8857](https://trac.ffmpeg.org/ticket/8857), "h264_qsv force_key_frames incorret" (every frame became a
  keyframe): fixed in 2021. Jellyfin's
  [EncodingHelper.cs](https://raw.githubusercontent.com/jellyfin/jellyfin/master/MediaBrowser.Controller/MediaEncoding/EncodingHelper.cs)
  (`GetHlsVideoKeyFrameArguments`, read 2026-10-08) says "Unable to force key frames using these encoders" for
  QSV, NVENC, AMF, RKMPP and SVT-AV1 and sets `-g` and `-keyint_min` to the segment length instead. **Better
  workaround:** a fixed GOP equal to the chunk length, as Jellyfin does, does not depend on each encoder
  honouring a forced keyframe.


### `-hls_init_time` does nothing for copied video

- **Symptom:** the first segment is as long as the source's first GOP (the owner's film: 10.43 s
  with `-hls_init_time 1`).
- **What we do:** ladder from the start (D257, D260) and the keyframe grid from the file's index (D259).
- **Evidence:** `research/cold-start.md` §4.4-§5 [measured 2026-10-07]. **Unsure:** arguably expected.
  **[web]** [FFmpeg formats docs](https://ffmpeg.org/ffmpeg-formats.html): "Segment will be cut on the next
  key frame after this time has passed", so with copied video the first cut waits for the source's second
  keyframe. This settles the **Unsure** above: documented behaviour. Related misbehaviour: [FFmpeg ticket
  10098](https://trac.ffmpeg.org/ticket/10098) ("ignores -hls_time if -hls_init_time is set", new) and [ticket
  9484](https://trac.ffmpeg.org/ticket/9484) (reopened) (checked 2026-10-08).


### Chromaprint refuses a 5.1 input

- **Symptom:** `[af#0:0] Task finished with error: Invalid argument` / `[out#0/chromaprint] Nothing was
  written into output file`.
- **What we do:** downmix with `-ac 2` first (an `assumptions/` test, D111).
- **Evidence:** D115 [measured 2026-09-20].
  **[web]**
  [libavformat/chromaprint.c](https://raw.githubusercontent.com/FFmpeg/FFmpeg/master/libavformat/chromaprint.c)
  (read 2026-10-08): FFmpeg's `chromaprint` muxer returns EINVAL with "Only up to 2 channels are supported"
  when the input has more than two channels; the refusal is the muxer's, before Chromaprint is called. No
  tracker issue found (searched FFmpeg trac and acoustid/chromaprint issues, 2026-10-08).


### FFmpeg's AC-3/E-AC-3 decoder applies DRC by default (`drc_scale = 1`)

- **What we do:** DRC is a per-device preference (D83). Listed in `assumptions/`.
- **Evidence:** working-notes.md; Jellyfin #10148 [web].
  **[web]** [FFmpeg codecs docs, AC-3 decoder](https://ffmpeg.org/ffmpeg-codecs.html): `drc_scale` default 1,
  0 disables DRC; documented, not a bug. [jellyfin#10148](https://github.com/jellyfin/jellyfin/issues/10148),
  "Can't set Dynamic Range Compression (DRC) decoding preference": closed 2023-08-24 (checked 2026-10-08).


### `-c copy` remux rewrites every Matroska cluster, and mkvpropedit moves grown elements to the end

- **Symptom:** the planned head+tail sampling hash broke on every tag edit.
- **What we do:** file identity is a hash of the media payload (D179).
- **Evidence:** working-notes.md [measured].
  **[web]** no public report found; the [mkvpropedit manual](https://mkvtoolnix.download/doc/mkvpropedit.html)
  does not describe where a grown element is written (searched the manual, FFmpeg trac and GitHub,
  2026-10-08).


### FFmpeg reads an input name as a protocol, and reads stdin by default

- **What we do:** `-nostdin`, `-protocol_whitelist file -i file:<abs>`.
  `internal/node/execx/execx.go:46-67`.
- **Evidence:** cut-a §7. [doc] This is security hardening.
  **[web]** [FFmpeg protocols docs](https://ffmpeg.org/ffmpeg-protocols.html): "All protocols are allowed by
  default" (`protocol_whitelist`), and the `file:` prefix forces the file protocol; [ffmpeg
  docs](https://ffmpeg.org/ffmpeg.html): stdin interaction is "on by default unless standard input is used as
  an input", disabled by `-nostdin`. Both documented (checked 2026-10-08).


### FFmpeg whose input read fails part way exits 0 with an answer made of what it read

- **Cause:** a demuxer whose read fails (an `EIO` from a soft NFS mount, or a source that falls
  silent past `-rw_timeout`) logs `Error during demuxing: Input/output error`, ends its input there,
  and FFmpeg finishes its outputs and **exits 0**. A loudness measurement, a timeline or an extracted
  subtitle is then of part of the film, and looks complete.
- **What we do:** the run's log decides. `execx`'s tail buffer watches every line for the demuxer's
  failure with a disk's error (`noteDemuxing`), however far from the end of the log, and the run is
  a stall on its disk (`StallDiskFailed`) whatever FFmpeg's exit status
  (`TestRunWatched_ARunWhoseDemuxerCouldNotReadItsDiskFailsThoughItExitsZero`;
  `TestRunWatched_ThePinnedFFmpegWhoseSourceGoesSilentIsAStallOnItsDisk`, the pinned FFmpeg). On the
  node's byte path (D329 §7) the path also knows whether it served the file to its end.
  **Not `-xerror`**: it makes every error fatal, so a picture's concealed decode errors fail the run
  (exit 183 on a film with a few damaged frames, which plays and encodes without it).
- **Evidence:** [ffmpeg-http-input-2026-10-22](design/research/ffmpeg-http-input-2026-10-22.md):
  the pinned FFmpeg 8.1.2, a loopback source going silent at 20%, `-reconnect 0` and
  `-err_detect explode` changing nothing. **[doc]** FFmpeg's `-xerror` is "exit on error"
  ([ffmpeg docs](https://ffmpeg.org/ffmpeg.html)); a read error that is not fatal is its documented
  default.


### FFmpeg's `-skip_frame nokey` and `-discard nokey` each work for some decoders and containers only

- **Cause:** both are meant to leave every frame but the keyframes undecoded, and neither is honoured
  everywhere. With the pinned FFmpeg 8.1.3:
  - **`-skip_frame nokey`** is the decoder's to honour. H.264 and HEVC do. The native **VP9 decoder
    ignores it** and decodes every frame: the pictures are then the frames at their marks, at a whole
    decode's speed (about 24 times playing speed for 1440×1080 on an idle production node, far less
    beside other work).
  - **`-discard:<stream> nokey`** is the demuxer's. The **mov demuxer** honours it, and for H.264 with
    B-frames gives the kept packets **wrong times** (a keyframe at 2.5 s came out at 2.8 s on the
    generated fixture: the composition offsets of the dropped samples are not stepped over), so a
    picture lands at the wrong mark and the last sheet is lost; for VP9 in MP4, which has no
    reordering, it is right and fast (10 s for a 50 minute film). The **Matroska/WebM demuxer ignores
    it**. The **RealMedia demuxer** honours it by its own key flags, which one RV40 file sets on
    packets that are not keyframes.
  - **An RV40 file with no usable keyframes** (file 15103): with `-skip_frame nokey` every packet the
    decoder is given fails ("First slice header is incorrect", "B-frame without reference data") and
    FFmpeg exits 69, or with `-max_error_rate 1` exits 0 having made nothing. Decoding every frame with
    `-max_error_rate 1` makes its pictures (103 s for 83 minutes).
- **Also:** FFmpeg's `-progress` **reports nothing until every output has written its header**, and an
  `image2pipe` of tiled sheets writes its first packet with its first sheet: a run's position stands
  at nothing until then, and afterwards moves once a sheet. A second, null output of the pictures
  one by one gives the same sheets and a position per picture, but still none before the first sheet.
- **What we do:** trickplay runs with `-skip_frame nokey`; a run FFmpeg fails, or that makes no
  picture, is run again decoding every frame with `-max_error_rate 1`
  (`TestMake_AFilmFFmpegFailsByItsKeyframesIsMadeAgainDecodingEveryFrame`,
  `TestMake_AFilmNoPictureIsMadeOfIsTriedDecodingEveryFrameAndThenFails`), and a sheet may take as
  long as its stretch of the film plays before the run is a stalled one
  (`TestMake_ASheetMayTakeAsLongAsItsStretchOfTheFilmPlays`), which a VP9 film needs (D576).
  **Not `-discard nokey` for every film:** it shifts H.264's pictures in MP4 and does nothing in
  Matroska.
- **Evidence:** hand runs of the pinned FFmpeg on generated fixtures (H.264 in MP4, VP9 in WebM and
  MP4) and, output discarded, on production's node, 2026-11-28: files 2542 (VP9 in MP4) and 15103
  (RV40). Five VP9 files had ended as stalled twice and the RV40 file as FFmpeg's failure. No report
  of the mov demuxer's times was looked for upstream; **[code, not read]** the cause given for it is
  inferred from the output's times.

### jellyfin-ffmpeg's portable build needs libva 2.21 or later from the system

- **Cause:** the portable build binds to the system's `libva.so.2` when it first calls it, and calls
  `vaMapBuffer2`, which libva added in 2.21. On Ubuntu 24.04 and Linux Mint 22 (libva 2.20) any VAAPI
  run aborts: `implib-gen: libva.so.2: failed to resolve symbol 'vaMapBuffer2'`, then an assertion,
  exit 134. AMD's own encoder in the build, AMF, needs AMD's proprietary driver, so with Mesa's it
  produces nothing.
- **What we do:** the node runs in the release image, Debian trixie, whose libva is 2.22. A bare
  install on an older distribution has no VAAPI.
- **Evidence:** "amd" (Linux Mint 22.3, Radeon RX 6600 XT), 2026-10-23: aborted on the host; in a
  trixie container with `libva2` 2.22 and `mesa-va-drivers` 25.0.7, `h264_vaapi` encoded.


### Quick Sync fails on Intel graphics older than Gen 12 in the release image: "Error creating a MFX session: -9"

- **Cause:** the image's Quick Sync runtime, oneVPL's `libmfx-gen1.2`, supports Intel graphics from
  Gen 12 (Tiger Lake, the N100, Arc). Older ones (Gen 8 to 11: Broadwell to Ice Lake, the J4125 and
  J5005 of many NAS boxes) need the legacy Media SDK runtime, which the image doesn't carry, so every
  Quick Sync run fails, confined or not, with `Error creating a MFX session: -9`.
- **What we do:** nothing now: the Quick Sync path is retired (D663 §2), its runtime is out of the
  image, and VAAPI (D332) is a node's one Intel path, through Intel's VA driver, which the image
  carries. Before, VAAPI was tried after Quick Sync and encoded on those chips.
- **Evidence:** the staging host (Iris Plus 640, Kaby Lake) and a ThinkPad T450 (HD 5500, Broadwell, Gen 8),
  2026-10-23, in a container of the release image's GPU packages: Quick Sync exit 171 with that
  message; `h264_vaapi` worked confined and through fdproxy, its frames the unconfined run's. It
  is Debian's non-free `intel-media-va-driver-non-free` that offers H.264 encoding on Broadwell; the
  free build Linux Mint installs lists decoding only.


### `h264_vaapi` writes the driver's description, with the card's name, into the stream

- **Cause:** FFmpeg's VAAPI H.264 encoder writes an SEI naming itself and the VA driver, whose
  description on AMD takes the card's marketing name from libdrm's table,
  `/usr/share/libdrm/amdgpu.ids`. A confined run may not read it, so the driver says "AMD Radeon
  Graphics" where an unconfined run says "AMD Radeon RX 6600 XT": the first packet differs by two
  bytes, and the pictures not at all.
- **What we do:** nothing; compare decoded frames, not the encoded bytes, when checking a confined
  VAAPI encode against an unconfined one.
- **Evidence:** "amd", 2026-10-23 (VQ52): 240 decoded frames identical; hiding `amdgpu.ids` from an
  unconfined run gave the confined run's bytes exactly.


### FFmpeg falls back to decoding on the CPU without a word when a VAAPI card cannot decode a picture

- **Cause:** with `-hwaccel vaapi -hwaccel_output_format vaapi`, FFmpeg's `ff_get_format`
  (`libavcodec/decode.c`, 8.1) tries the VAAPI decoder and, when the card's driver offers no
  profile for the picture's codec (`vaapi_decode.c`, "No support for codec … profile", at error
  level) or FFmpeg has no VAAPI decoder for the codec at all (`libavcodec/hwaccels.h`: AV1, H.263,
  H.264, HEVC, MJPEG, MPEG-2, MPEG-4 part 2, VC-1, WMV3, VP8, VP9, VVC), logs "Format vaapi not
  usable, retrying get_format() without it" at debug level only and decodes on the CPU. The run
  goes on, and nothing at the default level says which way it decoded. `hwupload` passes a picture
  already on the card through in its own hardware context (`vf_hwupload.c`, "pass through the
  input frames"), so a filter chain ending `format=nv12|vaapi,hwupload` would take either, and hide
  the fallback; `scale_vaapi` takes only pictures on the card (`vaapi_vpp.c` query formats), so a
  chain without the upload fails at its first picture when the decode fell back ("Impossible to
  convert between the formats supported by the filter").
- **Also:** `scale_vaapi` reckons a `-2` width and the output's sample aspect ratio with the CPU
  `scale`'s own code (`ff_scale_eval_dimensions`, `ff_scale_adjust_dimensions`, and
  `av_mul_q({out_h·in_w, out_w·in_h}, in_sar)`), so the two paths make the same size and shape. One
  difference stays: fftools crops a decoded picture itself (`ffmpeg_dec.c`, `av_frame_apply_cropping`),
  and on a picture on the card only its right and bottom crop shrink it, its top and left kept as
  crop fields that `scale_vaapi` applies; a stream cropped at its top or left (rare: an SPS crop is
  almost always the bottom rows of 1088) could reckon its `-2` width from a different input size.
  `setpts` works on pictures on the card (`AVFILTER_FLAG_METADATA_ONLY`, all formats).
- **What we do:** a VAAPI node decodes a quality on the GPU only for a codec FFmpeg has a VAAPI
  decoder for (`encode.Encoding.DecodesOnGPU`), with no upload in the chain, so a fallback fails the
  run rather than hiding; the maker then marks the file to decode on the CPU and makes the run again
  at once on the CPU, exactly as before (`chunks.Maker.Make`), and each run's log line says
  `decodedOn=gpu|cpu` (the owner, 2026-11-27).
- **Evidence:** FFmpeg 8.1.3's source, read 2026-11-27; the speed on production's Celeron J3455,
  HEVC Main 10 at 1080p, 2.65 times real time decoded on the CPU and 5.94 on the GPU, at 432p 3.09
  and 11.4, on a tenth of the CPU (2026-11-27). On staging's NUC7 an H.264 High 10 film
  failed on the card with exactly those two lines and played, made again on the CPU (`gpuDecodeFailed`,
  2026-11-27): VQ421.


### A consumer NVIDIA card opens only a few NVENC sessions at once

- **Cause:** the driver caps the NVENC sessions open at once on a consumer card, across every
  program using it; the next is refused at its open, before any picture. FFmpeg exits 234 and its
  NVENC says `OpenEncodeSessionEx failed: incompatible client key (21)` (driver 580.196) or, on other
  drivers, `OpenEncodeSessionEx failed: out of memory (10)`.
- **What we do:** the node knows the refusal by `OpenEncodeSessionEx failed` alone
  (`encode.IsSessionRefused`), never takes it for a decode failure, and makes a run refused before
  its first chunk, into a fresh store, again at once with x264 on the processors; it logs
  `encodeSessionRefused` at INFO (D663 note a). A start whose NVENC trial is refused so takes NVENC
  as working, decoding on the processors, not ruled out until a restart, and logs
  `nvencTrialSessionRefused` at INFO. A run refused into a store already holding the card's chunks
  ends busy (`nodeproto.RefusedBusy`), which the core never counts as the film failing: it tries the
  run again after a wait doubling from 2 s, and after 6 s of refusals, the tries at 0, 2 and 6 s,
  tells its players the server has no room to make it while it makes others, so they step to another
  quality, and offers it again a minute later (D667, D682).
  The start's refused trial is tried again after a minute, the wait doubling to a quarter of an hour,
  until the card answers, and the node takes the answer without starting again: NVENC on its card,
  or the failure, said to the core in a fresh hello (D668).
- **Evidence:** 2026-12-09, the GPU test machine's RTX 3090 on driver 580.196 opened eight sessions,
  with or without the decode on the card, and refused the ninth. 2026-12-10, the same card with eight
  sessions held by other encodes: a node's start kept NVENC and its retrial a minute after they were
  freed took the kernel cache (D668); new films were made by x264; a seek far into a film begun on
  NVENC was refused four times, waiting 2, 4, 8 and 16 s, and played once the sessions were free;
  held for longer, the core gave up at 136 s and answered 429 (D667). After that give-up the test's
  asks for the same chunk stayed 429 for two minutes more with the card free: only a player's
  report of a stall asks again, which the test did not send.


### scale_cuda compiles its kernel at every start unless CUDA_CACHE_PATH names a writable folder

- **Cause:** the pinned FFmpeg's `scale_cuda` carries its kernel as PTX, which the NVIDIA driver
  compiles for the card when the filter starts. The driver keeps what it compiled in its compute
  cache, by default under the home folder (`~/.nv/ComputeCache`), which a confined run with an empty
  environment has none of; with no cache it compiles again at every start. A cache it cannot write,
  a read-only folder or read-only files in a writable one, it ignores altogether, and compiles.
- **Also:** one warm run covers every pixel format and height; a copy of a warmed folder (two files,
  about 4 MB) serves as well as the folder it was copied from.
- **What we do:** the node's NVENC trial at its start runs the whole pipeline on the card
  (`hwupload_cuda`, `scale_cuda`, `h264_nvenc`) with `CUDA_CACHE_PATH` naming the node's own folder,
  `cuda-kernels` in its cache, which warms it; each run decoded on the card gets its own writable copy
  in its raw directory, named to it as `CUDA_CACHE_PATH`, its environment's one variable, and granted
  by Landlock, removed with the run (`encode.Encoding.KernelCacheCopy`, `confine.Access.KernelCache`,
  D663 §3). A run can spoil only its own copy. Where the trial on the card fails and NVENC's plain
  trial passes, NVENC encodes with the picture decoded on the CPU, as before, and the node logs
  `nvencOnCardFailed`.
- **Evidence:** measured 2026-12-09 on an RTX 3090, driver 580, the pinned FFmpeg: time to the first
  picture 0.5 s without `scale_cuda`, 3.0 s with it and no cache, 0.47 s with `CUDA_CACHE_PATH` on a
  warmed writable folder, 2.98 s with a read-only one or with read-only files in a writable one.


### FFmpeg takes any protocol it doesn't know as local for a network one, and reads forward rather than seek

- **Cause:** opening an indexed file (MP4), `ff_configure_buffers_for_index` (`libavformat/seek.c`)
  treats any protocol but `file`, `pipe` and `cache` as a network one, where a seek costs a round
  trip: it enlarges the I/O buffer up to 16 MiB, and has a seek of up to 8 MiB read forward instead.
- **What we do:** ffmpeg-fdproxy's patch adds `fdproxy` to those local protocols, so a streamed
  film is read as a file is (D330).
- **Evidence:** ffmpeg-fdproxy's bench/RESULTS.md, 2026-10-23: through fdproxy, a probe of an
  11-track MP4 read in 16 MB runs and was served 25 times its size, where the same file read directly
  touched 12 blocks of 1 MiB; with the patch it was served a tenth of its size.


### ffprobe's output quirks

- **Cause:** numbers come as strings, and "N/A" appears. A Matroska stream's duration is only a `DURATION`
  tag. The AAC `profile` is "" when the container does not say. Stream 0 may be cover art.
- **What we do:** `internal/node/probe/parse.go:175-205`; `internal/core/decide/classify.go:32-34`; a
  disposition-1024 filter (`internal/store/queries/read_through.sql:15`,
  `internal/core/library/streams.go:16-18`).
- **Evidence:** code comments only. [doc] Low priority, and could be merged into one entry.
  **[web]** no tracker issue found for the Matroska `DURATION` tag or the empty AAC profile (searched FFmpeg
  trac, 2026-10-08); related: [FFmpeg ticket 11584](https://trac.ffmpeg.org/ticket/11584), "ffprobe returns
  "n/a" for bitrate in opus audio file": new.


### A Matroska file's cues may list fewer keyframes than the picture has

- **What we do:** trust each cue, and read through a file without cues (D259 §2-3;
  `internal/node/container/doc.go:3-7`).
- **Evidence:** D259. [doc] This is a muxer's choice.
  **[web]** [RFC 9559 §22.1](https://www.rfc-editor.org/rfc/rfc9559#section-22.1): "each keyframe SHOULD be
  referenced by a CuePoint", a recommendation, not a requirement, so a conforming file may index fewer. No
  tracker issue found for a specific muxer (searched FFmpeg trac and GitHub, 2026-10-08).

### `dts2pts` guesses an H.264 IDR's time until it has read about 16 pictures past it, and times a run's first keyframe late

- **Symptom:** a re-timed copy of a flattened H.264 clip (B-frames, every pts set to its dts), read
  half a second past its run's last bound, made a last chunk that held the next chunk's first half
  second too: the muxer did not cut at the bound. An encode of the same clip, re-timed on its input,
  missed every cut, its first raw file holding two chunks.
- **Cause:** two things. At the end of its input, `dts2pts` (FFmpeg 8.1.3, pinned build) has no
  later picture to take a time from and guesses: each picture is given the one before it plus a
  frame. For H.264 this reaches back over an IDR read less than about 0.65 s (16 pictures at 24 a
  second) before the end: the IDR was given its own dts, three pictures early, below the muxer's cut
  50 ms before the bound. HEVC was right at half a second. And `dts2pts` gives each picture the dts
  of the packet at its rank in the picture order, so the first keyframe of a run, decoded first, is
  shown as long after its decode time as the B-frames reorder (two pictures here): a copied chunk
  is placed by its keyframe's composition offset, so that cancels, but an encode times every frame
  that much late, and its forced keyframes fall a picture or two after the bounds.
- **What we do:** a re-timed run reads a second past its last bound, not half a second; an encode's
  input is filtered by `dts2pts,setts=pts=PTS-STARTPTS+STARTDTS`, which shows its first keyframe at
  its decode time, the time the grid lists it at (`internal/node/chunks/arguments.go`). The film's
  own last few pictures keep a guessed time; an encode may drop the last one or two.
- **Evidence:** **[measured]** with the pinned build, a 12 s x264 clip, three B-frames, an IDR every
  2 s, flattened by `setts=dts=DTS-STARTDTS:pts=DTS-STARTDTS`, copied from `-ss 1` through `dts2pts`:
  the IDR at 6 s was timed 4.958 s (from the run's start) with `-to` 6.5 and 6.6, and right, 5.083 s,
  with `-to` 6.65 and later. `TestMake_APictureWhoseBFramesCarryNoDisplayTimesIsReTimedWhenMarked`.
  **[web]** not searched.

---

---

### A DVD title's clock can start again at 0 partway, and FFmpeg's program-stream seek then lands wrong

- **Technology:** DVD-Video (MPEG-2 program stream) read by FFmpeg's `mpegps` demuxer (8.1.3).
- **Symptom:** the owner's concert DVD (VQ73) played from its start, but a jump to its middle
  made runs that held 0.27 s and stopped ("FFmpeg cut it elsewhere"), and after two the film "cannot
  be converted". Its one 2 h 28 min title's SCR and PTS start again at 0 at 1:28:39 (a cell join), so
  the stream has two clocks; FFmpeg seeks a program stream by searching its timestamps, and lands in
  the wrong half below about 59 min and at the stream's end beyond.
- **What we do:** the node reads each played cell's first and last VOBU times from its navigation
  packs and, where a cell's clock does not carry on, rewrites every later pack's SCR, PTS and DTS to
  carry on, keeping each byte's place (D404; `internal/node/disc/clock.go`). FFmpeg's own `dvdvideo`
  demuxer, which we do not use (it needs libdvdnav), offsets packets the same way, from the same
  navigation-pack times, at every VOBU.
- **Evidence:** observed 2026-11-02 on the real disc; a restamped copy seeks within a frame.
  **[web]** FFmpeg trac #1438, "Seeking in vob file with timestamp discontinuities fails"; ffmpeg-devel
  2011-03, "DVD (MPEG2 Program Stream) with resetting DTS/PTS & SCR"; `libavformat/dvdvideodec.c`
  (`ptm_discont`, `ptm_offset`).

### FFmpeg's MP4 demuxer parses the whole index at every open, and says a stream's bit rate from all of it

- **Technology:** FFmpeg's `mov` demuxer (8.1.3-Jellyfin, pinned).
- **Symptom:** every run of file 15497, a 45.6 h MP4 with a 179 MB `moov` at its end, spent 4.0–4.7 s
  on production before its first packet, the picture run and the sound run each, whatever the seek.
- **Cause:** `mov_read_header` reads and expands every sample table of the movie box before it
  seeks; holding the bytes in memory does not help. Some of what it then says comes from the whole
  table: a stream's `bit_rate` is its samples' sizes added up over its whole duration (zero when all
  are one size), which a copy writes in its init's `btrt` and `esds`; its `dts_shift` is the least
  composition offset of every ctts entry but the last two; a ctts offset past 2^28 drops the table.
- **What we do:** a chunk run is served the file with its index cut down to its stretch, the bytes
  and duration cut away kept in a tail chunk no run reads, and a stretch whose least offset is not
  the track's falls back to the whole file (D512; `internal/node/container/trim.go`).
- **Evidence:** measured 2026-11-17 on production and in the sandbox (D512);
  **[source]** `libavformat/mov.c` (`mov_read_trak`'s `bit_rate` from `data_size`,
  `mov_update_dts_shift`, `mov_read_ctts`).

## Linux networking: netem, tc, loopback, BBR, iproute2


### netem's jitter reorders packets unless netem also has a `rate`; correlation does not prevent it

- **Symptom:** `delay 80ms 30ms 25%` reordered 47.4% of a 500 pkt/s stream and 22.6% of 50 pkt/s voice. BBR
  showed 5212 mostly spurious retransmissions.
- **Cause:** [source] each packet gets its own `time_to_send` in a time-sorted tfifo, and "correlation" only
  narrows the spread. A `pfifo` child does not help either, because it receives packets after the tfifo.
  **Contrary to the docs:** the man page's "replace tfifo with a FIFO" advice describes older kernels.
- **What we do:** each profile's netem stage carries `rate 1gbit` only to keep packets in order (RFC 8868's
  NR-BPDV). The bottleneck is a `tbf` child. D263 §1, correcting D262 §1.
- **Evidence:** `research/network-profiles.md` :38-51, §3.1, §3.3, §8 item 2 [measured, kernel 6.12,
  2026-10-07].
  **[web]** [tc-netem(8)](https://man7.org/linux/man-pages/man8/tc-netem.8.html): "Packets will also get
  reordered if jitter is large enough" because tfifo "keeps packets in order by time to send"; it still
  advises a `pfifo` child to avoid it, and calls delay correlation "not a true statistical correlation, but an
  approximation"; [Stack Overflow
  36994367](https://stackoverflow.com/questions/36994367/how-to-emulate-jitter-without-packet-reordering-using-tc-and-netem)
  reports the man page's `pfifo` child "doesn't work! Packets still get reordered", and one answer on Linux
  4.17 found reordering whenever the jitter exceeds the delay; [sch_netem.c
  (mainline)](https://github.com/torvalds/linux/blob/master/net/sched/sch_netem.c) `netem_enqueue`: only when
  `q->rate` is set does it take the queue's last `time_to_send` as the reference point ("Last packet in queue
  is reference point (now)"), so with `rate` no packet is scheduled before an earlier one, which confirms our
  cause. The only other workaround found (same Stack Overflow page) changes a fixed delay from a loop, which
  reorders too when the delay falls.


### netem's `limit` counts every packet it holds, including packets only being delayed (and on `lo`, both directions)

- **Symptom:** `limit 100`, meant as about a quarter-second queue, gave CUBIC a 472 ms smoothed RTT with no
  loss. The default limit of 1000 packets is about 2.4 s at 5 Mbit/s.
- **What we do:** netem `limit 100000`, with the queue bounded by a `tbf … latency` child. With `rate`, netem
  also folds propagation delay into the queue, so delay goes in netem and the bottleneck in tbf.
- **Evidence:** `research/network-profiles.md` :51-53, §3.1-§3.2, §8 item 3; `research/voice-bad-links.md`
  (`q_netem.c` `.limit = 1000`); an earlier commit. D263 §1.
  **[web]** [tc-netem(8)](https://man7.org/linux/man-pages/man8/tc-netem.8.html): `limit` "Limits the maximum
  number of packets the qdisc may hold when doing delay";
  [sch_netem.c](https://github.com/torvalds/linux/blob/master/net/sched/sch_netem.c) drops when `sch->q.qlen
  >= sch->limit`, delayed packets included; [Stack Overflow
  18792347](https://stackoverflow.com/questions/18792347/what-does-option-limit-in-tc-netem-mean-and-do)
  quotes Stephen Hemminger: "The value 1000 is low, you want about 50% more than the max packet rate * delay,
  unless you are trying to emulate a router with a small queue", and an answerer uses `limit 100000`, as we
  do.


### The loopback's 64 KB MTU and GSO make netem and tbf see 64 KB packets

- **Symptom:** "a TCP packet of the film held a voice packet behind it for a tenth of a second" at 5 Mbit/s.
  Voice was 1.1 s late under *congested*, and much of that was the emulation's fault.
- **What we do:** `./dev` runs `ip link set dev lo mtu 1500 gso_max_size 1500` as root when the container
  starts (`dev:206-217`, `LOOPBACK_MTU`). The acceptance refuses a loopback that has not been set this way.
- **Evidence:** `research/network-profiles.md` §3.5; `research/voice-bad-links.md` §6; D262 §1; commit
  An earlier commit [measured 2026-10-07].
  **[web]** [loopback.c](https://github.com/torvalds/linux/blob/master/drivers/net/loopback.c):
  `loopback_setup` gives `lo` an MTU of `64 * 1024`, software GSO and `GSO_MAX_SIZE`;
  [sch_tbf.c](https://github.com/torvalds/linux/blob/master/net/sched/sch_tbf.c) segments a GSO packet only
  when it is larger than the bucket (`qdisc_pkt_len(skb) > q->max_size`), so a 64 KB burst passes a 64 KB
  packet whole; [sch_netem.c](https://github.com/torvalds/linux/blob/master/net/sched/sch_netem.c) segments
  GSO packets only when it corrupts. No public report of the effect on voice found (searched Stack Exchange,
  2026-10-08).


### One qdisc on `lo` is one shared link for both directions and both browsers

- **Symptom:** 5 Mbit/s is about 2.5 Mbit/s for each viewer, an RTT counts the queue twice, and TURN-relayed
  voice crosses the link twice.
- **What we do:** profiles are sized for both clients, with `iceTransportPolicy: "all"`. Per-browser network
  namespaces are deferred (D263 §4).
- **Evidence:** `research/network-profiles.md` §3.4 [measured]. [doc] This is inherent to loopback, not a
  bug. **Unsure** whether it belongs.
  **[web]** [Stack Overflow
  21614595](https://stackoverflow.com/questions/21614595/netem-and-tcpdump-loopback-interface-differing-ingress-and-egress):
  100 ms of netem on `lo` delays a ping to 127.0.0.1 by 200 ms, the queue counted twice as here;
  [tc-netem(8)](https://man7.org/linux/man-pages/man8/tc-netem.8.html) recommends netem "on the ingress of the
  receiver host" for realistic TCP results, which per-browser namespaces would allow.


### `tbf`'s `burst` must be at least rate/HZ, or the rate is never reached

- **What we do:** a 16-64 KB burst. **Evidence:** `research/network-profiles.md` :190-191. [doc] Low priority.
- **Evidence:** **[web]** [tc-tbf(8)](https://man7.org/linux/man-pages/man8/tc-tbf.8.html): "The minimum
  buffer size can be calculated by dividing the rate by HZ"; "For 10mbit/s on Intel, you need at least 10kbyte
  buffer if you want to reach your configured rate!" Documented, not a bug.


### Mainline Linux has only BBRv1, and `tcp_bbr` must already be loaded for an unprivileged process

- **Symptom:** `setsockopt(TCP_CONGESTION, "bbr")` returns ENOENT as a normal user, while root autoloads the
  module. Falling back to CUBIC matters: at 3% random loss CUBIC carried 1.0 of 20 Mbit/s, against BBR's
  17.7.
- **Cause:** [source] `tcp_ca_find_autoload` needs CAP_NET_ADMIN. BBRv3 is still out of tree (announced for
  mainline in 2023).
- **What we do:** listeners ask for BBR, accepted connections inherit it, and the server logs once and keeps
  the default where BBR is missing. The host loads `tcp_bbr`.
  `internal/platform/pacing/listen.go:10-21`; `internal/platform/pacing/socket_linux.go:43-55`;
  `cmd/orpheum/https.go:74-80`; `deploy/staging/README.md:34-37`.
- **Evidence:** D263 §3; `research/network-profiles.md` §5-§6 [measured + source]; an earlier commit;
  `TestListenConfig_AcceptsConnectionsThatSendWithBBRWhereTheKernelHasIt`.
  **[web]** [tcp_cong.c](https://github.com/torvalds/linux/blob/master/net/ipv4/tcp_cong.c):
  `tcp_ca_find_autoload` calls `request_module` only `if (!ca && capable(CAP_NET_ADMIN))`, else ENOENT;
  [tcp_bbr.c](https://github.com/torvalds/linux/blob/master/net/ipv4/tcp_bbr.c) registers with
  `TCP_CONG_NON_RESTRICTED`, so once loaded it is usable unprivileged even though
  [tcp(7)](https://man7.org/linux/man-pages/man7/tcp.7.html) says unprivileged processes are limited to
  `tcp_allowed_congestion_control` (default "reno" plus the default algorithm) [measured here: an unprivileged
  `setsockopt("bbr")` succeeds with the module loaded]; [google/bbr v3
  README](https://github.com/google/bbr/blob/v3/README.md): BBRv3 is still a separate kernel branch "intended
  to enable research collaboration and wider testing".


### iproute2's `ip` drops file capabilities, so `setcap` on `ip` is useless (`tc` keeps them)

- **What we do:** `setcap cap_net_admin+ep` on `tc` only (`deploy/Containerfile:109-115`). The loopback's
  MTU is set with `ip` as root via `docker exec --user 0` when the container starts (`dev:210`).
- **Evidence:** the `dev:210` comment; an earlier commit. **Cause unverified in the repo.** From general
  knowledge, `ip` calls `drop_cap()` (lib/utils.c) for non-root users unless CAP_NET_ADMIN is inheritable.
  **[web]** confirms the cause: [iproute2
  lib/utils.c](https://github.com/iproute2/iproute2/blob/main/lib/utils.c) `drop_cap()` clears every
  capability for a non-root user unless CAP_NET_ADMIN is in the process's inheritable set, and `ip/ip.c` calls
  it except for `ip vrf exec`; `tc/tc.c` never calls it. Added by
  [ba2fc55b](https://github.com/iproute2/iproute2/commit/ba2fc55b99f8363c80ce36681bc1ec97690b66f5) (2018) and
  relaxed by [9b13cc98](https://github.com/iproute2/iproute2/commit/9b13cc98f5952f62b825461727c8170d37a4037d)
  ("do not drop capabilities if net_admin=i is set", for callers using ambient capabilities). **Better
  workaround:** a caller holding CAP_NET_ADMIN as an inheritable and ambient capability (e.g. `setpriv
  --inh-caps +net_admin --ambient-caps +net_admin ip ...`) keeps it through `ip` without root; root via
  `docker exec --user 0` stays simpler for us.


### netem orphans delayed packets (`skb_orphan_partial`), so TCP Small Queues does not hold the sender back

- **Evidence:** `research/network-profiles.md` §3.1 [source]. This is context; it forced no workaround.
  **Probably exclude.**
  **[web]** [sch_netem.c](https://github.com/torvalds/linux/blob/master/net/sched/sch_netem.c): "If a delay is
  expected, orphan the skb" (`if (q->latency || q->jitter || q->rate) skb_orphan_partial(skb)`);
  [tc-netem(8)](https://man7.org/linux/man-pages/man8/tc-netem.8.html) LIMITATIONS: "Due to mechanisms like
  TSQ (TCP Small Queues), for TCP performance test results to be realistic netem must be placed on the ingress
  of the receiver host."

---

---

## Linux kernel and OS (other)


### A flock lock outlives its close while a child process the same program is starting has not yet exec'd

- **Symptom:** a server stopped in the test binary, its lock file closed, and started again at once
  on the same instance found the lock held: "the instance is in use by a running server", under
  load, in `cmd/orpheum`'s tests (`TestServe_DiscardsACacheFromAnotherVersionAndBuildsItAgain` in a
  `make check`, `TestPlayback_WhatAWholeFilmPrepareLeftOnTheNodesDiskIsEvictedAtItsHello` in a
  `-count=5` run, 2026-12-01), whose nodes start the fake FFmpeg in the same process.
- **Cause:** a `flock` lock belongs to the open file description, not the descriptor. A child forked
  while the descriptor is open shares the description until its exec closes it (Go opens every file
  close-on-exec), so closing the parent's descriptor in that window leaves the lock held. Holding
  `syscall.ForkLock` around the close narrows the window but does not shut it (measured: one of five
  300-cycle runs still failed); the vfork'd parent resumes before the child's exec has closed its
  close-on-exec descriptors (kernel source, unverified here).
- **What we do:** `Lock.Release` in `internal/core/instancedir/lock_unix.go` unlocks with `LOCK_UN`
  before closing, which drops the lock from the shared description whoever else holds it.
  `TestLockInstance_IsFreeOnceReleasedWhileTheProcessStartsChildren`.
- **Evidence:** [measured] a scratch program that closed and retook a flock lock 10 s while eight
  goroutines ran `/bin/true` failed 58% of retakes; that test fails 30 runs of 30 without the
  unlock and passes 30 of 30 with it. **[web]** flock(2): "Locks created by flock() are associated
  with an open file description … the lock is released either by an explicit LOCK_UN operation on
  any of these duplicate file descriptors, or when all such file descriptors have been closed."


### A process in uninterruptible disk wait ignores even SIGKILL

- **What we do:** a run that outlives SIGKILL is "left running", listed as stuck, and its slot is freed.
  `internal/node/execx/execx.go:41-44,357-377`; `stuck.go:11-12`.
- **Evidence:** D233 §10. [doc]
  **[web]** [LWN, "TASK_KILLABLE" (2008)](https://lwn.net/Articles/288056/): a `TASK_UNINTERRUPTIBLE` sleeper
  "will wait forever and there is usually nothing that anybody can do about it short of rebooting";
  `TASK_KILLABLE` (merged in 2.6.25) lets fatal signals through for code converted to it, the NFS client among
  the first, so whether SIGKILL works depends on the wait; a block-device read wait usually stays unkillable.


### Pdeathsig fires when the starting *thread* ends, not the process

- **Symptom:** CI, 2026-12-03: `TestRunWatched_APausedStreamedRunReadsNothingUntilContinued` failed
  with its FFmpeg `signal: killed`, nothing of the node's having killed it. An idle run (a thumbnail
  sheet's, a speed trial's) started its tool on a goroutine locked to its thread and ended with the
  tool, which ends the thread; Go had started another run's tool on that thread before the idle
  goroutine took it, and the kernel killed that one too. A program doing only this killed 37 of
  40 children.
- **What we do:** the node never ends a thread of its own: every idle run starts on the runner's
  one idle thread, which lives as long as the node (`idleThread`,
  `internal/node/execx/process_linux.go`).
- **Evidence:** `prctl(2)`; the CI run; the program.
  **[web]** [PR_SET_PDEATHSIG(2const)](https://man7.org/linux/man-pages/man2/PR_SET_PDEATHSIG.2const.html)
  CAVEATS: the "parent" is "the thread that created this process", so the signal comes when that thread
  terminates; [golang/go#27505](https://github.com/golang/go/issues/27505) (closed 2026-08-12) made Go's
  `SysProcAttr.Pdeathsig` doc say "the signal is sent on thread termination, which may happen before process
  termination"; [golang/go#14592](https://github.com/golang/go/issues/14592) ("let idle OS threads exit",
  open) is why Go threads normally live on, though a goroutine that exits while `runtime.LockOSThread`-ed ends
  its thread.


### Opening a named pipe read-only blocks until a writer appears

- **Symptom:** a pipe placed where a media file was held a byte request and its goroutine forever.
- **What we do:** open with `O_NONBLOCK` before the regular-file check.
  `internal/node/confine/mediaroot.go:81-88`.
- **Evidence:** commit "fix(confine): opening a file under a media root never waits for a pipe's writer" (2026-09-29). [doc] POSIX behaviour.
  **[web]** [fifo(7)](https://man7.org/linux/man-pages/man7/fifo.7.html): "Normally, opening the FIFO blocks
  until the other end is opened also"; with O_NONBLOCK, "opening for read-only succeeds even if no one has
  opened on the write side". Documented, as we do.


### Whether Landlock is available depends on the kernel's boot configuration, and the errno says why

- **Symptom:** `landlock_create_ruleset(...) → -1, errno 95` in an ordinary container. D112 first blamed
  Docker, wrongly. Proxmox VE leaves Landlock out of `CONFIG_LSM`, and Synology's kernels predate it (ENOSYS).
- **What we do:** the errno is mapped to a cause and a remedy. `internal/node/confine/landlock_linux.go:95-118`;
  `deploy/staging/README.md:99-101`.
- **Evidence:** D112; `research/audit-2026-09-23.md` §4.1 [measured]; VQ9.
  **[web]**
  [landlock_create_ruleset(2)](https://man7.org/linux/man-pages/man2/landlock_create_ruleset.2.html):
  EOPNOTSUPP means "Landlock is supported by the kernel but disabled at boot time";
  [landlock(7)](https://man7.org/linux/man-pages/man7/landlock.7.html): the `lsm=` boot parameter "must
  contain the string landlock", falling back to `CONFIG_LSM`; Proxmox's kernel build
  [config-common.opts](https://git.proxmox.com/?p=pve-kernel.git;a=blob_plain;f=debian/rules.d/config-common.opts;hb=HEAD)
  sets `CONFIG_LSM lockdown,yama,integrity,apparmor`, without landlock, confirming our Proxmox cause (remedy:
  add `landlock` to `lsm=` on the kernel command line).


### x32 syscalls share AUDIT_ARCH_X86_64, so a seccomp denylist can be bypassed

- **What we do:** refuse every number at or above `x32Bit`. `internal/node/confine/arch_linux_amd64.go:13-23`.
- **Evidence:** commit "feat(node): every FFmpeg run is confined by Landlock and seccomp through a re-exec shim (cut-a §7)". [doc]
  **[web]** [seccomp(2)](https://man7.org/linux/man-pages/man2/seccomp.2.html): "The x86-64 ABI and the x32
  ABI both use AUDIT_ARCH_X86_64"; a policy "must either deny all syscalls with __X32_SYSCALL_BIT or it must
  recognize syscalls with and without" it, or it "can be bypassed"; before Linux 5.4 numbers 512-547 were also
  accepted with confused semantics. Our refusal of every number at or above the x32 bit is the man page's
  first option.


### The kernel's `rotational` flag is wrong behind a USB bridge

- **Symptom:** the owner's USB SSD on the development NAS read as spinning.
- **What we do:** prefer udev's `ID_ATA_ROTATION_RATE_RPM`, and treat a "spinning" disk behind USB as unknown.
  `internal/node/hardware/storage.go:210-230`.
- **Evidence:** D240 §5; [owner] VQ17, 2026-10-03.
  **[web]** [sd.c](https://github.com/torvalds/linux/blob/master/drivers/scsi/sd.c)
  `sd_read_block_characteristics` clears the rotational flag only when VPD page B1 reports a rotation rate of
  1 (non-rotating), so a disk is "rotational" by default; [usb-storage
  scsiglue.c](https://github.com/torvalds/linux/blob/master/drivers/usb/storage/scsiglue.c) sets
  `skip_vpd_pages` ("Some devices don't handle VPD pages correctly"), so behind a usb-storage bridge the page
  is never read; [Ask Ubuntu
  911007](https://askubuntu.com/questions/911007/ssd-features-rotational-discard-not-detected-properly-via-usb)
  reports the same for an SSD over USB. The common fix others use is a udev rule writing `queue/rotational`,
  which changes the kernel's flag, not our reading of it.


### btrfs and ZFS mounts do not name a block device

- **What we do:** follow btrfs through `/sys/fs/btrfs` and ZFS through udev. `./dev` bind-mounts the host's
  `/run/udev`. `internal/node/hardware/storage.go:261-263,339-340`.
- **Evidence:** D240 §5. [doc]
  **[web]** [Unix & Linux
  137344](https://unix.stackexchange.com/questions/137344/get-device-with-major-number-0-btrfs-subvolume): a
  btrfs subvolume's device number has major 0, an anonymous device that names no block device; no
  authoritative kernel document found for ZFS (searched Stack Exchange, 2026-10-08), where the mount source is
  a dataset name.


### A UDP socket bound to every address replies from the routing table's choice of source

- **What we do:** TURN listens on the tunnel's address `10.77.0.2`. `internal/core/turn/doc.go:28-29`;
  `deploy/vps/README.md:121-124`.
- **Evidence:** VQ19 (the owner's VPS). [doc]
  **[web]** [IP_PKTINFO(2const)](https://man7.org/linux/man-pages/man2/IP_PKTINFO.2const.html): a datagram
  socket can receive the packet's destination address and set the source on `sendmsg`, which is the standard
  way one wildcard socket replies from the address it was reached on; no tracker entry, it is how routing
  works. **Better workaround:** IP_PKTINFO/IPV6_PKTINFO would keep a wildcard listener correct on a
  multi-homed host, if the TURN library supported it (not checked); binding the tunnel address, as we do, is
  simpler.


### Unix socket paths are limited to 108 bytes on Linux and 104 on macOS

- **What we do:** `maxSocketPathBytes = 103` (`internal/platform/unixsocket/listen.go:14-16`), plus
  `--run-dir`. **Evidence:** D242 §8. [doc]
- **Evidence:** **[web]** [unix(7)](https://man7.org/linux/man-pages/man7/unix.7.html): "On Linux, sun_path is
  108 bytes in size", "some implementations have sun_path as short as 92 bytes", and a 108-byte path loses its
  null terminator when read back (BUGS); Apple's [xnu
  bsd/sys/un.h](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/sys/un.h) declares
  `sun_path[104]`.


### inotify does not work over SMB/NFS and runs out of watches silently

- **What we do:** periodic scans correct missed events (D27, D60). **Evidence:** working-notes.md [web].
- **Evidence:** **[web]** [inotify(7)](https://man7.org/linux/man-pages/man7/inotify.7.html): it "does not
  catch remote events that occur on network filesystems. (Applications must fall back to polling"; past
  `max_queued_events` events "are dropped, but an IN_Q_OVERFLOW event is always generated";
  [inotify_add_watch(2)](https://man7.org/linux/man-pages/man2/inotify_add_watch.2.html) returns ENOSPC when
  `max_user_watches` is reached. **Contradicts:** running out of watches is not silent at the API: adding a
  watch fails with ENOSPC ("no space left on device", easily misread) and a full queue reports IN_Q_OVERFLOW;
  it is silent only where a library drops those errors.


### The NFS client's default timeout is 60 s, retransmitted twice

- **What we do:** a 2-minute stall window for a run of chunks, after a minute's grace for its first
  (`internal/node/chunks/maker.go`); the whole-film prepare's was 3 minutes until it was retired (D344).
  **Evidence:** the comment. [doc] Low priority.
- **Evidence:** **[web]** [nfs(5)](https://man7.org/linux/man-pages/man5/nfs.5.html): "For NFS over TCP the
  default timeo value is 600 (60 seconds)", with linear backoff (each retransmission adds `timeo`, up to 600
  s); without `retrans` "the NFS client tries ... each TCP request twice", then logs "server not responding";
  and the default `hard` mount retries "indefinitely", so a read on a dead server never fails on its own, it
  only stalls (`soft` returns EIO, `softerr` ETIMEDOUT).

### A hard NFS share passed on by virtiofs hangs its readers past SIGKILL

- **What we do:** every read of a root goes through the node's disk gate (`internal/node/diskwatch`):
  one that has not returned within its window (30 s for an open, 5 s for a measure) is answered as a
  stall on its disk, which makes the root unavailable, and every other read of that root is answered
  so at once while it stays stuck, so a dead share holds one stuck thread of the node's. An I/O error,
  stale handle or timeout, what a `soft` mount returns, is the same stall. The node reads the mount
  options and the System page warns of a hard NFS share, or notes a virtiofs, 9p or FUSE one whose
  share it cannot see (`shareFinding`); docs/users/setup-problems.md says to mount it `soft`.
- **Evidence:** staging, 2026-10-21: the production NAS went down with its NFS export mounted `hard` on the VM
  and passed into the sandbox by virtiofs; a chunk run's open of a film blocked, the node's status
  blocked on statfs, and after SIGQUIT the node stayed a zombie with 103 threads in the share, which
  `docker` could neither stop nor replace until the production NAS came back. **[web]**
  [nfs(5)](https://man7.org/linux/man-pages/man5/nfs.5.html) as above: `hard` retries "indefinitely".
  Through virtiofs the wait is a FUSE request to virtiofsd on the host, itself stuck on the hard
  mount, so the NFS client's `TASK_KILLABLE` (see "A process in uninterruptible disk wait ignores
  even SIGKILL") did not let SIGKILL through.
  **A `soft` mount does not change this through virtiofs:** once a request has reached virtiofsd
  the guest waits for it uninterruptibly, since virtio-fs implements no FUSE interrupt (a TODO in
  the kernel source), and the flush a killed process sends as it closes its files waits too; staging
  saw FFmpeg children outlive their kill on the soft NFSv3 share, 2026-10-21, and exit only once the
  share answered. **[source]** [nfs-client-recovery-2026-10-21.md](design/research/nfs-client-recovery-2026-10-21.md) §3, §5.

### A Linux NFS client resumes reads only tens of seconds after its server is back

- **Symptom:** the NAS's cable was out for about 50 s; reads blocked on the soft NFSv3 share returned
  only about 48 s after it went back in, while nothing in Orpheum waited.
- **Cause:** TCP's retransmission back-off on the NFS connection, which no NFS option controls. For
  NFSv3 the kernel keeps the connection for 180 s whatever `timeo` and `retrans` say, so a shorter
  outage never closes it and sunrpc's reconnect never runs; meanwhile TCP doubles its wait between
  retransmissions (0.2 s up to 120 s), and the next one after the server is back can be most of a
  minute away. The mechanism is read in the source; that it is exactly this 48 s is unverified (no
  capture was taken).
- **What we do:** nothing in the code can shorten it; a root comes back within a status or a probe
  of the reads resuming (D326, D327). `net.ipv4.tcp_rto_max_ms` (kernel 6.15 or later; Debian 13's
  6.12 has none) caps the back-off on the host that mounts the share; docs/users/setup-problems.md.
- **Evidence:** **[staging]** 2026-10-21: stuck chunk runs returned at 19:08:05 and 19:08:09 for a
  cable back at about 19:07:17. **[web]** [nfs-client-recovery-2026-10-21.md](design/research/nfs-client-recovery-2026-10-21.md) §1, §2, with the
  linux-nfs and LKML threads it cites.

### NFSv4.1 and later clients can deadlock after the server is unreachable

- **Symptom:** after cable pulls, the client's NFSv4.2 soft mount of the NAS stopped answering for
  good: its state manager waited in `nfs4_begin_drain_session`, READs queued at `call_start` were
  never sent, so the soft timeout never fired, and the NAS showed the client's callback state DOWN.
- **Cause:** a known client deadlock around a down callback path and session slot draining,
  reported on linux-nfs in 2025-12, 2026-03 and 2026-05 with no fix yet. Separately, every NFSv4
  client marks its requests so a soft request already sent does not time out while the connection
  counts as up, so v4 reads hang through an outage where v3's fail.
- **What we do:** the media share is mounted NFSv3 soft (docs/users/setup-problems.md).
- **Evidence:** **[staging]** 2026-10-21, the VM host's mount of the production NAS. **[web]**
  [nfs-client-recovery-2026-10-21.md](design/research/nfs-client-recovery-2026-10-21.md) §6.

### On a network share, `stat` may answer from cache after the server is gone; `statfs` never does

- **Symptom:** a `stat` of a share's directory can succeed for up to a minute after its server went
  away; a `statfs` waits on the server.
- **Cause:** the NFS (and FUSE) attribute cache answers `stat` within its timeout, and `softreval`
  (which `softerr` turns on too) makes a failed revalidation report success; `statfs` is always an
  RPC to the server.
- **What we do:** a probe of a root ends in a `statfs`, which is what makes "readable" mean the share
  is there (`internal/node/byteserver/probe.go`, D327); setup-problems.md says not to add `softreval`.
- **Evidence:** **[source]** [nfs-client-recovery-2026-10-21.md](design/research/nfs-client-recovery-2026-10-21.md) §4.

---

---

## Docker, hosts and the network path


### Docker hands an NVIDIA card over by a CDI device or by its `nvidia` driver, and `--gpus all` may ask for neither

- **Symptom:** on the GPU test machine (rootless Docker 29.9.2, a CDI spec from `nvidia-ctk cdi generate`, no
  toolkit hook), `docker run --gpus all` failed with "AMD CDI spec not found", and `--gpus
  driver=nvidia` and compose's `driver: nvidia` reservation with "could not select device driver
  "nvidia""; `--device nvidia.com/gpu=all` worked, in `docker run` and in compose's `devices`.
- **What we do:** the install script tries the CDI device, then the `nvidia` driver, on the image
  itself, and writes whichever worked (D333; `internal/deployment/templates/install.sh`
  `nvidiaAccess`).
- **Evidence:** measured on the GPU test machine, 2026-10-23. Docker registers its `nvidia` device driver only
  when `nvidia-container-runtime-hook` is on the daemon's path, which the toolkit's full package
  installs; with no driver named, Docker 29 also tries AMD's CDI devices.


### A CDI spec names the driver's files as they were when it was made

- **Symptom:** a container given `nvidia.com/gpu=all` failed to start with "open
  /run/nvidia-persistenced/socket: no such file or directory" an hour after its spec was made; then
  `nvidia-ctk cdi generate` and `nvidia-smi` failed with "Driver/library version mismatch".
- **What we do:** the install script's trial catches it and installs without the card, saying so;
  `docs/users/setup-problems.md` says to restart after a driver update and make the spec again.
- **Evidence:** the GPU test machine, 2026-10-23: unattended upgrades replaced the 580.178 driver's libraries with
  580.196 at 10:57 while its kernel module stayed 580.178 until a restart. The toolkit 1.18 and later
  regenerates its own spec (`nvidia-cdi-refresh`); one made by hand does not.


### Rootless Docker's userland proxy hides every client's address

- **Symptom:** under rootless Docker every request reached the core from Docker's own gateway
  (`172.17.0.1` in a probe container, "direct from away" in the core's log), so no admin was ever at
  home and every admin call failed with "administering works only from the server's own network".
- **What we do:** the install script, under rootless Docker, reports whether the daemon's
  `daemon.json` turns the userland proxy off, and if not gives the fix in order: `br_netfilter`
  loaded by root, then `"userland-proxy": false`, then the daemon restarted
  (`docs/users/setup-problems.md`). Verifying it is VQ54.
- **Evidence:** the GPU test machine, 2026-10-23 (Docker 29.9.2 rootless, RootlessKit 3.3.0, builtin port driver).
  With the proxy off and no `br_netfilter`, the daemon would not start: "cannot restrict
  inter-container communication or run without the userland proxy: stat
  /proc/sys/net/bridge/bridge-nf-call-iptables". **[web]** RootlessKit 3.0 keeps the source address
  on its builtin port driver by IP_TRANSPARENT once Docker's proxy is off
  ([v3.0.0](https://github.com/rootless-containers/rootlesskit/releases/tag/v3.0.0)); 3.2.0 broke it
  and 3.3.0 (2026-10-14) fixed it
  ([rootlesskit#648](https://github.com/rootless-containers/rootlesskit/issues/648)); Canasta met the
  same and recommends the same fix
  ([Canasta-CLI#2231](https://github.com/CanastaWiki/Canasta-CLI/issues/2231)) (checked 2026-10-23).


### Rootless Docker maps a container's root to the user, and every other user to a subordinate ID

- **Symptom:** the install script failed under rootless Docker with "open /var/lib/orpheum/values.toml:
  permission denied": it ran write-deployment as `--user $(id -u):$(id -g)`, which rootless Docker
  maps to one of the user's subordinate IDs, not to the user who owns the directory.
- **What we do:** where `docker info` names `rootless` among its security options, the script runs
  write-deployment as `0:0`, which is the user on the host, and the services run so.
- **Evidence:** the GPU test machine, 2026-10-23 (Docker 29.9.2 rootless).


### Docker Desktop for Mac refuses a socket's chmod in a folder of the Mac, and the host network is its VM's

- **Symptom:** on an M4 Mac with Docker Desktop 4.43.1, the docker route's compose file left
  orpheum-core unhealthy and orpheum-node never started; the core's health said "the node channel
  could not start: make /run/orpheum/core/core.sock mode 0600: chmod …: invalid argument". With the
  core on `network_mode: host`, no browser on the Mac reached it either, unless Docker Desktop's
  host networking setting was turned on.
- **Cause:** Docker runs in a VM on a Mac. `/run/orpheum` was the data folder's `run/`, a folder of
  the Mac shared into the VM (virtiofs), where a socket is made but a chmod of it fails; and the
  "host" network is the VM's, not the Mac's. OrbStack takes both, and an Intel Mac on Docker Desktop
  2.3 (Docker 19.03) did not show the chmod failure.
- **What we do:** a compose file for a Mac alone, the `mac` route, `deploy/mac/compose.yaml` (D589
  §2): `/run/orpheum` is a named volume the core and the node both mount, which orpheum-folders gives
  the services' user, and the core publishes its ports (plain HTTP, this machine's on 127.0.0.1, and
  8444 TCP and UDP) in place of the host's network, taking this machine's port on every address of
  its own network. The files every other route ships are not changed. On that route alone the core,
  whose interfaces are the VM's, guesses no address at home and learns the Mac's private address a
  request at home names, though it holds it not (D592).
- **Evidence:** **[owner]** the M4's walk on Docker Desktop 4.43.1 and OrbStack, and the Intel Mac's
  hand-changed file with published ports, 2026-11-28/29; the Mac file itself is not yet walked.
  **[web]** Docker's own report has a chmod of a socket on its VMM virtiofs backend fail, the socket
  then giving "Invalid argument"
  ([desktop-feedback#710](https://github.com/docker/desktop-feedback/issues/710), moby#53805); others
  met the same EINVAL and moved the socket onto a named volume
  ([getpaseo/paseo#10577](https://github.com/getpaseo/paseo/issues/10577),
  [jfryman/ferry#51](https://github.com/jfryman/ferry/pull/51)) (checked 2026-11-29).


### Docker Desktop for Windows shares a folder over 9P, names it by a Windows path, and hands every connection from its gateway

- **Symptom:** on a Windows 11 VM with Docker Desktop 29.9.3 on WSL 2 3.0.5, the core refused a data
  folder bound from Windows: "…/core/persistent is on 9P, a network filesystem; SQLite's locking is
  not reliable there". A media folder's path, such as `C:/win-test/media`, is no valid path inside a
  container, so `--media` could not name it. The core saw 172.17.0.1 as the source of every TCP and
  UDP connection, from the house and the internet alike.
- **Cause:** Docker runs in WSL 2's VM. A folder of Windows is shared into it over 9P, a network
  filesystem, whose locks SQLite cannot rely on; a named volume is in WSL's own ext4. Published
  ports reach the container through the VM's NAT, as on a Mac.
- **What we do:** the `windows` route, `deploy/windows/compose.yaml` (D594): the data in a named
  volume, the node mounting its part by `volume: {subpath: node}`; each media folder at
  `/media/1` to `/media/4`, given to `--media`, an unset one the empty volume and no folder; the
  ports published and the away port, 8445, telling away from home, as on a Mac (D593). A Windows
  folder's files are readable by any user in the container, so the media needs no ownership.
- **Evidence:** **[measured]** the Windows 11 VM trial, 2026-11-29: with the data in a named volume
  the core and the node started healthy, and a film mounted read-only from a Windows folder was
  scanned and played, transcoded at 1080p, in a browser on the LAN. Not yet looked up online.


### Windows Firewall's unanswered prompt for Docker Desktop Backend leaves block rules

- **Symptom:** the server answered on the Windows PC itself and on no other device, though its
  ports were published.
- **Cause:** the first port published shows a **Windows Security Alert** for **Docker Desktop
  Backend**. Unanswered or cancelled, it leaves two inbound Block rules named "Docker Desktop
  Backend" for Public networks, and a block beats any allow. Windows often marks a home network
  Public.
- **What we do:** the install guide (On Windows) says to allow it on Private and Public networks,
  and, if it was missed, to delete the block rules and allow
  `C:\Program Files\Docker\Docker\resources\com.docker.backend.exe` (D594 §5).
- **Evidence:** **[measured]** the Windows 11 VM trial, 2026-11-29: other devices reached the server
  once the block rules were removed and the allow rule made. **[web]** others meet the same
  (2026-11-30): a published port reachable on the PC alone until `com.docker.backend.exe` is
  allowed on both profiles, in Docker's forum
  (<https://forums.docker.com/t/cant-access-exposed-ports-from-other-pc-in-the-network/91150>)
  and docker/for-win issue 4391 (<https://github.com/docker/for-win/issues/4391>). Some report it
  with the firewall off too, which is another cause (WSL's port forwarding), not this one.


### Docker Desktop for Windows does not start before WSL is installed

- **Symptom:** Docker Desktop, started on a Windows without WSL, said "Docker Desktop is unable to
  start".
- **Cause:** its default backend is WSL 2, which a fresh Windows does not have.
- **What we do:** the install guide (On Windows) runs `wsl --install` first (D594 §5).
- **Evidence:** **[measured]** the Windows 11 VM trial, 2026-11-29.


### An old Docker's seccomp profile refuses clone3

- **Symptom:** on an Intel Mac with Docker Desktop 2.3 (engine 19.03), the core aborted at start:
  "runtime/cgo: pthread_create failed: Operation not permitted".
- **Cause:** the engine's default seccomp profile predates clone3 and refuses it with EPERM rather
  than ENOSYS, so the C library does not fall back to clone.
- **What we do:** the install guide asks for a current Docker Desktop or OrbStack on a Mac (D594).
  No file loosens seccomp.
- **Evidence:** **[measured]** the Intel Mac, 2026-11-29. **[web]** (2026-11-30) glibc 2.34
  makes threads with clone3 and falls back to clone only on ENOSYS; Docker before 20.10.10 answers
  a system call its profile does not know with EPERM. Its fix is 20.10.10; the workaround others
  use, `seccomp=unconfined`, we do not take
  (<https://medium.com/nttlabs/ubuntu-21-10-and-fedora-35-do-not-work-on-docker-20-10-9-1cd439d9921>,
  <https://github.com/elastic/apm-server/issues/6238>).


### Docker keeps a container's log without end, and Synology's Container Manager shows only its own driver's

- **Symptom:** none yet on a household's machine: Docker's default driver, `json-file`, has no cap, so
  a server left running writes its log to the disk Docker lives on until that is full. On a Synology,
  a compose file naming `json-file` for a service leaves that container's Log tab in Container
  Manager empty, though `docker logs` still answers.
- **Cause:** `json-file` rotates only when given `max-size`. DSM's Docker runs with a driver of its
  own, `db`, as its default, which is what Container Manager's Log tab reads; a service's `logging:`
  block replaces it.
- **What we do:** each compose file but Synology's caps the server's and the media node's log at three
  files of 10 MB (`internal/deployment/templates/household.yaml`, compose file version 3);
  Synology's names no driver, so DSM's stays.
  `TestComposeFiles_CapTheLogDockerKeepsOfTheServerAndTheNode`.
- **Evidence:** **[web]** Docker's documentation of the json-file driver: `max-size` "defaults to -1
  (unlimited)" ([docs.docker.com](https://docs.docker.com/engine/logging/drivers/json-file/)); projects
  that set `json-file` in a compose file and found the Log tab empty on DSM, and took the block out
  ([gregwym/compose-cd-engine#20](https://github.com/gregwym/compose-cd-engine/pull/20),
  [turesheim/eclipse-timekeeper#704](https://github.com/turesheim/eclipse-timekeeper/pull/704),
  [gliderlabs/logspout#455](https://github.com/gliderlabs/logspout/issues/455)) (checked 2026-11-29).
  Not seen on a Synology of ours: none is at hand. Whether DSM bounds what its `db` driver keeps is
  not established.

### A container sharing another's network loses it when that container restarts alone

- **Symptom:** `./staging status` shows the core unhealthy after the tunnel's container restarted on its own.
- **What we do:** the tunnel never exits on failure and retries inside the same namespace
  (`deploy/staging/tunnel.sh:38-42`), and `./staging` recreates both containers. The behaviour is documented
  at `deploy/staging/README.md:94-98`.
- **Evidence:** the README. No date is given.
  **[web]** [docker/compose#10263](https://github.com/docker/compose/issues/10263), "restart behavior when
  using network_mode: service": closed by [docker/compose#10273](https://github.com/docker/compose/pull/10273)
  (merged 2023-02-14), which makes `docker compose restart` restart the services that share the namespace too
  (`--no-deps` keeps the old behaviour); a restart by the daemon's restart policy still leaves them cut off.
  [moby/moby#11777](https://github.com/moby/moby/issues/11777), "Daemon restart not starting containers with
  shared network in the correct order (--network=container:...)": open since 2015 (checked 2026-10-08).


### Killing the `docker exec` client leaves the process running inside the container

- **Symptom:** a second `./dev make dev` ran two dev loops that fought over ports.
- **What we do:** `./dev --stop` removes the container.
- **Evidence:** an agent's working note (2026-10-02).
  **[web]** [moby/moby#9098](https://github.com/moby/moby/issues/9098), "Kill `docker exec` command will not
  terminate the spawned process": open since 2014, still reported in 2026; the exec kill API it needs
  ([moby/moby#35703](https://github.com/moby/moby/issues/35703),
  [moby/moby#41548](https://github.com/moby/moby/pull/41548)) is open and unmerged (checked 2026-10-08).
  Others tag the command (`exec -a <id>`) and `pkill` it inside the container before killing the client, or
  wrap exec to forward signals through the API.


### The dev container had no `tc` and no right to shape its network, and CI's container lacks `NET_ADMIN`

- **What we do:** iproute2 in the image, `--cap-add NET_ADMIN` (`dev:130-131`), and `NET_ADMIN` for CI.
- **Evidence:** D252, D261 §2; `research/audit-2026-10-06.md` Q2. This is Docker's capability model.
  **Unsure:** it may be just configuration.
  **[web]** [Docker's run reference](https://docs.docker.com/engine/containers/run/) lists `NET_ADMIN` among
  the capabilities not granted by default, which may be added; so this is documented configuration, not a bug
  (checked 2026-10-08).


### Ubuntu's AppArmor profile for `wg-quick` refuses PostUp's sysctl and nftables, even as root

- **Symptom:** `permission denied` from PostUp.
- **What we do:** a sysctl.d file and a separate `orpheum-forwards.service`. `deploy/vps/vps-wg0.conf:8-10`;
  `deploy/vps/README.md:59-61`.
- **Evidence:** [owner] the VPS, 2026-10-06.
  **[web]** The [upstream `wg-quick`
  profile](https://gitlab.com/apparmor/apparmor/-/raw/master/profiles/apparmor.d/wg-quick) (added 2025-02-07)
  lets its `sysctl` child write only `net/ipv4/conf/all/src_valid_mark` and runs `nft` and `ip` in narrow
  child profiles, which explains the denials; it ends with `include if exists <local/wg-quick>` for site
  additions. Related reports: [Launchpad
  #2133632](https://bugs.launchpad.net/ubuntu/+source/apparmor/+bug/2133632), "wg-quick segfaults when running
  in LXC -- apparmor" (Confirmed; `aa-complain wg-quick` works around it), and [Launchpad
  #2127851](https://bugs.launchpad.net/ubuntu/+source/apparmor/+bug/2127851), the same profile denying `stat`
  on 25.10 (Confirmed). No report about PostUp itself found (searched Launchpad, 2026-10-08). A rule in
  `/etc/apparmor.d/local/wg-quick` is the other route; ours keeps the forwarding out of the profile entirely.


### ufw silently drops forwarded packets

- **What we do:** `ufw route allow` rules. `deploy/vps/README.md:63-79`. [doc]
- **Evidence:** [doc] **[web]** [ufw(8)](https://manpages.ubuntu.com/manpages/noble/en/man8/ufw.8.html):
  routed traffic needs `route` rules (netfilter FORWARD chain) and IP forwarding enabled separately, and ufw's
  own sysctl settings "may be overridden" (checked 2026-10-08).


### Docker's storage is invisible to `du` and grows without bound

- **Symptom:** the disk reached 97-99% several times; the Go build cache was 36 GB.
- **What we do:** prune (no workaround in the repo). **Evidence:** an agent's working note. **Unsure:** this is
  resource behaviour rather than a quirk.
- **Evidence:** **[web]** Go's build cache trims only entries unused for 5 days and has no size cap:
  [golang/go#81830](https://github.com/golang/go/issues/81830), "cmd/go: build cache management" (open,
  NeedsDecision), collects reports of caches of 100 GB and more;
  [golang/go#69879](https://github.com/golang/go/issues/69879), a configurable cutoff, was closed. Docker's
  [build cache garbage collection](https://docs.docker.com/build/cache/garbage-collection/) is on by default
  with size limits (checked 2026-10-08); images, volumes and stopped containers are not collected.


### Docker's MASQUERADE rule rewrites what the host sends from its own bridge address to itself

- **Symptom:** on a machine running Docker, the browser test `webrtc.spec.ts` "once on the WebRTC
  path…" failed in Firefox on every run (Chromium passed): Firefox's ICE "connected", the core's
  DTLS ClientHello went out four times, no answer, and the page said "the WebRTC connection did not
  connect in time". It had passed for weeks, then failed on every run from 2026-11-04 04:52 on.
- **Cause:** a core and a browser on one machine. The core offers a host candidate on each interface,
  Docker's bridge `docker0` (172.18.0.1) among them. Docker's rule
  `-t nat POSTROUTING -s 172.18.0.0/16 ! -o docker0 -j MASQUERADE` also takes a packet the host
  sends from 172.18.0.1 to its own eth0 address (out `lo`), and gives it the source 172.17.0.2. When
  the core's check from its bridge socket makes the conntrack entry first, Firefox's own check to
  172.18.0.1 has its port remapped (a peer-reflexive candidate of Firefox's), Firefox selects that
  pair, and the core's DTLS reaches Firefox from 172.17.0.2, not the address of the pair Firefox chose,
  which drops it. Seen in `/proc/net/nf_conntrack` and Firefox's `getStats()`. Who makes the entry
  first is a race, which is why it passed for weeks and then failed every time.
- **What we do:** the sandbox exempts loopback from NAT: `sudo iptables -t nat -I POSTROUTING 1 -o lo
  -j RETURN` (lost when the sandbox restarts). With it the test passed 3 of 3. The browser tier's
  setup sends one UDP packet between every two of the machine's addresses and fails, naming that
  command, when one arrives from another address than it left (`web/e2e/local-paths.ts`). A device on the house's
  network never reaches a bridge address, so only a browser on the core's own machine meets this.
  Whether the core should offer no candidates on container bridges at all is the owner's call.
- **Evidence:** the sandbox, 2026-11-04. **[web]** Others met the same: a 2023 discuss-webrtc thread,
  "[Should ICE filter out bridge interfaces?](https://groups.google.com/g/discuss-webrtc/c/fmkWlKr1kdQ)",
  says a socket on Docker's bridge has its source address rewritten; libnice selected docker0's
  address as its candidate until a fix
  ([libnice, 2017](https://lists.freedesktop.org/archives/nice/2017-August/001386.html)) (checked
  2026-11-04).

### DS-Lite needs a smaller WireGuard MTU

- **Symptom:** "Large pages or videos stall from outside, small ones load."
- **What we do:** a tunnel MTU of 1380 over IPv4 and 1420 over IPv6, with 1280 as the fallback.
  `deploy/staging/README.md:55-56,93-94`; `internal/deployment/templates/values.toml:26-28`, `internal/deployment/values.go` (`TunnelMTU`); `deploy/staging/tunnel.sh:17`.
- **Evidence:** an agent's working note; D243 §7. Whether 1380 was measured is unverified.
  **[web]** [RFC 6333 §5.3](https://www.rfc-editor.org/rfc/rfc6333.txt): DS-Lite's IPv4-in-IPv6 tunnel costs
  40 bytes and path MTU discovery is "not a reliable method" for it. WireGuard's overhead is 60 bytes over
  IPv4 and 80 over IPv6 ([Donenfeld, wireguard list,
  2017](https://lists.zx2c4.com/pipermail/wireguard/2017-December/002201.html)), so over DS-Lite IPv4 on a
  1500-byte link the most is 1500-40-60 = 1400; 1380 leaves 20 bytes spare, and 1420 over IPv6 is the standard
  figure.


### DS-Lite: no public IPv4 and a changing IPv6 prefix

- **What we do:** a VPS, which the core dials out to over WireGuard (D243 §7).
- **Evidence:** an agent's working note; `research/direct-reachability.md`. This is an ISP limitation.
  **[web]** [RFC 6333](https://www.rfc-editor.org/rfc/rfc6333.txt) defines DS-Lite as IPv4 carried to the
  ISP's AFTR and NATed there, so the subscriber holds no public IPv4 by design (checked 2026-10-08).

### A host that forwards IPv6 ignores the router's announcements, and its default route, unless `accept_ra` is 2

- **Symptom:** the machine has a public IPv6 address but `ip -6 route show default` prints nothing;
  anything over IPv6 fails with `network is unreachable`, a DNS server given as an IPv6 address
  included, so even names do not resolve.
- **Cause:** Docker sets `net.ipv6.conf.all.forwarding = 1` for a network with IPv6, as the
  release's `outside` network has. With forwarding on, the kernel takes router advertisements only
  where the interface's `accept_ra` is 2, and the address can still come by DHCPv6, so the machine
  has an address and no route.
- **What we do:** the install script names the case and its fix (`ipv6Report` in
  `internal/deployment/templates/install.sh`, `test_an_ipv6_address_with_no_route_out_while_forwarding_is_named_with_its_fix`);
  `docs/users/setup-problems.md` says it for households.
- **Evidence:** **[owner]** the production NAS's Proxmox container, 2026-10-19: `forwarding = 1`,
  `accept_ra = 1`, a `/128` address and no default route; `accept_ra = 2` brought `default via
  fe80::… proto ra`. **[doc]** the kernel's `ip-sysctl` documentation: `accept_ra` 1 accepts
  advertisements "if forwarding is disabled", 2 "overrule forwarding behaviour".

### A Proxmox container has no IPv6 until its `net0` is given it

- **Symptom:** inside the container `ip -6 addr show scope global` lists only Docker's own
  addresses; the house's other machines have IPv6.
- **Cause:** a container's `net0` takes IPv6 only when `ip6` is set (`auto` for SLAAC, `dhcp`, or a
  static address); left unset, it has none.
- **What we do:** the install script says "a public IPv6 address: no" and how to set it;
  `docs/users/setup-problems.md`.
- **Evidence:** **[owner]** the production NAS, CT 102, 2026-10-19. **[doc]** `pct` manual, `--net[n]`'s `ip6`.

### Taking an LXC container's interface down and up loses its IPv4 default route

- **Symptom:** after `ip link set eth0 down && ip link set eth0 up` in the container, IPv6's route
  came back (from the next router advertisement) but IPv4 had none: `network is unreachable` to
  any IPv4 address.
- **Cause:** the kernel drops a link's routes when it goes down, and a static route is set again
  only by what configured it, at the container's start; nothing re-adds it on link up.
- **What we do:** `docs/users/setup-problems.md` says to restart the container instead.
- **Evidence:** **[owner]** the production NAS, 2026-10-19; `pct reboot` restored both routes.

### GitHub's image registry, `ghcr.io`, has no IPv6 address

- **Symptom:** a pull fails with `dial tcp 140.82.…:443: connect: network is unreachable` on a
  machine whose IPv6 works and whose IPv4 does not.
- **Cause:** `ghcr.io` and `github.com` publish no AAAA record; only the blob host,
  `pkg-containers.githubusercontent.com`, has IPv6. An install or update needs IPv4.
- **What we do:** `docs/users/setup-problems.md`.
- **Evidence:** **[measured]** `getent ahostsv6` here, 2026-10-19: none for `ghcr.io` or
  `github.com`, `2606:50c0:8000::154` for the blob host. **[owner]** the production NAS, 2026-10-19.

### GitHub starts no workflow for tags pushed more than three at once

- **Symptom:** tags are pushed and show on GitHub, and the workflow that runs on a tag
  (`release-image.yml`) starts for none of them. Nothing fails and nothing says why.
- **Cause:** GitHub creates no push event for tags when more than three are pushed in one push.
- **What we do:** push a release's tag by itself. For a tag already pushed with no run, delete it
  on GitHub and push it again alone: `git push origin :refs/tags/v<x>`, then
  `git push origin v<x>`.
- **Evidence:** **[docs]** GitHub's "Events that trigger workflows", under `push`: "Events will
  not be created for tags when more than three tags are pushed at once." **[owner]** 2026-12-07:
  v0.8.31 to v0.8.34, tagged in the sandbox over one night, were pushed together and the last
  showed no run.

### A travel eSIM's data leaves through its operator's gateway, over IPv4 alone

- **Symptom:** a phone on mobile data offers one ICE candidate, a server-reflexive IPv4 address
  in another country, and no IPv6; it reaches no server behind DS-Lite without a relay.
- **Cause:** unverified beyond one eSIM (bcengi): such eSIMs route their data through the
  operator's own network (home routing), behind a shared IPv4 address, without IPv6. A VPN does
  the same.
- **What we do:** nothing can: without a relay the pair cannot meet (D314 §4), and the failure is
  counted; `docs/users/setup-problems.md` tells a household what to try.
- **Evidence:** **[owner]** 2026-10-19: candidates `srflx 198.51.100.41` alone, against the production NAS's
  `srflx 203.0.113.10` (DS-Lite's AFTR), every pair failed.

---

---

## SQLite, sqlc and Go's `database/sql`


### sqlc miscounts a multibyte character in a query file and reports an unrelated syntax error

- **Symptom:** `edited query syntax is invalid: extraneous input ')'` when a comment holds `§`.
- **What we do:** query files are ASCII-only, enforced by `scripts/check_source.py:20-22,57,101-112`.
- **Evidence:** an agent's working note; `docs/contributors/standards/sql.md:95-97`;
  `research/audit-2026-09-24.md` §4.3; plan-deviations P13 (it recurred).
  **[web]** [sqlc#4372](https://github.com/sqlc-dev/sqlc/issues/4372), "SQLite: non-ASCII character (em-dash)
  in SQL comment corrupts generated queries" (v1.30.0): closed 2026-04-17;
  [sqlc#4523](https://github.com/sqlc-dev/sqlc/issues/4523), "multi-byte UTF-8 in a query comment silently
  truncates the generated query string" (v1.31.1): closed 2026-08-18. The cause is that the ANTLR SQLite
  parser counted runes while sqlc sliced the query text by bytes; besides a syntax error it can silently drop
  a trailing `?` or `ORDER BY` from the generated query. **Fixed upstream:**
  [sqlc#4535](https://github.com/sqlc-dev/sqlc/pull/4535) replaced the ANTLR parser with a hand-written one
  (merged 2026-08-01) and [sqlc#4568](https://github.com/sqlc-dev/sqlc/pull/4568) pins it with tests; no
  release carries it yet (latest v1.31.1, 2026-04-22, checked 2026-10-08), so keep the ASCII rule until a
  release does.


### `sqlc.slice()` and untyped SQLite columns generate `interface{}`

- **What we do:** `IN (SELECT value FROM json_each(CAST(sqlc.arg(ids) AS TEXT)))`, overrides, and
  `TestGeneratedQueries_HaveNoUntypedValues` (`internal/store/sqlcgen_test.go:15-17`).
- **Evidence:** sql.md:85-94; an agent's working note.
  **[web]** [sqlc#3754](https://github.com/sqlc-dev/sqlc/issues/3754), "sqlc always convert something like
  BOOLEAN(2) and CHAR(255) to interface{}": open; [sqlc#3383](https://github.com/sqlc-dev/sqlc/issues/3383),
  "interface{} instead of time.Time for json extracted queries": open;
  [sqlc#1830](https://github.com/sqlc-dev/sqlc/issues/1830), "`json_each`'s `value` parameter isn't
  supported": open; [sqlc#2452](https://github.com/sqlc-dev/sqlc/issues/2452), "`sqlc.slice()` breaks SQLite
  queries that contain other parameters": open; [sqlc#3451](https://github.com/sqlc-dev/sqlc/issues/3451),
  "SQLite cannot use an empty slice for `NOT IN`": open (all checked 2026-10-08).
  [sqlc#4574](https://github.com/sqlc-dev/sqlc/pull/4574) (merged 2026-08-20, unreleased) only spells
  `interface{}` as `any`; the untyped values remain.


### sqlc cannot parse FTS5 `MATCH`, `LIKE … ESCAPE` or SQLite 3.53's new `ALTER` forms

- **What we do:** hand-written statements. `internal/store/search.go:30-31`.
- **Evidence:** sql.md:88-105; an agent's working note.
  **[web]** [sqlc#3204](https://github.com/sqlc-dev/sqlc/issues/3204), "SQLite: Add support for WHERE clause
  on the FTS5 Table Name": open; [sqlc#3901](https://github.com/sqlc-dev/sqlc/issues/3901), "`rowid` doesn't
  work with SQLite FTS5 tables": open (checked 2026-10-08). No issue found for `LIKE … ESCAPE` or the 3.53
  `ALTER` forms (searched sqlc issues). Unreleased work on main may change this:
  [sqlc#4535](https://github.com/sqlc-dev/sqlc/pull/4535) replaced the ANTLR SQLite parser with one ported
  from SQLite's own grammar (merged 2026-08-01) and [sqlc#4579](https://github.com/sqlc-dev/sqlc/pull/4579)
  models FTS5's hidden columns (closed 2026-08-25); re-test the hand-written statements once a release after
  v1.31.1 ships.


### `sqlc vet` sees a query after `*` is expanded, so a "no SELECT *" rule can never fire

- **What we do:** `TestArch_QueriesNameEveryColumn` reads the .sql files instead (`sqlc.yaml:66-67`).
- **Evidence:** sql.md:55.
  **[web]** no public report found (searched sqlc issues for vet with `SELECT *`, star, expanded, and the vet
  docs, which do not say `query.sql` is the expanded text; 2026-10-08).


### A pragma set by `Exec` reaches only one connection of the pool, and the pure-Go driver's DSN syntax differs from mattn's

- **What we do:** pragmas go in the DSN as `_pragma=…`, are read back on every pool, and Open refuses if they
  are wrong. `internal/store/open.go:26-33,162+` (`verifyPragmas`).
- **Evidence:** sql.md:165-172; `research/audit-2026-09-23.md` §4.2;
  `TestVerifyPragmas_RefusesAConnectionWithoutThem`. [doc]
  **[web]** [mattn/go-sqlite3#1058](https://github.com/mattn/go-sqlite3/issues/1058), "PRAGMA Value Gets
  Reset": closed, the same pool cause, resolved by moving the pragma into the DSN;
  [mattn/go-sqlite3#762](https://github.com/mattn/go-sqlite3/issues/762), "how to set cache_size for every
  connection in connection pool?": closed. **Contradicts:** the DSN syntaxes have partly converged:
  modernc.org/sqlite v1.55.0 (2026-07-20,
  [CHANGELOG](https://gitlab.com/cznic/sqlite/-/raw/master/CHANGELOG.md), [MR
  134](https://gitlab.com/cznic/sqlite/-/merge_requests/134)) accepts mattn's `_busy_timeout`,
  `_foreign_keys`, `_journal_mode`, `_synchronous`, `_auto_vacuum` and `_query_only` keys and validates their
  values, so a mattn-style key is no longer silently ignored (we pin v1.59.0). The [driver
  docs](https://pkg.go.dev/modernc.org/sqlite) also say each `_pragma` value runs as SQL text, so anything
  after a `;` runs too, unless `StrictPragmas(true)` is set (checked 2026-10-08).


### `SQLITE_BUSY_SNAPSHOT` shares "database is locked" with `SQLITE_BUSY`, but `busy_timeout` retries only the latter

- **What we do:** one writer with `_txlock=immediate` and a `query_only` reader pool (`internal/store/open.go:27-33`).
- **Evidence:** D31; sql.md:186-194; `research/sqlite-reconsidered.md` §2 [web, Navidrome].
  **[web]** [SQLite result codes, SQLITE_BUSY_SNAPSHOT (517)](https://www.sqlite.org/rescode.html): raised in
  WAL mode when a read transaction is promoted to a write after another connection wrote;
  [sqlite3_busy_handler](https://www.sqlite.org/c3ref/busy_handler.html): "If SQLite determines that invoking
  the busy handler could result in a deadlock, it will go ahead and return SQLITE_BUSY" without calling it.
  Both match our cause; the documented fix is the one we use, starting write transactions with `BEGIN
  IMMEDIATE`. The [modernc.org/sqlite CHANGELOG](https://gitlab.com/cznic/sqlite/-/raw/master/CHANGELOG.md)
  also records a fixed driver bug where SQLITE_BUSY during COMMIT left a pooled connection inside a
  transaction (checked 2026-10-08).


### Copying a live WAL database's `.db` file gives a file that opens cleanly and has no tables

- **Symptom:** `no such table`.
- **What we do:** `VACUUM INTO` for backups, `os.Stat` before a restore, and refusing `?` in paths (the driver
  splits the DSN there).
- **Evidence:** D77, D242 §5 [measured].
  **[web]** [How To Corrupt An SQLite Database File, §1.2 and §1.4](https://www.sqlite.org/howtocorrupt.html)
  and [WAL mode](https://www.sqlite.org/wal.html): "The WAL file is part of the persistent state of the
  database and should be kept with the database if the database is copied or moved"; documented, no bug to
  track. The [modernc.org/sqlite docs](https://pkg.go.dev/modernc.org/sqlite) confirm the `?` split: a plain
  file name has its query removed before it reaches SQLite, so every key the driver does not interpret is
  ignored, `mode=ro` included (checked 2026-10-08).


### SQLite's limits: 1000 OR terms ("Expression tree is too large") and 64 tables in a join

- **What we do:** EXISTS subqueries with batched ORs (D75).
- **Evidence:** working-notes.md [measured on 3.46.1].
  **[web]** [Limits In SQLite](https://www.sqlite.org/limits.html): `SQLITE_MAX_EXPR_DEPTH` defaults to 1000
  and can only be lowered at run time; the 64-table join limit comes from the planner's bitmaps and cannot be
  changed at all. Documented, no bug to track (checked 2026-10-08).


### FTS5 tokeniser gaps

- **Symptom:** unicode61 makes a CJK run one token and shreds Thai. Neither tokeniser folds Ø, Æ, Œ, ß, Ð or Ł,
  and the operators are case-sensitive.
- **What we do:** two indexes (unicode61 and trigram), alternates normalised in Go, and the user's operators
  lowercased (D48).
- **Evidence:** working-notes.md [measured].
  **[web]** [SQLite FTS5 docs](https://www.sqlite.org/fts5.html): unicode61 classes characters and folds case
  by Unicode 6.1, takes only categories `L* N* Co` as token characters by default, and removes diacritics
  only, so ligatures and letters like Ø or ß are not folded; `AND`, `OR`, `NOT` and `NEAR` are case-sensitive
  keywords; FTS5 has no ICU tokenizer. All documented, no bug to track (checked 2026-10-08). **Better
  workaround:** for Thai, whose vowel and tone marks are category Mn, `tokenize="unicode61 categories 'L* N*
  Co Mn'"` (the docs' own example) keeps the marks inside a token instead of splitting on them; a Thai run
  then becomes one token like CJK, which the trigram index already covers.


### `modernc.org/libc` imports `os/exec`, which trips "the core never execs"

- **What we do:** exactly that import edge is exempted in `TestArch_CoreNeverExecs` (D199).
- **Evidence:** D199; `research/audit-2026-09-24.md` §4.5 [measured, M1].
  **[web]** no public report found (searched the gitlab.com/cznic/libc issue tracker for exec, 2026-10-08).
  [source] In libc v1.75.7 the import serves C's `system()` (`Xsystem` runs `exec.Command("sh", "-c", …)` in
  `libc_musl.go`), which SQLite never calls.


### On a file opened `mode=ro`, `integrity_check` skips CHECK constraints

- **Symptom:** a copy holding a row its table's CHECK forbids answers `PRAGMA integrity_check`
  with `ok` when opened `file:…?mode=ro`, and with `CHECK constraint failed in user` when opened
  by its plain path with `query_only(1)`. Measured on SQLite 3.53.4 (modernc), 2026-10-16.
- **What we do:** a backup's copy is checked through its plain path with `query_only(1)`.
  `checkCopy` in `internal/store/backup.go`; `TestBackupInto_RefusesACopyThatFailsItsIntegrityCheck`.
- **Evidence:** measured here; the [pragma documentation](https://www.sqlite.org/pragma.html#pragma_integrity_check)
  says CHECK constraints are verified and says nothing of read-only files. **[web]** no report found
  on the SQLite forum (searched 2026-10-16).

### SQLite's locking is unreliable on network filesystems

- **What we do:** refuse the persistent directory on ten statfs magic numbers.
  `internal/core/instancedir/netfs_linux.go:10-42`.
- **Evidence:** D31; SQLite's FAQ. [doc]
  **[web]** [SQLite Over a Network](https://www.sqlite.org/useovernet.html) and [WAL
  mode](https://www.sqlite.org/wal.html): "WAL does not work over a network filesystem", because WAL needs
  shared memory between processes; the FAQ's advice holds. Documented, no bug to track (checked 2026-10-08).


### mergerfs mounted `cache.files=off` refuses the shared memory map SQLite's WAL needs

- **Symptom:** the core stops at start with `database ".../persistent.db": read PRAGMA journal_mode:
  disk I/O error (5386)`, its data folder on a mergerfs pool as OpenMediaVault's mergerfs plugin
  mounts one; the same folder on one of the pool's disks works.
- **Cause:** 5386 is `SQLITE_IOERR_SHMMAP`: WAL maps its `-shm` file `MAP_SHARED`, and Linux's FUSE
  refuses a shared mmap while the page cache is off, which `cache.files=off` (direct I/O) turns off.
  Linux 6.6 and later can allow it with mergerfs's `direct-io-allow-mmap`, unverified here. A media
  folder on such a pool is unaffected: nothing maps a film shared.
- **What we do:** the store says the cause and the fix in plain words when an open fails with 5386
  (`explainOpenFailure`, `internal/store/open.go`; `TestOpen_SaysPlainlyAFilesystemThatRefusesTheSharedMemoryMap`),
  and the core's log and `/api/v1/health` carry it: put the data folder on one disk, or mount the
  pool with `cache.files=partial` (or `auto-full`, `per-process`).
- **Evidence:** **[owner]** the walkthrough install on OpenMediaVault 7, 2026-11-20 (W1).
  **[web]** mergerfs's [known issues](https://trapexit.github.io/mergerfs/known_issues_bugs): "Shared
  mmap is not supported by Linux's FUSE implementation when page caching is disabled", to be fixed
  by placing the data elsewhere or enabling `cache.files`; a
  [Syncthing forum thread](https://forum.syncthing.net/t/syncthing-2-0-db-cannot-be-accessed/24908)
  met the same `disk I/O error` at `PRAGMA journal_mode` on OpenMediaVault and removed
  `cache.files=off`; a [virtiofs guide](https://docs.rrchnm.org/guides/virtiofs-map-shared/) meets
  the same 5386 on virtiofs without shared mmap (checked 2026-11-20).


### `COLLATE NOCASE` folds only ASCII, and temp files follow TMPDIR

- **What we do:** usernames are case-insensitive for ASCII only (the owner accepted this), and
  `temp_store(MEMORY)`. `internal/store/queries/user.sql:18-19`; `internal/store/open.go:39-41`.
- **Evidence:** [doc] Low priority.
  **[web]** [Datatypes, collating sequences](https://www.sqlite.org/datatype3.html): NOCASE folds "only ASCII
  characters"; [Temporary files](https://www.sqlite.org/tempfiles.html): the directory is chosen from
  `temp_store_directory`, then `SQLITE_TMPDIR`, then `TMPDIR`, then /var/tmp, /usr/tmp, /tmp and ".".
  Documented (checked 2026-10-08). **Better workaround:** if Unicode case-insensitive names are ever wanted,
  modernc.org/sqlite can register a Go collation with `RegisterCollationUtf8`
  ([docs](https://pkg.go.dev/modernc.org/sqlite)) instead of NOCASE.

---

---

## Go standard library and toolchain


### Go's fuzzing kills a worker whose one input runs 10 s, and the test's own failure message with it

- **Technology:** `go test -fuzz`, Go 1.26.
- **Symptom:** the nightly fuzz of `internal/node/fdproxy` failed with only "fuzzing process hung or
  terminated unexpectedly while minimizing: EOF" (CI, 2026-12-31), or locally "…: exit status 2",
  with a failing input written but no line from the test saying what it saw.
- **Cause:** the fuzz worker runs each input under `time.AfterFunc(10*time.Second, func() {
  panic("deadlocked!") })`, and that panic's message is not printed (`src/internal/fuzz/worker.go`,
  `workerServer`'s `fuzzFn`). A test whose wait for a condition is itself 10 s or more never reaches
  its own `t.Fatalf`: the worker dies first, and the coordinator reports a hang.
- **What we do:** the fdproxy fuzz's waits (`fuzzSettleLimit`, 3 s) stay well within the 10 s, so a
  disagreement reports its message; run the written input with `go test -run=<Fuzz>/<id>`, where no
  such limit applies, to see it in any case.
- **Evidence:** the fdproxy fuzz, 2027-01-01 [measured]: the same input failed the fuzz as "exit
  status 2" and, run alone, printed the harness's 10 s wait.
  **[web]** [golang/go#48591](https://golang.org/issue/48591), "testing,internal/fuzz: improve
  detection and reporting of deadlocks during fuzzing".


### Go regexp's `\w`, `\d`, `\s` and `\b` are ASCII-only and fail silently on names like "Amélie"

- **What we do:** `\p{L}` and the like. Those classes are banned in the naming corpus, which has a non-Latin
  fixture. `internal/core/identify/filename.go:35-38`.
- **Evidence:** D49. [doc]
  **[web]** [regexp/syntax](https://pkg.go.dev/regexp/syntax) documents `\w` as `[0-9A-Za-z_]` and `\b` as an
  "ASCII word boundary" (RE2's semantics). No issue proposing Unicode-aware classes found (searched golang/go
  issues, 2026-10-08).


### `x/text/collate` is stuck at Unicode 6.2 and sorts Korean by code point (golang/go#19087)

- **What we do:** materialised sort keys, with Korean accepted as wrong (D47). Custom SQLite collations were
  rejected.
- **Evidence:** working-notes.md [measured].
  **[web]** [golang/go#19087](https://github.com/golang/go/issues/19087), "x/text/collate: collation does not
  work for Korean": open, NeedsFix, since 2017 (checked 2026-10-08). The maintainer's diagnosis there is that
  the CLDR tables give Hangul a higher primary weight than Latin and the package lacks script reordering, so
  Korean sorts after Latin.
  [`collate/tables.go`](https://raw.githubusercontent.com/golang/text/master/collate/tables.go) on master
  still says `UnicodeVersion = "6.2.0"`, `CLDRVersion = "23"`.


### gosec's G703 flags the same line in one run and not the next

- **Technology:** golangci-lint 2.13.2's gosec, its taint check G703 (path traversal).
- **Symptom:** `//nolint:gosec` on `os.MkdirAll` in `cmd/discovery-sign/commands.go` (`pending`):
  removed, `make check` failed on G703; restored, the next `make check` failed with "directive
  `//nolint:gosec …` is unused for linter "gosec" (nolintlint)", on the same tree; run by hand
  straight after, both of `make go-lint`'s runs reported nothing either way (2026-10-31).
- **Cause [I]:** the taint check follows a whole-program call graph and gosec runs its analyzers in
  parallel, so what reaches the line may differ between runs; not confirmed.
- **What we do:** `//nolint:gosec,nolintlint` on that line, with a comment pointing here, so either
  answer passes. A suppression is still specific and explained (`require-specific`,
  `require-explanation`).
- **Evidence:** observed here, 2026-10-31 (an earlier commit). **[web]** gosec's changelog
  lists G703 false-positive fixes (2.24.0, #1522, #1543) and a taint-analysis hang on packages with many
  call graph edges (2.26.1, #1608); no report of it being nondeterministic found (searched, 2026-10-31).


### golangci-lint refuses to start beside another run (exit 3) and prints nothing on stdout

- **Symptom:** "parallel golangci-lint is running". A gate read the empty stdout as "no findings" and passed.
- **What we do:** `--allow-serial-runners` for `make go-lint`'s runs (`Makefile`, `go-lint`), and
  `scripts/lint_speculative_api.py` fails on any exit status but 0 or 1. The speculative-API check
  lints its platforms at once with `--allow-parallel-runners`, each on a `GOLANGCI_LINT_CACHE` of its
  own, since nothing says what the lock protects; waiting on it took 36 s of a `make check` (the test
  audit, 2026-10-08).
- **Evidence:** commit "fix(gates): the linters wait for another run's lock, and a linter that could not run fails" (2026-09-30).
  **[web]**
  [`pkg/commands/run.go`](https://raw.githubusercontent.com/golangci/golangci-lint/main/pkg/commands/run.go):
  the lock is `golangci-lint.lock` in `os.TempDir()`; without `--allow-serial-runners` it retries for 5 s and
  then fails with "parallel golangci-lint is running"; `--allow-parallel-runners` skips the lock. Reported as
  [golangci/golangci-lint#869](https://github.com/golangci/golangci-lint/issues/869) (closed 2020); no issue
  about the empty stdout found (searched the repo's issues, 2026-10-08).


### govet's shadow check flags every `x := …` once a later file mentions a type named `x`

- **Technology:** golangci-lint's govet `shadow` analyzer (strict off).
- **Symptom:** "shadow: declaration of "fixture" shadows declaration at line 30" on every unchanged
  `fixture := newFixture(t)` in `internal/core/auth`'s tests, line 30 being `type fixture struct`, as soon
  as a new test file (sorting after them) named the type `fixture` in a helper's signature. Without that
  file, none.
- **Cause [I]:** the analyzer takes the package-level type as the shadowed object and counts a mention of
  it in a later file as a use after the shadowing declaration, comparing positions across files.
- **What we do:** a test helper takes the fixture's parts (`*Service`, the time), not a parameter of the
  type `fixture` (`internal/core/auth/locators_test.go`, 2026-10-13).
- **Evidence:** observed here, 2026-10-13. **[web]** [golangci/govet#2](https://github.com/golangci/govet/issues/2)
  reports a shadow at a line that held nothing, the same mismatch of positions; no issue naming this case
  found.


### A copy of git's index with a new time hides a file changed in the second the index was written

- **Technology:** git's index stat cache ("racy git").
- **Symptom:** a tree built from a copy of the index (`GIT_INDEX_FILE`, `git add -A`,
  `git write-tree`) records a file's old content when it was edited to the same size within the
  second the real index was written: `make check`'s area stamp skipped a step that should have run
  (`test_area_stamp.py` failed under load, 2026-10-08).
- **Cause:** git trusts an entry whose size and mtime match the file, and re-hashes it only when the
  file's mtime is not before the index file's own: a "racily clean" entry. A copy given a new mtime
  makes every such entry look safely older than its index.
- **What we do:** `shutil.copy2`, which keeps the index's time, in `working_tree_id`
  (`scripts/check_stamp.py`), which both the commit stamp and `scripts/area_stamp.py` use.
  `test_a_file_changed_in_the_second_the_index_was_written_is_seen` sets the times and checks it.
- **Evidence:** [doc] git's `Documentation/technical/racy-git.txt`
  (https://git-scm.com/docs/racy-git): an entry is racily clean when its mtime is not before the
  index file's, and git then compares contents.


### The default HTTP transport reads HTTP(S)_PROXY, and Go downloads another toolchain unless `GOTOOLCHAIN=local`

- **What we do:** a client with no proxy (`internal/platform/outbound/client.go:12-14`, forbidigo), and
  `deploy/Containerfile:68-71`.
- **Evidence:** D204; `TestNewClient_TakesNoProxyFromTheEnvironment`. [doc] **Unsure:** these are design
  choices about documented behaviour.
  **[web]** [net/http `DefaultTransport`](https://pkg.go.dev/net/http) "uses HTTP proxies as directed by the
  environment variables HTTP_PROXY, HTTPS_PROXY and NO_PROXY"; [Go Toolchains](https://go.dev/doc/toolchain):
  "The default GOTOOLCHAIN setting is auto", set in `$GOROOT/go.env`, and a toolchain repackaged without that
  file assumes `local` (checked 2026-10-08).


### Go's standard library reads the process's TZ

- **What we do:** the process zone is kept UTC, and the zone is passed explicitly (D246 §7).
- **Evidence:** D246 §7. [doc]
  **[web]** [time.Local](https://pkg.go.dev/time): "On Unix systems, Local consults the TZ environment
  variable"; no TZ means `/etc/localtime`, and `TZ=""` means UTC (checked 2026-10-08).

### A struct embedding a type with its own `MarshalJSON` is written as that type alone

- **What we do:** a type that gains its own `MarshalJSON`/`UnmarshalJSON` is not embedded where
  other fields sit beside it, or the embedder writes and reads its own fields itself, as Connect's
  kept heartbeat does beside `discoveryproto.AddressesRequest` (D786 §3). discoveryproto's own
  embedders go through a wire type each (`discovery/discoveryproto/older_names.go`).
- **Evidence:** **[measured]** when D786 gave `AddressesRequest` its JSON methods, Connect's
  `store.Heartbeat`, which embeds it beside `source`, wrote and read the request alone: the source
  was dropped with no error, and a device at home was no longer recognised as at home (Connect's
  heartbeat test, `internal/store/heartbeat_test.go` there, 2026-12-22). **[doc]** An embedded field's methods
  are promoted into the embedder's method set (the Go specification, "Struct types"), so
  `encoding/json` finds a `Marshaler` on the embedder and calls it in place of walking its fields.

---

## Test tooling: Playwright, Vitest, happy-dom, TypeScript


### Vitest strips types without type-checking, so a types-only change can never fail a test

- **What we do:** a green TypeScript revert is also type-checked with `tsc`.
- **Evidence:** `research/audit-2026-09-27.md` "Four blind spots". [doc]
  **[web]** [Vite's features guide](https://vite.dev/guide/features) says Vite "only performs transpilation on
  `.ts` files and does **NOT** perform type checking", and recommends `tsc --noEmit` beside it; [Vitest's
  type-testing guide](https://vitest.dev/guide/testing-types) offers `--typecheck`, which runs `tsc --noEmit`
  over `*.test-d.ts` files by default (`typecheck.include`) without running them (read 2026-10-08). Working as
  designed; no tracker issue.


### TypeScript's incremental check reports a tuple error the full check does not

- **What we do:** a callback whose array result must be a tuple says so
  (`([name, value]): [string, string] => [name, value]`), not leaving it to the type the call site
  expects: `web/packages/sdk/src/chunk-made.ts`, `rtc-media.ts`, `rtc-spread.test.ts`. Met again in
  another file, set the project's `.tsbuild` folder aside and check afresh before believing it.
- **Evidence:** 2026-12-07, twice: on `main` after a commit that changed other files of the sdk, and
  in a worktree whose web sources were untouched, `tsc -b` (TypeScript 6.0.3, `incremental`) reported
  `Type 'string[][]' is not assignable to type 'HeadersInit | undefined'` at the four
  `headers: ….map(([name, value]) => [name, value])` sites. The same commit checked clean in a fresh
  tree, and each tree checked clean once `packages/sdk/.tsbuild` was moved aside; the installed
  packages were the same. So the result depends on which files the incremental run checks again. Not
  looked up online; the cause inside the compiler is not established.


### happy-dom does not carry a disabled `<fieldset>` to its controls

- **What we do:** the test asserts on the fieldset's own `disabled`. `web/apps/web/src/busy-group.test.tsx:16-30`.
- **Evidence:** D244 §4.
  **[web]** [happy-dom#2385](https://github.com/capricorn86/happy-dom/issues/2385), ":disabled does not match
  form controls inside a disabled <fieldset>" (20.14.0): open, fix in [PR
  #2386](https://github.com/capricorn86/happy-dom/pull/2386), open, last updated 2026-09-13; the related
  [happy-dom#2184](https://github.com/capricorn86/happy-dom/issues/2184) (FormData keeps disabled controls) is
  open too (checked 2026-10-08). Re-check when #2386 merges.

### happy-dom rejects a body read whose stream failed with an EncodingError that drops the failure

- **What we do:** the one verdict on a failure reads a DOMException `EncodingError` as the path's
  loss, an answer cut off (`web/packages/sdk/src/failure-verdict.ts`, D805), as it reads the
  stream's own failure or a TypeError, which a browser's fetch gives for the same read.
- **Evidence:** the lead, 2026-12-23 (D805): `loader-path-lost.test.tsx`'s manifest whose body
  stream errors with a ChannelClosedError rejected `response.text()` (under openapi-fetch) with
  `DOMException [EncodingError]: Failed to read response body. Error: the channel … closed before its
  response ended.`, no `cause`, from happy-dom's `FetchBodyUtility.consumeBodyStream` (happy-dom
  21.0.4). The Fetch standard's "fully read body" rejects with the stream's own error. Not looked
  up online. Re-check on the next happy-dom upgrade.

### `vi.restoreAllMocks` leaves a spy on happy-dom's `localStorage` in place

- **What we do:** a test that spies on `window.localStorage.setItem` restores its own spy
  (`mockRestore()`) before it ends. `web/apps/web/src/start-needed.test.ts` ("keeps nothing where
  the browser refuses its storage…").
- **Evidence:** the lead, 2026-12-22 (D802): with only the file's `afterEach(vi.restoreAllMocks)`,
  the next test's `setItem` still threw, and it read `null` for what it had just kept. Run alone, or
  after an explicit `mockRestore()`, it passed (happy-dom 21.0.4, Vitest 5.0.5).
  **[web]** No report found of this case (searched 2026-12-22); Vitest's docs say `restoreAllMocks`
  restores every `vi.spyOn` spy. Re-check on the next Vitest or happy-dom upgrade.


### An iPhone pauses a video as its own full-screen player closes

- **What we do:** a following player takes the pause near `webkitendfullscreen` for its own, not its
  person's: a pause waiting to be sent is dropped, one still to come is marked, and the video is put
  back where the group is. `web/packages/sdk/src/together-follow.ts` (`browserPaused`).
- **Evidence:** the owner's test, 2026-10-11: each time an iPhone guest with the right to pause left
  full screen by its X, the log showed its player send a pause, and the group paused for everyone.
  An iPhone has no element Fullscreen API, only a video's own full-screen player
  (`webkitEnterFullscreen`, Apple Developer Forums thread 770080, searched 2026-10-11); which comes
  first, the pause or `webkitendfullscreen`, is not documented, so both orders are handled.


### iOS pauses a playing video as its screen locks, before the page is told it is hidden

- **Symptom:** an iPhone in a Watch Together group, left until its screen locked, sent a pause, and
  the group paused for everyone: an Android phone playing beside it stopped (the owner's test,
  2026-10-12; the core's log, `a leading player sent a command … command=pause` with no seek after).
- **Cause:** WebKit interrupts a playing video the moment the screen locks, before any page script
  runs, and the `pause` can come before the `visibilitychange` to hidden; to the page it reads as
  its person's tap.
- **What we do:** a leading player's pause waits `browserPauseWindowMs` (500 ms) before it is sent,
  and the page hiding within it, or before it, makes it the browser's pause, as the full-screen
  player's is above. `web/packages/sdk/src/together-follow.ts` (`browserPaused`, `followGroup`'s
  `page`). The films' players also hold a screen wake lock while they play (D287), so a screen left
  alone does not lock mid-film. VQ35.
- **Evidence:** the owner's test, 2026-10-12. **[web]** The same order, and the same half-second
  wait to tell a tapped pause from the lock's, in
  [jackywxd/haijieliu#11](https://github.com/jackywxd/haijieliu/pull/11) (read 2026-10-12).


### Safari sizes a `height: 100%` video in an `aspect-ratio` box wrongly, cutting off its controls

(The heading names the first suspect; see What we do.)

- **What we do:** the guest's video is laid out as the Play page's is, in the flow at the page's width
  with nothing clipping it, and the film's title sits above it, not over it.
  `web/apps/web/src/together-viewer.css`. Neither this nor the first fix, placing the video absolutely
  in the clipping stage, has been seen on the phone: its guest tab most likely ran an older client
  through both (agent-failures A28). Unconfirmed until VQ29 runs on a freshly loaded page.
- **Evidence:** the owner's test, 2026-10-11: on an iPhone on iOS 18.5 a guest saw none of the player's
  controls, which Chrome and Firefox showed, and the title lay over the picture (VQ29).
  **[web]** [WebKit 261556](https://bugs.webkit.org/show_bug.cgi?id=261556) and [a write-up of the
  same bug](https://blog.duvallj.pw/posts/2024-09-14-safari-css-bug.html) (2024): Safari resolves a
  media element's percentage height against an `aspect-ratio` box wrongly; `height: fit-content` or
  absolute placement avoids it; [media-chrome discussion
  831](https://github.com/muxinc/media-chrome/discussions/831) meets Safari's video misplaced against its
  controls (searched 2026-10-11). Unconfirmed on the phone until VQ29 runs.


### Playwright grants "microphone" only on Chromium; Firefox needs prefs

- **What we do:** `web/e2e/together-pages.ts:189-200`; `web/e2e/browsers.ts:15-19`.
- **Evidence:** inferred from the code, which has no comment. Cause unverified.
  **[web]** [playwright#7635](https://github.com/microsoft/playwright/issues/7635), "support 'microphone'
  permission on Firefox": a maintainer confirmed "Firefox indeed doesn't support microphone permission"
  (2021), closed by the stale-issue sweep, not fixed;
  [playwright#11714](https://github.com/microsoft/playwright/issues/11714) says the same for WebKit (closed
  the same way, 2022); [playwright#20563](https://github.com/microsoft/playwright/issues/20563) (Firefox and
  Safari, closed 2023-11) reports `Unknown permission: camera`. The [grantPermissions
  docs](https://playwright.dev/docs/api/class-browsercontext) say only that "Supported permissions differ
  between browsers" (read 2026-10-08). This confirms the cause. Users in #20563 grant it in Firefox with
  `firefoxUserPrefs` `permissions.default.microphone: 1`, browser-wide; our
  `media.navigator.permission.disabled` does the same job.

### Playwright's `or()` breaks on a text pattern with a flag

- **Symptom:** `expect(page.getByText(/a/u).or(page.getByText(/b/u))).toBeVisible()` failed at
  once with `SyntaxError: Invalid flags supplied to RegExp constructor 'u"'`: the selector Playwright
  builds, `internal:text=/a/u >> internal:or="internal:text=/b/u"`, is read back with the quote
  closing the nested selector taken as one of the pattern's flags.
- **What we do:** text matched inside an `or()` is a string, matched as a substring
  (`web/e2e/cross-release.spec.ts`, saysItIsTooOld).
- **Evidence:** [measured] Playwright's Chromium and Firefox, 2026-12-23, every run. **[web]** No
  report of this case found; [playwright#30499](https://github.com/microsoft/playwright/issues/30499)
  is a sibling, a selector's fragment (` >> nth=3`) read as a pattern's flags (searched 2026-12-23).


### A media key pressed through Playwright reaches no page

- **Symptom:** a browser-mode test's `userEvent.keyboard("{MediaTrackNext}")` changed nothing; a
  capturing `keydown` listener on the document heard no event at all.
- **What we do:** the test dispatches the `keydown` a keyboard's ⏭ gives the page itself
  (`web/apps/web/src/input-player.browser.test.tsx`, "plays the next episode by MediaTrackNext").
- **Evidence:** [measured] Vitest 5's browser mode, Playwright's Chromium and Firefox, 2026-11-02.
  Cause unverified: the browser may take media keys for its own media controls before the page.


### TypeScript checks no excess properties on a body built with a computed key or held in a variable

- **Symptom:** after the D227 renames the client compiled while still sending the old field names.
- **What we do:** bodies take their names from the generated types via `satisfies`.
- **Evidence:** agent-failures A12 (2026-09-29). [doc] **Borderline:** TypeScript works as designed.
  **[web]** [TypeScript#36920](https://github.com/microsoft/TypeScript/issues/36920), "No excess property
  error for computed property": open, In Discussion/Suggestion (reopens #22427);
  [TypeScript#60274](https://github.com/microsoft/TypeScript/issues/60274) on computed keys was closed Working
  as Intended ("this property is possibly valid, therefore not excess"). The
  [handbook](https://www.typescriptlang.org/docs/handbook/2/objects.html) documents that assigning the literal
  to a variable first skips the check (read 2026-10-08).


### Playwright's browsers are not installed by `npm ci`

- **Evidence:** `research/audit-2026-09-29.md` §6. [doc] Low priority.
  **[web]** [Playwright's browsers page](https://playwright.dev/docs/browsers) documents it: each version
  needs its own browser builds, installed by `npx playwright install` (`--with-deps` in CI);
  `PLAYWRIGHT_BROWSERS_PATH` shares them between runs (read 2026-10-08). Working as designed; no tracker
  issue.


### One large `advanceTimersByTimeAsync` call can leave a loop awaiting React's `act()` never resolving

- **Symptom:** a test driving `settleUntil`/`settleAnswers` (`test-dom.tsx`) past their real-time
  bound with `vi.useFakeTimers()` plus one `vi.advanceTimersByTimeAsync(60_000)` call hung to
  vitest's own 15 s `testTimeout`, on the path where the awaited condition becomes true partway
  through the loop — a 3-turn `settleUntil` hung exactly as a 6000-turn one did — though the
  otherwise-identical path that runs the loop to its full bound and then throws resolved in under
  50 ms. Removing the `act()` wrapper around each tick's `setTimeout` made the hanging case pass
  instantly.
- **Cause:** unverified. A search found only the general advice to drive chained or recursive fake
  timers in chunks, nothing about this asymmetry between React's `act()` resolving and rejecting
  under one large advance.
- **What we do:** advance in many small chunks (5 ms here) in a loop of awaited
  `vi.advanceTimersByTimeAsync` calls, instead of one call for the whole duration.
  `web/apps/web/src/test-dom.test.tsx` (`advanceByChunks`).
- **Evidence:** measured here, 2026-10-26 (isolated with `vitest run -t`, both the small and the
  full-bound case reproduced and the fix confirmed on each). [measured]
  **[web]** the general chunked-advance workaround for chained or recursive fake timers is described
  in [vitest-dev/vitest discussion #5675](https://github.com/vitest-dev/vitest/discussions/5675)
  ("Unsure how to utilize vi.advanceTimers with recursion"), read 2026-10-26; no report found of the
  `act()`-specific asymmetry.

### Playwright's Firefox lets loads of a page its worker did not answer pass the worker

- **Technology:** Firefox under Playwright 1.63, vitest's browser mode, a module service worker.
- **Symptom:** an iframe opened under a worker's scope, whose worker left the page's own load to the
  network (no `respondWith`), reported that worker as its `controller`, yet its `fetch` of a path
  the worker answers came back 404 from the server, the worker's fetch handler never reached;
  Chromium, and Firefox with a worker that answered the page's load, sent it to the worker. Also:
  Vite's empty 404 opened in a Firefox iframe as an error page of another origin, whose `load`
  never fired.
- **Cause:** unverified.
- **What we do:** the test's worker answers the page's own load from the network, as `sw.ts` does,
  and the test's page is a file Vite serves (`web/apps/web/src/test-pull-worker.ts`,
  `sw.browser.test.ts`).
- **Evidence:** **[measured]** 2026-10-28, as above. **[web]** nothing found for the first
  (searched Bugzilla and the ServiceWorker spec's issues, 2026-10-28); Firefox's
  [1426979](https://bugzilla.mozilla.org/show_bug.cgi?id=1426979) is an older iframe-control bug,
  fixed.

### A browser test file's tab and its storage outlive it, for the files after it in that tab

- **Technology:** vitest 5's browser mode on Playwright's Chromium and Firefox, 2026-11-23.
- **Symptom:** in `make check`, one Play-page browser file finishing late (`up-trail`,
  `up-next-place`, `play-next-full-screen`, `segments`) timed out at its 10 s polls: its screenshot
  showed the top bar over an empty `<main>`, while the same file's title pages passed. The file
  changed from run to run and across both browsers, and each passed alone and in a small group.
- **Cause:** vitest gives each browser a few tabs and runs one test file after another in a frame of
  each, so what a file leaves in the tab's storage is read by the files after it there.
  `over-the-film`'s ready-screen test received a cast, which marks the tab as receiving
  (`orpheum.cast.receiving` in sessionStorage, D383 §2), and never forgot it; a Play page mounted
  later started in doubt about the cast and, by `PlayOrSendOn`, drew nothing until the server said
  whether it hands the device a cast, which no walk says. Which file met the mark depended on the
  order the files ran in.
- **What we do:** `over-the-film`'s `afterEach` forgets the mark, and a test checks none is left.
  Every frame also has a sessionStorage of its own (`web/e2e/frame-storage.ts`, a setup file of
  `web/vitest.browser.config.ts`; the owner's go, 2026-11-23), tested by
  `web/e2e/frame-storage.browser.test.ts`. localStorage was left the tab's, the owner choosing to
  revisit only if it bit; it did on 2026-12-20: `input-walk`'s controller walks failed in Firefox
  under the gate's load at their OK presses alone (opening a film, opening the sort), and each passed
  alone. `input-pages-person`'s test of This device chooses the right face button as OK, and the
  choice reaches every frame of the tab by the storage event it listens for (`controller-choice.ts`),
  where a controller's bottom button is then Back. Every frame now has a localStorage of its own too.
  Cookies, IndexedDB, the service worker and its caches, and BroadcastChannel are still the tab's, so
  a test that leaves something there can do the same: suspect it when a failure moves from file to
  file and each passes alone.
- **Measuring it:** to time or repeat the browser tests as the gate runs them, run each browser in a
  run of its own, as `make check` does (`scripts/web_tests.py`'s `runs_of`). `npm run
  test:browser` runs both at once, which opens Firefox tabs mid-run and loses focus ("A page opening in
  Firefox takes the focus from the test frame opened before it"): there, Firefox lost a focus test in every run, which the
  gate never meets. Running files one at a time cost about 2.7 times as long (851 s against 297
  and 325 s, both browsers at once, the machine loaded).
- **Evidence:** "test(web): the over-the-film test forgets the cast its receiver took, which held
  later files' Play pages empty" (seeding only the mark before `up-trail`'s Play tests failed all 4
  alone, the same empty page) and "test(web): each browser test file's frame keeps a sessionStorage
  of its own".

### A real full-screen window outlasts its test file

- **Technology:** vitest's browser mode on Playwright's Chromium and Firefox, one browser window shared
  by a run's test files, the Fullscreen API, 2026-11-04.
- **Symptom:** the file after the Space walk (`popover`'s) failed at its first `page.viewport()`: the
  window could not be sized.
- **Cause:** the walk had really gone full screen. `document.exitFullscreen()` resolves before the
  window has left its full-screen state; Firefox restores the window's size late, and Chromium keeps
  the window in its full-screen state a while longer, even after the size is back.
- **What we do:** a browser test that presses into full screen has the browser refuse it (as some
  browsers do), so the stage fills the window instead, which the app already handles, and no real
  full-screen window is made (the Space walk in `input-player.browser.test.tsx`). Waiting for the size back was enough for
  Firefox, not Chromium.
- **Evidence:** "test(web): the Space walk leaves full screen before the next file; the trail check holds in Firefox" (the wait, Firefox), "test(web): the Space walk's browser refuses full screen, so no full-screen window outlasts it" (the refusal, Chromium).

### Playwright fails a test whose route handler is still running as it ends

- **Technology:** Playwright 1.63's test runner, `page.route` with `route.fetch` then `route.fulfill`,
  Chromium and Firefox.
- **Symptom:** an e2e test whose every step had passed failed with "route.fulfill: Fetch response
  has been disposed" (`e2e/discovery.spec.ts:92`, once, 2026-10-27), or with "route.fetch: Test
  ended ... while running route callback"; sometimes the error lands on the next test the same
  worker runs.
- **Cause:** the page goes on loading (a script of the client) after the test's last assertion. The
  handler for that load is still waiting on `route.fetch`, or holds its response, when the fixture
  closes the context. Closing disposes the context's fetched responses
  (`BrowserContextAPIRequestContext._disposeImpl` clears `fetchResponses`), so the handler's next
  call throws, and the runner reports the throw as a failure.
- **What we do:** a test whose handlers fetch ends its body with
  `page.unrouteAll({ behavior: "ignoreErrors" })`, which marks the running handlers to swallow their
  errors (`stopRouting`, `web/e2e/discovery.spec.ts`). `e2e/through-discovery.spec.ts` catches the
  same messages in its handler instead (`isAbandoned`).
- **Evidence:** **[measured]** 2026-11-03, a throwaway spec whose handler fetched and then held each
  subresource 1.5 s before fulfilling, `--repeat-each=15`, both browsers: without the unroute, 2
  of 30 failed with "Fetch response has been disposed" and others logged "Test ended"; with it, 30
  of 30 passed. **[source]** `playwright-core/lib/coreBundle.js`: `RouteHandler.stop("ignoreErrors")`
  sets `_ignoreException`, which `_handleImpl` checks before rethrowing; the "Test ended." close
  reason is the runner's own. **[web]**
  [microsoft/playwright#23781](https://github.com/microsoft/playwright/issues/23781) (route handler
  still running after the page closed), which led to `unrouteAll`'s `behavior` option;
  [#23929](https://github.com/microsoft/playwright/pull/23929), silencing such errors by default,
  closed unmerged.

---

---

## Development tooling: git, npm, Vite, Python, procps, yoloAI


### eslint-plugin-jsx-a11y-x 0.2.1 drops `includeRoles`, a patch that breaks the config; and npm moves no nested exact pin

- **What we do:** keep the plugin at 0.2.0, which `web/eslint.config.js` configures with
  `control-has-associated-label`'s `includeRoles: ["alert", "dialog"]` (D188), and give it a
  minimatch past the advisory through `web/package.json`'s `overrides`. For a package another
  pins exactly (`@redocly/openapi-core`'s `js-yaml`), write the newer parent's version, `resolved`
  and `integrity` into `package-lock.json` from `npm view`, then `npm ci`.
- **Evidence:** commit "build(web): take the fixed ws, js-yaml and minimatch the npm advisories
  name" (2026-12-31). With 0.2.1, ESLint stopped on the config: `Unexpected property
  "includeRoles"`; 0.2.1 is `npm audit`'s fix for minimatch, so `npm audit fix --force` would
  take it. `npm update @redocly/openapi-core`, with `-w` too, and an `overrides` entry each left
  1.34.22 in the lock; deleting its lock entries made `npm install` drop the package, not
  re-resolve it.


### Git hooks export GIT_DIR, so a test's `git init` set `core.bare` on the project repository

- **What we do:** strip `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` and related variables.
  `scripts/py_tests.py:26-36`.
- **Evidence:** commit "feat(gates): a passing check-pr marks where it ended, and the parallel gate's two races are closed" (2026-10-01).
  **[web]** [githooks(5)](https://git-scm.com/docs/githooks) documents it: GIT_DIR, GIT_WORK_TREE and others
  "are exported so that Git commands run by the hook can correctly locate the repository", and a hook working
  in a foreign repository "should clear these environment variables" (read 2026-10-08). **Better workaround:**
  the docs clear them with `unset $(git rev-parse --local-env-vars)`, git's own list; on git 2.47 it also
  names GIT_CONFIG, GIT_CONFIG_PARAMETERS, GIT_CONFIG_COUNT, GIT_IMPLICIT_WORK_TREE, GIT_GRAFT_FILE,
  GIT_NO_REPLACE_OBJECTS, GIT_REPLACE_REF_BASE and GIT_SHALLOW_FILE, which our hand-written list lacks.


### `npm ci` through a symlinked `node_modules` empties the link's target

- **What we do:** a real install, or `cp -al`, in a worktree. revert-red links each package instead
  (`scripts/revert_red_trees.py:11-24`).
- **Evidence:** an agent's working note (2026-10-01). **Unsure:** our Makefile's mtime rule
  triggers the `npm ci`, but the emptying is npm's.
  **[web]** the [npm ci docs](https://docs.npmjs.com/cli/v11/commands/npm-ci) say "If a `node_modules` is
  already present, it will be automatically removed before `npm ci` begins its install"; through a link, that
  removal reaches the target's contents. [npm/cli#3669](https://github.com/npm/cli/issues/3669), "npm install
  deletes an existing symlinked node_modules directory" (npm 7.21), was closed with no fix shown;
  [npm/cli#2380](https://github.com/npm/cli/issues/2380), "npm install removes linked packages", is open
  (checked 2026-10-08). No report of exactly the `npm ci` emptying found.


### Two npm installs at once race

- **What we do:** `web-deps` runs before the parallel steps (Makefile:52-53). The error text was not recorded.
- **Evidence:** **[web]** [npm/cli#4383](https://github.com/npm/cli/issues/4383), "multiple `npm install`
  processes in the same folder" (2022), closed with no answer shown;
  [npm/cli#496](https://github.com/npm/cli/issues/496), "lchown error ... when running multiple installations
  in parallel", closed; [npm/cli#694](https://github.com/npm/cli/issues/694), "Transient ENOENT / file not
  found in npm ci", closed (checked 2026-10-08). npm documents no lock for concurrent installs in one folder;
  serialising them, as we do, is the only workaround seen.


### Vite's dev server misses a `git stash pop` and keeps serving old modules

- **Symptom:** a white screen in every browser.
- **What we do:** no stash or checkout under `make dev`; restart Vite alone (no workaround in the repo).
- **Evidence:** an agent's working note (2026-09-28). The cause is inferred.
  **[web]** no public report found (searched vitejs/vite issues for "git stash" and for branch switches with
  HMR not updating, 2026-10-08). The nearest is [vite#13593](https://github.com/vitejs/vite/issues/13593),
  "Support @parcel/watcher" (open), which calls chokidar "slow and known to have issues with file descriptor
  limits"; [server.watch](https://vite.dev/config/server-options) offers `usePolling` at a CPU cost.

### Vite refuses a `?worker&url` import from a linked `node_modules` outside `server.fs.allow`: "Denied ID"

- **Symptom:** in a revert-red worktree, whose `node_modules` links to the main checkout's, a test
  loading the player failed before any test ran with `Error: Denied ID …/jassub/dist/worker/worker.js?worker&url`,
  and every test waiting on the player timed out, so eight files "failed with nothing reverted too". The main
  checkout passed.
- **Cause:** Vite checks `server.fs.allow` for a transform only where the id is a `?raw`, `?url`, `?inline`,
  SVG or wasm import (`isServerAccessDeniedForTransform` in Vite's `node.js` chunk, v7); a plain import
  through the link is never checked, so only the worker's `?worker&url` import (fix(player): JASSUB's worker
  starts from a Trusted Types address) met it.
- **What we do:** `web/vitest.config.ts` and the browser-mode config allow every folder a worktree's linked
  packages resolve to (`e2e/served-folders.ts`; fix(gate): Vite serves a revert-red worktree the packages its
  node_modules links to).
- **Evidence:** the check-pr run of 2026-12-23 and Vite's source read the same day. **[web]** no report of
  the exact text (searched 2026-12-24); the nearest is a [Sanity answer](https://www.sanity.io/answers/issue-with-initializing-a-new-sanity-studio-instance-in-a-monorepo-using-pnpm)
  on pnpm's symlinked `node_modules` refused as outside the allowed folder, fixed the same way, and
  [GHSA-fx2h-pf6j-xcff](https://github.com/advisories/GHSA-fx2h-pf6j-xcff) on `?worker` requests and `server.fs.allow`.


### Python's bytecode cache is keyed on size and an mtime with one-second resolution

- **What we do:** `PYTHONDONTWRITEBYTECODE=1` for probes. `scripts/check_revert_red.py:511-513`. [doc]
- **Evidence:** **[web]** [PEP 552](https://peps.python.org/pep-0552/) (Final, 3.7): a pyc is prefixed by "the
  source timestamp, and the source file size"; it added hash-based pycs
  ([py_compile](https://docs.python.org/3/library/py_compile.html) `CHECKED_HASH`), which only
  `py_compile`/`compileall` write. [Command line docs](https://docs.python.org/3/using/cmdline.html):
  `PYTHONDONTWRITEBYTECODE` stops only the *writing* of pycs, so a stale pyc already in `__pycache__` is still
  read (read 2026-10-08). **Better workaround:** `PYTHONPYCACHEPREFIX` set to a fresh empty directory; per
  [sys.pycache_prefix](https://docs.python.org/3/library/sys.html#sys.pycache_prefix) (3.8+) Python then reads
  and writes pycs only there and ignores every `__pycache__` in the source tree.


### `pgrep -f` and `pkill -f` match the shell that runs them

- **Symptom:** a wait loop waited half an hour on its own command line, and a kill killed the calling shell.
- **What we do:** `ps | grep "[x]"` (no workaround in the repo). **Evidence:** an agent's working note. [doc]
- **Evidence:** **[web]** [pgrep(1)](https://man7.org/linux/man-pages/man1/pgrep.1.html) (procps-ng) says only
  that the running pgrep or pkill "will never report itself as a match"; with `-f` "the full command line is
  used", so the shell whose command line holds the pattern is not excluded (read 2026-10-08). No tracker issue
  found.


### A trailing-slash `.gitignore` pattern (`node_modules/`) does not match a symlink

- **What we do:** the pattern has no slash. **Evidence:** an agent's working note. [doc]
- **Evidence:** **[web]** [gitignore(5)](https://git-scm.com/docs/gitignore) documents it: "The pattern `foo/`
  will match a directory `foo` and paths underneath it, but will not match a regular file or a symbolic link
  `foo`" (read 2026-10-08). [doc]


### `yoloai apply` replays with `git am`, which stops on an empty patch

- **Symptom:** "Patch is empty".
- **What we do:** no empty commits; trailers ride on a real change.
- **Evidence:** an agent's working note (2026-10-02). **Unsure:** yoloAI is the owner's own tool. It is
  external to Orpheum, but perhaps not in scope.
  **[web]** [git-am(1)](https://git-scm.com/docs/git-am) documents `--empty=(drop|keep|stop)` for a message
  without a patch, with `stop` the default; it came in [Git
  2.35](https://raw.githubusercontent.com/git/git/master/Documentation/RelNotes/2.35.0.adoc) (read
  2026-10-08). yoloAI has no public tracker to search. **Better workaround:** if yoloAI passed `--empty=keep`
  to `git am`, an empty commit would replay as an empty commit; that is a change to yoloAI, not to Orpheum.

---

### macOS's ssh-keychain.dylib cannot enrol a key: `ssh-keygen -t ecdsa-sk -w` fails "requested feature not supported"

- **Symptom:** `discovery-sign test-key` (removed with the `mac` kind, D395 §3) on the owner's Mac (2026-11-01) printed "Key enrollment failed:
  requested feature not supported" from `ssh-keygen -t ecdsa-sk -w /usr/lib/ssh-keychain.dylib -O
  application=…`, exit 255.
- **What we do:** the ceremony goes ahead with the YubiKeys alone. The Mac cannot be a key the chains
  require to carry the user-verified flag (D393 §3, D394 §7), because its signatures never carry it (below);
  listing it without that requirement is the owner's decision, not made.
- **Cause:** Apple's provider makes no keys; it only hands OpenSSH keys that already exist in
  CryptoTokenKit (`man 8 ssh-keychain`). Apple's `/usr/bin/ssh-keygen` and Homebrew's OpenSSH 10.3p1 both
  fail the same way, so another binary does not help.
- **Evidence:** the owner's Mac (macOS 26.6.2, OpenSSH 10.3p1), 2026-11-01, run by an agent there. The
  route that works: `sc_auth create-ctk-identity -l <label> -k p-256-ne -t bio` makes the key (`-t bio`:
  Touch ID on every use; `-ne`: never exported); `ssh-keygen -w /usr/lib/ssh-keychain.dylib -K -N ""`
  writes its stub `id_ecdsa_sk_rk` (OpenSSH asks for a PIN, and an empty one does; with no terminal, give it
  through `SSH_ASKPASS` and `SSH_ASKPASS_REQUIRE=force`); `SSH_SK_PROVIDER=/usr/lib/ssh-keychain.dylib
  ssh-keygen -Y sign …` signs after Touch ID; `sc_auth delete-ctk-identity -h <hash>` removes it
  (`sc_auth list-ctk-identities` shows the hash). What a core sees: **the signature's flags byte is 0x21,
  user presence without user-verified**, although Touch ID was asked for; the application is always
  `ssh:`, so D393 §2's own application per key cannot be had; the stub carries no comment; and `-K`
  fetches every CTK identity on the machine (`KEYCHAIN_CERTIFICATES=<hash>` or `~/.ssh/sshkeychain.plist`
  narrows it). **[web]** The same route in community write-ups
  ([arianvp's gist](https://gist.github.com/arianvp/5f59f1783e3eaf1a2d4cd8e952bb4acf),
  [Evan Pratten](https://ewpratten.com/blog/ssh-secure-enclave/), read 2026-11-01).

---

---

## Cloudflare, ACME and DNS



### Cloudflare adds its own CAA records to any zone with CAA while Universal SSL is on

- **Technology:** Cloudflare DNS, with Universal SSL.
- **Symptom:** after adding `0 issue ";"` and `0 issuewild ";"` at `orpheum-core.com`'s apex, `dig CAA`
  also showed `issue` and `issuewild` for `letsencrypt.org`, `pki.goog`, `digicert.com`, `ssl.com` and
  `comodoca.com`, on Cloudflare's own name server and on public resolvers. The dashboard shows only the
  two written; the rest appear only to `dig`. With them, `";"` restricts nothing: those CAs may issue
  for the whole zone, and a claimed core's `accounturi` CAA means nothing.
- **What we do:** Universal SSL is off on `orpheum-core.com` (D293 §10, done 2026-10-14), after which the
  added records went and only the two remained. Check with `dig CAA orpheum-core.com` after any change to
  the zone's SSL settings.
- **Evidence:** observed 2026-10-14. **[web]** [Add CAA records · Cloudflare SSL/TLS docs](https://developers.cloudflare.com/ssl/edge-certificates/caa-records/):
  "Cloudflare adds CAA records automatically when you have Universal SSL and add any CAA records to your
  zone", and they "will not appear in the Cloudflare dashboard".

### Cloudflare's Browser Cache TTL rewrites an origin's `no-cache` on a proxied page, and Chrome then served a kept kill worker to new registrations

- **Technology:** Cloudflare's proxy with a zone's Browser Cache TTL set (4 hours on orpheum.cc and
  orpheum.dev), and Chrome's service workers (the owner's Chrome, 2026-11-21; unverified which
  versions).
- **Symptom:** after the kill switch was turned on and off again on staging (VQ374 step 5), a fresh
  tab at orpheum.dev said "Can't reach the server from this network": the steps showed the service
  worker ready, then "it did not take the page over in time", a reload, and the same again. Chrome's
  `chrome://serviceworker-internals` showed the registered worker with "Fetch handler: NO_HANDLER",
  the kill worker, though connectd was serving the build's own; clearing the site's data did not mend
  it, and an incognito window worked.
- **Cause:** connectd answers `sw.js` with `Cache-Control: no-cache`, and Cloudflare's edge handed it on
  as `max-age=14400`: the zone's Browser Cache TTL replaces an origin's shorter or absent lifetime
  (seen with `curl -sI` against staging and production, 2026-11-21). Chrome kept the kill worker it
  fetched while the switch was on, and used that copy for the next registrations at the same address,
  `updateViaCache: "none"` notwithstanding; clearing site data leaves the HTTP cache. Which fetch
  Chrome takes from the HTTP cache for a new registration is unverified: the kept copy was the only
  source of a worker with no fetch handler.
- **What we do:** the page registers its worker at an address naming its build,
  `/sw.js?build=<build>` (`serviceWorkerUrlOf`, `web/packages/sdk/src/worker-control.ts`; the build
  from the page's `orpheum-build` meta element, `web/apps/web/src/page-build.ts`), so no copy kept
  for another build or for the bare address answers it; and connectd, while killing, answers the page
  of the build it serves with the build's own worker, and only a page of another build or of none with
  the kill worker (orpheum-connect `internal/webclient`). The owner sets the zones' Browser Cache TTL
  to "Respect Existing Headers", so the origin's lifetimes reach the browser. VQ374.
- **Evidence:** **[owner]** the report and screenshots above, 2026-11-21. **[ours]** `curl -sI` of
  `sw.js` through each zone: `cache-control: max-age=14400` where connectd sent `no-cache`, the same
  day.

### A Cloudflare-proxied record ends TLS, carries no UDP/TURN, and the terms restrict video

- **What we do:** the records are DNS-only, and the certificate comes by ACME DNS-01 through the API (D72,
  D243 §6). `deploy/vps/README.md:84-86`.
- **Evidence:** working-notes.md [web]. [doc]
  **[web]** [Cloudflare's service-specific
  terms](https://www.cloudflare.com/service-specific-terms-application-services/): video and other large files
  must be served through paid services (Stream, Images, the Developer Platform), and Cloudflare may limit the
  CDN for anyone suspected of serving video without them; [proxy
  status](https://developers.cloudflare.com/dns/proxy-status/) covers HTTP/HTTPS traffic of a proxied record
  (checked 2026-10-08).


### There is no publicly trusted certificate for a bare IP, and private-IP DNS answers trip rebinding protection

- **What we do:** one public name with DNS-01 (D243).
- **Evidence:** `research/remote-access.md` §4 [web]. This is a limitation.
  **[web]** [Let's Encrypt, "6-day and IP Address Certificates are Generally
  Available"](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability) (2026-01-15): IP address
  certificates for IPv4 and IPv6, valid 160 hours, from the `shortlived` profile; [the first-IP-certificate
  post](https://letsencrypt.org/2025/07/01/issuing-our-first-ip-address-certificate) says only http-01 and
  tls-alpn-01 can validate them, not DNS-01. [dnsmasq's
  `--stop-dns-rebind`](https://thekelleys.org.uk/dnsmasq/docs/dnsmasq-man.html) rejects private-range answers
  from upstream, the router behaviour behind the second half. **Contradicts:** a publicly trusted certificate
  for a bare IP has existed since January 2026, though it needs port 80 or 443 reachable on that IP and
  renewal every few days, so it fits the VPS's public IP but not the home's DS-Lite address.

*Nothing idiosyncratic was found in `internal/core/certificate` or `providers/cloudflare`. The paged-zone
miss was our own bug (Appendix B).*

---

---

## Metadata and subtitle providers

### OpenSubtitles answers a wrong login with 400, not 401

- **Technology:** OpenSubtitles' REST API (`POST /api/v1/login`).
- **Symptom:** with an email address as the username, a subtitle search said "Something went wrong on
  the server"; the core's log had `opensubtitles: status 400: {"message":"Error, invalid
  username/password - remember to use your username and not your email to authenticate"}`. The
  client took only a 401 as a refused login, so it neither said so nor stopped trying it.
- **What we do:** a 400 to a login is a refused login, as a 401 is: the person is told OpenSubtitles
  refused it, and it is not tried again until an admin changes it
  (`TestCurrentSession_ALoginAnswered400IsRefused`). A 400 to any other request stays an error.
- **Evidence:** observed on staging, 2026-11-02 (VQ11). [doc] opensubtitles-api.md §3 speaks of a 401.

### TMDB's CDN serves some images with no Content-Type

- **Technology:** TMDB's image server (`image.tmdb.org`, served by BunnyCDN).
- **Symptom:** production's core logged `a destination is down; its work waits destination=tmdbImages
  reason=unreachable` a moment after it started, and never `a destination is back`: no poster was
  downloaded after it. The one queued artwork job's last failure read `unavailable: answered "", not an
  image`. The host reached the image server over IPv4 and IPv6.
- **Cause:** for one image's `original` size, the CDN answered 200 with a valid JPEG (its bytes begin
  `ff d8 ff e0`, JFIF) and no `Content-Type` header, over both families and from two edges; the same
  image at a smaller size came with `image/jpeg`. The fetcher took a 200 that names no image type for a
  captive portal, the host failing (D213 §5), so it parked TMDB's whole image server. That job was the
  only one queued for it, so every probe was the same request, failed the same way, and backed the next
  off (30 s doubling to an hour): it stayed parked for good.
- **What we do:** an answer naming no type is judged by its first bytes (`http.DetectContentType`); a
  declared type that is not an image is still the host failing
  (`internal/core/providers/tmdb/images.go`, `TestImageFetcher_AnImageNamingNoTypeIsJudgedByItsBytes`).
- **Evidence:** observed on production (ainas, v0.8.10), 2026-11-21, item 2535's still; headers read with
  `curl -D -` from the production host. [web] No report of TMDB omitting the header was found; a
  [Jellyfin forum thread](https://forum.jellyfin.org/t-jellyfin-can-not-download-poster-from-tmdb) has
  poster downloads from TMDB failing on a read of the image's type.

### Trakt adds no second entry of a title at the same time

- **Technology:** Trakt's history (`POST /sync/history`), 2026-12.
- **Symptom:** a film sent again with the `watched_at` of the entry Trakt held was answered 201
  with `added.movies` 0, and the history still held one entry. An offer on staging that sent 39
  plays again raised the account's history by 3.
- **Cause:** not documented by Trakt that we found; seen on the owner's test account, 2026-12-11.
  A second entry at any other time is added.
- **What we do:** nothing leans on it. D677 keeps Trakt's time across an unlink so that no play
  is sent twice; this only explains why a play sent again with its own time, as a carried play
  is, shows once. A scrobbled play holds Trakt's time, not ours, so sent again it would double.

### Trakt answers a revoke 200 at its API's host and revokes nothing

- **Technology:** Trakt's OAuth routes (`auth.trakt.tv`), 2026-12.
- **Symptom:** the owner unlinked Trakt on staging; the revoke was answered 200, and Orpheum was
  still among the account's connected apps at trakt.tv, with its own Revoke button.
- **Cause:** not proven. The revoke went to `api.trakt.tv/oauth/revoke`, where the device link's
  routes and a refresh do work. Trakt's developer guide (api-url, read 2026-12-05) sends every
  OAuth route to `auth.trakt.tv` and says not to use the API's host for them; its contract
  answers every revoke 200, a token it does not know included, so the answer says nothing. The
  client secret the older documentation asked with a revoke is now optional and deprecated.
  Each link made is its own token, and one not revoked may keep the app listed.
- **What we do:** every OAuth route is asked at `auth.trakt.tv`
  (`internal/core/providers/trakt/client.go`, `SignInBaseURL`,
  `TestClient_TheOAuthRoutesAreAskedAtTraktsSignInHostAndTheRestAtItsAPI`). Whether the app then
  leaves the connected apps is the owner's to see at trakt.tv: no API reads that list.

### Trakt ignores a scrobble under 1 % with a 422, and answers for a user who does not exist

- **Technology:** Trakt's API v2 (`api.trakt.tv`).
- **Symptom:** the owner linked staging to Trakt, played a film for a minute and paused, and saw
  nothing at trakt.tv. The log said `a scrobble to Trakt failed … err="trakt: status 422:
  {"error":"progress_too_low"}"`. Reading the account's public pages to check then showed nothing
  either, while a film was playing.
- **Cause:** two things. Trakt ignores a scrobble whose progress is under 1 % and answers it 422
  (its documentation says so); the pause was 64 s into a film of nearly two hours. And
  `/users/<name>/watching` answers 204 and `/users/<name>/history` 200 with an empty list for a
  name no user has, so a wrong name reads as an account with nothing in it. The name in the path
  is the account's slug, which has a dash where the user name (`/users/settings`' `username`)
  has an underscore; only `/users/<name>` itself answers 404 for a wrong one.
- **What we do:** a pause under 1 % is not sent, and a 422 is that scrobble's answer and no failure
  of Trakt's (`internal/core/providers/trakt/scrobble.go`,
  `TestScrobble_APauseInTheFirstHundredthIsNotSent`,
  `TestScrobble_AScrobbleTraktIgnoresHoldsBackNothingAfterIt`). Reading an account from outside,
  ask `/users/<slug>` first and trust the rest only after its 200. Also: a title's history entry
  shows at `/users/<slug>/history/movies` some seconds before the untyped `/history` has it, and
  a second stop of a title soon after the first answers 409 and is not a second play, so a
  rewatch made by seeking is not counted at Trakt.
- **Evidence:** observed on staging, 2026-12-05, with the owner's test account; Trakt's API
  documentation, "Scrobble" ("If the progress is less than 1%, you'll get a 422 HTTP status
  code response and the scrobble will be ignored" and "If the same item was just scrobbled, a
  409 HTTP status code will returned"). [web] not searched: the documentation states both.

## Google's consoles

### Google's Cast developer console in Chrome loses a sender's details, and publishing refuses

- **Symptom:** in the Google Cast SDK Developer Console, in Chrome on the Mac, Publish answered "You
  must add details about at least one sender application" however often Sender Details' Chrome
  website URL was filled in and saved: the page said "Saving...", and the field was empty again on
  the next edit (the owner, publishing production's receiver application, 2026-11-12).
- **Cause:** the console's own script fails in Chrome. Its console printed `Error: int64 … at
  f.setLastPublishedTimestamp` as the application loaded, `TypeError: Cannot mix BigInt and other
  types` from `getLastPublishedTimestamp() + 15 * 60 * 1000`, and `Cannot read properties of undefined
  (reading 'toUpperCase')` in `alreadyRegistered`: a 64-bit timestamp now read as a BigInt, which
  the page's arithmetic cannot take, so the form never holds the application whole.
- **What we do:** use the console in Firefox, where the same edit saved and Publish took (the owner,
  2026-11-12).
- **Evidence:** the owner's console output and a saved copy of the page, 2026-11-12.

## Watch list: researched, not yet met here

External behaviour the research found that has shaped designs but has not yet forced a workaround
in the code. Promote an item to an entry when it does.
- **WebKit:** a per-version bug table (`research/safari-versions.md` §2). It covers `seeked` never firing (17.0),
  stuck seeks (≤18.3), a fast-forward flash after a buffer flush (26.6), catch-up seeks freezing forever
  (27.0.1, and the reason hls.js stays at 1.7.1 or later), and audio going silently dead (WebKit 323104).
- **iPhone, seeking and the UA:** a seek made while paused before the first frame is dropped. Safari 26
  freezes the iOS version in the User-Agent at 18.x, and iPad sends a Mac UA.
- **iOS audio:** capture forces a VideoChat session with ducking, AirPods drop to HFP, and WebKit 218012
  lowers the volume.
- **hls.js:** `testBandwidth` ignores `firstAutoLevel`. Other controllers write `autoLevelCapping`.
  `resetEstimator` at manifest load overwrites the prior.
- **Opus and WebRTC:** in-band FEC starts late. No browser ships DRED. TURN over TCP adds head-of-line stalls.
- **Network APIs:** `navigator.connection` is capped and Chrome-only. TCP slow start restarts after idle.
- **Watch Together:** Web Audio is not a reliable echo-cancellation reference. iCloud Private Relay drops
  WebSockets.
- **Cast:** no MKV, SRT, ASS, PGS or DTS. Some receivers may accept HLS-TS only (unverified).
- **TVs and tvOS:** tvOS has no web runtime. react-native-webrtc has no data channels on tvOS.
- **Captions and codes:** a transcode destroys CEA-608/708. Language codes mix ISO 639-2/B and /T.
- **ISPs:** routers block inbound IPv6, IPv6 prefixes change, MAP-E has no 80/443, and UPnP is unreliable.
- **Lab hardware:** NVENC session limits, QSV on the J3455 encoding 8-bit HEVC only, and Vega OS Fire TVs.
- **Platform builds:** jellyfin-ffmpeg and Playwright's browsers have no riscv64 builds.
- **FFmpeg:** copy-seek snaps to the previous keyframe, which is mixed with our millisecond rounding and
  unverified. Uncapped x264 threads.
- **libass and JASSUB:** libass is VSFilter-compatible by default, and JASSUB lacks libunibreak. D50 is still
  provisional.
- **Android fonts:** Android has no last-resort font. Firefox draws hex boxes instead of Last Resort (D53/D54).
  These are font decisions that shaped bundling, so they could be promoted if wanted.
- **Media dropped from the main list:** iPhone's "0 dropped of 0 frames", and OpenSubtitles quotas and
  sync rates.
