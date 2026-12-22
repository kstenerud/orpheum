// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"context"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// The outcomes of a realm sign-in, as its line says them: taken; refused, a person's proof that did
// not hold; incomplete, an ask missing its person or proof; unserved, a core built without realm
// sign-ins, a test's.
const (
	realmOutcomeTaken      = "taken"
	realmOutcomeRefused    = "refused"
	realmOutcomeIncomplete = "incomplete"
	realmOutcomeUnserved   = "unserved"
)

// answerRealm is the core's answer to a realm sign-in the discovery passed on: its identity key and
// its tag over it under the person's key (proof.RealmTag), which only the core can make; or its
// refusal, whatever was wrong, which the discovery answers as not-found (D297 §2, §3). Each answer
// is said with its offer and outcome, so a "it would not sign me in from outside" can be found.
func (service *Service) answerRealm(
	ctx context.Context, asked discoveryproto.SignalMessage,
) discoveryproto.SignalMessage {
	refusal := discoveryproto.SignalMessage{
		Type: discoveryproto.SignalRefusal, OfferID: asked.OfferID, Reason: "the realm sign-in does not hold",
	}
	if service.parts.RealmSignIn == nil || asked.Person == "" || asked.Ask == "" {
		outcome := realmOutcomeIncomplete
		if service.parts.RealmSignIn == nil {
			outcome = realmOutcomeUnserved
		}
		service.parts.Logger.InfoContext(ctx, "discovery: a realm sign-in was refused",
			slogx.EventKey, "realmSignInRefused", "offerId", asked.OfferID, "outcome", outcome)
		return refusal
	}
	key, err := service.parts.RealmSignIn(ctx, asked.Person, asked.Ask)
	if err != nil {
		service.parts.Logger.InfoContext(ctx, "discovery: a realm sign-in was refused",
			slogx.EventKey, "realmSignInRefused", "offerId", asked.OfferID, "outcome", realmOutcomeRefused,
			"err", err)
		return refusal
	}
	coreID, public := service.Status().CoreID, service.currentKey().Public()
	service.parts.Logger.InfoContext(ctx, "discovery: a realm sign-in was taken",
		slogx.EventKey, "realmSignInTaken", "offerId", asked.OfferID, "outcome", realmOutcomeTaken)
	return discoveryproto.SignalMessage{
		Type: discoveryproto.SignalRealm, OfferID: asked.OfferID, PublicKey: public.Encoding(),
		RealmTag: proof.RealmTag(key, coreID, public),
	}
}
