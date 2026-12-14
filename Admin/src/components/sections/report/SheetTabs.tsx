import { useState } from 'react';
import { cn } from '../../../lib/cn';

export interface SheetTab {
  key: string;
  label: string;
  hint?: string;
  count?: number;
  color?: string;
  tone?: 'danger';
  /** El grupo al que se mueve un alumno si lo sueltan sobre esta pestaña. */
  dropGroupId?: number;
}

/**
 * Pestañas de hoja, abajo, como en Excel. Cada una lleva el color de su
 * asignatura en el borde superior. Mientras se arrastra un alumno, las
 * pestañas de grupo se vuelven "zonas de soltar".
 */
export function SheetTabs({
  tabs,
  active,
  onChange,
  isDragging,
  onDropOnGroup,
}: {
  tabs: SheetTab[];
  active: string;
  onChange: (key: string) => void;
  isDragging: boolean;
  onDropOnGroup: (groupId: number) => void;
}) {
  const [over, setOver] = useState<string | null>(null);

  return (
    <div
      role="tablist"
      aria-label="Hojas"
      className="scroll-x sticky bottom-0 z-10 flex items-stretch gap-px border-t border-(--color-border) bg-(--color-surface-sunken) px-2"
    >
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        const droppable = isDragging && tab.dropGroupId != null;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            title={tab.hint}
            onClick={() => onChange(tab.key)}
            onDragOver={
              droppable
                ? (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    setOver(tab.key);
                  }
                : undefined
            }
            onDragLeave={droppable ? () => setOver(null) : undefined}
            onDrop={
              droppable
                ? (e) => {
                    e.preventDefault();
                    setOver(null);
                    onDropOnGroup(tab.dropGroupId!);
                  }
                : undefined
            }
            style={{ borderTopColor: tab.color ?? 'transparent' }}
            className={cn(
              'relative -mt-px flex shrink-0 items-center gap-2 border-t-[3px] px-3.5 pb-2 pt-1.5 text-xs whitespace-nowrap transition',
              isActive
                ? 'rounded-b-lg bg-(--color-surface) font-semibold text-(--color-ink) shadow-[0_1px_0_0_var(--color-border)]'
                : 'text-(--color-ink-muted) hover:bg-(--color-surface)/60 hover:text-(--color-ink)',
              droppable && 'outline-1 outline-dashed outline-(--color-primary)/50 -outline-offset-4',
              over === tab.key && 'bg-(--color-primary)/10 outline-(--color-primary) text-(--color-ink)',
            )}
          >
            <span>{tab.label}</span>
            {tab.count != null && (
              <span
                className={cn(
                  'rounded-full px-1.5 font-mono text-[10px] tabular-nums',
                  tab.tone === 'danger' && tab.count > 0
                    ? 'bg-(--color-danger) text-white'
                    : 'bg-(--color-surface-sunken) text-(--color-ink-muted)',
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
