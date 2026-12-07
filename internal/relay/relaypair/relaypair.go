// SPDX-License-Identifier: AGPL-3.0-or-later

package relaypair

import (
	"bufio"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/tls"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"time"

	"github.com/kstenerud/orpheum/discovery/safe32code"
	"github.com/kstenerud/orpheum/internal/platform/randbytes"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// Protocol is the ALPN a core asks the relay's TLS listener for to pair; a connection without it
// is TURN over TLS.
const Protocol = "orpheum-relay-pair/1"

// Version is the pairing's version, in each message, so a core newer than its relay can say so
// (the plan's §3.6).
const Version = 1

// CodeChars is a pairing code's length in safe32: 60 bits, the setup code's shape.
const CodeChars = 12

// CodeLifetime is how long a pairing code is good for.
const CodeLifetime = time.Hour

// MaxMessageBytes bounds each message, its line's end included.
const MaxMessageBytes = 4096

// Why a relay refuses a pairing, as its Answer names it.
const (
	// RefusedCode is a code that is wrong, used, more than an hour old, or none open.
	RefusedCode = "code"
	// RefusedVersion is a Hello of a version the relay does not speak; the Answer names its own.
	RefusedVersion = "version"
	// RefusedHousehold is a household that is not relaycred's form.
	RefusedHousehold = "household"
	// RefusedRelay is a relay that could not pair for a fault of its own, such as its state unwritten.
	RefusedRelay = "relay"
)

// exporterLabel is the label the connection's keying material is exported under (RFC 5705).
const exporterLabel = "EXPORTER-orpheum-relay-pair"

// exporterBytes is the keying material's length.
const exporterBytes = 32

// The labels each side's proof is made under, so neither side's proof is the other's.
const (
	coreLabel  = "orpheum relay pairing: the core\x00"
	relayLabel = "orpheum relay pairing: the relay\x00"
)

// householdLabel is what a core's id is hashed under to name its household.
const householdLabel = "orpheum relay household\x00"

// householdChars is a household's name's length: 22 of base64url, 132 bits, the length of the
// paid discovery's names.
const householdChars = 22

// Hello is the core's message: the version it speaks, its household's name, and its proof of the
// code.
type Hello struct {
	Version   int    `json:"version"`
	Household string `json:"household"`
	Proof     []byte `json:"proof"`
}

// Answer is the relay's message: its version and, when it pairs, its proof of the code and the
// secret it made for the household; or why it refused.
type Answer struct {
	Version int    `json:"version"`
	Refused string `json:"refused,omitempty"`
	Proof   []byte `json:"proof,omitempty"`
	// Secret is the household's secret: credentials for it are made under its bytes
	// (relaycred.NewSecret). It never prints (rule 12): nothing logs an Answer.
	Secret string `json:"secret,omitempty"`
}

// ErrTooLong is a message longer than its bound.
var ErrTooLong = errors.New("a pairing message longer than its bound")

// Household is the name a core's household goes by on its own relay: its id hashed into
// relaycred's 8 to 32 characters, naming nothing the relay could look up.
func Household(coreID string) string {
	digest := sha256.Sum256([]byte(householdLabel + coreID))
	return base64.RawURLEncoding.EncodeToString(digest[:])[:householdChars]
}

// NewCode is a new pairing code: 60 random bits in safe32, as the setup code is made.
func NewCode(random io.Reader) (string, error) {
	raw, err := randbytes.Read(random, 8)
	if err != nil {
		return "", fmt.Errorf("make a pairing code: %w", err)
	}
	return safe32code.Write(binary.BigEndian.Uint64(raw), CodeChars), nil
}

// ReadCode is the code a person typed, as NewCode wrote it.
func ReadCode(typed string) (string, error) {
	code, err := safe32code.Read(typed, CodeChars)
	if err != nil {
		return "", fmt.Errorf("a pairing code is %d letters and digits: %w", CodeChars, err)
	}
	return code, nil
}

// Exporter is the connection's keying material both sides' proofs are made over: the same at
// both ends of one TLS connection and at no other.
func Exporter(state tls.ConnectionState) ([]byte, error) {
	material, err := state.ExportKeyingMaterial(exporterLabel, nil, exporterBytes)
	if err != nil {
		return nil, fmt.Errorf("the pairing's keying material: %w", err)
	}
	return material, nil
}

// CoreProof is the core's proof of code on the connection exporter came from.
func CoreProof(code string, exporter []byte, household string) []byte {
	return prove(coreLabel, code, exporter, household)
}

// RelayProof is the relay's proof of code on the connection exporter came from.
func RelayProof(code string, exporter []byte, household string) []byte {
	return prove(relayLabel, code, exporter, household)
}

// Proves is whether proof is want, compared in constant time.
func Proves(proof, want []byte) bool { return hmac.Equal(proof, want) }

func prove(label, code string, exporter []byte, household string) []byte {
	mac := hmac.New(sha256.New, []byte(code))
	// A hash.Hash's Write never returns an error.
	_, _ = mac.Write([]byte(label))
	_, _ = mac.Write(exporter)
	_, _ = mac.Write([]byte(household))
	return mac.Sum(nil)
}

// Send writes message as one JSON line of at most MaxMessageBytes.
func Send(writer io.Writer, message any) error { return send(writer, message, MaxMessageBytes) }

// Receive reads one JSON line of at most MaxMessageBytes into into, strictly.
func Receive(reader io.Reader, into any) error { return receive(reader, into, MaxMessageBytes) }

// SendLogAnswer writes answer as one JSON line of at most MaxLogAnswerBytes.
func SendLogAnswer(writer io.Writer, answer LogAnswer) error {
	return send(writer, answer, MaxLogAnswerBytes)
}

// ReceiveLogAnswer reads one JSON line of at most MaxLogAnswerBytes into into, strictly.
func ReceiveLogAnswer(reader io.Reader, into *LogAnswer) error {
	return receive(reader, into, MaxLogAnswerBytes)
}

// send writes message as one JSON line of at most bound bytes.
func send(writer io.Writer, message any, bound int) error {
	line, err := json.Marshal(message)
	if err != nil {
		return fmt.Errorf("write a pairing message: %w", err)
	}
	if len(line) >= bound {
		return ErrTooLong
	}
	if _, err = writer.Write(append(line, '\n')); err != nil {
		return fmt.Errorf("send a pairing message: %w", err)
	}
	return nil
}

// receive reads one JSON line of at most bound bytes into into, strictly.
func receive(reader io.Reader, into any, bound int) error {
	line, err := bufio.NewReader(io.LimitReader(reader, int64(bound))).ReadBytes('\n')
	if errors.Is(err, io.EOF) && len(line) == bound {
		return ErrTooLong
	}
	if err != nil {
		return fmt.Errorf("receive a pairing message: %w", err)
	}
	if err = strictjson.Unmarshal(line, into); err != nil {
		return fmt.Errorf("read a pairing message: %w", err)
	}
	return nil
}
