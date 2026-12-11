"""
=================================================================================================
chart_to_yaml.py — module C15: the model-choice chart of 26 November 2026, as data
=================================================================================================
AIM      Turn the standalone chart "Which optimisation model should I build?" into data that the
         C15 figure can walk: its questions and the answers that lead on, the 37 model boxes, the
         six panels, the field guide and the references. The chart is the learner's checked work,
         so its words are kept as they are; only the layout is dropped
CONTEXT  The chart lives outside the course, in ../97_Model_choice_chart/ (page, PDF, PNG and a
         literature note). This script only reads it. The course adds, by hand and in a separate
         file (90_support/data/model_chart_links.yml), which field-guide card and which course
         modules go with each model
WORKFLOW 1. read the page   2. the start section (a spine of questions)   3. the six panels (trees
         of questions)   4. the model boxes   5. the field guide   6. the references   7. checks
         8. write 90_support/data/model_chart.yml   9. the figure's payload
INPUTS   ../97_Model_choice_chart/model-choice-chart.html; 90_support/data/model_chart_links.yml;
         90_support/data/modules.yml
OUTPUTS  90_support/data/model_chart.yml; 90_support/data/sim/model_chart.json (what the C15 page
         hands its figure, and the tests read)
USAGE    python 90_support/tools/chart_to_yaml.py        (from the course folder; a second or two)
READING  Text that keeps links or formatting is stored as small HTML: only a, b, i, sub, sup and
         br survive, and a link keeps only an http(s) address
=================================================================================================
"""
import re
import sys
from pathlib import Path

import yaml
from bs4 import BeautifulSoup, NavigableString, Tag

SOURCE = Path("..") / "97_Model_choice_chart" / "model-choice-chart.html"
OUTPUT = Path("90_support") / "data" / "model_chart.yml"
KEEP = {"a", "b", "i", "sub", "sup", "br"}
CATEGORIES = {"cat-not": "Not optimisation", "cat-amt": "Amounts only", "cat-int": "Whole numbers", "cat-unc": "Uncertain numbers",
              "cat-stg": "Decisions in stages", "cat-goal": "Several goals", "cat-sim": "Simulator only", "cat-tac": "Tactics"}


# ---- helpers --------------------------------------------------------------------------------------

def clean(tag):
    """The inside of a tag as small, safe HTML (KEEP tags only; links keep an http(s) href)."""
    out = []
    for node in tag.children:
        if isinstance(node, NavigableString):
            out.append(str(node).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))
        elif isinstance(node, Tag):
            inner = clean(node)
            if node.name == "br":
                out.append("<br>")
            elif node.name == "a":
                href = node.get("href", "")
                out.append('<a href="%s">%s</a>' % (href, inner) if re.match(r"^https?://", href) else inner)
            elif node.name in KEEP:
                out.append("<%s>%s</%s>" % (node.name, inner, node.name))
            else:
                out.append(inner)
    return re.sub(r"\s+", " ", "".join(out)).strip()


def words(tag):
    return re.sub(r"\s+", " ", tag.get_text(" ", strip=True)).strip()


def slug(text):
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", text.lower())).strip("-")


def answer_of(edge_div):
    """An answer's short form (its bold words) and its full wording."""
    span = edge_div.find("span")
    b = span.find("b")
    short = words(b).rstrip(":;") if b else ""
    return {"short": short, "answer": words(span)}


# ---- 1. read the page -------------------------------------------------------------------------------
print("==== 1. read", SOURCE)
if not SOURCE.exists():
    sys.exit("FAIL-FAST: the chart's page is not at " + str(SOURCE))
soup = BeautifulSoup(SOURCE.read_text(encoding="utf-8"), "html.parser")

questions, models, panels = [], [], []
counter = {"start": 0}


def new_question(node, panel):
    counter[panel] = counter.get(panel, 0) + 1
    q = {"id": "q-%s-%d" % (panel.lower(), counter[panel]), "panel": panel, "text": words(node.find("b")),
         "hint": words(node.find("span", class_="hint")) if node.find("span", class_="hint") else "", "answers": []}
    questions.append(q)
    return q


