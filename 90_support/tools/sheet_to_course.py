"""
=================================================================================================
sheet_to_course.py — modules C15 and C16: the learner's two standalone sheets, inside the course
=================================================================================================
AIM      Show the learner's two sheets in the course as they look on their own: the model-choice
         chart of 26 November 2026 (C15) and the theory map of 13 December 2026 (C16). The whole
         chart shows at once, dense, with its boxes, codes and R, inside the course's frame, and it
         follows the course's light and dark switch
CONTEXT  The sheets live outside the course, in ../97_Model_choice_chart/ and
         ../98_Theory_map_13122026/. This script only reads them. It keeps their words, markup and
         styles, and changes what a part of a page needs: every class gets the prefix "ms-" and
         every id the prefix of its module, so that no style of the course or of Bootstrap reaches
         them; each sheet's styles apply only inside its wrapper; its two colour schemes follow the
         course's switch, and its own switch is dropped; its title goes, because the page has one.
         The chart's two printed columns become one row of panels in letter order, Start then A to
         F, which the page moves through with 90_support/assets/js/widgets/model-flow.js, and each
         panel letter a reader can follow becomes a link to its panel (the learner's wish of
         14 December 2026: the chart flows to the right on screen, and a letter takes you there)
         The course adds its own links, by hand, in two small files: which modules teach each model
         (90_support/data/model_chart_links.yml) and each form (90_support/data/theory_map_links.yml)
WORKFLOW 1. read the course's module list and links   2. C15: read the chart   3. C15: course lines
         on the model boxes, ids on the field-guide cards, one row of panels, letters as links
         4. C16: read the map   5. C16: form boxes
         linked to their cards, cards to the modules   6. C16: the R examples, split off
         7. prefixes on classes and ids   8. scoped styles   9. checks   10. write
INPUTS   ../97_Model_choice_chart/model-choice-chart.html; ../98_Theory_map_13122026/theory-map_13122026.html;
         90_support/data/modules.yml; 90_support/data/model_chart_links.yml;
         90_support/data/theory_map_links.yml
OUTPUTS  90_support/data/sheets/c15_sheet.json and c16_sheet.json (the parts each page places);
         90_support/assets/css/sheet-c15.css and sheet-c16.css (each sheet's styles, scoped)
USAGE    python 90_support/tools/sheet_to_course.py      (from the course folder; a second or two)
         then render with --fresh: a page reads its parts when its R runs, and a frozen page keeps
         the parts it read last
READING  The console lists, for each sheet, what it found and what it wrote. Every count is checked
         against the sheet before anything is written; a mismatch stops the script
=================================================================================================
"""
import html as htmllib
import json
import re
import sys
from pathlib import Path

import yaml

COURSE = Path(__file__).resolve().parents[2]
CHART_FILE = COURSE.parent / "97_Model_choice_chart" / "model-choice-chart.html"
MAP_FILE = COURSE.parent / "98_Theory_map_13122026" / "theory-map_13122026.html"
MODULES_FILE = COURSE / "90_support" / "data" / "modules.yml"
CHART_LINKS_FILE = COURSE / "90_support" / "data" / "model_chart_links.yml"
MAP_LINKS_FILE = COURSE / "90_support" / "data" / "theory_map_links.yml"
OUT_DATA = COURSE / "90_support" / "data" / "sheets"
OUT_CSS = COURSE / "90_support" / "assets" / "css"
PAGE_FOLDER = "03_practice"          # both pages sit here; module links are written relative to it

# what the sheets hold on 14 December 2026; a different count means the sheet changed, so look first
C15_COUNTS = {"questions": 22, "models": 37, "panels": 7, "guide_cards": 16, "letters": 7}
C15_ORDER = ["start", "a", "b", "c", "d", "e", "f"]    # the row on screen: Start, then the panels by letter
C16_COUNTS = {"traits": 15, "theories": 28, "forms": 8, "services": 10, "lines": 220,
              "theory_cards": 28, "form_cards": 8, "examples": 5, "blocks": 8}


def stop(message):
    sys.exit("FAIL-FAST: " + message)


def slug(text):
    # the same rule as chart_to_yaml.py, so that ids match 90_support/data/model_chart_links.yml
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", text.lower())).strip("-")


