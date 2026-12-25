// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/platform/backoff"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// signalCheckEvery is how often the signalling loop looks whether the core is claimed and so should
// hold the connection, when it holds none; a core newly claimed wakes it at once (claimedNow).
const signalCheckEvery = 10 * time.Second

// pingEvery is how often the core pings its signalling connection, jittered by pingJitter either
// way, so a proxy on the way never finds it idle (Cloudflare closes a WebSocket idle for 100 s) and a
// dead connection is found: a ping not answered within pongWait is missed, the next is sent at once,
// and two missed in a row end the connection, which is dialled again (the protocol's §2.5; C11,
// D292 §9). The wait, pongWait, is the discovery's own for a core's ping (connect's PingWait, D293
// §1): a busy NAS answers well within it. A discovery restarted behind its tunnel left the core's link open
// and answering nothing (staging, 2026-10-29); it is now found within about pingEvery and two
// pongWaits, where waiting a ping's interval for each answer took up to 82 s.
const (
	pingEvery     = 27500 * time.Millisecond
	pingJitter    = 0.09
	pingsMissedAt = 2
	pongWait      = 10 * time.Second
)

// maxSignalBytes bounds one signalling message: an SDP with its candidates is a few kilobytes.
const maxSignalBytes = 64 << 10

// standingAskEvery is the least time between two asks of the core's standing that a refused
// signalling dial brings forward (askStandingSoon): a discovery refusing every redial is asked no
// more often than this, however fast the dials come.
const standingAskEvery = 30 * time.Second

// errSignallingRefused is the discovery's refusal (403) of the signalling connection to a core it
// holds a session for: one whose subscription lapsed, frozen or released, or one disabled.
var errSignallingRefused = errors.New("the discovery refused the core's signalling connection")

// signal holds the signalling connection while the core is claimed (discovery-core.md C3): the
// offers the discovery passes on are answered by the core's WebRTC server, which checks each itself;
// every request over a connection still carries its own sign-in. A dropped connection is dialled
// again after discoveryRetryFirstSeconds, jittered, and each failure in a row doubles the wait
// (the protocol's §2.5; D292 §9), so a restarted discovery has its cores back within seconds.
func (service *Service) signal(ctx context.Context) {
	var failures int64
	lost := &lostSignalling{}
	for ctx.Err() == nil {
		wait, isClaimed := signalCheckEvery, false
		if status := service.Status(); service.parts.Answerer != nil && status.StoodAsideAt.IsZero() &&
			!service.leaving.Load() &&
			(status.State == discoveryproto.StateClaimed || status.State == discoveryproto.StateGrace) {
			wasOpen, err := service.holdSignalling(ctx, status.BaseURL, lost)
			if ctx.Err() != nil {
				return
			}
			if wasOpen {
				failures = 0
				lost.since, lost.dials = service.parts.Clock.Now(), 0
			}
			if service.hasLeft() {
				// The Leave's own ending: no dial follows, so nothing is wrong.
				service.parts.Logger.InfoContext(ctx, "discovery: the signalling connection closed for the Leave",
					slogx.EventKey, "signallingClosedForLeave")
				lost.since, lost.dials, failures = time.Time{}, 0, 0
			} else {
				service.parts.Logger.WarnContext(ctx, "discovery: the signalling connection ended; dialling again",
					slogx.EventKey, "signallingEnded",
					"err", err)
				wait, isClaimed = service.retryWait(ctx, failures), true
				failures++
			}
		}
		if !service.waitToLookAgain(ctx, wait, isClaimed) {
			return
		}
	}
}

// hasLeft reports whether the core is leaving its discovery, or has left it: a signalling
// connection that ends then was ended by the Leave, and is not dialled again.
func (service *Service) hasLeft() bool {
	return service.leaving.Load() || service.Status().BaseURL == ""
}

// waitToLookAgain waits before the loop's next look, saying false when ctx ends. A claimed core's
// wait is a dial's backoff, which ends early when the step loop finds the discovery answering again
// (D437 §5); an unclaimed core's ends early when it is newly claimed.
func (service *Service) waitToLookAgain(ctx context.Context, wait time.Duration, isClaimed bool) bool {
	if isClaimed {
		sleeping, stop := context.WithCancel(ctx)
		defer stop()
		guard.Go(sleeping, service.parts.Logger, "discoveryReachedAgain", func() {
			select {
			case <-service.reachedAgain:
				stop()
			case <-sleeping.Done():
			}
		})
		// Ending early is the point; ctx says whether to go on.
		_ = service.parts.Clock.Sleep(sleeping, wait) //nolint:errcheck // as above
		return ctx.Err() == nil
	}
	timer := service.parts.Clock.NewTimer(wait)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-service.claimedNow:
		return true
	case <-timer.C():
		return true
	}
}

