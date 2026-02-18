import {
  COLORS, SHAPES, Color, Shape,
  TileInstance, PlacedTile, Position,
  Action, PlayAction, TradeAction,
  ActionLogEntry, PlayerState, GameState,
  ValidationResult, ScoringResult,
  posKey, parsePos, tileEquals, tileStr,
  TOTAL_TILES, HAND_SIZE, MAX_LINE_LENGTH, QWIRKLE_BONUS, ENDGAME_BONUS,
} from './types.js';
import { SeededRNG } from './rng.js';

// ── Create all 108 tiles ──

export function createAllTiles(): TileInstance[] {
  const tiles: TileInstance[] = [];
  let id = 0;
  for (let copy = 0; copy < 3; copy++) {
    for (const color of COLORS) {
      for (const shape of SHAPES) {
        tiles.push({ id, color, shape });
        id++;
      }
    }
  }
  return tiles;
}

// ── Tile lookup ──

let tileRegistry: TileInstance[] | null = null;

export function getTileById(id: number): TileInstance {
  if (!tileRegistry) {
    tileRegistry = createAllTiles();
  }
  return tileRegistry[id];
}

// ── Determine starting player ──
// Rule: player with the largest set of tiles sharing one attribute (color or shape) with no duplicates.
// Tie-break: lower seat index.

function largestMatchingSet(hand: TileInstance[]): number {
  let maxSize = 0;

  // Check by color: how many distinct shapes per color
  for (const color of COLORS) {
    const shapes = new Set<Shape>();
    for (const t of hand) {
      if (t.color === color) shapes.add(t.shape);
    }
    maxSize = Math.max(maxSize, shapes.size);
  }

  // Check by shape: how many distinct colors per shape
  for (const shape of SHAPES) {
    const colors = new Set<Color>();
    for (const t of hand) {
      if (t.shape === shape) colors.add(t.color);
    }
    maxSize = Math.max(maxSize, colors.size);
  }

  return maxSize;
}

export function determineStartingPlayer(players: PlayerState[]): number {
  let bestPlayer = 0;
  let bestSize = 0;

  for (let i = 0; i < players.length; i++) {
    const size = largestMatchingSet(players[i].hand);
    if (size > bestSize) {
      bestSize = size;
      bestPlayer = i;
    }
    // Tie-break: lower seat index wins (already handled by > not >=)
  }

  return bestPlayer;
}

// ── Initialize a new game ──

export function createGame(numPlayers: number, seed: number): GameState {
  if (numPlayers < 2 || numPlayers > 4) {
    throw new Error(`Invalid number of players: ${numPlayers}. Must be 2-4.`);
  }

  const rng = new SeededRNG(seed);
  const allTiles = createAllTiles();
  rng.shuffle(allTiles);

  const bag = [...allTiles];
  const players: PlayerState[] = [];

  for (let i = 0; i < numPlayers; i++) {
    const hand = bag.splice(0, HAND_SIZE);
    players.push({ hand, score: 0 });
  }

  const startingPlayer = determineStartingPlayer(players);

  return {
    seed,
    numPlayers,
    currentPlayer: startingPlayer,
    players,
    board: new Map(),
    bag,
    actionLog: [],
    turn: 0,
    gameOver: false,
    winners: [],
    startingPlayer,
    phase: 'playing',
  };
}

// ── Board helpers ──

export function getBoardTile(state: GameState, row: number, col: number): TileInstance | undefined {
  return state.board.get(posKey(row, col));
}

function getNeighbors(row: number, col: number): Position[] {
  return [
    { row: row - 1, col },
    { row: row + 1, col },
    { row, col: col - 1 },
    { row, col: col + 1 },
  ];
}

function hasAdjacentTile(state: GameState, row: number, col: number): boolean {
  return getNeighbors(row, col).some(p => state.board.has(posKey(p.row, p.col)));
}

// ── Get line in a direction from a position ──
// Returns all tiles in a continuous line in the given direction (not including the start pos)

function getLineInDirection(
  board: Map<string, TileInstance>,
  row: number, col: number,
  dRow: number, dCol: number
): PlacedTile[] {
  const result: PlacedTile[] = [];
  let r = row + dRow;
  let c = col + dCol;
  while (board.has(posKey(r, c))) {
    result.push({ tile: board.get(posKey(r, c))!, pos: { row: r, col: c } });
    r += dRow;
    c += dCol;
  }
  return result;
}

