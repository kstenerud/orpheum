// SPDX-License-Identifier: AGPL-3.0-or-later

package execx

import "context"

// measuredKey is the context key a run's measure hook travels under.
type measuredKey struct{}

// WithMeasured is ctx carrying measured, which work run on it calls as it goes with how much of its
// whole it has done, in its own unit: bytes read, items made (nodeproto.Progress.Fraction). The
// node's work list keeps the newest, which its progress says.
func WithMeasured(ctx context.Context, measured func(done, total int64)) context.Context {
	return context.WithValue(ctx, measuredKey{}, measured)
}

// Measured tells the measure hook ctx carries, if it carries one, how much of total the work has
// done; work whose total is not known (zero or less) says nothing.
func Measured(ctx context.Context, done, total int64) {
	if total <= 0 {
		return
	}
	if measured, isMeasured := ctx.Value(measuredKey{}).(func(done, total int64)); isMeasured {
		measured(done, total)
	}
}
