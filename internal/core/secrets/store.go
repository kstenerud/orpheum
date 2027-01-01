// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"context"
	"errors"
	"fmt"
	"io"
	"slices"
	"sync"
	"unicode/utf8"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// serverScope is every secret's row scope. The table can hold a user's secret too, but none is
// one: the only ones were OpenSubtitles', which D224 §1 made the server's.
const serverScope = "server"

// Name is a secret's name. The set is closed: every secret the server stores is declared in
// Registry, and nothing else can be set.
type Name string

// The secrets of Cut A (D194 §1).
const (
	TMDBAPIKey            Name = "tmdb_api_key" //nolint:gosec // G101: a secret's name, not a credential
	OpenSubtitlesUsername Name = "opensubtitles_username"
	OpenSubtitlesPassword Name = "opensubtitles_password"
	DNSProviderToken      Name = "dns_provider_token"
	TURNSecret            Name = "turn_secret"
	// OwnRelaySecret is the secret a household's own relay made for this core at pairing (D604).
	OwnRelaySecret Name = "own_relay_secret"
	// BackupKeysKey is the key Argon2id made from the password an admin chose for the keys' file beside
	// the backup copies, with its salt and parameters, never the password (D861 §4).
	BackupKeysKey Name = "backup_keys_key"
)

// Definition says what a secret is and whether it shows its last characters: the last
// secretLastCharsShown characters of an API key; a password or username shows none (D194 §3).
type Definition struct {
	Name           Name
	ShowsLastChars bool
	Description    string
	// IsMadeByServer is a secret the server makes and keeps for itself, which no person sets: the
	// settings page does not show it, and the API neither sets nor removes it (the owner, 2026-10-21).
	IsMadeByServer bool
}

// Registry lists every secret, in the order a settings page shows them.
func Registry() []Definition {
	return []Definition{
		{Name: TMDBAPIKey, ShowsLastChars: true, Description: "a TMDB API key used in place of Orpheum's own"},
		{
			Name: DNSProviderToken, ShowsLastChars: true,
			Description: "the DNS provider token for the certificate",
		},
		// The relay is the server's own (D243 §8), which makes the secret at start (turn.EnsureSecret):
		// a person's value would only weaken it, and removing it would refuse every relay until the
		// next start.
		{
			Name: TURNSecret, ShowsLastChars: false, IsMadeByServer: true,
			Description: "the TURN shared secret the server's own voice relay uses",
		},
		// The own relay's secret comes from the relay at pairing (internal/core/ownrelay), never from
		// a person; pairing again replaces it.
		{
			Name: OwnRelaySecret, ShowsLastChars: false, IsMadeByServer: true,
			Description: "the secret the household's own relay made for this server when they were paired",
		},
		// The keys' file's key is set through the backups' password (SetBackupKeysPassword), never as a
		// secret: it is a key, not the password a person types.
		{
			Name: BackupKeysKey, ShowsLastChars: false, IsMadeByServer: true,
			Description: "the key the backup copies' keys' file is sealed by, made from the password an admin chose",
		},
		{
			Name: OpenSubtitlesUsername, ShowsLastChars: false,
			Description: "the OpenSubtitles username every person's subtitle downloads use (D224); " +
				"optional, it raises the day's downloads (D917)",
		},
		{Name: OpenSubtitlesPassword, ShowsLastChars: false, Description: "the password of that OpenSubtitles account"},
	}
}

// Lookup finds a secret's definition by name.
func Lookup(name Name) (Definition, bool) {
	for _, definition := range Registry() {
		if definition.Name == name {
			return definition, true
		}
	}
	return Definition{}, false
}

var (
	// ErrUnknownSecret is returned for a name that is not in Registry.
	ErrUnknownSecret = errors.New("no such secret")
	// ErrNotSet is returned when a secret has no value.
	ErrNotSet = errors.New("the secret is not set")
	// ErrNeedsReentry is returned when a secret was sealed under a key this server no longer has,
	// as after a restore without secret.key. It is not an error to show; it is a state (D194 §4).
	ErrNeedsReentry = errors.New("the secret needs re-entering: it was sealed under a different secret.key")
)

