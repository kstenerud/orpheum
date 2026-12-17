// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/netip"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// SetupInput creates the first admin with the code from the log.
type SetupInput struct {
	Body struct {
		SetupCode string `doc:"The one-time code the server logged at start" json:"setupCode" minLength:"1"`
		Name      string `json:"name"                                         minLength:"1"`
		Password  string `json:"password"                                     minLength:"1"`
		// AddressAtHome is the server's private IPv4 address in the house, which devices at home reach
		// it at, kept as the admin's setting of it; absent leaves it to be learned (D452 §4).
		AddressAtHome string `json:"addressAtHome,omitempty" maxLength:"15"`
	}
}

// UserBody is a user as the API shows one.
type UserBody struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	// Role is the name of the person's role, which may be one the admin made (D243 §4).
	Role string `json:"role"`
	// IsAdmin is whether this session administers where this request came from: an admin's role, and
	// the house's network, or anywhere when the admin chose so, so a page offers nothing it may not do
	// (D297 §6, D302).
	IsAdmin bool `json:"isAdmin"`
	// AdminAway is an admin's own setting for administering from away from home, never or always
	// (D302); absent for anyone else.
	AdminAway string `enum:"never,always" json:"adminAway,omitempty"`
	// CanHostWatchTogether is whether the person's role may host Watch Together, so a client offers
	// it only to them.
	CanHostWatchTogether bool `json:"canHostWatchTogether"`
	// NextLinkRights are what the next Watch Together link this person makes starts with: those
	// their last gave, read where a session's nextRights are, so the invite shows them before any
	// session is on (D740 §3; the owner, 2026-12-17). Absent for one who may not host.
	NextLinkRights *TogetherRightsBody `json:"nextLinkRights,omitempty"`
	// CanLinkTrakt is whether the person's role may link their own Trakt account, so a client shows
	// the card only to them (plans/trakt.md, finding 11).
	CanLinkTrakt bool `json:"canLinkTrakt"`
	// CanManageAccount is whether this session may change the account's security (its password, its
	// devices, codes it enters for others): a client offers those only when it may (D292 §4).
	CanManageAccount bool `json:"canManageAccount"`
	// HomeAddresses are the server's addresses at home, which reach it directly in the house, once
	// their certificate is held: every household is told them (D292 §6), and an admin administers
	// from them (D297 §6). None before then, or without a discovery.
	HomeAddresses []string `json:"homeAddresses,omitempty"`
	// HasNoLibrary is a person whose role the admin has given no library yet, so a client tells
	// them why their lists are empty (D243 §4).
	HasNoLibrary bool `json:"hasNoLibrary"`
	// Device is the device this session is on, so a person can see who is signed in where.
	Device *CurrentDeviceBody `json:"device,omitempty"`
	// ShowsDebugTools is the person's own switch for the tools a page marks as debug tools, off
	// until they turn it on (PUT /me/preferences): said here, which every page reads as it starts,
	// so the tools show with no read of their own.
	ShowsDebugTools bool `json:"showsDebugTools"`
	// Preferences are the person's own choices, as GET /me/preferences answers them, so a screen that
	// shows one, as a library's choices do, reads none of its own (D480 §2). Absent for a guest
	// receiver.
	Preferences *MyPreferencesBody `json:"preferences,omitempty"`
	// IsGuestReceiver is a guest receiver's session (D465 §2), signed in for one cast: its page shows
	// that cast alone (D469 §4), and the body says nothing else of the person.
	IsGuestReceiver bool `json:"isGuestReceiver,omitempty"`
	// Shell is what a client's shell reads as it starts, beside who is signed in, so its first screen
	// waits on one request (D476, principles §30): in a sign-in's answer, and in GET /me?shell=true.
	// Absent for a guest receiver, elsewhere, and when a part of it could not be read, the reason
	// logged: the client then reads each part at its own endpoint, as it keeps each fresh there.
	Shell *ShellBody `json:"shell,omitempty"`
}

