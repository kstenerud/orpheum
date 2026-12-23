// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket/wsjson"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/link"
)

// clientStage is a stage whose claimed core registered a link of unlimited uses, one of one use, and
// a device's locator; client is the client API's server.
type clientStage struct {
	*stage
	client *httptest.Server
	coreID string
	token  string
	signer key
}

const (
	everyUseSecret = "a-registration-links-secret"
	oneUseSecret   = "a-watch-together-links-secret"
	aLocator       = "a-devices-locator"
)

// locateHash is a hash a core registers a link by: to the discovery, any value it holds and compares
// (a core derives it from the link's root key, proof.LinkRoot.LocateHash).
func locateHash(secret string) string {
	digest := sha256.Sum256([]byte(secret))
	return base64.RawURLEncoding.EncodeToString(digest[:])
}

func newClientStage(t *testing.T) clientStage {
	t.Helper()
	return newClientStageWithRealm(t, "")
}

// newClientStageWithRealm is newClientStage at a discovery whose operator named realm.
func newClientStageWithRealm(t *testing.T, realm string) clientStage {
	t.Helper()
	built := newStageWithRealm(t, realm)
	signer, coreID := built.claimed(t)
	token := built.session(t, signer, coreID)
	if status := built.call(t, http.MethodPut, discoveryproto.PathLocateHashes, token,
		discoveryproto.LocateHashesRequest{Hashes: []discoveryproto.LocateHash{
			{Hash: locateHash(everyUseSecret), ExpiresInSeconds: 3600},
			{Hash: locateHash(oneUseSecret), ExpiresInSeconds: 3600, UsesAllowed: 1},
		}}, nil); status != http.StatusNoContent {
		t.Fatalf("registering the links answered %d", status)
	}
	locators := discoveryproto.LocatorsRequest{Hashes: []string{link.LocatorHash(aLocator)}}
	status := built.call(t, http.MethodPut, discoveryproto.PathLocators, token, locators, nil)
	if status != http.StatusNoContent {
		t.Fatalf("registering the locator answered %d", status)
	}
	client := httptest.NewServer(built.discovery.ClientHandler())
	t.Cleanup(client.Close)
	return clientStage{stage: built, client: client, coreID: coreID, token: token, signer: signer}
}

// ask posts body to the client API's path and decodes a 200's answer into into; it returns the status
// and a refusal's code.
func (built clientStage) ask(t *testing.T, path string, body, into any) (int, string) {
	t.Helper()
	var sent bytes.Buffer
	if err := json.NewEncoder(&sent).Encode(body); err != nil {
		t.Fatal(err)
	}
	request, err := http.NewRequestWithContext(t.Context(), http.MethodPost, built.client.URL+path, &sent)
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set(discoveryproto.ProtocolHeader, discoveryproto.ProtocolVersion)
	response, err := built.client.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }() //nolint:errcheck // read in full below
	if response.StatusCode == http.StatusOK {
		if err = json.NewDecoder(response.Body).Decode(into); err != nil {
			t.Fatal(err)
		}
		return response.StatusCode, ""
	}
	var refusal discoveryproto.Refusal
	_ = json.NewDecoder(response.Body).Decode(&refusal) //nolint:errcheck // a refusal's body, or none
	return response.StatusCode, refusal.Code
}

func TestLocate_ALinksHashFindsTheCoresPathsAndABootstrapTokenAndNothingElseDoes(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	var located discoveryproto.LocateResponse
	if status, code := built.ask(t, discoveryproto.PathLocate,
		discoveryproto.LocateRequest{Hash: locateHash(everyUseSecret)}, &located); status != http.StatusOK {
		t.Fatalf("locating by the link's hash answered %d %q", status, code)
	}
	want := []discoveryproto.Path{{Kind: discoveryproto.PathKindWebRTC, Offer: discoveryproto.OfferPath(built.coreID)}}
	if located.CoreID != built.coreID || located.BootstrapToken == "" || len(located.Paths) != 1 ||
		located.Paths[0] != want[0] || located.ClientPrefix != "127.0.0.1/32" || len(located.ICEServers) == 0 {
		t.Errorf("located %+v; want the core, a bootstrap token, its WebRTC path, the client's /32 and the "+
			"ICE servers", located)
	}
	for _, hash := range []string{locateHash("a secret it never registered"), everyUseSecret} {
		if status, code := built.ask(t, discoveryproto.PathLocate, discoveryproto.LocateRequest{Hash: hash},
			&located); status != http.StatusNotFound || code != discoveryproto.RefusalNotFound {
			t.Errorf("locating by %q answered %d %q; want notFound", hash, status, code)
		}
	}
}

