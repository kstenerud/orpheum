// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"strings"
	"sync/atomic"

	"github.com/pion/logging"
	"github.com/pion/webrtc/v4"
)

// sctpCounts is what a connection's SCTP association counted that pion keeps to itself
// (associationStats, unexported): its T3 timeouts and its fast-retransmitted chunks, read from the
// lines its log is handed as it counts them, for the end line (D737 §3).
type sctpCounts struct {
	t3Timeouts      atomic.Int64
	fastRetransmits atomic.Int64
}

// The formats pion's association writes as it counts a T3 timeout and a fast-retransmitted chunk
// (sctp v1.12.1, association.go). TestSCTPCounts_CountALossyLinksTimeoutsAndRetransmits fails
// should pion reword them.
const (
	sctpScope                = "sctp"
	sctpT3TimeoutFormat      = "[%s] T3-rtx timed out:"
	sctpFastRetransmitFormat = "[%s] fast-retransmit:"
)

// countedSettings is engine with its loggers counting its associations' T3 timeouts and fast
// retransmissions into counts; each line still goes where engine's loggers write.
func countedSettings(engine webrtc.SettingEngine, counts *sctpCounts) webrtc.SettingEngine {
	base := engine.LoggerFactory
	if base == nil {
		base = logging.NewDefaultLoggerFactory()
	}
	engine.LoggerFactory = countingLoggers{base: base, counts: counts}
	return engine
}

// countingLoggers gives pion's SCTP scope a logger that counts, and every other scope base's.
type countingLoggers struct {
	base   logging.LoggerFactory
	counts *sctpCounts
}

// NewLogger is the logger of one of pion's scopes.
func (loggers countingLoggers) NewLogger(scope string) logging.LeveledLogger {
	logger := loggers.base.NewLogger(scope)
	if scope != sctpScope {
		return logger
	}
	return countingLogger{LeveledLogger: logger, counts: loggers.counts}
}

// countingLogger counts the SCTP lines it is handed that say a count went up, by their format alone,
// formatting nothing it does not write.
type countingLogger struct {
	logging.LeveledLogger
	counts *sctpCounts
}

// Debugf counts a T3 timeout, and logs the line as the logger it wraps does.
func (logger countingLogger) Debugf(format string, args ...any) {
	if strings.HasPrefix(format, sctpT3TimeoutFormat) {
		logger.counts.t3Timeouts.Add(1)
	}
	logger.LeveledLogger.Debugf(format, args...)
}

// Tracef counts a fast-retransmitted chunk, and logs the line as the logger it wraps does.
func (logger countingLogger) Tracef(format string, args ...any) {
	if strings.HasPrefix(format, sctpFastRetransmitFormat) {
		logger.counts.fastRetransmits.Add(1)
	}
	logger.LeveledLogger.Tracef(format, args...)
}
