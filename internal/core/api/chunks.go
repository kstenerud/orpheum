// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// ChunksMasterInput asks for the master playlist of a playback's film cut into chunks.
type ChunksMasterInput struct {
	MediaCredentials
	Token string `doc:"The playback's media token" path:"token"`
}

// ChunkFileInput asks for one file of one stream of a playback's film cut into chunks.
type ChunkFileInput struct {
	MediaCredentials
	Token      string `doc:"The playback's media token" path:"token"`
	StreamName string `doc:"picture, a quality such as q1200k480p, or a sound such as sound0-96k or sound0-boost-96k" path:"streamName"` //nolint:lll // one struct tag
	FileName   string `doc:"stream.m3u8, init.mp4 or a chunk, NNNNN.m4s" path:"fileName"`
	// IsSought is the player saying it loads where a seek took it, its person's or its group's, never
	// a catch-up's: a run starts there sooner (D284 §2).
	IsSought bool `doc:"The player loads where a seek took it (D284 §2)" header:"Orpheum-Sought" required:"false"`
	// Range asks for part of an init or a chunk, which its node has whole before it is served: a client
	// over WebRTC fetches a large chunk in parts over several of its connections (D613).
	Range string `doc:"Part of an init or a chunk, bytes=N-M (D613)" header:"Range" required:"false"`
}

// streamPlaylistName is the name of a stream's playlist, which the core writes itself.
const streamPlaylistName = "stream.m3u8"

// chunkAskEvery is how often a request held for a chunk its node has not made asks the node again
// when the node says nothing of making it (chunks.md §3; the owner, 2026-12-06): under a tenth of a chunk, so a chunk
// whose notice was lost is relayed soon after it is made. How long it is held is chunkHoldSeconds, by
// default not at all: hls.js counts a hold as the chunk's download, and on a held chunk took a link
// of megabits for one of kilobits (D250 §5).
const chunkAskEvery = 250 * time.Millisecond

// chunkHoldLongest is the longest a request is held for a chunk not made yet: chunkHoldSeconds's most,
// an AirPlay grant's hold (airPlayHold), and a player's wait for a chunk being made (headChunkFile,
// D625 §2). A player over WebRTC hears from a request at least this often (silentAtMostMs).
const chunkHoldLongest = 30 * time.Second

func (server *Server) registerChunks() {
	responses := map[string]*huma.Response{
		"200": {Description: "A playlist, an init or a chunk", Content: map[string]*huma.MediaType{
			"application/vnd.apple.mpegurl": {}, "video/iso.segment": {}, "video/mp4": {},
		}},
		"206": {Description: "The part of an init or a chunk its Range asked for (D613)"},
		"404": {Description: "A stream the playback is not offered, or a file a stream has no place for"},
		"425": {Description: "Not made yet: the film is being read for where it can be cut, or the chunk is " +
			"being made; ask again after Retry-After"},
		"507": {Description: "diskFull: the machine's disk is too full to prepare the chunk, and an admin is told " +
			"(D543); an ask after it has room again is made"},
	}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getChunksMasterPlaylist", Method: http.MethodGet,
		Path:    "/bytes/media/chunks/{token}/master.m3u8",
		Summary: "The master playlist of a playback's film cut into chunks at each quality (D247 §10)",
		Tags:    []string{tagPlayback}, Responses: responses,
		Extensions: callableBy(capabilityMedia, schemeSession, schemeMedia, schemeMembership),
	}, server.getChunksMasterPlaylist)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getChunkFile", Method: http.MethodGet,
		Path: "/bytes/media/chunks/{token}/{streamName}/{fileName}",
		Summary: "One stream's playlist, or its init or a chunk, relayed from the film's node and made " +
			"there when first asked for (D247 §10)",
		Tags: []string{tagPlayback}, Responses: responses,
		Extensions: callableBy(capabilityMedia, schemeSession, schemeMedia, schemeMembership),
	}, server.getChunkFile)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "headChunkFile", Method: http.MethodHead,
		Path: "/bytes/media/chunks/{token}/{streamName}/{fileName}",
		Summary: "What a GET of one stream's init or chunk would send, without it, held while its node makes " +
			"it, for up to 30 s, then 425: a player's wait beside the quick 425 of its GET (D625 §2)",
		Tags: []string{tagPlayback}, Responses: responses,
		Extensions: callableBy(capabilityMedia, schemeSession, schemeMedia, schemeMembership),
	}, server.headChunkFile)
}

