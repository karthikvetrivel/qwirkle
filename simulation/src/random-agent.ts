import {
  GameState, Action, PlayAction, TradeAction,
  getLegalPlacements, validateTrade,
} from '../../shared/src/engine.js';
import { SeededRNG } from '../../shared/src/rng.js';

/**
 * Random agent: picks a uniformly random legal action each turn.
 * If no legal placements exist, trades random tiles.
 */
export function randomAgentAction(state: GameState, rng: SeededRNG): Action {
  const legalPlays = getLegalPlacements(state);

  if (legalPlays.length > 0) {
    // Pick a random legal placement
    const idx = rng.nextInt(0, legalPlays.length);
    return legalPlays[idx];
  }

  // No legal placements: must trade
  const player = state.players[state.currentPlayer];

  if (state.bag.length === 0) {
    // Can't trade either - this shouldn't happen if the game handles stuck players
    // Return a trade of 0 tiles (will be caught as invalid)
    throw new Error('No legal moves and bag is empty - game should have ended');
  }

  // Trade random number of tiles (1 to min(hand size, bag size))
  const maxTrade = Math.min(player.hand.length, state.bag.length);
  const tradeCount = rng.nextInt(1, maxTrade + 1);

  // Pick random tiles from hand to trade
  const handCopy = [...player.hand];
  rng.shuffle(handCopy);
  const tileIds = handCopy.slice(0, tradeCount).map(t => t.id);

  return { type: 'trade', tileIds };
}
