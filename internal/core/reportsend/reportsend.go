// SPDX-License-Identifier: AGPL-3.0-or-later

package reportsend

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// Kind is which of the server's reports a sent one is, as Connect's contract names it.
type Kind string

// The kinds of report an admin sends (D920 §1).
const (
	// KindFiling is a filing report (D306 §3, D919).
	KindFiling Kind = "filing"
	// KindProblem is a problem report a person made in the app (D524), the cast remote's one of them.
	KindProblem Kind = "problem"
	// KindBugreport is one made on the command line, by `orpheum bugreport` (D524 §5).
	KindBugreport Kind = "bugreport"
)

// ReportsPath is where under its base Connect takes a report.
const ReportsPath = "/reports/v1"

// MostBytes is the most bytes of Markdown Connect takes in one report (D920 §5): the filing report's
// own bound.
const MostBytes = instancedir.ReportMostBytes

// SendWithin bounds one sending, the report's upload with it: four MiB over a slow home uplink, with
// room.
const SendWithin = 2 * time.Minute

// answerMostBytes bounds Connect's answer, an id or a refusal of a line.
const answerMostBytes = 16 << 10

// unnamedRetryAfter is how long a person is asked to wait when Connect said to wait and not how long.
const unnamedRetryAfter = time.Minute

var (
	// ErrTooLarge is a report past MostBytes, refused before it is sent or by Connect's 413.
	ErrTooLarge = errors.New("the report is larger than the project takes")
	// ErrMalformed is Connect refusing the request as malformed, its 400: this server's fault.
	ErrMalformed = errors.New("the project refused the report as malformed")
	// ErrFailed is a sending that failed otherwise: Connect not reached, or any other answer.
	ErrFailed = errors.New("the report could not be sent")
)

// TryLaterError is Connect asking to be sent the report later: 429, its limit on reports, or 503, a
// report it could not keep (D920 §5, D921 §1). A person is told the same of both.
type TryLaterError struct {
	// RetryAfter is how long Connect asked to be left, its Retry-After, or a minute when it named none.
	RetryAfter time.Duration
}

func (later *TryLaterError) Error() string {
	return "the project asks for the report again in " + later.RetryAfter.String()
}

// Sender sends reports to one Connect. Safe for concurrent use.
type Sender struct {
	client  *http.Client
	to      string
	version string
}

// New is a sender to the Connect at base, "https://api.example.com", through client, the core's
// outbound one; each report says it is from version.
func New(client *http.Client, base, version string) (*Sender, error) {
	if err := CheckBase(base); err != nil {
		return nil, err
	}
	return &Sender{client: client, to: strings.TrimRight(base, "/") + ReportsPath, version: version}, nil
}

// CheckBase refuses a base that is not a Connect's address: an http:// or https:// one with a host,
// no query and no fragment.
func CheckBase(base string) error {
	parsed, err := url.Parse(base)
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.Host == "" ||
		parsed.RawQuery != "" || parsed.Fragment != "" {
		return fmt.Errorf("reports are sent to %q: want an http:// or https:// address", base)
	}
	return nil
}

// To is where the sender sends reports, for a person to be told.
func (sender *Sender) To() string { return sender.to }

// Digest is the SHA-256 of text in hex: what a preview shows a person and their send names, so the
// text sent is the text they were shown (D920 §2).
func Digest(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}

// request is Connect's request body.
type request struct {
	Kind     Kind   `json:"kind"`
	Version  string `json:"version"`
	Markdown string `json:"markdown"`
}

// accepted is Connect's 201 body.
type accepted struct {
	ID string `json:"id"`
}

// Send sends markdown as a report of kind, exactly as it is, and says the id Connect gave it. Its
// errors are ErrTooLarge, a *TryLaterError, ErrMalformed or ErrFailed, and none quotes the report.
func (sender *Sender) Send(ctx context.Context, kind Kind, markdown string) (string, error) {
	if len(markdown) > MostBytes {
		return "", fmt.Errorf("%w: %d bytes, past %d", ErrTooLarge, len(markdown), MostBytes)
	}
	body, err := json.Marshal(request{Kind: kind, Version: sender.version, Markdown: markdown})
	if err != nil {
		return "", fmt.Errorf("%w: %w", ErrFailed, err)
	}
	ctx, cancel := context.WithTimeout(ctx, SendWithin)
	defer cancel()
	sending, err := http.NewRequestWithContext(ctx, http.MethodPost, sender.to, bytes.NewReader(body))
	if err != nil {
		return "", fmt.Errorf("%w: %w", ErrFailed, err)
	}
	sending.Header.Set("Content-Type", "application/json")
	answer, err := outbound.Exchange(sender.client, sending, answerMostBytes)
	if err != nil {
		return "", fmt.Errorf("%w: %w", ErrFailed, err)
	}
	return answered(answer)
}

// answered is what Connect's answer means (D920 §5).
func answered(answer outbound.Answer) (string, error) {
	switch answer.StatusCode {
	case http.StatusCreated:
		var made accepted
		if err := strictjson.Unmarshal(answer.Body, &made); err != nil || made.ID == "" {
			return "", fmt.Errorf("%w: the project took it but gave no id", ErrFailed)
		}
		return made.ID, nil
	case http.StatusRequestEntityTooLarge:
		return "", ErrTooLarge
	case http.StatusTooManyRequests, http.StatusServiceUnavailable:
		after, found := outbound.RetryAfter(answer.Header)
		if !found {
			after = unnamedRetryAfter
		}
		return "", &TryLaterError{RetryAfter: after}
	case http.StatusBadRequest:
		return "", ErrMalformed
	}
	return "", fmt.Errorf("%w: status %d", ErrFailed, answer.StatusCode)
}
