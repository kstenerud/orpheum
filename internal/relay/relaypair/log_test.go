// SPDX-License-Identifier: AGPL-3.0-or-later

package relaypair

import (
	"bytes"
	"errors"
	"strings"
	"testing"
)

// A core's proof of its secret proves only that secret, on that connection, for that household,
// and is no pairing proof made under the same text.
func TestLogProof_FailsOnAnyOtherSecretExporterOrHouseholdAndIsNoPairingProof(t *testing.T) {
	t.Parallel()
	exporter := bytes.Repeat([]byte{7}, 32)
	household := Household("core-1")
	const secret = "the-households-secret-of-forty-three-chars"
	proof := LogProof(secret, exporter, household)
	if !Proves(proof, LogProof(secret, exporter, household)) {
		t.Fatal("a proof does not prove itself")
	}
	for name, other := range map[string][]byte{
		"another secret":    LogProof(secret+"x", exporter, household),
		"another exporter":  LogProof(secret, bytes.Repeat([]byte{8}, 32), household),
		"another household": LogProof(secret, exporter, Household("core-2")),
		"a pairing proof":   CoreProof(secret, exporter, household),
	} {
		if Proves(proof, other) {
			t.Errorf("the proof proves %s", name)
		}
	}
}

// A relay's recent log is read under its own bound, far above a pairing message's, and a line past
// it is refused.
func TestReceiveLogAnswer_ReadsALogPastAMessagesBoundUpToItsOwn(t *testing.T) {
	t.Parallel()
	var sent LogAnswer
	sent.Version = Version
	sent.Log.EarlierFailure = strings.Repeat("x", 2*MaxMessageBytes)
	var wire bytes.Buffer
	if err := SendLogAnswer(&wire, sent); err != nil {
		t.Fatal(err)
	}
	var read LogAnswer
	if err := ReceiveLogAnswer(&wire, &read); err != nil || read.Log.EarlierFailure != sent.Log.EarlierFailure {
		t.Fatalf("read %d characters, %v; want the answer whole", len(read.Log.EarlierFailure), err)
	}
	long := strings.NewReader(strings.Repeat(" ", MaxLogAnswerBytes) + "{}\n")
	if err := ReceiveLogAnswer(long, &read); !errors.Is(err, ErrTooLong) {
		t.Fatalf("an answer past its bound read with %v; want ErrTooLong", err)
	}
}
