// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/discovery/safe32code"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/randbytes"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// A node proves itself with a secret made at its enrolment (D894 §1). Its first hello, or locked
// report, carries a one-time pairing code, which the core trades for the secret in its reply; every
// request after carries the secret as a bearer token. The core keeps each secret's SHA-256 alone, in
// memory and written through to the node's row, and each admin's code likewise, so a restart recovers
// both (D891 §2).

// PairingCodeLifetime is how long an admin's pairing code may be traded: long enough to start the
// node on its machine, short enough that a code written down and forgotten stops working.
const PairingCodeLifetime = time.Hour

// nodeSecretBytes is a node's secret's length: 256 random bits, as every bearer secret's (D154).
const nodeSecretBytes = 32

// refusedAttemptsKept bounds the refused attempts kept for the machines page: a node refused at each
// tick is one, counted, so a handful covers every node a private server has (D891 §1).
const refusedAttemptsKept = 20

// Why a request on the node channel was refused (RefusedAttempt.Why).
const (
	// RefusedNoSecret is a request, or a hello, that carried neither a secret nor a pairing code.
	RefusedNoSecret = "noSecret"
	// RefusedUnknownSecret is a secret the core does not know: never made, or its node removed.
	RefusedUnknownSecret = "unknownSecret"
	// RefusedAnotherNodesSecret is a secret the core knows, of another node than the one named.
	RefusedAnotherNodesSecret = "anotherNodesSecret"
	// RefusedUnknownCode is a pairing code not made for the node named, already traded, or expired.
	RefusedUnknownCode = "unknownCode"
)

// ErrNoNodeName is a pairing code asked for a node without a name.
var ErrNoNodeName = errors.New("a pairing code is made for a node's name")

// RefusedAttempt is a node's attempt to speak that the core refused, for the machines page: the same
// node refused for the same reason at the same path is one, counted.
type RefusedAttempt struct {
	// NodeName is the name the hello or locked report gave, or the name whose secret a request
	// carried; empty when it said none.
	NodeName string
	// Why is one of the Refused constants.
	Why string
	// Path is the node channel's path it asked.
	Path  string
	Count int
	// FirstAt and LastAt are when it was first and last refused since the core started.
	FirstAt time.Time
	LastAt  time.Time
}

type knownSecret struct {
	nodeID int64
	name   string
}

type pendingCode struct {
	hash      [sha256.Size]byte
	expiresAt time.Time
}

// enrolment is the core's memory of who may speak on the node channel. Its own mutex, never held
// with the Service's, guards it; a trade holds it across its database write, so a code is traded
// once by construction.
type enrolment struct {
	mutex  sync.Mutex
	loaded bool
	// secrets are the live nodes' secrets' SHA-256, to the node each is.
	secrets map[[sha256.Size]byte]knownSecret
	// codes are the admins' pairing codes not yet traded, by the node name each is for.
	codes map[string]pendingCode
	// localCode is the SHA-256 of the code a node on the core's own machine trades, any name; unset
	// until KeepLocalPairingCode, and keepLocal writes each one made.
	localCode    *[sha256.Size]byte
	keepLocal    func(code string) error
	refused      []RefusedAttempt
	newSecret    func() (string, error)
	newAdminCode func() (string, error)
}

func newEnrolment() *enrolment {
	return &enrolment{
		secrets: map[[sha256.Size]byte]knownSecret{}, codes: map[string]pendingCode{},
		newSecret: func() (string, error) { return randbytes.Base64URLSecret(rand.Reader, nodeSecretBytes) },
		newAdminCode: func() (string, error) {
			raw, err := randbytes.Read(rand.Reader, safe32code.DeviceBytes)
			if err != nil {
				return "", err
			}
			return safe32code.Device([safe32code.DeviceBytes]byte(raw)), nil
		},
	}
}

