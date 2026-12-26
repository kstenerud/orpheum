// SPDX-License-Identifier: AGPL-3.0-or-later

package settings

import "time"

// TogetherIdleSessionEndHours is how long an idle Watch Together session lasts (D346). A link lives as
// long as its session (D867 §4).
const TogetherIdleSessionEndHours Key = "togetherIdleSessionEndHours"

// togetherLifetimeDefinitions are how long a Watch Together session lasts with nothing playing and no
// one doing anything in it (D346). A setting, not a constant: it is a household's policy, the owner's
// number a start, and another household may want a longer pause kept; nothing in the code depends on
// its value.
func togetherLifetimeDefinitions() []Definition {
	return []Definition{
		sourced(durationSetting(TogetherIdleSessionEndHours, time.Hour, "6", 1, 7*24,
			"hours a Watch Together session lasts with nothing playing to a player and no one doing anything "+
				"in it (a command, a join, a leave, a link made or withdrawn, the host opening it); then it ends "+
				"as the host's end would, and its links and memberships admit no one (D346)"),
			"D346: the owner, 2026-10-26: \"A host who forgets to close the session has it closed after 6h of "+
				"inactivity\""),
	}
}
