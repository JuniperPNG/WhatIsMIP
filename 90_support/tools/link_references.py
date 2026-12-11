"""
=================================================================================================
link_references.py — put a link on every reference a page mentions
=================================================================================================
USAGE    python 90_support/tools/link_references.py            dry run: says what it would change
         python 90_support/tools/link_references.py --write    changes the .qmd files
         python 90_support/tools/link_references.py --check    exits 1 if a reading has no link
         (run from the course folder; add file names to limit the run to those pages)
WHAT     Reads 90_support/data/readings.yml and looks through the module pages for
           1. the title of a reading, written in italics:   *Title*          -> [*Title*](address)
           2. a citation by first author and year:          Ando (2012)      -> [Ando (2012)](address)
                                                            (Ando 2012)      -> ([Ando 2012](address))
         Reads 90_support/data/glossary.yml for software and websites (entries with a `link`) and links
           3. the first plain mention of each on a page:    prioritizr       -> [prioritizr](address)
         It never touches code, formulas, headings, glossary terms, self-check answers or text that
         is already a link, and it changes a mention only when exactly one reading fits it.
         Anything it is unsure of is listed, not guessed. It can be run again at any time: linked
         text is left alone.
WHY      A reader should be able to open any source from the place it is mentioned, not only from
         the further-reading page. The addresses live in two files (90_support/data/readings.yml and
         90_support/data/glossary.yml), never in the pages themselves.
NEEDS    Python 3 with PyYAML.
=================================================================================================
"""
import glob
import io
import os
import re
import sys
import unicodedata

import yaml

READING_HEAD = re.compile(r"^## .*(reading|read more)", re.I)
PROTECTED = [
    re.compile(r"`[^`\n]*`"),                              # inline code
    re.compile(r"!?\[[^\]\n]*\]\([^)\n]*\)"),              # a link or an image
    re.compile(r"\[[^\]\n]*\]\{[^}\n]*\}"),                # a span with attributes (glossary terms, .say)
    re.compile(r"\$[^$\n]+\$"),                            # a formula
    re.compile(r"<[^>\n]+>"),                              # an HTML tag
]
ITALIC = re.compile(r"(?<![*\w])\*(?!\*)([^*\n]+?)(?<!\*)\*(?![*\w])")
# capitalised words that open a sentence and are followed by a comma, so are not a co-author's surname
SENTENCE_STARTS = {"However", "Here", "There", "Then", "Thus", "Also", "Later", "First", "Second", "Third", "Finally",
                   "Instead", "Still", "Yet", "Today", "Earlier", "Meanwhile", "Indeed", "Again", "Now", "Since"}


def norm(text):
    text = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def safe_url(url):
    """Round brackets and angle brackets end a Markdown link early, so they are percent-encoded."""
    return url.replace("(", "%28").replace(")", "%29").replace("<", "%3C").replace(">", "%3E")


def load_readings():
    with io.open(os.path.join("90_support", "data", "readings.yml"), encoding="utf-8") as fh:
        readings = yaml.safe_load(fh)
    for e in readings:
        title = str(e.get("title", ""))
        keys = {norm(title)}
        keys.add(norm(re.sub(r"\s*\([^)]*\)\s*$", "", title)))                                   # "... (online course)"
        keys.add(norm(re.sub(r",\s*(first|second|third|fourth|fifth|sixth|\d+(st|nd|rd|th)) edition$", "", title)))
        keys.add(norm(re.sub(r",\s*version \d+$", "", title)))
        for phrase in e.get("match") or []:
            keys.add(norm(str(phrase)))
        e["_keys"] = {k for k in keys if k}
        authors = str(e.get("authors", ""))
        first = re.split(r"[ ,]", authors.strip())[0]
        year = str(e.get("year", ""))
        e["_surname"] = first if re.fullmatch(r"\d{4}", year) and first[:1].isupper() and first not in ("The",) else None
        e["_year"] = year
        # every author's surname, to tell two works by the same first author and year apart
        e["_all"] = [re.split(r" ", a.strip())[0] for a in re.sub(r"\(.*?\)", "", authors).split(",") if a.strip()]
    return readings


def title_matches(span, readings):
    n = norm(span)
    if len(n) < 6:
        return []
    hits = []
    for e in readings:
        ok = n in e["_keys"]
        if not ok and len(n) >= 14:
            ok = any(k.startswith(n) for k in e["_keys"])
        if not ok:
            ok = any(len(k) >= 14 and n.startswith(k) for k in e["_keys"])
        if ok:
            hits.append(e)
    return hits


