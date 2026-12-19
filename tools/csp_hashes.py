#!/usr/bin/env python3
"""Keep the CSP <meta> script hashes in sync with the inline <script>s.

Why: every page that has <meta http-equiv="Content-Security-Policy"> allows
its inline scripts only by 'sha256-...' hash. Change one character of a
script without updating the hash and the browser silently refuses to run it
(on 2026-12-19 this blanked relulfg.com).

Usage (from the repo root, Python 3.8+, no dependencies):
    python3 tools/csp_hashes.py --check          # exit 1 if any hash is wrong
    python3 tools/csp_hashes.py --fix            # rewrite the hashes in place
    python3 tools/csp_hashes.py --check a.html   # only these files
    python3 tools/csp_hashes.py --check --root DIR

How the hash is computed (same as browsers):
  * the exact raw text between the <script ...> start tag and its </script>
    end tag (no entity decoding, no trimming), found with the HTML tokenizer
    rules for script data, including the "<!-- <script>" escaped states;
  * after HTML input preprocessing: CRLF and lone CR become LF;
  * encoded as UTF-8, sha256, base64.
  Scripts with a src= attribute are not hashed (they are external). Scripts
  inside HTML comments or raw-text elements (<noscript>, <style>,
  <textarea>, <title>, ...) are not scripts and are ignored.

What --fix rewrites:
  Only the sha256 sources of script-src (and script-src-elem, if present).
  Everything else is kept byte for byte: other directives, 'self', hosts,
  nonces, 'strict-dynamic', sha384/sha512 sources. Stale sha256 hashes that
  no longer match any script are removed (unless they match the integrity=
  attribute of an external script). If a CSP has no script-src, one is added
  from default-src's sources plus the hashes, so behaviour is unchanged.

type="application/ld+json" (and other non-JavaScript types):
  Browsers never execute these, so CSP does not block them and a missing
  hash cannot break the page. We still include their hashes on --fix
  (harmless, and the rule "every inline <script> has a hash" is simpler and
  also covers importmap / speculationrules, which CSP *does* check). In
  --check a missing hash for such a script is only a warning.
"""
import argparse
import base64
import hashlib
import html
import os
import re
import sys

SKIP_DIRS = {".git", "node_modules", ".github", "vendor", "_site"}
# Raw-text / RCDATA elements: their content is not markup, so a "<script>"
# inside them is not a script. (<noscript> is raw text when scripting is on.)
RAW_TEXT = {"style", "textarea", "title", "xmp", "iframe", "noembed",
            "noframes", "noscript", "plaintext"}
JS_TYPES = {"", "module", "text/javascript", "application/javascript",
            "application/ecmascript", "text/ecmascript", "application/x-javascript",
            "text/x-javascript", "text/jscript", "text/livescript",
            "application/x-ecmascript", "text/x-ecmascript", "text/javascript1.0",
            "text/javascript1.1", "text/javascript1.2", "text/javascript1.3",
            "text/javascript1.4", "text/javascript1.5"}
# Not JavaScript but still subject to CSP inline checks.
CSP_CHECKED_NON_JS = {"importmap", "speculationrules"}

TAG_NAME = re.compile(r"<([A-Za-z][A-Za-z0-9-]*)")
ATTR = re.compile(r"""\s*([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?""")


def sha256_b64(text):
    return base64.b64encode(hashlib.sha256(text.encode("utf-8")).digest()).decode("ascii")


def parse_start_tag(src, i):
    """src[i] == '<'. Returns (name_lower, attrs_dict, end_index_after_gt, attr_spans)."""
    m = TAG_NAME.match(src, i)
    name = m.group(1).lower()
    j = m.end()
    attrs, spans = {}, {}
    n = len(src)
    while j < n:
        while j < n and src[j] in " \t\n\r\f/":
            j += 1
        if j >= n or src[j] == ">":
            break
        am = ATTR.match(src, j)
        if not am or am.end() == j:
            j += 1
            continue
        key = am.group(1).lower()
        if key not in attrs:  # first wins, like browsers
            for g in (2, 3, 4):
                if am.group(g) is not None:
                    attrs[key] = am.group(g)
                    spans[key] = (am.start(g), am.end(g))
                    break
            else:
                attrs[key] = ""
                spans[key] = None
        j = am.end()
    return name, attrs, min(j + 1, n), spans


def is_end_tag(src, i, name):
    """True if src[i:] starts with '</name' followed by whitespace, '/' or '>'."""
    k = i + 2 + len(name)
    return (src[i:i + 2] == "</" and src[i + 2:k].lower() == name
            and k < len(src) and src[k] in " \t\n\r\f/>")


