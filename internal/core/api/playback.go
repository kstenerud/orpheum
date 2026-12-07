// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

const tagPlayback = "Playback"

// NodeBytes reads from a node's byte socket.
type NodeBytes interface {
	Do(ctx context.Context, nodeID int64, method, target string, header http.Header) (*http.Response, error)
}

// PlayableFormatsBody is what a client can play, one list per axis, most preferred first (D21, D217 §1).
type PlayableFormatsBody struct {
	VideoCodecs     []string `doc:"Must list h264-sdr" enum:"h264-sdr,hevc-sdr,hevc-hdr10,av1-sdr,av1-hdr10" json:"videoCodecs"` //nolint:lll // one struct tag
	AudioCodecs     []string `doc:"Must list aac-stereo" enum:"aac-stereo,aac-multi,ac3,eac3,opus,flac" json:"audioCodecs"`      //nolint:lll // one struct tag
	SubtitleFormats []string `enum:"ass,webvtt" json:"subtitleFormats"`
	Containers      []string `doc:"Containers played as they are" enum:"mp4,mkv,mpegts" json:"containers"`
}

// DeliveryKind is how a file plays, documented as one of decide.Deliveries: the decision's
// answer and a person's override name one set, from one list.
type DeliveryKind string

// Schema is a delivery's schema: a string, one of decide.Deliveries.
func (DeliveryKind) Schema(huma.Registry) *huma.Schema {
	deliveries := decide.Deliveries()
	names := make([]any, 0, len(deliveries))
	for _, delivery := range deliveries {
		names = append(names, string(delivery))
	}
	return &huma.Schema{Type: huma.TypeString, Enum: names}
}

// StartPlaybackInput asks to play a file.
type StartPlaybackInput struct {
	AuthorizationHeader
	Body struct {
		FileID int64 `json:"fileId" minimum:"1"`
		// ItemID is the title the person opened the file from: one file filed both as a film and as
		// an episode plays as the one opened (B0 question 20).
		ItemID            int64               `doc:"The title the file was opened from, which it plays as where it is filed as that one; absent for the title it is filed as first" json:"itemId,omitempty" minimum:"0" required:"false"` //nolint:lll // one struct tag
		PlayableFormats   PlayableFormatsBody `json:"playableFormats"`
		PreferredDelivery DeliveryKind        `doc:"A person's override of the decision" json:"preferredDelivery,omitempty" required:"false"` //nolint:lll // one struct tag
		// Cause and PageStarts are for the log: why the page asked, and how many playbacks it
		// has asked for since it loaded, so a playback started again by itself says what started it
		// (staging, 2026-10-14, where a phone's playback started over and nothing said why). One
		// cause is more than a word for the log: upNext, the film after the one playing asked for
		// ahead, takes nothing from the film playing (the owner, 2026-11-27).
		Cause      string `doc:"Why the page asked for this playback, for the log; upNext, asked ahead for the film after the one playing, leaves that one's playback as it is" enum:"filmPage,upNext,playPage,warmUpStale,warmUpOffLadder,warmUpFailed,subtitleFetched,audioChosen,originalChosen,linkCarriesOriginal,boostChosen,soundRangeChosen,raiseWanted,dataCapStarted,playbackGone,ownPictureGivenUp,ownSoundGivenUp,mediaBack,castOver" json:"cause,omitempty" required:"false"` //nolint:lll // one struct tag
		PageStarts int    `doc:"How many playbacks the page has asked for since it loaded, this one included" json:"pageStarts,omitempty" minimum:"0" required:"false"`                                                                                                                                                                                                                                                                                                                    //nolint:lll // one struct tag
		// HasGivenUpOwnPicture is the page's word that its player gave the film's own picture up as
		// unplayable on this device (D266), so the playback starts at its twin (D323 §2); the core
		// keeps it before it decides, whether or not the player's report reached it first.
		HasGivenUpOwnPicture bool `doc:"Whether the player gave the film's own picture up as unplayable here" json:"hasGivenUpOwnPicture,omitempty" required:"false"` //nolint:lll // one struct tag
		// IsWebAudioLate is the player's word that its device's sound through Web Audio plays later
		// than D436's bound, so a sound levelling raises plays from the film's ladder, whose sound
		// carries the raise; the player lowers a sound by the element's own volume (D436).
		IsWebAudioLate bool `doc:"Whether this device's sound through Web Audio plays later than D436's bound, so its player raises no sound itself" json:"isWebAudioLate,omitempty" required:"false"` //nolint:lll // one struct tag
		// NetworkKind is the kind of network the device's browser says it is on, which only it knows,
		// so the core applies the device's data cap for that kind (D493); absent, as a cast's receiver
		// sends none, plays uncapped (D489).
		NetworkKind string `doc:"The kind of network this device is on, as its browser says, whose data cap the core applies: wifi (a wired link too), mobile, or unknown where the browser does not say" enum:"wifi,mobile,unknown" json:"networkKind,omitempty" required:"false"` //nolint:lll // one struct tag
		// StartsAtMs is where the page starts the playback when it knows the place and the core does
		// not: where its video stood as it asks again, a place its person picked (D633). It is the
		// start's point, which its window chooses the chunk around (D628 §6), and the log says it, so
		// a playback asked for again says where it went on from. A film whose audio track was changed
		// three minutes in started again from its beginning, and the log said only
		// resumePositionMs=0 (staging, 2026-10-26).
		StartsAtMs *int64 `doc:"Where the page starts this playback, in ms, where it knows the place: the start's point, which its window chooses the chunk around; absent where it starts at the resume position" json:"startsAtMs,omitempty" minimum:"0" required:"false"` //nolint:lll // one struct tag
		StartWindowBody
	}
	ClientFacts
}