def protected_spans(line):
    spans = []
    for rx in PROTECTED:
        spans.extend(m.span() for m in rx.finditer(line))
    return spans


def overlaps(a, b, spans):
    return any(a < e and s < b for s, e in spans)


def link_line(line, readings, notes, where, in_reading):
    """Return the line with links added. `notes` collects what could not be decided."""
    changes = 0
    # ---- 1. titles in italics ----------------------------------------------------------------------
    out, last = [], 0
    spans = protected_spans(line)
    for m in ITALIC.finditer(line):
        if overlaps(m.start(), m.end(), spans):
            continue
        hits = [e for e in title_matches(m.group(1), readings)]
        if len(hits) > 1:
            # two readings share the title: the author and year written just before it decide
            lead = line[max(0, m.start() - 90):m.start()]
            named = [e for e in hits if e["_surname"] and e["_surname"] in lead and e["_year"] in lead]
            if len(named) == 1:
                hits = named
        if len(hits) == 1 and hits[0].get("link"):
            out.append(line[last:m.start()])
            out.append("[*%s*](%s)" % (m.group(1), safe_url(str(hits[0]["link"]))))
            last = m.end()
            changes += 1
        elif len(hits) == 1:
            notes.append("%s: no address for the reading *%s*" % (where, m.group(1)))
        elif len(hits) > 1:
            notes.append("%s: *%s* fits %d readings (%s)" % (where, m.group(1), len(hits), "; ".join(str(h["title"])[:40] for h in hits)))
        elif in_reading:
            notes.append("%s: italic text in a reading list that is not a known reading: *%s*" % (where, m.group(1)))
    out.append(line[last:])
    line = "".join(out)

    # ---- 2. first author and year ------------------------------------------------------------------
    found = []
    spans = protected_spans(line)
    for e in readings:
        if not e["_surname"]:
            continue
        sur, yr = re.escape(e["_surname"]), e["_year"]
        patterns = [
            (re.compile(r"(?<![\w-])(%s(?:'s)?(?:[^()\n\[\]*`]{0,70}?)\(%s[a-z]?\))" % (sur, yr)), "plain"),
            (re.compile(r"\((%s[^()\n\[\]*`]{0,70}? %s[a-z]?)\)" % (sur, yr)), "inside"),
        ]
        for rx, kind in patterns:
            for m in rx.finditer(line):
                a, b = m.span(1)
                if overlaps(a, b, spans):
                    continue
                # A co-author, not the first author: in "Game, Kareiva and Possingham (2013)" the name
                # before "Possingham" is another surname. In "forests, Runting (2019)" or
                # "*Title*, and Connor (2015)" it is not, and the citation starts here.
                lead = re.search(r"([A-Z][\w'’-]+)(,| and| &) $", line[max(0, a - 40):a])
                if lead and lead.group(1) not in SENTENCE_STARTS:
                    continue
                found.append((a, b, kind, e))
    # the same text may fit several readings (same first author and year): use the co-authors to decide
    by_text = {}
    for a, b, kind, e in found:
        by_text.setdefault((a, b, kind), []).append(e)
    chosen = []
    for (a, b, kind), entries in by_text.items():
        text = line[a:b]
        if len(entries) > 1:
            scored = sorted(entries, key=lambda e: -sum(1 for s in e["_all"][1:] if s and s in text))
            top = sum(1 for s in scored[0]["_all"][1:] if s and s in text)
            second = sum(1 for s in scored[1]["_all"][1:] if s and s in text)
            if top == second:
                notes.append("%s: \"%s\" fits %d readings and was left alone" % (where, text, len(entries)))
                continue
            entries = [scored[0]]
        e = entries[0]
        if not e.get("link"):
            notes.append("%s: no address for the reading cited as \"%s\"" % (where, text))
            continue
        if safe_url(str(e["link"])) in line:               # this reading is already linked on this line
            continue
        chosen.append((a, b, e))
    chosen.sort()
    out, last = [], 0
    for a, b, e in chosen:
        if a < last:
            continue
        out.append(line[last:a])
        out.append("[%s](%s)" % (line[a:b], safe_url(str(e["link"]))))
        last = b
        changes += 1
    out.append(line[last:])
    return "".join(out), changes


