// SPDX-License-Identifier: AGPL-3.0-or-later

package byteserver

import (
	"context"
	"io/fs"
	"os"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
)

// OpeningWith has the server open each file with open, as a test's disk does.
func (server *Server) OpeningWith(
	open func(roots map[string]*confine.MediaRoot, named nodeproto.BytesFile) (*os.File, fs.FileInfo, error),
) *Server {
	server.openFile = open
	return server
}

// ProbingWith has the server read a place's facts with facts, as a test's disk does.
func (server *Server) ProbingWith(facts func(root *confine.MediaRoot, relative string) (confine.Facts, error)) *Server {
	server.placeFacts = facts
	return server
}

// ProbeAsks are how many asks share the probe of root running; 0 when none runs.
func (server *Server) ProbeAsks(root string) int {
	server.probes.mutex.Lock()
	defer server.probes.mutex.Unlock()
	if call, isRunning := server.probes.running[root]; isRunning {
		return call.asks
	}
	return 0
}

// ListingFoldersWith has the server list a folder's folders with list, as a test's disk does: a
// folder holding those folders alone.
func (server *Server) ListingFoldersWith(
	list func(root *confine.MediaRoot, relative string) ([]string, error),
) *Server {
	server.contents = func(root *confine.MediaRoot, relative string, _ bool) (confine.FolderContents, error) {
		folders, err := list(root, relative)
		return confine.FolderContents{Folders: folders}, err
	}
	return server
}

// ReadingContentsWith has the server read a folder's contents with read, as a test's disk does.
func (server *Server) ReadingContentsWith(
	read func(root *confine.MediaRoot, relative string, includesFiles bool) (confine.FolderContents, error),
) *Server {
	server.contents = read
	return server
}

// CountingVideosWith has the server count a folder's videos with count, as a test's disk does, timing
// a listing's counts by countClock.
func (server *Server) CountingVideosWith(
	count func(ctx context.Context, root *confine.MediaRoot, relative string) (int64, error), countClock clock.Clock,
) *Server {
	server.countVideos, server.countClock = count, countClock
	return server
}
