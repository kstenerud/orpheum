// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/link"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// locatable is a link a client may locate the core by: when it ends, and, for a link with a number of
// uses, how many it has left.
type locatable struct {
	expires   time.Time
	isLimited bool
	usesLeft  int
}

// bootstrap is a bootstrap token's link, by its locate hash, and when the token ends.
type bootstrap struct {
	locateHash string
	expires    time.Time
}

// ClientHandler answers the client API, at paths relative to <base>/client/v1: a link's hash, a
// locator or a bootstrap token finds the core's paths (the protocol's §3, §4). The core's own calls
// are Handler's.
func (discovery *Discovery) ClientHandler() http.Handler {
	return http.HandlerFunc(discovery.serveClient)
}

func (discovery *Discovery) serveClient(writer http.ResponseWriter, request *http.Request) {
	version := request.Header.Get(discoveryproto.ProtocolHeader)
	if !discoveryproto.Serves([]int{discoveryproto.ProtocolMajor}, version) {
		refuse(writer, http.StatusBadRequest, discoveryproto.RefusalVersion,
			discoveryproto.ProtocolHeader+" "+version+": this discovery serves 1.x")
		return
	}
	request.Body = http.MaxBytesReader(writer, request.Body, bodyMost)
	switch request.Method + " " + request.URL.Path {
	case http.MethodPost + " " + discoveryproto.PathLocate:
		discovery.locate(writer, request)
	case http.MethodPost + " " + discoveryproto.PathPaths:
		discovery.paths(writer, request)
	case http.MethodPost + " " + discoveryproto.PathRealmSignIn:
		discovery.realmSignIn(writer, request)
	case http.MethodPost + " " + discoveryproto.PathRealmSalt:
		discovery.realmSalt(writer, request)
	case http.MethodPost + " " + discoveryproto.PathDeadEnd:
		discovery.deadEnd(writer, request)
	case http.MethodGet + " " + discoveryproto.PathClientFloor:
		// An owner's own discovery refuses no client version: each core runs the one it was built with.
		answer(writer, discoveryproto.ClientFloorResponse{RefusedVersions: []string{}})
	default:
		if coreID, isRekeys := rekeysCoreID(request.URL.Path); isRekeys && request.Method == http.MethodGet {
			discovery.rekeys(writer, request, coreID)
			return
		}
		if request.Method == http.MethodPost && strings.HasPrefix(request.URL.Path, discoveryproto.PathCores) &&
			strings.HasSuffix(request.URL.Path, "/offer") {
			discovery.offers(writer, request)
			return
		}
		http.NotFound(writer, request)
	}
}

// locate finds the core by a link's hash, spending one of its uses when it has a number of them, and
// answers its paths and a bootstrap token. A hash no live link holds makes its address wait linkWait,
// every locate from it answered the same notFound unread, a live link's hash too, its uses unspent
// (D778 §1, §2).
func (discovery *Discovery) locate(writer http.ResponseWriter, request *http.Request) {
	var asked discoveryproto.LocateRequest
	if !read(writer, request, &asked) {
		return
	}
	now := discovery.parts.Now()
	if discovery.linkWaits.isWaiting(request.RemoteAddr, now) {
		refuseLocate(writer)
		return
	}
	token, err := discovery.secret()
	if err != nil {
		discovery.fail(writer, request, err)
		return
	}
	discovery.mutex.Lock()
	held, isHeld := discovery.locateHashes[asked.Hash]
	isLive := isHeld && now.Before(held.expires) && (!held.isLimited || held.usesLeft > 0)
	if isLive {
		if held.isLimited {
			held.usesLeft--
			discovery.locateHashes[asked.Hash] = held
		}
		discovery.pruneBootstraps(now)
		discovery.bootstraps[token] = bootstrap{locateHash: asked.Hash, expires: now.Add(discoveryproto.BootstrapLasts)}
	}
	discovery.mutex.Unlock()
	if !isLive {
		discovery.linkWaits.fail(request.RemoteAddr, now)
		refuseLocate(writer)
		return
	}
	paths, ok := discovery.pathsFor(writer, request)
	if !ok {
		return
	}
	paths.BootstrapEndsInSeconds = discoveryproto.BootstrapEndsIn(now.Add(discoveryproto.BootstrapLasts), now)
	answer(writer, discoveryproto.LocateResponse{PathsResponse: paths, BootstrapToken: token})
}

