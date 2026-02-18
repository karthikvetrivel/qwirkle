/**
 * Multiplayer integration test: bot clients join a room and play via WebSocket.
 *
 * Usage: npx tsx simulation/src/multiplayer-test.ts [numPlayers] [numGames]
 *
 * Starts the server, creates rooms, and has bot clients play full games.
 */

import http from 'http';
import WebSocket from 'ws';
import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { RoomManager } from '../../backend/src/room.js';
import { getLegalPlacements } from '../../shared/src/engine.js';
import { SeededRNG } from '../../shared/src/rng.js';
import type { TileInstance, PlayAction } from '../../shared/src/types.js';
import { posKey, parsePos } from '../../shared/src/types.js';
import type { Action } from '../../shared/src/types.js';

// ── Inline server for testing (avoids port conflicts) ──

function createTestServer(port: number): {
  server: http.Server;
  roomManager: RoomManager;
  connections: Map<string, Map<string, WebSocket>>;
} {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const server = http.createServer(app);
  const roomManager = new RoomManager();
  const connections = new Map<string, Map<string, WebSocket>>();

  // REST endpoints
  app.post('/api/rooms', (req, res) => {
    try {
      const { name, maxPlayers = 4 } = req.body;
      const result = roomManager.createRoom(name, maxPlayers);
      const snapshot = roomManager.getSnapshot(result.roomCode, result.playerId);
      res.json({
        roomCode: result.roomCode,
        playerId: result.playerId,
        playerToken: result.playerToken,
        room: snapshot,
      });
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/rooms/:code/join', (req, res) => {
    try {
      const { name } = req.body;
      const code = req.params.code.toUpperCase();
      const result = roomManager.joinRoom(code, name);
      const snapshot = roomManager.getSnapshot(code, result.playerId);
      broadcastRoomUpdate(code);
      res.json({
        roomCode: code,
        playerId: result.playerId,
        playerToken: result.playerToken,
        room: snapshot,
      });
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // WebSocket
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url!, `http://${request.headers.host}`);
    const match = url.pathname.match(/^\/ws\/rooms\/([A-Za-z0-9]+)$/);
    if (!match) { socket.destroy(); return; }

    const roomCode = match[1].toUpperCase();
    const playerId = url.searchParams.get('playerId');
    const token = url.searchParams.get('token');
    if (!playerId || !token) { socket.destroy(); return; }

    const player = roomManager.authenticatePlayer(roomCode, playerId, token);
    if (!player) { socket.destroy(); return; }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, roomCode, playerId);
    });
  });

  wss.on('connection', (ws: WebSocket, roomCode: string, playerId: string) => {
    if (!connections.has(roomCode)) connections.set(roomCode, new Map());
    const roomConns = connections.get(roomCode)!;
    roomConns.set(playerId, ws);
    roomManager.markConnected(roomCode, playerId, true);

    try {
      const snapshot = roomManager.getSnapshot(roomCode, playerId);
      sendWs(ws, { type: 'ROOM_SNAPSHOT', room: snapshot });
    } catch {}

    broadcastRoomUpdate(roomCode);

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        handleMsg(ws, roomCode, playerId, msg);
      } catch (e: any) {
        sendWs(ws, { type: 'ERROR', message: e.message });
      }
    });

    ws.on('close', () => {
      roomConns.delete(playerId);
      roomManager.markConnected(roomCode, playerId, false);
      broadcastRoomUpdate(roomCode);
      if (roomConns.size === 0) connections.delete(roomCode);
    });
  });

  function handleMsg(ws: WebSocket, roomCode: string, playerId: string, msg: any) {
    try {
      switch (msg.type) {
        case 'SET_READY':
          roomManager.setReady(roomCode, playerId, msg.ready);
          broadcastRoomUpdate(roomCode);
          break;
        case 'START_GAME':
          roomManager.startGame(roomCode, playerId);
          broadcastGameStarted(roomCode);
          break;
        case 'PROPOSE_ACTION': {
          const result = roomManager.proposeAction(roomCode, playerId, msg.action);
          broadcastActionApplied(roomCode, result.action, result.score, playerId);
          break;
        }
        default:
          sendWs(ws, { type: 'ERROR', message: `Unknown: ${msg.type}` });
      }
    } catch (e: any) {
      if (msg.type === 'PROPOSE_ACTION') {
        sendWs(ws, { type: 'ACTION_REJECTED', reason: e.message });
      } else {
        sendWs(ws, { type: 'ERROR', message: e.message });
      }
    }
  }

  function sendWs(ws: WebSocket, data: any) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
  }

  function broadcastRoomUpdate(roomCode: string) {
    const room = roomManager.getRoom(roomCode);
    if (!room) return;
    const roomConns = connections.get(roomCode);
    if (!roomConns) return;
    for (const [pid, ws] of roomConns) {
      const player = room.players.find(p => p.playerId === pid);
      if (!player) continue;
      sendWs(ws, { type: 'ROOM_UPDATED', room: roomManager.buildSnapshot(room, player) });
    }
  }

  function broadcastGameStarted(roomCode: string) {
    const room = roomManager.getRoom(roomCode);
    if (!room) return;
    const roomConns = connections.get(roomCode);
    if (!roomConns) return;
    for (const [pid, ws] of roomConns) {
      const player = room.players.find(p => p.playerId === pid);
      if (!player) continue;
      sendWs(ws, { type: 'GAME_STARTED', room: roomManager.buildSnapshot(room, player) });
    }
  }

  function broadcastActionApplied(roomCode: string, action: Action, score: number, actingPlayerId: string) {
    const room = roomManager.getRoom(roomCode);
    if (!room) return;
    const roomConns = connections.get(roomCode);
    if (!roomConns) return;
    const actingPlayer = room.players.find(p => p.playerId === actingPlayerId);
    for (const [pid, ws] of roomConns) {
      const player = room.players.find(p => p.playerId === pid);
      if (!player) continue;
      const snapshot = roomManager.buildSnapshot(room, player);
      const actionSer = action.type === 'play'
        ? { type: 'play', placements: action.placements.map(p => ({ tileId: p.tile.id, pos: [p.pos.row, p.pos.col] })) }
        : { type: 'trade', count: action.tileIds.length };
      sendWs(ws, {
        type: 'ACTION_APPLIED',
        action: actionSer,
        player: actingPlayer?.seatIndex ?? -1,
        score,
        room: snapshot,
      });
    }
  }

  return { server, roomManager, connections };
}

