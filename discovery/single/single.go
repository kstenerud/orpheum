// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/discovery/safe32code"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// eventKey is the log's key for a line's event: the module's slogx.EventKey, which this public
// package cannot import.
const eventKey = "logEvent"

// The lifetimes of what it issues: a nonce, a session's token, a claim code (the spec's §3.2, §3.3).
const (
	nonceLasts   = 5 * time.Minute
	sessionLasts = time.Hour
	claimLasts   = 30 * time.Minute
)

// secretBytes is the random bytes behind a nonce, a session's token and a core's id.
const secretBytes = 24

// coreIDChars is a core's id's length, in safe32 without dashes: a label in the core's names, of
// 130 bits, too many to guess (the protocol's §2.7; the security audit's A3).
const coreIDChars = 26

// servedMajors are the majors of the core's protocol the discovery answers, any minor of each (the
// protocol's §5): what its handler serves, and what it names when asked "are we compatible?" (D586
// §6).
func servedMajors() []int {
	return []int{discoveryproto.ProtocolMajor}
}

// bodyMost is the largest request body it reads: a heartbeat's candidates are a few kilobytes.
const bodyMost = 64 << 10

// Errors Claim returns.
var (
	ErrNoCore       = errors.New("no core has enrolled with this discovery")
	ErrNotPending   = errors.New("the core is not waiting to be claimed")
	ErrWrongCode    = errors.New("that is not the core's claim code")
	ErrCodeExpired  = errors.New("the claim code has expired: the core's System page shows a new one")
	errAnotherCore  = errors.New("this discovery holds another core")
	errNoDNS        = errors.New("this discovery sets no DNS records: it was given no DNS provider")
	errNotCoresName = errors.New("not the core's name")
	errNotDigest    = errors.New("not a DNS-01 value: a SHA-256 digest in base64url, 43 characters")
	errNotClaimed   = errors.New("the core is not claimed yet: its owner claims it by the code its System page shows")
)

// TXTRecords sets and clears the TXT records of the core's certificate's DNS-01 challenge, in the
// owner's own DNS (the spec's §3.7).
type TXTRecords interface {
	SetTXT(ctx context.Context, name, value string) error
	ClearTXT(ctx context.Context, name string) error
}

// Parts is what a single-target discovery is made of.
type Parts struct {
	// Identity is the discovery's id, its root chain's genesis hash ("od1-…"), which the core's
	// signatures are bound to (the protocol's §2.1; X12; the root key audit's F14).
	Identity string
	// Published is the directory of signed files the operator publishes, as `discovery-sign` writes
	// it, which WellKnownHandler serves under /.well-known/: the address document, the root chain, and
	// the release record with the publisher's chain (the audit's §3.1). Empty serves none, and no core
	// enrols.
	Published string
	// Zone is the owner's zone: the core's names are under <coreId>.<Zone>.
	Zone  string
	Store Store
	// Now is the time; Random, where its nonces, tokens, ids and codes come from.
	Now    func() time.Time
	Random io.Reader
	// ICEServers are the STUN servers the core gathers its candidates through: the discovery's own.
	ICEServers []discoveryproto.ICEServer
	// TXT sets the certificate's records; nil refuses them.
	TXT    TXTRecords
	Logger *slog.Logger
	// Realm is what a person signs in to the core by at the client's page, beside their name and
	// password; empty, as an owner's own discovery has it, offers no realm sign-in at all (D297 §1).
	// A development or test discovery names one to test it.
	Realm string
	// Wait waits out a duration, or until ctx ends: how a realm sign-in that failed answers no sooner
	// than one that the core refused (D297 §2). Nil waits by a timer; a test passes its own.
	Wait func(ctx context.Context, wait time.Duration)
	// Release is the discovery's own release, a tag or "dev", which it names when asked "are we
	// compatible?" (D586 §6).
	Release string
	// HolderWindow is how long an installation other than the one that last held the core's realm
	// waits for it to come back (D437 §5); zero is HolderWindowDefault.
	HolderWindow time.Duration
	// RecentLog is the discovery's recent log, written as JSON to its claimed core's ask at
	// discoveryproto.PathRecentLog, for the core's problem report (proposals-2026-12-02 E3d). Nil
	// tells none: the ask is answered 404.
	RecentLog func() any
}

