"""Writes installer/bundled-sources.json: the exact source archives of every bundled program whose licence asks for
its source to be offered with it, and of the libraries those programs carry, published once as a "sources-N" release.

Run it after changing a pin in bundled-programs.json or python-requirements.txt, with the unpacked program folder of a
build made from those pins (the windows.yml "scripta-windows-x64-folder" artifact of a run started by hand):

    gradlew :scripta:dependencies --configuration productionRuntimeClasspath -q > runtime-deps.txt
    python -I installer/sources/pin_sources.py --package <folder> --gradle-deps runtime-deps.txt [--cache <folder>]

It needs Python 3.14 or later (for zstd); the bundled one, tools/python/python.exe, will do. It downloads every archive
once, to take its size and SHA-256 and to check it against the hash its publisher gives, where there is one. Where a
program's Windows build doesn't say which library versions it carries, it finds them by matching each DLL's SHA-256
against the publisher's packages, and records those DLL hashes too, so the release build notices when a bundled
program changes under the pins (get_sources.py --check-package).
"""

import argparse
import hashlib
import io
import json
import os
import re
import socket
import sys
import tarfile
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from compression import zstd

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PINS = json.load(open(os.path.join(ROOT, "installer", "bundled-programs.json"), encoding="utf-8"))["programs"]
OUT = os.path.join(ROOT, "installer", "bundled-sources.json")
UA = {"User-Agent": "scripta-source-pins"}
CACHE = ""

# Python tries a host's addresses one at a time, IPv6 first, each until its connection times out; where IPv6 doesn't
# get through, that is about 20 s lost on every request. IPv4 first, then IPv6.
_getaddrinfo = socket.getaddrinfo
socket.getaddrinfo = lambda *a, **k: sorted(_getaddrinfo(*a, **k), key=lambda ai: ai[0] != socket.AF_INET)


# ---------- downloading ----------

def fetch(url, cache_name=None):
    """Returns the bytes at url, kept in the cache when cache_name is given."""
    path = os.path.join(CACHE, cache_name) if cache_name else None
    if path and os.path.exists(path):
        return open(path, "rb").read()
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=600) as r:
        data = r.read()
    if path:
        with open(path + ".part", "wb") as f:
            f.write(data)
        os.replace(path + ".part", path)
    return data


def text(url):
    return fetch(url).decode("utf-8")


def gh(path):
    """GitHub's REST API, without a token (plenty for one run)."""
    return json.loads(fetch("https://api.github.com/" + path.lstrip("/")))


def gh_file(repo, path, ref):
    return text(f"https://raw.githubusercontent.com/{repo}/{ref}/{path}")


# Copies of archives whose original site is gone, checked against the publisher's hash all the same.
MIRRORS = {
    "chmlib-0.40.tar.bz2": ["https://web.archive.org/web/2019id_/http://www.jedrea.com/chmlib/chmlib-0.40.tar.bz2"],
}
# The same publisher's files over https, for servers that only answer on http.
HTTPS_COPIES = {
    "http://downloads.webmproject.org/": "https://storage.googleapis.com/downloads.webmproject.org/",
}


def candidates(name, url):
    """The addresses to try for an archive, https first."""
    urls = ([url] if isinstance(url, str) else list(url)) + MIRRORS.get(name, [])
    out = []
    for u in urls:
        for prefix, https in HTTPS_COPIES.items():
            if u.startswith(prefix):
                out.append(https + u[len(prefix):])
        if u.startswith("http://"):
            out.append("https://" + u[7:])
        out.append(u)
    return list(dict.fromkeys(out))


def reachable(url):
    """Whether url serves a file: a HEAD request, or the first byte where a server refuses HEAD."""
    for method, extra in (("HEAD", {}), ("GET", {"Range": "bytes=0-0"})):
        try:
            req = urllib.request.Request(url, headers={**UA, **extra}, method=method)
            with urllib.request.urlopen(req, timeout=120) as r:
                if r.status in (200, 206):
                    return True
        except Exception:  # noqa: BLE001, S112 - any failure means try the other way, then the next address
            continue
    return False


