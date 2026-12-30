"""A Scripta release stops when its source set is missing, incomplete or different: get_sources.py on local files and
a stand-in for GitHub's API."""

import hashlib
import json
import os
import pathlib
import tempfile
import unittest

import get_sources


class SourceSetTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = pathlib.Path(self.tmp.name)
        (self.dir / "upstream").mkdir()
        self.files = {}
        for name, body in (("tool-1.0.tar.gz", b"the tool's source"), ("lib-2.0.tar.xz", b"a library's source"), ("big-3.0.tar.xz", b"x" * 40)):
            (self.dir / "upstream" / name).write_bytes(body)
            self.files[name] = {"name": name, "url": (self.dir / "upstream" / name).as_uri(), "sha256": hashlib.sha256(body).hexdigest(), "size": len(body)}
        for attr in ("SOURCES", "RETRY_PAUSE", "MAX_ZIP", "github"):
            self.addCleanup(setattr, get_sources, attr, getattr(get_sources, attr))
        get_sources.RETRY_PAUSE = 0
        self.pins()

    def pins(self, **changes):
        files = [dict(self.files["tool-1.0.tar.gz"], **changes), self.files["lib-2.0.tar.xz"]]
        doc = {"set": "sources-7", "groups": [{"id": "tool", "title": "Tool 1.0", "licence": "GPL-3.0", "files": files},
                                              {"id": "big", "title": "Big 3.0", "licence": "LGPL-3.0", "files": [self.files["big-3.0.tar.xz"]]}]}
        path = self.dir / "bundled-sources.json"
        path.write_text(json.dumps(doc))
        get_sources.SOURCES = str(path)

    def build(self):
        out = self.dir / "out"
        return out, get_sources.build_set(str(out), str(self.dir))

    def test_builds_and_verifies_a_matching_set(self):
        out, problems = self.build()
        self.assertEqual(problems, [])
        self.assertEqual(sorted(os.listdir(out)), ["SHA256SUMS.txt", "sources-7-big.zip", "sources-7-manifest.json", "sources-7-tool.zip"])
        self.assertEqual(get_sources.verify_set(str(out)), [])

    def test_stops_when_an_archive_differs(self):
        self.pins(sha256="0" * 64)
        self.assertTrue(any("differs from the pinned" in p for p in self.build()[1]))

    def test_stops_when_an_archive_is_missing(self):
        self.pins(url=(self.dir / "upstream" / "gone.tar.gz").as_uri())
        self.assertTrue(any("could not be downloaded" in p for p in self.build()[1]))

    def test_splits_a_group_to_stay_under_the_size_limit(self):
        get_sources.MAX_ZIP = 20
        doc = json.loads(pathlib.Path(get_sources.SOURCES).read_text())
        self.assertEqual([name for name, *_ in get_sources.plan(doc)], ["sources-7-tool-part1.zip", "sources-7-tool-part2.zip", "sources-7-big.zip"])

    def published(self, prerelease=True, drop=None, digest=None, size=None):
        out, _ = self.build()
        manifest = json.loads((out / "sources-7-manifest.json").read_text())
        assets = [{"name": "sources-7-manifest.json", "url": "manifest", "size": 1, "state": "uploaded"}]
        for z in manifest["zips"]:
            if z["name"] != drop:
                assets.append({"name": z["name"], "url": z["name"], "state": "uploaded", "size": size or z["size"],
                               "digest": digest or f"sha256:{z['sha256']}"})
        release = {"prerelease": prerelease, "draft": False, "assets": assets}
        get_sources.github = lambda url, token, raw=False: (out / "sources-7-manifest.json").read_bytes() if raw else release
        return get_sources.check_set("owner/repo", None)

    def test_a_published_complete_set_passes(self):
        self.assertEqual(self.published(), [])

    def test_a_release_stops_when_the_set_is_not_a_prerelease(self):
        self.assertTrue(any("must be a prerelease" in p for p in self.published(prerelease=False)))

    def test_a_release_stops_when_a_zip_is_missing_incomplete_or_changed(self):
        self.assertIn("sources-7 is missing sources-7-big.zip", self.published(drop="sources-7-big.zip"))
        self.assertTrue(any("is incomplete" in p for p in self.published(size=3)))
        self.assertTrue(any("differs from the manifest" in p for p in self.published(digest="sha256:" + "0" * 64)))

    def test_a_release_stops_when_the_set_lacks_a_pinned_archive(self):
        doc = json.loads(pathlib.Path(get_sources.SOURCES).read_text())
        manifest = {"set": "sources-7", "zips": [{"name": "sources-7-tool.zip", "group": "tool", "archives": [{"name": "tool-1.0.tar.gz", "sha256": self.files["tool-1.0.tar.gz"]["sha256"]}]}]}
        self.assertIn("tool/lib-2.0.tar.xz is missing from the set", get_sources.manifest_problems(doc, manifest))

    def test_reads_resolved_versions_from_gradle(self):
        deps = "+--- org.example:lib:1.0 -> 1.2\n|    \\--- org.example:other:3.0 (*)\n+--- org.example:managed -> 4.1\n\\--- org.example:skip:5.0 (n)\n"
        self.assertEqual(get_sources.gradle_coordinates(deps),
                         {("org.example", "lib", "1.2"), ("org.example", "other", "3.0"), ("org.example", "managed", "4.1")})


if __name__ == "__main__":
    unittest.main()