// StartPlaybackOutput is the decision (cut-a §6).
type StartPlaybackOutput struct {
	Body StartPlaybackOutputBody
}

// StartPlaybackOutputBody is the decision, and what the player starts with.
type StartPlaybackOutputBody struct {
	Delivery DeliveryKind `json:"delivery"`
	URL      string       `doc:"Where the bytes are: the file, or its ladder's master playlist" json:"url"`
	// Profile is, for a film converted, whether its own picture plays where it can (remux) or the
	// player cannot decode it (h264); absent for one played as it is.
	Profile string `enum:"remux,h264" json:"profile,omitempty"`
	// NotDirectReasons say why it is not played directly, to show on screen (D188).
	NotDirectReasons []string `enum:"container,videoCodec,audioCodec,audioTiming,bandwidth,dialogueBoost,soundRange,levellingRaise,audioTrack,userChoice" json:"notDirectReasons"` //nolint:lll // one struct tag
	// Subtitles are the file's text subtitle tracks, each extracted or on its way; a track's
	// URLs answer 425 until it is (D217 §6).
	Subtitles []SubtitleTrackBody `json:"subtitles"`
	// AudioTracks are the file's own audio tracks, by their place among them, which a person
	// chooses among (D230 §5).
	AudioTracks []AudioTrackBody `json:"audioTracks"`
	// StartingAudioStreamID is the audio track the playback starts with: the person's choice,
	// or the one a player starts with; absent when the file has no sound.
	StartingAudioStreamID int64 `json:"startingAudioStreamId,omitempty"`
	// Preferences are the person's choices for this file, which the player starts with.
	Preferences PlaybackPreferencesBody `json:"preferences"`
	// ResumePositionMs is where the player starts, without asking (D188): where the person
	// left the file, on a ladder the start of the chunk its window chose around that (D626, D628), or 0.
	ResumePositionMs int64 `json:"resumePositionMs"`
	// MediaToken names this playback in its reports; it grants nothing alone (D217 §2).
	MediaToken string `json:"mediaToken"`
	// PlaybackID is the number the core's log lines name this playback by, which a page's reports
	// carry so a report finds its playback in the log; unlike the token it grants nothing.
	PlaybackID int64 `json:"playbackId"`
	// SoundOffsetMs is how far the device asking moves its sound from its picture, later when
	// positive and earlier when negative: its person sets it there (changeMyDevice); 0 for none.
	SoundOffsetMs int64 `json:"soundOffsetMs" maximum:"2000" minimum:"-2000"`
	// FileSoundOffset is the file's own sound offset, which the player adds to the device's (D537).
	FileSoundOffset FileSoundOffsetBody `json:"fileSoundOffset"`
	// Levelling brings the starting track's sound, played as it is, to the level; each sound in
	// Tracks says its own, which a player levels the sound it hears by (D226).
	Levelling LevellingBody `json:"levelling"`
	// FileBitRateKbps is the file's own average bit rate, by which a player playing it as it is
	// measures its link from how fast its buffer grows (D247 §1); 0 when it is not known.
	FileBitRateKbps int64 `json:"fileBitRateKbps"`
	// DurationMs is how long the file plays, by which a player draws its times before its video
	// knows its own length; 0 before the file is probed.
	DurationMs int64 `json:"durationMs"`
	// TitleName is the name of the title the file is, which the player shows above the picture;
	// absent for a file filed as no title. Never the file's path: a viewer sees it too (D246 §3).
	TitleName string `json:"titleName,omitempty"`
	// OnLadder is the film's ladder and where on it the playback starts, its player moving along it
	// by itself (D260); absent for a film not cut yet, or one that cannot be, which plays as Delivery
	// says.
	OnLadder *LadderBody `json:"onLadder,omitempty"`
	// IsOriginalWaitingForTheLink is whether the film's own file, chosen, starts on its ladder
	// because the link its device last measured on this network is short of the file's rate: its
	// player moves to the original by itself once its link carries it (the owner, 2026-11-15).
	IsOriginalWaitingForTheLink bool `doc:"Whether the original file, chosen, starts on the ladder because the link remembered is short of its rate, to move to it once the link carries it" json:"isOriginalWaitingForTheLink,omitempty" required:"false"` //nolint:lll // one struct tag
	// Tracks are what the playback may play and what the file holds, each named original or
	// converted, and from what.
	Tracks TracksBody `json:"tracks"`
	// Plays is the title the file is and where it lives, which the Play page goes up to when no
	// page of the app is behind it (the owner, 2026-10-27); absent for a file filed as no title,
	// and to a Watch Together viewer, who sees none of the app (D246 §3).
	Plays *PlaysBody `json:"plays,omitempty"`
	// Segments are the typed ranges of the file's timeline its player acts on, in order: what it
	// offers to skip, and the credits, where it places the next episode's prompt (D82,
	// plans/media-segments.md). Of each type a person's correction stands where they set one.
	Segments []SegmentBody `json:"segments"`
}

