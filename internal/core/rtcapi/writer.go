// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"sync"

	"github.com/pion/webrtc/v4"

	"github.com/kstenerud/orpheum/pkg/guard"
)

// credit is how many more body messages a response may send, as its client grants them.
type credit struct {
	mutex     sync.Mutex
	available int
	granted   chan struct{}
}

func newCredit(initial int) *credit {
	return &credit{available: initial, granted: make(chan struct{}, 1)}
}

// grant adds messages to what may be sent.
func (credit *credit) grant(messages int) {
	credit.mutex.Lock()
	credit.available += messages
	credit.mutex.Unlock()
	select {
	case credit.granted <- struct{}{}:
	default:
	}
}

// take takes one message's credit, waiting for a grant while there is none, until ctx ends.
func (credit *credit) take(ctx context.Context) error {
	for {
		credit.mutex.Lock()
		if credit.available > 0 {
			credit.available--
			credit.mutex.Unlock()
			return nil
		}
		credit.mutex.Unlock()
		select {
		case <-credit.granted:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
}

// channelWriter is an http.ResponseWriter that sends a response over its request's channel, waiting
// whenever the channel holds bufferedHighBytes until it drains to bufferedLowBytes.
type channelWriter struct {
	ctx        context.Context //nolint:containedctx // one response's context, ended with its channel
	channel    *webrtc.DataChannel
	headers    http.Header
	status     int
	isHeadSent bool
	drained    chan struct{}
	credit     *credit
	failed     error
	// watch is told the bytes handed to SCTP and each wait for its buffer to drain.
	watch *answerWatch
	// endsInText is whether the response ends in an End, its client unable to take an empty one.
	endsInText bool
}

func newChannelWriter(
	ctx context.Context, channel *webrtc.DataChannel, granted *credit, watch *answerWatch, logger *slog.Logger,
) *channelWriter {
	writer := &channelWriter{
		ctx: ctx, channel: channel, headers: http.Header{}, drained: make(chan struct{}, 1), credit: granted,
		watch: watch,
	}
	channel.SetBufferedAmountLowThreshold(bufferedLowBytes)
	channel.OnBufferedAmountLow(guard.Callback(ctx, logger, "rtcBufferDrained", func() {
		select {
		case writer.drained <- struct{}{}:
		default:
		}
	}))
	return writer
}

// Header is the response's headers, sent with its head.
func (writer *channelWriter) Header() http.Header { return writer.headers }

// WriteHeader sets the response's status, sent with its head at the first write.
func (writer *channelWriter) WriteHeader(status int) {
	if writer.status == 0 {
		writer.status = status
	}
}

// Write sends body, in messages of at most MaxMessageBytes, after the head.
func (writer *channelWriter) Write(body []byte) (int, error) {
	if err := writer.sendHead(); err != nil {
		return 0, err
	}
	written := 0
	for len(body) > 0 {
		size := min(len(body), MaxMessageBytes)
		if err := writer.credit.take(writer.ctx); err != nil {
			writer.failed = err
			return written, err
		}
		if err := writer.send(body[:size]); err != nil {
			return written, err
		}
		written += size
		body = body[size:]
	}
	return written, nil
}

// Flush has nothing to do: every write is sent as it is made.
func (writer *channelWriter) Flush() {}

// sendHead sends the response's head, once.
func (writer *channelWriter) sendHead() error {
	if writer.isHeadSent {
		return writer.failed
	}
	writer.isHeadSent = true
	if writer.status == 0 {
		writer.status = http.StatusOK
	}
	head, err := json.Marshal(ResponseHead{Status: writer.status, Headers: writer.headers})
	if err != nil {
		writer.failed = fmt.Errorf("encode the response's head: %w", err)
		return writer.failed
	}
	if err = writer.channel.SendText(string(head)); err != nil {
		writer.failed = fmt.Errorf("send the response's head: %w", err)
		return writer.failed
	}
	writer.watch.sent(len(head))
	return nil
}

// send sends one message of the body, waiting first while the channel holds too much.
func (writer *channelWriter) send(message []byte) error {
	if writer.failed != nil {
		return writer.failed
	}
	if err := writer.waitForRoom(); err != nil {
		return err
	}
	if err := writer.channel.Send(message); err != nil {
		writer.failed = fmt.Errorf("send the response: %w", err)
		return writer.failed
	}
	writer.watch.sent(len(message))
	return nil
}

// sendEnd sends the message that ends the response: an End to a client that asked for it, an
// empty message to any other.
func (writer *channelWriter) sendEnd() error {
	if !writer.endsInText {
		return writer.send([]byte{})
	}
	if writer.failed != nil {
		return writer.failed
	}
	if err := writer.waitForRoom(); err != nil {
		return err
	}
	end, err := json.Marshal(End{IsEnd: true})
	if err == nil {
		err = writer.channel.SendText(string(end))
	}
	if err != nil {
		writer.failed = fmt.Errorf("end the response: %w", err)
		return writer.failed
	}
	writer.watch.sent(len(end))
	return nil
}

// waitForRoom waits while the channel holds too much, telling the watch while it does.
func (writer *channelWriter) waitForRoom() error {
	if writer.channel.BufferedAmount() <= bufferedHighBytes {
		return nil
	}
	writer.watch.draining(true)
	defer writer.watch.draining(false)
	for writer.channel.BufferedAmount() > bufferedHighBytes {
		select {
		case <-writer.drained:
		case <-writer.ctx.Done():
			writer.failed = writer.ctx.Err()
			return writer.failed
		}
	}
	return nil
}

// finish sends the head if nothing was written, and the message that ends the response, empty or
// an End as its client asked (EndHeader): the
// watch is told the response is whole as the end is handed to SCTP, before the client can close the
// channel on it, and told again should that fail.
func (writer *channelWriter) finish() error {
	if err := writer.sendHead(); err != nil {
		return err
	}
	writer.watch.finished(true)
	if err := writer.sendEnd(); err != nil {
		writer.watch.finished(false)
		return err
	}
	return nil
}
