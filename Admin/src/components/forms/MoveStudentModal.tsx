import { useMemo, useState } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { inputClass, labelClass } from '../ui/formStyles';
import { cn } from '../../lib/cn';
import { prettySubject } from '../../lib/sheetColors';
import type {
  ReportGroupStudent,
  ReportSheet,
  ReportUnplaced,
} from '../../backend/connection';

export type MoveTarget =
  | { kind: 'move'; student: ReportGroupStudent; fromGroupId: number; presetGroupId?: number }
  | { kind: 'place'; student: ReportUnplaced; presetGroupId?: number };

interface Option {
  sheet: ReportSheet;
  free: number;
  prefRank: number | null;
}

const QUICK_NOTES = [
  'Petición del alumno',
  'Sin cupo en sus preferencias',
  'Balance de grupos',
  'Ajuste de coordinación',
];

/**
 * Mover (o colocar) a un alumno desde el reporte.
 *
 * Tres decisiones que la pantalla hace obvias:
 *  1. **Sus preferencias primero**, en el orden en que las pidió. Mover "de
 *     una preferencia a otra" es el caso común; ubicarlo fuera es la excepción.
 *  2. **Los grupos llenos sí se muestran.** Cuando ya no hay lugar en ningún
 *     lado, el coordinador tiene que poder colocarlo igual: elegir uno lleno
 *     pide confirmar que se amplía el cupo (+1), y eso queda en la bitácora.
 *  3. **La nota es obligatoria** (la exige la API): explica la excepción
 *     dentro de seis meses. Los atajos la hacen de un click.
 */