func TestLocate_ALinkOfOneUseLocatesOnceAndAnyLinkNoLongerOnceItEnds(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	var located discoveryproto.LocateResponse
	asked := discoveryproto.LocateRequest{Hash: locateHash(oneUseSecret)}
	if status, _ := built.ask(t, discoveryproto.PathLocate, asked, &located); status != http.StatusOK {
		t.Fatalf("the first use answered %d", status)
	}
	if status, code := built.ask(t, discoveryproto.PathLocate, asked, &located); status != http.StatusNotFound {
		t.Errorf("a second use of a one-use link answered %d %q; want notFound", status, code)
	}
	built.advance(time.Hour)
	every := discoveryproto.LocateRequest{Hash: locateHash(everyUseSecret)}
	if status, code := built.ask(t, discoveryproto.PathLocate, every, &located); status != http.StatusNotFound {
		t.Errorf("a link past its life answered %d %q; want notFound", status, code)
	}
}

// locateFrom locates by hash as a client at source does, returning the answer's status and body.
func (built clientStage) locateFrom(t *testing.T, source, hash string) (int, string) {
	t.Helper()
	var sent bytes.Buffer
	if err := json.NewEncoder(&sent).Encode(discoveryproto.LocateRequest{Hash: hash}); err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, discoveryproto.PathLocate, &sent)
	request.RemoteAddr = source
	request.Header.Set(discoveryproto.ProtocolHeader, discoveryproto.ProtocolVersion)
	recorder := httptest.NewRecorder()
	built.discovery.ClientHandler().ServeHTTP(recorder, request)
	return recorder.Code, recorder.Body.String()
}

// A locate by a hash no live link holds makes its address wait linkWait, every locate from it in that
// time answered the wrong hash's own notFound, a live link's too, whose use is not spent; another
// address, an IPv6 address's /64 apart, is not held (D778 §1, §2).
func TestLocate_AWrongHashMakesItsAddressWait(t *testing.T) {
	t.Parallel()
	for _, tried := range []struct{ source, sameNetwork, otherNetwork string }{
		{"[2001:db8:5:6::9]:41000", "[2001:db8:5:6::abcd]:41001", "[2001:db8:5:7::9]:41000"},
		{"198.51.100.7:41000", "198.51.100.7:41001", "198.51.100.8:41000"},
	} {
		t.Run(tried.source, func(t *testing.T) {
			t.Parallel()
			built := newClientStage(t)
			wrongStatus, wrongBody := built.locateFrom(t, tried.source, locateHash("a guess"))
			if wrongStatus != http.StatusNotFound {
				t.Fatalf("a wrong hash = %d; want 404", wrongStatus)
			}
			built.advance(linkWait - time.Millisecond)
			status, body := built.locateFrom(t, tried.sameNetwork, locateHash(oneUseSecret))
			if status != wrongStatus || body != wrongBody {
				t.Errorf("a live link's hash from the same network within the wait = %d %s; want the wrong "+
					"hash's own answer, %d %s", status, body, wrongStatus, wrongBody)
			}
			status, body = built.locateFrom(t, tried.otherNetwork, locateHash(everyUseSecret))
			if status != http.StatusOK {
				t.Errorf("a live link's hash from another network = %d %s; want it found", status, body)
			}
			built.advance(time.Millisecond)
			if status, body = built.locateFrom(t, tried.source, locateHash(oneUseSecret)); status != http.StatusOK {
				t.Errorf("a one-use link's hash once the wait is over = %d %s; want it found, its use unspent "+
					"by the locate the wait refused", status, body)
			}
		})
	}
}

// The waits remember at most linkWaitsMost addresses, forgetting those whose wait ended, and an
// address with no room waits too, so a flood of addresses fills no table and gets no answer.
func TestLinkWaits_HoldAtMostTheirBoundAndForgetEndedWaits(t *testing.T) {
	t.Parallel()
	waits := newLinkWaits()
	now := time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)
	for index := range linkWaitsMost {
		waits.fail(netip.AddrFrom4([4]byte{10, byte(index >> 16), byte(index >> 8), byte(index)}).String(), now)
	}
	if !waits.isWaiting("192.0.2.1", now) {
		t.Error("an address the full table has no room for does not wait; want it to")
	}
	waits.fail("192.0.2.1", now)
	if len(waits.until) != linkWaitsMost {
		t.Errorf("the waits hold %d addresses; want at most %d", len(waits.until), linkWaitsMost)
	}
	later := now.Add(linkWait)
	if waits.isWaiting("192.0.2.1", later) || len(waits.until) != 0 {
		t.Errorf("once every wait ended, a new address waits or %d are kept; want none", len(waits.until))
	}
}