// wakeSignallingIfClaimed has the signalling loop look again now when the core, in state was, is
// newly claimed: it dials at once rather than up to signalCheckEvery later (the owner, 2026-10-18).
func (service *Service) wakeSignallingIfClaimed(was, now discoveryproto.State) {
	if !(Status{State: now}).IsPublished() || (Status{State: was}).IsPublished() {
		return
	}
	select {
	case service.claimedNow <- struct{}{}:
	default:
	}
}

// lostSignalling is when the signalling connection last ended, zero before it first opened, and how
// many dials have been made since: what the log says of a connection open again.
type lostSignalling struct {
	since time.Time
	dials int
}

// holdSignalling dials the signalling connection and answers its offers until it ends, saying
// whether it opened. A token the discovery refuses is renewed at once, and dialled with once more.
// A connection open again after one ended says so, how long it was lost and after how many dials.
func (service *Service) holdSignalling(ctx context.Context, baseURL string, lost *lostSignalling) (bool, error) {
	lost.dials++
	if err := service.healthy(ctx); err != nil {
		return false, err
	}
	token, err := service.session(ctx)
	if err != nil {
		return false, err
	}
	connection, err := service.dialSignalling(ctx, baseURL, token)
	if errors.Is(err, errUnauthorised) {
		service.dropToken(token)
		if token, err = service.session(ctx); err != nil {
			return false, err
		}
		connection, err = service.dialSignalling(ctx, baseURL, token)
	}
	if errors.Is(err, errSignallingRefused) {
		if service.askStandingSoon() {
			service.parts.Logger.InfoContext(ctx,
				"discovery: the signalling connection was refused; asking how the core stands",
				slogx.EventKey, "signallingRefused")
		}
	}
	if err != nil {
		return false, err
	}
	defer func() { _ = connection.CloseNow() }() //nolint:errcheck // closing what may be closed
	connection.SetReadLimit(maxSignalBytes)
	service.opened(ctx, lost)
	// The pinging and the health watch end, their timers stopped, before the connection's holding
	// does: one left running past it pinged a connection gone, and its timer was still armed as the
	// next dial began (make check, 2026-11-12).
	var watching guard.Group
	defer watching.Wait()
	pinging, stopPinging := context.WithCancel(ctx)
	defer stopPinging()
	// Either ending ends the connection, a panic too, so the loop dials again with both running: a
	// connection kept without its pings or its health watch would be held unwatched. Each ends only
	// once pinging does otherwise, as the connection's holding ends, which closes it anyway.
	logger := service.parts.Logger
	watching.Go(pinging, logger, "discoveryKeepAlive", func() {
		defer func() { _ = connection.CloseNow() }() //nolint:errcheck // closing what may be closed
		service.keepAlive(pinging, connection)
	})
	watching.Go(pinging, logger, "discoveryWatchHealth", func() {
		defer func() { _ = connection.CloseNow() }() //nolint:errcheck // closing what may be closed
		service.watchHealth(pinging, connection)
	})
	var answering guard.Group
	defer answering.Wait()
	slots := make(chan struct{}, answersAtOnce)
	for {
		var offer discoveryproto.SignalMessage
		if err := wsjson.Read(ctx, connection, &offer); err != nil {
			return true, fmt.Errorf("read an offer: %w", err)
		}
		if offer.Type == discoveryproto.SignalCopyRefused {
			service.copyRefused(ctx, offer)
			continue
		}
		if offer.Type != discoveryproto.SignalOffer && offer.Type != discoveryproto.SignalRealm {
			continue
		}
		select {
		case slots <- struct{}{}:
		case <-ctx.Done():
			return true, fmt.Errorf("wait to answer an offer: %w", ctx.Err())
		}
		// One offer's answer is a unit of work of its own: one that panics is logged, its slot freed.
		answering.Go(ctx, logger, "discoveryAnswerOffer", func() {
			defer func() { <-slots }()
			service.answerSignal(ctx, connection, offer)
		})
	}
}

