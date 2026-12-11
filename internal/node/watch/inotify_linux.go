// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build linux

package watch

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"slices"
	"sync"
	"sync/atomic"
	"unsafe"

	"golang.org/x/sys/unix"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/pathtree"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// watchedEvents are what a folder's watch reports: an entry made, removed, moved, written or changed,
// and the folder itself removed or moved. IN_MODIFY keeps a copy in progress from looking quiet.
// Links are not followed, as a scan follows them only into roots, which have their own watches.
const watchedEvents = unix.IN_CREATE | unix.IN_DELETE | unix.IN_MOVED_FROM | unix.IN_MOVED_TO |
	unix.IN_CLOSE_WRITE | unix.IN_MODIFY | unix.IN_ATTRIB | unix.IN_DELETE_SELF | unix.IN_MOVE_SELF |
	unix.IN_ONLYDIR | unix.IN_DONT_FOLLOW | unix.IN_EXCL_UNLINK

// readBufferBytes holds many events at once: each is 16 bytes and its name.
const readBufferBytes = 64 << 10

// watchedFolder is a folder a watch descriptor names: the library folder it is in, and its path
// relative to it.
type watchedFolder struct {
	root   string
	folder string
}

// givenFolder is a library folder the kernel layer was given to watch.
type givenFolder struct {
	// media is the folder as a media root of its own, which it lists through; nil when it is not
	// watched.
	media *confine.MediaRoot
	// opened is media when the kernel layer opened it, a folder inside a configured root, to close
	// when the folder is no longer watched; nil for a configured root itself, which the node holds.
	opened *confine.MediaRoot
}

// kernelWatch is the node's inotify instance and the folders it watches.
type kernelWatch struct {
	watcher *Watcher
	// fd is the inotify instance's number, -1 once it is closed (closeInstance). Guarded by mutex.
	fd int

	// mutex is held by each change of the folders given and each event taken, so neither sees the
	// other half done.
	mutex sync.Mutex
	// folders are the watched folders by their descriptor, and descriptors by library folder and
	// folder. Guarded by mutex.
	folders     map[int32]watchedFolder
	descriptors map[watchedFolder]int32
	// given are the library folders it was given, watched or not. Guarded by mutex.
	given map[string]*givenFolder
	// isWatching are the library folders watched. Guarded by mutex.
	isWatching map[string]bool
	// leftAlone are the folders below a library folder left unwatched, their own refusal (isFoldersOwn),
	// by library folder and folder: each is tried again on any event naming it, as the chmod that lets
	// it be read. Guarded by mutex.
	leftAlone map[watchedFolder]bool
}

// watchKernel watches each library folder it is given, not on a network filesystem, with inotify, and
// reports each change to the watcher until ctx ends. A folder it cannot watch whole it does not watch
// at all, and says why. It starts from the folders Watch last named, so a watch opened afresh watches
// what the one before did.
//
// It runs on two goroutines, the read of the kernel's events here and the following of the folders
// given (follow), and a panic on either ends both and leaves this as a panic, for Watcher.Run's loop
// to open the watch afresh after its wait: the kernel's watches are never kept half followed, and no
// following outlives its watch to take a set of folders meant for the next.
func watchKernel(ctx context.Context, watcher *Watcher) {
	watcher.offerFolders()
	kernel, file, err := openKernel()
	if err != nil {
		watcher.refuseEvery(ctx, nodeproto.WatchCauseUnavailable, err.Error())
		return
	}
	kernel.watcher = watcher
	logger := watcher.logger
	stop := guard.AfterContext(ctx, logger, "watchKernelEnd", func() { kernel.closeInstance(file) })
	defer stop()
	defer kernel.closeInstance(file) // closed already, as a rule
	followCtx, stopFollowing := context.WithCancel(ctx)
	var following guard.Group
	// Deferred, so a panic in the read ends the following too, and closes what it opened.
	defer func() {
		stopFollowing()
		following.Wait()
		kernel.closeAll(ctx)
	}()
	var followingPanicked atomic.Bool
	following.Go(followCtx, logger, "watchFollow", func() {
		if guard.Run(followCtx, logger, "watchFollow", func() { kernel.follow(followCtx) }) {
			followingPanicked.Store(true)
			kernel.closeInstance(file) // ending the read
		}
	})
	readErr := kernel.read(ctx, file)
	stopFollowing()
	following.Wait()
	if followingPanicked.Load() {
		// The following's panic, logged with its stack under watchFollow, handed to this goroutine: a
		// panic is what has guard.Loop open the watch afresh, as one in the read does.
		panic("the kernel watch's following panicked (watchFollow)") //nolint:forbidigo // handed to guard.Loop
	}
	kernel.closeAll(ctx)
	if ctx.Err() == nil {
		watcher.refuseEvery(ctx, nodeproto.WatchCauseUnreadable, readErr.Error())
	}
}