// refuseLocate is locate's one refusal, a wrong hash's and a waiting address's alike (D778 §1).
func refuseLocate(writer http.ResponseWriter) {
	refuse(writer, http.StatusNotFound, discoveryproto.RefusalNotFound, "no server is found by this link")
}

// paths answers the core's paths to a device holding one of its locators, or a live bootstrap token.
func (discovery *Discovery) paths(writer http.ResponseWriter, request *http.Request) {
	var asked discoveryproto.PathsRequest
	if !read(writer, request, &asked) {
		return
	}
	held, isHeld := discovery.heldHash(asked)
	if !isHeld {
		refuse(writer, http.StatusNotFound, discoveryproto.RefusalNotFound, "no server is found by this")
		return
	}
	paths, ok := discovery.pathsFor(writer, request)
	if !ok {
		return
	}
	paths.BootstrapEndsInSeconds = held.endsInSeconds
	answer(writer, paths)
}

// heldBy is what a request found the core by: the hash an offer is passed on with, and, for a
// bootstrap token, the whole seconds it has left (discoveryproto.BootstrapEndsIn); 0 for a locator.
type heldBy struct {
	hash          string
	endsInSeconds int64
}

// heldHash is what the request found the core by: a registered locator, or a live bootstrap token,
// by its link's hash.
func (discovery *Discovery) heldHash(asked discoveryproto.PathsRequest) (heldBy, bool) {
	now := discovery.parts.Now()
	discovery.mutex.Lock()
	defer discovery.mutex.Unlock()
	if asked.Locator != "" && discovery.locators[link.LocatorHash(asked.Locator)] {
		return heldBy{hash: link.LocatorHash(asked.Locator)}, true
	}
	held, isHeld := discovery.bootstraps[asked.BootstrapToken]
	if asked.BootstrapToken == "" || !isHeld || !now.Before(held.expires) {
		return heldBy{}, false
	}
	return heldBy{hash: held.locateHash, endsInSeconds: discoveryproto.BootstrapEndsIn(held.expires, now)}, true
}

// pruneBootstraps forgets the bootstrap tokens that have ended. The caller holds the mutex.
func (discovery *Discovery) pruneBootstraps(now time.Time) {
	for token, held := range discovery.bootstraps {
		if !now.Before(held.expires) {
			delete(discovery.bootstraps, token)
		}
	}
}

// pathsFor is the claimed core's paths, as a client at request's source is told them; false, after
// answering, when there is no claimed core.
func (discovery *Discovery) pathsFor(
	writer http.ResponseWriter, request *http.Request,
) (discoveryproto.PathsResponse, bool) {
	record, err := discovery.parts.Store.Read()
	if err != nil {
		discovery.fail(writer, request, err)
		return discoveryproto.PathsResponse{}, false
	}
	held := record.Core
	if held == nil || held.State != discoveryproto.StateClaimed {
		refuse(writer, http.StatusNotFound, discoveryproto.RefusalNotFound, "no server is found by this")
		return discoveryproto.PathsResponse{}, false
	}
	paths := discoveryproto.PathsResponse{
		CoreID: held.ID, State: discoveryproto.CoreOnline, ClientPrefix: prefixOf(request.RemoteAddr),
		// WebRTC alone until single publishes direct names (W4b.4; D274 §5).
		Paths: []discoveryproto.Path{
			{Kind: discoveryproto.PathKindWebRTC, Offer: discoveryproto.OfferPath(held.ID)},
		},
		ICEServers: append([]discoveryproto.ICEServer{}, discovery.parts.ICEServers...),
	}
	if held.Addresses != nil {
		paths.APIMajor = held.Addresses.APIMajor
		paths.ICEServers = append(paths.ICEServers, held.Addresses.TURNServers...)
	}
	if isOnline, since := discovery.signal.Standing(); !isOnline {
		paths.State = discoveryproto.CoreOffline
		if !since.IsZero() {
			paths.WentOfflineAtMs = since.UnixMilli()
		}
	}
	return paths, true
}