/** Get the full horizontal line through (row, col) including the tile at that position */
function getHorizontalLine(board: Map<string, TileInstance>, row: number, col: number): PlacedTile[] {
  const tile = board.get(posKey(row, col));
  if (!tile) return [];

  const left = getLineInDirection(board, row, col, 0, -1).reverse();
  const right = getLineInDirection(board, row, col, 0, 1);
  return [...left, { tile, pos: { row, col } }, ...right];
}

/** Get the full vertical line through (row, col) including the tile at that position */
function getVerticalLine(board: Map<string, TileInstance>, row: number, col: number): PlacedTile[] {
  const tile = board.get(posKey(row, col));
  if (!tile) return [];

  const up = getLineInDirection(board, row, col, -1, 0).reverse();
  const down = getLineInDirection(board, row, col, 1, 0);
  return [...up, { tile, pos: { row, col } }, ...down];
}

// ── Validate a line ──

function validateLine(line: PlacedTile[]): ValidationResult {
  if (line.length === 0) return { valid: true };
  if (line.length === 1) return { valid: true };
  if (line.length > MAX_LINE_LENGTH) {
    return { valid: false, reason: `Line length ${line.length} exceeds maximum of ${MAX_LINE_LENGTH}` };
  }

  // Check: all same color with distinct shapes, OR all same shape with distinct colors
  const allSameColor = line.every(t => t.tile.color === line[0].tile.color);
  const allSameShape = line.every(t => t.tile.shape === line[0].tile.shape);

  if (!allSameColor && !allSameShape) {
    return { valid: false, reason: `Line has mixed attributes: tiles don't share a single color or shape` };
  }

  if (allSameColor) {
    // All shapes must be distinct
    const shapes = line.map(t => t.tile.shape);
    const uniqueShapes = new Set(shapes);
    if (uniqueShapes.size !== shapes.length) {
      return { valid: false, reason: `Color line has duplicate shapes: ${shapes.join(', ')}` };
    }
  }

  if (allSameShape) {
    // All colors must be distinct
    const colors = line.map(t => t.tile.color);
    const uniqueColors = new Set(colors);
    if (uniqueColors.size !== colors.length) {
      return { valid: false, reason: `Shape line has duplicate colors: ${colors.join(', ')}` };
    }
  }

  return { valid: true };
}

// ── Validate a play action ──

