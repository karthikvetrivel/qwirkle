import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const API_BASE = '';

interface StoredCredentials {
  roomCode: string;
  playerId: string;
  playerToken: string;
  playerName: string;
}

function storeCredentials(creds: StoredCredentials) {
  localStorage.setItem(`qwirkle_room_${creds.roomCode}`, JSON.stringify(creds));
}

export function Landing() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'menu' | 'create' | 'join'>('menu');
  const [name, setName] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleCreate = async () => {
    if (!name.trim()) { setError('Enter your name'); return; }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), maxPlayers }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      storeCredentials({
        roomCode: data.roomCode,
        playerId: data.playerId,
        playerToken: data.playerToken,
        playerName: name.trim(),
      });
      navigate(`/room/${data.roomCode}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    if (!name.trim()) { setError('Enter your name'); return; }
    if (!joinCode.trim()) { setError('Enter room code'); return; }
    setLoading(true);
    setError(null);
    try {
      const code = joinCode.trim().toUpperCase();
      const res = await fetch(`${API_BASE}/api/rooms/${code}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      storeCredentials({
        roomCode: data.roomCode,
        playerId: data.playerId,
        playerToken: data.playerToken,
        playerName: name.trim(),
      });
      navigate(`/room/${data.roomCode}`);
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
      minHeight: '100dvh',
      padding: '16px',
      background: 'var(--bg)',
      overflow: 'auto',
    }}>
      <div style={{ textAlign: 'center', marginBottom: '32px' }}>
        <h1 style={{
          fontFamily: 'var(--font-serif)',
          fontSize: 'clamp(32px, 8vw, 48px)',
          fontWeight: 700,
          color: 'var(--text-primary)',
          letterSpacing: '-0.02em',
          marginBottom: 8,
        }}>
          Qwirkle
        </h1>
        <p style={{ fontSize: 'clamp(14px, 4vw, 16px)', color: 'var(--text-secondary)' }}>
          Match colors and shapes to score points.
        </p>
      </div>

      <div style={{ width: '100%', maxWidth: 360, padding: '0 8px' }}>
        {mode === 'menu' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <button onClick={() => setMode('create')} style={primaryBtn()}>
              Create Room
            </button>
            <button onClick={() => setMode('join')} style={secondaryBtn()}>
              Join Room
            </button>
          </div>
        )}

        {mode === 'create' && (
          <div>
            <button onClick={() => { setMode('menu'); setError(null); }} style={backBtn()}>
              Back
            </button>

            <FieldLabel>Your Name</FieldLabel>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Enter your name"
              maxLength={20}
              autoFocus
              style={inputStyle()}
              onKeyDown={e => e.key === 'Enter' && handleCreate()}
            />

            <FieldLabel>Max Players</FieldLabel>
            <div style={{ display: 'flex', gap: 8, marginBottom: 28 }}>
              {[2, 3, 4].map(n => (
                <button
                  key={n}
                  onClick={() => setMaxPlayers(n)}
                  style={{
                    flex: 1,
                    padding: '14px 0',
                    background: maxPlayers === n ? 'var(--accent)' : 'var(--surface)',
                    color: maxPlayers === n ? 'var(--bg)' : 'var(--text-primary)',
                    border: maxPlayers === n ? '1.5px solid var(--accent)' : '1.5px solid var(--border)',
                    borderRadius: 4,
                    fontSize: 18,
                    fontWeight: 600,
                    transition: 'all 0.1s ease',
                  }}
                >
                  {n}
                </button>
              ))}
            </div>

            {error && <ErrorMsg>{error}</ErrorMsg>}

            <button
              onClick={handleCreate}
              disabled={loading}
              style={primaryBtn(loading)}
            >
              {loading ? 'Creating...' : 'Create Room'}
            </button>
          </div>
        )}

        {mode === 'join' && (
          <div>
            <button onClick={() => { setMode('menu'); setError(null); }} style={backBtn()}>
              Back
            </button>

            <FieldLabel>Your Name</FieldLabel>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Enter your name"
              maxLength={20}
              autoFocus
              style={inputStyle()}
            />

            <FieldLabel>Room Code</FieldLabel>
            <input
              value={joinCode}
              onChange={e => setJoinCode(e.target.value.toUpperCase())}
              placeholder="e.g. ABCDE"
              maxLength={6}
              style={{
                ...inputStyle(),
                textTransform: 'uppercase',
                letterSpacing: '0.2em',
                fontSize: 22,
                textAlign: 'center',
                fontWeight: 700,
              }}
              onKeyDown={e => e.key === 'Enter' && handleJoin()}
            />

            {error && <ErrorMsg>{error}</ErrorMsg>}

            <button
              onClick={handleJoin}
              disabled={loading}
              style={primaryBtn(loading)}
            >
              {loading ? 'Joining...' : 'Join Room'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Styled helpers ──

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label style={{
      display: 'block',
      marginBottom: 10,
      marginTop: 20,
      fontSize: 11,
      fontWeight: 600,
      color: 'var(--text-secondary)',
      textTransform: 'uppercase',
      letterSpacing: '0.1em',
    }}>
      {children}
    </label>
  );
}

function ErrorMsg({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      color: 'var(--error)',
      fontSize: 14,
      marginBottom: 16,
      textAlign: 'center',
    }}>
      {children}
    </div>
  );
}

function inputStyle(): React.CSSProperties {
  return {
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
    marginBottom: 4,
  };
}

function primaryBtn(disabled = false): React.CSSProperties {
  return {
    width: '100%',
    padding: '14px 0',
    background: disabled ? 'var(--border)' : 'var(--accent)',
    color: disabled ? 'var(--text-tertiary)' : 'var(--bg)',
    border: 'none',
    borderRadius: 30,
    fontSize: 16,
    fontWeight: 600,
    letterSpacing: '0.02em',
    cursor: disabled ? 'default' : 'pointer',
    transition: 'opacity 0.1s ease',
  };
}

function secondaryBtn(): React.CSSProperties {
  return {
    width: '100%',
    padding: '14px 0',
    background: 'transparent',
    color: 'var(--text-primary)',
    border: '1.5px solid var(--border)',
    borderRadius: 30,
    fontSize: 16,
    fontWeight: 600,
    letterSpacing: '0.02em',
    cursor: 'pointer',
    transition: 'border-color 0.1s ease',
  };
}

function backBtn(): React.CSSProperties {
  return {
    background: 'none',
    border: 'none',
    color: 'var(--text-tertiary)',
    fontSize: 14,
    cursor: 'pointer',
    padding: '4px 0',
    marginBottom: 8,
  };
}
