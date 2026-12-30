"""Builds, and checks, the set of exact source archives for the bundled programs (installer/bundled-sources.json).

The set is published once, as its own GitHub release ("sources-N", a prerelease, so it is never the latest release and
Integra ignores it), and every Scripta release links to it. A new set is made only when a pinned archive changes.

    get_sources.py --check                          the pins agree with bundled-programs.json and the README (no downloads)
    get_sources.py --check-package <folder> [--java-libraries <json>]
                                                    the packaged program still matches the pins
    get_sources.py --list-java-libraries <app/lib> --gradle-deps <file> --version <v> --write <json>
                                                    matches each engine jar to its Maven Central artifact and lists
                                                    the copyleft ones
    get_sources.py --build-set <dir>                downloads every archive, stops unless each SHA-256 matches, and
                                                    writes the set's zips (each under 2 GB) and its manifest
    get_sources.py --verify-set <dir>               every archive in the built zips matches its pin
    get_sources.py --check-set <owner/repo>         the published set is a prerelease and every zip in it is there,
                                                    complete and unchanged (GitHub's SHA-256 of each file)

Every failure is listed, and the exit code is 1 if there was one, so a release stops rather than linking to a missing
or incomplete set. Needs only the standard library (Python 3.9 or later).
"""

import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SOURCES = os.path.join(ROOT, "installer", "bundled-sources.json")
PROGRAMS = os.path.join(ROOT, "installer", "bundled-programs.json")
REQUIREMENTS = os.path.join(ROOT, "installer", "python-requirements.txt")
README = os.path.join(ROOT, "README.md")
# The bundled programs whose licences ask for their source, or for that of libraries they carry.
NEEDS_SOURCE = ["java", "ghostscript", "poppler", "libreoffice", "calibre", "weasyprint", "tesseract", "imagemagick", "python"]
# Licences whose terms ask for the source of a Java library we ship as a jar.
COPYLEFT = re.compile(r"GPL|General Public|MPL|Mozilla Public|EPL|Eclipse Public|CDDL|Common Development|EUPL", re.I)
UA = {"User-Agent": "scripta-release-sources"}
# Seconds before the first retry of a failed download; each later retry waits longer.
RETRY_PAUSE = 15
# GitHub refuses release files of 2 GiB or more; each zip stays well under that.
MAX_ZIP = 1_900_000_000


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


# ---------- --check ----------

def check_pins():
    problems = []
    doc = load(SOURCES)
    groups = doc["groups"]
    programs = load(PROGRAMS)["programs"]
    by_id = {g["id"]: g for g in groups}
    if not re.fullmatch(r"sources-\d+", doc.get("set", "")):
        problems.append("bundled-sources.json names no set (sources-N)")
    elif f"releases/tag/{doc['set']}" not in open(README, encoding="utf-8").read():
        problems.append(f"README.md doesn't link to the {doc['set']} release")
    if len(by_id) != len(groups):
        problems.append("two groups have the same id")
    for pid in NEEDS_SOURCE:
        g = by_id.get(pid)
        if not g:
            problems.append(f"no source group for {pid}")
        elif g["version"] != programs[pid]["version"]:
            problems.append(f"{pid}: sources pinned for {g['version']} but bundled-programs.json pins {programs[pid]['version']}; "
                            "run installer/sources/pin_sources.py")
    if "java-libraries" not in by_id:
        problems.append("no source group for the Java libraries")
    reqs = {k.lower(): v for k, v in re.findall(r"^([A-Za-z0-9_.-]+)==([^\s;\\]+)", open(REQUIREMENTS, encoding="utf-8").read(), re.M)}
    for pkg, ver in by_id.get("python", {}).get("packages", {}).items():
        if reqs.get(pkg) != ver:
            problems.append(f"python: sources pinned for {pkg} {ver} but python-requirements.txt pins {reqs.get(pkg)}")
    for g in groups:
        if not re.fullmatch(r"[a-z0-9-]+", g["id"]):
            problems.append(f"{g['id']}: ids are lower-case letters, digits and dashes")
        names = [f["name"] for f in g["files"]]
        if len(names) != len(set(names)):
            problems.append(f"{g['id']}: two archives have the same name")
        for f in g["files"]:
            # A plain http address is allowed where the publisher has no https; the SHA-256 protects it.
            if not re.fullmatch(r"[0-9a-f]{64}", f.get("sha256", "")) or not re.match(r"https?://", f.get("url", "")):
                problems.append(f"{g['id']}/{f.get('name')}: needs a web address and a SHA-256")
            if f.get("size", 0) > MAX_ZIP:
                problems.append(f"{g['id']}/{f['name']}: too big for one release file")
    return problems


