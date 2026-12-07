// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"context"
	"errors"
	"net/http"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// ErrNotOwnDiscovery is a core whose discovery is not a household's own: the suggested service, or
// one with a realm or an account, is a hosted one, whose log is its operator's and is never asked
// for (D524 §1).
var ErrNotOwnDiscovery = errors.New("the core's discovery is a hosted service, not a household's own")

// maxRecentLogBytes bounds a discovery's recent log, as the relay's answer is bounded.
const maxRecentLogBytes = 64 << 20

// IsOwnDiscovery is whether status is a core claimed by a household's own discovery: neither the
// suggested service nor one with a realm or an account, which only a hosted service gives
// (proposals-2026-12-02 E3d).
func (status Status) IsOwnDiscovery() bool {
	return status.BaseURL != "" && status.State == discoveryproto.StateClaimed &&
		status.Issuer != status.SuggestedIssuer && status.Realm == "" && status.Account == "" &&
		status.AccountOrigin == ""
}

// RecentLog is the household's own discovery's recent log, for the core's problem report, asked
// over the core's session, which the discovery binds to the core it claimed (proposals-2026-12-02
// E3d). ErrNotEnrolled with no discovery; ErrNotOwnDiscovery with a hosted one, which is never asked.
func (service *Service) RecentLog(ctx context.Context) (nodeproto.RecentLog, error) {
	status := service.Status()
	if status.BaseURL == "" {
		return nodeproto.RecentLog{}, ErrNotEnrolled
	}
	if !status.IsOwnDiscovery() {
		return nodeproto.RecentLog{}, ErrNotOwnDiscovery
	}
	var log nodeproto.RecentLog
	err := service.signedCall(ctx, callOf{
		base: status.BaseURL, method: http.MethodGet, path: discoveryproto.PathRecentLog, into: &log,
		most: maxRecentLogBytes,
	})
	if err != nil {
		return nodeproto.RecentLog{}, err
	}
	return log, nil
}