export function validatePlay(state: GameState, action: PlayAction): ValidationResult {
  const { placements } = action;

  if (placements.length === 0) {
    return { valid: false, reason: 'Must place at least one tile' };
  }

  const player = state.players[state.currentPlayer];

  // Check player owns all tiles
  const handIds = new Set(player.hand.map(t => t.id));
  for (const p of placements) {
    if (!handIds.has(p.tile.id)) {
      return { valid: false, reason: `Player doesn't have tile ${p.tile.id} in hand` };
    }
  }

  // Check no duplicate tile IDs in placement
  const placedIds = new Set(placements.map(p => p.tile.id));
  if (placedIds.size !== placements.length) {
    return { valid: false, reason: 'Duplicate tile IDs in placement' };
  }

  // Check all positions are empty on the board
  for (const p of placements) {
    if (state.board.has(posKey(p.pos.row, p.pos.col))) {
      return { valid: false, reason: `Position (${p.pos.row},${p.pos.col}) is already occupied` };
    }
  }

  // Check no duplicate positions
  const posSet = new Set(placements.map(p => posKey(p.pos.row, p.pos.col)));
  if (posSet.size !== placements.length) {
    return { valid: false, reason: 'Duplicate positions in placement' };
  }

  // All tiles must be in the same row or same column
  const rows = new Set(placements.map(p => p.pos.row));
  const cols = new Set(placements.map(p => p.pos.col));
  const sameRow = rows.size === 1;
  const sameCol = cols.size === 1;

  if (!sameRow && !sameCol) {
    return { valid: false, reason: 'All tiles must be placed in the same row or column' };
  }

  // Temporarily place tiles on board to validate lines
  const tempBoard = new Map(state.board);
  for (const p of placements) {
    tempBoard.set(posKey(p.pos.row, p.pos.col), p.tile);
  }

  // First move: board was empty, tiles must connect to each other
  const isFirstMove = state.board.size === 0;

  if (isFirstMove) {
    // On first move, all tiles must form a single connected line
    // They're already in same row/col, so just verify they're contiguous
    if (placements.length === 1) {
      // Single tile is always valid for first move
    }
  } else {
    // At least one placed tile must be adjacent to an existing board tile
    const connectsToBoard = placements.some(p => hasAdjacentTile(state, p.pos.row, p.pos.col));
    if (!connectsToBoard) {
      return { valid: false, reason: 'Placed tiles must connect to the existing board' };
    }
  }

  // If multiple tiles in same row: verify they form a contiguous sequence in that row
  // (there can be existing board tiles filling gaps)
  if (sameRow && placements.length > 1) {
    const row = placements[0].pos.row;
    const allCols = placements.map(p => p.pos.col).sort((a, b) => a - b);
    const minCol = allCols[0];
    const maxCol = allCols[allCols.length - 1];
    // Every position between min and max must be filled (on board or newly placed)
    for (let c = minCol; c <= maxCol; c++) {
      if (!tempBoard.has(posKey(row, c))) {
        return { valid: false, reason: `Gap at (${row},${c}) — tiles must be contiguous in line` };
      }
    }
  }

  if (sameCol && placements.length > 1) {
    const col = placements[0].pos.col;
    const allRows = placements.map(p => p.pos.row).sort((a, b) => a - b);
    const minRow = allRows[0];
    const maxRow = allRows[allRows.length - 1];
    for (let r = minRow; r <= maxRow; r++) {
      if (!tempBoard.has(posKey(r, col))) {
        return { valid: false, reason: `Gap at (${r},${col}) — tiles must be contiguous in line` };
      }
    }
  }

  // Validate all affected lines
  for (const p of placements) {
    const hLine = getHorizontalLine(tempBoard, p.pos.row, p.pos.col);
    if (hLine.length > 1) {
      const v = validateLine(hLine);
      if (!v.valid) return { valid: false, reason: `Horizontal line at row ${p.pos.row}: ${v.reason}` };
    }

    const vLine = getVerticalLine(tempBoard, p.pos.row, p.pos.col);
    if (vLine.length > 1) {
      const v = validateLine(vLine);
      if (!v.valid) return { valid: false, reason: `Vertical line at col ${p.pos.col}: ${v.reason}` };
    }
  }

  return { valid: true };
}

// ── Validate trade action ──

export function validateTrade(state: GameState, action: TradeAction): ValidationResult {
  if (action.tileIds.length === 0) {
    return { valid: false, reason: 'Must trade at least one tile' };
  }

  const player = state.players[state.currentPlayer];
  const handIds = new Set(player.hand.map(t => t.id));

  for (const id of action.tileIds) {
    if (!handIds.has(id)) {
      return { valid: false, reason: `Player doesn't have tile ${id} in hand` };
    }
  }

  // Check no duplicates in trade
  const tradeSet = new Set(action.tileIds);
  if (tradeSet.size !== action.tileIds.length) {
    return { valid: false, reason: 'Duplicate tile IDs in trade' };
  }

  // Must have tiles in bag to trade
  if (state.bag.length === 0) {
    return { valid: false, reason: 'Cannot trade when bag is empty' };
  }

  // Can only trade up to bag size tiles
  if (action.tileIds.length > state.bag.length) {
    return { valid: false, reason: `Cannot trade ${action.tileIds.length} tiles when bag only has ${state.bag.length}` };
  }

  return { valid: true };
}

// ── Scoring ──

