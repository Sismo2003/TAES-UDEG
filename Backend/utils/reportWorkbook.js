/**
 * reportWorkbook.js — arma el Excel de listas de asistencia a partir de la
 * forma que devuelve `services/report.service.js#semesterReport`.
 *
 * Un solo libro:
 *   1. «Resumen»    índice de asignaturas y grupos, con vínculo a cada hoja.
 *   2. Una hoja por grupo: encabezado con asignatura/grupo/cupo y la lista en
 *      orden alfabético, con casillas para pasar asistencia.
 *   3. «Sin grupo»  (siempre la última) quienes no tienen grupo: sin cupo en
 *      sus preferencias, pendientes, y los que nunca enviaron el formulario.
 *
 * Es una función pura sobre datos: no consulta, no autoriza.
 */
import ExcelJS from 'exceljs';

const ATTENDANCE_COLUMNS = 16;
const HEADER_ROW = 6;

const SHIFT_LABEL = { matutino: 'Matutino', vespertino: 'Vespertino' };

// Un color por asignatura para las pestañas: ayuda a encontrar la hoja a ojo.
const TAB_COLORS = [
  '2563EB', '0891B2', '059669', 'CA8A04', 'EA580C',
  'DC2626', 'DB2777', '7C3AED', '475569', '65A30D',
];

const INK = '0F172A';
const MUTED = '556074';
const BORDER = 'CBD5E1';
const HEAD_FILL = 'EEF2F7';

