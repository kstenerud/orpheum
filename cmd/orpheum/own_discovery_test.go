// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"crypto/rand"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"golang.org/x/crypto/ssh"

	"github.com/kstenerud/orpheum/discovery/addressdoc"
	"github.com/kstenerud/orpheum/discovery/safe32code"
	"github.com/kstenerud/orpheum/discovery/single"
	"github.com/kstenerud/orpheum/discovery/trust"
)

// ownDiscoveryStart is the time the tests' discovery starts at.
var ownDiscoveryStart = time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)

// writeDiscoveryConfig writes text as a discovery's config file, returning its path.
func writeDiscoveryConfig(t *testing.T, text string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "discovery.toml")
	if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestOwnDiscoveryConfig_RefusesWhatCannotServeAndSaysWhy(t *testing.T) {
	t.Parallel()
	const (
		head         = "issuer = \"discovery.example.org\"\nstate_dir = \"/var/lib/orpheum-discovery\"\n"
		behindAProxy = "certificate = \"none\"\nlisten = \"127.0.0.1:8080\"\n"
	)
	for name, test := range map[string]struct {
		text string
		want error
	}{
		"no state_dir":      {text: "issuer = \"discovery.example.org\"\n", want: errDiscoveryRequired},
		"acme, the default": {text: head, want: nil},
		"files without the key": {
			text: head + "certificate = \"files\"\ncertificate_file = \"c.pem\"\n", want: errCertificateFiles,
		},
		"none on every interface": {
			text: head + "certificate = \"none\"\nlisten = \":8080\"\n", want: errNoneNotLoopback,
		},
		"stun, not built": {text: head + behindAProxy + "stun = true\n", want: errSTUNNotBuilt},
		"the core's place twice": {
			text: head + behindAProxy + "client_origin = \"https://{core}.{core}.example.org\"\n",
			want: errCorePlaceTwice,
		},
	} {
		if _, err := loadDiscoveryConfig(writeDiscoveryConfig(t, test.text)); !errors.Is(err, test.want) {
			t.Errorf("%s: %v; want %v", name, err, test.want)
		}
	}
	if _, err := loadDiscoveryConfig(writeDiscoveryConfig(t, head+behindAProxy+
		"[zone]\nprovider = \"cloudflare\"\n")); err == nil ||
		!strings.Contains(err.Error(), "zone.provider") {
		t.Errorf("a key nothing reads: %v; want it named", err)
	}
}

// A household's own discovery serves at one origin by default, the issuer's, its one core's client
// and its loader alike, so it needs one name and one certificate (D603); a pattern stays possible.
func TestOwnDiscoveryConfig_ServesBehindAProxyWithItsOriginsUnderTheIssuer(t *testing.T) {
	t.Parallel()
	const head = "issuer = \"discovery.example.org\"\n" +
		"state_dir = \"/var/lib/orpheum-discovery\"\ncertificate = \"none\"\nlisten = \"127.0.0.1:8080\"\n"
	config, err := loadDiscoveryConfig(writeDiscoveryConfig(t, head))
	if err != nil {
		t.Fatal(err)
	}
	if config.issuer != "https://discovery.example.org" || config.loaderOrigin != config.issuer ||
		config.clientOrigins != config.issuer {
		t.Errorf("the origins are %q, %q, %q; want the issuer's, the loader and the client at it",
			config.issuer, config.loaderOrigin, config.clientOrigins)
	}
	patterned, err := loadDiscoveryConfig(writeDiscoveryConfig(t,
		head+"client_origin = \"https://{core}.discovery.example.org\"\n"))
	if err != nil || patterned.clientOrigins != "https://{core}.discovery.example.org" {
		t.Errorf("a pattern: %q, %v; want it kept", patterned.clientOrigins, err)
	}
}

