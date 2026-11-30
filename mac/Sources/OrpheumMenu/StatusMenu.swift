// SPDX-License-Identifier: AGPL-3.0-or-later

import AppKit
import OrpheumMenuCore

/// The menu-bar item and its menu. It only shows what OrpheumMenuCore decides: every word, state
/// and symbol comes from there, so this file holds AppKit and nothing a test would need to read.
@MainActor
final class StatusMenu: NSObject, NSApplicationDelegate {
    /// How long between looks at the server, and how long one look may wait for an answer.
    private static let lookEvery: Duration = .seconds(5)
    private static let answerWithin: TimeInterval = 3

    /// The server's address, or nil when the environment names one that is not an address.
    private let address: URL? = ServerAddress.from(environment: ProcessInfo.processInfo.environment)
    // The AppKit objects are made at launch, on the main actor, not as the object is made.
    private var statusItem: NSStatusItem?
    private var stateItem: NSMenuItem?
    private var versionItem: NSMenuItem?
    private var looking: Task<Void, Never>?

    func applicationDidFinishLaunching(_ notification: Notification) {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        item.menu = makeMenu()
        statusItem = item

        guard let address else {
            show(Reading(state: .problem(reason: Words.badAddress), release: nil))
            return
        }
        show(Reading(state: .checking, release: nil))
        let probe = Probe(address: address, fetch: Probe.overHTTP(timeout: Self.answerWithin))
        // The task inherits the main actor, so show runs there; it ends with the program.
        looking = Task { [weak self] in
            while !Task.isCancelled {
                let reading = await probe.look()
                self?.show(reading)
                try? await Task.sleep(for: Self.lookEvery)
            }
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        looking?.cancel()
    }

    private func makeMenu() -> NSMenu {
        let menu = NSMenu()
        // The state and version lines are information, not actions: they stay disabled.
        menu.autoenablesItems = false
        let state = NSMenuItem(title: "", action: nil, keyEquivalent: "")
        let version = NSMenuItem(title: "", action: nil, keyEquivalent: "")
        state.isEnabled = false
        version.isEnabled = false
        menu.addItem(state)
        menu.addItem(version)
        stateItem = state
        versionItem = version
        menu.addItem(.separator())

        let open = NSMenuItem(title: Words.openOrpheum, action: #selector(openOrpheum), keyEquivalent: "o")
        open.target = self
        open.isEnabled = address != nil
        menu.addItem(open)
        menu.addItem(.separator())

        let quit = NSMenuItem(title: Words.quitMenu, action: #selector(quitMenu), keyEquivalent: "q")
        quit.target = self
        menu.addItem(quit)
        return menu
    }

    private func show(_ reading: Reading) {
        let text = MenuText(state: reading.state, release: reading.release)
        stateItem?.title = text.stateLine
        versionItem?.title = text.versionLine
        let image = NSImage(systemSymbolName: text.symbolName, accessibilityDescription: Words.iconDescription)
        // A template image takes the menu bar's own colour, light or dark.
        image?.isTemplate = true
        statusItem?.button?.image = image
    }

    @objc private func openOrpheum() {
        guard let address else {
            return
        }
        NSWorkspace.shared.open(address)
    }

    /// Quits this program alone. The server is not its child: it is started apart from it (by hand
    /// in this step, by launchd later, D601 §3), so it goes on running and serving when the icon goes.
    @objc private func quitMenu() {
        NSApp.terminate(nil)
    }
}
