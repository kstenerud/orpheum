// SPDX-License-Identifier: AGPL-3.0-or-later

package loudness

import (
	"context"
	"maps"
	"strconv"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// aimAt is the settings of a level of -23 LUFS, raised by at most 20 dB.
type aimAt struct{}

func (aimAt) Int(_ context.Context, key settings.Key) (int64, error) {
	if key == settings.LoudnessTargetLUFS {
		return -23, nil
	}
	return 20, nil
}

// A sound is levelled by the newest measurement kept at or below the version of the recipe wanted of
// its track: an older recipe's levels it until the read-through measures it at the wanted one (D649
// §8), and then the wanted one's does. One of a newer recipe than wanted, which a release going back
// leaves, levels nothing, as one not measured (D536 §3). The raise past the shipped newest stands for
// any: the schema holds no recipe below 1.
func TestLevels_AMeasurementOfAnOlderRecipeLevelsUntilTheNewIsMade(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	this, next := strconv.Itoa(nodeproto.LoudnessRecipe), strconv.Itoa(nodeproto.LoudnessRecipe+1)
	storetest.ExecRaw(t, database.Path(), `INSERT INTO loudness (payload_hash, stream_index, measured_mix, recipe,
		integrated_lufs, range_lu, true_peak_dbtp, measured_at_ms)
		VALUES (X'04', 1, 'stereo', `+this+`, -30, 5, -10, 1), (X'04', 2, 'stereo', `+this+`, -30, 5, -10, 1),
		(X'04', 2, 'stereo', `+next+`, -20, 5, -10, 1)`)
	shipped := NewService(Parts{Database: database, Settings: aimAt{}})
	raisedSet, err := raises.Set{}.Raised(raises.LoudnessRecipe, raises.Raise{
		Version: nodeproto.LoudnessRecipe + 1, Why: "a test's raise of every file",
	})
	if err != nil {
		t.Fatal(err)
	}
	raised := NewService(Parts{Database: database, Settings: aimAt{}, Raises: raisedSet})
	older := decide.Levelling{IsMeasured: true, GainDB: 7}
	for _, check := range []struct {
		name    string
		service *Service
		want    decide.Levels
	}{
		{"shipped", shipped, decide.Levels{
			{StreamIndex: 1, Mix: decide.MixStereo}: older, {StreamIndex: 2, Mix: decide.MixStereo}: older,
		}},
		{"raised", raised, decide.Levels{
			{StreamIndex: 1, Mix: decide.MixStereo}: older,
			{StreamIndex: 2, Mix: decide.MixStereo}: {IsMeasured: true, GainDB: -3},
		}},
	} {
		levels, err := check.service.Levels(t.Context(), []byte{0x04})
		if err != nil {
			t.Fatal(err)
		}
		if !maps.Equal(levels, check.want) {
			t.Errorf("%s: the levels are %+v; want %+v", check.name, levels, check.want)
		}
	}
}

// A measurement of a newer recipe than the one wanted, which a release going back leaves, levels
// nothing, as one not measured, until the read-through measures it at the wanted one (D536 §3).
func TestLevels_AMeasurementOfANewerRecipeLevelsNothing(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	this, next := strconv.Itoa(nodeproto.LoudnessRecipe), strconv.Itoa(nodeproto.LoudnessRecipe+1)
	storetest.ExecRaw(t, database.Path(), `INSERT INTO loudness (payload_hash, stream_index, measured_mix, recipe,
		integrated_lufs, range_lu, true_peak_dbtp, measured_at_ms)
		VALUES (X'04', 1, 'stereo', `+this+`, -30, 5, -10, 1), (X'04', 2, 'stereo', `+next+`, -30, 5, -10, 1)`)
	service := NewService(Parts{Database: database, Settings: aimAt{}})
	levels, err := service.Levels(t.Context(), []byte{0x04})
	if err != nil {
		t.Fatal(err)
	}
	want := decide.Levelling{IsMeasured: true, GainDB: 7}
	if len(levels) != 1 || levels[decide.SoundKey{StreamIndex: 1, Mix: decide.MixStereo}] != want {
		t.Errorf("the levels are %+v; want track 1's alone, %+v: track 2 was measured by a newer recipe", levels, want)
	}
}

// A measurement at the recipe wanted that failed is not made: the older measurement goes on levelling
// the track, as it does until the new one is made (D649 §8), and the bytes are not owed a measurement
// again, as a failure is not (D649 §2). The raise past the shipped newest stands for any.
func TestLevels_AFailedMeasurementOfTheNewRecipeLeavesTheOlderLevelling(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	this, next := strconv.Itoa(nodeproto.LoudnessRecipe), strconv.Itoa(nodeproto.LoudnessRecipe+1)
	storetest.ExecRaw(t, database.Path(), `INSERT INTO loudness (payload_hash, stream_index, measured_mix, recipe,
		integrated_lufs, range_lu, true_peak_dbtp, measured_at_ms)
		VALUES (X'04', 1, 'stereo', `+this+`, -30, 5, -10, 1)`)
	storetest.ExecRaw(t, database.Path(), `INSERT INTO loudness (payload_hash, stream_index, measured_mix, recipe,
		failure, failed_on_version, measured_at_ms)
		VALUES (X'04', 1, 'stereo', `+next+`, 'the measure failed', 'v1', 2)`)
	raisedSet, err := raises.Set{}.Raised(raises.LoudnessRecipe, raises.Raise{
		Version: nodeproto.LoudnessRecipe + 1, Why: "a test's raise of every file",
	})
	if err != nil {
		t.Fatal(err)
	}
	service := NewService(Parts{Database: database, Settings: aimAt{}, Raises: raisedSet})
	levels, err := service.Levels(t.Context(), []byte{0x04})
	if err != nil {
		t.Fatal(err)
	}
	want := decide.Levels{{StreamIndex: 1, Mix: decide.MixStereo}: {IsMeasured: true, GainDB: 7}}
	if !maps.Equal(levels, want) {
		t.Errorf("the levels are %+v; want the older measurement's, %+v", levels, want)
	}
	rows, err := database.Read().ListLoudnessOfPayload(t.Context(), []byte{0x04})
	if err != nil {
		t.Fatal(err)
	}
	if IsOwed(rows, WantedOf(raisedSet, nodeproto.Probe{})) {
		t.Error("the bytes are owed a measurement again; want a failure at the wanted recipe to stand")
	}
}