def hashes(path, want):
    """The file's hex digests for the algorithms in want, cached beside it (keyed by size and time)."""
    st = os.stat(path)
    key = f"{st.st_size}:{st.st_mtime_ns}"
    cache = path + ".hashes.json"
    known = {}
    if os.path.exists(cache):
        known = json.load(open(cache, encoding="utf-8"))
        if known.get("key") != key:
            known = {}
    missing = [a for a in want if a not in known]
    if missing:
        hs = {a: hashlib.new(a) for a in missing}
        with open(path, "rb") as f:
            while chunk := f.read(1 << 20):
                for h in hs.values():
                    h.update(chunk)
        known.update({a: h.hexdigest() for a, h in hs.items()}, key=key)
        json.dump(known, open(cache, "w", encoding="utf-8"))
    return known


def archive(name, url, sha256=None, sha512=None, sha1=None):
    """Downloads one source archive into the cache and returns its pin. A hash the publisher gives must match.
    url may be a list of mirrors, tried in turn, https first; the pin records the address this archive came from."""
    safe = re.sub(r"[^A-Za-z0-9._+-]", "_", name)
    path = os.path.join(CACHE, "archives", safe)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    urls = candidates(name, url)
    chosen = None
    if not os.path.exists(path):
        print(f"  downloading {name}", file=sys.stderr)
        tmp = path + ".part"
        for candidate in urls:
            try:
                with urllib.request.urlopen(urllib.request.Request(candidate, headers=UA), timeout=1800) as r, open(tmp, "wb") as f:
                    while chunk := r.read(1 << 20):
                        f.write(chunk)
                chosen = candidate
                break
            except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
                last = e
        if not chosen:
            sys.exit(f"{name}: no address worked ({last})")
        os.replace(tmp, path)
    else:
        # Archives are cached by name and two programs may pin the same one: record this program's own address.
        chosen = next((u for u in urls if reachable(u)), None)
        if not chosen:
            sys.exit(f"{name}: none of its addresses answers: {urls}")
    want = ["sha256"] + (["sha512"] if sha512 else []) + (["sha1"] if sha1 else [])
    got = hashes(path, want)
    for algo, expected in (("sha256", sha256), ("sha512", sha512), ("sha1", sha1)):
        if expected and got[algo] != expected.lower():
            sys.exit(f"{name}: {algo.upper()} {got[algo]} differs from the publisher's {expected}")
    pin = {"name": safe, "url": chosen, "sha256": got["sha256"], "size": os.path.getsize(path)}
    if chosen.startswith("http://"):
        # Its publisher serves it over http only; the hash it was checked against is noted, where there was one.
        pin["over_http"] = "checked against the publisher's " + ("SHA-256" if sha256 else "SHA-512" if sha512 else "SHA-1" if sha1 else "nothing: no hash published")
    return pin


def sha256_of(path):
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


def package_checks(package, rel_paths):
    """DLL hashes that the release build compares with the package, so a pin can't go stale unnoticed."""
    return {p.replace("\\", "/"): sha256_of(os.path.join(package, p)) for p in rel_paths}


def vkey(v):
    return [(0, int(x)) if x.isdigit() else (1, x) for x in re.split(r"[.\-+_]", v)]


# ---------- MSYS2: WeasyPrint and Tesseract ----------

MSYS2_PREFIX = {"ucrt64": "mingw-w64-ucrt-x86_64", "clang64": "mingw-w64-clang-x86_64"}
# The LGPL libraries these bundles carry, by DLL name, and the MSYS2 package that builds each.
MSYS2_DLLS = {
    "libglib-2.0-0.dll": "glib2", "libgio-2.0-0.dll": "glib2", "libgobject-2.0-0.dll": "glib2",
    "libgmodule-2.0-0.dll": "glib2", "libpango-1.0-0.dll": "pango", "libpangoft2-1.0-0.dll": "pango",
    "libpangocairo-1.0-0.dll": "pango", "libpangowin32-1.0-0.dll": "pango", "libfribidi-0.dll": "fribidi",
    "libthai-0.dll": "libthai", "libdatrie-1.dll": "libdatrie", "libgraphite2.dll": "graphite2",
    "libiconv-2.dll": "libiconv", "libintl-8.dll": "gettext-runtime", "libcairo-2.dll": "cairo",
    "libidn2-0.dll": "libidn2", "libunistring-5.dll": "libunistring",
}


