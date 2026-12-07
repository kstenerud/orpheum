// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/BurntSushi/toml"

	"github.com/kstenerud/orpheum/discovery/relaycred"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/relay"
)

const relayUsage = "usage: orpheum relay --config <file>\n" +
	"       orpheum relay code --config <file>   (a household relay: print a pairing code)\n"

// relayFile is the relay's config file (D558): its mode, its name, its public address, its
// listeners, its relayed ports, its certificate's files, and the file of its secrets (hosted) or its
// state directory (household; the household relay's plan, §5).
type relayFile struct {
	Mode            string `toml:"mode"`
	StateDir        string `toml:"state_dir"`
	Name            string `toml:"name"`
	PublicAddress   string `toml:"public_address"`
	Listen          string `toml:"listen"`
	ListenTLS       string `toml:"listen_tls"`
	RelayPortMin    uint16 `toml:"relay_port_min"`
	RelayPortMax    uint16 `toml:"relay_port_max"`
	CertificateFile string `toml:"certificate_file"`
	KeyFile         string `toml:"key_file"`
	SecretsFile     string `toml:"secrets_file"`
	LogFormat       string `toml:"log_format"`
	LogLevel        string `toml:"log_level"`
	// Announce are the discoveries the relay announces itself to (D567 §1), each naming the
	// secrets file's line of the secret it shares with the relay. A secret no entry names is
	// announced to no one.
	Announce []relayAnnounce `toml:"announce"`
}

// relayAnnounce is one `[[announce]]` table: the discovery's HTTPS URL and its secret's line.
type relayAnnounce struct {
	URL        string `toml:"url"`
	SecretLine int    `toml:"secret_line"`
}

// announceTimeout bounds one announcement's POST.
const announceTimeout = 10 * time.Second

var (
	// A secrets file others than its owner may read or write.
	errSecretsFileOpen = errors.New("others than its owner may read or write it: chmod 600 it")
	// A hosted relay's config naming no certificate, key or secrets file.
	errRelayFilesMissing = errors.New("certificate_file, key_file and secrets_file are required")
	// A household relay's config naming what is the hosted relay's alone.
	errHouseholdHostedKeys = errors.New(
		"a household relay has no secrets_file and no [[announce]]: its secrets are its pairings'")
	// A household relay's config naming no state directory.
	errHouseholdNoState = errors.New("a household relay needs state_dir, where it keeps its pairings")
	// A household relay's config naming one of its certificate's two files.
	errHalfCertificate = errors.New("certificate_file and key_file come both or neither")
	// A hosted relay's config naming a state directory.
	errHostedState = errors.New("state_dir is a household relay's; set mode = \"household\" or drop it")
	// `orpheum relay code` for a hosted relay.
	errCodeNotHousehold = errors.New("only a household relay (mode = \"household\") pairs by a code")
	// A secrets file holding no secret.
	errNoSecret = errors.New("the relay's secrets file holds no secret")
)

// commandRelay runs the relay until it is told to stop, or, as `orpheum relay code`, prints a
// household relay's pairing code.
func commandRelay(ctx context.Context, call invocation) int {
	if len(call.arguments) > 0 && call.arguments[0] == "code" {
		call.arguments = call.arguments[1:]
		return commandRelayCode(call)
	}
	configPath, status := relayConfigFlag("orpheum relay", call)
	if status != exitSuccess {
		return status
	}
	config, logSettings, err := loadRelayConfig(configPath)
	if err != nil {
		return call.fail(err)
	}
	kept, err := keepingLog(call.stderr, logSettings.format, logSettings.level, recentLogFolderOf(config))
	if err != nil {
		return call.fail(fmt.Errorf("the relay's log: %w", err))
	}
	defer func() { _ = kept.closeRecent() }() //nolint:errcheck // the relay has stopped; its log is all written
	logger := kept.logger
	client, err := outbound.NewClient(announceTimeout, "relay")
	if err != nil {
		return call.fail(err)
	}
	running, err := relay.Start(ctx, config, relay.Parts{
		Clock: clock.System{}, Logger: logger, HTTP: client, Random: rand.Reader, Recent: kept.recent,
	})
	if err != nil {
		return call.fail(err)
	}
	<-ctx.Done()
	if err = running.Close(); err != nil {
		logger.ErrorContext(context.WithoutCancel(ctx), "the relay did not close cleanly",
			slogx.EventKey, "relayCloseFailed", "err", err)
		return exitFailure
	}
	return exitSuccess
}

