import type { Color, GameState, Move, Piece, Sq, Type } from './types';
export const inside = (r: number, c: number) => r >= 0 && r < 10 && c >= 0 && c < 10;
export const enemy = (c: Color): Color => (c === 'w' ? 'b' : 'w');
export const at = (s: GameState, r: number, c: number): Piece | null => (s.board[r][c] ? s.pieces[s.board[r][c]!] : null);
export function find(s: GameState, id: string): Sq {
  for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) if (s.board[r][c] === id) return { r, c };
  throw new Error('Нет фигуры ' + id);
}
const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ALL = [...ORTH, ...DIAG];
const leap = (a: number, b: number) => [[a, b], [a, -b], [-a, b], [-a, -b], [b, a], [b, -a], [-b, a], [-b, -a]];

/** Есть ли в радиусе союзник (не сама фигура) нужного типа и ветки; minLevel — для версий «+» */
export function ally(s: GameState, sq: Sq, color: Color, type: Type, branch: 'A' | 'B' | null, plus = false, selfId?: string) {
  return Object.values(s.pieces).some(p => {
    if (p.color !== color || p.type !== type || p.id === selfId || (branch && p.branch !== branch) || (plus && p.level < 4)) return false;
    const q = find(s, p.id);
    return Math.max(Math.abs(q.r - sq.r), Math.abs(q.c - sq.c)) <= (branch && p.level >= 4 && (type === 'king' || type === 'rook') ? 2 : 1);
  });
}
/** Защита от взятия пешками и Стражами (на короля не действует) */
function immune(s: GameState, t: Piece, sq: Sq, by: Type) {
  if (t.type === 'king' || (by !== 'pawn' && by !== 'guard')) return false;
  const plus = by === 'guard';
  return (t.type === 'pawn' && t.branch === 'B' && (!plus || t.level >= 4))
    || ally(s, sq, t.color, 'guard', 'A', plus, t.id) || ally(s, sq, t.color, 'priest', 'B', plus, t.id);
}
/** Ходы без учёта шаха. abilities=false — только то, что может угрожать королю */
export function pseudo(s: GameState, p: Piece, abilities = true): Move[] {
  const { r, c } = find(s, p.id), out: Move[] = [];
  const add = (y: number, x: number, mode: 'any' | 'quiet' | 'take' = 'any', ability?: string) => {
    if (!inside(y, x)) return;
    const t = at(s, y, x);
    if (t ? mode === 'quiet' || t.color === p.color || immune(s, t, { r: y, c: x }, p.type) || (ability && t.type === 'king') : mode === 'take') return;
    out.push({ pieceId: p.id, to: { r: y, c: x }, kind: 'move', ability });
  };
  const steps = (d: number[][], ability?: string) => d.forEach(([a, b]) => add(r + a, c + b, 'any', ability));
  const slide = (d: number[][]) => d.forEach(([a, b]) => {
    let passed = false;
    for (let y = r + a, x = c + b; inside(y, x); y += a, x += b) {
      const t = at(s, y, x);
      if (!t) { add(y, x); continue; }
      if (!passed) add(y, x);
      // «Проницаемый»: проход сквозь одну фигуру, после него взятий нет
      const through = p.type === 'bishop' && p.branch === 'B' && !passed && (t.color === p.color || p.level >= 4);
      if (!through) break;
      passed = true;
      for (y += a, x += b; inside(y, x) && !at(s, y, x); y += a, x += b) add(y, x, 'quiet');
      break;
    }
  });
  const can = (name: string) => abilities && p.branch === 'A' && (p.abilityUses[name] ?? 0) < (p.level >= 4 ? 2 : 1);
  const d = p.color === 'w' ? 1 : -1;
  switch (p.type) {
    case 'pawn':
      add(r + d, c, 'quiet');
      if (r === (d === 1 ? 1 : 8) && !at(s, r + d, c)) add(r + 2 * d, c, 'quiet');
      else if (can('rush') && inside(r + d, c) && !at(s, r + d, c)) add(r + 2 * d, c, 'quiet', 'rush');
      add(r + d, c + 1, 'take'); add(r + d, c - 1, 'take');
      break;
    case 'knight': steps(leap(2, 1)); if (can('long')) steps(leap(3, 1), 'long'); break;
    case 'bishop': slide(DIAG); if (can('shift')) steps(ORTH, 'shift'); break;
    case 'rook':
      slide(ORTH);
      if (can('ram')) ORTH.forEach(([a, b]) => { // «Таран»
        let y = r + a, x = c + b;
        while (inside(y, x) && !at(s, y, x)) { y += a; x += b; }
        const t = inside(y, x) ? at(s, y, x) : null;
        if (t && t.color !== p.color && t.type !== 'king' && inside(y + a, x + b) && !at(s, y + a, x + b))
          out.push({ pieceId: p.id, to: { r: y, c: x }, kind: 'push', ability: 'ram' });
      });
      break;
    case 'queen': slide(ALL); if (can('mobility')) steps(leap(2, 1), 'mobility'); break;
    case 'king': steps(ALL); if (can('escape') && !inCheck(s, p.color)) steps(leap(2, 1), 'escape'); break;
    case 'guard': steps(ALL); break;
    case 'priest': steps(DIAG); break;
  }
  if (abilities) {
    const bless = (ability: string | undefined, amount: number) => ALL.forEach(([a, b]) => {
      const t = inside(r + a, c + b) ? at(s, r + a, c + b) : null;
      if (t && t.color === p.color && t.xp < 14) out.push({ pieceId: p.id, to: { r: r + a, c: c + b }, kind: 'bless', ability, amount });
    });
    if (p.type === 'priest') {
      bless(undefined, 1);
      if (p.branch === 'A' && p.level >= 4 && !p.abilityUses.bless2) bless('bless2', 2);
      if (p.level === 5 && !p.abilityUses.apostle) bless('apostle', 2);
    }
    // Королевский указ: любой союзник на доске
    if (p.type === 'king' && p.level === 5 && !p.abilityUses.decree)
      for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
        const t = at(s, y, x);
        if (t && t.color === p.color && t.id !== p.id && t.xp < 14) out.push({ pieceId: p.id, to: { r: y, c: x }, kind: 'bless', ability: 'decree', amount: 2 });
      }
  }
  // Капстоуны «Луч» и «Осадная»: взятие второй фигуры на линии
  const jump = (d: number[][], ability: string) => d.forEach(([a, b]) => {
    let seen = 0;
    for (let y = r + a, x = c + b; inside(y, x); y += a, x += b)
      if (at(s, y, x) && ++seen === 2) { add(y, x, 'take', ability); break; }
  });
  if (abilities && p.level === 5 && p.type === 'bishop' && !p.abilityUses.ray) jump(DIAG, 'ray');
  if (abilities && p.level === 5 && p.type === 'rook' && !p.abilityUses.siege) jump(ORTH, 'siege');
  return out;
}
const dist = (a: Sq, b: Sq) => Math.max(Math.abs(a.r - b.r), Math.abs(a.c - b.c));
const guardNear = (s: GameState, color: Color, sq: Sq, radius: (g: Piece) => number) =>
  Object.values(s.pieces).find(g => { if (g.color !== color || g.type !== 'guard' || !radius(g)) return false; const d = dist(find(s, g.id), sq); return d > 0 && d <= radius(g); });
