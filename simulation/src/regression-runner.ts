import { replayGame, createGame, applyAction, checkInvariants } from '../../shared/src/engine.js';
import { SeededRNG } from '../../shared/src/rng.js';
import { randomAgentAction } from './random-agent.js';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Run all regression tests from tests/regressions/
 * Supports two test types:
 * - Replay tests: have a `replay` field with full action log to replay
 * - Invariant tests: have `test_type: "invariant_check"` and run a fresh game to verify
 */

const regressionsDir = path.resolve('tests/regressions');

if (!fs.existsSync(regressionsDir)) {
  console.log('No regressions directory found. All clear!');
  process.exit(0);
}

const files = fs.readdirSync(regressionsDir).filter(f => f.endsWith('.json'));

if (files.length === 0) {
  console.log('No regression test files found. All clear!');
  process.exit(0);
}

console.log(`Running ${files.length} regression test(s)...\n`);

let passed = 0;
let failed = 0;

for (const file of files) {
  const filepath = path.join(regressionsDir, file);
  const data = JSON.parse(fs.readFileSync(filepath, 'utf-8'));

  try {
    if (data.test_type === 'invariant_check') {
      // Run a fresh game with the given seed and verify invariants
      const seed = data.seed || 1;
      const numPlayers = data.numPlayers || 2;
      const state = createGame(numPlayers, seed);
      const rng = new SeededRNG(seed);
      const tempArr = Array.from({ length: 108 }, (_, i) => i);
      rng.shuffle(tempArr);

      let turns = 0;
      let error: string | null = null;

      while (!state.gameOver && turns < 500) {
        const action = randomAgentAction(state, rng);
        applyAction(state, action, rng);
        turns++;

        // Check the specific invariant
        if (data.check?.includes('turn') && state.turn !== state.actionLog.length) {
          error = `turn_sync: state.turn=${state.turn} != actionLog.length=${state.actionLog.length} at turn ${turns}`;
          break;
        }

        const inv = checkInvariants(state);
        if (!inv.valid) {
          error = inv.reason!;
          break;
        }
      }

      if (error) {
        console.log(`  FAIL: ${file} (${error})`);
        failed++;
      } else {
        console.log(`  PASS: ${file}`);
        passed++;
      }
    } else {
      // Standard replay test
      const replay = data.replay || data;
      if (!replay || !replay.actions) {
        console.log(`  SKIP: ${file} (no replay data)`);
        passed++;
        continue;
      }
      const result = replayGame(replay);
      if (result.errors.length === 0) {
        console.log(`  PASS: ${file}`);
        passed++;
      } else {
        console.log(`  FAIL: ${file}`);
        result.errors.forEach(e => console.log(`    - ${e}`));
        failed++;
      }
    }
  } catch (e: any) {
    console.log(`  FAIL: ${file} (${e.message})`);
    failed++;
  }
}

console.log(`\n${passed} passed, ${failed} failed out of ${files.length} regression test(s).`);

if (failed > 0) {
  process.exit(1);
}
