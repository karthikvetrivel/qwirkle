import { useState, useMemo, useCallback } from 'react';
import type { TileInstance, PlayAction, Position } from '@shared/types.ts';
import { posKey, parsePos } from '@shared/types.ts';
import { validatePlay } from '@shared/engine.ts';
import type { ClientGameState, RoomPlayer } from '../hooks/useRoom.ts';
import type { PendingPlacement } from '../hooks/useGame.ts';
import { Board } from './Board.tsx';
import { PlayerHand } from './PlayerHand.tsx';
import { GameControls } from './GameControls.tsx';
import { TurnHistory } from './TurnHistory.tsx';
import { GameOver } from './GameOver.tsx';

interface MultiplayerGameProps {
  game: ClientGameState;
  players: RoomPlayer[];
  playerId: string;
  onProposeAction: (action: any) => void;
  actionRejection: string | null;
  lastAction: { player: number; score: number; type: string } | null;
}

export function MultiplayerGame({
  game, players, playerId, onProposeAction, actionRejection, lastAction,
}: MultiplayerGameProps) {
  const [pendingPlacements, setPendingPlacements] = useState<PendingPlacement[]>([]);
  const [selectedTile, setSelectedTile] = useState<TileInstance | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [tradeMode, setTradeMode] = useState(false);
  const [selectedForTrade, setSelectedForTrade] = useState<Set<number>>(new Set());

  const isMyTurn = game.currentPlayer === game.yourSeatIndex;
  const myHand = game.yourHand;

  // Build a board Map from the server's array format
  const boardMap = useMemo(() => {
    const map = new Map<string, TileInstance>();
    for (const { row, col, tile } of game.board) {
      map.set(posKey(row, col), tile);
    }
    return map;
  }, [game.board]);

  // Build a fake GameState-like object for validatePlay
  const fakeState = useMemo(() => ({
    board: boardMap,
    currentPlayer: game.yourSeatIndex,
    players: game.players.map((p, i) => ({
      hand: i === game.yourSeatIndex ? [...myHand] : [],
      score: p.score,
    })),
    bag: new Array(game.bagSize),
    numPlayers: game.players.length,
    gameOver: game.gameOver,
    seed: game.seed,
    actionLog: [],
    turn: game.turn,
    winners: game.winners,
    startingPlayer: 0,
    phase: game.phase,
  }), [boardMap, game, myHand]);

  const pendingTileIds = useMemo(
    () => new Set(pendingPlacements.map(p => p.tile.id)),
    [pendingPlacements],
  );

  // Valid positions for current selected tile
  const validPositions = useMemo(() => {
    if (!selectedTile || !isMyTurn) return new Set<string>();

    const valid = new Set<string>();

    if (boardMap.size === 0 && pendingPlacements.length === 0) {
      valid.add(posKey(0, 0));
      return valid;
    }

    const allOccupied = new Set<string>(boardMap.keys());
    for (const p of pendingPlacements) {
      allOccupied.add(posKey(p.pos.row, p.pos.col));
    }

    const candidates = new Set<string>();
    for (const key of allOccupied) {
      const pos = parsePos(key);
      for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nk = posKey(pos.row + dr, pos.col + dc);
        if (!allOccupied.has(nk)) candidates.add(nk);
      }
    }

    for (const candKey of candidates) {
      const pos = parsePos(candKey);
      const newPlacements = [
        ...pendingPlacements.map(p => ({ tile: p.tile, pos: p.pos })),
        { tile: selectedTile, pos },
      ];
      const action: PlayAction = { type: 'play', placements: newPlacements };
      if (validatePlay(fakeState as any, action).valid) {
        valid.add(candKey);
      }
    }

    return valid;
  }, [selectedTile, isMyTurn, boardMap, pendingPlacements, fakeState]);

  const canCommit = useMemo(() => {
    if (!isMyTurn || pendingPlacements.length === 0) return false;
    const action: PlayAction = {
      type: 'play',
      placements: pendingPlacements.map(p => ({ tile: p.tile, pos: p.pos })),
    };
    return validatePlay(fakeState as any, action).valid;
  }, [isMyTurn, pendingPlacements, fakeState]);

  // Reset pending state when turn changes (our action was applied)
  const prevTurnRef = useMemo(() => ({ turn: game.turn }), [game.turn]);
  useMemo(() => {
    // Clear pending when game state changes
    setPendingPlacements([]);
    setSelectedTile(null);
    setValidationError(null);
    setTradeMode(false);
    setSelectedForTrade(new Set());
  }, [game.turn, game.currentPlayer]);

  const placeTile = useCallback((row: number, col: number) => {
    if (!selectedTile || !isMyTurn) return;

    if (boardMap.has(posKey(row, col))) {
      setValidationError('Position already occupied');
      return;
    }
    if (pendingPlacements.some(p => p.pos.row === row && p.pos.col === col)) {
      setValidationError('Position already has a pending tile');
      return;
    }

    const newPlacements = [
      ...pendingPlacements.map(p => ({ tile: p.tile, pos: p.pos })),
      { tile: selectedTile, pos: { row, col } },
    ];
    const action: PlayAction = { type: 'play', placements: newPlacements };
    const validation = validatePlay(fakeState as any, action);

    if (!validation.valid) {
      setValidationError(validation.reason || 'Invalid placement');
      return;
    }

    setPendingPlacements([...pendingPlacements, { tile: selectedTile, pos: { row, col } }]);
    setSelectedTile(null);
    setValidationError(null);
  }, [selectedTile, isMyTurn, boardMap, pendingPlacements, fakeState]);

  const removePending = useCallback((index: number) => {
    setPendingPlacements(prev => prev.filter((_, i) => i !== index));
    setValidationError(null);
  }, []);

  const commitMove = useCallback(() => {
    if (!isMyTurn || pendingPlacements.length === 0) return;
    onProposeAction({
      type: 'play',
      placements: pendingPlacements.map(p => ({
        tileId: p.tile.id,
        pos: [p.pos.row, p.pos.col],
      })),
    });
  }, [isMyTurn, pendingPlacements, onProposeAction]);

  const cancelPlacements = useCallback(() => {
    setPendingPlacements([]);
    setSelectedTile(null);
    setValidationError(null);
  }, []);

  const enterTradeMode = useCallback(() => {
    setPendingPlacements([]);
    setSelectedTile(null);
    setTradeMode(true);
    setSelectedForTrade(new Set());
    setValidationError(null);
  }, []);

  const exitTradeMode = useCallback(() => {
    setTradeMode(false);
    setSelectedForTrade(new Set());
    setValidationError(null);
  }, []);

  const toggleTradeSelection = useCallback((tileId: number) => {
    setSelectedForTrade(prev => {
      const next = new Set(prev);
      if (next.has(tileId)) next.delete(tileId);
      else next.add(tileId);
      return next;
    });
  }, []);

  const confirmTrade = useCallback(() => {
    if (!isMyTurn || selectedForTrade.size === 0) return;
    onProposeAction({
      type: 'trade',
      tileIds: [...selectedForTrade],
    });
  }, [isMyTurn, selectedForTrade, onProposeAction]);

  const displayError = actionRejection || validationError;

  // Build player names list for score display
  const playerNames = players.map(p => p.name);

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
          <span>{game.bagSize} in bag</span>
          <span>Turn {game.turn}</span>
        </div>
      </header>

      {/* Middle: Board + Sidebar */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0 }}>
        <Board
          board={boardMap}
          pendingPlacements={pendingPlacements}
          validPositions={validPositions}
          onCellClick={placeTile}
          onRemovePending={removePending}
          selectedTile={selectedTile}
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
            {game.players.map((p, i) => {
              const rp = players.find(rp => rp.seatIndex === i);
              return (
                <div key={i} style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 0',
                  borderBottom: '1px solid var(--border-light)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{
                      fontFamily: 'var(--font-serif)',
                      fontWeight: 700,
                      fontSize: 15,
                      color: 'var(--text-primary)',
                    }}>
                      {rp?.name ?? `Player ${i + 1}`}
                      {i === game.yourSeatIndex && (
                        <span style={{
                          fontSize: 10,
                          fontWeight: 600,
                          color: 'var(--text-tertiary)',
                          marginLeft: 6,
                        }}>
                          (you)
                        </span>
                      )}
                    </span>
                    {i === game.currentPlayer && (
                      <span style={{
                        fontSize: 10,
                        fontWeight: 600,
                        color: 'var(--correct)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                        background: 'rgba(106, 170, 100, 0.12)',
                        padding: '2px 7px',
                        borderRadius: 3,
                      }}>
                        Turn
                      </span>
                    )}
                    {rp && !rp.connected && (
                      <span style={{
                        fontSize: 10,
                        fontWeight: 600,
                        color: 'var(--text-tertiary)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                      }}>
                        offline
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
                    <span style={{
                      fontSize: 12,
                      color: 'var(--text-tertiary)',
                      fontVariantNumeric: 'tabular-nums',
                    }}>
                      {p.handSize} tiles
                    </span>
                    <span style={{
                      fontSize: 22,
                      fontWeight: 700,
                      fontFamily: 'var(--font-serif)',
                      color: 'var(--text-primary)',
                      fontVariantNumeric: 'tabular-nums',
                      minWidth: 40,
                      textAlign: 'right',
                    }}>
                      {p.score}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <TurnHistory log={game.actionLog.map(e => ({
            ...e,
            details: e.details,
            player: e.player,
          }))} playerNames={playerNames} />
        </aside>
      </div>

      {/* Bottom: hand + controls */}
      <div style={{
        borderTop: '1px solid var(--border)',
        background: 'var(--surface)',
        padding: '16px 24px 20px',
        flexShrink: 0,
      }}>
        {/* Feedback */}
        <div style={{
          height: 20,
          marginBottom: 10,
          textAlign: 'center',
          fontSize: 14,
        }}>
          {displayError && (
            <span style={{ color: 'var(--error)' }}>{displayError}</span>
          )}
          {!displayError && lastAction && lastAction.score > 0 && (
            <span style={{ color: 'var(--correct)', fontWeight: 600 }}>
              {playerNames[lastAction.player] ?? `Player ${lastAction.player + 1}`} scored +{lastAction.score}
            </span>
          )}
          {!displayError && !lastAction && isMyTurn && (
            <span style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>
              Your turn — select a tile, then place it on the board
            </span>
          )}
          {!displayError && !lastAction && !isMyTurn && (
            <span style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>
              Waiting for {playerNames[game.currentPlayer] ?? `Player ${game.currentPlayer + 1}`}...
            </span>
          )}
        </div>

        {/* Hand */}
        <div style={{ marginBottom: 14, opacity: isMyTurn ? 1 : 0.5 }}>
          <PlayerHand
            hand={myHand}
            selectedTile={isMyTurn ? selectedTile : null}
            onSelectTile={isMyTurn ? (tile) => {
              setSelectedTile(tile);
              setValidationError(null);
            } : () => {}}
            tradeMode={tradeMode}
            selectedForTrade={selectedForTrade}
            onToggleTrade={isMyTurn ? toggleTradeSelection : () => {}}
            pendingTileIds={pendingTileIds}
          />
        </div>

        {/* Controls */}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          {isMyTurn ? (
            <GameControls
              canCommit={canCommit}
              hasPending={pendingPlacements.length > 0}
              tradeMode={tradeMode}
              tradeCount={selectedForTrade.size}
              bagSize={game.bagSize}
              gameOver={game.gameOver}
              onCommit={commitMove}
              onCancel={cancelPlacements}
              onEnterTrade={enterTradeMode}
              onExitTrade={exitTradeMode}
              onConfirmTrade={confirmTrade}
              onDownloadReplay={() => {}}
            />
          ) : (
            !game.gameOver && (
              <span style={{ color: 'var(--text-tertiary)', fontSize: 14 }}>
                Waiting for {playerNames[game.currentPlayer] ?? 'opponent'}...
              </span>
            )
          )}
        </div>
      </div>

      {game.gameOver && (
        <GameOver
          scores={game.players.map(p => p.score)}
          winners={game.winners}
          playerNames={playerNames}
          onNewGame={() => window.location.href = '/'}
        />
      )}
    </div>
  );
}
