// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/rand"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/BurntSushi/toml"

	"github.com/kstenerud/orpheum/discovery/addressdoc"
	"github.com/kstenerud/orpheum/discovery/single"
	"github.com/kstenerud/orpheum/internal/core/certificate"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/build"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

const discoveryUsage = "usage: orpheum discovery --config <file>\n" +
	"       orpheum discovery key --config <file>\n"

// The settings of a household's own discovery's `certificate` (the household discovery plan's §5).
const (
	certificateACME  = "acme"
	certificateFiles = "files"
	certificateNone  = "none"
)

// discoveryFile is a household's own discovery's config file (the household discovery plan's §5):
// the origin it is reached at, its state directory, where it serves, its certificate, its origins,
// and its log.
type discoveryFile struct {
	Issuer          string `toml:"issuer"`
	StateDir        string `toml:"state_dir"`
	Listen          string `toml:"listen"`
	Certificate     string `toml:"certificate"`
	CertificateFile string `toml:"certificate_file"`
	KeyFile         string `toml:"key_file"`
	// ACMEEmail and ACMEDirectory are the ACME account's, read for the certificate "acme" alone.
	ACMEEmail     string `toml:"acme_email"`
	ACMEDirectory string `toml:"acme_directory"`
	ClientOrigin  string `toml:"client_origin"`
	LoaderOrigin  string `toml:"loader_origin"`
	STUN          bool   `toml:"stun"`
	LogFormat     string `toml:"log_format"`
	LogLevel      string `toml:"log_level"`
}

// discoveryConfig is the config file read and checked.
type discoveryConfig struct {
	issuer, stateDir, listen              string
	certificate, certificateFile, keyFile string
	acmeEmail, acmeDirectory              string
	clientOrigins, loaderOrigin           string
	logFormat                             slogx.Format
	logLevel                              slog.Level
}

// The files the discovery keeps in its state directory: the core's record, beside the key set's.
const discoveryRecordFile = "single.json"

var (
	errDiscoveryRequired = errors.New("issuer and state_dir are required")
	errCertificateFiles  = errors.New(`certificate "files" needs certificate_file and key_file`)
	errNoneNotLoopback   = errors.New(`certificate "none" serves plain HTTP, so listen must be on the ` +
		`loopback, behind the proxy that holds the certificate: "127.0.0.1:8080", say`)
	errSTUNNotBuilt   = errors.New("stun = true is not built yet: leave it false")
	errCorePlaceTwice = errors.New("client_origin is one origin, the issuer by default, or a pattern " +
		"holding " + addressdoc.CorePlace + " once, where each core's id goes")
)

// commandDiscovery is `orpheum discovery --config <file>`: a household's own discovery
// (discovery/single) and the loader from the client built into the binary, on one origin, until it
// is told to stop; and `orpheum discovery key`, the key its core is claimed by.
func commandDiscovery(ctx context.Context, call invocation) int {
	if len(call.arguments) > 0 && call.arguments[0] == "key" {
		call.arguments = call.arguments[1:]
		return commandDiscoveryKey(call)
	}
	config, code := discoveryConfigFromFlags("orpheum discovery", call)
	if config == nil {
		return code
	}
	kept, err := config.openLog(call.stderr)
	if err != nil {
		return call.fail(fmt.Errorf("the discovery's log: %w", err))
	}
	defer func() { _ = kept.closeRecent() }() //nolint:errcheck // the discovery has stopped; its log is all written
	logger := kept.logger
	clientFiles, hasClient := webClientFiles()
	if !hasClient {
		return call.fail(errors.New("no web client: this binary was built without one"))
	}
	now := clock.System{}.Now
	keys, err := openDiscoveryKeys(config.stateDir, now(), rand.Reader, call.stdout)
	if err != nil {
		return call.fail(err)
	}
	handler, err := ownDiscoveryHandler(*config, keys, clientFiles, now, kept)
	if err != nil {
		return call.fail(err)
	}
	client, err := outbound.NewClient(discoveryACMETimeout, build.This().String())
	if err != nil {
		return call.fail(err)
	}
	listener, err := (&net.ListenConfig{}).Listen(ctx, "tcp", config.listen)
	if err != nil {
		return call.fail(fmt.Errorf("listen on %s: %w", config.listen, err))
	}
	logger.InfoContext(ctx, "discovery: serving",
		slogx.EventKey, "ownDiscoveryServing", "issuer", config.issuer, "identity", keys.identity,
		"listen", listener.Addr().String(), "certificate", config.certificate)
	serving := discoveryServing{clock: clock.System{}, http: client, logger: logger}
	if err = serveOwnDiscovery(ctx, *config, listener, handler, serving); err != nil {
		return call.fail(err)
	}
	return exitSuccess
}