def model_of(leaf, panel):
    cat_class = next(c for c in leaf.get("class", []) if c.startswith("cat-"))
    body = leaf.find("div", class_="body")
    name = words(body.find("span", class_="name"))
    what = body.find("span", class_="what")
    code = body.find("code")
    meta = body.find("span", class_="meta")
    packages, reads, tools = [], [], []
    current = None
    if meta:
        for node in meta.children:
            if isinstance(node, Tag) and node.name == "b":
                current = words(node).rstrip(":").lower()
                continue
            if isinstance(node, Tag) and node.name == "a":
                href = node.get("href", "")
                item = {"label": words(node), "href": href}
                (packages if "cran.r-project.org" in href else reads).append(item)
            elif isinstance(node, NavigableString):
                t = re.sub(r"\s+", " ", str(node)).strip(" .,;")
                if t and current in ("r", "tools") and not re.fullmatch(r"(and|,)", t):
                    tools.append(t)
    m = {"id": slug(name), "name": name, "panel": panel, "category": CATEGORIES[cat_class], "category_class": cat_class,
         "what": clean(what) if what else "", "summary": "", "code": code.get_text() if code else "",
         "packages": packages, "reads": reads, "tools": tools}
    plain = re.sub(r"<[^>]+>", "", m["what"])
    m["summary"] = re.split(r"(?<=[.!?])\s", plain, maxsplit=1)[0]
    if any(x["id"] == m["id"] for x in models):
        sys.exit("FAIL-FAST: two models named " + name)
    models.append(m)
    return m["id"]


def goto_of(div):
    return {"panel": words(div.find("span", class_="badge")), "label": words(div).split(" ", 1)[1] if " " in words(div) else ""}


def target_of(node, panel):
    cls = node.get("class", [])
    if "tree" in cls:
        return {"question": parse_tree(node, panel)}
    if "leaf" in cls:
        return {"model": model_of(node, panel)}
    if "goto" in cls:
        return {"goto": goto_of(node)}
    if "end" in cls:                                   # the spine ends in a jump to a panel
        return {"goto": goto_of(node.find(class_="goto"))}
    sys.exit("FAIL-FAST: an answer leads to something unknown: " + " ".join(cls))


def parse_tree(tree, panel):
    node = tree.find("div", class_="node", recursive=False)
    q = new_question(node, panel)
    kids = tree.find("div", class_="kids", recursive=False)
    for kid in kids.find_all("div", class_="kid", recursive=False):
        edge = kid.find("div", class_="edge", recursive=False)
        child = next(c for c in kid.find_all("div", recursive=False) if c is not edge)
        q["answers"].append(dict(answer_of(edge), to=target_of(child, panel)))
    return q["id"]


# ---- 2. the start section: a spine of questions ---------------------------------------------------------
print("==== 2. the start section")
start = soup.find("section", attrs={"aria-labelledby": "h-start"})
spine = [c for c in start.find("div", class_="spine").children if isinstance(c, Tag)]
first_id = None
pending = None                                         # an answer waiting for what it leads to
current = None
for el in spine:
    cls = el.get("class", [])
    if "q" in cls:
        q = new_question(el, "start")
        if first_id is None:
            first_id = q["id"]
        if pending is not None:
            pending["to"] = {"question": q["id"]}
            pending = None
        current = q
    elif "exit" in cls or "down" in cls:
        pending = answer_of(el)
        current["answers"].append(pending)
    elif pending is not None:
        pending["to"] = target_of(el, "start")
        pending = None
start_note = [words(p) for p in start.find_all("p")][1:]      # after the first lede: the pointer to panel F
start_lede = clean(start.find("p", class_="lede"))            # the paragraph that opens "Start here", kept as small HTML
print("  questions", len(questions), "; models", len(models))

# ---- 3. the six panels -----------------------------------------------------------------------------------
print("==== 3. the panels")
for h2 in soup.find_all("h2", id=re.compile(r"^h-[a-f]$")):
    sec = h2.find_parent("section")
    badge = words(h2.find("span", class_="badge"))
    title = words(h2)[len(badge):].strip()
    lede = sec.find("p", class_="lede")
    root = sec.find("div", class_="tree", recursive=False)
    entry = parse_tree(root, badge) if root else None
    after = [target_of(g, badge) for g in sec.find_all("div", class_="goto", recursive=False)]
    panels.append({"id": badge, "title": title, "lede": clean(lede) if lede else "", "entry": entry, "after": after})
    print("  panel", badge, ":", title[:50], "; entry", entry)

# goto targets: a panel's entry question, or a model whose name starts with the label
by_panel = {p["id"]: p["entry"] for p in panels}
short = {}                                             # a panel's short name: the first label that points to it
for q in questions:
    for a in q["answers"]:
        g = a["to"].get("goto")
        if g:
            hit = [m["id"] for m in models if g["label"] and m["name"].lower().startswith(g["label"].lower()) and m["panel"] == g["panel"]]
            a["to"] = {"model": hit[0]} if hit else {"question": by_panel[g["panel"]], "panel": g["panel"]}
            if not hit and g["label"] and g["panel"] not in short:
                short[g["panel"]] = g["label"]