// relayConfigFlag is the --config a relay command was given, and exitSuccess; or the status to
// end with, its usage written.
func relayConfigFlag(name string, call invocation) (string, int) {
	flags := flag.NewFlagSet(name, flag.ContinueOnError)
	flags.SetOutput(call.stderr)
	configPath := flags.String("config", "", "the relay's config file (required)")
	if err := flags.Parse(call.arguments); err != nil {
		return "", exitUsageError
	}
	if *configPath == "" || flags.NArg() > 0 {
		return "", write(call.stderr, name+": --config is required, and nothing after the flags\n\n"+relayUsage,
			exitUsageError)
	}
	return *configPath, exitSuccess
}

// commandRelayCode opens a household relay's pairing code, good for an hour, in place of any open,
// and prints it. The code alone is the standard output, as `orpheum setup-code` prints its code for
// scripts to read; what the person types it with, and checks, is on the standard error.
func commandRelayCode(call invocation) int {
	configPath, status := relayConfigFlag("orpheum relay code", call)
	if status != exitSuccess {
		return status
	}
	config, _, err := loadRelayConfig(configPath)
	if err != nil {
		return call.fail(err)
	}
	if config.Mode != relay.ModeHousehold {
		return call.fail(errCodeNotHousehold)
	}
	issued, err := relay.IssueCode(config.StateDir, clock.System{}, rand.Reader)
	if err != nil {
		return call.fail(err)
	}
	if status = write(call.stdout, issued.Code+"\n", exitSuccess); status != exitSuccess {
		return status
	}
	_, port, err := net.SplitHostPort(config.ListenTLS)
	if err != nil {
		return call.fail(fmt.Errorf("listen_tls %q: %w", config.ListenTLS, err))
	}
	return write(call.stderr, fmt.Sprintf("The relay's pairing code, good until %s.\n"+
		"On the core's Remote access page, type the relay's address, %s, and the code.\n"+
		"The core then shows the relay's key; check it is %s.\n",
		issued.ExpiresAt.Format(time.RFC1123), net.JoinHostPort(config.PublicAddress.String(), port),
		issued.FingerprintText), exitSuccess)
}

// loadRelayConfig reads the relay's config file, and a hosted relay's secrets, refusing a key it
// does not know.
func loadRelayConfig(path string) (relay.Config, relayLog, error) {
	file := relayFile{
		Mode: "hosted", Listen: ":3478", ListenTLS: ":443", RelayPortMin: 49152, RelayPortMax: 65535,
		LogFormat: string(slogx.FormatJSON), LogLevel: "info",
	}
	metadata, err := toml.DecodeFile(path, &file)
	if err != nil {
		return relay.Config{}, relayLog{}, fmt.Errorf("read the relay's config: %w", err)
	}
	if unknown := unknownKeys(metadata); len(unknown) > 0 {
		return relay.Config{}, relayLog{}, fmt.Errorf("the relay's config has keys nothing reads: %s",
			strings.Join(unknown, ", "))
	}
	public := net.ParseIP(file.PublicAddress)
	if public == nil {
		return relay.Config{}, relayLog{}, fmt.Errorf("public_address %q is not an IP address", file.PublicAddress)
	}
	config := relay.Config{
		Name: file.Name, PublicAddress: public, Listen: file.Listen, ListenTLS: file.ListenTLS,
		RelayPortMin: file.RelayPortMin, RelayPortMax: file.RelayPortMax,
		CertificateFile: file.CertificateFile, KeyFile: file.KeyFile,
	}
	switch file.Mode {
	case "hosted":
		err = hostedRelayConfig(file, &config)
	case string(relay.ModeHousehold):
		err = householdRelayConfig(file, &config)
	default:
		err = fmt.Errorf("mode %q is neither \"hosted\" nor \"household\"", file.Mode)
	}
	if err != nil {
		return relay.Config{}, relayLog{}, err
	}
	format, err := slogx.ParseFormat(file.LogFormat)
	if err != nil {
		return relay.Config{}, relayLog{}, fmt.Errorf("the relay's config: %w", err)
	}
	level, err := parseLevel(file.LogLevel)
	if err != nil {
		return relay.Config{}, relayLog{}, err
	}
	return config, relayLog{format: format, level: level}, nil
}

