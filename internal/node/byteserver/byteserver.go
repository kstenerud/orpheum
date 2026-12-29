// SPDX-License-Identifier: AGPL-3.0-or-later

package byteserver

import (
	"context"
	"encoding/base64"
	"errors"
	"io/fs"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/diskwatch"
	"github.com/kstenerud/orpheum/internal/node/folderid"
	"github.com/kstenerud/orpheum/internal/node/namedfile"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/readonly"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Server answers the node's byte socket.
type Server struct {
	roots map[string]*confine.MediaRoot
	// folders are the core's ids of the node's folders, which its lines at INFO and above name a
	// folder by (NamingFolders); nil names every folder 0.
	folders *folderid.Index
	// stores are the node's stores of chunks, whose files it opens checked against their records
	// (D392 §4); nil on a node that has none.
	stores Stores
	// storeServedHook is told each store a file was served from, by its directory, as its last use
	// (D217 §5).
	storeServedHook func(storeDir string)
	// payloadHashes remembers each file's payload hash, so a player's range requests hash it once.
	payloadHashes *namedfile.Hashes
	// results are the results the node holds, too large to post; nil serves none.
	results Results
	// disks is the gate a file's open goes through, the node's agent sharing it, and openWindow how
	// long the open may take; nil opens unwatched (WatchingOpens).
	disks      *diskwatch.Gate
	openWindow time.Duration
	// openFile opens a file a request names: the payload hashes' OpenNamed; a test's may fail as a
	// disk that does not answer does.
	openFile func(roots map[string]*confine.MediaRoot, named nodeproto.BytesFile) (*os.File, fs.FileInfo, error)
	// probes are the probes of the roots running (D327).
	probes sharedReads[nodeproto.PlaceProbe]
	// placeFacts reads the facts of a place inside a root, relative to it: (*confine.MediaRoot).FactsOf;
	// a test's may block as a disk that does not answer does.
	placeFacts func(root *confine.MediaRoot, relative string) (confine.Facts, error)
	// folderListings are the listings of folders running, for an admin choosing a library folder
	// (D359 §2).
	folderListings sharedReads[nodeproto.FolderListing]
	// contents reads a folder inside a root, relative to it, its files too when includesFiles:
	// (*confine.MediaRoot).Contents; a test's may block as a disk that does not answer does.
	contents func(root *confine.MediaRoot, relative string, includesFiles bool) (confine.FolderContents, error)
	// countVideos counts the videos in a folder inside a root, relative to it, and below it:
	// countVideosIn; a test's may block as a disk that does not answer does. countClock times a
	// listing's counts against folderCountBudget.
	countVideos func(ctx context.Context, root *confine.MediaRoot, relative string) (int64, error)
	countClock  clock.Clock
	// volumeAt says what can be told of a volume at a folder a listing reads, by its path, nil when
	// nothing; nil tells none (TellingVolumes).
	volumeAt func(folder string) *nodeproto.FolderVolume
	// logger logs each folder listing, timed by clock; nil logs nothing (LoggingTo).
	logger *slog.Logger
	clock  clock.Clock
	// recent is the node process's recent log, read as of recentClock's now; nil answers none
	// (ServingRecentLog).
	recent      *slogx.Recent
	recentClock clock.Clock
	// walkReads are the folder search's reads of folders, running or answered and not yet taken,
	// timed by walkClock, which times its pages too; notWalked are the roots it passes over
	// (WalkingFolders).
	walkReads walkReads
	walkClock clock.Clock
	notWalked []string
}

// LoggingTo has the server log to logger what an admin's folder listings asked and found, and how
// long each took by clockSource (D359 §5).
func (server *Server) LoggingTo(logger *slog.Logger, clockSource clock.Clock) *Server {
	server.logger, server.clock = logger, clockSource
	return server
}

// TellingVolumes has each readable folder listing say what volumeAt tells of a volume at the folder,
// by its path: hardware.Volumes.At (D884 §6). It reads the system's tables, never the folder's disk.
func (server *Server) TellingVolumes(volumeAt func(folder string) *nodeproto.FolderVolume) *Server {
	server.volumeAt = volumeAt
	return server
}

// NamingFolders has the server's lines at INFO and above name a folder by the core's id of it in
// folders, the agent's, in place of its path (proposals-2026-12-02 E1); without it they name it 0.
func (server *Server) NamingFolders(folders *folderid.Index) *Server {
	server.folders = folders
	return server
}

// WatchingOpens has the server open each file through the node's disk gate, answering one that does
// not open within window, its disk not answering, with 504 and the root in HeaderStalledRoot, as one
// whose root holds a stuck reading at once (D233 §10).
func (server *Server) WatchingOpens(disks *diskwatch.Gate, window time.Duration) *Server {
	server.disks, server.openWindow = disks, window
	return server
}

// SharingHashes has the server remember payload hashes in hashes, which the node's agent shares, so
// a film a run opened is not hashed again for its range requests, nor the other way round.
func (server *Server) SharingHashes(hashes *namedfile.Hashes) *Server {
	server.payloadHashes = hashes
	server.openFile = hashes.OpenNamed
	return server
}

// New returns a server over the node's roots; it serves no store's file until it is given the stores
// (ServingStores).
func New(roots []*confine.MediaRoot) *Server {
	byPath := make(map[string]*confine.MediaRoot, len(roots))
	for _, root := range roots {
		byPath[root.Path()] = root
	}
	server := &Server{roots: byPath, payloadHashes: namedfile.NewHashes()}
	server.openFile = server.payloadHashes.OpenNamed
	server.placeFacts = (*confine.MediaRoot).FactsOf
	server.contents = (*confine.MediaRoot).Contents
	server.countVideos, server.countClock = countVideosIn, clock.System{}
	server.walkClock = clock.System{}
	return server
}

// Results are the results a node holds, too large to post, by their attempt's token:
// agent.HeldResults.
type Results interface {
	Result(token string) ([]byte, bool)
}

// ServingResults has the server serve the results the node holds (nodeproto.PathBytesResult).
func (server *Server) ServingResults(results Results) *Server {
	server.results = results
	return server
}

// Stores are the node's stores of chunks in its prepared directory: prepared.Shelf.
type Stores interface {
	// OpenChecked opens a store's init or chunk once its size and bytes are what its record says, and
	// false when it is not made: never made, or found missing, damaged or unrecorded, and dropped, so
	// it is made again when asked for (D392 §4). The caller closes what it opened.
	OpenChecked(ctx context.Context, storeDir, name string) (*os.File, fs.FileInfo, bool)
}

// ServingStores has the server serve the files of the node's stores of chunks, each checked first.
func (server *Server) ServingStores(stores Stores) *Server {
	server.stores = stores
	return server
}

// OnStoreServed has the server tell served each time it serves one of a store's files, naming the
// store by its directory, <file_id>/chunks-<stream>/<grid_id>: the node's record of its last use, by
// which it evicts (D217 §5).
func (server *Server) OnStoreServed(served func(storeDir string)) *Server {
	server.storeServedHook = served
	return server
}

// Handler is the socket's HTTP handler: GET and HEAD only.
func (server *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET "+nodeproto.PathBytesFile, server.serveFile)
	mux.HandleFunc("GET "+nodeproto.PathBytesChunks+"{name...}", server.serveStoreFile)
	mux.HandleFunc("GET "+nodeproto.PathBytesResult+"{token}", server.serveResult)
	mux.HandleFunc("GET "+nodeproto.PathBytesProbe, server.serveProbe)
	mux.HandleFunc("GET "+nodeproto.PathBytesFolders, server.serveFolders)
	mux.HandleFunc("GET "+nodeproto.PathBytesFolderNames, server.serveFolderNames)
	mux.HandleFunc("GET "+nodeproto.PathBytesRecentLog, server.serveRecentLog)
	return mux
}

// serveResult serves a result the node holds, too large to post, by its attempt's token, as the
// node encoded it: JSON, which the core checks against the size and hash the post named.
func (server *Server) serveResult(writer http.ResponseWriter, request *http.Request) {
	var encoded []byte
	isHeld := false
	if server.results != nil {
		encoded, isHeld = server.results.Result(request.PathValue("token"))
	}
	if !isHeld {
		http.Error(writer, "no result is held for this attempt", http.StatusNotFound)
		return
	}
	writer.Header().Set("Content-Type", "application/json")
	// The node's own JSON, on its private socket, to the core: no page renders it.
	_, _ = writer.Write(encoded) //nolint:errcheck,gosec // a core that hung up asks again; as above
}

// serveFile serves nodeproto.PathBytesFile: a file's bytes, honouring Range and If-Range, once its
// payload hash is the one the core asked for.
func (server *Server) serveFile(writer http.ResponseWriter, request *http.Request) {
	named := namedIn(request.URL.Query())
	file, info, err := server.openNamed(request.Context(), named)
	if server.refusedOpen(request.Context(), writer, named, err) {
		return
	}
	defer readonly.Close(file)
	payloadHash := strings.ToLower(named.PayloadHash) // as hex writes it
	writer.Header().Set("Content-Type", "application/octet-stream")
	writer.Header().Set("ETag", `"`+payloadHash+`"`)
	http.ServeContent(writer, request, "", info.ModTime(), file)
}

// namedIn is the file a query names, as nodeproto.BytesFile.Target writes it: a path that is not
// base64url is no path, which opening refuses as a bad name.
func namedIn(query url.Values) nodeproto.BytesFile {
	rawPath, pathErr := base64.RawURLEncoding.DecodeString(query.Get("path"))
	if pathErr != nil {
		rawPath = nil // named with no path
	}
	fileID, idErr := strconv.ParseInt(query.Get(nodeproto.QueryFileID), 10, 64)
	if idErr != nil {
		fileID = 0 // named with no id, which only the node's lines read
	}
	return nodeproto.BytesFile{
		RootPath: query.Get("rootPath"), Path: rawPath, PayloadHash: query.Get("payloadHash"), FileID: fileID,
	}
}

// refusedOpen answers the failure to open the file named, as every route that opens one answers it,
// and says whether there was one: a disk not answering is 504 naming its root (D233 §10), a file that
// is not the one named 409 (D100), a bad name 400, and a file that is not there 404. Each refusal is
// logged with its reason, its root and the payload hash, the file's identity the node knows, at warn
// for a 500 or 504 and at info otherwise; the file's path, and the error, which names it, only at
// debug (the logging drill of 2026-12-01, report 2).
func (server *Server) refusedOpen(
	ctx context.Context, writer http.ResponseWriter, named nodeproto.BytesFile, err error,
) bool {
	if err == nil {
		return false
	}
	status, reason, message := http.StatusNotFound, "notThere", "no such file under the root"
	switch {
	case errors.Is(err, diskwatch.ErrStalled), diskwatch.IsDiskFailure(err):
		writer.Header().Set(nodeproto.HeaderStalledRoot, named.RootPath)
		status, reason, message = http.StatusGatewayTimeout, "diskStalled", "the disk this file is on is not answering"
	case errors.Is(err, namedfile.ErrNoRoot):
		reason, message = "noSuchRoot", "the root is not one of this node's"
	case errors.Is(err, namedfile.ErrBadName):
		status, reason, message = http.StatusBadRequest, "badName",
			"want rootPath, path (base64url) and payloadHash (hex)"
	case errors.Is(err, namedfile.ErrChanged):
		// D100: the core named a file by its payload hash, and this is no longer that file.
		status, reason, message = http.StatusConflict, "changed", "the file at this path is not the one asked for"
	case errors.Is(err, namedfile.ErrUnhashable):
		status, reason, message = http.StatusInternalServerError, "unhashable", "the file cannot be read"
	case errors.Is(err, namedfile.ErrNotRegular):
		reason, message = "notRegular", "not a regular file"
	}
	server.logRefusedOpen(ctx, named, status, reason, err)
	http.Error(writer, message, status)
	return true
}

// eventFileOpenRefused is slogx.EventKey's value for a file's open that the node refused.
const eventFileOpenRefused = "fileOpenRefused"

// logRefusedOpen logs a refused open of the file named (refusedOpen).
func (server *Server) logRefusedOpen(
	ctx context.Context, named nodeproto.BytesFile, status int, reason string, err error,
) {
	if server.logger == nil {
		return
	}
	attributes := []any{
		slogx.EventKey, eventFileOpenRefused, "status", status, "reason", reason,
		"rootId", server.folders.Said(ctx, server.logger, named.RootPath),
		"payloadHash", named.PayloadHash, "fileId", named.FileID,
	}
	if status >= http.StatusInternalServerError {
		server.logger.WarnContext(ctx, "refused to open a file it was asked for", attributes...)
	} else {
		server.logger.InfoContext(ctx, "refused to open a file it was asked for", attributes...)
	}
	server.logger.DebugContext(ctx, "the file it refused to open", slogx.EventKey, eventFileOpenRefused,
		"rootPath", named.RootPath, "path", string(named.Path), "payloadHash", named.PayloadHash,
		"fileId", named.FileID, "err", err)
}

// openNamed opens the file named through the disk gate, when the server has one.
func (server *Server) openNamed(ctx context.Context, named nodeproto.BytesFile) (*os.File, fs.FileInfo, error) {
	if server.disks == nil {
		return server.openFile(server.roots, named)
	}
	type opened struct {
		file *os.File
		info fs.FileInfo
	}
	operation := diskwatch.Operation{
		Root: server.gateRootOf(named.RootPath), Path: named.RootPath + "/" + string(named.Path),
		Window: server.openWindow,
	}
	got, err := diskwatch.Run(ctx, server.disks, operation, func() (opened, error) {
		file, info, openErr := server.openFile(server.roots, named)
		return opened{file: file, info: info}, openErr
	}, func(late opened) { readonly.Close(late.file) })
	if err != nil {
		return nil, nil, err
	}
	return got.file, got.info, nil
}

// gateRootOf is the disk gate's key for a file under rootPath: the configured root holding it, a
// library folder's own, so one stuck share holds one reading (D359 §1).
func (server *Server) gateRootOf(rootPath string) string {
	if root, _, isHeld := confine.Holding(server.roots, rootPath); isHeld {
		return root.Path()
	}
	return rootPath
}

// storeNamePattern is the only shape a store's file may be named by: "<file_id>/chunks-<stream>/<grid_id>/"
// and then its init or a chunk (D247 §10).
var storeNamePattern = regexp.MustCompile(`^[1-9]\d{0,18}/chunks-[a-z0-9-]{1,40}/[0-9a-f]{16,64}/` +
	`(init\.mp4|\d{5,9}\.m4s)$`)

// serveStoreFile serves a store's init or one of its chunks, from the prepared directory, counting it
// a use of its store, <file_id>/chunks-<stream>/<grid_id>, which eviction reads (D217 §5). A name
// that is not a store's is refused before anything is opened; a file is served only once its size and
// every byte are what its record says, and one that is not, dropped, is as one not made yet (D392 §4):
// a 404, which the core waits on while a run makes it.
func (server *Server) serveStoreFile(writer http.ResponseWriter, request *http.Request) {
	const notFound = "no such chunk"
	name := request.PathValue("name")
	if server.stores == nil || !storeNamePattern.MatchString(name) {
		http.Error(writer, notFound, http.StatusNotFound)
		return
	}
	parts := strings.SplitN(name, "/", 4)
	storeDir := strings.Join(parts[:3], "/")
	file, info, isMade := server.stores.OpenChecked(request.Context(), storeDir, parts[3])
	if !isMade {
		http.Error(writer, notFound, http.StatusNotFound)
		return
	}
	defer readonly.Close(file)
	if server.storeServedHook != nil {
		server.storeServedHook(storeDir)
	}
	contentType := "video/mp4"
	if path.Ext(name) == ".m4s" {
		contentType = "video/iso.segment"
	}
	writer.Header().Set("Content-Type", contentType)
	http.ServeContent(writer, request, "", info.ModTime(), file)
}
