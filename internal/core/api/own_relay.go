// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/ownrelay"
)

const ownRelayPath = "/system/own-relay"

// OwnRelayBody is the household's own relay as the Remote access page shows it (the household relay
// plan's §5): paired or not, where, and how its last test went.
type OwnRelayBody struct {
	IsPaired    bool   `json:"isPaired"`
	Address     string `doc:"The relay's pairing address, IP and port, as the core dialled it" json:"address,omitempty"`                           //nolint:lll // one struct tag
	Fingerprint string `doc:"The relay's key's fingerprint, as orpheum relay code printed it" json:"fingerprint,omitempty"`                        //nolint:lll // one struct tag
	PairedAtMs  int64  `doc:"When it was paired, Unix milliseconds; 0 when it is not" json:"pairedAtMs"`                                           //nolint:lll // one struct tag
	Test        string `doc:"How its last test went; untested until the first ends" enum:"untested,passed,failed" json:"test"`                     //nolint:lll // one struct tag
	TestedAtMs  int64  `doc:"When the last test ended, Unix milliseconds; 0 before the first" json:"testedAtMs"`                                   //nolint:lll // one struct tag
	IsHandedOut bool   `doc:"Whether devices are given it now: paired, and its last test passed (a failing relay is left out)" json:"isHandedOut"` //nolint:lll // one struct tag
}

// OwnRelayOutput is the own relay's standing.
type OwnRelayOutput struct {
	Body OwnRelayBody
}

// PairOwnRelayInput is an admin pairing the core with the household's own relay by the code
// `orpheum relay code` printed on it.
type PairOwnRelayInput struct {
	AuthorizationHeader
	Body struct {
		Address string `doc:"The relay's public IP, with its pairing port if not 443" json:"address" maxLength:"64" minLength:"1"`      //nolint:lll // one struct tag
		Code    string `doc:"The code orpheum relay code printed, an hour good and once only" json:"code" maxLength:"64" minLength:"1"` //nolint:lll // one struct tag
	}
}

func (server *Server) registerOwnRelay() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getOwnRelay", Method: http.MethodGet, Path: ownRelayPath,
		Tags: []string{tagRunningIt}, Summary: "The household's own relay: paired or not, and its last test",
		Extensions: callableBy(capabilityAdmin),
	}, server.getOwnRelay)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "pairOwnRelay", Method: http.MethodPost, Path: ownRelayPath,
		Tags:       []string{tagRunningIt},
		Summary:    "Pair the core with the household's own relay by its address and the code it printed",
		Extensions: callableBy(capabilityAdmin),
	}, server.pairOwnRelay)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "unpairOwnRelay", Method: http.MethodDelete, Path: ownRelayPath,
		Tags: []string{tagRunningIt}, DefaultStatus: http.StatusNoContent,
		Summary:    "Forget the household's own relay: devices are given it no more",
		Extensions: callableBy(capabilityAdmin),
	}, server.unpairOwnRelay)
}

// ownRelay is the own relay service, or the API's not found on a server that runs none.
func ownRelay(dependencies *Dependencies) (*ownrelay.Service, error) {
	if dependencies.OwnRelay == nil {
		return nil, newError(http.StatusNotFound, CodeNotFound, "this server keeps no own relay")
	}
	return dependencies.OwnRelay, nil
}

func (server *Server) getOwnRelay(ctx context.Context, input *AuthorizationHeader) (*OwnRelayOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	service, err := ownRelay(dependencies)
	if err != nil {
		return nil, err
	}
	return &OwnRelayOutput{Body: ownRelayBody(service.Standing())}, nil
}

func (server *Server) pairOwnRelay(ctx context.Context, input *PairOwnRelayInput) (*OwnRelayOutput, error) {
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	service, err := ownRelay(dependencies)
	if err != nil {
		return nil, err
	}
	if err = service.PairWith(ctx, input.Body.Address, input.Body.Code, principal.UserID); err != nil {
		return nil, ownRelayRefusal(err)
	}
	return &OwnRelayOutput{Body: ownRelayBody(service.Standing())}, nil
}

// ownRelayRefusal is a pairing with the own relay that failed, as the API refuses it: the field
// the admin can mend, or the relay not reached.
func ownRelayRefusal(err error) error {
	switch {
	case errors.Is(err, ownrelay.ErrAddress), errors.Is(err, ownrelay.ErrVersion),
		errors.Is(err, ownrelay.ErrNotTheRelay):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.address", err.Error())
	case errors.Is(err, ownrelay.ErrCodeForm), errors.Is(err, ownrelay.ErrCodeRefused):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.code", err.Error())
	case errors.Is(err, ownrelay.ErrNotPaired):
		return failingLeg(err)
	default:
		return fmt.Errorf("pair the own relay: %w", err)
	}
}

func (server *Server) unpairOwnRelay(ctx context.Context, input *AuthorizationHeader) (*struct{}, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	service, err := ownRelay(dependencies)
	if err != nil {
		return nil, err
	}
	if err = service.Unpair(ctx); err != nil {
		return nil, fmt.Errorf("unpair the own relay: %w", err)
	}
	return &struct{}{}, nil
}

func ownRelayBody(standing ownrelay.Standing) OwnRelayBody {
	body := OwnRelayBody{
		IsPaired: standing.IsPaired, Address: standing.Address, Fingerprint: standing.Fingerprint,
		Test:        string(standing.Test),
		IsHandedOut: standing.IsPaired && standing.Test == ownrelay.TestPassed,
	}
	if standing.IsPaired {
		body.PairedAtMs = standing.PairedAt.UnixMilli()
	}
	if !standing.TestedAt.IsZero() {
		body.TestedAtMs = standing.TestedAt.UnixMilli()
	}
	return body
}
