interface LogEntry {
  turn: number;
  player: number;
  type: string;
  score: number;
  details: string;
}

interface TurnHistoryProps {
  log: LogEntry[];
  playerNames?: string[];
}

export function TurnHistory({ log, playerNames }: TurnHistoryProps) {
  const getName = (i: number) => playerNames?.[i] ?? `P${i + 1}`;

  return (
    <div>
      <h3 style={{
        margin: '0 0 10px',
        fontSize: 11,
        fontWeight: 600,
        color: 'var(--text-tertiary)',
        textTransform: 'uppercase',
        letterSpacing: '0.1em',
      }}>
        History
      </h3>
      {log.length === 0 && (
        <div style={{ color: 'var(--text-tertiary)', fontSize: 14 }}>No moves yet.</div>
      )}
      <div style={{
        display: 'flex',
        flexDirection: 'column-reverse',
        gap: 0,
        maxHeight: 200,
        overflowY: 'auto',
      }}>
        {log.map((entry, i) => (
          <div key={i} style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '5px 0',
            borderBottom: '1px solid var(--border-light)',
            fontSize: 13,
          }}>
            <span style={{ color: 'var(--text-secondary)' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                {getName(entry.player)}
              </span>
              {' '}
              {entry.details.toLowerCase()}
            </span>
            {entry.score > 0 && (
              <span style={{
                fontWeight: 600,
                color: 'var(--text-primary)',
                fontVariantNumeric: 'tabular-nums',
                fontSize: 13,
              }}>
                +{entry.score}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