// chunksPlayback is the playback a media token refers to, for its film's chunks: the holder the HLS
// route accepts, a Watch Together viewer of the film among them.
func (server *Server) chunksPlayback(
	ctx context.Context, credentials MediaCredentials, token string,
) (*Dependencies, chunks.Playback, error) {
	dependencies, holder, err := server.mediaHolder(ctx, credentials)
	if err != nil {
		return nil, chunks.Playback{}, err
	}
	chunked, err := dependencies.Playback.ChunksOf(ctx, token, holder)
	if err != nil {
		return nil, chunks.Playback{}, server.playbackError(ctx, "find a playback's chunks", err)
	}
	return dependencies, chunked, nil
}

// getChunksMasterPlaylist answers GET /bytes/media/chunks/{token}/master.m3u8. While the film has no
// grid it is read through, and the player is told to ask again (425); a playback first offered its
// film cut on time keeps it so (D269 §3), and one first offered its sounds unlevelled keeps them so.
func (server *Server) getChunksMasterPlaylist(
	ctx context.Context, input *ChunksMasterInput,
) (*huma.StreamResponse, error) {
	dependencies, holder, err := server.mediaHolder(ctx, input.MediaCredentials)
	if err != nil {
		return nil, err
	}
	return server.masterPlaylistOf(ctx, dependencies, input.Token, holder, masterAsked{})
}

// masterAsked is how a master playlist is asked for: how long it is held for its film's grid (hold),
// and the playback as the player asking plays it (asPlayed), nil for as the playback's own player
// does.
type masterAsked struct {
	hold     time.Duration
	asPlayed func(chunks.Playback) chunks.Playback
}

// masterPlaylistOf is the master playlist of the playback token names, as holder holds it and the
// player asking plays it (masterAsked). While the film has no grid it is read through, and asked
// again every chunkAskEvery for up to its hold, after which the player is told to ask again (425): a
// hold of 0 tells it at once, as hls.js is told, which honours the 425; an AirPlay receiver does not,
// and is held (airplay.md, the 2026-11-12 findings).
func (server *Server) masterPlaylistOf(
	ctx context.Context, dependencies *Dependencies, token string, holder playback.Holder, asked masterAsked,
) (*huma.StreamResponse, error) {
	giveUpAt := dependencies.Clock.Now().Add(asked.hold)
	for {
		chunked, err := dependencies.Playback.ChunksOf(ctx, token, holder)
		if err != nil {
			return nil, server.playbackError(ctx, "find a playback's chunks", err)
		}
		if asked.asPlayed != nil {
			chunked = asked.asPlayed(chunked)
		}
		text, err := keptMasterPlaylist(ctx, dependencies, token, holder, chunked)
		if errors.Is(err, chunks.ErrNoGrid) && dependencies.Clock.Now().Before(giveUpAt) &&
			dependencies.Clock.Sleep(ctx, chunkAskEvery) == nil {
			continue
		}
		if err != nil {
			return nil, server.chunksError(ctx, "write a master playlist of chunks", err)
		}
		return playlistResponse(text), nil
	}
}

// keptMasterPlaylist is the master playlist of chunked, the playback token names, with what the
// playback keeps of it from then on: its ladder, the grid it began on and its sounds unlevelled.
// ErrNoGrid while the film has no grid, as chunks.Service.MasterPlaylist says.
func keptMasterPlaylist(
	ctx context.Context, dependencies *Dependencies, token string, holder playback.Holder, chunked chunks.Playback,
) (string, error) {
	text, kept, err := dependencies.Chunks.MasterPlaylist(ctx, chunked)
	if err != nil {
		return "", fmt.Errorf("write a master playlist: %w", err)
	}
	ladder, err := dependencies.Chunks.Ladder(ctx, chunked)
	if err != nil {
		return "", fmt.Errorf("find a playback's ladder: %w", err)
	}
	dependencies.Playback.KeepLadder(token, ladder)
	if kept != chunked.Kept() {
		// The playback keeps the grid it began on, though a read-through finds the film's keyframes
		// before it ends (D269 §3), and its sounds unlevelled, though the loudness is measured.
		dependencies.Playback.Keep(token, holder, kept)
	}
	return text, nil
}

