# Plan: the playback target's tracks

Where it stands: [status.md](../../status.md), row `playback-tracks`.

Decided as D903 (the owner, 2026-12-31: "Agreed on the proposal questions"; each of §6's
recommendations taken). Written in answer to C of
[playback-session-2026-12-31.md](playback-session-2026-12-31.md) §5.

Depends on: D555 §5, §8, §10 (one target, here or a castee; nothing anticipated; a choice the
castee does not say is not drawn), D647 (a component is a view), D895 (the engine behind a port),
and the owner's answers A and B of 2026-12-31 (`PlaybackTarget` grows; what an engine cannot say is
optional).

## 1. The finding that shapes the design

The session plan's §5 C says the track lists are engine-specific: hls.js's audio tracks, the
element's `textTracks`, menus reaching through `HereChoices.videoRef`. The code says otherwise:

- **The lists are the server's, on both paths.** Here, the audio tracks and subtitle tracks are the
  playback decision's (`audioTracks`, `subtitles`, `startingAudioStreamId`, `preferences`); a
  castee's are what its receiver says (`PlaybackReport.sound` and `.picture`), which it read from
  the same decision. No menu lists hls.js's or the element's tracks.
- **💬 already reads no element.** `AudioAndSubtitlesMenu` reads `PlayerTracksContext`.
  `HereChoices.videoRef` reaches the menus for Data saver's rungs, Report a problem and an admin's
  file sound offset: not for tracks.
- **What is engine-specific is carrying a choice out**: hls.js's `audioTrack` or `nextAudioTrack`,
  Safari's element `audioTracks`, asking for the film again, and drawing subtitles over the element.
  All of it already sits below `PlayerTracksProvider`, in `@orpheum/player`.
- **What is duplicated is the menu.** 💬 has two bodies, here and castee, each mapping its own
  shape to the same `ActionChoice` rows (rule 11).

So the tracks part is small: one shape both targets give, built from the two shapes that exist,
and one 💬 over it. The engine code does not move.

## 2. Inventory

### Here (the Play page, a Watch Together member, a guest)