// openLog is the discovery's log, written to output, its recent log kept as the core's and the
// node's are, in the two files of the "log" folder in its state directory (D609), for its core's
// problem report (proposals-2026-12-02 E3d).
func (config discoveryConfig) openLog(output io.Writer) (keptLog, error) {
	return keepingLog(output, config.logFormat, config.logLevel, filepath.Join(config.stateDir, recentLogFolderName))
}

// commandDiscoveryKey is `orpheum discovery key --config <file>`: a new key the core is claimed by,
// shown this once, which replaces the one before.
func commandDiscoveryKey(call invocation) int {
	config, code := discoveryConfigFromFlags("orpheum discovery key", call)
	if config == nil {
		return code
	}
	if err := printDiscoveryKey(*config, clock.System{}.Now(), rand.Reader, call.stdout, call.stderr); err != nil {
		return call.fail(err)
	}
	return exitSuccess
}

// printDiscoveryKey makes a key at now and prints it on stdout, what to do with it on stderr, as
// `orpheum setup-code` prints its code.
func printDiscoveryKey(config discoveryConfig, now time.Time, random io.Reader, stdout, stderr io.Writer) error {
	store := single.FileStore{Path: filepath.Join(config.stateDir, discoveryRecordFile)}
	key, err := single.MakeKey(store, now, random)
	if err != nil {
		return err
	}
	if _, err = fmt.Fprintln(stdout, key); err != nil {
		return err
	}
	_, err = fmt.Fprintf(stderr, "On the server's Remote access page, link another way: type %s, confirm "+
		"the identity it shows, and enter this key within the hour. A new key replaces this one.\n", config.issuer)
	return err
}

// discoveryConfigFromFlags parses --config and reads its file; nil with the exit code when either is
// refused.
func discoveryConfigFromFlags(name string, call invocation) (*discoveryConfig, int) {
	flags := flag.NewFlagSet(name, flag.ContinueOnError)
	flags.SetOutput(call.stderr)
	configPath := flags.String("config", "", "the discovery's config file (required)")
	if err := flags.Parse(call.arguments); err != nil {
		return nil, exitUsageError
	}
	if *configPath == "" || flags.NArg() > 0 {
		return nil, write(call.stderr, name+": --config is required, and nothing after the flags\n\n"+
			discoveryUsage, exitUsageError)
	}
	config, err := loadDiscoveryConfig(*configPath)
	if err != nil {
		return nil, call.fail(err)
	}
	return &config, exitSuccess
}

// loadDiscoveryConfig reads the discovery's config file, refusing a key it does not know and a
// setting not built yet.
func loadDiscoveryConfig(path string) (discoveryConfig, error) {
	file := discoveryFile{
		Listen: ":443", Certificate: certificateACME, ACMEDirectory: certificate.LetsEncrypt,
		LogFormat: string(slogx.FormatJSON), LogLevel: "info",
	}
	metadata, err := toml.DecodeFile(path, &file)
	if err != nil {
		return discoveryConfig{}, fmt.Errorf("read the discovery's config: %w", err)
	}
	if unknown := unknownKeys(metadata); len(unknown) > 0 {
		return discoveryConfig{}, fmt.Errorf("the discovery's config has keys nothing reads: %s",
			strings.Join(unknown, ", "))
	}
	if file.Issuer == "" || file.StateDir == "" {
		return discoveryConfig{}, errDiscoveryRequired
	}
	issuer, err := addressdoc.Issuer(file.Issuer)
	if err != nil {
		return discoveryConfig{}, fmt.Errorf("issuer: %w", err)
	}
	if certificateErr := checkCertificate(file); certificateErr != nil {
		return discoveryConfig{}, certificateErr
	}
	if file.STUN {
		return discoveryConfig{}, errSTUNNotBuilt
	}
	// One origin, the issuer's, by default: the one core's client runs where its loader does, so the
	// household needs one name and one certificate, which TLS-ALPN-01 issues (D603).
	clientOrigins := file.ClientOrigin
	if clientOrigins == "" {
		clientOrigins = issuer
	}
	if strings.Count(clientOrigins, addressdoc.CorePlace) > 1 {
		return discoveryConfig{}, errCorePlaceTwice
	}
	loaderOrigin := file.LoaderOrigin
	if loaderOrigin == "" {
		loaderOrigin = issuer
	}
	format, err := slogx.ParseFormat(file.LogFormat)
	if err != nil {
		return discoveryConfig{}, fmt.Errorf("the discovery's config: %w", err)
	}
	level, err := parseLevel(file.LogLevel)
	if err != nil {
		return discoveryConfig{}, err
	}
	return discoveryConfig{
		issuer: issuer, stateDir: file.StateDir, listen: file.Listen, certificate: file.Certificate,
		certificateFile: file.CertificateFile, keyFile: file.KeyFile, acmeEmail: file.ACMEEmail,
		acmeDirectory: file.ACMEDirectory, clientOrigins: clientOrigins,
		loaderOrigin: loaderOrigin, logFormat: format, logLevel: level,
	}, nil
}

