import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowRightLeft, Download, Search, UserPlus } from 'lucide-react';
import { PageHeader, Card } from '../components/ui/PageHeader';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { SheetGrid, type SheetColumn } from '../components/sections/report/SheetGrid';
import { SheetTabs, type SheetTab } from '../components/sections/report/SheetTabs';
import { MoveStudentModal, type MoveTarget } from '../components/forms/MoveStudentModal';
import { useSemesterStore } from '../stores/semesterStore';
import { canWrite, useAuthStore } from '../stores/authStore';
import { cn } from '../lib/cn';
import { prettySubject, subjectColors } from '../lib/sheetColors';
import {
  endpoints,
  errorMessage,
  SHIFT_LABEL,
  type Report,
  type ReportGroupStudent,
  type ReportSheet,
  type ReportStudentBase,
  type ReportUnplaced,
} from '../backend/connection';

const SUMMARY = 'resumen';
const LEFTOVERS = 'sin-grupo';
const groupKey = (groupId: number) => `g${groupId}`;

type Situation = 'unplaced' | 'pending' | 'none';

interface LeftoverRow {
  key: string;
  student: ReportStudentBase;
  situation: Situation;
  submission: ReportUnplaced | null;
}

const SITUATION: Record<Situation, { label: string; tone: 'danger' | 'warning' | 'neutral' }> = {
  unplaced: { label: 'sin cupo', tone: 'danger' },
  pending: { label: 'pendiente', tone: 'warning' },
  none: { label: 'no envió', tone: 'neutral' },
};

const FILLER = new Set(['y', 'e', 'de', 'del', 'la', 'el', 'los', 'las', 'en']);

/** "SERIGRAFIA Y TECNICAS DE…" → "Serigrafia tecnicas": dos palabras con significado. */
function tabName(subject: string) {
  const words = prettySubject(subject).split(/\s+/).filter((w) => !FILLER.has(w.toLowerCase()));
  return words.slice(0, 2).join(' ');
}

function matches(s: ReportStudentBase, q: string) {
  return s.code.includes(q) || (s.fullName ?? '').toLocaleLowerCase('es').includes(q);
}

/** Barra de ocupación: tinta mientras hay lugar, ámbar al llenarse. */
function Fill({ used, capacity }: { used: number; capacity: number }) {
  const pct = capacity > 0 ? Math.min(100, Math.round((used / capacity) * 100)) : 0;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-(--color-surface-sunken)">
        <span
          className={cn('block h-full rounded-full', pct >= 100 ? 'bg-(--color-warning)' : 'bg-(--color-ink)')}
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className="font-mono text-xs tabular-nums text-(--color-ink-muted)">
        {used}/{capacity}
      </span>
    </span>
  );
}

/**
 * Reporte — las listas de cada grupo, como un libro de Excel.
 *
 * Una hoja por grupo (con el color de su asignatura), un «Resumen» al frente y
 * «Sin grupo» siempre al final. Desde acá se mueve a un alumno de grupo (botón
 * o arrastrándolo a otra pestaña) y se asigna a quien se quedó sin lugar. El
 * botón de descarga baja exactamente lo que se ve, listo para pasar lista.
 */