// ShellBody is what a client's shell reads as it starts (D476): only what lays a page out (D723 §5).
type ShellBody struct {
	// ClientSettings is GET /client-settings's answer.
	ClientSettings ClientSettingsBody `json:"clientSettings"`
	// Libraries are the libraries the person reaches, in GET /libraries' order, each with no more than
	// the navigation lists it by: no count of its titles, nor an admin's roots and files (D723 §5).
	Libraries []LibraryReachedBody `json:"libraries"`
	// AttentionCount is how many things need the admin, as the navigation's Attention says it, and not
	// GET /needs-attention's lists, which the pages that show them read (D723 §5); Update is GET
	// /system/update's answer. Both only where the person administers (isAdmin), as those endpoints
	// refuse anyone else.
	AttentionCount *int        `doc:"How many things need the admin, as the navigation says it" json:"attentionCount,omitempty"` //nolint:lll // one struct tag
	Update         *UpdateBody `json:"update,omitempty"`
	// AdminAccountAt is GET /system/discovery's accountOrigin, also only where the person administers:
	// where the household's admin keeps their account at the discovery, which the menu links to (the
	// owner, 2026-11-20), or "" when the server is connected to no discovery that has one.
	AdminAccountAt *string `json:"adminAccountAt,omitempty"`
	// Household is GET /system/discovery's realm, for everyone signed in: what the household is found
	// by, which the navigation says beside who is signed in whichever way the page was reached (the
	// owner, 2026-12-16); absent where the server has none.
	Household string `json:"household,omitempty"`
}

// CurrentDeviceBody is the device a session is on; a client keeps its id to resume it (D221).
type CurrentDeviceBody struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	// SoundOffsetMs is how far the device moves its sound from its picture, later when positive, so a
	// tab no playback gives it to, a Watch Together guest's, starts from it with no read of its own
	// (D480 §5).
	SoundOffsetMs int64 `doc:"How far the device moves its sound from its picture, in ms: later when positive" json:"soundOffsetMs"` //nolint:lll // one struct tag
	// DataCaps are the device's data caps, which its browser keeps a copy of, read here and refreshed
	// at each read, so no page asks the core for them (D493).
	DataCaps DataCapsBody `json:"dataCaps"`
}

// UserOutput answers with a user.
type UserOutput struct {
	Body UserBody
}

// SignInInput signs in with a name and password, on a device the client names (D217 §8).
type SignInInput struct {
	Body struct {
		Name     string        `json:"name"     minLength:"1"`
		Password string        `json:"password" minLength:"1"`
		Device   NewDeviceBody `json:"device"`
	}
	ClientFacts
}

// ClientFacts are what a sign-in needs to know of the request: the client's address, for the
// per-address failure limit (D194 §2), and whether it came over TLS, for the media cookie.
type ClientFacts struct {
	clientAddress string
	isOverTLS     bool
	// userAgent is the browser's own words for itself, for the log: an iPhone's player behaves
	// unlike a desktop's, and nothing said which a stalling viewer had (staging, 2026-10-06).
	userAgent string
	// host is the name the client reached the server by, for the log: at a discovery's names, which
	// one won a device's race says which path reached the server (discovery-protocol.md §3.3).
	host string
	// over is how the request came, for the log: "webrtc" over a data channel, whose head names no
	// host or browser, else "http".
	over string
}

// NewDeviceBody is how a client names itself: the device becomes one of the person's, listed
// and revocable.
type NewDeviceBody struct {
	Name             string `doc:"What the person will know it by: \"Chrome on Android\", \"Living room TV\"" json:"name"     maxLength:"100" minLength:"1"`                       //nolint:lll // one struct tag
	Platform         string `doc:"The kind of client: \"web\", \"cast\""                                    json:"platform" maxLength:"40"  minLength:"1"`                         //nolint:lll // one struct tag
	PreviousDeviceID int64  `doc:"The device this client was signed in as before, resumed when it is the same person's (D221)" json:"previousDeviceId,omitempty" required:"false"` //nolint:lll // one struct tag
	// PreviousDeviceProof is the device secret a sign-in on that device gave, which proves the client
	// was it (the third audit's A8).
	PreviousDeviceProof string `doc:"The device secret a sign-in on that device gave: the proof it was this client" json:"previousDeviceProof,omitempty" maxLength:"100" required:"false"` //nolint:lll // one struct tag
}

func newDevice(body NewDeviceBody) auth.NewDevice {
	return auth.NewDevice{
		Name: body.Name, Platform: body.Platform, PreviousDeviceID: body.PreviousDeviceID,
		PreviousDeviceProof: body.PreviousDeviceProof,
	}
}