def scan_script_data(src, start):
    """Return index of the '</script' that ends the script whose body starts at
    `start`, following the HTML tokenizer's script data (escaped / double
    escaped) states."""
    i, n = start, len(src)
    state = "data"
    while i < n:
        c = src[i]
        if state == "data":
            if src.startswith("<!--", i):
                state, i = "escaped", i + 4
                continue
            if c == "<" and is_end_tag(src, i, "script"):
                return i
        elif state == "escaped":
            if src.startswith("-->", i):
                state, i = "data", i + 3
                continue
            if c == "<" and is_end_tag(src, i, "script"):
                return i
            if c == "<" and src[i + 1:i + 7].lower() == "script" and i + 7 < n and src[i + 7] in " \t\n\r\f/>":
                state, i = "double", i + 7
                continue
        else:  # double escaped
            if src.startswith("-->", i):
                state, i = "data", i + 3
                continue
            if c == "<" and is_end_tag(src, i, "script"):
                state, i = "escaped", i + 8
                continue
        i += 1
    return n


def tokenize(src):
    """Yield ('script', attrs, body, line) and ('tag', name, attrs, spans, start, end)."""
    i, n = 0, len(src)
    while i < n:
        lt = src.find("<", i)
        if lt < 0:
            return
        if src.startswith("<!--", lt):
            end = src.find("-->", lt + 4)
            i = n if end < 0 else end + 3
            continue
        if src.startswith("<!", lt) or src.startswith("<?", lt) or src.startswith("</", lt):
            gt = src.find(">", lt)
            i = n if gt < 0 else gt + 1
            continue
        if not TAG_NAME.match(src, lt):
            i = lt + 1
            continue
        name, attrs, after, spans = parse_start_tag(src, lt)
        yield ("tag", name, attrs, spans, lt, after)
        if name == "script":
            end = scan_script_data(src, after)
            yield ("script", attrs, src[after:end], src.count("\n", 0, lt) + 1)
            gt = src.find(">", end)
            i = n if gt < 0 else gt + 1
        elif name in RAW_TEXT:
            m = re.compile(r"</%s[\s/>]" % name, re.I).search(src, after)
            i = n if not m else m.end()
        else:
            i = after


def script_kind(attrs):
    t = attrs.get("type", "").strip().lower()
    if t in JS_TYPES or t in CSP_CHECKED_NON_JS:
        return "exec"
    return "inert"  # e.g. application/ld+json, text/template: never run, CSP n/a


def analyse(path):
    raw = open(path, "rb").read()
    src = raw.decode("utf-8")
    csps, scripts, sri, handlers = [], [], set(), []
    for tok in tokenize(src):
        if tok[0] == "tag":
            _, name, attrs, spans, start, end = tok
            if name == "meta" and attrs.get("http-equiv", "").strip().lower() == "content-security-policy" \
                    and spans.get("content"):
                csps.append((spans["content"], html.unescape(attrs["content"]), src.count("\n", 0, start) + 1))
            if name == "script" and "src" in attrs:
                for tok_ in attrs.get("integrity", "").split():
                    if tok_.startswith("sha256-"):
                        sri.add(tok_[7:])
            for a in attrs:
                if a.startswith("on") and len(a) > 2:
                    handlers.append((src.count("\n", 0, start) + 1, name, a))
        else:
            _, attrs, body, line = tok
            if "src" in attrs:
                continue
            body = body.replace("\r\n", "\n").replace("\r", "\n")
            scripts.append({"line": line, "hash": sha256_b64(body), "kind": script_kind(attrs),
                            "type": attrs.get("type", ""), "len": len(body)})
    return src, csps, scripts, sri, handlers


def split_policy(policy):
    """Return list of [name, [sources]] preserving order."""
    out = []
    for part in policy.split(";"):
        toks = part.split()
        if toks:
            out.append([toks[0].lower(), toks[1:]])
    return out


def join_policy(dirs):
    return "; ".join(" ".join([d] + s) for d, s in dirs)


def is_sha256(s):
    return s.lower().startswith("'sha256-") and s.endswith("'")


def rel(path, root):
    return os.path.relpath(path, root)


