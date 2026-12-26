// SPDX-License-Identifier: AGPL-3.0-or-later

package settings

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// RetiredKey is a key a release stopped reading, kept so an unused row can say why it is unused.
type RetiredKey struct {
	Key     string
	Release string
	Reason  string
}

// RetiredKeys lists every setting a release stopped reading. A row with one of these keys is left
// in place — an older release on a downgrade still reads it (D181) — until a person deletes it.
func RetiredKeys() []RetiredKey {
	return []RetiredKey{
		{
			Key: "remoteBitRateCeilingKbps", Release: "M4",
			Reason: "nothing knows where a client is; a slow link shows itself by its stalls (D247 §11)",
		},
		renamed("resumeMinPercent", InProgressAfterPercent),
		renamed("spinningDiskReaderLimit", ReaderLimitSpinningDisk),
		renamed("ssdReaderLimit", ReaderLimitSSD),
		renamed("networkShareReaderLimit", ReaderLimitNetworkShare),
		renamed("unknownDiskReaderLimit", ReaderLimitUnknownDisk),
		{
			Key: "systemPageRecentPreparesPerNode", Release: afterBeta7,
			Reason: "the whole-film prepare is retired: there are no prepares to list (D344)",
		},
		{
			Key: "prepareProgressEverySeconds", Release: afterBeta7,
			Reason: "renamed " + string(NodeProgressEverySeconds) + ": the whole-film prepare is retired (D344)",
		},
		{
			Key: "scanVideoExtensions", Release: afterBeta7,
			Reason: "the extensions a scan reads as videos are the code's, each container proven to play (D360)",
		},
		{
			Key: "scanSubtitleExtensions", Release: afterBeta7,
			Reason: "the extensions a scan reads as subtitles are the code's, the formats the node converts (D360)",
		},
		{
			Key: "togetherSyncWaitSeconds", Release: afterBeta7,
			Reason: "a Watch Together group waits for no one but its leader, which nothing holds (D371 §2)",
		},
		{
			Key: "togetherStartLeadMs", Release: afterBeta7,
			Reason: "a Watch Together group plays at once as its leader plays, and the others catch up (D371 §2, §6)",
		},
		{
			Key: "togetherRunUpMs", Release: afterBeta7,
			Reason: "a Watch Together player runs up to no named start; it catches up to its leader (D371 §2)",
		},
		{
			Key: "discoveryAnotherCopyCheckEverySeconds", Release: afterBeta7,
			Reason: "a core refused as a copy asks no more until its admin asks again or it restarts (D437 §3)",
		},
		{
			Key: "togetherLinkLifetimeSeconds", Release: "after 0.11.0",
			Reason: "a Watch Together link admits as often as it is used until its session ends (D867 §4)",
		},
	}
}

// afterBeta7 is the release after 0.3.0-beta.7, which retired the keys it names.
const afterBeta7 = "after 0.3.0-beta.7"

// renamed is a key the settings page's names renamed (the owner, 2026-10-21): its value, set by a
// person, is not carried to the new key, which starts at its starting value.
func renamed(old string, now Key) RetiredKey {
	return RetiredKey{Key: old, Release: "0.3.0-beta.5", Reason: "renamed " + string(now)}
}

// UnusedSetting is a setting row no setting of this release reads: a key a release retired, or
// one no release has used, which is most likely a typo.
type UnusedSetting struct {
	Key       string
	ValueJSON string
	Retired   *RetiredKey // nil when no release ever used the key
}

func (unused UnusedSetting) String() string {
	return unused.Key
}

// ErrInUse is returned for an attempt to delete a setting this release reads: reset it instead.
var ErrInUse = errors.New("the setting is in use; set it to default instead of deleting it")

// Unused lists the setting rows no setting of this release reads, without changing anything.
func (service *Service) Unused(ctx context.Context) ([]UnusedSetting, error) {
	rows, err := service.database.Read().ListSettings(ctx)
	if err != nil {
		return nil, fmt.Errorf("list setting keys: %w", err)
	}
	return unusedIn(rows), nil
}

// DeleteUnused removes a row no setting reads. A setting this release reads is refused: it is set
// to default, never deleted (D202).
func (service *Service) DeleteUnused(ctx context.Context, key string) error {
	if _, known := Lookup(Key(key)); known {
		return fmt.Errorf("%s: %w", key, ErrInUse)
	}
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return queries.DeleteSetting(ctx, key)
	})
	service.readStored(ctx)
	return err
}

func unusedIn(rows []sqlcgen.Setting) []UnusedSetting {
	retired := map[string]RetiredKey{}
	for _, retiredKey := range RetiredKeys() {
		retired[retiredKey.Key] = retiredKey
	}
	unused := []UnusedSetting{}
	for _, row := range rows {
		if _, known := Lookup(Key(row.Key)); known {
			continue
		}
		setting := UnusedSetting{Key: row.Key, ValueJSON: row.ValueJSON}
		if retiredKey, isRetired := retired[row.Key]; isRetired {
			setting.Retired = &retiredKey
		}
		unused = append(unused, setting)
	}
	return unused
}