// openKernel makes the inotify instance, watching nothing yet.
func openKernel() (*kernelWatch, *os.File, error) {
	instance, err := unix.InotifyInit1(unix.IN_CLOEXEC | unix.IN_NONBLOCK)
	if err != nil {
		return nil, nil, fmt.Errorf("the kernel gave no inotify instance: %w (fs.inotify.max_user_instances)", err)
	}
	// Non-blocking, so the runtime's poller waits on it and closing it ends a read in progress.
	file := os.NewFile(uintptr(instance), "inotify")
	return &kernelWatch{
		fd: instance, folders: map[int32]watchedFolder{}, descriptors: map[watchedFolder]int32{},
		given: map[string]*givenFolder{}, isWatching: map[string]bool{}, leftAlone: map[watchedFolder]bool{},
	}, file, nil
}

// closeInstance closes the inotify instance, which ends a read of it, and retires its number under the
// mutex, so no watch is added or removed by that number after: the kernel gives it to the next file
// opened, another kernel watch's among them, whose watch a removal would end. Closing it again does
// nothing.
func (kernel *kernelWatch) closeInstance(file *os.File) {
	kernel.mutex.Lock()
	defer kernel.mutex.Unlock()
	kernel.fd = -1
	_ = file.Close() //nolint:errcheck // closed once, or already: ending the read is all it is for
}

// follow watches the folders the watcher is given, as they change, until ctx ends.
func (kernel *kernelWatch) follow(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case folders := <-kernel.watcher.wanted:
			kernel.setFolders(ctx, folders)
		}
	}
}

// setFolders watches exactly folders: it stops watching each folder it was given that folders does not
// name, and starts each one they name that it was not given.
func (kernel *kernelWatch) setFolders(ctx context.Context, folders []string) {
	kernel.mutex.Lock()
	defer kernel.mutex.Unlock()
	for folder := range kernel.given {
		if !slices.Contains(folders, folder) {
			kernel.stopFolder(ctx, folder)
		}
	}
	for _, folder := range folders {
		if _, isGiven := kernel.given[folder]; !isGiven {
			kernel.startFolder(ctx, folder)
		}
	}
}

// startFolder watches a library folder and every folder below it, or none, saying which: one on a
// network filesystem (D27), one no configured root holds (D107), and one that cannot be watched whole
// are not watched. Its mutex is held.
func (kernel *kernelWatch) startFolder(ctx context.Context, folder string) {
	given := &givenFolder{}
	kernel.given[folder] = given
	watcher := kernel.watcher
	if watcher.options.IsOnNetworkFilesystem != nil && watcher.options.IsOnNetworkFilesystem(folder) {
		watcher.setState(ctx, nodeproto.RootWatch{
			RootPath: folder, Cause: nodeproto.WatchCauseNetworkFilesystem,
			Reason: "changes made elsewhere to a network or shared filesystem (another machine, or the " +
				"Windows side of a WSL drive) never reach this kernel",
		})
		return
	}
	root, relative, isHeld := confine.Holding(watcher.configured, folder)
	if !isHeld {
		watcher.logger.WarnContext(ctx, "refused to watch a folder no configured root holds",
			slogx.EventKey, "unconfiguredFolderRefused", "rootId", watcher.rootID(ctx, folder))
		watcher.setState(ctx, nodeproto.RootWatch{
			RootPath: folder, Cause: nodeproto.WatchCauseUnreadable,
			Reason: "no root this node was configured with holds it",
		})
		return
	}
	given.media = root
	if relative != wholeRoot {
		opened, err := root.Folder(relative)
		if err != nil {
			given.media = nil
			watcher.setState(ctx, nodeproto.RootWatch{
				RootPath: folder, Cause: nodeproto.WatchCauseUnreadable, Reason: err.Error(),
			})
			return
		}
		given.media, given.opened = opened, opened
	}
	if err := kernel.addTree(ctx, folder, wholeRoot); err != nil {
		kernel.unwatchFolder(ctx, folder, err)
		return
	}
	kernel.isWatching[folder] = true
	watcher.setState(ctx, nodeproto.RootWatch{RootPath: folder, IsWatching: true})
	watcher.logger.InfoContext(ctx, "started watching a library folder for changes",
		slogx.EventKey, "folderWatchStarted",
		"rootId", watcher.rootID(ctx, folder),
		"watchCount", kernel.watchCount(folder))
}

