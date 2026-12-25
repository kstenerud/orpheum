// SPDX-License-Identifier: AGPL-3.0-or-later

package strangerreport

// ClientRoutes are the web client's routes, each a path's whole form: web/apps/web/src/router.ts's
// shapes, its welcome steps' and settings pages' as one form each. Every server serving that client
// hands them to its taker, the core and Connect alike, whose loader is the same page at the same
// paths (D591 §1). The core's TestStrangerRoutes_AreTheClientsRoutes keeps them in step with the
// router.
func ClientRoutes() []string {
	return []string{
		`^/$`, `^/films/?$`, `^/series/?$`, `^/titles/([1-9]\d{0,15})$`, `^/series/([1-9]\d{0,15})$`,
		`^/play/([1-9]\d{0,15})$`, `^/browse/?$`, `^/identify/?$`, `^/libraries/?$`, `^/libraries/new/?$`,
		`^/libraries/([1-9]\d{0,15})/?$`, `^/libraries/([1-9]\d{0,15})/files$`, `^/about/?$`, `^/privacy/?$`,
		`^/welcome/?$`, `^/welcome/[a-z]+(-[a-z]+)*/?$`, `^/settings/?$`, `^/settings/[a-z]+(-[a-z]+)*/?$`,
		`^/jobs/?$`, `^/failed-files/?$`, `^/system/?$`, `^/network/?$`, `^/remote-access/?$`, `^/update/?$`,
		`^/needs-attention/?$`, `^/overview/?$`, `^/diagnostics/?$`,
		// Diagnostics' pages, each at a fixed slug; one machine's page is /system?node=, whose name
		// stays in the query a report never holds (question 6.3).
		`^/diagnostics/checks/?$`, `^/diagnostics/problem-reports/?$`, `^/diagnostics/unexplained-failures/?$`,
		`^/diagnostics/resource-use/?$`, `^/diagnostics/debug-tools/?$`,
		`^/users/?$`, `^/users/([1-9]\d{0,15})$`, `^/people/([1-9]\d{0,15})$`,
		`^/account/?$`, `^/devices/?$`, `^/this-device/?$`, `^/this-device/sound-timing/?$`, `^/your-libraries/?$`,
		// A link's page: its path is its kind's one letter (D776 §1).
		`^/r/?$`, `^/s/?$`, `^/t/?$`,
		`^/together/?$`, `^/watch-together/?$`, `^/casting/?$`, `^/cast-ready/?$`, `^/ui-gallery/?$`,
	}
}
