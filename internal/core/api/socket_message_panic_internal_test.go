// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// errSaidAll ends a scriptedSocket's reads once its messages are read.
var errSaidAll = errors.New("the device said all it had")

// scriptedSocket is a device's socket that sends its messages in turn, then ends.
type scriptedSocket struct {
	said []string
}

func (socket *scriptedSocket) readJSON(_ context.Context, into any) error {
	if len(socket.said) == 0 {
		return errSaidAll
	}
	next := socket.said[0]
	socket.said = socket.said[1:]
	if err := json.Unmarshal([]byte(next), into); err != nil {
		return fmt.Errorf("a scripted message: %w", err)
	}
	return nil
}

func (*scriptedSocket) writeJSON(context.Context, any) error         { return nil }
func (*scriptedSocket) closeWith(websocket.StatusCode, string) error { return nil }
func (*scriptedSocket) closeNow() error                              { return nil }

// A live message whose handling panics is dropped and logged, and the connection reads on: the next
// message is answered.
func TestReadLive_AMessageThatPanicsIsDroppedAndTheNextIsAnswered(t *testing.T) {
	t.Parallel()
	logs := &bytes.Buffer{}
	socket := &scriptedSocket{said: []string{`{"type":"front"}`, `{"type":"ping","tMono":7}`}}
	var sent []live.Outbound
	heard := liveHearing{
		showFront:   func(bool) { panic("the front's handling") },
		unknownType: func(live.MessageType) {},
		unknownKey:  func(string) {},
	}
	ended := readLive(t.Context(), socket, func(message live.Outbound) { sent = append(sent, message) }, heard,
		time.Hour, slog.New(slog.NewTextHandler(logs, nil)))
	if !errors.Is(ended, errSaidAll) {
		t.Errorf("the connection ended for %v; want the device's end, every message read", ended)
	}
	if len(sent) != 1 || sent[0].Type != live.MessagePong {
		t.Errorf("the device was sent %+v; want the pong to the ping after the message that panicked", sent)
	}
	if !strings.Contains(logs.String(), "work=liveMessage") {
		t.Errorf("the panic was not logged as a live message's:\n%s", logs)
	}
}

// A Watch Together message whose handling panics is dropped and logged, and the connection reads on.
func TestReadInto_AMessageThatPanicsIsDroppedAndTheConnectionReadsOn(t *testing.T) {
	t.Parallel()
	logs := &bytes.Buffer{}
	server := NewServer(slog.New(slog.NewTextHandler(logs, nil)))
	hub := together.NewHub(clocktest.NewFake(time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC)), rand.Reader,
		func(context.Context, int64, int64) bool { panic("the hub's handling") }, slog.New(slog.DiscardHandler))
	change := `{"type":"command","command":"changeItem","fileId":5}`
	socket := &scriptedSocket{said: []string{change, change}}
	ended := server.readInto(t.Context(), socket, hub, together.Attachment{}, func(together.Outbound) {}, time.Hour)
	if !errors.Is(ended, errSaidAll) {
		t.Errorf("the connection ended for %v; want the device's end, every message read", ended)
	}
	if count := strings.Count(logs.String(), "work=togetherMessage"); count != 2 {
		t.Errorf("%d panics were logged as a message's; want each of the two:\n%s", count, logs)
	}
}
