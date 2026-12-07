> **ABOUTME:** An analysis of a competing self-hosted media server, Pixel Brite (2026-12-04): what it
> offers, how it is built, and what Orpheum could take from it.

# Competitor analysis: Pixel Brite (pixelbrite.site)

- **Status:** Nothing decided. Three of its ideas are kept for later in [the navigation plan](../plans/navigation-and-widgets-answers-2026-10-27.md) ("Later: three ideas from a competitor's pages").

Prepared 2026-12-04 for Orpheum's owner. Fetched pages are cached in `/yoloai/cache/pixelbrite/`.

## Summary

1. **What it is:** Pixel Brite is a self-hosted media server plus native Apple apps (iPhone, iPad, Mac, Apple TV), a Roku app and a web player. It covers films, series, music, live TV, books, audiobooks, podcasts and games. It is made by Wabi Sabi Ware LLC, apparently one developer (HN user `thejazzman`), and started about November 2025.
2. **Licence and price:** it is proprietary and free during its beta. The developer says on HN that a freemium "Pixel Brite+" tier is coming, and the site promises an "always-free tier that includes remote playback and hardware acceleration".
3. **Overlap with Orpheum:** remote access without port forwarding (Iroh, WebRTC in the browser, relays), per-person profiles, invitation links, Watch Together, Chromecast, hardware transcoding, Docker and Synology installs, and an explicit "leave Plex" pitch.
4. **Where it is ahead:** clients (native Apple apps on the App Store, Roku, offline downloads), HDR and Dolby Vision handling, adaptive bitrate, import from Plex/Jellyfin, Mac/Windows servers, and published benchmarks.
5. **Where Orpheum is ahead:** openness (AGPL/MPL against proprietary), privacy (its licence takes a perpetual, irrevocable, sublicensable licence to "Catalog Contributions" with no opt-out), Watch Together voice, a sandboxed media node, dialogue boost and loudness levelling in the browser, and a self-runnable discovery and relay.

**Verdict: a direct competitor.** It targets the same people (households leaving Plex, behind CGNAT, sharing with family and friends) with the same core promise (no port forwarding, a profile each, watch together, Chromecast). It is wider and further along on devices and picture quality. It differs on two axes Orpheum can own: openness, and what the project's servers receive.

---

## 1. What pixelbrite.site is