// loadLocked reads the secrets and codes the database holds, once. Locked by its caller.
func (service *Service) loadEnrolmentLocked(ctx context.Context) error {
	known := service.enrolment
	if known.loaded {
		return nil
	}
	secrets, err := service.database.Read().ListLiveNodeSecrets(ctx)
	if err != nil {
		return fmt.Errorf("read the nodes' secrets: %w", err)
	}
	codes, err := service.database.Read().ListNodePairingCodes(ctx)
	if err != nil {
		return fmt.Errorf("read the nodes' pairing codes: %w", err)
	}
	for _, row := range secrets {
		if len(row.SecretSha256) == sha256.Size {
			known.secrets[[sha256.Size]byte(row.SecretSha256)] = knownSecret{nodeID: row.ID, name: row.Name}
		}
	}
	for _, row := range codes {
		if len(row.CodeSha256) == sha256.Size {
			known.codes[row.Name] = pendingCode{
				hash: [sha256.Size]byte(row.CodeSha256), expiresAt: time.UnixMilli(row.ExpiresAtMs),
			}
		}
	}
	known.loaded = true
	return nil
}

// MakePairingCode makes a one-time code for the node of this name to trade for its secret at its
// first hello, in place of one made for it before, and says when it expires (D894 §1). The code is
// in no log and nowhere kept but its SHA-256.
func (service *Service) MakePairingCode(ctx context.Context, name string) (string, time.Time, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", time.Time{}, ErrNoNodeName
	}
	known := service.enrolment
	known.mutex.Lock()
	defer known.mutex.Unlock()
	if err := service.loadEnrolmentLocked(ctx); err != nil {
		return "", time.Time{}, err
	}
	code, err := known.newAdminCode()
	if err != nil {
		return "", time.Time{}, fmt.Errorf("make a pairing code: %w", err)
	}
	now := service.clock.Now()
	pending := pendingCode{hash: hashAdminCode(code), expiresAt: now.Add(PairingCodeLifetime)}
	err = service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return queries.SetNodePairingCode(ctx, sqlcgen.SetNodePairingCodeParams{
			Name: name, CodeSha256: pending.hash[:], MadeAtMs: now.UnixMilli(),
			ExpiresAtMs: pending.expiresAt.UnixMilli(),
		})
	})
	if err != nil {
		return "", time.Time{}, fmt.Errorf("keep the pairing code of node %q: %w", name, err)
	}
	known.codes[name] = pending
	service.logger.InfoContext(ctx, "an admin made a pairing code for a node",
		slogx.EventKey, "nodePairingCodeMade", "nodeName", name, "expiresAt", pending.expiresAt)
	return code, pending.expiresAt, nil
}

// KeepLocalPairingCode makes the code a node on the core's own machine trades for its secret, whatever
// its name, and hands it to keep, which keeps it where only such a node reads it
// (nodeproto.LocalPairingCodeSuffix); a fresh one is made and kept after each trade, so the local node
// enrols with no step of an admin's.
func (service *Service) KeepLocalPairingCode(keep func(code string) error) error {
	known := service.enrolment
	known.mutex.Lock()
	defer known.mutex.Unlock()
	known.keepLocal = keep
	return service.renewLocalCodeLocked()
}

// renewLocalCodeLocked makes and keeps a fresh local code, if one is kept. Locked by its caller.
func (service *Service) renewLocalCodeLocked() error {
	known := service.enrolment
	known.localCode = nil
	if known.keepLocal == nil {
		return nil
	}
	code, err := known.newSecret()
	if err != nil {
		return fmt.Errorf("make the local pairing code: %w", err)
	}
	if err := known.keepLocal(code); err != nil {
		return fmt.Errorf("keep the local pairing code: %w", err)
	}
	hash := sha256.Sum256([]byte(code))
	known.localCode = &hash
	return nil
}

// RefusedAttempts are the attempts to speak on the node channel the core refused since it started,
// the latest first (D894 §1).
func (service *Service) RefusedAttempts() []RefusedAttempt {
	known := service.enrolment
	known.mutex.Lock()
	defer known.mutex.Unlock()
	refused := slices.Clone(known.refused)
	slices.SortFunc(refused, func(first, second RefusedAttempt) int { return second.LastAt.Compare(first.LastAt) })
	return refused
}