def text_of(fragment):
    return htmllib.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", fragment))).strip()


def element_at(markup, start, tag):
    """The element that opens at markup[start], up to its matching end tag"""
    depth = 0
    for m in re.finditer(r"<(/?)%s\b[^>]*>" % tag, markup[start:]):
        depth += -1 if m.group(1) else 1
        if depth == 0:
            return markup[start:start + m.end()]
    stop("no end tag for the <%s> at character %d" % (tag, start))


def inner(element):
    return element[element.index(">") + 1:element.rindex("<")]


def one(pattern, markup, what):
    found = re.findall(pattern, markup, re.S)
    if len(found) != 1:
        stop("expected one %s, found %d" % (what, len(found)))
    return found[0]


# ---- 7. prefixes: no class or id of a sheet can meet one of the course's -----------------------
def prefix_markup(markup, id_prefix):
    markup = demote(markup)
    markup = re.sub(r'(?<![\w-])class="([^"]*)"',
                    lambda m: 'class="%s"' % " ".join("ms-" + c for c in m.group(1).split()), markup)
    markup = re.sub(r'(?<![\w-])id="([^"]+)"', lambda m: 'id="%s%s"' % (id_prefix, m.group(1)), markup)
    markup = re.sub(r'href="#([^"]+)"', lambda m: 'href="#%s%s"' % (id_prefix, m.group(1)), markup)
    markup = re.sub(r'aria-(labelledby|describedby)="([^"]+)"',
                    lambda m: 'aria-%s="%s"' % (m.group(1), " ".join(id_prefix + t for t in m.group(2).split())),
                    markup)
    return markup


def demote(markup):
    # the page's own headings are h2, so the sheet's h2 and h3 become h3 and h4
    markup = re.sub(r"<(/?)h3\b", r"<\1h4", markup)
    return re.sub(r"<(/?)h2\b", r"<\1h3", markup)


# ---- 8. scoped styles: a sheet's rules reach only its own wrapper -------------------------------
KEEP_FROM_BODY = ("font", "font-family", "color", "line-height")


def css_blocks(css):
    out, depth, start, opened = [], 0, 0, 0
    for i, ch in enumerate(css):
        if ch == "{":
            if depth == 0:
                opened = i
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                out.append((css[start:opened].strip(), css[opened + 1:i].strip()))
                start = i + 1
    if depth != 0:
        stop("the style sheet has unbalanced braces")
    return out


def scope_selector(selector, scope, id_prefix):
    def tokens(s):
        s = re.sub(r"\.(-?[_a-zA-Z][\w-]*)", r".ms-\1", s)
        return re.sub(r"#([_a-zA-Z][\w-]*)", lambda m: "#" + id_prefix + m.group(1), s)

    theme = re.match(r'^\[data-theme="(dark|light)"\]\s*(.*)$', selector)
    if theme:                         # the sheet's own switch becomes the course's
        rest = theme.group(2)
        return "body.quarto-%s %s%s" % (theme.group(1), scope, " " + tokens(rest) if rest else "")
    if selector == ":root":
        return scope
    if selector == "*":
        return "%s, %s *" % (scope, scope)
    if selector.startswith("body.sheet-only"):     # the chart's "#sheet" address mode: not in the course
        return None
    return scope + " " + headings(tokens(selector))


def headings(selector):
    # the same step down as demote(), in the selectors
    selector = re.sub(r"(?<![\w.#-])h3\b", "h4", selector)
    return re.sub(r"(?<![\w.#-])h2\b", "h3", selector)


def scope_css(css, scope, id_prefix):
    rules = []
    for prelude, body in css_blocks(re.sub(r"/\*.*?\*/", "", css, flags=re.S)):
        if prelude.startswith("@media"):
            if "print" in prelude:                 # printing the course is its own task
                continue
            inside = scope_css(body, scope, id_prefix)
            if inside:
                rules.append("%s {\n%s\n}" % (prelude, inside))
            continue
        if prelude.startswith("@"):                # @page and the like belong to a whole page
            continue
        selectors = []
        for selector in (s.strip() for s in prelude.split(",")):
            if selector == "html":                 # page background and scrolling stay the course's
                continue
            if selector == "body":                 # the sheet's type and ink go on its wrapper
                kept = [d.strip() for d in body.split(";") if d.split(":")[0].strip() in KEEP_FROM_BODY]
                if kept:
                    rules.append("%s { %s; }" % (scope, "; ".join(kept)))
                continue
            scoped = scope_selector(selector, scope, id_prefix)
            if scoped:
                selectors.append(scoped)
        if selectors:
            rules.append("%s { %s }" % (", ".join(selectors), body))
    return "\n".join(rules)


