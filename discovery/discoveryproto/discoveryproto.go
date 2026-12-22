// SPDX-License-Identifier: AGPL-3.0-or-later

package discoveryproto

// The headers every call carries and every answer may: the protocol's version, and the date after
// which a deprecated version is no longer answered (D273 §6, §7).
const (
	ProtocolHeader   = "Orpheum-Discovery-Protocol"
	DeprecatedHeader = "Orpheum-Discovery-Deprecated"
)

// The protocol this build speaks. Changes are additive wherever they can be and raise the minor;
// a breaking one raises the major, which the paths carry too (/core/v1; the protocol's §5, D273 §6).
const (
	ProtocolMajor = 1
	ProtocolMinor = 1
)

// ProtocolVersion is what every call says in ProtocolHeader, "major.minor": the one version signal,
// which no body repeats (the protocol's §5; C13).
const ProtocolVersion = "1.1"

// The paths under a discovery's base URL.
const (
	PathChallenge = "/challenge"
	PathEnrol     = "/enrol"
	PathSession   = "/session"
	PathStatus    = "/status"
	PathAddresses = "/addresses"
	PathSignal    = "/signal"
	PathCore      = "/core"
	// PathLocateHashes and PathLocators are where the core registers what a discovery finds it by:
	// the hashes of its links' secrets, and of its devices' locators, each the full set (the
	// protocol's §3.1).
	PathLocateHashes = "/locate-hashes"
	PathLocators     = "/locators"
	// PathACMEChallenge is where the core sets and clears its certificate's DNS-01 record, which
	// the discovery holds for it (the spec's §3.7).
	PathACMEChallenge = "/acme-challenge"
	// PathACMEAccount is where the core reports its ACME account, before it orders a certificate, so
	// the discovery's CAA names that account alone (the protocol's §2.7; RFC 8657).
	PathACMEAccount = "/acme-account"
	// PathClaim is where a pending core sends the key its household's account made, which claims it
	// for the account (the protocol's §2.2; D310 §5, §8).
	PathClaim = "/claim"
	// PathLinkToken is an enrolled core's ask for the token its admin's browser takes to the
	// discovery's account site, where a signed-in account links the core to itself (D527 §2.1;
	// LinkTokenRequest).
	PathLinkToken = "/link-token"
	// PathRekey is where the core sends a statement of its key's change, over a session of its old
	// key (D617 §6.4; RekeyRequest).
	PathRekey = "/rekey"
	// PathRecentLog is a claimed core's ask, by GET over its session, for a household's own
	// discovery's recent log, for the core's problem report: the lines and earlier lines in the
	// shape the core reads a node's recent log in (proposals-2026-12-02 E3d). A discovery that
	// tells none answers 404; the paid service is never asked (D524 §1).
	PathRecentLog = "/recent-log"
)

// The purposes a signature is made for: the protocol, the purpose and the nonce are what is signed,
// so a signature made for one purpose cannot serve another.
const (
	PurposeEnrol   = "enrol"
	PurposeSession = "session"
)

// ChallengeRequest asks for a nonce to sign.
type ChallengeRequest struct {
	PublicKey []byte `json:"publicKey"`
}

// ChallengeResponse is the nonce to sign.
type ChallengeResponse struct {
	Nonce string `json:"nonce"`
}

// EnrolRequest makes the core a pending one: its public key, and its signature over the nonce for
// PurposeEnrol, proving it holds the key.
type EnrolRequest struct {
	PublicKey []byte `json:"publicKey"`
	Nonce     string `json:"nonce"`
	Signature []byte `json:"signature"`
}

// EnrolResponse is the pending core's id and the code its owner claims it by, until
// ClaimExpiresAtMs (Unix milliseconds).
type EnrolResponse struct {
	CoreID           string `json:"coreId"`
	ClaimCode        string `json:"claimCode"`
	ClaimExpiresAtMs int64  `json:"claimExpiresAtMs"`
}

