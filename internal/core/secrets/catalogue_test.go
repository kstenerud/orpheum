// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

// The settings page says what each secret a person sets is for, from the web client's catalogue
// (D46, D51; the owner, 2026-10-21). The registry and the catalogue are each held to one file of
// names (D642), so a secret on one side alone fails a test.
func TestRegistry_TheSecretsAPersonSetsAreTheSharedFiles(t *testing.T) {
	t.Parallel()
	encoded, err := os.ReadFile(filepath.Join("testdata", "shown-secrets.json"))
	if err != nil {
		t.Fatal(err)
	}
	var shared struct {
		Secrets []string `json:"secrets"`
	}
	if err := json.Unmarshal(encoded, &shared); err != nil {
		t.Fatal(err)
	}
	var shown []string
	for _, definition := range Registry() {
		if !definition.IsMadeByServer { // the settings page does not show one the server makes
			shown = append(shown, string(definition.Name))
		}
	}
	slices.Sort(shown)
	if !slices.Equal(shown, shared.Secrets) {
		t.Errorf("the secrets a person sets are %v, shown-secrets.json's %v", shown, shared.Secrets)
	}
}
