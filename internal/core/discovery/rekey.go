// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/core/identity"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// The ways a re-key ends without the new key, the old one kept.
var (
	// ErrRekeyNotServed is a discovery that answers no re-key, one older than D617: the core keeps its
	// key (D617 §6.4 step 5).
	ErrRekeyNotServed = errors.New("the discovery does not take a change of the core's key; the core keeps its key")
	// ErrRekeyRefused is a discovery that refused the change; its reason follows.
	ErrRekeyRefused = errors.New("the discovery refused the change of the core's key; the core keeps its key")
)

// currentKey is the core's identity key now.
func (service *Service) currentKey() identity.Key {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	return service.key
}

// Rekey changes the core's identity key in D617 §6.4's order: a new key, kept pending beside the old
// with the statement both signed; the statement sent over a session of the old key; and only once the
// discovery took it, the old key dropped and the next session opened under the new. A discovery that
// answers no re-key, or refuses it, leaves the old key the core's and the pending one dropped, and
// says why; a call that fails on the way keeps the pending one, which the next Rekey sends again as
// it was. The admin's action: one at a time, between the loop's steps.
func (service *Service) Rekey(ctx context.Context) error {
	service.stepping.Lock()
	defer service.stepping.Unlock()
	status := service.Status()
	if status.BaseURL == "" || status.CoreID == "" {
		return ErrNotEnrolled
	}
	change, err := identity.BeginRekey(service.parts.Files, service.currentKey(), status.CoreID,
		service.parts.Clock.Now(),
		service.parts.Random)
	if err != nil {
		return err
	}
	err = service.signedCall(ctx, callOf{
		base: status.BaseURL, method: http.MethodPost, path: discoveryproto.PathRekey,
		body: discoveryproto.RekeyRequest{Rekey: discoveryproto.SignedRekey(change.Statement)},
	})
	var answered *statusError
	var refused *refusal
	switch {
	case errors.As(err, &answered) && (answered.code == http.StatusNotFound ||
		answered.code == http.StatusMethodNotAllowed):
		return service.abandonRekey(ctx, ErrRekeyNotServed)
	case errors.As(err, &refused) && refused.code == discoveryproto.RefusalRekey:
		service.checkServedRekeys(ctx, status)
		return service.abandonRekey(ctx, fmt.Errorf("%w: %s", ErrRekeyRefused, refused.message))
	case err != nil:
		return fmt.Errorf("send the change of the core's key (the new key is kept, and sent again next time): %w", err)
	}
	return service.takeNewKey(ctx, change)
}

// abandonRekey drops the pending key the discovery will not take, and says why.
func (service *Service) abandonRekey(ctx context.Context, why error) error {
	if err := identity.AbandonRekey(service.parts.Files); err != nil {
		return errors.Join(why, err)
	}
	service.parts.Logger.WarnContext(ctx, "discovery: the core keeps its key", slogx.EventKey, "discoveryRekeyNotTaken",
		"err", why)
	return why
}

// takeNewKey makes the change the discovery took the core's: kept first, then used, the old key's
// session forgotten so the next call opens one under the new.
func (service *Service) takeNewKey(ctx context.Context, change identity.Rekeying) error {
	if err := identity.CompleteRekey(service.parts.Files, change); err != nil {
		return fmt.Errorf("the discovery took the new key, but the core did not keep it: %w", err)
	}
	service.mutex.Lock()
	service.key, service.token = change.Next, ""
	public := service.key.Public()
	service.mutex.Unlock()
	service.parts.Logger.InfoContext(ctx, "discovery: the core changed its key", slogx.EventKey, "discoveryCoreRekeyed",
		"algorithm", public.Algorithm())
	if service.parts.OnKeyChanged != nil {
		service.parts.OnKeyChanged(ctx)
	}
	return nil
}

