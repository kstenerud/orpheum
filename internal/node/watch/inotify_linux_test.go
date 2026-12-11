// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build linux

package watch

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/unix"

	"github.com/kstenerud/orpheum/internal/node/folderid"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// openWatched watches folders, each a configured root, with the kernel's events read until the test
// ends; the changes it sees arrive on the watcher's seen channel.
func openWatched(t *testing.T, options Options, folders ...string) (*Watcher, *kernelWatch) {
	t.Helper()
	watcher, kernel := openKernelOf(t, options, folders...)
	watchFolders(t, watcher, kernel, folders...)
	return watcher, kernel
}

// openKernelOf is a watcher of the configured roots, watching nothing yet, with the kernel's events
// read until the test ends.
func openKernelOf(t *testing.T, options Options, configured ...string) (*Watcher, *kernelWatch) {
	t.Helper()
	return openKernelLogging(t, nil, options, configured...)
}

// openKernelLogging is openKernelOf whose watcher logs to logger, when it is not nil.
func openKernelLogging(
	t *testing.T, logger *slog.Logger, options Options, configured ...string,
) (*Watcher, *kernelWatch) {
	t.Helper()
	watcher, _ := newWatcher(t, options, configured...)
	if logger != nil {
		watcher.logger = logger
	}
	watcher.Watch(nil)
	testutil.Receive(t, watcher.wanted, "the folders the core named first")
	kernel, file, err := openKernel()
	if err != nil {
		testutil.Require(t, "inotify", err)
	}
	kernel.watcher = watcher
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan struct{})
	go func() {
		defer close(done)
		_ = kernel.read(ctx, file) //nolint:errcheck // the file closes as the test ends
	}()
	t.Cleanup(func() {
		cancel()
		_ = file.Close() //nolint:errcheck // the read has ended or ends now
		testutil.Receive(t, done, "the kernel's reading to end")
		kernel.closeAll(ctx) // ended: it only logs
	})
	return watcher, kernel
}

// watchFolders gives the watcher folders to watch, as the core does, and has the kernel layer take
// them at once.
func watchFolders(t *testing.T, watcher *Watcher, kernel *kernelWatch, folders ...string) {
	t.Helper()
	watcher.Watch(folders)
	kernel.setFolders(t.Context(), testutil.Receive(t, watcher.wanted, "the folders to watch"))
}

// watchedFolders are every folder the kernel layer watches, by library folder and path below it.
func watchedFolders(kernel *kernelWatch) map[watchedFolder]bool {
	kernel.mutex.Lock()
	defer kernel.mutex.Unlock()
	watched := map[watchedFolder]bool{}
	for folder := range kernel.descriptors {
		watched[folder] = true
	}
	return watched
}

// nextSeen is the next change the kernel layer saw.
func nextSeen(t *testing.T, watcher *Watcher) seenChange {
	t.Helper()
	return testutil.Receive(t, watcher.seen, "a change the kernel saw")
}

func mustMkdir(t *testing.T, path string) {
	t.Helper()
	if err := os.MkdirAll(path, 0o750); err != nil {
		t.Fatal(err)
	}
}

