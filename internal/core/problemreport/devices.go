// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
)

// MaxDevices is the most of the household's devices a report lists (proposals-2026-12-02 E3c).
const MaxDevices = 50

// deviceIDKey is the log's key of an account device's id; a key ending in deviceIDSuffix names one
// too (toDeviceId, partnerDeviceId, memberDeviceId and their like).
const (
	deviceIDKey    = "deviceId"
	deviceIDSuffix = "DeviceId"
)

// Device is one of the household's account devices a report names: its reporter's, or one its
// lines name by id, as the database holds it now.
type Device struct {
	ID int64
	// Name is tagged in the shareable form, as every device's name is; Platform is scrubbed.
	Name, Platform      string
	Added, LastSignedIn time.Time
	// Removed is when the device was removed, zero for one still in use.
	Removed time.Time
}

// AddDevices sets report's Devices to the account devices it names, its reporter's first and then
// those its lines name by id, the newest line's first, each once, at most MaxDevices, and
// DevicesLeftOut to how many more it names. An id the database does not hold is not listed.
func AddDevices(ctx context.Context, database *store.Database, report *Report) error {
	ids, leftOut := namedDevices(report.Reporter.DeviceID, report.Components)
	report.Devices, report.DevicesLeftOut = nil, leftOut
	if len(ids) == 0 {
		return nil
	}
	encoded, err := json.Marshal(ids)
	if err != nil {
		return fmt.Errorf("encode the device ids: %w", err)
	}
	rows, err := database.Read().ListProblemReportDevices(ctx, string(encoded))
	if err != nil {
		return fmt.Errorf("list the devices a problem report names: %w", err)
	}
	byID := make(map[int64]Device, len(rows))
	for _, row := range rows {
		device := Device{
			ID: row.ID, Name: row.Name, Platform: row.Platform, Added: time.UnixMilli(row.AddedAtMs).UTC(),
			LastSignedIn: time.UnixMilli(row.LastSignedInAtMs).UTC(),
		}
		if row.RemovedAtMs != nil {
			device.Removed = time.UnixMilli(*row.RemovedAtMs).UTC()
		}
		byID[row.ID] = device
	}
	report.Devices = make([]Device, 0, len(rows))
	for _, id := range ids {
		if device, isHeld := byID[id]; isHeld {
			report.Devices = append(report.Devices, device)
		}
	}
	return nil
}

// namedDevices are the ids of the devices a report names, the reporter's first and then the others
// as its lines name them, the newest line's first, each once, at most MaxDevices, and how many more
// there were.
func namedDevices(reporters int64, components []Component) (ids []int64, leftOut int) {
	if reporters > 0 {
		ids = append(ids, reporters)
	}
	for _, component := range components {
		for _, line := range slices.Backward(component.Lines) {
			for _, field := range line.Fields {
				if deviceID, isID := deviceIDOf(field); isID && !slices.Contains(ids, deviceID) {
					ids = append(ids, deviceID)
				}
			}
		}
	}
	if len(ids) > MaxDevices {
		return ids[:MaxDevices], len(ids) - MaxDevices
	}
	return ids, 0
}

// deviceIDOf is the account device's id a log field holds, if it holds one.
func deviceIDOf(field slogx.Field) (int64, bool) {
	key := field.Key[strings.LastIndex(field.Key, ".")+1:]
	if key != deviceIDKey && !strings.HasSuffix(key, deviceIDSuffix) {
		return 0, false
	}
	deviceID, err := strconv.ParseInt(field.Value.String(), 10, 64)
	return deviceID, err == nil && deviceID > 0
}

// deviceModel is one device, its name and platform made safe.
type deviceModel struct {
	device         Device
	name, platform text
}

func (builder *builder) devices(devices []Device) []deviceModel {
	models := make([]deviceModel, 0, len(devices))
	for _, each := range devices {
		models = append(models, deviceModel{
			device: each, name: builder.person(KindDevice, each.Name), platform: builder.freeText(each.Platform),
		})
	}
	return models
}

// devicesSection lists the devices the report names, with how many it left out; a report naming
// none has no section.
func (built *model) devicesSection(out *strings.Builder) {
	if len(built.devices) == 0 && built.devicesLeftOut == 0 {
		return
	}
	writeLines(out, "## Devices", "",
		"A line's `deviceId`, `toDeviceId` and their like are the id of a device here.", "",
		"| Id | Name | Platform | Added | Last signed in | Removed |", "| --- | --- | --- | --- | --- | --- |")
	for _, each := range built.devices {
		removed := "no"
		if !each.device.Removed.IsZero() {
			removed = each.device.Removed.Format(time.RFC3339)
		}
		writeLines(out, fmt.Sprintf("| %d | %s | %s | %s | %s | %s |", each.device.ID,
			cell(each.name.read(built.options)), cell(each.platform.read(built.options)),
			each.device.Added.Format(time.RFC3339), each.device.LastSignedIn.Format(time.RFC3339), removed))
	}
	writeLines(out, "")
	if built.devicesLeftOut > 0 {
		writeLines(out, fmt.Sprintf("*%d more devices the report's lines name are left out.*",
			built.devicesLeftOut), "")
	}
}