// SessionRequest opens a session: the core's id, the instance asking, and its signature over the
// nonce for PurposeSession. InstanceID is random, made at each start of the core and never kept, so
// a discovery tells a restarted core, or a copy of it, from the one it holds (D293 §1).
//
// InstallationID is the core's installation: random, made once and kept across its restarts in its
// instance directory, never in a backup, so a copy restored on another machine is another
// installation (D437 §5). A discovery remembers, for each core, the installation that last held its
// realm, kept across the discovery's own restarts. That installation is admitted at once, as the
// live instance is. Any other installation, while the last holder is not connected, is refused with
// RefusalHolderAway until a window of a few minutes from when the last holder was last connected has
// passed (longer than the core's longest wait between asks, discoveryRetryMostSeconds, 300 s by
// default); after the window the ping of D293 §1 decides. Absent from a core before D437, which the
// discovery treats as an installation of its own, never the last holder.
type SessionRequest struct {
	CoreID         string `json:"coreId"`
	InstanceID     string `json:"instanceId"`
	InstallationID string `json:"installationId,omitempty"`
	Nonce          string `json:"nonce"`
	Signature      []byte `json:"signature"`
}

// SessionResponse is the bearer token the core's other calls carry, for ExpiresInSeconds seconds: a
// duration, which the core counts on its own clock from when it asked, so a core whose clock is wrong
// neither renews on every step nor sends expired tokens (the protocol's §2.3; C11).
type SessionResponse struct {
	Token            string `json:"token"`
	ExpiresInSeconds int64  `json:"expiresInSeconds"`
}

// Refusal is the body of a refusal the core acts on rather than retrying as it would any failure:
// Code says which, Message says it for the admin (the protocol's §2.2, §2.3; C4, C12).
// RetryAfterSeconds, on RefusalHolderAway, is how many seconds the core waits before asking again:
// until the last holder's window ends (D437 §5). Absent on any other refusal.
type Refusal struct {
	Code              string `json:"code"`
	Message           string `json:"message"`
	RetryAfterSeconds int64  `json:"retryAfterSeconds,omitempty"`
}

// The refusals a core acts on.
const (
	// RefusalEnrolAgain is a discovery that holds no core of this id and key: the core enrols again
	// and shows the code it is given.
	RefusalEnrolAgain = "enrolAgain"
	// RefusalAnotherInstance is another instance of this core, still answering, holding the
	// discovery's connection: this one is a copy, which says so and stops asking, until its admin
	// says to ask again or it restarts (D293 §1, D437 §3). The discovery sends the instance it kept a
	// SignalCopyRefused on its signalling connection.
	RefusalAnotherInstance = "anotherInstance"
	// RefusalHolderAway is a session asked for by an installation other than the one that last held
	// the core's realm, while that one is away and its window lasts (SessionRequest.InstallationID;
	// D437 §5): the core waits Refusal.RetryAfterSeconds and asks again. Answered with 409, as
	// RefusalAnotherInstance is.
	RefusalHolderAway = "holderAway"
	// RefusalNotClaimed is a call only a claimed core makes, from a core not yet claimed.
	RefusalNotClaimed = "notClaimed"
	// RefusalVersion is a call in a major the discovery does not serve, or with no version at all:
	// its message names the versions it serves (the protocol's §5).
	RefusalVersion = "unsupportedVersion"
	// RefusalWrongKey is a claim whose key is none the discovery holds live: mistyped, spent,
	// expired, or the account's tries spent for now (the protocol's §2.2).
	RefusalWrongKey = "wrongKey"
	// RefusalRekey is a key change the discovery refuses: not signed by both keys, an old key it does
	// not hold, a sequence out of turn, or a second change of a sequence it holds (D617 §6.4, §6.7).
	// Its message says which; the core keeps its key.
	RefusalRekey = "rekeyRefused"
)

// SignedRekey is a statement of a core's key's change as it travels: its exact bytes, and the old
// key's and the new key's signatures over them (proof.SignedRekey, which it converts to; D617 §6).
type SignedRekey struct {
	Statement    []byte `json:"statement"`
	OldSignature []byte `json:"oldSignature"`
	NewSignature []byte `json:"newSignature"`
}

