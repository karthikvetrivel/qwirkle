// ── Qwirkle Core Types ──

export const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'] as const;
export type Color = typeof COLORS[number];

export const SHAPES = ['circle', 'diamond', 'square', 'star', 'clover', 'cross'] as const;
export type Shape = typeof SHAPES[number];

export interface Tile {
  color: Color;
  shape: Shape;
}

/** Tile with a unique ID for tracking through bag/hand/board */
export interface TileInstance {
  id: number; // 0-107
  color: Color;
  shape: Shape;
}

export interface Position {
  row: number;
  col: number;
}

export interface PlacedTile {
  tile: TileInstance;
  pos: Position;
}

// ── Actions ──

export interface PlayAction {
  type: 'play';
  placements: PlacedTile[];
}

export interface TradeAction {
  type: 'trade';
  tileIds: number[];
}

export type Action = PlayAction | TradeAction;

export interface ActionLogEntry {
  turn: number;
  player: number;
  action: Action;
  score: number; // points earned this turn
}

// ── Game State ──

export interface PlayerState {
  hand: TileInstance[];
  score: number;
}

export interface GameState {
  /** Seed used for RNG */
  seed: number;
  /** Number of players (2-4) */
  numPlayers: number;
  /** Which player's turn (0-indexed) */
  currentPlayer: number;
  /** Player states */
  players: PlayerState[];
  /** Board: map from "row,col" to placed tile */
  board: Map<string, TileInstance>;
  /** Remaining tiles in the bag */
  bag: TileInstance[];
  /** Full action log */
  actionLog: ActionLogEntry[];
  /** Turn counter */
  turn: number;
  /** Is the game over? */
  gameOver: boolean;
  /** Winner(s) index */
  winners: number[];
  /** Who started the game */
  startingPlayer: number;
  /** Phase: 'playing' or 'finished' */
  phase: 'playing' | 'finished';
}

// ── Scoring result ──

export interface ScoringResult {
  totalScore: number;
  lineScores: { line: PlacedTile[]; score: number; isQwirkle: boolean }[];
}

// ── Validation ──

export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

// ── Serialization types for replay ──

export interface SerializedGameState {
  seed: number;
  numPlayers: number;
  currentPlayer: number;
  players: { hand: number[]; score: number }[]; // tile IDs
  board: { pos: [number, number]; tileId: number }[];
  bag: number[]; // tile IDs
  actionLog: SerializedActionLogEntry[];
  turn: number;
  gameOver: boolean;
  winners: number[];
  startingPlayer: number;
  phase: 'playing' | 'finished';
}

export interface SerializedActionLogEntry {
  turn: number;
  player: number;
  action: SerializedAction;
  score: number;
}

export interface SerializedPlayAction {
  type: 'play';
  placements: { tileId: number; pos: [number, number] }[];
}

export interface SerializedTradeAction {
  type: 'trade';
  tileIds: number[];
}

export type SerializedAction = SerializedPlayAction | SerializedTradeAction;

/** Saved game for replay */
export interface GameReplay {
  seed: number;
  numPlayers: number;
  actions: SerializedActionLogEntry[];
  finalScores: number[];
  finalState: SerializedGameState;
}

// ── Helpers ──

export function posKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function parsePos(key: string): Position {
  const [r, c] = key.split(',').map(Number);
  return { row: r, col: c };
}

export function tileEquals(a: Tile, b: Tile): boolean {
  return a.color === b.color && a.shape === b.shape;
}

export function tileStr(t: Tile): string {
  return `${t.color}-${t.shape}`;
}

export const TOTAL_TILES = 108; // 6 colors * 6 shapes * 3 copies
export const HAND_SIZE = 6;
export const MAX_LINE_LENGTH = 6;
export const QWIRKLE_BONUS = 6;
export const ENDGAME_BONUS = 6;
