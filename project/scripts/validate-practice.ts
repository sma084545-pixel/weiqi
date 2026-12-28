// Offline check of the compact import and its playable form. READ answers are
// independently recomputed by scripts/check-reading.py.
import assert from 'node:assert/strict';
import raw from '../content/practice/records.json';
import type { Coord, GameState, Position, Puzzle, TreeNode } from '../src/core/content.generated';
import { applyPass, tryMove } from '../src/core/rules';
import { validateContent } from '../src/core/validation';
import { inspectPuzzle, PUZZLE_CATALOG } from '../src/features/puzzle-runner/catalog';
import { initialPuzzleState } from '../src/features/puzzle-runner/grading';
import { practiceCatalog } from '../src/features/puzzle-runner/practice';
import type { PracticeRecord } from '../src/features/puzzle-runner/practiceTypes';

const records: PracticeRecord[] = raw;
const items = practiceCatalog();
const ids = new Set(PUZZLE_CATALOG.map((item) => item.puzzle.id));
const positions = new Map<string, string>();
const totals = { trees: 0, drills: 0, solutions: 0, refutations: 0, replayedMoves: 0, passes: 0 };
const levels: Record<string, number> = {},
  topics: Record<string, number> = {},
  collections: Record<string, number> = {};
const count = (table: Record<string, number>, key: string) => {
  table[key] = (table[key] ?? 0) + 1;
};
const text = (value: string) => value.trim().length > 0 && !value.includes('undefined');
const encode = ({ col, row }: Coord) => String.fromCharCode(97 + col, 97 + row);

function points(value: string) {
  assert.match(value, /^(?:[a-s]{2})+$/);
  const codes = value.match(/../g)!;
  assert.equal(new Set(codes).size, codes.length, 'repeated setup or answer point');
  return codes.sort();
}

// Ignore rotations, reflections and the order in which stones were listed.
function signature({ stones, size, toPlay }: Position) {
  const keys: string[] = [];
  for (const flip of [true, false]) {
    let board = stones.map(({ col, row, color }) => ({ col: flip ? size - 1 - col : col, row, color }));
    for (let turn = 0; turn < 4; turn++) {
      keys.push(
        board
          .map((s) => s.color + encode(s))
          .sort()
          .join(''),
      );
      board = board.map(({ col, row, color }) => ({ col: size - 1 - row, row: col, color }));
    }
  }
  return size + toPlay + keys.sort()[0];
}

function checkDiagram(puzzle: Puzzle, record: PracticeRecord) {
  const {
    initialPosition: position,
    conditions: { viewport },
  } = puzzle;
  assert.equal(position.size, 19);
  assert.equal(position.toPlay, 'B');
  assert.equal(position.historyPolicy, 'fresh-setup');
  assert.equal(position.history, null);
  for (const color of ['B', 'W']) {
    const stones = position.stones
      .filter((s) => s.color === color)
      .map(encode)
      .sort();
    assert.deepEqual(stones, points(color === 'B' ? record.black : record.white));
  }
  const key = signature(position);
  assert(!positions.has(key), 'same diagram as ' + positions.get(key));
  positions.set(key, record.id);

  assert(viewport, 'missing crop');
  const { rowStart, rowEnd, colStart, colEnd } = viewport;
  assert(rowStart >= 0 && colStart >= 0 && rowEnd < position.size && colEnd < position.size);
  assert.equal(rowEnd - rowStart, colEnd - colStart, 'crop must be square');
  const within = (p: Coord) => p.row >= rowStart && p.row <= rowEnd && p.col >= colStart && p.col <= colEnd;
  assert(position.stones.every(within), 'stone outside crop');
  const markers = puzzle.targetMarkers.flatMap((m) => m.points);
  assert.deepEqual(markers.map(encode), record.target ? [record.target] : []);
  for (const marker of puzzle.targetMarkers) {
    assert(
      marker.points.every(
        (p) => within(p) && position.stones.some((s) => s.color === marker.owner && encode(s) === encode(p)),
      ),
      'incorrect target',
    );
  }
  if (puzzle.answer.type === 'move-tree') {
    for (const node of puzzle.answer.nodes) {
      if (node.move?.type === 'place') assert(within(node.move.at), 'move outside crop: ' + node.nodeId);
    }
  } else {
    for (const code of points(record.points!)) {
      const coord = { col: code.charCodeAt(0) - 97, row: code.charCodeAt(1) - 97 };
      assert(within(coord) && !position.stones.some((s) => encode(s) === code), 'invalid answer point ' + code);
    }
  }
}

