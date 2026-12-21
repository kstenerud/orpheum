// SPDX-License-Identifier: AGPL-3.0-or-later

package link

import (
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"net/url"
	"strings"

	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/discovery/safe32code"
)

// The kinds of link a core makes, each its path's one letter (D776 §1).
const (
	// KindRegister is a registration link or an invitation.
	KindRegister = "r"
	// KindTogether is a Watch Together invite.
	KindTogether = "t"
	// KindOwn is a person's own link, the registration link that brought them, kept.
	KindOwn = "s"
	// KindPairing is a pairing QR's.
	KindPairing = "p"
)

// locatorLabel separates a locator's hash from any other.
const locatorLabel = "orpheum-locator"

// ErrNotALink is text that is not a core's link.
var ErrNotALink = errors.New("not an Orpheum link: want <origin>/<kind>#<secret>")

// Link is a link a core makes: its client's origin, canonical (proof.CanonicalOrigin), the kind's
// letter, and the secret, in its canonical form (safe32code.ReadSecret). Nothing else follows `#`:
// the core is the origin's (D776 §1).
type Link struct {
	Origin, Kind, Secret string
}

// String is the link as it is shown and copied, all in lower case.
func (made Link) String() string {
	return made.Origin + "/" + made.Kind + "#" + made.Secret
}

// Root is the link's root key, from which every value it proves is derived (proof.NewLinkRoot).
func (made Link) Root() (proof.LinkRoot, error) {
	return proof.NewLinkRoot(made.Origin, made.Secret)
}

// New is a link of kind at origin with secret, each read to its canonical form, or ErrNotALink.
func New(origin, kind, secret string) (Link, error) {
	canonical, err := proof.CanonicalOrigin(origin)
	if err != nil {
		return Link{}, fmt.Errorf("%w: %w", ErrNotALink, err)
	}
	kind = strings.ToLower(kind)
	if !isKind(kind) {
		return Link{}, fmt.Errorf("%w: no kind %q", ErrNotALink, kind)
	}
	read, err := safe32code.ReadSecret(secret)
	if err != nil {
		return Link{}, fmt.Errorf("%w: %w", ErrNotALink, err)
	}
	return Link{Origin: canonical, Kind: kind, Secret: read}, nil
}

// Read reads a link as shown, copied or scanned from a QR in upper case: an origin, a path of one
// kind's letter in either case, and the secret after `#` in either case, its confusables folded.
func Read(text string) (Link, error) {
	parsed, err := url.Parse(text)
	if err != nil || parsed.RawQuery != "" || parsed.User != nil || len(parsed.Path) != 2 || parsed.Path[0] != '/' {
		return Link{}, ErrNotALink
	}
	return New(parsed.Scheme+"://"+parsed.Host, parsed.Path[1:], parsed.Fragment)
}

// isKind is whether letter is a kind's.
func isKind(letter string) bool {
	switch letter {
	case KindRegister, KindTogether, KindOwn, KindPairing:
		return true
	}
	return false
}

// NewSecret is a new link's secret: 145 bits of random, 29 characters of safe32 (D776 §2).
func NewSecret(random io.Reader) (string, error) {
	var raw [safe32code.SecretBytes]byte
	if _, err := io.ReadFull(random, raw[:]); err != nil {
		return "", fmt.Errorf("make a link's secret: %w", err)
	}
	return safe32code.WriteSecret(raw), nil
}

// LocatorHash is the hash a core registers a device locator by, the random token it hands a device
// over the direct path once the device signed in: SHA-256 over "orpheum-locator" and the locator,
// base64url, unpadded. The device sends the locator; the discovery compares its hash with the set
// the core registered and never holds the locator itself (the protocol's §3.1; C3, S11).
func LocatorHash(locator string) string {
	digest := sha256.Sum256([]byte(locatorLabel + locator))
	return base64.RawURLEncoding.EncodeToString(digest[:])
}
