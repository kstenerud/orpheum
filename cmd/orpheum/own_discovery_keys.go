// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"crypto/ed25519"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"

	"github.com/kstenerud/orpheum/discovery/addressdoc"
	"github.com/kstenerud/orpheum/discovery/single"
	"github.com/kstenerud/orpheum/discovery/trust"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// The key set's files in a household's own discovery's state directory: the everyday key, readable by
// its owner alone as the core's TLS key is (D194), and the root chain's genesis with the last address
// document's sequence. The recovery key is in neither: it is printed once, at the first start (D395).
const (
	discoveryEverydayFile = "everyday-key"
	discoveryChainFile    = "chain.json"
	discoveryPublished    = "published"
)

// discoveryDocumentLasts is how long a signed address document holds: a year, as the development
// discovery's; each start signs it anew.
const discoveryDocumentLasts = 365 * 24 * time.Hour

// The labels of the key set's two keys in its root statement.
const (
	discoveryRecoveryLabel = "recovery"
	discoveryEverydayLabel = "everyday"
)

// discoveryChain is the chain file: the genesis statement, whose hash is the discovery's identity,
// and the sequence of the address document signed last, which only rises.
type discoveryChain struct {
	Genesis  trust.Signed `json:"genesis"`
	Sequence int64        `json:"sequence"`
}

// discoveryKeys is a household's own discovery's key set, as its state directory keeps it.
type discoveryKeys struct {
	stateDir, published, identity string
	everyday                      ssh.Signer
	chain                         discoveryChain
}

var errNoEverydayKey = errors.New("the state directory holds the discovery's chain but not its everyday key: " +
	"restore the state directory from its backup")

// openDiscoveryKeys is the key set in stateDir. At the first start, when it holds none, it makes one:
// a recovery key that signs the genesis, printed on stdout this once and kept nowhere, and an
// everyday key that signs the address documents, kept; it prints the identity and the root keys'
// fingerprints beside it, for the admin to compare with what the core's Remote access page shows.
func openDiscoveryKeys(stateDir string, now time.Time, random io.Reader, stdout io.Writer) (*discoveryKeys, error) {
	if err := os.MkdirAll(stateDir, 0o700); err != nil {
		return nil, fmt.Errorf("make the discovery's state directory: %w", err)
	}
	keys := &discoveryKeys{stateDir: stateDir, published: filepath.Join(stateDir, discoveryPublished)}
	text, err := os.ReadFile(filepath.Join(stateDir, discoveryChainFile)) //nolint:gosec // the operator's state
	switch {
	case errors.Is(err, fs.ErrNotExist):
		madeErr := keys.makeSet(now, random, stdout)
		return keys, madeErr
	case err != nil:
		return nil, fmt.Errorf("read the discovery's chain: %w", err)
	}
	if err = strictjson.Decode(bytes.NewReader(text), &keys.chain); err != nil {
		return nil, fmt.Errorf("read the discovery's chain: %w", err)
	}
	private, err := os.ReadFile(filepath.Join(stateDir, discoveryEverydayFile)) //nolint:gosec // as above
	if errors.Is(err, fs.ErrNotExist) {
		return nil, errNoEverydayKey
	}
	if err != nil {
		return nil, fmt.Errorf("read the discovery's everyday key: %w", err)
	}
	if keys.everyday, err = ssh.ParsePrivateKey(private); err != nil {
		return nil, fmt.Errorf("read the discovery's everyday key: %w", err)
	}
	checkErr := keys.check()
	return keys, checkErr
}