// relayLog is how the relay's config says to write its log.
type relayLog struct {
	format slogx.Format
	level  slog.Level
}

// recentLogFolderOf is where a household relay writes its recent log files: the "log" folder in its
// state directory (D609; proposals-2026-12-02 E3d). A hosted relay, which has no state directory and
// answers no core's report, keeps its recent log in memory alone.
func recentLogFolderOf(config relay.Config) string {
	if config.StateDir == "" {
		return ""
	}
	return filepath.Join(config.StateDir, recentLogFolderName)
}

// hostedRelayConfig reads the hosted relay's secrets and announcements into config.
func hostedRelayConfig(file relayFile, config *relay.Config) error {
	if file.StateDir != "" {
		return errHostedState
	}
	if file.CertificateFile == "" || file.KeyFile == "" || file.SecretsFile == "" {
		return errRelayFilesMissing
	}
	secrets, lines, err := readRelaySecrets(file.SecretsFile)
	if err != nil {
		return err
	}
	announce := make([]relay.Announce, 0, len(file.Announce))
	for _, entry := range file.Announce {
		index, isSecret := lines[entry.SecretLine]
		if !isSecret {
			return fmt.Errorf("[[announce]] %s names secret_line %d, which holds no secret",
				entry.URL, entry.SecretLine)
		}
		announce = append(announce, relay.Announce{URL: entry.URL, Secret: secrets[index]})
	}
	config.Secrets, config.Announce = secrets, announce
	return nil
}

// householdRelayConfig checks a household relay's config: a state directory, no secrets file and
// no announcements, and its certificate's files both or neither (D604 §2).
func householdRelayConfig(file relayFile, config *relay.Config) error {
	switch {
	case file.SecretsFile != "" || len(file.Announce) > 0:
		return errHouseholdHostedKeys
	case file.StateDir == "":
		return errHouseholdNoState
	case (file.CertificateFile == "") != (file.KeyFile == ""):
		return errHalfCertificate
	}
	config.Mode, config.StateDir = relay.ModeHousehold, file.StateDir
	return nil
}

// readRelaySecrets reads the secrets file: one secret a line, each at least
// relaycred.MinSecretBytes, the file readable by its owner alone. A blank line is skipped. The lines
// map each secret's line, counted from 1, to its place in secrets.
func readRelaySecrets(path string) (secrets []relaycred.Secret, lines map[int]int, err error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, nil, fmt.Errorf("read the relay's secrets: %w", err)
	}
	if info.Mode().Perm()&0o077 != 0 {
		return nil, nil, fmt.Errorf("the relay's secrets file %s: %w", path, errSecretsFileOpen)
	}
	text, err := os.ReadFile(path) //nolint:gosec // the path is the operator's own config
	if err != nil {
		return nil, nil, fmt.Errorf("read the relay's secrets: %w", err)
	}
	lines = map[int]int{}
	for number, line := range bytes.Split(text, []byte("\n")) {
		line = bytes.TrimSpace(line)
		if len(line) == 0 {
			continue
		}
		secret, err := relaycred.NewSecret(line)
		if err != nil {
			// The error names the length wanted, never the secret.
			return nil, nil, fmt.Errorf("the relay's secrets, line %d: %w", number+1, err)
		}
		lines[number+1] = len(secrets)
		secrets = append(secrets, secret)
	}
	if len(secrets) == 0 {
		return nil, nil, errNoSecret
	}
	return secrets, lines, nil
}