# ---------- --check-package ----------

def check_package(folder, java_listing=None):
    problems = []
    doc = load(SOURCES)
    for g in doc["groups"]:
        for rel, sha in g.get("package_checks", {}).items():
            path = os.path.join(folder, rel)
            if not os.path.exists(path):
                problems.append(f"{g['id']}: {rel} is pinned but not in the package; run installer/sources/pin_sources.py")
            elif sha256_file(path) != sha:
                problems.append(f"{g['id']}: {rel} differs from the build its source is pinned for; run installer/sources/pin_sources.py")
        if g["id"] == "java":
            release = open(os.path.join(folder, "runtime", "release"), encoding="utf-8").read()
            runtime = re.search(r'^JAVA_VERSION="([^"]+)"', release, re.M).group(1)
            if runtime != g["openjdk_build"].split("+")[0]:
                problems.append(f"java: the runtime is {runtime} but its source is pinned for {g['openjdk_build']}")
    if java_listing:
        shipped = {x["name"] for x in load(java_listing)["libraries"]}
        pinned = {f.get("library", f["name"]) for g in doc["groups"] if g["id"] == "java-libraries" for f in g["files"]}
        for name in sorted(shipped - pinned):
            problems.append(f"java-libraries: the engine ships {name[:-len('-sources.jar')]}, whose source isn't pinned; run installer/sources/pin_sources.py")
        for name in sorted(pinned - shipped):
            problems.append(f"java-libraries: {name} is pinned but the engine no longer ships it; run installer/sources/pin_sources.py")
    # OpenCV's FFmpeg plugin (LGPL) is left out of the package; nothing in Scripta reads or writes video.
    for dirpath, _, files in os.walk(os.path.join(folder, "tools", "python")):
        for f in files:
            if f.lower().startswith("opencv_videoio_ffmpeg"):
                problems.append(f"{os.path.join(dirpath, f)}: OpenCV's FFmpeg plugin should have been removed")
    return problems


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ---------- downloading ----------

def download(url, dest, tries=5):
    """Downloads url to dest, retrying, and returns (sha256, sha1, size) or raises."""
    last = None
    for attempt in range(tries):
        try:
            h256, h1, size = hashlib.sha256(), hashlib.sha1(), 0
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=900) as r, open(dest, "wb") as f:
                for chunk in iter(lambda: r.read(1 << 20), b""):
                    f.write(chunk)
                    h256.update(chunk)
                    h1.update(chunk)
                    size += len(chunk)
            return h256.hexdigest(), h1.hexdigest(), size
        except urllib.error.HTTPError as e:
            if e.code in (403, 404, 410):
                raise
            last = e
        except Exception as e:  # noqa: BLE001 - network errors of every kind are retried
            last = e
        time.sleep(RETRY_PAUSE * (attempt + 1))
    raise last


MAVEN = "https://repo1.maven.org/maven2"


def maven_url(g, a, v, suffix):
    return f"{MAVEN}/{g.replace('.', '/')}/{a}/{v}/{a}-{v}{suffix}"


def fetch_text(url):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code in (403, 404, 410):
                return None
        except Exception:  # noqa: BLE001 - network errors are retried
            pass
        time.sleep(RETRY_PAUSE / 3 * (attempt + 1))
    raise RuntimeError(f"could not read {url}")


