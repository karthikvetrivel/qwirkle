import { useMemo, useState } from 'react';
import { useGame } from '../hooks/useGame.ts';
import { Board } from './Board.tsx';
import { PlayerHand, PlayerScore } from './PlayerHand.tsx';
import { GameControls } from './GameControls.tsx';
import { TurnHistory } from './TurnHistory.tsx';
import { GameSetup } from './GameSetup.tsx';
import { GameOver } from './GameOver.tsx';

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
    <div style={{
      height: '100vh',
      display: 'flex',
      flexDirection: 'column',
      background: 'var(--bg)',
      overflow: 'hidden',
    }}>
      {/* Header */}
      <header style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '10px 24px',
        borderBottom: '1px solid var(--border)',
        flexShrink: 0,
      }}>
        <h1 style={{
          fontFamily: 'var(--font-serif)',
          fontSize: 22,
          fontWeight: 700,
          color: 'var(--text-primary)',
          letterSpacing: '-0.01em',
        }}>
          Qwirkle
        </h1>
        <div style={{
          display: 'flex',
          gap: 20,
          alignItems: 'center',
          fontSize: 13,
          color: 'var(--text-tertiary)',
          fontVariantNumeric: 'tabular-nums',
        }}>
          <span>{state.bag.length} in bag</span>
          <span>Turn {state.turn}</span>
        </div>
      </header>

      {/* Middle: Board + Sidebar */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0 }}>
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
        <aside style={{
          width: 260,
          borderLeft: '1px solid var(--border)',
          padding: '16px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          overflowY: 'auto',
          flexShrink: 0,
        }}>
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
          <TurnHistory log={actionLog} />
        </aside>
      </div>

      {/* Bottom: current player hand + controls + feedback */}
      <div style={{
        borderTop: '1px solid var(--border)',
        background: 'var(--surface)',
        padding: '16px 24px 20px',
        flexShrink: 0,
      }}>
        {/* Feedback line */}
        <div style={{
          height: 20,
          marginBottom: 10,
          textAlign: 'center',
          fontSize: 14,
        }}>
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
        <div style={{ marginBottom: 14 }}>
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
        <div style={{ display: 'flex', justifyContent: 'center' }}>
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
