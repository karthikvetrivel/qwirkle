import type { TileInstance } from '@shared/types.ts';

const COLOR_MAP: Record<string, string> = {
  red: '#d35452',
  orange: '#e8873a',
  yellow: '#d4a843',
  green: '#6aaa64',
  blue: '#5a9bd5',
  purple: '#9b6bbf',
};

const SHAPE_PATHS: Record<string, string> = {
  circle: 'M 20 6 A 14 14 0 1 0 20 34 A 14 14 0 1 0 20 6',
  diamond: 'M 20 4 L 36 20 L 20 36 L 4 20 Z',
  square: 'M 6 6 L 34 6 L 34 34 L 6 34 Z',
  star: 'M 20 4 L 24 15 L 36 15 L 26 22 L 30 34 L 20 26 L 10 34 L 14 22 L 4 15 L 16 15 Z',
  clover: 'M 22 18 C 35 13, 35 27, 22 22 C 27 35, 13 35, 18 22 C 5 27, 5 13, 18 18 C 13 5, 27 5, 22 18 Z',
  cross: 'M 14 4 L 26 4 L 26 14 L 36 14 L 36 26 L 26 26 L 26 36 L 14 36 L 14 26 L 4 26 L 4 14 L 14 14 Z',
};

interface TileViewProps {
  tile: TileInstance;
  size?: number;
  selected?: boolean;
  onClick?: () => void;
  dimmed?: boolean;
  tradeSelected?: boolean;
}

export function TileView({ tile, size = 48, selected, onClick, dimmed, tradeSelected }: TileViewProps) {
  const color = COLOR_MAP[tile.color];
  const shapePath = SHAPE_PATHS[tile.shape];

  const borderColor = selected
    ? '#fff'
    : tradeSelected
      ? 'var(--error)'
      : 'var(--border)';

  const borderWidth = selected || tradeSelected ? 2 : 1;

  return (
    <div
      onClick={onClick}
      style={{
        width: size,
        height: size,
        border: `${borderWidth}px solid ${borderColor}`,
        borderRadius: 4,
        background: 'var(--tile-bg)',
        cursor: onClick ? 'pointer' : 'default',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: dimmed ? 0.25 : 1,
        transition: 'border-color 0.1s ease, opacity 0.1s ease',
        flexShrink: 0,
      }}
    >
      <svg width={size - 10} height={size - 10} viewBox="0 0 40 40">
        <path d={shapePath} fill={color} />
      </svg>
    </div>
  );
}

interface EmptyCellProps {
  size?: number;
  valid?: boolean;
  onClick?: () => void;
}

export function EmptyCell({ size = 48, valid, onClick }: EmptyCellProps) {
  return (
    <div
      onClick={onClick}
      style={{
        width: size,
        height: size,
        border: `1px solid ${valid ? 'var(--text-secondary)' : 'var(--border-light)'}`,
        borderRadius: 4,
        background: valid ? 'rgba(106, 170, 100, 0.1)' : 'transparent',
        cursor: valid && onClick ? 'pointer' : 'default',
        transition: 'background 0.1s ease, border-color 0.1s ease',
      }}
    />
  );
}
