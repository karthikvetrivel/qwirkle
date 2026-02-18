import { useMemo, useRef, useState } from 'react';
import type { TileInstance, Position } from '@shared/types.ts';
import { posKey, parsePos } from '@shared/types.ts';
import { TileView, EmptyCell } from './TileView.tsx';
import type { PendingPlacement } from '../hooks/useGame.ts';

interface BoardProps {
  board: Map<string, TileInstance>;
  pendingPlacements: PendingPlacement[];
  validPositions: Set<string>;
  onCellClick: (row: number, col: number) => void;
  onRemovePending: (index: number) => void;
  selectedTile: TileInstance | null;
}

// Responsive cell size
const getCellSize = () => {
  if (typeof window === 'undefined') return 64;
  if (window.innerWidth < 480) return 48;
  if (window.innerWidth < 768) return 56;
  return 64;
};

const CELL_GAP = 2;
const PADDING = 2;

export function Board({ board, pendingPlacements, validPositions, onCellClick, onRemovePending, selectedTile }: BoardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const CELL_SIZE = getCellSize();

  const bounds = useMemo(() => {
    const allPositions: Position[] = [
      ...[...board.keys()].map(k => parsePos(k)),
      ...pendingPlacements.map(p => p.pos),
    ];

    if (allPositions.length === 0) {
      return { minRow: -PADDING, maxRow: PADDING, minCol: -PADDING, maxCol: PADDING };
    }

    let minRow = Infinity, maxRow = -Infinity, minCol = Infinity, maxCol = -Infinity;
    for (const p of allPositions) {
      minRow = Math.min(minRow, p.row);
      maxRow = Math.max(maxRow, p.row);
      minCol = Math.min(minCol, p.col);
      maxCol = Math.max(maxCol, p.col);
    }

    for (const key of validPositions) {
      const p = parsePos(key);
      minRow = Math.min(minRow, p.row);
      maxRow = Math.max(maxRow, p.row);
      minCol = Math.min(minCol, p.col);
      maxCol = Math.max(maxCol, p.col);
    }

    return {
      minRow: minRow - PADDING,
      maxRow: maxRow + PADDING,
      minCol: minCol - PADDING,
      maxCol: maxCol + PADDING,
    };
  }, [board, pendingPlacements, validPositions]);

  const pendingSet = useMemo(() => {
    const map = new Map<string, { placement: PendingPlacement; index: number }>();
    pendingPlacements.forEach((p, i) => {
      map.set(posKey(p.pos.row, p.pos.col), { placement: p, index: i });
    });
    return map;
  }, [pendingPlacements]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      setDragging(true);
      dragStart.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (dragging) {
      setOffset({
        x: dragStart.current.ox + (e.clientX - dragStart.current.x),
        y: dragStart.current.oy + (e.clientY - dragStart.current.y),
      });
    }
  };

  const handleMouseUp = () => setDragging(false);

  // Touch support for mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      // Two-finger pan
      e.preventDefault();
      setDragging(true);
      const touch = e.touches[0];
      dragStart.current = { x: touch.clientX, y: touch.clientY, ox: offset.x, oy: offset.y };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (dragging && e.touches.length === 2) {
      const touch = e.touches[0];
      setOffset({
        x: dragStart.current.ox + (touch.clientX - dragStart.current.x),
        y: dragStart.current.oy + (touch.clientY - dragStart.current.y),
      });
    }
  };

  const handleTouchEnd = () => setDragging(false);

  const rows = [];
  for (let r = bounds.minRow; r <= bounds.maxRow; r++) {
    const cells = [];
    for (let c = bounds.minCol; c <= bounds.maxCol; c++) {
      const key = posKey(r, c);
      const boardTile = board.get(key);
      const pending = pendingSet.get(key);
      const isValid = validPositions.has(key) && selectedTile !== null;

      if (boardTile) {
        cells.push(
          <div key={key} style={{ padding: CELL_GAP }}>
            <TileView tile={boardTile} size={CELL_SIZE} />
          </div>
        );
      } else if (pending) {
        cells.push(
          <div key={key} style={{ padding: CELL_GAP, position: 'relative' }}>
            <TileView
              tile={pending.placement.tile}
              size={CELL_SIZE}
              selected
              onClick={() => onRemovePending(pending.index)}
            />
          </div>
        );
      } else {
        cells.push(
          <div key={key} style={{ padding: CELL_GAP }}>
            <EmptyCell
              size={CELL_SIZE}
              valid={isValid}
              onClick={isValid ? () => onCellClick(r, c) : undefined}
            />
          </div>
        );
      }
    }
    rows.push(
      <div key={r} style={{ display: 'flex' }}>
        {cells}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onContextMenu={e => e.preventDefault()}
      style={{
        flex: 1,
        overflow: 'hidden',
        background: 'var(--bg)',
        position: 'relative',
        cursor: dragging ? 'grabbing' : 'default',
        userSelect: 'none',
        touchAction: 'none',
      }}
    >
      <div style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
      }}>
        {rows}
      </div>
    </div>
  );
}
