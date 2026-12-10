# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the runtime base's content key: it changes with what the base holds and with
# ABOUTME: nothing else, and a release builds its image on the base published under it.
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "scripts"))
import runtime_base_key  # noqa: E402

CONTAINERFILE = REPO / "deploy" / "Containerfile"
WORKFLOW = REPO / ".github" / "workflows" / "release-image.yml"

FILE = """\
# A comment.
ARG DEBIAN_IMAGE=debian@sha256:aa
ARG RUNTIME_BASE=runtime-base

FROM ${DEBIAN_IMAGE} AS fetch
COPY scripts/fetch.py /opt/
RUN python3 /opt/fetch.py

FROM fetch AS fetch-tools
COPY scripts/tools.py /opt/
RUN python3 /opt/tools.py

FROM ${DEBIAN_IMAGE} AS base
COPY --from=fetch /opt/ffmpeg /opt/ffmpeg

FROM base AS toolchain
ARG GO_SHA256="11  go.tar.gz"
RUN fetch-go

FROM toolchain AS build
COPY . .
RUN make build

FROM base AS runtime-base
RUN apt-get install -y \\
    wireguard-tools

FROM ${RUNTIME_BASE} AS runtime
COPY --from=build /src/bin/orpheum /usr/local/bin/orpheum
"""


class Key(unittest.TestCase):
    """The key is a hash of what decides the base's content, found from the Containerfile."""

    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (self.root / "scripts").mkdir()
        (self.root / "scripts" / "fetch.py").write_text("ffmpeg 1\n")
        (self.root / "scripts" / "tools.py").write_text("lint 1\n")

    def key(self, text: str = FILE) -> str:
        return runtime_base_key.key(text, self.root)

    def changed(self, old: str, new: str) -> str:
        self.assertIn(old, FILE)
        return self.key(FILE.replace(old, new))

    def test_it_is_a_registry_tags_part(self):
        self.assertRegex(self.key(), r"^[0-9a-f]{16}$")

    def test_a_package_added_to_the_base_changes_it(self):
        self.assertNotEqual(self.changed("wireguard-tools", "wireguard-tools iproute2"), self.key())

    def test_a_stage_the_base_is_built_on_changes_it(self):
        self.assertNotEqual(self.changed("/opt/ffmpeg /opt/ffmpeg", "/opt/ffmpeg /opt/f"), self.key())

    def test_a_stage_the_base_copies_from_changes_it(self):
        self.assertNotEqual(self.changed("RUN python3 /opt/fetch.py", "RUN python3 /opt/fetch.py -v"), self.key())

    def test_debians_pin_changes_it(self):
        self.assertNotEqual(self.changed("sha256:aa", "sha256:bb"), self.key())

    def test_a_file_its_stages_copy_from_the_repository_changes_it(self):
        before = self.key()
        (self.root / "scripts" / "fetch.py").write_text("ffmpeg 2\n")
        self.assertNotEqual(self.key(), before)

    def test_a_comment_or_a_blank_line_leaves_it(self):
        self.assertEqual(self.changed("RUN apt-get", "# Why.\n\nRUN apt-get"), self.key())

    def test_gos_pin_leaves_it(self):
        self.assertEqual(self.changed("11  go.tar.gz", "22  go.tar.gz"), self.key())

    def test_the_gate_tools_pins_leave_it(self):
        before = self.key()
        (self.root / "scripts" / "tools.py").write_text("lint 2\n")
        self.assertEqual(self.key(), before)
        self.assertEqual(self.changed("RUN python3 /opt/tools.py", "RUN python3 /opt/tools.py -v"), before)

    def test_the_binary_and_what_the_release_adds_leave_it(self):
        self.assertEqual(self.changed("/usr/local/bin/orpheum", "/usr/bin/orpheum"), self.key())
        self.assertEqual(self.changed("RUN make build", "RUN make build-all"), self.key())

    def test_a_file_without_the_stage_is_refused(self):
        with self.assertRaises(ValueError):
            self.key(FILE.replace("AS runtime-base", "AS other"))


class Release(unittest.TestCase):
    """The runtime image is the base and the binary; a release builds on the published base."""

    def runtime_stage(self) -> list[str]:
        _, stages = runtime_base_key.parse(CONTAINERFILE.read_text())
        return stages["runtime"]

    def test_the_runtime_image_is_built_on_the_base_named_or_the_stage(self):
        text = CONTAINERFILE.read_text()
        self.assertIn("\nARG RUNTIME_BASE=runtime-base\n", text)
        self.assertEqual(self.runtime_stage()[0], "FROM ${RUNTIME_BASE} AS runtime")

    def test_nothing_above_the_base_installs_a_package_or_fetches(self):
        for instruction in self.runtime_stage():
            for word in ("apt-get", "useradd", "fetch_"):
                self.assertNotIn(word, instruction)

    def test_the_gate_tools_are_no_part_of_the_base(self):
        _, stages = runtime_base_key.parse(CONTAINERFILE.read_text())
        needed = runtime_base_key.closure("runtime-base", stages)
        self.assertEqual(needed, {"fetch", "base", "runtime-base"})
        files = [file for name in needed for file in runtime_base_key.copied_files(stages[name])]
        self.assertNotIn("scripts/fetch_tools.py", files)

    def test_a_release_builds_the_base_only_where_none_is_published_and_builds_on_its_digest(self):
        step = WORKFLOW.read_text()
        self.assertIn('base="$image:runtime-base-$(python3 scripts/runtime_base_key.py)-$ARCH"', step)
        self.assertIn('if ! docker manifest inspect "$base"', step)
        self.assertIn("--target runtime-base --tag \"$base\" .", step)
        self.assertIn('--build-arg "RUNTIME_BASE=$base_digest"', step)


if __name__ == "__main__":
    unittest.main()