// ── Bot Client ──

interface BotState {
  name: string;
  playerId: string;
  playerToken: string;
  roomCode: string;
  ws: WebSocket | null;
  seatIndex: number;
  hand: TileInstance[];
  isMyTurn: boolean;
  gameStarted: boolean;
  gameOver: boolean;
  rng: SeededRNG;
}

function createBot(name: string, seed: number): BotState {
  return {
    name,
    playerId: '',
    playerToken: '',
    roomCode: '',
    ws: null,
    seatIndex: -1,
    hand: [],
    isMyTurn: false,
    gameStarted: false,
    gameOver: false,
    rng: new SeededRNG(seed),
  };
}

async function httpPost(url: string, body: any): Promise<any> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const parsedUrl = new URL(url);
    const req = http.request({
      hostname: parsedUrl.hostname,
      port: parsedUrl.port,
      path: parsedUrl.pathname,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': data.length },
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch { reject(new Error(body)); }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function connectBot(bot: BotState, port: number, board: Map<string, TileInstance>): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(
      `ws://localhost:${port}/ws/rooms/${bot.roomCode}?playerId=${bot.playerId}&token=${bot.playerToken}`
    );
    bot.ws = ws;

    ws.on('open', () => resolve());
    ws.on('error', reject);

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      handleBotMessage(bot, msg, board);
    });
  });
}

function handleBotMessage(bot: BotState, msg: any, board: Map<string, TileInstance>): void {
  switch (msg.type) {
    case 'ROOM_SNAPSHOT':
    case 'ROOM_UPDATED':
      updateBotState(bot, msg.room, board);
      break;
    case 'GAME_STARTED':
      bot.gameStarted = true;
      updateBotState(bot, msg.room, board);
      break;
    case 'ACTION_APPLIED':
      updateBotState(bot, msg.room, board);
      break;
    case 'ACTION_REJECTED':
      console.error(`  [${bot.name}] Action rejected: ${msg.reason}`);
      break;
    case 'ERROR':
      console.error(`  [${bot.name}] Error: ${msg.message}`);
      break;
  }
}