# ---- 1. the course's module list and links ---------------------------------------------------
def module_lines():
    modules = {m["id"]: m for m in yaml.safe_load(MODULES_FILE.read_text(encoding="utf-8"))["modules"]}

    def line(link):
        ids = link.get("taught") or link.get("closest") or []
        label = "Taught in this course:" if link.get("taught") else "Closest in this course:"
        for i in ids:
            if i not in modules:
                stop("module %s is not in modules.yml" % i)
        anchors = ['<a href="%s">%s</a>' % (
            "../" + modules[i]["href"] if not modules[i]["href"].startswith(PAGE_FOLDER + "/")
            else modules[i]["href"][len(PAGE_FOLDER) + 1:], i.upper()) for i in ids]
        return "<b>%s</b> %s" % (label, ", ".join(anchors))
    return line


def scoped_style(source_html, scope, id_prefix, additions, name):
    css = one(r"<style>(.*?)</style>", source_html, "style element in the " + name)
    header = ("/* %s, scoped to %s: written by 90_support/tools/sheet_to_course.py from the learner's sheet;\n"
              "   edit the sheet or the script, not this file */\n" % (name, scope))
    return header + scope_css(css, scope, id_prefix) + "\n\n/* ---- the course's additions ---- */\n" + additions.strip() + "\n"


