> **ABOUTME:** How other media servers and players let outside producers of streams (radio, TV,
> tuners, services) plug in, what their contracts are, and how each was received. Research only.

# Stream-source plug-ins: the prior art and how it was received

- **Date:** 2026-12-31.
- **Follows** [external-segment-producers-2026-12-31.md](external-segment-producers-2026-12-31.md),
  which covered only producers that write files.
- **Sources** are linked inline; copies of the specifications read are in the sandbox cache, not
  the repository.

## 1. The question

The owner, 2026-12-31: "What I'm getting at is a method to tap into other producers of
video/audio streams, like internet radio, tv station streaming, etc. All those things that we're
not going to build into orpheum, but that we could in theory plug into. It doesn't have to be file
based. It could be a network connection to another process, giving it the client parameters, and
asking for streams, controlling playback etc. There's probably prior art in this area, so find out
what has been done, and how it has been received."

## 2. Prior art, system by system

Each entry gives the contract (where it runs, what the host sends, what comes back, who controls
playback, secrets and lifecycle), then its reception.

### 2.1 Kodi

**Contract.** Three kinds, all in-process.

- **PVR clients** (`pvr.*`) are compiled shared libraries loaded by Kodi
  ([kodi-dev-kit, PVR](https://xbmc.github.io/docs.kodi.tv/master/kodi-dev-kit/group__cpp__kodi__addon__pvr.html)).
  - The add-on declares capabilities (`GetCapabilities`: TV, radio, recordings, timers, EPG).
  - Kodi asks for channels, then for `GetChannelStreamProperties`, which usually returns a URL
    plus flags such as `PVR_STREAM_PROPERTY_ISREALTIMESTREAM`.
  - An add-on can instead hand over bytes or demuxed packets itself: `pvr.hts` speaks Tvheadend's
    HTSP and feeds Kodi packets (§2.7).
  - Kodi sends no client capabilities: the add-on and the player are the same process.
- **InputStream add-ons** are demuxers the player loads for a URL.
  - [inputstream.adaptive](https://github.com/xbmc/inputstream.adaptive) plays DASH, HLS and Smooth
    Streaming, with Widevine and PlayReady DRM.
  - [inputstream.ffmpegdirect](https://github.com/xbmc/inputstream.ffmpegdirect) adds timeshift
    (pause and rewind of live) and catch-up windows.
  - A source opts in per stream with `#KODIPROP:` lines in an M3U, as
    [IPTV Simple](https://github.com/kodi-pvr/pvr.iptvsimple) does.
- **Video and music plugins** are Python scripts that build browsable menus and resolve an item
  to a URL for the player. Credentials live in each add-on's settings.

**Reception.**

- Technically respected: the PVR API is how Tvheadend, MythTV, Enigma2 and others reach Kodi.
- **Upgrades break add-ons.** Binary add-ons are rebuilt per Kodi release (each repository keeps a
  branch per release). Kodi 19 dropped Python 2, and add-ons nobody ported stayed broken
  ([ghacks](https://www.ghacks.net/2019/11/19/kodi-19-may-break-some-add-ons/),
  [Kodi wiki](https://kodi.wiki/view/General_information_about_migration_to_Python_3)).
- **The piracy reputation is the defining story.** Team Kodi said box sellers were "convincing new
  users that Kodi is a buggy mess", refused support to users of piracy add-ons, and used its
  trademark against sellers ([TorrentFreak, 2016](https://torrentfreak.com/kodi-announces-legal-action-to-smash-piracy-links-160215/)).
  It publicly fought with TVAddons
  ([TechRadar](https://www.techradar.com/news/kodi-team-says-tvaddons-brings-nothing-but-misery-in-twitter-spat)).
- **Legal fallout reached neutral hosts.** Dish and Canadian broadcasters sued TVAddons, a host of
  mostly non-infringing add-ons; the EFF warned of the chilling effect on the whole add-on
  community, and other add-on developers shut down ([EFF, 2017](https://www.eff.org/deeplinks/2017/08/war-piracy-turns-streaming-media-box-community)).
- **Third-party repositories were a malware channel.** A Monero miner spread through add-on
  repositories to about 4,800 users ([ESET, 2018](https://welivesecurity.com/2018/09/13/kodi-add-ons-launch-cryptomining-campaign)).

### 2.2 Jellyfin and Emby

**Contract.** Two in-process .NET interfaces, inherited from Emby's codebase
([Emby API reference](https://dev.emby.media/reference/pluginapi/MediaBrowser.Controller.Library.IMediaSourceProvider.html)).

- **Live TV tuner hosts** (`ITunerHost`): `GetChannels`, then `GetChannelStream`, which returns an
  `ILiveStream` with `Open`, `Close`, `GetStream` and a `ConsumerCount` for sharing one tuner
  among viewers ([source](https://github.com/jellyfin/jellyfin/blob/master/MediaBrowser.Controller/LiveTv/ITunerHost.cs)).
  The built-in hosts are M3U and HDHomeRun; plugins add more.
- **Channels** (`IChannel`, `IMediaSourceProvider`): browsable folders whose items resolve to
  `MediaSourceInfo` (a URL plus what is known of its codecs). The server, not the source, then
  decides direct play or transcode from the client's device profile. The source never sees the
  client.
- Secrets sit in the plugin's configuration.
  [Jellyfin.Xtream](https://github.com/Kevinjil/Jellyfin.Xtream), a popular IPTV plugin, warns
  under "Loss of confidentiality": "Jellyfin publishes the remote paths in the API … As the
  Xtream format for remote paths includes the username and password, anyone that can access the
  library will have access to your credentials."
- Emby has the same tuner model, but Live TV needs its paid Premiere tier
  ([Emby, M3U tuners](https://emby.media/support/articles/M3U-Tuners.html)).

**Reception.**

- Live TV through M3U is the most-complained-about path: streams stall after seconds or minutes,
  and the advice conflicts ([forum](https://forum.jellyfin.org/t-jellyfin-buffers-livetv),
  [forum](https://forum.jellyfin.org/t-issues-with-live-tv-buffering)). Users put proxies in
  front (Threadfin, Dispatcharr, Tvheadend).
- Plugins break across minor releases. A plugin is hidden or marked `NotSupported` when its
  `targetAbi` does not match, and admins downgrade the server to keep a plugin
  ([forum](https://forum.jellyfin.org/t-question-about-targetabi),
  [issue](https://github.com/jellyfin/jellyfin/issues/11331)).
- Jellyfin moved DLNA out of the core into a plugin in 10.9, to reduce "the potential of security
  holes" ([release notes](https://jellyfin.org/posts/jellyfin-release-10.9.0/)).

### 2.3 Plex

**Contract.**

- **The Plugin Framework** ran Python 2.7 bundles in a sandbox inside the server. Plugins
  returned menus of objects; "URL services" resolved a web page to playable media
  ([community reference](https://plex-plugin-docs.readthedocs.io/en/latest/architecture.html)).
- **Live TV and DVR** accept only network tuners that speak HDHomeRun's HTTP API. M3U is a
  long-standing request ([forum](https://forums.plex.tv/t/support-for-m3u-playlistss-in-live-tv/232215)).

**Reception.**

- Plex retired plugins on 2018-09-25, citing focus and an "ancient protocol that plagues our app
  teams". It told developers of utility plugins to build "stand-alone apps" that talk to Plex,
  naming Tautulli ([announcement](https://forums.plex.tv/t/discontinuation-of-plugins-watch-later-recommended-and-cloud-sync/312312);
  [TechCrunch](https://techcrunch.com/2018/09/26/plex-kills-off-support-for-cloud-sync-plugins-and-bookmarking-features/)).
- Users were angry: some had bought lifetime passes for channels and left
  ([thread](https://forums.plex.tv/t/for-all-that-is-holy-please-reconsider-plugin-support/312431)).
  Others said most plugins had already stopped working.
- The tuner contract became the unofficial plug-in point: xTeVe, Threadfin and Dispatcharr
  pretend to be HDHomeRun tuners to feed IPTV into Plex, Jellyfin and Emby
  ([Threadfin](https://github.com/Threadfin/Threadfin), [Dispatcharr](https://dispatcharr.github.io/Dispatcharr-Docs)).

### 2.4 Stremio

**Contract.** The clearest out-of-process design
([protocol](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/protocol.md)).

- An add-on is any HTTP service with `/manifest.json` and GET routes
  `/{catalog,meta,stream,subtitles}/{type}/{id}.json`; every route must allow CORS from any origin.
- `/stream` returns a list of stream objects: a `url`, a YouTube id, a torrent `infoHash`, a
  usenet `nzbUrl`, archive URLs, or an `externalUrl` to open in a browser. `behaviorHints` say
  whether the URL is web-ready and which headers a proxy must add
  ([stream object](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/stream.md)).
- The client fetches and plays; the add-on never controls playback. Newer `player` events tell
  an add-on of start, pause, seek and stop, for tracking only.
- **The host sends no client capabilities.**
- **User secrets ride in the add-on URL path**
  ([advanced docs](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/advanced.md)),
  so a debrid key is in every request and every shared install link.

**Reception.**

- Praised for setup and UX: "much easier to setup than Plex" ([Tildes](https://tildes.net/~tech/1myp/stremio_is_an_impressive_program)).
- In practice it is a piracy front end: Torrentio plus a debrid service. Debrid providers began
  filtering under legal pressure in 2024 ([TorrentFreak](https://torrentfreak.com/real-debrids-renewed-piracy-crackdown-follows-corporate-restructuring/)).
  Users say they place "a lot of trust into a chain of opaque solutions".
- Stremio distances itself: it says it does not endorse community add-ons. Universities
  describe it as a piracy vector ([Victoria University](https://vu.edu.au/about-vu/news-events/news/apps-such-as-stremio-let-you-stream-for-free-how-do-they-work-and-are-they-legal)).
- **2025–2026: the protocol is spreading to self-hosted servers.**
  [Gelato](https://github.com/lostb1t/Gelato) imports Stremio add-on catalogues into Jellyfin
  and resolves streams on demand, and a hosting company sells the bridge
  ([ElfHosted guide](https://docs.elfhosted.com/guides/media/jellyfin-gelato/)). Its audience is
  the same debrid one.

### 2.5 The music side

- **Mopidy**: Python backends in-process, one per URI scheme. `LibraryProvider` browses;
  `PlaybackProvider.translate_uri` turns a custom URI into one GStreamer can play, and Mopidy
  owns playback ([docs](https://mopidy.readthedocs.io/en/latest/api/backend/)).
  - Reception: well liked by tinkerers.
  - Its hardest lesson: Spotify sunset libspotify in 2022, and Mopidy-Spotify could not play for
    months, and its librespot-based replacement has broken since
    ([issue](https://github.com/mopidy/mopidy-spotify/issues/110),
    [forum](https://discourse.mopidy.com/t/mopidy-stopped-playing-spotify/6151)).
- **Music Assistant**: Python providers in-process: music sources, players, and since 2.4
  "plugins" that are external audio sources (Spotify Connect, then an AirPlay receiver in 2.7).
  The server's stream controller pipes everything through FFmpeg to players
  ([dev docs](https://github.com/music-assistant/music-assistant.github.io/blob/main/docs/developer-docs/dev-docs.md),
  [2.7](https://www.home-assistant.io/blog/2025/12/17/music-assistant-2-7)).
  - Reception: strongly positive, carried by Home Assistant.
  - Third-party providers are copied into the container by hand and break with nightly builds
    ([example](https://community.home-assistant.io/t/youtube-music-free-a-custom-music-assistant-provider-with-optional-library-sync/1001122)).
- **Lyrion (Logitech Media Server)**: in-process Perl plugins for services and radio. A
  community repository survived Logitech's exit
  ([repository](https://github.com/LMS-Community/lms-plugin-repository),
  [Wikipedia](https://en.wikipedia.org/wiki/Lyrion_Music_Server)).
- **Navidrome**: since 2025, sandboxed WebAssembly plugins (Extism) with declared permissions.
  They are limited to metadata, scrobbling, lyrics and similar, and **cannot be audio sources**
  ([plugins](https://github.com/navidrome/navidrome/blob/master/plugins/README.md)).
  - Internet radio is a station list the admin types in, served to clients by OpenSubsonic's
    `getInternetRadioStations` as the raw stream URL.
  - Client support is uneven ([Symfonium](https://support.symfonium.app/t/internet-radio-synchronization-from-navidrome-subsonic/6846)).
- **radio-browser.info**: a public-domain station directory with a free, keyless API that gives
  a resolved stream URL, codec and bitrate. It is the de facto source for radio in open-source
  players ([API](https://api.radio-browser.info/)).
- **MPD and Icecast** are the plumbing under many of these: MPD a playback daemon controlled over
  a text protocol, Icecast a plain HTTP stream server.

### 2.6 Network tuners and TV protocols

- **HDHomeRun HTTP API**: `lineup.json` lists channels with a `URL`. GETting the URL allocates a
  tuner and streams MPEG-TS "until the TCP connection is closed"
  ([API](https://info.hdhomerun.com/info/http_api)).
  - Parameters: `duration` and a `transcode` profile (`mobile`, `internet540` …).
  - Errors are explicit: 503 with `X-HDHomeRun-Error: 805 All Tuners In Use`.
  - No pause or seek: live only. Its simplicity is why everyone emulates it.
- **Tvheadend HTSP**: a binary TCP protocol for channels, EPG, DVR and *subscriptions*
  ([docs](https://docs.tvheadend.org/documentation/development/htsp/general.md)).
  - A subscription names a profile (transcode) and a weight (priority among clients), and
    carries timeshift: `subscriptionSeek`, `subscriptionSpeed`, `subscriptionSkip`,
    `subscriptionLive`.
  - It streams demuxed packets and schedules I-frames before B-frames on poor links.
  - `getTicket` mints a short-lived HTTP URL instead.
  - This is the fullest "host controls a remote source's playback" protocol found.
- **SAT>IP** (CENELEC EN 50585): RTSP with the DVB tuning parameters in the URL query, returning
  MPEG-TS over RTP ([Wikipedia](https://en.wikipedia.org/wiki/Sat-IP)).

### 2.7 Control protocols

- **UPnP AV**: `ContentDirectory` browses items whose `res` carries a URL and a DLNA
  `protocolInfo`; `AVTransport` tells a renderer to `SetAVTransportURI`, `Play`, `Pause`, `Seek`
  ([AVTransport](https://upnp.org/specs/av/UPnP-av-AVTransport-v3-Service.pdf),
  [ContentDirectory](https://upnp.org/specs/av/UPnP-av-ContentDirectory-v4-Service.pdf)).
  - It is infamous for per-device quirks.
  - Jellyfin moved it out of the core for security (§2.2).
- **Chromecast**: the sender sends `LOAD` (a `contentId`, usually a URL; `streamType` `BUFFERED`
  or `LIVE`; optional `customData`), then `PLAY`, `PAUSE`, `SEEK`, `STOP`
  ([media messages](https://developers.google.com/cast/docs/media/messages)). The receiver
  fetches the media itself. It is the cleanest split of control from bytes.
- **MPRIS** (D-Bus): a desktop player exposes `Play`, `Pause`, `Seek`, metadata and position to
  any controller ([spec](https://specifications.freedesktop.org/mpris-spec/latest/)). Control
  only, never media.
- **Home Assistant media sources**: an integration implements `async_browse_media` and
  `async_resolve_media`, returning `PlayMedia(url, mime_type)`. The host passes
  `target_media_player` "if you need to adapt the URL to it"
  ([docs](https://contributors.home-assistant.io/core/integrations/media-source/)). It is the one
  contract found where **the target device is passed to the source**.

### 2.8 Stream lists and broadcasters' streams

- [iptv-org/iptv](https://github.com/iptv-org/iptv) (about 148k stars) lists "publicly available"
  channel URLs and takes removals by issue.
- Rights holders target it anyway: Warner Bros. had its channels removed by a GitHub takedown in
  2024, and LaLiga asked Google to deindex it
  ([TorrentFreak, 2024](https://torrentfreak.com/iptv-playlist-portal-survives-dmca-takedown-from-warner-bros-240624/),
  [2023](https://torrentfreak.com/google-asked-to-deindex-iptv-org-the-worlds-largest-free-iptv-repo-231123/)).
- Broadcasters' own web streams are typically geo-limited, tokenised and bound by terms that
  forbid redistribution. A proxy that relays them to other users is redistribution. This is an
  observation, not legal advice.

## 3. Cross-cutting patterns

**What worked**

1. **"A source returns a URL plus a little metadata"** is the common core: Kodi's stream
   properties, Jellyfin's `MediaSourceInfo`, Stremio's stream object, Mopidy's `translate_uri`,
   Home Assistant's `PlayMedia` and Cast's `LOAD`. Where the bytes come from stays out of the
   contract.
2. **A small, dull, network-visible contract outlives its host.** HDHomeRun's three URLs became
   the industry's tuner plug: Plex, Jellyfin, Emby and Channels all speak it, and every IPTV proxy
   impersonates it. Stremio's GET-JSON routes let anyone write an add-on in an afternoon.
3. **Rich control lives in purpose-built protocols, not plug-in APIs.** Timeshift, priority and
   transcode profiles exist in HTSP and in ffmpegdirect, not in Jellyfin's or Stremio's
   contracts.
4. **Separate processes or services** survive host upgrades that break in-process plug-ins. Plex
   told its developers exactly this: build stand-alone apps.

**What failed, and why**

1. **In-process plug-ins break on every upgrade**: Kodi per release and at Python 3, Jellyfin's
   `targetAbi`, Plex's Python 2 framework, Music Assistant's nightlies. The host ends up owning
   the plug-ins' upkeep or killing them, as Plex did.
2. **Upstream services break sources** (libspotify, Logitech's cloud, changed web pages). A
   scraping source is always nearly broken, and users blame the host.
3. **Secrets leak through URLs.** Xtream credentials appear in Jellyfin's API, and Stremio keys
   ride in add-on URLs. A contract that returns a bare URL for the client to fetch exposes
   whatever the URL carries.
4. **Open catalogues of sources become piracy front ends**: Kodi, Stremio, now Gelato. Then come
   lawsuits against neutral hosts, malware in third-party repositories, and a support burden
   from users who think the host is broken. Plex's and Jellyfin's tuner-only models drew far
   less of this.
5. **Live streams through a transcoding server are fragile.** Jellyfin's M3U stalls are the
   standing example.
6. **Almost no contract tells the source about the client.** Only Home Assistant (target
   player), HDHomeRun (a transcode profile) and HTSP (a subscription profile) do. Everyone else
   makes the server adapt afterwards, which forces transcoding of live streams.

## 4. Implications for Orpheum: options, not decisions

Orpheum already has the separate-process half: the node is a separate process whose output the
core authenticates and proxies
([D193](../../decisions/working-notes.md#d193--the-audits-proposals-are-accepted-the-node-does-all-media-work-prepare-is-the-one-path-besides-direct-play-the-machinery-is-cut-and-cut-as-design-freezes)
§1). [D19](../../decisions/working-notes.md#d19--the-transcoder-is-a-plugin-we-happen-to-maintain-plugin-tiers-become-three)
once planned "capability services", separate processes that register with the core, and D193
retired that tier.
[D15](../../decisions/working-notes.md#d15--two-plugin-tiers-in-process-wasm-and-out-of-process-adapters)
drew the wider plug-in tiers. The options below are for the owner (Rule 1).

- **A. Adopt an existing contract and write no protocol.**
  - Read HDHomeRun's lineup and M3U/XMLTV for live sources, and radio-browser for radio.
  - Every tuner, Tvheadend, Dispatcharr and Threadfin then works on day one.
  - Live only, no client parameters.
- **B. A small Orpheum source protocol over HTTP, Stremio-shaped.**
  - The core or node asks `catalog`, `meta` and `stream`.
  - Unlike Stremio, the request carries the client's capabilities (the device profile the
    ladder already uses), so a source can answer with a stream the client can play.
  - The answer is a URL or HLS manifest plus codecs and `live` or `vod`.
- **C. B plus a control channel, HTSP-shaped.**
  - Subscriptions with seek, pause (timeshift), speed and a priority, for sources that have
    them.
  - Costly to define well; nothing in §2 except HTSP got it right.
- **D. The source as a node.** A process that speaks the node protocol is already a source the
  core proxies.
  - Revives D19's tier on the D193 path.
  - The node protocol becomes public, with its versioning burden.

**Points any option has to settle**

- **Proxy, never redirect, by default.**
  - The core relaying bytes (D193 §1) keeps source credentials and tokens away from clients
    (the Xtream lesson).
  - It avoids mixed-content failures: an HTTPS web client cannot play `http://` radio directly.
  - It gives one place to check what a source sends: a source is untrusted input to the client.
- **Only the operator adds a source**, by configuration rather than the API (the earlier note's
  §3, Jellyfin's lesson). There is no in-app catalogue of third-party sources: that is the
  feature that made Kodi and Stremio piracy front ends.
- **Out of process, versioned on the wire.** Every in-process plug-in system in §2 broke on
  upgrades.
- **Live and on-demand are different products.** Live needs a live playlist and no seek;
  timeshift needs a buffer someone owns. The first real source decides which comes first, as the
  earlier note concluded.