The site is reachable and is a media-server product. Its title is "Pixel Brite — Movies, TV, Music, Books & Games" ([home](https://pixelbrite.site/)). The headline reads "Media player & server. Movies, TV, music, books and games in one app." The footer reads "© Wabi Sabi Ware 2025–2026", and the site carries a "BETA" badge and a "LIVE DEMO" at https://demo.pixelbrite.site/media/ (reachable, HTTP 200).

It has three parts (site):

- **Media Server**, for "Mac · Windows · Linux · Compatible NAS". It catalogs movies, TV, music, podcasts, books, audiobooks and games, and streams to the apps and to an included web player ([media-server](https://pixelbrite.site/en/media-server/)).
- **Native Apple apps** for iPhone, iPad, Mac and Apple TV. They sync the full catalog to the device, play local files and network storage (SMB, SFTP, NFS, WebDAV, Google Drive) without a server, and download for offline use ([home](https://pixelbrite.site/), [App Store](https://apps.apple.com/us/app/pixel-brite/id6757208052)).
- **Other clients:** a Roku app, an "iPhone Duo" layout, a "Web TUI", Siri, and "Pixel Satellite" for speakers. Samsung TV and Google TV are promised "by Christmas" ([devices](https://pixelbrite.site/en/devices/)).

## 2. Who makes it, when, licence, business model

| Point | Finding | Source |
| --- | --- | --- |
| Maker | Wabi Sabi Ware LLC. On the App Store the same seller also publishes a pool-chemistry app and a Bible-reading app. | verified: [iTunes lookup](https://itunes.apple.com/lookup?id=6757208052), [AppBrain dev page](https://www.appbrain.com/appstore/dev/wabi-sabi-ware-llc/1865324187) |
| People | Apparently one developer. HN user `thejazzman` writes about building it alone: "I started it last year the night before my birthday… I've been working on it relentlessly since". The GitHub repo is `jmonster/pixelbrite`. | developer's own claims: [HN 50158606](https://news.ycombinator.com/item?id=50158606), [GitHub](https://github.com/jmonster/pixelbrite) |
| Age | About one year old: "I just celebrated the 1 year anniversary of Pixel Brite, the media server Plex never became" (2026-11-09). The App Store app was released 2026-11-04 and was at version 2026.11.18 on 2026-11-20. | [HN 50421491](https://news.ycombinator.com/item?id=50421491); verified: iTunes lookup |
| Licence | Proprietary. "a limited, non-exclusive license… not a sale". You may not redistribute it or "offer Pixel Brite itself as a hosted, managed, or public streaming service". FFmpeg-based "Pixel Prism" ships under the GPL-2.0+, and the apps use FFmpeg, mpv and libplacebo under the LGPL. NixOS needs `allowUnfree`. | site: [license-agreement](https://pixelbrite.site/en/license-agreement/), [get-started](https://pixelbrite.site/en/get-started/) |
| Source | The public GitHub repo holds only the **adapter** SDK and examples ("Adapters add sources to a Pixel Brite server, like a streaming service or a TV provider… over HTTP"), not the server. GitHub shows its licence as "Other". | verified: [GitHub](https://github.com/jmonster/pixelbrite) |
| Price today | Free. The App Store lists it at $0. "Free to use, with an always-free tier that includes remote playback and hardware acceleration." | site + verified (App Store price) |
| Planned model | Freemium. "There's going to be a very generous free tier and everyone's getting Pixel Brite+ for the foreseeable future. Free includes all the table stakes features; hardware acceleration, remote access, adaptive bitrates, gapless, lossless… I may limit superfluous things like the metadata fidelity… themes." The licence also says: "Future releases, features, support, or Pixel Brite-operated services may be offered separately and subject to additional terms." | [HN 50160669](https://news.ycombinator.com/item?id=50160669), license §8 |
| Remote transport | Iroh: "all comms go over Iroh, and it even works in the browser via webrtc". Pixel Brite runs the relays: "Remote connections may use Pixel Brite-operated relay infrastructure". | [HN 50158606](https://news.ycombinator.com/item?id=50158606); [privacy](https://pixelbrite.site/en/privacy/) |
| Support | Email only: "Complaints welcome." Beta access is by email to the developer. | [support](https://pixelbrite.site/en/support/), [beta](https://pixelbrite.site/en/beta/) |

**What I could not find:** independent reviews, press coverage, Reddit threads, a Discord server or a changelog page. Reddit's search returned HTTP 403 to this sandbox, and two web searches found no Reddit or press hits. The App Store listing has **0 ratings**. Every HN mention found (about 15 comments, October to December 2026) was written by the developer, mostly as replies in Plex-related threads. No third party has reviewed it publicly that I could find. Company registration details were not found either.

## 3. Feature comparison

Pixel Brite cells are marked **site** (their claim), **verified** (independent evidence) or **unknown**. Orpheum cells come from this repository's README.md, docs/users/install.md and docs/ROADMAP.md, marked **repo**.

| Area | Pixel Brite | Orpheum |
| --- | --- | --- |
| Install and setup | Native installers for macOS 13+, Windows 11 x64 and Linux x64/ARM64. Docker Compose on AMD64/ARM64, with a guided `curl … \| sh` installer. Synology via DSM Container Manager. NixOS flake. Raspberry Pi Zero 2 W without video transcoding. Setup runs in the browser. (site: [get-started](https://pixelbrite.site/en/get-started/), [compatibility](https://pixelbrite.site/en/compatibility/)) | Docker on 64-bit Linux, including OMV and Synology. One compose file or one command. No Mac or Windows server yet. (repo: README) |
| Remote access without port forwarding | Yes: "Stream without opening router ports… End-to-end encryption in the app and browser". Pixel Brite operates the relays. Every server gets an HTTPS address under pixelbrite.site. (site: [profiles](https://pixelbrite.site/en/profiles/), [web-dashboard](https://pixelbrite.site/en/web-dashboard/), [privacy](https://pixelbrite.site/en/privacy/)) | Yes: WebRTC through a hosted discovery at orpheum.cc, relay fallback "still encrypted from one to the other". Discovery and relay can be self-hosted on a VPS. Remote access needs an invitation during the closed beta. (repo: install.md) |
| Device sign-in | Passwordless. A single-use connection link or an 8-character approval code, then a per-device key. iCloud carries the profile to other Apple devices. A device's access can be revoked. (site: [profiles](https://pixelbrite.site/en/profiles/)) | Accounts with passwords. Invitations by link. (repo: README, install.md) |
| Clients and devices | Native iPhone, iPad, Mac and Apple TV apps (App Store, verified). Roku (site; Roku store page linked). Web player in Safari, Chrome, Firefox and Edge. Android **only through the browser**. Samsung and Google TV promised "by Christmas"; the GitHub README also lists Android and Fire TV as "coming soon". (site + verified) | Web client and a Chromecast/Google TV cast receiver. No store apps yet; native apps are planned after the UI settles. (repo: README, ROADMAP) |
| Transcoding and hardware acceleration | FFmpeg-based "Pixel Prism". Hardware acceleration on Mac, Windows and Linux (NVIDIA; Intel/AMD VAAPI in the compose file). HLS. Adaptive bitrate across several renditions. Remux when only the audio needs converting. (site: [media-server](https://pixelbrite.site/en/media-server/)) | FFmpeg in a sandboxed media node. Quick Sync, VA-API and NVENC, with CPU fallback. VAAPI/AMD work is listed under roadmap B3. No live adaptive bitrate yet. (repo: README, ROADMAP) |
| HDR | Claims HDR10, HDR10+, HLG and Dolby Vision profiles 5, 7, 8.1 and 8.4. Dynamic metadata kept through transcoding. Tone-mapping to SDR. Conversion between DV and HDR10+. (site: [compatibility](https://pixelbrite.site/en/compatibility/)) | HDR tone mapping is on the roadmap ("B3… HDR tone mapping, scoped first"). Not documented as shipped. (repo: ROADMAP) |
| Subtitles | PGS, VobSub, SRT/WebVTT, ASS/SSA and closed captions, embedded or external. "Some subtitle formats need video conversion." On-device caption generation and translation in the Apple apps. (site: [compatibility](https://pixelbrite.site/en/compatibility/)) | Embedded or fetched subtitles with full font and placement support: libass (WebAssembly) in the client. (repo: README) |
| Sound | Enhance Dialogue and Reduce Loud Sounds **on Apple TV**. Its own AAC encoder (benchmarked against Plex and Jellyfin). Atmos passthrough on capable hardware. (site: [pixel-prism](https://pixelbrite.site/en/pixel-prism/), [media-server](https://pixelbrite.site/en/media-server/)) | Dialogue boost and loudness levelling in the web player and across films. (repo: README, ROADMAP) |
| Metadata source | "Pixel Brite's catalog", the developer's own catalog service. File names, paths, fingerprints and existing ids are sent to it. TMDB is not named. (site: [media-server](https://pixelbrite.site/en/media-server/), [privacy](https://pixelbrite.site/en/privacy/)) | TMDB, called from the server, with episode orderings. Metadata can be written back as NFO. (repo: README) |
| Multi-user and sharing | Profiles with per-library permissions and their own progress and favourites. (site: [profiles](https://pixelbrite.site/en/profiles/)) | Accounts and roles, each with its own watch state and settings. Invitations by link. (repo: README) |
| Group watching | Watch Together by invitation link, "No account needed to join". Members may play from the same server, another server, a download or a local file. Personal timing offsets for different editions. Anyone can pause or seek. Voice is **not mentioned**. (site: [watch-together](https://pixelbrite.site/en/watch-together/)) | Watch Together from anywhere with optional voice chat. (repo: README) |
| Casting | Chromecast from Chrome, Edge and Android Chrome. AirPlay from Safari and the Apple apps. Firefox has neither. (site: [compatibility](https://pixelbrite.site/en/compatibility/)) | Chromecast receiver with the phone as remote. AirPlay is listed in plans. (repo: README, ROADMAP) |
| Offline and downloads | Yes, in the Apple apps (movies, episodes, albums). (site: [home](https://pixelbrite.site/)) | Not yet; it is a planned phase. (repo: ROADMAP) |
| Live TV, music, photos | Live TV and DVR through an HDHomeRun tuner. Lossless and gapless music with "Adaptive+" streaming and sound-based discovery. Books, audiobooks, podcasts and game streaming. Photos not mentioned. (site: [live-tv](https://pixelbrite.site/en/live-tv/), [music](https://pixelbrite.site/en/music/)) | Video only. Music is to be revisited after the closed beta. (repo: ROADMAP) |
| Migration | Imports Plex and Jellyfin databases: matches, watched status, resume points, ratings, favourites and playlists. Passwords and device access don't transfer. (site: [migrate](https://pixelbrite.site/en/migrate/)) | None. A Jellyfin-compatible API adapter is a feature-register item (F38). (repo: FEATURES) |
| Trakt and integrations | Trakt not mentioned anywhere fetched. HTTP "adapters" add sources, e.g. "a streaming service or a TV provider" (verified: GitHub SDK). Siri. DLNA (developer on [HN 50442029](https://news.ycombinator.com/item?id=50442029)). | Trakt planned. (brief) |
| Privacy and what the project's servers see | No ads or behavioural tracking claimed. The servers **do** receive matching requests (file names, folder paths, fingerprints) and relay metadata. Above all they receive "Catalog Contributions": all metadata, artwork and edits, collected automatically under an "irrevocable, perpetual, worldwide… sublicensable license" to "commercialize" them. There is "no separate product opt-in or opt-out", and the licence survives account deletion. (site: [license §3](https://pixelbrite.site/en/license-agreement/), [privacy §3, §7, §8](https://pixelbrite.site/en/privacy/)) | "No telemetry." Discovery introduces browsers and the relay carries encrypted traffic. Both can be self-run. (repo: README, install.md) |
| Licence and openness | Proprietary server and apps. Only the adapter SDK is public. Licence ends on uncured breach. (site + verified) | Server, node and relay AGPLv3; clients MPL-2.0; source public. (repo: README) |
| Price | Free now. A freemium "Pixel Brite+" is planned. (site; [HN 50160669](https://news.ycombinator.com/item?id=50160669)) | "No paywall." (repo: README) |
| Security posture | Says no public web interface is exposed ("Plex2Shell doesn't affect Pixel Brite"). Nothing on sandboxing. (site: [profiles](https://pixelbrite.site/en/profiles/)) | Media files are treated as hostile: the node runs under Landlock confinement and the core never opens media. (repo: README) |

## 4. Where they are ahead of Orpheum

- **Native clients, shipping.** iPhone, iPad, Mac and Apple TV are on the App Store (verified). Roku is live (site). Samsung and Google TV are promised for December. Orpheum is web plus Chromecast.
- **Picture.** Dolby Vision profiles, HDR10+, HDR kept through transcoding, tone-mapping, and adaptive bitrate with HLS (site). Orpheum has none of these shipped.
- **Reach of media types.** Music (lossless, gapless, discovery), live TV and DVR, books, games. Orpheum is video-only by choice, but people who leave Plex usually want music too, which is why Plexamp users are the developer's target ([HN 50194982](https://news.ycombinator.com/item?id=50194982)).
- **Migration from Plex and Jellyfin** keeps watched state, resume points and playlists. This lowers the switching cost, which is the main barrier for this audience.
- **Server on Mac and Windows** with native installers and in-app updates, plus a Pi Zero build.
- **Passwordless device enrolment:** a link or an 8-character code, then a device key, which suits TV remotes. Watch Together guests need no account. (Orpheum has the code too: D288, D321; see the correction under "worth taking".)
- **Offline downloads** in the Apple apps.
- **Published, reproducible-looking benchmarks** against Plex and Jellyfin, each with its test conditions (RAM, CPU, audio SNR). The figures are their own; I did not verify them.

## 5. Where Orpheum is ahead

- **Openness.** Orpheum is AGPL/MPL with public source. Pixel Brite is closed, its licence can end, and its builds "may have support deadlines… may stop receiving… catalog, artwork, relay" ([license §9](https://pixelbrite.site/en/license-agreement/)). A household's server depends on one LLC's services staying up.
- **Privacy, concretely.** Pixel Brite's terms send file names and paths to its catalog service and take a perpetual, sublicensable licence to every household's metadata, artwork and edits, with no opt-out ([privacy](https://pixelbrite.site/en/privacy/)). Its own "Plex sells your data" banner invites a comparison it loses on this point. Orpheum: "No telemetry", TMDB is called from the server, and discovery and relay can be self-run.
- **Self-hostable remote path.** Orpheum's discovery and relay can run on a household's own VPS. Pixel Brite's relays and pixelbrite.site addresses are theirs. I found no self-host option.
- **Watch Together with voice.** Pixel Brite's page describes no voice.
- **Dialogue boost and loudness levelling in the browser.** Theirs is Apple TV only (site).
- **Security architecture:** a sandboxed media node, with hostile-file handling as a stated design.
- **Subtitle rendering:** libass everywhere, against their admission that "some subtitle formats need video conversion".
- **Process and track record:** a staging server, gates and a public decision log. Pixel Brite is one person's year-old, proprietary beta with zero App Store ratings.

## 6. Worth taking (each with its evidence)

1. **Approval code for TVs.** "Enter the new device's eight-character code… On Apple TV, the code saves typing an address or password with the remote" ([profiles](https://pixelbrite.site/en/profiles/)). This fits Orpheum's cast receiver and future TV apps. **Correction (the lead, 2026-12-04): Orpheum already has this and more.** A device not signed in shows an eight-character code and a QR code; a person signed in with a password enters the code or scans it; the typed path adds a committed check code both screens show, and the QR path binds the TV's key (D288, D321). Nothing to take here.
2. **Watch Together without an account, and from one's own copy.** Joining needs no account, members can "play a movie you downloaded ahead of time" to spare the host's upload, and each person gets a timing offset for a different edition ([watch-together](https://pixelbrite.site/en/watch-together/)).
3. **Plex/Jellyfin import.** It keeps matches, watched state and resume points, reads a *copy* of the database, and can be re-run ([migrate](https://pixelbrite.site/en/migrate/)). This is the strongest single lever on the people Orpheum wants.
4. **Benchmarks with their conditions disclosed.** Each chart has a "Test conditions and measurements" fold that names the build, machine and what was excluded ([media-server](https://pixelbrite.site/en/media-server/)). The same format would suit Orpheum's FFmpeg and remote-path figures.
5. **Automatic black-bar removal** ("detects and removes black bars encoded into the video, then fits the picture… without stretching", [pixel-prism](https://pixelbrite.site/en/pixel-prism/)), and **subtitles on mute or skip-back** (Apple TV only).
6. **A live demo server** (demo.pixelbrite.site) linked from every page header.
7. **An HTTPS address for every server**, so browser features that need a secure page work at home ([web-dashboard](https://pixelbrite.site/en/web-dashboard/)). Orpheum's WebRTC path addresses a similar problem; check whether at-home HTTPS gaps remain.

## 7. How they position and word it

Headline claims, quoted:

- "Media player & server. Movies, TV, music, books and games in one app."
- "Free to use, with an always-free tier that includes remote playback and hardware acceleration."
- "Hardware acceleration included… No premium upgrade." This is set beside "Plex @ $749: Hardware acceleration" ([get-started](https://pixelbrite.site/en/get-started/)). Plex's lifetime pass did rise to $749.99 on 2026-07-01 ([Plex blog](https://www.plex.tv/blog/new-lifetime-plex-pass-pricing/), [9to5Mac](https://9to5mac.com/2026/05/19/plex-increasing-lifetime-plex-pass-cost-to-whopping-750/)).
- "Connect without a password." / "Stream without opening router ports."
- "Plex sells your data" and "Plex2Shell doesn't affect Pixel Brite."
- "No other media server keeps more of your picture through conversion."
- The developer, off-site: "the media server Plex never became"; "if you want the best free player… if you want the best paid player, you'll pick pixel brite."

The tone is aggressively comparative. Plex is named on almost every page, always as "Plex @ $749". Pages are feature-led, each with an interactive demo and quantified evidence, and they carry a profanity-laced film quote on the home page.

What Orpheum's public pages could learn:

- Lead with the switching story: who it is for (people leaving Plex, people behind CGNAT) and what moves over.
- Show, don't list: the demo link, small interactive before/after panels, and figures with their conditions.
- State the free/paid line in one sentence. Orpheum's "No paywall" is a stronger promise than an "always-free tier", and its pages can say so.
- Make privacy concrete by naming what the project's servers receive. Pixel Brite's terms make this a winnable contrast, provided Orpheum's statement is exact and true.

## 8. Risks they pose

- **Same audience, same moment.** Both projects court Plex refugees after Plex's 2026 price rise, its October 2026 vulnerabilities and its player-team layoffs; the developer posts in exactly those HN threads ([HN 50186318](https://news.ycombinator.com/item?id=50186318) thread, [HN 50152321](https://news.ycombinator.com/item?id=50152321) thread).
- **Same price, for now.** Both are free. Pixel Brite's free tier is promised to keep remote access and hardware acceleration, which removes the price argument against it until its paid tier arrives.
- **Device reach.** Apple and Roku apps now, Samsung and Google TV promised in weeks. Living-room households choose by which TV app exists.
- **Feature breadth set as the baseline.** Music, live TV and import can make a video-only product look narrow to the same buyer.
- **Limits on the risk.** It is one developer, about a year old, with no independent reviews found and 0 App Store ratings. Its terms and catalog licence may put off exactly the privacy-minded self-hosters r/selfhosted gathers, and its closed source excludes users who require open source. Its speed (a dated release almost daily) is real but unproven at scale.
- **Other entrants:** the developer's latest comment points to yet another similar product ("Looks like I'm not alone making this product", [HN 50762130](https://news.ycombinator.com/item?id=50762130)), and a "15 MB self-hosted Netflix and Spotify" was a Show HN on 2026-11-10 ([HN 50439000](https://news.ycombinator.com/item?id=50439000)). The niche is getting crowded; neither was examined here.

## 9. Against the established names

Only sourced points are shown; blank means not researched.

| Point | Plex | Jellyfin | Emby | Pixel Brite | Orpheum |
| --- | --- | --- | --- | --- | --- |
| Openness | proprietary | open source ([AlternativeTo](https://alternativeto.net/software/plex/)) | — | proprietary (licence) | AGPL / MPL |
| Price | free tier; Plex Pass $6.99/mo, $69.99/yr, lifetime $749.99 from 2026-07-01 ([Plex blog](https://www.plex.tv/blog/new-lifetime-plex-pass-pricing/)) | free ([AlternativeTo](https://alternativeto.net/software/plex/)) | — | free; freemium planned | free, "No paywall" |
| Hardware transcoding when free | software only on the free plan (Pixel Brite's claim, [get-started](https://pixelbrite.site/en/get-started/)) | yes (Pixel Brite's benchmark ran it with hardware acceleration) | — | yes (site) | yes (repo) |
| Data shared with the vendor | Pixel Brite cites Plex's 2026-05-06 policy listing seven categories sold or shared for advertising ([home](https://pixelbrite.site/)); not checked | — | — | catalog metadata, file names and paths, perpetual licence (privacy) | "No telemetry" |
| Recent security | "Plex2Shell", fixed in 1.43.3.10861, per Pixel Brite ([profiles](https://pixelbrite.site/en/profiles/)); exploits in the wild per [HN 50152321](https://news.ycombinator.com/item?id=50152321)'s title | — | — | — | — |

Emby was not researched within the search budget, so its column is empty rather than guessed.

---

*Searches used: 7 of 25. Pages fetched: the site's home page and 23 subpages, the App Store lookup, the GitHub repo page, HN's Algolia search, and the demo (reachability only). Reddit blocked the sandbox (403).*
