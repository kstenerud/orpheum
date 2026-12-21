// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"context"
	"errors"
	"fmt"
)

// LinkNonceBytes is the length of the fresh nonce a client sends for a link's proof of the key
// (D776 §10).
const LinkNonceBytes = 32

// ErrNoLink is a locate hash no live link of the core's has: a wrong secret, or a link used, withdrawn
// or ended.
var ErrNoLink = errors.New("no live link has that hash")

// ErrBadNonce is a nonce that is not LinkNonceBytes long.
var ErrBadNonce = errors.New("the nonce is not 32 bytes")

// LinkProof is what the core answers a client that reached it directly by a link, not through the
// discovery: its id at the discovery, empty while it has none, its identity key's encoding, and the
// link's MAC over the nonce, the link's origin, the id and the key (proof.LinkRoot.DirectProof), by
// which a client holding only the link takes the key before it checks the client manifest against
// it (D776 §10, §12).
type LinkProof struct {
	CoreID    string
	PublicKey []byte
	Proof     []byte
}

// ProveKeyByLink is the link's proof of the core's key for the client that sent nonce with the link's
// locate hash; ErrNoLink when no live link has the hash, ErrBadNonce for a nonce of the wrong length.
func (service *Service) ProveKeyByLink(ctx context.Context, hash string, nonce []byte) (LinkProof, error) {
	if len(nonce) != LinkNonceBytes {
		return LinkProof{}, ErrBadNonce
	}
	if service.parts.LinkRoot == nil || hash == "" {
		return LinkProof{}, ErrNoLink
	}
	root, isLink, err := service.parts.LinkRoot(ctx, hash)
	switch {
	case err != nil:
		return LinkProof{}, fmt.Errorf("look up a link: %w", err)
	case !isLink:
		return LinkProof{}, ErrNoLink
	}
	coreID, public := service.Status().CoreID, service.currentKey().Public()
	return LinkProof{
		CoreID: coreID, PublicKey: public.Encoding(), Proof: root.DirectProof(coreID, nonce, public),
	}, nil
}