// SegmentBody is one typed range of a file's timeline.
type SegmentBody struct {
	Type    string `enum:"intro,recap,preview,credits,commercial" json:"type"`
	StartMs int64  `json:"startMs" minimum:"0"`
	EndMs   int64  `json:"endMs" minimum:"0"`
}

// PlaysBody is the title a playback plays and where it lives: a film's page is its own, an
// episode's its series' at its place in the ordering its person watches in, an other video's its
// library's list.
type PlaysBody struct {
	ItemID    int64             `json:"itemId"`
	Kind      string            `enum:"film,episode,extra,other" json:"kind"`
	LibraryID int64             `doc:"A library its person reaches that covers its file's place, which a person goes back up to; absent for none" json:"libraryId,omitempty"` //nolint:lll // one struct tag
	Episode   *EpisodePlaceBody `doc:"An episode's series and place; absent for any other" json:"episode,omitempty"`
	// LibraryName is LibraryID's name, which the Play page's trail shows (D367 §8).
	LibraryName string `json:"libraryName,omitempty"`
	// FilmOfExtra is the film an extra belongs to, whose page playing it goes up to (D367 §2).
	FilmOfExtra *FilmOfExtraBody `json:"filmOfExtra,omitempty"`
}

// AudioTrackBody is one of a file's own audio tracks.
type AudioTrackBody struct {
	StreamID int64 `json:"streamId"`
	// AudioTrackIndex is its place among the file's audio tracks, as the sounds of its chunks
	// name it.
	AudioTrackIndex int    `json:"audioTrackIndex"`
	Language        string `doc:"BCP 47; empty when nothing names one" json:"language"`
	ContainerTitle  string `json:"containerTitle,omitempty"`
	Kind            string `enum:"plain,commentary,described" json:"kind"`
}

// DirectInput asks for a direct playback's bytes.
type DirectInput struct {
	MediaCredentials
	Token   string `doc:"The playback's media token" path:"token"`
	Range   string `header:"Range"`
	IfRange string `header:"If-Range"`
}

func (server *Server) registerPlayback() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "startPlayback", Method: http.MethodPost, Path: "/playback",
		Summary:    "Decide how a file plays on this client, and where its bytes are (cut-a §6)",
		Tags:       []string{tagPlayback},
		Extensions: callableBy(capabilitySignedInOrGuest),
	}, server.startPlayback)
	directResponses := map[string]*huma.Response{
		"200": {Description: "The file", Content: map[string]*huma.MediaType{"application/octet-stream": {}}},
		"206": {Description: "The range asked for"},
	}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getDirect", Method: http.MethodGet, Path: "/bytes/media/direct/{token}",
		Summary: "A file's own bytes, relayed from its node, honouring Range", Tags: []string{tagPlayback},
		Responses:  directResponses,
		Extensions: callableBy(capabilityMedia, schemeSession, schemeMedia, schemeMembership),
	}, server.getDirect)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "headDirect", Method: http.MethodHead, Path: "/bytes/media/direct/{token}",
		Summary: "What a file's own bytes would be, without them", Tags: []string{tagPlayback},
		Responses:  directResponses,
		Extensions: callableBy(capabilityMedia, schemeSession, schemeMedia, schemeMembership),
	}, server.headDirect)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getFileAvailability", Method: http.MethodGet, Path: "/files/{id}/availability",
		Summary:    "Whether a file can be read now, and if not why: what a player whose fetch failed asks (D241 §7)",
		Tags:       []string{tagPlayback},
		Extensions: callableBy(capabilitySignedIn),
	}, server.getFileAvailability)
	server.registerSubtitles()
	server.registerSubtitleFetch()
	server.registerChunks()
	server.registerUpNext()
	server.registerFileSegments()
	server.registerTrickplay()
}

// FileAvailabilityOutput is whether a file can be read now.
type FileAvailabilityOutput struct {
	Body struct {
		// Unavailable says why it cannot; absent when it can, and a failed fetch was a passing one.
		Unavailable *UnavailableBody `json:"unavailable,omitempty"`
	}
}

// FileAvailabilityInput asks whether a file can be read now, held while it cannot for up to
// WaitSeconds.
type FileAvailabilityInput struct {
	ItemInput
	WaitSeconds int `doc:"Hold the answer up to this long while the file cannot be read, and answer as soon as it can (D327 §3); 0 answers at once" maximum:"30" minimum:"0" query:"waitSeconds"` //nolint:lll // one struct tag
}

// getFileAvailability answers whether a file can be read now: a player whose fetch failed mid-play
// asks, and tells the viewer why, or tries again (D241 §7). Asked to wait, it holds the answer while
// the file's root is unavailable, its node asked whether it is back, and answers once it is.
func (server *Server) getFileAvailability(
	ctx context.Context, input *FileAvailabilityInput,
) (*FileAvailabilityOutput, error) {
	dependencies, _, err := server.requireSignedInReachingFile(ctx, input.Authorization, input.ID)
	if err != nil {
		return nil, err
	}
	unreadable, err := dependencies.Playback.AwaitReadable(ctx, input.ID,
		time.Duration(input.WaitSeconds)*time.Second)
	if err != nil {
		return nil, server.playbackError(ctx, "ask whether a file can be read", err)
	}
	output := &FileAvailabilityOutput{}
	output.Body.Unavailable = unavailableBody(unreadable, server.nodeNamer(ctx, dependencies))
	return output, nil
}