// opened says the signalling connection is open. One open again after one was lost says how long it
// was lost and after how many dials, and has the core ask how it stands: the discovery may have
// restarted with its relay set up anew, and the core reads its servers now, not at its next heartbeat
// up to heartbeatEvery later (hosted-relay.md, finding 3). The first opening asks nothing more: the
// core has just asked.
func (service *Service) opened(ctx context.Context, lost *lostSignalling) {
	if lost.since.IsZero() {
		service.parts.Logger.InfoContext(ctx, "discovery: the signalling connection is open",
			slogx.EventKey, "signallingOpen")
		return
	}
	service.parts.Logger.InfoContext(ctx, "discovery: the signalling connection is open again",
		slogx.EventKey, "signallingReopened",
		"lostMs", service.parts.Clock.Now().Sub(lost.since).Milliseconds(), "dials", lost.dials)
	if service.askStandingSoon() {
		service.parts.Logger.InfoContext(ctx,
			"discovery: the signalling connection is open again; asking how the core stands",
			slogx.EventKey, "standingAskedOnReopen")
	}
}

// answersAtOnce is how many offers and realm sign-ins the core answers at once on its signalling
// connection. Answering one waits on gathering the core's candidates, up to stunGatherTimeout, so
// answered in turn a page's four connections took 2, 4, 6 and 8 s (staging, 2026-10-23).
const answersAtOnce = 8

// answerSignal answers an offer or a realm sign-in on the signalling connection. A reply that cannot
// be sent closes the connection, which ends the reading and so the signalling.
func (service *Service) answerSignal(
	ctx context.Context, connection *websocket.Conn, offer discoveryproto.SignalMessage,
) {
	reply := service.answerRealm
	if offer.Type == discoveryproto.SignalOffer {
		reply = service.answerOffer
	}
	if err := wsjson.Write(ctx, connection, reply(ctx, offer)); err != nil && ctx.Err() == nil {
		service.parts.Logger.WarnContext(ctx, "discovery: an answer could not be sent; closing the signalling",
			slogx.EventKey, "signallingAnswerUnsent",
			"offerId", offer.OfferID, "err", err)
		_ = connection.CloseNow() //nolint:errcheck // closing what may be closed
	}
}

// healthCheckEvery is how often the core checks its own health while it holds the signalling
// connection: within it of the check failing, the connection is closed, and the discovery's ping of
// it goes unanswered (D437 §2).
const healthCheckEvery = 10 * time.Second

// healthy is the core's own health check (Parts.Healthy), which must pass for it to hold the
// signalling connection, and so to answer the discovery's ping: a core whose database or disk has
// failed holds no realm against a copy that could serve it (D437 §2).
func (service *Service) healthy(ctx context.Context) error {
	if service.parts.Healthy == nil {
		return nil
	}
	if err := service.parts.Healthy(ctx); err != nil {
		return fmt.Errorf("the core's health check fails, so it holds no signalling connection: %w", err)
	}
	return nil
}

// watchHealth checks the core's health every healthCheckEvery until ctx ends, and closes connection
// once the check fails, which ends the signalling until the check passes again.
func (service *Service) watchHealth(ctx context.Context, connection *websocket.Conn) {
	for service.waitToPing(ctx, healthCheckEvery) {
		if err := service.healthy(ctx); err != nil {
			service.parts.Logger.WarnContext(ctx, "discovery: the core is not healthy; closing the signalling "+
				"connection, so the discovery's ping goes unanswered",
				slogx.EventKey, "signallingClosedUnhealthy", "err", err)
			_ = connection.CloseNow() //nolint:errcheck // the reader ends with it
			return
		}
	}
}

// copyRefused keeps and logs what the discovery says of a copy of this core it refused because this
// one serves: where it asked from, and when (D437 §4).
func (service *Service) copyRefused(ctx context.Context, said discoveryproto.SignalMessage) {
	refusedAt := service.parts.Clock.Now()
	if said.RefusedAtMs > 0 {
		refusedAt = time.UnixMilli(said.RefusedAtMs)
	}
	service.mutex.Lock()
	service.status.CopyRefusedFrom, service.status.CopyRefusedAt = said.Address, refusedAt
	service.mutex.Unlock()
	service.parts.Logger.WarnContext(ctx, "discovery: a copy of this server tried to start and was refused, "+
		"since this one serves", slogx.EventKey, "copyRefused", "from", said.Address, "at", refusedAt)
}