export function scorePlay(state: GameState, action: PlayAction): ScoringResult {
  const { placements } = action;

  // Temporarily place tiles
  const tempBoard = new Map(state.board);
  for (const p of placements) {
    tempBoard.set(posKey(p.pos.row, p.pos.col), p.tile);
  }

  const lineScores: ScoringResult['lineScores'] = [];
  const scoredLines = new Set<string>(); // avoid double-counting the same line

  for (const p of placements) {
    // Horizontal line
    const hLine = getHorizontalLine(tempBoard, p.pos.row, p.pos.col);
    if (hLine.length > 1) {
      // Create a unique key for this line
      const lineKey = `h:${p.pos.row}:${hLine[0].pos.col}:${hLine[hLine.length - 1].pos.col}`;
      if (!scoredLines.has(lineKey)) {
        scoredLines.add(lineKey);
        const isQwirkle = hLine.length === MAX_LINE_LENGTH;
        const score = hLine.length + (isQwirkle ? QWIRKLE_BONUS : 0);
        lineScores.push({ line: hLine, score, isQwirkle });
      }
    }

    // Vertical line
    const vLine = getVerticalLine(tempBoard, p.pos.row, p.pos.col);
    if (vLine.length > 1) {
      const lineKey = `v:${p.pos.col}:${vLine[0].pos.row}:${vLine[vLine.length - 1].pos.row}`;
      if (!scoredLines.has(lineKey)) {
        scoredLines.add(lineKey);
        const isQwirkle = vLine.length === MAX_LINE_LENGTH;
        const score = vLine.length + (isQwirkle ? QWIRKLE_BONUS : 0);
        lineScores.push({ line: vLine, score, isQwirkle });
      }
    }
  }

  let totalScore = lineScores.reduce((sum, ls) => sum + ls.score, 0);

  // Special case: if a single tile is placed and forms no lines (isolated tile or first single tile),
  // it scores 1 point
  if (lineScores.length === 0 && placements.length >= 1) {
    totalScore = placements.length;
  }

  return { totalScore, lineScores };
}

// ── Apply action ──

export function applyAction(state: GameState, action: Action, rng: SeededRNG): { state: GameState; score: number } {
  if (state.gameOver) {
    throw new Error('Cannot apply action: game is over');
  }

  if (action.type === 'play') {
    const validation = validatePlay(state, action);
    if (!validation.valid) {
      throw new Error(`Invalid play: ${validation.reason}`);
    }

    const scoring = scorePlay(state, action);
    const player = state.players[state.currentPlayer];

    // Remove tiles from hand
    const placedIds = new Set(action.placements.map(p => p.tile.id));
    player.hand = player.hand.filter(t => !placedIds.has(t.id));

    // Place tiles on board
    for (const p of action.placements) {
      state.board.set(posKey(p.pos.row, p.pos.col), p.tile);
    }

    // Add score
    player.score += scoring.totalScore;

    // Draw new tiles
    const drawCount = Math.min(action.placements.length, state.bag.length);
    for (let i = 0; i < drawCount; i++) {
      player.hand.push(state.bag.pop()!);
    }

    // Log action
    state.actionLog.push({
      turn: state.turn,
      player: state.currentPlayer,
      action,
      score: scoring.totalScore,
    });

    // Check endgame: player emptied hand and bag is empty
    if (player.hand.length === 0 && state.bag.length === 0) {
      player.score += ENDGAME_BONUS;
      state.turn++;
      state.gameOver = true;
      state.phase = 'finished';
      state.winners = getWinners(state);
      return { state, score: scoring.totalScore };
    }

    // Advance turn
    state.turn++;
    state.currentPlayer = (state.currentPlayer + 1) % state.numPlayers;

    // Check if all players are stuck (no one can play and bag is empty)
    if (state.bag.length === 0) {
      let allStuck = true;
      for (let i = 0; i < state.numPlayers; i++) {
        if (getLegalPlacements(state, i).length > 0) {
          allStuck = false;
          break;
        }
      }
      if (allStuck) {
        state.gameOver = true;
        state.phase = 'finished';
        state.winners = getWinners(state);
      }
    }

    return { state, score: scoring.totalScore };

  } else if (action.type === 'trade') {
    const validation = validateTrade(state, action);
    if (!validation.valid) {
      throw new Error(`Invalid trade: ${validation.reason}`);
    }

    const player = state.players[state.currentPlayer];
    const tradedTiles: TileInstance[] = [];

    // Remove tiles from hand
    const tradeIds = new Set(action.tileIds);
    player.hand = player.hand.filter(t => {
      if (tradeIds.has(t.id)) {
        tradedTiles.push(t);
        return false;
      }
      return true;
    });

    // Draw new tiles first
    const drawCount = Math.min(tradedTiles.length, state.bag.length);
    for (let i = 0; i < drawCount; i++) {
      player.hand.push(state.bag.pop()!);
    }

    // Put traded tiles back in bag and shuffle
    state.bag.push(...tradedTiles);
    rng.shuffle(state.bag);

    // Log action
    state.actionLog.push({
      turn: state.turn,
      player: state.currentPlayer,
      action,
      score: 0,
    });

    // Advance turn
    state.turn++;
    state.currentPlayer = (state.currentPlayer + 1) % state.numPlayers;

    return { state, score: 0 };
  }

  throw new Error(`Unknown action type: ${(action as any).type}`);
}

