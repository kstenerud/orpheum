// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// RootProbes asks a root's node whether it can be read now, and brings it back when it can:
// library.Scans.
type RootProbes interface {
	ProbeAndBringBack(ctx context.Context, nodeID int64, root string) (nodeproto.PlaceProbe, bool, error)
}

// FileReads has a file its listing stored unread read before what else waits: library.Scans.
type FileReads interface {
	ReadNow(ctx context.Context, nodeID int64, reportedPath []byte, priority int64) error
}
