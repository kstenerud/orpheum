// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// relayRequest is one request a relay makes of a node's byte socket, and how its answer is cached;
// holdUntil, when set, is the most a read its node does not answer is held for (askNode), none for
// as long as its film can be read.
type relayRequest struct {
	method       string
	source       playback.Source
	header       http.Header
	cacheControl string
	holdUntil    time.Time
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
	answer, err := server.askNode(ctx, dependencies, request) //nolint:bodyclose // closed below, or on refusal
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
	if errors.Is(err, errNodeStillSilent) {
		return nil, err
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

// errNodeStillSilent is a read whose node did not answer through its hold (relayRequest.holdUntil),
// its film still readable: a chunk's player is told to ask again (425), as for one not made yet.
var errNodeStillSilent = errors.New("the node did not answer within the read's hold; its film can be read")

// askNode asks a node's byte socket for request, as NodeBytes.Do does, and holds a read its node does
// not answer while the film can still be read, by the one rule a player's "can it be read?" is answered
// by (playback.Service.Unreadable, D241 §3, §7): a node counts as connected for nodeSilentAfterSeconds
// after it was last heard, and one whose container restarts is back within it. Answered 503 nodeSilent
// at once, a player stopped for good, and asking why heard that its film could be read (staging,
// 2026-12-07). The node is asked again every chunkAskEvery until it answers, the request ends, or the
// film can no longer be read, whose ErrNodeSilent is answered as before (nodeReadError); or until
// holdUntil, when set, passes, whose answer is errNodeStillSilent. A hold is logged once, as it ends.
func (server *Server) askNode(ctx context.Context, dependencies *Dependencies, request relayRequest) (
	*http.Response, error,
) {
	source := request.source
	var heldSince time.Time
	for {
		answer, err := dependencies.NodeBytes.Do(ctx, source.NodeID, request.method, source.Target, request.header)
		if !errors.Is(err, nodes.ErrNodeSilent) || ctx.Err() != nil {
			server.logNodeReadHeld(ctx, dependencies, request, heldSince, nodeHoldEndOf(ctx))
			return answer, err //nolint:wrapcheck // the node's answer as it is, which relay reads
		}
		unreadable, judgeErr := dependencies.Playback.Unreadable(ctx, source.Playback.FileID)
		switch {
		case ctx.Err() != nil:
			server.logNodeReadHeld(ctx, dependencies, request, heldSince, nodeHoldEndedPlayerGone)
			return nil, err //nolint:wrapcheck // the node's silence as it is (nodeReadError)
		case judgeErr != nil:
			server.logNodeReadHeld(ctx, dependencies, request, heldSince, nodeHoldEndedFailed)
			return nil, server.playbackError(ctx, "ask whether a silent node's film can be read", judgeErr)
		case unreadable != nil:
			server.logNodeReadHeld(ctx, dependencies, request, heldSince, nodeHoldEndedUnreadable)
			return nil, err //nolint:wrapcheck // the node's silence as it is (nodeReadError)
		case heldSince.IsZero():
			heldSince = dependencies.Clock.Now()
		}
		if !request.holdUntil.IsZero() && !dependencies.Clock.Now().Before(request.holdUntil) {
			server.logNodeReadHeld(ctx, dependencies, request, heldSince, nodeHoldEndedAskAgain)
			return nil, errNodeStillSilent
		}
		if dependencies.Clock.Sleep(ctx, chunkAskEvery) != nil {
			server.logNodeReadHeld(ctx, dependencies, request, heldSince, nodeHoldEndedPlayerGone)
			return nil, err //nolint:wrapcheck // the node's silence as it is (nodeReadError)
		}
	}
}

// How a read held for its node ended: the node answered; the film could no longer be read, its node
// no longer counted as connected; the hold's most passed, its player told to ask again; the player
// went away; or whether the film can be read could not be said.
const (
	nodeHoldEndedAnswered   = "answered"
	nodeHoldEndedUnreadable = "unreadable"
	nodeHoldEndedAskAgain   = "askAgain"
	nodeHoldEndedPlayerGone = "playerGone"
	nodeHoldEndedFailed     = "failed"
)

// nodeHoldEndOf is how a hold ended whose last ask the node answered, or whose player went away.
func nodeHoldEndOf(ctx context.Context) string {
	if ctx.Err() != nil {
		return nodeHoldEndedPlayerGone
	}
	return nodeHoldEndedAnswered
}

// logNodeReadHeld says, once, that a read was held for its node from heldSince, and how it ended;
// nothing for one never held (a zero heldSince). At info: a node's restart a player rode out may be
// one a person saw as a pause.
func (server *Server) logNodeReadHeld(
	ctx context.Context, dependencies *Dependencies, request relayRequest, heldSince time.Time, endedBy string,
) {
	if heldSince.IsZero() {
		return
	}
	source := request.source
	server.logger.InfoContext(ctx, "a read was held while its node did not answer, its film still readable",
		slogx.EventKey, "nodeReadHeld", "nodeId", source.NodeID, logKeyFileID, source.Playback.FileID,
		logKeyPlaybackID, source.Playback.PlaybackID,
		"heldMs", dependencies.Clock.Now().Sub(heldSince).Milliseconds(), "endedBy", endedBy)
}
