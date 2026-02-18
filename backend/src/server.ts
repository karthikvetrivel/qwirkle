import express from 'express';
import cors from 'cors';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { RoomManager } from './room.js';
import type { Action } from '../../shared/src/types.js';

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const roomManager = new RoomManager();

// WebSocket connections: roomCode -> playerId -> WebSocket
const connections = new Map<string, Map<string, WebSocket>>();

// ── REST API ──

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

    // Broadcast update to existing room members (delayed to let new client connect)
    setTimeout(() => broadcastRoomUpdate(code), 500);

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

app.get('/api/rooms/:code/snapshot', (req, res) => {
  try {
    const playerId = req.headers['x-player-id'] as string;
    const playerToken = req.headers['x-player-token'] as string;

    if (!playerId || !playerToken) {
      return res.status(401).json({ error: 'Missing player credentials' });
    }

    const player = roomManager.authenticatePlayer(req.params.code, playerId, playerToken);
    if (!player) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const snapshot = roomManager.getSnapshot(req.params.code, playerId);
    res.json({ room: snapshot });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

// ── WebSocket ──

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url!, `http://${request.headers.host}`);
  const match = url.pathname.match(/^\/ws\/rooms\/([A-Za-z0-9]+)$/);

  if (!match) {
    socket.destroy();
    return;
  }

  const roomCode = match[1].toUpperCase();
  const playerId = url.searchParams.get('playerId');
  const token = url.searchParams.get('token');

  if (!playerId || !token) {
    socket.destroy();
    return;
  }

  const player = roomManager.authenticatePlayer(roomCode, playerId, token);
  if (!player) {
    socket.destroy();
    return;
  }

  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, roomCode, playerId);
  });
});

wss.on('connection', (ws: WebSocket, roomCode: string, playerId: string) => {
  // Store connection
  if (!connections.has(roomCode)) {
    connections.set(roomCode, new Map());
  }
  const roomConns = connections.get(roomCode)!;

  // Close existing connection for same player (reconnect scenario)
  const existing = roomConns.get(playerId);
  if (existing && existing.readyState === WebSocket.OPEN) {
    existing.close();
  }

  roomConns.set(playerId, ws);
  roomManager.markConnected(roomCode, playerId, true);

  // Send initial snapshot
  try {
    const snapshot = roomManager.getSnapshot(roomCode, playerId);
    send(ws, { type: 'ROOM_SNAPSHOT', room: snapshot });
  } catch {
    // player may have been removed
  }

  // Broadcast connection update to all OTHER clients (not to self, they just got snapshot)
  broadcastRoomUpdate(roomCode);

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      handleMessage(ws, roomCode, playerId, msg);
    } catch (e: any) {
      send(ws, { type: 'ERROR', message: e.message });
    }
  });

  ws.on('close', () => {
    roomConns.delete(playerId);
    roomManager.markConnected(roomCode, playerId, false);
    broadcastRoomUpdate(roomCode);

    if (roomConns.size === 0) {
      connections.delete(roomCode);
    }
  });
});

function handleMessage(ws: WebSocket, roomCode: string, playerId: string, msg: any) {
  try {
    switch (msg.type) {
      case 'SET_READY': {
        roomManager.setReady(roomCode, playerId, msg.ready);
        broadcastRoomUpdate(roomCode);
        break;
      }

      case 'START_GAME': {
        roomManager.startGame(roomCode, playerId);
        broadcastGameStarted(roomCode);
        break;
      }

      case 'PROPOSE_ACTION': {
        const result = roomManager.proposeAction(roomCode, playerId, msg.action);
        broadcastActionApplied(roomCode, result.action, result.score, playerId);
        break;
      }

      case 'KICK_PLAYER': {
        roomManager.kickPlayer(roomCode, playerId, msg.targetPlayerId);
        // Notify kicked player
        const roomConns = connections.get(roomCode);
        if (roomConns) {
          const kickedWs = roomConns.get(msg.targetPlayerId);
          if (kickedWs) {
            send(kickedWs, { type: 'KICKED' });
            kickedWs.close();
          }
        }
        broadcastRoomUpdate(roomCode);
        break;
      }

      case 'LEAVE_ROOM': {
        ws.close();
        break;
      }

      default:
        send(ws, { type: 'ERROR', message: `Unknown message type: ${msg.type}` });
    }
  } catch (e: any) {
    if (msg.type === 'PROPOSE_ACTION') {
      send(ws, { type: 'ACTION_REJECTED', reason: e.message });
    } else {
      send(ws, { type: 'ERROR', message: e.message });
    }
  }
}

// ── Broadcasting ──

function send(ws: WebSocket, data: any) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcastRoomUpdate(roomCode: string) {
  const room = roomManager.getRoom(roomCode);
  if (!room) return;

  const roomConns = connections.get(roomCode);
  if (!roomConns) return;

  for (const [pid, ws] of roomConns) {
    const player = room.players.find(p => p.playerId === pid);
    if (!player) continue;
    const snapshot = roomManager.buildSnapshot(room, player);
    send(ws, { type: 'ROOM_UPDATED', room: snapshot });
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
    const snapshot = roomManager.buildSnapshot(room, player);
    send(ws, { type: 'GAME_STARTED', room: snapshot });
  }
}

function broadcastActionApplied(
  roomCode: string, action: Action, score: number, actingPlayerId: string,
) {
  const room = roomManager.getRoom(roomCode);
  if (!room) return;

  const roomConns = connections.get(roomCode);
  if (!roomConns) return;

  const actingPlayer = room.players.find(p => p.playerId === actingPlayerId);

  for (const [pid, ws] of roomConns) {
    const player = room.players.find(p => p.playerId === pid);
    if (!player) continue;
    const snapshot = roomManager.buildSnapshot(room, player);
    send(ws, {
      type: 'ACTION_APPLIED',
      action: serializeActionForClient(action),
      player: actingPlayer?.seatIndex ?? -1,
      score,
      room: snapshot,
    });
  }
}

function serializeActionForClient(action: Action): any {
  if (action.type === 'play') {
    return {
      type: 'play',
      placements: action.placements.map(p => ({
        tileId: p.tile.id,
        pos: [p.pos.row, p.pos.col],
      })),
    };
  } else {
    return {
      type: 'trade',
      count: action.tileIds.length,
    };
  }
}

// ── Serve static frontend in production ──

import path from 'path';

const distPath = path.resolve(__dirname, '../../dist');

app.use(express.static(distPath));
app.get('/{*path}', (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

// ── Start ──

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Qwirkle multiplayer server running on http://localhost:${PORT}`);
});

export { server, roomManager, connections };
