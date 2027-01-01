# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the technical sweep's counts (D918): what each count finds and leaves, the change
# ABOUTME: since the last sweep, and the fixes per area and per debt kind. Each is shown failing (D190).
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import sweep_counts as sc  # noqa: E402
from debt_kinds import DOC, kinds_of  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]


def counted(files: dict[str, str]) -> dict[str, int]:
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        for name, text in files.items():
            (root / name).parent.mkdir(parents=True, exist_ok=True)
            (root / name).write_text(text)
        return sc.count(root, sorted(files))


class TheCounts(unittest.TestCase):
    def test_a_case_in_code_counts_and_one_in_a_test_does_not(self):
        found = counted({
            "web/apps/web/src/a.tsx": "el.focus();\nref.current?.focus();\nx.catch(() => {});\ntry {} catch {}\n",
            "web/apps/web/src/a.browser.test.tsx": "el.focus();\n",
            "internal/core/x.go": "b, _ := io.ReadAll(r)\nc := exec.Command(\"ls\")\nt := time.NewTicker(d)\n",
            "internal/core/x_test.go": "io.ReadAll(r)\n",
        })
        self.assertEqual(found["web-direct-focus"], 2)
        self.assertEqual(found["web-swallowed-catch"], 2)
        self.assertEqual((found["go-read-all"], found["go-exec-no-context"], found["go-tickers"]), (1, 1, 1))

    def test_the_protocols_compatibility_answer_is_not_a_shim(self):
        found = counted({"internal/core/x.go": "func askCompat() {}\n// legacyPath stays for old clients\n"})
        self.assertEqual(found["legacy-names"], 1)

    def test_a_reader_promised_to_go_after_a_release_counts(self):
        found = counted({"internal/core/x.go": "// The older reading goes after one release.\n",
                         "web/apps/web/src/k.ts": "/** Removed after one release (D783). */\n",
                         "internal/core/y.go": "// a release after this one\n"})
        self.assertEqual(found["expiring-readers"], 2)

    def test_an_http_client_built_in_go_counts(self):
        found = counted({"internal/node/a.go": "c := &http.Client{Timeout: t}\n",
                         "internal/node/a_test.go": "c := &http.Client{}\n"})
        self.assertEqual(found["go-http-clients"], 1)

    def test_a_long_file_counts_near_or_over_the_ceiling(self):
        found = counted({"internal/a.go": "x\n" * (sc.WARN_LINES + 1), "internal/b.go": "x\n" * (sc.FAIL_LINES + 1),
                         "internal/c.go": "x\n"})
        self.assertEqual((found["files-near-size-ceiling"], found["files-over-size-ceiling"]), (1, 1))

    def test_the_report_says_the_change_since_the_last_sweep(self):
        said = sc.report({"go-read-all": 3, "web-intervals": 2}, {"go-read-all": 5})
        self.assertIn("| K20 | io.ReadAll calls in Go | 3 | 5 | -2 |", said)
        self.assertIn("| K10 | setInterval calls in the web | 2 | — |  |", said)

    def test_every_count_names_a_kind_the_catalogue_has(self):
        known = kinds_of((ROOT / DOC).read_text(encoding="utf-8"))
        self.assertEqual({kind for kind, _ in sc.WHAT.values()} - known, set())


class TheHistory(unittest.TestCase):
    def test_fixes_are_counted_by_area_and_by_the_kind_their_trailer_names(self):
        said = sc.history([
            ("fix(web): a", "Why.\n\nDebt-Kind: K1, K7", ["web/apps/web/src/a.ts", "web/apps/web/src/b.ts"]),
            ("refactor(core): b", "Why.\n\nDebt-Kind: K99", ["internal/core/nodes/x.go", "docs/contributors/y.md"]),
            ("fix(web): c", "Why.", ["web/apps/web/src/c.ts"]),
        ], frozenset({"K1", "K7"}))
        self.assertIn("| `web/apps/web` | 2 |", said)
        self.assertIn("| `internal/core/nodes` | 1 |", said)
        self.assertNotIn("docs/contributors", said)
        self.assertIn("| K99 (no card) | 1 |", said)
        self.assertIn("| (no trailer) | 1 |", said)


if __name__ == "__main__":
    unittest.main()
