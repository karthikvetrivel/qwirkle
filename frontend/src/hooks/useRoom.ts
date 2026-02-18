import { useState, useEffect, useCallback, useRef } from 'react';
import type { TileInstance } from '@shared/types.ts';

// ── Types ──

export interface RoomPlayer {
  playerId: string;
  name: string;
  ready: boolean;
  connected: boolean;
  seatIndex: number;
}

export interface ClientGameState {
  board: { row: number; col: number; tile: TileInstance }[];
  bagSize: number;
  currentPlayer: number;
  turn: number;
  players: { score: number; handSize: number }[];
  yourHand: TileInstance[];
  yourSeatIndex: number;
  gameOver: boolean;
  winners: number[];
  actionLog: {
    turn: number;
    player: number;
    type: string;
    score: number;
    details: string;
  }[];
  phase: 'playing' | 'finished';
  seed: number;
}

export interface RoomState {
  code: string;
  status: 'lobby' | 'in_game' | 'finished';
  hostPlayerId: string;
  settings: { maxPlayers: number };
  players: RoomPlayer[];
  game: ClientGameState | null;
}

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

interface StoredCredentials {
  roomCode: string;
  playerId: string;
  playerToken: string;
  playerName: string;
}

// ── LocalStorage ──

function getStoredCredentials(roomCode: string): StoredCredentials | null {
  try {
    const stored = localStorage.getItem(`qwirkle_room_${roomCode.toUpperCase()}`);
    if (!stored) return null;
    return JSON.parse(stored);
  } catch {
    return null;
  }
}

function clearCredentials(roomCode: string): void {
  localStorage.removeItem(`qwirkle_room_${roomCode.toUpperCase()}`);
}

// ── Hook ──

export function useRoom(roomCode: string | null) {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [error, setError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<{
    player: number; score: number; type: string;
  } | null>(null);
  const [actionRejection, setActionRejection] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const credentialsRef = useRef<StoredCredentials | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const roomCodeRef = useRef(roomCode);
  roomCodeRef.current = roomCode;

  const handleServerMessage = useCallback((msg: any) => {
    console.log('[useRoom] Received:', msg.type, msg);
    switch (msg.type) {
      case 'ROOM_SNAPSHOT':
      case 'ROOM_UPDATED':
      case 'GAME_STARTED':
        setRoom(msg.room);
        setActionRejection(null);
        break;

      case 'ACTION_APPLIED':
        setRoom(msg.room);
        setLastAction({ player: msg.player, score: msg.score, type: msg.action.type });
        setActionRejection(null);
        break;

      case 'ACTION_REJECTED':
        setActionRejection(msg.reason);
        break;

      case 'KICKED':
        setError('You were kicked from the room');
        if (roomCodeRef.current) clearCredentials(roomCodeRef.current);
        break;

      case 'ERROR':
        setError(msg.message);
        break;
    }
  }, []);

  const connect = useCallback(() => {
    if (!roomCode) return;

    const creds = getStoredCredentials(roomCode);
    if (!creds) {
      setConnectionStatus('disconnected');
      return;
    }
    credentialsRef.current = creds;

    // Close existing connection
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }

    // Use secure WebSocket (wss) if page loaded over https, otherwise ws
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    // Use the same host as the current page (works for both localhost and production)
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/ws/rooms/${roomCode.toUpperCase()}?playerId=${creds.playerId}&token=${creds.playerToken}`;

    console.log('[useRoom] Connecting to:', wsUrl);

    setConnectionStatus(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnectionStatus('connected');
      setError(null);
      reconnectAttemptRef.current = 0;
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleServerMessage(msg);
      } catch {
        // ignore parse errors
      }
    };

    ws.onclose = () => {
      wsRef.current = null;
      setConnectionStatus('reconnecting');
      // Exponential backoff
      const attempt = reconnectAttemptRef.current;
      const delay = Math.min(1000 * Math.pow(2, attempt), 30000);
      reconnectAttemptRef.current++;
      reconnectTimerRef.current = window.setTimeout(() => {
        if (roomCodeRef.current) connect();
      }, delay);
    };

    ws.onerror = () => {
      // onclose fires after onerror
    };
  }, [roomCode, handleServerMessage]);

  // Auto-connect on mount
  useEffect(() => {
    if (roomCode && getStoredCredentials(roomCode)) {
      reconnectAttemptRef.current = 0;
      connect();
    }

    return () => {
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
    };
  }, [roomCode, connect]);

  const sendMessage = useCallback((msg: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  }, []);

  const setReady = useCallback((ready: boolean) => {
    sendMessage({ type: 'SET_READY', ready });
  }, [sendMessage]);

  const startGame = useCallback(() => {
    sendMessage({ type: 'START_GAME' });
  }, [sendMessage]);

  const proposeAction = useCallback((action: any) => {
    setActionRejection(null);
    sendMessage({ type: 'PROPOSE_ACTION', action });
  }, [sendMessage]);

  const kickPlayer = useCallback((targetPlayerId: string) => {
    sendMessage({ type: 'KICK_PLAYER', targetPlayerId });
  }, [sendMessage]);

  const leaveRoom = useCallback(() => {
    sendMessage({ type: 'LEAVE_ROOM' });
    if (roomCode) clearCredentials(roomCode);
  }, [sendMessage, roomCode]);

  const creds = credentialsRef.current;
  const hasCredentials = roomCode ? !!getStoredCredentials(roomCode) : false;

  return {
    room,
    connectionStatus,
    error,
    playerId: creds?.playerId ?? null,
    playerName: creds?.playerName ?? null,
    isHost: room ? room.hostPlayerId === creds?.playerId : false,
    lastAction,
    actionRejection,
    hasCredentials,
    setReady,
    startGame,
    proposeAction,
    kickPlayer,
    leaveRoom,
  };
}
