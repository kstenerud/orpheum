// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"maps"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/platform/unixsocket"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// unreachableURL is where tests that fake no provider (TMDB, OpenSubtitles) send it: a closed port
// on loopback, so a call that escapes fails on this machine and never reaches the network
// (standards/testing.md).
const unreachableURL = "http://127.0.0.1:9"

func TestMain(m *testing.M) {
	// The node under test starts FFmpeg through this binary, as the real one does through orpheum.
	if status, isShim := shimIfAsked(os.Args, os.Stderr); isShim {
		os.Exit(status)
	}
	api.UseErrorShape()
	m.Run()
}

// signallingHandler writes JSON records to a buffer and closes a channel when a record carrying
// slogx.EventKey with a given value is logged, so a test waits for eventReady instead of sleeping.
// It waits by the event alone, as testutil.Log.AwaitEvent does, never by the message, so rewording a
// message does not break a wait (test architecture review, 2026-10-26, finding 12).
type signallingHandler struct {
	slog.Handler
	mutex   *sync.Mutex
	buffer  *bytes.Buffer
	signals map[string]chan struct{}
}

func (handler signallingHandler) Handle(ctx context.Context, record slog.Record) error {
	handler.mutex.Lock()
	defer handler.mutex.Unlock()
	record.Attrs(func(attr slog.Attr) bool {
		if attr.Key != slogx.EventKey {
			return true
		}
		if signal, isAwaited := handler.signals[attr.Value.String()]; isAwaited {
			close(signal)
			delete(handler.signals, attr.Value.String())
		}
		return true
	})
	return handler.Handler.Handle(ctx, record)
}

func (handler signallingHandler) WithAttrs(attributes []slog.Attr) slog.Handler {
	handler.Handler = handler.Handler.WithAttrs(attributes)
	return handler
}

// couldNotStart is slogx.EventKey's value for a server that could not start; a test waiting for
// anything else fails at it rather than at its wait's limit.
const couldNotStart = eventCouldNotStart

// capturedLog is a debug-level JSON log in memory that can be waited on: signals holds a channel for
// each slogx.EventKey value newCapturedLog was given, closed when a line carrying it is logged.
type capturedLog struct {
	mutex   *sync.Mutex
	buffer  *bytes.Buffer
	signals map[string]chan struct{}
	logger  *slog.Logger
}

func newCapturedLog(events ...string) capturedLog {
	captured := capturedLog{mutex: &sync.Mutex{}, buffer: &bytes.Buffer{}, signals: map[string]chan struct{}{}}
	for _, event := range append(events, couldNotStart) {
		captured.signals[event] = make(chan struct{})
	}
	waiting := maps.Clone(captured.signals)
	handler := signallingHandler{
		Handler: slog.NewJSONHandler(captured.buffer, &slog.HandlerOptions{Level: slog.LevelDebug}),
		mutex:   captured.mutex, buffer: captured.buffer, signals: waiting,
	}
	captured.logger = slog.New(handler)
	return captured
}

func (captured capturedLog) String() string {
	captured.mutex.Lock()
	defer captured.mutex.Unlock()
	return captured.buffer.String()
}