// RekeyRequest is the core's statement of its key's change, sent over a session of its old key; the
// discovery answers 204 once it holds the new key, the statement kept (D617 §6.4).
type RekeyRequest struct {
	Rekey SignedRekey `json:"rekey"`
}

// ClaimRequest is a pending core's claim by its household's key, as its admin typed it; the
// discovery reads it as safe32 reads a typed code.
type ClaimRequest struct {
	Key string `json:"key"`
}

// LinkTokenRequest is a core's ask for a link token: ReturnTo, the core's page the admin's browser
// pressed Connect on, which the account site sends the browser back to once linked, so it never
// takes an address from a query string; Name, the server's name, which the approval page shows.
type LinkTokenRequest struct {
	ReturnTo string `json:"returnTo"`
	Name     string `json:"name"`
}

// LinkTokenResponse is the link token, base64url of 128 random bits, for one use until ExpiresAtMs
// (Unix ms, a day on), and the account site's page to send the browser to with it. A new token
// replaces the core's last.
type LinkTokenResponse struct {
	Token       string `json:"token"`
	ExpiresAtMs int64  `json:"expiresAtMs"`
	LinkURL     string `json:"linkUrl"`
}

// ClaimResponse is a claim taken: the address of the account the core is now its server.
type ClaimResponse struct {
	Account string `json:"account"`
}

// State is where a core stands with its discovery.
type State string

// The states a core is in.
const (
	StatePending  State = "pending"
	StateClaimed  State = "claimed"
	StateGrace    State = "grace"
	StateFrozen   State = "frozen"
	StateReleased State = "released"
	StateDisabled State = "disabled"
)

// StatusResponse is the core's state, its zone once claimed, and its claim code while pending.
type StatusResponse struct {
	State State  `json:"state"`
	Zone  string `json:"zone,omitempty"`
	// Realm is what a person signs in to the core by at the client's page, the realm its host's
	// account at the discovery gave it; none at a discovery that has no realms, as the free one an
	// owner runs (D297 §1).
	Realm            string `json:"realm,omitempty"`
	ClaimCode        string `json:"claimCode,omitempty"`
	ClaimExpiresAtMs int64  `json:"claimExpiresAtMs,omitempty"`
	// Account is the address of the account a claimed core is the server of, at a discovery with
	// accounts (D310 §5); RemovedAtMs, when a pending core's identity key was removed from an account
	// because another core was claimed for it (D312 §15), in Unix ms.
	Account     string `json:"account,omitempty"`
	RemovedAtMs int64  `json:"removedAtMs,omitempty"`
	// IsHouseholdsOwnDiscovery is the discovery saying it is a household's own single discovery,
	// holding this one core, which `orpheum discovery` alone says; absent, as from a hosted service
	// and every discovery before D638, it is not, and the core never asks it for its recent log
	// (D524 §1, D638). A claim by the discovery, which the core cannot check (D638).
	IsHouseholdsOwnDiscovery bool `json:"isHouseholdsOwnDiscovery,omitempty"`
	// ICEServers are the discovery's own STUN servers, for the core's WebRTC candidates (D274). Orpheum's
	// core gathers through its configured STUN servers instead, and takes only TURN servers from here:
	// an IPv6 address a STUN server finds names the house's network, which administers, so a
	// discovery's must not choose it (the Plex-chain review's L3).
	// The client and loader origins are not here: a core takes them from its discovery's signed
	// address document alone (discovery/addressdoc; D391 §3).
	ICEServers []ICEServer `json:"iceServers,omitempty"`
}

// The sources of a candidate address.
const (
	SourceInterface  = "interface"
	SourceMapped     = "mapped"
	SourceConfigured = "configured"
)

// ScopeLAN marks a candidate only a client at home can reach, published unprobed.
const ScopeLAN = "lan"

