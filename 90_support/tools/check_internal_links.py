"""
=================================================================================================
check_internal_links.py — does every link between the course's own pages lead somewhere?
=================================================================================================
USAGE    python 90_support/tools/check_internal_links.py [built folder]
         (default: docs; run from the course folder)
WHAT     Reads every built page and follows every link that stays on the site: links to other
         pages, to images, scripts and style sheets, and to a place in a page (#name). The file
         must exist in the built folder, and a #name must be the id of an element in that page.
         The names must also agree in their capital letters: Windows opens D1.html when the link
         says d1.html, but the servers behind GitHub Pages do not.
         Links that leave the site are left to 90_support/tools/check_external_links.py.
         Links written by an interactive figure after the page loads are not in the built HTML;
         C11's chooser uses the same addresses as the table printed on its page, which is checked.
READ     One line per link that leads nowhere, with the page it is on. Exits 1 if there is any.
NEEDS    Python 3 only. Reads files; sends nothing anywhere.
=================================================================================================
"""
import glob
import io
import os
import sys
import urllib.parse
from html.parser import HTMLParser

LEAVES = ("http:", "https:", "mailto:", "tel:", "javascript:", "data:", "//")


class Page(HTMLParser):
    """Collects the ids of a page and the addresses it points to."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.links = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.add(a["id"])
        if tag == "a" and a.get("name"):
            self.ids.add(a["name"])
        if tag in ("a", "link", "area") and a.get("href"):
            self.links.append(a["href"])
        if tag in ("img", "script", "source", "iframe") and a.get("src"):
            self.links.append(a["src"])


def read(path, cache):
    if path not in cache:
        page = Page()
        with io.open(path, encoding="utf-8", errors="replace") as fh:
            page.feed(fh.read())
        cache[path] = page
    return cache[path]


def spelled_as_on_disk(built):
    """The full path of every file in the built folder, in its own capital and small letters."""
    return {os.path.join(folder, name) for folder, _, names in os.walk(built) for name in names}


def main():
    built = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "docs")
    exact = spelled_as_on_disk(built)
    cache, bad, count = {}, [], 0
    pages = sorted(glob.glob(os.path.join(built, "**", "*.html"), recursive=True))
    for path in pages:
        for href in read(path, cache).links:
            if href.strip().lower().startswith(LEAVES):
                continue
            count += 1
            parts = urllib.parse.urlsplit(href)
            target = path if not parts.path else os.path.normpath(
                os.path.join(os.path.dirname(path), urllib.parse.unquote(parts.path)))
            if parts.path.endswith("/") or os.path.isdir(target):
                target = os.path.join(target, "index.html")
            where = os.path.relpath(path, built).replace(os.sep, "/")
            if not target.startswith(built + os.sep) and target != built:
                bad.append((where, href, "points outside the built site"))
            elif not os.path.isfile(target):
                bad.append((where, href, "no such file"))
            elif target not in exact:
                bad.append((where, href, "capital letters differ from the file's name"))
            elif parts.fragment and target.endswith(".html"):
                if urllib.parse.unquote(parts.fragment) not in read(target, cache).ids:
                    bad.append((where, href, "no element with that id"))
    print("%d links within the site, on %d pages" % (count, len(pages)))
    for where, href, why in bad:
        print("  BROKEN  %-45s on %s  [%s]" % (href, where, why))
    print("All lead somewhere." if not bad else "%d lead nowhere." % len(bad))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
