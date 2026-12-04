// SPDX-License-Identifier: AGPL-3.0-or-later

package identity

import (
	"bytes"
	"crypto/rand"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/proof"
)

func (files memoryFiles) RemovePersistentFile(name string) error {
	delete(files, name)
	return nil
}

// loaded is the key identity.key holds.
func loaded(t *testing.T, files memoryFiles) Key {
	t.Helper()
	key, err := LoadOrMake(files, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return key
}

// A re-key keeps its new key pending beside the old, which stays in identity.key, the core's, until
// the discovery took the new: a change abandoned leaves the old key alone, and one sent again after a
// lost answer is the same statement; only a change completed puts the new key in identity.key and
// its statement on the chain (D617 §6.4).
func TestIdentity_TheOldKeyIsKeptUntilTheDiscoveryTookTheNew(t *testing.T) {
	t.Parallel()
	files := memoryFiles{}
	old := loaded(t, files)
	made := time.UnixMilli(1_790_000_000_000)
	change, err := BeginRekey(files, old, "k7xq2m4pcore", made, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if !loaded(t, files).Public().Equal(old.Public()) {
		t.Fatal("a re-key under way changed identity.key")
	}
	if _, isPending := files[PendingKeyFileName]; !isPending {
		t.Fatal("the new key is not kept pending")
	}
	read, err := proof.CheckRekey(old.Public(), "k7xq2m4pcore", nil, change.Statement)
	if err != nil || !read.New.Equal(change.Next.Public()) || read.Sequence != 1 {
		t.Fatalf("the statement made is %+v, %v", read, err)
	}
	again, err := BeginRekey(files, old, "k7xq2m4pcore", made.Add(time.Hour), rand.Reader)
	if err != nil || !bytes.Equal(again.Statement.Statement, change.Statement.Statement) {
		t.Errorf("the change sent again is another statement: %v", err)
	}
	if err = AbandonRekey(files); err != nil {
		t.Fatal(err)
	}
	if _, isPending := files[PendingKeyFileName]; isPending || !loaded(t, files).Public().Equal(old.Public()) {
		t.Fatal("an abandoned change left its key pending, or changed identity.key")
	}
}

// A change the discovery took, completed, puts the new key in identity.key and its statement on the
// chain, and the next change follows it (D617 §6.4).
func TestCompleteRekey_MakesTheNewKeyTheCoresAndChainsTheStatement(t *testing.T) {
	t.Parallel()
	files := memoryFiles{}
	old := loaded(t, files)
	made := time.UnixMilli(1_790_000_000_000)
	change, err := BeginRekey(files, old, "k7xq2m4pcore", made, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if err = CompleteRekey(files, change); err != nil {
		t.Fatal(err)
	}
	if !loaded(t, files).Public().Equal(change.Next.Public()) {
		t.Error("a change the discovery took left the old key in identity.key")
	}
	rekeys, err := LoadRekeys(files)
	if _, isPending := files[PendingKeyFileName]; err != nil || isPending || rekeys.Pending != nil ||
		len(rekeys.Chain) != 1 {
		t.Errorf("after the change: %+v pending %v, %v", rekeys, isPending, err)
	}
	next, err := BeginRekey(files, change.Next, "k7xq2m4pcore", made, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = proof.CheckRekey(change.Next.Public(), "k7xq2m4pcore", rekeys.Chain, next.Statement); err != nil {
		t.Errorf("the second change does not follow the first: %v", err)
	}
}

// A core stopped after identity.key took the new key, before its chain did, finishes the chain before
// it makes its next change.
func TestBeginRekey_FinishesAChangeTheCoreStoppedIn(t *testing.T) {
	t.Parallel()
	files := memoryFiles{}
	old := loaded(t, files)
	change, err := BeginRekey(files, old, "k7xq2m4pcore", time.UnixMilli(1_790_000_000_000), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if err = files.WritePersistentFile(KeyFileName, change.Next.EncodeKeyFile()); err != nil {
		t.Fatal(err)
	}
	next, err := BeginRekey(files, change.Next, "k7xq2m4pcore", time.UnixMilli(1_790_000_000_000), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	rekeys, err := LoadRekeys(files)
	if err != nil || len(rekeys.Chain) != 1 {
		t.Fatalf("the stopped change is not on the chain: %+v, %v", rekeys, err)
	}
	if _, err = proof.CheckRekey(change.Next.Public(), "k7xq2m4pcore", rekeys.Chain, next.Statement); err != nil {
		t.Errorf("the next change does not follow: %v", err)
	}
}

// The key changed when the last change the discovery took was made; never before the first, nor
// while a change is under way (D618 §2).
func TestKeyChangedAt_IsWhenTheLastChangeTakenWasMade(t *testing.T) {
	t.Parallel()
	files := memoryFiles{}
	old := loaded(t, files)
	made := time.UnixMilli(1_790_000_000_000)
	change, err := BeginRekey(files, old, "k7xq2m4pcore", made, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if at, atErr := KeyChangedAt(files); atErr != nil || !at.IsZero() {
		t.Errorf("with a change under way, KeyChangedAt is %v (%v); want never", at, atErr)
	}
	if err = CompleteRekey(files, change); err != nil {
		t.Fatal(err)
	}
	if at, atErr := KeyChangedAt(files); atErr != nil || !at.Equal(made) {
		t.Errorf("after the change, KeyChangedAt is %v (%v); want %v", at, atErr, made)
	}
}