// getChunkFile answers GET /bytes/media/chunks/{token}/{streamName}/{fileName}: a stream's playlist,
// which the core writes, or its init or a chunk, relayed from the film's node and waited for while
// it is made (relayChunkFile).
func (server *Server) getChunkFile(ctx context.Context, input *ChunkFileInput) (*huma.StreamResponse, error) {
	dependencies, chunked, err := server.chunksPlayback(ctx, input.MediaCredentials, input.Token)
	if err != nil {
		return nil, err
	}
	asked := chunkFileAsked{
		streamName: input.StreamName, fileName: input.FileName, isSought: input.IsSought, byteRange: input.Range,
	}
	return server.chunkFileOf(ctx, dependencies, input.Token, chunked, asked, 0)
}

// headChunkFile answers HEAD /bytes/media/chunks/{token}/{streamName}/{fileName}: the head a GET would
// send, held while the init or chunk is made, for up to chunkHoldLongest, then 425. It is a player's
// wait for a chunk its GET was answered 425 for, so it asks again as soon as the chunk is made, not on
// a timer, and the wait is apart from the GET, which hls.js would count as the chunk's download
// (D625 §2, D250 §5).
func (server *Server) headChunkFile(ctx context.Context, input *ChunkFileInput) (*huma.StreamResponse, error) {
	dependencies, chunked, err := server.chunksPlayback(ctx, input.MediaCredentials, input.Token)
	if err != nil {
		return nil, err
	}
	asked := chunkFileAsked{
		streamName: input.StreamName, fileName: input.FileName, isSought: input.IsSought, byteRange: input.Range,
		isHead: true,
	}
	return server.chunkFileOf(ctx, dependencies, input.Token, chunked, asked, chunkHoldLongest)
}

// chunkFileAsked is the file of a playback's chunks a request asks for: its stream, its name,
// whether the player loads where a seek took it, the part of it asked for, its Range, empty for
// the whole (D613), and whether only its head is, a wait for it being made (D625 §2).
type chunkFileAsked struct {
	streamName, fileName string
	isSought, isHead     bool
	byteRange            string
}

// chunkFileOf is the file asked of the playback token names: a stream's playlist, which the core
// writes, or its init or a chunk, relayed from the film's node and waited for while it is made, for
// chunkHoldSeconds or holdAtLeast, whichever is longer (relayChunkFile).
func (server *Server) chunkFileOf(
	ctx context.Context, dependencies *Dependencies, token string, chunked chunks.Playback, asked chunkFileAsked,
	holdAtLeast time.Duration,
) (*huma.StreamResponse, error) {
	if asked.fileName == streamPlaylistName {
		text, playlistErr := dependencies.Chunks.MediaPlaylist(ctx, chunked, asked.streamName)
		if playlistErr != nil {
			return nil, server.chunksError(ctx, "write a stream's playlist of chunks", playlistErr)
		}
		return playlistResponse(text), nil
	}
	file, err := dependencies.Chunks.StoreFileOf(ctx, chunked, asked.streamName, asked.fileName)
	if err != nil {
		return nil, server.chunksError(ctx, "find a chunk", err)
	}
	if asked.isSought {
		file = file.AsSought()
	}
	// Its player waits for it, by its GET or its HEAD, as long as this request is held: a chunk behind
	// where its stream is wanted from is wanted while it does (playback.Service.Awaits).
	endWait := dependencies.Playback.Awaits(token, file)
	defer endWait()
	// A head is no fetch of it: the GET that follows its wait is (playback.Service.Fetched).
	isFirstOfPlayback := !asked.isHead && dependencies.Playback.Fetched(token, file)
	if sound, hasSound := dependencies.Playback.SoundOf(token); hasSound && !file.IsSound() {
		if err = dependencies.Chunks.WantAlongside(ctx, file, sound); err != nil {
			return nil, server.chunksError(ctx, "have a jump's sound made with its picture", err)
		}
	}
	return server.relayChunkFile(ctx, dependencies, file, chunkRelay{
		token: token, byteRange: asked.byteRange, holdAtLeast: holdAtLeast, isFirstOfPlayback: isFirstOfPlayback,
		isHead: asked.isHead,
	})
}