// Resolve records the client's address and whether it came over TLS.
func (facts *ClientFacts) Resolve(ctx huma.Context) []error {
	host, _, err := net.SplitHostPort(ctx.RemoteAddr())
	if err != nil {
		host = ctx.RemoteAddr()
	}
	facts.clientAddress, facts.isOverTLS = host, ctx.TLS() != nil
	facts.userAgent, facts.host, facts.over = ctx.Header("User-Agent"), ctx.Host(), "http"
	if rtcapi.IsOverWebRTC(ctx.Context()) {
		facts.over = "webrtc"
	}
	return nil
}

// SessionOutput carries a new session's token. The client sends it back in the Authorization
// header; it never goes in a URL (D154). The same session is set as the media cookie, for what
// cannot send a header: an <img>.
type SessionOutput struct {
	SetCookie []http.Cookie `header:"Set-Cookie"`
	Body      struct {
		Token string `json:"token"`
		// DeviceSecret proves this client was its device at a later sign-in or code request, as
		// previousDeviceProof: kept apart from the token, and sent to this core alone (the third
		// audit's A8).
		DeviceSecret string `json:"deviceSecret"`
		// Locator is what this device finds its core by at a discovery, handed over the direct path
		// alone (discovery-core.md K7; the discovery protocol's §3.1).
		Locator string   `json:"locator"`
		User    UserBody `json:"user"`
	}
}

// SignOutInput signs a session out.
type SignOutInput struct {
	AuthorizationHeader
	isOverTLS bool
}

// Resolve records whether the request came over TLS, for clearing the media cookie.
func (input *SignOutInput) Resolve(ctx huma.Context) []error {
	input.isOverTLS = ctx.TLS() != nil
	return nil
}

// SignOutOutput clears the media cookie.
type SignOutOutput struct {
	SetCookie []http.Cookie `header:"Set-Cookie"`
}

func (server *Server) registerSetupAndAuth() {
	tags := []string{tagSetupAndAuth}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "setup", Method: http.MethodPost, Path: "/setup", DefaultStatus: http.StatusCreated,
		Summary: "Create the first admin with the one-time setup code from the log", Tags: tags,
		Extensions: callableBy(capabilityNone),
	}, server.setup)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getSetup", Method: http.MethodGet, Path: "/setup",
		Summary:    "Whether the server still needs its first admin, so the sign-in page opens on setting it up",
		Tags:       tags,
		Extensions: callableBy(capabilityNone),
	}, server.getSetup)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "signIn", Method: http.MethodPost, Path: "/session", DefaultStatus: http.StatusCreated,
		Summary: "Sign in; returns a session token for the Authorization header", Tags: tags,
		Extensions: callableBy(capabilityNone),
	}, server.signIn)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "signOut", Method: http.MethodDelete, Path: "/session", DefaultStatus: http.StatusNoContent,
		Summary: "Sign out, revoking this session", Tags: tags,
		Extensions: callableBy(capabilitySignedIn),
	}, server.signOut)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getMe", Method: http.MethodGet, Path: "/me",
		Summary: "Who this session belongs to", Tags: tags,
		Extensions: callableBy(capabilitySignedInOrGuest),
	}, server.getMe)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "freshLocator", Method: http.MethodPost, Path: "/me/locator",
		Summary: "A fresh locator for this device, by which it finds its server at a discovery", Tags: tags,
		Extensions: callableBy(capabilitySignedIn),
	}, server.freshLocator)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getOwnLink", Method: http.MethodGet, Path: "/me/own-link",
		Summary: "Your own link, which leads your devices back to this server through its discovery", Tags: tags,
		Extensions: callableBy(capabilityAccountSecurity),
	}, server.getOwnLink)
	server.registerHandOff()
}

// LocatorOutput is a device's fresh locator (discovery-core.md K7).
type LocatorOutput struct {
	Body struct {
		Locator string `json:"locator"`
	}
}

// freshLocator hands the signed-in device a fresh locator in place of its last, on each visit, and
// renews the person's own link (the discovery protocol's §3.1).
func (server *Server) freshLocator(ctx context.Context, input *MeInput) (*LocatorOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	locator, err := dependencies.Auth.FreshLocator(ctx, principal)
	if err != nil {
		return nil, server.authError(ctx, "hand the device a locator", err)
	}
	output := &LocatorOutput{}
	output.Body.Locator = locator
	return output, nil
}

