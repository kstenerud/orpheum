// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// PlaybackPreferencesBody are the choices a person's playback of one file starts with: the file's
// subtitle offset, the subtitle and audio tracks worked out from what was last used in it or the
// person's last choice in its work (D230), and the person's dialogue boost and levelling (cut-a §5,
// D223 §10).
type PlaybackPreferencesBody struct {
	SubtitleOffsetMs int64 `doc:"Shows the subtitles this much later, or earlier when negative" json:"subtitleOffsetMs"`
	// SubtitleChoice is the subtitle track to start with, absent to start without (D223 §3, D230).
	SubtitleChoice *SubtitleChoiceBody `json:"subtitleChoice,omitempty"`
	// AudioChoice is the audio track the person chose, absent when the file's main one plays (D230 §5).
	AudioChoice *AudioChoiceBody `json:"audioChoice,omitempty"`
	// SubtitleStyle is the style the person chose for the file's film or series, else their device's
	// default; absent where they chose neither, so the client's own default holds (D658 §4).
	SubtitleStyle string `doc:"The style chosen for the file's film or series, else the device's default; absent when neither is chosen, so the client's own holds. how a subtitle track is drawn: automatic, the page's own caption unless its styling matters; simple, always the page's own caption; full, always as its author styled it" enum:"automatic,simple,full" json:"subtitleStyle,omitempty" required:"false"` //nolint:lll // one struct tag
	// IsDialogueBoostOn is whether the person plays with the dialogue boost, in every file (D83).
	IsDialogueBoostOn bool `json:"isDialogueBoostOn"`
	// IsLevellingOn is whether the person plays with loudness levelled, in every file (D226 §5).
	IsLevellingOn bool `json:"isLevellingOn"`
	// IsAutoplayOn is whether the next episode plays by itself after a countdown as this one ends
	// (plans/up-next.md).
	IsAutoplayOn bool `json:"isAutoplayOn"`
	// SoundRange is the range the device asking plays sound at, which the playback was made at
	// (D336 §2, §5).
	SoundRange string `doc:"The range the device plays sound at: full, or narrowed by light compression or night mode" enum:"full,light,night" json:"soundRange"` //nolint:lll // one struct tag
}

// MyPreferencesBody are a person's own choices, which hold in every file they play.
type MyPreferencesBody struct {
	IsDialogueBoostOn bool `doc:"Whether they play with the dialogue boost (D83)" json:"isDialogueBoostOn"`
	IsLevellingOn     bool `doc:"Whether they play with loudness levelled (D226 §5)" json:"isLevellingOn"`
	IsAutoplayOn      bool `doc:"Whether the next episode plays by itself after a countdown" json:"isAutoplayOn"`
	// SoundRange is the range the device asking plays sound at, kept for that device (D336 §2, §5).
	SoundRange string `doc:"The range the device asking plays sound at: full, or narrowed by light compression or night mode" enum:"full,light,night" json:"soundRange"` //nolint:lll // one struct tag
	// SubtitleStyle is the default style of the device asking (D658 §2), absent until chosen on it.
	SubtitleStyle string `doc:"The device asking's default subtitle style, for a film or series with none chosen; absent until chosen, so the client's own holds" enum:"automatic,simple,full" json:"subtitleStyle,omitempty" required:"false"` //nolint:lll // one struct tag
	// LeftOutOfHomeLibraryIDs are the libraries the person leaves out of Home (D366 §5).
	LeftOutOfHomeLibraryIDs []int64 `doc:"The libraries left out of Home, whose rows draw on every other library the person reaches" json:"leftOutOfHomeLibraryIds"` //nolint:lll // one struct tag
	// LibraryOrder is the person's order of the libraries they reach, every one of them (D722 §4).
	LibraryOrder LibraryOrderBody `json:"libraryOrder"`
}

// LibraryOrderBody is a person's order of libraries: the first favoriteCount of libraryIds are their
// favourites, which stand in the navigation (D722 §4).
type LibraryOrderBody struct {
	LibraryIDs    []int64 `doc:"The libraries in the person's order: as answered, every library they reach, one they have not placed at the foot of the favourites" json:"libraryIds" maxItems:"1000"` //nolint:lll // one struct tag
	FavoriteCount int     `doc:"How many of the first of libraryIds are favourites" json:"favoriteCount" minimum:"0"`
}

