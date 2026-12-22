// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// A place's namedAtMs is written in Unix milliseconds, as every other time is, and a trust-discovery an
// older core wrote still reads: its namedAt in milliseconds (D783 §7), or before v0.3.3 an RFC 3339
// time (the owner, 2026-11-09).
func TestPlace_NamedAtMsIsWrittenAndAnOlderFilesTimeStillReads(t *testing.T) {
	t.Parallel()
	namedAt := time.Date(2026, 11, 9, 12, 0, 0, 0, time.UTC)
	encoded, err := json.Marshal(place{URL: "https://discovery.example", NamedAtMs: namedAt.UnixMilli()})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if want := `{"url":"https://discovery.example","namedAtMs":1794225600000}`; string(encoded) != want {
		t.Errorf("written: %s; want %s", encoded, want)
	}
	for _, written := range []string{
		string(encoded),
		`{"url":"https://discovery.example","namedAt":1794225600000}`,
		`{"url":"https://discovery.example","namedAt":"2026-11-09T12:00:00Z"}`,
		`{"url":"https://discovery.example","namedAt":"2026-11-09T13:00:00.000000123+01:00"}`,
	} {
		var read place
		if err := strictjson.Unmarshal([]byte(written), &read); err != nil {
			t.Fatalf("read %s: %v", written, err)
		}
		if read.URL != "https://discovery.example" || read.NamedAtMs != namedAt.UnixMilli() {
			t.Errorf("read %s: %+v; want named at %d", written, read, namedAt.UnixMilli())
		}
	}
	var refused place
	if err := strictjson.Unmarshal([]byte(`{"url":"u","namedAt":"yesterday"}`), &refused); err == nil {
		t.Errorf("a namedAt that is no time read as %+v; want an error", refused)
	}
}

// A kept house network is written with its witnessedAtMs, and one a core before D783 §7 kept, its time
// as witnessedAt, still reads with that time.
func TestKeptHouseNetwork_IsWrittenWithWitnessedAtMsAndAnOlderOneStillReads(t *testing.T) {
	t.Parallel()
	kept := keptHouseNetwork{Network: "2001:db8::/56", Device: "192.168.1.30", WitnessedAtMs: 1794225600000}
	encoded, err := json.Marshal(kept)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	want := `{"network":"2001:db8::/56","device":"192.168.1.30","witnessedAtMs":1794225600000}`
	if string(encoded) != want {
		t.Errorf("written: %s; want %s", encoded, want)
	}
	for _, written := range []string{
		want, `{"network":"2001:db8::/56","device":"192.168.1.30","witnessedAt":1794225600000}`,
	} {
		var read keptHouseNetwork
		if err := strictjson.Unmarshal([]byte(written), &read); err != nil {
			t.Fatalf("read %s: %v", written, err)
		}
		if read != kept {
			t.Errorf("read %s: %+v; want %+v", written, read, kept)
		}
	}
}