# ---- 2 and 3. C15: the model-choice chart ------------------------------------------------------
C15_ADDITIONS = """
/* the dark theme takes the course's own ground and greys (course-dark.scss) instead of the sheet's green-grey ones,
   as C16 sits on the course's colours; the link and highlight colour and the family colours stay the sheet's (15 Dec 2026) */
.mip-standalone-c15, body.quarto-dark .mip-standalone-c15 { --page: #1a1620; --sheet: #1a1620; --ink: #e9eae6; --ink2: #c4c2c8; --muted: #9f9ba6;
  --line: #857f8f; --qbg: #231e29; --qborder: #9f9ba6; --leafbg: #1f1a25; --leafborder: #463f50;
  --codebg: #211c27; --code: #dedbe4; --rule: #37313f; }
.mip-standalone-c15 { container-type: inline-size; margin: 0.4rem 0 1.6rem; --hl: var(--link); --hlbg: color-mix(in srgb, var(--link) 18%, transparent); }
.mip-standalone-c15 .ms-sheet, .mip-standalone-c15 .ms-after { width: auto; max-width: none; margin: 0; padding: 22px 24px 24px; }
.mip-standalone-c15 h3, .mip-standalone-c15 h4 { border: 0; padding: 0; color: inherit; font-family: inherit; font-weight: 700; letter-spacing: normal; text-transform: none; }
.mip-standalone-c15 dt { font-weight: 400; }
.mip-standalone-c15 .anchorjs-link { display: none; }    /* the sheet has no hover anchors on its headings */
.mip-standalone-c15 .ms-leaf .ms-meta.ms-course { color: var(--ink2); }
.mip-standalone-c15 .ms-leaf .ms-meta.ms-course b { color: var(--ink); }
@container (max-width: 1240px) { .mip-standalone-c15 .ms-guide { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@container (max-width: 760px) { .mip-standalone-c15 .ms-guide { grid-template-columns: minmax(0, 1fr); } }

/* one row of panels, Start then A to F, that scrolls sideways in its own box; model-flow.js sets --fit to shrink it to the box */
.mip-standalone-c15 .ms-cols.ms-row { display: flex; align-items: flex-start; gap: calc(40px * var(--fit, 1)); overflow-x: auto; overscroll-behavior-x: contain; padding-bottom: 10px; }
.mip-standalone-c15 .ms-row > .ms-panel { flex: none; zoom: var(--fit, 1); }
.mip-standalone-c15 .ms-spine .ms-down { justify-self: start; width: 560px; }    /* a downward answer reacts to the pointer beside its arrow and words, not across the panel */

/* each panel letter is a link to its panel; a heading reached by a link stays clear of the site's header and the bar */
.mip-standalone-c15 .ms-panel h3 { scroll-margin-top: 130px; }
.mip-standalone-c15 a.ms-goto { color: var(--ink2); text-decoration: none; }
.mip-standalone-c15 a.ms-goto:hover .ms-badge, .mip-standalone-c15 a.ms-goto:focus-visible .ms-badge { background: var(--ink); color: var(--sheet); }
.mip-standalone-c15 a.ms-goto:hover b { text-decoration: underline; }

/* an answer under the pointer or the keyboard lights up, with its arrow and the box it leads to */
.mip-standalone-c15 .ms-exit:focus-visible, .mip-standalone-c15 .ms-down:focus-visible, .mip-standalone-c15 .ms-edge:focus-visible { outline: 2px solid var(--link); outline-offset: 2px; }
.mip-standalone-c15 .ms-exit.ms-on > span, .mip-standalone-c15 .ms-down.ms-on > span, .mip-standalone-c15 .ms-edge.ms-on > span { background: var(--hlbg); color: var(--ink); }
.mip-standalone-c15 .ms-spine .ms-exit.ms-on::after, .mip-standalone-c15 .ms-edge.ms-on::after { border-top: 3px solid var(--hl); margin-top: -0.75px; }
.mip-standalone-c15 .ms-spine .ms-exit.ms-on::before, .mip-standalone-c15 .ms-edge.ms-on::before { border-left-color: var(--hl); }
.mip-standalone-c15 .ms-spine .ms-down.ms-on::before { border-left: 3px solid var(--hl); margin-left: -0.75px; }
.mip-standalone-c15 .ms-spine .ms-down.ms-on::after { border-top-color: var(--hl); }
.mip-standalone-c15 .ms-node.ms-on, .mip-standalone-c15 .ms-goto.ms-on, .mip-standalone-c15 .ms-node.ms-flash { outline: 3px solid var(--hl); outline-offset: 3px; }
.mip-standalone-c15 .ms-panel h3.ms-on .ms-badge, .mip-standalone-c15 .ms-panel h3.ms-flash .ms-badge { background: var(--hl); border-color: var(--hl); color: var(--sheet); }
.mip-standalone-c15 .ms-panel h3.ms-flash { text-decoration: underline 3px var(--hl); text-underline-offset: 6px; }

/* the bar that stays in view above the row while the chart is on screen (model-flow.js adds it) */
.mip-standalone-c15 .ms-flowbar { position: sticky; top: 0; z-index: 3; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 -24px 12px; padding: 8px 24px; background: var(--sheet); border-bottom: 1px solid var(--rule); transition: top 0.2s ease-in-out; }
.mip-standalone-c15 .ms-flowbar button { font: inherit; font-size: 13px; line-height: 1.2; min-height: 32px; padding: 4px 10px; color: var(--ink); background: var(--sheet); border: 1.5px solid var(--qborder); border-radius: 0; cursor: pointer; }
.mip-standalone-c15 .ms-flowbar button:hover { border-color: var(--ink); }
.mip-standalone-c15 .ms-flowbar button:focus-visible { outline: 2px solid var(--link); outline-offset: 2px; }
.mip-standalone-c15 .ms-flowbar .ms-fit { margin-right: 10px; }
.mip-standalone-c15 .ms-flowbar .ms-go { min-width: 34px; font-weight: 700; }
.mip-standalone-c15 .ms-flowbar .ms-go[aria-current="true"] { background: var(--ink); border-color: var(--ink); color: var(--sheet); }
.mip-standalone-c15 .ms-flowbar .ms-go.ms-on { background: var(--hl); border-color: var(--hl); color: var(--sheet); }
.mip-standalone-c15 .ms-tip { margin: 0 0 6px; font-size: 12.5px; color: var(--ink2); }

/* moving the row: drag its background; when it is fitted, a click on a panel opens that panel at reading size */
.mip-standalone-c15.is-live .ms-cols.ms-row { cursor: grab; }
.mip-standalone-c15.is-live .ms-row .ms-node, .mip-standalone-c15.is-live .ms-row .ms-exit, .mip-standalone-c15.is-live .ms-row .ms-down, .mip-standalone-c15.is-live .ms-row .ms-edge, .mip-standalone-c15.is-live .ms-row h3, .mip-standalone-c15.is-live .ms-row .ms-lede { cursor: auto; }
.mip-standalone-c15.is-live.ms-fitted .ms-cols.ms-row { overflow-x: hidden; }
.mip-standalone-c15.is-live.ms-fitted .ms-row, .mip-standalone-c15.is-live.ms-fitted .ms-row * { cursor: zoom-in; }
.mip-standalone-c15.is-live.ms-dragging .ms-row, .mip-standalone-c15.is-live.ms-dragging .ms-row * { cursor: grabbing; user-select: none; }
@media print {
  .mip-standalone-c15 .ms-flowbar, .mip-standalone-c15 .ms-tip { display: none; }
  .mip-standalone-c15 .ms-cols.ms-row { flex-wrap: wrap; overflow: visible; --fit: 1 !important; }
}
"""


