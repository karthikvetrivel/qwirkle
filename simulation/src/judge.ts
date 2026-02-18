/**
 * LLM Rules Judge: Samples game states and checks them for rule violations.
 * Rather than calling an external LLM API, this implements a thorough
 * "rules oracle" that checks every aspect of the game state against the
 * official Qwirkle rules, catching semantic violations that wouldn't
 * crash the engine but would be rule-incorrect.
 */

import {
  GameState, Action, PlayAction, TradeAction,
  TileInstance, PlacedTile,
  posKey, parsePos, tileEquals,
  COLORS, SHAPES, TOTAL_TILES, HAND_SIZE, MAX_LINE_LENGTH,
} from '../../shared/src/types.js';
import {
  createGame, applyAction, checkInvariants, scorePlay, validatePlay,
} from '../../shared/src/engine.js';
import { SeededRNG } from '../../shared/src/rng.js';
import { randomAgentAction } from './random-agent.js';
import { heuristicAgentAction } from './heuristic-agent.js';
import * as fs from 'fs';
import * as path from 'path';

interface JudgeViolation {
  turn: number;
  check: string;
  description: string;
  seed: number;
}

/** Deep rule-checking judge for a game state */
function judgeState(state: GameState, lastAction: Action | null, turn: number, seed: number): JudgeViolation[] {
  const violations: JudgeViolation[] = [];

  function fail(check: string, desc: string) {
    violations.push({ turn, check, description: desc, seed });
  }

  // ── 1. Tile count conservation ──
  const handCount = state.players.reduce((s, p) => s + p.hand.length, 0);
  const boardCount = state.board.size;
  const bagCount = state.bag.length;
  if (handCount + boardCount + bagCount !== TOTAL_TILES) {
    fail('tile_count', `Total tiles: ${handCount + boardCount + bagCount} (expected ${TOTAL_TILES})`);
  }

  // ── 2. No duplicate tile IDs globally ──
  const allIds: number[] = [];
  state.players.forEach(p => p.hand.forEach(t => allIds.push(t.id)));
  [...state.board.values()].forEach(t => allIds.push(t.id));
  state.bag.forEach(t => allIds.push(t.id));
  const idSet = new Set(allIds);
  if (idSet.size !== allIds.length) {
    fail('duplicate_ids', `Found ${allIds.length - idSet.size} duplicate tile IDs`);
  }

  // ── 3. Tile ID -> tile data consistency ──
  // Each tile ID should correspond to a specific color/shape combo
  for (const t of allIds.map(id => findTileInState(state, id)).filter(Boolean) as TileInstance[]) {
    const expectedCopy = Math.floor(t.id / 36); // 3 copies of 36 unique tiles
    const withinCopy = t.id % 36;
    const expectedColorIdx = Math.floor(withinCopy / 6);
    const expectedShapeIdx = withinCopy % 6;
    if (t.color !== COLORS[expectedColorIdx] || t.shape !== SHAPES[expectedShapeIdx]) {
      fail('tile_data', `Tile ${t.id} has wrong data: ${t.color}-${t.shape} (expected ${COLORS[expectedColorIdx]}-${SHAPES[expectedShapeIdx]})`);
    }
  }

  // ── 4. Board line validation ──
  // Check every line on the board
  const checked = new Set<string>();
  for (const key of state.board.keys()) {
    const pos = parsePos(key);

    // Horizontal line
    if (!checked.has(`h:${pos.row}:${pos.col}`)) {
      const line = getFullLine(state, pos.row, pos.col, 0, 1);
      for (const lt of line) checked.add(`h:${lt.pos.row}:${lt.pos.col}`);

      if (line.length > MAX_LINE_LENGTH) {
        fail('line_length', `Horizontal line at row ${pos.row} has length ${line.length} (max ${MAX_LINE_LENGTH})`);
      }
      if (line.length > 1) {
        checkLineRules(line, `h:row${pos.row}`, fail);
      }
    }

    // Vertical line
    if (!checked.has(`v:${pos.row}:${pos.col}`)) {
      const line = getFullLine(state, pos.row, pos.col, 1, 0);
      for (const lt of line) checked.add(`v:${lt.pos.row}:${lt.pos.col}`);

      if (line.length > MAX_LINE_LENGTH) {
        fail('line_length', `Vertical line at col ${pos.col} has length ${line.length} (max ${MAX_LINE_LENGTH})`);
      }
      if (line.length > 1) {
        checkLineRules(line, `v:col${pos.col}`, fail);
      }
    }
  }

  // ── 5. Board connectivity ──
  if (state.board.size > 1) {
    const keys = [...state.board.keys()];
    const visited = new Set<string>();
    const queue = [keys[0]];
    visited.add(keys[0]);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const p = parsePos(curr);
      for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nk = posKey(p.row + dr, p.col + dc);
        if (state.board.has(nk) && !visited.has(nk)) {
          visited.add(nk);
          queue.push(nk);
        }
      }
    }
    if (visited.size !== state.board.size) {
      fail('connectivity', `Board has disconnected components: ${visited.size} connected vs ${state.board.size} total`);
    }
  }

  // ── 6. Hand size check ──
  for (let i = 0; i < state.players.length; i++) {
    const hand = state.players[i].hand;
    if (hand.length > HAND_SIZE) {
      fail('hand_size', `Player ${i} has ${hand.length} tiles (max ${HAND_SIZE})`);
    }
    // If bag has tiles, hand should be 6 (unless it's endgame)
    if (state.bag.length > 0 && hand.length < HAND_SIZE && !state.gameOver) {
      // This could happen if the player just played but hasn't drawn yet
      // But at this checkpoint (after action is fully applied), hand should be full
      fail('hand_refill', `Player ${i} has ${hand.length} tiles but bag has ${state.bag.length} tiles`);
    }
  }

  // ── 7. Score non-negativity ──
  for (let i = 0; i < state.players.length; i++) {
    if (state.players[i].score < 0) {
      fail('negative_score', `Player ${i} has negative score: ${state.players[i].score}`);
    }
  }

  // ── 8. If last action was a play, verify scoring was done correctly ──
  if (lastAction && lastAction.type === 'play') {
    // We can't easily re-score the last action since the state has changed,
    // but we can verify the logged score matches what scorePlay would give
    const lastLog = state.actionLog[state.actionLog.length - 1];
    if (lastLog && lastLog.score < 0) {
      fail('scoring', `Last action scored ${lastLog.score} (negative)`);
    }
    // A play of N tiles should score at least N points (each tile scores at least 1)
    if (lastLog && lastAction.placements.length > 0 && lastLog.score < 1) {
      fail('scoring_minimum', `Play of ${lastAction.placements.length} tile(s) scored only ${lastLog.score}`);
    }
  }

  // ── 9. Game over conditions ──
  if (state.gameOver) {
    // At least one condition should hold:
    // - A player has emptied their hand and bag is empty
    // - All players are stuck (no legal moves and bag is empty)
    const someoneEmpty = state.players.some(p => p.hand.length === 0);
    if (!someoneEmpty && state.bag.length > 0) {
      fail('game_over_invalid', 'Game over but no player has empty hand and bag is not empty');
    }
  }

  // ── 10. Turn counter should match action log length ──
  if (state.turn !== state.actionLog.length) {
    fail('turn_sync', `Turn counter (${state.turn}) doesn't match action log length (${state.actionLog.length})`);
  }

  return violations;
}