// stopFolder stops watching a library folder no longer given, and closes what it opened. Its mutex is
// held.
func (kernel *kernelWatch) stopFolder(ctx context.Context, folder string) {
	released := kernel.removeTree(folder, wholeRoot)
	kernel.closeGiven(ctx, folder)
	delete(kernel.given, folder)
	delete(kernel.isWatching, folder)
	kernel.watcher.logger.InfoContext(ctx, "stopped watching a library folder for changes",
		slogx.EventKey, "folderWatchStopped", "rootId", kernel.watcher.rootID(ctx, folder),
		"watchCount", released)
}

// closeGiven closes the media root opened for a library folder, if one was.
func (kernel *kernelWatch) closeGiven(ctx context.Context, folder string) {
	given := kernel.given[folder]
	if given == nil || given.opened == nil {
		return
	}
	if err := given.opened.Close(); err != nil {
		kernel.watcher.logger.WarnContext(ctx, "could not close a library folder",
			slogx.EventKey, "folderCloseFailed", "rootId", kernel.watcher.rootID(ctx, folder), "err", err)
	}
	given.opened = nil
}

// closeAll closes every library folder it opened, once it watches no more.
func (kernel *kernelWatch) closeAll(ctx context.Context) {
	kernel.mutex.Lock()
	defer kernel.mutex.Unlock()
	for folder := range kernel.given {
		kernel.closeGiven(ctx, folder)
	}
}

// unwatchFolder stops watching a library folder that cannot be watched, and says why: partly watched
// for a cause of the watcher's, as the watch limit, it would miss changes and look as if it did not.
// Its mutex is held.
func (kernel *kernelWatch) unwatchFolder(ctx context.Context, folder string, cause error) {
	kernel.removeTree(folder, wholeRoot)
	delete(kernel.isWatching, folder)
	state := nodeproto.RootWatch{RootPath: folder, Cause: nodeproto.WatchCauseUnreadable, Reason: cause.Error()}
	if errors.Is(cause, unix.ENOSPC) {
		state.Cause = nodeproto.WatchCauseWatchLimit
		state.Reason = "the folder has more folders than the kernel lets this user watch " +
			"(fs.inotify.max_user_watches): " + cause.Error()
	}
	kernel.watcher.setState(ctx, state)
}

// addTree watches folder, under the library folder root, and every folder below it. A folder below
// the library folder that cannot be watched for a cause of its own (isFoldersOwn) is left unwatched,
// with what is below it, and the rest is watched: one folder copied in before its permissions let this
// user read it does not silence the library. Its error is one the library folder cannot be watched
// through. Its mutex is held.
func (kernel *kernelWatch) addTree(ctx context.Context, root, folder string) error {
	entries, err := kernel.addFolder(root, folder)
	if err != nil {
		if folder == wholeRoot || !isFoldersOwn(err) {
			return err
		}
		if !errors.Is(err, fs.ErrNotExist) { // one gone is heard as gone by the folder it was in
			kernel.leaveAlone(ctx, root, folder, err)
		}
		return nil
	}
	delete(kernel.leftAlone, watchedFolder{root: root, folder: folder})
	for _, entry := range entries {
		if entry.Type()&fs.ModeType != fs.ModeDir {
			continue // a file, or a link, which is not followed
		}
		if err := kernel.addTree(ctx, root, path.Join(folder, entry.Name())); err != nil {
			return err
		}
	}
	return nil
}

