/**
 * 한국어 검색 (PC·모바일 공용).
 * 띄어쓰기·기호·대소문자를 무시하고, 초성("ㅅㅌㄷ")과 아직 다 치지 않은 글자("책사" → 책상, "솦" → 소파)도 찾음.
 */
export interface SearchEntry<T> {
  value: T;
  label: string;
  /** 이름 대신 찾는 말 */
  keywords: readonly string[];
  /** 놓는 곳 이름(침실·주방…): 이름과 별칭 다음에, 초성이 아닌 온전한 말로만 찾음 */
  places?: readonly string[];
}

const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅗㅏ', 'ㅗㅐ', 'ㅗㅣ', 'ㅛ', 'ㅜ', 'ㅜㅓ', 'ㅜㅔ', 'ㅜㅣ', 'ㅠ', 'ㅡ', 'ㅡㅣ', 'ㅣ'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
/** 자음을 이어 치면 입력기가 하나로 묶는 글자 (예: ㄱ+ㅅ → ㄳ) */
const JOINED: Record<string, string> = { ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };

/** 한글 한 글자의 [초성, 중성, 종성] 번호. 완성된 글자가 아니면 null */
function parts(c: string): [number, number, number] | null {
  const n = c.charCodeAt(0) - 0xac00;
  return n >= 0 && n < 11172 ? [Math.floor(n / 588), Math.floor(n / 28) % 21, n % 28] : null;
}

/** 자판에서 치는 낱자 순서 ("화" → ㅎㅗㅏ) */
function strokes(text: string): string {
  return [...text]
    .map((c) => {
      const p = parts(c);
      return p ? CHO[p[0]] + JUNG[p[1]] + JONG[p[2]] : c;
    })
    .join('');
}

const isInitial = (c: string) => CHO.includes(c);
const same = (query: string, target: string) => {
  if (query === target) return true;
  const p = isInitial(query) ? parts(target) : null;
  return p !== null && CHO[p[0]] === query;
};

/** 비교용 글자만 남김: 띄어쓰기·기호와, 천지인 자판으로 모음을 치는 중에 잠깐 나오는 점을 뺌 */
export const normalize = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s·・ㆍᆞᆢ()[\]/\\_.,'"+-]+/g, '')
    .replace(/[ㄳ-ㅄ]/g, (c) => JOINED[c] ?? c);

/**
 * 마지막 글자를 어디까지 맞춰 볼지.
 * exact: 그대로 · partial: 받침이나 모음을 덜 친 글자 ("채" → 책) · carried: 다음 글자의 첫소리가 받침으로 붙은 글자까지 ("솦" → 소파)
 */
type Mode = 'exact' | 'partial' | 'carried';

function matchesAt(target: string, query: string, at: number, mode: Mode): boolean {
  const last = query.length - 1;
  if (at + last >= target.length) return false;
  for (let i = 0; i < last; i++) if (!same(query[i], target[at + i])) return false;
  return mode === 'exact' ? same(query[last], target[at + last]) : strokes(target.slice(at + last, at + last + (mode === 'carried' ? 2 : 1))).startsWith(strokes(query[last]));
}

interface Term {
  text: string;
  /** 낱말이 시작하는 자리 */
  starts: Set<number>;
}

function term(text: string): Term {
  const starts = new Set<number>();
  let out = '';
  for (const word of text.split(/[\s·()/]+/)) {
    starts.add(out.length);
    out += normalize(word);
  }
  return { text: out, starts };
}

type Place = 'whole' | 'end' | 'start' | 'word' | 'inside';

/** 어느 자리에서 맞는지. 우리말은 뒤쪽이 본 이름이라(책상 '의자') 끝에서 맞는 것을 앞세움 */
function placeOf({ text, starts }: Term, query: string, mode: Mode): Place | null {
  let best: Place | null = null;
  for (let at = 0; at + query.length <= text.length; at++) {
    if (!matchesAt(text, query, at, mode)) continue;
    if (at + query.length === text.length) return at === 0 ? 'whole' : 'end';
    if (at === 0) best = 'start';
    else if (best !== 'start' && starts.has(at)) best = 'word';
    else best ??= 'inside';
  }
  return best;
}

const LABEL_RANK: Record<Place, number> = { whole: 0, end: 1, start: 2, word: 3, inside: 3 };
const KEYWORD_RANK: Record<Place, number> = { whole: 4, start: 5, end: 6, word: 6, inside: 6 };
const PLACE_RANK = 7;
/** 덜 친 글자로 찾은 것은 모두 그 뒤에 */
const PARTIAL = 10;

/** entries 에서 찾는 함수를 만듦. 잘 맞는 것부터, 같으면 목록 순서대로 */
export function createSearch<T>(entries: readonly SearchEntry<T>[]): (raw: string) => T[] {
  const index = entries.map((e) => ({ value: e.value, label: term(e.label), keywords: e.keywords.map(term), places: (e.places ?? []).map(normalize) }));
  type Row = (typeof index)[number];

  const rank = (row: Row, query: string, mode: Mode): number => {
    const initials = [...query].every(isInitial);
    // 자음 하나로는 너무 많이 걸리므로 이름의 낱말 첫 글자만 봄
    if (initials && query.length === 1) return [...row.label.starts].some((at) => matchesAt(row.label.text, query, at, 'exact')) ? (matchesAt(row.label.text, query, 0, 'exact') ? 2 : 3) : Infinity;
    const label = placeOf(row.label, query, mode);
    if (label) return LABEL_RANK[label];
    let best = Infinity;
    for (const k of row.keywords) {
      const place = placeOf(k, query, mode);
      if (!place) continue;
      // 초성은 우연히 맞는 별칭이 많으므로 별칭 전체가 맞는 것부터. 없으면 낱말의 첫 글자부터 맞는 것까지
      if (initials && place !== 'whole' && (mode === 'exact' || ![...k.starts].some((at) => matchesAt(k.text, query, at, 'exact')))) continue;
      best = Math.min(best, KEYWORD_RANK[place]);
    }
    if (best === Infinity && !initials && row.places.some((p) => (mode === 'exact' ? p.startsWith(query) : strokes(p).startsWith(strokes(query))))) return PLACE_RANK;
    return best;
  };

  const run = (score: (row: Row) => number) =>
    index
      .map((row) => ({ value: row.value, score: score(row) }))
      .filter((r) => r.score < Infinity)
      .sort((a, b) => a.score - b.score)
      .map((r) => r.value);

  return (raw) => {
    const query = normalize(raw);
    if (!query) return [];
    // 다 친 말과 맞는 것 다음에, 아직 치는 중인 글자로 볼 때 맞는 것
    if ([...query].every(isInitial)) {
      const found = run((row) => rank(row, query, 'exact'));
      if (found.length) return found;
    }
    const found = run((row) => Math.min(rank(row, query, 'exact'), PARTIAL + rank(row, query, 'partial')));
    if (found.length) return found;
    const words = raw.trim().split(/\s+/).map(normalize).filter(Boolean);
    // 여러 낱말은 순서와 상관없이 모두 맞는 것 ("조명 책상")
    if (words.length > 1) {
      const all = run((row) => words.reduce((sum, w, i) => sum + rank(row, w, i === words.length - 1 ? 'partial' : 'exact'), 0));
      if (all.length) return all;
    }
    return run((row) => rank(row, query, 'carried'));
  };
}
