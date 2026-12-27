// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// The screens a start names, by the client's names for them (web/apps/web/src/router.ts, Route's
// screen): only those whose essential data a start carries (D723 §3).
const (
	screenHome       = "home"
	screenTitle      = "title"
	screenSeriesPage = "series-page"
)

// StartInput is a loader's one request to start a page (D723 §1): the session's token where the
// origin keeps one, the address the page opened at, and the compatibility question's own keys, read
// as GET /compat reads them (compat.QuestionOf).
type StartInput struct {
	MeInput
	Address  string `doc:"The page's address on this core's client, its path and its query, which says the screen it opens (D723 §3)" maxLength:"2048" query:"address"` //nolint:lll // one struct tag
	question compat.Question
}

// Resolve reads the compatibility question from the query, and whether the request came over TLS.
func (input *StartInput) Resolve(ctx huma.Context) []error {
	address := ctx.URL()
	input.question = compat.QuestionOf(address.Query())
	return input.MeInput.Resolve(ctx)
}

// StartBody is the start's answer: each part as its own endpoint answers it.
type StartBody struct {
	// Compat is the compatibility answer in version 1, for a question asking version 1; absent for
	// one asking another, which CompatibilityAnswer answers (D785 §2).
	Compat *compat.AnswerV1 `json:"compat,omitempty"`
	// CompatibilityAnswer is the compatibility answer in version 2, as GET /compat answers the
	// question the query asked, for a question asking version 2, naming none or naming one this core
	// does not know; absent for one asking version 1.
	CompatibilityAnswer *compat.AnswerV2 `json:"compatibilityAnswer,omitempty"`
	// ClientManifest is GET /client-manifest's answer; absent where that answers 404.
	ClientManifest *ClientManifestBody `json:"clientManifest,omitempty"`
	// ClientPage is the client's index.html, the bytes "/" serves, in unpadded base64url as the
	// manifest is, for the loader to check against the manifest; absent where there is no client.
	ClientPage string `json:"clientPage,omitempty"`
	// FirstRead is a StartFirstReadBody's JSON, the bytes the loader hands on unread to the client
	// (D723 §2); absent where the request carried no session the core knows.
	FirstRead string `doc:"A StartFirstReadBody's JSON, which the loader hands on unread to the client (D723 §2); absent for no session the core knows" json:"firstRead,omitempty"` //nolint:lll // one struct tag
	// DeadEndSite is where a page with nowhere else to go sends its person, Decline and a guest by
	// link's ended session among them: the suggestion's site, which the loader hands on to the
	// client (D807 §2); absent where this build suggests none, and the page says it can be closed.
	DeadEndSite string `doc:"Where a page with nowhere else to go sends its person, which the loader hands on to the client (D807); absent where this build suggests none" json:"deadEndSite,omitempty"` //nolint:lll // one struct tag
}

// StartOutput is the start's answer, and the media cookie set as GET /me sets it.
type StartOutput struct {
	SetCookie []http.Cookie `header:"Set-Cookie"`
	Body      StartBody
}

// StartFirstReadBody is the client's first read (D723 §1): who is signed in, with the shell, as GET
// /me?shell=true answers; the essential data of the screen the address opens; and what plays
// elsewhere (D723 §6). A guest receiver's is who it is alone.
type StartFirstReadBody struct {
	Me UserBody `json:"me"`
	// Screen is the screen the address opens, where the core knows it; absent for one it does not,
	// which the client reads as now (D723 §3).
	Screen *StartScreenBody `json:"screen,omitempty"`
	// PlaysElsewhere is absent for a guest receiver, and where it could not be read.
	PlaysElsewhere *PlaysElsewhereBody `json:"playsElsewhere,omitempty"`
}

// StartScreenBody is a screen the address opens and its essential data, each part as its own
// endpoint answers it: the client takes it where its own route of the address names the same screen,
// id and season.
type StartScreenBody struct {
	Name string `enum:"home,title,series-page" json:"name"`
	// ID is the title's or the series' id; absent for Home.
	ID int64 `json:"id,omitempty"`
	// Season is the season a series' page shows, as its address says it; absent for its default.
	Season *int64 `json:"season,omitempty"`
	// Home is GET /home's answer, for Home.
	Home *HomeOutputBody `json:"home,omitempty"`
	// Item is GET /items/{id}'s answer, with its season for a series' page.
	Item *ItemDetailBody `json:"item,omitempty"`
}