def pom_licences(g, a, v, depth=0):
    """The licence names a POM gives, or its parent's, as Maven does."""
    pom = fetch_text(maven_url(g, a, v, ".pom"))
    if pom is None:
        return []
    pom = re.sub(r"<!--.*?-->", "", pom, flags=re.S)
    block = re.search(r"<licenses>(.*?)</licenses>", pom, re.S)
    if block:
        return [re.sub(r"\s+", " ", n).strip() for n in re.findall(r"<name>(.*?)</name>", block.group(1), re.S)]
    parent = re.search(r"<parent>(.*?)</parent>", pom, re.S)
    if parent and depth < 6:
        p = {k: re.search(rf"<{k}>\s*(.*?)\s*</{k}>", parent.group(1), re.S) for k in ("groupId", "artifactId", "version")}
        if all(p.values()):
            return pom_licences(p["groupId"].group(1), p["artifactId"].group(1), p["version"].group(1), depth + 1)
    return []


def gradle_coordinates(deps_text):
    """group:artifact:version for every module in `gradlew dependencies` output, as resolved."""
    coords = set()
    for line in deps_text.splitlines():
        m = re.search(r"--- ([\w.\-]+):([\w.\-]+)(?::([\w.\-+]+))?(?: -> ([\w.\-+]+))?", line)
        if m and not line.strip().endswith("(n)"):
            g, a, v = m.group(1), m.group(2), m.group(4) or m.group(3)
            if v:
                coords.add((g, a, v))
    return coords


def list_java_libraries(lib_dir, deps_file, app_version, out):
    """Matches every jar in the packaged engine to the exact Maven Central artifact (by its published SHA-1) and
    writes the ones whose licences ask for their source, for the sources job to fetch."""
    problems, libs = [], []
    by_name = {}
    for g, a, v in gradle_coordinates(open(deps_file, encoding="utf-8", errors="replace").read()):
        by_name.setdefault(f"{a}-{v}.jar", []).append((g, a, v))
    own = {f"common-{app_version}-plain.jar", f"common-{app_version}.jar"}
    for jar in sorted(f for f in os.listdir(lib_dir) if f.endswith(".jar")):
        if jar in own:
            continue  # Scripta's own code; its source is this repository
        sha1 = hashlib.sha1(open(os.path.join(lib_dir, jar), "rb").read()).hexdigest()
        match = None
        # artifact-version.jar, or artifact-version-classifier.jar for an artifact's extra jars (xmlresolver's data).
        tries = [(c, ".jar") for c in by_name.get(jar, [])]
        tries += [((g, a, v), jar[len(f"{a}-{v}"):]) for name, cs in by_name.items() for g, a, v in cs
                  if jar.startswith(f"{a}-{v}-") and name != jar]
        for (g, a, v), suffix in tries:
            published = fetch_text(maven_url(g, a, v, suffix + ".sha1"))
            if published and published.split()[0].lower() == sha1:
                match = (g, a, v)
                break
        if not match:
            problems.append(f"java-libraries: {jar} isn't a Maven Central artifact the build resolved, so its source can't be pinned")
            continue
        g, a, v = match
        licences = pom_licences(g, a, v)
        if not licences:
            problems.append(f"java-libraries: {g}:{a}:{v} names no licence in its POM")
        if COPYLEFT.search(" ".join(licences)) and not any(x["name"] == f"{g}_{a}-{v}-sources.jar" for x in libs):
            libs.append({"name": f"{g}_{a}-{v}-sources.jar", "url": maven_url(g, a, v, "-sources.jar"),
                         "sha1_url": maven_url(g, a, v, "-sources.jar.sha1"), "licence": "; ".join(licences)})
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"libraries": libs}, f, indent=1)
    print(f"Java libraries: {len(libs)} of the engine's jars have copyleft licences")
    return problems


def sources_txt(doc, group, part, rows):
    lines = [f"Source archives {doc['set']}: {group['title']}{f' (part {part})' if part else ''}", "",
             f"Licence: {group['licence']}"]
    if group.get("note"):
        lines += ["", group["note"]]
    lines += ["", "Each archive below is the publisher's file, unchanged. SHA-256, size and where it came from:", ""]
    for f in rows:
        lines.append(f"{f['sha256']}  {f['name']}  ({f['size']} bytes)  {f['url']}" + (f"  [{f['licence']}]" if f.get("licence") else ""))
    return "\n".join(lines) + "\n"


