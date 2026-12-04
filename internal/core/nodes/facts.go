// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"cmp"
	"context"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// SlowestReadBytesPerSecond is the slowest the node reads a whole file, as its last hello said;
// zero when it has not said hello since the core started.
func (service *Service) SlowestReadBytesPerSecond(nodeID int64) int64 {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	if node, found := service.nodesHeardSinceStart[nodeID]; found {
		return node.hello.Capacity.SlowestReadBytesPerSecond
	}
	return 0
}

// byteSocketPath is where a node's last hello said its byte socket is; false before its first.
func (service *Service) byteSocketPath(nodeID int64) (string, bool) {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	if node, found := service.nodesHeardSinceStart[nodeID]; found {
		return node.hello.ByteSocketPath, true
	}
	return "", false
}

// Facts are what a node last said about itself since the core started: its hello, its last
// status (nil before the first) and when it was last heard, with its id (D225).
type Facts struct {
	NodeID    int64
	Hello     nodeproto.Hello
	Status    *nodeproto.Status
	LastHeard time.Time
}

// Facts is what the named node last said about itself; false when it has not said hello since
// the core started.
func (service *Service) Facts(name string) (Facts, bool) {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	for id, existing := range service.nodesHeardSinceStart {
		if existing.name == name && !existing.lastHeard.IsZero() {
			return Facts{
				NodeID: id, Hello: existing.hello, Status: existing.status, LastHeard: existing.lastHeard,
			}, true
		}
	}
	return Facts{}, false
}

// EncodesOnAGPU is whether the node encodes on a GPU, Quick Sync or NVENC, as its last hello said; false
// when it encodes in software or has not said hello since the core started (D323 §3).
func (service *Service) EncodesOnAGPU(nodeID int64) bool {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	node, found := service.nodesHeardSinceStart[nodeID]
	if !found {
		return false
	}
	return isGPUEncoder(node.hello.Hardware.ChosenEncoder)
}

// EncodeSpeedPercent is how fast the node's chosen encoder made the lowest quality at its start, in
// percent of real time, as its last hello said (D457); zero when its trial measured none or it has
// not said hello since the core started.
func (service *Service) EncodeSpeedPercent(nodeID int64) int {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	if node, found := service.nodesHeardSinceStart[nodeID]; found {
		return node.hello.Hardware.EncodeSpeedPercent
	}
	return 0
}

// isGPUEncoder is whether a node's chosen encoder is a GPU's: not software's, and named.
func isGPUEncoder(chosen string) bool {
	return chosen != "" && chosen != nodeproto.EncoderX264
}

// RootWatches are whether a node watches each of its roots for changes, by root, as its last status
// said; none when it has said none since the core started (D272 §9).
func (service *Service) RootWatches(nodeID int64) map[string]nodeproto.RootWatch {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	node, found := service.nodesHeardSinceStart[nodeID]
	if !found || node.status == nil {
		return nil
	}
	watches := make(map[string]nodeproto.RootWatch, len(node.status.Watches))
	for _, watch := range node.status.Watches {
		watches[watch.RootPath] = watch
	}
	return watches
}

// SpeedTrials are a node's start-up speed trials as its last status said them, every trial once all
// have ended (design/plans/start-quality-by-node-speed.md §1); none before, from a node that makes no
// chunks, or when it has said none since the core started. A playback's start is held by them
// (chunks.StartOnLadder, §2).
func (service *Service) SpeedTrials(nodeID int64) []nodeproto.SpeedTrial {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	node, found := service.nodesHeardSinceStart[nodeID]
	if !found || node.status == nil {
		return nil
	}
	return slices.Clone(node.status.SpeedTrials)
}

