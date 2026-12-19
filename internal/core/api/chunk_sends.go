// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"io"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// chunkSentSlowMs is how long from its request to its last byte written a chunk takes before it is
// slow, said in full at info: a person sees a wait of two seconds or more, as chunkWaitLongMs says.
// The others are summed up on their playback's lines (playback.Service.ChunkSent).
const chunkSentSlowMs = chunkWaitLongMs

// The keys of a chunk's lines, and of the request lines beside them.
const (
	logKeyStream = "stream"
	logKeyIsInit = "isInit"
	logKeyTookMs = "tookMs"
	logKeyOver   = "over"
)

// timedSend is answer, an init or chunk its node answered for a playback's player, whose writes to the
// player are timed, and which, once sent, is logged (logChunkSent): askedAt is when its request was
// taken up. No answer, or one to a HEAD, sends no chunk, and is answer as it is.
func (server *Server) timedSend(
	ctx context.Context, dependencies *Dependencies, file chunks.StoreFile, relaying chunkRelay, askedAt time.Time,
	answer *huma.StreamResponse,
) *huma.StreamResponse {
	if answer == nil || relaying.isHead {
		return answer
	}
	body := answer.Body
	return &huma.StreamResponse{Body: func(stream huma.Context) {
		timed := &timedContext{humaContext: stream, writer: timedWriter{clock: dependencies.Clock}}
		timed.writer.writer = stream.BodyWriter()
		sent := chunkSent{file: file, token: relaying.token, askedAt: askedAt, answeredAt: dependencies.Clock.Now()}
		body(timed)
		server.logChunkSent(ctx, dependencies, sent, &timed.writer)
	}}
}

// chunkSent is an init or chunk sent to a playback's player: its file, its playback's media token,
// when its request was taken up and when its node's answer began.
type chunkSent struct {
	file                chunks.StoreFile
	token               string
	askedAt, answeredAt time.Time
}

// timedContext is a huma.Context whose body's writes are timed (timedWriter).
type timedContext struct {
	humaContext
	writer timedWriter
}

// humaContext is huma.Context by a name that, embedded, does not hide its Context method.
type humaContext = huma.Context

// BodyWriter is the timed writer to the player.
func (timed *timedContext) BodyWriter() io.Writer { return &timed.writer }

// timedWriter is a writer to a player's connection that counts the bytes it took, how long its writes
// held, which a connection whose buffers are full does until its link takes more, when it last wrote,
// and whether a write failed: the player gone. A byte written is one the connection took, not one the
// player had: the core cannot see what its link delivered.
type timedWriter struct {
	clock         clock.Clock
	writer        io.Writer
	bytes         int64
	blocked       time.Duration
	lastWroteAt   time.Time
	hasPlayerGone bool
}

func (timed *timedWriter) Write(data []byte) (int, error) {
	startedAt := timed.clock.Now()
	written, err := timed.writer.Write(data)
	timed.lastWroteAt = timed.clock.Now()
	timed.blocked += timed.lastWroteAt.Sub(startedAt)
	timed.bytes += int64(written)
	if err != nil {
		timed.hasPlayerGone = true
	}
	return written, err //nolint:wrapcheck // io.Copy's writer, its error as it is
}

// logChunkSent logs an init or chunk sent to a playback's player (D761 §3): the bytes written to its
// connection, which the core cannot see delivered, only taken by the connection; from its request to
// its last byte written, tookMs, of which waitedMs until its node's answer began, its making and its
// node's part, and writeBlockedMs held writing to the player, its link's part, the rest reading its
// node; the rate written at, beside its stream's average, and the way the player reached the core. A
// slow one, chunkSentSlowMs or more, or one its player went away from, is said in full at info, the
// others at debug and summed up on their playback's lines at info, every few minutes and as it ends
// (playback.Service.ChunkSent), so a report tells a slow link from a slow core, node or relay.
func (server *Server) logChunkSent(
	ctx context.Context, dependencies *Dependencies, chunk chunkSent, sent *timedWriter,
) {
	file, askedAt, answeredAt := chunk.file, chunk.askedAt, chunk.answeredAt
	endedAt := sent.lastWroteAt
	if endedAt.IsZero() {
		endedAt = dependencies.Clock.Now()
	}
	took := endedAt.Sub(askedAt)
	send := playback.ChunkSend{
		Bytes: sent.bytes, Took: took, Waited: answeredAt.Sub(askedAt), WriteBlocked: sent.blocked,
		IsSlow: took.Milliseconds() >= chunkSentSlowMs, HasPlayerGoneBefore: sent.hasPlayerGone,
	}
	if summed := dependencies.Playback.ChunkSent(chunk.token, send); summed != nil {
		server.logger.InfoContext(ctx, "a playback's chunks were sent: bytes written to its player's connection, "+
			"not known delivered", append([]any{
			slogx.EventKey, "playbackChunksSent", logKeyPlaybackID, file.PlaybackID(), logKeyFileID, file.FileID(),
		}, summed...)...)
	}
	sendMs := endedAt.Sub(answeredAt).Milliseconds()
	attributes := []any{
		slogx.EventKey, "chunkSent", logKeyPlaybackID, file.PlaybackID(), logKeyFileID, file.FileID(),
		logKeyStream, file.StreamName(), "chunk", file.WantedChunk(), logKeyIsInit, file.IsInit(),
		"bytesWritten", sent.bytes, logKeyTookMs, took.Milliseconds(), "waitedMs", send.Waited.Milliseconds(),
		"sendMs", sendMs, "writeBlockedMs", sent.blocked.Milliseconds(),
		"averageKbps", file.AverageKbps(), logKeyOver, pathOf(ctx),
	}
	if sendMs > 0 {
		attributes = append(attributes, "writtenKbps", sent.bytes*8/sendMs)
	}
	if sent.hasPlayerGone {
		attributes = append(attributes, "isPlayerGone", true)
	}
	const message = "a chunk was sent: its bytes written to the player's connection, not known delivered"
	if send.IsSlow || sent.hasPlayerGone {
		server.logger.InfoContext(ctx, message, attributes...)
		return
	}
	server.logger.DebugContext(ctx, message, attributes...)
}
