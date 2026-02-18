import {
  GameState, Action,
  createGame, applyAction, checkInvariants, createReplay, serializeState,
} from '../../shared/src/engine.js';
import { SeededRNG } from '../../shared/src/rng.js';
import { randomAgentAction } from './random-agent.js';
import { heuristicAgentAction } from './heuristic-agent.js';
import * as fs from 'fs';
import * as path from 'path';

export type AgentType = 'random' | 'heuristic';

export interface SimulationResult {
  seed: number;
  numPlayers: number;
  turns: number;
  scores: number[];
  winners: number[];
  error?: string;
  invariantViolation?: string;
}

export interface FuzzReport {
  agentType: AgentType;
  totalGames: number;
  successfulGames: number;
  crashes: string[];
  invariantViolations: string[];
  deadlocks: string[];
  averageTurns: number;
  averageScores: number[];
}

const MAX_TURNS = 500; // Safety limit to detect deadlocks

export function runSingleGame(
  seed: number,
  numPlayers: number,
  agentType: AgentType,
  verbose = false,
): SimulationResult {
  const state = createGame(numPlayers, seed);
  const rng = new SeededRNG(seed);
  // Advance RNG past initial shuffle to match game creation
  const tempTiles = Array.from({ length: 108 }, (_, i) => i);
  rng.shuffle(tempTiles);

  let turns = 0;
  const agentFn = agentType === 'random' ? randomAgentAction : heuristicAgentAction;

  while (!state.gameOver && turns < MAX_TURNS) {
    try {
      const action = agentFn(state, rng);

      if (verbose) {
        const p = state.currentPlayer;
        if (action.type === 'play') {
          console.log(`Turn ${turns} P${p}: play ${action.placements.length} tile(s)`);
        } else {
          console.log(`Turn ${turns} P${p}: trade ${action.tileIds.length} tile(s)`);
        }
      }

      const result = applyAction(state, action, rng);

      // Check invariants after every move
      const inv = checkInvariants(state);
      if (!inv.valid) {
        const replay = createReplay(state);
        saveFailure(seed, numPlayers, agentType, 'invariant', inv.reason!, state, replay);
        return {
          seed, numPlayers, turns,
          scores: state.players.map(p => p.score),
          winners: state.winners,
          invariantViolation: inv.reason,
        };
      }

      turns++;
    } catch (e: any) {
      const replay = createReplay(state);
      saveFailure(seed, numPlayers, agentType, 'crash', e.message, state, replay);
      return {
        seed, numPlayers, turns,
        scores: state.players.map(p => p.score),
        winners: [],
        error: e.message,
      };
    }
  }

  if (turns >= MAX_TURNS && !state.gameOver) {
    const replay = createReplay(state);
    saveFailure(seed, numPlayers, agentType, 'deadlock', `Game did not end after ${MAX_TURNS} turns`, state, replay);
    return {
      seed, numPlayers, turns,
      scores: state.players.map(p => p.score),
      winners: [],
      error: `Deadlock: game did not end after ${MAX_TURNS} turns`,
    };
  }

  return {
    seed, numPlayers, turns,
    scores: state.players.map(p => p.score),
    winners: state.winners,
  };
}

function saveFailure(
  seed: number,
  numPlayers: number,
  agentType: AgentType,
  failureType: string,
  description: string,
  state: GameState,
  replay: any,
) {
  const dir = path.resolve('tests/regressions');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const timestamp = Date.now();
  const filename = `${failureType}_seed${seed}_${timestamp}.json`;
  const filepath = path.join(dir, filename);

  const artifact = {
    failureType,
    description,
    seed,
    numPlayers,
    agentType,
    timestamp: new Date().toISOString(),
    replay,
  };

  fs.writeFileSync(filepath, JSON.stringify(artifact, null, 2));
  console.error(`Failure saved: ${filepath}`);
}

export function runFuzz(
  agentType: AgentType,
  numGames: number,
  numPlayers = 2,
  startSeed = 1,
  verbose = false,
): FuzzReport {
  const report: FuzzReport = {
    agentType,
    totalGames: numGames,
    successfulGames: 0,
    crashes: [],
    invariantViolations: [],
    deadlocks: [],
    averageTurns: 0,
    averageScores: Array(numPlayers).fill(0),
  };

  let totalTurns = 0;
  const scoreAccum = Array(numPlayers).fill(0);

  for (let i = 0; i < numGames; i++) {
    const seed = startSeed + i;
    if (verbose && i % 100 === 0) {
      console.log(`Running game ${i + 1}/${numGames} (seed: ${seed})...`);
    }

    const result = runSingleGame(seed, numPlayers, agentType, false);

    if (result.error) {
      if (result.error.startsWith('Deadlock')) {
        report.deadlocks.push(`seed=${seed}: ${result.error}`);
      } else {
        report.crashes.push(`seed=${seed}: ${result.error}`);
      }
    } else if (result.invariantViolation) {
      report.invariantViolations.push(`seed=${seed}: ${result.invariantViolation}`);
    } else {
      report.successfulGames++;
      totalTurns += result.turns;
      for (let p = 0; p < numPlayers; p++) {
        scoreAccum[p] += result.scores[p];
      }
    }
  }

  if (report.successfulGames > 0) {
    report.averageTurns = totalTurns / report.successfulGames;
    report.averageScores = scoreAccum.map(s => Math.round(s / report.successfulGames));
  }

  return report;
}

// ── CLI entry point ──

if (process.argv[1]?.endsWith('runner.ts') || process.argv[1]?.endsWith('runner.js')) {
  const args = process.argv.slice(2);
  const agentType = (args[0] || 'random') as AgentType;
  const numGames = parseInt(args[1] || '100');
  const numPlayers = parseInt(args[2] || '2');
  const startSeed = parseInt(args[3] || '1');

  console.log(`\nRunning ${numGames} ${agentType} games with ${numPlayers} players (seeds ${startSeed}-${startSeed + numGames - 1})...\n`);

  const report = runFuzz(agentType, numGames, numPlayers, startSeed, true);

  console.log('\n═══ FUZZ REPORT ═══');
  console.log(`Agent: ${report.agentType}`);
  console.log(`Games: ${report.totalGames}`);
  console.log(`Successful: ${report.successfulGames}`);
  console.log(`Crashes: ${report.crashes.length}`);
  console.log(`Invariant violations: ${report.invariantViolations.length}`);
  console.log(`Deadlocks: ${report.deadlocks.length}`);
  console.log(`Avg turns: ${report.averageTurns.toFixed(1)}`);
  console.log(`Avg scores: ${report.averageScores.join(', ')}`);

  if (report.crashes.length > 0) {
    console.log('\n── Crashes ──');
    report.crashes.slice(0, 10).forEach(c => console.log(`  ${c}`));
    if (report.crashes.length > 10) console.log(`  ... and ${report.crashes.length - 10} more`);
  }
  if (report.invariantViolations.length > 0) {
    console.log('\n── Invariant Violations ──');
    report.invariantViolations.slice(0, 10).forEach(v => console.log(`  ${v}`));
    if (report.invariantViolations.length > 10) console.log(`  ... and ${report.invariantViolations.length - 10} more`);
  }
  if (report.deadlocks.length > 0) {
    console.log('\n── Deadlocks ──');
    report.deadlocks.slice(0, 10).forEach(d => console.log(`  ${d}`));
  }

  // Exit with error code if any failures
  if (report.crashes.length > 0 || report.invariantViolations.length > 0 || report.deadlocks.length > 0) {
    process.exit(1);
  }
}
