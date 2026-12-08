// SPDX-License-Identifier: AGPL-3.0-or-later

package raises

import "context"

// OwedWork is a kind of work some files owe, at a start: its kind, and how its owner counts the
// files whose work of it is kept below the version wanted of them (Owed). Each package that makes a
// kind's work gives the core's assembly one, and the core logs at start, per kind, what is owed and
// for how many files (D649 §6).
type OwedWork struct {
	Kind Kind
	// CountFiles counts the files owing the kind's work now.
	CountFiles func(ctx context.Context) (int, error)
}
