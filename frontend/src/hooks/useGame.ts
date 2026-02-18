import { useState, useCallback, useRef } from 'react';
import {
  createGame, applyAction, checkInvariants, validatePlay, validateTrade, scorePlay,
  getLegalPlacements, createReplay,
} from '@shared/engine.ts';
import {
  type GameState, type Action, type PlayAction, type TradeAction,
  type PlacedTile, type TileInstance, type Position,
  posKey, parsePos, HAND_SIZE,
} from '@shared/types.ts';
import { SeededRNG } from '@shared/rng.ts';

export interface PendingPlacement {
  tile: TileInstance;
  pos: Position;
}

export interface GameHook {
  state: GameState | null;
  rng: SeededRNG | null;
  pendingPlacements: PendingPlacement[];
  selectedTile: TileInstance | null;
  validationError: string | null;
  lastScore: { total: number; lines: { score: number; isQwirkle: boolean }[] } | null;
  tradeMode: boolean;
  selectedForTrade: Set<number>;
  startGame: (numPlayers: number, seed?: number) => void;
  selectTile: (tile: TileInstance | null) => void;
  placeTile: (row: number, col: number) => void;
  removePending: (index: number) => void;
  commitMove: () => void;
  cancelPlacements: () => void;
  enterTradeMode: () => void;
  exitTradeMode: () => void;
  toggleTradeSelection: (tileId: number) => void;
  confirmTrade: () => void;
  getValidPositions: () => Set<string>;
  canCommit: () => boolean;
  downloadReplay: () => void;
}

export function useGame(): GameHook {
  const [state, setState] = useState<GameState | null>(null);
  const rngRef = useRef<SeededRNG | null>(null);
  const [pendingPlacements, setPendingPlacements] = useState<PendingPlacement[]>([]);
  const [selectedTile, setSelectedTile] = useState<TileInstance | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [lastScore, setLastScore] = useState<GameHook['lastScore']>(null);
  const [tradeMode, setTradeMode] = useState(false);
  const [selectedForTrade, setSelectedForTrade] = useState<Set<number>>(new Set());

  const startGame = useCallback((numPlayers: number, seed?: number) => {
    const gameSeed = seed ?? Math.floor(Math.random() * 2147483647);
    const newState = createGame(numPlayers, gameSeed);

    // Create matching RNG state
    const rng = new SeededRNG(gameSeed);
    const tempArr = Array.from({ length: 108 }, (_, i) => i);
    rng.shuffle(tempArr);
    rngRef.current = rng;

    setState(newState);
    setPendingPlacements([]);
    setSelectedTile(null);
    setValidationError(null);
    setLastScore(null);
    setTradeMode(false);
    setSelectedForTrade(new Set());
  }, []);

  const selectTile = useCallback((tile: TileInstance | null) => {
    setSelectedTile(tile);
    setValidationError(null);
  }, []);

  const placeTile = useCallback((row: number, col: number) => {
    if (!state || !selectedTile) return;

    // Check if position is already occupied on board or in pending
    if (state.board.has(posKey(row, col))) {
      setValidationError('Position already occupied');
      return;
    }
    if (pendingPlacements.some(p => p.pos.row === row && p.pos.col === col)) {
      setValidationError('Position already has a pending tile');
      return;
    }

    // Validate the placement
    const newPlacements: PlacedTile[] = [
      ...pendingPlacements.map(p => ({ tile: p.tile, pos: p.pos })),
      { tile: selectedTile, pos: { row, col } },
    ];

    const action: PlayAction = { type: 'play', placements: newPlacements };
    const validation = validatePlay(state, action);

    if (!validation.valid) {
      setValidationError(validation.reason || 'Invalid placement');
      return;
    }

    setPendingPlacements([...pendingPlacements, { tile: selectedTile, pos: { row, col } }]);
    setSelectedTile(null);
    setValidationError(null);
  }, [state, selectedTile, pendingPlacements]);

  const removePending = useCallback((index: number) => {
    setPendingPlacements(prev => prev.filter((_, i) => i !== index));
    setValidationError(null);
  }, []);

  const commitMove = useCallback(() => {
    if (!state || !rngRef.current || pendingPlacements.length === 0) return;

    const action: PlayAction = {
      type: 'play',
      placements: pendingPlacements.map(p => ({ tile: p.tile, pos: p.pos })),
    };

    try {
      const scoring = scorePlay(state, action);
      applyAction(state, action, rngRef.current);
      setState({ ...state });
      setLastScore({
        total: scoring.totalScore,
        lines: scoring.lineScores.map(ls => ({ score: ls.score, isQwirkle: ls.isQwirkle })),
      });
      setPendingPlacements([]);
      setSelectedTile(null);
      setValidationError(null);
      setTradeMode(false);
      setSelectedForTrade(new Set());
    } catch (e: any) {
      setValidationError(e.message);
    }
  }, [state, pendingPlacements]);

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
    if (!state || !rngRef.current || selectedForTrade.size === 0) return;

    const action: TradeAction = { type: 'trade', tileIds: [...selectedForTrade] };
    const validation = validateTrade(state, action);

    if (!validation.valid) {
      setValidationError(validation.reason || 'Invalid trade');
      return;
    }

    try {
      applyAction(state, action, rngRef.current);
      setState({ ...state });
      setLastScore(null);
      setTradeMode(false);
      setSelectedForTrade(new Set());
      setPendingPlacements([]);
      setSelectedTile(null);
      setValidationError(null);
    } catch (e: any) {
      setValidationError(e.message);
    }
  }, [state, selectedForTrade]);

  const getValidPositions = useCallback((): Set<string> => {
    if (!state || !selectedTile) return new Set();

    const valid = new Set<string>();

    if (state.board.size === 0 && pendingPlacements.length === 0) {
      // First move: allow center
      valid.add(posKey(0, 0));
      return valid;
    }

    // Get all positions adjacent to existing tiles (board + pending)
    const allOccupied = new Set<string>(state.board.keys());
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

    // Check each candidate
    for (const candKey of candidates) {
      const pos = parsePos(candKey);
      const newPlacements: PlacedTile[] = [
        ...pendingPlacements.map(p => ({ tile: p.tile, pos: p.pos })),
        { tile: selectedTile, pos },
      ];
      const action: PlayAction = { type: 'play', placements: newPlacements };
      if (validatePlay(state, action).valid) {
        valid.add(candKey);
      }
    }

    return valid;
  }, [state, selectedTile, pendingPlacements]);

  const canCommit = useCallback((): boolean => {
    if (!state || pendingPlacements.length === 0) return false;
    const action: PlayAction = {
      type: 'play',
      placements: pendingPlacements.map(p => ({ tile: p.tile, pos: p.pos })),
    };
    return validatePlay(state, action).valid;
  }, [state, pendingPlacements]);

  const downloadReplay = useCallback(() => {
    if (!state) return;
    const replay = createReplay(state);
    const blob = new Blob([JSON.stringify(replay, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qwirkle_replay_seed${state.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [state]);

  return {
    state,
    rng: rngRef.current,
    pendingPlacements,
    selectedTile,
    validationError,
    lastScore,
    tradeMode,
    selectedForTrade,
    startGame,
    selectTile,
    placeTile,
    removePending,
    commitMove,
    cancelPlacements,
    enterTradeMode,
    exitTradeMode,
    toggleTradeSelection,
    confirmTrade,
    getValidPositions,
    canCommit,
    downloadReplay,
  };
}