// prefixOf is a client's network as the discovery sees it, the key a client remembers what worked
// under (D293 §8): an IPv6 address's /64, an IPv4 address's /32 [I: the lengths].
func prefixOf(remoteAddress string) string {
	host, _, err := net.SplitHostPort(remoteAddress)
	if err != nil {
		host = remoteAddress
	}
	address, err := netip.ParseAddr(host)
	if err != nil {
		return ""
	}
	address = address.Unmap()
	bits := 32
	if address.Is6() {
		bits = 64
	}
	prefix, err := address.Prefix(bits)
	if err != nil {
		return ""
	}
	return prefix.String()
}

// clientNetworkOf is the network a client at remoteAddress asks from, which its offers carry to the
// core: its /64 when it is a public IPv6 address, none otherwise (D356 §2).
func clientNetworkOf(remoteAddress string) netip.Prefix {
	addrPort, err := netip.ParseAddrPort(remoteAddress)
	if err != nil {
		return netip.Prefix{}
	}
	network, _ := discoveryproto.HouseNetworkOf(addrPort.Addr())
	return network
}

// deadEndWindow is the week dead ends are counted over, and deadEndsKept the most it keeps, so a
// stranger holding a locator cannot fill memory: the count saturates there.
const (
	deadEndWindow = 7 * 24 * time.Hour
	deadEndsKept  = 10000
)

// deadEnd counts a client's report that nothing reached the core, keeping only when, and logs why as
// the page judged it, with the family the report came over (D398 §2): never its address.
func (discovery *Discovery) deadEnd(writer http.ResponseWriter, request *http.Request) {
	var asked discoveryproto.DeadEndRequest
	if !read(writer, request, &asked) {
		return
	}
	if _, isHeld := discovery.heldHash(asked.PathsRequest); !isHeld {
		refuse(writer, http.StatusNotFound, discoveryproto.RefusalNotFound, "no server is found by this")
		return
	}
	discovery.parts.Logger.InfoContext(request.Context(), "discovery: a client found no way to the core",
		append([]any{eventKey, "discoveryClientNoWay"}, deadEndReasonAttrs(asked, request.RemoteAddr)...)...)
	now := discovery.parts.Now()
	discovery.mutex.Lock()
	discovery.pruneDeadEnds(now)
	if len(discovery.deadEnds) < deadEndsKept {
		discovery.deadEnds = append(discovery.deadEnds, now)
	}
	discovery.mutex.Unlock()
	writer.WriteHeader(http.StatusNoContent)
}

// deadEndWord is word when a dead end's report may carry it, "none" when absent, else "other": a
// stranger's report puts nothing of its own in the core's log.
func deadEndWord(word string) string {
	switch word {
	case "":
		return "none"
	case discoveryproto.HasIPv6Yes, discoveryproto.HasIPv6No, discoveryproto.HasIPv6Unknown,
		discoveryproto.DeadEndCauseNoIPv6, discoveryproto.DeadEndCauseSecureUnfinished,
		discoveryproto.PathKindLAN, discoveryproto.PathKindIPv6, discoveryproto.PathKindIPv4,
		discoveryproto.PathKindWebRTC, "direct",
		"answered", "refused", "noAnswer", "unreachable", "notWaited", "failed":
		return word
	default:
		return "other"
	}
}

// deadEndReasonAttrs are the log's attributes of a dead end's reason: whether the page's network has
// IPv6, its cause, the ways tried as "kind:ended" (at most MaxDeadEndTries), and the family the report
// came from by remoteAddress, never the address.
func deadEndReasonAttrs(asked discoveryproto.DeadEndRequest, remoteAddress string) []any {
	tried := make([]string, 0, min(len(asked.Tried), discoveryproto.MaxDeadEndTries))
	for _, each := range asked.Tried[:min(len(asked.Tried), discoveryproto.MaxDeadEndTries)] {
		tried = append(tried, deadEndWord(each.Kind)+":"+deadEndWord(each.Ending))
	}
	seenOver := "unknown"
	if prefix := prefixOf(remoteAddress); strings.Contains(prefix, ":") {
		seenOver = discoveryproto.PathKindIPv6
	} else if prefix != "" {
		seenOver = discoveryproto.PathKindIPv4
	}
	return []any{
		"ipv6", deadEndWord(asked.IPv6), "cause", deadEndWord(asked.Cause),
		"tried", strings.Join(tried, " "), "seenOver", seenOver,
	}
}

