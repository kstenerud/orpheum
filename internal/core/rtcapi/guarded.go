// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import "github.com/kstenerud/orpheum/pkg/guard"

// onEach is a pion callback handed one value, guarded: pion calls its On… callbacks on goroutines of
// its own, where a panic no recover of ours catches would end the core. Every registration goes
// through onEach, or pkg/guard's Callback where no server is at hand (a channel's, a writer's, the
// verdict's), so a panic in one is logged by name and counted, and pion's goroutine goes on.
func onEach[T any](server *Server, name string, callback func(T)) func(T) {
	return guard.CallbackOf(server.ctx, server.logger, name, callback)
}
