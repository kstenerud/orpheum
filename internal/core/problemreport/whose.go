// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
)

// userIDKey is the log's key of a person's id; a key ending in userIDSuffix names one too
// (byUserId, hostUserId, setByUserId and their like).
const (
	userIDKey    = "userId"
	userIDSuffix = "UserId"
)

// someone is a person a line names whom the report cannot tell: the owner of a device the
// database does not hold, or holds with no owner. It is never the reporter.
const someone int64 = -1

// isJoinKey says whether key is one of the log's keys whose value ties a line to the other lines of
// the same doing: a request, a playback, a cast, a Watch Together session. A line names every
// person its doing's other lines name, so a playback's line that names no one itself is still its
// player's.
func isJoinKey(key string) bool {
	switch key {
	case slogx.RequestIDKey, "playbackId", "castId", "sessionId":
		return true
	}
	return false
}

// LeaveOutOthersLines takes out of report's components every line that names a person other than
// reporter, the reporter's user id (0 for a report whose reporter is not known: then every line
// naming a person goes), and counts them in each component's OthersLeftOut (D643 §7). A line names
// a person by a user id, by a device of theirs, or by its doing (isJoinKey); a device the database
// does not hold names someone who is not the reporter. It looks up the owners of the devices the
// lines name.
func LeaveOutOthersLines(ctx context.Context, database *store.Database, report *Report, reporter int64) error {
	var ids []int64
	for _, component := range report.Components {
		for _, line := range component.Lines {
			for _, field := range line.Fields {
				if deviceID, isID := deviceIDOf(field); isID {
					ids = append(ids, deviceID)
				}
			}
		}
	}
	owners := map[int64]int64{}
	if len(ids) > 0 {
		encoded, err := json.Marshal(ids)
		if err != nil {
			return fmt.Errorf("encode the device ids: %w", err)
		}
		rows, err := database.Read().ListProblemReportDevices(ctx, string(encoded))
		if err != nil {
			return fmt.Errorf("list whose the devices a problem report names are: %w", err)
		}
		for _, row := range rows {
			if row.UserID != nil {
				owners[row.ID] = *row.UserID
			}
		}
	}
	leaveOutOthersLines(report, reporter, owners)
	return nil
}

// leaveOutOthersLines is LeaveOutOthersLines with the devices' owners, by device id, given.
func leaveOutOthersLines(report *Report, reporter int64, owners map[int64]int64) {
	doings := map[string][]int64{}
	for _, component := range report.Components {
		for _, line := range component.Lines {
			named := peopleNamed(line, owners)
			for _, doing := range doingsOf(line) {
				doings[doing] = append(doings[doing], named...)
			}
		}
	}
	for at := range report.Components {
		component := &report.Components[at]
		kept := make([]slogx.Line, 0, len(component.Lines))
		for _, line := range component.Lines {
			named := peopleNamed(line, owners)
			for _, doing := range doingsOf(line) {
				named = append(named, doings[doing]...)
			}
			if namesOnly(named, reporter) {
				kept = append(kept, line)
			} else {
				component.OthersLeftOut++
			}
		}
		component.Lines = kept
	}
}

// namesOnly says whether every person in named is reporter; a reporter of 0 is no one's.
func namesOnly(named []int64, reporter int64) bool {
	for _, person := range named {
		if reporter <= 0 || person != reporter {
			return false
		}
	}
	return true
}

// peopleNamed are the people a line names by itself: by a user id, or by a device, as its owner
// (someone when the device's owner is not known).
func peopleNamed(line slogx.Line, owners map[int64]int64) []int64 {
	var named []int64
	for _, field := range line.Fields {
		if userID, isUser := userIDOf(field); isUser {
			named = append(named, userID)
		} else if deviceID, isDevice := deviceIDOf(field); isDevice {
			owner, isKnown := owners[deviceID]
			if !isKnown {
				owner = someone
			}
			named = append(named, owner)
		}
	}
	return named
}

// doingsOf are the doings a line is part of, each as its key and value ("playbackId=7").
func doingsOf(line slogx.Line) []string {
	var doings []string
	for _, field := range line.Fields {
		if key := lastSegment(field.Key); isJoinKey(key) {
			doings = append(doings, key+"="+field.Value.String())
		}
	}
	return doings
}

// userIDOf is the person's id a log field holds, if it holds one; 0, no one's, is none.
func userIDOf(field slogx.Field) (int64, bool) {
	key := lastSegment(field.Key)
	if key != userIDKey && !strings.HasSuffix(key, userIDSuffix) {
		return 0, false
	}
	userID, err := strconv.ParseInt(field.Value.String(), 10, 64)
	return userID, err == nil && userID > 0
}
