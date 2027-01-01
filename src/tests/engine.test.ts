import { describe, it, expect } from 'vitest';
import { applyMove, canDeclareEvolution, chooseBranch, skipFollow, emptyState, gainXp, newGame, place } from '../engine/game';
import { legalMoves } from '../engine/moves';
import { botStep } from '../engine/ai';
import type { GameState, Piece, Sq } from '../engine/types';

const base = () => { const s = emptyState(); place(s, 'king', 'w', 0, 0); place(s, 'king', 'b', 9, 9); return s; };
const go = (s: GameState, p: Piece, r: number, c: number) => applyMove(s, { pieceId: p.id, kind: 'move', to: { r, c } });
const has = (s: GameState, p: Piece, to: Sq) => legalMoves(s, p.id).some(m => m.to.r === to.r && m.to.c === to.c);

describe('движок', () => {
  it('расстановка', () => {
    const s = newGame();
    expect(Object.values(s.pieces).filter(p => p.color === 'w')).toHaveLength(20);
    expect(s.pieces[s.board[9][3]!].type).toBe('guard');
  });
  it('конь на пустой доске', () => {
    const s = base(), n = place(s, 'knight', 'w', 4, 4);
    expect(legalMoves(s, n.id)).toHaveLength(8);
  });
  it('пешка не ходит назад и превращается', () => {
    const s = base(), p = place(s, 'pawn', 'w', 8, 2);
    expect(has(s, p, { r: 7, c: 2 })).toBe(false);
    expect(go(s, p, 9, 2).pieces[p.id].type).toBe('queen');
  });
  it('связка', () => {
    const s = base(), n = place(s, 'knight', 'w', 1, 0); place(s, 'rook', 'b', 5, 0);
    expect(legalMoves(s, n.id)).toHaveLength(0);
  });
  it('мат и пат', () => {
    const s = base(); place(s, 'rook', 'b', 5, 0); const r = place(s, 'rook', 'b', 5, 5); s.turn = 'b';
    expect(go(s, r, 5, 1).status).toBe('mate');
    const t = base(); const q = place(t, 'queen', 'b', 5, 1); t.turn = 'b';
    expect(go(t, q, 2, 1).status).toBe('stalemate');
  });
  it('опыт с бонусом, очередь и выбор Рывка', () => {
    const s = base(), p = place(s, 'pawn', 'w', 2, 2), v = place(s, 'knight', 'b', 3, 3);
    v.level = 2;
    let n = go(s, p, 3, 3);
    expect(n.pieces[p.id].xp).toBe(3);
    expect(n.pendingChoices).toEqual([p.id]);
    n = chooseBranch(n, 'A'); n.turn = 'w';
    expect(legalMoves(n, p.id).some(m => m.ability === 'rush')).toBe(true);
  });
  it('пороги', () => {
    const s = base(), p = place(s, 'rook', 'w', 2, 2);
    gainXp(s, p, 20, 'тест');
    expect([p.xp, p.level, s.pendingChoices.length]).toEqual([14, 5, 1]);
  });
  it('реликвия: сбор, уничтожение, истечение', () => {
    const s = base(), p = place(s, 'rook', 'w', 2, 2), e = place(s, 'rook', 'b', 6, 7);
    s.relics = [{ cell: { r: 2, c: 7 }, color: 'w', expiresAtPly: 6 }];
    expect(go(s, p, 2, 7).pieces[p.id].level).toBe(2);
    s.turn = 'b';
    expect(go(s, e, 2, 7).relics).toHaveLength(0);
    s.ply = 5;
    expect(go(s, e, 6, 6).relics).toHaveLength(0);
  });
  it('реликтовое поле', () => {
    const s = base(), p = place(s, 'rook', 'w', 4, 0);
    expect(go(s, p, 4, 4).pieces[p.id].xp).toBe(1);
    expect(go(s, p, 4, 7).pieces[p.id].xp).toBe(0);
  });
  it('эволюционная победа', () => {
    const s = base();
    const list = [place(s, 'rook', 'w', 4, 4), place(s, 'rook', 'w', 4, 5), place(s, 'rook', 'w', 2, 2)];
    expect(canDeclareEvolution(s)).toBe(false);
    list.forEach(p => (p.level = 4));
    expect(canDeclareEvolution(s)).toBe(true);
  });
  it('два Стража дают только +1', () => {
    const s = base(), p = place(s, 'rook', 'w', 3, 0); place(s, 'guard', 'w', 2, 5); place(s, 'guard', 'w', 4, 5); place(s, 'pawn', 'b', 3, 5);
    expect(go(s, p, 3, 5).pieces[p.id].xp).toBe(2);
  });
  it('Таран', () => {
    const s = base(), p = place(s, 'rook', 'w', 2, 2), v = place(s, 'pawn', 'b', 2, 5); p.branch = 'A';
    const n = applyMove(s, { pieceId: p.id, kind: 'push', ability: 'ram', to: { r: 2, c: 5 } });
    expect([n.board[2][5], n.board[2][6]]).toEqual([p.id, v.id]);
  });
  it('Осадная', () => {
    const s = base(), p = place(s, 'rook', 'w', 2, 2); place(s, 'pawn', 'w', 2, 4); place(s, 'knight', 'b', 2, 7); p.level = 5;
    expect(has(s, p, { r: 2, c: 7 })).toBe(true);
  });
  it('Стена и Контратака', () => {
    const s = base(), p = place(s, 'rook', 'w', 3, 0), v = place(s, 'pawn', 'b', 3, 5), g = place(s, 'guard', 'b', 4, 5);
    g.level = 5;
    expect(go(s, p, 3, 5).board[3][5]).toBe(v.id);
    g.level = 2; g.branch = 'B';
    expect(go(s, p, 3, 5).board[3][5]).toBe(g.id);
  });
  it('Двойной удар и пропуск', () => {
    const s = base(), q = place(s, 'queen', 'w', 2, 2); place(s, 'pawn', 'b', 2, 5); q.branch = 'B'; q.level = 2; q.xp = 2;
    const n = go(s, q, 2, 5);
    expect(n.turn).toBe('w');
    expect(skipFollow(n).turn).toBe('b');
  });
  it('бот делает ход', () => { expect(botStep(newGame()).ply).toBe(1); });
});