func mustWrite(t *testing.T, path string) {
	t.Helper()
	if err := os.WriteFile(path, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
}

// seenUntil is the changes seen until one under folder of root arrives, which it returns.
func seenUntil(t *testing.T, watcher *Watcher, root, folder string) {
	t.Helper()
	for {
		if seen := nextSeen(t, watcher); seen.root == root && seen.folder == folder {
			return
		}
	}
}

func TestKernel_NoticesWhatChangesInEveryFolderAndInFoldersMadeSince(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	mustMkdir(t, filepath.Join(root, "Shows", "Dag"))
	watcher, _ := openWatched(t, Options{}, root)
	if states := watcher.States(); len(states) != 1 || !states[0].IsWatching {
		t.Fatalf("the root's watch is %+v, want it watched", states)
	}
	mustWrite(t, filepath.Join(root, "Shows", "Dag", "1.mkv"))
	seenUntil(t, watcher, root, "Shows/Dag")

	// Each folder is made once the one above it is watched: made together, Metropolis could be made after
	// Films was listed and before its own creation was read, and a file written in that gap is seen
	// as Films' change, not its own (the ./dev pre-commit, under load, 2026-10-24).
	mustMkdir(t, filepath.Join(root, "Films"))
	seenUntil(t, watcher, root, wholeRoot) // Films made in the root
	mustMkdir(t, filepath.Join(root, "Films", "Metropolis"))
	seenUntil(t, watcher, root, "Films") // Metropolis made in Films, which is watched
	mustWrite(t, filepath.Join(root, "Films", "Metropolis", "Metropolis.mkv"))
	seenUntil(t, watcher, root, "Films/Metropolis") // a folder made since is watched too

	//nolint:forbidigo // the test's own temporary folder, removed as a person would remove a show
	if err := os.RemoveAll(filepath.Join(root, "Shows", "Dag")); err != nil {
		t.Fatal(err)
	}
	seenUntil(t, watcher, root, "Shows") // a removed folder is noticed by the one it was in
}

func TestKernel_AnOverflowNoticesEveryRootWhole(t *testing.T) {
	t.Parallel()
	first, second := t.TempDir(), t.TempDir()
	watcher, kernel := openWatched(t, Options{}, first, second)
	kernel.mutex.Lock()
	kernel.takeEvent(t.Context(), -1, unix.IN_Q_OVERFLOW, "")
	kernel.mutex.Unlock()
	seen := map[string]string{}
	for range 2 {
		change := nextSeen(t, watcher)
		seen[change.root] = change.folder
	}
	if seen[first] != wholeRoot || seen[second] != wholeRoot {
		t.Errorf("after lost events the roots were noticed as %v, want each whole", seen)
	}
}

func TestKernel_ARootOnANetworkFilesystemIsNotWatchedAndSaysWhy(t *testing.T) {
	t.Parallel()
	local, network := t.TempDir(), t.TempDir()
	watcher, kernel := openWatched(t, Options{
		IsOnNetworkFilesystem: func(path string) bool { return path == network },
	}, local, network)
	states := map[string]nodeproto.RootWatch{}
	for _, state := range watcher.States() {
		states[state.RootPath] = state
	}
	if !states[local].IsWatching || states[network].IsWatching ||
		states[network].Cause != nodeproto.WatchCauseNetworkFilesystem {
		t.Errorf("the roots' watches are %+v; want the local one watched, the network one not, saying why", states)
	}
	// The reason holds for a WSL drive, whose changes come from Windows on the same machine (D314 §5).
	if !strings.Contains(states[network].Reason, "WSL") {
		t.Errorf("the network root's reason is %q; want it to name a WSL drive's Windows side too",
			states[network].Reason)
	}
	for watched := range watchedFolders(kernel) {
		if watched.root == network {
			t.Errorf("the network root's folder %q is watched", watched.folder)
		}
	}
}

func TestKernel_ARootThatCannotBeWatchedWholeIsNotWatchedAndSaysWhy(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	mustMkdir(t, filepath.Join(root, "Shows", "Dag"))
	watcher, kernel := openWatched(t, Options{}, root)
	kernel.mutex.Lock()
	kernel.unwatchFolder(t.Context(), root, fmt.Errorf("watch %s: %w", root, unix.ENOSPC))
	kernel.mutex.Unlock()
	if state := watcher.States()[0]; state.IsWatching || state.Cause != nodeproto.WatchCauseWatchLimit {
		t.Errorf("at the watch limit the root's watch is %+v, want not watched, at the limit", state)
	}
	for watched := range watchedFolders(kernel) {
		if watched.root == root {
			t.Errorf("the root's folder %q is still watched; want none of it", watched.folder)
		}
	}
	kernel.mutex.Lock()
	kernel.takeEvent(t.Context(), -1, unix.IN_Q_OVERFLOW, "")
	kernel.mutex.Unlock()
	select {
	case seen := <-watcher.seen:
		t.Errorf("a root not watched was noticed: %+v", seen)
	default:
	}
}

// A configured root wider than its libraries' folders is never walked: only the library folders the
// core names are watched, and a change elsewhere in the root is never seen (staging, 2026-10-27:
// /tank/media watched whole, thousands of watches, every library "has not started" for minutes).
func TestKernel_WatchesOnlyTheLibraryFoldersItIsGivenNeverTheRestOfTheirRoot(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	movies := filepath.Join(root, "video", "movies")
	mustMkdir(t, filepath.Join(movies, "Metropolis"))
	mustMkdir(t, filepath.Join(root, "audio", "Albums"))
	mustMkdir(t, filepath.Join(root, "books"))
	watcher, kernel := openKernelOf(t, Options{}, root)
	if watched := watchedFolders(kernel); len(watched) != 0 {
		t.Fatalf("before the core named a folder the watcher watches %v; want nothing", watched)
	}
	watchFolders(t, watcher, kernel, movies)
	want := map[watchedFolder]bool{{root: movies, folder: wholeRoot}: true, {root: movies, folder: "Metropolis"}: true}
	if watched := watchedFolders(kernel); !maps.Equal(watched, want) {
		t.Errorf("the watcher watches %v; want the library folder and its folders alone, %v", watched, want)
	}
	if states := watcher.States(); len(states) != 1 || states[0].RootPath != movies || !states[0].IsWatching {
		t.Errorf("the watches are %+v; want the library folder's alone, watched", states)
	}
	mustWrite(t, filepath.Join(root, "audio", "Albums", "1.flac"))
	mustWrite(t, filepath.Join(movies, "Metropolis", "Metropolis.mkv"))
	if seen := nextSeen(t, watcher); seen.root != movies || seen.folder != "Metropolis" {
		t.Errorf("the first change seen was %+v; want the library folder's, the root's other folders unwatched",
			seen)
	}
}

// Adding a folder to a library starts its watch; retiring it, or deleting its library, which the core
// says by no longer naming it, stops it, and its watch leaves the status.
func TestKernel_AFolderGivenIsWatchedAndOneNoLongerGivenIsNot(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	movies, shows := filepath.Join(root, "movies"), filepath.Join(root, "shows")
	mustMkdir(t, filepath.Join(movies, "Metropolis"))
	mustMkdir(t, filepath.Join(shows, "Dag"))
	watcher, kernel := openKernelOf(t, Options{}, root)
	watchFolders(t, watcher, kernel, movies)
	watchFolders(t, watcher, kernel, movies, shows)
	if states := watcher.States(); len(states) != 2 || !states[0].IsWatching || !states[1].IsWatching ||
		states[0].RootPath != movies || states[1].RootPath != shows {
		t.Fatalf("after a folder was added the watches are %+v; want both folders watched", states)
	}
	mustWrite(t, filepath.Join(shows, "Dag", "1.mkv"))
	seenUntil(t, watcher, shows, "Dag")

	watchFolders(t, watcher, kernel, shows)
	for watched := range watchedFolders(kernel) {
		if watched.root == movies {
			t.Errorf("the retired folder's %q is still watched", watched.folder)
		}
	}
	if states := watcher.States(); len(states) != 1 || states[0].RootPath != shows {
		t.Errorf("after a folder was retired the watches are %+v; want the other's alone", states)
	}
	watchFolders(t, watcher, kernel)
	if watched := watchedFolders(kernel); len(watched) != 0 {
		t.Errorf("with no library folder named the watcher watches %v; want nothing", watched)
	}
	if states := watcher.States(); len(states) != 0 {
		t.Errorf("with no library folder named the watches are %+v; want none", states)
	}
}

// A folder no configured root holds is refused, whatever the core names (D107).
func TestKernel_AFolderNoConfiguredRootHoldsIsNotWatchedAndSaysWhy(t *testing.T) {
	t.Parallel()
	root, outside := t.TempDir(), t.TempDir()
	watcher, kernel := openKernelOf(t, Options{}, root)
	watchFolders(t, watcher, kernel, outside, root+"/../"+filepath.Base(outside))
	states := watcher.States()
	if len(states) != 2 {
		t.Fatalf("the watches are %+v; want one for each folder named", states)
	}
	for _, state := range states {
		if state.IsWatching || state.Cause != nodeproto.WatchCauseUnreadable {
			t.Errorf("a folder outside the roots has the watch %+v; want it not watched, saying why", state)
		}
	}
	if watched := watchedFolders(kernel); len(watched) != 0 {
		t.Errorf("the watcher watches %v; want nothing outside its roots", watched)
	}
}

// The lines saying a library folder's watch started and stopped, and that a folder no configured root
// holds was refused, name the folder by the core's id of it, never by its path (proposals-2026-12-02
// E1, go.md §10).
func TestKernel_SaysAFoldersWatchStartedAndStoppedByItsID(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	movies := filepath.Join(root, "Movies")
	mustMkdir(t, movies)
	folders := folderid.New()
	folders.Take([]nodeproto.FolderName{{ID: 3, Path: movies}})
	logged := &testutil.Log{}
	logger := slog.New(slog.NewTextHandler(logged, &slog.HandlerOptions{Level: slog.LevelDebug}))
	watcher, kernel := openKernelLogging(t, logger, Options{Folders: folders}, root)
	outside := t.TempDir()
	watchFolders(t, watcher, kernel, movies, outside)
	watchFolders(t, watcher, kernel)
	logged.AwaitEvent(t, "folderWatchStarted", "level=INFO", "rootId=3 ")
	logged.AwaitEvent(t, "folderWatchStopped", "level=INFO", "rootId=3 ")
	logged.AwaitEvent(t, "unconfiguredFolderRefused", "level=WARN", "rootId=0")
	for line := range strings.Lines(logged.String()) {
		isPathed := strings.Contains(line, movies) || strings.Contains(line, outside)
		if isPathed && !strings.Contains(line, "level=DEBUG") {
			t.Errorf("a line above DEBUG names a folder's path: %s", line)
		}
	}
}

// requireUnprivileged fails the test where it runs as root, which reads a folder of mode 000: the
// refusal it needs never comes (D190 §2).
func requireUnprivileged(t *testing.T) {
	t.Helper()
	if os.Geteuid() == 0 {
		testutil.Require(t, "unprivileged-user",
			errors.New("the tests run as root, which can read and watch a mode-000 folder"))
	}
}

// mustMkdirLocked makes a folder this user cannot read, as one copied in before its permissions were
// set, and opens it again as the test ends so its temporary folder can be removed.
func mustMkdirLocked(t *testing.T, path string) {
	t.Helper()
	if err := os.Mkdir(path, 0o000); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(path, 0o750) }) //nolint:errcheck,gosec // already open, or gone
}

