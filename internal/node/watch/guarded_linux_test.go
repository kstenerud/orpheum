// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build linux

package watch

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A panic in the kernel's watch, on its read of the kernel's events, is logged under watchKernel and
// the watch is started again after a wait, the node going on, and the watcher still ends with its
// context (D678; the owner, 2026-12-11: a stray panic must not bring the server down). The watch
// started again watches the folders already given, with no word from the core, and no following of
// the watch that panicked is left to take the next folders the core gives.
func TestRun_AKernelWatchThatPanicsIsLoggedAndStartedAgainAfterAWait(t *testing.T) {
	t.Parallel()
	library := filepath.Join(t.TempDir(), "library")
	kept, added := filepath.Join(t.TempDir(), "kept"), filepath.Join(t.TempDir(), "added")
	mustMkdir(t, library)
	mustMkdir(t, kept)
	mustMkdir(t, added)
	watcher, fake := newWatcher(t, Options{}, library, kept, added)
	watcher.Watch([]string{library, kept})
	var logged testutil.Log
	// The line saying the library folder is no longer watched, which the read of its move logs, panics.
	watcher.logger = slog.New(testutil.NewPanickingOnce(slog.NewTextHandler(&logged, nil), "folderNotWatched"))
	ctx, cancel := context.WithCancel(t.Context())
	ran := make(chan struct{})
	go func() {
		defer close(ran)
		watcher.Run(ctx)
	}()
	logged.AwaitLines(t, 2, "folderWatchStarted")
	// Moved, not removed: the kernel says a removal only once the root's last handle closes, and the
	// watcher's media root holds one.
	//nolint:forbidigo // the test's own temporary folder, moved as a person would move a library
	if err := os.Rename(library, library+"-moved"); err != nil {
		t.Fatal(err)
	}
	logged.AwaitEvent(t, "panicRecovered", "work=watchKernel", "a stray panic at folderNotWatched")
	logged.AwaitEvent(t, "loopRestarting", "work=watchKernel", "wait=1s")
	// The folder that stayed is watched again, the moved one no longer found.
	logged.AwaitLines(t, 3, "folderWatchStarted")
	awaitNoticed(t, watcher, fake, kept)
	// The next folders the core gives reach the watch started again, and are started once.
	watcher.Watch([]string{kept, added})
	logged.AwaitLines(t, 4, "folderWatchStarted")
	awaitNoticed(t, watcher, fake, added)
	if count := logged.CountLines("folderWatchStarted"); count != 4 {
		t.Errorf("%d folders' watches started; want 4: the two given first, the one that stayed again, and "+
			"the one added once:\n%s", count, logged.String())
	}
	cancel()
	testutil.Receive(t, ran, "the watcher to stop with its context")
}

// A panic in the kernel watch's following of the folders it is given is logged under watchFollow, on
// the goroutine it runs on, the node going on, and the watcher still ends with its context (D678). It
// ends the kernel's watch as a panic in the read does: the watch is started again after a wait, and
// watches the folders already given, with no word from the core.
func TestRun_AKernelWatchWhoseFollowingPanicsIsLoggedAndTheWatcherStillEnds(t *testing.T) {
	t.Parallel()
	library := filepath.Join(t.TempDir(), "library")
	mustMkdir(t, library)
	watcher, fake := newWatcher(t, Options{}, library)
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
	logged.AwaitEvent(t, "loopRestarting", "work=watchKernel", "wait=1s")
	logged.AwaitEvent(t, "folderWatchStarted")
	awaitNoticed(t, watcher, fake, library)
	cancel()
	testutil.Receive(t, ran, "the watcher to stop with its context")
}

// awaitNoticed makes a folder in folder, a library folder watched, and waits for the watcher to
// notice it once the folder has gone quiet. A folder made is the kernel's one event (a file written is
// several, which may be read either side of the quiet spell's end).
func awaitNoticed(t *testing.T, watcher *Watcher, fake *clocktest.Fake, folder string) {
	t.Helper()
	mustMkdir(t, filepath.Join(folder, "made"))
	// The quiet spell's timer is armed once the change is seen: the test's word the folder is watched.
	seen, stopWaiting := context.WithTimeout(t.Context(), testutil.ReceiveLimit)
	isSeen := fake.AwaitArmed(seen, 1)
	stopWaiting()
	if !isSeen {
		t.Fatalf("the folder made in %s was never seen: the folder is not watched", folder)
	}
	fake.Advance(quiet)
	got := testutil.Receive(t, watcher.Changes(), "the folder made's notice")
	if want := (nodeproto.Changed{RootPath: folder, Path: wholeRoot}); got != want {
		t.Errorf("noticed %v; want %v", got, want)
	}
}
