// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/discovery/safe32code"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store"
)

// grantScopeGuestReceiver is the session of a guest receiver (D465 §1, §2): a Google Cast device
// that is no device of the person's, signed in for one cast. Its principal carries no capability
// and is refused wherever a person signs in (IsGuestReceiver); only its cast's routes take it.
const grantScopeGuestReceiver = "guestReceiver"

// guestReceiverPlatform is a guest receiver's device's platform: every guest receiver is a Google
// Cast device running the receiver, as a paired one is (D288).
const guestReceiverPlatform = "chromecast"

// guestGrantLife is how long a guest receiver's grant waits to be traded (google-cast.md §2, step
// 1): the sender hands it over the Cast channel at once, and the receiver trades it at once.
const guestGrantLife = time.Minute

// guestGrantsPerDevice is how many grants one sending device has waiting at most; another forgets
// its oldest, so a page asking again and again keeps no more.
const guestGrantsPerDevice = 4

// ErrNoGuestGrant is a guest receiver's grant that is unknown, traded already, or expired: the three
// are not told apart, as a listener on the network who heard one should learn nothing (D135).
var ErrNoGuestGrant = errors.New("no such cast grant: it was used, or it expired")

// ErrGuestSender is a guest grant asked for by a session that cannot send one: a guest receiver's,
// or one of no device.
var ErrGuestSender = errors.New("this sign-in cannot cast to a Google Cast device")

// guestGrants are the grants waiting to be traded, by the hex of their secret's SHA-256: the
// secret itself is kept nowhere (D154 §1).
type guestGrants struct {
	mutex  sync.Mutex
	byHash map[string]guestGrant
	// issued counts the grants issued, numbering each (guestGrant.order).
	issued uint64
}

// guestGrant is what a grant makes when traded: a guest receiver of the person's, cast to by the
// sending device alone, under the Cast device's name; and, while it waits, the key the Cast device
// proves its first offers under (proof.GuestGrantOfferKey), taken under the sending session's locator.
// A grant a Watch Together guest by link asked for is bound to their membership instead, and has no
// person, device or session (D518 §1).
type guestGrant struct {
	userID         int64
	senderDeviceID int64
	// senderSession is the sending session's token's SHA-256, which its locator finds (sessionOfLocator).
	senderSession []byte
	// membership is the guest's membership the grant is bound to; zero for a person's grant.
	membership   GrantMembership
	offerKey     []byte
	receiverName string
	madeAt       time.Time
	// order is the grant's place among those issued, which tells the oldest of a sender's apart from
	// the others made at the same instant.
	order uint64
}

// GrantMembership is the Watch Together membership a guest grant is bound to when a guest who joined
// by their link, signed in to nothing, asked for it (D518 §1): its session and its member, whose
// part the Cast device takes once it trades the grant, and the guest's device that asked.
type GrantMembership struct {
	SessionID int64
	MemberID  int64
	// Sender is the SHA-256 of the membership credential of the guest's device that asked, whose one
	// cast the Cast device's becomes (D520 §1).
	Sender [sha256.Size]byte
}

// grantSender is who a grant was asked by, of which each keeps guestGrantsPerDevice waiting at most:
// a person's device, or a guest's membership.
type grantSender struct {
	deviceID   int64
	membership GrantMembership
}

// senderOf is who asked for waiting.
func (waiting guestGrant) senderOf() grantSender {
	return grantSender{deviceID: waiting.senderDeviceID, membership: waiting.membership}
}

// forgetLocked forgets every grant expired at now, and the oldest of sender's while it has as many
// as it may; the mutex is held.
func (kept *guestGrants) forgetLocked(now time.Time, sender grantSender) {
	oldest, count := "", 0
	for hash, waiting := range kept.byHash {
		if now.Sub(waiting.madeAt) >= guestGrantLife {
			delete(kept.byHash, hash)
			continue
		}
		if waiting.senderOf() != sender {
			continue
		}
		count++
		if oldest == "" || waiting.order < kept.byHash[oldest].order {
			oldest = hash
		}
	}
	if count >= guestGrantsPerDevice {
		delete(kept.byHash, oldest)
	}
}