// addFolder watches folder, under the library folder root, and lists it.
func (kernel *kernelWatch) addFolder(root, folder string) ([]fs.DirEntry, error) {
	given := kernel.given[root]
	if given == nil || given.media == nil {
		return nil, fmt.Errorf("watch %s: the library folder is not open", path.Join(root, folder))
	}
	descriptor, err := unix.InotifyAddWatch(kernel.fd, path.Join(root, folder), watchedEvents)
	if err != nil {
		return nil, fmt.Errorf("watch %s: %w", path.Join(root, folder), err)
	}
	watched := watchedFolder{root: root, folder: folder}
	kernel.folders[int32(descriptor)] = watched     //nolint:gosec // a descriptor is an int32 on the wire
	kernel.descriptors[watched] = int32(descriptor) //nolint:gosec // as above
	entries, err := given.media.ReadDir(folder)
	if err != nil {
		return nil, fmt.Errorf("list %s: %w", path.Join(root, folder), err)
	}
	return entries, nil
}

// isFoldersOwn reports whether a folder's watch failed for a cause of the folder's own, which leaves
// the rest of its library folder watchable: it refuses this user (EACCES, EPERM), or it is gone or no
// longer a folder (ENOENT, ENOTDIR). Every other cause is the watcher's, as the watch limit (ENOSPC),
// and ends the library folder's watch.
func isFoldersOwn(err error) bool {
	return errors.Is(err, fs.ErrPermission) || errors.Is(err, fs.ErrNotExist) || errors.Is(err, unix.ENOTDIR)
}

// leaveAlone remembers a folder left unwatched, to be tried again on an event naming it, and says so
// the first time. Its mutex is held.
func (kernel *kernelWatch) leaveAlone(ctx context.Context, root, folder string, cause error) {
	left := watchedFolder{root: root, folder: folder}
	if kernel.leftAlone[left] {
		return
	}
	kernel.leftAlone[left] = true
	reason := "refused"
	if errno := unix.Errno(0); errors.As(cause, &errno) {
		reason = errno.Error()
	}
	watcher := kernel.watcher
	watcher.logger.WarnContext(ctx, "left a folder in a library folder unwatched until it can be read; "+
		"the rest is watched",
		slogx.EventKey, "folderLeftUnwatched", "rootId", watcher.rootID(ctx, root), "reason", reason)
	watcher.logger.DebugContext(ctx, "the folder left unwatched",
		slogx.EventKey, "folderLeftUnwatched", "rootPath", root, "path", folder, "err", cause)
}

// watchLeftAlone tries again to watch a folder left unwatched that an event names, as its parent's
// IN_ATTRIB on a chmod; its changes meanwhile are covered by the event's notice of the folder it is
// in. A cause of the watcher's ends the library folder's watch, as for a folder made. Its mutex is
// held.
func (kernel *kernelWatch) watchLeftAlone(ctx context.Context, root, folder string) {
	left := watchedFolder{root: root, folder: folder}
	if !kernel.leftAlone[left] {
		return
	}
	if err := kernel.addTree(ctx, root, folder); err != nil {
		kernel.unwatchFolder(ctx, root, err)
		return
	}
	if !kernel.leftAlone[left] {
		kernel.watcher.logger.InfoContext(ctx, "watching a folder left unwatched, now it can be read",
			slogx.EventKey, "leftFolderWatched", "rootId", kernel.watcher.rootID(ctx, root))
	}
}

// removeTree stops watching folder, under the library folder root, and every folder below it, forgets
// those left unwatched, and says how many watches it released.
func (kernel *kernelWatch) removeTree(root, folder string) int {
	for left := range kernel.leftAlone {
		if left.root == root && isAtOrBelow(left.folder, folder) {
			delete(kernel.leftAlone, left)
		}
	}
	released := 0
	for watched, descriptor := range kernel.descriptors {
		if watched.root != root || !isAtOrBelow(watched.folder, folder) {
			continue
		}
		//nolint:errcheck,gosec // a descriptor the kernel gave, gone already if its folder is
		_, _ = unix.InotifyRmWatch(kernel.fd, uint32(descriptor))
		delete(kernel.descriptors, watched)
		delete(kernel.folders, descriptor)
		released++
	}
	return released
}

