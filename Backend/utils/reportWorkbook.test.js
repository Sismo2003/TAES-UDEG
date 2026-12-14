import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildReportWorkbook, reportFilename } from './reportWorkbook.js';
import { shortSchoolGroup } from '../services/report.service.js';

const student = (code, fullName, extra = {}) => ({
  studentId: Number(code.slice(-3)),
  code,
  fullName,
  email: null,
  schoolGroup: '2° A',
  preferences: [],
  ...extra,
});

const longName = 'SERIGRAFIA Y TECNICAS DE IMPRESIÓN DIGITAL: NIVEL [1]';

const report = {
  semester: { id: 1, code: '2026B', label: '2026-B', shift: 'matutino', ranksRequired: 3, campusName: 'Prepa' },
  totals: { capacity: 3, assigned: 2, freeSeats: 1, submissions: 4, unplaced: 1, pending: 1, noSubmission: 1 },
  sheets: [
    {
      groupId: 1, semesterSubjectId: 10, subjectCode: 'S1', subjectName: longName, label: 'A',
      capacity: 2, assignedCount: 2, isActive: true,
      students: [
        student('012345678', 'ANA', { assignedRank: 1 }),
        student('112345678', 'BETO', { assignedRank: null }),
      ],
    },
    {
      groupId: 2, semesterSubjectId: 10, subjectCode: 'S1', subjectName: longName, label: 'A ',
      capacity: 1, assignedCount: 0, isActive: true, students: [],
    },
  ],
  leftovers: {
    unplaced: [
      student('212345678', 'CARLA', {
        status: 'unplaced',
        preferences: [{ rank: 1, semesterSubjectId: 10, name: 'X' }, { rank: 2, semesterSubjectId: 11, name: 'Y' }],
      }),
      student('312345678', 'DANI', { status: 'pending' }),
    ],
    noSubmission: [student('412345678', 'EVA')],
  },
};

test('shortSchoolGroup compacta el grupo del padrón y respeta lo desconocido', () => {
  assert.equal(shortSchoolGroup('2o. "B" TURNO MATUTINO'), '2° B');
  assert.equal(shortSchoolGroup('2o. "a" TURNO VESPERTINO'), '2° A');
  assert.equal(shortSchoolGroup('Tercero'), 'Tercero');
  assert.equal(shortSchoolGroup(null), null);
});

test('el libro: Resumen primero, una hoja por grupo, «Sin grupo» al final', async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildReportWorkbook(report));
  const names = wb.worksheets.map((w) => w.name);

  assert.equal(names[0], 'Resumen');
  assert.equal(names.at(-1), 'Sin grupo');
  assert.equal(names.length, 4);
  // Nombres válidos para Excel: ≤ 31, sin caracteres prohibidos, únicos.
  for (const n of names) {
    assert.ok(n.length <= 31, n);
    assert.doesNotMatch(n, /[[\]:*?/\\]/);
  }
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length);

  const group = wb.getWorksheet(names[1]);
  assert.equal(group.getCell('B7').value, '012345678'); // el cero a la izquierda sobrevive
  assert.equal(group.getCell('E8').value, 'Manual');

  const rest = wb.getWorksheet('Sin grupo');
  const situations = [6, 7, 8].map((r) => rest.getRow(r).getCell(5).value);
  assert.deepEqual(situations, [
    'Sin cupo en sus 2 preferencias',
    'Pendiente de asignación',
    'No envió el formulario',
  ]);
  assert.equal(rest.getRow(6).getCell(7).value, 'Y'); // Pref. 2
});

test('reportFilename', () => {
  assert.equal(reportFilename(report.semester), 'Listas TAEV 2026-B Matutino.xlsx');
});