// nextOrderLocked numbers the next grant issued; the mutex is held.
func (kept *guestGrants) nextOrderLocked() uint64 {
	kept.issued++
	return kept.issued
}

// GuestReceiver is a guest grant traded: the receiver's session, and the device it signed in as,
// its person's, named Name, which only SenderDeviceID casts to. For a grant bound to a Watch Together
// guest's membership (D518 §1), Membership is it and nothing is signed in: no session, no person, no
// device; the Cast device takes the member's part in their session.
type GuestReceiver struct {
	Issued
	UserID         int64
	DeviceID       int64
	SenderDeviceID int64
	Name           string
	Membership     GrantMembership
}

// IsForMembership is whether the grant traded was a Watch Together guest's, bound to Membership.
func (traded GuestReceiver) IsForMembership() bool {
	return traded.Membership != GrantMembership{}
}

// IssueGuestGrant mints a grant for a Google Cast device, named receiverName, to receive a cast from
// the sender's device (D465 §2): random, kept only as its SHA-256, traded once within
// guestGrantLife. ErrGuestSender for a guest receiver's session or one of no device.
func (service *Service) IssueGuestGrant(sender Principal, receiverName string) (string, error) {
	senderSession, err := hex.DecodeString(sender.SessionKey)
	if sender.isGuestReceiver || sender.DeviceID == 0 || err != nil || len(senderSession) == 0 {
		return "", ErrGuestSender
	}
	secret, err := randomSecret(service.random)
	if err != nil {
		return "", err
	}
	now := service.clock.Now()
	service.guestGrants.mutex.Lock()
	defer service.guestGrants.mutex.Unlock()
	service.guestGrants.forgetLocked(now, grantSender{deviceID: sender.DeviceID})
	service.guestGrants.byHash[hex.EncodeToString(tokenHash(secret))] = guestGrant{
		userID: sender.UserID, senderDeviceID: sender.DeviceID, senderSession: senderSession,
		offerKey: proof.GuestGrantOfferKey(secret), receiverName: receiverName, madeAt: now,
		order: service.guestGrants.nextOrderLocked(),
	}
	return secret, nil
}

// IssueMembershipGuestGrant mints a grant for a Google Cast device, named receiverName, to take the
// part of the Watch Together guest whose membership is membership, a guest by their link signed in to
// nothing (D518 §1): as IssueGuestGrant's, random, kept only as its SHA-256, traded once within
// guestGrantLife, a membership's device keeping guestGrantsPerDevice waiting at most, but bound to
// the membership, not to a person or a device of one. The caller has checked the membership is live.
// ErrGuestSender for no membership.
func (service *Service) IssueMembershipGuestGrant(membership GrantMembership, receiverName string) (string, error) {
	if membership.SessionID == 0 || membership.MemberID == 0 {
		return "", ErrGuestSender
	}
	secret, err := randomSecret(service.random)
	if err != nil {
		return "", err
	}
	now := service.clock.Now()
	service.guestGrants.mutex.Lock()
	defer service.guestGrants.mutex.Unlock()
	service.guestGrants.forgetLocked(now, grantSender{membership: membership})
	service.guestGrants.byHash[hex.EncodeToString(tokenHash(secret))] = guestGrant{
		membership: membership, offerKey: proof.GuestGrantOfferKey(secret), receiverName: receiverName, madeAt: now,
		order: service.guestGrants.nextOrderLocked(),
	}
	return secret, nil
}