// Discovery is a single-target discovery: its record in its store, and in memory its nonces, its
// sessions and its core's signalling connection, which a restart forgets (the core opens a new
// session on its next call's refusal).
type Discovery struct {
	parts Parts
	mutex sync.Mutex
	// nonces are the nonces it issues for a core to sign, and spends once each (D343).
	nonces *proof.Nonces
	// tokens are the sessions, by their tokens; instance is the core's live instance, empty when no
	// session is open (D293 §1).
	tokens   map[string]session
	instance string
	signal   *Signal
	// pingWait is how long a live instance has to answer: instancePingWait, shorter in the tests.
	pingWait time.Duration
	// started is when the discovery started, holderAdmitted when it last admitted an instance, and
	// holderWindow how long another installation waits for the last holder (D437 §5): the last
	// holder's absence is counted from the latest of these and its connection's closing, never from
	// before the start, so after a restart of the discovery the last holder still gets its chance.
	started        time.Time
	holderAdmitted time.Time
	holderWindow   time.Duration
	// locateHashes are the core's links a client may locate it by, each with when it ends and how
	// many uses it has left, and locators its devices' locators' hashes: the full sets the core last
	// sent, which a restart forgets and the core sends again with its next session (the protocol's
	// §3.1). bootstraps are the bootstrap tokens /locate issued.
	locateHashes map[string]locatable
	locators     map[string]bool
	bootstraps   map[string]bootstrap
	// openByHash is how many offers each hash has waiting on the core.
	openByHash map[string]int
	// deadEnds are when clients reported finding no path, the last week's.
	deadEnds []time.Time
	// linkWaits are the addresses a hash no live link holds makes wait (D778 §1); it guards itself.
	linkWaits *linkWaits
}

// New returns a discovery over parts, with a key for its nonces from parts.Random.
func New(parts Parts) (*Discovery, error) {
	if parts.Logger == nil {
		parts.Logger = slog.New(slog.DiscardHandler)
	}
	if parts.HolderWindow == 0 {
		parts.HolderWindow = HolderWindowDefault
	}
	nonces, err := proof.NewNonces(parts.Random)
	if err != nil {
		return nil, err
	}
	return &Discovery{
		parts: parts, nonces: nonces, tokens: map[string]session{},
		signal: NewSignal(parts.Logger, parts.Now), pingWait: instancePingWait,
		started: parts.Now(), holderWindow: parts.HolderWindow,
		locateHashes: map[string]locatable{}, locators: map[string]bool{}, bootstraps: map[string]bootstrap{},
		openByHash: map[string]int{}, linkWaits: newLinkWaits(),
	}, nil
}

// Handler answers the core's calls, at paths relative to the discovery's base URL.
func (discovery *Discovery) Handler() http.Handler {
	return http.HandlerFunc(discovery.serve)
}

func (discovery *Discovery) serve(writer http.ResponseWriter, request *http.Request) {
	// Every call says its version, the signalling connection's too; any minor of a served major is
	// answered (the protocol's §5).
	version := request.Header.Get(discoveryproto.ProtocolHeader)
	if !discoveryproto.Serves(servedMajors(), version) {
		refuse(writer, http.StatusBadRequest, discoveryproto.RefusalVersion, fmt.Sprintf(
			"%s %q: this discovery serves %d.x", discoveryproto.ProtocolHeader, version, discoveryproto.ProtocolMajor))
		return
	}
	if request.URL.Path == discoveryproto.PathSignal && request.Method == http.MethodGet {
		held, opened, isSignedIn := discovery.signedIn(writer, request)
		if !isSignedIn {
			return
		}
		if held.State != discoveryproto.StateClaimed {
			refuse(writer, http.StatusForbidden, discoveryproto.RefusalNotClaimed, errNotClaimed.Error())
			return
		}
		discovery.signal.Accept(writer, request, opened.instanceID)
		return
	}
	request.Body = http.MaxBytesReader(writer, request.Body, bodyMost)
	switch request.Method + " " + request.URL.Path {
	case http.MethodPost + " " + discoveryproto.PathChallenge:
		discovery.challenge(writer, request)
	case http.MethodPost + " " + discoveryproto.PathEnrol:
		discovery.enrol(writer, request)
	case http.MethodPost + " " + discoveryproto.PathSession:
		discovery.session(writer, request)
	default:
		held, _, isSignedIn := discovery.signedIn(writer, request)
		if !isSignedIn {
			return
		}
		discovery.serveSignedIn(writer, request, held)
	}
}

