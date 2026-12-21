// SPDX-License-Identifier: AGPL-3.0-or-later

package safe32code

import (
	"errors"
	"strings"
)

// alphabet is safe32's: digits and lowercase letters without i, l, o and u, which a person reads as
// 1, 1, 0 and v.
const alphabet = "0123456789abcdefghjkmnpqrstvwxyz"

// DeviceLength is a device code's length, and a claim code's: one full safe32 group of 40 bits
// (D218 §3).
const DeviceLength = 8

// DeviceBytes is the random bytes behind a device code.
const DeviceBytes = 5

// SecretLength is a link's secret's length, 29 characters of 145 random bits, written with no dashes
// (D776 §2, §12).
const SecretLength = 29

// SecretBytes is the random bytes a link's secret is written from, its first 145 bits.
const SecretBytes = 19

// ErrNotACode is text that cannot be a code, however it is read.
var ErrNotACode = errors.New("not a code")

// ErrTooFewBytes is WriteBytes given fewer bits than the code's characters need.
var ErrTooFewBytes = errors.New("fewer bytes than the code's characters need")

// Device writes five bytes as a device code, "xxxx-xxxx": the 40 bits big-endian, five to a
// character.
func Device(raw [DeviceBytes]byte) string {
	var value uint64
	for _, b := range raw {
		value = value<<8 | uint64(b)
	}
	return Write(value, DeviceLength)
}

// Write writes the low five bits per character of value as a code of length characters, the most
// significant first, in groups of four joined by dashes: the one way a code a person types is
// written (D223 §2).
func Write(value uint64, length int) string {
	written := make([]byte, length)
	for index := length - 1; index >= 0; index-- {
		written[index] = alphabet[value&31]
		value >>= 5
	}
	return grouped(written)
}

// WriteBytes writes the first five bits per character of raw, most significant first, as a code of
// length characters, grouped as Write groups them: for a value wider than Write's 64 bits, such as a
// core's 130-bit id. Raw holding fewer than length*5 bits is ErrTooFewBytes.
func WriteBytes(raw []byte, length int) (string, error) {
	if len(raw)*8 < length*5 {
		return "", ErrTooFewBytes
	}
	return grouped(characters(raw, length)), nil
}

// WriteSecret writes a link's secret, the first 145 bits of raw, as its 29 characters with no
// dashes: a link carries it whole (D776 §12).
func WriteSecret(raw [SecretBytes]byte) string {
	return string(characters(raw[:], SecretLength)) // SecretBytes' 152 bits hold 145
}

// characters are the first five bits per character of raw, most significant first, as length
// characters; raw holds at least length*5 bits, its callers' to ensure.
func characters(raw []byte, length int) []byte {
	written := make([]byte, length)
	for index := range written {
		var value byte
		for bit := index * 5; bit < index*5+5; bit++ {
			value = value<<1 | raw[bit/8]>>(7-bit%8)&1
		}
		written[index] = alphabet[value]
	}
	return written
}

// Read reads what a person typed as the code of length characters it means, as safe32 allows: either
// case, o for 0, l or i for 1, u for v, and dashes and spaces ignored.
func Read(typed string, length int) (string, error) {
	read, err := folded(typed, length)
	if err != nil {
		return "", err
	}
	return grouped(read), nil
}

// ReadSecret reads a link's secret to its one canonical form, the form it is hashed in: its 29
// characters in lower case. It folds case and the confusables as Read does, but a secret is written
// with no dashes, so a dash or a space in it is refused, not ignored (D776 §12).
func ReadSecret(typed string) (string, error) {
	if strings.ContainsAny(typed, "- \t\n\r") {
		return "", ErrNotACode
	}
	read, err := folded(typed, SecretLength)
	if err != nil {
		return "", err
	}
	return string(read), nil
}

// folded is typed as the length characters of safe32 it means, as Read reads it, ungrouped.
func folded(typed string, length int) ([]byte, error) {
	read := make([]byte, 0, length)
	for _, char := range strings.ToLower(typed) {
		switch char {
		case '-', ' ', '\t', '\n', '\r':
			continue
		case 'o':
			char = '0'
		case 'l', 'i':
			char = '1'
		case 'u':
			char = 'v'
		}
		if !strings.ContainsRune(alphabet, char) || len(read) == length {
			return nil, ErrNotACode
		}
		read = append(read, byte(char))
	}
	if len(read) != length {
		return nil, ErrNotACode
	}
	return read, nil
}

// grouped joins a code's characters in groups of four with dashes.
func grouped(characters []byte) string {
	var text strings.Builder
	for index, char := range characters {
		if index > 0 && index%4 == 0 {
			text.WriteByte('-')
		}
		text.WriteByte(char)
	}
	return text.String()
}