// MembershipGuestGrantOfferKeys are the keys a Google Cast device holding a waiting grant of the
// membership memberID of session sessionID proves its first offers under (proof.GuestGrantOfferKey),
// passed on by the discovery under the locator of a device of that membership, which the guest's
// page handed the device with the grant (D518 §1; GuestGrantOfferKeys for a person's). Whichever of
// the membership's devices asked for a grant, its key is among them: the discovery's hash names the
// membership, not the credential that asked. Asked by a whole GrantMembership with no Sender, it
// found none once grants kept their Sender (D520 §1), and every guest's Cast device was refused
// (production, 2026-11-30). None once each is traded or expired.
func (service *Service) MembershipGuestGrantOfferKeys(sessionID, memberID int64) [][]byte {
	keys := [][]byte{}
	if sessionID == 0 || memberID == 0 {
		return keys
	}
	now := service.clock.Now()
	service.guestGrants.mutex.Lock()
	defer service.guestGrants.mutex.Unlock()
	for _, each := range service.guestGrants.byHash {
		isOfMembership := each.membership.SessionID == sessionID && each.membership.MemberID == memberID
		if now.Sub(each.madeAt) < guestGrantLife && isOfMembership {
			keys = append(keys, each.offerKey)
		}
	}
	return keys
}