| What | Where |
| --- | --- |
| The menus' handle on the element | `playback-target.ts:87` (`HereChoices.videoRef`), set at `video-target.ts:56`; `target-menus.tsx:50` passes it to `PlayerMenus` |
| The tracks as the page holds them | `player-tracks-context.ts:15` (`PlayerTracks`: `subtitles`, `audio`, and the sound's `level`, `boost`, `soundRangeMode`) |
| Who provides them | `player-tracks.tsx:63` (`PlayerTracksProvider`), `:136` (`OwnFileTracks`), `:181` (`LadderTracks`), mounted at `play.tsx:406`, `:421`; a guest's, `together-guest-tracks.tsx:37` via `play-group-film.tsx:294` |
| Audio list, choice, keeping | `audio-tracks.ts:86` (`useAudioChoice`: list from `decision.audioTracks`, chosen at once, kept by `keepAudioChoice` unless a guest, then `onChosen`); `audio-track.ts:24` (`AudioChoice`) |
| Audio carried out, ladder | `player-tracks.tsx:181` → `@orpheum/player` `ladder-sound.ts:89` (`playTrackChosen`) → `hls.ts:196` (`keepAudioRendition`), `:267` (`switchChosen`: `audioTrack` for a track, cut at once, D400; `nextAudioTrack` for the boost), wired at `chunked.ts:646` |
| Audio carried out, own file | `ladder-sound.ts:97` (`useOwnTrackChoice`) → `own-tracks.ts:42` (`switchOwnTrack`, Safari's `audioTracks`), else ask for the film again onto its ladder |
| Subtitle list, choice, keeping | `subtitle-choice.ts:72` (`useSubtitleChoice`), `:127` (`useTrackAndStyle`: starts at `startingSubtitleKey`, sdk `subtitle-track.ts:38`; kept by `useFileSubtitleKeeping`, `file-subtitle-keeping.ts:65`) |
| Subtitle drawing | `subtitle-choice.ts:233` (`useSubtitleLayer`) → `@orpheum/player` `drawSubtitles` (`subtitles.ts:76`): our page caption for plain text where the browser has text tracks, JASSUB for styled (D611, D612, D616, D658); a hidden `textTracks` copy shown only in the browser's own fullscreen (`fullscreen-captions.ts:102`, D254). hls.js renders no subtitles. |
| 💬 rows | `audio-and-subtitles-menu.tsx:24`; `audio-tracks.ts:114` (`useAudioChoices`), `:51` (`audioTrackLabel`); `subtitles-hooks.ts:15`, `:46` (style) |
| Shown to a cast's remote | `audio-tracks.ts:24` → `sound-panel.ts:118` (`useSoundPart`, kind `audioTrack`); `subtitle-choice.ts:165` → `picture-panel.ts:123` (`useSubtitlesShownToARemote`); a track fetched by the remote, `picture-panel.ts:170` |

### Castee (a cast's remote)

| What | Where |
| --- | --- |
| The target's choices | `castee-target.ts:44`, `playback-target.ts:93` (`CasteeChoices`: `playback`, `connection`, `report`) |
| What the castee says | sdk `together.ts:184` (`PlaybackReport`), `playback-sound.ts:68` (`audioStreamId`, `audioTracks` of `SoundTrack`, `:40`), `playback-picture.ts:52` (`subtitleKey`, `subtitleOffsetMs`, `subtitles` of `SubtitleOption` `{key, label}`, `:40`) |
| How a choice is sent | `together-connection-abilities.ts:36`, `:48` (`choosePicture`, `chooseSound`); fire and forget, dropped while not connected |
| Who keeps it | `cast-remote-keep.ts:44` (`useKeptByTheSender`): the sender keeps a guest receiver's choice for the person at once, sent or not (`:112`, `:126`); a receiver signed in as the person keeps its own (D469) |
| 💬 rows | `cast-remote-choices.tsx:227` (`ReceiverSubtitles`), `:255` (`subtitleChoices`); `cast-remote-choices-hooks.ts:14` (`useReceiverAudioChoices`) |
| The menu's entry | `target-menus.tsx:39`, `cast-remote-choices.tsx:69` (`RemoteMenus`) |

### The cast receiver (apps/cast-receiver)

| What | Where |
| --- | --- |
| Audio | `sound-panel.ts:102` (`ReceiverSoundPanel`): lists only tracks with a ladder rendition (`:119`), starts at the decision's (`:50`), carries a choice out by `playTrackChosen` (`:244`); an unknown stream, or one it cannot switch in place, is ignored and the film plays on (`:245`, `:319`) |
| Subtitles | `picture-panel.ts:85` (`ReceiverPicturePanel`): labels in English (`subtitleTrackLabel`), refuses a key it does not offer (`:135`), draws the cues itself from a hidden text track (`:208`, D612) |

### Shared rules

- **Remembering (D24, D230):** a choice is a language and kind, not a track; the last one chosen in
  a series or among a film's copies is what its unwatched files start with; a started file plays
  again with what it last used (`internal/core/preferences/doc.go`). Subtitle offset is per file;
  subtitle style per film or series with a device default (D658). The server works the choice out
  per file and sends it in `preferences` and `startingAudioStreamId`
  (`internal/core/playback/choices.go`).
- **Forced subtitles:** the server knows (`SubtitleTrackBody.isForced`; kind `forced` in a choice,
  `choices.go:135`). The client only labels them: no forced track is shown unless chosen.
- **Watch Together:** each member's device plays its own decision with the person's own choices
  ([watch-together.md](watch-together.md), "chosen per person"); a leader's choice reloads no one.
  A guest's choices are page-local and kept nowhere (D471; `together-guest-tracks.tsx:37`); a
  guest is offered another audio track only where it switches in place (`:81`).
- **The server's word:** `StartPlaybackOutputBody` (`gen/api.ts`) carries `audioTracks`
  (`AudioTrackBody`: `streamId`, `audioTrackIndex`, `language`, `kind`, `containerTitle`),
  `subtitles` (`SubtitleTrackBody`: `streamId` or `fetchedSubtitleId`, `language`, `isForced`,
  `isHearingImpaired`, `isDefault`, `assUrl`, `vttUrl`), `startingAudioStreamId` and `preferences`
  (`audioChoice`, `subtitleChoice` with `isOff`, `subtitleOffsetMs`, `subtitleStyle`).

## 3. The proposed `tracks` part

The wire shapes a castee already speaks are the common shape. The here side already produces them
for a remote (`useSoundPart`, `useSubtitlesShownToARemote`), so no new track type is made.

```ts
/** The film's audio and subtitle choices as a target holds them (D555 §8). */
interface TargetTracks {
  /** undefined until the target says its tracks; then the menu draws none of them. */
  readonly audio: TargetAudio | undefined;
  readonly subtitles: TargetSubtitles | undefined;
  /** Why keeping or sending the last choice failed, in the viewer's words. */
  readonly problem: string | undefined;
}
interface TargetAudio {
  readonly tracks: readonly SoundTrack[];          // sdk playback-sound.ts
  /** The track playing: here, the one chosen; a castee's, the one it last said. */
  readonly currentStreamId: number | undefined;
  readonly choose: (streamId: number, askedBy: TrackAskedBy) => void;
}
interface TargetSubtitles {
  readonly tracks: readonly SubtitleOption[];      // sdk playback-picture.ts: { key, label }
  /** undefined: off. */
  readonly currentKey: string | undefined;
  readonly offsetMs: number;
  /** undefined key: off. */
  readonly choose: (key: string | undefined, askedBy: TrackAskedBy) => void;
  readonly setOffsetMs: (ms: number) => void;
  /** Here only: a castee says no style (as B makes hasPicture optional). */
  readonly style?: { readonly current: SubtitleStyle; readonly choose: (s: SubtitleStyle) => void };
}
type TrackAskedBy = "menu" | "remote" | "keyboard";
// PlaybackTarget gains:  readonly tracks: TargetTracks;
```

- **Change notification** is the React value, as the rest of `PlaybackTarget` is: a new `tracks`
  object when a list, the current choice or the problem changes. Tracks change at a person's pace,
  so they need no subscription like the session plan's standing; a native engine (D895) gives the
  same value from its hook.
- **Here** (`useVideoTarget`): `hereTracksOf(use(PlayerTracksContext), labelOf)`, a pure mapping of
  `PlayerTracks.audio` and `.subtitles`, subtitles labelled as today (`useTrackLabel`), a track
  with no key left out as a remote's list already leaves it. Everything below the provider stays:
  keeping, `playTrackChosen`, `keepAudioRendition`, `drawSubtitles`.
- **Castee** (`useCasteeTarget`): `casteeTracksOf(playback, keptConnection)`, from
  `PlaybackReport.sound` and `.picture`, choices sent through `useKeptByTheSender`'s connection,
  its problem the keeper's. `audio` or `subtitles` is undefined where the receiver says none, as a
  Google Cast or AirPlay castee says nothing (D555 §10).
- **The menus:** one 💬 body over `target.tracks`, replacing `AudioAndSubtitlesMenu` and
  `ReceiverSubtitles`; one row builder each for audio and subtitles, replacing `useAudioChoices` /
  `useReceiverAudioChoices` and `useSubtitleChoices` / `subtitleChoices`. Find subtitles stays a
  dialog the page opens (`onFind`); a fetched track reaches the menu as a changed list. `PlayerMenus`
  stops reading `PlayerTracksContext`. The context stays, for what draws under the film and the
  sound rows, which are the `sound` part's to design.
- **Out of scope:** boost, range, levelling, sound offset (the `sound` part), and the remaining
  `videoRef` users in the menus (Data saver, Report a problem, file sound offset). `HereChoices`
  keeps `videoRef` until those passes; the tracks no longer travel through it.

## 4. Edge cases

- **Not known yet.** Here, tracks exist from the decision, before the first frame. A castee's are
  undefined until it reports, and the menu draws no tracks row, as today. Neither shows a guess.
- **A list changing mid-play.** hls.js moving between audio groups as quality steps changes no
  person-facing list: `keepAudioRendition` keeps the place (D368 §3), and the list is the
  decision's. The list changes only with a new decision (asked again for a track, the range, the
  boost over the own file, the next episode) or a fetched subtitle; the new `tracks` value carries
  it. **A cast hand-off** swaps the whole target: the castee starts from the person's kept choices,
  and back here the page asks for the film again and starts from them too. A guest's choice, kept
  nowhere, is lost at a hand-off, as today.
- **A choice the castee refuses or ignores.** The menu marks what the castee says, never the
  choice sent (D555 §5), so a refused choice leaves the mark where it was. Today the receiver
  ignores an unknown stream or key and a track it cannot switch in place; the second cannot be
  sent, as it lists only switchable tracks. But the sender keeps a guest receiver's choice for the
  person before the receiver confirms it, so an ignored choice still changes the person's next film
  (question C).
- **Off.** `currentKey: undefined` and `choose(undefined)`, on both paths; the server keeps it as
  `isOff`. The castee's menu's `""` key for Off becomes internal to the row builder.
- **Forced subtitles.** Listed and labelled; never shown unless chosen, Off included. The design
  keeps that; whether to change it is question D.
- **The audio switch's flush.** This design moves no engine code and adds no switch: one
  `choose` per press or remote choice, as now. Two risks it names and closes:
  1. *An adapter that chooses to stay in step* (on a target swap, a re-render, a castee report)
     would add `hls.audioTrack` writes, each a flush (`switchChosen`, D400). Rule: an
     implementation's `choose` is called only by a person's press or a remote's choice; it never
     calls `choose` itself. Tested in batch 3.
  2. *Choosing the track already playing* keeps the preference and calls `playTrackChosen` again
     today (`audio-tracks.ts:94`); `keepAudioRendition` returns early, but only while no choice is
     on its way. `choose` of the current track does nothing, in one place.
  The `askedBy` joins the player's existing note ("sound N chosen (trackChosen) ..."), so a
  minutes-long sound loss in the D898 logs can be matched to a person's or a remote's switch, or
  ruled out.

## 5. Migration

Each batch is one commit or a few; each keeps `make check` green.

1. **The shape** (`Refactor-Only:`). `TargetTracks` in `playback-target.ts`; `hereTracksOf` and
   `casteeTracksOf` as pure functions; `PlaybackTarget.tracks` filled by both hooks; nothing reads
   it. Tests: the two mappings, over `PlayerTracks` and `PlaybackReport` fixtures (lists, current,
   off, a keyless track left out, undefined before a report).
2. **One 💬** (`Refactor-Only:`). The one body and row builders over `target.tracks`;
   `TargetMenus` passes the target, not `videoRef`, for 💬; the four duplicate builders go. Proof:
   the existing menu tests (`test-player-menus.tsx`, the cast remote's choices tests) pass
   unchanged. The one difference found, a keyless subtitle track no longer listed here, is a
   behaviour change: it goes in its own commit with a test, or out if the owner prefers.
3. **Choices safe to repeat** (behaviour). `choose` of the current track or key does nothing;
   no implementation calls `choose` on its own; `askedBy` is in the sound note. Revert-red tests: a
   second choice of the playing track writes no `audioTrack` on a fake hls and keeps no preference;
   a target swap and a castee report write none; the note names who asked.
4. **`PlayerMenus` off the context** (`Refactor-Only:`). 💬 and the remote read `target.tracks`
   alone. The lead adds a lint (the owner agreed, 2026-12-31) refusing `PlayerTracksContext` and
   `@orpheum/player`'s track switching in menu files.
5. **Keeping after confirmation** (the owner's yes to C), keeping after confirmation (behaviour): the sender keeps a
   castee's choice once its report shows it. Revert-red test: an ignored choice keeps nothing.

## 6. Questions for the owner (answered: each recommendation, D903)

- **A. The menu's mark for a castee.** Today it moves when the castee says so, so a slow receiver
  looks unanswered for a moment. Recommended: keep it (D555 §5, nothing anticipated); the
  alternative, marking the choice sent until the report, shows a choice that may not happen.
- **B. Subtitle labels on a remote.** A Chromecast receiver labels its tracks in English
  (`subtitleTrackLabel` with its English words), so the remote shows English names to a viewer of
  another language, while audio tracks are labelled on the remote. Recommended: the receiver says
  each subtitle track's language and kind, as it does its audio, and the remote labels both; a
  wire change to `PlaybackPicture`, a separate batch after 4.
- **C. Keeping a castee's choice.** The sender keeps it for the person before the castee confirms
  it, so a choice ignored still becomes the next film's. Recommended: keep it once the report shows
  it (batch 5).
- **D. Forced subtitles.** With Off chosen, a forced track (foreign-language lines) in the sound's
  language is not shown. Recommended: no change in this work; if wanted, its own plan, since it
  touches the server's choice (D24, D230), not the interface.