// A folder copied in before its permissions let the node read it is left unwatched alone, said once at
// WARN by its library folder's id: the library is still watched, and once the folder is opened (a
// chmod, heard as its parent's IN_ATTRIB) it is watched and its library folder noticed, for the files
// that arrived unheard (production, 2026-12-08: one such folder ended the whole root's watch).
func TestKernel_AFolderMadeThatCannotBeReadIsLeftAloneUntilItCanBe(t *testing.T) {
	t.Parallel()
	requireUnprivileged(t)
	root := t.TempDir()
	mustMkdir(t, filepath.Join(root, "Shows"))
	folders := folderid.New()
	folders.Take([]nodeproto.FolderName{{ID: 5, Path: root}})
	logged := &testutil.Log{}
	logger := slog.New(slog.NewTextHandler(logged, &slog.HandlerOptions{Level: slog.LevelDebug}))
	watcher, kernel := openKernelLogging(t, logger, Options{Folders: folders}, root)
	watchFolders(t, watcher, kernel, root)
	locked := filepath.Join(root, "Shows", "Dag")
	mustMkdirLocked(t, locked)
	seenUntil(t, watcher, root, "Shows")
	logged.AwaitEvent(t, "folderLeftUnwatched", "level=WARN", "rootId=5 ")
	if state := watcher.States()[0]; !state.IsWatching {
		t.Fatalf("after a folder it cannot read was made the root's watch is %+v; want it still watched", state)
	}
	if watchedFolders(kernel)[watchedFolder{root: root, folder: "Shows/Dag"}] {
		t.Errorf("the folder it cannot read is watched")
	}
	mustWrite(t, filepath.Join(root, "Shows", "1.mkv"))
	seenUntil(t, watcher, root, "Shows") // the rest of the library is still heard

	if err := os.Chmod(locked, 0o750); err != nil { //nolint:gosec // a folder, opened as a person would
		t.Fatal(err)
	}
	seenUntil(t, watcher, root, "Shows") // the chmod notices the folder holding it
	logged.AwaitEvent(t, "leftFolderWatched", "level=INFO", "rootId=5")
	mustWrite(t, filepath.Join(locked, "1.mkv"))
	seenUntil(t, watcher, root, "Shows/Dag") // and it is watched from then
	if count := len(testutil.LinesWith(logged.String(), "folderLeftUnwatched")); count != 2 {
		t.Errorf("the folder left unwatched was said in %d lines; want once at WARN and once at DEBUG:\n%s",
			count, logged)
	}
	testutil.RequirePathOnlyAtDebug(t, logged.String(), "folderLeftUnwatched", root, "rootId=5")
}

