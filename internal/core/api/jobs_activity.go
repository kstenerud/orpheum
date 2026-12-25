// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// JobsActivityBody is how the work goes as a whole, which Activity shows above the jobs: each kind's
// queue, what the work needs that is down, and what each node is doing. GET /jobs' first page carries
// it, so Activity reads it with the jobs, and its poll keeps it fresh.
type JobsActivityBody struct {
	// Queue is how each kind of job is doing: queued, the oldest waiting, and failed in the last day
	// (D233 §8).
	Queue []QueueKindBody `json:"queue"`
	// Destinations are what work needs that is down now, each with why and when it is looked at next
	// (D231 §12).
	Destinations []DestinationBody `json:"destinations"`
	// Nodes are what each connected node is doing, as its last status said; none before a node's first
	// status, nor while it is locked.
	Nodes []NodeWorkBody `json:"nodes"`
}

// jobsActivity is how the work goes as a whole, the queue's health given.
func (server *Server) jobsActivity(
	ctx context.Context, dependencies *Dependencies, health []jobs.KindHealth,
) (*JobsActivityBody, error) {
	activity := &JobsActivityBody{
		Queue: queueBodies(health), Destinations: []DestinationBody{}, Nodes: []NodeWorkBody{},
	}
	nodeName := server.nodeNamer(ctx, dependencies)
	for _, state := range dependencies.Jobs.ParkedDestinations() {
		activity.Destinations = append(activity.Destinations, destinationBody(state, nodeName))
	}
	listed, err := dependencies.Libraries.NodeRoots(ctx)
	if err != nil {
		return nil, server.libraryError(ctx, "list nodes", err)
	}
	for _, node := range listed {
		// A locked node says only what it lacks: what it was doing before is not what it does (D450 §1).
		connection, _ := dependencies.NodeReports.NodeConnection(ctx, node.ID)
		if _, _, isLocked := dependencies.NodeReports.LockedConfinement(node.ID); isLocked &&
			connection == nodes.Locked {
			continue
		}
		facts, found := dependencies.NodeReports.Facts(node.Name)
		if !found || facts.Status == nil {
			continue
		}
		activity.Nodes = append(activity.Nodes, nodeWorkBody(node.Name, facts.Hello.Capacity, *facts.Status))
	}
	return activity, nil
}

// nodeWorkBody is what the node named name, of capacity, is doing, as its status says.
func nodeWorkBody(name string, capacity nodeproto.Capacity, status nodeproto.Status) NodeWorkBody {
	work := NodeWorkBody{Name: name}
	for _, slot := range capacity.Slots() {
		work.SlotCount += nodeproto.Limits{Capacity: capacity}.SlotCount(slot)
	}
	var leastSinceMoved *int64
	for _, held := range status.Held {
		switch held.State {
		case nodeproto.HeldRunning:
			work.RunningCount++
			if leastSinceMoved == nil || held.SinceMovedMs < *leastSinceMoved {
				leastSinceMoved = new(held.SinceMovedMs)
			}
		case nodeproto.HeldWaiting, nodeproto.HeldPaused:
			work.WaitingCount++
		case nodeproto.HeldEnded:
		}
	}
	if leastSinceMoved != nil {
		work.LastMovedAtMs = new(status.SentAtMs - *leastSinceMoved)
	}
	return work
}

// queueBodies are the queue's health as Activity shows it.
func queueBodies(health []jobs.KindHealth) []QueueKindBody {
	bodies := make([]QueueKindBody, 0, len(health))
	for _, kind := range health {
		body := QueueKindBody{
			Kind: saidValue(string(kind.Kind)), QueuedCount: kind.QueuedCount, FailedLastDayCount: kind.FailedCount,
		}
		if !kind.OldestQueuedAt.IsZero() {
			body.OldestQueuedAtMs = new(kind.OldestQueuedAt.UnixMilli())
		}
		bodies = append(bodies, body)
	}
	return bodies
}
