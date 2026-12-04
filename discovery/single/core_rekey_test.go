// SPDX-License-Identifier: AGPL-3.0-or-later

package single_test

import (
	"context"
	"crypto/rand"
	"errors"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/addressdoc"
	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/discovery/single"
	"github.com/kstenerud/orpheum/discovery/trust"
	"github.com/kstenerud/orpheum/discovery/trust/trusttest"
	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/identity"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// rekeyStage is a core enrolled with, and claimed by, a single-target discovery, whose handler a test
// may stand in front of.
type rekeyStage struct {
	core   *discovery.Service
	held   *single.Discovery
	files  *memoryFiles
	store  single.FileStore
	before http.HandlerFunc
	// keyChanges counts the core's OnKeyChanged calls.
	keyChanges atomic.Int32
	clock      *clocktest.Fake
	logs       *testutil.Log
}

func newRekeyStage(t *testing.T) *rekeyStage {
	t.Helper()
	built := &rekeyStage{
		files: &memoryFiles{files: map[string][]byte{}}, logs: &testutil.Log{},
		clock: clocktest.NewFake(time.Date(2026, 12, 4, 20, 0, 0, 0, time.UTC)),
	}
	discoveryNow := built.clock.Now()
	var handler http.Handler
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if built.before != nil && request.URL.Path == discoveryproto.PathRekey {
			built.before(writer, request)
			return
		}
		handler.ServeHTTP(writer, request)
	}))
	t.Cleanup(server.Close)
	published := t.TempDir()
	discoveryID := publishDiscovery(t, published, addressdoc.Document{
		RootVersion: 1, Sequence: 1, Issued: trusttest.Issued(), Expires: trusttest.Issued().Add(365 * 24 * time.Hour),
		Name: "Home", Issuer: server.URL, CoreAPI: server.URL, ClientAPI: server.URL + "/client",
		LoaderOrigin: server.URL, ClientOrigins: "http://" + addressdoc.CorePlace + ".localhost:8443",
	})
	built.store = single.FileStore{Path: filepath.Join(t.TempDir(), "discovery.json")}
	logs := built.logs
	held, err := single.New(single.Parts{
		Identity: discoveryID, Published: published, Zone: "home.example", Store: built.store,
		Now: func() time.Time { return discoveryNow }, Random: rand.Reader,
		Logger: slog.New(slog.NewTextHandler(logs, nil)),
	})
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle(trust.WellKnownPrefix, held.WellKnownHandler())
	mux.Handle("/client/", http.StripPrefix("/client", held.ClientHandler()))
	mux.Handle("/", held.Handler())
	handler = mux
	built.core = built.coreOn(t, built.files)
	status, err := built.core.Connect(t.Context(), server.URL, discoveryID)
	if err != nil {
		t.Fatal(err)
	}
	if err = held.Claim(status.ClaimCode); err != nil {
		t.Fatal(err)
	}
	built.held = held
	return built
}

