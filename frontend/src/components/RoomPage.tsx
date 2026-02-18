import { useParams, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useRoom } from '../hooks/useRoom.ts';
import { Lobby } from './Lobby.tsx';
import { MultiplayerGame } from './MultiplayerGame.tsx';
import { ConnectionStatus } from './ConnectionStatus.tsx';

export function RoomPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const roomCode = code?.toUpperCase() ?? null;

  const {
    room, connectionStatus, error, playerId, isHost,
    lastAction, actionRejection, hasCredentials,
    setReady, startGame, proposeAction, kickPlayer, leaveRoom,
  } = useRoom(roomCode);

  // If no credentials for this room, show join form
  if (!hasCredentials) {
    return (
      <JoinForm
        roomCode={roomCode ?? ''}
        onJoined={() => window.location.reload()}
      />
    );
  }

  if (error) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        padding: 24,
        background: 'var(--bg)',
      }}>
        <div style={{
          color: 'var(--error)',
          fontSize: 18,
          marginBottom: 24,
          textAlign: 'center',
        }}>
          {error}
        </div>
        <button
          onClick={() => navigate('/')}
          style={{
            padding: '12px 32px',
            background: 'var(--accent)',
            color: 'var(--bg)',
            border: 'none',
            borderRadius: 30,
            fontSize: 16,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Back to Home
        </button>
      </div>
    );
  }

  if (!room) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        background: 'var(--bg)',
      }}>
        <ConnectionStatus status={connectionStatus} />
        <span style={{ color: 'var(--text-tertiary)', fontSize: 16 }}>
          Connecting to room...
        </span>
      </div>
    );
  }

  return (
    <>
      <ConnectionStatus status={connectionStatus} />

      {room.status === 'lobby' && playerId && (
        <Lobby
          room={room}
          playerId={playerId}
          isHost={isHost}
          onSetReady={setReady}
          onStartGame={startGame}
          onKickPlayer={kickPlayer}
          onLeaveRoom={() => {
            leaveRoom();
            navigate('/');
          }}
        />
      )}

      {(room.status === 'in_game' || room.status === 'finished') && room.game && playerId && (
        <MultiplayerGame
          game={room.game}
          players={room.players}
          playerId={playerId}
          onProposeAction={proposeAction}
          actionRejection={actionRejection}
          lastAction={lastAction}
        />
      )}
    </>
  );
}

// ── Inline Join Form (for when visiting /room/:code without credentials) ──

function JoinForm({ roomCode, onJoined }: { roomCode: string; onJoined: () => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleJoin = async () => {
    if (!name.trim()) { setError('Enter your name'); return; }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${roomCode}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      localStorage.setItem(`qwirkle_room_${data.roomCode}`, JSON.stringify({
        roomCode: data.roomCode,
        playerId: data.playerId,
        playerToken: data.playerToken,
        playerName: name.trim(),
      }));
      onJoined();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '100vh',
      padding: 24,
      background: 'var(--bg)',
    }}>
      <h1 style={{
        fontFamily: 'var(--font-serif)',
        fontSize: 28,
        fontWeight: 700,
        color: 'var(--text-primary)',
        marginBottom: 8,
      }}>
        Join Room
      </h1>
      <p style={{
        fontFamily: 'monospace',
        fontSize: 28,
        fontWeight: 700,
        letterSpacing: '0.15em',
        color: 'var(--text-secondary)',
        marginBottom: 32,
      }}>
        {roomCode}
      </p>

      <div style={{ width: 320 }}>
        <label style={{
          display: 'block',
          marginBottom: 10,
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--text-secondary)',
          textTransform: 'uppercase',
          letterSpacing: '0.1em',
        }}>
          Your Name
        </label>
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Enter your name"
          maxLength={20}
          autoFocus
          style={{
            width: '100%',
            padding: '12px 14px',
            background: 'var(--surface)',
            border: '1.5px solid var(--border)',
            borderRadius: 4,
            color: 'var(--text-primary)',
            fontSize: 16,
            fontFamily: 'var(--font-sans)',
            boxSizing: 'border-box',
            outline: 'none',
            marginBottom: 20,
          }}
          onKeyDown={e => e.key === 'Enter' && handleJoin()}
        />

        {error && (
          <div style={{
            color: 'var(--error)',
            fontSize: 14,
            marginBottom: 16,
            textAlign: 'center',
          }}>
            {error}
          </div>
        )}

        <button
          onClick={handleJoin}
          disabled={loading}
          style={{
            width: '100%',
            padding: '14px 0',
            background: loading ? 'var(--border)' : 'var(--accent)',
            color: loading ? 'var(--text-tertiary)' : 'var(--bg)',
            border: 'none',
            borderRadius: 30,
            fontSize: 16,
            fontWeight: 600,
            cursor: loading ? 'default' : 'pointer',
          }}
        >
          {loading ? 'Joining...' : 'Join'}
        </button>

        <button
          onClick={() => navigate('/')}
          style={{
            display: 'block',
            width: '100%',
            marginTop: 12,
            background: 'none',
            border: 'none',
            color: 'var(--text-tertiary)',
            fontSize: 13,
            cursor: 'pointer',
            padding: '4px 0',
            textAlign: 'center',
          }}
        >
          Back to Home
        </button>
      </div>
    </div>
  );
}
