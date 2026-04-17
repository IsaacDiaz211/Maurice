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

export function getConfig(clave: string): string | null {
  const row = db.query("SELECT valor FROM config WHERE clave = ?").get([clave]) as { valor: string } | undefined;
  return row?.valor ?? null;
}

export function setConfig(clave: string, valor: string): void {
  db.run("INSERT OR REPLACE INTO config (clave, valor) VALUES (?, ?)", [clave, valor]);
}

export function createAsignatura(asignatura: {
  nombre: string;
  inicio: string;
  fin: string;
  dias_semana: number[];
  porcentaje_asistencia_min: number;
  examenes: string[];
  recuperatorios: string[];
}): number {
  const stmt = db.prepare(`
    INSERT INTO asignaturas (nombre, inicio, fin, dias_semana, porcentaje_asistencia_min, examenes, recuperatorios)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run([
    asignatura.nombre,
    asignatura.inicio,
    asignatura.fin,
    JSON.stringify(asignatura.dias_semana),
    asignatura.porcentaje_asistencia_min,
    JSON.stringify(asignatura.examenes),
    JSON.stringify(asignatura.recuperatorios)
  ]);
  return result.lastInsertRowid as number;
}

export function getAllAsignaturas() {
  return db.query("SELECT * FROM asignaturas ORDER BY created_at DESC").all() as any[];
}

export function getAsignaturaById(id: number) {
  return db.query("SELECT * FROM asignaturas WHERE id = ?").get([id]) as any | undefined;
}

export function deleteAsignatura(id: number) {
  db.run("DELETE FROM asignaturas WHERE id = ?", [id]);
}

export function registrarFalta(asignaturaId: number, fecha: string) {
  const stmt = db.prepare(`
    INSERT INTO faltas (asignatura_id, fecha) VALUES (?, ?)
  `);
  return stmt.run([asignaturaId, fecha]);
}

export function getFaltasPorAsignatura(asignaturaId: number) {
  return db.query("SELECT * FROM faltas WHERE asignatura_id = ? ORDER BY fecha DESC").all([asignaturaId]) as any[];
}

export function deleteFalta(id: number) {
  db.run("DELETE FROM faltas WHERE id = ?", [id]);
}

export { db };
