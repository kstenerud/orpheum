// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"encoding/base64"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/discovery"
)

// LinkProofInput is a client's ask, reaching the core directly by a link, for the link's proof of
// the core's key: the link's locate hash and a fresh nonce of 32 bytes, both base64url unpadded
// (D776 §10). Unauthenticated: the link is all the client holds.
type LinkProofInput struct {
	Body struct {
		Hash  string `doc:"The link's locate hash (D776 §12)" json:"hash"  maxLength:"100" minLength:"1"`
		Nonce string `doc:"A fresh 32-byte nonce (D776 §10)"  json:"nonce" maxLength:"64"  minLength:"1"`
	}
	ClientFacts
}

// LinkProofOutput is the core's key and the link's proof of it, which the client checks before the
// client manifest (D776 §10, §12).
type LinkProofOutput struct {
	Body struct {
		CoreID    string `doc:"The core's id at its discovery; empty while it has none" json:"coreId"`
		PublicKey string `doc:"The core's identity key's encoding, base64url unpadded" json:"publicKey"`
		Proof     string `doc:"The link's MAC over the nonce, its origin, the id and the key, base64url unpadded (D776 §12)" json:"proof"` //nolint:lll // one struct tag
	}
}

func (server *Server) registerLinkProof() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "proveKeyByLink", Method: http.MethodPost, Path: "/link-proof",
		Tags: []string{tagSetupAndAuth},
		Summary: "The core's key and a link's proof of it, for a client that reached the core directly by the " +
			"link (D776 §10)",
		Extensions: callableBy(capabilityNone),
	}, server.proveKeyByLink)
}

// proveKeyByLink answers a client that holds a link with the core's key and the link's proof of it.
// A hash no live link has is a wrong secret, refused as the others are (D778 §1).
func (server *Server) proveKeyByLink(ctx context.Context, input *LinkProofInput) (*LinkProofOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	nonce, err := base64.RawURLEncoding.DecodeString(input.Body.Nonce)
	if err != nil || len(nonce) != discovery.LinkNonceBytes {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.nonce",
			"the nonce is not 32 bytes in base64url, unpadded")
	}
	if waits := linkWaits(dependencies, input.clientAddress); waits != nil {
		return nil, waits
	}
	if dependencies.Discovery == nil {
		return nil, linkSecretRefused(dependencies, input.clientAddress)
	}
	proven, err := dependencies.Discovery.ProveKeyByLink(ctx, input.Body.Hash, nonce)
	switch {
	case errors.Is(err, discovery.ErrNoLink):
		return nil, linkSecretRefused(dependencies, input.clientAddress)
	case err != nil:
		return nil, server.logInternalError(ctx, "prove the core's key by a link", err)
	}
	output := &LinkProofOutput{}
	output.Body.CoreID = proven.CoreID
	output.Body.PublicKey = base64.RawURLEncoding.EncodeToString(proven.PublicKey)
	output.Body.Proof = base64.RawURLEncoding.EncodeToString(proven.Proof)
	return output, nil
}