function updateBotState(bot: BotState, room: any, board: Map<string, TileInstance>): void {
  if (room.game) {
    bot.hand = room.game.yourHand;
    bot.seatIndex = room.game.yourSeatIndex;
    bot.isMyTurn = room.game.currentPlayer === bot.seatIndex;
    bot.gameOver = room.game.gameOver;

    // Update shared board
    board.clear();
    for (const { row, col, tile } of room.game.board) {
      board.set(posKey(row, col), tile);
    }
  }
}

function sendBotMessage(bot: BotState, msg: any): void {
  if (bot.ws?.readyState === WebSocket.OPEN) {
    bot.ws.send(JSON.stringify(msg));
  }
}

// ── Random move selection ──

function pickRandomAction(bot: BotState, board: Map<string, TileInstance>, numPlayers: number): any {
  // Build a minimal state for getLegalPlacements
  const fakeState = {
    board,
    currentPlayer: bot.seatIndex,
    players: Array.from({ length: numPlayers }, (_, i) => ({
      hand: i === bot.seatIndex ? [...bot.hand] : [],
      score: 0,
    })),
    bag: [],
    numPlayers,
    gameOver: false,
    seed: 0,
    actionLog: [],
    turn: 0,
    winners: [],
    startingPlayer: 0,
    phase: 'playing' as const,
  };

  const moves = getLegalPlacements(fakeState as any, bot.seatIndex);

  if (moves.length > 0) {
    const move = moves[bot.rng.nextInt(0, moves.length)];
    return {
      type: 'play',
      placements: move.placements.map(p => ({
        tileId: p.tile.id,
        pos: [p.pos.row, p.pos.col],
      })),
    };
  }

  // No legal plays: trade a random tile if possible
  if (bot.hand.length > 0) {
    const tradeCount = bot.rng.nextInt(1, bot.hand.length + 1);
    const shuffled = [...bot.hand];
    bot.rng.shuffle(shuffled);
    return {
      type: 'trade',
      tileIds: shuffled.slice(0, tradeCount).map(t => t.id),
    };
  }

  return null;
}

// ── Test Runner ──