// ── Get winners ──

function getWinners(state: GameState): number[] {
  const maxScore = Math.max(...state.players.map(p => p.score));
  return state.players
    .map((p, i) => ({ idx: i, score: p.score }))
    .filter(p => p.score === maxScore)
    .map(p => p.idx);
}

// ── Legal move generation ──

/** Get all legal single-tile placements for a given player */
export function getLegalPlacements(state: GameState, playerIdx?: number): PlayAction[] {
  const pIdx = playerIdx ?? state.currentPlayer;
  const player = state.players[pIdx];
  const legalMoves: PlayAction[] = [];

  if (state.board.size === 0) {
    // First move: can place at (0,0) and extend from there
    // For simplicity, generate single tile at origin and multi-tile from there
    for (const tile of player.hand) {
      legalMoves.push({
        type: 'play',
        placements: [{ tile, pos: { row: 0, col: 0 } }],
      });
    }
    return legalMoves;
  }

  // Find all positions adjacent to existing board tiles
  const candidates = new Set<string>();
  for (const key of state.board.keys()) {
    const pos = parsePos(key);
    for (const n of getNeighbors(pos.row, pos.col)) {
      const nKey = posKey(n.row, n.col);
      if (!state.board.has(nKey)) {
        candidates.add(nKey);
      }
    }
  }

  // Try each tile in each candidate position
  for (const tile of player.hand) {
    for (const candKey of candidates) {
      const pos = parsePos(candKey);
      const action: PlayAction = {
        type: 'play',
        placements: [{ tile, pos }],
      };
      const validation = validatePlay(state, action);
      if (validation.valid) {
        legalMoves.push(action);
      }
    }
  }

  return legalMoves;
}