// MyPreferencesOutput are a person's own choices.
type MyPreferencesOutput struct {
	Body MyPreferencesBody
}

// SubtitleChoiceBody is a subtitle choice in one file: a track in it, or off.
type SubtitleChoiceBody struct {
	StreamID int64 `doc:"The chosen track, a stream of the file's; absent when off" json:"streamId,omitempty"`
	// FetchedSubtitleID is the chosen track when it is a subtitle fetched for the file (D224).
	FetchedSubtitleID int64 `doc:"The chosen track, a subtitle fetched for the file" json:"fetchedSubtitleId,omitempty"`
	IsOff             bool  `json:"isOff,omitempty"`
}

// AudioChoiceBody is an audio track chosen in one file.
type AudioChoiceBody struct {
	StreamID int64 `doc:"The chosen track, an audio stream of the file's" json:"streamId" minimum:"1"`
}

// SetFilePreferencesInput changes a person's choices for one file: what it names, and nothing else.
type SetFilePreferencesInput struct {
	AuthorizationHeader
	FileID int64 `minimum:"1" path:"id"`
	Body   struct {
		SubtitleOffsetMs *int64 `json:"subtitleOffsetMs,omitempty" maximum:"600000" minimum:"-600000" required:"false"`
		// SubtitleChoice, when given, is what the file plays with again, and its language, or off, the
		// person's last choice in the file's work, which its unwatched files follow (D230).
		SubtitleChoice *SubtitleChoiceBody `json:"subtitleChoice,omitempty" required:"false"`
		// AudioChoice, when given, is kept as a subtitle choice is (D230 §5).
		AudioChoice *AudioChoiceBody `json:"audioChoice,omitempty" required:"false"`
		// SubtitleStyle, when given, is kept for the file's film, or its whole series (D658 §1).
		SubtitleStyle string `doc:"The subtitle style to keep for the file's film, or for its whole series. how a subtitle track is drawn: automatic, the page's own caption unless its styling matters; simple, always the page's own caption; full, always as its author styled it" enum:"automatic,simple,full" json:"subtitleStyle,omitempty" required:"false"` //nolint:lll // one struct tag
		// SoundOffsetMs, when given, is the person's own sound offset for the file, which overrides
		// every person's for them (D537); IsSoundOffsetEveryones forgets it, so every person's holds
		// for them again. One or the other.
		SoundOffsetMs          *int64 `doc:"The person's own sound offset for the file, in ms: later when positive, earlier when negative; it overrides every person's for them" json:"soundOffsetMs,omitempty" maximum:"2000" minimum:"-2000" required:"false"` //nolint:lll // one struct tag
		IsSoundOffsetEveryones bool   `doc:"Forget the person's own sound offset for the file, which then plays with every person's" json:"isSoundOffsetEveryones,omitempty" required:"false"`                                                                   //nolint:lll // one struct tag
	}
}

func (server *Server) registerPreferences() {
	// One's own link to Trakt (D610) is one's own, as one's preferences are.
	server.registerTrakt()
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "setFilePreferences", Method: http.MethodPut, Path: "/files/{id}/preferences",
		Summary: "Keep a person's choices in one file: its subtitle offset, its subtitle and audio tracks, " +
			"whose languages its work's unwatched files follow, the subtitle style of its film or series, " +
			"and their own sound offset for it",
		Tags: []string{tagPlayback}, DefaultStatus: http.StatusNoContent,
		Extensions: callableBy(capabilitySignedIn),
	}, server.setFilePreferences)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "setItemPreferences", Method: http.MethodPut, Path: "/items/{id}/preferences",
		Summary: "Keep a person's choices in one series: the ordering they watch it in, which its pages, " +
			"its episodes' labels and its Next Up follow",
		Tags: []string{tagBrowse}, DefaultStatus: http.StatusNoContent,
		Extensions: callableBy(capabilitySignedIn),
	}, server.setItemPreferences)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "setSeriesFilesOrdering", Method: http.MethodPut, Path: "/items/{id}/files-ordering",
		Summary: "Set, for the household, the ordering a series' files are numbered in, which identification " +
			"looks their numbers up in and which a person who never chose an ordering watches it in",
		Tags: []string{tagBrowse}, DefaultStatus: http.StatusNoContent,
		Extensions: callableBy(capabilityAdmin),
	}, server.setSeriesFilesOrdering)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "setFileSoundOffset", Method: http.MethodPut, Path: "/files/{id}/sound-offset",
		Summary: "Set, for every person, how far a file's sound is moved from its picture, which a person's " +
			"own for the file overrides (D537), and forget the admin's own for it, so it is theirs too (D666)",
		Tags: []string{tagPlayback}, DefaultStatus: http.StatusNoContent,
		Extensions: callableBy(capabilityAdmin),
	}, server.setFileSoundOffset)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "setMyPreferences", Method: http.MethodPut, Path: "/me/preferences",
		Summary: "Keep a person's own choices, which hold in every file they play: the boost, levelling, " +
			"autoplay; the sound range and subtitle style of the device asking; whether their pages " +
			"show debug tools; the libraries left out of Home; and their order of libraries",
		Tags: []string{tagPlayback}, DefaultStatus: http.StatusNoContent,
		Extensions: callableBy(capabilitySignedIn),
	}, server.setMyPreferences)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getMyPreferences", Method: http.MethodGet, Path: "/me/preferences",
		Summary:    "A person's own choices, which hold in every file they play, as their settings show them",
		Tags:       []string{tagPlayback},
		Extensions: callableBy(capabilitySignedIn),
	}, server.getMyPreferences)
}

