// SPDX-License-Identifier: AGPL-3.0-or-later

import AppKit

/// The program's entry: an app with no Dock icon and no window, only its menu-bar item.
@main
enum OrpheumMenuApp {
    @MainActor
    static func main() {
        let app = NSApplication.shared
        // NSApplication holds its delegate weakly, and Swift may release an object after its last
        // use, so the delegate's life is extended over run(), which returns only as the program ends.
        let delegate = StatusMenu()
        app.delegate = delegate
        app.setActivationPolicy(.accessory)
        withExtendedLifetime(delegate) {
            app.run()
        }
    }
}
