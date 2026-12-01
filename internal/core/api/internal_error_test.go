// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/playback"
)

// A read from a node whose client went away first is no silent node, and is kept quiet; a node that
// did not answer is a 503 node_silent, logged with why.
func TestNodeReadError_TellsAClientThatWentAwayFromANodeThatDidNotAnswer(t *testing.T) {
	t.Parallel()
	var logs bytes.Buffer
	server := NewServer(slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	gone, cancel := context.WithCancel(t.Context())
	cancel()
	err := server.nodeReadError(gone, relayRequest{}, 0, errors.Join(nodes.ErrNodeSilent, context.Canceled))
	var apiErr *Error
	if errors.As(err, &apiErr) && apiErr.ErrorBody.Error.Code == CodeNodeSilent {
		t.Errorf("a read whose client went away = %v; want no node_silent", err)
	}
	if strings.Contains(logs.String(), "level=ERROR") || strings.Contains(logs.String(), "level=WARN") {
		t.Errorf("a read whose client went away was logged loudly:\n%s", logs.String())
	}
	err = server.nodeReadError(t.Context(), relayRequest{}, 0,
		errors.Join(nodes.ErrNodeSilent, errors.New("connection refused")))
	if !errors.As(err, &apiErr) || apiErr.ErrorBody.Error.Code != CodeNodeSilent {
		t.Errorf("a node that did not answer = %v; want node_silent", err)
	}
	if !strings.Contains(logs.String(), "level=WARN") || !strings.Contains(logs.String(), "connection refused") {
		t.Errorf("a node that did not answer was not logged with why:\n%s", logs.String())
	}
}

// A node that did not answer a read is logged with the node, the playback and its file, the byte the
// read started at and how long it was waited for, so the line can be put with the playback's others
// (the logging audit of 2026-12-01, A8).
func TestNodeReadError_IsLoggedWithTheNodeThePlaybackTheOffsetAndTheWait(t *testing.T) {
	t.Parallel()
	var logs bytes.Buffer
	server := NewServer(slog.New(slog.NewJSONHandler(&logs, nil)))
	header := http.Header{}
	header.Set("Range", "bytes=1048576-")
	request := relayRequest{method: http.MethodGet, header: header, source: playback.Source{
		NodeID: 3, Playback: playback.Identity{PlaybackID: 12, FileID: 1504},
	}}
	//nolint:errcheck // the log is what is asked
	_ = server.nodeReadError(t.Context(), request, 2500*time.Millisecond, nodes.ErrNodeSilent)
	for _, want := range []string{
		`"nodeId":3`, `"playbackId":12`, `"fileId":1504`, `"offset":1048576`, `"elapsedMs":2500`,
	} {
		if !strings.Contains(logs.String(), want) {
			t.Errorf("a node that did not answer was logged without %s:\n%s", want, logs.String())
		}
	}
}

// A read's Range header names the byte it starts at, unless it counts from the end or names several.
func TestRangeOffset_IsTheByteARangeStartsAt(t *testing.T) {
	t.Parallel()
	for header, want := range map[string]int64{"bytes=0-": 0, "bytes=500-999": 500} {
		if offset, isRanged := rangeOffset(header); !isRanged || offset != want {
			t.Errorf("rangeOffset(%q) = %d, %v; want %d", header, offset, isRanged, want)
		}
	}
	for _, header := range []string{"", "bytes=-500", "bytes=0-1,5-9", "items=0-"} {
		if offset, isRanged := rangeOffset(header); isRanged {
			t.Errorf("rangeOffset(%q) = %d; want none", header, offset)
		}
	}
}

// A request that fails is logged as an error, but not one whose client went away first, as a
// player does from a segment it no longer wants: nothing failed but the asking.
func TestLogInternalError_KeepsQuietWhenTheClientWentAway(t *testing.T) {
	t.Parallel()
	var logs bytes.Buffer
	server := NewServer(slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	gone, cancel := context.WithCancel(t.Context())
	cancel()
	//nolint:errcheck // the log is what is asked
	_ = server.logInternalError(gone, "find a chunk's file", context.Canceled)
	if strings.Contains(logs.String(), "level=ERROR") {
		t.Errorf("a request whose client went away was logged as an error:\n%s", logs.String())
	}
	//nolint:errcheck // as above
	_ = server.logInternalError(t.Context(), "find a chunk's file", errors.New("the disk is gone"))
	if !strings.Contains(logs.String(), "level=ERROR") {
		t.Errorf("a request that failed was not logged as an error:\n%s", logs.String())
	}
}