// keepAlive pings connection every pingEvery, jittered, until ctx ends: a ping not answered within
// pongWait is missed and the next is sent at once, and once pingsMissedAt in a row are missed it
// closes the connection.
func (service *Service) keepAlive(ctx context.Context, connection *websocket.Conn) {
	missed := 0
	for {
		every, err := backoff.Jittered(service.parts.Random, pingEvery, pingEvery*2, pingJitter)
		if err != nil {
			every = pingEvery
		}
		if missed > 0 {
			every = 0
		}
		if every > 0 && !service.waitToPing(ctx, every) {
			return
		}
		isAnswered, isEnded := service.pingAnswered(ctx, connection)
		switch {
		case isEnded:
			return
		case isAnswered:
			missed = 0
			continue
		}
		missed++
		if missed >= pingsMissedAt {
			service.parts.Logger.WarnContext(ctx, "discovery: the signalling connection answered no ping; closing it",
				slogx.EventKey, "signallingPingMissed",
				"missed", missed, "pongWaitMs", pongWait.Milliseconds())
			_ = connection.CloseNow() //nolint:errcheck // dead, and the reader ends with it
			return
		}
	}
}

// waitToPing waits every on a timer, saying false when ctx ends first.
func (service *Service) waitToPing(ctx context.Context, every time.Duration) bool {
	timer := service.parts.Clock.NewTimer(every)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C():
		return true
	}
}

// pingAnswered pings connection and says whether it answered within pongWait, or that ctx ended
// first. An answer that came as the wait ran out counts.
func (service *Service) pingAnswered(ctx context.Context, connection *websocket.Conn) (isAnswered, isEnded bool) {
	pinging, stop := context.WithCancel(ctx)
	defer stop()
	answered := make(chan error, 1)
	// Counted from before the pong's wait is armed until after it is stopped.
	service.pingsUnanswered.Add(1)
	defer service.pingsUnanswered.Add(-1)
	guard.GoCall(func() error { return connection.Ping(pinging) }, func(err error) { answered <- err })
	timer := service.parts.Clock.NewTimer(pongWait)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false, true
	case err := <-answered:
		return err == nil, false
	case <-timer.C():
		select {
		case err := <-answered:
			return err == nil, false
		default:
			return false, false
		}
	}
}

// dialSignalling opens the signalling connection with token; errUnauthorised when the discovery
// refuses the token.
func (service *Service) dialSignalling(ctx context.Context, baseURL, token string) (*websocket.Conn, error) {
	address := "ws" + strings.TrimPrefix(baseURL, "http") + discoveryproto.PathSignal
	header := http.Header{}
	header.Set("Authorization", "Bearer "+token)
	header.Set(discoveryproto.ProtocolHeader, discoveryproto.ProtocolVersion)
	options := &websocket.DialOptions{HTTPClient: service.parts.HTTP, HTTPHeader: header}
	connection, response, err := websocket.Dial(ctx, address, options) //nolint:bodyclose // coder/websocket closes it
	switch {
	case err == nil:
		return connection, nil
	case response != nil && response.StatusCode == http.StatusUnauthorized:
		return nil, errUnauthorised
	case response != nil && response.StatusCode == http.StatusForbidden:
		return nil, fmt.Errorf("dial the signalling connection: %w", errSignallingRefused)
	}
	return nil, fmt.Errorf("dial the signalling connection: %w", err)
}

// askStandingSoon has the step loop ask the discovery at once how the core stands, saying whether it
// will: the caller logs why. The discovery refusing the core's signalling connection asks it: a lapsed subscription
// closes the connection at once and refuses each redial, and the Network page then says so within
// seconds, not at the next heartbeat up to heartbeatEvery later (VQ371). So do the connection open
// again after it was lost, and a client offering a relayed candidate while the core holds no fresh
// relay credential (AskStandingForRelay): a discovery restarted with its relay set up anew is read
// within about a second (hosted-relay.md, finding 3). An ask under standingAskEvery after the last
// one that asked asks nothing more, whichever asked.
func (service *Service) askStandingSoon() bool {
	now := service.parts.Clock.Now()
	service.mutex.Lock()
	isTooSoon := !service.standingAskedAt.IsZero() && now.Sub(service.standingAskedAt) < standingAskEvery
	if !isTooSoon {
		service.standingAsked, service.standingAskedAt = true, now
	}
	service.mutex.Unlock()
	if isTooSoon {
		return false
	}
	service.nudge()
	return true
}

