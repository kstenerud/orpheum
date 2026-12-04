// SPDX-License-Identifier: AGPL-3.0-or-later

package folderid

import (
	"context"
	"log/slog"
	"sync"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Index is the core's ids of the node's folders, by path, as the core last named them
// (nodeproto.HelloReply.Folders). A nil Index knows none. It is safe for concurrent use.
type Index struct {
	mutex  sync.Mutex
	byPath map[string]int64
}

// New is an Index that knows no folder until the core names them.
func New() *Index {
	return &Index{}
}

// Take keeps the folders the core named in place of those it named last; nil, from a core that names
// none, leaves the last.
func (index *Index) Take(folders []nodeproto.FolderName) {
	if index == nil || folders == nil {
		return
	}
	byPath := make(map[string]int64, len(folders))
	for _, folder := range folders {
		byPath[folder.Path] = folder.ID
	}
	index.mutex.Lock()
	defer index.mutex.Unlock()
	index.byPath = byPath
}

// Said is the core's id of the folder at path, 0 when the core named none for it, for a line at INFO
// or above to name it by as rootId (go.md §10); it says the id and the path beside it at DEBUG, as the
// core's folderIs line does.
func (index *Index) Said(ctx context.Context, logger *slog.Logger, path string) int64 {
	id := index.of(path)
	if logger != nil {
		logger.DebugContext(ctx, "a folder's id is its path's",
			slogx.EventKey, "folderIs", "rootId", id, "rootPath", path)
	}
	return id
}

// of is the core's id of the folder at path, 0 when it named none.
func (index *Index) of(path string) int64 {
	if index == nil {
		return 0
	}
	index.mutex.Lock()
	defer index.mutex.Unlock()
	return index.byPath[path]
}