/** Get all legal multi-tile placements (computationally expensive - used for heuristic agents) */
export function getAllLegalMoves(state: GameState, playerIdx?: number): PlayAction[] {
  const pIdx = playerIdx ?? state.currentPlayer;
  const player = state.players[pIdx];

  if (state.board.size === 0) {
    return getFirstMoveLegalPlays(player.hand);
  }

  // Get all candidate positions
  const candidates: Position[] = [];
  const candidateSet = new Set<string>();
  for (const key of state.board.keys()) {
    const pos = parsePos(key);
    for (const n of getNeighbors(pos.row, pos.col)) {
      const nKey = posKey(n.row, n.col);
      if (!state.board.has(nKey) && !candidateSet.has(nKey)) {
        candidateSet.add(nKey);
        candidates.push(n);
      }
    }
  }

  const legalMoves: PlayAction[] = [];

  // Generate single tile placements
  for (const tile of player.hand) {
    for (const pos of candidates) {
      const action: PlayAction = { type: 'play', placements: [{ tile, pos }] };
      if (validatePlay(state, action).valid) {
        legalMoves.push(action);
      }
    }
  }

  // Generate multi-tile placements: try placing tiles in lines
  // For each valid single-tile placement, try extending with more tiles from hand
  // This is a BFS approach: place one tile, then try adding more in the same line
  const seen = new Set<string>();

  function moveKey(action: PlayAction): string {
    const sorted = [...action.placements]
      .map(p => `${p.tile.id}@${p.pos.row},${p.pos.col}`)
      .sort()
      .join('|');
    return sorted;
  }

  function tryExtend(current: PlayAction, remainingHand: TileInstance[]) {
    const key = moveKey(current);
    if (seen.has(key)) return;
    seen.add(key);

    if (current.placements.length > 1) {
      legalMoves.push(current);
    }

    if (remainingHand.length === 0) return;

    // Determine the line direction from current placements
    const rows = new Set(current.placements.map(p => p.pos.row));
    const cols = new Set(current.placements.map(p => p.pos.col));

    // Extension candidates: positions that extend the current line
    const extPositions: Position[] = [];

    if (current.placements.length === 1) {
      // Can extend in any direction
      const p = current.placements[0].pos;
      // Try all adjacent empty positions (including newly placed positions in tempBoard context)
      const tempBoard = new Map(state.board);
      for (const pl of current.placements) {
        tempBoard.set(posKey(pl.pos.row, pl.pos.col), pl.tile);
      }

      // Horizontal extensions
      for (let dc = -1; dc <= 1; dc += 2) {
        let c = p.col + dc;
        while (tempBoard.has(posKey(p.row, c))) c += dc;
        extPositions.push({ row: p.row, col: c });
      }
      // Vertical extensions
      for (let dr = -1; dr <= 1; dr += 2) {
        let r = p.row + dr;
        while (tempBoard.has(posKey(r, p.col))) r += dr;
        extPositions.push({ row: r, col: p.col });
      }
    } else if (rows.size === 1) {
      // Horizontal line: extend left or right
      const row = current.placements[0].pos.row;
      const tempBoard = new Map(state.board);
      for (const pl of current.placements) {
        tempBoard.set(posKey(pl.pos.row, pl.pos.col), pl.tile);
      }
      // Find leftmost and rightmost
      const allCols = current.placements.map(p => p.pos.col);
      let minCol = Math.min(...allCols);
      let maxCol = Math.max(...allCols);
      // Extend left past existing board tiles
      let c = minCol - 1;
      while (tempBoard.has(posKey(row, c))) c--;
      extPositions.push({ row, col: c });
      // Extend right past existing board tiles
      c = maxCol + 1;
      while (tempBoard.has(posKey(row, c))) c++;
      extPositions.push({ row, col: c });
    } else if (cols.size === 1) {
      // Vertical line: extend up or down
      const col = current.placements[0].pos.col;
      const tempBoard = new Map(state.board);
      for (const pl of current.placements) {
        tempBoard.set(posKey(pl.pos.row, pl.pos.col), pl.tile);
      }
      const allRows = current.placements.map(p => p.pos.row);
      let minRow = Math.min(...allRows);
      let maxRow = Math.max(...allRows);
      let r = minRow - 1;
      while (tempBoard.has(posKey(r, col))) r--;
      extPositions.push({ row: r, col });
      r = maxRow + 1;
      while (tempBoard.has(posKey(r, col))) r++;
      extPositions.push({ row: r, col });
    }

    // Try each remaining tile at each extension position
    for (let i = 0; i < remainingHand.length; i++) {
      const tile = remainingHand[i];
      for (const pos of extPositions) {
        const newAction: PlayAction = {
          type: 'play',
          placements: [...current.placements, { tile, pos }],
        };
        if (validatePlay(state, newAction).valid) {
          const newRemaining = [...remainingHand.slice(0, i), ...remainingHand.slice(i + 1)];
          tryExtend(newAction, newRemaining);
        }
      }
    }
  }

  // Start extension from each single-tile placement
  for (const tile of player.hand) {
    for (const pos of candidates) {
      const action: PlayAction = { type: 'play', placements: [{ tile, pos }] };
      if (validatePlay(state, action).valid) {
        const remaining = player.hand.filter(t => t.id !== tile.id);
        tryExtend(action, remaining);
      }
    }
  }

  return legalMoves;
}

/** Generate all legal first moves */
function getFirstMoveLegalPlays(hand: TileInstance[]): PlayAction[] {
  const moves: PlayAction[] = [];
  const seen = new Set<string>();

  function moveKey(tiles: TileInstance[]): string {
    return tiles.map(t => t.id).sort((a, b) => a - b).join(',');
  }

  // Try all subsets of tiles that form a valid line
  // Place them starting at (0,0) horizontally
  function trySubsets(selected: TileInstance[], remaining: TileInstance[]) {
    if (selected.length > 0) {
      const key = moveKey(selected);
      if (!seen.has(key)) {
        // Place selected tiles in a row starting at (0,0)
        const placements = selected.map((tile, i) => ({
          tile,
          pos: { row: 0, col: i },
        }));
        const action: PlayAction = { type: 'play', placements };
        // Validate: check the line is valid
        if (selected.length === 1 || isValidLineGroup(selected)) {
          seen.add(key);
          moves.push(action);
        }
      }
    }

    if (selected.length >= HAND_SIZE) return;

    for (let i = 0; i < remaining.length; i++) {
      trySubsets(
        [...selected, remaining[i]],
        remaining.slice(i + 1)
      );
    }
  }

  trySubsets([], hand);
  return moves;
}

