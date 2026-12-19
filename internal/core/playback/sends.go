// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import "time"

// ChunkSend is an init or chunk the core relayed to a playback's player (D761 §3): the bytes it wrote
// to the player's connection, which it cannot see delivered, only taken by the connection's buffers;
// Took, from the request to its last byte written; Waited, of that, until its node's answer began;
// WriteBlocked, of the rest, how long writes to the player's connection held, its link's part, the rest
// spent reading the node; whether it was slow, said in full on a line of its own; and whether the
// player went away before its last byte.
type ChunkSend struct {
	Bytes                       int64
	Took, Waited, WriteBlocked  time.Duration
	IsSlow, HasPlayerGoneBefore bool
}

// sendSummaryEvery is how often a playback's chunks sent are summed up on a line of their own while it
// plays, beside its ended line's sum of all of them: a playback that idles out hours on would say
// nothing of its sends until then.
const sendSummaryEvery = 5 * time.Minute

// sendTally is a sum of a playback's chunks sent (ChunkSend), from since.
type sendTally struct {
	since                                        time.Time
	chunks, slow, playerGone, bytes              int64
	tookMs, mostTookMs, waitedMs, writeBlockedMs int64
}

// count adds send to the tally.
func (tally *sendTally) count(send ChunkSend) {
	tally.chunks++
	tally.bytes += send.Bytes
	tookMs := send.Took.Milliseconds()
	tally.tookMs += tookMs
	tally.mostTookMs = max(tally.mostTookMs, tookMs)
	tally.waitedMs += send.Waited.Milliseconds()
	tally.writeBlockedMs += send.WriteBlocked.Milliseconds()
	if send.IsSlow {
		tally.slow++
	}
	if send.HasPlayerGoneBefore {
		tally.playerGone++
	}
}

// logAttributes are the tally for a line: how many chunks were sent, and, where any were, their bytes
// written, their times from request to last byte, summed and the longest, the parts of that summed
// waited for their node's answer and held writing to the player, and how many were slow or left by
// their player before their end.
func (tally *sendTally) logAttributes() []any {
	if tally.chunks == 0 {
		return []any{"chunksSent", int64(0)}
	}
	return []any{
		"chunksSent", tally.chunks, "bytesWritten", tally.bytes, "sendTookMs", tally.tookMs,
		"mostSendTookMs", tally.mostTookMs, "sendWaitedMs", tally.waitedMs,
		"sendWriteBlockedMs", tally.writeBlockedMs, "slowChunks", tally.slow,
		"chunksLeftByPlayer", tally.playerGone,
	}
}

// ChunkSent adds send to the token's playback's sums: the one its ended line says, and the one said
// every sendSummaryEvery while it plays, whose attributes it returns once that is due, the sum begun
// again from now; nil until then, and where the token is not known.
func (service *Service) ChunkSent(token string, send ChunkSend) []any {
	now := service.clock.Now()
	service.tokens.mutex.Lock()
	defer service.tokens.mutex.Unlock()
	known, found := service.tokens.playbackByToken[token]
	if !found {
		return nil
	}
	known.sends.count(send)
	if known.sendsSince.since.IsZero() {
		known.sendsSince.since = now
	}
	known.sendsSince.count(send)
	if now.Sub(known.sendsSince.since) < sendSummaryEvery {
		return nil
	}
	attributes := append(known.sendsSince.logAttributes(), "overMs", now.Sub(known.sendsSince.since).Milliseconds())
	known.sendsSince = sendTally{since: now}
	return attributes
}
