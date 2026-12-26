// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"encoding/json"
	"errors"
	"fmt"
	"strconv"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// A kept probe is spelled at the shape of the node that read it (nodeproto.ProbeShapeVersion). One
// kept at an older shape is upgraded as it is read, a step from each shape to the next, and its file is
// never read again for a spelling (D868 §1). A raise of the shape adds its step here and its golden,
// testdata/probe-shapes/shape-<n>.json, which TestDecodeProbe_EachShapeUpgradesToTheNewest holds.

// probeShapeStep lifts a kept probe from shape to the next, false where no step does.
func probeShapeStep(shape int) (func(keptObject) error, bool) {
	switch shape {
	case 1:
		return bitRatesInKbps, true
	default:
		return nil, false
	}
}

// keptObject is a JSON object of a kept probe as it is written, each member's value as its bytes.
type keptObject map[string]json.RawMessage

// errNewerProbeShape is a kept probe spelled at a shape newer than this core's, which no step reads.
var errNewerProbeShape = errors.New("a probe of a newer shape than this core reads")

// DecodeProbe reads a file row's probe_json: the probe its node reported, as the ingest keeps it, its
// shape upgraded to this core's where it was kept at an older one (D868 §1).
func DecodeProbe(text string) (nodeproto.Probe, error) {
	var probe nodeproto.Probe
	if err := strictjson.Unmarshal([]byte(text), &probe); err != nil {
		return nodeproto.Probe{}, fmt.Errorf("decode a file's probe: %w", err)
	}
	if probe.ShapeVersion == nodeproto.ProbeShapeVersion {
		return probe, nil
	}
	upgraded, err := upgradeProbeShape([]byte(text))
	if err != nil {
		return nodeproto.Probe{}, fmt.Errorf("upgrade a file's probe of shape %d: %w", probe.ShapeVersion, err)
	}
	probe = nodeproto.Probe{}
	if err := strictjson.Unmarshal(upgraded, &probe); err != nil {
		return nodeproto.Probe{}, fmt.Errorf("decode a file's upgraded probe: %w", err)
	}
	return probe, nil
}

// upgradeProbeShape is a kept probe spelled at this core's shape: each step from the shape it says,
// 1 where it says none, to nodeproto.ProbeShapeVersion.
func upgradeProbeShape(text []byte) ([]byte, error) {
	var probe keptObject
	if err := strictjson.Unmarshal(text, &probe); err != nil {
		return nil, err
	}
	shape := 0
	if said, says := probe["shapeVersion"]; says {
		if err := strictjson.Unmarshal(said, &shape); err != nil {
			return nil, fmt.Errorf("its shape: %w", err)
		}
	}
	shape = max(shape, 1)
	if shape > nodeproto.ProbeShapeVersion {
		return nil, fmt.Errorf("%w: %d", errNewerProbeShape, shape)
	}
	for ; shape < nodeproto.ProbeShapeVersion; shape++ {
		step, has := probeShapeStep(shape)
		if !has {
			return nil, fmt.Errorf("no step from shape %d", shape)
		}
		if err := step(probe); err != nil {
			return nil, fmt.Errorf("from shape %d: %w", shape, err)
		}
	}
	probe["shapeVersion"] = json.RawMessage(strconv.Itoa(nodeproto.ProbeShapeVersion))
	return json.Marshal(probe)
}

// bitRatesInKbps lifts shape 1 to 2: the container's and each stream's bitRateBps, in bits per second,
// becomes bitRateKbps in whole kbit/s, as a node now writes it (D784 §6, §7); one written already in
// kbit/s is kept.
func bitRatesInKbps(probe keptObject) error {
	return eachObject(probe, kbpsFromBps)
}

// eachObject calls change on the probe's container and on each of its streams, and keeps what it
// changed. A probe without either changes nothing.
func eachObject(probe keptObject, change func(keptObject) error) error {
	if said, says := probe["format"]; says && string(said) != "null" {
		var format keptObject
		if err := strictjson.Unmarshal(said, &format); err != nil {
			return fmt.Errorf("its container: %w", err)
		}
		if err := change(format); err != nil {
			return err
		}
		written, err := json.Marshal(format)
		if err != nil {
			return fmt.Errorf("write its container again: %w", err)
		}
		probe["format"] = written
	}
	if said, says := probe["streams"]; says && string(said) != "null" {
		var streams []keptObject
		if err := strictjson.Unmarshal(said, &streams); err != nil {
			return fmt.Errorf("its streams: %w", err)
		}
		for _, stream := range streams {
			if err := change(stream); err != nil {
				return err
			}
		}
		written, err := json.Marshal(streams)
		if err != nil {
			return fmt.Errorf("write its streams again: %w", err)
		}
		probe["streams"] = written
	}
	return nil
}

// kbpsFromBps moves an object's bitRateBps to bitRateKbps, rounded to the nearest whole kbit/s and
// never 0 for a rate that is there, as a node rounds it (internal/node/probe kbpsOf, D784 §7), where
// bitRateKbps is not written already.
func kbpsFromBps(object keptObject) error {
	said, says := object["bitRateBps"]
	if !says {
		return nil
	}
	delete(object, "bitRateBps")
	var bps int64
	if err := strictjson.Unmarshal(said, &bps); err != nil {
		return fmt.Errorf("its bitRateBps: %w", err)
	}
	var written int64
	if kbps, isWritten := object["bitRateKbps"]; isWritten {
		if err := strictjson.Unmarshal(kbps, &written); err != nil {
			return fmt.Errorf("its bitRateKbps: %w", err)
		}
	}
	if written == 0 && bps > 0 {
		kbps := bps / 1000
		if bps%1000 >= 500 {
			kbps++
		}
		object["bitRateKbps"] = json.RawMessage(strconv.FormatInt(max(1, kbps), 10))
	}
	return nil
}
