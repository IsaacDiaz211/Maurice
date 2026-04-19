import { Database } from "bun:sqlite";
import path from "path";

const dbPath = path.join(import.meta.dir, "..", "data", "agente.db");
const db = new Database(dbPath, { create: true });

db.run(`
  CREATE TABLE IF NOT EXISTS config (
    clave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS asignaturas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    inicio TEXT NOT NULL,
    fin TEXT NOT NULL,
    dias_semana TEXT NOT NULL,
    porcentaje_asistencia_min INTEGER NOT NULL,
    examenes TEXT NOT NULL DEFAULT '[]',
    recuperatorios TEXT NOT NULL DEFAULT '[]',
    created_at TEXT DEFAULT (datetime('now'))
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS faltas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    asignatura_id INTEGER NOT NULL,
    fecha TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (asignatura_id) REFERENCES asignaturas(id) ON DELETE CASCADE
  )
`);

db.run(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_faltas_unique ON faltas(asignatura_id, fecha)
`);

export function getConfig(key: string): string | null {
  const row = db.query("SELECT valor FROM config WHERE clave = ?").get(key) as { valor: string } | undefined;
  return row?.valor ?? null;
}

export function setConfig(key: string, value: string): void {
  db.run("INSERT OR REPLACE INTO config (clave, valor) VALUES (?, ?)", [key, value]);
}

export function createSubject(subject: {
  name: string;
  start: string;
  end: string;
  weekdays: number[];
  minimumAttendancePercentage: number;
  exams: string[];
  makeupExams: string[];
}): number {
  const stmt = db.prepare(`
    INSERT INTO asignaturas (nombre, inicio, fin, dias_semana, porcentaje_asistencia_min, examenes, recuperatorios)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    subject.name,
    subject.start,
    subject.end,
    JSON.stringify(subject.weekdays),
    subject.minimumAttendancePercentage,
    JSON.stringify(subject.exams),
    JSON.stringify(subject.makeupExams)
  );
  return result.lastInsertRowid as number;
}

export interface SubjectRow {
  id: number;
  nombre: string;
  inicio: string;
  fin: string;
  dias_semana: string;
  porcentaje_asistencia_min: number;
  examenes: string;
  recuperatorios: string;
  created_at: string;
}

export interface AbsenceRow {
  id: number;
  asignatura_id: number;
  fecha: string;
  created_at: string;
}

export function getAllSubjects() {
  return db.query("SELECT * FROM asignaturas ORDER BY created_at DESC").all() as SubjectRow[];
}

export function getSubjectById(id: number) {
  return db.query("SELECT * FROM asignaturas WHERE id = ?").get(id) as SubjectRow | undefined;
}

export function deleteSubject(id: number) {
  db.run("DELETE FROM asignaturas WHERE id = ?", [id]);
}

export function registerAbsence(subjectId: number, date: string) {
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO faltas (asignatura_id, fecha) VALUES (?, ?)
  `);
  return stmt.run(subjectId, date);
}

export function getAbsencesBySubject(subjectId: number) {
  return db.query("SELECT * FROM faltas WHERE asignatura_id = ? ORDER BY fecha DESC").all(subjectId) as AbsenceRow[];
}

export function deleteAbsence(id: number) {
  db.run("DELETE FROM faltas WHERE id = ?", [id]);
}

export { db };
