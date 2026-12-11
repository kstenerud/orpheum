// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// RecordFieldsFound keeps the field order a play's sample found in a file's picture, its stream at
// streamIndex, as the probe's (D676 §5), which a probe of the same payload read again does not lower
// (keepFieldsFound): what is made of the picture is thrown out as for any probe that changed (D392
// §3). It keeps nothing of a file whose payload is no longer the one sampled, nor of a picture already
// interlaced, and says whether it kept the finding.
func (ingester *Ingester) RecordFieldsFound(
	ctx context.Context, nodeID, fileID int64, payloadHash []byte, streamIndex int, fieldOrder string,
) (bool, error) {
	isKept := false
	err := ingester.write(ctx, scanKey{nodeID: nodeID}, func(batch *ingestBatch) error {
		file, err := store.OrNotFound(batch.queries.GetFileToHashWhole(ctx, fileID))
		if errors.Is(err, store.ErrNotFound) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("read file %d: %w", fileID, err)
		}
		if !bytes.Equal(file.PayloadHash, payloadHash) {
			return nil // changed since it was sampled: its next probe says what it is
		}
		keptJSON, err := batch.queries.GetFileProbeJSON(ctx, fileID)
		if err != nil {
			return fmt.Errorf("read file %d's probe: %w", fileID, err)
		}
		probe, err := DecodeProbe(keptJSON)
		if err != nil {
			return err
		}
		picture := pictureAt(probe, streamIndex)
		if picture == nil || picture.Video.IsInterlaced() {
			return nil
		}
		picture.Video.FieldOrder = fieldOrder
		isKept = true
		return batch.keepProbeOf(ctx, fileID, payloadHash, keptJSON, probe)
	})
	return isKept, err
}

// keepProbeOf keeps probe as a file's in place of keptJSON, throwing out what its changed facts touch
// (correctProbe), with the streams it names.
func (batch *ingestBatch) keepProbeOf(
	ctx context.Context, fileID int64, payloadHash []byte, keptJSON string, probe nodeproto.Probe,
) error {
	correction, err := batch.correctProbe(ctx, DerivedOf{FileID: fileID, PayloadHash: payloadHash}, keptJSON,
		probe, false)
	if err != nil {
		return err
	}
	if len(correction.changes) > 0 {
		batch.corrections = append(batch.corrections, correction)
	}
	probeJSON, err := json.Marshal(probe)
	if err != nil {
		return fmt.Errorf("write file %d's probe: %w", fileID, err)
	}
	err = batch.queries.UpsertFileProbe(ctx, sqlcgen.UpsertFileProbeParams{
		FileID: fileID, ProbeJSON: string(probeJSON), DurationMs: probe.Format.DurationMs,
	})
	if err != nil {
		return fmt.Errorf("keep file %d's probe: %w", fileID, err)
	}
	return batch.syncStreams(ctx, fileID, probe)
}

// pictureKind is a probe stream's kind for a picture.
const pictureKind = "video"

// pictureAt is the probe's picture whose stream is streamIndex, nil for none.
func pictureAt(probe nodeproto.Probe, streamIndex int) *nodeproto.ProbeStream {
	for index := range probe.Streams {
		stream := &probe.Streams[index]
		if stream.StreamIndex == streamIndex && stream.Kind == pictureKind {
			return stream
		}
	}
	return nil
}

// keepFieldsFound carries into a probe of an unchanged file read again the field order of each
// picture the kept probe holds as interlaced and the new one reads as progressive: a scan never lowers
// an unchanged file's picture to progressive, so fields a play found where a scan's sample places
// found none stand until the file changes (D676 §5, the owner's "the finding is kept"). A changed
// file's probe says what the new file is. It says whether it carried any, the probe again changed in
// place.
func keepFieldsFound(keptJSON string, again *nodeproto.Probe) (bool, error) {
	kept, err := DecodeProbe(keptJSON)
	if err != nil {
		return false, err
	}
	isCarried := false
	for _, keptStream := range kept.Streams {
		if keptStream.Kind != pictureKind || !keptStream.Video.IsInterlaced() {
			continue
		}
		picture := pictureAt(*again, keptStream.StreamIndex)
		if picture == nil || picture.Video.IsInterlaced() {
			continue
		}
		picture.Video.FieldOrder = keptStream.Video.FieldOrder
		isCarried = true
	}
	return isCarried, nil
}
