// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
)

// A node's work seal (the API integrity audit, 2026-12-31, H1): an HMAC-SHA256 over the node's id,
// the attempt the work was given as (its job's id and the attempt's token) and the work the core gave
// it, by a key derived from secret.key, sent with the work and echoed with each result. Only the core
// holds the key, so a result whose echoed work carries the seal is of work the core gave that node, as
// that attempt: a node cannot name another node's files, nor work it was never given, nor pair work
// given as one attempt with another attempt's token (the audit of 2026-12-30, §2).
const (
	// The domain the seal's key is derived from secret.key's under, so the seal reveals nothing of it
	// and no other use of the key makes the same bytes.
	workSealKeyDomain = "orpheum node work seal key v1"
	// The domain that begins what the seal is over: v2 binds the attempt, which v1 did not.
	workSealDomain = "orpheum node work seal v2"
)

// SealWork is the seal, in hex, key makes for work, encoded without its bytes, given to the node nodeID
// as the attempt token at the job jobID.
func (key Key) SealWork(nodeID, jobID int64, token string, work []byte) string {
	return hex.EncodeToString(key.workSeal(nodeID, jobID, token, work))
}

// IsWorkSealOf says whether seal is the one key makes for work given to the node nodeID as the attempt
// token at the job jobID: false for any other node's, any other attempt's or job's, any other work's,
// or a seal another key made.
func (key Key) IsWorkSealOf(nodeID, jobID int64, token string, work []byte, seal string) bool {
	decoded, err := hex.DecodeString(seal)
	return err == nil && hmac.Equal(key.workSeal(nodeID, jobID, token, work), decoded)
}

// workSeal is the seal's bytes. Every part but the last is of a fixed length or prefixed by its length,
// so no two attempts' parts run together into the same bytes.
func (key Key) workSeal(nodeID, jobID int64, token string, work []byte) []byte {
	derived := hmac.New(sha256.New, key.material[:])
	_, _ = derived.Write([]byte(workSealKeyDomain)) // a hash's Write never fails
	seal := hmac.New(sha256.New, derived.Sum(nil))
	_, _ = seal.Write([]byte(workSealDomain))
	_, _ = seal.Write([]byte{0})
	_, _ = seal.Write(binary.BigEndian.AppendUint64(nil, uint64(nodeID))) //nolint:gosec // its bits, as they are
	_, _ = seal.Write(binary.BigEndian.AppendUint64(nil, uint64(jobID)))  //nolint:gosec // its bits, as they are
	_, _ = seal.Write(binary.BigEndian.AppendUint64(nil, uint64(len(token))))
	_, _ = seal.Write([]byte(token))
	_, _ = seal.Write(work)
	return seal.Sum(nil)
}
