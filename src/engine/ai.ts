import type { Color, GameState, Type } from './types';
import { applyMove, canDeclareEvolution, chooseBranch, declareEvolution, skipFollow } from './game';
import { find, legalMoves, pseudo } from './moves';
const V: Record<Type, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0, guard: 3, priest: 3 };
const material = (s: GameState, me: Color) => Object.values(s.pieces).reduce((a, p) => a + (p.color === me ? 1 : -1) * (V[p.type] + p.xp * 0.15), 0);
/** Жадный бот: взятия, опыт, шах и сохранность походившей фигуры */
export function botStep(s: GameState): GameState {
  if (s.pendingChoices.length) return chooseBranch(s, Math.random() < 0.5 ? 'A' : 'B');
  if (canDeclareEvolution(s)) return declareEvolution(s);
  let best: GameState | null = null, score = -Infinity;
  for (const id of Object.keys(s.pieces)) for (const m of legalMoves(s, id)) {
    const n = applyMove(s, m), p = n.pieces[id];
    let v = material(n, s.turn) - material(s, s.turn) + Math.random() * 0.3;
    if (n.winner === s.turn) v += 1000;
    if (n.status === 'check') v += 0.6;
    if (p) {
      const q = find(n, id);
      if (Object.values(n.pieces).some(e => e.color !== s.turn && pseudo(n, e, false).some(x => x.to.r === q.r && x.to.c === q.c))) v -= V[p.type] * 0.8;
    }
    if (v > score) { score = v; best = n; }
  }
  if (s.follow && (!best || score < 0)) return skipFollow(s);
  return best ?? s;
}