function isValidLineGroup(tiles: TileInstance[]): boolean {
  if (tiles.length <= 1) return true;
  if (tiles.length > MAX_LINE_LENGTH) return false;

  const allSameColor = tiles.every(t => t.color === tiles[0].color);
  const allSameShape = tiles.every(t => t.shape === tiles[0].shape);

  if (!allSameColor && !allSameShape) return false;

  if (allSameColor) {
    const shapes = new Set(tiles.map(t => t.shape));
    if (shapes.size !== tiles.length) return false;
  }
  if (allSameShape) {
    const colors = new Set(tiles.map(t => t.color));
    if (colors.size !== tiles.length) return false;
  }

  return true;
}

// ── Invariant checker ──

export function checkInvariants(state: GameState): ValidationResult {
  // 1. Total tile count must be 108
  const handTileCount = state.players.reduce((sum, p) => sum + p.hand.length, 0);
  const boardTileCount = state.board.size;
  const bagTileCount = state.bag.length;
  const totalCount = handTileCount + boardTileCount + bagTileCount;

  if (totalCount !== TOTAL_TILES) {
    return {
      valid: false,
      reason: `Tile count mismatch: hands(${handTileCount}) + board(${boardTileCount}) + bag(${bagTileCount}) = ${totalCount}, expected ${TOTAL_TILES}`
    };
  }

  // 2. No duplicate tile IDs
  const allIds = new Set<number>();
  for (const p of state.players) {
    for (const t of p.hand) {
      if (allIds.has(t.id)) return { valid: false, reason: `Duplicate tile ID ${t.id} in hands` };
      allIds.add(t.id);
    }
  }
  for (const [, t] of state.board) {
    if (allIds.has(t.id)) return { valid: false, reason: `Duplicate tile ID ${t.id} on board` };
    allIds.add(t.id);
  }
  for (const t of state.bag) {
    if (allIds.has(t.id)) return { valid: false, reason: `Duplicate tile ID ${t.id} in bag` };
    allIds.add(t.id);
  }

  // 3. Validate all lines on the board
  const visited = new Set<string>();
  for (const key of state.board.keys()) {
    const pos = parsePos(key);

    // Check horizontal line
    const hKey = `h:${pos.row}`;
    if (!visited.has(hKey + ':' + pos.col)) {
      const hLine = getHorizontalLine(state.board, pos.row, pos.col);
      if (hLine.length > 1) {
        for (const pt of hLine) visited.add(hKey + ':' + pt.pos.col);
        const v = validateLine(hLine);
        if (!v.valid) return { valid: false, reason: `Board line invalid: ${v.reason} at row ${pos.row}` };
      }
    }

    // Check vertical line
    const vKey = `v:${pos.col}`;
    if (!visited.has(vKey + ':' + pos.row)) {
      const vLine = getVerticalLine(state.board, pos.row, pos.col);
      if (vLine.length > 1) {
        for (const pt of vLine) visited.add(vKey + ':' + pt.pos.row);
        const v = validateLine(vLine);
        if (!v.valid) return { valid: false, reason: `Board line invalid: ${v.reason} at col ${pos.col}` };
      }
    }
  }

  // 4. Hand sizes: during play, should be <= 6 (might be less near endgame when bag is empty)
  for (let i = 0; i < state.players.length; i++) {
    if (state.players[i].hand.length > HAND_SIZE) {
      return { valid: false, reason: `Player ${i} has ${state.players[i].hand.length} tiles in hand (max ${HAND_SIZE})` };
    }
  }

  // 5. Board connectivity check (skip if board is empty)
  if (state.board.size > 0) {
    const boardKeys = [...state.board.keys()];
    const connVisited = new Set<string>();
    const queue = [boardKeys[0]];
    connVisited.add(boardKeys[0]);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      const pos = parsePos(curr);
      for (const n of getNeighbors(pos.row, pos.col)) {
        const nk = posKey(n.row, n.col);
        if (state.board.has(nk) && !connVisited.has(nk)) {
          connVisited.add(nk);
          queue.push(nk);
        }
      }
    }

    if (connVisited.size !== state.board.size) {
      return { valid: false, reason: `Board is not fully connected: ${connVisited.size} connected vs ${state.board.size} total tiles` };
    }
  }

  // 6. Scores should be non-negative
  for (let i = 0; i < state.players.length; i++) {
    if (state.players[i].score < 0) {
      return { valid: false, reason: `Player ${i} has negative score: ${state.players[i].score}` };
    }
  }

  return { valid: true };
}

