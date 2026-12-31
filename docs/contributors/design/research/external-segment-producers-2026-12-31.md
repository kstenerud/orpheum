> **ABOUTME:** Whether another process could write video segments that Orpheum passes to the
> client, a plug-in by the file system: what exists, what people think of it, and how it would fit.
> Research only; nothing is decided or built.

# External segment producers

- **Date:** 2026-12-31.
- **Requested by** the owner, 2026-12-31: "what if we set up some kind of protocol whereby another
  process writes out video segments (much like we do today) that we can then pass along to the
  client? … Have a look to see if there is anything like that out there now, and any ideas of
  sentiments towards such a thing".

## 1. Orpheum has had this shape before

- [D19](../../decisions/working-notes.md#d19--the-transcoder-is-a-plugin-we-happen-to-maintain-plugin-tiers-become-three)
  made the transcoder a "capability service": a separate process the core calls, built on the
  public plugin API, with Immich's ML service and Kyoo's `gocoder` as prior art.
- [D193](../../decisions/working-notes.md#d193--the-audits-proposals-are-accepted-the-node-does-all-media-work-prepare-is-the-one-path-besides-direct-play-the-machinery-is-cut-and-cut-as-design-freezes)
  §1 retired that tier: the node runs every FFmpeg, writes into its own cache, and the core
  proxies what it wrote.
- So the idea is already half-built. FFmpeg is, in effect, a process that writes segments to a
  directory the node then serves. A producer contract would name what FFmpeg already does and let
  something else do it too.

## 2. What exists

No media server found offers a documented contract for "a process writes segments, the server
serves them". What exists is of three kinds.

**Swapping the FFmpeg binary.** People wanted this enough to hack it in:

- [rffmpeg](https://git.sudo.is/mirrors/rffmpeg/src/branch/master/SETUP.md) (Jellyfin, Emby)
  replaces `ffmpeg` with a wrapper that runs it over SSH on another machine and shares the
  transcode directory by NFS. Known pitfalls:
  - The directory must be on a local disk on the server.
  - Jellyfin 10.10 needs `TMPDIR` exported too.
  - A remote `ffmpeg` is left running when the wrapper is stopped the wrong way.
- [ffmpeg-over-ip](https://github.com/steelbrain/ffmpeg-over-ip) does the same, but tunnels the
  file I/O over TCP, so no shared file system is needed.
- For Plex: [kube-plex](https://github.com/ressu/kube-plex) replaces the Plex Transcoder binary
  with a launcher that starts a Kubernetes job per transcode.
  [Plex Remote Transcoder](https://github.com/Ethergy/Plex-Remote-Transcoder) and UnicornTranscoder
  are similar. Forum posts report kube-plex broken by recent Plex builds.

**An external stream as a source.** These hand over a URL; nothing is written to disk.

- Jellyfin's Live TV M3U tuner, fed by tools such as
  [jellyfin-streamer](https://github.com/Pand3ru/jellyfin-streamer) (Streamlink to an M3U).
- [Tunarr and ErsatzTV](https://www.ssdnodes.com/learn/tunarr-vs-ersatztv-channels-from-your-library),
  which make channels from a library and appear as an HDHomeRun tuner or an M3U list.
- [Channels DVR custom channels](https://getchannels.com/docs/channels-dvr-server/how-to/custom-channels).
  Its users report that HLS survives lossy remote links better than one MPEG-TS connection.

**Add-on protocols for stream sources.**
[Stremio's add-ons](https://unpkg.com/stremio-addon-sdk@1.6.10/docs/protocol.md) are separate
HTTP services that answer `/stream/{type}/{id}.json` with URLs or torrents. Kodi's add-ons are
the in-process equivalent; its InputStream API was not searched.

## 3. Sentiment

- **Demand is real.** For a decade users have patched binaries to get remote or GPU transcoding.
  That is the sign of a contract the servers never offered. The hacks break on upgrades.
- **Maintainers are wary of security.** Jellyfin removed setting the FFmpeg path through its
  API in 10.8.13 ([Jellyfin Security and You](https://jellyfin.org/posts/jellyfin-security-and-you)).
  An administrator could point it at any binary, which the server then ran at once
  (CVE-2023-48702). The path can still be set in a file or on the command line, which only the
  machine's operator can do. Argument injection into FFmpeg recurred (CVE-2025-31499, a bypass of
  the 10.8.13 fix).
- **Stream-source add-ons carry a reputation.** Kodi's and Stremio's ecosystems became known for
  piracy add-ons, and Kodi's team spent years distancing itself from them. This is from general
  knowledge, not this search. For Orpheum, an "anything can feed a stream" API invites the same
  association; a "the operator's own tools feed their own library" contract does not.

## 4. How it could fit, if wanted

These are ideas, not proposals.

1. **At the node, not the core** (D193 §1). The producer writes into a directory the node gives
   it. The node treats the output exactly as it treats FFmpeg's.
2. **The contract is the node's job, with FFmpeg as its first producer.** This is D19's honesty
   argument: if Orpheum's own encoder fits the contract, the contract is adequate.
3. **The directory is the whole interface:**
   - the job's request in (source, start time, the profile the client can play);
   - an init segment, numbered media segments made complete by an atomic rename, and a
     done or failed marker out.
   - No ports, it survives a crash, and file permissions sandbox it.
   - The costs: no backpressure, and change notification is unreliable on network file
     systems, so the node polls or the producer signals.
4. **The node checks before it serves:** it parses each segment's boxes and checks the codecs
   against the profile asked for. A producer is untrusted input to the client.
5. **Only the operator registers a producer**, in the node's configuration file and never through
   the API (§3, Jellyfin's lesson). It runs as its own user, with no network unless granted, and
   the node owns its lifecycle: start, stop on leave, kill the process group (rffmpeg's orphans).
6. **The hard parts:**
   - seeking, since a producer must start at a given time;
   - a producer slower than real time;
   - who evicts the cache.
   - These are the same problems the ladder already solves for FFmpeg (D247 §10, D260).

## 5. The question that decides the design

What would the first producer be? The answer splits the design:

- A live source (a tuner, a camera, a screen or game capture, a generated channel) needs a
  live playlist and no seeking.
- An on-demand transform (an AI upscaler, a disc-menu reader, a format FFmpeg cannot read, a
  transcoder on another machine) needs seeking and the ladder's cache.
- A remote transcoder is already covered without a plug-in, by a remote node (D193 §1: "a
  remote node later is the same proxy over TCP").
