import { useState } from 'react';
import type { RoomState } from '../hooks/useRoom.ts';

interface LobbyProps {
  room: RoomState;
  playerId: string;
  isHost: boolean;
  onSetReady: (ready: boolean) => void;
  onStartGame: () => void;
  onKickPlayer: (playerId: string) => void;
  onLeaveRoom: () => void;
}

export function Lobby({
  room, playerId, isHost,
  onSetReady, onStartGame, onKickPlayer, onLeaveRoom,
}: LobbyProps) {
  const [copied, setCopied] = useState(false);
  const me = room.players.find(p => p.playerId === playerId);
  const allReady = room.players.every(p => p.ready);
  const canStart = isHost && room.players.length >= 2 && allReady;

  // Debug: log room changes
  console.log('[Lobby] Render:', room.players.map(p => `${p.name}(${p.ready ? 'ready' : 'not ready'})`).join(', '));

  const shareUrl = `${window.location.origin}/room/${room.code}`;

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '100vh',
      minHeight: '100dvh',
      padding: '16px',
      background: 'var(--bg)',
      overflow: 'auto',
    }}>
      <h1 style={{
        fontFamily: 'var(--font-serif)',
        fontSize: 'clamp(22px, 6vw, 28px)',
        fontWeight: 700,
        color: 'var(--text-primary)',
        marginBottom: 8,
      }}>
        Waiting Room
      </h1>

      {/* Room Code */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        marginBottom: 8,
      }}>
        <span style={{
          fontFamily: 'monospace',
          fontSize: 'clamp(24px, 8vw, 36px)',
          fontWeight: 700,
          letterSpacing: '0.15em',
          color: 'var(--text-primary)',
        }}>
          {room.code}
        </span>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 32 }}>
        <button
          onClick={() => handleCopy(room.code)}
          style={chipBtn()}
        >
          {copied ? 'Copied!' : 'Copy Code'}
        </button>
        <button
          onClick={() => handleCopy(shareUrl)}
          style={chipBtn()}
        >
          Copy Link
        </button>
      </div>

      {/* Player List */}
      <div style={{
        width: '100%',
        maxWidth: 360,
        marginBottom: 32,
        padding: '0 8px',
      }}>
        <div style={{
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--text-tertiary)',
          textTransform: 'uppercase',
          letterSpacing: '0.1em',
          marginBottom: 8,
        }}>
          Players ({room.players.length}/{room.settings.maxPlayers})
        </div>

        {room.players.map(p => (
          <div key={p.playerId} style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 0',
            borderBottom: '1px solid var(--border-light)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: p.connected ? 'var(--correct)' : 'var(--text-tertiary)',
                display: 'inline-block',
              }} />
              <span style={{
                fontWeight: 600,
                fontSize: 15,
                color: 'var(--text-primary)',
              }}>
                {p.name}
                {p.playerId === room.hostPlayerId && (
                  <span style={{
                    fontSize: 10,
                    fontWeight: 600,
                    color: 'var(--text-tertiary)',
                    marginLeft: 8,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                  }}>
                    Host
                  </span>
                )}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {p.ready && (
                <span style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'var(--correct)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  background: 'rgba(106, 170, 100, 0.12)',
                  padding: '3px 8px',
                  borderRadius: 3,
                }}>
                  Ready
                </span>
              )}
              {isHost && p.playerId !== playerId && (
                <button
                  onClick={() => onKickPlayer(p.playerId)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-tertiary)',
                    fontSize: 12,
                    cursor: 'pointer',
                    padding: '2px 6px',
                  }}
                  title="Kick player"
                >
                  x
                </button>
              )}
            </div>
          </div>
        ))}

        {/* Empty slots */}
        {Array.from({ length: room.settings.maxPlayers - room.players.length }).map((_, i) => (
          <div key={`empty-${i}`} style={{
            padding: '12px 0',
            borderBottom: '1px solid var(--border-light)',
            color: 'var(--text-tertiary)',
            fontSize: 14,
            fontStyle: 'italic',
          }}>
            Waiting for player...
          </div>
        ))}
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', gap: 10, width: '100%', maxWidth: 360, padding: '0 8px' }}>
        {me && (
          <button
            onClick={() => onSetReady(!me.ready)}
            style={{
              flex: 1,
              padding: '14px 0',
              background: me.ready ? 'transparent' : 'var(--correct)',
              color: me.ready ? 'var(--text-primary)' : '#fff',
              border: me.ready ? '1.5px solid var(--border)' : 'none',
              borderRadius: 30,
              fontSize: 16,
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.1s ease',
            }}
          >
            {me.ready ? 'Unready' : 'Ready'}
          </button>
        )}

        {isHost && (
          <button
            onClick={onStartGame}
            disabled={!canStart}
            style={{
              flex: 1,
              padding: '14px 0',
              background: canStart ? 'var(--accent)' : 'var(--border)',
              color: canStart ? 'var(--bg)' : 'var(--text-tertiary)',
              border: 'none',
              borderRadius: 30,
              fontSize: 16,
              fontWeight: 600,
              cursor: canStart ? 'pointer' : 'default',
              transition: 'all 0.1s ease',
            }}
          >
            Start Game
          </button>
        )}
      </div>

      <button
        onClick={onLeaveRoom}
        style={{
          marginTop: 16,
          background: 'none',
          border: 'none',
          color: 'var(--text-tertiary)',
          fontSize: 13,
          cursor: 'pointer',
          padding: '4px 8px',
        }}
      >
        Leave Room
      </button>
    </div>
  );
}

function chipBtn(): React.CSSProperties {
  return {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 20,
    padding: '6px 14px',
    fontSize: 13,
    fontWeight: 500,
    color: 'var(--text-secondary)',
    cursor: 'pointer',
    transition: 'border-color 0.1s ease',
  };
}