// admit enrols the node a hello or locked report names when it proves itself: by its secret, or by a
// pairing code it trades for one, returned for the reply. One that does neither is answered 401 and
// recorded, and admit is false.
func (service *Service) admit(
	ctx context.Context, writer http.ResponseWriter, request *http.Request, name, code string,
) (sqlcgen.GetLiveNodeByNameRow, string, bool) {
	known := service.enrolment
	known.mutex.Lock()
	defer known.mutex.Unlock()
	if err := service.loadEnrolmentLocked(ctx); err != nil {
		service.fail(ctx, writer, "read who may speak", err)
		return sqlcgen.GetLiveNodeByNameRow{}, "", false
	}
	why := RefusedNoSecret
	if bearer, carried := bearerOf(request); carried {
		secret, isKnown := known.secrets[sha256.Sum256([]byte(bearer))]
		switch {
		case isKnown && secret.name == name:
			node, err := enrol(ctx, service.database, service.clock, name)
			if err != nil {
				service.fail(ctx, writer, "enrol the node", err)
				return node, "", false
			}
			return node, "", true
		case isKnown:
			why = RefusedAnotherNodesSecret
		default:
			why = RefusedUnknownSecret
		}
	}
	if code != "" {
		traded, err := service.tradeLocked(ctx, name, code)
		if err != nil {
			service.fail(ctx, writer, "trade the node's pairing code", err)
			return sqlcgen.GetLiveNodeByNameRow{}, "", false
		}
		if traded != nil {
			return traded.node, traded.secret, true
		}
		why = RefusedUnknownCode
	}
	service.refuseLocked(ctx, writer, request, name, why)
	return sqlcgen.GetLiveNodeByNameRow{}, "", false
}

// enrolled is a node that traded its pairing code, and the secret it was given.
type enrolled struct {
	node   sqlcgen.GetLiveNodeByNameRow
	secret string
}

// whoseCodeLocked says whether code is the core's local one or the admin's live one for name. Locked
// by its caller.
func (service *Service) whoseCodeLocked(name, code string) (isLocal, isAdmins bool) {
	known := service.enrolment
	if known.localCode != nil && subtle.ConstantTimeCompare(hashOf(code), known.localCode[:]) == 1 {
		return true, false
	}
	pending, isPending := known.codes[name]
	return false, isPending && service.clock.Now().Before(pending.expiresAt) &&
		subtle.ConstantTimeCompare(hashOfAdminCode(code), pending.hash[:]) == 1
}

// tradeLocked trades code, the local one or an admin's for name, for a fresh secret of the node of
// that name, enrolling it; nil when the code is neither. Locked by its caller.
func (service *Service) tradeLocked(ctx context.Context, name, code string) (*enrolled, error) {
	known := service.enrolment
	isLocal, isAdmins := service.whoseCodeLocked(name, code)
	if !isLocal && !isAdmins {
		return nil, nil //nolint:nilnil // a code that is neither trades nothing, and is no error
	}
	node, err := enrol(ctx, service.database, service.clock, name)
	if err != nil {
		return nil, err
	}
	secret, err := known.newSecret()
	if err != nil {
		return nil, fmt.Errorf("make the node's secret: %w", err)
	}
	hash := sha256.Sum256([]byte(secret))
	err = service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if setErr := queries.SetNodeSecret(ctx, sqlcgen.SetNodeSecretParams{
			SecretSha256: hash[:], ID: node.ID,
		}); setErr != nil {
			return setErr
		}
		if isAdmins {
			return queries.DeleteNodePairingCode(ctx, name)
		}
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("keep the secret of node %d: %w", node.ID, err)
	}
	service.forgetSecretLocked(node.ID)
	known.secrets[hash] = knownSecret{nodeID: node.ID, name: node.Name}
	if isAdmins {
		delete(known.codes, name)
	}
	how := "an admin's"
	if isLocal {
		how = "the local"
		if err := service.renewLocalCodeLocked(); err != nil {
			service.logger.ErrorContext(ctx, "could not keep a fresh local pairing code: a local node without "+
				"its secret is refused until the core starts again",
				slogx.EventKey, "localPairingCodeUnkept", "err", err)
		}
	}
	service.logger.InfoContext(ctx, "a node traded its pairing code for its secret",
		slogx.EventKey, "nodeEnrolled", "nodeName", name, "nodeId", node.ID, "tradedCode", how)
	return &enrolled{node: node, secret: secret}, nil
}

