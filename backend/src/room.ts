import {
  createGame, applyAction, validatePlay, validateTrade, scorePlay,
  getTileById, checkInvariants,
} from '../../shared/src/engine.js';
import { SeededRNG } from '../../shared/src/rng.js';
import type {
  GameState, Action, PlayAction, TradeAction, TileInstance,
} from '../../shared/src/types.js';
import { posKey, parsePos } from '../../shared/src/types.js';
import crypto from 'crypto';

// Safe alphabet: no O/0, I/1, L to avoid confusion
const SAFE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 5;
const ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

// ── Types ──

export interface RoomPlayer {
  playerId: string;
  playerToken: string;
  name: string;
  ready: boolean;
  connected: boolean;
  lastSeen: Date;
  seatIndex: number;
}

export interface RoomSettings {
  maxPlayers: number;
}

export interface Room {
  code: string;
  hostPlayerId: string;
  createdAt: Date;
  lastActivityAt: Date;
  status: 'lobby' | 'in_game' | 'finished';
  settings: RoomSettings;
  players: RoomPlayer[];
  game: {
    state: GameState;
    rng: SeededRNG;
    seed: number;
  } | null;
}

// Client-facing types (sent over the wire)
export interface ClientRoomPlayer {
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

export interface RoomSnapshot {
  code: string;
  status: 'lobby' | 'in_game' | 'finished';
  hostPlayerId: string;
  settings: RoomSettings;
  players: ClientRoomPlayer[];
  game: ClientGameState | null;
}

// ── Helpers ──

function generateRoomCode(): string {
  const bytes = crypto.randomBytes(ROOM_CODE_LENGTH);
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += SAFE_ALPHABET[bytes[i] % SAFE_ALPHABET.length];
  }
  return code;
}

function generateId(): string {
  return crypto.randomUUID();
}

function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

// ── RoomManager ──

export class RoomManager {
  rooms = new Map<string, Room>();
  private cleanupInterval: ReturnType<typeof setInterval>;

  constructor() {
    this.cleanupInterval = setInterval(() => this.cleanup(), 60_000);
  }

  destroy() {
    clearInterval(this.cleanupInterval);
  }

