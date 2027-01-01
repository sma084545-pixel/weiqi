import { hasFocus } from './focusLessons';
import type { Puzzle } from '../../core/content.generated';
import { PUZZLE_CATEGORIES, type CatalogItem } from './catalog';
import { currentAttempt, isDue, mistakeFor, type PuzzleProgress } from './progress';

export const levels = ['全部难度', '入门', '基础', '进阶', '提高', '高阶'];
export const levelTips = [
  '从规则辨认到复杂变化',
  '规则辨认与一步死活',
  '基础战术与两步计算',
  '多步死活与每周初阶题',
  '每周中阶题',
  '每周高阶题',
];
export const answers: Record<Puzzle['answer']['type'], string> = {
  'move-tree': '棋盘落子',
  number: '填写数字',
  'point-set': '选点',
  'reason-choice': '选择理由',
  'region-labels': '区域标记',
  'open-text': '开放回答',
};
const topics: Record<string, string[]> = {
  LIB: ['数气', '找气', '数气', '找气', '数气'],
  CAP: ['提子', '提子', '提子', '提子', '提子'],
  CON: ['连接', '连接', '逃子', '连接', '连接'],
  LIFE: ['做活', '眼形', '做活', '做活', '眼形'],
  AREA: Array(5).fill('终局'),
  DISC: Array(5).fill('讨论'),
};
const related = [
  ['做活', '活棋', '做眼', '救活', 'live'],
  ['杀棋', '破眼', '杀死', 'kill'],
  ['死活', 'tsumego', '生死'],
  ['对杀', '攻杀', 'semeai'],
  ['征子', '引征', 'ladder'],
  ['手筋', 'tesuji'],
  ['提子', '吃子', '吃棋', 'capture'],
  ['打吃', '叫吃', 'atari'],
  ['劫争', '打劫', 'ko'],
  ['连接', '连结', '接上'],
  ['切断', '分断', '断点'],
  ['面积', '围地', '数子', '终局'],
  ['倒扑', '倒撲', 'snapback'],
  ['角部', '角上', '角落'],
];
const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[·_\-—.，,、\s]/g, '');
export const defaults = {
  text: '',
  level: 0,
  topic: '',
  tag: '',
  source: '',
  progress: '',
  size: '',
  answer: '',
  category: '',
  order: '',
  review: '',
  focus: false,
};
export type Filters = typeof defaults;
export function describe(item: CatalogItem) {
  const { puzzle: p, practice: a } = item;
  const source = a?.source ?? (item.message === '当前设备发布的题目' ? '本机发布' : '社团原题');
  const topic =
    a?.topic ??
    (source === '社团原题' ? topics[p.category]?.[Number(p.id.split('-')[1]) - 1] : undefined) ??
    PUZZLE_CATEGORIES[p.category];
  const level = a?.level ?? { beginner: 1, elementary: 2, 'optional-challenge': 3 }[p.difficulty.level];
  const steps = (a?.lines[0]?.length ?? 0) / 2;
  const read = steps === 1 ? '一步 一手' : steps > 1 ? '多步 多手' : '';
  const size = p.initialPosition.size;
  const category = PUZZLE_CATEGORIES[p.category];
  const tags = a?.tags ?? [];
  const name = p.id.replace(/([a-z-])0+(?=[1-9])/i, '$1');
  const words = [
    item.title,
    p.id,
    name,
    p.prompt,
    topic,
    ...tags,
    levels[level],
    source,
    answers[p.answer.type],
    size + 'x' + size,
    p.firstPlayer === 'B' ? '黑先' : '白先',
    read,
  ];
  const focus = hasFocus(item);
  if (focus) words.push('精讲');
  if (steps > 0) words.push(steps + '手');
  if (p.category === 'LIFE' || topic === '对杀') words.push('死活');
  if (!a) words.push(category);
  if (a) words.push(p.id.startsWith('XT') ? 'XTOS omer faruq' : 'Go Game Guru GGG');
  const index = words.map(normalize).join('|');
  return {
    item,
    source,
    level,
    topic,
    tags,
    steps,
    focus,
    index,
    category,
    size: String(size),
    answer: answers[p.answer.type],
  };
}
export type Entry = ReturnType<typeof describe>;
export function indexCatalog(items: CatalogItem[]) {
  const entries = items.map(describe);
  // Interleave sets and goals so a large single collection doesn't hide other skills.
  const buckets = new Map<string, Entry[]>();
  for (const e of entries) {
    const k = e.source + e.level + e.topic;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k)!.push(e);
  }
  const varied: Entry[] = [];
  while (varied.length < entries.length)
    for (const bucket of buckets.values()) {
      const e = bucket.shift();
      if (e) varied.push(e);
    }
  const sets = new Map<string, Entry[]>();
  for (const e of varied) {
    if (!sets.has(e.source)) sets.set(e.source, []);
    sets.get(e.source)!.push(e);
  }
  const out: Entry[] = [];
  while (out.length < varied.length)
    for (const set of sets.values()) {
      const e = set.shift();
      if (e) out.push(e);
    }
  return out;
}
function query(text: string) {
  const terms = text
    .normalize('NFKC')
    .trim()
    .replace(
      /(入门|基础|进阶|提高|高阶|角部|角上|边上|中腹)(?=做活|死活|杀棋|手筋|对杀|劫争|打吃|连接|提子|切断|数气|找气)/g,
      '$1 ',
    )
    .split(/[\s,，、/]+/)
    .map(normalize)
    .filter(Boolean);
  return terms.map((term) => {
    const group = related.find((g) => g.includes(term));
    return group ?? [term];
  });
}
export function filterEntries(entries: Entry[], filters: Filters, progress: PuzzleProgress, now = Date.now()) {
  const f = filters,
    terms = query(f.text);
  const matches = entries.filter((e) => {
    if (
      (f.focus && !e.focus) ||
      (f.tag && !e.tags.includes(f.tag)) ||
      (f.level && f.level !== e.level) ||
      (f.topic && f.topic !== e.topic) ||
      (f.category && f.category !== e.category) ||
      (f.source && f.source !== e.source) ||
      (f.size && f.size !== e.size) ||
      (f.answer && f.answer !== e.answer)
    )
      return false;
    if (f.progress || f.review) {
      const { id, revision } = e.item.puzzle;
      const a = currentAttempt(progress, id, revision);
      const m = mistakeFor(a);
      if (f.review && (!m || (f.review === 'due' && !isDue(m, now)) ||
        (f.review === 'later' && (m.due === null || isDue(m, now))) ||
        (f.review === 'done' && m.due !== null))) return false;
      if (
        (f.progress === '未做' && a) ||
        (f.progress === '已完成' && !a?.completed) ||
        (f.progress === '待复习' && !isDue(m, now)) ||
        (f.progress === '尝试中' && (!a || a.completed))
      )
        return false;
    }
    return terms.every((options) => {
      const first = options[0];
      // The target takes precedence over the opponent mentioned in a prompt (e.g. 阻止白棋做活).
      if (first === '做活' || first === '杀棋' || first === '对杀' || first === '劫争')
        return e.topic === first;
      if (/^\d+路$/.test(first)) return first === e.size + '路';
      if (/^\d+手$/.test(first)) return first === e.steps + '手';
      if (levels.includes(first)) return levels[e.level] === first;
      if (/^([a-z]+)[a-z]?\d{3}$/.test(first)) return normalize(e.item.puzzle.id) === first;
      return options.some((term) => e.index.includes(term));
    });
  });
  if (f.order === 'easy') matches.sort((a, b) => a.level - b.level || a.steps - b.steps);
  else if (f.order === 'hard') matches.sort((a, b) => b.level - a.level || b.steps - a.steps);
  else if (f.order === 'id') matches.sort((a, b) => a.item.puzzle.id.localeCompare(b.item.puzzle.id));
  else if (f.review && !terms.length) {
    const record = (e: Entry) => mistakeFor(currentAttempt(progress, e.item.puzzle.id, e.item.puzzle.revision))!;
    matches.sort((a, b) => {
      const ma = record(a), mb = record(b);
      return (ma.due ?? Infinity) - (mb.due ?? Infinity) || mb.count - ma.count;
    });
  }
  else if (terms.length) {
    const token = normalize(f.text);
    const rank = (x: Entry) =>
      normalize(x.item.puzzle.id) === token
        ? 0
        : normalize(x.topic) === token
          ? 1
          : normalize(x.item.title).includes(token)
            ? 2
            : 3;
    matches.sort((a, b) => rank(a) - rank(b));
  }
  return matches;
}
