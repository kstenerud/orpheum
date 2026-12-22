// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"encoding/json"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// gatheredReport is a report as it is kept, in problem_report.gathered_json, beside the columns that
// say who made it, when, from which version and in their words: everything else gathered, nothing
// made safe. Each download renders it.
type gatheredReport struct {
	Salt       []byte `json:"salt"`
	DeviceName string `json:"deviceName,omitempty"`
	// DeviceID is the reporter's account device (proposals-2026-12-02 E3c); a report kept from
	// before has none.
	DeviceID   int64               `json:"deviceId,omitempty"`
	Page       string              `json:"page,omitempty"`
	Device     []gatheredFact      `json:"device,omitempty"`
	Playback   *gatheredPlayback   `json:"playback,omitempty"`
	Components []gatheredComponent `json:"components"`
	// FailedFiles are the files that failed when the report was made, and FailedFilesLeftOut how
	// many more there were (D583 §5); a report kept from before has neither.
	FailedFiles        []gatheredFailedFile `json:"failedFiles,omitempty"`
	FailedFilesLeftOut int                  `json:"failedFilesLeftOut,omitempty"`
	// ClientFailures are the reporting page's own failures (D590 §2); a report kept from before
	// has none.
	ClientFailures []gatheredClientFailure `json:"clientFailures,omitempty"`
	// Strangers are the strangers' reports the core kept, or why there are none (D590 §3, D591 §2);
	// a report kept from before has neither.
	Strangers *gatheredStrangers `json:"strangers,omitempty"`
	// Zone is the core's time zone as the report was made, and DeviceNowMs the device's clock as it
	// sent it (proposals-2026-12-02 E3); a report kept from before has neither.
	Zone        *gatheredZone `json:"zone,omitempty"`
	DeviceNowMs int64         `json:"deviceNowMs,omitempty"`
}

// gatheredFact is one of the device's facts.
type gatheredFact struct {
	Name  string `json:"name"`
	Value string `json:"value"`
}

// gatheredPlayback is the player's state, and its file as the core knew it.
type gatheredPlayback struct {
	PlaybackID int64         `json:"playbackId,omitempty"`
	ItemID     int64         `json:"itemId,omitempty"`
	FileID     int64         `json:"fileId,omitempty"`
	PositionMs int64         `json:"positionMs"`
	Quality    string        `json:"quality,omitempty"`
	State      string        `json:"state,omitempty"`
	File       *gatheredFile `json:"file,omitempty"`
	// Route is how the film's chunks came (D761 §6), and History the player's recent history (D761
	// §2); a report kept from before has neither.
	Route   string           `json:"route,omitempty"`
	History []gatheredMoment `json:"history,omitempty"`
}

// gatheredFile is the file played: the path its node reported, its size and its kept probe.
type gatheredFile struct {
	Path      string          `json:"path"`
	SizeBytes int64           `json:"sizeBytes"`
	Probe     nodeproto.Probe `json:"probe"`
}

// UnmarshalJSON reads a file played as a report's gathering writes it, its probe read as a file row's
// is, so a probe a core before this one kept reads its bit rates under their older names (D783 §7).
func (file *gatheredFile) UnmarshalJSON(data []byte) error {
	type written gatheredFile
	var read struct {
		written
		Probe json.RawMessage `json:"probe"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read a report's file played: %w", err)
	}
	*file = gatheredFile(read.written)
	if len(read.Probe) == 0 {
		return nil
	}
	probe, err := library.DecodeProbe(string(read.Probe))
	if err != nil {
		return fmt.Errorf("read a report's file played: %w", err)
	}
	file.Probe = probe
	return nil
}

// gatheredComponent is the core or one node, with its recent log as the node protocol writes it, each
// value of its kind, or why it gave none.
type gatheredComponent struct {
	Name    string              `json:"name"`
	Node    bool                `json:"node,omitempty"`
	Earlier bool                `json:"earlier,omitempty"`
	Version string              `json:"version,omitempty"`
	Lines   []nodeproto.LogLine `json:"lines,omitempty"`
	Absent  string              `json:"absent,omitempty"`
}

// report is the kept report as Render takes it, made at made by version in words; its reporter's
// name, its known values and other roots are the caller's.
func (gathered gatheredReport) report(made time.Time, version, words string) Report {
	report := Report{
		Made: made, Version: version, Salt: gathered.Salt, Words: words, Page: gathered.Page,
		Reporter: Reporter{DeviceName: gathered.DeviceName, DeviceID: gathered.DeviceID},
	}
	for _, fact := range gathered.Device {
		report.Device = append(report.Device, Fact(fact))
	}
	if playback := gathered.Playback; playback != nil {
		report.Playback = &Playback{
			PlaybackID: playback.PlaybackID, ItemID: playback.ItemID, FileID: playback.FileID,
			Position: time.Duration(playback.PositionMs) * time.Millisecond, Quality: playback.Quality,
			State: playback.State, Route: playback.Route, History: historyOf(playback.History),
		}
		if playback.File != nil {
			report.Playback.File = playback.File.shape()
		}
	}
	for _, component := range gathered.Components {
		log := nodeproto.RecentLog{Lines: component.Lines}
		report.Components = append(report.Components, Component{
			Name: component.Name, Node: component.Node, Earlier: component.Earlier, Version: component.Version,
			Lines: log.SlogLines(), Absent: component.Absent,
		})
	}
	for _, file := range gathered.FailedFiles {
		report.FailedFiles = append(report.FailedFiles, file.failedFile())
	}
	report.FailedFilesLeftOut = gathered.FailedFilesLeftOut
	for _, each := range gathered.ClientFailures {
		report.ClientFailures = append(report.ClientFailures, each.clientFailure())
	}
	report.Strangers = gathered.Strangers.strangers()
	report.Zone = gathered.Zone.zone()
	if gathered.DeviceNowMs != 0 {
		report.DeviceNow = time.UnixMilli(gathered.DeviceNowMs).UTC()
	}
	return report
}

// shape is the file's shape, its streams' and container's titles left behind (D74).
func (file gatheredFile) shape() *FileShape {
	shape := &FileShape{
		Path: file.Path, SizeBytes: file.SizeBytes,
		Duration: time.Duration(file.Probe.Format.DurationMs) * time.Millisecond,
	}
	if names := file.Probe.Format.FormatNames; len(names) > 0 {
		shape.Container = names[len(names)-1]
	}
	for _, stream := range file.Probe.Streams {
		shape.Streams = append(shape.Streams, Stream{
			Index: stream.StreamIndex, Kind: stream.Kind, Codec: stream.Codec, Profile: stream.CodecProfile,
			BitDepth: stream.Video.BitDepth(), Width: stream.Video.Width, Height: stream.Video.Height,
			FrameRate: stream.Video.FrameRate, ChannelLayout: stream.Audio.ChannelLayout, Language: stream.Language,
			Dispositions: stream.Disposition,
		})
	}
	return shape
}