// testConfig is a core instance in a temporary directory, made by default-config with its full
// config written for a test, loaded as the core loads it, and returned with its directory. The
// returned config also carries a node's table, for a test that runs a node beside the core in this
// process: its sockets and prepared directory are then the core instance's run and cache
// directories, and it dials the core's socket there.
func testConfig(t *testing.T) (Config, string) {
	t.Helper()
	root := t.TempDir()
	dir := filepath.Join(root, "i")
	// A Unix socket's path is at most 103 bytes, and t.TempDir's carries the test's name: the run
	// directory is put outside the instance, as default-config's --run-dir puts it, in a socket
	// directory, whose path is short.
	instance, err := makeInstance(dir, kindCore, filepath.Join(testutil.SocketDirectory(t), "r"), "test")
	if err != nil {
		t.Fatal(err)
	}
	text := `[server]
listen = "127.0.0.1:0"
read_header_timeout_seconds = 10
shutdown_grace_seconds = 10
host_names = []
home_networks = ["127.0.0.0/8", "::1/128"]
not_home_networks = []
address_at_home_from_default_route = false
this_machine_listen = ""
install_route = ""
install_directory = ""
compose_version = 0
image_tag = ""
compose_media = []
backup_copies = ""

[https]
domain = ""
contact = ""
listen = ":443"
away_listen = ""
acme_directory = "https://acme-v02.api.letsencrypt.org/directory"

[turn]
public_address = ""
listen = ":3478"
relay_port_min = 49160
relay_port_max = 49199

[discovery]
configured_addresses = []
address_at_home_seed = ""
send_interface_addresses = true
house_ipv6_networks = []
router = ""

[webrtc]
udp_port = 0
stun_servers = []
max_connections = 64

[reports]
send_to = ""

[database]
read_connections_minimum = 4
migrate_free_space_db_multiple = 3
when_unmigratable = "refuse"

[log]
level = "debug"
format = "json"
destination = "stderr"
`
	if err = os.WriteFile(instance.fullConfigPath(), []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
	config, report, err := loadInstanceConfig(dir, kindCore)
	if err != nil || len(report.Notes()) != 0 {
		t.Fatalf("the test config does not load cleanly: %v, %v", err, report.Notes())
	}
	config.Node = NodeConfig{
		Name: "local", CoreSocket: filepath.Join(config.Instance.RunDir, coreSocketName), RootPaths: []string{},
		FFmpegDir: filepath.Join(dir, "ffmpeg"), ConfinementPolicy: "report",
		ProbeTimeoutSeconds: 60, EndedWorkKeptHours: 168,
		ReadHeaderTimeoutSeconds: 10, PreparedBudgetGiB: 1, PreparedKeptAfterPlayHours: 72,
		PreparedDiskUsedLimitPercent: 95, PreparedDiskMinFreeMiB: 100, EncodeSlotCount: 1, RemuxSlotCount: 2,
		SlowestReadMiBPerSecond: 20,
	}
	return config, dir
}

// errStoppedByTheTest is why a test's server stops, as a signal is a release's: its stopping line
// says it.
var errStoppedByTheTest = errors.New("the test stopped it")

// runningServer is a server started by serve on a loopback listener.
type runningServer struct {
	baseURL string
	stop    func() error
}

// serveWaitLimit is how long startServing waits for the log line it awaits before failing with
// the log so far, rather than hanging until the test binary's timeout says nothing useful.
const serveWaitLimit = 5 * time.Minute

// startServing runs serve until the test stops it, and waits until it logs awaited. When node is not
// nil, it runs beside the core until the test stops both, as a node's own service runs beside the
// core's: runNodeWith in this process.
func startServing(
	t *testing.T, config Config, captured capturedLog, awaited string, node func(ctx context.Context) error,
) runningServer {
	t.Helper()
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	return startServingOn(t, listener, config, captured, awaited, node)
}

// startServingOn is startServing on the test's own listener. An instance with no persistent.db yet
// starts from a seeded one (seedPersistentDatabase); one the test made or served before starts
// from what it holds.
func startServingOn(
	t *testing.T, listener net.Listener, config Config, captured capturedLog, awaited string,
	node func(ctx context.Context) error,
) runningServer {
	t.Helper()
	seedPersistentDatabase(t, config)
	return serveOn(t, listener, config, captured, awaited, node)
}

// serveOn runs serve on listener until the test stops it, and waits until it logs awaited, as
// startServing says.
func serveOn(
	t *testing.T, listener net.Listener, config Config, captured capturedLog, awaited string,
	node func(ctx context.Context) error,
) runningServer {
	t.Helper()
	return serveWithOn(t, listener, config, captured, awaited, serveAlongside{node: node})
}

// serveAlongside is what a test's server runs beside: the node, if any, and the file a compose file's
// start shows the setup code in (D449 §3), if any.
type serveAlongside struct {
	node           func(ctx context.Context) error
	setupCodeShown setupCodeShown
	// interfaces are the machine's interfaces as the setup links see them; none, a machine with no
	// address at home, so a test never reads the real ones.
	interfaces func() []home.Interface
	// recent is the process's recent log, as a release's run hands it the serve; nil keeps none.
	recent *slogx.Recent
	// traktBaseURL is a test's fake Trakt; none, an address nothing answers at.
	traktBaseURL string
}

// serveWithOn is serveOn with alongside's node and setup code's file.
func serveWithOn(
	t *testing.T, listener net.Listener, config Config, captured capturedLog, awaited string,
	alongside serveAlongside,
) runningServer {
	t.Helper()
	node, shown := alongside.node, alongside.setupCodeShown
	interfaces := alongside.interfaces
	if interfaces == nil {
		interfaces = func() []home.Interface { return nil }
	}
	traktBaseURL := alongside.traktBaseURL
	if traktBaseURL == "" {
		traktBaseURL = unreachableURL
	}
	ctx, cancelWithCause := context.WithCancelCause(t.Context())
	cancel := func() { cancelWithCause(errStoppedByTheTest) }
	done := make(chan error, 1)
	go func() {
		outside := wiring{
			tmdbBaseURL: unreachableURL, tmdbImagesBaseURL: unreachableURL, openSubtitlesBaseURL: unreachableURL,
			traktBaseURL: traktBaseURL, traktSignInBaseURL: traktBaseURL,
			setupCodeShown: shown, recent: alongside.recent,
			interfaces: interfaces,
		}
		done <- serve(ctx, config, ConfigReport{}, listener, outside, captured.logger)
	}()
	nodeDone := make(chan error, 1)
	if node == nil {
		nodeDone <- nil
	} else {
		go func() { nodeDone <- node(ctx) }()
	}
	failedToStart := captured.signals[couldNotStart]
	if awaited == couldNotStart {
		failedToStart = nil
	}
	select {
	case <-captured.signals[awaited]:
	case <-failedToStart:
		cancel()
		t.Fatalf("the server could not start, waiting for %q:\n%s", awaited, captured)
	case err := <-done:
		cancel()
		t.Fatalf("serve returned before logging %q: %v\n%s", awaited, err, captured)
	case <-time.After(serveWaitLimit):
		cancel()
		t.Fatalf("serve did not log %q within %v:\n%s", awaited, serveWaitLimit, captured)
	}
	stopped := false
	stop := func() error {
		if stopped {
			return nil
		}
		stopped = true
		cancel()
		served := testutil.Receive(t, done, "serve to stop")
		return errors.Join(served, testutil.Receive(t, nodeDone, "the node to stop"))
	}
	t.Cleanup(func() {
		if err := stop(); err != nil {
			t.Logf("serve returned: %v", err)
		}
	})
	return runningServer{baseURL: "http://" + listener.Addr().String() + api.Prefix, stop: stop}
}

type apiReply struct {
	status int
	body   string
}

func requestAPI(t *testing.T, method, url, token string, body any) apiReply {
	t.Helper()
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		reader = bytes.NewReader(encoded)
	}
	request, err := http.NewRequestWithContext(t.Context(), method, url, reader)
	if err != nil {
		t.Fatal(err)
	}
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	client, err := outbound.NewClient(30*time.Second, version)
	if err != nil {
		t.Fatal(err)
	}
	answer, err := client.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if closeErr := answer.Body.Close(); closeErr != nil {
			t.Error(closeErr)
		}
	}()
	text, err := io.ReadAll(answer.Body)
	if err != nil {
		t.Fatal(err)
	}
	return apiReply{status: answer.StatusCode, body: string(text)}
}