// resumeRekey opens the session the core's key could not, under the pending key, when a change is
// under way: a core stopped after the discovery took its new key but before it kept it. It completes
// the change then. A failure that never reached the discovery resumes nothing.
func (service *Service) resumeRekey(
	ctx context.Context, status Status, failed error,
) (discoveryproto.SessionResponse, bool) {
	if unreached, _ := errors.AsType[*unreachedError](failed); unreached != nil {
		return discoveryproto.SessionResponse{}, false
	}
	change, isUnder, err := identity.PendingRekey(service.parts.Files)
	if err != nil || !isUnder {
		return discoveryproto.SessionResponse{}, false
	}
	opened, err := service.openSessionAs(ctx, status, change.Next)
	if err != nil {
		return discoveryproto.SessionResponse{}, false
	}
	if err = service.takeNewKey(ctx, change); err != nil {
		service.parts.Logger.ErrorContext(ctx, "discovery: the core's new key opened a session but was not kept",
			slogx.EventKey, "discoveryRekeyNotKept", "err", err)
		return discoveryproto.SessionResponse{}, false
	}
	return opened, true
}

// checkServedRekeys reads the chain the discovery serves for the core and compares it with the core's
// own, the change under way included: a statement of one of the core's own keys that its chain lacks
// is an equivocation, kept for the admin and logged (D618 §3). Its trigger is the discovery refusing
// the core's change, or its session: what the old key signed elsewhere may be why. The chain is read
// where anyone reads it, at the client API the address document names, so the core sees what its
// clients see. A chain that cannot be read says nothing, and is logged alone; once one is found, it is
// not looked for again in this run.
func (service *Service) checkServedRekeys(ctx context.Context, status Status) {
	service.mutex.Lock()
	clientAPI := service.held.document.ClientAPI
	service.mutex.Unlock()
	if !status.RekeyEquivocatedAt.IsZero() || clientAPI == "" || status.CoreID == "" {
		return
	}
	var served discoveryproto.RekeysResponse
	err := service.call(ctx, callOf{
		base: clientAPI, method: http.MethodGet, path: discoveryproto.RekeysPath(status.CoreID), into: &served,
	})
	var own identity.Rekeys
	if err == nil {
		own, err = identity.LoadRekeys(service.parts.Files)
	}
	if err != nil {
		service.parts.Logger.WarnContext(ctx, "discovery: the core could not compare its chain of key changes "+
			"with the discovery's", slogx.EventKey, "discoveryRekeysNotCompared", "err", err)
		return
	}
	chain := own.Chain
	if own.Pending != nil {
		chain = append(append([]proof.SignedRekey{}, chain...), *own.Pending)
	}
	servedChain := make([]proof.SignedRekey, 0, len(served.Rekeys))
	for _, statement := range served.Rekeys {
		servedChain = append(servedChain, proof.SignedRekey(statement))
	}
	err = proof.CheckServedRekeys(service.currentKey().Public(), status.CoreID, chain, servedChain)
	if !errors.Is(err, proof.ErrRekeyEquivocation) {
		return
	}
	service.mutex.Lock()
	service.status.RekeyEquivocatedAt = service.parts.Clock.Now()
	service.mutex.Unlock()
	service.parts.Logger.ErrorContext(ctx, "discovery: the discovery holds a change of this server's key that "+
		"was not made here; the old key may have been copied", slogx.EventKey, "discoveryRekeyEquivocation",
		"err", err)
}

// Rekeys is the core's chain of its key's changes, oldest first, which its own origin serves to anyone
// as the discovery does: signed by the keys, so it can be withheld but not altered (D618 §4).
func (service *Service) Rekeys() ([]discoveryproto.SignedRekey, error) {
	rekeys, err := identity.LoadRekeys(service.parts.Files)
	if err != nil {
		return nil, err
	}
	chain := make([]discoveryproto.SignedRekey, 0, len(rekeys.Chain))
	for _, kept := range rekeys.Chain {
		chain = append(chain, discoveryproto.SignedRekey(kept))
	}
	return chain, nil
}