def c15(line):
    print("\n== C15: the model-choice chart")
    page = CHART_FILE.read_text(encoding="utf-8")
    links = yaml.safe_load(CHART_LINKS_FILE.read_text(encoding="utf-8"))["links"]
    chart = element_at(page, page.index('<main class="sheet" id="chart">'), "main")
    header = element_at(chart, chart.index("<header"), "header")
    sub = one(r'<p class="sub">(.*?)</p>', header, "subtitle of the chart")
    howto = element_at(header, header.index('<div class="howto"'), "div")
    cols = element_at(chart, chart.index('<div class="cols">'), "div")
    counts = {"questions": len(re.findall(r'class="node q"', cols)),
              "models": len(re.findall(r'class="node leaf ', cols)),
              "panels": len(re.findall(r'<section class="panel"', cols))}
    print("   found %(questions)d questions, %(models)d model boxes and %(panels)d panels" % counts)

    # each model box gets the modules that teach it, and the field-guide card with its maths
    guide_section = element_at(page, page.index('<section class="after" id="guide"'), "section")
    guide_sub = one(r'<p class="sub">(.*?)</p>', guide_section, "subtitle of the field guide")
    guide = element_at(guide_section, guide_section.index('<div class="guide">'), "div")
    titles = {}

    def card_id(m):
        title = text_of(m.group(3))
        titles[slug(title)] = title
        return '<article class="card%s" id="guide-%s">%s%s</h3>' % (m.group(1), slug(title), m.group(2), m.group(3))
    guide, n_cards = re.subn(r'<article class="card([^"]*)">(\s*<span class="cat">.*?</span>\s*<div class="body">\s*<h3>)(.*?)</h3>',
                             card_id, guide, flags=re.S)
    counts["guide_cards"] = n_cards
    print("   found %d field-guide cards" % n_cards)

    starts = [m.start() for m in re.finditer(r'<div class="node leaf ', cols)]
    for start in reversed(starts):
        leaf = element_at(cols, start, "div")
        body_at = leaf.index('<div class="body">')
        if "<div" in leaf[body_at + 1:]:
            stop("a model box holds a nested <div>; the course lines would go in the wrong place")
        model = slug(text_of(one(r'<span class="name">(.*?)</span>', leaf, "name in a model box")))
        if model not in links:
            stop("model %s has no entry in model_chart_links.yml" % model)
        extra = '<span class="meta course">%s</span>' % line(links[model])
        if links[model].get("guide"):
            g = links[model]["guide"]
            if g not in titles:
                stop("model %s points to field-guide card %s, which the chart does not have" % (model, g))
            extra += '<span class="meta course"><b>Maths:</b> <a href="#guide-%s">%s</a></span>' % (g, titles[g])
        cut = leaf.rindex("</div>", 0, len(leaf) - len("</div>"))
        cols = cols[:start] + leaf[:cut] + extra + leaf[cut:] + cols[start + len(leaf):]
    print("   added course lines to %d model boxes" % len(starts))

    cols, counts["letters"] = c15_row(cols)
    print("   placed the %d panels in one row (%s) and made %d panel letters links" % (
        counts["panels"], ", ".join(C15_ORDER), counts["letters"]))

    parts = {"sub": prefix_markup(sub, "c15-"), "howto": prefix_markup(howto, "c15-"),
             "chart": prefix_markup(cols, "c15-"), "guide_sub": prefix_markup(guide_sub, "c15-"),
             "guide": prefix_markup(guide, "c15-")}
    style = scoped_style(page, ".mip-standalone-c15", "c15-", C15_ADDITIONS, "The model-choice chart's styles")
    return parts, counts, style


