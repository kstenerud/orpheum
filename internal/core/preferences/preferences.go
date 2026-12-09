// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// Kind is what sort of track one is, beside its language (D24): a subtitle's forced or for the
// deaf and hard of hearing, an audio track's commentary or description, or plain.
type Kind string

// The kinds.
const (
	KindPlain           Kind = "plain"
	KindForced          Kind = "forced"
	KindHearingImpaired Kind = "hearing_impaired"
	KindCommentary      Kind = "commentary"
	KindDescribed       Kind = "described"
)

// TrackRef names a track of a file: a stream of the file's, or a subtitle fetched for it (D224).
// Exactly one is set.
type TrackRef struct {
	StreamID int64 `json:"streamId,omitempty"`
	// FetchedSubtitleID is a subtitle fetched on request; it is unverified, as every fetched one is in
	// Cut A (D224 §4, D178 §4).
	FetchedSubtitleID int64 `json:"fetchedSubtitleId,omitempty"`
}

// IsFetched is whether the track is a subtitle fetched on request.
func (ref TrackRef) IsFetched() bool { return ref.FetchedSubtitleID != 0 }

// Description is what a track is, apart from which one: what finds its like in another file, or
// the same track again when a rescan writes a file's streams anew under new ids (D223 §8).
type Description struct {
	// Language is BCP 47, or empty when nothing named one.
	Language string `json:"language,omitempty"`
	Kind     Kind   `json:"kind,omitempty"`
	// ContainerTitle is the track's title in its container, empty when it has none.
	ContainerTitle string `json:"containerTitle,omitempty"`
}

// Track is one subtitle or audio track of a file, as a choice sees it.
type Track struct {
	TrackRef
	Description
}

// SubtitleStyle is how a text subtitle track is drawn (D616 §1): Automatic, the page's own caption
// unless the track's styling matters (D612); Simple, always the page's own caption; Full, always the
// styled renderer. A person chooses it for a film or a whole series, and as a device's default
// (D658); subtitle_style.go keeps it.
type SubtitleStyle string

// The styles, and none chosen, where the next in D658 §4's order holds.
const (
	SubtitleStyleNone      SubtitleStyle = ""
	SubtitleStyleAutomatic SubtitleStyle = "automatic"
	SubtitleStyleSimple    SubtitleStyle = "simple"
	SubtitleStyleFull      SubtitleStyle = "full"
)

// Tracks are the tracks of one file a choice is worked out against: its text subtitles, its own
// and fetched, and its audio tracks.
type Tracks struct {
	Subtitles []Track
	Audio     []Track
}

// Used is what played in a file: a track, or, for subtitles, none (D230 §2). It keeps what the
// track is, so a rescan's new stream ids find it again.
type Used struct {
	TrackRef
	IsOff bool         `json:"isOff,omitempty"`
	Track *Description `json:"track,omitempty"`
}

// usedTrack is a track as what was used in its file.
func usedTrack(track Track) Used {
	description := track.Description
	return Used{TrackRef: track.TrackRef, Track: &description}
}

// Language is a person's last choice in a work (D230 §3): a language, with the kind and title of
// the track chosen, which a file's tracks are matched against when it plays; or, for subtitles,
// off.
type Language struct {
	IsOff bool `json:"isOff,omitempty"`
	Description
}

// Preferences are the choices a person's playback of one file starts with (cut-a §5): what was
// last used in the file when it was started, or else the person's last choice in its work, each
// worked out against the file's tracks as they are now (D230); the file's subtitle and sound offsets; and
// the person's own switches, which hold in every file (D223 §10).
type Preferences struct {
	// SubtitleOffsetMs shows the subtitles this many milliseconds later, or earlier when negative.
	SubtitleOffsetMs int64
	// SoundOffset is the file's sound offset for the person: every person's and their own (D537).
	SoundOffset FileSoundOffset
	// Subtitle is the subtitle track to start with; nil plays without subtitles.
	Subtitle *TrackRef
	// SubtitleStyle is the style the person chose for the file's film or series (D658 §1), else
	// their device's default (§2); none where they chose neither, so the client's own holds (§3).
	SubtitleStyle SubtitleStyle
	// Audio is the audio track to start with; nil plays the file's main one.
	Audio *TrackRef
	// Switches are the person's own, for every file.
	Switches
}

