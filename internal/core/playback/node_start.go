// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// nodeHelloLookEvery is how often a start waiting for its node's first hello since the core started
// looks again whether it has come (placeAwaitingItsNode).
const nodeHelloLookEvery = 250 * time.Millisecond

// placeAwaitingItsNode is the place file plays from, the first the holder reaches that can be read
// now (D363 §8), or why none can be (D241 §4). A place refused only because its node has not said
// hello since the core started is waited for while the core is younger than nodeSilentAfterSeconds,
// the time after which a node not heard counts as silent anyway: a phone taking its film back from
// a cast two tenths of a second after a core's restart was refused nodeAway, seven seconds before
// the node reconnected, and stayed on its failure page (the phase 3a walk, 2026-12-08). A node
// heard since the start and gone silent, or one never heard by then, is refused at once, as before.
func (service *Service) placeAwaitingItsNode(
	ctx context.Context, holder Holder, file sqlcgen.GetPlayableFileRow,
) (library.Located, error) {
	for {
		place, err := library.PlaceToRead(ctx, service.database.Read(), service.nodes, service.absences,
			holder.Reach, file)
		if err != nil {
			return library.Located{}, err
		}
		refused := library.RefuseUnreadable(ctx, service.database.Read(), service.nodes, place.NodeID,
			place.ReportedPathRaw)
		if refused == nil {
			return place, nil
		}
		isWaited, err := service.isNodeHelloAwaited(ctx, refused)
		if err != nil {
			return library.Located{}, errors.Join(refused, err)
		}
		if !isWaited || service.clock.Sleep(ctx, nodeHelloLookEvery) != nil {
			return library.Located{}, refused
		}
	}
}

// isNodeHelloAwaited is whether refused is a file's node away that has not said hello since the core
// started, while the core is younger than nodeSilentAfterSeconds.
func (service *Service) isNodeHelloAwaited(ctx context.Context, refused error) (bool, error) {
	unreadable, isUnreadable := errors.AsType[*library.UnreadableError](refused)
	if !isUnreadable || unreadable.Reason != library.NodeAway {
		return false, nil
	}
	if connection, _ := service.nodes.NodeConnection(ctx, unreadable.NodeID); connection != nodes.AwaitingHello {
		return false, nil
	}
	silentAfter, err := service.settings.Duration(ctx, settings.NodeSilentAfterSeconds)
	if err != nil {
		return false, fmt.Errorf("read %s: %w", settings.NodeSilentAfterSeconds, err)
	}
	return service.clock.Now().Before(service.startedAt.Add(silentAfter)), nil
}