def msys2_group(package, folder, env):
    index = text(f"https://repo.msys2.org/mingw/{env}/")
    names = set(re.findall(r'href="(' + MSYS2_PREFIX[env] + r'-[^"]+?\.pkg\.tar\.zst)"', index))
    dlls = sorted(d for d in os.listdir(os.path.join(package, folder)) if d in MSYS2_DLLS)
    want = {d: sha256_of(os.path.join(package, folder, d)) for d in dlls}
    matched = {}  # source package name -> (pkgbase, version)
    for pkg in sorted({MSYS2_DLLS[d] for d in dlls}):
        todo = {d: h for d, h in want.items() if MSYS2_DLLS[d] == pkg}
        pat = re.compile(re.escape(MSYS2_PREFIX[env]) + "-" + re.escape(pkg) + r"-(\d[^-]*-\d+)-any\.pkg\.tar\.zst")
        for ver in sorted((m.group(1) for n in names if (m := pat.fullmatch(n))), key=vkey, reverse=True)[:20]:
            fn = f"{MSYS2_PREFIX[env]}-{pkg}-{ver}-any.pkg.tar.zst"
            data = zstd.decompress(fetch(f"https://repo.msys2.org/mingw/{env}/{fn}", fn))
            base = None
            with tarfile.open(fileobj=io.BytesIO(data)) as t:
                for m in t.getmembers():
                    if m.name == ".PKGINFO":
                        base = re.search(r"^pkgbase = mingw-w64-(\S+)", t.extractfile(m).read().decode(), re.M).group(1)
                    elif m.name.startswith(env + "/bin/") and os.path.basename(m.name) in todo:
                        if hashlib.sha256(t.extractfile(m).read()).hexdigest() == todo[os.path.basename(m.name)]:
                            todo.pop(os.path.basename(m.name))
            if not todo:
                matched[pkg] = (base, ver)
                break
        else:
            sys.exit(f"{folder}: no MSYS2 {env} build of {pkg} matches the bundled DLLs")
    files = []
    for base, ver in sorted(set(matched.values())):
        n = f"mingw-w64-{base}-{ver}.src.tar.zst"
        files.append(archive(n, f"https://repo.msys2.org/mingw/sources/{n}"))
    return files, package_checks(package, [os.path.join(folder, d) for d in dlls]), {p: v for p, (_, v) in matched.items()}


# ---------- conda-forge: Poppler's Windows build ----------

CONDA_DLLS = {
    "libglib": ["glib-2.0-0.dll", "gio-2.0-0.dll", "gobject-2.0-0.dll", "gmodule-2.0-0.dll", "gthread-2.0-0.dll", "girepository-2.0-0.dll"],
    "libintl": ["intl-8.dll"],
    "libiconv": ["iconv.dll", "charset.dll"],
    "cairo": ["cairo.dll"],
    "graphite2": ["graphite2.dll"],
    "poppler": ["poppler.dll", "poppler-cpp.dll", "poppler-glib.dll"],
}


def conda_members(data):
    z = zipfile.ZipFile(io.BytesIO(data))
    for inner in z.namelist():
        if inner.endswith(".tar.zst"):
            with tarfile.open(fileobj=io.BytesIO(zstd.decompress(z.read(inner)))) as t:
                for m in t.getmembers():
                    if m.isfile():
                        yield m.name, t.extractfile(m).read()


def recipe_source(recipe):
    """The first source url and sha256 in a rendered conda recipe (conda-build or rattler-build)."""
    url = re.search(r"^\s*-?\s*url:\s*(?:\n\s*-\s*)?(\S+)", recipe, re.M)
    sha = re.search(r"^\s*sha256:\s*([0-9a-f]{64})", recipe, re.M)
    if not url or not sha:
        return None
    return url.group(1).strip("'\""), sha.group(1)


