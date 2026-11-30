// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/nodes"
)

// NamedCards are the cards admins name for nodes' VAAPI encodes: nodes.Service (D599 §2).
type NamedCards interface {
	// NamedCard is the card an admin named for a node's VAAPI encodes, empty for Automatic (D599 §2).
	NamedCard(ctx context.Context, nodeID int64) (string, error)
	// SetNamedCard names it; nodes.ErrNoNode for a name no live node has, nodes.ErrUnknownCard for a
	// card its last hello did not find.
	SetNamedCard(ctx context.Context, nodeName, card string) error
}

// registerNamedCard registers the naming of a node's card for VAAPI (D599 §2).
func (server *Server) registerNamedCard() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "setNamedCard", Method: http.MethodPut, Path: "/nodes/{name}/card",
		Tags: []string{tagRunningIt}, DefaultStatus: http.StatusNoContent,
		Summary:    "Name the card a node's VAAPI encodes use, or Automatic (D599)",
		Extensions: callableBy(capabilityAdmin),
	}, server.setNamedCard)
}

// NamedCardInput names the card a node's VAAPI encodes use (D599 §2).
type NamedCardInput struct {
	AuthorizationHeader
	Name string `doc:"The node's configured name" minLength:"1" path:"name"`
	Body struct {
		// Card is one of the render nodes the node found, or empty for Automatic.
		Card string `json:"card"`
	}
}

func (server *Server) setNamedCard(ctx context.Context, input *NamedCardInput) (*struct{}, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	err = dependencies.NodeReports.SetNamedCard(ctx, input.Name, input.Body.Card)
	if errors.Is(err, nodes.ErrNoNode) {
		return nil, newError(http.StatusNotFound, CodeNotFound, "no such node")
	}
	if errors.Is(err, nodes.ErrUnknownCard) {
		return nil, invalidRequestAt(http.StatusBadRequest, "body.card", "the node did not find that card")
	}
	if err != nil {
		return nil, server.logInternalError(ctx, "name a node's card", err)
	}
	return &struct{}{}, nil
}
