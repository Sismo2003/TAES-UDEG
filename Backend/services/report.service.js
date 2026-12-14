/**
 * report.service.js — el reporte de listas del semestre.
 *
 * Una sola forma de datos alimenta las dos salidas:
 *   - `GET /semesters/:id/report`       → JSON para la vista tipo hoja de cálculo
 *   - `GET /semesters/:id/report.xlsx`  → el Excel de listas de asistencia
 *
 * Así lo que el coordinador ve en pantalla es, fila por fila, lo que imprime.
 * Este archivo decide la forma; las queries viven en `models/report.model.js`
 * y el formato de Excel en `utils/reportWorkbook.js`.
 */
import * as semesterModel from '../models/semester.model.js';
import * as reportModel from '../models/report.model.js';
import { assertCampusAccess } from '../middlewares/campusScope.middleware.js';
import { apiError } from '../utils/apiError.js';
import { buildReportWorkbook, reportFilename } from '../utils/reportWorkbook.js';

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

/**
 * `2o. "B" TURNO MATUTINO` → `2° B`. El padrón de la escuela trae el grupo de
 * origen del alumno en texto libre; en una lista de asistencia sólo estorba el
 * turno (ya lo dice el encabezado). Si no reconoce el formato, lo deja igual.
 */
export function shortSchoolGroup(label) {
  if (!label) return null;
  const m = String(label).match(/^\s*(\d+)\s*[oº°]?\.?\s*["“”']?\s*([A-Za-z])\b/);
  return m ? `${m[1]}° ${m[2].toUpperCase()}` : String(label).trim();
}

function shapeStudent(student) {
  return {
    studentId: student.id,
    code: student.code,
    fullName: student.fullName,
    email: student.email,
    schoolGroup: shortSchoolGroup(student.studentSemesterLabel),
  };
}

function shapePreferences(preferences) {
  return preferences.map((p) => ({
    rank: p.rank,
    semesterSubjectId: p.semesterSubjectId,
    name: p.semesterSubject.subject.name,
  }));
}

const byName = (a, b) =>
  collator.compare(a.fullName ?? '', b.fullName ?? '') || a.code.localeCompare(b.code);

export async function semesterReport(user, semesterId) {
  const semester = await semesterModel.findByIdWithCampus(semesterId);
  if (!semester) throw apiError(404, 'SEMESTER_NOT_FOUND');
  assertCampusAccess(user, semester.campusId);

  const [groups, withoutGroup, withoutSubmission] = await Promise.all([
    reportModel.listGroupsWithStudents(semester.id),
    reportModel.listSubmissionsWithoutGroup(semester.id),
    reportModel.listStudentsWithoutSubmission(semester.id),
  ]);

  const sheets = groups.map((g) => ({
    groupId: g.id,
    semesterSubjectId: g.semesterSubjectId,
    subjectCode: g.semesterSubject.subject.code,
    subjectName: g.semesterSubject.subject.name,
    label: g.label,
    capacity: g.capacity,
    assignedCount: g.assignedCount,
    isActive: g.isActive && g.semesterSubject.isActive,
    students: g.assignments
      .map((a) => ({
        ...shapeStudent(a.submission.student),
        submissionId: a.submission.id,
        submittedAt: a.submission.submittedAt,
        assignmentId: a.id,
        assignedRank: a.assignedRank,
        isManualOverride: a.isManualOverride,
        notes: a.notes,
        preferences: shapePreferences(a.submission.preferences),
      }))
      .sort(byName),
  }));

  const unplaced = withoutGroup.map((s) => ({
    ...shapeStudent(s.student),
    submissionId: s.id,
    submittedAt: s.submittedAt,
    // `unplaced`: el allocator ya corrió y no hubo lugar en ninguna preferencia.
    // `pending`: todavía no corre la asignación para este envío.
    status: s.status,
    preferences: shapePreferences(s.preferences),
  }));

  const noSubmission = withoutSubmission.map(shapeStudent).sort(
    (a, b) => collator.compare(a.schoolGroup ?? '', b.schoolGroup ?? '') || byName(a, b),
  );

  const capacity = sheets.filter((s) => s.isActive).reduce((n, s) => n + s.capacity, 0);
  const assigned = sheets.reduce((n, s) => n + s.students.length, 0);

  return {
    semester: {
      id: semester.id,
      code: semester.code,
      label: semester.label,
      shift: semester.shift,
      ranksRequired: semester.ranksRequired,
      campusName: semester.campus.name,
    },
    totals: {
      capacity,
      assigned,
      freeSeats: sheets
        .filter((s) => s.isActive)
        .reduce((n, s) => n + Math.max(0, s.capacity - s.students.length), 0),
      submissions: assigned + unplaced.length,
      unplaced: unplaced.filter((s) => s.status === 'unplaced').length,
      pending: unplaced.filter((s) => s.status === 'pending').length,
      noSubmission: noSubmission.length,
    },
    sheets,
    leftovers: { unplaced, noSubmission },
  };
}

export async function semesterReportWorkbook(user, semesterId) {
  const report = await semesterReport(user, semesterId);
  const buffer = await buildReportWorkbook(report);
  return { filename: reportFilename(report.semester), buffer };
}
