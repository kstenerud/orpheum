// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"errors"
	"net/http"
	"strings"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/proof"
)

// rekey takes the core's statement of its key's change, sent over a session of its old key: both
// keys signed it, its old key is the one held, its sequence one more than the last. It binds the new
// key to the core's id, keeps the statement in the chain beside the record, and ends every session
// and the signalling connection of the old key (D617 §6.4, §6.5; the protocol's §2.8, C4). The very
// statement held already is answered as taken, so a core whose answer was lost sends it again safely;
// a second change of a sequence held means the old key is in other hands: refused, and logged for
// the operator (D617 §6.7).
func (discovery *Discovery) rekey(writer http.ResponseWriter, request *http.Request, held Core) {
	var asked discoveryproto.RekeyRequest
	if !read(writer, request, &asked) {
		return
	}
	var taken proof.Rekey
	err := discovery.parts.Store.Update(func(record *Record) error {
		core := record.Core
		if core == nil || core.ID != held.ID {
			return ErrNoCore
		}
		heldKey, keyErr := proof.ParseKey(core.PublicKey)
		if keyErr != nil {
			return keyErr
		}
		chain := make([]proof.SignedRekey, 0, len(core.Rekeys))
		for _, kept := range core.Rekeys {
			chain = append(chain, proof.SignedRekey(kept))
		}
		rekey, checkErr := proof.CheckRekey(heldKey, core.ID, chain, proof.SignedRekey(asked.Rekey))
		if checkErr != nil {
			return checkErr
		}
		core.PublicKey, core.Rekeys = rekey.New.Encoding(), append(core.Rekeys, asked.Rekey)
		taken = rekey
		return nil
	})
	switch {
	case errors.Is(err, proof.ErrRekeyAlreadyTaken):
		writer.WriteHeader(http.StatusNoContent)
		return
	case errors.Is(err, proof.ErrRekeyEquivocation):
		discovery.parts.Logger.ErrorContext(request.Context(),
			"discovery: a second key change of a sequence held, signed by the core's old key: "+
				"the old key is in other hands",
			eventKey, "discoveryRekeyEquivocation", "coreId", held.ID)
		refuse(writer, http.StatusConflict, discoveryproto.RefusalRekey, err.Error())
		return
	case errors.Is(err, proof.ErrUnknownKeyAlgorithm):
		refuse(writer, http.StatusBadRequest, discoveryproto.RefusalRekey, err.Error())
		return
	case isRekeyRefusal(err):
		refuse(writer, http.StatusConflict, discoveryproto.RefusalRekey, err.Error())
		return
	case err != nil:
		discovery.fail(writer, request, err)
		return
	}
	discovery.forgetSessions("the core changed its key")
	discovery.parts.Logger.InfoContext(request.Context(), "discovery: the core changed its key",
		eventKey, "discoveryCoreRekeyed", "coreId", held.ID, "sequence", taken.Sequence,
		"algorithm", taken.New.Algorithm(), "fingerprint", proof.Fingerprint(taken.New))
	writer.WriteHeader(http.StatusNoContent)
}

// isRekeyRefusal is whether err is a statement the discovery refuses, rather than its own failure.
func isRekeyRefusal(err error) bool {
	for _, refusal := range []error{
		proof.ErrRekeyNotSigned, proof.ErrRekeyNotTheHeldKey, proof.ErrRekeyAnotherCore,
		proof.ErrRekeyOutOfSequence, proof.ErrNotARekey, ErrNoCore,
	} {
		if errors.Is(err, refusal) {
			return true
		}
	}
	return false
}

// rekeys answers the chain of the core's key changes, oldest first, to anyone who names its id, as a
// locate is answered: the keys signed it, so the discovery can withhold it but not alter it. A core
// it does not hold, or one that never changed its key, has none, so the answer tells no one which
// cores it holds (D617 §6.3).
func (discovery *Discovery) rekeys(writer http.ResponseWriter, request *http.Request, coreID string) {
	record, err := discovery.parts.Store.Read()
	if err != nil {
		discovery.fail(writer, request, err)
		return
	}
	chain := []discoveryproto.SignedRekey{}
	if record.Core != nil && record.Core.ID == coreID {
		chain = append(chain, record.Core.Rekeys...)
	}
	answer(writer, discoveryproto.RekeysResponse{Rekeys: chain})
}

// rekeysCoreID is the core a GET of RekeysPath names; false for any other path.
func rekeysCoreID(path string) (string, bool) {
	rest, isCores := strings.CutPrefix(path, discoveryproto.PathCores)
	coreID, isRekeys := strings.CutSuffix(rest, "/rekeys")
	return coreID, isCores && isRekeys && coreID != "" && !strings.Contains(coreID, "/")
}
