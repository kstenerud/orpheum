// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"
	"sync"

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

// health is the state /health reports. It is safe for concurrent use.
type health struct {
	mutex   sync.Mutex
	status  Status   // guarded by mutex
	detail  string   // guarded by mutex
	reasons []string // guarded by mutex
	// restore reads the last restore a request ordered; nil until SetRestoreStatus. Guarded by mutex.
	restore func() (restoreID, status string, err error)
}

// SetStatus sets what /health reports.
func (server *Server) SetStatus(status Status, detail string, reasons ...string) {
	server.health.mutex.Lock()
	defer server.health.mutex.Unlock()
	server.health.status, server.health.detail, server.health.reasons = status, detail, reasons
}

// SetRestoreStatus has /health tell, from read, the restoreId of the last restore a request ordered
// and whether it waits for a start or how it ended (file-picker.md §9.3): the page that asked cannot
// ask as its admin, as a restore ends every sign-in.
func (server *Server) SetRestoreStatus(read func() (restoreID, status string, err error)) {
	server.health.mutex.Lock()
	defer server.health.mutex.Unlock()
	server.health.restore = read
}

// currentRestore is the restore /health tells of, nil for none or when it cannot be read.
func (server *Server) currentRestore() *HealthRestore {
	server.health.mutex.Lock()
	read := server.health.restore
	server.health.mutex.Unlock()
	if read == nil {
		return nil
	}
	restoreID, status, err := read()
	if err != nil || restoreID == "" {
		return nil
	}
	return &HealthRestore{RestoreID: restoreID, Status: status}
}

func (server *Server) currentHealth() (Status, string, []string) {
	server.health.mutex.Lock()
	defer server.health.mutex.Unlock()
	return server.health.status, server.health.detail, append([]string{}, server.health.reasons...)
}
