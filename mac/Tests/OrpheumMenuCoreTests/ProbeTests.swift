// SPDX-License-Identifier: AGPL-3.0-or-later

import Foundation
import XCTest
@testable import OrpheumMenuCore

/// The address asked, and one look at the server, answered by a fake fetch with no network
/// (AGENTS.md rule 16).
final class ProbeTests: XCTestCase {
    func testTheDefaultAddressIsThisMachinesPortOnTheLoopback() {
        XCTAssertEqual(ServerAddress.from(environment: [:]), URL(string: "http://127.0.0.1:8441"))
        XCTAssertEqual(
            ServerAddress.from(environment: [ServerAddress.environmentKey: "  "]),
            URL(string: "http://127.0.0.1:8441"))
    }

    func testTheEnvironmentNamesAnotherAddress() {
        XCTAssertEqual(
            ServerAddress.from(environment: [ServerAddress.environmentKey: "http://127.0.0.1:9000"]),
            URL(string: "http://127.0.0.1:9000"))
    }

    func testAnAddressThatIsNotHTTPIsRefused() {
        XCTAssertNil(ServerAddress.from(environment: [ServerAddress.environmentKey: "127.0.0.1:9000"]))
        XCTAssertNil(ServerAddress.from(environment: [ServerAddress.environmentKey: "ftp://127.0.0.1"]))
    }

    func testTheHealthAndCompatAddressesAreTheServersOwn() {
        let address = URL(string: "http://127.0.0.1:8441")!
        XCTAssertEqual(ServerAddress.health(at: address).absoluteString, "http://127.0.0.1:8441/api/v1/health")
        XCTAssertEqual(
            ServerAddress.compat(at: address).absoluteString,
            "http://127.0.0.1:8441/.well-known/orpheum/compat?answerVersion=2&role=native")
        let withPath = URL(string: "http://127.0.0.1:8441/somewhere/")!
        XCTAssertEqual(ServerAddress.health(at: withPath).absoluteString, "http://127.0.0.1:8441/api/v1/health")
    }

    func testALookReadsTheStateAndTheRelease() async {
        let probe = Probe(address: URL(string: "http://127.0.0.1:8441")!) { url in
            if url.path == "/api/v1/health" {
                return (status: 200, body: Data(#"{"status":"ready","reasons":[]}"#.utf8))
            }
            let compat = #"{"answerVersion":2,"role":"core","release":"v0.8.18","speaks":{},"verdict":"ok","verdictMessage":"","recoveryUrl":""}"#
            return (status: 200, body: Data(compat.utf8))
        }
        let reading = await probe.look()
        XCTAssertEqual(reading, Reading(state: .running, release: "v0.8.18"))
    }

    func testAServerAnsweringVersion1StillHasARelease() async {
        let probe = Probe(address: URL(string: "http://127.0.0.1:8441")!) { url in
            if url.path == "/api/v1/health" {
                return (status: 200, body: Data(#"{"status":"ready","reasons":[]}"#.utf8))
            }
            let compat = #"{"compat":1,"role":"core","release":"v0.8.44","speaks":{},"verdict":"ok","words":"","recover":""}"#
            return (status: 200, body: Data(compat.utf8))
        }
        let reading = await probe.look()
        XCTAssertEqual(reading, Reading(state: .running, release: "v0.8.44"))
    }

    func testAStoppedServerHasNoRelease() async {
        let probe = Probe(address: URL(string: "http://127.0.0.1:8441")!) { _ in
            throw URLError(.cannotConnectToHost)
        }
        let reading = await probe.look()
        XCTAssertEqual(reading, Reading(state: .stopped, release: nil))
    }

    func testAServerWithNoCompatAnswerStillHasAState() async {
        let probe = Probe(address: URL(string: "http://127.0.0.1:8441")!) { url in
            if url.path == "/api/v1/health" {
                return (status: 200, body: Data(#"{"status":"starting","reasons":[]}"#.utf8))
            }
            return (status: 404, body: Data())
        }
        let reading = await probe.look()
        XCTAssertEqual(reading, Reading(state: .starting(detail: nil), release: nil))
    }
}