// The preference table's names for what is kept.
const (
	scopeFile   = "file"
	scopeItem   = "item" // a film or a whole series (D428)
	scopeUser   = "user"
	scopeDevice = "device" // one of the person's devices (D103)
	// A file's.
	axisSubtitleOffsetMs = "subtitle_offset_ms"
	axisSubtitleUsed     = "subtitle_used"
	axisAudioUsed        = "audio_used"
	// A work's.
	axisSubtitleLanguage = "subtitle_language"
	axisAudioLanguage    = "audio_language"
	// A work's, and a device's default (D658).
	axisSubtitleStyle = "subtitle_style"
	// A person's own.
	axisDialogueBoost = "dialogue_boost"
	axisLevelling     = "levelling"
	axisAutoplay      = "autoplay"
	axisDebugTools    = "debug_tools"
	// A switch's value is JSON, as value_json keeps it.
	valueTrue  = "true"
	valueFalse = "false"
)

// AxisEpisodeOrdering is a series' axis at its work scope: the ordering its person watches it in,
// by the ordering's name, "aired" or a provider's ("tmdb:<group id>"), as episode-orderings.md §4
// has it (D159 §1). Only a person sets it, on the series' page; it is never inferred from what
// they watch (D159 §4). Its resolver is internal/core/library's ViewingOrdering.
const AxisEpisodeOrdering = "episode_ordering"

// ErrNoTrack is a choice naming a track the file does not have.
var ErrNoTrack = errors.New("no such track in this file")

// Service keeps a person's preferences. What concerns a file is read and written in its caller's
// transaction, which has read the file's tracks, so a choice is never decided on what that
// transaction does not see.
type Service struct {
	database *store.Database
	clock    clock.Clock
}

// NewService returns the preferences service.
func NewService(database *store.Database, clockSource clock.Clock) *Service {
	return &Service{database: database, clock: clockSource}
}

// ForFile are the choices the person's playback of a file on their device deviceID (0 for none)
// starts with, worked out against its tracks, read through queries: the reader pool or a write
// transaction's own.
func (service *Service) ForFile(
	ctx context.Context, queries *sqlcgen.Queries, userID, deviceID, fileID int64, tracks Tracks,
) (Preferences, error) {
	prefs := Preferences{}
	own, err := queries.ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeFile, ScopeID: fileID,
	})
	if err != nil {
		return Preferences{}, fmt.Errorf("read the preferences for file %d: %w", fileID, err)
	}
	var subtitleUsed, audioUsed *Used
	var ownSoundOffset *int64
	for _, preference := range own {
		switch preference.Axis {
		case axisSubtitleOffsetMs:
			prefs.SubtitleOffsetMs, err = strconv.ParseInt(preference.ValueJSON, 10, 64)
		case axisSoundOffsetMs:
			var offsetMs int64
			offsetMs, err = strconv.ParseInt(preference.ValueJSON, 10, 64)
			ownSoundOffset = &offsetMs
		case axisSubtitleUsed:
			subtitleUsed, err = decode[Used](preference.ValueJSON)
		case axisAudioUsed:
			audioUsed, err = decode[Used](preference.ValueJSON)
		}
		if err != nil {
			return Preferences{}, fmt.Errorf("read the %s of file %d: %w", preference.Axis, fileID, err)
		}
	}
	if prefs.SoundOffset, err = fileSoundOffset(ctx, queries, fileID, ownSoundOffset); err != nil {
		return Preferences{}, err
	}
	work, err := service.workChoices(ctx, queries, userID, fileID)
	if err != nil {
		return Preferences{}, err
	}
	prefs.Subtitle = startingTrack(tracks.Subtitles, subtitleUsed, work.subtitle)
	prefs.Audio = startingTrack(tracks.Audio, audioUsed, work.audio)
	deviceStyle, err := service.DeviceSubtitleStyleOf(ctx, queries, userID, deviceID)
	if err != nil {
		return Preferences{}, err
	}
	// The work's style, else the device's default (D658 §4); the client's own default after both.
	prefs.SubtitleStyle = cmp.Or(work.subtitleStyle, deviceStyle)
	if prefs.Switches, err = personalSwitches(ctx, queries, userID); err != nil {
		return Preferences{}, err
	}
	return prefs, nil
}

