// SPDX-License-Identifier: AGPL-3.0-or-later

package settings

import (
	"encoding/json"
	"math"
	"time"
)

// The settings that guard the server: where an admin administers from, and signing in, its limits,
// sessions and argon2id's costs with their floor.

// Argon2id's floor, OWASP's minimum (D861 §1): Advanced settings refuses lower costs, and Seed raises a
// stored cost below its floor to it at the start.
const (
	Argon2FloorMemoryKiB   = 19 * 1024
	Argon2FloorIterations  = 2
	Argon2FloorParallelism = 1
)

// administeringDefinitions are where an admin administers from: the server's setting, no admin's own
// (D860 §1, D856 §2).
func administeringDefinitions() []Definition {
	return []Definition{
		{
			Key: ShouldAdministerFromAway, Kind: KindBool, StartJSON: json.RawMessage("false"),
			Description: "whether an admin's session administers from any network, not only from the house's; " +
				"off, from home alone, judged at every request (D860 §1, D302 §2)",
			StartSource: "D866, the owner: off as the server starts, turned on by an admin at home on the Network page",
		},
	}
}

// signInDefinitions are signing in, its limits and its answer's time, sessions, and argon2id's costs
// (D194 §2, D312 §17).
func signInDefinitions() []Definition {
	return []Definition{
		sourced(integerSetting(SignInFailureLimit, "5", 1, 1000,
			"failed sign-ins per account, and per address, before sign-in is refused for the window (D194 §2)"),
			"best guess (M1): a person mistyping gets several tries; D194 §2 asks only for a limit"),
		sourced(durationSetting(SignInFailureWindowSeconds, time.Second, "900", 1, 7*24*3600,
			"how long, in seconds, a failed sign-in counts toward the limit"),
			"best guess (M1): fifteen minutes, a common lock-out window"),
		sourced(durationSetting(SignInFailureAnswerSeconds, time.Second, "2", 1, 60,
			"seconds after it arrived that a failed sign-in is answered, whatever failed, so its timing "+
				"tells no name or household apart (D312 §17); a success is answered at once"),
			"D312 §17: longer than a password hash takes under the hash slots' usual wait"),
		important(sourced(durationSetting(SessionIdleExpiryHours, time.Hour, "2160", 1, 365*24,
			"hours a session may go unused before it ends; 90 days, so a television rarely signs out (D154), "+
				"and at most a year, after which a session ends however much it is used (D861 §2)"),
			"D154: 90 days, so a television rarely signs out")),
		sourced(durationSetting(SessionLastUsedWriteIntervalSeconds, time.Second, "60", 1, 24*3600,
			"how often, in seconds, a session's last use is written; idle expiry needs no finer grain"),
			"best guess (M1): a minute is far finer than a 90-day idle expiry needs"),
		sourced(integerSetting(Argon2MemoryKiB, "65536", Argon2FloorMemoryKiB, math.MaxUint32,
			"argon2id memory per password hash, KiB: RFC 9106's second option (D194 §2), no less than OWASP's "+
				"19 MiB (D861 §1); new costs re-hash on sign-in"),
			"D194 §2: RFC 9106's second recommended option, 64 MiB; measured 41 ms on an i3-1315U"),
		sourced(integerSetting(Argon2Iterations, "3", Argon2FloorIterations, math.MaxUint32,
			"argon2id passes per password hash (D194 §2), no fewer than OWASP's 2 (D861 §1)"),
			"D194 §2: RFC 9106's second recommended option, t = 3"),
		sourced(integerSetting(Argon2Parallelism, "4", Argon2FloorParallelism, math.MaxUint8,
			"argon2id lanes per password hash (D194 §2), no fewer than OWASP's 1 (D861 §1)"),
			"D194 §2: RFC 9106's second recommended option, p = 4"),
	}
}
