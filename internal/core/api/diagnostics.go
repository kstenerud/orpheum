// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
)

// DiagnosticsOutput is the Diagnostics index's read: what its rows read, each as its own endpoint
// answers it, so the index waits on one request. Each page beneath it reads its own endpoint.
type DiagnosticsOutput struct {
	Body struct {
		// Sections is absent when a part could not be read, the reason logged: each row then reads its
		// own.
		Sections *DiagnosticsSectionsBody `json:"sections,omitempty"`
	}
}

func (server *Server) registerDiagnostics() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getDiagnostics", Method: http.MethodGet, Path: "/diagnostics",
		Tags:       []string{tagRunningIt},
		Summary:    "What the Diagnostics index's rows read: the resource use and the problem reports",
		Extensions: callableBy(capabilityAdmin),
	}, server.getDiagnostics)
}

func (server *Server) getDiagnostics(ctx context.Context, input *AuthorizationHeader) (*DiagnosticsOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	output := &DiagnosticsOutput{}
	output.Body.Sections = withSections(ctx, server, true, func() (*DiagnosticsSectionsBody, error) {
		return server.diagnosticsSections(ctx, dependencies)
	})
	return output, nil
}
