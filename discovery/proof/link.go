// SPDX-License-Identifier: AGPL-3.0-or-later

package proof

import (
	"crypto/hkdf"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/url"
	"strings"

	"github.com/kstenerud/orpheum/discovery/safe32code"
)

// What a link's secret derives (D776 §12): the root key, salted by the origin the link was made
// under, and from it the hash a discovery locates the core by, the key an offer is proven under and
// the key the core proves its identity key by.
const (
	linkContextPrefix = "orpheum-link-v2\n"
	locateInfo        = "orpheum-locate"
	offerInfo         = "orpheum-offer"
	answerInfo        = "orpheum-answer"
	answerKeyPurpose  = "answer-key"
	directKeyPurpose  = "direct-key"
	derivedKeyBytes   = 32
)

// ErrNotAnOrigin is an origin that is not https or http, a host and at most a port.
var ErrNotAnOrigin = errors.New("not an origin: want https://host[:port]")

// CanonicalOrigin is origin as a link's root key is salted by it: its scheme and host in lower case,
// a default port dropped, nothing after the port (D776 §9). Only https and http are origins; a path,
// a query, a fragment or credentials are not.
func CanonicalOrigin(origin string) (string, error) {
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Host == "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" ||
		strings.Trim(parsed.Path, "/") != "" || parsed.Opaque != "" || strings.HasSuffix(parsed.Host, ":") {
		return "", ErrNotAnOrigin
	}
	scheme := strings.ToLower(parsed.Scheme)
	defaultPort := map[string]string{"https": "443", "http": "80"}[scheme]
	if defaultPort == "" {
		return "", ErrNotAnOrigin
	}
	host, port := strings.ToLower(parsed.Hostname()), parsed.Port()
	if strings.Contains(host, ":") {
		host = "[" + host + "]"
	}
	if port == "" || port == defaultPort {
		return scheme + "://" + host, nil
	}
	return scheme + "://" + host + ":" + port, nil
}

// LinkRoot is a link's root key (PRK) and the context C it was made under, from which every value
// the link proves is derived when needed (D776 §11, §12). No one keeps the root key: the core's auth
// seals the link's text and derives the root from it again when asked, the together hub holds its
// links in memory only, and the client derives it from the link.
type LinkRoot struct {
	key     []byte
	context string
}

// NewLinkRoot is the root key of a link's secret, as typed or written, made under origin:
// HKDF-Extract(SHA-256, salt = C, IKM = the secret's canonical form), C being "orpheum-link-v2\n"
// and the canonical origin.
func NewLinkRoot(origin, secret string) (LinkRoot, error) {
	canonical, err := safe32code.ReadSecret(secret)
	if err != nil {
		return LinkRoot{}, fmt.Errorf("a link's secret: %w", err)
	}
	context, err := linkContext(origin)
	if err != nil {
		return LinkRoot{}, err
	}
	key, err := hkdf.Extract(sha256.New, []byte(canonical), []byte(context))
	if err != nil {
		return LinkRoot{}, fmt.Errorf("a link's root key: %w", err)
	}
	return LinkRoot{key: key, context: context}, nil
}

// OpenLinkRoot is a root key kept, opened again with the origin its link was made under.
func OpenLinkRoot(origin string, key []byte) (LinkRoot, error) {
	if len(key) != sha256.Size {
		return LinkRoot{}, errors.New("a link's root key is a SHA-256's length")
	}
	context, err := linkContext(origin)
	if err != nil {
		return LinkRoot{}, err
	}
	return LinkRoot{key: append([]byte(nil), key...), context: context}, nil
}

// linkContext is C for origin.
func linkContext(origin string) (string, error) {
	canonical, err := CanonicalOrigin(origin)
	if err != nil {
		return "", err
	}
	return linkContextPrefix + canonical, nil
}