func TestPaths_ALocatorOrALiveBootstrapTokenFindsTheCoreAndSaysHowItStands(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	var located discoveryproto.LocateResponse
	if status, _ := built.ask(t, discoveryproto.PathLocate,
		discoveryproto.LocateRequest{Hash: locateHash(everyUseSecret)}, &located); status != http.StatusOK {
		t.Fatal("locate failed")
	}
	var paths discoveryproto.PathsResponse
	for name, asked := range map[string]discoveryproto.PathsRequest{
		"the locator": {Locator: aLocator}, "the bootstrap token": {BootstrapToken: located.BootstrapToken},
	} {
		if status, code := built.ask(t, discoveryproto.PathPaths, asked, &paths); status != http.StatusOK ||
			paths.CoreID != built.coreID || paths.State != discoveryproto.CoreOffline {
			t.Errorf("paths by %s = %d %q %+v; want the core's, offline: it holds no signalling connection",
				name, status, code, paths)
		}
	}
	built.dial(t, built.token)
	built.logs.AwaitLine(t, "the core's signalling connected")
	if status, _ := built.ask(t, discoveryproto.PathPaths, discoveryproto.PathsRequest{Locator: aLocator},
		&paths); status != http.StatusOK || paths.State != discoveryproto.CoreOnline || paths.WentOfflineAtMs != 0 {
		t.Errorf("with its signalling connected the core is %q since %d; want online",
			paths.State, paths.WentOfflineAtMs)
	}
	built.advance(discoveryproto.BootstrapLasts)
	for name, asked := range map[string]discoveryproto.PathsRequest{
		"an ended bootstrap token":   {BootstrapToken: located.BootstrapToken},
		"a locator never registered": {Locator: "another"}, "nothing": {},
	} {
		if status, code := built.ask(t, discoveryproto.PathPaths, asked, &paths); status != http.StatusNotFound {
			t.Errorf("paths by %s answered %d %q; want notFound", name, status, code)
		}
	}
}

func TestLocate_ItsBootstrapTokenFindsTheCoreForTheSecondsItSaysAndNoLonger(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	var located discoveryproto.LocateResponse
	if status, _ := built.ask(t, discoveryproto.PathLocate,
		discoveryproto.LocateRequest{Hash: locateHash(everyUseSecret)}, &located); status != http.StatusOK {
		t.Fatal("locate failed")
	}
	livesAsLongAsSaid(t, built, located.BootstrapToken, located.BootstrapEndsInSeconds)
}

// livesAsLongAsSaid checks a bootstrap token against the seconds the answer that gave it said it has
// left: /paths by it says the same, and it still finds the core a moment before they are up and no
// longer a second after, so a page counting them from its asking never holds it live past the
// discovery's end, nor long before it (D806 §4).
func livesAsLongAsSaid(t *testing.T, built clientStage, token string, seconds int64) {
	t.Helper()
	if seconds <= 0 {
		t.Fatalf("the answer that gave the token says it has %d s left; want its life", seconds)
	}
	asked := discoveryproto.PathsRequest{BootstrapToken: token}
	var paths discoveryproto.PathsResponse
	if status, _ := built.ask(t, discoveryproto.PathPaths, asked, &paths); status != http.StatusOK ||
		paths.BootstrapEndsInSeconds != seconds {
		t.Errorf("paths by the token at once answered %d, %d s left; want %d s", status,
			paths.BootstrapEndsInSeconds, seconds)
	}
	built.advance(time.Duration(seconds)*time.Second - time.Nanosecond)
	if status, code := built.ask(t, discoveryproto.PathPaths, asked, &paths); status != http.StatusOK {
		t.Errorf("a moment before its %d s were up, paths by the token answered %d %q; want the core's",
			seconds, status, code)
	}
	built.advance(time.Second)
	if status, _ := built.ask(t, discoveryproto.PathPaths, asked, &paths); status != http.StatusNotFound {
		t.Errorf("a second after its %d s were up, paths by the token answered %d; want notFound", seconds, status)
	}
}

