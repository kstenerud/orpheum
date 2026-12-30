// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// SetRTC names what answers WebRTC offers, after which a client sends its requests over data
// channels (webrtc-transport.md); with none, the offer endpoint says the server takes none.
func (server *Server) SetRTC(rtc *rtcapi.Server) {
	server.rtc = rtc
}

// RTC is what answers WebRTC offers, nil when nothing does: the discovery passes it the offers it
// is sent, and gives it its STUN servers (D273, D274).
func (server *Server) RTC() *rtcapi.Server {
	return server.rtc
}

// SessionDescriptionBody is a WebRTC session description: an offer or an answer, and its SDP.
type SessionDescriptionBody struct {
	Type string `enum:"offer,answer" json:"type"`
	SDP  string `json:"sdp"           maxLength:"65536" minLength:"1"`
}

// RTCOfferInput is a signed-in client's offer, and the page it came from, which every request over
// its connection is taken as asking from (PageOrigin).
type RTCOfferInput struct {
	AuthorizationHeader
	PageOrigin
	Body SessionDescriptionBody
}

// offerNotAnswered is all a client is told of an offer the core could not answer.
const offerNotAnswered = "the server could not answer this WebRTC offer"

// RTCAnswerOutput is the core's answer, with every candidate it gathered.
type RTCAnswerOutput struct {
	Body SessionDescriptionBody
}

func (server *Server) registerRTC() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "answerRTCOffer", Method: http.MethodPost, Path: "/rtc/offer", Tags: []string{tagRunningIt},
		Summary:    "Answer a WebRTC offer, after which the client sends its requests over data channels (D273 §8)",
		Extensions: callableBy(capabilitySignedIn),
	}, server.answerRTCOffer)
}

func (server *Server) answerRTCOffer(ctx context.Context, input *RTCOfferInput) (*RTCAnswerOutput, error) {
	if _, _, err := server.requireSignedIn(ctx, input.Authorization); err != nil {
		return nil, err
	}
	if server.rtc == nil {
		return nil, newError(http.StatusNotFound, CodeNotFound, "this server takes no WebRTC connections")
	}
	answer, err := server.rtc.Answer(ctx, rtcapi.Description{
		Type: input.Body.Type, SDP: input.Body.SDP, PageOrigin: input.pageOrigin,
	})
	switch {
	case errors.Is(err, rtcapi.ErrTooManyConnections):
		return nil, newError(http.StatusTooManyRequests, CodeRateLimited, err.Error())
	case err != nil:
		// pion's words are its parsing's detail, which the log keeps and the client is not told
		// (audit-remote-access-2026-12-31.md §9).
		server.logger.WarnContext(ctx, "a WebRTC offer was not answered",
			slogx.EventKey, "rtcOfferNotAnswered", "err", err)
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.sdp", offerNotAnswered)
	}
	output := &RTCAnswerOutput{}
	output.Body.Type, output.Body.SDP = answer.Type, answer.SDP
	return output, nil
}