// signInDevice is the device the tests sign in on (D217 §8).
var signInDevice = api.NewDeviceBody{Name: "Firefox on Linux", Platform: "web"}

// ownerPassword is the password setUpOwner gives the admin it makes.
const ownerPassword = "pw"

// setUpOwner completes setup with the code the setup-code command prints, making name the admin
// with ownerPassword, and returns the code.
func setUpOwner(t *testing.T, server runningServer, configPath, name string) string {
	t.Helper()
	code := runCommand(t, "setup-code", "--instance", configPath)
	setupCode := strings.TrimSpace(code.stdout)
	created := requestAPI(t, http.MethodPost, server.baseURL+"/setup", "",
		map[string]string{"setupCode": setupCode, "name": name, "password": ownerPassword})
	if created.status != http.StatusCreated {
		t.Fatalf("setup: %d %s", created.status, created.body)
	}
	return setupCode
}

// signInAs signs name in on signInDevice and returns the session's token.
func signInAs(t *testing.T, baseURL, name, password string) string {
	t.Helper()
	answer := requestAPI(t, http.MethodPost, baseURL+"/session", "", map[string]any{
		"name": name, "password": password, "device": signInDevice,
	})
	var session api.SessionOutput
	if err := json.Unmarshal([]byte(answer.body), &session.Body); err != nil ||
		answer.status != http.StatusCreated || session.Body.Token == "" {
		t.Fatalf("sign in as %s: %d %s", name, answer.status, answer.body)
	}
	return session.Body.Token
}