def conda_group(package, folder):
    files, checks = [], []
    for pkg, dlls in CONDA_DLLS.items():
        want = {d: sha256_of(os.path.join(package, folder, d)) for d in dlls if os.path.exists(os.path.join(package, folder, d))}
        listing = json.loads(fetch(f"https://api.anaconda.org/package/conda-forge/{pkg}/files"))
        cands = sorted((f for f in listing if f["attrs"].get("subdir") == "win-64" and f["basename"].endswith(".conda")),
                       key=lambda f: f.get("upload_time", ""), reverse=True)
        for f in cands[:60]:
            fn = os.path.basename(f["basename"])
            url = ("https:" + f["download_url"]) if f["download_url"].startswith("//") else f["download_url"]
            data = fetch(url, fn)
            got, recipe = {}, ""
            for name, content in conda_members(data):
                if name.startswith("Library/bin/") and os.path.basename(name) in want:
                    got[os.path.basename(name)] = hashlib.sha256(content).hexdigest()
                elif name in ("info/recipe/meta.yaml", "info/recipe/rendered_recipe.yaml"):
                    recipe = recipe or content.decode("utf-8", "replace")
            if got == want:
                src = recipe_source(recipe)
                if not src:
                    sys.exit(f"{fn}: its recipe names no source archive")
                files.append(archive(os.path.basename(urllib.parse.urlparse(src[0]).path), src[0], sha256=src[1]))
                # The package holds the exact recipe, build scripts and patches, in info/recipe.
                files.append(archive(fn, url, sha256=f["attrs"].get("sha256")))
                checks += [os.path.join(folder, d) for d in want]
                break
        else:
            sys.exit(f"{folder}: no conda-forge win-64 build of {pkg} matches the bundled DLLs")
    return files, package_checks(package, checks)


# ---------- the groups ----------

def group(gid, title, program, licence, files, note="", checks=None, version=None, extra=None):
    g = {"id": gid, "title": title, "program": program,
         "version": version if version is not None else (PINS[program]["version"] if program else ""),
         "licence": licence, "note": note, "files": files}
    if checks:
        g["package_checks"] = checks
    if extra:
        g.update(extra)
    return g


def java_group():
    pin = PINS["java"]
    jdk = fetch(pin["url"], os.path.basename(pin["url"]))
    if hashlib.sha256(jdk).hexdigest() != pin["sha256"]:
        sys.exit("The pinned JDK's SHA-256 has changed")
    z = zipfile.ZipFile(io.BytesIO(jdk))
    release = z.read(next(n for n in z.namelist() if n.endswith("/release") and n.count("/") == 1)).decode()
    # The set carries Temurin's published source, which is exact only for Temurin's own build.
    if 'IMPLEMENTOR="Eclipse Adoptium"' not in release:
        sys.exit("The pinned JDK isn't Eclipse Temurin, so Temurin's source isn't its exact source")
    runtime = re.search(r'^JAVA_RUNTIME_VERSION="([\d.]+)\+(\d+)', release, re.M)
    ver, build = runtime.group(1), runtime.group(2)
    tag = f"jdk-{ver}+{build}"
    major = ver.split(".")[0]
    name = f"OpenJDK{major}U-jdk-sources_{ver}_{build}.tar.gz"
    base = f"https://github.com/adoptium/temurin{major}-binaries/releases/download/{urllib.parse.quote(tag)}/"
    published = text(base + name + ".sha256.txt").split()[0]
    return group("java", f"Java runtime (OpenJDK {ver}+{build})", "java", "GPL-2.0 with the Classpath Exception",
                 [archive(name, base + name, sha256=published)],
                 note=f"The exact source of the bundled Eclipse Temurin runtime, build {tag}, as the Eclipse "
                      "Temurin project publishes it.",
                 extra={"openjdk_build": f"{ver}+{build}"})


def ghostscript_group():
    v = PINS["ghostscript"]["version"]
    base = f"https://github.com/ArtifexSoftware/ghostpdl-downloads/releases/download/gs{v.replace('.', '')}/"
    sums = dict(reversed(line.split()) for line in text(base + "SHA512SUMS").splitlines() if line.strip())
    n = f"ghostscript-{v}.tar.xz"
    return group("ghostscript", f"Ghostscript {v}", "ghostscript", "AGPL-3.0-or-later",
                 [archive(n, base + n, sha512=sums[n])])


