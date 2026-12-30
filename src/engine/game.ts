import type { Color, GameState, Move, Piece, Sq, Type } from './types';
import { ally, at, enemy, find, inCheck, legalMoves } from './moves';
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
  return s.settings.evolution && !s.winner && !s.pendingChoices.length && strong.length >= 3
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
export function applyMove(state: GameState, m: Move): GameState {
  const legal = legalMoves(state, m.pieceId).some(x => x.kind === m.kind && x.ability === m.ability && x.to.r === m.to.r && x.to.c === m.to.c);
  if (!legal) throw new Error('Нелегальный ход');
  const s = structuredClone(state), p = s.pieces[m.pieceId], from = find(s, p.id), victim = at(s, m.to.r, m.to.c);
  if (m.ability) p.abilityUses[m.ability] = (p.abilityUses[m.ability] ?? 0) + 1;
  s.events.push(`Ход ${s.ply + 1}`);
  if (m.kind === 'bless') gainXp(s, victim!, m.amount ?? 1, 'благословение');
  else {
    s.board[from.r][from.c] = null; s.board[m.to.r][m.to.c] = p.id;
    // реликвия врага гибнет при входе на клетку
    s.relics = s.relics.filter(x => !(x.cell.r === m.to.r && x.cell.c === m.to.c && x.color !== p.color));
    if (victim) {
      delete s.pieces[victim.id];
      let xp = victim.level + (victim.level > p.level ? 1 : 0);
      if (ally(s, m.to, p.color, 'guard', null, false, p.id)) xp++;
      if (ally(s, m.to, p.color, 'king', 'B', false, p.id)) xp++;
      if (ally(s, m.to, p.color, 'rook', 'B', false, p.id)) xp++;
      if (p.type === 'queen' && p.level === 5) xp++;
      gainXp(s, p, xp, 'взятие');
    }
    if (isRelicSquare(m.to)) gainXp(s, p, 1, 'реликтовое поле');
    const relic = s.relics.find(x => x.cell.r === m.to.r && x.cell.c === m.to.c && x.color === p.color);
    if (relic) {
      s.relics = s.relics.filter(x => x !== relic);
      if (p.level < 5) { p.xp = THRESHOLDS[p.level]; setLevel(s, p); s.events.push(`${name(m.to)}: реликвия, уровень ${p.level}`); }
    }
    // реликвия павшей фигуры создаётся после входа атакующего
    if (victim && victim.level >= 3) {
      s.relics = s.relics.filter(x => !(x.cell.r === m.to.r && x.cell.c === m.to.c));
      s.relics.push({ cell: m.to, color: victim.color, expiresAtPly: s.ply + 1 + 6 });
      s.events.push(`${name(m.to)}: осталась реликвия`);
    }
    if (p.type === 'pawn' && m.to.r === (p.color === 'w' ? 9 : 0)) {
      const hero = p.level === 5;
      p.type = m.promotion ?? 'queen'; p.branch = null; p.abilityUses = {};
      s.pendingChoices = s.pendingChoices.filter(id => id !== p.id);
      if (hero) p.xp = 2;
      setLevel(s, p);
    }
    s.lastMove = { from, to: m.to };
  }
  s.moveHistory.push(`${s.ply + 1}. ${name(from)}${m.kind === 'bless' ? ' ✚ ' : victim ? ' × ' : ' → '}${name(m.to)}`);
  s.ply++; s.turn = enemy(s.turn);
  s.relics = s.relics.filter(x => x.expiresAtPly > s.ply);
  updateStatus(s);
  return s;
}
export function chooseBranch(state: GameState, branch: 'A' | 'B'): GameState {
  const s = structuredClone(state), id = s.pendingChoices.shift();
  if (id) s.pieces[id].branch = branch;
  updateStatus(s);
  return s;
}
export function declareEvolution(state: GameState): GameState {
  if (!canDeclareEvolution(state)) throw new Error('Условия не выполнены');
  return { ...structuredClone(state), status: 'evolution', winner: state.turn };
}