async function runGame(port: number, numPlayers: number, gameIndex: number): Promise<boolean> {
  const baseUrl = `http://localhost:${port}`;
  const bots: BotState[] = [];
  const board = new Map<string, TileInstance>();

  try {
    // Create room
    const createRes = await httpPost(`${baseUrl}/api/rooms`, {
      name: 'Bot1',
      maxPlayers: numPlayers,
    });
    const roomCode = createRes.roomCode;
    bots.push(createBot('Bot1', gameIndex * 100 + 1));
    bots[0].playerId = createRes.playerId;
    bots[0].playerToken = createRes.playerToken;
    bots[0].roomCode = roomCode;

    // Join remaining bots
    for (let i = 1; i < numPlayers; i++) {
      const name = `Bot${i + 1}`;
      const joinRes = await httpPost(`${baseUrl}/api/rooms/${roomCode}/join`, { name });
      const bot = createBot(name, gameIndex * 100 + i + 1);
      bot.playerId = joinRes.playerId;
      bot.playerToken = joinRes.playerToken;
      bot.roomCode = roomCode;
      bots.push(bot);
    }

    // Connect all bots via WebSocket
    for (const bot of bots) {
      await connectBot(bot, port, board);
    }

    // Wait a bit for initial snapshots
    await sleep(100);

    // All bots ready
    for (const bot of bots) {
      sendBotMessage(bot, { type: 'SET_READY', ready: true });
    }
    await sleep(100);

    // Host starts game
    sendBotMessage(bots[0], { type: 'START_GAME' });
    await sleep(200);

    if (!bots[0].gameStarted) {
      console.error(`  Game ${gameIndex}: Failed to start`);
      return false;
    }

    // Play the game
    let turnCount = 0;
    const maxTurns = 500;

    while (turnCount < maxTurns) {
      const activeBot = bots.find(b => b.isMyTurn);
      if (!activeBot) {
        // Check if game is over
        if (bots.some(b => b.gameOver)) break;
        await sleep(50);
        continue;
      }

      const action = pickRandomAction(activeBot, board, numPlayers);
      if (!action) {
        // This bot is stuck with no tiles and no legal moves
        await sleep(50);
        if (bots.every(b => b.gameOver)) break;
        continue;
      }

      sendBotMessage(activeBot, { type: 'PROPOSE_ACTION', action });
      await sleep(30);
      turnCount++;
    }

    // Wait for final state to propagate
    await sleep(100);

    const gameFinished = bots.some(b => b.gameOver);
    if (!gameFinished && turnCount >= maxTurns) {
      console.error(`  Game ${gameIndex}: Exceeded max turns (${maxTurns})`);
      return false;
    }

    return true;
  } finally {
    // Close all WebSocket connections
    for (const bot of bots) {
      bot.ws?.close();
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ── Test: Reconnect ──

async function testReconnect(port: number): Promise<boolean> {
  const baseUrl = `http://localhost:${port}`;
  const board = new Map<string, TileInstance>();

  // Create room with 2 players
  const createRes = await httpPost(`${baseUrl}/api/rooms`, { name: 'Alice', maxPlayers: 2 });
  const roomCode = createRes.roomCode;
  const joinRes = await httpPost(`${baseUrl}/api/rooms/${roomCode}/join`, { name: 'Bob' });

  // Connect Alice
  const alice = createBot('Alice', 999);
  alice.playerId = createRes.playerId;
  alice.playerToken = createRes.playerToken;
  alice.roomCode = roomCode;
  await connectBot(alice, port, board);
  await sleep(100);

  // Connect Bob
  const bob = createBot('Bob', 998);
  bob.playerId = joinRes.playerId;
  bob.playerToken = joinRes.playerToken;
  bob.roomCode = roomCode;
  await connectBot(bob, port, board);
  await sleep(100);

  // Both ready + start
  sendBotMessage(alice, { type: 'SET_READY', ready: true });
  sendBotMessage(bob, { type: 'SET_READY', ready: true });
  await sleep(100);
  sendBotMessage(alice, { type: 'START_GAME' });
  await sleep(200);

  if (!alice.gameStarted) {
    console.error('  Reconnect test: game did not start');
    alice.ws?.close();
    bob.ws?.close();
    return false;
  }

  // Remember Alice's hand
  const aliceHandBefore = alice.hand.map(t => t.id).sort().join(',');

  // Disconnect Alice
  alice.ws?.close();
  await sleep(100);

  // Reconnect Alice with same credentials
  await connectBot(alice, port, board);
  await sleep(200);

  // Verify hand is preserved
  const aliceHandAfter = alice.hand.map(t => t.id).sort().join(',');
  if (aliceHandBefore !== aliceHandAfter) {
    console.error(`  Reconnect test: hand mismatch! Before: ${aliceHandBefore}, After: ${aliceHandAfter}`);
    alice.ws?.close();
    bob.ws?.close();
    return false;
  }

  alice.ws?.close();
  bob.ws?.close();
  return true;
}

// ── Test: Invalid token rejected ──

async function testInvalidToken(port: number): Promise<boolean> {
  const baseUrl = `http://localhost:${port}`;

  const createRes = await httpPost(`${baseUrl}/api/rooms`, { name: 'Alice', maxPlayers: 2 });
  const roomCode = createRes.roomCode;

  // Try connecting with wrong token
  return new Promise((resolve) => {
    const ws = new WebSocket(
      `ws://localhost:${port}/ws/rooms/${roomCode}?playerId=${createRes.playerId}&token=wrongtoken`
    );

    const timeout = setTimeout(() => {
      // Connection should have been rejected
      ws.close();
      resolve(true);
    }, 1000);

    ws.on('open', () => {
      // Should not get here with invalid token
      clearTimeout(timeout);
      ws.close();
      resolve(false);
    });

    ws.on('error', () => {
      clearTimeout(timeout);
      resolve(true);
    });

    ws.on('close', () => {
      clearTimeout(timeout);
      resolve(true);
    });
  });
}

// ── Test: Only current player can act ──

async function testTurnEnforcement(port: number): Promise<boolean> {
  const baseUrl = `http://localhost:${port}`;
  const board = new Map<string, TileInstance>();

  const createRes = await httpPost(`${baseUrl}/api/rooms`, { name: 'Alice', maxPlayers: 2 });
  const roomCode = createRes.roomCode;
  const joinRes = await httpPost(`${baseUrl}/api/rooms/${roomCode}/join`, { name: 'Bob' });

  const alice = createBot('Alice', 777);
  alice.playerId = createRes.playerId;
  alice.playerToken = createRes.playerToken;
  alice.roomCode = roomCode;

  const bob = createBot('Bob', 778);
  bob.playerId = joinRes.playerId;
  bob.playerToken = joinRes.playerToken;
  bob.roomCode = roomCode;

  await connectBot(alice, port, board);
  await connectBot(bob, port, board);
  await sleep(100);

  sendBotMessage(alice, { type: 'SET_READY', ready: true });
  sendBotMessage(bob, { type: 'SET_READY', ready: true });
  await sleep(100);
  sendBotMessage(alice, { type: 'START_GAME' });
  await sleep(200);

  // Find who is NOT the current player and try to act
  const wrongBot = alice.isMyTurn ? bob : alice;
  let rejected = false;

  // Override message handler to detect rejection
  wrongBot.ws!.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === 'ACTION_REJECTED' && msg.reason.includes('Not your turn')) {
      rejected = true;
    }
  });

  // Try a trade action from the wrong player
  sendBotMessage(wrongBot, {
    type: 'PROPOSE_ACTION',
    action: {
      type: 'trade',
      tileIds: wrongBot.hand.length > 0 ? [wrongBot.hand[0].id] : [],
    },
  });

  await sleep(200);

  alice.ws?.close();
  bob.ws?.close();

  return rejected;
}

