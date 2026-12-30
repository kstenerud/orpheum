// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"encoding/json"
	"path/filepath"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

const (
	reachConfig = "[server]\nlisten = \"0.0.0.0:8080\"\nhost_names = [\"media.home.test\"]\n" +
		"[https]\ndomain = \"media.example.test\"\nlisten = \"0.0.0.0:8443\"\n"
	reachNetwork = "https_port = 9443\nwebrtc_port = 9444\n"
)

// checkReach writes config and network into a server's persistent directory, backs it up, writes
// presentNetwork over its network settings, and checks the backup.
func checkReach(t *testing.T, presentNetwork string, administersFromAway bool) Check {
	t.Helper()
	original := newServer(t)
	original.populate(t)
	for name, contents := range map[string]string{configFileName: reachConfig, networkFileName: reachNetwork} {
		if err := original.directories.WritePersistentFile(name, []byte(contents)); err != nil {
			t.Fatal(err)
		}
	}
	if administersFromAway {
		err := settingstest.Seeded(t, original.database).Set(t.Context(),
			map[string]json.RawMessage{"shouldAdministerFromAway": json.RawMessage("true")}, nil, false)
		if err != nil {
			t.Fatal(err)
		}
	}
	service := NewService(original.database, original.directories, clocktest.NewFake(testTime))
	written, err := service.Make(t.Context(), false)
	if err != nil {
		t.Fatal(err)
	}
	if err = original.directories.WritePersistentFile(networkFileName, []byte(presentNetwork)); err != nil {
		t.Fatal(err)
	}
	check, err := service.CheckBackup(t.Context(), PlaceBackups, filepath.Base(written.Path))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if endErr := service.EndCheck(check.ID); endErr != nil {
			t.Error(endErr)
		}
	})
	return check
}

// A check says whether the restore changes where the server is reached, by the config and network
// settings the backup holds against the present ones, and the address the restored server is
// reached at (file-picker.md §9.3).
func TestCheckBackup_SaysWhenTheRestoredServerIsReachedElsewhere(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name           string
		presentNetwork string
		isChanged      bool
	}{
		{"the same ports", reachNetwork, false},
		{"another HTTPS port now", "https_port = 7443\nwebrtc_port = 9444\n", true},
		{"another WebRTC port now", "https_port = 9443\nwebrtc_port = 7444\n", true},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			check := checkReach(t, test.presentNetwork, false)
			if check.Plan.IsReachChanged != test.isChanged {
				t.Errorf("IsReachChanged = %t; want %t", check.Plan.IsReachChanged, test.isChanged)
			}
			if want := "https://media.example.test:9443"; check.Plan.RestoredAddress != want {
				t.Errorf("RestoredAddress = %q; want %q, the backup's", check.Plan.RestoredAddress, want)
			}
		})
	}
}

// A check reads the setting shouldAdministerFromAway the backup's database keeps, off by default
// (D866, file-picker.md §9.3).
func TestCheckBackup_ReadsTheBackupsAdministeringFromAway(t *testing.T) {
	t.Parallel()
	for _, isOn := range []bool{false, true} {
		if check := checkReach(t, reachNetwork, isOn); check.Plan.AdministersFromAway != isOn {
			t.Errorf("a backup with administering from away %t: AdministersFromAway = %t", isOn,
				check.Plan.AdministersFromAway)
		}
	}
}

// The address a page opens: the domain at the HTTPS port, the scheme's own port left out, or else the
// first host name over plain HTTP.
func TestReach_Address(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		reach Reach
		want  string
	}{
		{Reach{Domain: "a.test", HTTPSListen: ":8443"}, "https://a.test:8443"},
		{Reach{Domain: "a.test", HTTPSListen: ":8443", HTTPSPort: 443}, "https://a.test"},
		{Reach{HostNames: []string{"b.test", "c.test"}, Listen: "0.0.0.0:8080"}, "http://b.test:8080"},
		{Reach{Listen: "0.0.0.0:8080"}, ""},
	} {
		if got := test.reach.Address(); got != test.want {
			t.Errorf("%+v.Address() = %q; want %q", test.reach, got, test.want)
		}
	}
}
