export type Color = 'w' | 'b';
export type Type = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king' | 'guard' | 'priest';
export interface Sq { r: number; c: number } // r=0 — первая горизонталь
export interface Piece { id: string; color: Color; type: Type; level: number; xp: number; branch: null | 'A' | 'B'; abilityUses: Record<string, number> }
export interface Move { pieceId: string; to: Sq; kind: 'move' | 'bless' | 'push'; ability?: string; amount?: number; promotion?: Type }
export interface Relic { cell: Sq; color: Color; expiresAtPly: number }
export interface GameState {
  follow?: { pieceId: string; from: Sq; options: string[]; countered?: boolean } | null;
  board: (string | null)[][]; pieces: Record<string, Piece>; turn: Color; ply: number;
  relics: Relic[]; pendingChoices: string[]; status: 'playing' | 'check' | 'mate' | 'stalemate' | 'evolution';
  winner: Color | null; settings: { evolution: boolean }; moveHistory: string[]; events: string[];
  lastMove: { from: Sq; to: Sq } | null;
}
