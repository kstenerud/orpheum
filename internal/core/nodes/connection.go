// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"context"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// connectedNode is what the core holds for one connected node.
type connectedNode struct {
	id   int64
	name string
	// hello is its last hello: its roots (D107), confinement (D112) and hardware (D225).
	hello nodeproto.Hello
	// status is its last status, nil before the first: what its prepared directory holds (D217
	// §5) and its disks (D225).
	status         *nodeproto.Status
	commands       []nodeproto.Command
	nextCommandSeq int64
	// deliveredThrough is the last command an answer to a long-poll carried: one up to it may be the
	// node's though it has not acknowledged it yet.
	deliveredThrough int64
	// seqByToken is the last command sent for each attempt, its work or its cancel, until the
	// node's status says it took it: the reconciliation counts no attempt whose command is on its
	// way as work no job was given.
	seqByToken map[string]int64
	wake       chan struct{}
	// areWatchedFoldersChanged is whether the library folders it watches may have changed since a poll
	// last answered it: the next answers at once, naming them (WatchedFoldersChanged).
	areWatchedFoldersChanged bool
	lastHeard                time.Time
	// openPollCount is how many long-polls for its commands are open: while one is, it is
	// connected however long ago it last spoke.
	openPollCount int
	// silentSince is when it was last heard before it was judged silent, zero while it is not: the
	// log says once that it went silent, and once that it answers again (isConnectedLocked).
	silentSince time.Time
}

// Connection is whether a node is connected, as the core sees it (D231 §11).
type Connection string

// A node's connections.
const (
	// Connected is a node with a long-poll for its commands open, or heard within
	// nodeSilentAfterSeconds.
	Connected Connection = "connected"
	// Silent is a node that said hello since the core started and has not been heard since
	// nodeSilentAfterSeconds ago.
	Silent Connection = "silent"
	// AwaitingHello is a node enrolled that has not said hello since the core started.
	AwaitingHello Connection = "awaitingHello"
	// NeedsUpdate is a node whose last hello spoke another version of the node protocol than the
	// core's, so it was refused (D233 §9).
	NeedsUpdate Connection = "needsUpdate"
	// Locked is a node whose kernel lacks confinement its config requires, which reports and waits,
	// running no FFmpeg, until an admin lets it run unconfined (D450 §1).
	Locked Connection = "locked"
)

// NodeConnection is whether a node is connected and when it was last heard; zero when it has
// not said hello since the core started.
func (service *Service) NodeConnection(ctx context.Context, nodeID int64) (Connection, time.Time) {
	silentAfter := service.silentAfter(ctx)
	service.mutex.Lock()
	defer service.mutex.Unlock()
	node, found := service.nodesHeardSinceStart[nodeID]
	_, needsUpdate := service.protocolByNodeID[nodeID]
	locked, isLocked := service.lockedByNodeID[nodeID]
	switch {
	case needsUpdate:
		return NeedsUpdate, time.Time{}
	case isLocked && !found:
		return Locked, locked.lastHeard
	case !found:
		return AwaitingHello, time.Time{}
	case service.isConnectedLocked(ctx, node, silentAfter):
		return Connected, node.lastHeard
	}
	return Silent, node.lastHeard
}

// IsConnected is whether a node is connected now: a long-poll for its commands open, or heard
// within nodeSilentAfterSeconds. Work on its files can be sent to it.
func (service *Service) IsConnected(ctx context.Context, nodeID int64) bool {
	connection, _ := service.NodeConnection(ctx, nodeID)
	return connection == Connected
}

// ConnectedNodeID is the connected node heard from most recently, where work that any node can
// do is sent; false when none is connected.
func (service *Service) ConnectedNodeID(ctx context.Context) (int64, bool) {
	silentAfter := service.silentAfter(ctx)
	service.mutex.Lock()
	defer service.mutex.Unlock()
	var latest time.Time
	latestNodeID := int64(0)
	for id, node := range service.nodesHeardSinceStart {
		if service.isConnectedLocked(ctx, node, silentAfter) && (latestNodeID == 0 || node.lastHeard.After(latest)) {
			latestNodeID, latest = id, node.lastHeard
		}
	}
	return latestNodeID, latestNodeID != 0
}

// isConnectedLocked is whether node is connected, and the log says when that changed since it was
// last judged: a warning as it is first judged silent, with how long it has not been heard, and a
// line as it answers again (answersAgainLocked). It is judged whenever the core asks, the resource
// use's minute among them (SelfUses), so a silence is said within a minute of nodeSilentAfterSeconds.
// The caller holds the mutex.
func (service *Service) isConnectedLocked(ctx context.Context, node *connectedNode, silentAfter time.Duration) bool {
	now := service.clock.Now()
	isConnected := node.openPollCount > 0 || now.Sub(node.lastHeard) < silentAfter
	switch {
	case isConnected:
		service.answersAgainLocked(ctx, node)
	case node.silentSince.IsZero():
		node.silentSince = node.lastHeard
		service.logger.WarnContext(ctx, "a node went silent", slogx.EventKey, "nodeWentSilent",
			"nodeId", node.id, "nodeName", node.name, "silentForMs", now.Sub(node.lastHeard).Milliseconds())
	}
	return isConnected
}