// serveSignedIn answers the calls a session's token is needed for. A pending core asks how it stands,
// may leave, and is claimed by its key; its addresses and its certificate's record wait until it is
// claimed, so a stranger holding a pending core's place publishes nothing and gets no certificate (the
// security audit's A3).
func (discovery *Discovery) serveSignedIn(writer http.ResponseWriter, request *http.Request, held Core) {
	call := request.Method + " " + request.URL.Path
	switch call {
	case http.MethodGet + " " + discoveryproto.PathStatus:
		discovery.status(writer, request)
		return
	case http.MethodDelete + " " + discoveryproto.PathCore:
		discovery.leave(writer, request)
		return
	case http.MethodPost + " " + discoveryproto.PathClaim:
		discovery.claimByKey(writer, request)
		return
	}
	if held.State != discoveryproto.StateClaimed {
		refuse(writer, http.StatusForbidden, discoveryproto.RefusalNotClaimed, errNotClaimed.Error())
		return
	}
	cleared, isClearing := strings.CutPrefix(request.URL.Path, discoveryproto.PathACMEChallenge+"/")
	switch {
	case call == http.MethodPut+" "+discoveryproto.PathAddresses:
		discovery.addresses(writer, request)
	case call == http.MethodPut+" "+discoveryproto.PathLocateHashes:
		discovery.keepLocateHashes(writer, request)
	case call == http.MethodPut+" "+discoveryproto.PathLocators:
		discovery.keepLocators(writer, request)
	case call == http.MethodPost+" "+discoveryproto.PathRekey:
		discovery.rekey(writer, request, held)
	case call == http.MethodPut+" "+discoveryproto.PathACMEAccount:
		// The owner's own DNS holds the zone's CAA; single writes none, so it takes the account and
		// keeps nothing of it.
		writer.WriteHeader(http.StatusNoContent)
	case call == http.MethodPut+" "+discoveryproto.PathACMEChallenge:
		var challenge discoveryproto.ACMEChallengeRequest
		if read(writer, request, &challenge) {
			discovery.acmeChallenge(writer, request, held, challenge)
		}
	case request.Method == http.MethodDelete && isClearing:
		discovery.acmeChallenge(writer, request, held, discoveryproto.ACMEChallengeRequest{Name: cleared})
	default:
		discovery.recentLog(writer, request, call)
	}
}

// recentLog answers the claimed core's call for its discovery's recent log; 404 to any other call,
// and from a discovery that tells none.
func (discovery *Discovery) recentLog(writer http.ResponseWriter, request *http.Request, call string) {
	if call != http.MethodGet+" "+discoveryproto.PathRecentLog || discovery.parts.RecentLog == nil {
		http.NotFound(writer, request)
		return
	}
	answer(writer, discovery.parts.RecentLog())
}

// challenge issues a nonce to sign, for enrolling or a session, keeping nothing.
func (discovery *Discovery) challenge(writer http.ResponseWriter, request *http.Request) {
	nonce, err := discovery.nonces.Issue(discovery.parts.Random, discovery.parts.Now().Add(nonceLasts))
	if err != nil {
		discovery.fail(writer, request, err)
		return
	}
	answer(writer, discoveryproto.ChallengeResponse{Nonce: nonce})
}

// isSigned is whether signature is publicKey's over a nonce this discovery issued, not expired and
// not yet spent, for purpose, bound to this discovery and core; one a valid signature used is spent,
// and kept until it expires.
func (discovery *Discovery) isSigned(publicKey proof.Key, purpose, core, nonce string, signature []byte) bool {
	return discovery.nonces.Spend(discovery.parts.Now(), proof.SignedNonce{
		PublicKey: publicKey, Purpose: purpose, Identity: discovery.parts.Identity, Core: core, Nonce: nonce,
		Signature: signature,
	})
}