// ── Main ──

async function main() {
  const args = process.argv.slice(2);
  const numPlayers = parseInt(args[0]) || 2;
  const numGames = parseInt(args[1]) || 5;
  const port = 3099; // Use non-standard port

  console.log(`\nMultiplayer Integration Test`);
  console.log(`  Players: ${numPlayers}, Games: ${numGames}\n`);

  const { server } = createTestServer(port);

  await new Promise<void>((resolve) => {
    server.listen(port, resolve);
  });

  let passed = 0;
  let failed = 0;

  // Test: Invalid token rejected
  process.stdout.write('  [1/5] Invalid token rejected... ');
  if (await testInvalidToken(port)) {
    console.log('PASS');
    passed++;
  } else {
    console.log('FAIL');
    failed++;
  }

  // Test: Turn enforcement
  process.stdout.write('  [2/5] Turn enforcement... ');
  if (await testTurnEnforcement(port)) {
    console.log('PASS');
    passed++;
  } else {
    console.log('FAIL');
    failed++;
  }

  // Test: Reconnect
  process.stdout.write('  [3/5] Reconnect preserves hand... ');
  if (await testReconnect(port)) {
    console.log('PASS');
    passed++;
  } else {
    console.log('FAIL');
    failed++;
  }

  // Test: Full games
  process.stdout.write(`  [4/5] ${numGames} full ${numPlayers}-player games... `);
  let gamesOk = 0;
  for (let i = 0; i < numGames; i++) {
    if (await runGame(port, numPlayers, i)) gamesOk++;
  }
  if (gamesOk === numGames) {
    console.log(`PASS (${gamesOk}/${numGames})`);
    passed++;
  } else {
    console.log(`FAIL (${gamesOk}/${numGames})`);
    failed++;
  }

  // Test: Duplicate names
  process.stdout.write('  [5/5] Duplicate names rejected... ');
  try {
    const createRes = await httpPost(`http://localhost:${port}/api/rooms`, { name: 'Dup', maxPlayers: 3 });
    const dupRes = await httpPost(`http://localhost:${port}/api/rooms/${createRes.roomCode}/join`, { name: 'Dup' });
    console.log(dupRes.error ? 'PASS' : 'FAIL');
    if (dupRes.error) passed++; else failed++;
  } catch {
    console.log('PASS');
    passed++;
  }

  console.log(`\n  Results: ${passed} passed, ${failed} failed\n`);

  server.close();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