func (server *Server) getMyPreferences(ctx context.Context, input *AuthorizationHeader) (*MyPreferencesOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	body, err := server.myPreferencesBody(ctx, dependencies, principal)
	if err != nil {
		return nil, err
	}
	return &MyPreferencesOutput{Body: body}, nil
}

// myPreferencesBody is a person's own choices, as GET /me/preferences answers them and GET /me
// carries them (D480 §2), with the sound range of the device asking, deviceID (D336 §5).
func (server *Server) myPreferencesBody(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) (MyPreferencesBody, error) {
	userID, deviceID := principal.UserID, principal.DeviceID
	switches, err := dependencies.Preferences.Switches(ctx, userID)
	if err != nil {
		return MyPreferencesBody{}, server.playbackError(ctx, "read a person's own choices", err)
	}
	leftOutOfHome, err := dependencies.Preferences.LeftOutOfHome(ctx, userID)
	if err != nil {
		return MyPreferencesBody{}, server.playbackError(ctx, "read the libraries a person left out of Home", err)
	}
	soundRange, err := dependencies.Preferences.SoundRange(ctx, userID, deviceID)
	if err != nil {
		return MyPreferencesBody{}, server.playbackError(ctx, "read the sound range of a person's device", err)
	}
	subtitleStyle, err := dependencies.Preferences.DeviceSubtitleStyle(ctx, userID, deviceID)
	if err != nil {
		return MyPreferencesBody{}, server.playbackError(ctx, "read the subtitle style of a person's device", err)
	}
	libraryOrder, err := server.libraryOrderBody(ctx, dependencies, principal)
	if err != nil {
		return MyPreferencesBody{}, err
	}
	return MyPreferencesBody{
		IsDialogueBoostOn: switches.IsDialogueBoostOn, IsLevellingOn: switches.IsLevellingOn,
		IsAutoplayOn: switches.IsAutoplayOn, SoundRange: string(soundRange),
		LeftOutOfHomeLibraryIDs: leftOutOfHome, SubtitleStyle: string(subtitleStyle),
		LibraryOrder: libraryOrder,
	}, nil
}

// libraryOrderBody is the person's order of the libraries they reach, every one of them (D722 §4).
func (server *Server) libraryOrderBody(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) (LibraryOrderBody, error) {
	reached, err := dependencies.Libraries.ReachedByName(ctx, principal.Reach)
	if err != nil {
		return LibraryOrderBody{}, server.logInternalError(ctx, "list the libraries a person reaches", err)
	}
	order, err := dependencies.Preferences.LibraryOrder(ctx, principal.UserID, reached)
	if err != nil {
		return LibraryOrderBody{}, server.playbackError(ctx, "read a person's order of libraries", err)
	}
	return LibraryOrderBody{LibraryIDs: order.LibraryIDs, FavoriteCount: order.FavoriteCount}, nil
}