// isEnrolSigned is whether enrolling is signed by its key over a nonce this discovery issued, naming
// the core by its key's label, as a core with no id yet is named (D617 §1); when not, it has refused
// it. A key of an algorithm this build does not know is refused by name, so the core's admin is told
// to update the discovery rather than that the core's signature is bad (D617 §3).
func (discovery *Discovery) isEnrolSigned(writer http.ResponseWriter, enrolling discoveryproto.EnrolRequest) bool {
	enrollingKey, err := proof.ParseKey(enrolling.PublicKey)
	if errors.Is(err, proof.ErrUnknownKeyAlgorithm) {
		http.Error(writer, err.Error(), http.StatusBadRequest)
		return false
	}
	if err != nil || !discovery.isSigned(enrollingKey, discoveryproto.PurposeEnrol, proof.KeyLabel(enrollingKey),
		enrolling.Nonce, enrolling.Signature) {
		http.Error(writer, "the signature is not over a nonce this discovery issued", http.StatusForbidden)
		return false
	}
	return true
}

// enrol takes the core whose key signed: a new one, the same one again, or a pending one whose code
// expired unclaimed. While its core is claimed, or pending with a live code, it refuses any other key:
// it holds one core, and a stranger cannot take a pending core's place (the security audit's A3).
// A core replaced takes every session and the signalling connection with it.
func (discovery *Discovery) enrol(writer http.ResponseWriter, request *http.Request) {
	var enrolling discoveryproto.EnrolRequest
	if !read(writer, request, &enrolling) {
		return
	}
	if !discovery.isEnrolSigned(writer, enrolling) {
		return
	}
	var enrolled Core
	isReplaced := false
	err := discovery.parts.Store.Update(func(record *Record) error {
		held := record.Core
		switch {
		case held != nil && string(held.PublicKey) == string(enrolling.PublicKey):
		case held != nil && (held.State != discoveryproto.StatePending ||
			discovery.parts.Now().Before(time.UnixMilli(held.ClaimExpiresAtMs))):
			return errAnotherCore
		default:
			isReplaced = held != nil
			id, idErr := discovery.coreID()
			if idErr != nil {
				return idErr
			}
			held = &Core{ID: id, PublicKey: enrolling.PublicKey, State: discoveryproto.StatePending}
		}
		if held.State == discoveryproto.StatePending {
			if codeErr := discovery.newClaimCode(held); codeErr != nil {
				return codeErr
			}
		}
		record.Core, enrolled = held, *held
		return nil
	})
	if errors.Is(err, errAnotherCore) {
		http.Error(writer, "this discovery holds another core: it holds one core only", http.StatusConflict)
		return
	}
	if err != nil {
		discovery.fail(writer, request, err)
		return
	}
	if isReplaced {
		discovery.forgetSessions("another core took the place of the one whose code expired")
	}
	discovery.parts.Logger.InfoContext(request.Context(), "discovery: a core enrolled", eventKey,
		"discoveryCoreEnrolled",
		"coreId", enrolled.ID, "state", enrolled.State)
	answer(writer, discoveryproto.EnrolResponse{
		CoreID: enrolled.ID, ClaimCode: enrolled.ClaimCode, ClaimExpiresAtMs: enrolled.ClaimExpiresAtMs,
	})
}

// status is where the core stands: pending with its claim code, a new one once the last expired, or
// claimed with its zone; and the STUN servers it gathers its candidates through.
func (discovery *Discovery) status(writer http.ResponseWriter, request *http.Request) {
	var held Core
	err := discovery.parts.Store.Update(func(record *Record) error {
		if record.Core == nil {
			return ErrNoCore
		}
		if record.Core.State == discoveryproto.StatePending &&
			!discovery.parts.Now().Before(time.UnixMilli(record.Core.ClaimExpiresAtMs)) {
			if codeErr := discovery.newClaimCode(record.Core); codeErr != nil {
				return codeErr
			}
		}
		held = *record.Core
		return nil
	})
	if errors.Is(err, ErrNoCore) {
		http.Error(writer, err.Error(), http.StatusNotFound)
		return
	}
	if err != nil {
		discovery.fail(writer, request, err)
		return
	}
	status := discoveryproto.StatusResponse{
		State: held.State, ICEServers: discovery.parts.ICEServers, IsHouseholdsOwnDiscovery: true,
	}
	if held.State == discoveryproto.StatePending {
		status.ClaimCode, status.ClaimExpiresAtMs = held.ClaimCode, held.ClaimExpiresAtMs
	} else {
		status.Zone, status.Realm = discovery.parts.Zone, proof.RealmName(discovery.parts.Realm)
	}
	answer(writer, status)
}