// coreOn is a core whose files are files: the stage's own, or a copy of them.
func (built *rekeyStage) coreOn(t *testing.T, files *memoryFiles) *discovery.Service {
	t.Helper()
	key, err := identity.LoadOrMake(files, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	core, err := discovery.New(discovery.Parts{
		Files: files, Key: key, HTTP: &http.Client{}, Clock: built.clock,
		Logger: slog.New(slog.NewTextHandler(built.logs, nil)), Version: "v0.2.0", APIMajor: 1,
		Random: rand.Reader, Settings: quickRetries{},
		OnKeyChanged: func(context.Context) { built.keyChanges.Add(1) },
	})
	if err != nil {
		t.Fatal(err)
	}
	return core
}

// copiedFiles is a copy of the core's files as they stand: its key, its chain, its discovery.
func (built *rekeyStage) copiedFiles() *memoryFiles {
	built.files.mutex.Lock()
	defer built.files.mutex.Unlock()
	copied := &memoryFiles{files: map[string][]byte{}}
	maps.Copy(copied.files, built.files.files)
	return copied
}

// keyFile is the key identity.key holds.
func (built *rekeyStage) keyFile(t *testing.T) proof.Key {
	t.Helper()
	contents, err := built.files.ReadPersistentFile(identity.KeyFileName)
	if err != nil {
		t.Fatal(err)
	}
	key, err := identity.ParseKeyFile(contents)
	if err != nil {
		t.Fatal(err)
	}
	return key.Public()
}

// heldKey is the key the discovery binds the core's id to.
func (built *rekeyStage) heldKey(t *testing.T) proof.Key {
	t.Helper()
	record, err := built.store.Read()
	if err != nil || record.Core == nil {
		t.Fatalf("the discovery's record: %+v, %v", record, err)
	}
	key, err := proof.ParseKey(record.Core.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	return key
}

// The core's re-key moves it, at the discovery and at home, to the new key: its id is kept, the
// System page's fingerprint is the new key's, and its next session opens under it (D617 §6.4).
func TestCore_ARekeyMovesTheCoreToItsNewKey(t *testing.T) {
	t.Parallel()
	built := newRekeyStage(t)
	old := built.keyFile(t)
	coreID := built.core.Status().CoreID
	if err := built.core.Rekey(t.Context()); err != nil {
		t.Fatal(err)
	}
	moved := built.keyFile(t)
	if moved.Equal(old) || !built.heldKey(t).Equal(moved) {
		t.Fatal("the core and its discovery do not both hold the new key")
	}
	status := built.core.Status()
	if status.CoreID != coreID || status.Fingerprint != proof.Fingerprint(moved) {
		t.Errorf("after the re-key the core is %s, fingerprint %s", status.CoreID, status.Fingerprint)
	}
	if _, isPending := built.files.files[identity.PendingKeyFileName]; isPending {
		t.Error("the pending key is still kept after the change")
	}
	if told := built.keyChanges.Load(); told != 1 {
		t.Errorf("the core told of its change of key %d times; want once, to renew what the old made (D618 §2)",
			told)
	}
}

// A discovery older than re-keying answers 404: the core keeps its key, drops the pending one, and
// says why; a call that fails on the way keeps the pending key for the next try (D617 §6.4 step 5).
func TestCore_ADiscoveryThatTakesNoRekeyLeavesTheCoreItsKey(t *testing.T) {
	t.Parallel()
	built := newRekeyStage(t)
	old := built.keyFile(t)
	built.before = func(writer http.ResponseWriter, _ *http.Request) {
		http.Error(writer, "busy", http.StatusServiceUnavailable)
	}
	if err := built.core.Rekey(t.Context()); err == nil {
		t.Fatal("a re-key the discovery failed succeeded")
	}
	if _, isPending := built.files.files[identity.PendingKeyFileName]; !isPending || !built.keyFile(t).Equal(old) {
		t.Fatal("a failed call dropped the pending key, or changed identity.key")
	}
	built.before = http.NotFound
	if err := built.core.Rekey(t.Context()); !errors.Is(err, discovery.ErrRekeyNotServed) {
		t.Fatalf("a re-key a discovery does not serve: %v, want ErrRekeyNotServed", err)
	}
	if _, isPending := built.files.files[identity.PendingKeyFileName]; isPending {
		t.Error("the pending key is kept after a discovery that takes no re-key")
	}
	if !built.keyFile(t).Equal(old) || !built.heldKey(t).Equal(old) ||
		built.core.Status().Fingerprint != proof.Fingerprint(old) {
		t.Error("a discovery that takes no re-key changed the core's key")
	}
	if told := built.keyChanges.Load(); told != 0 {
		t.Errorf("a change not taken was told %d times; want none", told)
	}
}

// A core stopped after its discovery took the new key, before the core kept it, opens its next session
// under the pending key and completes the change, rather than standing refused under the old.
func TestCore_ARekeyTheCoreStoppedInIsCompletedByItsNextSession(t *testing.T) {
	t.Parallel()
	built := newRekeyStage(t)
	// The discovery takes the change, but its answer never reaches the core.
	built.before = func(writer http.ResponseWriter, request *http.Request) {
		built.held.Handler().ServeHTTP(httptest.NewRecorder(), request)
		http.Error(writer, "lost", http.StatusBadGateway)
	}
	if err := built.core.Rekey(t.Context()); err == nil {
		t.Fatal("a re-key whose answer was lost succeeded")
	}
	contents := built.files.files[identity.PendingKeyFileName]
	pending, err := identity.ParseKeyFile(contents)
	if err != nil {
		t.Fatal(err)
	}
	if !built.heldKey(t).Equal(pending.Public()) {
		t.Fatal("the discovery did not take the change")
	}
	built.before = nil
	if err = built.core.Rekey(t.Context()); err != nil {
		t.Fatalf("the next re-key, after the lost answer: %v", err)
	}
	rekeys, err := identity.LoadRekeys(built.files)
	if err != nil || len(rekeys.Chain) != 1 || rekeys.Pending != nil || !built.keyFile(t).Equal(pending.Public()) {
		t.Errorf("after completing the stopped change: %d changes, pending %v, %v", len(rekeys.Chain),
			rekeys.Pending != nil, err)
	}
}

// A copy of the core's key changes the key at the discovery first: the core's own change is refused
// as a second from the same old key, and the core says so, with the time it found it, rather than
// only logging the refusal (D618 §3).
func TestCore_AChangeOfKeyRefusedAsASecondFromTheSameKeyIsSaid(t *testing.T) {
	t.Parallel()
	built := newRekeyStage(t)
	copied := built.coreOn(t, built.copiedFiles())
	// The core's first try opens its session and is lost on the way, so its next sends the same change.
	built.before = func(writer http.ResponseWriter, _ *http.Request) {
		http.Error(writer, "busy", http.StatusServiceUnavailable)
	}
	if err := built.core.Rekey(t.Context()); err == nil {
		t.Fatal("a re-key the discovery failed succeeded")
	}
	built.before = nil
	if found := built.core.Status().RekeyEquivocatedAt; !found.IsZero() {
		t.Fatalf("a change lost on the way was found an equivocation at %v", found)
	}
	if err := copied.Rekey(t.Context()); err != nil {
		t.Fatalf("the copy's change of key: %v", err)
	}
	if err := built.core.Rekey(t.Context()); err == nil {
		t.Fatal("a change from a key the copy already changed was taken")
	}
	if found := built.core.Status().RekeyEquivocatedAt; !found.Equal(built.clock.Now()) {
		t.Errorf("the core's change refused as a second from its key: found at %v, want now", found)
	}
}

// A core restarted after a copy of its key changed it at the discovery is refused its session, and
// says the key was changed by a change not made here (D618 §3).
func TestCore_ACoreRefusedItsSessionAfterACopyChangedItsKeySaysSo(t *testing.T) {
	t.Parallel()
	built := newRekeyStage(t)
	copied := built.coreOn(t, built.copiedFiles())
	if err := copied.Rekey(t.Context()); err != nil {
		t.Fatalf("the copy's change of key: %v", err)
	}
	restarted := built.coreOn(t, built.files)
	if err := restarted.Rekey(t.Context()); err == nil {
		t.Fatal("a core whose key a copy changed opened a session under it")
	}
	if found := restarted.Status().RekeyEquivocatedAt; !found.Equal(built.clock.Now()) {
		t.Errorf("the core refused its session after a copy changed its key: found at %v, want now", found)
	}
}