// deadEndsLastWeek is how many dead ends were reported in the last week.
func (discovery *Discovery) deadEndsLastWeek() int {
	discovery.mutex.Lock()
	defer discovery.mutex.Unlock()
	discovery.pruneDeadEnds(discovery.parts.Now())
	return len(discovery.deadEnds)
}

// pruneDeadEnds forgets the dead ends older than a week. The caller holds the mutex.
func (discovery *Discovery) pruneDeadEnds(now time.Time) {
	kept := discovery.deadEnds[:0]
	for _, at := range discovery.deadEnds {
		if now.Sub(at) < deadEndWindow {
			kept = append(kept, at)
		}
	}
	discovery.deadEnds = kept
}

// openOffersMost is how many offers one locator may have waiting on the core at once (S5).
const openOffersMost = 8

// offerWait is how long an offer waits for the core's answer.
const offerWait = 15 * time.Second

// offers passes a device's offers to the core, each with the hash the device found it by and its own
// proof, at most MaxOffersAtOnce at a time and openOffersMost open for one hash, and answers the core's
// answers in the offers' order (the protocol's §2.5).
func (discovery *Discovery) offers(writer http.ResponseWriter, request *http.Request) {
	var asked discoveryproto.OfferRequest
	if !read(writer, request, &asked) {
		return
	}
	held, isHeld := discovery.heldHash(asked.PathsRequest)
	hash := held.hash
	record, err := discovery.parts.Store.Read()
	if err != nil {
		discovery.fail(writer, request, err)
		return
	}
	if !isHeld || record.Core == nil || request.URL.Path != discoveryproto.OfferPath(record.Core.ID) {
		refuse(writer, http.StatusNotFound, discoveryproto.RefusalNotFound, "no server is found by this")
		return
	}
	if len(asked.Offers) == 0 || len(asked.Offers) > discoveryproto.MaxOffersAtOnce {
		http.Error(writer, fmt.Sprintf("send 1 to %d offers", discoveryproto.MaxOffersAtOnce), http.StatusBadRequest)
		return
	}
	if !discovery.openOffers(hash, len(asked.Offers)) {
		http.Error(writer, "too many offers open for this", http.StatusTooManyRequests)
		return
	}
	defer discovery.closeOffers(hash, len(asked.Offers))
	ctx, cancel := context.WithTimeout(request.Context(), offerWait)
	defer cancel()
	answers := make([]discoveryproto.OfferAnswer, len(asked.Offers))
	clientNetwork := clientNetworkOf(request.RemoteAddr)
	var waiting guard.Group
	for index, offer := range asked.Offers {
		// An offer whose answer panics is answered refused, the others as they are.
		answers[index].Refusal = "the offer could not be answered"
		waiting.Go(ctx, discovery.parts.Logger, "discoveryOffer", func() {
			answered, offerErr := discovery.Offer(ctx, offer, hash, clientNetwork)
			answers[index] = discoveryproto.OfferAnswer{
				OfferID: answered.OfferID, SDP: answered.SDP, Signature: answered.Signature,
				PublicKey: answered.PublicKey, KeyProof: answered.KeyProof,
			}
			if offerErr != nil {
				answers[index].Refusal = offerErr.Error()
			}
		})
	}
	waiting.Wait()
	answer(writer, discoveryproto.OfferResponse{Answers: answers})
}

// openOffers counts count offers open for hash, unless that passes openOffersMost.
func (discovery *Discovery) openOffers(hash string, count int) bool {
	discovery.mutex.Lock()
	defer discovery.mutex.Unlock()
	if discovery.openByHash[hash]+count > openOffersMost {
		return false
	}
	discovery.openByHash[hash] += count
	return true
}

// closeOffers counts count of hash's offers closed.
func (discovery *Discovery) closeOffers(hash string, count int) {
	discovery.mutex.Lock()
	defer discovery.mutex.Unlock()
	discovery.openByHash[hash] -= count
	if discovery.openByHash[hash] <= 0 {
		delete(discovery.openByHash, hash)
	}
}
