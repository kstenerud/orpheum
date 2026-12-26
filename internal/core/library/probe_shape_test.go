// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// probeShapeGolden is the golden of a probe spelled at shape: the one probe, every fact of it said,
// as a node of that shape wrote it. Each is written once, with its shape's raise, and never changed.
func probeShapeGolden(t *testing.T, shape int) []byte {
	t.Helper()
	golden, err := os.ReadFile(filepath.Join("testdata", "probe-shapes", fmt.Sprintf("shape-%d.json", shape)))
	if err != nil {
		t.Fatalf("read the golden of probe shape %d (a raise of nodeproto.ProbeShapeVersion adds its golden "+
			"and its step): %v", shape, err)
	}
	return golden
}

// D868 §1: a probe kept at each shape reads as the newest says it, upgraded step by step, never read
// again; and the newest golden is what this build writes, so a change to the probe's spelling has a
// golden and a step of its own.
func TestDecodeProbe_EachShapeUpgradesToTheNewest(t *testing.T) {
	t.Parallel()
	newest := probeShapeGolden(t, nodeproto.ProbeShapeVersion)
	want, err := DecodeProbe(string(newest))
	if err != nil {
		t.Fatalf("read the newest shape's golden: %v", err)
	}
	written, err := json.Marshal(want)
	if err != nil {
		t.Fatal(err)
	}
	var compact bytes.Buffer
	if err := json.Compact(&compact, newest); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(written, compact.Bytes()) {
		t.Errorf("this build writes the probe as\n%s\nnot as shape %d's golden says:\n%s", written,
			nodeproto.ProbeShapeVersion, compact.Bytes())
	}
	for shape := 1; shape < nodeproto.ProbeShapeVersion; shape++ {
		got, err := DecodeProbe(string(probeShapeGolden(t, shape)))
		if err != nil {
			t.Errorf("read shape %d's golden: %v", shape, err)
			continue
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("shape %d's golden reads as\n%+v\nnot as the newest:\n%+v", shape, got, want)
		}
	}
}

// D868 §1: a probe said to be of a shape newer than this core's is refused, not read as something else.
func TestDecodeProbe_AShapeNewerThanTheCoresIsRefused(t *testing.T) {
	t.Parallel()
	_, err := DecodeProbe(fmt.Sprintf(`{"version":5,"shapeVersion":%d,"format":{},"streams":[],"chapters":[]}`,
		nodeproto.ProbeShapeVersion+1))
	if !errors.Is(err, errNewerProbeShape) {
		t.Errorf("a probe of a newer shape read with %v; want errNewerProbeShape", err)
	}
}