export function MoveStudentModal({
  target,
  sheets,
  isSaving,
  onClose,
  onSubmit,
}: {
  target: MoveTarget;
  sheets: ReportSheet[];
  isSaving: boolean;
  onClose: () => void;
  onSubmit: (groupId: number, notes: string, allowOverflow: boolean) => Promise<void>;
}) {
  const { student } = target;
  const currentGroupId = target.kind === 'move' ? target.fromGroupId : null;
  const current = sheets.find((s) => s.groupId === currentGroupId) ?? null;

  const [groupId, setGroupId] = useState<number | null>(target.presetGroupId ?? null);
  const [notes, setNotes] = useState('');
  const [overflowOk, setOverflowOk] = useState(false);
  const [showOthers, setShowOthers] = useState(false);

  const { preferred, others } = useMemo(() => {
    const pref: Option[] = [];
    const rest: Option[] = [];
    for (const sheet of sheets) {
      if (!sheet.isActive || sheet.groupId === currentGroupId) continue;
      const rank =
        student.preferences.find((p) => p.semesterSubjectId === sheet.semesterSubjectId)?.rank ??
        null;
      const option = { sheet, free: sheet.capacity - sheet.students.length, prefRank: rank };
      (rank == null ? rest : pref).push(option);
    }
    pref.sort((a, b) => (a.prefRank ?? 0) - (b.prefRank ?? 0) || b.free - a.free);
    rest.sort((a, b) => b.free - a.free || a.sheet.subjectName.localeCompare(b.sheet.subjectName));
    return { preferred: pref, others: rest };
  }, [sheets, student.preferences, currentGroupId]);

  const selected = [...preferred, ...others].find((o) => o.sheet.groupId === groupId) ?? null;
  const needsOverflow = selected != null && selected.free <= 0;
  const presetIsOther = others.some((o) => o.sheet.groupId === target.presetGroupId);

  const canSubmit =
    selected != null && notes.trim().length > 0 && (!needsOverflow || overflowOk) && !isSaving;

  const pick = (id: number) => {
    setGroupId(id);
    setOverflowOk(false);
  };

  const renderOption = (o: Option) => {
    const active = o.sheet.groupId === groupId;
    const full = o.free <= 0;
    return (
      <li key={o.sheet.groupId}>
        <button
          type="button"
          onClick={() => pick(o.sheet.groupId)}
          aria-pressed={active}
          className={cn(
            'w-full flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition',
            active
              ? 'border-(--color-primary) bg-(--color-primary)/5 ring-2 ring-(--color-primary)/15'
              : 'border-(--color-border) hover:border-(--color-border-strong)',
          )}
        >
          <span
            className={cn(
              'w-7 shrink-0 text-center font-mono text-xs',
              o.prefRank != null ? 'text-(--color-ink)' : 'text-(--color-ink-subtle)',
            )}
          >
            {o.prefRank != null ? `${o.prefRank}ª` : '—'}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">{prettySubject(o.sheet.subjectName)}</span>
            <span className="block text-xs text-(--color-ink-muted)">Grupo {o.sheet.label}</span>
          </span>
          <span
            className={cn(
              'shrink-0 font-mono text-xs tabular-nums',
              full ? 'text-(--color-danger-ink)' : 'text-(--color-ink-muted)',
            )}
          >
            {full ? 'lleno' : `${o.free} libre${o.free === 1 ? '' : 's'}`}
          </span>
        </button>
      </li>
    );
  };

  return (
    <Modal
      title={target.kind === 'move' ? 'Mover alumno' : 'Asignar grupo'}
      description="Queda registrado en la bitácora como movimiento manual."
      onClose={onClose}
      footer={
        <>
          <Button color="neutral" variant="outlined" onClick={onClose} disabled={isSaving}>
            Cancelar
          </Button>
          <Button
            onClick={() => selected && void onSubmit(selected.sheet.groupId, notes.trim(), needsOverflow)}
            disabled={!canSubmit}
          >
            {isSaving ? 'Guardando…' : target.kind === 'move' ? 'Mover' : 'Asignar'}
          </Button>
        </>
      }
    >
      <div className="grid gap-5">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-semibold">{student.fullName ?? 'Sin nombre'}</p>
            <p className="font-mono text-xs text-(--color-ink-muted)">
              {student.code}
              {student.schoolGroup ? ` · ${student.schoolGroup}` : ''}
            </p>
          </div>
          {current && (
            <p className="shrink-0 text-right text-xs text-(--color-ink-muted)">
              ahora en
              <br />
              <strong className="text-(--color-ink)">
                {prettySubject(current.subjectName).slice(0, 26)} · {current.label}
              </strong>
            </p>
          )}
        </div>

        <div>
          <p className={labelClass}>Sus preferencias</p>
          {preferred.length > 0 ? (
            <ul className="grid gap-1.5">{preferred.map(renderOption)}</ul>
          ) : (
            <p className="text-sm text-(--color-ink-muted)">No hay otro grupo de lo que pidió.</p>
          )}
        </div>

        {others.length > 0 && (
          <div>
            {showOthers || presetIsOther ? (
              <>
                <p className={labelClass}>Fuera de sus preferencias</p>
                <ul className="grid gap-1.5">{others.map(renderOption)}</ul>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowOthers(true)}
                className="text-xs font-medium text-(--color-primary) hover:underline"
              >
                Ver {others.length} grupo{others.length === 1 ? '' : 's'} fuera de sus preferencias
              </button>
            )}
          </div>
        )}

        {needsOverflow && (
          <label className="flex items-start gap-2.5 rounded-lg border border-(--color-warning)/40 bg-(--color-warning)/10 p-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={overflowOk}
              onChange={(e) => setOverflowOk(e.currentTarget.checked)}
            />
            <span>
              Este grupo está lleno. <strong>Ampliar su cupo a {selected.sheet.students.length + 1}</strong>{' '}
              para que entre.
            </span>
          </label>
        )}

        <div>
          <label className={labelClass} htmlFor="move-notes">
            Motivo
          </label>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {QUICK_NOTES.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setNotes(q)}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-xs transition',
                  notes === q
                    ? 'border-(--color-ink) bg-(--color-ink) text-white'
                    : 'border-(--color-border) text-(--color-ink-muted) hover:border-(--color-border-strong)',
                )}
              >
                {q}
              </button>
            ))}
          </div>
          <input
            id="move-notes"
            className={inputClass}
            placeholder="O escribí el motivo…"
            value={notes}
            onChange={(e) => setNotes(e.currentTarget.value)}
          />
        </div>
      </div>
    </Modal>
  );
}