// A folder below a library folder that cannot be read as its watch starts is left alone, and the rest
// watched; the library folder itself unreadable is not watched at all.
func TestKernel_AFolderInsideThatCannotBeReadAtTheStartIsLeftAloneTheRestWatched(t *testing.T) {
	t.Parallel()
	requireUnprivileged(t)
	root := t.TempDir()
	mustMkdir(t, filepath.Join(root, "Films", "Metropolis"))
	mustMkdirLocked(t, filepath.Join(root, "Films", "Locked"))
	mustMkdir(t, filepath.Join(root, "Shows", "Dag"))
	watcher, kernel := openWatched(t, Options{}, root)
	if state := watcher.States()[0]; !state.IsWatching {
		t.Fatalf("with one folder it cannot read the root's watch is %+v; want the rest watched", state)
	}
	watched := watchedFolders(kernel)
	for _, folder := range []string{wholeRoot, "Films", "Films/Metropolis", "Shows", "Shows/Dag"} {
		if !watched[watchedFolder{root: root, folder: folder}] {
			t.Errorf("the folder %q, after the one it cannot read, is not watched; watched are %v", folder, watched)
		}
	}

	if err := os.Chmod(root, 0o000); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(root, 0o750) }) //nolint:errcheck,gosec // opened for its removal
	kernel.mutex.Lock()
	err := kernel.addTree(t.Context(), root, wholeRoot)
	kernel.mutex.Unlock()
	if err == nil {
		t.Errorf("a library folder it cannot read was taken as watched; want its refusal returned")
	}
}

