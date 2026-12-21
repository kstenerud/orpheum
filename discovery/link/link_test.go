// SPDX-License-Identifier: AGPL-3.0-or-later

package link

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
	"testing"
)

const aCode = "90npxjygztdqxhj9zprnf7ssht1pk"

// A link is its origin, its kind's letter and its secret, and nothing else: written lower case, read
// back from what it was written as, from a QR's upper case and from a person's confusables (D776 §1,
// §3, §12).
func TestLink_IsReadBackAsWrittenInEitherCase(t *testing.T) {
	t.Parallel()
	written := Link{Origin: "https://0123456789abcdefghjkmnpqrs.orpheum-client.com", Kind: KindTogether, Secret: aCode}
	if got := written.String(); got != "https://0123456789abcdefghjkmnpqrs.orpheum-client.com/t#"+aCode {
		t.Errorf("String = %q", got)
	}
	for _, text := range []string{
		written.String(), strings.ToUpper(written.String()),
		"https://0123456789abcdefghjkmnpqrs.orpheum-client.com:443/T#9ONPXJYGZTDQXHJ9ZPRNF7SSHTLPK",
	} {
		if read, err := Read(text); err != nil || read != written {
			t.Errorf("Read(%q) = %+v, %v; want %+v", text, read, err, written)
		}
	}
	for _, kind := range []string{KindRegister, KindTogether, KindOwn, KindPairing} {
		if read, err := Read("https://home.example:8443/" + kind + "#" + aCode); err != nil || read.Kind != kind ||
			read.Origin != "https://home.example:8443" {
			t.Errorf("kind %s = %+v, %v", kind, read, err)
		}
	}
}

// What is not a link is refused: today's old form above all, whose fragment named the core and its
// fingerprint (D455: no compatibility).
func TestLink_AnythingElseIsRefused(t *testing.T) {
	t.Parallel()
	for _, text := range []string{
		"", "https://home.example", "https://home.example/t", "https://home.example/t#",
		"https://home.example/x#" + aCode, "https://home.example/together#" + aCode,
		"https://home.example/t#" + aCode[:28], "https://home.example/t#" + aCode + "0",
		"https://home.example/t?a=b#" + aCode, "ftp://home.example/t#" + aCode,
		"https://home.example/together#db8hem8bf2zsbs3xchpcc3fa02.abc_DEF-123." +
			"Zmh6rfhivXdsj8GLjp-OIAiXFIVu4jOzkCpZHQ1fKSU",
	} {
		if _, err := Read(text); !errors.Is(err, ErrNotALink) {
			t.Errorf("Read(%q) = %v; want ErrNotALink", text, err)
		}
	}
}

// A new secret is 145 random bits, 29 characters of safe32 with no dashes, and its link's root
// derives its locate hash under the link's origin alone.
func TestNewSecret_Is145BitsOfSafe32(t *testing.T) {
	t.Parallel()
	made, err := NewSecret(bytes.NewReader(bytes.Repeat([]byte{0xff}, 19)))
	if err != nil || made != strings.Repeat("z", 29) {
		t.Fatalf("NewSecret = %q, %v", made, err)
	}
	if _, err = NewSecret(bytes.NewReader(make([]byte, 18))); err == nil {
		t.Error("a secret made from 144 bits")
	}
	here, err := Link{Origin: "https://home.example", Kind: KindRegister, Secret: aCode}.Root()
	if err != nil {
		t.Fatal(err)
	}
	there, err := Link{Origin: "https://other.example", Kind: KindRegister, Secret: aCode}.Root()
	if err != nil {
		t.Fatal(err)
	}
	if here.LocateHash() == there.LocateHash() {
		t.Error("one secret locates alike under two origins")
	}
}

func TestLocatorHash_IsTheLocatorsHashUnderALabelOfItsOwn(t *testing.T) {
	t.Parallel()
	digest := sha256.Sum256([]byte("orpheum-locator" + "abc_DEF-123"))
	if got, want := LocatorHash("abc_DEF-123"), base64.RawURLEncoding.EncodeToString(digest[:]); got != want {
		t.Errorf("LocatorHash = %q; want %q", got, want)
	}
}
