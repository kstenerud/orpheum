// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"encoding/hex"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// sampledFilm is the live file the field samples here are of.
const sampledFilm = root + "/Arkon.mkv"

// fieldOrderKeptOf is the field order of the picture of the probe kept for sampledFilm.
func (world *harness) fieldOrderKeptOf() string {
	world.t.Helper()
	path := sampledFilm
	file, found := world.liveFilesByPath()[path]
	if !found {
		world.t.Fatalf("no live file at %s", path)
	}
	probeJSON, err := world.database.Read().GetFileProbeJSON(world.t.Context(), file.ID)
	if err != nil {
		world.t.Fatal(err)
	}
	probe, err := DecodeProbe(probeJSON)
	if err != nil {
		world.t.Fatal(err)
	}
	picture := pictureAt(probe, 0)
	if picture == nil {
		world.t.Fatalf("the probe of %s has no picture", path)
	}
	return picture.Video.FieldOrder
}

// payloadOf is the payload hash of content, as the ingest keeps it.
func payloadOf(t *testing.T, content string) []byte {
	t.Helper()
	payload, err := hex.DecodeString(hashOf(content))
	if err != nil {
		t.Fatal(err)
	}
	return payload
}

// Fields a play's sample found in a file's picture are kept as its picture's field order; a sample of
// a payload the file no longer has keeps nothing. A later scan that reads the unchanged file again as
// progressive keeps the finding, as a scan never lowers an unchanged file's picture to progressive;
// one that reads the file changed takes what its probe says of the new file (D676 §5, the owner's
// "the finding is kept").
func TestRecordFieldsFound_TheFindingIsKeptUntilTheFileChanges(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	path := sampledFilm
	world.scan([]nodeproto.ScanRecord{observedRecord("Arkon.mkv", "arkon")}, true)
	fileID := world.liveFilesByPath()[path].ID

	isKept, err := world.ingester.RecordFieldsFound(t.Context(), world.nodeID, fileID,
		payloadOf(t, "an older arkon"), 0, nodeproto.FieldOrderTopFirst)
	if err != nil || isKept {
		t.Fatalf("a sample of another payload was kept: %v, %v", isKept, err)
	}
	if got := world.fieldOrderKeptOf(); got != "" {
		t.Fatalf("a sample of another payload left the field order %q", got)
	}

	isKept, err = world.ingester.RecordFieldsFound(t.Context(), world.nodeID, fileID,
		payloadOf(t, "arkon"), 0, nodeproto.FieldOrderTopFirst)
	if err != nil || !isKept {
		t.Fatalf("the finding was not kept: %v, %v", isKept, err)
	}
	if got := world.fieldOrderKeptOf(); got != nodeproto.FieldOrderTopFirst {
		t.Fatalf("the picture kept the field order %q; want the one found, %q", got, nodeproto.FieldOrderTopFirst)
	}

	world.scan([]nodeproto.ScanRecord{observedRecord("Arkon.mkv", "arkon")}, true)
	if got := world.fieldOrderKeptOf(); got != nodeproto.FieldOrderTopFirst {
		t.Errorf("a scan reading the unchanged file as progressive left the field order %q; want the "+
			"finding, %q", got, nodeproto.FieldOrderTopFirst)
	}

	world.scan([]nodeproto.ScanRecord{observedRecord("Arkon.mkv", "arkon, made again")}, true)
	if got := world.fieldOrderKeptOf(); got != "" {
		t.Errorf("a scan reading the file changed left the field order %q; want its probe's, none", got)
	}
}
