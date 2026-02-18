import { useMemo, useState } from 'react';
import { useGame } from '../hooks/useGame.ts';
import { Board } from './Board.tsx';
import { PlayerHand, PlayerScore } from './PlayerHand.tsx';
import { GameControls } from './GameControls.tsx';
import { TurnHistory } from './TurnHistory.tsx';
import { GameSetup } from './GameSetup.tsx';
import { GameOver } from './GameOver.tsx';
import './MultiplayerGame.css';

export function LocalGame() {
  const game = useGame();
  const [showSetup, setShowSetup] = useState(true);

  const validPositions = useMemo(() => game.getValidPositions(), [
    game.state?.board, game.selectedTile, game.pendingPlacements,
  ]);

  const pendingTileIds = useMemo(
    () => new Set(game.pendingPlacements.map(p => p.tile.id)),
    [game.pendingPlacements]
  );

  if (showSetup || !game.state) {
    return (
      <GameSetup onStartGame={(numPlayers, seed) => {
        game.startGame(numPlayers, seed);
        setShowSetup(false);
      }} />
    );
  }

  const state = game.state;
  const currentPlayer = state.players[state.currentPlayer];
  const actionLog = state.actionLog.map(e => ({
    turn: e.turn,
    player: e.player,
    type: e.action.type,
    score: e.score,
    details: e.action.type === 'play'
      ? `Placed ${e.action.placements.length} tile${e.action.placements.length !== 1 ? 's' : ''}`
      : `Traded ${e.action.tileIds.length} tile${e.action.tileIds.length !== 1 ? 's' : ''}`,
  }));

  return (
    <div className="game-container">
      {/* Header */}
      <header className="game-header">
        <h1>Qwirkle</h1>
        <div className="game-header-info">
          <span>{state.bag.length} in bag</span>
          <span>Turn {state.turn}</span>
        </div>
      </header>

      {/* Middle: Board + Sidebar */}
      <div className="game-middle">
        {/* Board */}
        <Board
          board={state.board}
          pendingPlacements={game.pendingPlacements}
          validPositions={validPositions}
          onCellClick={game.placeTile}
          onRemovePending={game.removePending}
          selectedTile={game.selectedTile}
        />

        {/* Sidebar: scores + history */}
        <aside className="game-sidebar">
          <div>
            <h3 style={{
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--text-tertiary)',
              textTransform: 'uppercase',
              letterSpacing: '0.1em',
              marginBottom: 4,
            }}>
              Scores
            </h3>
            {state.players.map((player, i) => (
              <PlayerScore
                key={i}
                playerIndex={i}
                score={player.score}
                handSize={player.hand.length}
                isTurn={i === state.currentPlayer}
              />
            ))}
          </div>
          <div className="game-history">
            <TurnHistory log={actionLog} />
          </div>
        </aside>
      </div>

      {/* Bottom: current player hand + controls + feedback */}
      <div className="game-bottom">
        {/* Feedback line */}
        <div className="game-feedback">
          {game.validationError && (
            <span style={{ color: 'var(--error)' }}>
              {game.validationError}
            </span>
          )}
          {game.lastScore && !game.validationError && (
            <span style={{ color: 'var(--correct)', fontWeight: 600 }}>
              +{game.lastScore.total}
              {game.lastScore.lines.some(l => l.isQwirkle) && ' Qwirkle!'}
            </span>
          )}
          {!game.validationError && !game.lastScore && (
            <span style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>
              Player {state.currentPlayer + 1} — select a tile, then place it on the board
            </span>
          )}
        </div>

        {/* Tiles */}
        <div className="game-hand">
          <PlayerHand
            hand={currentPlayer.hand}
            selectedTile={game.selectedTile}
            onSelectTile={game.selectTile}
            tradeMode={game.tradeMode}
            selectedForTrade={game.selectedForTrade}
            onToggleTrade={game.toggleTradeSelection}
            pendingTileIds={pendingTileIds}
          />
        </div>

        {/* Controls */}
        <div className="game-controls">
          <GameControls
            canCommit={game.canCommit()}
            hasPending={game.pendingPlacements.length > 0}
            tradeMode={game.tradeMode}
            tradeCount={game.selectedForTrade.size}
            bagSize={state.bag.length}
            gameOver={state.gameOver}
            onCommit={game.commitMove}
            onCancel={game.cancelPlacements}
            onEnterTrade={game.enterTradeMode}
            onExitTrade={game.exitTradeMode}
            onConfirmTrade={game.confirmTrade}
            onDownloadReplay={game.downloadReplay}
          />
        </div>
      </div>

      {state.gameOver && (
        <GameOver
          scores={state.players.map(p => p.score)}
          winners={state.winners}
          onNewGame={() => setShowSetup(true)}
        />
      )}
    </div>
  );
}