// Switches are a person's own choices that hold in every file, each on or off.
type Switches struct {
	// IsDialogueBoostOn is whether they play with the dialogue boost, off until they turn it on (D83,
	// D222).
	IsDialogueBoostOn bool
	// IsLevellingOn is whether they play with loudness levelled, on until they turn it off (D226 §5).
	IsLevellingOn bool
	// IsAutoplayOn is whether the next episode plays by itself after a countdown as one ends, on until
	// they turn it off (plans/up-next.md).
	IsAutoplayOn bool
	// ShowsDebugTools is whether the person's pages show the controls and readouts marked as debug
	// tools, off until they turn it on (the owner, 2026-10-29: "the per-user debug setting").
	ShowsDebugTools bool
}

// Switches are userID's own switches, as they left them.
func (service *Service) Switches(ctx context.Context, userID int64) (Switches, error) {
	return personalSwitches(ctx, service.database.Read(), userID)
}

// personalSwitches are userID's own switches, read through queries: each at its starting value
// until the person set it.
func personalSwitches(ctx context.Context, queries *sqlcgen.Queries, userID int64) (Switches, error) {
	switches := Switches{IsLevellingOn: true, IsAutoplayOn: true}
	personal, err := queries.ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeUser, ScopeID: 0,
	})
	if err != nil {
		return Switches{}, fmt.Errorf("read user %d's preferences: %w", userID, err)
	}
	for _, preference := range personal {
		switch preference.Axis {
		case axisDialogueBoost:
			switches.IsDialogueBoostOn = preference.ValueJSON == valueTrue
		case axisLevelling:
			switches.IsLevellingOn = preference.ValueJSON != valueFalse
		case axisAutoplay:
			switches.IsAutoplayOn = preference.ValueJSON != valueFalse
		case axisDebugTools:
			switches.ShowsDebugTools = preference.ValueJSON == valueTrue
		}
	}
	return switches, nil
}

// workChoice are a person's choices in a work: their last subtitle and audio languages, nil where
// they made none, and the subtitle style they chose for it, none where they chose none (D658 §1).
type workChoice struct {
	subtitle, audio *Language
	subtitleStyle   SubtitleStyle
}

// workChoices are the person's choices in the work a file is of, none where the file is of no work
// yet.
func (service *Service) workChoices(
	ctx context.Context, queries *sqlcgen.Queries, userID, fileID int64,
) (workChoice, error) {
	workID, found, err := workOf(ctx, queries, fileID)
	if err != nil || !found {
		return workChoice{}, err
	}
	stored, err := queries.ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeItem, ScopeID: workID,
	})
	if err != nil {
		return workChoice{}, fmt.Errorf("read the preferences for work %d: %w", workID, err)
	}
	var work workChoice
	for _, preference := range stored {
		switch preference.Axis {
		case axisSubtitleLanguage:
			work.subtitle, err = decode[Language](preference.ValueJSON)
		case axisAudioLanguage:
			work.audio, err = decode[Language](preference.ValueJSON)
		case axisSubtitleStyle:
			work.subtitleStyle = storedSubtitleStyle(preference.ValueJSON)
		}
		if err != nil {
			return workChoice{}, fmt.Errorf("read the %s of work %d: %w", preference.Axis, workID, err)
		}
	}
	return work, nil
}

// workOf is the item that names the work a live file is of: its series, or its title (D230).
func workOf(ctx context.Context, queries *sqlcgen.Queries, fileID int64) (int64, bool, error) {
	workID, err := store.OrNotFound(queries.GetWorkOfFile(ctx, fileID))
	if errors.Is(err, store.ErrNotFound) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("read the work of file %d: %w", fileID, err)
	}
	return workID, true, nil
}