// startOwnDiscovery starts the discovery over stateDir at at, as the command does, behind a test
// server, returning the server and what the start printed.
func startOwnDiscovery(t *testing.T, stateDir string, startAt time.Time) (*httptest.Server, string) {
	t.Helper()
	config := discoveryConfig{
		issuer: "https://discovery.example.org", stateDir: stateDir, certificate: certificateNone,
		clientOrigins: "https://{core}.discovery.example.org", loaderOrigin: "https://discovery.example.org",
	}
	var printed bytes.Buffer
	keys, err := openDiscoveryKeys(stateDir, startAt, rand.Reader, &printed)
	if err != nil {
		t.Fatal(err)
	}
	files := fstest.MapFS{"index.html": {Data: []byte("<!doctype html><html><head></head><body></body></html>")}}
	handler, err := ownDiscoveryHandler(config, keys, files, func() time.Time { return startAt },
		keptLog{logger: slog.New(slog.DiscardHandler)})
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	return server, printed.String()
}

// fetch is the body at path on server.
func fetch(t *testing.T, server *httptest.Server, path string) string {
	t.Helper()
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, server.URL+path, http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	response, err := server.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }() //nolint:errcheck // read in full below
	body, err := io.ReadAll(response.Body)
	if err != nil || response.StatusCode != http.StatusOK {
		t.Fatalf("GET %s: %d %v", path, response.StatusCode, err)
	}
	return string(body)
}

// signedAt is the signed file at path on server.
func signedAt(t *testing.T, server *httptest.Server, path string) trust.Signed {
	t.Helper()
	return trust.Signed{Payload: fetch(t, server, path), Signature: fetch(t, server, path+".sig")}
}

