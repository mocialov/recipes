#!/usr/bin/env python3
"""Turn source-recipes.json into seed/seed-N.sql files to paste into the Supabase SQL editor."""
import json, os, shutil

root = os.path.dirname(os.path.abspath(__file__))
src = json.load(open(os.path.join(root, "source-recipes.json"), encoding="utf-8"))
out = os.path.join(root, "seed")
shutil.rmtree(out, ignore_errors=True)
os.makedirs(out)

KEYS = ("id", "title", "url", "servings", "image", "kid_friendly_image", "tidshack",
        "barnevennlig", "equipment", "ingredients", "other_instructions", "notes",
        "prep_day", "eat_day")
LIMIT = 300_000  # bytes per file, to keep the SQL editor happy


def q(s):
    return "$j$" + s + "$j$"


files, rows, size = [], [], 0
for r in src:
    data = json.dumps({k: r[k] for k in KEYS if r.get(k)}, ensure_ascii=False, separators=(",", ":"))
    row = "(%d,%s,%s::jsonb)" % (r["id"], q(r["title"]), q(data))
    if rows and size + len(row) > LIMIT:
        files.append(rows); rows, size = [], 0
    rows.append(row); size += len(row.encode("utf-8"))
files.append(rows)

for i, rows in enumerate(files, 1):
    with open(os.path.join(out, "seed-%d.sql" % i), "w", encoding="utf-8") as f:
        f.write("insert into public.recipes (id, title, data) values\n" + ",\n".join(rows) +
                "\non conflict (id) do update set title = excluded.title, data = excluded.data;\n")
print(len(src), "recipes in", len(files), "files")