// SpeedKey is what a node's speed is measured under, as its last hello said: its FFmpeg's version and
// SHA-256, its chosen encoder and the quality recipe, which its speed trials are kept under too
// (internal/node/speedtrial's Key), so a node whose one changed starts its runs' figures over
// (start-quality-by-node-speed.md §3); empty when it has not said hello since the core started.
func (service *Service) SpeedKey(nodeID int64) string {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	node, found := service.nodesHeardSinceStart[nodeID]
	if !found {
		return ""
	}
	hello := node.hello
	return strings.Join([]string{
		hello.FFmpegVersion, hello.FFmpegSha256, hello.Hardware.ChosenEncoder, strconv.Itoa(nodeproto.QualityRecipe),
	}, " ")
}

// keepStatus keeps what a node's status says about it. A prepared directory whose disk is within
// its limit, and keeps its floor of free space, again brings back the runs parked on it for want
// of room (D231 §5).
func (service *Service) keepStatus(ctx context.Context, nodeID int64, status *nodeproto.Status) {
	service.mutex.Lock()
	onTheirWay := map[string]bool{}
	var previous *nodeproto.Status
	if existing, found := service.nodesHeardSinceStart[nodeID]; found {
		previous = existing.status
		kept := *status
		existing.status = &kept
		for token, seq := range existing.seqByToken {
			if seq > status.TakenCommandSeq {
				onTheirWay[token] = true
			} else {
				delete(existing.seqByToken, token)
			}
		}
		now := service.clock.Now()
		for token, since := range existing.unsentSince {
			if now.Sub(since) < unsentGrace {
				onTheirWay[token] = true
			} else {
				delete(existing.unsentSince, token)
			}
		}
	}
	service.mutex.Unlock()
	service.markRootsNotAnswering(ctx, nodeID, previous, status)
	service.bringBackRootsAnswering(ctx, nodeID, previous, status)
	if service.resultSink != nil {
		service.resultSink.Reconcile(ctx, nodeID, status.Held, onTheirWay)
	}
	if usage := status.PreparedUsage; usage != nil && usage.DiskUsedPercent <= usage.DiskUsedLimitPercent &&
		usage.DiskAvailableBytes >= usage.DiskMinFreeBytes {
		service.destinations.Unpark(ctx, jobs.PreparedDirectoryDestination(nodeID))
	}
}

// ConnectedNodeRoots are the media roots the named node configured, as its last hello said, with
// its id, while it is connected; false when it is not (D107: roots are configured on the node,
// never remotely).
func (service *Service) ConnectedNodeRoots(ctx context.Context, name string) (int64, []string, bool) {
	silentAfter := service.silentAfter(ctx)
	service.mutex.Lock()
	defer service.mutex.Unlock()
	for id, node := range service.nodesHeardSinceStart {
		if node.name == name && service.isConnectedLocked(node, silentAfter) {
			return id, slices.Clone(node.hello.RootPaths), true
		}
	}
	return 0, nil, false
}

// SystemFolder is a connected node's system folder, where it makes the server's own videos (D435 §4).
type SystemFolder struct {
	NodeID   int64
	NodeName string
	Path     string
}

// ConnectedSystemFolders are the system folders of the connected nodes that have one, as their last
// hello said, by node id: where the system library may live.
func (service *Service) ConnectedSystemFolders(ctx context.Context) []SystemFolder {
	silentAfter := service.silentAfter(ctx)
	service.mutex.Lock()
	defer service.mutex.Unlock()
	var folders []SystemFolder
	for id, node := range service.nodesHeardSinceStart {
		if node.hello.SystemFolder != "" && service.isConnectedLocked(node, silentAfter) {
			folders = append(folders, SystemFolder{NodeID: id, NodeName: node.name, Path: node.hello.SystemFolder})
		}
	}
	slices.SortFunc(folders, func(a, b SystemFolder) int { return cmp.Compare(a.NodeID, b.NodeID) })
	return folders
}