/** Изменения доски от действия, включая «Стену», «Таран» и «Контратаку». Мутирует копию состояния */
export function resolve(s: GameState, m: Move) {
  const p = s.pieces[m.pieceId], from = find(s, p.id), { r, c } = m.to;
  const res = { from, victim: null as Piece | null, walled: false, avenger: null as Piece | null };
  if (m.kind === 'bless') return res;
  const t = at(s, r, c);
  if (t && m.kind === 'move') {
    const wall = guardNear(s, t.color, m.to, g => (g.level === 5 && !g.abilityUses.wall ? 1 : 0));
    if (wall) { wall.abilityUses.wall = 1; res.walled = true; return res; }
  }
  if (t && m.kind === 'push') s.board[r + Math.sign(r - from.r)][c + Math.sign(c - from.c)] = t.id;
  s.board[r][c] = p.id; s.board[from.r][from.c] = null;
  if (t && m.kind === 'move') {
    res.victim = t; delete s.pieces[t.id];
    const g = p.type !== 'king' && !s.follow?.countered && !immune(s, p, m.to, 'guard')
      ? guardNear(s, t.color, m.to, x => (x.branch === 'B' ? (x.level >= 4 ? 2 : 1) : 0)) : undefined;
    if (g) { const q = find(s, g.id); s.board[r][c] = g.id; s.board[q.r][q.c] = null; delete s.pieces[p.id]; res.avenger = g; }
  }
  return res;
}
/** Дополнительные действия того же хода: «Тень», «Вихрь», «Двойной удар» */
function followMoves(s: GameState): Move[] {
  const f = s.follow!, p = s.pieces[f.pieceId], { r, c } = find(s, p.id);
  return f.options.flatMap((o): Move[] => o === 'whirl'
    ? pseudo(s, p, false).filter(m => at(s, m.to.r, m.to.c)?.type !== 'king').map(m => ({ ...m, ability: o }))
    : ALL.map(([a, b]) => ({ r: r + a, c: c + b })).filter(q => inside(q.r, q.c) && !at(s, q.r, q.c))
      .map(to => ({ pieceId: p.id, to, kind: 'move' as const, ability: o })));
}
export function inCheck(s: GameState, color: Color): boolean {
  const king = Object.values(s.pieces).find(p => p.color === color && p.type === 'king');
  if (!king) return false;
  const k = find(s, king.id);
  return Object.values(s.pieces).some(p => p.color !== color && pseudo(s, p, false).some(m => m.to.r === k.r && m.to.c === k.c));
}
/** Легальность проверяется симуляцией */
export function legalMoves(s: GameState, id: string): Move[] {
  const p = s.pieces[id];
  if (!p || p.color !== s.turn || s.pendingChoices.length || s.winner || s.status === 'stalemate') return [];
  const list = s.follow ? (s.follow.pieceId === id ? followMoves(s) : []) : pseudo(s, p);
  return list.filter(m => { const n = structuredClone(s); resolve(n, m); return !inCheck(n, p.color); });
}
