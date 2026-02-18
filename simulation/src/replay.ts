import { replayGame } from '../../shared/src/engine.js';
import * as fs from 'fs';

/**
 * CLI: Replay a saved game and verify correctness.
 * Usage: npx tsx simulation/src/replay.ts <replay-file.json>
 */

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: npx tsx simulation/src/replay.ts <replay-file.json>');
  process.exit(1);
}

const file = args[0];
if (!fs.existsSync(file)) {
  console.error(`File not found: ${file}`);
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
const replay = data.replay || data;

console.log(`Replaying game: seed=${replay.seed}, players=${replay.numPlayers}, actions=${replay.actions.length}`);

const result = replayGame(replay);

if (result.errors.length === 0) {
  console.log('Replay successful! No errors found.');
  console.log(`Final scores: ${result.state.players.map(p => p.score).join(', ')}`);
  console.log(`Game over: ${result.state.gameOver}`);
  console.log(`Winners: ${result.state.winners.join(', ')}`);
} else {
  console.error(`Replay found ${result.errors.length} error(s):`);
  result.errors.forEach(e => console.error(`  - ${e}`));
  process.exit(1);
}