// SetupOutput is whether the server still needs its first admin.
type SetupOutput struct {
	Body struct {
		IsRequired bool `doc:"No one can sign in until the first admin is made with the setup code" json:"isRequired"`
		// AddressAtHome is the server's address in the house as known, else its guess, for the setup
		// page to offer: only while setup is required, to a request from home (D452 §4).
		AddressAtHome string `json:"addressAtHome,omitempty"`
		// IsAddressAtHomeKnown is whether AddressAtHome is known (configured, learned or set), not a
		// guess the admin confirms.
		IsAddressAtHomeKnown bool `json:"isAddressAtHomeKnown,omitempty"`
		// IsSetupCodeInLogAlone is whether the setup code is in the core's log alone, with no file of
		// it a household can open: Windows's compose file, whose data is in a Docker volume (D594).
		// Said only while setup is required.
		IsSetupCodeInLogAlone bool `json:"isSetupCodeInLogAlone,omitempty"`
	}
}

// installRouteWindows is the install route of Windows's compose file (D594), whose setup code is in
// the core's log alone.
const installRouteWindows = "windows"

// getSetup says whether the server needs its first admin, asked before anyone signs in: the sign-in
// page then opens on setting it up (agent-failures A31). It says nothing more, but, while setup is
// required and to a request from home, the address at home it knows or guesses (D452 §4); the setup
// code still guards the setup itself.
func (server *Server) getSetup(ctx context.Context, _ *struct{}) (*SetupOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	count, err := dependencies.Auth.CountUsers(ctx)
	if err != nil {
		return nil, server.authError(ctx, "count users", err)
	}
	output := &SetupOutput{}
	output.Body.IsRequired = count == 0
	if output.Body.IsRequired {
		output.Body.AddressAtHome, output.Body.IsAddressAtHomeKnown = server.setupAddressAtHome(ctx)
		output.Body.IsSetupCodeInLogAlone = dependencies.Installation.Route == installRouteWindows
	}
	return output, nil
}

// setupAddressAtHome is the address at home the setup page offers to the request whose context ctx
// is, and whether it is known rather than guessed: the one learned or set; else the private IPv4
// address the request itself named the server by, which the browser reached it at (D588 §1); else the
// guess; none to a request from away, to which a private address is no help and should not be told
// (D452 §4). The request's address is offered, not known: the admin confirms it with the setup code,
// so a core that cannot hold it to its own interfaces (one in a VM, D588 §1) keeps no device's word.
func (server *Server) setupAddressAtHome(ctx context.Context) (string, bool) {
	keeper := server.keeper()
	if keeper == nil || !isFromHome(ctx) {
		return "", false
	}
	known := keeper.Known()
	if known.Address.IsValid() && known.Origin != home.OriginGuessed {
		return known.Address.String(), true
	}
	address := namedAtHome(ctx)
	if !address.IsValid() {
		address = known.Address
	}
	if !address.IsValid() {
		address = keeper.Guess()
	}
	if !address.IsValid() {
		return "", false
	}
	return address.String(), false
}

func (server *Server) setup(ctx context.Context, input *SetupInput) (*UserOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	var addressAtHome netip.Addr
	if input.Body.AddressAtHome != "" {
		if addressAtHome, err = netip.ParseAddr(input.Body.AddressAtHome); err != nil || !home.IsAtHome(addressAtHome) {
			return nil, invalidRequestAt(http.StatusBadRequest, "body.addressAtHome", home.ErrNotAtHome.Error())
		}
	}
	admin := auth.NewUser{Name: input.Body.Name, Password: input.Body.Password}
	id, err := dependencies.Auth.CompleteSetup(ctx, dependencies.SetupCodes, input.Body.SetupCode, admin)
	if err != nil {
		return nil, server.authError(ctx, "complete setup", err)
	}
	server.logger.InfoContext(ctx, "first admin created", slogx.EventKey, "firstAdminCreated", "userId", id)
	if keeper := server.keeper(); keeper != nil && addressAtHome.IsValid() {
		if err := keeper.Set(ctx, addressAtHome, id); err != nil {
			server.logger.ErrorContext(ctx, "the address at home given at setup was not kept",
				slogx.EventKey, "setupHomeAddressNotKept", "err", err)
		}
	}
	return &UserOutput{Body: UserBody{
		ID: id, Name: admin.Name, Role: string(auth.RoleAdmin), IsAdmin: true, CanManageAccount: true,
	}}, nil
}

