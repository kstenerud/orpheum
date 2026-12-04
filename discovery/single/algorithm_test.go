// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
)

// A core enrolling under a key of an algorithm this discovery does not know is told so by name, so
// its admin updates the discovery rather than doubting the core's signature; a key that is no key at
// all is refused as a bad signature, as before (D617 §3).
func TestEnrol_AKeyOfAnUnknownAlgorithmIsRefusedByName(t *testing.T) {
	t.Parallel()
	built := newStage(t)
	signer := newKey(t)
	word := "mldsa65"
	typed := binary.BigEndian.AppendUint32(nil, uint32(len(word))) //nolint:gosec // G115: a 7-letter word
	typed = append(typed, word...)
	typed = binary.BigEndian.AppendUint32(typed, 1952)
	typed = append(typed, make([]byte, 1952)...)
	for name, want := range map[string]struct {
		publicKey []byte
		status    int
		text      string
	}{
		"a key of mldsa65": {typed, http.StatusBadRequest, "an algorithm this version does not know (mldsa65)"},
		"a key of 8 bytes": {make([]byte, 8), http.StatusForbidden, "not over a nonce"},
	} {
		var sent bytes.Buffer
		if err := json.NewEncoder(&sent).Encode(discoveryproto.EnrolRequest{
			PublicKey: want.publicKey, Nonce: built.nonce(t, signer), Signature: make([]byte, 64),
		}); err != nil {
			t.Fatal(err)
		}
		request, err := http.NewRequestWithContext(t.Context(), http.MethodPost,
			built.server.URL+discoveryproto.PathEnrol, &sent)
		if err != nil {
			t.Fatal(err)
		}
		request.Header.Set(discoveryproto.ProtocolHeader, discoveryproto.ProtocolVersion)
		response, err := built.server.Client().Do(request)
		if err != nil {
			t.Fatal(err)
		}
		body, err := io.ReadAll(response.Body)
		_ = response.Body.Close() //nolint:errcheck // read in full
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != want.status || !strings.Contains(string(body), want.text) {
			t.Errorf("%s: answered %d %q; want %d naming %q", name, response.StatusCode, body, want.status, want.text)
		}
	}
}