// makeSet makes the key set, keeps the everyday key and the chain, and prints the recovery key.
func (keys *discoveryKeys) makeSet(now time.Time, random io.Reader, stdout io.Writer) error {
	_, recoveryPrivate, err := ed25519.GenerateKey(random)
	if err != nil {
		return fmt.Errorf("make the discovery's recovery key: %w", err)
	}
	_, everydayPrivate, err := ed25519.GenerateKey(random)
	if err != nil {
		return fmt.Errorf("make the discovery's everyday key: %w", err)
	}
	recovery, err := ssh.NewSignerFromKey(recoveryPrivate)
	if err != nil {
		return fmt.Errorf("make the discovery's recovery key: %w", err)
	}
	if keys.everyday, err = ssh.NewSignerFromKey(everydayPrivate); err != nil {
		return fmt.Errorf("make the discovery's everyday key: %w", err)
	}
	root := trust.Root{
		Chain: trust.ChainDiscovery, Version: 1, Issued: now,
		Keys: []trust.RootKey{
			rootKey(trust.RoleRecovery, recovery.PublicKey(), discoveryRecoveryLabel),
			rootKey(trust.RoleEveryday, keys.everyday.PublicKey(), discoveryEverydayLabel),
		},
		Thresholds: map[trust.Role]int{trust.RoleEveryday: 1, trust.RoleRecovery: 1},
	}
	if keys.chain.Genesis, err = signedBy(recovery, trust.NamespaceDiscoveryRoot, root.Payload); err != nil {
		return err
	}
	everydayBlock, err := ssh.MarshalPrivateKey(everydayPrivate, discoveryEverydayLabel)
	if err != nil {
		return fmt.Errorf("write the discovery's everyday key: %w", err)
	}
	// The everyday key first: a chain kept without it is refused at the next start.
	if writeErr := keys.write(discoveryEverydayFile, pem.EncodeToMemory(everydayBlock)); writeErr != nil {
		return writeErr
	}
	if keepErr := keys.keepChain(); keepErr != nil {
		return keepErr
	}
	if checkErr := keys.check(); checkErr != nil {
		return checkErr
	}
	recoveryBlock, err := ssh.MarshalPrivateKey(recoveryPrivate, discoveryRecoveryLabel)
	if err != nil {
		return fmt.Errorf("write the discovery's recovery key: %w", err)
	}
	_, err = fmt.Fprintf(stdout, "The discovery's recovery key, shown this once and kept nowhere (D395). Keep it "+
		"offline, away from this machine: it alone changes the discovery's keys, and recovers them if this "+
		"machine is lost.\n\n%s\nThe discovery's identity: %s\nIts root keys: %s\n",
		pem.EncodeToMemory(recoveryBlock), keys.identity, strings.Join(fingerprints(root), ", "))
	return err
}

// rootKey is public as the root statement lists it, in role.
func rootKey(role trust.Role, public ssh.PublicKey, label string) trust.RootKey {
	return trust.RootKey{
		Role: role, Public: public, Text: strings.TrimSpace(string(ssh.MarshalAuthorizedKey(public))), Label: label,
	}
}

// fingerprints are root's keys' fingerprints, as the core's Remote access page shows them.
func fingerprints(root trust.Root) []string {
	listed := make([]string, 0, len(root.Keys))
	for _, key := range root.Keys {
		listed = append(listed, trust.Fingerprint(key.Public))
	}
	return listed
}

// check checks the genesis as a core does and that the everyday key is the one it lists, and takes
// the discovery's identity from it.
func (keys *discoveryKeys) check() error {
	chain, err := trust.Genesis(trust.ChainDiscovery, keys.chain.Genesis)
	if err != nil {
		return fmt.Errorf("the discovery's chain: %w", err)
	}
	everyday := trust.Fingerprint(keys.everyday.PublicKey())
	for _, key := range chain.Current().Keys {
		if key.Role == trust.RoleEveryday && trust.Fingerprint(key.Public) == everyday {
			keys.identity = chain.ID()
			return nil
		}
	}
	return errors.New("the discovery's everyday key is not the one its chain lists: " +
		"restore the state directory from its backup")
}

// publish signs document under the key set, at the next sequence, and publishes it with the chain
// into the published directory, which the discovery serves under /.well-known/.
func (keys *discoveryKeys) publish(document addressdoc.Document) error {
	keys.chain.Sequence++
	if err := keys.keepChain(); err != nil {
		return err
	}
	document.ID, document.Sequence = keys.identity, keys.chain.Sequence
	signed, err := signedBy(keys.everyday, trust.NamespaceDiscoveryAddress, document.Payload)
	if err != nil {
		return err
	}
	files := append(trust.ChainFiles(addressdoc.RootPathPrefix, []trust.Signed{keys.chain.Genesis}),
		trust.Published{Path: addressdoc.DocumentPath, Signed: signed})
	return trust.Publish(keys.published, files)
}

// keepChain writes the chain file whole.
func (keys *discoveryKeys) keepChain() error {
	text, err := json.Marshal(keys.chain)
	if err != nil {
		return fmt.Errorf("write the discovery's chain: %w", err)
	}
	return keys.write(discoveryChainFile, text)
}

// write writes name in the state directory whole, readable by its owner alone.
func (keys *discoveryKeys) write(name string, contents []byte) error {
	if err := single.WriteWhole(filepath.Join(keys.stateDir, name), contents); err != nil {
		return fmt.Errorf("write the discovery's %s: %w", name, err)
	}
	return nil
}