// keepLocateHashes keeps the core's links, the full set, in place of those it sent before.
func (discovery *Discovery) keepLocateHashes(writer http.ResponseWriter, request *http.Request) {
	var sent discoveryproto.LocateHashesRequest
	if !read(writer, request, &sent) {
		return
	}
	now := discovery.parts.Now()
	discovery.mutex.Lock()
	kept := make(map[string]locatable, len(sent.Hashes))
	for _, hash := range sent.Hashes {
		next := locatable{
			expires:   now.Add(time.Duration(hash.ExpiresInSeconds) * time.Second),
			isLimited: hash.UsesAllowed > 0, usesLeft: hash.UsesAllowed,
		}
		// A link sent again keeps the uses spent since: the core counts them only as it registers.
		if held, isHeld := discovery.locateHashes[hash.Hash]; isHeld && next.isLimited && held.isLimited {
			next.usesLeft = min(next.usesLeft, held.usesLeft)
		}
		kept[hash.Hash] = next
	}
	discovery.locateHashes = kept
	discovery.mutex.Unlock()
	discovery.parts.Logger.InfoContext(request.Context(), "discovery: the core sent its links",
		eventKey, "discoveryLinksSent", "count", len(kept))
	writer.WriteHeader(http.StatusNoContent)
}

// keepLocators keeps the core's device locators, the full set, in place of those it sent before.
func (discovery *Discovery) keepLocators(writer http.ResponseWriter, request *http.Request) {
	var sent discoveryproto.LocatorsRequest
	if !read(writer, request, &sent) {
		return
	}
	kept := make(map[string]bool, len(sent.Hashes))
	for _, hash := range sent.Hashes {
		kept[hash] = true
	}
	discovery.mutex.Lock()
	discovery.locators = kept
	discovery.mutex.Unlock()
	discovery.parts.Logger.InfoContext(request.Context(), "discovery: the core sent its locators",
		eventKey, "discoveryLocatorsSent", "count", len(kept))
	writer.WriteHeader(http.StatusNoContent)
}

// addresses keeps the core's heartbeat. It publishes no names and probes nothing yet (W4b.4): its
// answer says so by listing none.
func (discovery *Discovery) addresses(writer http.ResponseWriter, request *http.Request) {
	var heartbeat discoveryproto.AddressesRequest
	if !read(writer, request, &heartbeat) {
		return
	}
	err := discovery.parts.Store.Update(func(record *Record) error {
		if record.Core == nil {
			return ErrNoCore
		}
		record.Core.Addresses, record.Core.LastSeenAtMs = &heartbeat, discovery.parts.Now().UnixMilli()
		return nil
	})
	if err != nil {
		discovery.fail(writer, request, err)
		return
	}
	discovery.parts.Logger.InfoContext(request.Context(), "discovery: the core sent its addresses",
		eventKey, "discoveryAddressesSent",
		"candidates", len(heartbeat.Candidates), "orpheumVersion", heartbeat.OrpheumVersion)
	answer(writer, discoveryproto.AddressesResponse{
		Published: []string{}, Probe: []discoveryproto.ProbeResult{}, DeadEndsLastWeek: discovery.deadEndsLastWeek(),
	})
}

// acmeChallenge sets the core's certificate's DNS-01 record, or clears it on a DELETE: the core's own
// name alone, and a value only of the shape DNS-01 gives (S18).
func (discovery *Discovery) acmeChallenge(writer http.ResponseWriter, request *http.Request, held Core,
	challenge discoveryproto.ACMEChallengeRequest,
) {
	var err error
	switch {
	case challenge.Name != "_acme-challenge."+held.ID+"."+discovery.parts.Zone:
		err = errNotCoresName
	case request.Method != http.MethodDelete && !isDNS01Digest(challenge.Value):
		err = errNotDigest
	case discovery.parts.TXT == nil:
		err = errNoDNS
	case request.Method == http.MethodDelete:
		err = discovery.parts.TXT.ClearTXT(request.Context(), challenge.Name)
	default:
		err = discovery.parts.TXT.SetTXT(request.Context(), challenge.Name, challenge.Value)
	}
	switch {
	case errors.Is(err, errNotCoresName):
		http.Error(writer, "not the core's name: _acme-challenge.<coreId>."+discovery.parts.Zone, http.StatusForbidden)
	case errors.Is(err, errNotDigest):
		http.Error(writer, err.Error(), http.StatusBadRequest)
	case errors.Is(err, errNoDNS):
		http.Error(writer, err.Error(), http.StatusNotImplemented)
	case err != nil:
		discovery.fail(writer, request, err)
	}
}

