import { useState } from 'react';

interface GameSetupProps {
  onStartGame: (numPlayers: number, seed?: number) => void;
}

export function GameSetup({ onStartGame }: GameSetupProps) {
  const [numPlayers, setNumPlayers] = useState(2);
  const [seedInput, setSeedInput] = useState('');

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
      <div style={{ textAlign: 'center', marginBottom: 48 }}>
        <h1 style={{
          fontFamily: 'var(--font-serif)',
          fontSize: 48,
          fontWeight: 700,
          color: 'var(--text-primary)',
          letterSpacing: '-0.02em',
          marginBottom: 8,
        }}>
          Qwirkle
        </h1>
        <p style={{
          fontSize: 16,
          color: 'var(--text-secondary)',
        }}>
          Match colors and shapes to score points.
        </p>
      </div>

      <div style={{ width: 340 }}>
        <div style={{ marginBottom: 32 }}>
          <label style={{
            display: 'block',
            marginBottom: 10,
            fontSize: 11,
            fontWeight: 600,
            color: 'var(--text-secondary)',
            textTransform: 'uppercase',
            letterSpacing: '0.1em',
          }}>
            Players
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            {[2, 3, 4].map(n => (
              <button
                key={n}
                onClick={() => setNumPlayers(n)}
                style={{
                  flex: 1,
                  padding: '14px 0',
                  background: numPlayers === n ? 'var(--accent)' : 'var(--surface)',
                  color: numPlayers === n ? 'var(--bg)' : 'var(--text-primary)',
                  border: numPlayers === n ? '1.5px solid var(--accent)' : '1.5px solid var(--border)',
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
        </div>

        <div style={{ marginBottom: 32 }}>
          <label style={{
            display: 'block',
            marginBottom: 10,
            fontSize: 11,
            fontWeight: 600,
            color: 'var(--text-secondary)',
            textTransform: 'uppercase',
            letterSpacing: '0.1em',
          }}>
            Seed <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
          </label>
          <input
            type="number"
            value={seedInput}
            onChange={e => setSeedInput(e.target.value)}
            placeholder="Random"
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
              transition: 'border-color 0.1s ease',
            }}
            onFocus={e => e.target.style.borderColor = 'var(--accent)'}
            onBlur={e => e.target.style.borderColor = 'var(--border)'}
          />
        </div>

        <button
          onClick={() => onStartGame(numPlayers, seedInput ? parseInt(seedInput) : undefined)}
          style={{
            width: '100%',
            padding: '14px 0',
            background: 'var(--accent)',
            color: 'var(--bg)',
            border: 'none',
            borderRadius: 30,
            fontSize: 16,
            fontWeight: 600,
            letterSpacing: '0.02em',
            cursor: 'pointer',
            transition: 'opacity 0.1s ease',
          }}
        >
          Play
        </button>
      </div>
    </div>
  );
}
