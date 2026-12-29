// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/unixsocket"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// ErrNodeSilent is a node the core cannot reach: it has not said hello, or its byte socket does
// not answer.
var ErrNodeSilent = errors.New("the node is not answering")

// ByteSocketClient reads from a node's byte socket (cut-a §4): the core's only way to a media file's
// bytes, since it never opens one itself (D193 §1). Where each node's socket is, its hello says
// (D242 §7).
type ByteSocketClient struct {
	service *Service
	// disks make a root unavailable when its node says its disk does not answer (DiskStalls).
	disks DiskStalls

	mutex sync.Mutex
	// clientBySocket is a client for each socket a node's hello named; guarded by mutex.
	clientBySocket map[string]*http.Client
}

// NewByteSocketClient reads from the byte sockets of the nodes the service has heard from, telling
// disks of a root whose disk a node says does not answer.
func NewByteSocketClient(service *Service, disks DiskStalls) *ByteSocketClient {
	return &ByteSocketClient{service: service, disks: disks, clientBySocket: map[string]*http.Client{}}
}

// StalledRootError is a read a node answered that a root's disk does not answer: the root is
// unavailable since Since, until a scan reads it again (D233 §10, D241).
type StalledRootError struct {
	NodeID   int64
	RootPath string
	// RootID is the core's id of the root, which the log names it by (FolderID).
	RootID int64
	Since  time.Time
}

func (stalled *StalledRootError) Error() string {
	return fmt.Sprintf("node %d's root %s: %s", stalled.NodeID, stalled.RootPath, ErrStalledOnDisk)
}

func (*StalledRootError) Unwrap() error { return ErrStalledOnDisk }

// clientFor is the client for the socket at socketPath, made on first use.
func (socketClient *ByteSocketClient) clientFor(socketPath string) *http.Client {
	socketClient.mutex.Lock()
	defer socketClient.mutex.Unlock()
	client, found := socketClient.clientBySocket[socketPath]
	if !found {
		// A player's reads come one range after another; keep the connection for the next. Four is
		// a few players at once, each with a request in flight; more would only hold idle sockets.
		client = unixsocket.Client(socketPath, 4)
		socketClient.clientBySocket[socketPath] = client
	}
	return client
}

// Do sends one GET or HEAD to the node's byte socket, for the path and query in target. The
// caller closes the response's body.
func (socketClient *ByteSocketClient) Do(ctx context.Context, nodeID int64, method, target string, header http.Header) (
	*http.Response, error,
) {
	socketPath, found := socketClient.service.byteSocketPath(nodeID)
	if !found || !socketClient.service.IsConnected(ctx, nodeID) {
		return nil, ErrNodeSilent
	}
	request, err := http.NewRequestWithContext(ctx, method, "http://node"+target, http.NoBody)
	if err != nil {
		return nil, fmt.Errorf("build a request to the node: %w", err)
	}
	request.Header = header
	response, err := socketClient.clientFor(socketPath).Do(request)
	if err != nil {
		return nil, errors.Join(ErrNodeSilent, err)
	}
	if root := response.Header.Get(nodeproto.HeaderStalledRoot); response.StatusCode == http.StatusGatewayTimeout &&
		root != "" {
		_ = response.Body.Close() //nolint:errcheck // the answer is the header's
		_, since, markErr := socketClient.disks.MarkStalled(ctx, nodeID, root, "")
		if markErr != nil {
			return nil, fmt.Errorf("make root %s unavailable after its disk did not answer: %w", root, markErr)
		}
		rootID := FolderID(ctx, socketClient.service.database, socketClient.service.logger, nodeID, root)
		return nil, &StalledRootError{NodeID: nodeID, RootPath: root, RootID: rootID, Since: since}
	}
	return response, nil
}

// ReadHeldResult fetches a result the node holds, too large to post, from its byte socket by the
// attempt's token, and takes it only whole: at the size and SHA-256 the post named, within
// maxResultBytes, and for the same job and attempt (D234 §5). The post that named it is posted.
func (socketClient *ByteSocketClient) ReadHeldResult(
	ctx context.Context, nodeID int64, posted nodeproto.Result,
) (nodeproto.Result, error) {
	held := posted.Held
	if held.SizeBytes <= 0 || held.SizeBytes > maxResultBytes {
		return nodeproto.Result{}, fmt.Errorf("a held result of %d bytes, past %d: %w", held.SizeBytes,
			maxResultBytes, ErrMalformedResult)
	}
	response, err := socketClient.Do(ctx, nodeID, http.MethodGet, nodeproto.PathBytesResult+posted.AttemptToken, nil)
	if err != nil {
		return nodeproto.Result{}, fmt.Errorf("fetch job %d's held result: %w", posted.JobID, err)
	}
	defer func() { _ = response.Body.Close() }() //nolint:errcheck // read-only
	if response.StatusCode != http.StatusOK {
		return nodeproto.Result{}, fmt.Errorf("fetch job %d's held result: the node answered %s", posted.JobID,
			response.Status)
	}
	encoded, err := io.ReadAll(io.LimitReader(response.Body, held.SizeBytes+1))
	if err != nil {
		return nodeproto.Result{}, fmt.Errorf("read job %d's held result: %w", posted.JobID, err)
	}
	return takeHeld(posted, encoded)
}