// watchCount is how many watches a library folder holds.
func (kernel *kernelWatch) watchCount(root string) int {
	count := 0
	for watched := range kernel.descriptors {
		if watched.root == root {
			count++
		}
	}
	return count
}

// read reads events until the instance is closed, and reports each change; a read that fails stops
// every watch, and is returned.
func (kernel *kernelWatch) read(ctx context.Context, file *os.File) error {
	buffer := make([]byte, readBufferBytes)
	for {
		count, err := file.Read(buffer)
		if err != nil {
			err = fmt.Errorf("reading the kernel's events failed: %w", err)
			if ctx.Err() == nil {
				kernel.unwatchEvery(ctx, err)
			}
			return err
		}
		kernel.take(ctx, buffer[:count])
	}
}

// unwatchEvery stops watching every library folder watched, for cause. Its mutex is released however
// it ends, so a panic in it leaves the watch's end (watchKernel) able to close what it opened.
func (kernel *kernelWatch) unwatchEvery(ctx context.Context, cause error) {
	kernel.mutex.Lock()
	defer kernel.mutex.Unlock()
	for folder := range kernel.isWatching {
		kernel.unwatchFolder(ctx, folder, cause)
	}
}

// take reports the changes a read's events say.
func (kernel *kernelWatch) take(ctx context.Context, events []byte) {
	kernel.mutex.Lock()
	defer kernel.mutex.Unlock()
	for offset := 0; offset+unix.SizeofInotifyEvent <= len(events); {
		event := (*unix.InotifyEvent)(unsafe.Pointer(&events[offset])) //nolint:gosec // the kernel's layout
		nameStart := offset + unix.SizeofInotifyEvent
		name := string(bytes.TrimRight(events[nameStart:nameStart+int(event.Len)], "\x00"))
		offset = nameStart + int(event.Len)
		kernel.takeEvent(ctx, event.Wd, event.Mask, name)
	}
}

// takeEvent reports one event's change, and follows folders made, moved in, moved out and removed. Its
// mutex is held.
func (kernel *kernelWatch) takeEvent(ctx context.Context, descriptor int32, mask uint32, name string) {
	if mask&unix.IN_Q_OVERFLOW != 0 {
		// Events were lost: every watched library folder is noticed whole.
		for folder := range kernel.isWatching {
			kernel.watcher.saw(ctx, folder, wholeRoot)
		}
		return
	}
	watched, isKnown := kernel.folders[descriptor]
	if !isKnown || !kernel.isWatching[watched.root] {
		return
	}
	switch {
	case mask&unix.IN_IGNORED != 0:
		delete(kernel.folders, descriptor)
		delete(kernel.descriptors, watched)
		return
	case mask&(unix.IN_DELETE_SELF|unix.IN_MOVE_SELF) != 0 && watched.folder == wholeRoot:
		kernel.unwatchFolder(ctx, watched.root, errors.New("the library folder itself was removed or moved"))
		kernel.watcher.saw(ctx, watched.root, wholeRoot)
		return
	case mask&unix.IN_ISDIR != 0 && mask&(unix.IN_CREATE|unix.IN_MOVED_TO) != 0:
		if err := kernel.addTree(ctx, watched.root, path.Join(watched.folder, name)); err != nil {
			kernel.unwatchFolder(ctx, watched.root, err)
		}
	case mask&unix.IN_ISDIR != 0 && mask&(unix.IN_MOVED_FROM|unix.IN_DELETE) != 0:
		kernel.removeTree(watched.root, path.Join(watched.folder, name))
	default:
		// A folder left unwatched is tried again on any event naming it, from the folder it is in or
		// from its own watch, where only its listing failed: its files arrived unheard meanwhile, and
		// this event's notice, of the folder holding it, scans them.
		kernel.watchLeftAlone(ctx, watched.root, path.Join(watched.folder, name))
	}
	kernel.watcher.saw(ctx, watched.root, watched.folder)
}

// isAtOrBelow reports whether folder is below, or is, above, both relative to one root.
func isAtOrBelow(folder, above string) bool {
	return above == wholeRoot || pathtree.IsAtOrUnder(folder, above)
}
