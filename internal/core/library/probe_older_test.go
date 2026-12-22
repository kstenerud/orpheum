// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import "testing"

// A probe a core before this one kept, its bit rates then bitRateBps, reads them once in whole kbit/s
// rounded to the nearest and never 0 for a rate that is there, as a node now writes them, so its
// file is not probed again; one kept now reads as written (D783 §7, D784 §6–§7).
func TestDecodeProbe_AProbeKeptUnderItsOlderBitRatesStillReads(t *testing.T) {
	t.Parallel()
	older, err := DecodeProbe(`{"version":5,"format":{"formatNames":["mov","mp4"],"durationMs":1000,` +
		`"bitRateBps":4000999},"streams":[{"streamIndex":0,"kind":"video","bitRateBps":3500000},` +
		`{"streamIndex":1,"kind":"audio","bitRateBps":128400},` +
		`{"streamIndex":2,"kind":"audio","bitRateBps":300}],"chapters":[]}`)
	if err != nil {
		t.Fatalf("read an older probe: %v", err)
	}
	if older.Format.BitRateKbps != 4001 || len(older.Streams) != 3 || older.Streams[0].BitRateKbps != 3500 ||
		older.Streams[1].BitRateKbps != 128 || older.Streams[2].BitRateKbps != 1 {
		t.Errorf("older probe read %d kbit/s, streams %+v; want 4001, and 3500, 128 and 1", older.Format.BitRateKbps,
			older.Streams)
	}
	kept, err := DecodeProbe(`{"version":5,"format":{"formatNames":["mov","mp4"],"durationMs":1000,` +
		`"bitRateKbps":4000},"streams":[{"streamIndex":0,"kind":"video","bitRateKbps":3500}],"chapters":[]}`)
	if err != nil {
		t.Fatalf("read a probe: %v", err)
	}
	if kept.Format.BitRateKbps != 4000 || len(kept.Streams) != 1 || kept.Streams[0].BitRateKbps != 3500 {
		t.Errorf("probe read %d kbit/s, streams %+v; want 4000, and one of 3500", kept.Format.BitRateKbps,
			kept.Streams)
	}
}