def poppler_group(package):
    pin = PINS["poppler"]
    build = re.search(r"/download/(v[^/]+)/", pin["url"]).group(1)
    script = gh_file("oschwartz10612/poppler-windows", "package.sh", build)
    data_url = re.search(r'POPPLER_DATA_URL="([^"]+)"', script).group(1)
    files, checks = conda_group(package, "tools/poppler/bin")
    files.append(archive(os.path.basename(data_url), data_url))
    files.append(archive(f"poppler-windows-{build}.tar.gz", f"https://github.com/oschwartz10612/poppler-windows/archive/refs/tags/{build}.tar.gz"))
    return group("poppler", f"Poppler {pin['version']} and its libraries", "poppler", "GPL-2.0-or-later; LGPL for GLib, gettext, libiconv, Cairo and graphite2", files,
                 note="Each library comes as its upstream source and the conda-forge package it was taken from, whose "
                      "info/recipe folder holds the exact recipe and patches.", checks=checks)


def libreoffice_group():
    v = PINS["libreoffice"]["version"]
    # TDF's download server carries the current versions; older ones move to its archive server.
    folders = [f"https://download.documentfoundation.org/libreoffice/src/{v.rsplit('.', 1)[0]}/",
               f"https://downloadarchive.documentfoundation.org/libreoffice/old/{v}/src/"]
    files = []
    for p in ("libreoffice", "libreoffice-dictionaries", "libreoffice-help", "libreoffice-translations"):
        name = f"{p}-{v}.tar.xz"
        sha = None
        for folder in folders:
            try:
                sha = text(f"{folder}{name}.sha256").split()[0]
                break
            except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError):
                continue
        if not sha:
            sys.exit(f"TDF publishes no SHA-256 for {name} that could be read")
        files.append(archive(name, [f + name for f in folders], sha256=sha))
    lst = gh_file("LibreOffice/core", "download.lst", f"libreoffice-{v}")
    defs = dict(re.findall(r"^(\w+) := (.*)$", lst, re.M))

    def expand(s):
        while m := re.search(r"\$\((\w+)\)", s):
            s = s.replace(m.group(0), defs[m.group(1)])
        return s

    for key, value in sorted(defs.items()):
        # Only the _TARBALL entries are parts of LibreOffice; the _JAR ones are tools its own build tests run.
        m = re.fullmatch(r"(\w+)_TARBALL", key)
        if not m:
            continue
        name = expand(value.strip())
        sha = defs.get(m.group(1) + "_SHA256SUM", "").strip()
        if not sha:
            sys.exit(f"LibreOffice's download.lst gives no SHA-256 for {name}")
        files.append(archive(name, f"https://dev-www.libreoffice.org/src/{name}", sha256=sha))
    return group("libreoffice", f"LibreOffice {v}", "libreoffice", "MPL-2.0, with LGPL-3.0, GPL and others for parts and libraries", files,
                 note="LibreOffice's own source, dictionaries, help and translations, and every external library source "
                      "its download.lst names for this version.")


def calibre_group():
    v = PINS["calibre"]["version"]
    files = [archive(f"calibre-{v}.tar.xz", f"https://download.calibre-ebook.com/{v}/calibre-{v}.tar.xz")]
    deps = json.loads(gh_file("kovidgoyal/calibre", "bypy/sources.json", f"v{v}"))
    qt_version = next(e["name"].split()[1] for e in deps if e["name"].startswith("qt-base "))
    for e in deps:
        name, _, version = e["name"].partition(" ")
        if e.get("type") == "build" or (e.get("os") and "windows" not in e["os"].lower()):
            continue
        if name.startswith("qt-"):
            version = version or qt_version
            f = name.replace("-", "")
            p = version.rpartition(".")[0]
            fn = f"{f}-everywhere-src-{version}.tar.xz"
            url = (f"https://download.qt.io/official_releases/{f}/{p}/{version}/src/{fn}" if version != qt_version
                   else f"https://download.qt.io/official_releases/qt/{p}/{version}/submodules/{fn}")
            files.append(archive(fn, url, sha256=e["hashes"]["unix"].split(":", 1)[1]))
            continue
        s = e.get("windows", e.get("unix"))
        ext = s.get("file_extension", "tar.gz").lstrip(".")
        filename = f"{name}-{version}.{ext}"
        fmt = dict(version=version, file_extension=ext, filename=filename, name=name,
                   version_except_last=version.rpartition(".")[0],
                   version_with_underscores=version.replace(".", "_").replace("-", "_"))
        urls = [u.format(**fmt) for u in s["urls"]]
        urls = [f"https://github.com/{u[7:]}/archive/{version}.tar.gz" if u.startswith("github:") else u for u in urls]
        algo, _, digest = s["hash"].partition(":")
        files.append(archive(filename, urls, sha256=digest if algo == "sha256" else None, sha1=digest if algo == "sha1" else None))
    pyproject = gh_file("kovidgoyal/calibre", "pyproject.toml", f"v{v}")
    block = re.search(r"^dependencies = \[(.*?)^\]", pyproject, re.M | re.S).group(1)
    for spec in re.findall(r'"([^"]+)"', block):
        req, _, marker = spec.partition(";")
        if "darwin" in marker:
            continue
        pkg, _, ver = (x.strip() for x in req.partition("=="))
        files.append(pypi_sdist(pkg, ver))
    return group("calibre", f"calibre {v} and the libraries its Windows build bundles", "calibre", "GPL-3.0; LGPL-3.0 for Qt and FFmpeg; others per library", files,
                 note="calibre's own source and every library and Python package that its build files "
                      "(bypy/sources.json and pyproject.toml) pin for this version.")


