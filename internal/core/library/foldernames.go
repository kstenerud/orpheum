// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// The folder search (file-picker.md §6): a node's folders' paths a page at a time, which the client
// matches its search text against. The text never leaves the client.

// FolderNamer asks a node for a page of its folders' paths on its byte socket, outside every queue:
// nodes.ByteSocketClient (file-picker.md §6).
type FolderNamer interface {
	FolderNames(
		ctx context.Context, nodeID int64, request nodeproto.FolderNamesRequest,
	) (nodeproto.FolderNamesPage, error)
}

// ErrNodeNotAnswering is a node that did not answer a page of the folder search within
// folderNamesWait, or failed it: the client says it was not searched (file-picker.md §6).
var ErrNodeNotAnswering = errors.New("the node is not answering")

// folderNamesWait bounds how long the core waits on a node's page of the folder search: the node ends
// a page after a second, so one not answered by then is a node not answering, not a slow disk
// (file-picker.md §6).
const folderNamesWait = 10 * time.Second

// folderNamesTurnWait bounds how long a page of the folder search waits its turn on a node, one page
// at a time on each, before it says it is waiting (file-picker.md §6).
const folderNamesTurnWait = 5 * time.Second

// folderNamesTurns are the nodes' turns at the folder search, one page at a time on each node.
type folderNamesTurns struct {
	mutex  sync.Mutex
	byNode map[int64]chan struct{}
}

// of is the node's turn, a channel holding one token while a page runs.
func (turns *folderNamesTurns) of(nodeID int64) chan struct{} {
	turns.mutex.Lock()
	defer turns.mutex.Unlock()
	if turns.byNode == nil {
		turns.byNode = map[int64]chan struct{}{}
	}
	turn, isKnown := turns.byNode[nodeID]
	if !isKnown {
		turn = make(chan struct{}, 1)
		turns.byNode[nodeID] = turn
	}
	return turn
}

// NameFoldersThrough has the admin service ask for a node's folders' paths through namer, which is
// made after it: the byte socket's client.
func (admin *Admin) NameFoldersThrough(namer FolderNamer) { admin.folderNamer = namer }

// FolderNames is a page of the paths of the folders across the named node's roots, after request's
// cursor, the last path the page before gave, or from the start when it is empty (file-picker.md §6).
// The cursor is one of the node's roots or a folder inside one by a clean path (ErrNotANodeRoot). One
// page runs at a time on each node: another waits its turn folderNamesTurnWait at most and then says
// it is waiting, with the cursor it was asked. A node that does not answer within folderNamesWait, or
// fails, is ErrNodeNotAnswering.
func (admin *Admin) FolderNames(
	ctx context.Context, nodeName string, request nodeproto.FolderNamesRequest,
) (nodeproto.FolderNamesPage, error) {
	nodeID, err := admin.folderSearchedOn(ctx, nodeName, request.Cursor)
	if err != nil {
		return nodeproto.FolderNamesPage{}, err
	}
	waiting := nodeproto.FolderNamesPage{Paths: []string{}, NextCursor: request.Cursor, IsWaiting: true}
	if admin.folderNamer == nil {
		return nodeproto.FolderNamesPage{}, fmt.Errorf("node %q: nothing names folders: %w", nodeName,
			ErrNodeNotAnswering)
	}
	turn := admin.folderNamesTurns.of(nodeID)
	turnWait := admin.clock.NewTimer(folderNamesTurnWait)
	select {
	case turn <- struct{}{}:
		turnWait.Stop()
	case <-turnWait.C():
		return waiting, nil
	case <-ctx.Done():
		turnWait.Stop()
		return nodeproto.FolderNamesPage{}, ctx.Err()
	}
	defer func() { <-turn }()
	pageCtx, cancel := context.WithTimeout(ctx, cmp.Or(admin.folderNamesWait, folderNamesWait))
	defer cancel()
	page, err := admin.folderNamer.FolderNames(pageCtx, nodeID, request)
	if err != nil {
		if ctx.Err() != nil {
			return nodeproto.FolderNamesPage{}, ctx.Err()
		}
		admin.log().InfoContext(ctx, "a node did not answer a page of the folder search",
			slogx.EventKey, "folderNamesNotAnswered", "nodeName", nodeName, "nodeId", nodeID, "err", err)
		return nodeproto.FolderNamesPage{}, fmt.Errorf("node %q: %w: %w", nodeName, ErrNodeNotAnswering, err)
	}
	return page, nil
}

// folderSearchedOn is the id of the connected node named, once cursor is empty or one of its roots or
// a folder inside one by a clean path, as libraryFolderOn judges a library folder; the node checks it
// again.
func (admin *Admin) folderSearchedOn(ctx context.Context, nodeName, cursor string) (int64, error) {
	if cursor != "" {
		return admin.libraryFolderOn(ctx, nodeName, cursor)
	}
	nodeID, _, connected := admin.nodes.ConnectedNodeRoots(ctx, nodeName)
	if !connected {
		return 0, fmt.Errorf("node %q: %w", nodeName, ErrNodeNotConnected)
	}
	return nodeID, nil
}
