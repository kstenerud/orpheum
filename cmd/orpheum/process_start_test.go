// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"errors"
	"log/slog"
	"runtime"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/testutil"
)

// A node says what runs as it starts, as the core's ready line does: its build, its Go, the
// machine's kind, the level it logs at now and where to; and why it stops as it ends (the logging
// audit of 2026-12-01, A4).
func TestRunNode_SaysWhatRunsAsItStartsAndWhyItStops(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{Stdout: "ffprobe version test"})
	config.Node.RootPaths, config.Node.FFmpegDir = []string{t.TempDir()}, fake.Directory
	const listening = "byteSocketServing"
	captured := newCapturedLog(listening)
	level := &slog.LevelVar{}
	level.Set(slog.LevelWarn)
	ctx, cancel := context.WithCancelCause(t.Context())
	done := make(chan error, 1)
	go func() {
		done <- runNodeWith(ctx, config, processLog{logger: captured.logger, level: level}, fakeFFmpegSeams)
	}()
	select {
	case <-captured.signals[listening]:
	case early := <-done:
		t.Fatalf("runNode returned before serving the byte socket: %v\n%s", early, captured)
	}
	cancel(errors.New("terminated signal received"))
	if err := testutil.Receive(t, done, "the node to stop"); err != nil {
		t.Errorf("runNode returned %v", err)
	}
	started := testutil.LineWith(t, captured.String(), eventNodeStarting)
	for _, field := range []string{
		`"version":"`, `"commit":`, `"goVersion":"go`, `"os":"` + runtime.GOOS + `"`,
		`"arch":"` + runtime.GOARCH + `"`, `"logLevel":"WARN"`, `"logDestination":"stderr"`,
	} {
		if !strings.Contains(started, field) {
			t.Errorf("the node's start line does not say %s of what runs: %s", field, started)
		}
	}
	stopping := `"msg":"the node is stopping","logEvent":"nodeStopping","why":"terminated signal received"`
	if !strings.Contains(captured.String(), stopping) {
		t.Errorf("the node's stopping line does not say why it stopped:\n%s", captured)
	}
}
