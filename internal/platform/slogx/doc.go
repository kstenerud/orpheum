// SPDX-License-Identifier: AGPL-3.0-or-later

// Package slogx builds the process's *slog.Logger. It is the one sanctioned way to log:
// cmd/orpheum calls NewKeeping once, and every other package takes the logger as a constructor
// parameter. There is no global logger.
//
// Secrets never reach a log as text: secrets.Value implements slog.LogValuer and logs as
// "[redacted]" (D194 §5). Bug reports built from logs pseudonymise rather than redact (D74).
//
// A line a test looks for carries its event under EventKey, a short camelCase name the test matches
// (internal/testutil's LineWith and Log.AwaitEvent) while the message's English is free to change.
//
// # Invariants
//
//   - No package uses the log package, logrus, zap or zerolog. Enforced by the depguard rule
//     one-way-to-do-it.
//   - No package logs through slog's global functions or reads slog.Default. Enforced by
//     sloglint (no-global: all) and the forbidigo rule tagged [ambient].
//   - Every log call has a constant message and camelCase keys. Enforced by sloglint
//     (static-msg, key-naming-case: camel).
//   - Every line the shipped code logs names its event with EventKey, so a reader and a problem
//     report find it by a name that outlives its words (D524). Enforced by
//     TestArch_EveryLogLineNamesItsEvent.
//   - This package imports nothing from the module above it: of the module, only pkg/strictjson,
//     the one way to read JSON (D456), which written.go reads a log file's lines with. Enforced by
//     the depguard rule platform-is-a-leaf.
//   - Every line logged with a request's context carries its ID (WithRequestID) as requestId, through a
//     logger's own attributes and groups; a line logged with none carries none (D347). Enforced by
//     TestNew_ALineLoggedWithARequestsContextCarriesItsID.
//   - A logger built at a *slog.LevelVar logs at the level it holds now, which the core's logLevel
//     setting changes while it runs (D347). Enforced by TestNew_ALevelVarChangesTheLevelWhileItRuns.
//   - A loop's lasting failure is said as it begins, then once each FailingSaidEvery, or the
//     SaidEvery a slower loop gives it, with how often it failed, then as it ends; each loop logs it
//     with its own constant message. Enforced by TestFailing_SaysAFailureOnceAMinuteAndItsEnd and
//     TestFailing_SaysAFailureAgainAtItsOwnInterval.
//   - A failure with no end, a refusal (Recur), is said at once, then one line at most each
//     FailingSaidEvery, with how many it stands for since the last (D780 §3). Enforced by
//     TestFailing_SaysARecurringFailureOnceAMinuteWithHowManySinceTheLast.
//   - A logger built with a Recent keeps every line in it, at any level, the written level unchanged:
//     each line 30 minutes, those at info and above 24 hours, and those at info and above of a
//     playback's own, carrying a PlaybackIDKey not zero, 7 days (D761 §7), each kind within its
//     count, the oldest going first; a line keeps its logger's fields, its groups' dotted keys and its
//     request's ID, a secret still "[redacted]" (D524 §3). Enforced by
//     TestRecent_KeepsALineBelowTheLevelItDoesNotWrite,
//     TestRecent_KeepsEveryLineHalfAnHourAndThoseAtInfoADay,
//     TestRecent_KeepsAPlaybacksOwnLinesAtInfoAWeek,
//     TestRecent_KeepsNoMoreThanItsCountOfEachKind,
//     TestRecent_KeepsNoMoreThanItsCountOfAPlaybacksLines,
//     TestRecent_ALineHasTheLoggersFieldsItsGroupsAndItsRequestsID.
//   - A written log read back (KeepWritten) keeps what its logger kept: each line's time, level,
//     message and fields in order, a JSON line's values of their kinds and a text line's as strings,
//     bounded as a logged line is, from the newest line's time; a line of neither format is counted
//     unread, not guessed at (D524 §5). Enforced by TestRecent_KeepsWhatALoggerWroteAsItKeptIt.
//   - A Recent made with RecentFiles also writes every line it keeps to them, as JSON whatever the
//     log's format, in files of mode 0600 in a folder of 0700, appending to the one last written so a
//     restart keeps the lines before it; a line that would grow a file past its most bytes goes to the
//     other, written anew, so the two are bounded. Earlier are the lines in them from before the
//     process's first. Enforced by TestRecentFiles_HoldEveryLineInJSONInFilesThatAreTheProcesssAlone,
//     TestRecentFiles_GoToTheOtherFileAtTheirMostBytes and
//     TestRecentFiles_AppendAcrossARestartAndGiveTheLinesFromBeforeIt.
//   - A recent log file that cannot be written never fails the line's logging: the failure is said
//     on the written log as it begins, once each FailingSaidEvery and as it ends, and the next line
//     tries the file again. Enforced by TestRecentFiles_AFailingWriteDoesNotFailTheLog.
//
// # Read before changing
//
//   - D73: each component reports according to its own visibility.
//   - D74: bug reports pseudonymise rather than redact.
//   - D194: secrets log as "[redacted]"; the canary test checks the logs.
//   - D347: the log's level changes at runtime, and every request's lines carry its ID.
//   - D524 §3: every process keeps its recent log in memory, for a problem report.
//   - docs/contributors/standards/go.md, Logging.
//
// # Where to change
//
//   - slogx.go: formats and handler options. A new Format needs a case in every switch over
//     Format; exhaustive fails the build until it has one. failing.go: Failing, when a loop's
//     lasting failure is said. request.go: a request's ID, on every line it causes.
//     recent.go: the recent log (Recent); line.go: its Line; written.go: a log file read back into
//     one, for `orpheum bugreport` (D524 §5); files.go: the recent log's files, which outlast the
//     process (RecentFiles).
package slogx