// markRootsNotAnswering makes each library root whose disk a node's status newly says is not
// answering unavailable, as work stalled on it would: with nothing reading it, nothing else noticed,
// and its films were listed as playable until someone pressed play and waited (the owner's test,
// 2026-10-21, the production NAS off). A root its previous status said so of already was.
func (service *Service) markRootsNotAnswering(
	ctx context.Context, nodeID int64, previous, status *nodeproto.Status,
) {
	if service.scans == nil {
		return
	}
	var newly []string
	for _, disk := range status.Disks {
		if disk.IsNotAnswering && !isNotAnswering(previous, disk.Path) {
			newly = append(newly, disk.Path)
		}
	}
	if len(newly) == 0 {
		return
	}
	roots, err := service.coveredRoots(ctx, nodeID, newly)
	if err != nil {
		service.logger.WarnContext(ctx, "could not read the libraries' roots",
			slogx.EventKey, "rootsUnreadable", "nodeId", nodeID, "err", err)
		return
	}
	for _, root := range roots {
		if _, _, err := service.scans.MarkStalled(ctx, nodeID, root, root); err != nil {
			service.logger.WarnContext(ctx, "could not make a root whose disk is not answering unavailable",
				slogx.EventKey, "stalledRootUnavailableFailed",
				"nodeId", nodeID, "rootId", FolderID(ctx, service.database, service.logger, nodeID, root), "err", err)
		}
	}
}

// bringBackRootsAnswering brings back each root whose disk its node's previous status said was not
// answering and this one measures: a full scan of every root on the disk stood between a share's
// return and its films, a minute and more (staging, 2026-10-21). A root on another device than its
// last complete scan read stays unavailable until a scan reads it, as the empty directory an
// unmounted disk leaves would.
func (service *Service) bringBackRootsAnswering(
	ctx context.Context, nodeID int64, previous, status *nodeproto.Status,
) {
	if service.scans == nil {
		return
	}
	for _, disk := range status.Disks {
		if disk.Failure != "" || disk.Device == 0 || !isNotAnswering(previous, disk.Path) {
			continue
		}
		service.bringBackFoldersOf(ctx, nodeID, disk)
	}
}

// bringBackFoldersOf brings back what is on a root whose disk answers again: the root, by the facts
// the status measured, as its last complete scan read them; and each library folder inside it, whose
// facts are its own, by a scan of it, which brings it back once it reads it (D359 §4).
func (service *Service) bringBackFoldersOf(ctx context.Context, nodeID int64, disk nodeproto.Disk) {
	if _, err := service.scans.BringBackRoot(ctx, nodeID, disk.Path, disk.Device, disk.IsMountPoint); err != nil {
		service.logger.WarnContext(ctx, "could not bring back a root whose disk answers again",
			slogx.EventKey, "rootBackFailed",
			"nodeId", nodeID, "rootId", FolderID(ctx, service.database, service.logger, nodeID, disk.Path), "err", err)
	}
	folders, err := service.coveredRoots(ctx, nodeID, []string{disk.Path})
	if err != nil {
		service.logger.WarnContext(ctx, "could not read the libraries' roots",
			slogx.EventKey, "rootsUnreadable", "nodeId", nodeID, "err", err)
		return
	}
	for _, folder := range folders {
		if folder == disk.Path {
			continue
		}
		if err := service.scans.RequestOnReturn(ctx, nodeID, folder); err != nil {
			service.logger.WarnContext(ctx, "could not ask for the scan of a library folder whose disk answers again",
				slogx.EventKey, "rootBackScanAskFailed",
				"nodeId", nodeID, "rootId", FolderID(ctx, service.database, service.logger, nodeID, folder), "err", err)
		}
	}
}

// isNotAnswering is whether status, which may be nil, says the disk at path is not answering.
func isNotAnswering(status *nodeproto.Status, path string) bool {
	return status != nil && slices.ContainsFunc(status.Disks, func(disk nodeproto.Disk) bool {
		return disk.Path == path && disk.IsNotAnswering
	})
}
