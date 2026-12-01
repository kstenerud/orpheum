// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
	"runtime"

	"github.com/kstenerud/orpheum/internal/platform/build"
)

// logToFile is the log's destination kind, as a start line says it, when the log is appended to a
// file: the file's path is the machine's, and is left out.
const logToFile = "file"

// processStarted is what the core's ready line and the node's start line say of the process, so a
// log read later, a problem report's among them, says what ran: its build's version and commit, its
// Go, the machine's kind, and the level it logs at and where to, standard error or a file (the
// logging audit of 2026-12-01, A4). Its level is the level the log writes at now; nil, a test's, is the
// config file's.
func processStarted(config Config, level *slog.LevelVar) []any {
	built := build.This()
	destination := logToFile
	if config.Log.Destination == logToStderr {
		destination = logToStderr
	}
	logLevel := config.Log.Level
	if level != nil {
		logLevel = level.Level().String()
	}
	return []any{
		"version", built.Version, "commit", built.Commit, "goVersion", runtime.Version(),
		"os", runtime.GOOS, "arch", runtime.GOARCH, "logLevel", logLevel, "logDestination", destination,
	}
}

// whyStopped is why a process's ctx ended, as its stopping line says it: the signal's name, as
// signal.NotifyContext gives it ("terminated signal received"), or the error that ended it.
func whyStopped(ctx context.Context) string {
	if cause := context.Cause(ctx); cause != nil {
		return cause.Error()
	}
	return "its run ended"
}