// setLibraryOrder keeps the person's order of libraries, when one is given: whole, and refused
// when it is not an order of libraries they reach (D722 §4).
func (server *Server) setLibraryOrder(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, given *LibraryOrderBody,
) error {
	if given == nil {
		return nil
	}
	reached, err := dependencies.Libraries.ReachedByName(ctx, principal.Reach)
	if err != nil {
		return server.logInternalError(ctx, "list the libraries a person reaches", err)
	}
	err = dependencies.Preferences.SetLibraryOrder(ctx, principal.UserID,
		preferences.LibraryOrder{LibraryIDs: given.LibraryIDs, FavoriteCount: given.FavoriteCount}, reached)
	if errors.Is(err, preferences.ErrLibraryOrder) {
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.libraryOrder",
			"each library once, only libraries the person reaches, and no more favourites than libraries")
	}
	if err != nil {
		return server.playbackError(ctx, "keep a person's order of libraries", err)
	}
	return nil
}

func playbackPreferencesBody(prefs preferences.Preferences) PlaybackPreferencesBody {
	body := PlaybackPreferencesBody{
		SubtitleOffsetMs: prefs.SubtitleOffsetMs, IsDialogueBoostOn: prefs.IsDialogueBoostOn,
		IsLevellingOn: prefs.IsLevellingOn, IsAutoplayOn: prefs.IsAutoplayOn,
		SubtitleStyle: string(prefs.SubtitleStyle),
	}
	if track := prefs.Subtitle; track != nil {
		body.SubtitleChoice = &SubtitleChoiceBody{StreamID: track.StreamID, FetchedSubtitleID: track.FetchedSubtitleID}
	}
	if track := prefs.Audio; track != nil {
		body.AudioChoice = &AudioChoiceBody{StreamID: track.StreamID}
	}
	return body
}

// SetMyPreferencesInput changes a person's own choices, which hold in every file: what it names only.
type SetMyPreferencesInput struct {
	AuthorizationHeader
	Body struct {
		// IsDialogueBoostOn, when given, is whether the person plays with the dialogue boost (D222 §3).
		IsDialogueBoostOn *bool `json:"isDialogueBoostOn,omitempty" required:"false"`
		// IsLevellingOn, when given, is whether the person plays with loudness levelled (D226 §5).
		IsLevellingOn *bool `json:"isLevellingOn,omitempty" required:"false"`
		// IsAutoplayOn, when given, is whether the next episode plays by itself (plans/up-next.md).
		IsAutoplayOn *bool `json:"isAutoplayOn,omitempty" required:"false"`
		// SoundRange, when given, is the range the device asking plays sound at, for every film it
		// plays (D336 §2, §5); a session with no device has none to keep it for.
		SoundRange string `doc:"The range the device asking plays sound at: full, or narrowed by light compression or night mode" enum:"full,light,night" json:"soundRange,omitempty" required:"false"` //nolint:lll // one struct tag
		// SubtitleStyle, when given, is the default style of the device asking, for every film and
		// series the person chose none for (D658 §2); a session with no device has none to keep it for.
		SubtitleStyle string `doc:"The device asking's default subtitle style, for every film and series with none chosen" enum:"automatic,simple,full" json:"subtitleStyle,omitempty" required:"false"` //nolint:lll // one struct tag
		// ShowsDebugTools, when given, is whether the person's pages show the tools marked as debug
		// tools, which GET /me says (UserBody).
		ShowsDebugTools *bool `json:"showsDebugTools,omitempty" required:"false"`
		// LeftOutOfHomeLibraryIDs, when given, are the libraries the person leaves out of Home (D366
		// §5), all of them: an empty list leaves none out.
		LeftOutOfHomeLibraryIDs []int64 `json:"leftOutOfHomeLibraryIds,omitempty" maxItems:"1000" required:"false"`
		// LibraryOrder, when given, is the person's order of libraries, whole (D722 §4): a library it
		// does not name is unplaced, and stands at the foot of the favourites.
		LibraryOrder *LibraryOrderBody `json:"libraryOrder,omitempty" required:"false"`
	}
}

