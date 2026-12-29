// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
)

// HealthOutput is /health's answer.
type HealthOutput struct {
	Status int `json:"-"`
	Body   struct {
		Status  Status   `enum:"starting,migrating,ready,degraded" json:"status"`
		Detail  string   `json:"detail,omitempty"`
		Reasons []string `json:"reasons"`
		// Restore is the last restore a request ordered, while it waits and for an hour after it ended.
		Restore *HealthRestore `json:"restore,omitempty"`
	}
}

// HealthRestore is all /health tells of a restore (file-picker.md §9.3): its id and its status.
type HealthRestore struct {
	RestoreID string `json:"restoreId"`
	Status    string `enum:"waitingForAStart,restored,notRestored" json:"status"`
}

// tagRunningIt groups what an admin runs the server with: health, doctor, Checks.
const tagRunningIt = "Running it"

func (server *Server) registerHealth() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getHealth",
		Method:      http.MethodGet,
		Path:        "/health",
		Summary:     "Whether the server is starting, migrating, ready or degraded",
		Description: "Unauthenticated. Starting and migrating answer 200 so a container manager does not kill a " +
			"busy server; degraded answers 503 with its reasons.",
		Tags:       []string{tagRunningIt},
		Extensions: callableBy(capabilityNone),
	}, server.getHealth)
}

// getHealth answers GET /health: whether the server is starting, migrating, ready or degraded.
func (server *Server) getHealth(context.Context, *struct{}) (*HealthOutput, error) {
	status, detail, reasons := server.currentHealth()
	output := &HealthOutput{Status: http.StatusOK}
	if status == StatusDegraded {
		output.Status = http.StatusServiceUnavailable
	}
	output.Body.Status, output.Body.Detail, output.Body.Reasons = status, detail, reasons
	output.Body.Restore = server.currentRestore()
	return output, nil
}
