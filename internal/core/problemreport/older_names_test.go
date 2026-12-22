// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"testing"
	"time"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// A report an older core kept reads its times under their older names once, the new absent: a
// failed file's firstAtMs and lastAtMs, a page's failure's and a stranger's report's atMs (D783 §7).
func TestGathered_AReportAnOlderCoreKeptReadsItsTimesUnderTheirOlderNames(t *testing.T) {
	t.Parallel()
	first, last := time.UnixMilli(1_700_000_000_000).UTC(), time.UnixMilli(1_700_000_600_000).UTC()

	var file gatheredFailedFile
	if err := strictjson.Unmarshal([]byte(`{"fileId":7,"what":"probe","error":"e","count":2,`+
		`"firstAtMs":1700000000000,"lastAtMs":1700000600000}`), &file); err != nil {
		t.Fatalf("read an older failed file: %v", err)
	}
	if read := file.failedFile(); !read.FirstAt.Equal(first) || !read.LastAt.Equal(last) {
		t.Errorf("older failed file read first %v, last %v; want %v, %v", read.FirstAt, read.LastAt, first, last)
	}

	var failure gatheredClientFailure
	if err := strictjson.Unmarshal([]byte(`{"atMs":1700000000000,"text":"t"}`), &failure); err != nil {
		t.Fatalf("read an older page failure: %v", err)
	}
	if failure.FailedAtMs != first.UnixMilli() {
		t.Errorf("older page failure read failedAtMs %d, want %d", failure.FailedAtMs, first.UnixMilli())
	}

	var stranger gatheredStranger
	if err := strictjson.Unmarshal([]byte(`{"atMs":1700000600000,"code":"c","page":"p"}`), &stranger); err != nil {
		t.Fatalf("read an older stranger's report: %v", err)
	}
	if stranger.KeptAtMs != last.UnixMilli() {
		t.Errorf("older stranger's report read keptAtMs %d, want %d", stranger.KeptAtMs, last.UnixMilli())
	}
}
