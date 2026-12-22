// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport_test

import (
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// whoseLine is a line saying message with fields.
func whoseLine(message string, fields ...slogx.Field) slogx.Line {
	return slogx.Line{Time: keeperStart.Add(-time.Minute), Level: slog.LevelInfo, Message: message, Fields: fields}
}

// whoseField is a field of key holding the number value.
func whoseField(key string, value int64) slogx.Field {
	return slogx.Field{Key: key, Value: slog.Int64Value(value)}
}

// messagesOf are the messages of a component's lines, in order.
func messagesOf(component problemreport.Component) []string {
	var messages []string
	for _, line := range component.Lines {
		messages = append(messages, line.Message)
	}
	return messages
}

// A report keeps only the lines naming its reporter alone or no person: a line naming another
// person by a user id, by a device of theirs, by a device the database does not hold, or by a
// playback another line ties to them, in any component, is left out and counted; a report whose
// reporter is not known keeps only the lines naming no one (D643 §7).
func TestLeaveOutOthersLines_KeepsOnlyTheReportersLinesAndThoseNamingNoOne(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	other := storetest.InsertUser(t, fixture.database, "sam", "user")
	reportersDevice := fixture.insertDevice(t, "lounge telly", "firetv", keeperStart)
	var othersDevice int64
	err := fixture.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		var inserting error
		othersDevice, inserting = queries.InsertDevice(t.Context(), sqlcgen.InsertDeviceParams{
			UserID: &other, Name: "kitchen tablet", Platform: "android", SignedInAtMs: keeperStart.UnixMilli(),
		})
		return inserting
	})
	if err != nil {
		t.Fatal(err)
	}
	report := func() problemreport.Report {
		return problemreport.Report{Components: []problemreport.Component{
			{Name: "core", Lines: []slogx.Line{
				whoseLine("names no one", whoseField("fileId", 77)),
				whoseLine("the reporter's", whoseField("userId", fixture.userID)),
				whoseLine("the other's", whoseField("userId", other)),
				whoseLine("the reporter's device", whoseField("deviceId", reportersDevice)),
				whoseLine("the other's device", whoseField("watch.partnerDeviceId", othersDevice)),
				whoseLine("a device not held", whoseField("memberDeviceId", 9999)),
				whoseLine("the other's playback", whoseField("playbackId", 7), whoseField("userId", other)),
				whoseLine("the other's playback, no one named", whoseField("playbackId", 7)),
				whoseLine("the reporter's playback", whoseField("playbackId", 8), whoseField("userId", fixture.userID)),
				whoseLine("the reporter's playback, no one named", whoseField("playbackId", 8)),
				whoseLine("the other hosts", whoseField("hostUserId", other)),
			}},
			{Name: "garage", Node: true, Lines: []slogx.Line{
				whoseLine("the node's, no one named", whoseField("fileId", 78)),
				whoseLine("the node's of the other's playback", whoseField("playbackId", 7)),
			}},
		}}
	}

	byReporter := report()
	err = problemreport.LeaveOutOthersLines(t.Context(), fixture.database, &byReporter, fixture.userID)
	if err != nil {
		t.Fatal(err)
	}
	wantCore := []string{
		"names no one", "the reporter's", "the reporter's device", "the reporter's playback",
		"the reporter's playback, no one named",
	}
	if got := messagesOf(byReporter.Components[0]); !slices.Equal(got, wantCore) {
		t.Errorf("the core's lines kept = %q, want %q", got, wantCore)
	}
	if got := byReporter.Components[0].OthersLeftOut; got != 6 {
		t.Errorf("the core's lines left out = %d, want 6", got)
	}
	if got := messagesOf(byReporter.Components[1]); !slices.Equal(got, []string{"the node's, no one named"}) {
		t.Errorf("the node's lines kept = %q, want only the one naming no one", got)
	}
	if got := byReporter.Components[1].OthersLeftOut; got != 1 {
		t.Errorf("the node's lines left out = %d, want 1", got)
	}

	byNoOne := report()
	if err := problemreport.LeaveOutOthersLines(t.Context(), fixture.database, &byNoOne, 0); err != nil {
		t.Fatal(err)
	}
	if got := messagesOf(byNoOne.Components[0]); !slices.Equal(got, []string{"names no one"}) {
		t.Errorf("with no reporter, the core's lines kept = %q, want only the one naming no one", got)
	}
	if got := byNoOne.Components[0].OthersLeftOut; got != 10 {
		t.Errorf("with no reporter, the core's lines left out = %d, want 10", got)
	}
}

// A downloaded report, full or shareable, leaves out a node's line naming another person and says
// how many it left out, and keeps the reporter's own line and one naming no one (D643 §7).
func TestDownload_TheFullFormLeavesOutAnotherPersonsLinesAndSaysHowMany(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	other := storetest.InsertUser(t, fixture.database, "sam", "user")
	node := fixture.addNode(t, "garage")
	fixture.nodes.connections[node] = nodes.Connected
	fixture.nodes.lines[node] = []slogx.Line{
		whoseLine("sam started a film", whoseField("userId", other)),
		whoseLine("danielle started a film", whoseField("userId", fixture.userID)),
		whoseLine("a folder was checked", whoseField("rootId", 3)),
	}
	reportID := fixture.report(t, "it stalled")
	for _, form := range []problemreport.Form{problemreport.FormFull, problemreport.FormShareable} {
		rendered := fixture.download(t, reportID, form)
		if strings.Contains(rendered, "sam started a film") {
			t.Errorf("the %s report carries another person's line:\n%s", form, rendered)
		}
		for _, want := range []string{
			"danielle started a film", "a folder was checked",
			"Lines naming a person other than the reporter, left out: 1. " +
				"A report carries only its reporter's own lines and those naming no one.",
		} {
			if !strings.Contains(rendered, want) {
				t.Errorf("the %s report does not say %q:\n%s", form, want, rendered)
			}
		}
	}
}
