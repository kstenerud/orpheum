// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

// Limits are how much of a node's work runs at once (D240 §5): the slots of each kind its capacity
// gives, and the readers of each of its devices. The node holds its work to them, and the core reads
// the same table to avoid sending what would only wait there, so the two never disagree on a
// default (node-work-design-2026-12-07 D10).
type Limits struct {
	// Capacity is the node's, as its hello says.
	Capacity Capacity
	// DeviceReaders are how many may read each of the node's devices at once, by its key, as the core
	// names them (HelloReply.DeviceReaderLimits, Commands.DeviceReaderLimits).
	DeviceReaders map[string]int
}

// unnamedDeviceReaders is how many may read at once a device the core named no limit for: one, so
// two whole-file reads never seek one disk against each other (D240 §5). A justified constant: the
// core names every device of a hello, and this is only the gap before it has. It stays one where a
// spinning or unknown disk's setting starts at two (D750 §1): in that gap, idle work on one reader
// is paused for the listing that waits for it (D750 §3), so the 28.7 s wait does not come back.
const unnamedDeviceReaders = 1

// SlotCount is how many of a slot's work run at once: the encodes and remuxes the capacity says, and
// one of each other kind.
func (limits Limits) SlotCount(slot Slot) int {
	switch slot {
	case SlotEncode:
		return limits.Capacity.EncodeSlotCount
	case SlotRemux:
		return limits.Capacity.RemuxSlotCount
	case SlotExtract, SlotReadThrough, SlotArtwork, SlotTrickplay:
	}
	return 1
}

// ReaderCount is how many may read a device at once: the limit the core named for it, else
// unnamedDeviceReaders.
func (limits Limits) ReaderCount(device string) int {
	if limit, isNamed := limits.DeviceReaders[device]; isNamed {
		return limit
	}
	return unnamedDeviceReaders
}
