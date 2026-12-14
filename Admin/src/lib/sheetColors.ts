import type { ReportSheet } from '../backend/connection';

/**
 * Un color por asignatura para las pestañas del reporte. Es la MISMA paleta y
 * el mismo orden que `Backend/utils/reportWorkbook.js` (TAB_COLORS): la
 * pestaña que el coordinador ve en pantalla tiene el color de la hoja que
 * después abre en Excel.
 */
const PALETTE = [
  '#2563EB', '#0891B2', '#059669', '#CA8A04', '#EA580C',
  '#DC2626', '#DB2777', '#7C3AED', '#475569', '#65A30D',
];

export function subjectColors(sheets: ReportSheet[]): Map<number, string> {
  const colors = new Map<number, string>();
  for (const s of sheets) {
    if (!colors.has(s.semesterSubjectId)) {
      colors.set(s.semesterSubjectId, PALETTE[colors.size % PALETTE.length]);
    }
  }
  return colors;
}

/** Excel numera columnas A, B, C…; la vista lo imita en la fila guía. */
export function columnLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** "SERIGRAFIA Y TECNICAS DE IMPRESIÓN DIGITAL" → "Serigrafia y tecnicas de impresión digital". */
export function prettySubject(name: string): string {
  const lower = name.toLocaleLowerCase('es');
  return lower.charAt(0).toLocaleUpperCase('es') + lower.slice(1);
}