// The first start makes the key set and prints the recovery key, which the chain lists, with the
// identity, once; the state directory keeps it nowhere and its everyday key readable by its owner
// alone (the household discovery plan's §5; D194; D395).
func TestOwnDiscovery_TheFirstStartPrintsTheRecoveryKeyOnceAndKeepsItNowhere(t *testing.T) {
	t.Parallel()
	stateDir := filepath.Join(t.TempDir(), "state")
	server, printed := startOwnDiscovery(t, stateDir, ownDiscoveryStart)
	_, block, isPrinted := strings.Cut(printed, "-----BEGIN")
	recovery, err := ssh.ParsePrivateKey([]byte("-----BEGIN" + block))
	if !isPrinted || err != nil {
		t.Fatalf("the first start printed no recovery key: %v\n%s", err, printed)
	}
	chain, err := trust.Genesis(trust.ChainDiscovery, signedAt(t, server, addressdoc.RootPathPrefix+"latest"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(printed, chain.ID()) {
		t.Errorf("the first start printed %q; want the identity %s", printed, chain.ID())
	}
	if !slices.Contains(chain.Fingerprints(), "recovery "+trust.Fingerprint(recovery.PublicKey())) {
		t.Errorf("the chain's keys are %v; want the printed recovery key's among them", chain.Fingerprints())
	}
	// A line of the key's body, which no file may hold.
	secretLine := strings.Split(block, "\n")[2]
	walkErr := filepath.WalkDir(stateDir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		kept, readErr := os.ReadFile(path) //nolint:gosec // the test's own directory
		if bytes.Contains(kept, []byte(secretLine)) {
			t.Errorf("%s keeps the recovery key", path)
		}
		return readErr
	})
	if walkErr != nil {
		t.Fatal(walkErr)
	}
	info, err := os.Stat(filepath.Join(stateDir, discoveryEverydayFile))
	if err != nil || info.Mode().Perm() != 0o600 {
		t.Errorf("the everyday key's file: %v %v; want it readable by its owner alone", info, err)
	}
}

// Every start signs the address document anew under the same identity, at a sequence that rises,
// which a core opens as it opens any discovery's, prints nothing after the first, and serves the
// loader naming the household's origins.
func TestOwnDiscovery_ALaterStartKeepsItsIdentityAndRaisesItsSequence(t *testing.T) {
	t.Parallel()
	stateDir := t.TempDir()
	server, _ := startOwnDiscovery(t, stateDir, ownDiscoveryStart)
	chain, err := trust.Genesis(trust.ChainDiscovery, signedAt(t, server, addressdoc.RootPathPrefix+"latest"))
	if err != nil {
		t.Fatal(err)
	}
	const issuer = "https://discovery.example.org"
	first, err := addressdoc.Open(signedAt(t, server, addressdoc.DocumentPath), chain, issuer)
	if err != nil {
		t.Fatal(err)
	}
	server.Close()
	again, printedAgain := startOwnDiscovery(t, stateDir, ownDiscoveryStart.Add(time.Hour))
	if printedAgain != "" {
		t.Errorf("a later start printed %q; want nothing", printedAgain)
	}
	second, err := addressdoc.Open(signedAt(t, again, addressdoc.DocumentPath), chain, issuer)
	if err != nil {
		t.Fatal(err)
	}
	if second.ID != first.ID || second.Sequence <= first.Sequence {
		t.Errorf("a later start's document is %s at %d; want %s past %d", second.ID, second.Sequence, first.ID,
			first.Sequence)
	}
	page := fetch(t, again, "/")
	for _, want := range []string{
		`content="/client/v1"`, `content="https://{core}.discovery.example.org"`,
		`<meta name="orpheum-loader-origin" content="https://discovery.example.org">`,
	} {
		if !strings.Contains(page, want) {
			t.Errorf("the loader's page is %q; want %s in it", page, want)
		}
	}
}

func TestOwnDiscovery_AStateDirectoryWithoutItsEverydayKeyIsRefused(t *testing.T) {
	t.Parallel()
	made, stateDir := t.TempDir(), t.TempDir()
	if _, err := openDiscoveryKeys(made, ownDiscoveryStart, rand.Reader, io.Discard); err != nil {
		t.Fatal(err)
	}
	// Its chain alone, as a half-restored backup holds it.
	chain, err := os.ReadFile(filepath.Join(made, discoveryChainFile))
	if err != nil {
		t.Fatal(err)
	}
	if err = single.WriteWhole(filepath.Join(stateDir, discoveryChainFile), chain); err != nil {
		t.Fatal(err)
	}
	if _, err = openDiscoveryKeys(stateDir, ownDiscoveryStart, rand.Reader, io.Discard); !errors.Is(err,
		errNoEverydayKey) {
		t.Errorf("a start without the everyday key = %v; want errNoEverydayKey", err)
	}
}

// `orpheum discovery key` prints a key in the paid service's shape on stdout alone, and keeps only
// its verifier in the discovery's record.
func TestDiscoveryKey_PrintsAKeyOnStdoutAndKeepsOnlyItsVerifier(t *testing.T) {
	t.Parallel()
	config := discoveryConfig{issuer: "https://discovery.example.org", stateDir: t.TempDir()}
	var stdout, stderr bytes.Buffer
	if err := printDiscoveryKey(config, ownDiscoveryStart, rand.Reader, &stdout, &stderr); err != nil {
		t.Fatal(err)
	}
	printed := strings.TrimSpace(stdout.String())
	if _, err := safe32code.Read(printed, 16); err != nil {
		t.Fatalf("stdout is %q; want the key alone: %v", printed, err)
	}
	if strings.Contains(stderr.String(), printed) || !strings.Contains(stderr.String(), config.issuer) {
		t.Errorf("stderr is %q; want what to do, naming the issuer and not the key", stderr.String())
	}
	record, err := single.FileStore{Path: filepath.Join(config.stateDir, discoveryRecordFile)}.Read()
	if err != nil {
		t.Fatal(err)
	}
	if record.Key == nil {
		t.Fatal("the record holds no key")
	}
	kept, err := os.ReadFile(filepath.Join(config.stateDir, discoveryRecordFile))
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(kept, []byte(strings.ReplaceAll(printed, "-", ""))) || bytes.Contains(kept, []byte(printed)) {
		t.Errorf("the record keeps the key itself: %s", kept)
	}
}
