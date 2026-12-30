// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// held is what the service answers who is asking from (D891 §2): every session, live or ended and not
// yet deleted, every live person with their role, and every role's live libraries. A server has at
// most a hundred people (D891 §1), so it is held whole: read at the first request, and read again
// after each write the service makes (write), each write of another package's that changes it
// (LibrariesChanged), each write from outside the server (FollowOutsideWrites) and each request that
// needs an administrator (AuthenticateFromDatabase, D893). No other request reads the database to
// learn its principal.
type held struct {
	sessions map[[sha256.Size]byte]heldSession
	people   map[int64]heldPerson
	// libraries are each role's live libraries, by its id: a role with none is absent.
	libraries map[int64][]int64
}

// heldSession is a session grant as the database holds it. Whether it is live is judged against the
// clock at each request (isLiveAt), never when it was read.
type heldSession struct {
	userID       *int64
	scope        string
	issuedAtMs   int64
	expiresAtMs  *int64
	lastUsedAtMs *int64
	revokedAtMs  *int64
	deviceID     *int64
}

// isLiveAt is whether the grant is neither revoked nor expired at nowMs: GetLiveGrant's test.
func (session heldSession) isLiveAt(nowMs int64) bool {
	return session.revokedAtMs == nil && (session.expiresAtMs == nil || *session.expiresAtMs > nowMs)
}

// heldPerson is a live person and their role.
type heldPerson struct {
	name         string
	roleID       int64
	roleName     string
	capabilities string
}

// reachOf is a held person's reach: every library when their role administers, else the live
// libraries it lists.
func (memory *held) reachOf(person heldPerson) Reach {
	if slices.Contains(strings.Split(person.capabilities, ","), capabilityAdminister) {
		return EveryLibrary()
	}
	return LibrariesOnly(memory.libraries[person.roleID]...)
}

// principals holds what Authenticate answers from. The lock is held across a read of the database, so
// a read begun before a write's commit cannot replace the one after it (settings.Service's pattern).
type principals struct {
	mutex sync.RWMutex
	held  *held // guarded by mutex; nil until read, and after a read that failed
}

// heldNow is what is held, reading it first when nothing is.
func (service *Service) heldNow(ctx context.Context) (*held, error) {
	service.principals.mutex.RLock()
	memory := service.principals.held
	service.principals.mutex.RUnlock()
	if memory != nil {
		return memory, nil
	}
	service.principals.mutex.Lock()
	defer service.principals.mutex.Unlock()
	if service.principals.held == nil {
		if err := service.readHeldLocked(ctx); err != nil {
			return nil, err
		}
	}
	return service.principals.held, nil
}

// readHeldAgain reads what is held again after a write, its transaction ended, committed or not. A
// read that fails leaves nothing held, so the next request reads it: memory is never stale, only
// absent.
func (service *Service) readHeldAgain(ctx context.Context) {
	service.principals.mutex.Lock()
	defer service.principals.mutex.Unlock()
	//nolint:errcheck // a failed read leaves nothing held, and the next request reads again and says why
	_ = service.readHeldLocked(context.WithoutCancel(ctx))
}

// readHeldLocked reads the sessions, the people and the roles' libraries in one read transaction;
// the caller holds the lock for writing.
func (service *Service) readHeldLocked(ctx context.Context) error {
	service.principals.held = nil
	memory := &held{
		sessions: map[[sha256.Size]byte]heldSession{}, people: map[int64]heldPerson{},
		libraries: map[int64][]int64{},
	}
	err := service.database.ReadTx(ctx, func(queries *sqlcgen.Queries) error {
		sessions, err := queries.ListSessionGrants(ctx)
		if err != nil {
			return fmt.Errorf("list the sessions: %w", err)
		}
		for _, session := range sessions {
			if len(session.SecretSha256) != sha256.Size {
				continue // never a token's hash, so no token finds it
			}
			memory.sessions[[sha256.Size]byte(session.SecretSha256)] = heldSession{
				userID: session.UserID, scope: session.Scope, issuedAtMs: session.IssuedAtMs,
				expiresAtMs: session.ExpiresAtMs, lastUsedAtMs: session.LastUsedAtMs,
				revokedAtMs: session.RevokedAtMs, deviceID: session.DeviceID,
			}
		}
		people, err := queries.ListLivePeopleWithRoles(ctx)
		if err != nil {
			return fmt.Errorf("list the people: %w", err)
		}
		for _, person := range people {
			memory.people[person.ID] = heldPerson{
				name: person.Name, roleID: person.RoleID, roleName: person.RoleName, capabilities: person.Capabilities,
			}
		}
		libraries, err := queries.ListRoleLibraries(ctx)
		if err != nil {
			return fmt.Errorf("list the roles' libraries: %w", err)
		}
		for _, library := range libraries {
			memory.libraries[library.RoleID] = append(memory.libraries[library.RoleID], library.LibraryID)
		}
		return nil
	})
	if err != nil {
		return err
	}
	service.principals.held = memory
	return nil
}

// write runs change in one write transaction and then reads what is held again, so memory and the
// database change together (D891 §2). Every write of the service goes through it.
func (service *Service) write(ctx context.Context, change func(queries *sqlcgen.Queries) error) error {
	defer service.readHeldAgain(ctx)
	return service.database.Write(ctx, change)
}

