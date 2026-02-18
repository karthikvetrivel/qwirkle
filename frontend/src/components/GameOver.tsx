interface GameOverProps {
  scores: number[];
  winners: number[];
  playerNames?: string[];
  onNewGame: () => void;
}

export function GameOver({ scores, winners, playerNames, onNewGame }: GameOverProps) {
  const getName = (i: number) => playerNames?.[i] ?? `Player ${i + 1}`;

  return (
    <div style={{
      background: 'rgba(18, 18, 19, 0.88)',
      backdropFilter: 'blur(4px)',
      position: 'fixed',
      inset: 0,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 100,
    }}>
      <div style={{
        background: 'var(--surface)',
        borderRadius: 8,
        padding: '48px 40px',
        textAlign: 'center',
        maxWidth: 360,
        width: '100%',
        border: '1px solid var(--border)',
      }}>
        <h2 style={{
          fontFamily: 'var(--font-serif)',
          fontSize: 28,
          fontWeight: 700,
          color: 'var(--text-primary)',
          margin: '0 0 4px',
        }}>
          Game Over
        </h2>
        <p style={{
          color: 'var(--text-secondary)',
          margin: '0 0 28px',
          fontSize: 15,
        }}>
          {winners.length === 1
            ? `${getName(winners[0])} wins`
            : `${winners.map(w => getName(w)).join(' & ')} tied`
          }
        </p>

        <div style={{
          marginBottom: 28,
          borderTop: '1px solid var(--border-light)',
        }}>
          {scores.map((score, i) => (
            <div key={i} style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 0',
              borderBottom: '1px solid var(--border-light)',
            }}>
              <span style={{
                fontWeight: winners.includes(i) ? 700 : 400,
                fontSize: 16,
                color: 'var(--text-primary)',
              }}>
                {getName(i)}
              </span>
              <span style={{
                fontSize: 20,
                fontWeight: 700,
                fontFamily: 'var(--font-serif)',
                color: 'var(--text-primary)',
              }}>
                {score}
              </span>
            </div>
          ))}
        </div>

        <button
          onClick={onNewGame}
          style={{
            padding: '12px 40px',
            background: 'var(--accent)',
            color: 'var(--bg)',
            border: 'none',
            borderRadius: 30,
            cursor: 'pointer',
            fontSize: 16,
            fontWeight: 600,
            letterSpacing: '0.02em',
          }}
        >
          Play Again
        </button>
      </div>
    </div>
  );
}
