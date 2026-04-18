import { serve } from "bun";
import {
  getConfig,
  setConfig,
  createSubject,
  getAllSubjects,
  getSubjectById,
  deleteSubject,
  registerAbsence,
  getAbsencesBySubject,
  deleteAbsence,
} from "./db";
import { processPDFWithOCR } from "./ocr";
import { calculateClassDays, calculateAttendancePercentage } from "./attendance";
import { fetchHolidays } from "./holidays";
import { processMessage, createInitialContext, type AgentContext } from "./agent";
import homepage from "./frontend/index.html";

const PORT = parseInt(Bun.env.PORT || "3000", 10);

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders() },
  });
}

function error(message: string, status = 400) {
  return json({ error: message }, status);
}

async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  if (method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders() });
  }

  if (path === "/api/chat" && method === "POST") {
    const body = await req.json() as { message: string; context?: AgentContext };
    const { message, context } = body;

    if (!message) {
      return error("Falta el campo 'message'");
    }

    const ctx = context || createInitialContext();
    const response = await processMessage(message, ctx);
    return json({ ...response, context: { ...ctx, state: response.nextState } });
  }

  if (path === "/api/ocr" && method === "POST") {
    try {
      const formData = await req.formData();
      const file = formData.get("file") as File;

      if (!file) {
        return error("No se encontró el archivo");
      }

      const result = await processPDFWithOCR(file);
      return json(result);
    } catch (err) {
      return error(err instanceof Error ? err.message : "Error procesando OCR", 500);
    }
  }

  if (path === "/api/config/api-key" && method === "GET") {
    const hasKey = !!getConfig("mistral_api_key");
    return json({ configured: hasKey });
  }

  if (path === "/api/config/api-key" && method === "POST") {
    const body = await req.json() as { apiKey: string };
    const { apiKey } = body;

    if (!apiKey || typeof apiKey !== "string") {
      return error("Falta la API key");
    }

    setConfig("mistral_api_key", apiKey.trim());
    return json({ success: true });
  }

  if (path === "/api/asignaturas" && method === "POST") {
    const body = await req.json() as {
      name: string;
      start: string;
      end: string;
      weekdays: number[];
      minimumAttendancePercentage: number;
      exams?: string[];
      makeupExams?: string[];
    };
    const { name, start, end, weekdays, minimumAttendancePercentage, exams, makeupExams } = body;

    if (!name || !start || !end || !weekdays || !minimumAttendancePercentage) {
      return error("Faltan campos requeridos");
    }

    const id = createSubject({
      name,
      start,
      end,
      weekdays,
      minimumAttendancePercentage,
      exams: exams || [],
      makeupExams: makeupExams || [],
    });

    return json({ id, success: true });
  }

  if (path === "/api/asignaturas" && method === "GET") {
    const rows = getAllSubjects();
    const subjects = rows.map((row: any) => ({
      id: row.id,
      name: row.nombre,
      start: row.inicio,
      end: row.fin,
      weekdays: row.dias_semana,
      minimumAttendancePercentage: row.porcentaje_asistencia_min,
      exams: row.examenes,
      makeupExams: row.recuperatorios,
      created_at: row.created_at,
    }));
    return json(subjects);
  }

  if (path === "/api/asignaturas" && method === "DELETE") {
    const id = parseInt(url.searchParams.get("id") || "", 10);
    if (isNaN(id)) return error("ID inválido");
    deleteSubject(id);
    return json({ success: true });
  }

  if (path === "/api/asistencia" && method === "GET") {
    const subjectId = parseInt(url.searchParams.get("id") || "", 10);
    if (isNaN(subjectId)) return error("Falta ID de asignatura");

    const subjectRow = getSubjectById(subjectId);
    if (!subjectRow) return error("Asignatura no encontrada", 404);

    const absences = getAbsencesBySubject(subjectId);
    const startYear = new Date(subjectRow.inicio).getFullYear();
    const holidays = await fetchHolidays(startYear);

    const calculation = calculateClassDays(
      subjectRow.inicio,
      subjectRow.fin,
      JSON.parse(subjectRow.dias_semana),
      holidays,
      JSON.parse(subjectRow.examenes),
      JSON.parse(subjectRow.recuperatorios)
    );

    const result = calculateAttendancePercentage(
      calculation.total,
      absences.length,
      subjectRow.porcentaje_asistencia_min
    );

    return json({
      subject: {
        id: subjectRow.id,
        name: subjectRow.nombre,
        start: subjectRow.inicio,
        end: subjectRow.fin,
        weekdays: subjectRow.dias_semana,
        minimumAttendancePercentage: subjectRow.porcentaje_asistencia_min,
        exams: subjectRow.examenes,
        makeupExams: subjectRow.recuperatorios,
        created_at: subjectRow.created_at,
      },
      classDays: calculation.days,
      ...result,
    });
  }

  if (path === "/api/faltas" && method === "POST") {
    const body = await req.json() as { subject_id: number; date: string };
    const { subject_id, date } = body;

    if (!subject_id || !date) {
      return error("Faltan campos requeridos (subject_id, date)");
    }

    registerAbsence(subject_id, date);
    return json({ success: true });
  }

  if (path === "/api/faltas" && method === "DELETE") {
    const id = parseInt(url.searchParams.get("id") || "", 10);
    if (isNaN(id)) return error("ID inválido");
    deleteAbsence(id);
    return json({ success: true });
  }

  return error("Ruta no encontrada", 404);
}

console.log(`🚀 Servidor iniciado en http://localhost:${PORT}`);

serve({
  port: PORT,
  development: Bun.env.NODE_ENV !== "production",
  routes: {
    "/": homepage,
  },
  fetch: handleRequest,
});