// ReportRelayFailure keeps a hosted relay the WebRTC server marked failed for the next heartbeat, and
// has that heartbeat sent at once, within standingAskEvery of the last ask (rtcapi's
// ReportRelayFailuresWith, D567 §3). It waits on nothing: the answer that found the failure is on its
// way. A relay already waiting keeps its latest failure alone.
func (service *Service) ReportRelayFailure(ctx context.Context, failure rtcapi.RelayFailure) {
	reported := discoveryproto.RelayFailure{Name: failure.Name, FailedAtMs: failure.At.UnixMilli()}
	service.mutex.Lock()
	service.relayFailures = slices.DeleteFunc(service.relayFailures, func(held discoveryproto.RelayFailure) bool {
		return held.Name == reported.Name
	})
	service.relayFailures = append(service.relayFailures, reported)
	if excess := len(service.relayFailures) - discoveryproto.MaxRelayFailures; excess > 0 {
		service.relayFailures = slices.Delete(service.relayFailures, 0, excess)
	}
	service.mutex.Unlock()
	service.askStandingSoon()
	service.parts.Logger.InfoContext(ctx, "discovery: a relay failed, told the discovery with the next heartbeat",
		slog.String(slogx.EventKey, "relayFailureReported"), slog.String("relay", failure.Name))
}

// AskStandingForRelay has the core ask its discovery at once how it stands, so the relay's servers and
// a fresh credential they name are read: the WebRTC server asks it when a client offers a relayed
// candidate while the core holds no fresh relay credential (rtcapi's AskForRelayCredentialWith). The
// connection that asked is answered with what the core holds; the client's next try finds the
// credential.
func (service *Service) AskStandingForRelay(ctx context.Context) {
	if service.askStandingSoon() {
		service.parts.Logger.InfoContext(ctx, "discovery: a client offered a relayed candidate and the core "+
			"holds no fresh relay credential; asking how the core stands", slogx.EventKey, "relayCredentialAsked")
	}
}

// answerOffer is the core's answer to an offer, or its refusal and why.
func (service *Service) answerOffer(
	ctx context.Context, offer discoveryproto.SignalMessage,
) discoveryproto.SignalMessage {
	root, why := service.whyUnproven(ctx, offer)
	if why != "" {
		service.parts.Logger.WarnContext(ctx, "discovery: an offer's proof does not hold; refused",
			slogx.EventKey, "offerProofRefused",
			"offerId", offer.OfferID, "why", why)
		return discoveryproto.SignalMessage{
			Type: discoveryproto.SignalRefusal, OfferID: offer.OfferID, Reason: "the offer's proof does not hold",
		}
	}
	// The connection proves itself from home once it connects, after this answer: the network its offer
	// came from is learnt then, logged under the signalling's context, which outlives the answer.
	answer, err := service.parts.Answerer.AnswerRelayed(ctx, rtcapi.Description{Type: "offer", SDP: offer.SDP},
		func(proven rtcapi.ProvenAtHome) { service.learnHouseNetwork(context.WithoutCancel(ctx), offer, proven) })
	if err != nil {
		reason := "the core could not answer"
		switch {
		case errors.Is(err, rtcapi.ErrTooManyConnections):
			reason = "the core holds as many connections as it allows"
		case errors.Is(err, rtcapi.ErrOfferRefused):
			reason = "the core refused the offer"
		}
		service.parts.Logger.WarnContext(ctx, "discovery: an offer was refused",
			slogx.EventKey, "offerRefused", "offerId", offer.OfferID, "err", err)
		return discoveryproto.SignalMessage{Type: discoveryproto.SignalRefusal, OfferID: offer.OfferID, Reason: reason}
	}
	signed := proof.Answer{
		CoreID: service.Status().CoreID, OfferID: offer.OfferID, OfferFingerprint: rtcapi.FingerprintOf(offer.SDP),
		SDP: answer.SDP,
	}
	key := service.currentKey()
	answered := discoveryproto.SignalMessage{
		Type: discoveryproto.SignalAnswer, OfferID: offer.OfferID, SDP: answer.SDP,
		Signature: key.SignAnswer(signed), PublicKey: key.Public().Encoding(),
	}
	// An offer a link proved is answered with the link's proof of the key, by which a client holding
	// only the link takes it (D776 §12); any other offer's client holds the key's fingerprint.
	if !root.IsZero() {
		answered.KeyProof = root.KeyProof(key.Public(), signed)
	}
	return answered
}

