"""
=================================================================================================
check_external_links.py — does every outside link on the built site lead somewhere?
=================================================================================================
USAGE    python 90_support/tools/check_external_links.py [built folder]
         (default: docs; run from the course folder)
WHAT     Collects every link to another website from the built pages, then
           - a DOI link is looked up in the DOI registry (doi.org), which says whether the DOI exists.
             Publishers often refuse automatic visitors, so the paper's own page is not opened;
           - any other link is requested once and its answer recorded.
         It also checks that every address in 90_support/data/readings.yml appears on the built
         site, and that every R package on CRAN that the course links to, or names in an
         install.packages() line of a page, is still on CRAN. An archived package's CRAN page still
         loads, so only its text ("removed from the CRAN repository") shows that the package is
         gone.
READ     "ok" = the DOI is registered, or the page answered. "REFUSED" = the site answered but would
         not serve an automatic visitor (open it by hand once). "BROKEN" = not found or no answer.
         "ARCHIVED" = CRAN has removed the package: point readers to its archive or source instead,
         and add it to KNOWN_ARCHIVED once a page explains this. "BACK" = a package in KNOWN_ARCHIVED
         has returned to CRAN, so the page that explains its archiving is out of date.
         Exits 1 if anything is BROKEN, ARCHIVED or BACK, or a reading's address is missing from the site.
NEEDS    Python 3 with PyYAML, and an internet connection. Sends nothing but the addresses themselves.
=================================================================================================
"""
import glob
import io
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import yaml

AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
HREF = re.compile(r'href="(https?://[^"]+)"')
CRAN_PAGE = re.compile(r"^https?://cran\.r-project\.org/(?:package=|web/packages/)([A-Za-z0-9.]+)", re.I)
INSTALL = re.compile(r"install\.packages\(\s*(c\([^)]*\)|\"[^\"]+\"|'[^']+')")
REMOVED = b"removed from the CRAN repository"
# Packages whose archiving a page already explains, so a link to their CRAN notice is deliberate.
# If one returns to CRAN, the check says so: that page's note is then out of date.
KNOWN_ARCHIVED = {"restoptr": "the note on constraint programming in C11 (archived 17 June 2026)"}


def fetch(url, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": "text/html,application/json;q=0.9,*/*;q=0.8"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read(4096)
    except urllib.error.HTTPError as err:
        return err.code, b""
    except Exception as err:                                   # no answer at all
        return 0, str(err).encode("utf-8", "replace")


def check(url, allow_known=True):
    if url.startswith("https://doi.org/"):
        doi = urllib.parse.unquote(url[len("https://doi.org/"):])
        status, body = fetch("https://doi.org/api/handles/" + urllib.parse.quote(doi, safe="/"))
        if status == 200:
            try:
                return ("ok" if json.loads(body.decode("utf-8", "replace")).get("responseCode") == 1 else "BROKEN"), "DOI registry"
            except ValueError:
                return "ok", "DOI registry (answer not read)"
        return ("BROKEN" if status == 404 else "REFUSED"), "DOI registry answered %d" % status
    status, body = fetch(url)
    if 200 <= status < 400:
        page = CRAN_PAGE.match(url)
        if page:
            name = page.group(1)
            known = allow_known and name in KNOWN_ARCHIVED
            if REMOVED in body:
                return ("ok", "archived, as the course says") if known else ("ARCHIVED", "CRAN has removed this package")
            if known:
                return "BACK", "back on CRAN: update " + KNOWN_ARCHIVED[name]
        return "ok", str(status)
    if status in (401, 403, 405, 406, 429, 503):
        return "REFUSED", str(status)
    return "BROKEN", str(status) if status else "no answer"


def main():
    built = sys.argv[1] if len(sys.argv) > 1 else "docs"
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except AttributeError:
        pass
    found = {}
    for path in glob.glob(os.path.join(built, "**", "*.html"), recursive=True):
        with io.open(path, encoding="utf-8", errors="replace") as fh:
            for url in HREF.findall(fh.read()):
                url = url.replace("&amp;", "&")
                found.setdefault(url, set()).add(os.path.relpath(path, built).replace(os.sep, "/"))
    urls = sorted(found)
    print("%d different outside links on %s" % (len(urls), built))
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(check, urls))
    tally = {}
    for url, (state, detail) in zip(urls, results):
        tally[state] = tally.get(state, 0) + 1
        if state != "ok":
            print("  %-8s %s  [%s]  on %s" % (state, url, detail, ", ".join(sorted(found[url]))[:80]))
    print("  " + ", ".join("%s: %d" % kv for kv in sorted(tally.items())))

    with io.open(os.path.join("90_support", "data", "readings.yml"), encoding="utf-8") as fh:
        readings = yaml.safe_load(fh)
    shown = {urllib.parse.unquote(u) for u in urls}
    missing = [str(e.get("title")) for e in readings if urllib.parse.unquote(str(e.get("link", ""))) not in shown]
    if missing:
        print("\nReadings whose address is not on the built site (%d):" % len(missing))
        for title in missing:
            print("  " + title)
    else:
        print("Every address in 90_support/data/readings.yml is on the built site (%d readings)." % len(readings))

    named = {}                                                 # packages pages tell readers to install
    for path in glob.glob("**/*.qmd", recursive=True):
        if path.split(os.sep)[0] in ("docs", "_freeze", "_private"):
            continue
        with io.open(path, encoding="utf-8", errors="replace") as fh:
            for arg in INSTALL.findall(fh.read()):
                for name in re.findall(r"[\"']([A-Za-z0-9.]+)[\"']", arg):
                    named.setdefault(name, set()).add(path.replace(os.sep, "/"))
    to_ask = sorted(named)                                     # an install line needs the package ON CRAN
    with ThreadPoolExecutor(max_workers=8) as pool:
        answers = list(pool.map(lambda n: check("https://cran.r-project.org/package=" + n, allow_known=False), to_ask))
    gone = [(n, d) for n, (state, d) in zip(to_ask, answers) if state != "ok"]
    for name, detail in gone:
        print("  %-8s install.packages(\"%s\")  [%s]  in %s" % ("ARCHIVED" if "removed" in detail else "CHECK", name, detail,
                                                           ", ".join(sorted(named[name]))))
    print("R packages named in install lines: %d, all still on CRAN" % len(named) if not gone else
          "R packages named in install lines: %d, %d not confirmed on CRAN" % (len(named), len(gone)))
    sys.exit(1 if tally.get("BROKEN") or tally.get("ARCHIVED") or tally.get("BACK") or missing or gone else 0)


if __name__ == "__main__":
    main()
