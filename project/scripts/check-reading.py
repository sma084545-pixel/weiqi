"""Cross-check the READ exercises with exhaustive one-ply play, independent of the TS engine."""

import json
import re
from collections import Counter
from pathlib import Path


BOARD = {(x, y) for x in range(19) for y in range(19)}
NEIGHBORS = {
    (x, y): {(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)} & BOARD
    for x, y in BOARD
}


def decode(text):
    if not re.fullmatch(r"(?:[a-s]{2})+", text):
        raise ValueError(f"Invalid SGF coordinates: {text}")
    points = {(ord(x) - 97, ord(y) - 97) for x, y in zip(text[::2], text[1::2])}
    if len(points) * 2 != len(text):
        raise ValueError(f"Repeated point: {text}")
    return points


def label(point):
    x, y = point
    return "ABCDEFGHJKLMNOPQRST"[x] + str(19 - y)


def neighbors(stones):
    return set().union(*(NEIGHBORS[p] for p in stones))


def chain(stones, start):
    if start not in stones:
        raise ValueError(f"No stone at {label(start)}")
    seen = {start}
    todo = [start]
    while todo:
        for other in (NEIGHBORS[todo.pop()] & stones) - seen:
            seen.add(other)
            todo.append(other)
    return seen


def groups(stones):
    remaining = stones.copy()
    while remaining:
        group = chain(stones, next(iter(remaining)))
        yield group
        remaining -= group


def solve(record, counts):
    black, white = decode(record["black"]), decode(record["white"])
    empty = BOARD - black - white
    own, enemy = list(groups(black)), list(groups(white))
    if black & white or not all(neighbors(g) & empty for g in own + enemy):
        raise ValueError("Invalid setup")
    task = record["topic"]
    if task in ("数气", "找气"):
        target, = decode(record["target"])
        if not record["title"].startswith(label(target) + " "):
            raise ValueError("Title and marker disagree")
        return neighbors(chain(black, target)) & empty

    result = set()
    for point in empty:
        counts["tried"] += 1
        # Black plays first in a fresh setup. Remove captures before checking suicide.
        after_black, after_white = black | {point}, white.copy()
        for group in enemy:
            if not (neighbors(group) - after_black - white):
                after_white -= group
        connected = chain(after_black, point)
        after_empty = BOARD - after_black - after_white
        if not neighbors(connected) & after_empty:
            continue
        counts["legal"] += 1
        if task == "提子":
            qualifies = bool(white - after_white)
        elif task == "连接":
            qualifies = sum(bool(g & connected) for g in own) >= 2
        elif task == "打吃":
            qualifies = any(
                g <= after_white and len(neighbors(g) & empty) == 2
                and len(neighbors(g) & after_empty) == 1 for g in enemy
            )
        else:
            raise ValueError(f"Unknown reading task {task}")
        if qualifies:
            result.add(point)
    return result


def main():
    data = Path(__file__).resolve().parents[1] / "content/practice/records.json"
    records = [r for r in json.loads(data.read_text(encoding="utf8")) if r["id"].startswith("READ-")]
    topics = Counter(r["topic"] for r in records)
    if topics != dict.fromkeys(("数气", "找气", "提子", "连接", "打吃"), 12):
        raise SystemExit(f"Unexpected reading set: {topics}")
    if len({r["id"] for r in records}) != len(records):
        raise SystemExit("Duplicate READ id")
    counts = Counter()
    for record in records:
        try:
            actual = solve(record, counts)
            stored = decode(record["points"])
        except (KeyError, ValueError) as error:
            raise SystemExit(f"{record['id']}: {error}") from error
        if actual != stored:
            missing = sorted(map(label, actual - stored))
            extra = sorted(map(label, stored - actual))
            raise SystemExit(f"{record['id']}: missing {missing}, extra {extra}")
    print(f"READ checks passed: {len(records)} records, {dict(topics)}, {dict(counts)}")


if __name__ == "__main__":
    main()
