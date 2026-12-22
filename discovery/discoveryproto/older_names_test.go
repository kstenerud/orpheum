// SPDX-License-Identifier: AGPL-3.0-or-later

package discoveryproto_test

import (
	"encoding/json"
	"reflect"
	"testing"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// paths is a found core's paths with a time it went offline, the body three answers carry.
var paths = discoveryproto.PathsResponse{
	CoreID: "c", APIMajor: 1, State: discoveryproto.CoreState("offline"), WentOfflineAtMs: 5, ClientPrefix: "p",
}

const (
	pathsNewer = `"coreId":"c","apiMajor":1,"state":"offline","wentOfflineAtMs":5,"clientPrefix":"p",` +
		`"paths":null,"iceServers":null`
	pathsOlder = `"coreId":"c","apiMajor":1,"state":"offline","clientPrefix":"p",` +
		`"paths":null,"iceServers":null,"offlineSince":5`
)

// Each body D786 renamed a key of is written under the new key and the older one, the same value
// under each, and an older writer's body, the older key alone, reads as the same value as a newer
// writer's, the new key alone, so that a peer of either release reads it (D786 §3).
func TestOlderNames_EachRenamedKeyIsSentUnderBothNamesAndReadUnderEither(t *testing.T) {
	t.Parallel()
	for _, each := range []struct {
		value                any
		sent, older, written string
	}{
		{
			discoveryproto.EnrolResponse{CoreID: "c", ClaimCode: "k", ClaimExpiresAtMs: 5},
			`{"coreId":"c","claimCode":"k","claimExpiresAtMs":5,"claimExpiresAt":5}`,
			`{"coreId":"c","claimCode":"k","claimExpiresAt":5}`,
			`{"coreId":"c","claimCode":"k","claimExpiresAtMs":5}`,
		},
		{
			discoveryproto.LinkTokenResponse{Token: "t", ExpiresAtMs: 5, LinkURL: "u"},
			`{"token":"t","expiresAtMs":5,"linkUrl":"u","expiresAt":5}`,
			`{"token":"t","expiresAt":5,"linkUrl":"u"}`,
			`{"token":"t","expiresAtMs":5,"linkUrl":"u"}`,
		},
		{
			discoveryproto.StatusResponse{State: discoveryproto.State("removed"), ClaimExpiresAtMs: 5, RemovedAtMs: 6},
			`{"state":"removed","claimExpiresAtMs":5,"removedAtMs":6,"claimExpiresAt":5,"removedAt":6}`,
			`{"state":"removed","claimExpiresAt":5,"removedAt":6}`,
			`{"state":"removed","claimExpiresAtMs":5,"removedAtMs":6}`,
		},
		{
			discoveryproto.ICEServer{URLs: []string{"turn:a"}, AnnouncedAtMs: 5},
			`{"urls":["turn:a"],"announcedAtMs":5,"announcedAt":5}`,
			`{"urls":["turn:a"],"announcedAt":5}`,
			`{"urls":["turn:a"],"announcedAtMs":5}`,
		},
		{
			discoveryproto.RelayFailure{Name: "r", FailedAtMs: 5},
			`{"name":"r","failedAtMs":5,"failedAt":5}`,
			`{"name":"r","failedAt":5}`,
			`{"name":"r","failedAtMs":5}`,
		},
		{
			discoveryproto.AddressesRequest{
				OrpheumVersion: "v", APIMajor: 1, TURNServers: []discoveryproto.ICEServer{{URLs: []string{"turn:a"}}},
			},
			`{"orpheumVersion":"v","apiMajor":1,"candidates":null,"turnServers":[{"urls":["turn:a"]}],` +
				`"turn":[{"urls":["turn:a"]}]}`,
			`{"orpheumVersion":"v","apiMajor":1,"candidates":null,"turn":[{"urls":["turn:a"]}]}`,
			`{"orpheumVersion":"v","apiMajor":1,"candidates":null,"turnServers":[{"urls":["turn:a"]}]}`,
		},
		{
			discoveryproto.SignalMessage{Type: "refused", OfferID: "o", RealmTag: "g", RefusedAtMs: 5},
			`{"type":"refused","offerId":"o","realmTag":"g","refusedAtMs":5,"tag":"g","at":5}`,
			`{"type":"refused","offerId":"o","tag":"g","at":5}`,
			`{"type":"refused","offerId":"o","realmTag":"g","refusedAtMs":5}`,
		},
		{
			discoveryproto.LocateHash{Hash: "h", ExpiresInSeconds: 60, UsesAllowed: 2},
			`{"hash":"h","expiresInSeconds":60,"usesAllowed":2,"uses":2}`,
			`{"hash":"h","expiresInSeconds":60,"uses":2}`,
			`{"hash":"h","expiresInSeconds":60,"usesAllowed":2}`,
		},
		{
			discoveryproto.DeadEndTry{Kind: discoveryproto.PathKindIPv6, Ending: "unreachable"},
			`{"kind":"ipv6","ending":"unreachable","ended":"unreachable"}`,
			`{"kind":"ipv6","ended":"unreachable"}`,
			`{"kind":"ipv6","ending":"unreachable"}`,
		},
		{paths, `{` + pathsNewer + `,"offlineSince":5}`, `{` + pathsOlder + `}`, `{` + pathsNewer + `}`},
		{
			discoveryproto.LocateResponse{PathsResponse: paths, BootstrapToken: "b"},
			`{` + pathsNewer + `,"offlineSince":5,"bootstrapToken":"b"}`,
			`{` + pathsOlder + `,"bootstrapToken":"b"}`,
			`{` + pathsNewer + `,"bootstrapToken":"b"}`,
		},
		{
			discoveryproto.ClientRealmResponse{
				LocateResponse: discoveryproto.LocateResponse{PathsResponse: paths, BootstrapToken: "b"},
				PublicKey:      []byte{1}, RealmTag: "g", ClaimedAtMs: 7,
			},
			`{` + pathsNewer + `,"offlineSince":5,"bootstrapToken":"b","publicKey":"AQ==","realmTag":"g",` +
				`"claimedAtMs":7,"tag":"g","claimedAt":7}`,
			`{` + pathsOlder + `,"bootstrapToken":"b","publicKey":"AQ==","tag":"g","claimedAt":7}`,
			`{` + pathsNewer + `,"bootstrapToken":"b","publicKey":"AQ==","realmTag":"g","claimedAtMs":7}`,
		},
	} {
		sent, err := json.Marshal(each.value)
		if err != nil {
			t.Fatalf("%T: %v", each.value, err)
		}
		if string(sent) != each.sent {
			t.Errorf("%T is sent as %s; want %s", each.value, sent, each.sent)
		}
		for _, body := range []string{each.sent, each.older, each.written} {
			read := reflect.New(reflect.TypeOf(each.value))
			if err := strictjson.Unmarshal([]byte(body), read.Interface()); err != nil {
				t.Errorf("%T from %s: %v", each.value, body, err)
				continue
			}
			if got := read.Elem().Interface(); !reflect.DeepEqual(got, each.value) {
				t.Errorf("%T from %s reads as %+v; want %+v", each.value, body, got, each.value)
			}
		}
	}
}
