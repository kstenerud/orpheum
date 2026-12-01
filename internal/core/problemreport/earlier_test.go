// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport_test

import (
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A report takes the core's lines from before it last started from its recent log files, under a
// name of their own before the core's; their names are hidden as the core's own lines' are (D524 §3).
func TestMake_TakesTheCoresLinesFromBeforeItLastStarted(t *testing.T) {
	t.Parallel()
	folder := t.TempDir()
	logOnce := func(loggedAt time.Time, message string) *slogx.Recent {
		files := slogx.NewRecentFiles(folder, slogx.RecentFileMostBytes)
		recent := slogx.NewRecentInFiles(slogx.ProcessRecentLimits(), files)
		logger, err := slogx.NewKeeping(&strings.Builder{}, slogx.FormatText, slog.LevelInfo, recent)
		if err != nil {
			t.Fatal(err)
		}
		record := slog.NewRecord(loggedAt, slog.LevelDebug, message, 0)
		record.AddAttrs(slog.String("library", "grandmas shelf"))
		if err = logger.Handler().Handle(t.Context(), record); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			if err := files.Close(); err != nil {
				t.Error(err)
			}
		})
		return recent
	}
	logOnce(keeperStart.Add(-time.Hour), "the scan stopped as the core crashed")
	recent := logOnce(keeperStart.Add(-time.Minute), "the core started again")

	database := storetest.OpenMigrated(t)
	keeper := problemreport.NewKeeper(problemreport.Parts{
		Database: database, Clock: clocktest.NewFake(keeperStart), Version: "v0.9.0", Recent: recent,
		NodeLogs: &fakeNodes{}, Connections: &fakeNodes{}, House: func() string { return "hillhouse" },
		Logger: slog.New(slog.DiscardHandler),
	})
	userID := storetest.InsertUser(t, database, "danielle", "user")
	reportID, err := keeper.Make(t.Context(), problemreport.Request{UserID: userID, Words: "it stopped"})
	if err != nil {
		t.Fatal(err)
	}
	rendered, err := keeper.Download(t.Context(), reportID, problemreport.Options{Form: problemreport.FormShareable})
	if err != nil {
		t.Fatal(err)
	}
	shareable := rendered.Whole
	earlier := strings.Index(shareable, "### core, before it last started")
	crashed := strings.Index(shareable, "the scan stopped as the core crashed")
	core := strings.Index(shareable, "### core\n")
	started := strings.LastIndex(shareable, "the core started again")
	if earlier < 0 || crashed < earlier || core < crashed || started < core {
		t.Errorf("the report does not hold the line from before the start under its own name, before the "+
			"core's own:\n%s", shareable)
	}
	if strings.Count(shareable, "the scan stopped as the core crashed") != 1 {
		t.Errorf("the line from before the start is not there once:\n%s", shareable)
	}
	if strings.Contains(shareable, "grandmas shelf") {
		t.Errorf("the shareable report names the library:\n%s", shareable)
	}
}
