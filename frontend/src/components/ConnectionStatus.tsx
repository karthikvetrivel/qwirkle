import type { ConnectionStatus as ConnStatus } from '../hooks/useRoom.ts';

interface Props {
  status: ConnStatus;
}

export function ConnectionStatus({ status }: Props) {
  if (status === 'connected') return null;

  const labels: Record<ConnStatus, string> = {
    connecting: 'Connecting...',
    connected: '',
    reconnecting: 'Reconnecting...',
    disconnected: 'Disconnected',
  };

  const colors: Record<ConnStatus, string> = {
    connecting: 'var(--text-tertiary)',
    connected: 'var(--correct)',
    reconnecting: '#e8873a',
    disconnected: 'var(--error)',
  };

  return (
    <div style={{
      position: 'fixed',
      top: 12,
      right: 16,
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      padding: '6px 12px',
      background: 'var(--surface)',
      border: `1px solid ${colors[status]}`,
      borderRadius: 20,
      fontSize: 12,
      fontWeight: 500,
      color: colors[status],
      zIndex: 200,
    }}>
      <span style={{
        width: 6,
        height: 6,
        borderRadius: '50%',
        background: colors[status],
        display: 'inline-block',
      }} />
      {labels[status]}
    </div>
  );
}