// Candidate is an address and port the core may be reached at.
type Candidate struct {
	Address string `json:"address"`
	Port    int    `json:"port"`
	Source  string `json:"source"`
	// Method is how a mapped candidate was obtained: upnp, natpmp or pcp.
	Method string `json:"method,omitempty"`
	Scope  string `json:"scope,omitempty"`
}

// ICEServer is a TURN server: in a heartbeat, one the owner runs, passed to the core's clients; in a
// status or a found answer, one the discovery names, a hosted relay's among them.
type ICEServer struct {
	URLs       []string `json:"urls"`
	Username   string   `json:"username,omitempty"`
	Credential string   `json:"credential,omitempty"`
	// AnnouncedAtMs is, for a hosted relay a status names, the Unix millisecond of the relay's last
	// announcement as the discovery received it: a core that marked the relay failed takes it back
	// once this is after the failure (D567 §3). Absent from a discovery older than protocol 1.1.
	AnnouncedAtMs int64 `json:"announcedAtMs,omitempty"`
}

// RelayFailure is a hosted relay that gave a core no relayed candidate within its wait (D567 §3):
// the relay's name, its TURN URLs' host, and the Unix millisecond the core marked it failed. A core
// sends each in its heartbeats until one is answered; a discovery counts it once by core, name and
// FailedAtMs.
type RelayFailure struct {
	Name       string `json:"name"`
	FailedAtMs int64  `json:"failedAtMs"`
}

// MaxRelayFailures is the most failures a heartbeat carries: a core keeps the latest for each relay.
const MaxRelayFailures = 8

// AddressesRequest is the heartbeat: the core's version, its API's major, its candidates, its
// owner's TURN servers, and a nonce for the outside probe.
type AddressesRequest struct {
	OrpheumVersion string      `json:"orpheumVersion"`
	APIMajor       int         `json:"apiMajor"`
	Candidates     []Candidate `json:"candidates"`
	// TURNServers are the owner's own TURN servers, passed to the core's clients; once "turn" (D786 §2).
	TURNServers []ICEServer `json:"turnServers,omitempty"`
	// KeySalt is the core's key salt, base64url of 16 bytes made once at its first start: what a
	// person's version-2 away-from-home key is salted by, which the discovery gives a page asking
	// PathRealmSalt for the core's realm (D527 §2.2).
	KeySalt string `json:"keySalt,omitempty"`
	// ProbeNonce is what the probe asks the core's reachability echo for at each candidate: the
	// core made it, so only the core answers it (the protocol's §2.6). Each heartbeat sends a new one,
	// recognised for ten minutes.
	ProbeNonce string `json:"probeNonce,omitempty"`
	// HouseNetworks are the house's public IPv6 /64s, at most MaxHouseNetworks, the most recently
	// witnessed first: those the core learnt from devices it proved at home, and those its admin named.
	// A discovery judges a device asking from one at home (IsInHouseNetworks), for the LAN path's place
	// alone, and never returns them to a client (D356 §3, §5, §9).
	HouseNetworks []HouseNetwork `json:"houseNetworks,omitempty"`
	// RootVersion is the version of the discovery's root chain the core holds, and RootHash its
	// statement's SHA-256 in hexadecimal: the operator sees a core holding another statement of a
	// version than the one published, which two statements of one version would make (the root key
	// audit's F17; D393 §8).
	RootVersion int64  `json:"rootVersion,omitempty"`
	RootHash    string `json:"rootHash,omitempty"`
	// RelayFailures are the hosted relays the core marked failed since its last heartbeat answered,
	// at most MaxRelayFailures (D567 §3). Protocol 1.1.
	RelayFailures []RelayFailure `json:"relayFailures,omitempty"`
}

// ProbeResult is what the discovery's outside probe found of one candidate, each part a field of its
// own (the protocol's §2.6; C16): the address and port it tried, what it tried there, and how it went.
type ProbeResult struct {
	Address string `json:"address"`
	Port    int    `json:"port"`
	Kind    string `json:"kind"`
	// Result is ProbeReached, or the hop a failure stopped at, as the core's own reachability check
	// names them (D152): ProbeRefused, ProbeTimedOut, ProbeTLS or ProbeWrongCore.
	Result string `json:"result"`
}