// ── Serialization ──

export function serializeState(state: GameState): any {
  return {
    seed: state.seed,
    numPlayers: state.numPlayers,
    currentPlayer: state.currentPlayer,
    players: state.players.map(p => ({
      hand: p.hand.map(t => t.id),
      score: p.score,
    })),
    board: [...state.board.entries()].map(([key, tile]) => {
      const pos = parsePos(key);
      return { pos: [pos.row, pos.col], tileId: tile.id };
    }),
    bag: state.bag.map(t => t.id),
    actionLog: state.actionLog.map(e => ({
      turn: e.turn,
      player: e.player,
      action: serializeAction(e.action),
      score: e.score,
    })),
    turn: state.turn,
    gameOver: state.gameOver,
    winners: state.winners,
    startingPlayer: state.startingPlayer,
    phase: state.phase,
  };
}

function serializeAction(action: Action): any {
  if (action.type === 'play') {
    return {
      type: 'play',
      placements: action.placements.map(p => ({
        tileId: p.tile.id,
        pos: [p.pos.row, p.pos.col],
      })),
    };
  } else {
    return {
      type: 'trade',
      tileIds: action.tileIds,
    };
  }
}

export function deserializeAction(data: any): Action {
  if (data.type === 'play') {
    return {
      type: 'play',
      placements: data.placements.map((p: any) => ({
        tile: getTileById(p.tileId),
        pos: { row: p.pos[0], col: p.pos[1] },
      })),
    };
  } else {
    return {
      type: 'trade',
      tileIds: data.tileIds,
    };
  }
}

export function createReplay(state: GameState): any {
  return {
    seed: state.seed,
    numPlayers: state.numPlayers,
    actions: state.actionLog.map(e => ({
      turn: e.turn,
      player: e.player,
      action: serializeAction(e.action),
      score: e.score,
    })),
    finalScores: state.players.map(p => p.score),
    finalState: serializeState(state),
  };
}

/** Replay a game from seed and action log, verifying each step */
export function replayGame(replay: any): { state: GameState; errors: string[] } {
  const errors: string[] = [];
  const state = createGame(replay.numPlayers, replay.seed);
  const rng = new SeededRNG(replay.seed);

  // Advance RNG past initial shuffle - recreate the same sequence
  // The game creation already consumed some RNG, so we need a fresh one for trades
  // Actually, we need the RNG in the same state as after game creation
  // Let's create a parallel RNG that matches
  const allTiles = createAllTiles();
  rng.shuffle(allTiles); // This matches what createGame does

  for (let i = 0; i < replay.actions.length; i++) {
    const entry = replay.actions[i];
    const action = deserializeAction(entry.action);

    try {
      const result = applyAction(state, action, rng);
      if (result.score !== entry.score) {
        errors.push(`Turn ${entry.turn}: score mismatch - got ${result.score}, expected ${entry.score}`);
      }
    } catch (e: any) {
      errors.push(`Turn ${entry.turn}: ${e.message}`);
    }

    const inv = checkInvariants(state);
    if (!inv.valid) {
      errors.push(`Turn ${entry.turn}: invariant violation - ${inv.reason}`);
    }
  }

  // Verify final scores
  if (replay.finalScores) {
    for (let i = 0; i < state.players.length; i++) {
      if (state.players[i].score !== replay.finalScores[i]) {
        errors.push(`Final score mismatch for player ${i}: got ${state.players[i].score}, expected ${replay.finalScores[i]}`);
      }
    }
  }

  return { state, errors };
}
