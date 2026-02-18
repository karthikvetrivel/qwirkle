interface GameControlsProps {
  canCommit: boolean;
  hasPending: boolean;
  tradeMode: boolean;
  tradeCount: number;
  bagSize: number;
  gameOver: boolean;
  onCommit: () => void;
  onCancel: () => void;
  onEnterTrade: () => void;
  onExitTrade: () => void;
  onConfirmTrade: () => void;
  onDownloadReplay: () => void;
}

export function GameControls({
  canCommit, hasPending, tradeMode, tradeCount, bagSize, gameOver,
  onCommit, onCancel, onEnterTrade, onExitTrade, onConfirmTrade, onDownloadReplay,
}: GameControlsProps) {
  if (gameOver) {
    return (
      <div style={{ display: 'flex', gap: 10 }}>
        <button onClick={onDownloadReplay} style={secondaryBtn()}>
          Save Replay
        </button>
      </div>
    );
  }

  if (tradeMode) {
    return (
      <div style={{ display: 'flex', gap: 10 }}>
        <button
          onClick={onConfirmTrade}
          disabled={tradeCount === 0}
          style={primaryBtn(tradeCount === 0)}
        >
          Trade {tradeCount} tile{tradeCount !== 1 ? 's' : ''}
        </button>
        <button onClick={onExitTrade} style={secondaryBtn()}>
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
      <button
        onClick={onCommit}
        disabled={!canCommit}
        style={primaryBtn(!canCommit)}
      >
        Submit
      </button>
      {hasPending && (
        <button onClick={onCancel} style={secondaryBtn()}>
          Clear
        </button>
      )}
      {!hasPending && bagSize > 0 && (
        <button onClick={onEnterTrade} style={secondaryBtn()}>
          Trade
        </button>
      )}
    </div>
  );
}

function primaryBtn(disabled = false): React.CSSProperties {
  return {
    padding: '10px 28px',
    background: disabled ? 'var(--border)' : 'var(--accent)',
    color: disabled ? 'var(--text-tertiary)' : 'var(--bg)',
    border: 'none',
    borderRadius: 30,
    cursor: disabled ? 'default' : 'pointer',
    fontWeight: 600,
    fontSize: 15,
    letterSpacing: '0.02em',
    transition: 'background 0.1s ease',
  };
}

function secondaryBtn(): React.CSSProperties {
  return {
    padding: '10px 24px',
    background: 'transparent',
    color: 'var(--text-primary)',
    border: '1px solid var(--border)',
    borderRadius: 30,
    cursor: 'pointer',
    fontWeight: 500,
    fontSize: 15,
    transition: 'border-color 0.1s ease',
  };
}