func (server *Server) signIn(ctx context.Context, input *SignInInput) (*SessionOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	count, err := dependencies.Auth.CountUsers(ctx)
	if err != nil {
		return nil, server.authError(ctx, "count users", err)
	}
	if count == 0 {
		return nil, newError(http.StatusConflict, CodeSetupRequired,
			"no one can sign in until the first admin is created with the setup code")
	}
	issued, err := dependencies.Auth.SignIn(
		ctx, input.Body.Name, input.Body.Password, input.clientAddress, newDevice(input.Body.Device))
	if err != nil {
		return nil, server.authError(ctx, "sign in", err)
	}
	return server.newSessionOutput(ctx, dependencies, issued, input.isOverTLS)
}

// newSessionOutput answers a sign-in, a registration or a device code with the new session: its
// token, who it is, and the media cookie.
func (server *Server) newSessionOutput(
	ctx context.Context, dependencies *Dependencies, issued auth.Issued, isOverTLS bool,
) (*SessionOutput, error) {
	principal, err := dependencies.Auth.Authenticate(ctx, issued.Token)
	if err != nil {
		return nil, server.logInternalError(ctx, "read the new session", err)
	}
	body, err := server.userBody(ctx, dependencies, principal)
	if err != nil {
		return nil, err
	}
	// Which path a session began on says why its page offers admin or not, with no digging.
	server.logger.InfoContext(ctx, "a session began",
		slogx.EventKey, "sessionBegan",
		"userId", principal.UserID, "deviceId", principal.DeviceID,
		"path", pathOf(ctx), "isAdmin", body.IsAdmin)
	if !principal.IsGuestReceiver() {
		// The first screen after a sign-in starts from its answer, with no read of /me (D476).
		body.Shell = server.shellBody(ctx, dependencies, principal)
	}
	output := &SessionOutput{SetCookie: mediaCookies(issued.Token, isOverTLS)}
	output.Body.Token, output.Body.DeviceSecret, output.Body.User = issued.Token, issued.DeviceSecret, body
	output.Body.Locator = issued.Locator
	return output, nil
}

func (server *Server) signOut(ctx context.Context, input *SignOutInput) (*SignOutOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	// Signed out on itself, the device leaves the person's devices (D320 §1).
	sessionsEnded, err := dependencies.Auth.SignOutHere(ctx, principal, bearerToken(input.Authorization))
	if err != nil {
		return nil, server.authError(ctx, "sign out", err)
	}
	server.logger.InfoContext(ctx, "a person signed out",
		slogx.EventKey, "signedOut",
		"byUserId", principal.UserID, "deviceId", principal.DeviceID, "sessionsEnded", sessionsEnded)
	return &SignOutOutput{SetCookie: clearedCookies(MediaCookieName, input.isOverTLS)}, nil
}

// MeInput asks who a session belongs to.
type MeInput struct {
	AuthorizationHeader
	isOverTLS bool
}

// Resolve records whether the request came over TLS, for the media cookie.
func (input *MeInput) Resolve(ctx huma.Context) []error {
	input.isOverTLS = ctx.TLS() != nil
	return nil
}

// GetMeInput asks who a session belongs to, and, for a client's shell, what it reads as it starts.
type GetMeInput struct {
	MeInput
	IsShell bool `doc:"Also what a client's shell reads as it starts (shell, D476): its first read, not a check that the session still works" query:"shell"` //nolint:lll // one struct tag
}

// MeOutput is who the session belongs to, and the media cookie set again for it.
type MeOutput struct {
	SetCookie []http.Cookie `header:"Set-Cookie"`
	Body      UserBody
}