def pypi_sdist(pkg, ver):
    d = json.loads(fetch(f"https://pypi.org/pypi/{pkg}/{ver}/json"))
    sd = [u for u in d["urls"] if u["packagetype"] == "sdist"]
    if not sd:
        sys.exit(f"PyPI has no source archive for {pkg} {ver}")
    return archive(sd[0]["filename"], sd[0]["url"], sha256=sd[0]["digests"]["sha256"])


def weasyprint_group(package):
    files, checks, versions = msys2_group(package, "tools/weasyprint/_internal", "ucrt64")
    return group("weasyprint", f"WeasyPrint {PINS['weasyprint']['version']}'s libraries", "weasyprint", "LGPL-2.1-or-later (GLib, Pango, FriBidi, libthai, libdatrie, gettext, libiconv); graphite2 LGPL/MPL/GPL", files,
                 note="The MSYS2 source packages (upstream source, patches and build recipe) of the exact builds "
                      "in WeasyPrint's Windows bundle: " + ", ".join(f"{k} {v}" for k, v in sorted(versions.items())) + ".",
                 checks=checks)


def tesseract_group(package):
    files, checks, versions = msys2_group(package, "tools/tesseract", "clang64")
    return group("tesseract", f"Tesseract {PINS['tesseract']['version']}'s libraries", "tesseract", "LGPL (Cairo, GLib, Pango, FriBidi, libthai, libdatrie, gettext, libiconv, libidn2, libunistring); graphite2 LGPL/MPL/GPL", files,
                 note="The MSYS2 source packages of the exact builds in Tesseract's Windows installer: "
                      + ", ".join(f"{k} {v}" for k, v in sorted(versions.items())) + ".", checks=checks)


COPYLEFT = re.compile(r"GPL|LGPL|MPL|EPL|CDDL", re.I)
# ImageMagick's SBOM names -> its repositories of those libraries.
IM_REPOS = {"cairo": "cairo", "libcroco": "croco", "libde265": "de265", "fribidi": "fribidi", "gdk-pixbuf": "gdk-pixbuf",
            "glib": "glib", "libheif": "heif", "liblqr": "lqr", "liblzma": "lzma", "pango": "pango", "libraw": "raw", "librsvg": "rsvg"}