// GuestGrantOfferKeys are the keys a Google Cast device holding a waiting grant proves its first
// offers under (proof.GuestGrantOfferKey), passed on by the discovery under the locator of the
// session that asked for the grant, which the sender handed the device with it: so a receiver served
// at the loader's address, reached over WebRTC alone, can make the trade (google-cast.md §2, step 2).
// None once the grant is traded or expired; none under any other locator.
func (service *Service) GuestGrantOfferKeys(ctx context.Context, locatorHash string) ([][]byte, error) {
	now := service.clock.Now()
	service.guestGrants.mutex.Lock()
	waiting := []guestGrant{}
	for _, each := range service.guestGrants.byHash {
		if now.Sub(each.madeAt) < guestGrantLife {
			waiting = append(waiting, each)
		}
	}
	service.guestGrants.mutex.Unlock()
	if len(waiting) == 0 {
		return nil, nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(locatorHash)
	if err != nil {
		return nil, ErrNoOfferKey
	}
	sender, err := service.sessionOfLocator(ctx, raw)
	if errors.Is(err, store.ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	keys := [][]byte{}
	for _, each := range waiting {
		if bytes.Equal(each.senderSession, sender) {
			keys = append(keys, each.offerKey)
		}
	}
	return keys, nil
}

// TradeGuestGrant trades a guest grant, once, for a session of a guest receiver of the grant's
// person (D465 §2): a device of its own, never listed among theirs (ListLiveDevicesOfUser), whose
// session reaches its cast alone. A grant bound to a Watch Together guest's membership signs nothing
// in: it answers the membership, whose part the caller gives the device (D518 §1). The grant is gone
// whatever the trade's outcome. ErrNoGuestGrant for one unknown, traded or expired; ErrNoUser for a
// person removed since.
func (service *Service) TradeGuestGrant(ctx context.Context, grant string) (GuestReceiver, error) {
	now := service.clock.Now()
	hash := hex.EncodeToString(tokenHash(grant))
	service.guestGrants.mutex.Lock()
	waiting, found := service.guestGrants.byHash[hash]
	delete(service.guestGrants.byHash, hash)
	service.guestGrants.mutex.Unlock()
	if !found || now.Sub(waiting.madeAt) >= guestGrantLife {
		return GuestReceiver{}, ErrNoGuestGrant
	}
	if waiting.membership != (GrantMembership{}) {
		return GuestReceiver{Membership: waiting.membership, Name: waiting.receiverName}, nil
	}
	if _, err := liveUser(ctx, service.database.Read(), waiting.userID); err != nil {
		return GuestReceiver{}, err
	}
	issued, err := service.issueSession(ctx, waiting.userID, NewDevice{
		Name: waiting.receiverName, Platform: guestReceiverPlatform,
	}, grantScopeGuestReceiver)
	if err != nil {
		return GuestReceiver{}, err
	}
	return GuestReceiver{
		Issued: issued, UserID: waiting.userID, DeviceID: issued.DeviceID, SenderDeviceID: waiting.senderDeviceID,
		Name: waiting.receiverName,
	}, nil
}

// CastToPairing answers the code a device shows, which sender's person entered for themselves, by
// casting to it (D469 §1): the device is signed in as a guest receiver of theirs, as a traded grant
// signs a Google Cast device in (TradeGuestGrant), under the name and platform its code gave, and
// takes its session as an activated device would, through the paid service. It is
// listed nowhere, only sender's device casts to it, and it keeps nothing after its cast. ErrNoPairing
// for a code sender's person did not enter, entered for someone else, typed (its check code to match),
// or answered; ErrGuestSender for a sender that cannot cast.
func (service *Service) CastToPairing(ctx context.Context, sender Principal, typed string) (GuestReceiver, error) {
	if sender.isGuestReceiver || sender.DeviceID == 0 {
		return GuestReceiver{}, ErrGuestSender
	}
	code, err := safe32code.Read(typed, safe32code.DeviceLength)
	if err != nil {
		return GuestReceiver{}, ErrNoPairing
	}
	if refusal := service.isEnteredForThemselves(sender.UserID, code); refusal != nil {
		return GuestReceiver{}, refusal
	}
	known, err := service.answered(sender.UserID, code, true)
	if err != nil {
		return GuestReceiver{}, err
	}
	issued, err := service.issueSession(ctx, known.forUserID, NewDevice{
		Name: known.deviceName, Platform: known.platform,
	}, grantScopeGuestReceiver)
	if err != nil {
		return GuestReceiver{}, err
	}
	// A scanned code is the paid service's alone (D321): its session is sealed to the device's key.
	if err := service.answerService(ctx, known, issued, true); err != nil {
		return GuestReceiver{}, err
	}
	return GuestReceiver{
		Issued: issued, UserID: known.forUserID, DeviceID: issued.DeviceID, SenderDeviceID: sender.DeviceID,
		Name: known.deviceName,
	}, nil
}

// isEnteredForThemselves is nil when byUserID scanned code for themselves and has not answered it:
// a guest receiver is its sender's person's, so a code an admin entered for someone else is cast to by
// no one, and a typed code, whose check code must match before its device signs in (D288 §3), is
// Claim's alone (D469's status), so only a scanned code (D321), which has none, is cast to
// (ErrNoPairing).
func (service *Service) isEnteredForThemselves(byUserID int64, code string) error {
	service.pairings.mutex.Lock()
	defer service.pairings.mutex.Unlock()
	service.pairings.forgetExpiredLocked(service.clock.Now())
	known, found := service.pairings.byCodeLocked(code)
	if !found || !known.isClaimed || known.byUserID != byUserID || known.forUserID != byUserID ||
		known.isConfirmed || known.checkCode != "" {
		return ErrNoPairing
	}
	return nil
}

// RemoveGuestReceiver removes a guest receiver's device as its cast ends (D465 §1), its session and
// device secret ended with it, as removing any device does (RemoveDevice): it keeps nothing.
func (service *Service) RemoveGuestReceiver(ctx context.Context, userID, deviceID int64) error {
	_, err := service.RemoveDevice(ctx, userID, deviceID)
	return err
}

// RemoveEveryGuestReceiver removes every guest receiver's device still kept but those isLive names,
// as the core starts: the casts that made them were in memory, and ended with the core that held
// them; a guest receiver signed in since is live.
func (service *Service) RemoveEveryGuestReceiver(ctx context.Context, isLive func(userID, deviceID int64) bool) error {
	kept, err := service.database.Read().ListLiveDevicesOfSessionScope(ctx, grantScopeGuestReceiver)
	if err != nil {
		return fmt.Errorf("list the guest receivers kept: %w", err)
	}
	for _, each := range kept {
		userID := ptr.ValueOrZero(each.UserID)
		if isLive(userID, each.ID) {
			continue
		}
		_, err := service.RemoveDevice(ctx, userID, each.ID)
		if err != nil && !errors.Is(err, ErrNoDevice) {
			return fmt.Errorf("remove guest receiver %d: %w", each.ID, err)
		}
	}
	return nil
}