// isDNS01Digest reports whether value is what DNS-01 puts in a TXT record: a SHA-256 digest in
// unpadded base64url, 43 characters (RFC 8555 §8.4).
func isDNS01Digest(value string) bool {
	decoded, err := base64.RawURLEncoding.DecodeString(value)
	return err == nil && len(decoded) == sha256.Size
}

// leave forgets the core, at its asking, with its sessions and its signalling connection.
func (discovery *Discovery) leave(writer http.ResponseWriter, request *http.Request) {
	if err := discovery.parts.Store.Update(func(record *Record) error {
		record.Core = nil
		return nil
	}); err != nil {
		discovery.fail(writer, request, err)
		return
	}
	discovery.forgetSessions("the core left")
	discovery.parts.Logger.InfoContext(request.Context(), "discovery: the core left", eventKey, "discoveryCoreLeft")
	writer.WriteHeader(http.StatusNoContent)
}

// Claim binds the pending core whose claim code was typed: `orpheum discovery claim <code>` (D274 §5).
func (discovery *Discovery) Claim(typed string) error {
	code, err := safe32code.Read(typed, safe32code.DeviceLength)
	if err != nil {
		return ErrWrongCode
	}
	return discovery.parts.Store.Update(func(record *Record) error {
		held := record.Core
		switch {
		case held == nil:
			return ErrNoCore
		case held.State != discoveryproto.StatePending:
			return ErrNotPending
		case held.ClaimCode != code:
			return ErrWrongCode
		case !discovery.parts.Now().Before(time.UnixMilli(held.ClaimExpiresAtMs)):
			return ErrCodeExpired
		}
		held.State, held.ClaimCode, held.ClaimExpiresAtMs = discoveryproto.StateClaimed, "", 0
		return nil
	})
}

// newClaimCode gives a pending core a new claim code, lasting claimLasts.
func (discovery *Discovery) newClaimCode(held *Core) error {
	var raw [safe32code.DeviceBytes]byte
	if _, err := io.ReadFull(discovery.parts.Random, raw[:]); err != nil {
		return fmt.Errorf("make a claim code: %w", err)
	}
	held.ClaimCode = safe32code.Device(raw)
	held.ClaimExpiresAtMs = discovery.parts.Now().Add(claimLasts).UnixMilli()
	return nil
}

// coreID is a new core's id: coreIDChars safe32 characters, a label in its names.
func (discovery *Discovery) coreID() (string, error) {
	raw := make([]byte, (coreIDChars*5+7)/8)
	if _, err := io.ReadFull(discovery.parts.Random, raw); err != nil {
		return "", fmt.Errorf("make a core's id: %w", err)
	}
	written, err := safe32code.WriteBytes(raw, coreIDChars)
	if err != nil {
		return "", fmt.Errorf("write a core's id: %w", err)
	}
	return strings.ReplaceAll(written, "-", ""), nil
}

// secret is a new nonce or token.
func (discovery *Discovery) secret() (string, error) {
	raw := make([]byte, secretBytes)
	if _, err := io.ReadFull(discovery.parts.Random, raw); err != nil {
		return "", fmt.Errorf("make a secret: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(raw), nil
}

// fail answers a failure of its own, logging why.
func (discovery *Discovery) fail(writer http.ResponseWriter, request *http.Request, err error) {
	discovery.parts.Logger.ErrorContext(request.Context(), "discovery: a call failed",
		eventKey, "discoveryAnswerFailed", "err", err)
	http.Error(writer, "the discovery failed: "+err.Error(), http.StatusInternalServerError)
}

// read reads request's JSON body into value, answering a body it cannot read as a bad request.
func read(writer http.ResponseWriter, request *http.Request, value any) bool {
	if err := strictjson.Decode(request.Body, value); err != nil {
		http.Error(writer, "the body is not the call's JSON: "+err.Error(), http.StatusBadRequest)
		return false
	}
	return true
}

// answer writes value as the JSON answer; one it cannot write, the core reads as a failed call.
func answer(writer http.ResponseWriter, value any) {
	writer.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(writer).Encode(value); err != nil {
		http.Error(writer, "the discovery could not write its answer", http.StatusInternalServerError)
	}
}