// LibrariesChanged reads what is held again after a write outside this package changed what a role
// reaches: a role's reach leaves out a deleted library, whose rows the role keeps
// (ListRoleLibraries). The library package's deletion calls it once committed (library.Retirement's
// Reaches), the one such write the server makes; a test that gives a role a library straight in the
// database calls it too.
func (service *Service) LibrariesChanged(ctx context.Context) {
	service.readHeldAgain(ctx)
}

// OutsideWritesEvery is how often FollowOutsideWrites looks for a write from outside the server: a bound
// on how long a command beside it, orpheum reset-admin among them, waits to be seen (D893 §1).
const OutsideWritesEvery = time.Second

// FollowOutsideWrites looks at each tick for a commit to the database from a connection other than the
// server's writer (store.Database.DataVersion), and at one reads what is held again, until ctx ends
// (D893 §1). The server's own writes never move the count: write reads them already. A tick that
// panics is logged and the next goes on; a look that fails is said once a minute while it lasts, and
// what is held stays as it was. Once it has the count it compares with, it reads what is held again: a
// write from outside between the server's first read and that count moves nothing it compares, and
// would otherwise wait for the server's next write of its own to be seen.
func (service *Service) FollowOutsideWrites(ctx context.Context, tick <-chan time.Time, logger *slog.Logger) {
	var seen int64
	isSeen := false
	var failing slogx.Failing
	if version, err := service.database.DataVersion(ctx); err == nil {
		seen, isSeen = version, true
	}
	service.readHeldAgain(ctx)
	for {
		var tickedAt time.Time
		select {
		case <-ctx.Done():
			return
		case tickedAt = <-tick:
		}
		guard.Run(ctx, logger, "outsideWrites", func() {
			version, err := service.database.DataVersion(ctx)
			if err != nil {
				if isSaid, lasting := failing.Fail(tickedAt); isSaid {
					logger.WarnContext(ctx, "could not look for a write from outside the server; who is asking "+
						"stays as last read until a look succeeds",
						append([]any{slogx.EventKey, "outsideWritesLookFailed", "err", err}, lasting...)...)
				}
				return
			}
			if isEnded, lasted := failing.Succeed(tickedAt); isEnded {
				logger.InfoContext(ctx, "writes from outside the server are looked for again",
					append([]any{slogx.EventKey, "outsideWritesLookRecovered"}, lasted...)...)
			}
			if isSeen && version == seen {
				return
			}
			seen, isSeen = version, true
			service.readHeldAgain(ctx)
		})
	}
}

// AuthenticateFromDatabase is Authenticate read from the database as it stands, not from memory: the
// session, the person and their role (D893 §2). A request that needs an administrator asks it, so a
// demoted administrator or an ended sign-in is refused at once, whoever wrote the change. What it
// reads becomes what is held, so memory is corrected by it too. It notes no use: the request's
// Authenticate has.
func (service *Service) AuthenticateFromDatabase(ctx context.Context, token string) (Principal, error) {
	if token == "" {
		return Principal{}, ErrNotAuthenticated
	}
	now := service.clock.Now()
	idleExpiry, err := service.sessionIdleExpiry(ctx)
	if err != nil {
		return Principal{}, err
	}
	service.principals.mutex.Lock()
	err = service.readHeldLocked(ctx)
	memory := service.principals.held
	service.principals.mutex.Unlock()
	if err != nil {
		return Principal{}, fmt.Errorf("look up the session: %w", err)
	}
	return service.heldPrincipal(memory, tokenHash(token), now, idleExpiry)
}

// heldPrincipal is who the session hash belongs to, from memory, or why there is no one: not a
// session, ended, or unused for longer than idleExpiry by the later of its held and its remembered
// use.
func (service *Service) heldPrincipal(
	memory *held, hash []byte, now time.Time, idleExpiry time.Duration,
) (Principal, error) {
	session, found := memory.sessions[[sha256.Size]byte(hash)]
	switch {
	case !found:
		return Principal{}, ErrNotAuthenticated
	case session.revokedAtMs != nil:
		return Principal{}, ErrSessionEnded
	case !session.isLiveAt(now.UnixMilli()):
		return Principal{}, ErrSessionExpired
	case session.userID == nil:
		return Principal{}, ErrNotAuthenticated
	}
	lastUsedAtMs := session.lastUsedAtMs
	if remembered, ok := service.uses.latest(hash); ok && (lastUsedAtMs == nil || remembered > *lastUsedAtMs) {
		lastUsedAtMs = &remembered
	}
	if !isSessionAlive(session.issuedAtMs, lastUsedAtMs, now, idleExpiry) {
		return Principal{}, ErrSessionExpired
	}
	person, found := memory.people[*session.userID]
	if !found {
		// A session whose person is gone is no session: the client is signed out, not told of a
		// missing person.
		return Principal{}, ErrNotAuthenticated
	}
	isDeviceScoped, isGuestReceiver := session.scope == grantScopeDevice, session.scope == grantScopeGuestReceiver
	capabilities := sessionCapabilities(person.capabilities, isDeviceScoped)
	if isGuestReceiver {
		capabilities = []string{}
	}
	return Principal{
		UserID: *session.userID, Name: person.name, Role: Role(person.roleName),
		Capabilities: capabilities,
		// The role's reach, not the session's: a device scope takes away administering, never the
		// libraries an admin's role reaches by it (D292 §4; the production NAS's TV, 2026-10-20, saw none).
		Reach:    memory.reachOf(person),
		DeviceID: ptr.ValueOrZero(session.deviceID), SessionKey: hex.EncodeToString(hash),
		isDeviceScoped: isDeviceScoped, isGuestReceiver: isGuestReceiver,
	}, nil
}