// checkCertificate refuses a certificate setting that cannot serve: "files" without its two files;
// "none" listening beyond the loopback. "acme" needs nothing more: its directory is Let's Encrypt's
// unless acme_directory names another.
func checkCertificate(file discoveryFile) error {
	switch file.Certificate {
	case certificateACME:
		return nil
	case certificateFiles:
		if file.CertificateFile == "" || file.KeyFile == "" {
			return errCertificateFiles
		}
	case certificateNone:
		host, _, err := net.SplitHostPort(file.Listen)
		if err != nil {
			return fmt.Errorf("listen %q: %w", file.Listen, err)
		}
		address := net.ParseIP(host)
		if host != "localhost" && (address == nil || !address.IsLoopback()) {
			return errNoneNotLoopback
		}
	default:
		return fmt.Errorf(`certificate %q: want "acme", "files" or "none"`, file.Certificate)
	}
	return nil
}

// recentLogOf is the recent log a household's own discovery tells its claimed core, read from
// recent as of now; nil, telling none, when it keeps none (proposals-2026-12-02 E3d).
func recentLogOf(recent *slogx.Recent, now func() time.Time) func() any {
	if recent == nil {
		return nil
	}
	return func() any {
		var log nodeproto.RecentLog
		log.Read(recent, now())
		return log
	}
}

// ownDiscoveryHandler is the household's own discovery: its address document signed anew under its
// key set, single's two APIs, and the loader (D308), its page naming its configuration.
func ownDiscoveryHandler(
	config discoveryConfig, keys *discoveryKeys, clientFiles fs.FS, now func() time.Time, kept keptLog,
) (http.Handler, error) {
	logger := kept.logger
	issued := now()
	if err := keys.publish(addressdoc.Document{
		RootVersion: 1, Issued: issued, Expires: issued.Add(discoveryDocumentLasts),
		Name:   strings.TrimPrefix(strings.TrimPrefix(config.issuer, "https://"), "http://"),
		Issuer: config.issuer, Locations: []string{config.issuer},
		CoreAPI: config.issuer + discoveryCoreAPI, ClientAPI: config.issuer + discoveryClientAPI,
		LoaderOrigin: config.loaderOrigin, ClientOrigins: config.clientOrigins,
	}); err != nil {
		return nil, err
	}
	discovery, err := single.New(single.Parts{
		Identity: keys.identity, Published: keys.published,
		Store: single.FileStore{Path: filepath.Join(config.stateDir, discoveryRecordFile)},
		Now:   now, Random: rand.Reader, Logger: logger, Release: build.This().Version,
		RecentLog: recentLogOf(kept.recent, now),
	})
	if err != nil {
		return nil, fmt.Errorf("make the discovery: %w", err)
	}
	page, err := pageNaming(clientFiles, loaderMetas{
		clientAPI: discoveryClientAPI, clientOrigins: config.clientOrigins, loaderOrigin: config.loaderOrigin,
	})
	if err != nil {
		return nil, err
	}
	return discoveryMux(discovery, page), nil
}