// Key is the root key itself, as the test vectors give it (PRK); the core keeps the link, not this.
func (root LinkRoot) Key() []byte { return append([]byte(nil), root.key...) }

// IsZero is a root of no link.
func (root LinkRoot) IsZero() bool { return root.key == nil }

// expand is HKDF-Expand(PRK, info, 32), which for SHA-256 is its first block alone,
// T(1) = HMAC(PRK, info ‖ 0x01) (RFC 5869 §2.3): written out, it has no length to refuse.
func (root LinkRoot) expand(info string) []byte {
	block := hmac.New(sha256.New, root.key)
	// A hash.Hash's Write never returns an error (its documentation).
	_, _ = block.Write([]byte(info))
	_, _ = block.Write([]byte{1})
	return block.Sum(nil)[:derivedKeyBytes]
}

// LocateHash is the hash a discovery finds the core by and never learns the secret from:
// HKDF-Expand(PRK, "orpheum-locate", 32), base64url, unpadded.
func (root LinkRoot) LocateHash() string {
	return base64.RawURLEncoding.EncodeToString(root.expand(locateInfo))
}

// OfferKey is what an offer made through the link is proven under (Offer):
// HKDF-Expand(PRK, "orpheum-offer", 32).
func (root LinkRoot) OfferKey() []byte { return root.expand(offerInfo) }

// answerKey is K_ans, which the core proves its identity key under: HKDF-Expand(PRK, "orpheum-answer", 32).
func (root LinkRoot) answerKey() []byte { return root.expand(answerInfo) }

// KeyProof proves to the link's holder that publicKey is the key of the core holding the link's
// secret, over the answer it signed with it: HMAC-SHA256(K_ans, "orpheum-discovery-v1:answer-key\n" ‖
// b64url(publicKey) ‖ "\n" ‖ Answer.Message()), raw. A discovery that relays the answer holds no
// K_ans, so it cannot put its own key in the answer (D776 §4, §12).
func (root LinkRoot) KeyProof(publicKey Key, answer Answer) []byte {
	return root.keyProofOver(publicKey, answer.Message())
}

func (root LinkRoot) keyProofOver(publicKey Key, message []byte) []byte {
	mac := hmac.New(sha256.New, root.answerKey())
	_, _ = mac.Write([]byte(prefix + answerKeyPurpose + "\n" + KeyLabel(publicKey) + "\n"))
	_, _ = mac.Write(message)
	return mac.Sum(nil)
}

// VerifyKeyProof is whether proven is KeyProof's under the link over publicKey and answer, compared
// in constant time.
func (root LinkRoot) VerifyKeyProof(publicKey Key, answer Answer, proven []byte) bool {
	return !root.IsZero() && hmac.Equal(root.KeyProof(publicKey, answer), proven)
}

// DirectProof proves publicKey the core's over a direct path, where no answer is signed, to a client
// holding the link: HMAC-SHA256(K_ans, "orpheum-discovery-v1:direct-key\n" ‖ coreId ‖ "\n" ‖ C ‖ "\n" ‖
// b64url(nonce) ‖ "\n" ‖ b64url(publicKey)), raw, over the client's fresh nonce (D776 §10, §12).
func (root LinkRoot) DirectProof(coreID string, nonce []byte, publicKey Key) []byte {
	mac := hmac.New(sha256.New, root.answerKey())
	_, _ = mac.Write([]byte(prefix + directKeyPurpose + "\n" + coreID + "\n" + root.context + "\n" +
		base64.RawURLEncoding.EncodeToString(nonce) + "\n" + KeyLabel(publicKey)))
	return mac.Sum(nil)
}

// VerifyDirectProof is whether proven is DirectProof's under the link, compared in constant time.
func (root LinkRoot) VerifyDirectProof(coreID string, nonce []byte, publicKey Key, proven []byte) bool {
	return !root.IsZero() && hmac.Equal(root.DirectProof(coreID, nonce, publicKey), proven)
}
