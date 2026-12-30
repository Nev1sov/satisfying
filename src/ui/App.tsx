import { useState } from 'react';
import type { GameState, Move, Type } from '../engine/types';
import { applyMove, canDeclareEvolution, chooseBranch, declareEvolution, isRelicSquare, name, newGame, FILES, THRESHOLDS } from '../engine/game';
import { at, find, inCheck, legalMoves } from '../engine/moves';
import './style.css';

const ICON: Record<Type, string> = { pawn: '♟\uFE0E', knight: '♞', bishop: '♝', rook: '♜', queen: '♛', king: '♚', guard: '⛨', priest: '✚' };
const RU: Record<Type, string> = { pawn: 'Пешка', knight: 'Конь', bishop: 'Слон', rook: 'Ладья', queen: 'Ферзь', king: 'Король', guard: 'Страж', priest: 'Жрец' };
// * — эффект ветки ещё не реализован
const INFO: Record<Type, [string, string]> = {
  pawn: ['Рывок: ход на 2 вперёд (1 раз, с 4 ур. 2). 5 ур.: Герой', 'Стойкость: не берётся пешкой (с 4 ур. и Стражем)'],
  knight: ['Дальний прыжок 3×1 (1 раз, с 4 ур. 2)', 'Тень: отступление после взятия *'],
  bishop: ['Смена цвета: шаг по прямой (1 раз, с 4 ур. 2)', 'Проницаемый: сквозь свою фигуру (с 4 ур. любую)'],
  rook: ['Таран: сдвиг врага *', 'Крепость: +1 опыта союзникам за взятие (с 4 ур. радиус 2)'],
  queen: ['Мобильность: ход конём (1 раз, с 4 ур. 2). 5 ур.: +1 опыта', 'Двойной удар *. 5 ур.: +1 опыта'],
  king: ['Побег: ход конём (1 раз, с 4 ур. 2). 5 ур.: Указ', 'Вдохновение: +1 опыта союзникам за взятие. 5 ур.: Указ'],
  guard: ['Бастион: соседи не берутся пешками (с 4 ур. и Стражами)', 'Контратака *'],
  priest: ['Благословение: с 4 ур. один раз +2. 5 ур.: Апостол', 'Опека: соседи не берутся пешками (с 4 ур. и Стражами). 5 ур.: Апостол'],
};
const side = (c: string | null) => (c === 'w' ? 'Белые' : 'Чёрные');

export default function App() {
  const [s, setS] = useState<GameState>(newGame);
  const [sel, setSel] = useState<string | null>(null);
  const [bless, setBless] = useState(false);
  const [promo, setPromo] = useState<Move | null>(null);
  const picked = sel ? s.pieces[sel] : null;
  const all = sel ? legalMoves(s, sel) : [];
  const moves = all.filter(m => (m.kind === 'bless') === bless);
  const commit = (m: Move) => { setS(applyMove(s, m)); setSel(null); setBless(false); setPromo(null); };
  const click = (r: number, c: number) => {
    const m = moves.find(x => x.to.r === r && x.to.c === c);
    if (m && picked) {
      if (m.kind === 'move' && picked.type === 'pawn' && (r === 0 || r === 9)) setPromo(m); else commit(m);
    } else { const p = at(s, r, c); setSel(p && p.color === s.turn ? p.id : null); setBless(false); }
  };
  const choice = s.pendingChoices[0] ? s.pieces[s.pendingChoices[0]] : null;
  const over = s.winner !== null || s.status === 'stalemate';
  return <main>
    <div className="board">
      {Array.from({ length: 100 }, (_, i) => {
        const r = 9 - Math.floor(i / 10), c = i % 10, p = at(s, r, c);
        const relic = s.relics.find(x => x.cell.r === r && x.cell.c === c);
        const cls = ['cell', (r + c) % 2 ? 'light' : 'dark', isRelicSquare({ r, c }) && 'holy',
          s.lastMove && [s.lastMove.from, s.lastMove.to].some(q => q.r === r && q.c === c) && 'last',
          p && p.id === sel && 'sel', moves.some(m => m.to.r === r && m.to.c === c) && 'target',
          p?.type === 'king' && p.color === s.turn && inCheck(s, p.color) && 'check'].filter(Boolean).join(' ');
        return <button key={i} className={cls} onClick={() => click(r, c)} aria-label={name({ r, c }) + (p ? ' ' + RU[p.type] : '')}>
          {c === 0 && <small className="rank">{r + 1}</small>}{r === 0 && <small className="file">{FILES[c]}</small>}
          {relic && <span className={'relic ' + relic.color}>◆</span>}
          {p && <><span className={'piece ' + p.color}>{ICON[p.type]}</span><i>{p.level}{p.branch}</i><progress max={14} value={p.xp} /></>}
        </button>;
      })}
    </div>
    <aside>
      <h1>Шахматы 2: Эволюция</h1>
      <p><b>Ход: {side(s.turn)}</b>, №{Math.floor(s.ply / 2) + 1}{s.status === 'check' && ' — шах!'}</p>
      <button onClick={() => { setS(newGame()); setSel(null); setPromo(null); }}>Новая партия</button>
      <label><input type="checkbox" checked={s.settings.evolution} onChange={e => setS({ ...s, settings: { evolution: e.target.checked } })} /> Эволюционная победа</label>
      {canDeclareEvolution(s) && <button onClick={() => setS(declareEvolution(s))}>Объявить эволюционную победу</button>}
      {picked && <section>
        <b>{RU[picked.type]} {name(find(s, picked.id))}</b>
        <p>Уровень {picked.level}, опыт {picked.xp}{picked.level < 5 && ` из ${THRESHOLDS[picked.level]}`}</p>
        {picked.branch && <p>Ветка {picked.branch}: {INFO[picked.type][picked.branch === 'A' ? 0 : 1]}</p>}
        {all.some(m => m.kind === 'bless') && <button onClick={() => setBless(!bless)}>{bless ? 'Отменить благословение' : 'Благословить'}</button>}
      </section>}
      <h2>Ходы</h2><ol>{[...s.moveHistory].reverse().map(x => <li key={x}>{x}</li>)}</ol>
      <h2>Опыт и реликвии</h2><ol>{s.events.slice(-12).reverse().map((x, i) => <li key={i}>{x}</li>)}</ol>
    </aside>
    {(choice || promo || over) && <div className="shade"><div className="modal" role="dialog">
      {choice ? <><h2>{side(choice.color)}: {RU[choice.type]} {name(find(s, choice.id))}</h2>
        {(['A', 'B'] as const).map((b, i) => <button key={b} onClick={() => setS(chooseBranch(s, b))}>{b}. {INFO[choice.type][i]}</button>)}
        <small>* пока не реализовано</small></>
        : promo ? <><h2>Превращение пешки</h2>{(['queen', 'rook', 'bishop', 'knight', 'guard', 'priest'] as Type[]).map(t => <button key={t} onClick={() => commit({ ...promo, promotion: t })}>{ICON[t]} {RU[t]}</button>)}</>
          : <><h2>{s.status === 'stalemate' ? 'Пат — ничья' : `${side(s.winner)} победили: ${s.status === 'mate' ? 'мат' : 'эволюция'}`}</h2><button onClick={() => { setS(newGame()); setSel(null); }}>Новая партия</button></>}
    </div></div>}
  </main>;
}