export function ReportPage() {
  const semesterId = useSemesterStore((s) => s.selectedId);
  const semesters = useSemesterStore((s) => s.semesters);
  const loadSemesters = useSemesterStore((s) => s.loadSemesters);
  const refreshOverview = useSemesterStore((s) => s.refreshOverview);
  const writable = canWrite(useAuthStore((s) => s.user));

  const [report, setReport] = useState<Report | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [active, setActive] = useState(SUMMARY);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | number | null>(null);
  const [move, setMove] = useState<MoveTarget | null>(null);
  const [dragging, setDragging] = useState<MoveTarget | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [isDownloading, setDownloading] = useState(false);

  useEffect(() => {
    void loadSemesters();
  }, [loadSemesters]);

  const load = useCallback(async () => {
    if (semesterId == null) return;
    setLoading(true);
    try {
      const { data } = await endpoints.semester_report(semesterId);
      setReport(data);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [semesterId]);

  useEffect(() => {
    setReport(null);
    setActive(SUMMARY);
    void load();
  }, [load]);

  useEffect(() => setSelected(null), [active]);

  const colors = useMemo(() => subjectColors(report?.sheets ?? []), [report]);
  const q = query.trim().toLocaleLowerCase('es');

  const leftovers = useMemo<LeftoverRow[]>(() => {
    if (!report) return [];
    const order: Record<Situation, number> = { unplaced: 0, pending: 1, none: 2 };
    return [
      ...report.leftovers.unplaced.map((s) => ({
        key: `s${s.submissionId}`,
        student: s,
        situation: (s.status === 'pending' ? 'pending' : 'unplaced') as Situation,
        submission: s,
      })),
      ...report.leftovers.noSubmission.map((s) => ({
        key: `n${s.studentId}`,
        student: s,
        situation: 'none' as Situation,
        submission: null,
      })),
    ].sort((a, b) => order[a.situation] - order[b.situation]);
  }, [report]);

  const currentSheet = report?.sheets.find((s) => groupKey(s.groupId) === active) ?? null;

  // Búsqueda: filtra la hoja abierta y avisa en qué otras hojas hay coincidencias.
  const elsewhere = useMemo(() => {
    if (!report || q.length < 2) return [];
    const hits: { key: string; label: string; count: number }[] = [];
    for (const s of report.sheets) {
      const count = s.students.filter((st) => matches(st, q)).length;
      if (count > 0 && groupKey(s.groupId) !== active) {
        hits.push({ key: groupKey(s.groupId), label: `${s.label} · ${prettySubject(s.subjectName)}`, count });
      }
    }
    const left = leftovers.filter((r) => matches(r.student, q)).length;
    if (left > 0 && active !== LEFTOVERS) hits.push({ key: LEFTOVERS, label: 'Sin grupo', count: left });
    return hits;
  }, [report, leftovers, q, active]);

  const download = async () => {
    if (semesterId == null) return;
    setDownloading(true);
    try {
      const { blob, filename } = await endpoints.semester_report_xlsx(semesterId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Excel descargado.');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDownloading(false);
    }
  };

  const save = async (groupId: number, notes: string, allowOverflow: boolean) => {
    if (!move || semesterId == null) return;
    setSaving(true);
    try {
      if (move.kind === 'move') {
        await endpoints.assignment_move(move.student.assignmentId, { groupId, notes, allowOverflow });
      } else {
        await endpoints.assignment_place(semesterId, {
          submissionId: move.student.submissionId,
          groupId,
          notes,
          allowOverflow,
        });
      }
      const dest = report?.sheets.find((s) => s.groupId === groupId);
      toast.success(
        `${move.student.fullName ?? move.student.code} → ${dest ? `${dest.label} · ${prettySubject(dest.subjectName)}` : 'nuevo grupo'}`,
      );
      setMove(null);
      await load();
      void refreshOverview();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const onDropOnGroup = (groupId: number) => {
    const d = dragging;
    setDragging(null);
    if (!d) return;
    if (d.kind === 'move' && d.fromGroupId === groupId) return;
    setMove({ ...d, presetGroupId: groupId });
  };

  if (semesters.length === 0) {
    return (
      <>
        <PageHeader title="Reporte" />
        <p className="text-(--color-ink-muted)">Todavía no hay semestres.</p>
      </>
    );
  }

  // ── Columnas ──────────────────────────────────────────────────────────────

  const groupColumns: SheetColumn<ReportGroupStudent>[] = [
    { key: 'code', header: 'Código', width: '120px', mono: true, render: (s) => s.code },
    {
      key: 'name',
      header: 'Nombre del alumno',
      render: (s) => s.fullName ?? <span className="text-(--color-ink-subtle)">—</span>,
    },
    {
      key: 'origin',
      header: 'Grupo origen',
      width: '110px',
      align: 'center',
      render: (s) => s.schoolGroup ?? '—',
    },
    {
      key: 'rank',
      header: 'Preferencia',
      width: '110px',
      align: 'center',
      render: (s) =>
        s.assignedRank == null ? (
          <Badge tone="warning">manual</Badge>
        ) : (
          <span className={cn('font-mono text-xs', s.assignedRank === 1 ? 'text-(--color-ink)' : 'text-(--color-ink-muted)')}>
            {s.assignedRank}ª{s.isManualOverride ? ' · movido' : ''}
          </span>
        ),
    },
    ...(writable
      ? [
          {
            key: 'actions',
            header: '',
            width: '96px',
            align: 'right' as const,
            render: (s: ReportGroupStudent) => (
              <Button
                size="sm"
                color="neutral"
                variant="flat"
                className="min-h-0 h-7 py-0 opacity-60 group-hover:opacity-100 group-aria-selected:opacity-100"
                onClick={(e) => {
                  e.stopPropagation();
                  setMove({ kind: 'move', student: s, fromGroupId: currentSheet!.groupId });
                }}
              >
                <ArrowRightLeft size={13} /> Mover
              </Button>
            ),
          },
        ]
      : []),
  ];

  const leftoverColumns: SheetColumn<LeftoverRow>[] = [
    { key: 'code', header: 'Código', width: '120px', mono: true, render: (r) => r.student.code },
    {
      key: 'name',
      header: 'Nombre del alumno',
      render: (r) => r.student.fullName ?? <span className="text-(--color-ink-subtle)">—</span>,
    },
    {
      key: 'origin',
      header: 'Grupo origen',
      width: '110px',
      align: 'center',
      render: (r) => r.student.schoolGroup ?? '—',
    },
    {
      key: 'situation',
      header: 'Situación',
      width: '110px',
      align: 'center',
      render: (r) => <Badge tone={SITUATION[r.situation].tone}>{SITUATION[r.situation].label}</Badge>,
    },
    {
      key: 'prefs',
      header: 'Pidió',
      render: (r) =>
        r.submission ? (
          <span
            className="block max-w-[340px] truncate text-xs text-(--color-ink-muted)"
            title={r.submission.preferences.map((p) => `${p.rank}. ${p.name}`).join('\n')}
          >
            {r.submission.preferences.map((p) => `${p.rank} ${prettySubject(p.name)}`).join(' · ')}
          </span>
        ) : (
          <span className="text-xs text-(--color-ink-subtle)">—</span>
        ),
    },
    ...(writable
      ? [
          {
            key: 'actions',
            header: '',
            width: '104px',
            align: 'right' as const,
            render: (r: LeftoverRow) =>
              r.submission ? (
                <Button
                  size="sm"
                  className="min-h-0 h-7 py-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMove({ kind: 'place', student: r.submission! });
                  }}
                >
                  <UserPlus size={13} /> Asignar
                </Button>
              ) : null,
          },
        ]
      : []),
  ];

  const summaryColumns: SheetColumn<ReportSheet>[] = [
    {
      key: 'subject',
      header: 'Asignatura',
      render: (s) => (
        <span className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-sm" style={{ background: colors.get(s.semesterSubjectId) }} />
          <span className="truncate">{prettySubject(s.subjectName)}</span>
          {!s.isActive && <Badge tone="neutral">inactivo</Badge>}
        </span>
      ),
    },
    { key: 'label', header: 'Grupo', width: '80px', align: 'center', render: (s) => s.label },
    { key: 'code', header: 'Clave', width: '90px', align: 'center', mono: true, render: (s) => s.subjectCode },
    {
      key: 'fill',
      header: 'Inscritos',
      width: '170px',
      render: (s) => <Fill used={s.students.length} capacity={s.capacity} />,
    },
    {
      key: 'free',
      header: 'Libres',
      width: '80px',
      align: 'right',
      mono: true,
      render: (s) => Math.max(0, s.capacity - s.students.length),
    },
  ];

  // ── Pestañas ──────────────────────────────────────────────────────────────

  const tabs: SheetTab[] = [
    { key: SUMMARY, label: 'Resumen' },
    ...(report?.sheets ?? []).map((s) => ({
      key: groupKey(s.groupId),
      label: `${s.label} · ${tabName(s.subjectName)}`,
      hint: `${s.subjectName} — Grupo ${s.label} (${s.students.length}/${s.capacity})`,
      count: s.students.length,
      color: colors.get(s.semesterSubjectId),
      dropGroupId: s.isActive ? s.groupId : undefined,
    })),
    { key: LEFTOVERS, label: 'Sin grupo', count: leftovers.length, tone: 'danger' as const },
  ];

  const totals = report?.totals;
  const shortage = totals ? totals.unplaced + totals.pending - totals.freeSeats : 0;
  const semester = report?.semester;

  const groupRows = currentSheet ? currentSheet.students.filter((s) => !q || matches(s, q)) : [];
  const leftoverRows = leftovers.filter((r) => !q || matches(r.student, q));
  const summaryRows = report?.sheets ?? [];

  return (
    <>
      <PageHeader
        title="Reporte"
        subtitle={
          semester
            ? `Listas de ${semester.label} · turno ${SHIFT_LABEL[semester.shift].toLowerCase()}`
            : 'Listas por grupo, listas para pasar asistencia.'
        }
        actions={
          <Button onClick={() => void download()} disabled={!report || isDownloading}>
            <Download size={15} /> {isDownloading ? 'Generando…' : 'Descargar Excel'}
          </Button>
        }
      />

      {totals && (
        <p className="mb-4 text-sm text-(--color-ink-muted)">
          <strong className="text-(--color-ink)">{totals.assigned}</strong> alumnos en{' '}
          <strong className="text-(--color-ink)">{report!.sheets.length}</strong> grupos ·{' '}
          <strong className="text-(--color-ink)">{totals.freeSeats}</strong> lugares libres ·{' '}
          <strong className={cn(leftovers.length > 0 ? 'text-(--color-danger-ink)' : 'text-(--color-ink)')}>
            {leftovers.length}
          </strong>{' '}
          sin grupo
          {totals.noSubmission > 0 && ` (${totals.noSubmission} no enviaron)`}
        </p>
      )}

      {shortage > 0 && (
        <p className="mb-4 rounded-xl border border-(--color-warning)/40 bg-(--color-warning)/10 px-4 py-3 text-sm text-(--color-warning-ink)">
          Hay {totals!.unplaced + totals!.pending} alumnos sin lugar y sólo {totals!.freeSeats} lugares
          libres. Al asignarlos podés elegir un grupo lleno y ampliar su cupo.
        </p>
      )}

      <Card className="overflow-clip">
        {/* Barra de fórmula: qué hoja es, qué tan llena está, y buscar. */}
        <div className="flex flex-wrap items-center gap-3 border-b border-(--color-border) px-4 py-2.5">
          <span className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="rounded border border-(--color-border) px-1.5 py-0.5 font-mono text-[10px] text-(--color-ink-subtle)">
              fx
            </span>
            {currentSheet ? (
              <>
                <span
                  className="size-2.5 shrink-0 rounded-sm"
                  style={{ background: colors.get(currentSheet.semesterSubjectId) }}
                />
                <span className="truncate text-sm font-medium">
                  {prettySubject(currentSheet.subjectName)}
                </span>
                <span className="shrink-0 text-sm text-(--color-ink-muted)">Grupo {currentSheet.label}</span>
                <span className="hidden shrink-0 sm:inline">
                  <Fill used={currentSheet.students.length} capacity={currentSheet.capacity} />
                </span>
              </>
            ) : (
              <span className="truncate text-sm font-medium">
                {active === LEFTOVERS ? 'Alumnos sin grupo' : 'Resumen de grupos'}
              </span>
            )}
          </span>

          <label className="relative w-full sm:w-64">
            <Search
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-(--color-ink-subtle)"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
              placeholder="Buscar código o nombre"
              aria-label="Buscar alumno"
              className="w-full rounded-lg border border-(--color-border) bg-(--color-surface-muted) py-1.5 pl-8 pr-3 text-sm outline-none transition focus:border-(--color-primary) focus:bg-(--color-surface)"
            />
          </label>
        </div>

        {elsewhere.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-(--color-border) bg-(--color-surface-muted) px-4 py-2 text-xs text-(--color-ink-muted)">
            También en:
            {elsewhere.map((h) => (
              <button
                key={h.key}
                type="button"
                onClick={() => setActive(h.key)}
                className="rounded-full border border-(--color-border) bg-(--color-surface) px-2 py-0.5 text-(--color-ink) hover:border-(--color-primary)"
              >
                {h.label} <span className="font-mono text-(--color-ink-muted)">{h.count}</span>
              </button>
            ))}
          </div>
        )}

        <div className={cn('min-h-[360px] transition-opacity', isLoading && report && 'opacity-60')}>
          {!report ? (
            <p className="px-4 py-16 text-center text-sm text-(--color-ink-muted)">
              {isLoading ? 'Armando las listas…' : 'No se pudo cargar el reporte.'}
            </p>
          ) : active === SUMMARY ? (
            <SheetGrid
              columns={summaryColumns}
              rows={summaryRows}
              rowKey={(s) => s.groupId}
              onSelect={(s) => setActive(groupKey(s.groupId))}
              empty="Este semestre todavía no tiene grupos."
            />
          ) : active === LEFTOVERS ? (
            <SheetGrid
              columns={leftoverColumns}
              rows={leftoverRows}
              rowKey={(r) => r.key}
              selectedKey={selected}
              onSelect={(r) => setSelected(r.key)}
              onRowDragStart={
                writable
                  ? (r, e) => {
                      if (!r.submission) {
                        e.preventDefault();
                        return;
                      }
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', r.student.code);
                      setDragging({ kind: 'place', student: r.submission });
                    }
                  : undefined
              }
              onRowDragEnd={() => setDragging(null)}
              empty={q ? 'Nadie coincide con la búsqueda.' : 'Todos tienen grupo. Nadie se quedó afuera.'}
            />
          ) : currentSheet ? (
            <SheetGrid
              columns={groupColumns}
              rows={groupRows}
              rowKey={(s) => s.assignmentId}
              selectedKey={selected}
              onSelect={(s) => setSelected(s.assignmentId)}
              onRowDragStart={
                writable
                  ? (s, e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', s.code);
                      setDragging({ kind: 'move', student: s, fromGroupId: currentSheet.groupId });
                    }
                  : undefined
              }
              onRowDragEnd={() => setDragging(null)}
              empty={q ? 'Nadie coincide con la búsqueda.' : 'Grupo vacío, por ahora.'}
            />
          ) : (
            <p className="px-4 py-16 text-center text-sm text-(--color-ink-muted)">Esa hoja ya no existe.</p>
          )}
        </div>

        <SheetTabs
          tabs={tabs}
          active={active}
          onChange={setActive}
          isDragging={dragging != null}
          onDropOnGroup={onDropOnGroup}
        />
      </Card>

      {writable && report && (
        <p className="mt-3 text-xs text-(--color-ink-subtle)">
          Tip: arrastrá a un alumno y soltalo sobre la pestaña de otro grupo para moverlo.
        </p>
      )}

      {move && report && (
        <MoveStudentModal
          target={move}
          sheets={report.sheets}
          isSaving={isSaving}
          onClose={() => setMove(null)}
          onSubmit={save}
        />
      )}
    </>
  );
}