// What a probe tried at a candidate.
const (
	ProbeHTTPS = "https"
	ProbeTURN  = "turn"
)

// What a probe found at a candidate: the core, or the hop it stopped at.
const (
	// ProbeReached is a probe that got through, and found the core.
	ProbeReached = "reached"
	// ProbeRefused is nothing answering at the address and port.
	ProbeRefused = "refused"
	// ProbeTimedOut is no answer in the probe's time.
	ProbeTimedOut = "timedOut"
	// ProbeTLS is a server that answered without a certificate for the candidate's name.
	ProbeTLS = "tls"
	// ProbeWrongCore is a server with a certificate for the name that did not answer the core's nonce.
	ProbeWrongCore = "wrongCore"
)

// Where a core can be reached from, named by what the probe found to work (the protocol's §2.6; C10).
const (
	// ReachablePublicIPv4 is a public IPv4 address on 443: every network reaches it.
	ReachablePublicIPv4 = "publicIpv4"
	// ReachablePublicIPv4OtherPort is a public IPv4 address on another port, which networks that allow
	// only 80 and 443 do not reach.
	ReachablePublicIPv4OtherPort = "publicIpv4OtherPort"
	// ReachableIPv6 is IPv6 alone: a client without it connects over WebRTC, or not at all.
	ReachableIPv6 = "ipv6"
	// ReachableNowhere is no direct path at all: WebRTC alone.
	ReachableNowhere = "nowhere"
)

// AddressesResponse is the heartbeat's answer: the names published, the probe's findings, and where
// the core can be reached from.
type AddressesResponse struct {
	Published     []string      `json:"published"`
	Probe         []ProbeResult `json:"probe"`
	ReachableFrom string        `json:"reachableFrom"`
	// DeadEndsLastWeek is how many times a client found no path to the core in the last seven days,
	// counted with no device identifier, for the core's System page (the protocol's §3.6; D293 §7).
	DeadEndsLastWeek int `json:"deadEndsLastWeek"`
	// DeadEndCausesLastWeek is those dead ends by the cause each page reported (DeadEndRequest.Cause),
	// counted under the discovery's word for it: a DeadEndCause value, "none" for a report that gave
	// none and "other" for a word outside the protocol's. Absent from a discovery that keeps no causes,
	// whose System page shows the count alone (D398 §7, as the owner agreed on 2026-11-03).
	DeadEndCausesLastWeek map[string]int `json:"deadEndCausesLastWeek,omitempty"`
}

// The kinds of message on the signalling connection.
const (
	SignalOffer   = "offer"
	SignalAnswer  = "answer"
	SignalRefusal = "refusal"
	// SignalRealm is a realm sign-in the discovery passes on, which the core answers by its tag or
	// refuses (D297 §3).
	SignalRealm = "realm"
	// SignalCopyRefused is the discovery telling the instance it kept that it refused a copy of the
	// core (RefusalAnotherInstance): Address is the address the copy asked from as the discovery saw
	// it, an IP address with no port, and RefusedAtMs when, in Unix milliseconds. Its OfferID is empty and the
	// core sends no reply; a core before D437 ignores it, as it ignores any type it does not know
	// (D437 §4).
	SignalCopyRefused = "copyRefused"
)