// answersAgainLocked says, once, that a node judged silent is heard again, and how long it was not
// heard, and brings back the work parked on it, and on any node, as a hello does: work a handler
// parked as it found the node silent awaits a signal, and a node heard again with no hello gave
// none (race B of core-node-handoff-2026-12-08). The caller holds the mutex: Unpark takes only the
// queue's own locks and calls nothing back.
func (service *Service) answersAgainLocked(ctx context.Context, node *connectedNode) {
	if node.silentSince.IsZero() {
		return
	}
	service.logger.InfoContext(ctx, "a node answers again", slogx.EventKey, "nodeAnswersAgain",
		"nodeId", node.id, "nodeName", node.name,
		"silentForMs", node.lastHeard.Sub(node.silentSince).Milliseconds())
	node.silentSince = time.Time{}
	service.destinations.Unpark(ctx, jobs.NodeDestination(node.id))
	service.destinations.Unpark(ctx, jobs.DestinationAnyNode)
}

// UnparkParkedWhileConnected brings back the work parked on a node that is connected, of the parked
// destinations given, and says how many: a safety net, run by a sweep, for a parking no signal
// answered (core-node-handoff-2026-12-08, Option C step 3). A node's hello and its being heard
// again answer every parking on it, so each one found is a fault, said at warn, once: the unpark
// leaves nothing for the next sweep to find. Its parkedForMs is from the parking's Since, which for a
// node is when it was last heard before the parking.
func (service *Service) UnparkParkedWhileConnected(ctx context.Context, parked []jobs.DestinationState) int {
	now := service.clock.Now()
	unparked := 0
	for _, state := range parked {
		parts := jobs.PartsOf(state.Destination)
		if !parts.IsNode || state.Destination != jobs.NodeDestination(parts.NodeID) {
			continue
		}
		if connection, _ := service.NodeConnection(ctx, parts.NodeID); connection != Connected {
			continue
		}
		service.logger.WarnContext(ctx, "work was parked on a node that is connected; it resumes",
			slogx.EventKey, "parkedWhileConnected", "nodeId", parts.NodeID, "destination", state.Destination,
			"reason", state.Reason, "parkedForMs", now.Sub(state.Since).Milliseconds())
		service.destinations.Unpark(ctx, state.Destination)
		unparked++
	}
	return unparked
}

// tuning is how the core's settings say its nodes behave now (nodeproto.Tuning).
func (service *Service) tuning(ctx context.Context) nodeproto.Tuning {
	progressEvery := settings.DurationOrStarting(ctx, service.settings, settings.NodeProgressEverySeconds,
		service.logger)
	// A level that cannot be read is said as none, which leaves each node's as it was.
	logLevel, err := service.settings.String(ctx, settings.LogLevel)
	if err != nil {
		service.logger.ErrorContext(ctx, "the nodes' log level is not sent",
			slogx.EventKey, "nodeLogLevelUnsent", "err", err)
	}
	return nodeproto.Tuning{
		StatusEverySeconds:   StatusEveryFor(service.silentAfter(ctx)),
		ProgressEverySeconds: int(progressEvery.Seconds()),
		LogLevel:             logLevel,
	}
}

// StatusEveryFor is how often a node posts its status when the core shows a node silent after
// silentAfter: three statuses within it (cut-a §4), so one lost or late status does not make it
// silent; at least a second.
func StatusEveryFor(silentAfter time.Duration) int {
	return max(1, int(silentAfter/time.Second)/3)
}

// silentAfter is nodeSilentAfterSeconds, or its starting value when it cannot be read, so a
// node's connection is still judged when the settings cannot be read.
func (service *Service) silentAfter(ctx context.Context) time.Duration {
	silentAfter, err := service.settings.Duration(ctx, settings.NodeSilentAfterSeconds)
	if err != nil {
		silentAfter = settings.StartingDuration(settings.NodeSilentAfterSeconds)
		service.logger.WarnContext(ctx, "could not read nodeSilentAfterSeconds; taking its starting value",
			slogx.EventKey, "nodeSilentAfterUnreadable",
			"startingValue", silentAfter.String(), "err", err)
	}
	return silentAfter
}

// LastHeard is when the named node last said anything, and whether it ever has.
func (service *Service) LastHeard(name string) (time.Time, bool) {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	for _, node := range service.nodesHeardSinceStart {
		if node.name == name {
			return node.lastHeard, true
		}
	}
	return time.Time{}, false
}

// noteHeard notes that a node spoke.
func (service *Service) noteHeard(ctx context.Context, nodeID int64) {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	if node, found := service.nodesHeardSinceStart[nodeID]; found {
		node.lastHeard = service.clock.Now()
		service.answersAgainLocked(ctx, node)
	}
}

// notePoll notes a long-poll for a node's commands opening (+1) or ending (-1): a node that holds
// one open is connected.
func (service *Service) notePoll(ctx context.Context, nodeID int64, change int) {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	if node, found := service.nodesHeardSinceStart[nodeID]; found {
		node.openPollCount += change
		node.lastHeard = service.clock.Now()
		service.answersAgainLocked(ctx, node)
	}
}
