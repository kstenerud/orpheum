// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"github.com/kstenerud/orpheum/internal/platform/chars"
)

// PlaybackTracks are a castee's playback's tracks, as the core sends them once, on the cast's
// session (MessageTracks, D905 §1): its audio tracks with a rendition in its ladder to switch to, and
// its subtitles with a key, each as its facts, which the remote labels in its viewer's language
// (D905 §2). A castee's report says which it plays (PlaybackSound.AudioStreamID,
// PlaybackPicture.SubtitleKey), never the lists: they were the playback decision's to begin with, and
// were echoed back every 5 s labelled in the castee's language.
type PlaybackTracks struct {
	// PlaybackID is the playback they are of, as the castee's report names it.
	PlaybackID  int64           `json:"playbackId"`
	AudioTracks []SoundTrack    `json:"audioTracks"`
	Subtitles   []SubtitleTrack `json:"subtitles"`
}

// SubtitleTrack is one of a playback's subtitles as its facts: its stream, or the subtitle fetched
// for the film (a fetched one, D224), one of the two set, which its key is made of
// (web/packages/sdk's subtitleTrackKey); its language (BCP 47, empty where nothing names one); its
// title, the container's or a fetched one's release; and whether it is forced and for the deaf and
// hard of hearing.
type SubtitleTrack struct {
	StreamID          int64  `json:"streamId,omitempty"`
	FetchedSubtitleID int64  `json:"fetchedSubtitleId,omitempty"`
	Language          string `json:"language,omitempty"`
	Title             string `json:"title,omitempty"`
	IsForced          bool   `json:"isForced,omitempty"`
	IsHearingImpaired bool   `json:"isHearingImpaired,omitempty"`
}

// The bounds of a playback's subtitles the core sends, far past any film's, as a sound's
// (soundTracksMost): its tracks, and a language's and a title's length, in characters. A list past
// them is cut, never dropped, so the remote still gets its choices.
const (
	subtitleTracksMost   = 64
	subtitleLanguageMost = 35
	subtitleTitleMost    = 40
)

// FoundTracks are a playback's tracks as the playbacks keep them (ListsTracks): the file it plays, and
// its lists, not cut yet.
type FoundTracks struct {
	FileID      int64
	AudioTracks []SoundTrack
	Subtitles   []SubtitleTrack
}

// ListsTracks finds the tracks of the playback playbackID while it plays, false for none: the
// playback service's, kept from its start (playback.ListedOf), the one place they are made.
type ListsTracks func(playbackID int64) (FoundTracks, bool)

// ListsTracksBy has a castee's playback's tracks found by listsTracks, to send its remote (D905 §1).
func (hub *Hub) ListsTracksBy(listsTracks ListsTracks) {
	hub.listsTracks = listsTracks
}

// findTracks finds, for a device's playback that names its playback, that playback's tracks, before
// the hub is held, since the playbacks keep them under their own lock.
func (hub *Hub) findTracks(message *Inbound) {
	if message.Type != MessagePlayback {
		return
	}
	if message.Playback == nil || message.Playback.PlaybackID <= 0 {
		return
	}
	if found, isFound := hub.listsTracks(message.Playback.PlaybackID); isFound {
		message.listed = &found
	}
}

// takeTracks sends everyone in the session, once, the tracks of the playback a castee last said it
// plays (D905 §1), as it says it or as the session puts on the film that playback is of: a castee
// says its playback only as it changes (D905 §4), and may say it before its film is the session's.
// Of a playback it has sent them for, or not a castee's, it sends none.
func (current *session) takeTracks(who *member, from *device) {
	listed, playback := from.listed, from.playback
	if listed == nil || playback == nil || !who.isCastee(from) || listed.FileID != current.group.fileID {
		return
	}
	if from.tracks != nil && from.tracks.PlaybackID == playback.PlaybackID {
		return
	}
	tracks := listed.cut(playback.PlaybackID)
	from.tracks = &tracks
	current.broadcast(Outbound{Type: MessageTracks, Tracks: &tracks})
}

// takeCasteesTracks has each castee's tracks sent (takeTracks) as the session's film changes.
func (current *session) takeCasteesTracks() {
	for _, each := range current.members {
		for _, attached := range each.devices {
			current.takeTracks(each, attached)
		}
	}
}

// sendTracksTo sends joining the tracks of each castee's playback the session plays now, as it joins
// (D905 §1): the others were sent them as the castee first said it.
func (current *session) sendTracksTo(joining *device) {
	for _, each := range current.members {
		for _, attached := range each.devices {
			tracks := attached.tracks
			if attached == joining || tracks == nil || !each.isCastee(attached) || attached.playback == nil ||
				attached.playback.PlaybackID != tracks.PlaybackID {
				continue
			}
			joining.send(Outbound{Type: MessageTracks, Tracks: tracks})
		}
	}
}

// cut is the tracks found, of the playback playbackID, within the bounds: the first of each list,
// each text its first characters.
func (found FoundTracks) cut(playbackID int64) PlaybackTracks {
	tracks := PlaybackTracks{
		PlaybackID:  playbackID,
		AudioTracks: make([]SoundTrack, 0, min(len(found.AudioTracks), soundTracksMost)),
		Subtitles:   make([]SubtitleTrack, 0, min(len(found.Subtitles), subtitleTracksMost)),
	}
	for _, track := range found.AudioTracks[:min(len(found.AudioTracks), soundTracksMost)] {
		track.Language = chars.First(track.Language, soundLanguageMost)
		track.ContainerTitle = chars.First(track.ContainerTitle, soundTrackTitleMost)
		tracks.AudioTracks = append(tracks.AudioTracks, track)
	}
	for _, track := range found.Subtitles[:min(len(found.Subtitles), subtitleTracksMost)] {
		track.Language = chars.First(track.Language, subtitleLanguageMost)
		track.Title = chars.First(track.Title, subtitleTitleMost)
		tracks.Subtitles = append(tracks.Subtitles, track)
	}
	return tracks
}