def plan(doc):
    """Each group's archives, split into zips that stay under MAX_ZIP: [(zip name, group, part, files)]."""
    out = []
    for g in doc["groups"]:
        parts, current, size = [], [], 0
        for f in g["files"]:
            if current and size + f["size"] > MAX_ZIP:
                parts.append(current)
                current, size = [], 0
            current.append(f)
            size += f["size"]
        parts.append(current)
        for i, files in enumerate(parts, 1):
            part = i if len(parts) > 1 else 0
            out.append((f"{doc['set']}-{g['id']}{f'-part{i}' if part else ''}.zip", g, part, files))
    return out


def build_set(out, cache):
    os.makedirs(out, exist_ok=True)
    doc = load(SOURCES)
    problems, manifest = [], {"set": doc["set"], "zips": []}
    for name, g, part, files in plan(doc):
        zpath = os.path.join(out, name)
        # Archives are stored, not compressed again: each is already compressed and stays byte for byte as published.
        with zipfile.ZipFile(zpath + ".part", "w", zipfile.ZIP_STORED, allowZip64=True) as z:
            for f in files:
                tmp = os.path.join(cache, "download.part")
                try:
                    sha256, _, size = download(f["url"], tmp)
                except Exception as e:  # noqa: BLE001
                    problems.append(f"{g['id']}/{f['name']}: could not be downloaded ({e})")
                    continue
                if sha256 != f["sha256"] or size != f["size"]:
                    problems.append(f"{g['id']}/{f['name']}: SHA-256 {sha256} differs from the pinned {f['sha256']}")
                    continue
                z.write(tmp, f["name"])
                os.remove(tmp)
                print(f"  {name}: {f['name']} ({size / 1048576:.1f} MB)", flush=True)
            z.writestr("SOURCES.txt", sources_txt(doc, g, part, files))
        os.replace(zpath + ".part", zpath)
        size = os.path.getsize(zpath)
        if size >= MAX_ZIP + 100_000_000:
            problems.append(f"{name} is {size} bytes, over GitHub's limit")
        manifest["zips"].append({"name": name, "group": g["id"], "sha256": sha256_file(zpath), "size": size,
                                 "archives": [{"name": f["name"], "sha256": f["sha256"]} for f in files]})
        print(f"{name}: {len(files)} archives, {size / 1048576:.0f} MB", flush=True)
    with open(os.path.join(out, f"{doc['set']}-manifest.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, indent=1)
    with open(os.path.join(out, "SHA256SUMS.txt"), "w", encoding="ascii", newline="\n") as f:
        for z in manifest["zips"]:
            f.write(f"{z['sha256']}  {z['name']}\n")
    return problems


def manifest_problems(doc, manifest):
    """Every pinned archive is in exactly one of the set's zips, with its pinned SHA-256, and nothing else is."""
    problems = []
    if manifest.get("set") != doc["set"]:
        problems.append(f"the manifest is for {manifest.get('set')}, not {doc['set']}")
    pinned = {(g["id"], f["name"]): f["sha256"] for g in doc["groups"] for f in g["files"]}
    listed = {}
    for z in manifest.get("zips", []):
        for a in z["archives"]:
            key = (z["group"], a["name"])
            if key in listed:
                problems.append(f"{a['name']} is in the set twice")
            listed[key] = a["sha256"]
    for key, sha in pinned.items():
        if key not in listed:
            problems.append(f"{key[0]}/{key[1]} is missing from the set")
        elif listed[key] != sha:
            problems.append(f"{key[0]}/{key[1]} in the set differs from its pin")
    for key in listed.keys() - pinned.keys():
        problems.append(f"{key[0]}/{key[1]} is in the set but not pinned")
    return problems


def verify_set(folder):
    """Rehashes every archive inside the built zips."""
    doc = load(SOURCES)
    manifest = load(os.path.join(folder, f"{doc['set']}-manifest.json"))
    problems = manifest_problems(doc, manifest)
    for z in manifest["zips"]:
        path = os.path.join(folder, z["name"])
        if not os.path.exists(path):
            problems.append(f"{z['name']} is missing")
            continue
        if sha256_file(path) != z["sha256"]:
            problems.append(f"{z['name']} differs from the manifest")
        with zipfile.ZipFile(path) as zf:
            for a in z["archives"]:
                h = hashlib.sha256()
                with zf.open(a["name"]) as member:
                    for chunk in iter(lambda: member.read(1 << 20), b""):
                        h.update(chunk)
                if h.hexdigest() != a["sha256"]:
                    problems.append(f"{z['name']}: {a['name']} differs from its pin")
            if "SOURCES.txt" not in zf.namelist():
                problems.append(f"{z['name']}: SOURCES.txt is missing")
    return problems


def github(url, token, raw=False):
    headers = dict(UA, Accept="application/octet-stream" if raw else "application/vnd.github+json")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=300) as r:
        data = r.read()
    return data if raw else json.loads(data)


def check_set(repo, token):
    """The published set, without downloading its zips: GitHub's SHA-256 of each must match the manifest."""
    doc = load(SOURCES)
    try:
        rel = github(f"https://api.github.com/repos/{repo}/releases/tags/{doc['set']}", token)
    except urllib.error.HTTPError as e:
        return [f"the {doc['set']} release isn't published ({e.code}); publish it with the 'Source archives' workflow first"]
    problems = []
    if not rel.get("prerelease"):
        problems.append(f"{doc['set']} must be a prerelease, so it is never the latest release and Integra ignores it")
    if rel.get("draft"):
        problems.append(f"{doc['set']} is still a draft")
    assets = {a["name"]: a for a in rel.get("assets", [])}
    mname = f"{doc['set']}-manifest.json"
    if mname not in assets:
        return problems + [f"{doc['set']} has no {mname}"]
    manifest = json.loads(github(assets[mname]["url"], token, raw=True))
    problems += manifest_problems(doc, manifest)
    for z in manifest["zips"]:
        a = assets.get(z["name"])
        if not a:
            problems.append(f"{doc['set']} is missing {z['name']}")
        elif a.get("state") != "uploaded" or a["size"] != z["size"]:
            problems.append(f"{z['name']} in {doc['set']} is incomplete ({a['size']} of {z['size']} bytes)")
        elif (a.get("digest") or "").lower() != f"sha256:{z['sha256']}":
            problems.append(f"{z['name']} in {doc['set']} differs from the manifest (GitHub reports {a.get('digest')})")
    return problems


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--check-package")
    ap.add_argument("--java-libraries", help="the engine's copyleft libraries, as --list-java-libraries writes them")
    ap.add_argument("--list-java-libraries", metavar="LIB_DIR", help="the packaged engine's lib folder")
    ap.add_argument("--gradle-deps", help="`gradlew :scripta:dependencies --configuration productionRuntimeClasspath` output")
    ap.add_argument("--version")
    ap.add_argument("--write")
    ap.add_argument("--build-set")
    ap.add_argument("--verify-set")
    ap.add_argument("--check-set", metavar="OWNER/REPO")
    ap.add_argument("--set-name", action="store_true", help="print the pinned set's name")
    ap.add_argument("--cache", default=tempfile.gettempdir())
    a = ap.parse_args()
    if a.set_name:
        print(load(SOURCES)["set"])
        return
    if a.check:
        problems = check_pins()
    elif a.check_package:
        problems = check_pins() + check_package(a.check_package, a.java_libraries)
    elif a.list_java_libraries and a.gradle_deps and a.write and a.version:
        problems = list_java_libraries(a.list_java_libraries, a.gradle_deps, a.version, a.write)
    elif a.build_set:
        problems = check_pins() or build_set(a.build_set, a.cache)
    elif a.verify_set:
        problems = verify_set(a.verify_set)
    elif a.check_set:
        problems = check_set(a.check_set, os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN"))
    else:
        ap.error("give one of --check, --check-package, --list-java-libraries, --build-set, --verify-set or --check-set")
    for p in problems:
        print(f"::error::{p}" if os.environ.get("GITHUB_ACTIONS") else f"error: {p}", file=sys.stderr)
    if problems:
        sys.exit(1)
    print("Source archives: OK")


if __name__ == "__main__":
    main()