// chunkRelay is how a store's file is relayed: the media token of the playback asking, whose ceiling
// a move down answers with; the part of it asked for, none for all of it; how long
// it is held at least while it is not made yet; and whether it is the first of its kind its playback
// asked for (playback.Service.Fetched), whose wait is logged whatever it was; and whether only its
// head is relayed, a player's wait for it being made (headChunkFile).
type chunkRelay struct {
	token                     string
	byteRange                 string
	holdAtLeast               time.Duration
	isFirstOfPlayback, isHead bool
}

// method is the method its node is asked by: a head's for a head, the file's otherwise.
func (relaying chunkRelay) method() string {
	if relaying.isHead {
		return http.MethodHead
	}
	return http.MethodGet
}

// waitFrom is the relay's wait, begun at askedAt, to log; hasLooked, whether its run was looked for.
func (relaying chunkRelay) waitFrom(askedAt time.Time, hasLooked bool) *chunkWait {
	return &chunkWait{
		askedAt: askedAt, isFirstOfPlayback: relaying.isFirstOfPlayback, hasLooked: hasLooked,
		isHead: relaying.isHead,
	}
}

// errNotMadeYet is a store's file its node does not have: not made yet.
var errNotMadeYet = errors.New("the node has not made it yet")

// relayChunkFile relays a store's init or chunk from its node. One the node has not made is asked
// for (chunks.Service.Want), and the node asked again as soon as it says it made it (chunks.MadeWatch,
// the owner, 2026-12-06), or after chunkAskEvery when no word of it comes, a notice being best effort, until it has it,
// for up to chunkHoldSeconds or holdAtLeast, whichever is longer, after which the player is told to ask
// again (425). A chunk whose run is measured slower than playback is not held for: its quality's
// players are moved down a quality, and the player told at once to ask again, with its ceiling
// (movedDown, D662 §2). It is asked for again on each look: a run asked for while another of its store waits
// queued, after a seek, is folded into that one, which makes other chunks, and only a later ask
// queues it once that one has started. A file
// the node served is known made. Neither ever changes once made, so it is cached for a day. A file
// waited for is logged (logChunkWait); one the node had at once is not, but for the first of its kind
// its playback asked for, which its start waits on. A byteRange, when not empty, asks the node for
// that part of it, which the node serves only once the file is whole (D613). A node that does not
// answer while the film can still be read is held for in the same bound, then 425 (askNode).
func (server *Server) relayChunkFile(
	ctx context.Context, dependencies *Dependencies, file chunks.StoreFile, relaying chunkRelay,
) (*huma.StreamResponse, error) {
	byteRange, holdAtLeast := relaying.byteRange, relaying.holdAtLeast
	source := playback.Source{
		NodeID: file.NodeID, Target: file.Target, ContentType: file.ContentType,
		Playback: playback.Identity{PlaybackID: file.PlaybackID(), FileID: file.FileID()},
	}
	header := http.Header{}
	if byteRange != "" {
		header.Set("Range", byteRange)
	}
	request := relayRequest{method: relaying.method(), source: source, header: header, cacheControl: cacheForADay}
	hold, err := dependencies.Settings.Duration(ctx, settings.ChunkHoldSeconds)
	if err != nil {
		return nil, server.settingsError(ctx, "read "+string(settings.ChunkHoldSeconds), err)
	}
	askedAt := dependencies.Clock.Now()
	giveUpAt := askedAt.Add(max(hold, holdAtLeast))
	// A node that does not answer while its film can be read is held for as a chunk not made yet is,
	// and the player told to ask again as for one (askNode, errNodeStillSilent).
	request.holdUntil = giveUpAt
	var wait *chunkWait
	if relaying.isFirstOfPlayback {
		// Logged however it ends, from now: its start waited on it.
		wait = relaying.waitFrom(askedAt, false)
	}
	// Watched from before each ask of the node, so a chunk made while it is asked wakes the wait at
	// once: the node says it made one as it does (the owner, 2026-12-06).
	watch := dependencies.Chunks.WatchMade(file)
	defer func() { watch.Stop() }()
	for {
		answer, err := server.relay(ctx, dependencies, request, func(int) error { return errNotMadeYet })
		if !errors.Is(err, errNotMadeYet) {
			answer, err = server.relayed(ctx, dependencies, file, wait, answer, err)
			return server.timedSend(ctx, dependencies, file, relaying, askedAt, answer), err
		}
		if ctx.Err() != nil {
			// The player went away while the node was asked: as below, it is gone, not failed.
			server.logChunkWait(ctx, dependencies, file, wait, chunkWaitPlayerGone)
			return nil, clientGone()
		}
		if err = dependencies.Chunks.Want(ctx, file); err != nil {
			server.logChunkWait(ctx, dependencies, file, wait, chunkWaitFailed)
			return nil, server.chunksError(ctx, "have a chunk made", err)
		}
		if wait == nil || !wait.hasLooked {
			if unreachable := server.unreachableFilm(ctx, dependencies, file.FileID()); unreachable != nil {
				server.logChunkWait(ctx, dependencies, file, relaying.waitFrom(askedAt, false), chunkWaitFailed)
				return nil, unreachable
			}
			wait = relaying.waitFrom(askedAt, true)
			wait.run, wait.isCovered = dependencies.Chunks.CoveringRun(file)
		}
		if ended := server.holdEnded(ctx, dependencies, file, wait, relaying.token, giveUpAt); ended != nil {
			return nil, ended
		}
		err = watch.Sleep(ctx, chunkAskEvery)
		watch.Stop()
		watch = dependencies.Chunks.WatchMade(file)
		if err != nil {
			// The player went away while the request was held: it cancelled it, as AVPlayer does a chunk
			// it no longer wants, so nothing reaches it and its wait did not run out. A request under an
			// AirPlay grant held so is logged as gone (loggingAirPlay), never as answered 425.
			server.logChunkWait(ctx, dependencies, file, wait, chunkWaitPlayerGone)
			return nil, clientGone()
		}
	}
}