func (server *Server) startPlayback(ctx context.Context, input *StartPlaybackInput) (*StartPlaybackOutput, error) {
	dependencies, principal, err := server.requireSignedInOrGuest(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	times := startTimes{begun: dependencies.Clock.Now()}
	holder := playback.HolderOf(principal)
	if principal.IsGuestReceiver() {
		// A guest receiver plays its cast's film alone (D465 §2): the one handed it or played in the
		// cast since, or the one its cast's session plays.
		if !guestPlays(dependencies, principal, input.Body.FileID) {
			return nil, errGuestReceiver
		}
		holder.OnlyFileID = input.Body.FileID
	}
	request := playback.Request{
		FileID: input.Body.FileID, DeviceID: principal.DeviceID,
		PlayableFormats:   playableFormatsOf(input.Body.PlayableFormats),
		PreferredDelivery: decide.Delivery(input.Body.PreferredDelivery), ClientAddress: input.clientAddress,
		HasGivenUpOwnPicture: input.Body.HasGivenUpOwnPicture, IsWebAudioLate: input.Body.IsWebAudioLate,
		NetworkKind: auth.NetworkKind(input.Body.NetworkKind), IsAheadForUpNext: input.Body.Cause == causeUpNext,
		StartBehindMs: input.Body.StartBehindMs, StartAheadMs: input.Body.StartAheadMs,
		// The page's own place, where it knows one, is the start's point (D628 §6, D633).
		StartPointMs: input.Body.StartsAtMs,
	}
	started, err := dependencies.Playback.Start(ctx, holder, request)
	times.decided = dependencies.Clock.Now()
	who := []any{
		logKeyUserID, principal.UserID, logKeyDeviceID, principal.DeviceID, logKeyFileID, input.Body.FileID,
		logKeyUserAgent, input.userAgent, "over", input.over, "host", input.host, "clientAddress", input.clientAddress,
		"cause", input.Body.Cause, "pageStarts", input.Body.PageStarts, "isWebAudioLate", input.Body.IsWebAudioLate,
		"networkKind", input.Body.NetworkKind,
	}
	if input.Body.StartsAtMs != nil {
		who = append(who, "pageStartsAtMs", *input.Body.StartsAtMs)
	}
	if unreadable, isUnreadable := errors.AsType[*library.UnreadableError](err); isUnreadable {
		server.logPlaybackRefused(ctx, who, err)
		return nil, mediaUnreachable(unreadable, server.nodeNamer(ctx, dependencies))
	}
	if err != nil {
		server.logPlaybackRefused(ctx, who, err)
		// A start refused as a chunk is, every chunk from where it starts given up on, is answered as
		// the chunk's player would be: the film cannot be converted here, not a 500.
		return nil, server.chunksError(ctx, "start a playback", err)
	}
	// Said as the start's answer is ready, or fails, with how long its parts took.
	defer func() {
		server.logPlaybackStarted(ctx, append(who, times.attributes(dependencies.Clock.Now())...), started)
	}()
	output, work, err := server.namedOutput(ctx, dependencies, principal.Reach,
		library.Opened{FileID: input.Body.FileID, TitleID: input.Body.ItemID}, started)
	if err != nil {
		return nil, err
	}
	if output.Body.OnLadder != nil {
		playlistsBegun := dependencies.Clock.Now()
		output.Body.OnLadder.Playlists = startingPlaylists(ctx, dependencies, holder, started)
		times.playlists = dependencies.Clock.Now().Sub(playlistsBegun)
		times.hasPlaylists = true
	}
	if output.Body.Plays, err = server.playsBody(ctx, dependencies, principal.UserID, work); err != nil {
		return nil, err
	}
	return output, nil
}

// startTimes are when a start's handler began, by the sanctioned clock, once its caller was known,
// and when its decision was made, and how long its starting playlists took to write, where it
// wrote them: a start's wait was told only by its player (the owner, 2026-12-06, "measure where the
// time goes").
type startTimes struct {
	begun, decided time.Time
	playlists      time.Duration
	hasPlaylists   bool
}

// attributes are a start's times for its log line, at now: the whole handler's (tookMs), its
// decision's (decideMs) and, on a film's ladder, its starting playlists' (playlistsMs).
func (times startTimes) attributes(now time.Time) []any {
	attributes := []any{
		"tookMs", now.Sub(times.begun).Milliseconds(), "decideMs", times.decided.Sub(times.begun).Milliseconds(),
	}
	if times.hasPlaylists {
		attributes = append(attributes, "playlistsMs", times.playlists.Milliseconds())
	}
	return attributes
}

// startingPlaylists are the playlists a playback started on its film's ladder loads first (D502 §3):
// its master playlist, written as GET …/master.m3u8 writes it, keeping what that keeps, and the
// playlists of the quality and the sound it starts on, each at the path its player would ask for it.
// None while the film has no grid, which its read-through is asked for meanwhile, nor where one
// cannot be written: its player asks for them itself, and meets the error there as it did.
func startingPlaylists(
	ctx context.Context, dependencies *Dependencies, holder playback.Holder, started playback.Started,
) *StartingPlaylistsBody {
	chunked, err := dependencies.Playback.ChunksOf(ctx, started.Token, holder)
	if err != nil {
		return nil
	}
	master, err := keptMasterPlaylist(ctx, dependencies, started.Token, holder, chunked)
	if err != nil {
		return nil
	}
	// The streams' playlists follow what the master's playback keeps: its grid and its sounds' levelling.
	if chunked, err = dependencies.Playback.ChunksOf(ctx, started.Token, holder); err != nil {
		return nil
	}
	base := Prefix + "/bytes/media/chunks/" + started.Token + "/"
	streamPlaylist := func(streamName string) (PlaylistBody, error) {
		text, streamErr := dependencies.Chunks.MediaPlaylist(ctx, chunked, streamName)
		if streamErr != nil {
			return PlaylistBody{}, fmt.Errorf("write a stream's playlist: %w", streamErr)
		}
		return PlaylistBody{URL: base + streamName + "/" + streamPlaylistName, Text: text}, nil
	}
	picture, err := streamPlaylist(started.OnLadder.StreamName)
	if err != nil {
		return nil
	}
	playlists := &StartingPlaylistsBody{Master: PlaylistBody{URL: base + "master.m3u8", Text: master}, Picture: picture}
	if started.OnLadder.SoundStreamName != "" {
		sound, soundErr := streamPlaylist(started.OnLadder.SoundStreamName)
		if soundErr != nil {
			return nil
		}
		playlists.Sound = &sound
	}
	return playlists
}

// namedOutput is a playback started, as the API says it, with the name of the title it plays, and
// what the file is.
func (server *Server) namedOutput(
	ctx context.Context, dependencies *Dependencies, reach auth.Reach, opened library.Opened, started playback.Started,
) (*StartPlaybackOutput, library.FileWork, error) {
	fileID := opened.FileID
	work, err := dependencies.Browser.WorkOfFile(ctx, reach, opened)
	if err != nil {
		return nil, library.FileWork{}, server.libraryError(ctx, "read what a playback plays", err)
	}
	output := startedOutput(started)
	output.Body.TitleName = work.Name
	output.Body.DurationMs = work.DurationMs
	if output.Body.Segments, err = segmentBodies(ctx, dependencies, fileID); err != nil {
		return nil, library.FileWork{}, server.libraryError(ctx, "read the segments of what a playback plays", err)
	}
	return output, work, nil
}

// segmentBodies are a file's segments as its player acts on them: an episode boundary and a range of no
// known type are not yet (media-segments.md), so it is not sent them.
func segmentBodies(ctx context.Context, dependencies *Dependencies, fileID int64) ([]SegmentBody, error) {
	segments, err := dependencies.Browser.SegmentsOfFile(ctx, fileID)
	if err != nil {
		return nil, fmt.Errorf("the segments of a playback: %w", err)
	}
	bodies := make([]SegmentBody, 0, len(segments))
	for _, segment := range segments {
		switch segment.Type {
		case library.SegmentIntro, library.SegmentRecap, library.SegmentPreview, library.SegmentCredits,
			library.SegmentCommercial:
			bodies = append(bodies,
				SegmentBody{Type: string(segment.Type), StartMs: segment.StartMs, EndMs: segment.EndMs})
		case library.SegmentUnknown, library.SegmentEpisodeBoundary:
		}
	}
	return bodies, nil
}

// playsBody is the title work is and where it lives, an episode's place as userID sees it; nil for a
// file filed as no title.
func (server *Server) playsBody(
	ctx context.Context, dependencies *Dependencies, userID int64, work library.FileWork,
) (*PlaysBody, error) {
	if work.TitleID == 0 {
		return nil, nil //nolint:nilnil // no title is an answer, not an error
	}
	place, err := dependencies.Browser.EpisodePlaceOf(ctx, userID, work.TitleID)
	if err != nil {
		return nil, server.libraryError(ctx, "read where a playback's episode is", err)
	}
	plays := &PlaysBody{
		ItemID: work.TitleID, Kind: saidKind(work.TitleKind), LibraryID: work.LibraryID, LibraryName: work.LibraryName,
		Episode: episodePlaceBody(place),
	}
	if work.TitleKind == library.TitleKindExtra {
		whereabouts, err := dependencies.Browser.Whereabouts(ctx, auth.EveryLibrary(), work.TitleID, true)
		if err != nil {
			return nil, server.libraryError(ctx, "read the film a playback's extra belongs to", err)
		}
		plays.FilmOfExtra = filmOfExtraBody(whereabouts.FilmOfExtra)
	}
	return plays, nil
}

// logPlaybackStarted says a playback started: whose, which file, and how it is delivered and why,
// so a film that will not play says what was chosen for it (staging, 2026-10-06). The playback's
// token is a credential to its bytes, so it is never logged.
func (server *Server) logPlaybackStarted(ctx context.Context, who []any, started playback.Started) {
	reasons := make([]string, 0, len(started.Decision.NotDirectReasons))
	for _, each := range started.Decision.NotDirectReasons {
		reasons = append(reasons, string(each))
	}
	server.logger.InfoContext(ctx, "a playback started", append(append(who, slogx.EventKey, "playbackStarted",
		logKeyPlaybackID, started.PlaybackID,
		"delivery", deliveryOf(started), "decidedDelivery", string(started.Decision.Delivery),
		"profile", string(started.Decision.Profile), "notDirectReasons", reasons),
		append(ladderStart(started),
			"resumePositionMs", started.ResumePositionMs, "isDialogueBoostOn", started.Preferences.IsDialogueBoostOn,
			"isLevellingOn", started.Preferences.IsLevellingOn, "soundOffsetMs", started.SoundOffsetMs,
			"dataCapKbps", started.DataCapKbps,
			"startsOnLadderKbps", startsOnLadderKbps(started), "startsAtSteadiness", started.Steadiness,
			"rememberedLinkKbps", started.RememberedLink.Kbps,
			"rememberedLinkLogSpread", started.RememberedLink.LogSpread,
			"rememberedLinkAgeMs", started.RememberedLink.AgeMs,
			"rememberedLinkSamples", started.RememberedLink.CountsAsSamples,
			"notOnLadderBecause", started.NotOnLadderBecause,
			"isOriginalWaitingForTheLink", started.IsOriginalWaitingForTheLink)...)...)
}

// ladderDelivery is how a playback started on its film's ladder is delivered, as its log line says
// it: from its chunks, whatever its decision was (D368 §5).
const ladderDelivery = "ladder"

// deliveryOf is how a playback is delivered, as its log line says it: from its film's ladder when it
// starts on it, a film its device plays as it is too, which its decision calls direct; else as its
// decision says (D368 §5).
func deliveryOf(started playback.Started) string {
	if started.OnLadder != nil {
		return ladderDelivery
	}
	return string(started.Decision.Delivery)
}

// logPlaybackRefused says a playback was refused, with why.
func (server *Server) logPlaybackRefused(ctx context.Context, who []any, err error) {
	server.logger.Log(ctx, playbackRefusedLevel(err), "a playback was refused",
		append(who, slogx.EventKey, "playbackRefused", "err", err)...)
}

// playbackRefusedLevel is the level a refused start is logged at: warn when the refusal says the
// install cannot do its work, its media unreachable, its node silent, its disk full, its machine too
// slow to convert or FFmpeg failing the same way each time, which an admin must see; info for an
// ordinary refusal, a file that is not there or that cannot be converted anywhere (it has no
// picture, or nothing to cut it by), as for the file, not the install.
func playbackRefusedLevel(err error) slog.Level {
	var unreadable *library.UnreadableError
	if errors.As(err, &unreadable) || errors.Is(err, nodes.ErrNodeSilent) || errors.Is(err, chunks.ErrDiskFull) ||
		errors.Is(err, playback.ErrTooSlowToConvert) || errors.Is(err, chunks.ErrCannotBeMade) {
		return slog.LevelWarn
	}
	return slog.LevelInfo
}

// startedOutput is a playback started, as the API says it.
func startedOutput(started playback.Started) *StartPlaybackOutput {
	output := &StartPlaybackOutput{}
	output.Body.Delivery = DeliveryKind(started.Decision.Delivery)
	output.Body.Profile = string(started.Decision.Profile)
	output.Body.NotDirectReasons = make([]string, 0, len(started.Decision.NotDirectReasons))
	for _, reason := range started.Decision.NotDirectReasons {
		output.Body.NotDirectReasons = append(output.Body.NotDirectReasons, string(reason))
	}
	output.Body.URL = Prefix + "/bytes/media/direct/" + started.Token
	if started.OnLadder != nil {
		// Its player waits for the chunks it asks for itself: a start does not say whether they are made.
		output.Body.OnLadder = ladderBody(
			started.Token, *started.OnLadder, false, started.Steadiness, started.RememberedLink)
		output.Body.OnLadder.IsStartHeldByNodeSpeed = started.OnLadder.StartBound == chunks.StartBoundNodeSpeed
		// A film converted plays from its ladder, the one way to convert it (D344 §1).
		if started.Decision.Delivery == decide.HLS {
			output.Body.URL = output.Body.OnLadder.URL
		}
	}
	output.Body.FileBitRateKbps = started.FileBitRateBps / 1000
	output.Body.IsOriginalWaitingForTheLink = started.IsOriginalWaitingForTheLink
	output.Body.Subtitles = subtitleTracks(started)
	output.Body.AudioTracks = make([]AudioTrackBody, 0, len(started.AudioTracks))
	for _, track := range started.AudioTracks {
		output.Body.AudioTracks = append(output.Body.AudioTracks, AudioTrackBody{
			StreamID: track.StreamID, AudioTrackIndex: track.AudioTrackIndex, Language: track.Language,
			ContainerTitle: track.ContainerTitle, Kind: string(track.Kind),
		})
	}
	if started.StartingAudio != nil {
		output.Body.StartingAudioStreamID = started.StartingAudio.StreamID
	}
	output.Body.Preferences = playbackPreferencesBody(started.Preferences)
	output.Body.Preferences.SoundRange = string(started.SoundRange)
	output.Body.ResumePositionMs = started.ResumePositionMs
	output.Body.MediaToken = started.Token
	output.Body.PlaybackID = started.PlaybackID
	output.Body.SoundOffsetMs = started.SoundOffsetMs
	fileOffset := started.Preferences.SoundOffset
	output.Body.FileSoundOffset = FileSoundOffsetBody{
		SoundOffsetMs: fileOffset.Ms(), EveryonesMs: fileOffset.EveryonesMs, OwnMs: fileOffset.OwnMs,
	}
	output.Body.Levelling = levellingBody(started.Levelling)
	output.Body.Tracks = tracksBody(started.Tracks)
	return output
}

// relayDirect relays a file's bytes from its node: the core never opens a media file (D193 §1). A
// node that answers that the file is not at the place read, or is not the one named (D100), has the
// read go on to the next place its holder reaches, which the plays after it read first, until a scan
// sees it there again (D363 §8); with no other place, the file is no longer there as it was. The
// first read of a playback its node answers with bytes is logged, with how long the node took to
// answer and where the read started (directFirstByte): a direct start's wait was told only by its
// player (the owner, 2026-12-06, "measure where the time goes").
func (server *Server) relayDirect(
	ctx context.Context, method string, input *DirectInput,
) (*huma.StreamResponse, error) {
	dependencies, holder, err := server.mediaHolder(ctx, input.MediaCredentials)
	if err != nil {
		return nil, err
	}
	header := http.Header{}
	if input.Range != "" {
		header.Set("Range", input.Range)
	}
	if input.IfRange != "" {
		header.Set("If-Range", input.IfRange)
	}
	tried := map[string]bool{}
	for {
		source, err := dependencies.Playback.DirectSource(ctx, input.Token, holder)
		if err != nil {
			return nil, server.playbackError(ctx, "find a playback's bytes", err)
		}
		place := fmt.Sprintf("%d:%s", source.NodeID, source.PlacePath)
		if tried[place] {
			return nil, fileNotThere()
		}
		tried[place] = true
		askedAt := dependencies.Clock.Now()
		answer, err := server.relay(ctx, dependencies, relayRequest{method, source, header, cacheNeverPrivately},
			func(status int) error {
				if status == http.StatusNotFound || status == http.StatusConflict {
					return &notThereError{status: status}
				}
				server.logger.WarnContext(ctx, "a node refused a direct read", slogx.EventKey, eventNodeReadRefused,
					"nodeStatus", status, "nodeId", source.NodeID, logKeyFileID, source.Playback.FileID,
					logKeyPlaybackID, source.Playback.PlaybackID)
				return fileNotThere()
			})
		notThere, isNotThere := errors.AsType[*notThereError](err)
		if !isNotThere {
			if err == nil && dependencies.Playback.FirstDirectAnswer(input.Token) {
				server.logDirectFirstByte(ctx, source, input.Range, dependencies.Clock.Now().Sub(askedAt))
			}
			return answer, err
		}
		dependencies.Playback.NotThere(ctx, source, notThere.Error())
		server.logger.InfoContext(ctx, "a direct read found its file not at a place; it tries the next it may",
			slogx.EventKey, "directReadPlaceMissed",
			logKeyPlaybackID, source.Playback.PlaybackID, logKeyFileID, source.Playback.FileID, "nodeId", source.NodeID,
			"nodeStatus", notThere.status)
		server.logger.DebugContext(ctx, "the place a direct read found its file not at",
			slogx.EventKey, "directReadPlaceMissed",
			logKeyPlaybackID, source.Playback.PlaybackID, logKeyFileID, source.Playback.FileID, "nodeId", source.NodeID,
			"path", string(source.PlacePath))
	}
}

// logDirectFirstByte says a direct playback's node answered its first read with bytes, after took,
// and the byte the read's Range started at, where it named one.
func (server *Server) logDirectFirstByte(ctx context.Context, source playback.Source, byteRange string,
	took time.Duration,
) {
	attributes := []any{
		slogx.EventKey, "directFirstByte", logKeyPlaybackID, source.Playback.PlaybackID,
		logKeyFileID, source.Playback.FileID, "nodeId", source.NodeID, "tookMs", took.Milliseconds(),
	}
	if offset, isRanged := rangeOffset(byteRange); isRanged {
		attributes = append(attributes, "rangeStart", offset)
	}
	server.logger.InfoContext(ctx, "a direct playback's node answered its first read", attributes...)
}

// relayRequest is one request a relay makes of a node's byte socket, and how its answer is cached.
type relayRequest struct {
	method       string
	source       playback.Source
	header       http.Header
	cacheControl string
}

// nodeReadError is a read from a node's byte socket that failed. One whose client went away first,
// as a player abandons a segment when it seeks, failed only in the asking: it is no silent node,
// which a 503 and the log said it was (the owner's log, 2026-10-05). A node that did not answer is
// logged with why, which the 503's log line does not say, and with the node, the playback and its
// file, where the read started, and how long it was waited for (the logging audit of 2026-12-01, A8).
func (server *Server) nodeReadError(ctx context.Context, request relayRequest, elapsed time.Duration, err error) error {
	if ctx.Err() == nil && errors.Is(err, nodes.ErrNodeSilent) {
		source := request.source
		attributes := []any{
			slogx.EventKey, "nodeReadUnanswered", "nodeId", source.NodeID, logKeyFileID, source.Playback.FileID,
			logKeyPlaybackID, source.Playback.PlaybackID, "elapsedMs", elapsed.Milliseconds(), "err", err,
		}
		if offset, isRanged := rangeOffset(request.header.Get("Range")); isRanged {
			attributes = append(attributes, "offset", offset)
		}
		server.logger.WarnContext(ctx, "a node did not answer a read of its bytes", attributes...)
		failure := newError(http.StatusServiceUnavailable, CodeNodeSilent,
			"the node that holds this file is not answering")
		failure.ErrorBody.Error.FailedHop = HopNode
		return failure
	}
	return server.logInternalError(ctx, "read from the node", err)
}

// rangeOffset is the byte a read's Range header starts at, "bytes=N-" or "bytes=N-M", and whether it
// names one: a suffix range, from the end, or several, name none.
func rangeOffset(header string) (int64, bool) {
	first, isBytes := strings.CutPrefix(header, "bytes=")
	if !isBytes || strings.Contains(first, ",") {
		return 0, false
	}
	start, _, _ := strings.Cut(first, "-")
	offset, err := strconv.ParseInt(start, 10, 64)
	return offset, err == nil && offset >= 0
}

// relay streams what a node's byte socket answers, or the refusal when it answers anything but
// the bytes or a range of them.
func (server *Server) relay(
	ctx context.Context, dependencies *Dependencies, request relayRequest, refuse func(status int) error,
) (*huma.StreamResponse, error) {
	source := request.source
	askedAt := dependencies.Clock.Now()
	//nolint:bodyclose // closed by the stream below, or on refusal
	answer, err := dependencies.NodeBytes.Do(ctx, source.NodeID, request.method, source.Target, request.header)
	if stalled, isStalled := errors.AsType[*nodes.StalledRootError](err); isStalled {
		// Its root's disk does not answer: the root is unavailable now, and the player told so (D241 §7).
		server.logger.WarnContext(ctx, "a read of a node's bytes was refused: its root's disk does not answer",
			slogx.EventKey, eventNodeReadRefused, "nodeStatus", "rootStalled", "nodeId", source.NodeID,
			logKeyFileID, source.Playback.FileID, logKeyPlaybackID, source.Playback.PlaybackID,
			"rootId", stalled.RootID, "stalledSince", stalled.Since)
		return nil, mediaUnreachable(&library.UnreadableError{Unreadable: library.Unreadable{
			Reason: library.RootMissing, NodeID: stalled.NodeID, Path: stalled.RootPath, Since: stalled.Since,
		}}, server.nodeNamer(ctx, dependencies))
	}
	if err != nil {
		return nil, server.nodeReadError(ctx, request, dependencies.Clock.Now().Sub(askedAt), err)
	}
	switch answer.StatusCode {
	case http.StatusOK, http.StatusPartialContent, http.StatusRequestedRangeNotSatisfiable:
	default:
		_ = answer.Body.Close() //nolint:errcheck // the answer is refused, unread
		return nil, refuse(answer.StatusCode)
	}
	return &huma.StreamResponse{Body: func(stream huma.Context) {
		defer func() { _ = answer.Body.Close() }() //nolint:errcheck // read-only
		stream.SetHeader("Content-Type", source.ContentType)
		for _, name := range []string{"Content-Length", "Content-Range", "Accept-Ranges", "ETag", "Last-Modified"} {
			if value := answer.Header.Get(name); value != "" {
				stream.SetHeader(name, value)
			}
		}
		stream.SetHeader("Cache-Control", request.cacheControl)
		stream.SetStatus(answer.StatusCode)
		// A player that stops reading ends the copy, which is no failure; one that broke off on the node's
		// side, the player left with less than it was promised, is logged (the logging drill of 2026-12-01).
		toPlayer := &playerWriter{writer: stream.BodyWriter()}
		copied, err := io.Copy(toPlayer, answer.Body)
		if err != nil && !toPlayer.hasFailed && ctx.Err() == nil {
			server.logger.InfoContext(ctx, "a relay of a node's bytes broke off", slogx.EventKey, eventNodeReadBroke,
				"nodeId", source.NodeID, logKeyFileID, source.Playback.FileID, logKeyPlaybackID,
				source.Playback.PlaybackID, "bytes", copied,
				"elapsedMs", dependencies.Clock.Now().Sub(askedAt).Milliseconds(), "err", err)
		}
	}}, nil
}

// slogx.EventKey's values for a relay's read of a node's bytes that the node refused, and one that
// broke off as it was copied.
const (
	eventNodeReadRefused = "nodeReadRefused"
	eventNodeReadBroke   = "nodeReadBroke"
)

// playerWriter is what a relay writes to its player, noting whether a write failed: the player gone.
type playerWriter struct {
	writer    io.Writer
	hasFailed bool
}

func (player *playerWriter) Write(data []byte) (int, error) {
	written, err := player.writer.Write(data)
	if err != nil {
		player.hasFailed = true
	}
	return written, err //nolint:wrapcheck // io.Copy's writer, its error as it is
}

func playableFormatsOf(body PlayableFormatsBody) decide.PlayableFormats {
	return decide.PlayableFormats{
		VideoCodecs:     convertNames[decide.Video](body.VideoCodecs),
		AudioCodecs:     convertNames[decide.Audio](body.AudioCodecs),
		SubtitleFormats: convertNames[decide.Subtitle](body.SubtitleFormats),
		Containers:      convertNames[decide.Container](body.Containers),
	}
}

func convertNames[T ~string](listed []string) []T {
	converted := make([]T, 0, len(listed))
	for _, name := range listed {
		converted = append(converted, T(name))
	}
	return converted
}

// getDirect answers GET /bytes/media/direct/{token}: a file's own bytes, relayed from its node.
func (server *Server) getDirect(ctx context.Context, input *DirectInput) (*huma.StreamResponse, error) {
	return server.relayDirect(ctx, http.MethodGet, input)
}

// headDirect answers HEAD /bytes/media/direct/{token}: the headers a GET would send.
func (server *Server) headDirect(ctx context.Context, input *DirectInput) (*huma.StreamResponse, error) {
	return server.relayDirect(ctx, http.MethodHead, input)
}
