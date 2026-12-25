// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/discovery"
)

// D437 §4: the refused copy's and the serving copy's warnings reach the Network page's discovery
// section and the needs-attention menu, in Unix milliseconds, and nothing while there is none.
func TestOneCopy_BothWarningsReachTheDiscoveryStatusAndNeedsAttention(t *testing.T) {
	stoodAside := time.UnixMilli(1_790_000_000_000)
	refusedAt := time.UnixMilli(1_790_000_600_000)
	status := discovery.Status{StoodAsideAt: stoodAside, CopyRefusedFrom: "203.0.113.9", CopyRefusedAt: refusedAt}

	body := discoveryStatusBody(status)
	if body.StoodAsideAtMs != stoodAside.UnixMilli() || body.CopyRefusedFrom != "203.0.113.9" ||
		body.CopyRefusedAtMs != refusedAt.UnixMilli() {
		t.Errorf("/system/discovery says stoodAsideAt %d, copyRefusedFrom %q, copyRefusedAt %d; want %d, %q, %d",
			body.StoodAsideAtMs, body.CopyRefusedFrom, body.CopyRefusedAtMs,
			stoodAside.UnixMilli(), "203.0.113.9", refusedAt.UnixMilli())
	}
	output := &NeedsAttentionOutput{}
	addOneCopyWarnings(output, status)
	if output.Body.StoodAsideAtMs != stoodAside.UnixMilli() || output.Body.CopyRefusedFrom != "203.0.113.9" ||
		output.Body.CopyRefusedAtMs != refusedAt.UnixMilli() {
		t.Errorf("/needs-attention says stoodAsideAt %d, copyRefusedFrom %q, copyRefusedAt %d; want %d, %q, %d",
			output.Body.StoodAsideAtMs, output.Body.CopyRefusedFrom, output.Body.CopyRefusedAtMs,
			stoodAside.UnixMilli(), "203.0.113.9", refusedAt.UnixMilli())
	}

	none := discoveryStatusBody(discovery.Status{})
	if none.StoodAsideAtMs != 0 || none.CopyRefusedFrom != "" || none.CopyRefusedAtMs != 0 {
		t.Errorf("with no warning, /system/discovery says %d, %q, %d; want 0, empty, 0",
			none.StoodAsideAtMs, none.CopyRefusedFrom, none.CopyRefusedAtMs)
	}
}

// D618 §3: a change of the key not made here reaches the Network page's discovery section and the
// needs-attention menu, in Unix milliseconds, and nothing while none is found.
func TestOneCopy_AChangeOfKeyNotMadeHereReachesTheDiscoveryStatusAndNeedsAttention(t *testing.T) {
	foundAt := time.UnixMilli(1_790_000_900_000)
	status := discovery.Status{RekeyEquivocatedAt: foundAt}
	if body := discoveryStatusBody(status); body.RekeyEquivocatedAtMs != foundAt.UnixMilli() {
		t.Errorf("/system/discovery says rekeyEquivocatedAtMs %d; want %d",
			body.RekeyEquivocatedAtMs, foundAt.UnixMilli())
	}
	output := &NeedsAttentionOutput{}
	addOneCopyWarnings(output, status)
	if output.Body.RekeyEquivocatedAtMs != foundAt.UnixMilli() {
		t.Errorf("/needs-attention says rekeyEquivocatedAt %d; want %d", output.Body.RekeyEquivocatedAtMs,
			foundAt.UnixMilli())
	}
	if none := discoveryStatusBody(discovery.Status{}); none.RekeyEquivocatedAtMs != 0 {
		t.Errorf("with none found, /system/discovery says rekeyEquivocatedAt %d; want 0", none.RekeyEquivocatedAtMs)
	}
}
