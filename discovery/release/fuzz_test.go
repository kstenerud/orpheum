// SPDX-License-Identifier: AGPL-3.0-or-later

package release_test

import (
	"reflect"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/discovery/trust"
	"github.com/kstenerud/orpheum/discovery/trust/trusttest"
)

// aPayload is aRecord's payload, needing a discovery's major and naming its latest's provenance, for
// the seeds.
func aPayload(tb testing.TB) []byte {
	tb.Helper()
	record := aRecord("op1-x")
	record.Needs = map[string]release.Needs{"v0.3.3": {"discovery": "2"}}
	record.Provenance = map[string]release.Provenance{"v0.3.3": {
		Commit: strings.Repeat("0", 40), Build: "https://ci.example/runs/1", SBOM: digestB,
	}}
	payload, err := record.Payload()
	if err != nil {
		tb.Fatal(err)
	}
	return payload
}

// Whatever a record's payload holds, Parse refuses it or reads it, and never panics; a record it
// reads writes a payload that reads back as the same record.
func FuzzParse(f *testing.F) {
	payload := aPayload(f)
	f.Add(payload)
	f.Add([]byte(strings.Replace(string(payload), "sequence 4", "sequence -1", 1)))
	f.Add([]byte(strings.Replace(string(payload), "image v0.3.3", "image v0.3.3-rc.1", 1)))
	f.Add([]byte(strings.Replace(string(payload), "needs v0.3.3 discovery=2", "needs v0.3.3 discovery=x !y", 1)))
	f.Add([]byte(string(payload) + "!critical 1\n"))
	f.Add([]byte("orpheum release 1\n"))
	f.Fuzz(func(t *testing.T, payload []byte) {
		record, err := release.Parse(payload)
		if err != nil {
			return
		}
		written, err := record.Payload()
		if err != nil {
			t.Fatalf("%q read as %+v, which does not write: %v", payload, record, err)
		}
		again, err := release.Parse(written)
		if err != nil || !reflect.DeepEqual(again, record) {
			t.Fatalf("%q read as %+v; written as %q it reads as %+v, %v", payload, record, written, again, err)
		}
	})
}

// A signed record changed in any byte is never taken: Open takes only the payload its publisher's
// key signed, whatever is done to the signature beside it, and never panics.
func FuzzOpen_AChangedRecordIsNeverTaken(f *testing.F) {
	everyday := trusttest.HardwareKey(f, "e1")
	chain := trusttest.NewChain(f, trust.ChainPublisher, []trusttest.Key{everyday},
		[]trusttest.Key{trusttest.HardwareKey(f, "r1")})
	held := chain.Follower(f)
	record := aRecord(chain.ID())
	payload, err := record.Payload()
	if err != nil {
		f.Fatal(err)
	}
	original := trusttest.Sign(f, trust.NamespaceRelease, payload, everyday)
	if opened, openErr := release.Open(original, held); openErr != nil || !reflect.DeepEqual(opened, record) {
		f.Fatalf("the record as signed = %+v, %v", opened, openErr)
	}
	f.Add(original.Payload, original.Signature)
	f.Add(strings.Replace(original.Payload, "sequence 4", "sequence 5", 1), original.Signature)
	f.Add(original.Payload+"pull registry.example/elsewhere\n", original.Signature)
	f.Add(original.Payload, original.Signature+original.Signature)
	f.Fuzz(func(t *testing.T, payload, signature string) {
		opened, err := release.Open(trust.Signed{Payload: payload, Signature: signature}, held)
		switch {
		case err != nil:
		case payload != original.Payload:
			t.Fatalf("a changed payload %q, signed %q, was taken as %+v", payload, signature, opened)
		case !reflect.DeepEqual(opened, record):
			t.Fatalf("the signed payload was taken as %+v; want %+v", opened, record)
		}
	})
}