func TestPrefixOf_IsAnIPv6Addresses64AndAnIPv4Addresses32(t *testing.T) {
	t.Parallel()
	for remote, want := range map[string]string{
		"[2a0f:3000:1:2:3:4:5:6]:51234": "2a0f:3000:1:2::/64", "203.0.113.7:443": "203.0.113.7/32",
		"[::ffff:203.0.113.7]:443": "203.0.113.7/32", "not an address": "",
	} {
		if got := prefixOf(remote); got != want {
			t.Errorf("prefixOf(%q) = %q, want %q", remote, got, want)
		}
	}
}

// answerAll is a core holding the signalling connection, answering every offer with what it was
// passed: the offer and the hash it came under.
func answerAll(t *testing.T, built clientStage) {
	t.Helper()
	connection := built.dial(t, built.token)
	go func() {
		for {
			var offer discoveryproto.SignalMessage
			if wsjson.Read(t.Context(), connection, &offer) != nil {
				return
			}
			reply := discoveryproto.SignalMessage{
				Type: discoveryproto.SignalAnswer, OfferID: offer.OfferID,
				SDP: offer.SDP + " under " + offer.LocatorHash, Signature: []byte(offer.Proof),
				PublicKey: []byte("the core's key"), KeyProof: []byte("the link's proof of it"),
			}
			if offer.ClientNetwork != "" {
				reply.SDP += " from " + offer.ClientNetwork
			}
			if wsjson.Write(t.Context(), connection, reply) != nil {
				return
			}
		}
	}()
	built.logs.AwaitLine(t, "the core's signalling connected")
}

func TestOffers_ReachTheCoreWithTheHashTheDeviceFoundItByAndComeBackInOrder(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	answerAll(t, built)
	var answered discoveryproto.OfferResponse
	asked := discoveryproto.OfferRequest{
		PathsRequest: discoveryproto.PathsRequest{Locator: aLocator},
		Offers:       []discoveryproto.ClientOffer{{SDP: "first", Proof: "p1"}, {SDP: "second", Proof: "p2"}},
	}
	if status, code := built.ask(t, discoveryproto.OfferPath(built.coreID), asked, &answered); status != http.StatusOK {
		t.Fatalf("the offers answered %d %q", status, code)
	}
	hash := link.LocatorHash(aLocator)
	if len(answered.Answers) != 2 || answered.Answers[0].SDP != "first under "+hash ||
		answered.Answers[1].SDP != "second under "+hash || string(answered.Answers[1].Signature) != "p2" ||
		string(answered.Answers[0].PublicKey) != "the core's key" ||
		string(answered.Answers[0].KeyProof) != "the link's proof of it" {
		t.Errorf("the answers are %+v; want each offer's, in order, passed under the locator's hash with "+
			"its proof, and the core's key with the link's proof of it", answered.Answers)
	}
	var located discoveryproto.LocateResponse
	if status, _ := built.ask(t, discoveryproto.PathLocate,
		discoveryproto.LocateRequest{Hash: locateHash(everyUseSecret)}, &located); status != http.StatusOK {
		t.Fatal("locate failed")
	}
	asked.PathsRequest = discoveryproto.PathsRequest{BootstrapToken: located.BootstrapToken}
	asked.Offers = asked.Offers[:1]
	if status, _ := built.ask(t, discoveryproto.OfferPath(built.coreID), asked, &answered); status != http.StatusOK ||
		answered.Answers[0].SDP != "first under "+locateHash(everyUseSecret) {
		t.Errorf("an offer by a bootstrap token was answered %+v; want it passed under its link's hash",
			answered.Answers)
	}
}