// What is a folder's own fault leaves the rest of its library folder watched; what is the watcher's,
// as the watch limit, does not.
func TestIsFoldersOwn_IsAFoldersRefusalOrAbsenceAlone(t *testing.T) {
	t.Parallel()
	for err, want := range map[error]bool{
		fmt.Errorf("watch x: %w", unix.EACCES):  true,
		fmt.Errorf("list x: %w", unix.EPERM):    true,
		fmt.Errorf("watch x: %w", unix.ENOENT):  true,
		fmt.Errorf("watch x: %w", unix.ENOTDIR): true,
		fmt.Errorf("watch x: %w", unix.ENOSPC):  false,
		fmt.Errorf("watch x: %w", unix.ENOMEM):  false,
		fmt.Errorf("list x: %w", unix.EIO):      false,
	} {
		if got := isFoldersOwn(err); got != want {
			t.Errorf("isFoldersOwn(%v) = %v; want %v", err, got, want)
		}
	}
}

// A kernel watch whose instance is closed adds and removes no watch by its number after, as its read's
// failure stops its folders: the kernel gives the number to the next file opened, here another kernel
// watch's, whose watch of the same folder a removal by the closed one's number would end unheard. Not
// parallel, so the next instance the process opens is given the number closed.
func TestKernel_AClosedWatchEndsNoWatchOfTheInstanceGivenItsNumberAfter(t *testing.T) {
	library := t.TempDir()
	watcher, _ := newWatcher(t, Options{}, library)
	closed, closedFile, err := openKernel()
	if err != nil {
		testutil.Require(t, "inotify", err)
	}
	closed.watcher = watcher
	closed.setFolders(t.Context(), []string{library})
	number := closed.fd
	closed.closeInstance(closedFile)
	reopened, reopenedFile, err := openKernel()
	if err != nil {
		testutil.Require(t, "inotify", err)
	}
	defer reopened.closeInstance(reopenedFile)
	if reopened.fd != number {
		t.Fatalf("the kernel gave the next instance %d, not the number closed, %d", reopened.fd, number)
	}
	reopened.watcher = watcher
	reopened.setFolders(t.Context(), []string{library})
	// What the closed watch's read does as it ends, the read failing.
	closed.unwatchEvery(t.Context(), errors.New("reading the kernel's events failed"))
	descriptor := reopened.descriptors[watchedFolder{root: library, folder: wholeRoot}]
	//nolint:gosec // a descriptor the kernel gave
	if _, err := unix.InotifyRmWatch(reopened.fd, uint32(descriptor)); err != nil {
		t.Errorf("the next instance's watch of the library was ended by the closed one: %v", err)
	}
}