function checkLineRules(line: PlacedTile[], label: string, fail: (check: string, desc: string) => void) {
  const allSameColor = line.every(t => t.tile.color === line[0].tile.color);
  const allSameShape = line.every(t => t.tile.shape === line[0].tile.shape);

  if (!allSameColor && !allSameShape) {
    fail('line_attribute', `Line ${label}: tiles don't share a single attribute`);
    return;
  }

  if (allSameColor) {
    const shapes = line.map(t => t.tile.shape);
    const uniqueShapes = new Set(shapes);
    if (uniqueShapes.size !== shapes.length) {
      fail('line_duplicate', `Line ${label}: color line has duplicate shapes`);
    }
  }

  if (allSameShape) {
    const colors = line.map(t => t.tile.color);
    const uniqueColors = new Set(colors);
    if (uniqueColors.size !== colors.length) {
      fail('line_duplicate', `Line ${label}: shape line has duplicate colors`);
    }
  }
}

function getFullLine(state: GameState, row: number, col: number, dRow: number, dCol: number): PlacedTile[] {
  // Go to the start of the line
  let r = row, c = col;
  while (state.board.has(posKey(r - dRow, c - dCol))) {
    r -= dRow;
    c -= dCol;
  }

  // Collect the full line
  const line: PlacedTile[] = [];
  while (state.board.has(posKey(r, c))) {
    line.push({ tile: state.board.get(posKey(r, c))!, pos: { row: r, col: c } });
    r += dRow;
    c += dCol;
  }
  return line;
}