// An offer reaches the core with the network it came from, its source's /64, when the source is a
// public IPv6 address, and with none over IPv4, a carrier's shared address saying nothing of a
// household (D356 §2).
func TestSignal_AnOfferCarriesItsSourcesIPv6NetworkAndNoIPv4(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	answerAll(t, built)
	asked := discoveryproto.OfferRequest{
		PathsRequest: discoveryproto.PathsRequest{Locator: aLocator},
		Offers:       []discoveryproto.ClientOffer{{SDP: "an offer", Proof: "p"}},
	}
	under := "an offer under " + link.LocatorHash(aLocator)
	for source, want := range map[string]string{
		"[2a0f:5000:1:2:aaaa:bbbb:cccc:dddd]:51234": under + " from 2a0f:5000:1:2::/64",
		"11.22.33.144:51234":                        under,
		"[fd77::5]:51234":                           under,
	} {
		var sent bytes.Buffer
		if err := json.NewEncoder(&sent).Encode(asked); err != nil {
			t.Fatal(err)
		}
		request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, discoveryproto.OfferPath(built.coreID),
			&sent)
		request.RemoteAddr = source
		request.Header.Set(discoveryproto.ProtocolHeader, discoveryproto.ProtocolVersion)
		recorder := httptest.NewRecorder()
		built.discovery.ClientHandler().ServeHTTP(recorder, request)
		var answered discoveryproto.OfferResponse
		if err := json.NewDecoder(recorder.Body).Decode(&answered); err != nil {
			t.Fatalf("an offer from %s answered %d: %v", source, recorder.Code, err)
		}
		if len(answered.Answers) != 1 || answered.Answers[0].SDP != want {
			t.Errorf("an offer from %s reached the core as %+v; want %q", source, answered.Answers, want)
		}
	}
}

func TestOffers_ARefusedRequestNeverReachesTheCore(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	answerAll(t, built)
	five := make([]discoveryproto.ClientOffer, discoveryproto.MaxOffersAtOnce+1)
	for name, tc := range map[string]struct {
		path   string
		asked  discoveryproto.OfferRequest
		status int
	}{
		"a locator never registered": {discoveryproto.OfferPath(built.coreID), discoveryproto.OfferRequest{
			PathsRequest: discoveryproto.PathsRequest{Locator: "another"}, Offers: five[:1],
		}, http.StatusNotFound},
		"another core's path": {discoveryproto.OfferPath("another-core"), discoveryproto.OfferRequest{
			PathsRequest: discoveryproto.PathsRequest{Locator: aLocator}, Offers: five[:1],
		}, http.StatusNotFound},
		"more offers than a client makes at once": {discoveryproto.OfferPath(built.coreID), discoveryproto.OfferRequest{
			PathsRequest: discoveryproto.PathsRequest{Locator: aLocator}, Offers: five,
		}, http.StatusBadRequest},
	} {
		var answered discoveryproto.OfferResponse
		if status, _ := built.ask(t, tc.path, tc.asked, &answered); status != tc.status {
			t.Errorf("%s answered %d; want %d", name, status, tc.status)
		}
	}
}

func TestOpenOffers_AHashHoldsAtMostEightOpenAtOnce(t *testing.T) {
	t.Parallel()
	built := newStage(t)
	for range 2 {
		if !built.discovery.openOffers("a-hash", 4) {
			t.Fatal("eight offers open for one hash were refused")
		}
	}
	if built.discovery.openOffers("a-hash", 1) {
		t.Error("a ninth open offer for one hash was let through")
	}
	if !built.discovery.openOffers("another-hash", 1) {
		t.Error("another hash's offer was refused for the first hash's")
	}
	built.discovery.closeOffers("a-hash", 4)
	if !built.discovery.openOffers("a-hash", 1) {
		t.Error("once four closed, an offer for the hash was still refused")
	}
}

func TestDeadEnd_IsCountedForTheCoresWeekAndToldInTheHeartbeatsAnswer(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	var nothing struct{}
	byLocator := func(locator string) discoveryproto.DeadEndRequest {
		return discoveryproto.DeadEndRequest{PathsRequest: discoveryproto.PathsRequest{Locator: locator}}
	}
	for range 2 {
		if status, code := built.ask(t, discoveryproto.PathDeadEnd, byLocator(aLocator),
			&nothing); status != http.StatusNoContent {
			t.Fatalf("a dead end answered %d %q", status, code)
		}
	}
	if status, _ := built.ask(t, discoveryproto.PathDeadEnd, byLocator("another"),
		&nothing); status != http.StatusNotFound {
		t.Errorf("a dead end by a locator never registered answered %d; want notFound, uncounted", status)
	}
	heartbeat := func() int {
		t.Helper()
		var answered discoveryproto.AddressesResponse
		token := built.session(t, built.signer, built.coreID) // a week on, the first has ended
		if status := built.call(t, http.MethodPut, discoveryproto.PathAddresses, token,
			discoveryproto.AddressesRequest{}, &answered); status != http.StatusOK {
			t.Fatalf("the heartbeat answered %d", status)
		}
		return answered.DeadEndsLastWeek
	}
	if count := heartbeat(); count != 2 {
		t.Errorf("the heartbeat's answer counts %d dead ends; want 2", count)
	}
	built.advance(deadEndWindow)
	if count := heartbeat(); count != 0 {
		t.Errorf("a week on, the heartbeat's answer counts %d dead ends; want none", count)
	}
}