def c15_row(cols):
    """The chart's two printed columns become one row of panels in the order of C15_ORDER, each panel
    marked with its letter (class p-<letter>), and every panel letter a reader can follow becomes a link
    to its panel, so that it works even without the page's script"""
    found = {}
    for m in re.finditer(r'(<!-- ==== [^\n]*?-->\s*)?<section class="panel" aria-labelledby="h-(\w+)">', cols):
        at = m.start() + len(m.group(1) or "")
        section = element_at(cols, at, "section")
        found[m.group(2)] = (m.group(1) or "", section, m.start(), at + len(section))
    if sorted(found) != sorted(C15_ORDER):
        stop("the chart's panels are %s, expected %s" % (sorted(found), sorted(C15_ORDER)))
    rest = cols
    for comment, section, a, b in sorted(found.values(), key=lambda v: -v[2]):
        rest = rest[:a] + rest[b:]
    if re.sub(r'<div class="cols?">|</div>|\s+', "", rest):
        stop("the chart holds something outside its panels; look before placing them in a row")

    def letter_link(m):
        tag, attrs, letter = m.group(1), m.group(2), m.group(3)
        if letter.lower() not in found:
            stop("the letter %s names no panel" % letter)
        return ('<a class="goto" href="#h-%s" title="Go to panel %s"%s><span class="badge">%s</span>'
                % (letter.lower(), letter, attrs, letter)), tag

    panels, letters = [], 0
    for key in C15_ORDER:
        comment, section, a, b = found[key]
        section = section.replace('<section class="panel"', '<section class="panel p-%s"' % key, 1)
        for m in reversed(list(re.finditer(r'<(div|span) class="goto"([^>]*)>\s*<span class="badge">(\w)</span>', section))):
            whole = element_at(section, m.start(), m.group(1))
            opening, tag = letter_link(m)
            section = (section[:m.start()] + opening + whole[m.end() - m.start():len(whole) - len("</%s>" % tag)]
                       + "</a>" + section[m.start() + len(whole):])
            letters += 1
        panels.append(comment + section)
    return '<div class="cols row">\n' + "\n\n".join(panels) + "\n</div>", letters


# ---- 4 to 6. C16: the theory map ---------------------------------------------------------------
C16_ADDITIONS = """
.mip-standalone-c16 { margin: 0.4rem 0 1.6rem; }
.mip-standalone-c16 .ms-sheet { max-width: none; margin: 0; padding: 22px 24px 26px; }
.mip-standalone-c16 h3, .mip-standalone-c16 h4 { border: 0; padding: 0; color: inherit; font-family: inherit; font-weight: 700; letter-spacing: normal; text-transform: none; }
.mip-standalone-c16 dt { font-weight: 400; }
.mip-standalone-c16 .anchorjs-link { display: none; }    /* the sheet has no hover anchors on its headings */
.mip-standalone-c16 .ms-band:first-child { margin-top: 0; }
.mip-standalone-c16 .ms-tl { cursor: pointer; }
.mip-standalone-c16 #c16-map { min-width: 1440px; }    /* the sheet's floor is 1500px; 1440px lets the whole map fit beside the sidebar on a 1920-pixel screen */
.mip-standalone-c16 .ms-card div.sourceCode { margin: 0 0 10px; }
.mip-standalone-c16 .ms-card div.sourceCode pre { margin: 0; }
"""