// holdEnded is how a held wait for file ends at this look, logged, or nil while it is held on: told
// at once to ask again with its playback's ceiling, token's, where its run is measured slower than
// playback and its quality's players were moved down (movedDown, D662 §2); told to ask again once
// giveUpAt has come (425); or failed.
func (server *Server) holdEnded(
	ctx context.Context, dependencies *Dependencies, file chunks.StoreFile, wait *chunkWait, token string,
	giveUpAt time.Time,
) error {
	isMoved, err := dependencies.Chunks.MoveOffTooSlow(ctx, file)
	if err != nil {
		server.logChunkWait(ctx, dependencies, file, wait, chunkWaitFailed)
		return server.chunksError(ctx, "move a slow run's players down", err)
	}
	if isMoved {
		server.logChunkWait(ctx, dependencies, file, wait, chunkWaitMovedDown)
		return movedDown(dependencies.Playback.CeilingOf(token))
	}
	if !dependencies.Clock.Now().Before(giveUpAt) {
		server.logChunkWait(ctx, dependencies, file, wait, chunkWaitAskAgain)
		server.logNeverCovered(ctx, dependencies, file, wait)
		return tooEarly()
	}
	return nil
}

// relayed ends a wait for a store's file its node answered: served, and known made, or failed.
func (server *Server) relayed(
	ctx context.Context, dependencies *Dependencies, file chunks.StoreFile, wait *chunkWait,
	answer *huma.StreamResponse, err error,
) (*huma.StreamResponse, error) {
	if err == nil {
		if servedErr := dependencies.Chunks.Served(ctx, file); servedErr != nil {
			return nil, server.logInternalError(ctx, "record a chunk served", servedErr)
		}
	}
	server.logChunkWait(ctx, dependencies, file, wait, chunkWaitOutcomeOf(err))
	if errors.Is(err, errNodeStillSilent) {
		return nil, tooEarly()
	}
	return answer, err
}

// unreachableFilm is why a chunk not made yet will not be: its film's root unavailable, its node
// away or its disk not answering, so the player is told now, not "being prepared" for as long as it
// asks (D241 §7; staging, 2026-10-21, the production NAS off). Nil when its film can be read.
func (server *Server) unreachableFilm(ctx context.Context, dependencies *Dependencies, fileID int64) error {
	unreadable, err := dependencies.Playback.Unreadable(ctx, fileID)
	if err != nil {
		return server.playbackError(ctx, "ask whether a chunk's film can be read", err)
	}
	if unreadable == nil {
		return nil
	}
	return mediaUnreachable(&library.UnreadableError{Unreadable: *unreadable}, server.nodeNamer(ctx, dependencies))
}