// PlaysElsewhereBody is what decides whether the bar of what plays elsewhere stands (D723 §6).
type PlaysElsewhereBody struct {
	// Sending is the cast this device sends, as the live connection's first sending message says
	// it; absent for none.
	Sending *live.Sending `json:"sending,omitempty"`
	// Together is GET /me/together's answer.
	Together MyTogetherOutputBody `json:"together"`
}

func (server *Server) registerStart() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "start", Method: http.MethodGet, Path: "/start",
		Summary: "A page's start in one request: the compatibility answer, the signed client manifest, " +
			"the client's page and, for a session, the client's first read (D723)",
		Description: "The query carries the compatibility question's keys as GET /compat reads them. " +
			"A core of no client answers neither manifest nor page; a token the core does not know " +
			"gets no first read, and the client's own read says why.",
		Tags:       []string{tagSetupAndAuth},
		Extensions: callableBy(capabilityNone),
	}, server.start)
}

// start answers a loader's start; a core that has not said what it speaks yet answers 404, as a core
// too old for the start does, and the loader asks as before (D723 §4).
func (server *Server) start(ctx context.Context, input *StartInput) (*StartOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	if server.compatStatement == nil {
		return nil, newError(http.StatusNotFound, CodeNotFound, "this server answers no start")
	}
	output := &StartOutput{}
	answer := compat.AnswerOf(input.question, *server.compatStatement, server.compatWords)
	server.countAsker(ctx, input.question)
	switch input.question.AnswerVersion {
	case 1:
		written := compat.AnswerV1Of(answer)
		output.Body.Compat = &written
	default:
		written := compat.AnswerV2Of(answer)
		output.Body.CompatibilityAnswer = &written
	}
	if manifest, isSigned := server.signedClientManifest(dependencies); isSigned {
		output.Body.ClientManifest = &manifest
	}
	if len(server.clientPage) > 0 {
		output.Body.ClientPage = base64.RawURLEncoding.EncodeToString(server.clientPage)
	}
	output.Body.FirstRead = server.firstRead(ctx, input.Authorization, input.Address)
	output.Body.DeadEndSite = discovery.Suggested().Website
	if output.Body.FirstRead != "" {
		output.SetCookie = mediaCookies(bearerToken(input.Authorization), input.isOverTLS)
	}
	return output, nil
}

// firstRead is the first read at address of whoever authorization signs in, as its JSON; "" for no
// session, or one refused, whose reason the client's own read says, and where who they are cannot be
// read, logged. A part past that which cannot be read is logged and left out, and the client reads it
// itself.
func (server *Server) firstRead(ctx context.Context, authorization, address string) string {
	if bearerToken(authorization) == "" {
		return ""
	}
	signedIn, err := server.signedInOrGuestUnsaid(ctx, authorization)
	if err != nil {
		return ""
	}
	dependencies, principal := signedIn.dependencies, signedIn.principal
	me, err := server.userBody(ctx, dependencies, principal)
	if err != nil {
		server.logger.WarnContext(ctx, "a start carried no first read; the client reads it itself",
			slogx.EventKey, "startFirstReadOmitted", "err", err)
		return ""
	}
	body := StartFirstReadBody{Me: me}
	if !principal.IsGuestReceiver() {
		body.Me.Shell = server.shellBody(ctx, dependencies, principal)
		if !isBrowsingMasked(dependencies, principal) {
			body.Screen = server.startScreen(ctx, dependencies, principal, address)
		}
		body.PlaysElsewhere = server.playsElsewhere(ctx, dependencies, principal)
	}
	encoded, err := json.Marshal(body)
	if err != nil {
		server.logger.WarnContext(ctx, "a start carried no first read; the client reads it itself",
			slogx.EventKey, "startFirstReadOmitted", "err", err)
		return ""
	}
	return string(encoded)
}