// getMe answers who a session belongs to, and sets the media cookie to that session again: a
// client asks at start, so a browser whose cookie is missing, from an older path, or from
// another session gets the right one before it fetches an image or a video (D154, D216).
func (server *Server) getMe(ctx context.Context, input *GetMeInput) (*MeOutput, error) {
	dependencies, principal, err := server.requireSignedInOrGuest(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	body, err := server.userBody(ctx, dependencies, principal)
	if err != nil {
		return nil, err
	}
	if input.IsShell && !principal.IsGuestReceiver() {
		body.Shell = server.shellBody(ctx, dependencies, principal)
	}
	return &MeOutput{SetCookie: mediaCookies(bearerToken(input.Authorization), input.isOverTLS), Body: body}, nil
}

// nextLinkRightsBody is what the next link the person makes starts with, read from the preference
// the hub's NextRights reads (D740 §3), or nil for one who may not host.
func (server *Server) nextLinkRightsBody(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) (*TogetherRightsBody, error) {
	if !principal.CanHostWatchTogether() {
		return nil, nil //nolint:nilnil // absent, and no failure: one who may not host makes no link
	}
	rights, err := dependencies.Preferences.LinkRights(ctx, principal.UserID)
	if err != nil {
		return nil, server.logInternalError(ctx, "read the rights the person's last link gave", err)
	}
	body := TogetherRightsBody(rights)
	return &body, nil
}

// shellBody is what a client's shell reads as it starts (D476), or nil, logged, when a part of it
// cannot be read: the session's answer still comes, and the shell reads each part at its own endpoint.
// Never for a guest receiver, whom every one of those endpoints refuses.
func (server *Server) shellBody(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) *ShellBody {
	shell, err := server.readShell(ctx, dependencies, principal)
	if err != nil {
		server.logger.WarnContext(ctx,
			"what the shell reads was left out of who is signed in; it reads each part itself",
			slogx.EventKey, "shellReadsOmitted", "err", err)
		return nil
	}
	return shell
}

// readShell is the client settings and the libraries reached, and where the person administers, how
// many things need them, the update state and where their account at the discovery is.
func (server *Server) readShell(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) (*ShellBody, error) {
	settings, err := server.clientSettingsBody(ctx, dependencies)
	if err != nil {
		return nil, err
	}
	libraries, err := server.librariesReachedBody(ctx, dependencies, principal)
	if err != nil {
		return nil, err
	}
	shell := &ShellBody{ClientSettings: settings, Libraries: libraries}
	if dependencies.Discovery != nil {
		shell.Household = dependencies.Discovery.Status().Realm
	}
	if !administersHere(ctx, principal) {
		return shell, nil
	}
	attention, err := server.needsAttention(ctx, dependencies, principal.UserID)
	if err != nil {
		return nil, err
	}
	count := attentionCountOf(&attention.Body)
	shell.AttentionCount, shell.Update = &count, &knownUpdateOutput(dependencies).Body
	accountAt := ""
	if dependencies.Discovery != nil {
		accountAt = dependencies.Discovery.Status().AccountOrigin
	}
	shell.AdminAccountAt = &accountAt
	return shell, nil
}

// userBody is who a session belongs to, and the device it is on. A guest receiver's says it is one and
// nothing more of the person: its page asks to know it receives one cast (D469 §4).
func (server *Server) userBody(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) (UserBody, error) {
	if principal.IsGuestReceiver() {
		return UserBody{ID: principal.UserID, IsGuestReceiver: true}, nil
	}
	body := UserBody{
		ID: principal.UserID, Name: principal.Name, Role: string(principal.Role),
		IsAdmin: administersHere(ctx, principal), CanHostWatchTogether: principal.CanHostWatchTogether(),
		CanLinkTrakt:     principal.CanLinkTrakt(),
		CanManageAccount: principal.CanManageAccount(), HasNoLibrary: principal.Reach.ReachesNone(),
		AdminAway: adminAwayOf(principal),
	}
	switches, err := dependencies.Preferences.Switches(ctx, principal.UserID)
	if err != nil {
		return UserBody{}, server.logInternalError(ctx, "read the person's own switches", err)
	}
	body.ShowsDebugTools = switches.ShowsDebugTools
	preferences, err := server.myPreferencesBody(ctx, dependencies, principal)
	if err != nil {
		return UserBody{}, err
	}
	body.Preferences = &preferences
	if body.NextLinkRights, err = server.nextLinkRightsBody(ctx, dependencies, principal); err != nil {
		return UserBody{}, err
	}
	if dependencies.Discovery != nil {
		if status := dependencies.Discovery.Status(); status.IsHomeAddressReady {
			body.HomeAddresses = status.HomeAddresses
		}
	}
	if principal.DeviceID != 0 {
		device, err := dependencies.Auth.DeviceOf(ctx, principal.UserID, principal.DeviceID)
		if err != nil && !errors.Is(err, auth.ErrNoDevice) {
			return UserBody{}, server.logInternalError(ctx, "read the session's device", err)
		}
		if err == nil {
			body.Device = &CurrentDeviceBody{
				ID: device.ID, Name: device.Name, SoundOffsetMs: device.SoundOffsetMs,
				DataCaps: dataCapsBody(device.DataCaps),
			}
		}
	}
	return body, nil
}
