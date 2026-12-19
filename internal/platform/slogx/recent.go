// SPDX-License-Identifier: AGPL-3.0-or-later

package slogx

import (
	"context"
	"log/slog"
	"slices"
	"sync"
	"time"
)

// RecentLimits bound what a Recent keeps: every line for Fine, a line at info or above for Kept, one
// of those of a playback's own, carrying PlaybackIDKey, for Played, and no more than the counts of
// each, the oldest going first.
type RecentLimits struct {
	// Fine is how long a line below info is kept (D524 §3: 30 minutes).
	Fine time.Duration
	// Kept is how long a line at info or above is kept (D524 §3: 24 hours).
	Kept time.Duration
	// Played is how long a line at info or above of a playback's own is kept (D761 §7: 7 days).
	Played time.Duration
	// FineCount, KeptCount and PlayedCount are the most lines of each kind kept, whatever their age.
	FineCount, KeptCount, PlayedCount int
}

// ProcessRecentLimits are D524 §3's and D761 §7's: 30 minutes of every line, 24 hours of those at
// info and above, and 7 days of those of a playback's own, each bounded by a count: a busy hour's
// log stays under the first two, a busy week's playbacks under the third.
func ProcessRecentLimits() RecentLimits {
	return RecentLimits{
		Fine: 30 * time.Minute, Kept: 24 * time.Hour, Played: 7 * 24 * time.Hour,
		FineCount: 20000, KeptCount: 20000, PlayedCount: 40000,
	}
}

// PlaybackIDKey is the key of the field naming the playback a line is of, which the core's lines of
// a playback carry: a line at info or above carrying one not zero is kept for RecentLimits.Played,
// so a report sent days after a bad playback still holds its lines (D761 §7).
const PlaybackIDKey = "playbackId"

// Recent is a process's recent log, kept in memory whatever level the log is written at, for a
// problem report to read (D524 §3). It is lost when the process ends, unless it is also written to
// files (NewRecentInFiles). Safe for concurrent use.
type Recent struct {
	limits RecentLimits
	// files, when not nil, are where every line kept is also written, to outlast the process.
	files *RecentFiles
	mutex sync.Mutex
	// fine, kept and played are in the order logged: lines below info; at info or above; and at info
	// or above of a playback's own.
	fine, kept, played []Line
}

// NewRecent is an empty recent log keeping what limits allow.
func NewRecent(limits RecentLimits) *Recent {
	return &Recent{limits: limits}
}

// NewRecentInFiles is an empty recent log keeping what limits allow, every line it keeps also
// written to files, which outlast the process.
func NewRecentInFiles(limits RecentLimits, files *RecentFiles) *Recent {
	return &Recent{limits: limits, files: files}
}

// Earlier are the last most lines of its files from before this process logged, the oldest first,
// with how many did not read as a line; none for a recent log with no files.
func (recent *Recent) Earlier(most int) (lines []Line, unread int, err error) {
	if recent.files == nil {
		return nil, 0, nil
	}
	return recent.files.Earlier(most)
}

// Lines are the lines kept as of now, the oldest first; a line older than its kind is kept is
// left out (and forgotten).
func (recent *Recent) Lines(now time.Time) []Line {
	recent.mutex.Lock()
	defer recent.mutex.Unlock()
	recent.fine = withinAge(recent.fine, now.Add(-recent.limits.Fine))
	recent.kept = withinAge(recent.kept, now.Add(-recent.limits.Kept))
	recent.played = withinAge(recent.played, now.Add(-recent.limits.Played))
	lines := make([]Line, 0, len(recent.fine)+len(recent.kept)+len(recent.played))
	lines = append(append(append(lines, recent.played...), recent.kept...), recent.fine...)
	slices.SortStableFunc(lines, func(a, b Line) int { return a.Time.Compare(b.Time) })
	return lines
}

// add keeps line, forgetting what its kind no longer has room or time for, measured from the
// line's own time.
func (recent *Recent) add(line Line) {
	recent.mutex.Lock()
	defer recent.mutex.Unlock()
	if line.Level < slog.LevelInfo {
		recent.fine = withinCount(withinAge(append(recent.fine, line), line.Time.Add(-recent.limits.Fine)),
			recent.limits.FineCount)
		return
	}
	if isOfAPlayback(line) {
		recent.played = withinCount(withinAge(append(recent.played, line), line.Time.Add(-recent.limits.Played)),
			recent.limits.PlayedCount)
		return
	}
	recent.kept = withinCount(withinAge(append(recent.kept, line), line.Time.Add(-recent.limits.Kept)),
		recent.limits.KeptCount)
}

// isOfAPlayback is whether line names the playback it is of: a PlaybackIDKey field, not zero.
func isOfAPlayback(line Line) bool {
	for _, field := range line.Fields {
		if field.Key != PlaybackIDKey {
			continue
		}
		said := field.Value.String()
		return said != "" && said != "0"
	}
	return false
}

// withinAge is lines from the first logged at or after since.
func withinAge(lines []Line, since time.Time) []Line {
	first := 0
	for first < len(lines) && lines[first].Time.Before(since) {
		first++
	}
	return dropFirst(lines, first)
}