func (server *Server) setMyPreferences(ctx context.Context, input *SetMyPreferencesInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if isOn := input.Body.IsDialogueBoostOn; isOn != nil {
		if err := dependencies.Preferences.SetDialogueBoost(ctx, principal.UserID, *isOn); err != nil {
			return nil, server.playbackError(ctx, "keep a person's dialogue boost", err)
		}
		server.logger.InfoContext(ctx, "a person's dialogue boost was switched",
			slogx.EventKey, "dialogueBoostSwitched",
			"userId", principal.UserID,
			"deviceId", principal.DeviceID, "isDialogueBoostOn", *isOn)
	}
	if isOn := input.Body.IsLevellingOn; isOn != nil {
		if err := dependencies.Preferences.SetLevelling(ctx, principal.UserID, *isOn); err != nil {
			return nil, server.playbackError(ctx, "keep whether a person's loudness is levelled", err)
		}
		// A switch made during a film changes its sound's route (D226 §4), and the playback's own line
		// said only how it started (the owner's TCL TV, 2026-11-06).
		server.logger.InfoContext(ctx, "a person's levelling was switched",
			slogx.EventKey, "levellingSwitched",
			"userId", principal.UserID,
			"deviceId", principal.DeviceID, "isLevellingOn", *isOn)
	}
	if err := server.setDeviceChoices(ctx, dependencies, principal, input.Body.SoundRange,
		input.Body.SubtitleStyle); err != nil {
		return nil, err
	}
	if isOn := input.Body.IsAutoplayOn; isOn != nil {
		if err := dependencies.Preferences.SetAutoplay(ctx, principal.UserID, *isOn); err != nil {
			return nil, server.playbackError(ctx, "keep whether a person's next episode plays by itself", err)
		}
	}
	if isShown := input.Body.ShowsDebugTools; isShown != nil {
		if err := dependencies.Preferences.SetDebugTools(ctx, principal.UserID, *isShown); err != nil {
			return nil, server.playbackError(ctx, "keep whether a person's pages show debug tools", err)
		}
	}
	if leftOut := input.Body.LeftOutOfHomeLibraryIDs; leftOut != nil {
		if err := dependencies.Preferences.SetLeftOutOfHome(ctx, principal.UserID, leftOut); err != nil {
			return nil, server.playbackError(ctx, "keep the libraries a person left out of Home", err)
		}
	}
	if err := server.setLibraryOrder(ctx, dependencies, principal, input.Body.LibraryOrder); err != nil {
		return nil, err
	}
	return &struct{}{}, nil
}

// setSoundRange keeps the range the device of principal plays sound at (D336 §2, §5), when one is
// given, refused to a session with no device to keep it for.
func (server *Server) setSoundRange(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, soundRange string,
) error {
	if soundRange == "" {
		return nil
	}
	err := dependencies.Preferences.SetSoundRange(ctx, principal.UserID, principal.DeviceID,
		preferences.SoundRange(soundRange))
	if errors.Is(err, preferences.ErrNoDevice) {
		return invalidRequestAt(http.StatusBadRequest, "body.soundRange", "this session has no device to keep it for")
	}
	if err != nil {
		return server.playbackError(ctx, "keep the sound range of a person's device", err)
	}
	// A change during a film makes its sound again (D336 §5), and the playback's own line said only
	// how it started.
	server.logger.InfoContext(ctx, "a device's sound range was chosen",
		slogx.EventKey, "soundRangeChosen",
		"userId", principal.UserID,
		"deviceId", principal.DeviceID, "soundRange", soundRange)
	return nil
}

// setDeviceChoices keeps the choices of principal's device that are given: its sound range and its
// default subtitle style.
func (server *Server) setDeviceChoices(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, soundRange, subtitleStyle string,
) error {
	if err := server.setSoundRange(ctx, dependencies, principal, soundRange); err != nil {
		return err
	}
	return server.setDeviceSubtitleStyle(ctx, dependencies, principal, subtitleStyle)
}

// setDeviceSubtitleStyle keeps the default subtitle style of the device of principal (D658 §2), when
// one is given, refused to a session with no device to keep it for.
func (server *Server) setDeviceSubtitleStyle(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, style string,
) error {
	if style == "" {
		return nil
	}
	err := dependencies.Preferences.SetDeviceSubtitleStyle(ctx, principal.UserID, principal.DeviceID,
		preferences.SubtitleStyle(style))
	if errors.Is(err, preferences.ErrNoDevice) {
		return invalidRequestAt(http.StatusBadRequest, "body.subtitleStyle",
			"this session has no device to keep it for")
	}
	if err != nil {
		return server.playbackError(ctx, "keep the subtitle style of a person's device", err)
	}
	return nil
}