function replay(puzzle: Puzzle, record: PracticeRecord, start: GameState) {
  const { answer, coveredBranches } = puzzle;
  if (record.id.startsWith('READ-')) {
    assert(record.points && !record.lines && !record.wrong);
    const expected = points(record.points);
    if (record.topic === '数气') {
      assert(answer.type === 'number' && answer.value === expected.length);
    } else {
      assert(answer.type === 'point-set');
      assert.deepEqual(answer.points.map(encode).sort(), expected);
    }
    totals.drills++;
    return;
  }
  assert(answer.type === 'move-tree' && !record.points);
  assert.equal(answer.uncoveredPolicy, 'unknown');
  assert.equal(answer.uniquenessClaim, false);
  assert(record.lines?.length, 'no solution');
  const right = new Set(record.lines),
    wrong = new Set(record.wrong ?? []);
  assert.equal(right.size, record.lines.length);
  assert.equal(wrong.size, record.wrong?.length ?? 0);
  assert.equal(coveredBranches.length, right.size + wrong.size);
  const nodes = new Map(answer.nodes.map((n) => [n.nodeId, n]));
  const paths = new Set(coveredBranches.map((path) => JSON.stringify(path)));
  const seen = new Set<string>();
  const badFirstMoves = new Set([...wrong].map((line) => line.slice(0, 2)));
  assert(
    [...right].every((line) => !badFirstMoves.has(line.slice(0, 2))),
    'conflicting verdicts for first move',
  );

  // The runner shares common prefixes. Traverse each edge once from its
  // immutable parent state, matching every complete path and outcome.
  function visit(node: TreeNode, game: GameState, line: string, path: string[]) {
    assert(!seen.has(node.nodeId), 'reused node ' + node.nodeId);
    seen.add(node.nodeId);
    if (!node.children.length) {
      assert(paths.delete(JSON.stringify(path)), 'leaf not covered: ' + line);
      assert(node.explanation.trim() && node.evidence.length);
      if (node.outcome === 'success') {
        assert(right.delete(line), 'unexpected solution ' + line);
        totals.solutions++;
      } else {
        assert.equal(node.outcome, 'failure');
        assert(wrong.delete(line), 'unexpected refutation ' + line);
        totals.refutations++;
      }
      return;
    }
    // XT marks a wrong black move as failure, followed by one recorded white reply.
    assert.equal(node.outcome, badFirstMoves.has(line) ? 'failure' : 'continue', line);
    const siblings = new Set<string>();
    for (const childId of node.children) {
      const child = nodes.get(childId),
        move = child?.move;
      assert(child && move && move.type !== 'resign');
      assert.equal(move.color, game.toPlay);
      const code = move.type === 'pass' ? '--' : encode(move.at);
      assert(!siblings.has(code), 'duplicate move at ' + line + code);
      siblings.add(code);
      const trial = move.type === 'pass' ? applyPass(game, move.color) : tryMove(game, move);
      if (!trial.ok) throw new Error(line + code + ': ' + trial.error.code);
      totals.replayedMoves++;
      if (move.type === 'pass') totals.passes++;
      visit(child, trial.value.nextState, line + code, [...path, childId]);
    }
  }
  visit(nodes.get(answer.rootNodeId)!, start, '', [answer.rootNodeId]);
  assert.equal(seen.size, nodes.size);
  assert.equal(right.size + wrong.size + paths.size, 0, 'missing lines or incorrect coverage');
  totals.trees++;
}

assert.equal(records.length, items.length);
for (const { puzzle } of PUZZLE_CATALOG) positions.set(signature(puzzle.initialPosition), puzzle.id);
for (const [index, item] of items.entries()) {
  const record = records[index];
  const { puzzle, practice } = item;
  try {
    assert.equal(record.id, puzzle.id);
    assert.match(record.id, /^(?:(?:GGG|READ)-[EIH]|XT-[BIA])\d{3}$/);
    assert(!ids.has(record.id), 'duplicate ID');
    ids.add(record.id);
    const result = validateContent(puzzle);
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    assert.equal(item.status, 'available');
    assert.equal(inspectPuzzle(puzzle)?.status, 'available');
    assert(practice && Number.isInteger(practice.level) && practice.level >= 1 && practice.level <= 5);
    assert.equal(practice.topic, record.topic);
    assert.equal(item.title, record.title);
    assert.deepEqual(practice.lines, record.lines ?? []);
    assert.deepEqual(practice.tags, record.tags);
    assert(practice.tags.length && new Set(practice.tags).size === practice.tags.length);
    assert(
      [
        item.title,
        puzzle.prompt,
        puzzle.difficulty.rationale,
        practice.topic,
        practice.source,
        ...practice.tags,
        ...puzzle.hints,
      ].every(text),
    );
    for (const source of puzzle.sources) {
      assert(
        source.type === 'adapted' && source.url && text(source.url) && text(source.title) && text(source.note),
      );
      assert.equal(new URL(source.url).protocol, 'https:');
      assert.match(source.note, /https:\/\/creativecommons\.org\/licenses\//);
    }
    checkDiagram(puzzle, record);
    const start = initialPuzzleState(puzzle);
    if (!start.ok) throw new Error(start.error.code);
    replay(puzzle, record, start.value);
    count(levels, String(practice.level));
    count(topics, practice.topic);
    count(collections, practice.source);
  } catch (error) {
    console.error('Validation failed for ' + record.id);
    throw error;
  }
}
assert.equal(Object.keys(levels).length, 5);
assert.equal(totals.drills, 60);
assert.equal(totals.trees, 563);
console.log(
  JSON.stringify(
    { formal: PUZZLE_CATALOG.length, practice: items.length, ...totals, levels, topics, collections },
    null,
    2,
  ),
);
