/**
 * report.model.js — las tres lecturas que arman el reporte de listas.
 *
 * El reporte es una foto completa del semestre (no paginada): cada grupo con
 * sus alumnos, los envíos que quedaron sin grupo y el padrón que nunca envió.
 * Con ~600 alumnos por turno son tres queries chicas; no vale la pena paginar
 * algo que se exporta entero a Excel.
 */
import { prisma } from '../config/db.js';

const STUDENT_SELECT = {
  id: true,
  code: true,
  fullName: true,
  email: true,
  studentSemesterLabel: true,
};

const PREFERENCES_SELECT = {
  orderBy: { rank: 'asc' },
  select: {
    rank: true,
    semesterSubjectId: true,
    semesterSubject: { select: { subject: { select: { name: true } } } },
  },
};

/**
 * Grupos del semestre (activos o no: un grupo desactivado con alumnos dentro
 * sigue necesitando su lista) en el orden de la oferta, con sus alumnos.
 */
export function listGroupsWithStudents(semesterId, client = prisma) {
  return client.subjectGroup.findMany({
    where: { semesterSubject: { semesterId: Number(semesterId) } },
    orderBy: [
      { semesterSubject: { displayOrder: 'asc' } },
      { semesterSubject: { subject: { name: 'asc' } } },
      { displayOrder: 'asc' },
      { id: 'asc' },
    ],
    select: {
      id: true,
      label: true,
      capacity: true,
      assignedCount: true,
      isActive: true,
      semesterSubjectId: true,
      semesterSubject: {
        select: { isActive: true, subject: { select: { code: true, name: true } } },
      },
      assignments: {
        select: {
          id: true,
          assignedRank: true,
          isManualOverride: true,
          notes: true,
          submission: {
            select: {
              id: true,
              submittedAt: true,
              student: { select: STUDENT_SELECT },
              preferences: PREFERENCES_SELECT,
            },
          },
        },
      },
    },
  });
}

/** Envíos sin grupo (`unplaced` o todavía `pending`), en orden de llegada. */
export function listSubmissionsWithoutGroup(semesterId, client = prisma) {
  return client.formSubmission.findMany({
    where: { semesterId: Number(semesterId), assignment: null },
    orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      status: true,
      submittedAt: true,
      student: { select: STUDENT_SELECT },
      preferences: PREFERENCES_SELECT,
    },
  });
}

/** Padrón activo que nunca envió el formulario. */
export function listStudentsWithoutSubmission(semesterId, client = prisma) {
  return client.semesterStudent.findMany({
    where: { semesterId: Number(semesterId), isActive: true, submission: null },
    orderBy: [{ studentSemesterLabel: 'asc' }, { fullName: 'asc' }, { code: 'asc' }],
    select: STUDENT_SELECT,
  });
}
