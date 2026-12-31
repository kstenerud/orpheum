// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"crypto/rand"
	"reflect"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/core/subtitles"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// A playback issued keeps, for a cast's remote, the file's audio tracks its ladder has a standard
// mix of, and its subtitles that have a key, each by its facts: what the core sends the remote
// once (D905 §1).
func TestListedOf_AnIssuedPlaybackKeepsTheTracksARemoteLists(t *testing.T) {
	t.Parallel()
	fake := &cutAfterChunks{offered: chunks.Offered{
		Pictures: []chunks.Stream{{Kind: "picture"}}, SoundKbps: 96, Sounds: ladderSounds(),
	}}
	service := &Service{
		offers: fake, clock: clocktest.NewFake(time.Date(2026, 12, 31, 20, 0, 0, 0, time.UTC)),
		random: rand.Reader, tokens: newTokens(),
	}
	converted := AudioTrack{StreamID: 11, AudioTrackIndex: 0, Language: "en"}
	notConverted := AudioTrack{StreamID: 12, AudioTrackIndex: 1, Language: "de"}
	own := subtitles.Track{TrackRef: preferences.TrackRef{StreamID: 21}, Language: "en", IsForced: true}
	fetched := subtitles.Track{TrackRef: preferences.TrackRef{FetchedSubtitleID: 4}, ReleaseName: "A release"}
	unkeyed := subtitles.Track{Language: "fr"}
	started, err := service.issued(t.Context(), tokenPlayback{fileID: 9}, scopeFilm(), Started{
		OnLadder: &chunks.Offer{}, AudioTracks: []AudioTrack{converted, notConverted},
		Subtitles: []subtitles.Track{own, fetched, unkeyed},
	}, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	got, isKnown := service.ListedOf(started.PlaybackID)
	want := Listed{FileID: 9, AudioTracks: []AudioTrack{converted}, Subtitles: []subtitles.Track{own, fetched}}
	if !isKnown || !reflect.DeepEqual(got, want) {
		t.Errorf("playback %d lists %+v, %v; want %+v", started.PlaybackID, got, isKnown, want)
	}
	if _, isKnown := service.ListedOf(started.PlaybackID + 1); isKnown {
		t.Errorf("a playback never issued lists tracks; want none")
	}
}

// A playback played direct lists every one of the file's audio tracks, its sounds all the original's:
// a browser receiver switches to one by asking for the film again onto its ladder, as it offered
// before the core listed them (D905 §1).
func TestListedOf_ADirectPlaybackListsEveryAudioTrack(t *testing.T) {
	t.Parallel()
	first := AudioTrack{StreamID: 11, AudioTrackIndex: 0, Language: "en"}
	second := AudioTrack{StreamID: 12, AudioTrackIndex: 1, Language: "de"}
	got := listedOf(9, Started{
		AudioTracks: []AudioTrack{first, second},
		Tracks: Tracks{Sounds: []SoundTrack{
			{AudioTrackIndex: 0, IsOriginal: true}, {AudioTrackIndex: 1, IsOriginal: true},
		}},
	})
	want := Listed{FileID: 9, AudioTracks: []AudioTrack{first, second}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("a direct playback lists %+v; want %+v", got, want)
	}
}
