// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import (
	"log/slog"
	"strconv"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// PathBytesRecentLog is the node byte socket's route for the node's recent log, every line it kept
// in memory whatever level it writes, for a problem report (D524 §3). It is answered outside every
// queue, as a probe is.
const PathBytesRecentLog = "/bytes/v1/recent-log"

// RecentLog is a node's answer on PathBytesRecentLog: its recent lines, the oldest first. Its
// version is its hello's. Earlier are, from protocol 88, the newest RecentLogEarlierMost lines of its
// recent log files from before the node last started, the oldest first; EarlierUnread how many of
// them did not read as a line, and EarlierFailure why the files could not be read
// (proposals-2026-12-02 E4). A node of 87 says none.
type RecentLog struct {
	Lines          []LogLine `json:"lines"`
	Earlier        []LogLine `json:"earlier,omitempty"`
	EarlierUnread  int       `json:"earlierUnread,omitempty"`
	EarlierFailure string    `json:"earlierFailure,omitempty"`
}

// RecentLogEarlierMost is the most lines a component's recent log files give a problem report from
// before it last started, the newest of them: the lines before a crash or a restart, which its memory
// no longer holds (D524 §3).
const RecentLogEarlierMost = 5000

// LogLine is one line of a node's recent log: when it was logged, its level as slog numbers it (debug
// -4, info 0, warn 4, error 8), its constant message and its fields.
type LogLine struct {
	LoggedAtMs int64      `json:"loggedAtMs"`
	Level      int        `json:"level"`
	Message    string     `json:"message"`
	Fields     []LogField `json:"fields,omitempty"`
	// OlderTime is when it was logged, under its older name: read from a relay, a discovery or a report
	// kept before this protocol, and written beside LoggedAtMs for one release, since a core before
	// D783 asks a relay or a discovery of this one for its log and dates each line by it alone (D786
	// §3). Read it by LoggedAt. Wire name: the older name, written and read beside the new.
	// Older name: written and read for one release (D786 §5).
	OlderTime *time.Time `json:"time,omitempty"`
}

// LoggedAt is when the line was logged, as written, else under its older name.
func (line LogLine) LoggedAt() time.Time {
	if line.LoggedAtMs == 0 && line.OlderTime != nil {
		return line.OlderTime.UTC()
	}
	return time.UnixMilli(line.LoggedAtMs).UTC()
}

// LogField is one field of a LogLine: its key, dotted by its groups, its value's kind and the value
// written out (a number in decimal, a duration in nanoseconds, a time in RFC 3339 with nanoseconds,
// a boolean as true or false).
type LogField struct {
	Key   string       `json:"key"`
	Kind  LogValueKind `json:"kind"`
	Value string       `json:"value"`
}

// LogValueKind is what a LogField's value is, so the core reads a number as a number: a report keeps
// a number and pseudonymises a string (D524). The set is closed.
type LogValueKind string

// The kinds of a LogField's value; any other slog kind is written as a string.
const (
	LogValueString   LogValueKind = "string"
	LogValueInt      LogValueKind = "int"
	LogValueUint     LogValueKind = "uint"
	LogValueFloat    LogValueKind = "float"
	LogValueBool     LogValueKind = "bool"
	LogValueDuration LogValueKind = "duration"
	LogValueTime     LogValueKind = "time"
)

// Line is the line as the node logged it, its values of the kinds they were; a value that does not
// read as its kind says is kept as the string it is.
func (line LogLine) Line() slogx.Line {
	fields := make([]slogx.Field, 0, len(line.Fields))
	for _, field := range line.Fields {
		fields = append(fields, slogx.Field{Key: field.Key, Value: field.value()})
	}
	return slogx.Line{Time: line.LoggedAt(), Level: slog.Level(line.Level), Message: line.Message, Fields: fields}
}

// value is the field's value of its kind.
func (field LogField) value() slog.Value {
	switch field.Kind {
	case LogValueInt:
		if parsed, err := strconv.ParseInt(field.Value, 10, 64); err == nil {
			return slog.Int64Value(parsed)
		}
	case LogValueUint:
		if parsed, err := strconv.ParseUint(field.Value, 10, 64); err == nil {
			return slog.Uint64Value(parsed)
		}
	case LogValueFloat:
		if parsed, err := strconv.ParseFloat(field.Value, 64); err == nil {
			return slog.Float64Value(parsed)
		}
	case LogValueBool:
		if parsed, err := strconv.ParseBool(field.Value); err == nil {
			return slog.BoolValue(parsed)
		}
	case LogValueDuration:
		if parsed, err := strconv.ParseInt(field.Value, 10, 64); err == nil {
			return slog.DurationValue(time.Duration(parsed))
		}
	case LogValueTime:
		if parsed, err := time.Parse(time.RFC3339Nano, field.Value); err == nil {
			return slog.TimeValue(parsed)
		}
	case LogValueString:
	}
	return slog.StringValue(field.Value)
}

// Add appends lines to the log, each value written out with its kind.
func (log *RecentLog) Add(lines ...slogx.Line) {
	for _, line := range lines {
		olderTime := line.Time.UTC()
		sent := LogLine{
			LoggedAtMs: line.Time.UnixMilli(), Level: int(line.Level), Message: line.Message, OlderTime: &olderTime,
		}
		for _, field := range line.Fields {
			sent = sent.withField(field)
		}
		log.Lines = append(log.Lines, sent)
	}
}

// withField is the line with field appended, its value written out with its kind.
func (line LogLine) withField(field slogx.Field) LogLine {
	value := field.Value
	kind, text := LogValueString, value.String()
	switch value.Kind() {
	case slog.KindInt64:
		kind, text = LogValueInt, strconv.FormatInt(value.Int64(), 10)
	case slog.KindUint64:
		kind, text = LogValueUint, strconv.FormatUint(value.Uint64(), 10)
	case slog.KindFloat64:
		kind, text = LogValueFloat, strconv.FormatFloat(value.Float64(), 'g', -1, 64)
	case slog.KindBool:
		kind, text = LogValueBool, strconv.FormatBool(value.Bool())
	case slog.KindDuration:
		kind, text = LogValueDuration, strconv.FormatInt(int64(value.Duration()), 10)
	case slog.KindTime:
		kind, text = LogValueTime, value.Time().Format(time.RFC3339Nano)
	case slog.KindString, slog.KindAny, slog.KindGroup, slog.KindLogValuer:
	}
	line.Fields = append(line.Fields, LogField{Key: field.Key, Kind: kind, Value: text})
	return line
}

// SlogLines are the log's lines as the core reads them, each value of its kind.
func (log *RecentLog) SlogLines() []slogx.Line {
	lines := make([]slogx.Line, 0, len(log.Lines))
	for _, line := range log.Lines {
		lines = append(lines, line.Line())
	}
	return lines
}

// Read fills log with a process's recent log as it answers a problem report: its lines as of now,
// and the newest RecentLogEarlierMost of its recent log files from before it last started, with how
// many did not read and why the files could not be (D524 §3, D609). The node answers it, and a
// household's own relay and discovery (proposals-2026-12-02 E3d).
func (log *RecentLog) Read(recent *slogx.Recent, now time.Time) {
	*log = RecentLog{}
	log.Add(recent.Lines(now)...)
	earlier, unread, err := recent.Earlier(RecentLogEarlierMost)
	var before RecentLog
	before.Add(earlier...)
	log.Earlier, log.EarlierUnread = before.Lines, unread
	if err != nil {
		log.EarlierFailure = err.Error()
	}
}