// startScreen is the screen address opens with its essential data, or nil for one the core does not
// know or whose data could not be read, logged.
func (server *Server) startScreen(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, address string,
) *StartScreenBody {
	screen, isKnown := screenOf(address)
	if !isKnown {
		return nil
	}
	var err error
	switch screen.Name {
	case screenHome:
		var home HomeOutputBody
		home, err = server.homeBody(ctx, dependencies, principal)
		screen.Home = &home
	default:
		season := int64(-1)
		if screen.Season != nil {
			season = *screen.Season
		}
		var item ItemDetailBody
		item, err = server.itemDetailBody(ctx, dependencies, principal, screen.ID, season)
		screen.Item = &item
	}
	if err != nil {
		server.logger.WarnContext(ctx, "a start carried no screen's data; the screen reads it itself",
			slogx.EventKey, "startScreenOmitted", "screen", screen.Name, "id", screen.ID, "err", err)
		return nil
	}
	return &screen
}

// playsElsewhere is the cast principal's device sends and the sessions they are in, or nil, logged,
// where the sessions could not be read.
func (server *Server) playsElsewhere(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) *PlaysElsewhereBody {
	together, err := server.myTogetherBody(ctx, dependencies, principal)
	if err != nil {
		server.logger.WarnContext(ctx, "a start carried no sessions; the client reads them itself",
			slogx.EventKey, "startTogetherOmitted", "err", err)
		return nil
	}
	body := &PlaysElsewhereBody{Together: together}
	if dependencies.Live != nil {
		body.Sending = dependencies.Live.SendingOf(principal.UserID, principal.DeviceID)
	}
	return body
}

// The addresses the core knows a screen of, as the client's router reads them (router.ts, shapes):
// an id is a positive whole number of at most 16 digits.
var (
	titleAddress  = regexp.MustCompile(`^/titles/([1-9]\d{0,15})$`)
	seriesAddress = regexp.MustCompile(`^/series/([1-9]\d{0,15})$`)
	seasonText    = regexp.MustCompile(`^\d{1,4}$`)
)

// largestExactID is the largest id the client reads exactly: a JavaScript number holds no larger
// whole number exactly, so an address of a larger one is no screen the core names.
const largestExactID = 1<<53 - 1

// screenOf is the screen address opens, without its data, and whether the core knows it: Home, a
// title's page, or a series' page at the season its query names, which is any of 0 to 9999 written
// in digits alone. An address the client reads otherwise, or may (a season written another way), is
// unknown, and the screen reads as now (D723 §3). TestStart_NamesTheScreensTheClientRoutes holds
// this to the client's routes.
func screenOf(address string) (StartScreenBody, bool) {
	address, _, _ = strings.Cut(address, "#")
	path, rawQuery, _ := strings.Cut(address, "?")
	if path == "/" {
		return StartScreenBody{Name: screenHome}, true
	}
	if match := titleAddress.FindStringSubmatch(path); match != nil {
		id, isExact := exactID(match[1])
		return StartScreenBody{Name: screenTitle, ID: id}, isExact
	}
	match := seriesAddress.FindStringSubmatch(path)
	if match == nil {
		return StartScreenBody{}, false
	}
	id, isExact := exactID(match[1])
	if !isExact {
		return StartScreenBody{}, false
	}
	screen := StartScreenBody{Name: screenSeriesPage, ID: id}
	query, err := url.ParseQuery(rawQuery)
	if err != nil {
		return StartScreenBody{}, false
	}
	if !query.Has("season") {
		return screen, true
	}
	text := query.Get("season")
	if !seasonText.MatchString(text) {
		return StartScreenBody{}, false
	}
	season, err := strconv.ParseInt(text, 10, 64)
	if err != nil {
		return StartScreenBody{}, false
	}
	screen.Season = &season
	return screen, true
}

// exactID is the id digits say, and whether the client reads it exactly (largestExactID).
func exactID(digits string) (int64, bool) {
	id, err := strconv.ParseInt(digits, 10, 64)
	return id, err == nil && id <= largestExactID
}