// forgetSecretLocked forgets the secret of the node, as it is given another or removed. Locked by its
// caller.
func (service *Service) forgetSecretLocked(nodeID int64) {
	for hash, secret := range service.enrolment.secrets {
		if secret.nodeID == nodeID {
			delete(service.enrolment.secrets, hash)
		}
	}
}

// forgetSecret forgets the secret of a removed node: its name enrols a new node, by a new code.
func (service *Service) forgetSecret(nodeID int64) {
	service.enrolment.mutex.Lock()
	defer service.enrolment.mutex.Unlock()
	service.forgetSecretLocked(nodeID)
}

// authenticated serves next only a request carrying a known node's secret, whose NodeIDHeader, when it
// names one, is that node's; every other it answers 401 and records.
func (service *Service) authenticated(next http.Handler) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		ctx := request.Context()
		known := service.enrolment
		known.mutex.Lock()
		if err := service.loadEnrolmentLocked(ctx); err != nil {
			known.mutex.Unlock()
			service.fail(ctx, writer, "read who may speak", err)
			return
		}
		bearer, carried := bearerOf(request)
		secret, isKnown := known.secrets[sha256.Sum256([]byte(bearer))]
		named, parseErr := strconv.ParseInt(request.Header.Get(NodeIDHeader), 10, 64)
		switch {
		case !carried:
			service.refuseLocked(ctx, writer, request, "", RefusedNoSecret)
		case !isKnown:
			service.refuseLocked(ctx, writer, request, "", RefusedUnknownSecret)
		case parseErr == nil && named != secret.nodeID:
			service.refuseLocked(ctx, writer, request, secret.name, RefusedAnotherNodesSecret)
		default:
			known.mutex.Unlock()
			next.ServeHTTP(writer, request)
			return
		}
		known.mutex.Unlock()
	})
}

// refuseLocked answers a request that did not prove its node 401 and records it, logging the first of
// each node, reason and path. Locked by its caller.
func (service *Service) refuseLocked(
	ctx context.Context, writer http.ResponseWriter, request *http.Request, name, why string,
) {
	known := service.enrolment
	now := service.clock.Now()
	path := request.URL.Path
	index := slices.IndexFunc(known.refused, func(attempt RefusedAttempt) bool {
		return attempt.NodeName == name && attempt.Why == why && attempt.Path == path
	})
	if index >= 0 {
		known.refused[index].Count++
		known.refused[index].LastAt = now
	} else {
		if len(known.refused) == refusedAttemptsKept {
			oldest := 0
			for i, attempt := range known.refused {
				if attempt.LastAt.Before(known.refused[oldest].LastAt) {
					oldest = i
				}
			}
			known.refused = slices.Delete(known.refused, oldest, oldest+1)
		}
		known.refused = append(known.refused, RefusedAttempt{
			NodeName: name, Why: why, Path: path, Count: 1, FirstAt: now, LastAt: now,
		})
		service.logger.WarnContext(ctx, "refused a node that did not prove itself with its secret or a pairing code",
			slogx.EventKey, "nodeRefused", "nodeName", name, "why", why, "path", path)
	}
	http.Error(writer, "the core does not know this node's secret ("+why+"): enrol it with a pairing code",
		http.StatusUnauthorized)
}

// bearerOf is the secret a request carries, and whether it carries one.
func bearerOf(request *http.Request) (string, bool) {
	secret, carried := strings.CutPrefix(request.Header.Get(nodeproto.HeaderAuthorization), nodeproto.BearerPrefix)
	return secret, carried && secret != ""
}

func hashOf(code string) []byte {
	hash := sha256.Sum256([]byte(code))
	return hash[:]
}

// hashAdminCode is the SHA-256 of an admin's code as it is made, in its one canonical form.
func hashAdminCode(code string) [sha256.Size]byte {
	return [sha256.Size]byte(hashOfAdminCode(code))
}

// hashOfAdminCode is the SHA-256 of a typed admin's code in its canonical form, as safe32code reads
// it, so case and the confusables do not matter; nil for one it cannot read.
func hashOfAdminCode(typed string) []byte {
	canonical, err := safe32code.Read(typed, safe32code.DeviceLength)
	if err != nil {
		return nil
	}
	return hashOf(canonical)
}