def imagemagick_group():
    v = PINS["imagemagick"]["version"]
    rel = gh(f"repos/ImageMagick/ImageMagick/releases/tags/{v}")
    sbom = next(a for a in rel["assets"] if a["name"] == f"ImageMagick-{v}-Q16-HDRI-x64-dll.cdx.json")
    comps = json.loads(fetch(sbom["browser_download_url"]))["components"]
    script = gh_file("ImageMagick/ImageMagick", ".github/build/shared/download-dependencies.sh", v)
    deps_tag = re.search(r'download_dependencies "([^"]+)"', script).group(1)
    ref = gh(f"repos/ImageMagick/Dependencies/git/ref/tags/{deps_tag}")["object"]
    deps_commit = ref["sha"] if ref["type"] == "commit" else gh(f"repos/ImageMagick/Dependencies/git/tags/{ref['sha']}")["object"]["sha"]
    clones = dict(re.findall(r"clone '([^']+)' '([0-9a-f]{40})'", gh_file("ImageMagick/Dependencies", "clone-dependencies.sh", deps_commit)))
    files, names = [], []
    for c in comps:
        lic = " ".join(str(x.get("license", {}).get("id") or x.get("license", {}).get("name") or x.get("expression", "")) for x in c.get("licenses", []))
        if not COPYLEFT.search(lic):
            continue
        repo = IM_REPOS.get(c["name"])
        if not repo or repo not in clones:
            sys.exit(f"ImageMagick's SBOM lists {c['name']} ({lic}) but no repository for it is known here")
        files.append(archive(f"ImageMagick-{repo}-{clones[repo][:12]}.tar.gz", f"https://github.com/ImageMagick/{repo}/archive/{clones[repo]}.tar.gz"))
        names.append(f"{c['name']} {c.get('version', '')}")
    files.append(archive(f"ImageMagick-Dependencies-{deps_tag}.tar.gz", f"https://github.com/ImageMagick/Dependencies/archive/{deps_commit}.tar.gz"))
    return group("imagemagick", f"ImageMagick {v}'s libraries", "imagemagick", "LGPL (and MPL for Cairo) for the libraries listed", files,
                 note="ImageMagick's own copies of its LGPL libraries, at the exact commits its Windows build "
                      f"{deps_tag} used ({', '.join(names)}), and that build's scripts.")


def python_group():
    reqs = dict(re.findall(r"^([A-Za-z0-9_.-]+)==([^\s;\\]+)", open(os.path.join(ROOT, "installer", "python-requirements.txt"), encoding="utf-8").read(), re.M))
    reqs = {k.lower(): v for k, v in reqs.items()}
    files = [pypi_sdist("pikepdf", reqs["pikepdf"]), pypi_sdist("lxml", reqs["lxml"])]
    # lxml's Windows wheels link GNU libiconv in, built by lxml/libxml2-win-binaries: the newest of its releases,
    # published before the wheels, that has the libiconv version lxml's wheel workflow names.
    lxml_ref = f"lxml-{reqs['lxml']}"
    wheels = gh_file("lxml/lxml", ".github/workflows/wheels.yml", lxml_ref)
    iconv = re.search(r'WINDOWS_LIBICONV_VERSION:\s*"([^"]+)"', wheels).group(1)
    uploaded = min(u["upload_time_iso_8601"] for u in json.loads(fetch(f"https://pypi.org/pypi/lxml/{reqs['lxml']}/json"))["urls"])
    rels = [r for r in gh("repos/lxml/libxml2-win-binaries/releases?per_page=30") if r["published_at"] <= uploaded
            and any(a["name"].startswith(f"iconv-{iconv}.win64") for a in r["assets"])]
    tag = max(rels, key=lambda r: r["published_at"])["tag_name"]
    iconv_commit = gh(f"repos/lxml/libxml2-win-binaries/contents/libiconv?ref={tag}")["sha"]
    files.append(archive(f"libxml2-win-binaries-{tag}.tar.gz", f"https://github.com/lxml/libxml2-win-binaries/archive/refs/tags/{tag}.tar.gz"))
    files.append(archive(f"winlibs-libiconv-{iconv_commit[:12]}.tar.gz", f"https://github.com/winlibs/libiconv/archive/{iconv_commit}.tar.gz"))
    return group("python", "Python packages with compiled parts", "python", "MPL-2.0 (pikepdf); LGPL-2.1-or-later (GNU libiconv in lxml)", files,
                 note=f"pikepdf {reqs['pikepdf']}'s source, and lxml {reqs['lxml']}'s source with the GNU libiconv "
                      f"{iconv} source and build scripts (libxml2-win-binaries {tag}) its Windows wheel links in. The other "
                      "LGPL and MPL Python packages (OCRmyPDF, img2pdf, fpdf2) are installed as their source files.",
                 extra={"packages": {"pikepdf": reqs["pikepdf"], "lxml": reqs["lxml"]}})


# Libraries published without a source jar: the source at the commit each was released from.
NO_SOURCE_JAR = {
    # LanguageTool's English word lists. Commit 2c68994 set the version to 0.6, and Maven Central has the jar from
    # 30 minutes later, with no commit in between.
    "org.languagetool_english-pos-dict-0.6-sources.jar": (
        "english-pos-dict-0.6-2c68994.tar.gz",
        "https://github.com/languagetool-org/english-pos-dict/archive/2c68994244eba9f54a0b561b9213c60c6cbf9c6c.tar.gz"),
}