// Status is what may be shown about a secret: never its value (D194 §5).
type Status struct {
	Name         Name
	IsSet        bool
	LastChars    string
	SetByUserID  *int64
	SetAt        int64
	NeedsReentry bool
}

// Settings is where the store reads secretLastCharsShown, how many last characters are shown (D200).
type Settings interface {
	Int(ctx context.Context, key settings.Key) (int64, error)
}

// Store seals, opens and reports sealed secrets. It is the only reader or writer of the secret
// table (forbidigo [sealed-secret]).
type Store struct {
	database *store.Database
	key      Key
	clock    clock.Clock
	random   io.Reader
	settings Settings

	mutex     sync.Mutex
	onChanges []func(ctx context.Context, name Name) // guarded by mutex
}

// OnChange adds what runs after a secret is set or cleared, with its name: a provider whose key
// changed tries it again (D231 §5).
func (secrets *Store) OnChange(onChange func(ctx context.Context, name Name)) {
	secrets.mutex.Lock()
	defer secrets.mutex.Unlock()
	secrets.onChanges = append(secrets.onChanges, onChange)
}

// changed tells every OnChange that a secret changed.
func (secrets *Store) changed(ctx context.Context, name Name) {
	secrets.mutex.Lock()
	onChanges := slices.Clone(secrets.onChanges)
	secrets.mutex.Unlock()
	for _, onChange := range onChanges {
		onChange(ctx, name)
	}
}

// NewStore returns a Store that seals new secrets with key.
func NewStore(database *store.Database, key Key, clockSource clock.Clock, random io.Reader, config Settings) *Store {
	return &Store{database: database, key: key, clock: clockSource, random: random, settings: config}
}

// Set seals value and stores it, replacing any old value.
func (secrets *Store) Set(ctx context.Context, name Name, value Value, setByUserID *int64) error {
	definition, err := knownDefinition(name)
	if err != nil {
		return err
	}
	if value.IsZero() {
		return fmt.Errorf("set %s: an empty secret; clear it instead", name)
	}
	nonce, sealed, err := secrets.key.seal(secrets.random, []byte(value.Reveal()), associatedData(name))
	if err != nil {
		return fmt.Errorf("set %s: %w", name, err)
	}
	var lastChars *string
	if definition.ShowsLastChars {
		lastCharsShown, readErr := secrets.settings.Int(ctx, settings.SecretLastCharsShown)
		if readErr != nil {
			return readErr
		}
		lastChars = lastCharsOf(value.Reveal(), lastCharsShown)
	}
	err = secrets.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return queries.UpsertSealedSecret(ctx, sqlcgen.UpsertSealedSecretParams{
			Scope:       serverScope,
			Name:        string(name),
			KeyID:       secrets.key.ID(),
			Nonce:       nonce,
			Ciphertext:  sealed,
			LastChars:   lastChars,
			SetByUserID: setByUserID,
			SetAtMs:     secrets.clock.Now().UnixMilli(),
		})
	})
	if err != nil {
		return err
	}
	secrets.changed(ctx, name)
	return nil
}

// Open returns a secret's value for the client that must present it. A secret sealed under
// another key returns ErrNeedsReentry.
func (secrets *Store) Open(ctx context.Context, name Name) (Value, error) {
	if _, err := knownDefinition(name); err != nil {
		return Value{}, err
	}
	row, err := store.OrNotFound(secrets.database.Read().GetSealedSecret(ctx, sqlcgen.GetSealedSecretParams{
		Scope: serverScope, Name: string(name),
	}))
	if errors.Is(err, store.ErrNotFound) {
		return Value{}, fmt.Errorf("%s: %w", name, ErrNotSet)
	}
	if err != nil {
		return Value{}, fmt.Errorf("read %s: %w", name, err)
	}
	if row.KeyID != secrets.key.ID() {
		return Value{}, fmt.Errorf("%s: %w", name, ErrNeedsReentry)
	}
	plain, err := secrets.key.open(row.Nonce, row.Ciphertext, associatedData(name))
	if err != nil {
		// The key matches but the row does not: it was copied from another row or altered.
		return Value{}, fmt.Errorf("%s: %w (the sealed value does not belong to this row)", name, ErrNeedsReentry)
	}
	return NewValue(string(plain)), nil
}