// whyUnproven says why the offer's proof does not hold under the key the core keeps for the hash
// the discovery passed it on with, or is empty when it holds: an HMAC over the offer's DTLS
// fingerprint, which the discovery cannot make, so an offer it made up, or a client's with its own
// certificate swapped in, is refused before rtcapi sees it (the protocol's §2.5 item 3; A9). Under a
// live link's locate hash, the key is the link root's offer key, and the root is returned, which the
// answer proves the core's key under (D776 §12). Under
// a person a realm sign-in names, a live hand-off's key holds too, which a client origin holding
// only the hand-off's code proves by (D308 §4), and under a session's locator a waiting guest
// grant's, which a Google Cast device holding only the grant proves by (D465 §2). Which check
// failed goes to the log alone: three offers were refused just after a sign-in on staging, and the
// log could not say whether their hash had no key or their proof was made under another
// (2026-10-23).
func (service *Service) whyUnproven(
	ctx context.Context, offer discoveryproto.SignalMessage,
) (proof.LinkRoot, string) {
	fingerprint := rtcapi.FingerprintOf(offer.SDP)
	switch {
	case service.parts.OfferKey == nil:
		return proof.LinkRoot{}, "the core looks up no keys"
	case offer.LocatorHash == "":
		return proof.LinkRoot{}, "the offer names no hash"
	case fingerprint == "":
		return proof.LinkRoot{}, "the offer carries no DTLS fingerprint"
	}
	if service.parts.LinkRoot != nil {
		root, isLink, rootErr := service.parts.LinkRoot(ctx, offer.LocatorHash)
		switch {
		case rootErr != nil:
			return proof.LinkRoot{}, "the core could not look up a link: " + rootErr.Error()
		case isLink && proof.VerifyOffer(root.OfferKey(), fingerprint, offer.Proof):
			return root, ""
		case isLink:
			return proof.LinkRoot{}, "its proof was not made under its link's offer key"
		}
	}
	return proof.LinkRoot{}, service.whyUnprovenByKey(ctx, offer, fingerprint)
}

// whyUnprovenByKey is whyUnproven's for a hash no link has: a session's locator, a realm sign-in's
// person, and their further keys.
func (service *Service) whyUnprovenByKey(
	ctx context.Context, offer discoveryproto.SignalMessage, fingerprint string,
) string {
	key, err := service.parts.OfferKey(ctx, offer.LocatorHash)
	if err == nil && proof.VerifyOffer(key, fingerprint, offer.Proof) {
		return ""
	}
	var furtherErr error
	if service.parts.FurtherOfferKeys != nil {
		var further [][]byte
		further, furtherErr = service.parts.FurtherOfferKeys(ctx, offer.LocatorHash)
		for _, each := range further {
			if proof.VerifyOffer(each, fingerprint, offer.Proof) {
				return ""
			}
		}
	}
	switch {
	case err != nil:
		return "no key for its hash: " + errors.Join(err, furtherErr).Error()
	case furtherErr != nil:
		return "its proof was not made under the key its hash has, and its further keys failed: " +
			furtherErr.Error()
	}
	return "its proof was not made under the key its hash has"
}

// Run keeps the core enrolled until ctx ends: it asks whether it is claimed while pending, sends its
// addresses once it is, and holds the signalling connection beside.
//
// The signalling is a loop the core needs, restarted after a panic. Run's own end, a panic in a step
// too, ends it before waiting for it, so the loop that runs Run again is not held by it.
func (service *Service) Run(ctx context.Context) {
	var signalling guard.Group
	defer signalling.Wait()
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	signalling.Loop(ctx, service.parts.Logger, service.parts.Clock, "discoverySignal", service.signal)
	for {
		if !service.waitForNextStep(ctx, service.step(ctx)) {
			return
		}
	}
}