def c16(line):
    print("\n== C16: the theory map")
    page = MAP_FILE.read_text(encoding="utf-8")
    links = yaml.safe_load(MAP_LINKS_FILE.read_text(encoding="utf-8"))["forms"]
    sheet = element_at(page, page.index('<main class="sheet">'), "main")
    sub = one(r'<p class="sub">(.*?)</p>', sheet, "subtitle of the map")
    how = one(r'<p class="how">(.*?)</p>', sheet, "reading note of the map")
    drawing = element_at(sheet, sheet.index('<div class="scroll">'), "div")
    key = "\n".join(re.findall(r'<p class="key">.*?</p>', sheet, re.S))     # the legend, whole paragraphs
    if not key:
        stop("the map has no key")
    counts = {k: len(re.findall(r'<g class="nd %s[ "]' % c, drawing))
              for k, c in (("traits", "trait"), ("theories", "theory"), ("forms", "form"), ("services", "serv"))}
    counts["lines"] = len(re.findall(r'<path class="lk', drawing))
    print("   drawing: %(traits)d trait boxes, %(theories)d theories, %(forms)d forms, %(services)d services, "
          "%(lines)d lines" % counts)

    # the parts after the drawing, each under its own heading on the sheet
    heads = [(m.start(), m.end(), text_of(m.group(1))) for m in re.finditer(r'<h2 class="part">(.*?)</h2>', sheet)]
    parts = {}
    for k, (start, end, title) in enumerate(heads):
        stop_at = heads[k + 1][0] if k + 1 < len(heads) else sheet.rindex("</main>")
        part = sheet[end:stop_at].strip()
        notes = one(r'<p class="notes">(.*?)</p>', part, "note under " + title)
        parts[title] = {"notes": notes, "body": part[part.index("</p>") + 4:].strip()}
    expected = ["Definitions and use in restoration", "How a theory enters an optimisation model",
                "Worked examples in R", "Sources and limits"]
    if list(parts) != expected:
        stop("the map's parts are %s, not %s" % (list(parts), expected))

    definitions = parts[expected[0]]["body"]
    counts["blocks"] = len(re.findall(r'<section class="band"', definitions))
    counts["theory_cards"] = len(re.findall(r'<article class="card" id="', definitions))

    # each form box links to its card; each card names the modules that teach it
    forms = parts[expected[1]]["body"]
    boxes = re.findall(r'<g class="nd form[^"]*" data-key="(\w+)" tabindex="0">\s*<rect[^>]*/>\s*<text class="nm"[^>]*>([^<]+)</text>',
                       drawing)
    names = {htmllib.unescape(n): k for k, n in boxes}
    if sorted(k for k, _ in boxes) != sorted(links):
        stop("the form boxes %s do not match theory_map_links.yml %s" % (sorted(k for k, _ in boxes), sorted(links)))

    def form_card(m):
        title = text_of(m.group(1))
        if title not in names:
            stop("form card %r has no box in the drawing" % title)
        k = names[title]
        body = m.group(2) + '<p class="used course">%s</p>' % line(links[k])
        return '<article class="card" id="form-%s"><h3>%s</h3>%s</article>' % (k, m.group(1), body)
    forms, counts["form_cards"] = re.subn(r'<article class="card"><h3>(.*?)</h3>(.*?)</article>', form_card, forms, flags=re.S)

    for k, _ in boxes:
        at = drawing.index('data-key="%s" tabindex="0"' % k)
        start = drawing.rindex("<g ", 0, at)
        box = element_at(drawing, start, "g")
        linked = '<g class="tl" role="link" tabindex="0" data-href="#form-%s">%s</g>' % (k, box.replace(' tabindex="0"', "", 1))
        drawing = drawing[:start] + linked + drawing[start + len(box):]
    print("   linked %d form boxes to their cards, and the cards to the modules that teach them" % len(boxes))

    # Quarto's navigation script reads every <a> on a page as an HTML link and stops at an SVG one, so
    # the theory boxes' links become groups that theory-map.js makes jump (click, Enter or Space)
    drawing, n_links = re.subn(r'<a href="(#[\w-]+)" class="tl">(.*?)</a>',
                               r'<g class="tl" role="link" tabindex="0" data-href="\1">\2</g>', drawing, flags=re.S)
    if re.search(r"<a[\s>]", drawing):
        stop("a link inside the drawing is left as <a>")
    print("   turned %d theory links in the drawing into boxes that jump to their cards" % n_links)

    # the R examples: the page shows each piece of code as a course code block, and runs it
    examples = []
    for m in re.finditer(r'<article class="card"><h3>(.*?)</h3>(.*?)<pre><code>(.*?)</code></pre>(.*?)</article>',
                         parts[expected[2]]["body"], re.S):
        examples.append({"title": prefix_markup(m.group(1), "c16-"), "head": prefix_markup(m.group(2).strip(), "c16-"),
                         "code": htmllib.unescape(m.group(3)), "foot": prefix_markup(m.group(4).strip(), "c16-")})
    counts["examples"] = len(examples)
    print("   found %(blocks)d blocks with %(theory_cards)d theory cards, %(form_cards)d form cards and "
          "%(examples)d R examples" % counts)

    out = {"sub": prefix_markup(sub, "c16-"), "how": prefix_markup(how, "c16-"),
           "drawing": prefix_markup(drawing, "c16-"), "key": prefix_markup(key, "c16-"),
           "definitions": {"title": expected[0], "notes": prefix_markup(parts[expected[0]]["notes"], "c16-"),
                           "html": prefix_markup(definitions, "c16-")},
           "forms": {"title": expected[1], "notes": prefix_markup(parts[expected[1]]["notes"], "c16-"),
                     "html": prefix_markup(forms, "c16-")},
           "examples": {"title": expected[2], "notes": prefix_markup(parts[expected[2]]["notes"], "c16-"),
                        "items": examples},
           "sources": {"title": expected[3], "notes": prefix_markup(parts[expected[3]]["notes"], "c16-")}}
    style = scoped_style(page, ".mip-standalone-c16", "c16-", C16_ADDITIONS, "The theory map's styles")
    return out, counts, style


