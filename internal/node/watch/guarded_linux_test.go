// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build linux

package watch

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"testing"

	"github.com/kstenerud/orpheum/internal/testutil"
)

// A panic in the kernel's watch, on its read of the kernel's events, is logged under watchKernel and
// the watch is started again after a wait, the node going on, and the watcher still ends with its
// context (D678; the owner, 2026-12-11: a stray panic must not bring the server down).
func TestRun_AKernelWatchThatPanicsIsLoggedAndStartedAgainAfterAWait(t *testing.T) {
	t.Parallel()
	library := filepath.Join(t.TempDir(), "library")
	mustMkdir(t, library)
	watcher, _ := newWatcher(t, Options{}, library)
	var logged testutil.Log
	// The line saying the library folder is no longer watched, which the read of its move logs, panics.
	watcher.logger = slog.New(testutil.NewPanickingOnce(slog.NewTextHandler(&logged, nil), "folderNotWatched"))
	ctx, cancel := context.WithCancel(t.Context())
	ran := make(chan struct{})
	go func() {
		defer close(ran)
		watcher.Run(ctx)
	}()
	logged.AwaitEvent(t, "folderWatchStarted")
	// Moved, not removed: the kernel says a removal only once the root's last handle closes, and the
	// watcher's media root holds one.
	//nolint:forbidigo // the test's own temporary folder, moved as a person would move a library
	if err := os.Rename(library, library+"-moved"); err != nil {
		t.Fatal(err)
	}
	logged.AwaitEvent(t, "panicRecovered", "work=watchKernel", "a stray panic at folderNotWatched")
	logged.AwaitEvent(t, "loopRestarting", "work=watchKernel", "wait=1s")
	cancel()
	testutil.Receive(t, ran, "the watcher to stop with its context")
}

// A panic in the kernel watch's following of the folders it is given is logged under watchFollow, on
// the goroutine it runs on, the node going on, and the watcher still ends with its context (D678).
func TestRun_AKernelWatchWhoseFollowingPanicsIsLoggedAndTheWatcherStillEnds(t *testing.T) {
	t.Parallel()
	library := filepath.Join(t.TempDir(), "library")
	mustMkdir(t, library)
	watcher, _ := newWatcher(t, Options{}, library)
	var logged testutil.Log
	// The line saying the folder given is watched, which the following logs, panics.
	watcher.logger = slog.New(testutil.NewPanickingOnce(slog.NewTextHandler(&logged, nil), "folderWatchStarted"))
	ctx, cancel := context.WithCancel(t.Context())
	ran := make(chan struct{})
	go func() {
		defer close(ran)
		watcher.Run(ctx)
	}()
	logged.AwaitEvent(t, "panicRecovered", "work=watchFollow", "a stray panic at folderWatchStarted")
	cancel()
	testutil.Receive(t, ran, "the watcher to stop with its context")
}
