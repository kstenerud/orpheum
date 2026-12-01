// SPDX-License-Identifier: AGPL-3.0-or-later

package relaypair

import (
	"bytes"
	"crypto/rand"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/relaycred"
)

// Each side's proof is its own, and a proof made under another code, over another connection's
// exporter or for another household proves nothing.
func TestProofs_DifferBySideAndFailOnAnyOtherCodeExporterOrHousehold(t *testing.T) {
	t.Parallel()
	exporter := bytes.Repeat([]byte{7}, 32)
	household := Household("core-1")
	core := CoreProof("abcd-efgh-jkmn", exporter, household)
	if !Proves(core, CoreProof("abcd-efgh-jkmn", exporter, household)) {
		t.Fatal("a proof does not prove itself")
	}
	if Proves(core, RelayProof("abcd-efgh-jkmn", exporter, household)) {
		t.Error("the core's proof is the relay's")
	}
	for name, other := range map[string][]byte{
		"another code":      CoreProof("abcd-efgh-jkmp", exporter, household),
		"another exporter":  CoreProof("abcd-efgh-jkmn", bytes.Repeat([]byte{8}, 32), household),
		"another household": CoreProof("abcd-efgh-jkmn", exporter, Household("core-2")),
	} {
		if Proves(core, other) {
			t.Errorf("%s: the proof still holds", name)
		}
	}
}

// A code is twelve safe32 characters in groups of four, read back however a person types it.
func TestNewCode_IsTwelveSafe32CharactersReadAsTyped(t *testing.T) {
	t.Parallel()
	code, err := NewCode(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if len(code) != CodeChars+2 || strings.Count(code, "-") != 2 {
		t.Fatalf("code %q; want twelve characters in three groups", code)
	}
	typed := strings.ToUpper(strings.ReplaceAll(code, "-", " "))
	if read, readErr := ReadCode(typed); readErr != nil || read != code {
		t.Errorf("ReadCode(%q) = %q, %v; want %q", typed, read, readErr, code)
	}
	if _, readErr := ReadCode(code[:9]); readErr == nil {
		t.Error("a code too short was read")
	}
}

// A household's name is relaycred's form, the same for one core each time and another for
// another core.
func TestHousehold_IsACredentialsHouseholdOneACore(t *testing.T) {
	t.Parallel()
	one, again, other := Household("core-1"), Household("core-1"), Household("core-2")
	if one != again || one == other {
		t.Fatalf("households %q, %q, %q; want the first two the same and the third another", one, again, other)
	}
	_, err := relaycred.Credential{
		ExpiresAt: time.Unix(4_000_000_000, 0), Role: relaycred.RoleClient, Household: one, Kbps: 1,
	}.Username()
	if err != nil {
		t.Errorf("household %q is not a credential's: %v", one, err)
	}
}

// A message is one line: what is sent is read back, and a line past the bound, one unended,
// a key twice or a second document is refused.
func TestReceive_ReadsOneBoundedLineStrictly(t *testing.T) {
	t.Parallel()
	var line bytes.Buffer
	sent := Hello{Version: Version, Household: Household("core-1"), Proof: []byte{1, 2, 3}}
	if err := Send(&line, sent); err != nil {
		t.Fatal(err)
	}
	var read Hello
	if err := Receive(&line, &read); err != nil || read.Household != sent.Household ||
		!bytes.Equal(read.Proof, sent.Proof) {
		t.Fatalf("read %+v, %v; want %+v", read, err, sent)
	}
	for name, text := range map[string]string{
		"past the bound":    `{"version":1,"household":"` + strings.Repeat("a", MaxMessageBytes) + `"}` + "\n",
		"a key twice":       `{"version":1,"version":2}` + "\n",
		"no line's end":     `{"version":1}`,
		"a second document": `{"version":1} {"version":2}` + "\n",
	} {
		if err := Receive(strings.NewReader(text), &read); err == nil {
			t.Errorf("%s: read", name)
		}
	}
	if err := Send(&line, Hello{Household: strings.Repeat("a", MaxMessageBytes)}); !errors.Is(err, ErrTooLong) {
		t.Errorf("sending past the bound: %v; want ErrTooLong", err)
	}
}
