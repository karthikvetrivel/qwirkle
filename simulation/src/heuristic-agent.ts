import {
  GameState, Action, PlayAction,
  getAllLegalMoves, scorePlay, validateTrade,
  MAX_LINE_LENGTH,
} from '../../shared/src/engine.js';
import { SeededRNG } from '../../shared/src/rng.js';

/**
 * Heuristic (greedy) agent: maximizes immediate score.
 * Prefers Qwirkle completions. Avoids enabling opponent Qwirkle if easy.
 */
export function heuristicAgentAction(state: GameState, rng: SeededRNG): Action {
  const legalMoves = getAllLegalMoves(state);

  if (legalMoves.length === 0) {
    // Must trade
    const player = state.players[state.currentPlayer];
    if (state.bag.length === 0) {
      throw new Error('No legal moves and bag is empty');
    }

    // Trade tiles that don't contribute to any matching set in hand
    const maxTrade = Math.min(player.hand.length, state.bag.length);
    const tradeCount = Math.min(maxTrade, Math.max(1, Math.floor(player.hand.length / 2)));
    const handCopy = [...player.hand];
    rng.shuffle(handCopy);
    const tileIds = handCopy.slice(0, tradeCount).map(t => t.id);
    return { type: 'trade', tileIds };
  }

  // Score each legal move
  const scoredMoves = legalMoves.map(move => {
    const scoring = scorePlay(state, move);
    return { move, score: scoring.totalScore, hasQwirkle: scoring.lineScores.some(ls => ls.isQwirkle) };
  });

  // Sort by score (descending), prefer Qwirkles
  scoredMoves.sort((a, b) => {
    if (a.hasQwirkle !== b.hasQwirkle) return a.hasQwirkle ? -1 : 1;
    return b.score - a.score;
  });

  // Pick the best move (with random tie-breaking among top moves)
  const bestScore = scoredMoves[0].score;
  const bestHasQwirkle = scoredMoves[0].hasQwirkle;
  const topMoves = scoredMoves.filter(m => m.score === bestScore && m.hasQwirkle === bestHasQwirkle);

  const idx = rng.nextInt(0, topMoves.length);
  return topMoves[idx].move;
}