# the figure shows this name on the panel; a panel nothing points to by label keeps its title
for p in panels:
    p["short"] = short.get(p["id"], p["title"])

# ---- 4. the field guide -----------------------------------------------------------------------------------
print("==== 4. the field guide")
guide = []
for card in soup.find("section", id="guide").find_all("article", class_="card"):
    cat_class = next(c for c in card.get("class", []) if c.startswith("cat-"))
    body = card.find("div", class_="body")
    entry = {"id": slug(words(body.find("h3"))), "title": words(body.find("h3")), "category": CATEGORIES[cat_class], "parts": []}
    for p in body.find_all("p", recursive=False):
        cls = p.get("class") or []
        if "math" in cls:
            entry["parts"].append({"kind": "math", "html": clean(p)})
        elif "aloud" in cls:
            entry["parts"].append({"kind": "aloud", "text": re.sub(r"^Say it aloud\.\s*", "", words(p))})
        elif "read" in cls:
            entry["parts"].append({"kind": "read", "html": re.sub(r"^<b>Read:</b>\s*", "", clean(p))})
        else:
            b = p.find("b")
            head = words(b).rstrip(".") if b else ""
            html = clean(p)
            if b:
                html = re.sub(r"^<b>[^<]*</b>\s*", "", html)
            entry["parts"].append({"kind": "text", "head": head, "html": html})
    guide.append(entry)
print("  cards", len(guide))

# ---- 5. the references ---------------------------------------------------------------------------------------
references = [clean(li) for li in soup.find("ol", class_="refs").find_all("li")]
print("==== 5. references", len(references))

# ---- 6. checks --------------------------------------------------------------------------------------------------
print("==== 6. checks")
ids = {q["id"] for q in questions}
mids = {m["id"] for m in models}
for q in questions:
    for a in q["answers"]:
        t = a.get("to")
        if not t or ("question" not in t and "model" not in t):
            sys.exit("FAIL-FAST: an answer of " + q["id"] + " leads nowhere")
        if "question" in t and t["question"] not in ids:
            sys.exit("FAIL-FAST: unknown question " + t["question"])
        if "model" in t and t["model"] not in mids:
            sys.exit("FAIL-FAST: unknown model " + t["model"])
print("  every answer leads to a question or a model;", len(questions), "questions,", len(models), "models,", len(panels), "panels")

# ---- 7. write --------------------------------------------------------------------------------------------------
out = {"source": "../97_Model_choice_chart/model-choice-chart.html (26 November 2026)", "start": first_id, "start_note": start_note, "start_lede": start_lede,
       "panels": panels, "questions": questions, "models": models, "guide": guide, "references": references}
OUTPUT.write_text(yaml.safe_dump(out, allow_unicode=True, sort_keys=False, width=1000), encoding="utf-8")
print("==== 7. wrote", OUTPUT)

# ---- 9. the figure's payload: the chart, the course's links, and the modules they name ---------------------
LINKS = Path("90_support") / "data" / "model_chart_links.yml"
if LINKS.exists():
    import json
    extra = yaml.safe_load(LINKS.read_text(encoding="utf-8"))
    mods = yaml.safe_load((Path("90_support") / "data" / "modules.yml").read_text(encoding="utf-8"))
    mods = mods if isinstance(mods, list) else mods.get("modules", [])
    named = {x["id"]: x for x in mods if isinstance(x, dict) and "id" in x}
    wanted = sorted({i for l in extra["links"].values() for i in (l.get("taught") or []) + (l.get("closest") or [])})
    missing = [i for i in wanted if i not in named]
    if missing:
        sys.exit("FAIL-FAST: the links name modules that do not exist: " + ", ".join(missing))
    no_link = [m["id"] for m in models if m["id"] not in extra["links"]]
    if no_link:
        sys.exit("FAIL-FAST: models with no entry in " + str(LINKS) + ": " + ", ".join(no_link))
    payload = {k: out[k] for k in ("start", "start_note", "start_lede", "panels", "questions", "models", "guide")}
    payload["links"] = extra["links"]
    payload["examples"] = extra.get("examples", [])
    payload["modules"] = {i: {"label": i.upper(), "title": named[i]["title"], "href": "../" + named[i]["href"]} for i in wanted}
    target = Path("90_support") / "data" / "sim" / "model_chart.json"
    target.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("==== 9. wrote", target, "(", len(wanted), "modules linked )")