def process(path, root, fix):
    """Return (errors, warnings, changed)."""
    errors, warns = [], []
    src, csps, scripts, sri, handlers = analyse(path)
    name = rel(path, root)
    if not csps:
        if scripts:
            warns.append("%s: no CSP <meta>; %d inline script(s) not checked" % (name, len(scripts)))
        return errors, warns, False
    for line, tag, attr in handlers:
        warns.append("%s:%d: inline handler %s= on <%s> is blocked by a hash-only CSP "
                     "(needs 'unsafe-hashes' or move it into a script)" % (name, line, attr, tag))
    wanted = ["'sha256-%s'" % s["hash"] for s in scripts]
    wanted = list(dict.fromkeys(wanted))  # dedupe, keep order
    new_src = src
    # Replace from the last CSP meta to the first so earlier spans stay valid.
    for (span, policy, mline) in reversed(csps):
        dirs = split_policy(policy)
        names = [d for d, _ in dirs]
        targets = [d for d in ("script-src", "script-src-elem") if d in names]
        if not targets:
            base = next((s for d, s in dirs if d == "default-src"), None)
            if base is None:
                continue  # no script restriction at all
            # scripts fall back to default-src
            targets = ["default-src"]
        for tname in targets:
            sources = next(s for d, s in dirs if d == tname)
            allowed = {s[8:-1] for s in sources if is_sha256(s)}
            has_unsafe_inline = "'unsafe-inline'" in [x.lower() for x in sources]
            for s in scripts:
                if s["hash"] in allowed:
                    continue
                msg = ("%s:%d: inline <script%s> (%d chars) is not allowed by the CSP on line %d "
                       "(%s); expected 'sha256-%s'" % (name, s["line"],
                       ' type="%s"' % s["type"] if s["type"] else "", s["len"], mline, tname, s["hash"]))
                if s["kind"] == "inert":
                    warns.append(msg + "  [non-executable type: harmless]")
                else:
                    errors.append(msg)
            live = {s["hash"] for s in scripts} | sri
            for h in sorted(allowed - live):
                warns.append("%s:%d: stale hash in %s matches no script: 'sha256-%s'" % (name, mline, tname, h))
            if has_unsafe_inline:
                warns.append("%s:%d: %s has 'unsafe-inline' next to hashes; browsers ignore it" % (name, mline, tname))
        if fix:
            out = []
            for d, s in dirs:
                if d in ("script-src", "script-src-elem"):
                    keep = [x for x in s if not is_sha256(x) or x[8:-1] in sri]
                    s = keep + [w for w in wanted if w not in keep]
                out.append([d, s])
            if not any(d in ("script-src", "script-src-elem") for d, _ in dirs):
                base = next(s for d, s in dirs if d == "default-src")
                keep = [x for x in base if not is_sha256(x)]
                idx = [d for d, _ in out].index("default-src") + 1
                out.insert(idx, ["script-src", keep + wanted])
            new_policy = join_policy(out)
            if new_policy != policy:
                # The policy only holds ASCII CSP tokens; escape what HTML needs.
                encoded = new_policy.replace("&", "&amp;").replace('"', "&quot;")
                new_src = new_src[:span[0]] + encoded + new_src[span[1]:]
    changed = new_src != src
    if fix and changed:
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(new_src)
    return errors, warns, changed


def find_html(root):
    for d, subdirs, files in os.walk(root):
        subdirs[:] = sorted(x for x in subdirs if x not in SKIP_DIRS)
        for f in sorted(files):
            if f.lower().endswith((".html", ".htm")):
                yield os.path.join(d, f)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--check", action="store_true", help="report problems, exit 1 if any script would be blocked")
    g.add_argument("--fix", action="store_true", help="rewrite script-src hashes in place")
    ap.add_argument("--root", default=".", help="repo root (default: current directory)")
    ap.add_argument("-q", "--quiet", action="store_true", help="hide warnings")
    ap.add_argument("files", nargs="*", help="HTML files (default: every .html under --root)")
    a = ap.parse_args(argv)
    root = os.path.abspath(a.root)
    files = [os.path.abspath(f) for f in a.files] or list(find_html(root))
    all_err, changed = [], []
    for p in files:
        try:
            errs, warns, ch = process(p, root, a.fix)
        except (UnicodeDecodeError, OSError) as e:
            all_err.append("%s: cannot read (%s)" % (rel(p, root), e))
            continue
        if not a.quiet and not a.fix:  # --fix prints warnings after re-verifying
            for w in warns:
                print("warning: " + w, file=sys.stderr)
        if a.fix:
            if ch:
                changed.append(rel(p, root))
                print("fixed: %s" % rel(p, root))
        else:
            all_err.extend(errs)
    if a.fix:
        # Re-verify after writing so --fix can never leave a broken page.
        for p in files:
            errs, warns, _ = process(p, root, False)
            all_err.extend(errs)
            if not a.quiet:
                for w in warns:
                    print("warning: " + w, file=sys.stderr)
        if all_err:
            print("\n".join("error: " + e for e in all_err), file=sys.stderr)
            return 1
        print("CSP hashes up to date (%d file(s) changed)" % len(changed))
        return 0
    if all_err:
        print("\n".join("error: " + e for e in all_err), file=sys.stderr)
        print("\nCSP check FAILED: these inline scripts would be blocked by the browser.\n"
              "Run:  python3 tools/csp_hashes.py --fix   then commit the result.", file=sys.stderr)
        return 1
    print("CSP check passed (%d HTML file(s))" % len(files))
    return 0


if __name__ == "__main__":
    sys.exit(main())
