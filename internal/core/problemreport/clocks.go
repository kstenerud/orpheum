// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/localtime"
)

// Zone is the core's time zone when a report was made (proposals-2026-12-02 E3b): its name, whether
// the admin chose it or it is the machine's (D246 §7), and its offset from UTC then; or why it could
// not be read. A zone is coarse, and the device's own is among its facts, so both forms show it.
type Zone struct {
	Name string
	// Chosen is the admin's timeZone setting; false is the machine's own zone.
	Chosen bool
	Offset time.Duration
	// Failure is why the zone could not be read; the rest is empty then.
	Failure string
}

// ZoneReader is the core's time zone, and whether the admin chose it (true) or it is the machine's.
type ZoneReader func(ctx context.Context) (zone localtime.Zone, chosen bool, err error)

// gatheredZone is a Zone as a report's gathering keeps it.
type gatheredZone struct {
	Name          string `json:"name,omitempty"`
	Chosen        bool   `json:"chosen,omitempty"`
	OffsetSeconds int    `json:"offsetSeconds,omitempty"`
	Failure       string `json:"failure,omitempty"`
}

// gatherZone is the zone read as of now, nil for no reader.
func gatherZone(ctx context.Context, read ZoneReader, now time.Time) *gatheredZone {
	if read == nil {
		return nil
	}
	zone, chosen, err := read(ctx)
	if err != nil {
		return &gatheredZone{Failure: err.Error()}
	}
	return &gatheredZone{
		Name: zone.Name(), Chosen: chosen, OffsetSeconds: int(zone.Of(now).Offset() / time.Second),
	}
}

func (gathered *gatheredZone) zone() *Zone {
	if gathered == nil {
		return nil
	}
	return &Zone{
		Name: gathered.Name, Chosen: gathered.Chosen, Offset: time.Duration(gathered.OffsetSeconds) * time.Second,
		Failure: gathered.Failure,
	}
}

// clocksModel is what a report says of the clocks: the core's zone and the device's clock.
type clocksModel struct {
	zone *Zone
	// zoneFailure is why the zone could not be read, scrubbed as free text.
	zoneFailure text
	// deviceNow is the device's clock as it sent the report, zero for none.
	deviceNow time.Time
}

func (builder *builder) clocks(report Report) clocksModel {
	clocks := clocksModel{zone: report.Zone, deviceNow: report.DeviceNow}
	if report.Zone != nil && report.Zone.Failure != "" {
		clocks.zoneFailure = builder.freeText(report.Zone.Failure)
	}
	return clocks
}

// clocksSection says the core's zone and how far the device's clock was from the core's, so a
// device's own times line up with the core's lines; a report with neither has no section.
func (built *model) clocksSection(out *strings.Builder) {
	clocks := built.clocks
	if clocks.zone == nil && clocks.deviceNow.IsZero() {
		return
	}
	writeLines(out, "## Clocks", "")
	if zone := clocks.zone; zone != nil {
		if zone.Failure != "" {
			writeLines(out, "- The core's time zone could not be read: "+escape(clocks.zoneFailure.read(built.options)))
		} else {
			whose := "the machine's own"
			if zone.Chosen {
				whose = "the admin's setting"
			}
			writeLines(out, fmt.Sprintf("- The core's time zone: `%s`, %s, %s when the report was made.",
				strings.ReplaceAll(zone.Name, "`", "'"), whose, utcOffset(zone.Offset)))
		}
	}
	if !clocks.deviceNow.IsZero() {
		writeLines(out, fmt.Sprintf(
			"- The device's clock: %s as it sent the report, %s (the request's travel included).",
			clocks.deviceNow.UTC().Format("2006-01-02T15:04:05.000Z07:00"), skew(clocks.deviceNow.Sub(built.made))))
	}
	writeLines(out, "")
}

// utcOffset is an offset from UTC as "UTC+01:00".
func utcOffset(offset time.Duration) string {
	sign := "+"
	if offset < 0 {
		sign, offset = "-", -offset
	}
	return fmt.Sprintf("UTC%s%02d:%02d", sign, int(offset/time.Hour), int(offset%time.Hour/time.Minute))
}

// skew says how far the device's clock was ahead of the core's, or behind it.
func skew(ahead time.Duration) string {
	switch {
	case ahead > 0:
		return fmt.Sprintf("%d ms ahead of the core's", ahead.Milliseconds())
	case ahead < 0:
		return fmt.Sprintf("%d ms behind the core's", -ahead.Milliseconds())
	default:
		return "the core's to the millisecond"
	}
}
