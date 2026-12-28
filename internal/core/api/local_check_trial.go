// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"
	"sync"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// The browser check's bare trial (same-network.md §3.7, D875 §18): pages of one person's devices,
// each on its trial page, pass the WebRTC offers, answers and results of a check by local addresses
// alone through the core, which logs each result for the trial's record. It is to be removed, or
// replaced by the check passed on the live connection (§3.2), once the trial has chosen; it never
// ships in a release.

// trialKept is how long a trial message waits to be read, and trialMessagesKept how many of one
// person's are kept: a check is tried for 30 seconds (same-network.md §3.2).
const (
	trialKept         = 2 * time.Minute
	trialMessagesKept = 200
)

// LocalCheckTrialMessage is one message of the trial, passed between the person's devices.
type LocalCheckTrialMessage struct {
	Seq          int64  `doc:"Its place among the person's trial messages, from 1" json:"seq"`
	FromDeviceID int64  `doc:"The device that sent it" json:"fromDeviceId"`
	ToDeviceID   int64  `doc:"The device it is for; 0 for every one" json:"toDeviceId"`
	Kind         string `enum:"call,here,offer,answer,result" json:"kind"`
	Pair         string `doc:"The check it belongs to, named by the page that began it" json:"pair" maxLength:"64"`
	Data         string `doc:"The page's own text: a label, a session description or a result" json:"data" maxLength:"16384"` //nolint:lll // one struct tag
}

// LocalCheckTrialSendInput is a trial message a device sends.
type LocalCheckTrialSendInput struct {
	AuthorizationHeader
	Body struct {
		ToDeviceID int64  `doc:"The device it is for; 0 for every one" json:"toDeviceId"`
		Kind       string `enum:"call,here,offer,answer,result" json:"kind"`
		Pair       string `json:"pair" maxLength:"64"`
		Data       string `json:"data" maxLength:"16384"`
	}
}

// LocalCheckTrialReadInput asks for the trial messages after one.
type LocalCheckTrialReadInput struct {
	AuthorizationHeader
	After int64 `doc:"The last message's seq read; 0 for all kept" query:"after"`
}

// LocalCheckTrialReadOutput is the trial messages for the asking device after the one asked.
type LocalCheckTrialReadOutput struct {
	Body struct {
		ThisDeviceID int64                    `json:"thisDeviceId"`
		Messages     []LocalCheckTrialMessage `json:"messages" nullable:"false"`
	}
}

// trialMailbox keeps each person's recent trial messages.
type trialMailbox struct {
	mutex    sync.Mutex
	byUser   map[int64][]trialKeptMessage // guarded by mutex
	lastSeqs map[int64]int64              // guarded by mutex
}

// trialKeptMessage is a trial message and when it was sent.
type trialKeptMessage struct {
	message LocalCheckTrialMessage
	sentAt  time.Time
}

// put keeps message for userID's devices, given its seq, dropping those too old or too many.
func (mailbox *trialMailbox) put(userID int64, message LocalCheckTrialMessage, now time.Time) {
	mailbox.mutex.Lock()
	defer mailbox.mutex.Unlock()
	if mailbox.byUser == nil {
		mailbox.byUser, mailbox.lastSeqs = map[int64][]trialKeptMessage{}, map[int64]int64{}
	}
	mailbox.lastSeqs[userID]++
	message.Seq = mailbox.lastSeqs[userID]
	mailbox.byUser[userID] = append(mailbox.byUser[userID], trialKeptMessage{message: message, sentAt: now})
	kept := mailbox.byUser[userID]
	for len(kept) > 0 && (len(kept) > trialMessagesKept || now.Sub(kept[0].sentAt) > trialKept) {
		kept = kept[1:]
	}
	mailbox.byUser[userID] = kept
}

// read is userID's trial messages after seq after for deviceID: those another device sent to it or
// to every one.
func (mailbox *trialMailbox) read(userID, deviceID, after int64) []LocalCheckTrialMessage {
	mailbox.mutex.Lock()
	defer mailbox.mutex.Unlock()
	read := []LocalCheckTrialMessage{}
	for _, each := range mailbox.byUser[userID] {
		message := each.message
		if message.Seq > after && message.FromDeviceID != deviceID &&
			(message.ToDeviceID == 0 || message.ToDeviceID == deviceID) {
			read = append(read, message)
		}
	}
	return read
}

func (server *Server) registerLocalCheckTrial() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "sendLocalCheckTrial", Method: http.MethodPost, Path: "/me/local-check-trial",
		Summary: "The browser check's trial: pass a message to one's other devices on its trial page " +
			"(same-network.md §3.7); to be removed once the trial has chosen",
		Tags: []string{tagUsers}, Extensions: callableBy(capabilitySignedIn), DefaultStatus: http.StatusNoContent,
	}, server.sendLocalCheckTrial)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "readLocalCheckTrial", Method: http.MethodGet, Path: "/me/local-check-trial",
		Summary: "The browser check's trial: the messages one's other devices sent this one after one " +
			"(same-network.md §3.7); to be removed once the trial has chosen",
		Tags: []string{tagUsers}, Extensions: callableBy(capabilitySignedIn),
	}, server.readLocalCheckTrial)
}

// sendLocalCheckTrial keeps a trial message for the person's other devices; a result is logged too,
// as the trial's record (same-network.md §3.7).
func (server *Server) sendLocalCheckTrial(ctx context.Context, input *LocalCheckTrialSendInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if principal.DeviceID == 0 {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body", "this sign-in has no device")
	}
	message := LocalCheckTrialMessage{
		FromDeviceID: principal.DeviceID, ToDeviceID: input.Body.ToDeviceID, Kind: input.Body.Kind,
		Pair: input.Body.Pair, Data: input.Body.Data,
	}
	server.localCheckTrial.put(principal.UserID, message, dependencies.Clock.Now())
	if message.Kind == "result" {
		server.logger.InfoContext(ctx, "local check trial: a result",
			slogx.EventKey, "localCheckTrial", logKeyUserID, principal.UserID, "from", principal.DeviceID,
			"to", message.ToDeviceID, "pair", message.Pair, "result", message.Data)
	}
	return &struct{}{}, nil
}

// readLocalCheckTrial is the trial messages for the asking device after the one it read last.
func (server *Server) readLocalCheckTrial(
	ctx context.Context, input *LocalCheckTrialReadInput,
) (*LocalCheckTrialReadOutput, error) {
	_, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	output := &LocalCheckTrialReadOutput{}
	output.Body.ThisDeviceID = principal.DeviceID
	output.Body.Messages = server.localCheckTrial.read(principal.UserID, principal.DeviceID, input.After)
	return output, nil
}
