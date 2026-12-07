> **ABOUTME:** What people said about audiobooks after Audible's download change (2026-11-29): what they
> want from a server, read from a Hacker News thread and the web.

# Audiobooks: what people are saying after Audible's download change

- **Status:** Read the day [D585](../../decisions/working-notes.md#d585--audiobooks-and-podcasts-are-in-scope-films-and-series-with-sound-alone) put audiobooks and podcasts in scope; nothing decided from it on its own.

*Research for the owner, 2026-11-29. Sources: the Hacker News thread [item 50676723](https://news.ycombinator.com/item?id=50676723) (posted 2026-11-28; 1,202 points; 458 comments from 348 distinct people, all read via the Algolia API); the linked [Consumer Rights Wiki article](https://consumerrights.wiki/w/Audible_removes_download_option_for_purchased_audiobooks); an earlier HN thread on Audiobookshelf ([43933248](https://news.ycombinator.com/item?id=43933248), May 2025, 97 comments); and seven web searches. I could not reach Reddit (no search returned an r/audible, r/audiobookshelf or r/selfhosted thread), so the Reddit view is missing. Saved copies are in `/yoloai/cache/` (`hn-50676723.json`, `hn-43933248.json`, `crw-audible.html`, `devto-108days.html`).*

## The short answer

The headline goes too far. Audible removed the **Download button from its US website**, so buyers can no longer save a book as a file from a browser. The Android and iOS apps still download books for offline listening. People on the Premium plan in several countries still report a working button. The thread is less about the button than about trust. Many long-time buyers (hundreds to over 1,000 books) are saving their libraries with Libation while they still can, cancelling, and moving to **Audiobookshelf**, the self-hosted audiobook server most of them named. What they want from a self-hosted home is plain: **the phone app has to work offline and keep their place on every device**. Their complaints about existing tools are mostly about the phone apps (iOS availability, offline downloads, sync drift, Apple Watch), not the server.

For Orpheum, a newcomer would mostly duplicate Audiobookshelf unless it brings something Audiobookshelf lacks. The plausible openings are one server and one account for video and audiobooks, and getting phones and watches right. Both depend on native phone clients, which Orpheum does not have yet (my inference; see §5).

## 1. What actually changed (fairly sure)

- **What:** the US Audible website no longer offers "Download" for purchased titles. Audible's own "Download titles" help article had the desktop download steps on 2026-04-07 and did not have them on 2026-07-24. Good e-Reader reported the change on 2026-08-11. The site now offers only the Cloud Player, which streams "as long as you're connected to the internet". A computer can download only through **AudibleSync**, a Windows 10/11 app that does no bulk downloads and only hands files to "compatible MP3 players or accessibility devices". Mac users get a macOS App Store app. Sources: the wiki article, which quotes Audible's help pages and archived versions, and a [dev.to write-up](https://dev.to/frankchu/108-days-no-announcement-audible-killed-downloads-2l5o) that diffed the same snapshots. Audible made no announcement.
- **Terms:** the Conditions of Use dated 2026-11-02 dropped the old lines encouraging buyers "to download the content promptly after purchase". All versions call a purchase "a license" and forbid getting around the DRM. The homepage still says "All titles purchased with a credit are yours to keep forever."
- **What still works:** downloads inside the official phone apps. Several commenters say the website button works for them: US Premium (snailmailman, aesh2Xa1, WesBrownSQL), Linux and Mac (ebiederm, astrostl), Canada (nik282000), Germany and Europe (Aachen, yanemial). The UK lost it about a week ago (djhworld). That pattern fits a staged or A/B rollout (alphager). Libation and OpenAudible still worked as of 2026-11-28 (about 8 people confirmed). Libation's own docs and issue tracker show Audible tightening, though: some titles now need Widevine L1 (since January 2026), and accounts get throttled with "License Denied".
- **Plan confusion:** the cheaper **Standard** plan never let you keep or download books ("listen as long as they're a member"). Some "no button" reports are this, by design (aesh2Xa1 [50681009](https://news.ycombinator.com/item?id=50681009), snailmailman [50680792](https://news.ycombinator.com/item?id=50680792)). nik282000 called the article "a nothing-burger"; jacobr1 said "the title is misleading. Downloads still work within their official apps" ([50679397](https://news.ycombinator.com/item?id=50679397)).

**Verdict:** the change is real, US-website-only so far, and it removes the easy way to get a file. It does not remove offline listening in Audible's own apps. About 22 commenters disputed or narrowed the headline.

## 2. What people are saying (rough count of distinct commenters)

| Theme | ~People | Example |
| --- | --- | --- |
| "Buying isn't owning": DRM, licences, terms changed after purchase | 35+ | "If you can't re-sell it, you did not buy it." (teddyh [50680107](https://news.ycombinator.com/item?id=50680107)) |
| Piracy as a service problem: it comes back when paid services get worse | ~30 | "Piracy declined because paid services became more convenient. Who has a prediction about what happens when paid services stop being convenient?" (Zak [50677694](https://news.ycombinator.com/item?id=50677694)) |
| Back up now with Libation or OpenAudible | ~25 | "It feels like I'm salvaging cargo from a sinking ship." (honeycrispy [50679010](https://news.ycombinator.com/item?id=50679010)) |
| The headline overstates it (see §1) | ~22 | "Lots and lots of responses that seemed to assume you can't download Audiobooks. The download link is still there for me." (tait [50678935](https://news.ycombinator.com/item?id=50678935)) |
| DRM-free stores: Libro.fm above all, also Downpour, Google Play, Thalia | ~22 | "they send you the actual MP3 files DRM-free" (Forgeties79 [50679854](https://news.ycombinator.com/item?id=50679854)). Against: Audible exclusives, self-published LitRPG and romance, few non-English titles (Brian_K_White, Seattle3503, 0x073) |
| Cancelling or leaving, some only if Libation stops working | ~20 | "If there's no reasonable path for me to have my Audible books in Audiobookshelf, Audible can go to hell." (freedomben [50677834](https://news.ycombinator.com/item?id=50677834)) |
| Self-hosting: Audiobookshelf, Plex with Prologue, Storyteller, Jellyfin | ~18 | "Jellyfin, Navidrome, AudiobookShelf handle music / audiobooks / movies well" (tripleee [50679759](https://news.ycombinator.com/item?id=50679759)) |
| The Audible app is bad: ads, store-first home screen, offline failures, sync | ~15 | "the app just gets worse and worse as they make it more and more steps to actually listen to a book" (brookst [50678743](https://news.ycombinator.com/item?id=50678743)). One heard an audio ad in a purchased book (trinsic2) |
| AI narration as an alternative (ElevenReader, Kokoro, local TTS) | ~14 | Split: some prefer it; others listen "for the narrators performance itself" (notnullorvoid [50679111](https://news.ycombinator.com/item?id=50679111)) |
| Credits that vanish on cancel; pause tricks | ~13 | One father has "more than 60 unused vouchers" (partsch) |
| Public library apps: Libby, Hoopla | ~11 | Free, but limited and with waits |
| Offline is the point: work, RV, plane, swimming, London trains | ~11 | "I listen to my audible books while I'm at work, where there's no internet" (loufe [50677698](https://news.ycombinator.com/item?id=50677698)) |
| Apple Watch listening (running, swimming) | ~9 | See §3 |

## 3. What people want from a place to keep and play audiobooks

Ranked by how often it came up across both HN threads and the reviews. **M** = must-have, **O** = often asked, **N** = niche. Where Audiobookshelf ("ABS") stands is from user reports, not my own testing.

1. **Offline download to the phone, kept indefinitely** (M). This is the reason most people bought from Audible at all. ABS's apps download books, but users report trouble: "locally downloaded book crash the app" (freefaler [43942050](https://news.ycombinator.com/item?id=43942050)), Android download permission errors ([zblesk blog](https://blog.zblesk.net/audiobookshelf-revisited/)), battery drain (cariocecus), so several people download with ABS and then play in Smart AudioBook Player.
2. **Keeping your place across devices** (M). ABS syncs, and reviewers praise it, but users report drift: "very frequently off after a pause. May be off by 30 min, by an hour" (fonema [43938088](https://news.ycombinator.com/item?id=43938088)). Sync broke when the server's address changed between networks (wing-_-nuts). Audible's own phone-to-watch sync drew complaints too (jaldert, xcrunner529).
3. **A good iOS app** (M for iPhone users). ABS's official iOS app is still a TestFlight beta that is full (10,000 testers, per its README). "I can't find it on the App Store" (rzz3 [50681253](https://news.ycombinator.com/item?id=50681253)). People use third-party clients instead: Plappa, ShelfPlayer, SoundLeaf, AudioBooth, Prologue, or Overcast fed by ABS's private RSS feeds (telot1).
4. **Chapters and single-file m4b handling** (M). Users praise ABS for pulling Audible's chapter list with start and end times "so you'll [not] seek in a giant mp3/m4b" (freefaler). Jellyfin treats audiobooks as music tracks and is weak on chapters and per-book progress (several comparison sites).
5. **Player basics: speed, sleep timer, lock-screen controls, stop when headphones disconnect, auto-rewind after a pause, ±1 min skips beside ±10 s** (M). Laid out by krick ([43935208](https://news.ycombinator.com/item?id=43935208)). Smart speed and voice boost are praised in Overcast. The sleep timer is my inference from what every audiobook player ships; nobody asked for it, perhaps because everyone already has one.
6. **Apple Watch, and listening without the phone** (O). About 9 people; streaming to the watch is slow ("Downloading using 'AudioBooth' watch app is extremely slow", jaldert [50680913](https://news.ycombinator.com/item?id=50680913)). Third-party watch apps for ABS exist (spongeaudio, Auribook).
7. **CarPlay / Android Auto, and autoplay of the next item** (O). ABS has Android Auto ("decent enough", midasz). Its playlists don't autoplay the next book, and the Android app can't queue podcasts, "a fatal flaw" for one user (walthamstow). Downpour adding Android Auto was cited as news.
8. **Metadata cleanup at scale: series, author, narrator, covers** (O). ABS's matching is liked, but "clunky if you have a very large collection". One commenter wanted a MusicBrainz-style fingerprint database (TheAceOfHearts [43934482](https://news.ycombinator.com/item?id=43934482)).
9. **Family and kids** (O). People share libraries with a partner (aenis's wife has about 1,000 books). One parent rips everything to MP3 for kids' devices and Yoto cards because "Audible parental controls and portability are so god awful" (jswelker [50678253](https://news.ycombinator.com/item?id=50678253)). ABS has per-user accounts.
10. **Open access for other players: RSS feeds, an API, plain files** (O). People mix and match (ABS with Overcast, ABS with Smart AudioBook Player, Plex with Prologue, Music Assistant for speakers).
11. **Podcasts in the same place** (N, divided). Some archive feeds that go behind paywalls. Others say "I wouldn't want them bundled together" (aembleton [43936781](https://news.ycombinator.com/item?id=43936781)).
12. **Ebooks beside the audio, read-along sync** (N). Storyteller with the Silveran app on a watch (ClaraForm). Reviews note ABS's ebook support is limited.
13. **Niche:** a listening-position history to undo accidental taps (delichon), bookmarks and notes (some find them not worth the effort), an AI "recap so far" (midasz), no silent swaps of a file for a "remastered" version (_doctor_love), source bitrate kept (Audible serves 128 kbps AAC, Libro.fm 64 kbps HE-AAC, ebb_earl_co).

## 4. How people get their books out today (what exists, not how-to)

- **Audible files** come as AAX (an encrypted m4a; "trivial to crack") or the newer AAXC ("a solved issue, too", derideor). Some titles are now Widevine-only, and the spatial or Atmos ones need hardware-level Widevine L1 that desktop tools cannot meet ([Libation docs](https://getlibation.com/docs/advanced/spatial-audio)).
- **Libation** (free, open source): by far the most recommended (about 15 endorsements). It signs in as an imitation Android device, downloads the whole library and strips the DRM to m4b or mp3. Some run it headless on a cron. Signing in can lead to throttling and "License Denied".
- **OpenAudible** (paid): works, but one user says it "took gpl code and stopped publishing his source" (Brian_K_White [50681459](https://news.ycombinator.com/item?id=50681459)). Others: audible-cli, AAXAudioConverter, home-made scripts, and as a last resort recording the audio as it plays (sandreas, Aachen).
- **Legal remarks:** a self-described copyright lawyer says you hold "a license and maybe a piece of physical medium", not ownership (otterley [50679119](https://news.ycombinator.com/item?id=50679119)). In the US, getting around DRM is illegal under the DMCA even for your own purchase (ballmerpoint; Lifehacker as quoted by the wiki), "but it may be legal in other regions". Audible's terms forbid it everywhere. Libation users call it "a murky area" (trey-jones).
- **DRM-free sources** (no extraction needed): Libro.fm, Downpour (an employee says 99% of its books are DRM-free), Google Play (m4a or m4b), Thalia (Germany, watermarked MP3), CD rips, LibriVox. ABS's maintainer refuses acquisition integrations: "It is up to you to obtain media" ([discussion #3645](https://github.com/advplyr/audiobookshelf/discussions/3645)).

## 5. What this suggests for Orpheum (my inferences, marked as such)

**Where it would only copy Audiobookshelf.** A server that scans folders, matches metadata, shows chapters, plays in a browser and syncs progress is what ABS already does well and for free, and the self-hosting crowd already sees it as a pillar ("one of the pillars of the selfhosting world", midasz). The common advice is to keep Jellyfin or Plex for video and run ABS beside it. A web-only audiobook player in Orpheum would compete on ABS's strongest ground. *(Inference.)*

**Where a newcomer could do better.**
- **The phone, offline and in sync.** ABS's weak points are all in the clients: no App Store iOS app, crashes and failures with downloaded books, position drift, battery, watch sync. A client that downloads reliably and never loses your place would answer the top complaints. *(Inference; it also needs native iOS and Android apps, which a browser cannot replace: iOS background audio in an installed web app is unreliable, and one user dropped the ABS PWA when it would not move to the next chapter in the background.)*
- **One server and account for the household**, video and audiobooks under the same users and sharing. One person wanted to stop "juggling three different apps" (gitroom), but another wanted audiobooks kept apart from other media. *(Mixed evidence.)*
- **Standard ways in for other players** (RSS, or the ABS API so existing clients work) would serve people who already chose a player. *(Inference.)*
- **Audio on the TV or Chromecast** is Orpheum's natural strength, but nobody in the evidence asked for it: audiobooks are heard on phones, in cars, on watches and in earbuds. *(Inference from absence.)*

**Questions for the owner.**
1. Is this for the owner's household, where an existing tool or the ABS API might do, or a feature to set Orpheum apart in the beta?
2. Would Orpheum ship native phone and watch apps? Without them the must-haves (offline, CarPlay or Android Auto, lock screen, watch) cannot be met. With them, audiobooks become an argument for those apps.
3. Should Orpheum stay out of acquisition, as ABS does, and only read folders written by Libation, Libro.fm downloads and CD rips? Given the DMCA remarks I'd expect yes. *(Inference.)*
4. Formats: single-file m4b with embedded chapters, multi-file mp3 folders, or both? Users have both, and chapter metadata is what they praise.
5. Podcasts and ebooks: in or out? The evidence is divided and thin.
6. Is building an ABS-compatible API worth it, so users keep Plappa, ShelfPlayer or Prologue, instead of a client of Orpheum's own?