def java_libraries_group(package, gradle_deps):
    """The engine's libraries whose licences ask for their source, matched to Maven Central by each jar's SHA-1
    (get_sources.list_java_libraries), with their source jars, each checked against Maven Central's SHA-1."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import get_sources  # noqa: PLC0415 - beside this file; -I keeps it off the path

    version = re.search(r"^\s*version = '([\d.]+)'", open(os.path.join(ROOT, "build.gradle"), encoding="utf-8").read(), re.M).group(1)
    listing = os.path.join(CACHE, "java-libraries.json")
    problems = get_sources.list_java_libraries(os.path.join(package, "app", "lib"), gradle_deps, version, listing)
    if problems:
        sys.exit("\n".join(problems))
    files = []
    for lib in json.load(open(listing, encoding="utf-8"))["libraries"]:
        if lib["name"] in NO_SOURCE_JAR:
            name, url = NO_SOURCE_JAR[lib["name"]]
            pin = archive(name, url)
        else:
            pin = archive(lib["name"], lib["url"], sha1=text(lib["sha1_url"]).split()[0])
        files.append({**pin, "library": lib["name"], "licence": lib["licence"]})
    return group("java-libraries", "Java libraries with copyleft licences", None,
                 "EPL, MPL, LGPL, CDDL or GPL with the Classpath Exception, per library", files,
                 note="The Maven Central source jars of the engine's libraries whose licences ask for their source; "
                      "each library's licence is in SOURCES.txt.", version="")


def set_name(groups):
    """The set's release tag: kept while the pinned archives stay the same, the next number once they change."""
    old = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    same = lambda gs: [(g["id"], [(f["name"], f["sha256"]) for f in g["files"]]) for g in gs]  # noqa: E731
    if old.get("set") and same(old.get("groups", [])) == same(groups):
        return old["set"]
    n = int(old["set"].split("-")[1]) + 1 if old.get("set") else 1
    return f"sources-{n}"


def main():
    global CACHE
    ap = argparse.ArgumentParser()
    ap.add_argument("--package", required=True, help="the unpacked program folder of a build made from the current pins")
    ap.add_argument("--gradle-deps", required=True,
                    help="output of: gradlew :scripta:dependencies --configuration productionRuntimeClasspath")
    ap.add_argument("--cache", default=os.path.join(tempfile.gettempdir(), "scripta-source-pins"))
    a = ap.parse_args()
    CACHE = a.cache
    os.makedirs(CACHE, exist_ok=True)
    groups = [java_group(), ghostscript_group(), poppler_group(a.package), libreoffice_group(), calibre_group(),
              weasyprint_group(a.package), tesseract_group(a.package), imagemagick_group(), python_group(),
              java_libraries_group(a.package, a.gradle_deps)]
    for g in groups:
        names = [f["name"] for f in g["files"]]
        if len(names) != len(set(names)):
            sys.exit(f"{g['id']}: two archives have the same name")
        big = [f["name"] for f in g["files"] if f["size"] > 1_900_000_000]
        if big:
            sys.exit(f"{g['id']}: {big} won't fit in one release file (GitHub's limit is 2 GiB)")
    doc = {"_comment": "The exact source archives of the bundled programs whose licences ask for their source. They are "
                       "published once, as the GitHub release named by 'set' (a prerelease, so it is never the latest "
                       "release and Integra ignores it), and every Scripta release links to that set and stops unless "
                       "it is there and complete (installer/sources/get_sources.py --check-set). Written by "
                       "installer/sources/pin_sources.py, which names a new set only when an archive changes; don't "
                       "edit by hand.",
           "set": set_name(groups),
           "groups": groups}
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"set {doc['set']}")
    for g in groups:
        print(f"{g['id']:15} {len(g['files']):4} archives {sum(x['size'] for x in g['files']) / 1048576:8.0f} MB")
    print(f"{'total':15} {sum(len(g['files']) for g in groups):4} archives {sum(x['size'] for g in groups for x in g['files']) / 1048576:8.0f} MB")
    for g in groups:
        for f in g["files"]:
            if "over_http" in f:
                print(f"over http: {g['id']}/{f['name']} from {f['url']}: {f['over_http']}")


if __name__ == "__main__":
    main()
