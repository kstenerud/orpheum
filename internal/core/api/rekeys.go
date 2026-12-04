// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"fmt"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
)

// RekeysOutput is GET /rekeys's answer: the core's chain of key changes in the discovery's wire form.
type RekeysOutput struct {
	Body discoveryproto.RekeysResponse
}

func (server *Server) registerRekeys() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getRekeys", Method: http.MethodGet, Path: "/rekeys",
		Summary: "The chain of the server's key changes, oldest first, as its discovery serves it (D618 §4)",
		Tags:    []string{tagSetupAndAuth}, Extensions: callableBy(capabilityNone),
	}, server.getRekeys)
}

// getRekeys answers the core's chain to anyone, read-only, for a browser that reached the core on a
// direct path and cannot reach its discovery: each statement is signed by the keys it names, so the
// answer can be withheld but not altered, and says only what the discovery says to anyone. A core with
// no discovery, or one never re-keyed, has none.
func (server *Server) getRekeys(_ context.Context, _ *struct{}) (*RekeysOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	chain := []discoveryproto.SignedRekey{}
	if dependencies.Discovery != nil {
		if chain, err = dependencies.Discovery.Rekeys(); err != nil {
			return nil, fmt.Errorf("read the chain of key changes: %w", err)
		}
	}
	return &RekeysOutput{Body: discoveryproto.RekeysResponse{Rekeys: chain}}, nil
}
