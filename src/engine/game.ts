import type { Color, GameState, Move, Piece, Sq, Type } from './types';
import { ally, at, enemy, find, inCheck, legalMoves, resolve } from './moves';
export const THRESHOLDS = [0, 2, 5, 9, 14];
export const FILES = 'abcdefghij';
export const name = (q: Sq) => FILES[q.c] + (q.r + 1);
export const isRelicSquare = (q: Sq) => (q.r === 4 || q.r === 5) && (q.c === 4 || q.c === 5);

export const createPiece = (id: string, color: Color, type: Type): Piece => ({ id, color, type, level: 1, xp: 0, branch: null, abilityUses: {} });
export function emptyState(): GameState {
  return { board: Array.from({ length: 10 }, () => Array(10).fill(null)), pieces: {}, turn: 'w', ply: 0, relics: [], pendingChoices: [], status: 'playing', winner: null, settings: { evolution: true }, moveHistory: [], events: [], lastMove: null };
}
export function place(s: GameState, type: Type, color: Color, r: number, c: number): Piece {
  const p = createPiece(`${color}-${type}-${r}${c}`, color, type);
  s.pieces[p.id] = p; s.board[r][c] = p.id;
  return p;
}
export function newGame(): GameState {
  const s = emptyState();
  const back: Type[] = ['rook', 'knight', 'bishop', 'guard', 'queen', 'king', 'guard', 'bishop', 'knight', 'rook'];
  back.forEach((t, c) => { place(s, t, 'w', 0, c); place(s, 'pawn', 'w', 1, c); place(s, 'pawn', 'b', 8, c); place(s, t, 'b', 9, c); });
  return s;
}
function setLevel(s: GameState, p: Piece) {
  p.level = THRESHOLDS.filter(t => p.xp >= t).length;
  if (p.level >= 2 && !p.branch && !s.pendingChoices.includes(p.id)) s.pendingChoices.push(p.id);
}
export function gainXp(s: GameState, p: Piece, n: number, why: string) {
  if (n <= 0) return;
  p.xp = Math.min(14, p.xp + n);
  s.events.push(`${name(find(s, p.id))}: +${n} опыта (${why})`);
  setLevel(s, p);
}
export function canDeclareEvolution(s: GameState) {
  const strong = Object.values(s.pieces).filter(p => p.color === s.turn && p.level >= 4);
  return s.settings.evolution && !s.winner && !s.follow && !s.pendingChoices.length && strong.length >= 3
    && strong.filter(p => isRelicSquare(find(s, p.id))).length >= 2 && !inCheck(s, s.turn);
}
function updateStatus(s: GameState) {
  if (s.winner || s.pendingChoices.length) return;
  const check = inCheck(s, s.turn);
  s.status = 'playing';
  const any = Object.values(s.pieces).some(p => p.color === s.turn && legalMoves(s, p.id).length);
  if (!any && check) { s.status = 'mate'; s.winner = enemy(s.turn); }
  else if (!any && !canDeclareEvolution(s)) s.status = 'stalemate';
  else if (check) s.status = 'check';
}
const same = (a: Sq, b: Sq) => a.r === b.r && a.c === b.c;
function captureXp(s: GameState, p: Piece, v: Piece, sq: Sq) {
  let xp = v.level + (v.level > p.level ? 1 : 0);
  for (const [type, br] of [['guard', null], ['king', 'B'], ['rook', 'B']] as const) if (ally(s, sq, p.color, type, br, false, p.id)) xp++;
  if (p.type === 'queen' && p.level === 5) xp++;
  gainXp(s, p, xp, 'взятие');
}
function dropRelic(s: GameState, v: Piece, cell: Sq) {
  if (v.level < 3) return;
  s.relics = [...s.relics.filter(x => !same(x.cell, cell)), { cell, color: v.color, expiresAtPly: s.ply + 7 }];
  s.events.push(`${name(cell)}: осталась реликвия`);
}
/** Конец хода: реликтовое поле и реликвия учитываются только здесь */
function endTurn(s: GameState, id: string, start: Sq) {
  s.follow = null; s.status = 'playing';
  const p = s.pieces[id];
  if (p) {
    const q = find(s, id);
    if (!same(q, start)) {
      if (isRelicSquare(q)) gainXp(s, p, 1, 'реликтовое поле');
      const relic = s.relics.find(x => same(x.cell, q) && x.color === p.color);
      if (relic) {
        s.relics = s.relics.filter(x => x !== relic);
        if (p.level < 5) { p.xp = THRESHOLDS[p.level]; setLevel(s, p); s.events.push(`${name(q)}: реликвия, уровень ${p.level}`); }
      }
    }
  }
  s.ply++; s.turn = enemy(s.turn);
  s.relics = s.relics.filter(x => x.expiresAtPly > s.ply);
  s.events = s.events.slice(-60);
  updateStatus(s);
}
export function applyMove(state: GameState, m: Move): GameState {
  if (!legalMoves(state, m.pieceId).some(x => x.kind === m.kind && x.ability === m.ability && same(x.to, m.to))) throw new Error('Нелегальный ход');
  const s = structuredClone(state), p = s.pieces[m.pieceId], first = !s.follow;
  const start = s.follow?.from ?? find(s, p.id);
  if (m.ability && m.ability !== 'shadow') p.abilityUses[m.ability] = (p.abilityUses[m.ability] ?? 0) + 1;
  const target = at(s, m.to.r, m.to.c);
  const { from, victim, walled, avenger } = resolve(s, m);
  s.moveHistory.push(`${s.ply + 1}. ${name(from)}${m.kind === 'bless' ? ' ✚ ' : victim ? ' × ' : ' → '}${name(m.to)}`);
  if (m.kind === 'bless') gainXp(s, target!, m.amount ?? 1, 'благословение');
  else if (walled) s.events.push(`${name(m.to)}: «Стена» отменила взятие`);
  else {
    const enter = (q: Sq, color: Color) => { s.relics = s.relics.filter(x => !(same(x.cell, q) && x.color !== color)); };
    enter(m.to, p.color);
    if (m.kind === 'push') enter(find(s, target!.id), target!.color);
    if (victim) { if (!avenger) captureXp(s, p, victim, m.to); dropRelic(s, victim, m.to); }
    if (avenger) { s.events.push(`${name(m.to)}: контратака Стража`); captureXp(s, avenger, p, m.to); dropRelic(s, p, m.to); }
    else if (p.type === 'pawn' && m.to.r === (p.color === 'w' ? 9 : 0)) {
      const hero = p.level === 5;
      p.type = m.promotion ?? 'queen'; p.branch = null; p.abilityUses = {};
      s.pendingChoices = s.pendingChoices.filter(id => id !== p.id);
      if (hero) p.xp = 2;
      setLevel(s, p);
    }
    s.lastMove = { from, to: m.to };
    const options: string[] = [];
    if (first && !avenger) {
      if (p.type === 'knight' && p.branch === 'B' && (victim || p.level >= 4)) options.push('shadow');
      if (p.type === 'knight' && p.level === 5 && !m.ability && !p.abilityUses.whirl) options.push('whirl');
      if (p.type === 'queen' && p.branch === 'B' && victim && (p.abilityUses.double ?? 0) < (p.level >= 4 ? 2 : 1)) options.push('double');
    }
    if (options.length) { s.follow = { pieceId: p.id, from: start, options, countered: false }; s.status = 'playing'; return s; }
  }
  endTurn(s, p.id, start);
  return s;
}
export function skipFollow(state: GameState): GameState {
  const s = structuredClone(state);
  if (s.follow) endTurn(s, s.follow.pieceId, s.follow.from);
  return s;
}
export function chooseBranch(state: GameState, branch: 'A' | 'B'): GameState {
  const s = structuredClone(state), id = s.pendingChoices.shift();
  if (id) s.pieces[id].branch = branch;
  if (!s.follow) updateStatus(s);
  return s;
}
export function declareEvolution(state: GameState): GameState {
  if (!canDeclareEvolution(state)) throw new Error('Условия не выполнены');
  return { ...structuredClone(state), status: 'evolution', winner: state.turn };
}