// startingTrack is the track a playback starts with (D230 §2, §3): what was last used in the file,
// found again by what it is when a rescan gave it a new id; else, for a file never started or whose
// used track is gone, the track matching the work's language; nil for none, or off.
func startingTrack(tracks []Track, used *Used, language *Language) *TrackRef {
	if used != nil && used.IsOff {
		return nil
	}
	if track := foundAgain(tracks, used); track != nil {
		return &track.TrackRef
	}
	if language == nil || language.IsOff {
		return nil
	}
	if track := workTrack(tracks, language.Description); track != nil {
		return &track.TrackRef
	}
	return nil
}

// workTrack is the track a work's chosen language finds (D230 §3): one of that language exactly,
// else one of its primary language subtag, so a choice of en-GB finds an en track and a choice of
// en an en-GB one; nil when neither is there.
func workTrack(tracks []Track, chosen Description) *Track {
	if track := matchingTrack(tracks, chosen, isSameTag); track != nil {
		return track
	}
	return matchingTrack(tracks, chosen, isSamePrimaryLanguage)
}

// isSameTag is whether two BCP 47 tags are the same.
func isSameTag(a, b string) bool { return a == b }

// isSamePrimaryLanguage is whether two BCP 47 tags share their primary language subtag: en-GB
// and en, or en-GB and en-US.
func isSamePrimaryLanguage(a, b string) bool {
	primaryA, _, _ := strings.Cut(a, "-")
	primaryB, _, _ := strings.Cut(b, "-")
	return strings.EqualFold(primaryA, primaryB)
}

// foundAgain is the track used names among tracks: by its id, or, when a rescan gave it a new one,
// by what it is; nil when used is nil or off, or its track is gone.
func foundAgain(tracks []Track, used *Used) *Track {
	if used == nil || used.IsOff {
		return nil
	}
	if track := trackByRef(tracks, used.TrackRef); track != nil {
		return track
	}
	if used.Track == nil {
		return nil
	}
	return matchingTrack(tracks, *used.Track, isSameTag)
}

func trackByRef(tracks []Track, ref TrackRef) *Track {
	for index := range tracks {
		if tracks[index].TrackRef == ref {
			return &tracks[index]
		}
	}
	return nil
}

// matchingTrack is the track of the language described, as sameLanguage compares tags,
// preferring the same kind and then the same title (D230 §3), or nil when none is in that
// language: a fallback is not a choice (D24).
func matchingTrack(tracks []Track, described Description, sameLanguage func(a, b string) bool) *Track {
	var best *Track
	bestRank := -1
	for index := range tracks {
		track := &tracks[index]
		if !sameLanguage(track.Language, described.Language) {
			continue
		}
		rank := 0
		if track.Kind == described.Kind {
			rank += 2
		}
		if track.ContainerTitle == described.ContainerTitle {
			rank++
		}
		if rank > bestRank {
			best, bestRank = track, rank
		}
	}
	return best
}

// UsedIn is what a playback that starts with prefs uses: its subtitle track or none, and its audio
// track, the file's main one, mainAudio, when prefs names none; nil when the file has no audio.
func UsedIn(prefs Preferences, tracks Tracks, mainAudio *TrackRef) (subtitle Used, audio *Used) {
	subtitle = Used{IsOff: true}
	if prefs.Subtitle != nil {
		if track := trackByRef(tracks.Subtitles, *prefs.Subtitle); track != nil {
			subtitle = usedTrack(*track)
		}
	}
	played := cmp.Or(prefs.Audio, mainAudio)
	if played == nil {
		return subtitle, nil
	}
	if track := trackByRef(tracks.Audio, *played); track != nil {
		used := usedTrack(*track)
		return subtitle, &used
	}
	return subtitle, nil
}

// decode reads a stored JSON value.
func decode[T any](valueJSON string) (*T, error) {
	var value T
	if err := strictjson.Unmarshal([]byte(valueJSON), &value); err != nil {
		return nil, err
	}
	return &value, nil
}
