// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"context"
	"errors"
	"time"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/backoff"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// What the discovery's client does when a call fails: the problem it records and the wait before it
// tries again.

// retryJitter is how far a retry's wait may move either way.
const retryJitter = 0.1

// failed records why a call failed, and returns the wait before trying again. Two refusals of a
// session are no ordinary failure, however they came: another copy of the core serves, and this one
// stands aside, asking no more until an admin asks again or it restarts (D437 §3); or the discovery
// waits for the last holder of the realm, and this one asks again when it says (D437 §5).
func (service *Service) failed(ctx context.Context, what string, err error) time.Duration {
	if refused, isRefused := errors.AsType[*refusal](err); isRefused {
		switch refused.code {
		case discoveryproto.RefusalAnotherInstance:
			return service.standAside(ctx)
		case discoveryproto.RefusalHolderAway:
			return service.waitForTheHolder(ctx, refused.retryAfter)
		}
	}
	problem := what + ": " + err.Error()
	service.mutex.Lock()
	isNew := service.status.Problem != problem
	service.status.Problem = problem
	if errors.Is(err, errUnauthorised) {
		service.token = ""
	}
	failures := service.failures
	service.failures++
	service.isUnreachable = isUnreached(err)
	service.mutex.Unlock()
	if isNew {
		service.parts.Logger.WarnContext(ctx, "discovery: a call failed; trying again",
			slogx.EventKey, "discoveryCallFailed", "what", what, "err", err)
	}
	return service.retryWait(ctx, failures)
}

// retryWait is the wait after a failure that followed earlier ones in a row, as many as earlier
// counts: discoveryRetryFirstSeconds doubled for each, to discoveryRetryMostSeconds, jittered
// from Random, so a discovery's restart is not met by every core at once. A most below the first
// waits the first.
func (service *Service) retryWait(ctx context.Context, earlier int64) time.Duration {
	first := service.wait(ctx, settings.DiscoveryRetryFirstSeconds)
	most := max(service.wait(ctx, settings.DiscoveryRetryMostSeconds), first)
	wait, err := backoff.Jittered(service.parts.Random, backoff.Doubled(first, most, earlier), most, retryJitter)
	if err != nil {
		service.parts.Logger.WarnContext(ctx, "discovery: could not jitter a retry's wait",
			slogx.EventKey, "discoveryRetryJitterFailed", "err", err)
	}
	return wait
}
