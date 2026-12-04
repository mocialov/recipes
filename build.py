#!/usr/bin/env python3
"""Split source-recipes.json into a small index plus one JSON file per recipe."""
import json, os, shutil

root = os.path.dirname(os.path.abspath(__file__))
src = json.load(open(os.path.join(root, "source-recipes.json"), encoding="utf-8"))
out = os.path.join(root, "data")
shutil.rmtree(out, ignore_errors=True)
os.makedirs(os.path.join(out, "r"))

index = []
for r in sorted(src, key=lambda r: r["title"].lower()):
    index.append({"id": r["id"], "t": r["title"]})
    keep = {k: r.get(k) for k in (
        "id", "title", "url", "servings", "image", "kid_friendly_image", "tidshack",
        "barnevennlig", "equipment", "ingredients", "other_instructions", "notes",
        "prep_day", "eat_day") if r.get(k)}
    with open(os.path.join(out, "r", "%d.json" % r["id"]), "w", encoding="utf-8") as f:
        json.dump(keep, f, ensure_ascii=False, separators=(",", ":"))

with open(os.path.join(out, "index.json"), "w", encoding="utf-8") as f:
    json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
print(len(index), "recipes")
