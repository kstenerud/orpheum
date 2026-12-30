// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"strings"
	"sync"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/pkg/atomics"
)

// SecretFileName is the file in the node's state directory that keeps its secret, mode 0600, as its
// first hello traded a pairing code for it (D894 §1): the node carries it on every request after,
// through restarts of the node and of the core.
const SecretFileName = "node-secret"

// secretFileMode keeps the secret from every other user, as the socket's key is (D331 §1).
const secretFileMode = 0o600

// pairingCodeMaxBytes bounds the local code file the node reads: a code is a few dozen bytes.
const pairingCodeMaxBytes = 1 << 10

// Credentials are how a node proves itself to its core (D894 §1): the secret its state directory
// keeps, carried as a bearer token on every request, and, until it has one the core knows, the
// pairing code its hello and locked report trade for one: the admin's, configured, or else the core's
// local code beside its socket, which a node on the core's own machine reads.
type Credentials struct {
	stateDir      *os.Root
	configured    string
	localCodePath string

	mutex  sync.Mutex
	secret string
}

// OpenCredentials reads the secret kept in stateDir, the node's own state directory, if it keeps one.
// The configured code is the admin's pairing code from the node's config, "" for none. The core's
// local code is read beside coreSocket, the core's socket, when none is configured.
func OpenCredentials(stateDir *os.Root, configuredCode, coreSocket string) (*Credentials, error) {
	credentials := &Credentials{
		stateDir: stateDir, configured: strings.TrimSpace(configuredCode),
		localCodePath: coreSocket + nodeproto.LocalPairingCodeSuffix,
	}
	kept, err := stateDir.ReadFile(SecretFileName)
	switch {
	case errors.Is(err, fs.ErrNotExist):
	case err != nil:
		return nil, fmt.Errorf("read the node's secret: %w", err)
	default:
		credentials.secret = strings.TrimSpace(string(kept))
	}
	return credentials, nil
}

// bearer is the secret the node carries, "" before it has one.
func (credentials *Credentials) bearer() string {
	if credentials == nil {
		return ""
	}
	credentials.mutex.Lock()
	defer credentials.mutex.Unlock()
	return credentials.secret
}

// pairingCode is the code a hello or locked report carries: the configured one, or else the core's
// local one as its file says it now, "" when there is neither. It is carried with the secret too, so a
// secret the core no longer knows is traded again at once; a core that knows the secret ignores it.
func (credentials *Credentials) pairingCode() string {
	if credentials == nil {
		return ""
	}
	if credentials.configured != "" {
		return credentials.configured
	}
	file, err := os.Open(credentials.localCodePath)
	if err != nil {
		return ""
	}
	defer func() { _ = file.Close() }() //nolint:errcheck // read-only
	code := make([]byte, pairingCodeMaxBytes)
	read, _ := file.Read(code) //nolint:errcheck // a code not read is none; the core refuses the hello
	return strings.TrimSpace(string(code[:read]))
}

// keep keeps the secret the core's reply traded a pairing code for, in memory and in the state
// directory, mode 0600; "" keeps nothing. Memory keeps it when the file cannot, until the node starts
// again.
func (credentials *Credentials) keep(secret string) error {
	if credentials == nil || secret == "" {
		return nil
	}
	credentials.mutex.Lock()
	credentials.secret = secret
	credentials.mutex.Unlock()
	if err := atomics.WriteFile(credentials.stateDir, SecretFileName, []byte(secret), secretFileMode); err != nil {
		return fmt.Errorf("keep the node's secret: %w", err)
	}
	return nil
}
