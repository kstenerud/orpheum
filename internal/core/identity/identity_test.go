// SPDX-License-Identifier: AGPL-3.0-or-later

package identity

import (
	"bytes"
	"crypto/rand"
	"errors"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
)

// memoryFiles is a persistent directory in memory.
type memoryFiles map[string][]byte

func (files memoryFiles) ReadPersistentFile(name string) ([]byte, error) {
	contents, found := files[name]
	if !found {
		return nil, instancedir.ErrNotFound
	}
	return contents, nil
}

func (files memoryFiles) WritePersistentFile(name string, contents []byte) error {
	files[name] = contents
	return nil
}

func TestLoadOrMake_MakesTheKeyOnceAndKeepsIt(t *testing.T) {
	t.Parallel()
	files := memoryFiles{}
	first, err := LoadOrMake(files, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(string(files[KeyFileName]), keyFileHeader+"\n") {
		t.Errorf("%s holds %q; want its header first", KeyFileName, files[KeyFileName])
	}
	again, err := LoadOrMake(files, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if !first.Public().Equal(again.Public()) || first.Public().IsZero() {
		t.Error("the second start made another key; want the one kept")
	}
}

// The installation id is made once and read back on every later start, unlike the instance id each
// run makes; a file holding none is refused, not replaced (D437 §5).
func TestLoadOrMakeInstallation_MakesTheIDOnceAndKeepsIt(t *testing.T) {
	t.Parallel()
	files := memoryFiles{}
	first, err := LoadOrMakeInstallation(files, rand.Reader)
	if err != nil || len(first) != 40 {
		t.Fatalf("the first start's installation id is %q (%v); want 40 hex digits", first, err)
	}
	again, err := LoadOrMakeInstallation(files, rand.Reader)
	if err != nil || again != first {
		t.Errorf("the second start's installation id is %q (%v); want the one kept, %q", again, err, first)
	}
	if other, otherErr := LoadOrMakeInstallation(memoryFiles{}, rand.Reader); otherErr != nil || other == first {
		t.Error("another instance directory made the same installation id")
	}
	files[InstallationFileName] = []byte("\n")
	if _, err = LoadOrMakeInstallation(files, rand.Reader); err == nil {
		t.Error("a file holding no installation id was taken; want it refused")
	}
}

// The key salt is made at the first start and the same one read back at every later start, since
// every person's version-2 key is salted by it (D527 §2.2); a file holding no salt is refused.
func TestLoadOrMakeKeySalt_MakesTheSaltOnceAndKeepsIt(t *testing.T) {
	t.Parallel()
	files := memoryFiles{}
	first, err := LoadOrMakeKeySalt(files, rand.Reader)
	if err != nil || len(first) != proof.KeySaltBytes {
		t.Fatalf("the first start's key salt is %x (%v); want %d bytes", first, err, proof.KeySaltBytes)
	}
	again, err := LoadOrMakeKeySalt(files, rand.Reader)
	if err != nil || !bytes.Equal(again, first) {
		t.Errorf("the second start's key salt is %x (%v); want the one kept, %x", again, err, first)
	}
	if other, otherErr := LoadOrMakeKeySalt(memoryFiles{}, rand.Reader); otherErr != nil || bytes.Equal(other, first) {
		t.Error("another instance directory made the same key salt")
	}
	for _, held := range []string{"\n", "not a salt\n", "AAEC\n"} {
		files[KeySaltFileName] = []byte(held)
		if _, err = LoadOrMakeKeySalt(files, rand.Reader); err == nil {
			t.Errorf("a file holding %q was taken as the key salt; want it refused", held)
		}
	}
}

func TestSign_NamesItsPurposeSoOneCannotBeUsedForAnother(t *testing.T) {
	t.Parallel()
	key, err := GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	signature := key.Sign("enrol", "od1-discovery", "k7xq2", "n0nce")
	if !proof.Verify(key.Public().Encoding(), "enrol", "od1-discovery", "k7xq2", "n0nce", signature) {
		t.Error("the signature does not verify for its own purpose")
	}
	if proof.Verify(key.Public().Encoding(), "session", "od1-discovery", "k7xq2", "n0nce", signature) {
		t.Error("an enrolment's signature verifies as a session's")
	}
}

// The client's manifest is signed as a manifest, which a loader checks, and as nothing else.
func TestSignClientManifest_VerifiesAsTheManifestAlone(t *testing.T) {
	t.Parallel()
	key, err := GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	manifest := []byte(`{"files":[]}`)
	signature := key.SignClientManifest(manifest)
	if !proof.VerifyClientManifest(key.Public().Encoding(), manifest, signature) {
		t.Error("the manifest's signature does not verify")
	}
	if proof.VerifyClientManifest(key.Public().Encoding(), []byte(`{"files":[1]}`), signature) {
		t.Error("the signature verifies another manifest")
	}
}

func TestParseKeyFile_RefusesWhatIsNotAKey(t *testing.T) {
	t.Parallel()
	for _, contents := range []string{
		"", "orpheum-secret-key v1\nAAAA\n", keyFileHeader + "\nnot base64!\n",
		keyFileHeader + "\nAAAA\n",
	} {
		if _, err := ParseKeyFile([]byte(contents)); err == nil {
			t.Errorf("ParseKeyFile(%q) succeeded; want it refused", contents)
		}
	}
	if _, err := LoadOrMake(failingFiles{}, rand.Reader); err == nil || !strings.Contains(err.Error(), "disk") {
		t.Errorf("a read that failed for another reason = %v; want it said, not a new key made", err)
	}
}

// failingFiles fail every read for a reason other than the file's absence.
type failingFiles struct{}

func (failingFiles) ReadPersistentFile(string) ([]byte, error) {
	return nil, errors.New("the disk failed")
}

func (failingFiles) WritePersistentFile(string, []byte) error { return nil }