func (server *Server) setFilePreferences(ctx context.Context, input *SetFilePreferencesInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedInReachingFile(ctx, input.Authorization, input.FileID)
	if err != nil {
		return nil, err
	}
	body := &input.Body
	if body.SoundOffsetMs != nil && body.IsSoundOffsetEveryones {
		return nil, invalidRequestAt(http.StatusBadRequest, "body.isSoundOffsetEveryones",
			"a sound offset is the person's own or every person's, not both")
	}
	if offset := body.SubtitleOffsetMs; offset != nil {
		err = dependencies.Playback.SetSubtitleOffset(ctx, principal.UserID, input.FileID, *offset)
	}
	if err == nil && (body.SoundOffsetMs != nil || body.IsSoundOffsetEveryones) {
		err = dependencies.Playback.SetSoundOffset(ctx, principal.UserID, input.FileID, body.SoundOffsetMs)
	}
	if style := body.SubtitleStyle; err == nil && style != "" {
		err = dependencies.Playback.ChooseSubtitleStyle(ctx, principal.UserID, input.FileID,
			preferences.SubtitleStyle(style))
	}
	if err != nil {
		return nil, server.playbackError(ctx, "keep a file's preferences", err)
	}
	return server.chooseFileTracks(ctx, dependencies, principal.UserID, input.FileID,
		body.SubtitleChoice, body.AudioChoice)
}

// chooseFileTracks keeps the subtitle and audio tracks a person chose in a file, each when given; a
// choice that names no one track, or one the file does not have, is a 400.
func (server *Server) chooseFileTracks(
	ctx context.Context, dependencies *Dependencies, userID, fileID int64,
	subtitle *SubtitleChoiceBody, audio *AudioChoiceBody,
) (*struct{}, error) {
	var err error
	if choice := subtitle; choice != nil {
		named := 0
		for _, isNamed := range []bool{choice.IsOff, choice.StreamID != 0, choice.FetchedSubtitleID != 0} {
			if isNamed {
				named++
			}
		}
		if named != 1 {
			return nil, invalidRequestAt(http.StatusBadRequest, "body.subtitleChoice",
				"a subtitle choice is one track, a stream or a fetched one, or off")
		}
		err = dependencies.Playback.ChooseSubtitle(ctx, userID, fileID, preferences.Used{
			TrackRef: preferences.TrackRef{StreamID: choice.StreamID, FetchedSubtitleID: choice.FetchedSubtitleID},
			IsOff:    choice.IsOff,
		})
		if errors.Is(err, preferences.ErrNoTrack) {
			return nil, invalidRequestAt(http.StatusBadRequest, "body.subtitleChoice", "this file has no such track")
		}
	}
	if choice := audio; err == nil && choice != nil {
		err = dependencies.Playback.ChooseAudio(ctx, userID, fileID, preferences.TrackRef{StreamID: choice.StreamID})
		if errors.Is(err, preferences.ErrNoTrack) {
			return nil, invalidRequestAt(http.StatusBadRequest, "body.audioChoice", "this file has no such track")
		}
	}
	if err != nil {
		return nil, server.playbackError(ctx, "keep a file's preferences", err)
	}
	return &struct{}{}, nil
}

// SetItemPreferencesInput changes a person's choices in one series: what it names only.
type SetItemPreferencesInput struct {
	AuthorizationHeader
	SeriesID int64 `minimum:"1" path:"id"`
	Body     struct {
		// EpisodeOrdering, when given, is the ordering the person watches the series in, by its name,
		// one the series has (D159 §1): aired, or a provider's.
		EpisodeOrdering *string `json:"episodeOrdering,omitempty" maxLength:"200" required:"false"`
	}
}

func (server *Server) setItemPreferences(ctx context.Context, input *SetItemPreferencesInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	ordering := input.Body.EpisodeOrdering
	if ordering == nil {
		return &struct{}{}, nil
	}
	hasIt, err := dependencies.Browser.HasOrdering(ctx, principal.Reach, input.SeriesID, *ordering)
	if err != nil {
		return nil, server.libraryError(ctx, "read a series' orderings", err)
	}
	if !hasIt {
		return nil, invalidRequestAt(http.StatusBadRequest, "body.episodeOrdering", "this series has no such ordering")
	}
	err = dependencies.Preferences.ChooseEpisodeOrdering(ctx, principal.UserID, input.SeriesID, *ordering)
	if err != nil {
		return nil, server.libraryError(ctx, "keep the ordering a person watches a series in", err)
	}
	// An episode group chosen before anyone fetched it is fetched now, on their act (D170); the page
	// says so until it is.
	if _, err := dependencies.Refresher.QueueChosenOrderings(ctx, input.SeriesID); err != nil {
		return nil, server.libraryError(ctx, "queue the fetch of a series' chosen ordering", err)
	}
	return &struct{}{}, nil
}