// chunkWait is a store's file a player waits for, its node not having made it when first asked:
// when the player asked, and the run that covered it just after, as far as that run had made it.
type chunkWait struct {
	askedAt   time.Time
	run       chunks.RunSpan
	isCovered bool
	// isFirstOfPlayback is whether the file is the first of its kind its playback asked for, logged at
	// info whatever its wait; hasLooked, whether the run covering it was looked for, once it was not
	// made at the first ask; isHead, whether it is a player's wait for it being made (headChunkFile),
	// logged so, apart from the GETs that fetch it.
	isFirstOfPlayback, hasLooked, isHead bool
}

// How a wait for a file not made yet ended: relayed once made; the player told to ask again after
// chunkHoldSeconds (425); told so at once, moved down a quality, its run slower than playback (D662 §2);
// the player gone before any; or failed.
const (
	chunkWaitServed     = "served"
	chunkWaitAskAgain   = "askAgain"
	chunkWaitMovedDown  = "movedDown"
	chunkWaitPlayerGone = "playerGone"
	chunkWaitFailed     = "failed"
)

// movedDown is the answer to a player whose chunk's run is slower than playback, its quality's
// players moved down a quality: 425 at once, ask again, with its playback's ceiling, ceilingKbps
// (CeilingHeader, D286 §5), which its player obeys from a 425 as from a chunk, so its next ask is of
// the quality below (D662 §2). The header is the one countedMedia sets, set again here: the move came
// after the request began.
func movedDown(ceilingKbps int64) error {
	failure := tooEarlyAnswer()
	if ceilingKbps > 0 {
		failure.headers.Set(CeilingHeader, strconv.FormatInt(ceilingKbps, 10))
	}
	return failure
}

// chunkWaitOutcomeOf is how a wait ended whose node answered with err: served; its player told to ask
// again, its node not answering through the hold while its film could be read; or failed.
func chunkWaitOutcomeOf(err error) string {
	switch {
	case err == nil:
		return chunkWaitServed
	case errors.Is(err, errNodeStillSilent):
		return chunkWaitAskAgain
	}
	return chunkWaitFailed
}

// chunkWaitLongMs is how long a player's wait for a chunk not made yet holds its request before it
// is logged at info, not debug: a wait of two seconds or more is one a person sees, a stall or a
// slow start, and the debug line that said it was off in production (the logging audit of
// 2026-12-01, A2).
const chunkWaitLongMs = 2000

// logChunkWait logs a file a player waited for, and nothing for one not waited for (a nil wait): its
// film, the playback that asked, the chunk it needs made, how the wait ended and how long it held
// the request, the stream it is of, and the run that covered the chunk when it was asked for, so a
// chunk asked for far
// past what its run had made shows: hls.js counts a hold as transfer time and switches down, and a
// viewer on a slow link found playback unwatchable and the log could not say why
// (playback-in-practice.md §3, 2026-10-06). A wait under chunkWaitLongMs is said at debug, a longer
// one at info; its store's directory, which may hold a path, only at debug. The first file of its kind
// a playback asked for is said at info whatever its wait, made or not, marked isFirstOfPlayback: its
// start waited on it (the owner, 2026-12-06, "measure where the time goes").
func (server *Server) logChunkWait(
	ctx context.Context, dependencies *Dependencies, file chunks.StoreFile, wait *chunkWait, outcome string,
) {
	if wait == nil {
		return
	}
	heldMs := dependencies.Clock.Now().Sub(wait.askedAt).Milliseconds()
	attributes := []any{
		slogx.EventKey, "chunkWaited", logKeyFileID, file.FileID(), logKeyPlaybackID, file.PlaybackID(),
		logKeyStream, file.StreamName(), "wantedChunk", file.WantedChunk(), logKeyIsInit, file.IsInit(),
		"isSought", file.IsSought(), "outcome", outcome, "heldMs", heldMs, "isCovered", wait.isCovered,
	}
	if wait.isFirstOfPlayback {
		attributes = append(attributes, "isFirstOfPlayback", true)
	}
	if wait.isHead {
		attributes = append(attributes, "isHead", true)
	}
	if wait.isCovered {
		attributes = append(attributes, "runFirstChunk", wait.run.First, "runLastChunk", wait.run.Last,
			"runMadeThrough", wait.run.MadeThrough)
	}
	if heldMs >= chunkWaitLongMs || wait.isFirstOfPlayback {
		server.logger.InfoContext(ctx, "waited for a chunk not made yet", attributes...)
		return
	}
	server.logger.DebugContext(ctx, "waited for a chunk not made yet",
		append(attributes, "storeDir", file.StoreDir())...)
}