const thin = { style: 'thin', color: { argb: `FF${BORDER}` } };
const box = { top: thin, left: thin, bottom: thin, right: thin };
const fill = (hex) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${hex}` } });

/** Excel prohíbe `[]:*?/\` y más de 31 caracteres; además los nombres no se repiten. */
function uniqueSheetName(raw, used) {
  const base = raw.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Hoja';
  let name = base;
  for (let i = 2; used.has(name.toLowerCase()); i += 1) {
    const suffix = ` (${i})`;
    name = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(name.toLowerCase());
  return name;
}

const rankLabel = (rank) => (rank == null ? 'Manual' : `${rank}ª`);

function titleBlock(ws, lastCol, lines) {
  lines.forEach((line, i) => {
    const row = ws.getRow(i + 1);
    ws.mergeCells(i + 1, 1, i + 1, lastCol);
    row.getCell(1).value = line.text;
    row.getCell(1).font = { bold: line.bold ?? false, size: line.size ?? 11, color: { argb: `FF${line.color ?? INK}` } };
    row.height = line.height ?? 18;
  });
}

function headerRow(ws, rowNumber, headers) {
  const row = ws.getRow(rowNumber);
  headers.forEach((h, i) => {
    const cell = row.getCell(i + 1);
    cell.value = h;
    cell.font = { bold: true, size: 10, color: { argb: `FF${INK}` } };
    cell.fill = fill(HEAD_FILL);
    cell.border = box;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  row.height = 22;
}

function printSetup(ws, titleRows) {
  ws.pageSetup = {
    orientation: 'landscape',
    paperSize: 1, // carta
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    printTitlesRow: titleRows,
  };
  ws.headerFooter = { oddFooter: '&L&8&A&R&8Página &P de &N' };
}

function addGroupSheet(wb, report, sheet, name, tabColor) {
  const { semester } = report;
  const ws = wb.addWorksheet(name, {
    properties: { tabColor: { argb: `FF${tabColor}` } },
    views: [{ state: 'frozen', xSplit: 3, ySplit: HEADER_ROW }],
  });

  const fixed = ['No.', 'Código', 'Nombre del alumno', 'Grupo origen', 'Pref.'];
  const attendance = Array.from({ length: ATTENDANCE_COLUMNS }, () => '');
  const headers = [...fixed, ...attendance, 'Observaciones'];
  const lastCol = headers.length;

  ws.columns = [
    { width: 5 },
    { width: 12 },
    { width: 38 },
    { width: 10 },
    { width: 7 },
    ...attendance.map(() => ({ width: 4 })),
    { width: 22 },
  ];

  titleBlock(ws, lastCol, [
    {
      text: `${semester.campusName} · TAEV ${semester.label} · Turno ${SHIFT_LABEL[semester.shift] ?? semester.shift}`,
      bold: true, size: 9, color: MUTED,
    },
    { text: sheet.subjectName, bold: true, size: 15, height: 24 },
    {
      text: `Grupo ${sheet.label}   ·   Clave ${sheet.subjectCode}   ·   ${sheet.students.length} de ${sheet.capacity} lugares${sheet.isActive ? '' : '   ·   GRUPO INACTIVO'}`,
      size: 10, color: MUTED,
    },
    { text: 'Profesor(a): ______________________________________     Aula: __________     Horario: ____________________', size: 10, color: MUTED },
    { text: '' },
  ]);

  headerRow(ws, HEADER_ROW, headers);

  sheet.students.forEach((s, i) => {
    const row = ws.getRow(HEADER_ROW + 1 + i);
    row.values = [
      i + 1,
      s.code,
      s.fullName ?? '',
      s.schoolGroup ?? '',
      rankLabel(s.assignedRank),
      ...attendance,
      '',
    ];
    row.height = 18;
    for (let c = 1; c <= lastCol; c += 1) {
      const cell = row.getCell(c);
      cell.border = box;
      cell.font = { size: 10, color: { argb: `FF${INK}` } };
      cell.alignment = { vertical: 'middle', horizontal: c === 3 || c === lastCol ? 'left' : 'center' };
    }
    // El código es texto: como número Excel le come los ceros a la izquierda.
    row.getCell(2).numFmt = '@';
  });

  if (sheet.students.length === 0) {
    const row = ws.getRow(HEADER_ROW + 1);
    ws.mergeCells(HEADER_ROW + 1, 1, HEADER_ROW + 1, lastCol);
    row.getCell(1).value = 'Sin alumnos asignados.';
    row.getCell(1).font = { italic: true, size: 10, color: { argb: `FF${MUTED}` } };
  }

  printSetup(ws, `${HEADER_ROW}:${HEADER_ROW}`);
}

function addSummarySheet(wb, report, entries) {
  const { semester, totals } = report;
  const ws = wb.addWorksheet('Resumen', { views: [{ state: 'frozen', ySplit: 6 }] });
  ws.columns = [{ width: 46 }, { width: 12 }, { width: 9 }, { width: 9 }, { width: 11 }, { width: 11 }, { width: 34 }];

  titleBlock(ws, 7, [
    { text: `${semester.campusName} · Turno ${SHIFT_LABEL[semester.shift] ?? semester.shift}`, bold: true, size: 9, color: MUTED },
    { text: `Listas TAEV ${semester.label}`, bold: true, size: 16, height: 26 },
    {
      text: `${totals.assigned} alumnos en grupo · ${totals.capacity} lugares · ${totals.unplaced} sin cupo · ${totals.pending} pendientes · ${totals.noSubmission} no enviaron`,
      size: 10, color: MUTED,
    },
    { text: `Generado el ${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}`, size: 9, color: MUTED },
    { text: '' },
  ]);

  headerRow(ws, 6, ['Asignatura', 'Clave', 'Grupo', 'Cupo', 'Inscritos', 'Libres', 'Hoja']);

  entries.forEach(({ sheet, name }, i) => {
    const row = ws.getRow(7 + i);
    row.values = [
      sheet.subjectName,
      sheet.subjectCode,
      sheet.label,
      sheet.capacity,
      sheet.students.length,
      Math.max(0, sheet.capacity - sheet.students.length),
      { text: name, hyperlink: `#'${name.replace(/'/g, "''")}'!A1` },
    ];
    for (let c = 1; c <= 7; c += 1) {
      const cell = row.getCell(c);
      cell.border = box;
      cell.font = { size: 10, color: { argb: c === 7 ? 'FF2563EB' : `FF${INK}` }, underline: c === 7 };
      cell.alignment = { vertical: 'middle', horizontal: c === 1 || c === 7 ? 'left' : 'center' };
    }
  });

  const totalRow = ws.getRow(7 + entries.length);
  totalRow.values = [
    'Total', '', '',
    entries.reduce((n, e) => n + e.sheet.capacity, 0),
    entries.reduce((n, e) => n + e.sheet.students.length, 0),
    entries.reduce((n, e) => n + Math.max(0, e.sheet.capacity - e.sheet.students.length), 0),
    '',
  ];
  totalRow.font = { bold: true, size: 10 };
  for (let c = 1; c <= 7; c += 1) {
    totalRow.getCell(c).border = box;
    totalRow.getCell(c).alignment = { horizontal: c === 1 ? 'left' : 'center' };
  }

  printSetup(ws, '6:6');
}