// SetSeriesFilesOrderingInput is an admin's choice of the ordering a series' files are numbered in.
type SetSeriesFilesOrderingInput struct {
	AuthorizationHeader
	SeriesID int64 `minimum:"1" path:"id"`
	Body     struct {
		// FilesOrdering is the ordering, by its name, one the series has: aired, or a provider's
		// (D210 §1; episode-orderings.md §3.4).
		FilesOrdering string `json:"filesOrdering" maxLength:"200" minLength:"1"`
	}
}

// setSeriesFilesOrdering keeps the ordering a series' files are numbered in, for the household, and
// queues the series' filing in it: the group's fetch first, if it is not fetched yet.
func (server *Server) setSeriesFilesOrdering(
	ctx context.Context, input *SetSeriesFilesOrderingInput,
) (*struct{}, error) {
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	ordering := input.Body.FilesOrdering
	hasIt, err := dependencies.Browser.HasOrdering(ctx, principal.Reach, input.SeriesID, ordering)
	if err != nil {
		return nil, server.libraryError(ctx, "read a series' orderings", err)
	}
	if !hasIt {
		return nil, invalidRequestAt(http.StatusBadRequest, "body.filesOrdering", "this series has no such ordering")
	}
	if _, err := dependencies.Refresher.SetFilesOrdering(ctx, input.SeriesID, ordering); err != nil {
		return nil, server.libraryError(ctx, "keep the order a series' files are numbered in", err)
	}
	return &struct{}{}, nil
}

// FileSoundOffsetBody is a file's sound offset for the person playing it (D537), in milliseconds,
// later when positive and earlier when negative, as the device's is: the player moves the sound by
// the device's and SoundOffsetMs added.
type FileSoundOffsetBody struct {
	SoundOffsetMs int64  `doc:"The offset the file plays with for the person: their own, or else every person's" json:"soundOffsetMs" maximum:"2000" minimum:"-2000"` //nolint:lll // one struct tag
	EveryonesMs   int64  `doc:"Every person's, an admin's; 0 for in step" json:"everyonesMs" maximum:"2000" minimum:"-2000"`                                          //nolint:lll // one struct tag
	OwnMs         *int64 `doc:"The person's own, which overrides every person's for them; absent for none" json:"ownMs,omitempty" maximum:"2000" minimum:"-2000"`     //nolint:lll // one struct tag
}

// SetFileSoundOffsetInput sets a file's sound offset for every person, an admin's (D537), and forgets
// the admin's own for the file, so every person's is theirs too (D666): from the player's gear
// ("Make it everyone's") or from a problem report that suggests it ("Apply to everyone") alike.
type SetFileSoundOffsetInput struct {
	AuthorizationHeader
	FileID int64 `minimum:"1" path:"id"`
	Body   struct {
		SoundOffsetMs int64 `doc:"How far the file's sound is moved from its picture for every person, in ms: later when positive, earlier when negative; 0 for in step" json:"soundOffsetMs" maximum:"2000" minimum:"-2000"` //nolint:lll // one struct tag
	}
}

func (server *Server) setFileSoundOffset(ctx context.Context, input *SetFileSoundOffsetInput) (*struct{}, error) {
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if err = dependencies.Browser.ReachFile(ctx, principal.Reach, input.FileID); err != nil {
		return nil, server.playbackError(ctx, "reach a file", err)
	}
	offsetMs := input.Body.SoundOffsetMs
	err = dependencies.Playback.SetEveryonesSoundOffset(ctx, principal.UserID, input.FileID, offsetMs)
	if err != nil {
		return nil, server.playbackError(ctx, "keep a file's sound offset for every person", err)
	}
	server.logger.InfoContext(ctx, "a file's sound offset was set for every person",
		slogx.EventKey, "fileSoundOffsetSet",
		"userId", principal.UserID, logKeyFileID, input.FileID, "soundOffsetMs", offsetMs)
	return &struct{}{}, nil
}
