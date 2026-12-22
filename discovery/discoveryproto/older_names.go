// SPDX-License-Identifier: AGPL-3.0-or-later

package discoveryproto

import (
	"encoding/json"
	"fmt"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// The protocol's keys D786 renamed travel under both names for one release: each body below is
// written with its new key and its older one, the same value under each, and read from either, the
// new first (D786 §3). A reader before D786 reads the older key and passes over the new, as the
// strict decoder passes over any key it does not know (D456 §6). Each body's Go type holds the new
// field alone; its wire type, here, adds the older key, whose field says `Older name:` until the
// older names go, after one release, in a change of their own (D786 §5).
//
// A wire type embeds a copy of the body's type without its methods (enrolResponseFields for
// EnrolResponse), so writing it does not call the body's own MarshalJSON again. PathsResponse is
// embedded in LocateResponse, and that in ClientRealmResponse, so each of those writes and reads
// itself too: a body embedding another would otherwise take the embedded one's methods and lose
// its own fields.

// sentOmitted is a value written under its older name too, where the older key was omitted when
// empty: nothing for the zero value. Where the older key was always written, new(value) is.
func sentOmitted[T comparable](value T) *T {
	var zero T
	if value == zero {
		return nil
	}
	return &value
}

// readWire decodes data into wire strictly, saying which body it is when it cannot.
func readWire(data []byte, wire any, body string) error {
	if err := strictjson.Unmarshal(data, wire); err != nil {
		return fmt.Errorf("read %s: %w", body, err)
	}
	return nil
}

type enrolResponseFields EnrolResponse

type enrolResponseWire struct {
	enrolResponseFields
	// Older name: claimExpiresAtMs, sent and read for one release (D786 §3, §5).
	ClaimExpiresAt *int64 `json:"claimExpiresAt"`
}

// MarshalJSON writes the enrolment's answer under its new names and its older ones (D786 §3).
func (response EnrolResponse) MarshalJSON() ([]byte, error) {
	return json.Marshal(enrolResponseWire{
		enrolResponseFields(response), new(response.ClaimExpiresAtMs),
	})
}

// UnmarshalJSON reads the enrolment's answer under its new names, else its older ones (D786 §3).
func (response *EnrolResponse) UnmarshalJSON(data []byte) error {
	var wire enrolResponseWire
	if err := readWire(data, &wire, "an enrolment's answer"); err != nil {
		return err
	}
	*response = EnrolResponse(wire.enrolResponseFields)
	response.ClaimExpiresAtMs = strictjson.WrittenOrOlder(response.ClaimExpiresAtMs, wire.ClaimExpiresAt)
	return nil
}

type linkTokenResponseFields LinkTokenResponse

type linkTokenResponseWire struct {
	linkTokenResponseFields
	// Older name: expiresAtMs, sent and read for one release (D786 §3, §5).
	ExpiresAt *int64 `json:"expiresAt"`
}

// MarshalJSON writes the link token under its new names and its older ones (D786 §3).
func (response LinkTokenResponse) MarshalJSON() ([]byte, error) {
	return json.Marshal(linkTokenResponseWire{linkTokenResponseFields(response), new(response.ExpiresAtMs)})
}

// UnmarshalJSON reads the link token under its new names, else its older ones (D786 §3).
func (response *LinkTokenResponse) UnmarshalJSON(data []byte) error {
	var wire linkTokenResponseWire
	if err := readWire(data, &wire, "a link token"); err != nil {
		return err
	}
	*response = LinkTokenResponse(wire.linkTokenResponseFields)
	response.ExpiresAtMs = strictjson.WrittenOrOlder(response.ExpiresAtMs, wire.ExpiresAt)
	return nil
}

type statusResponseFields StatusResponse

type statusResponseWire struct {
	statusResponseFields
	// Older name: claimExpiresAtMs, sent and read for one release (D786 §3, §5).
	ClaimExpiresAt *int64 `json:"claimExpiresAt,omitempty"`
	// Older name: removedAtMs, sent and read for one release (D786 §3, §5).
	RemovedAt *int64 `json:"removedAt,omitempty"`
}

// MarshalJSON writes the core's status under its new names and its older ones (D786 §3).
func (response StatusResponse) MarshalJSON() ([]byte, error) {
	return json.Marshal(statusResponseWire{
		statusResponseFields(response), sentOmitted(response.ClaimExpiresAtMs), sentOmitted(response.RemovedAtMs),
	})
}

// UnmarshalJSON reads the core's status under its new names, else its older ones (D786 §3).
func (response *StatusResponse) UnmarshalJSON(data []byte) error {
	var wire statusResponseWire
	if err := readWire(data, &wire, "a core's status"); err != nil {
		return err
	}
	*response = StatusResponse(wire.statusResponseFields)
	response.ClaimExpiresAtMs = strictjson.WrittenOrOlder(response.ClaimExpiresAtMs, wire.ClaimExpiresAt)
	response.RemovedAtMs = strictjson.WrittenOrOlder(response.RemovedAtMs, wire.RemovedAt)
	return nil
}

type iceServerFields ICEServer

type iceServerWire struct {
	iceServerFields
	// Older name: announcedAtMs, sent and read for one release (D786 §3, §5).
	AnnouncedAt *int64 `json:"announcedAt,omitempty"`
}

// MarshalJSON writes the TURN server under its new names and its older ones (D786 §3).
func (server ICEServer) MarshalJSON() ([]byte, error) {
	return json.Marshal(iceServerWire{iceServerFields(server), sentOmitted(server.AnnouncedAtMs)})
}

// UnmarshalJSON reads the TURN server under its new names, else its older ones (D786 §3).
func (server *ICEServer) UnmarshalJSON(data []byte) error {
	var wire iceServerWire
	if err := readWire(data, &wire, "a TURN server"); err != nil {
		return err
	}
	*server = ICEServer(wire.iceServerFields)
	server.AnnouncedAtMs = strictjson.WrittenOrOlder(server.AnnouncedAtMs, wire.AnnouncedAt)
	return nil
}

type relayFailureFields RelayFailure

type relayFailureWire struct {
	relayFailureFields
	// Older name: failedAtMs, sent and read for one release (D786 §3, §5).
	FailedAt *int64 `json:"failedAt"`
}

// MarshalJSON writes the relay's failure under its new names and its older ones (D786 §3).
func (failure RelayFailure) MarshalJSON() ([]byte, error) {
	return json.Marshal(relayFailureWire{relayFailureFields(failure), new(failure.FailedAtMs)})
}

// UnmarshalJSON reads the relay's failure under its new names, else its older ones (D786 §3).
func (failure *RelayFailure) UnmarshalJSON(data []byte) error {
	var wire relayFailureWire
	if err := readWire(data, &wire, "a relay's failure"); err != nil {
		return err
	}
	*failure = RelayFailure(wire.relayFailureFields)
	failure.FailedAtMs = strictjson.WrittenOrOlder(failure.FailedAtMs, wire.FailedAt)
	return nil
}

type addressesRequestFields AddressesRequest

type addressesRequestWire struct {
	addressesRequestFields
	// Older name: turnServers, sent and read for one release (D786 §3, §5).
	TURN *[]ICEServer `json:"turn,omitempty"`
}

// MarshalJSON writes the heartbeat under its new names and its older ones (D786 §3).
func (request AddressesRequest) MarshalJSON() ([]byte, error) {
	var turn *[]ICEServer
	if len(request.TURNServers) > 0 {
		turn = new(request.TURNServers)
	}
	return json.Marshal(addressesRequestWire{addressesRequestFields(request), turn})
}

// UnmarshalJSON reads the heartbeat under its new names, else its older ones (D786 §3).
func (request *AddressesRequest) UnmarshalJSON(data []byte) error {
	var wire addressesRequestWire
	if err := readWire(data, &wire, "a heartbeat"); err != nil {
		return err
	}
	*request = AddressesRequest(wire.addressesRequestFields)
	request.TURNServers = strictjson.WrittenOrOlder(request.TURNServers, wire.TURN)
	return nil
}

type signalMessageFields SignalMessage

type signalMessageWire struct {
	signalMessageFields
	// Older name: realmTag, sent and read for one release (D786 §3, §5).
	Tag *string `json:"tag,omitempty"`
	// Older name: refusedAtMs, sent and read for one release (D786 §3, §5).
	At *int64 `json:"at,omitempty"`
}

// MarshalJSON writes the signal under its new names and its older ones (D786 §3).
func (message SignalMessage) MarshalJSON() ([]byte, error) {
	return json.Marshal(signalMessageWire{
		signalMessageFields(message), sentOmitted(message.RealmTag), sentOmitted(message.RefusedAtMs),
	})
}

// UnmarshalJSON reads the signal under its new names, else its older ones (D786 §3).
func (message *SignalMessage) UnmarshalJSON(data []byte) error {
	var wire signalMessageWire
	if err := readWire(data, &wire, "a signal"); err != nil {
		return err
	}
	*message = SignalMessage(wire.signalMessageFields)
	message.RealmTag = strictjson.WrittenOrOlder(message.RealmTag, wire.Tag)
	message.RefusedAtMs = strictjson.WrittenOrOlder(message.RefusedAtMs, wire.At)
	return nil
}

type locateHashFields LocateHash

type locateHashWire struct {
	locateHashFields
	// Older name: usesAllowed, sent and read for one release (D786 §3, §5).
	Uses *int `json:"uses,omitempty"`
}

// MarshalJSON writes the link's hash under its new names and its older ones (D786 §3).
func (hash LocateHash) MarshalJSON() ([]byte, error) {
	return json.Marshal(locateHashWire{locateHashFields(hash), sentOmitted(hash.UsesAllowed)})
}

// UnmarshalJSON reads the link's hash under its new names, else its older ones (D786 §3).
func (hash *LocateHash) UnmarshalJSON(data []byte) error {
	var wire locateHashWire
	if err := readWire(data, &wire, "a link's hash"); err != nil {
		return err
	}
	*hash = LocateHash(wire.locateHashFields)
	hash.UsesAllowed = strictjson.WrittenOrOlder(hash.UsesAllowed, wire.Uses)
	return nil
}

type deadEndTryFields DeadEndTry

type deadEndTryWire struct {
	deadEndTryFields
	// Older name: ending, sent and read for one release (D786 §3, §5).
	Ended *string `json:"ended"`
}

// MarshalJSON writes the try under its new names and its older ones (D786 §3).
func (try DeadEndTry) MarshalJSON() ([]byte, error) {
	return json.Marshal(deadEndTryWire{deadEndTryFields(try), new(try.Ending)})
}

// UnmarshalJSON reads the try under its new names, else its older ones (D786 §3).
func (try *DeadEndTry) UnmarshalJSON(data []byte) error {
	var wire deadEndTryWire
	if err := readWire(data, &wire, "a dead end's try"); err != nil {
		return err
	}
	*try = DeadEndTry(wire.deadEndTryFields)
	try.Ending = strictjson.WrittenOrOlder(try.Ending, wire.Ended)
	return nil
}

type pathsResponseFields PathsResponse

type pathsResponseWire struct {
	pathsResponseFields
	// Older name: wentOfflineAtMs, sent and read for one release (D786 §3, §5).
	OfflineSince *int64 `json:"offlineSince,omitempty"`
}

func pathsResponseWireOf(response PathsResponse) pathsResponseWire {
	return pathsResponseWire{pathsResponseFields(response), sentOmitted(response.WentOfflineAtMs)}
}

func (wire pathsResponseWire) response() PathsResponse {
	response := PathsResponse(wire.pathsResponseFields)
	response.WentOfflineAtMs = strictjson.WrittenOrOlder(response.WentOfflineAtMs, wire.OfflineSince)
	return response
}

// MarshalJSON writes the paths under their new names and their older ones (D786 §3).
func (response PathsResponse) MarshalJSON() ([]byte, error) {
	return json.Marshal(pathsResponseWireOf(response))
}

// UnmarshalJSON reads the paths under their new names, else their older ones (D786 §3).
func (response *PathsResponse) UnmarshalJSON(data []byte) error {
	var wire pathsResponseWire
	if err := readWire(data, &wire, "the paths to a core"); err != nil {
		return err
	}
	*response = wire.response()
	return nil
}

// locateResponseWire is LocateResponse's fields, its PathsResponse's as pathsResponseWire writes them.
type locateResponseWire struct {
	pathsResponseWire
	BootstrapToken string `json:"bootstrapToken"`
}

func locateResponseWireOf(response LocateResponse) locateResponseWire {
	return locateResponseWire{pathsResponseWireOf(response.PathsResponse), response.BootstrapToken}
}

func (wire locateResponseWire) response() LocateResponse {
	return LocateResponse{PathsResponse: wire.pathsResponseWire.response(), BootstrapToken: wire.BootstrapToken}
}

// MarshalJSON writes the found core under its new names and its older ones (D786 §3).
func (response LocateResponse) MarshalJSON() ([]byte, error) {
	return json.Marshal(locateResponseWireOf(response))
}

// UnmarshalJSON reads the found core under its new names, else its older ones (D786 §3).
func (response *LocateResponse) UnmarshalJSON(data []byte) error {
	var wire locateResponseWire
	if err := readWire(data, &wire, "a found core"); err != nil {
		return err
	}
	*response = wire.response()
	return nil
}

// clientRealmResponseWire is ClientRealmResponse's fields, its LocateResponse's as
// locateResponseWire writes them, and its older names.
type clientRealmResponseWire struct {
	locateResponseWire
	PublicKey   []byte `json:"publicKey"`
	RealmTag    string `json:"realmTag"`
	ClaimedAtMs int64  `json:"claimedAtMs,omitempty"`
	// Older name: realmTag, sent and read for one release (D786 §3, §5).
	Tag *string `json:"tag"`
	// Older name: claimedAtMs, sent and read for one release (D786 §3, §5).
	ClaimedAt *int64 `json:"claimedAt,omitempty"`
}

// MarshalJSON writes the realm sign-in's answer under its new names and its older ones (D786 §3).
func (response ClientRealmResponse) MarshalJSON() ([]byte, error) {
	return json.Marshal(clientRealmResponseWire{
		locateResponseWire: locateResponseWireOf(response.LocateResponse),
		PublicKey:          response.PublicKey,
		RealmTag:           response.RealmTag,
		ClaimedAtMs:        response.ClaimedAtMs,
		Tag:                new(response.RealmTag),
		ClaimedAt:          sentOmitted(response.ClaimedAtMs),
	})
}

// UnmarshalJSON reads the realm sign-in's answer under its new names, else its older ones (D786 §3).
func (response *ClientRealmResponse) UnmarshalJSON(data []byte) error {
	var wire clientRealmResponseWire
	if err := readWire(data, &wire, "a realm sign-in's answer"); err != nil {
		return err
	}
	*response = ClientRealmResponse{
		LocateResponse: wire.response(),
		PublicKey:      wire.PublicKey,
		RealmTag:       strictjson.WrittenOrOlder(wire.RealmTag, wire.Tag),
		ClaimedAtMs:    strictjson.WrittenOrOlder(wire.ClaimedAtMs, wire.ClaimedAt),
	}
	return nil
}