// Clear removes a secret's value; clearing one that is not set is not an error.
func (secrets *Store) Clear(ctx context.Context, name Name) error {
	if _, err := knownDefinition(name); err != nil {
		return err
	}
	err := secrets.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return queries.DeleteSealedSecret(ctx, sqlcgen.DeleteSealedSecretParams{Scope: serverScope, Name: string(name)})
	})
	if err != nil {
		return err
	}
	secrets.changed(ctx, name)
	return nil
}

// Statuses reports every secret, set or not.
func (secrets *Store) Statuses(ctx context.Context) ([]Status, error) {
	rows, err := secrets.database.Read().ListSealedSecretsInScope(ctx, sqlcgen.ListSealedSecretsInScopeParams{
		Scope: serverScope,
	})
	if err != nil {
		return nil, fmt.Errorf("list secrets: %w", err)
	}
	storedByName := map[string]sqlcgen.ListSealedSecretsInScopeRow{}
	for _, row := range rows {
		storedByName[row.Name] = row
	}
	statuses := []Status{}
	for _, definition := range Registry() {
		status := Status{Name: definition.Name}
		if row, isSet := storedByName[string(definition.Name)]; isSet {
			status.IsSet = true
			status.SetByUserID, status.SetAt = row.SetByUserID, row.SetAtMs
			status.NeedsReentry = row.KeyID != secrets.key.ID()
			status.LastChars = ptr.ValueOrZero(row.LastChars)
		}
		statuses = append(statuses, status)
	}
	return statuses, nil
}

// NeedingReentry lists every stored secret sealed under a key this server does
// not have: what doctor and the settings page report after a restore without secret.key. One the
// server makes for itself is left out: it makes it again at its next start, and no person can.
func (secrets *Store) NeedingReentry(ctx context.Context) ([]Status, error) {
	rows, err := secrets.database.Read().ListAllSealedSecrets(ctx)
	if err != nil {
		return nil, fmt.Errorf("list secrets: %w", err)
	}
	needing := []Status{}
	for _, row := range rows {
		if definition, known := Lookup(Name(row.Name)); known && definition.IsMadeByServer {
			continue
		}
		if row.KeyID != secrets.key.ID() {
			needing = append(needing, Status{
				Name: Name(row.Name), IsSet: true, NeedsReentry: true,
			})
		}
	}
	return needing, nil
}

// knownDefinition is a name's definition; it refuses a name that is not in Registry.
func knownDefinition(name Name) (Definition, error) {
	definition, known := Lookup(name)
	if !known {
		return Definition{}, fmt.Errorf("%q: %w", name, ErrUnknownSecret)
	}
	return definition, nil
}

// associatedData binds a ciphertext to its row's identity, so a sealed value copied into another
// row fails to open (D194 §3). It is the row's scope, user and name, as when a user's secret was
// possible: the server's scope with no user is "server", "0", so values sealed then still open.
func associatedData(name Name) []byte {
	return []byte(serverScope + "\x000\x00" + string(name))
}

// lastCharsOf is the last lastCharsShown characters of an API key, or nothing when the key is too
// short for them to leave most of it hidden, or lastCharsShown is zero.
func lastCharsOf(text string, lastCharsShown int64) *string {
	if lastCharsShown <= 0 || int64(utf8.RuneCountInString(text)) < 3*lastCharsShown {
		return nil
	}
	runes := []rune(text)
	lastChars := string(runes[int64(len(runes))-lastCharsShown:])
	return &lastChars
}
