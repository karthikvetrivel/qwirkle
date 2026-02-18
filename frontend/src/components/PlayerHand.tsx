import type { TileInstance } from '@shared/types.ts';
import { TileView } from './TileView.tsx';

interface PlayerHandProps {
  hand: TileInstance[];
  selectedTile: TileInstance | null;
  onSelectTile: (tile: TileInstance | null) => void;
  tradeMode: boolean;
  selectedForTrade: Set<number>;
  onToggleTrade: (tileId: number) => void;
  pendingTileIds: Set<number>;
}

export function PlayerHand({
  hand, selectedTile, onSelectTile,
  tradeMode, selectedForTrade, onToggleTrade,
  pendingTileIds,
}: PlayerHandProps) {
  return (
    <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
      {hand.map(tile => {
        const isPending = pendingTileIds.has(tile.id);
        const isSelected = selectedTile?.id === tile.id;
        const isTradeSelected = selectedForTrade.has(tile.id);

        // Responsive tile size: smaller on mobile
        const tileSize = window.innerWidth < 480 ? 44 : window.innerWidth < 768 ? 48 : 56;

        return (
          <TileView
            key={tile.id}
            tile={tile}
            size={tileSize}
            selected={isSelected}
            dimmed={isPending}
            tradeSelected={isTradeSelected}
            onClick={() => {
              if (isPending) return;
              if (tradeMode) {
                onToggleTrade(tile.id);
              } else {
                onSelectTile(isSelected ? null : tile);
              }
            }}
          />
        );
      })}
    </div>
  );
}

/** Compact score row for the sidebar */
interface PlayerScoreProps {
  playerIndex: number;
  score: number;
  handSize: number;
  isTurn: boolean;
}

export function PlayerScore({ playerIndex, score, handSize, isTurn }: PlayerScoreProps) {
  return (
    <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '10px 0',
      borderBottom: '1px solid var(--border-light)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{
          fontFamily: 'var(--font-serif)',
          fontWeight: 700,
          fontSize: 15,
          color: 'var(--text-primary)',
        }}>
          Player {playerIndex + 1}
        </span>
        {isTurn && (
          <span style={{
            fontSize: 10,
            fontWeight: 600,
            color: 'var(--correct)',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            background: 'rgba(106, 170, 100, 0.12)',
            padding: '2px 7px',
            borderRadius: 3,
          }}>
            Turn
          </span>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
        <span style={{
          fontSize: 12,
          color: 'var(--text-tertiary)',
          fontVariantNumeric: 'tabular-nums',
        }}>
          {handSize} tiles
        </span>
        <span style={{
          fontSize: 22,
          fontWeight: 700,
          fontFamily: 'var(--font-serif)',
          color: 'var(--text-primary)',
          fontVariantNumeric: 'tabular-nums',
          minWidth: 40,
          textAlign: 'right',
        }}>
          {score}
        </span>
      </div>
    </div>
  );
}
