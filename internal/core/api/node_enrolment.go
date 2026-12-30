// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/nodes"
)

// NodeEnrolment is how a node is enrolled (D894 §1): nodes.Service. Nil where no node channel is wired.
type NodeEnrolment interface {
	// MakePairingCode makes the one-time code a node of name trades for its secret, and when it expires.
	MakePairingCode(ctx context.Context, name string) (string, time.Time, error)
	// RefusedAttempts are the node requests refused for a secret or code the core does not know.
	RefusedAttempts() []nodes.RefusedAttempt
}

// PairingCodeInput names the node an admin makes a pairing code for.
type PairingCodeInput struct {
	AuthorizationHeader
	Name string `doc:"The name the node is configured with" minLength:"1" path:"name"`
}

// PairingCodeOutput is the one-time code, shown once: the core keeps only its hash.
type PairingCodeOutput struct {
	Body struct {
		// Code is what the node's config names as node.pairing_code.
		Code string `json:"code"`
		// ExpiresAtMs is when the code is no longer traded, in Unix milliseconds.
		ExpiresAtMs int64 `json:"expiresAtMs"`
	}
}

// RefusedNodeBody is a node request the core refused for a secret or code it does not know (D894 §1).
type RefusedNodeBody struct {
	// NodeName is the name the request said, "" when it said none.
	NodeName string `json:"nodeName"`
	// Why is noSecret, unknownSecret, anotherNodesSecret or unknownCode.
	Why  string `json:"why"`
	Path string `json:"path"`
	// Count is how many such requests were refused, from FirstAtMs to LastAtMs.
	Count     int64 `json:"count"`
	FirstAtMs int64 `json:"firstAtMs"`
	LastAtMs  int64 `json:"lastAtMs"`
}

func (server *Server) registerNodeEnrolment() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "makeNodePairingCode", Method: http.MethodPost, Path: "/nodes/{name}/pairing-code",
		Tags: []string{tagRunningIt},
		Summary: "Make the one-time code a node of this name trades for its secret at its first hello; " +
			"a new one replaces the last (D894)",
		Extensions: callableBy(capabilityAdmin),
	}, server.makeNodePairingCode)
}

func (server *Server) makeNodePairingCode(ctx context.Context, input *PairingCodeInput) (*PairingCodeOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if dependencies.NodeEnrolment == nil {
		return nil, newError(http.StatusNotFound, CodeNotFound, "this server has no node channel")
	}
	code, expiresAt, err := dependencies.NodeEnrolment.MakePairingCode(ctx, input.Name)
	if err != nil {
		return nil, server.logInternalError(ctx, "make a node's pairing code", err)
	}
	output := &PairingCodeOutput{}
	output.Body.Code, output.Body.ExpiresAtMs = code, expiresAt.UnixMilli()
	return output, nil
}

// refusedNodes are the node requests refused for want of a known secret, latest first; empty where
// no node channel is wired.
func refusedNodes(enrolment NodeEnrolment) []RefusedNodeBody {
	bodies := []RefusedNodeBody{}
	if enrolment == nil {
		return bodies
	}
	for _, refused := range enrolment.RefusedAttempts() {
		bodies = append(bodies, RefusedNodeBody{
			NodeName: refused.NodeName, Why: refused.Why, Path: refused.Path, Count: int64(refused.Count),
			FirstAtMs: refused.FirstAt.UnixMilli(), LastAtMs: refused.LastAt.UnixMilli(),
		})
	}
	return bodies
}
