// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"log/slog"
	"path/filepath"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// The Update page is told how the server was installed as its config says, the install script's
// folder among it, which the page's command names.
func TestTellTheUpdatePage_HandsItTheRouteTheTagAndTheFolder(t *testing.T) {
	t.Parallel()
	var dependencies api.Dependencies
	tellTheUpdatePage(&dependencies,
		ServerConfig{InstallRoute: "script", ImageTag: "v0.8.3", InstallDirectory: "/srv/orpheum"})
	installation := dependencies.Installation
	if installation.PublishedImage != publishedImage || installation.Route != "script" ||
		installation.ImageTag != "v0.8.3" || installation.Directory != "/srv/orpheum" {
		t.Errorf("the Update page was told %q, %q, %q and %q; want the image, script, v0.8.3 and /srv/orpheum",
			installation.PublishedImage, installation.Route, installation.ImageTag, installation.Directory)
	}
}

// A file without the install folder, as every install but the script's, runs on none and says so:
// the deployment writes the key, and the server knows it (D202).
func TestLoadConfig_AFileWithoutTheInstallFolderRunsOnNone(t *testing.T) {
	t.Parallel()
	text := withoutKey(validConfigTexts[kindCore], configKey{table: tableServer, name: "install_directory"})
	loaded, report, err := loadConfig(writeConfig(t, text), kindCore)
	if err != nil || len(report.OnStartingValue) != 1 ||
		report.OnStartingValue[0].path() != "server.install_directory" || loaded.Server.InstallDirectory != "" {
		t.Errorf("without install_directory: %+v, %q, %v; want it loaded on none and reported",
			report, loaded.Server.InstallDirectory, err)
	}
}

// The Update page is told whether the database, migrated to this build's schema, is usable by an older
// release's schema, so that it says whether going back needs the copy kept before migrating (D852 §3).
func TestDatabaseUsableBy_SaysWhetherAnOlderSchemaCanUseTheDatabase(t *testing.T) {
	t.Parallel()
	database, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "persistent.db"), storetest.OpenOptions())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if closeErr := database.Close(); closeErr != nil {
			t.Error(closeErr)
		}
	})
	if err = database.Migrate(t.Context(), store.MigrateOptions{
		SnapshotDirectory: t.TempDir(), FreeSpaceDatabaseMultiple: 3,
	}); err != nil {
		t.Fatal(err)
	}
	state, err := database.State(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	isUsableBy := databaseUsableBy(t.Context(), database, slog.New(slog.DiscardHandler))
	if isUsableBy == nil || !isUsableBy(state.Version) || isUsableBy(state.CompatibleVersion-1) {
		t.Errorf("at schema %d, usable from %d: want usable by its own and not by older",
			state.Version, state.CompatibleVersion)
	}
}