// logNeverCovered says at warn, once, a wait held chunkWaitLongMs or more that ended told to ask
// again with no run covering its chunk, as it began nor as it ended, and why the planner planned none,
// as its noRunPlanned line said at debug (chunks.NoRunPlanned): its last ask's judgement, when one
// was made since the wait began. A cast receiver sat black for 40 s on a chunk no run was planned
// for, its sound's run queued and none for its picture, and at info nothing said why (production,
// 2026-12-07).
func (server *Server) logNeverCovered(
	ctx context.Context, dependencies *Dependencies, file chunks.StoreFile, wait *chunkWait,
) {
	heldMs := dependencies.Clock.Now().Sub(wait.askedAt).Milliseconds()
	if wait.isCovered || heldMs < chunkWaitLongMs {
		return
	}
	if _, isCoveredNow := dependencies.Chunks.CoveringRun(file); isCoveredNow {
		return
	}
	attributes := []any{
		slogx.EventKey, "chunkWaitNeverCovered", logKeyFileID, file.FileID(), logKeyPlaybackID, file.PlaybackID(),
		logKeyStream, file.StreamName(), logKeyIsInit, file.IsInit(), "isHead", wait.isHead, "heldMs", heldMs,
	}
	planned, isJudged := dependencies.Chunks.NoRunPlannedFor(file, wait.askedAt)
	if isJudged {
		attributes = append(attributes, planned.Attributes()...)
	} else {
		attributes = append(attributes, "wantedChunk", file.WantedChunk())
	}
	server.logger.WarnContext(ctx, "a wait for a chunk ended with no run of it planned",
		append(attributes, "isNoRunPlannedSaid", isJudged)...)
}

// chunksError maps the chunks' refusals to API errors, and the rest as playbackError does.
func (server *Server) chunksError(ctx context.Context, action string, err error) error {
	switch {
	case errors.Is(err, chunks.ErrNoGrid):
		return tooEarly()
	case errors.Is(err, chunks.ErrNoStream):
		return newError(http.StatusNotFound, CodeNotFound, "no such stream of this playback's chunks")
	case errors.Is(err, chunks.ErrCannotBeCut):
		return newError(http.StatusNotFound, CodeNotFound, "this film cannot be cut into chunks")
	case errors.Is(err, chunks.ErrCannotBeMade):
		// Asking again would fail the same way: the player stops, as for a film that cannot be
		// converted at all, and the core's log has FFmpeg's word.
		return newError(http.StatusUnprocessableEntity, CodeCannotConvert,
			"this film cannot be converted here: the server failed on it the same way each time it tried")
	case errors.Is(err, chunks.ErrNoRoomToMake):
		// 429, which nothing else on a chunk's path answers: the player stops, and says why (D250 §6).
		return newError(http.StatusTooManyRequests, CodeNoRoomToMake,
			"the machine has no room to make this quality as fast as it plays, for the other films it makes")
	case errors.Is(err, chunks.ErrDiskFull):
		// 507, Insufficient Storage, said at once: room may take days to come back (D543).
		return newError(http.StatusInsufficientStorage, CodeDiskFull,
			"the machine's disk is too full to prepare this video; an admin has been told")
	}
	return server.playbackError(ctx, action, err)
}

// playlistResponse is a playlist the core wrote. Its grid's playlists do not change, but a film read
// through again may be cut on another grid, so it is checked again each time it is asked for.
func playlistResponse(text string) *huma.StreamResponse {
	return &huma.StreamResponse{Body: func(stream huma.Context) {
		stream.SetHeader("Content-Type", "application/vnd.apple.mpegurl")
		stream.SetHeader("Cache-Control", cacheRevalidate)
		stream.SetStatus(http.StatusOK)
		// A player that stops reading ends the write; there is nothing to report to it.
		_, _ = stream.BodyWriter().Write([]byte(text)) //nolint:errcheck // see above
	}}
}