// A dead end's report carries why, as the page judged it, which the core's log shows with the family
// it came over and never the address; words a page never sends are logged as "other"; and a page's
// body from before D398, the locator alone, is still counted (D398 §2).
func TestDeadEnd_LogsWhyAsThePageJudgedItAndCountsAnOldBody(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	var nothing struct{}
	why := discoveryproto.DeadEndRequest{
		PathsRequest: discoveryproto.PathsRequest{Locator: aLocator},
		IPv6:         discoveryproto.HasIPv6No, Cause: discoveryproto.DeadEndCauseNoIPv6,
		Tried: []discoveryproto.DeadEndTry{
			{Kind: discoveryproto.PathKindIPv6, Ending: "unreachable"},
			{Kind: discoveryproto.PathKindWebRTC, Ending: "failed"},
			{Kind: "a stranger's\nwords", Ending: "failed"},
		},
	}
	if status, code := built.ask(t, discoveryproto.PathDeadEnd, why, &nothing); status != http.StatusNoContent {
		t.Fatalf("a dead end with its reason answered %d %q", status, code)
	}
	line := built.logs.AwaitLine(t, "a client found no way to the core")
	for _, want := range []string{
		"ipv6=no", "cause=noIpv6", `tried="ipv6:unreachable webrtc:failed other:failed"`,
		"seenOver=ipv4",
	} {
		if !strings.Contains(line, want) {
			t.Errorf("the dead end's log line %q lacks %q", line, want)
		}
	}
	if strings.Contains(line, "127.0.0.1") || strings.Contains(line, "stranger") {
		t.Errorf("the dead end's log line %q names the client's address or its own words", line)
	}
	old := map[string]string{"locator": aLocator}
	if status, code := built.ask(t, discoveryproto.PathDeadEnd, old, &nothing); status != http.StatusNoContent {
		t.Errorf("a dead end's body from before D398 answered %d %q; want counted, 204", status, code)
	}
	if count := built.discovery.deadEndsLastWeek(); count != 2 {
		t.Errorf("%d dead ends counted; want both, the old body's too", count)
	}
}

// A page whose WebRTC connection's ICE got through and whose secure connection never completed says
// so as its cause, which the core's log shows as it came, not as another reason (the owner's Firefox
// 158, 2026-11-07).
func TestDeadEnd_LogsASecureConnectionThatNeverCompletedAsItsCause(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	var nothing struct{}
	why := discoveryproto.DeadEndRequest{
		PathsRequest: discoveryproto.PathsRequest{Locator: aLocator},
		IPv6:         discoveryproto.HasIPv6Yes, Cause: discoveryproto.DeadEndCauseSecureUnfinished,
		Tried: []discoveryproto.DeadEndTry{{Kind: discoveryproto.PathKindWebRTC, Ending: "failed"}},
	}
	if status, code := built.ask(t, discoveryproto.PathDeadEnd, why, &nothing); status != http.StatusNoContent {
		t.Fatalf("a dead end with its reason answered %d %q", status, code)
	}
	line := built.logs.AwaitLine(t, "a client found no way to the core")
	if !strings.Contains(line, "cause=secureUnfinished") {
		t.Errorf("the dead end's log line %q lacks cause=secureUnfinished", line)
	}
}

// An owner's own discovery refuses no client version: its floor, read with GET, names none (D308 §6).
func TestClientFloor_AnOwnersDiscoveryRefusesNoVersion(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet,
		built.client.URL+discoveryproto.PathClientFloor, http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set(discoveryproto.ProtocolHeader, discoveryproto.ProtocolVersion)
	response, err := built.client.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }() //nolint:errcheck // read in full below
	var floor discoveryproto.ClientFloorResponse
	if err = json.NewDecoder(response.Body).Decode(&floor); err != nil || response.StatusCode != http.StatusOK ||
		floor.RefusedVersions == nil || len(floor.RefusedVersions) != 0 {
		t.Errorf("the floor answered %d %+v (%v); want 200 and no version refused", response.StatusCode, floor, err)
	}
}