// SignalMessage is one message on the signalling connection: an offer the discovery passes on, and
// the core's answer to it or refusal of it. An answer's Signature is the core's identity key over
// proof.Answer: the core, the offer, the offer's fingerprint and the answer's exact SDP, which the
// client checks before it takes the answer (the protocol's §2.5 item 4).
//
// An offer also carries the hash the client found the core by, a locator's (link.LocatorHash) or, for
// a link's bootstrap, the link's (proof.LinkRoot.LocateHash), and its proof (proof.Offer), which the
// core checks under the key it derives for that hash before it answers: the discovery's check of the
// hash is only a first filter (the protocol's §2.5 item 3; A2, A9). An answer to a link's offer
// carries the link's proof of the core's key (KeyProof; D776 §12).
type SignalMessage struct {
	Type        string `json:"type"`
	OfferID     string `json:"offerId"`
	SDP         string `json:"sdp,omitempty"`
	LocatorHash string `json:"locatorHash,omitempty"`
	Proof       string `json:"proof,omitempty"`
	Signature   []byte `json:"signature,omitempty"`
	// PublicKey is the core's identity key, on an answer: a client holding only a link's fingerprint
	// checks that the key's SHA-256 is it, then the signature with the key, so it takes the key on
	// nobody's word (the protocol's §2.5 item 4, §3.5).
	PublicKey []byte `json:"publicKey,omitempty"`
	// KeyProof is an answer's to an offer a link proved (OfferAnswer.KeyProof; D776 §12).
	KeyProof []byte `json:"keyProof,omitempty"`
	Reason   string `json:"reason,omitempty"`
	// Person and Ask are a realm sign-in's, on a SignalRealm: who it is for (proof.RealmPerson) and
	// its proof (proof.RealmAsk); RealmTag is the core's answer to one (proof.RealmTag), beside
	// PublicKey, once "tag" (D786 §2).
	Person   string `json:"person,omitempty"`
	Ask      string `json:"ask,omitempty"`
	RealmTag string `json:"realmTag,omitempty"`
	// ClientNetwork is, on an offer, the network the client's offer came from as the discovery saw its
	// source (HouseNetworkOf), "2a0f:5000:1:2::/64"; none when it came over IPv4. The core learns it as
	// a house network once the offer's connection proves itself from home (D356 §1, §2).
	ClientNetwork string `json:"clientNetwork,omitempty"`
	// Address and RefusedAtMs are a SignalCopyRefused's: where the refused copy asked from, and when
	// it was refused, Unix milliseconds; once "at" (D786 §1).
	Address     string `json:"address,omitempty"`
	RefusedAtMs int64  `json:"refusedAtMs,omitempty"`
}

// ACMEAccountRequest is the core's ACME account, as its CA named it, which the discovery's CAA at
// the core's own name allows alone (accounturi, RFC 8657; the protocol's §2.7). A core that makes a
// new account reports it before it orders, and the record is rewritten (G2).
type ACMEAccountRequest struct {
	AccountURI string `json:"accountUri"`
}

// ACMEChallengeRequest sets the TXT record of name, which is _acme-challenge.<coreId>.<zone>, to
// value, the 43-character base64url digest DNS-01 asks for (RFC 8555 §8.4; S18). The record is
// cleared by DELETE PathACMEChallenge/<name>, the name in the path, since a DELETE defines no body
// (the protocol's §2.7; C16).
type ACMEChallengeRequest struct {
	Name  string `json:"name"`
	Value string `json:"value"`
}

// LocateHash is one link a discovery may find the core by: its secret's hash (link.LocateHash), how
// many seconds it lives from now, and UsesAllowed, how many times it may still locate, none meaning
// as often as asked until it ends (the protocol's §3.1; C3). UsesAllowed was once "uses" (D786 §2).
type LocateHash struct {
	Hash             string `json:"hash"`
	ExpiresInSeconds int64  `json:"expiresInSeconds"`
	UsesAllowed      int    `json:"usesAllowed,omitempty"`
}

// LocateHashesRequest is every link a discovery may find the core by; any it held and this does not
// name, it forgets.
type LocateHashesRequest struct {
	Hashes []LocateHash `json:"hashes"`
}

// LocatorsRequest is every device locator a discovery may find the core by, as their hashes
// (link.LocatorHash); any it held and this does not name, it forgets.
type LocatorsRequest struct {
	Hashes []string `json:"hashes"`
}

// The release record is not asked for under a session: it is public, signed by a key of Orpheum's
// publisher chain, and fetched from its well-known path (discovery/release; D393 §2).