// signedInOwner sets up the server with "owner" as its admin and returns the owner's session token.
func signedInOwner(t *testing.T, server runningServer, configPath string) string {
	t.Helper()
	setUpOwner(t, server, configPath, "owner")
	return signInAs(t, server.baseURL, "owner", ownerPassword)
}

func TestServe_HealthSaysMigratingBeforeTheMigrationStarts(t *testing.T) {
	t.Parallel()
	server := api.NewServer(slog.New(slog.DiscardHandler))
	served := httptest.NewServer(server.Handler())
	t.Cleanup(served.Close)
	database, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "persistent.db"), storetest.OpenOptions())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if closeErr := database.Close(); closeErr != nil {
			t.Error(closeErr)
		}
	})
	report := reportMigration(server.SetStatus, slog.New(slog.DiscardHandler))
	var seen []string
	err = database.Migrate(t.Context(), store.MigrateOptions{
		SnapshotDirectory:         t.TempDir(),
		FreeSpaceDatabaseMultiple: 3,
		OnBeforeStep: func(step, total int) {
			report(step, total)
			health := requestAPI(t, http.MethodGet, served.URL+api.Prefix+"/health", "", nil)
			state, stateErr := database.State(t.Context())
			if stateErr != nil {
				t.Error(stateErr)
			}
			seen = append(seen, fmt.Sprintf("%d %s step %d at schema %d",
				health.status, health.body, step, state.Version))
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(seen) == 0 {
		t.Fatal("no step ran; the test saw nothing")
	}
	steps, err := store.Steps()
	if err != nil {
		t.Fatal(err)
	}
	for index, observed := range seen {
		step, before := index+1, 0 // a new file is at schema 0; then at each step's version (a baseline's is its own)
		if index > 0 {
			before = steps[index-1].Version
		}
		if !strings.HasPrefix(observed, "200 ") || !strings.Contains(observed, `"status":"migrating"`) ||
			!strings.Contains(observed, fmt.Sprintf(`"detail":"step %d of`, step)) ||
			!strings.HasSuffix(observed, fmt.Sprintf("at schema %d", before)) {
			t.Errorf("before step %d, /health = %s; want 200, migrating, that step, and the schema not yet at it",
				step, observed)
		}
	}
}

// The one serving test that starts cold, as a new installation does: every other starts from a
// seeded persistent.db (seedPersistentDatabase).
func TestServe_ComesUpReadyAndStopsCleanly(t *testing.T) {
	t.Parallel()
	config, path := testConfig(t)
	captured := newCapturedLog("ready")
	server := startServingCold(t, config, captured, "ready")
	health := requestAPI(t, http.MethodGet, server.baseURL+"/health", "", nil)
	if health.status != http.StatusOK || !strings.Contains(health.body, `"status":"ready"`) {
		t.Errorf("/health once ready = %d %s", health.status, health.body)
	}
	if logged := captured.String(); !strings.Contains(logged, `"msg":"migrating"`) ||
		len(testutil.LinesWith(logged, "settingsSeeded")) == 0 {
		t.Errorf("a cold start neither migrated from empty nor wrote the settings' starting values:\n%s", logged)
	}
	if !strings.Contains(captured.String(), `"setupCode"`) {
		t.Errorf("a server with no users logs no setup code:\n%s", captured)
	}
	for line := range strings.Lines(captured.String()) {
		if strings.Contains(line, `"setupCode"`) && !strings.Contains(line, "open Orpheum in a browser at home") {
			t.Errorf("the setup code's line does not say where it goes, for a person who sees only the "+
				"container's log (D447):\n%s", line)
		}
	}
	checkSetupCodeCommandNamed(t, captured.String(), path)
	ready := testutil.LineWith(t, captured.String(), eventReady)
	for _, field := range []string{
		`"version":"`, `"commit":`, `"goVersion":"go`, `"os":"` + runtime.GOOS + `"`,
		`"arch":"` + runtime.GOARCH + `"`, `"logLevel":"`, `"logDestination":"stderr"`,
	} {
		if !strings.Contains(ready, field) {
			t.Errorf("the ready line does not say %s of what runs (the logging audit, A4): %s", field, ready)
		}
	}
	if err := server.stop(); err != nil {
		t.Errorf("serve returned %v after a clean stop, want nil", err)
	}
	stopping := `"msg":"stopping","logEvent":"serverStopping","why":"the test stopped it"`
	if !strings.Contains(captured.String(), stopping) {
		t.Errorf("the stopping line does not say why it stopped:\n%s", captured)
	}
}

// A new installation hashes a password at argon2id's production costs, RFC 9106's second option
// (D194 §2): the costs every other serving test lowers (seedPersistentDatabase) are its own.
func TestServe_ANewInstallationHashesPasswordsAtTheProductionCosts(t *testing.T) {
	t.Parallel()
	config, path := testConfig(t)
	server := startServingCold(t, config, newCapturedLog("ready"), "ready")
	setUpOwner(t, server, path, "owner")
	hashes := storetest.QueryRaw(t, filepath.Join(config.Instance.PersistentDir, "persistent.db"),
		"SELECT CAST(password_hash AS TEXT) FROM user WHERE name = 'owner'")
	production := regexp.MustCompile(`^\$argon2id\$v=19\$m=65536,t=3,p=4\$`)
	if len(hashes) != 1 || !production.MatchString(hashes[0]) {
		t.Errorf("the owner's password hash = %q; want argon2id at m=65536, t=3, p=4", hashes)
	}
}

// The core's node socket takes a hello only from the holder of the key it keeps beside itself: a
// process of the same user without it, a GPU run that may open a Unix socket among them, cannot say
// hello as a node (D331 §1, the Plex-chain review's N1).
func TestServe_TheNodeSocketTakesNothingFromAProcessWithoutItsKey(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	server := startServing(t, config, newCapturedLog("ready"), "ready", nil)
	defer func() { _ = server.stop() }() //nolint:errcheck // the test's own server
	socket := filepath.Join(config.Instance.RunDir, coreSocketName)
	// The hellos carry the core's local code, so the key alone decides which is refused (D894 §1).
	localCode, err := os.ReadFile(socket + nodeproto.LocalPairingCodeSuffix)
	if err != nil {
		t.Fatal(err)
	}
	hello := func(client *http.Client) int {
		t.Helper()
		request, err := http.NewRequestWithContext(t.Context(), http.MethodPost, "http://core"+nodeproto.PathHello,
			strings.NewReader(`{"name":"impostor","pairingCode":"`+string(localCode)+`"}`))
		if err != nil {
			t.Fatal(err)
		}
		response, err := client.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		_ = response.Body.Close() //nolint:errcheck // only the status matters
		return response.StatusCode
	}
	stranger := &http.Client{Transport: &http.Transport{
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return (&net.Dialer{}).DialContext(ctx, "unix", socket)
		},
	}}
	if got := hello(stranger); got != http.StatusUnauthorized {
		t.Errorf("a hello without the socket's key: %d; want 401", got)
	}
	if got := hello(unixsocket.Client(socket, 0)); got == http.StatusUnauthorized {
		t.Errorf("a hello with the socket's key: %d; want it taken past the key", got)
	}
}

func TestServe_AnswersTheClientsAddressesAtTheRoot(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	server := startServing(t, config, newCapturedLog("ready"), "ready", nil)
	root := strings.TrimSuffix(server.baseURL, api.Prefix)
	// A test binary has no web client built in, so the root says so rather than 404ing silently.
	films := requestAPI(t, http.MethodGet, root+"/films", "", nil)
	if films.status != http.StatusNotFound || !strings.Contains(films.body, "built without the web client") {
		t.Errorf("/films = %d %q, want the web client's handler", films.status, films.body)
	}
	if health := requestAPI(t, http.MethodGet, server.baseURL+"/health", "", nil); health.status != http.StatusOK {
		t.Errorf("/health beside the web client = %d, want 200", health.status)
	}
	// The one question that never changes is answered at the root, with no sign-in (D586 §6).
	asked := requestAPI(t, http.MethodGet, root+compat.Path+"?speaks=api:1-1", "", nil)
	if asked.status != http.StatusOK || !strings.Contains(asked.body, `"role":"core"`) ||
		!strings.Contains(asked.body, `"verdict":"ok"`) {
		t.Errorf("%s beside the web client = %d %q, want the core's answer", compat.Path, asked.status, asked.body)
	}
	if err := server.stop(); err != nil {
		t.Fatal(err)
	}
}

func TestServe_ReportsAFailedStartInsteadOfExiting(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	if err := os.MkdirAll(config.Instance.PersistentDir, 0o700); err != nil {
		t.Fatal(err)
	}
	foreign := filepath.Join(config.Instance.PersistentDir, "persistent.db")
	if err := os.WriteFile(foreign, []byte("SQLite format 3\x00"+strings.Repeat("\x00", 84)), 0o600); err != nil {
		t.Fatal(err)
	}
	server := startServing(t, config, newCapturedLog(couldNotStart), couldNotStart, nil)
	health := requestAPI(t, http.MethodGet, server.baseURL+"/health", "", nil)
	if health.status != http.StatusServiceUnavailable || !strings.Contains(health.body, `"status":"degraded"`) {
		t.Errorf("/health after a failed start = %d %s, want 503 degraded with the reason", health.status, health.body)
	}
	if err := server.stop(); err == nil {
		t.Error("serve returned nil after a failed start; the exit status must say it failed")
	}
}

// checkSetupLinkSaidAlone fails t unless logged says link once on a short line of its own, for a
// person reading a NAS panel's log for the next step.
func checkSetupLinkSaidAlone(t *testing.T, logged, link string) {
	t.Helper()
	var saidAlone []string
	for line := range strings.Lines(logged) {
		if strings.Contains(line, `"msg":"`+finishSetupMessage+`"`) {
			saidAlone = append(saidAlone, line)
		}
	}
	if len(saidAlone) != 1 || !strings.Contains(saidAlone[0], `"link":"`+link+`"`) {
		t.Errorf("the link %q is not said on a line of its own, with %q:\n%s", link, finishSetupMessage, logged)
	}
}

// checkSetupCodeCommandNamed fails unless the log's setup code line names the setup-code command as
// it must be typed, with the instance directory it refuses to run without.
func checkSetupCodeCommandNamed(t *testing.T, logged, instanceDir string) {
	t.Helper()
	want := "`orpheum setup-code --instance " + instanceDir + "`"
	for line := range strings.Lines(logged) {
		if strings.Contains(line, `"setupCode"`) && !strings.Contains(line, want) {
			t.Errorf("the setup code's line does not name %s, as setup-code must be typed:\n%s", want, line)
		}
	}
}

// A compose file's server also shows the setup code in a file of the data folder, its user's alone,
// saying where it goes, while no admin exists, and removes the file once the first admin is made
// (D449 §3).
func TestServe_ShowsTheSetupCodeInTheDataFolderUntilTheFirstAdmin(t *testing.T) {
	t.Parallel()
	config, path := testConfig(t)
	shown := filepath.Join(t.TempDir(), setupCodeFile)
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	seedPersistentDatabase(t, config)
	// The compose file publishes another port than the default (ORPHEUM_HTTP_PORT), which start hands on.
	alongside := serveAlongside{
		setupCodeShown: setupCodeShown{file: shown, httpPort: 28440},
		interfaces: func() []home.Interface {
			return []home.Interface{{Name: "eth0", Addresses: []netip.Addr{netip.MustParseAddr("192.168.1.20")}}}
		},
	}
	captured := newCapturedLog("ready")
	server := serveWithOn(t, listener, config, captured, "ready", alongside)
	code := strings.TrimSpace(runCommand(t, "setup-code", "--instance", path).stdout)
	link := "http://192.168.1.20:28440/#code=" + code
	// The log names the link, which carries the code (D527 §1.2), and the code itself.
	if !strings.Contains(captured.String(), link) || !strings.Contains(captured.String(), code) {
		t.Errorf("the setup code's log line names no link %q and the code:\n%s", link, captured)
	}
	checkSetupLinkSaidAlone(t, captured.String(), link)
	checkSetupCodeCommandNamed(t, captured.String(), path)
	// Made from the interfaces alone, the link is followed by the address in words (D588 §4).
	if inWords := `"msg":"` + ifNoLinkOpensMessage + `","logEvent":"setupAddressShown",` +
		`"open":"http://<this machine's address>:28440/#code=` +
		code + `"`; !strings.Contains(
		captured.String(), inWords) {
		t.Errorf("the log does not say %q beside the interfaces' link:\n%s", inWords, captured)
	}
	info, err := os.Stat(shown)
	if err != nil {
		t.Fatalf("a server with no admin shows no setup code in the data folder: %v", err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Errorf("the setup code's file has mode %v; want 0600, its user's alone", info.Mode().Perm())
	}
	text, err := os.ReadFile(shown)
	if err != nil {
		t.Fatal(err)
	}
	if code == "" || !strings.HasPrefix(string(text), code+"\n") || !strings.Contains(string(text), "browser at home") {
		t.Errorf("the setup code's file says %q; want the code %q first, then where it is entered", text, code)
	}
	if !strings.Contains(string(text), "\n"+link+"\n") {
		t.Errorf("the setup code's file says %q; want the link %q on a line of its own", text, link)
	}
	if !strings.Contains(string(text), "http://<this machine's address>:28440") {
		t.Errorf("the setup code's file says %q; want it to name the published port, 28440", text)
	}
	setUpOwner(t, server, path, "owner")
	if _, err = os.Stat(shown); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("the setup code's file after the first admin is made: %v; want it removed", err)
	}
	if err = server.stop(); err != nil {
		t.Error(err)
	}
}
