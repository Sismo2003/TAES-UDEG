import type { DragEvent, ReactNode } from 'react';
import { cn } from '../../../lib/cn';
import { columnLetter } from '../../../lib/sheetColors';

export interface SheetColumn<T> {
  key: string;
  header: string;
  width?: string;
  align?: 'left' | 'center' | 'right';
  /** Códigos y números: monoespaciada, como en una hoja de cálculo. */
  mono?: boolean;
  render: (row: T, index: number) => ReactNode;
}

/**
 * La cuadrícula del reporte: fila guía con letras (A, B, C…), encabezado,
 * y numeración de filas a la izquierda. Es una tabla real (`<table>`), así que
 * se lee con lector de pantalla y se copia/pega a Excel tal cual.
 *
 * Si `onRowDragStart` viene, las filas se pueden arrastrar (a una pestaña,
 * para moverlas de grupo).
 */
export function SheetGrid<T>({
  columns,
  rows,
  rowKey,
  selectedKey,
  onSelect,
  onRowDragStart,
  onRowDragEnd,
  empty,
}: {
  columns: SheetColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  selectedKey?: string | number | null;
  onSelect?: (row: T) => void;
  onRowDragStart?: (row: T, e: DragEvent<HTMLTableRowElement>) => void;
  onRowDragEnd?: () => void;
  empty: ReactNode;
}) {
  const alignClass = (a?: 'left' | 'center' | 'right') =>
    a === 'center' ? 'text-center' : a === 'right' ? 'text-right' : 'text-left';

  return (
    <div className="scroll-x">
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <colgroup>
          <col style={{ width: 44 }} />
          {columns.map((c) => (
            <col key={c.key} style={c.width ? { width: c.width } : undefined} />
          ))}
        </colgroup>
        <thead>
          <tr aria-hidden="true" className="bg-(--color-surface-muted)">
            <th className="sheet-cell border-b border-(--color-border)" />
            {columns.map((c, i) => (
              <th
                key={c.key}
                className="sheet-cell border-b border-l border-(--color-border) py-0.5 text-center font-mono text-[10px] font-normal text-(--color-ink-subtle)"
              >
                {columnLetter(i)}
              </th>
            ))}
          </tr>
          <tr>
            <th className="sheet-cell border-b border-(--color-border-strong) bg-(--color-surface-muted)" />
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  'sheet-cell border-b border-l border-(--color-border-strong) px-3 py-2 text-xs font-semibold text-(--color-ink)',
                  alignClass(c.align),
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="sheet-cell bg-(--color-surface-muted) text-center font-mono text-[11px] text-(--color-ink-subtle)">
                1
              </td>
              <td colSpan={columns.length} className="px-4 py-12 text-center text-(--color-ink-muted)">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row, i) => {
              const key = rowKey(row);
              const selected = key === selectedKey;
              return (
                <tr
                  key={key}
                  onClick={() => onSelect?.(row)}
                  draggable={Boolean(onRowDragStart)}
                  onDragStart={onRowDragStart ? (e) => onRowDragStart(row, e) : undefined}
                  onDragEnd={onRowDragEnd}
                  aria-selected={selected}
                  className={cn(
                    'group transition-colors',
                    selected ? 'bg-(--color-primary)/[0.07]' : 'hover:bg-(--color-surface-muted)',
                    onRowDragStart && 'cursor-grab active:cursor-grabbing',
                  )}
                >
                  <td
                    className={cn(
                      'sheet-cell border-b border-(--color-border) text-center font-mono text-[11px] tabular-nums',
                      selected
                        ? 'bg-(--color-primary) text-white'
                        : 'bg-(--color-surface-muted) text-(--color-ink-subtle)',
                    )}
                  >
                    {i + 1}
                  </td>
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={cn(
                        'sheet-cell border-b border-l border-(--color-border) px-3 py-1.5',
                        alignClass(c.align),
                        c.mono && 'font-mono text-[13px] tabular-nums',
                      )}
                    >
                      {c.render(row, i)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