def load_tools():
    """Software and websites: glossary entries that carry a web address."""
    with io.open(os.path.join("90_support", "data", "glossary.yml"), encoding="utf-8") as fh:
        glossary = yaml.safe_load(fh)
    tools = []
    for e in glossary:
        if not e.get("link"):
            continue
        name = re.sub(r"\s*\(.*\)\s*$", "", str(e["term"]))          # "ROI (R Optimization ...)" -> "ROI"
        tools.append({"name": name, "link": str(e["link"]),
                      "rx": re.compile(r"(?<![\w/.@-])%s(?![\w-])(?!\.\w)" % re.escape(name))})
    return tools


def link_tools(line, tools, done):
    """Link the first plain mention of each tool on a page.

    A tool counts as dealt with once the page, read from the top, has reached a link whose TEXT is
    the tool's name. A link to some other page of the tool's website (its documentation, say) does
    not count, and neither does a link further down the page: the reader meets the name first.
    """
    changes = 0
    for t in tools:
        if t["name"] in done:
            continue
        named_link = re.search(r"\[%s\]\(" % re.escape(t["name"]), line)
        spans = protected_spans(line)
        for m in t["rx"].finditer(line):
            if overlaps(m.start(), m.end(), spans):
                continue
            if named_link and named_link.start() < m.start():
                break                                           # already linked earlier on this line
            line = line[:m.start()] + "[%s](%s)" % (m.group(0), safe_url(t["link"])) + line[m.end():]
            changes += 1
            named_link = True
            break
        if named_link:
            done.add(t["name"])
    return line, changes


def pages(named):
    if named:
        return named
    found = sorted(glob.glob("*.qmd") + glob.glob(os.path.join("*", "*.qmd")))
    skip = ("_", "docs" + os.sep, "06_shelf" + os.sep)
    return [f for f in found if not f.startswith(skip)]


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    write = "--write" in sys.argv
    check = "--check" in sys.argv
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except AttributeError:
        pass
    readings = load_readings()
    tools = load_tools()
    notes, unlinked, total = [], [], 0
    for path in pages(args):
        with io.open(path, encoding="utf-8") as fh:
            text = fh.read()
        lines = text.split("\n")
        in_code = in_front = in_reading = False
        changed = 0
        blocks = []                                           # the ::: blocks we are inside, outermost first
        done = set()                                          # tools whose name is already a link, so far down the page
        for i, line in enumerate(lines):
            if i == 0 and line.strip() == "---":
                in_front = True
                continue
            if in_front:
                in_front = line.strip() != "---"
                continue
            if line.lstrip().startswith("```"):
                in_code = not in_code
                continue
            if in_code:
                continue
            if line.startswith("#"):
                in_reading = bool(READING_HEAD.match(line))
                continue
            fence = re.match(r"^\s*:{3,}\s*(\{[^}]*\})?\s*$", line)
            if fence:
                if fence.group(1):
                    blocks.append(fence.group(1))
                elif blocks:
                    blocks.pop()
                continue
            where = "%s:%d" % (path.replace(os.sep, "/"), i + 1)
            new, n = link_line(line, readings, notes, where, in_reading and line.startswith("- "))
            # an answer to a self-check becomes a button, and a figure's stand-in text is replaced:
            # neither is a place for a link
            if not any(("quiz" in b or "mip-widget" in b) for b in blocks):
                new, k = link_tools(new, tools, done)
                n += k
            if n:
                lines[i] = new
                changed += n
            if in_reading and new.startswith("- ") and not re.search(r"\]\((https?://|\.\./|[\w-]+\.qmd)", new):
                unlinked.append("%s  %s" % (where, new[:110]))
        total += changed
        if changed:
            print("%-48s %3d link(s)%s" % (path.replace(os.sep, "/"), changed, "" if write else "  (dry run)"))
            if write:
                with io.open(path, "w", encoding="utf-8", newline="\n") as fh:
                    fh.write("\n".join(lines))
    print("\n%d link(s) %s." % (total, "added" if write else "would be added"))
    if notes:
        print("\nLeft alone, for a person to decide (%d):" % len(notes))
        for n in notes:
            print("  " + n)
    if unlinked:
        print("\nReading-list entries with no link at all (%d). A task for the reader needs none; a source does:" % len(unlinked))
        for u in unlinked:
            print("  " + u)
    no_address = [str(e.get("title")) for e in readings if not e.get("link")]
    if no_address:
        print("\nReadings in 90_support/data/readings.yml without an address (%d):" % len(no_address))
        for t in no_address:
            print("  " + t)
    if check and (no_address or total):
        sys.exit(1)


if __name__ == "__main__":
    main()