# ---- 9. checks ---------------------------------------------------------------------------------
def check(name, counts, expected, parts, id_prefix):
    for k, v in expected.items():
        if counts.get(k) != v:
            stop("%s: %s is %s, expected %s" % (name, k, counts.get(k), v))
    every = json.dumps(parts, ensure_ascii=False)
    for bad in ('id="theme"', "<script", "<button", "<h1", "<main"):
        if bad in every:
            stop("%s: %s is still in the parts" % (name, bad))
    ids = set(re.findall(r'(?<![\w-])id=\\?"([^"\\]+)', every))
    targets = set(re.findall(r'href=\\?"#([^"\\]+)', every))
    if any(not i.startswith(id_prefix) for i in ids):
        stop("%s: an id lacks the prefix %s" % (name, id_prefix))
    if targets - ids:
        stop("%s: links to %s lead nowhere" % (name, sorted(targets - ids)[:5]))
    classes = set(c for group in re.findall(r'class=\\?"([^"\\]+)', every) for c in group.split())
    if any(not c.startswith("ms-") for c in classes):
        stop("%s: a class lacks the prefix ms-" % name)
    print("   checks: every count as expected; %d ids, all prefixed; %d links within the sheet, all lead "
          "somewhere; %d class names, all prefixed" % (len(ids), len(targets), len(classes)))


# ---- 10. write ---------------------------------------------------------------------------------
def write(name, parts, counts, style, source):
    OUT_DATA.mkdir(parents=True, exist_ok=True)
    data = {"source": source.relative_to(COURSE.parent).as_posix(), "counts": counts}
    data.update(parts)
    json_file = OUT_DATA / ("%s_sheet.json" % name)
    css_file = OUT_CSS / ("sheet-%s.css" % name)
    json_file.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    css_file.write_text(style, encoding="utf-8", newline="\n")
    print("   wrote %s (%d characters) and %s (%d characters)" % (
        json_file.relative_to(COURSE).as_posix(), json_file.stat().st_size,
        css_file.relative_to(COURSE).as_posix(), css_file.stat().st_size))


if __name__ == "__main__":
    print("== sheet_to_course.py: the learner's sheets, inside the course")
    for f in (CHART_FILE, MAP_FILE, MODULES_FILE, CHART_LINKS_FILE, MAP_LINKS_FILE):
        if not f.exists():
            stop("missing input " + str(f))
    line = module_lines()
    parts15, counts15, style15 = c15(line)
    check("C15", counts15, C15_COUNTS, parts15, "c15-")
    parts16, counts16, style16 = c16(line)
    check("C16", counts16, C16_COUNTS, parts16, "c16-")
    write("c15", parts15, counts15, style15, CHART_FILE)
    write("c16", parts16, counts16, style16, MAP_FILE)
    print("\n== done: now render with --fresh, so that the C15 and C16 pages read the new parts")
