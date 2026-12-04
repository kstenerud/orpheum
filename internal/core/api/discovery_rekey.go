// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/discovery"
)

func (server *Server) registerRekey() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "rekeyDiscovery", Method: http.MethodPost, Path: discoveryPath + "/rekey",
		Tags: []string{tagRunningIt}, DefaultStatus: http.StatusNoContent,
		Summary: "Change the server's identity key, and move its address at the discovery to the new one " +
			"(D617, D618)",
		Extensions: callableBy(capabilityAdmin),
	}, server.rekeyDiscovery)
}

// rekeyDiscovery is the admin's change of the core's key (D618 §1): done when the discovery took the
// new key, and otherwise refused saying which way it ended, the old key kept each time.
func (server *Server) rekeyDiscovery(ctx context.Context, input *AuthorizationHeader) (*struct{}, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if refused := rekeyRefusal(dependencies.Discovery.Rekey(ctx)); refused != nil {
		return nil, refused
	}
	return &struct{}{}, nil
}

// rekeyRefusal is a change of key that did not complete, as the API refuses it: a core not enrolled
// is a conflict; a discovery that answers no change of key, or refused this one, the provider's
// refusal saying which (notSupported, refused); any other failure, which kept the new key to send
// again, the discovery not answering.
func rekeyRefusal(err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, discovery.ErrNotEnrolled):
		return newError(http.StatusConflict, CodeConflict, err.Error())
	case errors.Is(err, discovery.ErrRekeyNotServed):
		return providerRefusal(ReasonNotSupported, err.Error())
	case errors.Is(err, discovery.ErrRekeyRefused):
		return providerRefusal(ReasonRefused, err.Error())
	}
	return failingLeg(err)
}