// ProbePlace asks a node whether one of its roots can be read now, on its byte socket, outside every
// queue: the node answers without a slot or a reader, one probe of a root at a time shared by every
// ask (D327). The caller bounds its wait by ctx; the node's probe goes on, for the next ask.
func (socketClient *ByteSocketClient) ProbePlace(ctx context.Context, nodeID int64, root string) (
	nodeproto.PlaceProbe, error,
) {
	target := nodeproto.ProbeRequest{Path: root}.Target()
	probe, err := askAnswer[nodeproto.PlaceProbe](ctx, socketClient, nodeID, target, maxProbeBytes)
	if err != nil {
		return nodeproto.PlaceProbe{}, fmt.Errorf("probe root %s on node %d: %w", root, nodeID, err)
	}
	return probe, nil
}

// maxProbeBytes bounds a probe's answer: a few short fields, and a failure's text.
const maxProbeBytes = 64 << 10

// ListFolders asks a node for the folders in a folder, one of its roots or a folder inside one, and its
// files where request asks, on its byte socket, outside every queue, for an admin choosing a library
// folder (D359 §2, file-picker.md §4). The caller bounds its wait by ctx; the node's listing goes on,
// shared by the next ask that asks the same.
func (socketClient *ByteSocketClient) ListFolders(
	ctx context.Context, nodeID int64, request nodeproto.FoldersRequest,
) (nodeproto.FolderListing, error) {
	listing, err := askAnswer[nodeproto.FolderListing](ctx, socketClient, nodeID, request.Target(),
		maxFolderListingBytes)
	if err != nil {
		return nodeproto.FolderListing{}, fmt.Errorf("list the folders in %s on node %d: %w", request.Path, nodeID,
			err)
	}
	return listing, nil
}

// FolderNames asks a node for a page of its folders' paths, the folder search's, on its byte socket,
// outside every queue (file-picker.md §6). The caller bounds its wait by ctx; the node's reads go on,
// shared by the next page that asks.
func (socketClient *ByteSocketClient) FolderNames(
	ctx context.Context, nodeID int64, request nodeproto.FolderNamesRequest,
) (nodeproto.FolderNamesPage, error) {
	page, err := askAnswer[nodeproto.FolderNamesPage](ctx, socketClient, nodeID, request.Target(),
		maxFolderNamesBytes)
	if err != nil {
		return nodeproto.FolderNamesPage{}, fmt.Errorf("ask node %d for a page of its folders: %w", nodeID, err)
	}
	return page, nil
}

// maxFolderNamesBytes bounds a page of the folder search: nodeproto.FolderNamesMost paths, each of
// 4 KiB at most as Linux bounds one, and its cursor.
const maxFolderNamesBytes = (nodeproto.FolderNamesMost + 1) * 4 << 10

// RecentLog asks a node for its recent log, every line it kept in memory whatever level it writes,
// the oldest first, for a problem report (D524 §3). It reads outside every queue and touches no disk;
// the caller bounds its wait by ctx, and a node that does not answer, or of protocol 64, which answers
// 404, fails, which the report says absent.
func (socketClient *ByteSocketClient) RecentLog(ctx context.Context, nodeID int64) (nodeproto.RecentLog, error) {
	answer, err := askAnswer[nodeproto.RecentLog](ctx, socketClient, nodeID, nodeproto.PathBytesRecentLog,
		maxRecentLogBytes)
	if err != nil {
		return nodeproto.RecentLog{}, fmt.Errorf("read node %d's recent log: %w", nodeID, err)
	}
	return answer, nil
}

// maxRecentLogBytes bounds a node's recent log: its 40,000 lines at most and 5,000 from before it
// last started, each some hundreds of bytes.
const maxRecentLogBytes = 64 << 20

// askAnswer GETs target on a node's byte socket and decodes its JSON answer, within maxBytes: a
// question answered outside every queue, a probe or a folder listing.
func askAnswer[Answer any](
	ctx context.Context, socketClient *ByteSocketClient, nodeID int64, target string, maxBytes int64,
) (Answer, error) {
	var answer Answer
	response, err := socketClient.Do(ctx, nodeID, http.MethodGet, target, nil)
	if err != nil {
		return answer, err
	}
	defer func() { _ = response.Body.Close() }() //nolint:errcheck // read-only
	if response.StatusCode != http.StatusOK {
		return answer, fmt.Errorf("the node answered %s", response.Status)
	}
	if err := strictjson.Decode(io.LimitReader(response.Body, maxBytes), &answer); err != nil {
		return answer, fmt.Errorf("read its answer: %w", err)
	}
	return answer, nil
}

// maxFolderListingBytes bounds a folder listing's answer: tens of thousands of folders' names, and the
// node's nodeproto.FolderFilesMost files' beside them; a listing past it fails whole (file-picker.md §4).
const maxFolderListingBytes = 8 << 20

// takeHeld is the result a held result's bytes encode, when they are the ones posted named and the
// result is for the same job and attempt.
func takeHeld(posted nodeproto.Result, encoded []byte) (nodeproto.Result, error) {
	sum := sha256.Sum256(encoded)
	if int64(len(encoded)) != posted.Held.SizeBytes || hex.EncodeToString(sum[:]) != posted.Held.Sha256 {
		return nodeproto.Result{}, fmt.Errorf("job %d's held result is not the %d bytes its post named: %w",
			posted.JobID, posted.Held.SizeBytes, ErrMalformedResult)
	}
	var result nodeproto.Result
	if err := strictjson.Unmarshal(encoded, &result); err != nil {
		return nodeproto.Result{}, fmt.Errorf("job %d's held result is not JSON: %w: %w", posted.JobID, err,
			ErrMalformedResult)
	}
	if result.JobID != posted.JobID || result.AttemptToken != posted.AttemptToken || result.Held != nil {
		return nodeproto.Result{}, fmt.Errorf("job %d's held result is another attempt's: %w", posted.JobID,
			ErrMalformedResult)
	}
	return result, nil
}