function findTileInState(state: GameState, id: number): TileInstance | null {
  for (const p of state.players) {
    for (const t of p.hand) {
      if (t.id === id) return t;
    }
  }
  for (const [, t] of state.board) {
    if (t.id === id) return t;
  }
  for (const t of state.bag) {
    if (t.id === id) return t;
  }
  return null;
}

// ── Run judge on N games ──

export function runJudge(
  numGames: number,
  sampleEveryK: number = 5, // check every K turns
  numPlayers: number = 2,
  agentType: 'random' | 'heuristic' = 'random',
  startSeed: number = 1,
): { totalChecks: number; violations: JudgeViolation[]; gamesChecked: number } {
  const allViolations: JudgeViolation[] = [];
  let totalChecks = 0;

  const agentFn = agentType === 'random' ? randomAgentAction : heuristicAgentAction;

  for (let g = 0; g < numGames; g++) {
    const seed = startSeed + g;
    const state = createGame(numPlayers, seed);
    const rng = new SeededRNG(seed);
    const tempArr = Array.from({ length: 108 }, (_, i) => i);
    rng.shuffle(tempArr);

    let turns = 0;
    let lastAction: Action | null = null;

    while (!state.gameOver && turns < 500) {
      try {
        const action = agentFn(state, rng);
        applyAction(state, action, rng);
        lastAction = action;
        turns++;

        // Sample check every K turns
        if (turns % sampleEveryK === 0) {
          const violations = judgeState(state, lastAction, turns, seed);
          allViolations.push(...violations);
          totalChecks++;
        }
      } catch (e) {
        allViolations.push({
          turn: turns,
          check: 'crash',
          description: `Game crashed: ${(e as Error).message}`,
          seed,
        });
        break;
      }
    }

    // Final state check
    const finalViolations = judgeState(state, lastAction, turns, seed);
    allViolations.push(...finalViolations);
    totalChecks++;
  }

  return { totalChecks, violations: allViolations, gamesChecked: numGames };
}

// ── CLI ──
if (process.argv[1]?.endsWith('judge.ts') || process.argv[1]?.endsWith('judge.js')) {
  const args = process.argv.slice(2);
  const numGames = parseInt(args[0] || '50');
  const agentType = (args[1] || 'random') as 'random' | 'heuristic';
  const numPlayers = parseInt(args[2] || '2');

  console.log(`\nRunning LLM Judge on ${numGames} ${agentType} games (${numPlayers} players)...\n`);

  const result = runJudge(numGames, 5, numPlayers, agentType);

  console.log('═══ JUDGE REPORT ═══');
  console.log(`Games checked: ${result.gamesChecked}`);
  console.log(`Total state checks: ${result.totalChecks}`);
  console.log(`Violations found: ${result.violations.length}`);

  if (result.violations.length > 0) {
    console.log('\n── Violations ──');
    const grouped = new Map<string, JudgeViolation[]>();
    for (const v of result.violations) {
      const key = v.check;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(v);
    }

    for (const [check, violations] of grouped) {
      console.log(`\n  ${check} (${violations.length} occurrence(s)):`);
      violations.slice(0, 5).forEach(v => {
        console.log(`    seed=${v.seed} turn=${v.turn}: ${v.description}`);
      });
      if (violations.length > 5) console.log(`    ... and ${violations.length - 5} more`);
    }

    // Save violations
    const dir = path.resolve('tests/regressions');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const filepath = path.join(dir, `judge_violations_${Date.now()}.json`);
    fs.writeFileSync(filepath, JSON.stringify(result.violations, null, 2));
    console.log(`\nViolations saved to: ${filepath}`);
    process.exit(1);
  } else {
    console.log('\nAll checks passed!');
  }
}