// withinCount is the last count of lines.
func withinCount(lines []Line, count int) []Line {
	return dropFirst(lines, max(0, len(lines)-count))
}

// dropFirst is lines without its first count, copied down once a quarter of the slice is dropped
// so the array beneath does not grow without end.
func dropFirst(lines []Line, count int) []Line {
	if count == 0 {
		return lines
	}
	rest := lines[count:]
	if count*4 >= cap(lines) {
		return slices.Clone(rest)
	}
	return rest
}

// recentHandler keeps every record in recent, at whatever level, writes it to recent's files through
// filed when it has them, and hands those its written handler is enabled for on to it.
type recentHandler struct {
	written slog.Handler
	// filed writes every record, as JSON, to recent's files; nil for none.
	filed  slog.Handler
	recent *Recent
	// fields are the logger's own attributes (With), already prefixed by their groups; prefix is
	// the groups opened since (WithGroup), each followed by a dot.
	fields []Field
	prefix string
}

// Enabled is true at every level: the recent log keeps what is not written.
func (handler recentHandler) Enabled(context.Context, slog.Level) bool {
	return true
}

// Handle keeps the record, then writes it where the written handler's level allows.
func (handler recentHandler) Handle(ctx context.Context, record slog.Record) error {
	fields := slices.Clone(handler.fields)
	record.Attrs(func(attr slog.Attr) bool {
		fields = appendField(fields, handler.prefix, attr)
		return true
	})
	if id := RequestID(ctx); id != "" {
		fields = append(fields, Field{Key: RequestIDKey, Value: slog.StringValue(id)})
	}
	handler.recent.add(Line{Time: record.Time, Level: record.Level, Message: record.Message, Fields: fields})
	if handler.filed != nil {
		handler.recent.files.begin(record.Time)
		handler.sayFiled(ctx, record.Time, handler.filed.Handle(ctx, record))
	}
	if !handler.written.Enabled(ctx, record.Level) {
		return nil
	}
	return handler.written.Handle(ctx, record)
}

// sayFiled says on the written log, and keeps, a lasting failure to write the files as it begins,
// once each FailingSaidEvery with how often it failed, and as it ends; that line is not written to
// the files, which are what failed. A failure never fails the line's own logging.
func (handler recentHandler) sayFiled(ctx context.Context, loggedAt time.Time, err error) {
	var record slog.Record
	if err != nil {
		isSaid, attributes := handler.recent.files.failing.Fail(loggedAt)
		if !isSaid {
			return
		}
		record = slog.NewRecord(loggedAt, slog.LevelWarn,
			"the recent log's files cannot be written; the log goes on without them, and tries again", 0)
		record.Add(append([]any{EventKey, "recentLogFilesFailing", "err", err.Error()}, attributes...)...)
	} else {
		isEnded, attributes := handler.recent.files.failing.Succeed(loggedAt)
		if !isEnded {
			return
		}
		record = slog.NewRecord(loggedAt, slog.LevelInfo, "the recent log's files are written again", 0)
		record.Add(append([]any{EventKey, "recentLogFilesWritten"}, attributes...)...)
	}
	unfiled := recentHandler{
		written: handler.written, recent: handler.recent, fields: handler.fields,
		prefix: handler.prefix,
	}
	_ = unfiled.Handle(ctx, record) //nolint:errcheck // the destination's own failure is its line's to say
}

// WithAttrs keeps attrs as fields of every line, and gives them to the written handler.
func (handler recentHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	fields := slices.Clone(handler.fields)
	for _, attr := range attrs {
		fields = appendField(fields, handler.prefix, attr)
	}
	made := recentHandler{
		written: handler.written.WithAttrs(attrs), recent: handler.recent, fields: fields, prefix: handler.prefix,
	}
	if handler.filed != nil {
		made.filed = handler.filed.WithAttrs(attrs)
	}
	return made
}

// WithGroup prefixes the keys logged after it with name.
func (handler recentHandler) WithGroup(name string) slog.Handler {
	if name == "" {
		return handler
	}
	made := recentHandler{
		written: handler.written.WithGroup(name), recent: handler.recent, fields: handler.fields,
		prefix: handler.prefix + name + ".",
	}
	if handler.filed != nil {
		made.filed = handler.filed.WithGroup(name)
	}
	return made
}

// appendField adds attr to fields as slog's own handlers would write it: resolved, a group's
// attributes each a field under its name, an empty attribute or group left out.
func appendField(fields []Field, prefix string, attr slog.Attr) []Field {
	value := attr.Value.Resolve()
	if value.Kind() != slog.KindGroup {
		if attr.Equal(slog.Attr{}) {
			return fields
		}
		return append(fields, Field{Key: prefix + attr.Key, Value: value})
	}
	inner := prefix
	if attr.Key != "" {
		inner = prefix + attr.Key + "."
	}
	for _, member := range value.Group() {
		fields = appendField(fields, inner, member)
	}
	return fields
}
