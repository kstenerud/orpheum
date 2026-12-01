// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"strings"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// ErrUnknownCard is a card the node's last hello did not name among its render nodes (D599 §2).
var ErrUnknownCard = errors.New("the node did not find that card")

// SetNamedCard keeps the card an admin names for a node's VAAPI encodes, one of the render nodes its
// last hello found, or, empty, Automatic (D599 §2); the node hears it in its next poll's answer and
// starts again choosing by it. ErrNoNode for a name no live node has, ErrUnknownCard for a card it
// did not find.
func (service *Service) SetNamedCard(ctx context.Context, nodeName, card string) error {
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		node, err := store.OrNotFound(queries.GetLiveNodeByName(ctx, nodeName))
		if errors.Is(err, store.ErrNotFound) {
			return fmt.Errorf("node %q: %w", nodeName, ErrNoNode)
		}
		if err != nil {
			return err
		}
		var named *string
		if card != "" {
			if !service.foundCard(node.ID, card) {
				return fmt.Errorf("card %q: %w", card, ErrUnknownCard)
			}
			named = &card
		}
		return queries.SetNodeNamedCard(ctx, sqlcgen.SetNodeNamedCardParams{NamedCard: named, ID: node.ID})
	})
	if err != nil {
		return fmt.Errorf("name node %s's card: %w", nodeName, err)
	}
	return nil
}

// foundCard is whether a connected node's last hello found card among its render nodes.
func (service *Service) foundCard(nodeID int64, card string) bool {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	node, isConnected := service.nodesHeardSinceStart[nodeID]
	if !isConnected || !strings.HasPrefix(filepath.Base(card), "renderD") {
		return false
	}
	for _, gpu := range node.hello.Hardware.GPUs {
		if gpu.DevicePath == card {
			return true
		}
	}
	return false
}

// NamedCard is the card an admin named for a node's VAAPI encodes, empty for Automatic (D599 §2).
func (service *Service) NamedCard(ctx context.Context, nodeID int64) (string, error) {
	named, err := service.database.Read().GetNodeNamedCard(ctx, nodeID)
	if err != nil {
		return "", fmt.Errorf("read node %d's named card: %w", nodeID, err)
	}
	if named == nil {
		return "", nil
	}
	return *named, nil
}

// namedCardNow is NamedCard for a poll's answer: when it cannot be read, the card the node's last
// hello chose by, so the node keeps its start.
func (service *Service) namedCardNow(ctx context.Context, nodeID int64) string {
	named, err := service.NamedCard(ctx, nodeID)
	if err == nil {
		return named
	}
	service.logger.WarnContext(ctx, "could not read the node's named card; the node keeps its own",
		slogx.EventKey, "nodeCardUnreadable", "nodeId", nodeID,
		"err", err)
	service.mutex.Lock()
	defer service.mutex.Unlock()
	return service.nodesHeardSinceStart[nodeID].hello.Hardware.NamedCard
}