function addLeftoversSheet(wb, report, name) {
  const { semester, leftovers } = report;
  const ranks = semester.ranksRequired;
  const ws = wb.addWorksheet(name, {
    properties: { tabColor: { argb: 'FFDC2626' } },
    views: [{ state: 'frozen', xSplit: 3, ySplit: 5 }],
  });

  const prefHeaders = Array.from({ length: ranks }, (_, i) => `Pref. ${i + 1}`);
  const headers = ['No.', 'Código', 'Nombre del alumno', 'Grupo origen', 'Situación', ...prefHeaders, 'Grupo asignado'];
  const lastCol = headers.length;

  ws.columns = [
    { width: 5 }, { width: 12 }, { width: 38 }, { width: 10 }, { width: 26 },
    ...prefHeaders.map(() => ({ width: 22 })),
    { width: 20 },
  ];

  const rows = [
    ...leftovers.unplaced
      .filter((s) => s.status === 'unplaced')
      .map((s) => ({ s, situation: `Sin cupo en sus ${s.preferences.length} preferencias` })),
    ...leftovers.unplaced
      .filter((s) => s.status === 'pending')
      .map((s) => ({ s, situation: 'Pendiente de asignación' })),
    ...leftovers.noSubmission.map((s) => ({ s: { ...s, preferences: [] }, situation: 'No envió el formulario' })),
  ];

  titleBlock(ws, lastCol, [
    { text: `${semester.campusName} · TAEV ${semester.label} · Turno ${SHIFT_LABEL[semester.shift] ?? semester.shift}`, bold: true, size: 9, color: MUTED },
    { text: 'Alumnos sin grupo', bold: true, size: 15, height: 24 },
    {
      text: `${rows.length} alumnos · la columna «Grupo asignado» queda libre para anotar a mano dónde se acomoda a cada uno`,
      size: 10, color: MUTED,
    },
    { text: '' },
  ]);

  headerRow(ws, 5, headers);

  rows.forEach(({ s, situation }, i) => {
    const row = ws.getRow(6 + i);
    const prefs = prefHeaders.map((_, r) => s.preferences.find((p) => p.rank === r + 1)?.name ?? '');
    row.values = [i + 1, s.code, s.fullName ?? '', s.schoolGroup ?? '', situation, ...prefs, ''];
    row.height = 18;
    for (let c = 1; c <= lastCol; c += 1) {
      const cell = row.getCell(c);
      cell.border = box;
      cell.font = { size: 10, color: { argb: `FF${INK}` } };
      cell.alignment = { vertical: 'middle', horizontal: c === 1 || c === 2 || c === 4 ? 'center' : 'left' };
    }
    row.getCell(2).numFmt = '@';
  });

  if (rows.length === 0) {
    ws.mergeCells(6, 1, 6, lastCol);
    ws.getRow(6).getCell(1).value = 'Todos los alumnos del padrón tienen grupo.';
    ws.getRow(6).getCell(1).font = { italic: true, size: 10, color: { argb: `FF${MUTED}` } };
  }

  printSetup(ws, '5:5');
}

export function reportFilename(semester) {
  const shift = SHIFT_LABEL[semester.shift] ?? semester.shift;
  return `Listas TAEV ${semester.label} ${shift}.xlsx`.replace(/[^\w .°-]/g, '');
}

export async function buildReportWorkbook(report) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TAEV';
  wb.created = new Date();

  const used = new Set(['resumen', 'sin grupo']);
  const colorBySubject = new Map();
  const entries = report.sheets.map((sheet) => {
    if (!colorBySubject.has(sheet.semesterSubjectId)) {
      colorBySubject.set(sheet.semesterSubjectId, TAB_COLORS[colorBySubject.size % TAB_COLORS.length]);
    }
    return {
      sheet,
      name: uniqueSheetName(`${sheet.label} ${sheet.subjectName}`, used),
      color: colorBySubject.get(sheet.semesterSubjectId),
    };
  });

  addSummarySheet(wb, report, entries);
  for (const e of entries) addGroupSheet(wb, report, e.sheet, e.name, e.color);
  addLeftoversSheet(wb, report, 'Sin grupo');

  return Buffer.from(await wb.xlsx.writeBuffer());
}