  private cleanup() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (now - room.lastActivityAt.getTime() > ROOM_TTL_MS) {
        this.rooms.delete(code);
      }
    }
  }

  private generateUniqueCode(): string {
    for (let i = 0; i < 100; i++) {
      const code = generateRoomCode();
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Failed to generate unique room code');
  }

  createRoom(name: string, maxPlayers: number): {
    roomCode: string; playerId: string; playerToken: string;
  } {
    if (maxPlayers < 2 || maxPlayers > 4) {
      throw new Error('maxPlayers must be 2-4');
    }
    if (!name || name.trim().length === 0) {
      throw new Error('Name is required');
    }

    const code = this.generateUniqueCode();
    const playerId = generateId();
    const playerToken = generateToken();
    const now = new Date();

    const room: Room = {
      code,
      hostPlayerId: playerId,
      createdAt: now,
      lastActivityAt: now,
      status: 'lobby',
      settings: { maxPlayers },
      players: [{
        playerId,
        playerToken,
        name: name.trim(),
        ready: false,
        connected: false,
        lastSeen: now,
        seatIndex: 0,
      }],
      game: null,
    };

    this.rooms.set(code, room);
    return { roomCode: code, playerId, playerToken };
  }

  joinRoom(code: string, name: string): {
    playerId: string; playerToken: string;
  } {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.status !== 'lobby') throw new Error('Game already started');
    if (room.players.length >= room.settings.maxPlayers) throw new Error('Room is full');
    if (!name || name.trim().length === 0) throw new Error('Name is required');

    const trimmedName = name.trim();
    if (room.players.some(p => p.name.toLowerCase() === trimmedName.toLowerCase())) {
      throw new Error('Name already taken');
    }

    const playerId = generateId();
    const playerToken = generateToken();
    const now = new Date();
    const seatIndex = room.players.length;

    room.players.push({
      playerId,
      playerToken,
      name: trimmedName,
      ready: false,
      connected: false,
      lastSeen: now,
      seatIndex,
    });

    room.lastActivityAt = now;
    return { playerId, playerToken };
  }

  authenticatePlayer(code: string, playerId: string, playerToken: string): RoomPlayer | null {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return null;
    const player = room.players.find(p => p.playerId === playerId);
    if (!player || player.playerToken !== playerToken) return null;
    return player;
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  setReady(code: string, playerId: string, ready: boolean): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.status !== 'lobby') throw new Error('Game already started');

    const player = room.players.find(p => p.playerId === playerId);
    if (!player) throw new Error('Player not found');

    player.ready = ready;
    room.lastActivityAt = new Date();
  }

  kickPlayer(code: string, hostPlayerId: string, targetPlayerId: string): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.hostPlayerId !== hostPlayerId) throw new Error('Only host can kick');
    if (room.status !== 'lobby') throw new Error('Cannot kick during game');
    if (hostPlayerId === targetPlayerId) throw new Error('Cannot kick yourself');

    const idx = room.players.findIndex(p => p.playerId === targetPlayerId);
    if (idx === -1) throw new Error('Player not found');

    room.players.splice(idx, 1);
    // Reassign seat indices
    room.players.forEach((p, i) => p.seatIndex = i);
    room.lastActivityAt = new Date();
  }

  startGame(code: string, hostPlayerId: string): { seed: number } {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.hostPlayerId !== hostPlayerId) throw new Error('Only host can start');
    if (room.status !== 'lobby') throw new Error('Game already started');
    if (room.players.length < 2) throw new Error('Need at least 2 players');
    if (!room.players.every(p => p.ready)) throw new Error('All players must be ready');

    const seed = Math.floor(Math.random() * 2147483647);
    const state = createGame(room.players.length, seed);

    // Create RNG in same state as after game creation
    const rng = new SeededRNG(seed);
    const tempArr = Array.from({ length: 108 }, (_, i) => i);
    rng.shuffle(tempArr);

    room.game = { state, rng, seed };
    room.status = 'in_game';
    room.lastActivityAt = new Date();

    return { seed };
  }

  proposeAction(code: string, playerId: string, actionData: any): {
    action: Action; score: number; gameState: GameState;
  } {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.status !== 'in_game' || !room.game) throw new Error('Game not in progress');

    const player = room.players.find(p => p.playerId === playerId);
    if (!player) throw new Error('Player not found');

    const { state, rng } = room.game;

    if (player.seatIndex !== state.currentPlayer) {
      throw new Error('Not your turn');
    }

    let action: Action;
    if (actionData.type === 'play') {
      action = {
        type: 'play',
        placements: actionData.placements.map((p: any) => ({
          tile: getTileById(p.tileId),
          pos: { row: p.pos[0], col: p.pos[1] },
        })),
      };
      const validation = validatePlay(state, action);
      if (!validation.valid) {
        throw new Error(validation.reason || 'Invalid play');
      }
    } else if (actionData.type === 'trade') {
      action = {
        type: 'trade',
        tileIds: actionData.tileIds,
      };
      const validation = validateTrade(state, action);
      if (!validation.valid) {
        throw new Error(validation.reason || 'Invalid trade');
      }
    } else {
      throw new Error('Unknown action type');
    }

    const result = applyAction(state, action, rng);

    if (state.gameOver) {
      room.status = 'finished';
    }

    room.lastActivityAt = new Date();

    const inv = checkInvariants(state);
    if (!inv.valid) {
      console.error('INVARIANT VIOLATION after action:', inv.reason);
    }

    return { action, score: result.score, gameState: state };
  }

  getSnapshot(code: string, playerId: string): RoomSnapshot {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new Error('Room not found');

    const player = room.players.find(p => p.playerId === playerId);
    if (!player) throw new Error('Player not found');

    return this.buildSnapshot(room, player);
  }

  buildSnapshot(room: Room, forPlayer: RoomPlayer): RoomSnapshot {
    return {
      code: room.code,
      status: room.status,
      hostPlayerId: room.hostPlayerId,
      settings: room.settings,
      players: room.players.map(p => ({
        playerId: p.playerId,
        name: p.name,
        ready: p.ready,
        connected: p.connected,
        seatIndex: p.seatIndex,
      })),
      game: room.game
        ? this.buildClientGameState(room.game.state, forPlayer, room.game.seed)
        : null,
    };
  }

  private buildClientGameState(
    state: GameState, forPlayer: RoomPlayer, seed: number,
  ): ClientGameState {
    return {
      board: [...state.board.entries()].map(([key, tile]) => {
        const pos = parsePos(key);
        return { row: pos.row, col: pos.col, tile };
      }),
      bagSize: state.bag.length,
      currentPlayer: state.currentPlayer,
      turn: state.turn,
      players: state.players.map(p => ({
        score: p.score,
        handSize: p.hand.length,
      })),
      yourHand: state.players[forPlayer.seatIndex]?.hand ?? [],
      yourSeatIndex: forPlayer.seatIndex,
      gameOver: state.gameOver,
      winners: state.winners,
      actionLog: state.actionLog.map(e => ({
        turn: e.turn,
        player: e.player,
        type: e.action.type,
        score: e.score,
        details: e.action.type === 'play'
          ? `Placed ${e.action.placements.length} tile${e.action.placements.length !== 1 ? 's' : ''}`
          : `Traded ${e.action.tileIds.length} tile${e.action.tileIds.length !== 1 ? 's' : ''}`,
      })),
      phase: state.phase,
      seed,
    };
  }

  markConnected(code: string, playerId: string, connected: boolean): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return;
    const player = room.players.find(p => p.playerId === playerId);
    if (!player) return;
    player.connected = connected;
    player.lastSeen = new Date();
    room.lastActivityAt = new Date();
  }
}
