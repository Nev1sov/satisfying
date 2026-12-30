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
    case 'rook': slide(ORTH); break;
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
  return out;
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
  return pseudo(s, p).filter(m => {
    const n = structuredClone(s);
    if (m.kind === 'move') {
      const f = find(n, id), t = n.board[m.to.r][m.to.c];
      if (t) delete n.pieces[t];
      n.board[m.to.r][m.to.c] = id; n.board[f.r][f.c] = null;
    }
    return !inCheck(n, p.color);
  });
}
