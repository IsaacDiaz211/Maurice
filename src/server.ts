import { serve } from "bun";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  getConfig,
  setConfig,
  createAsignatura,
  getAllAsignaturas,
  getAsignaturaById,
  deleteAsignatura,
  registrarFalta,
  getFaltasPorAsignatura,
  deleteFalta,
} from "./db";
import { processPDFWithOCR } from "./ocr";
import { calcularDiasClase, calcularPorcentajeAsistencia } from "./asistencia";
import { fetchFeriados } from "./feriados";
import { procesarMensaje, crearContextoInicial, type AgentContext } from "./agent";

const __dirname = dirname(fileURLToPath(import.meta.url));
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

function serveStatic(urlPath: string) {
  let filePath: string;
  if (urlPath === "/" || urlPath === "/index.html") {
    filePath = join(__dirname, "frontend", "index.html");
  } else if (urlPath === "/app.tsx") {
    filePath = join(__dirname, "frontend", "app.tsx");
  } else if (urlPath === "/styles.css") {
    filePath = join(__dirname, "frontend", "styles.css");
  } else {
    return null;
  }
  const file = Bun.file(filePath);
  if (file.size === 0) return null;
  return new Response(file, {
    headers: {
      "Content-Type": urlPath.endsWith(".css") ? "text/css" : urlPath.endsWith(".html") ? "text/html" : "text/typescript",
    },
  });
}

async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  if (method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders() });
  }

  if (path === "/" || path === "/index.html") {
    const staticRes = serveStatic(path);
    if (staticRes) return staticRes;
    return error("Frontend no encontrado", 404);
  }

  if (path === "/app.tsx" || path === "/styles.css") {
    const staticRes = serveStatic(path);
    if (staticRes) return staticRes;
    return error("Archivo no encontrado", 404);
  }

  if (path === "/api/chat" && method === "POST") {
    const body = await req.json() as { mensaje: string; contexto?: AgentContext };
    const { mensaje, contexto } = body;

    if (!mensaje) {
      return error("Falta el campo 'mensaje'");
    }

    const ctx = contexto || crearContextoInicial();
    const response = await procesarMensaje(mensaje, ctx);
    return json({ ...response, contexto: { ...ctx, state: response.nextState } });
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
      nombre: string;
      inicio: string;
      fin: string;
      dias_semana: number[];
      porcentaje_asistencia_min: number;
      examenes?: string[];
      recuperatorios?: string[];
    };
    const { nombre, inicio, fin, dias_semana, porcentaje_asistencia_min, examenes, recuperatorios } = body;

    if (!nombre || !inicio || !fin || !dias_semana || !porcentaje_asistencia_min) {
      return error("Faltan campos requeridos");
    }

    const id = createAsignatura({
      nombre,
      inicio,
      fin,
      dias_semana,
      porcentaje_asistencia_min,
      examenes: examenes || [],
      recuperatorios: recuperatorios || [],
    });

    return json({ id, success: true });
  }

  if (path === "/api/asignaturas" && method === "GET") {
    const asignaturas = getAllAsignaturas();
    return json(asignaturas);
  }

  if (path === "/api/asignaturas" && method === "DELETE") {
    const id = parseInt(url.searchParams.get("id") || "", 10);
    if (isNaN(id)) return error("ID inválido");
    deleteAsignatura(id);
    return json({ success: true });
  }

  if (path === "/api/asistencia" && method === "GET") {
    const asignaturaId = parseInt(url.searchParams.get("id") || "", 10);
    if (isNaN(asignaturaId)) return error("Falta ID de asignatura");

    const asignatura = getAsignaturaById(asignaturaId);
    if (!asignatura) return error("Asignatura no encontrada", 404);

    const faltas = getFaltasPorAsignatura(asignaturaId);
    const anioInicio = new Date(asignatura.inicio).getFullYear();
    const feriados = await fetchFeriados(anioInicio);

    const calculo = calcularDiasClase(
      asignatura.inicio,
      asignatura.fin,
      JSON.parse(asignatura.dias_semana),
      feriados,
      JSON.parse(asignatura.examenes),
      JSON.parse(asignatura.recuperatorios)
    );

    const resultado = calcularPorcentajeAsistencia(
      calculo.total,
      faltas.length,
      asignatura.porcentaje_asistencia_min
    );

    return json({
      asignatura,
      diasDeClase: calculo.dias,
      ...resultado,
    });
  }

  if (path === "/api/faltas" && method === "POST") {
    const body = await req.json() as { asignatura_id: number; fecha: string };
    const { asignatura_id, fecha } = body;

    if (!asignatura_id || !fecha) {
      return error("Faltan campos requeridos (asignatura_id, fecha)");
    }

    registrarFalta(asignatura_id, fecha);
    return json({ success: true });
  }

  if (path === "/api/faltas" && method === "DELETE") {
    const id = parseInt(url.searchParams.get("id") || "", 10);
    if (isNaN(id)) return error("ID inválido");
    deleteFalta(id);
    return json({ success: true });
  }

  return error("Not found", 404);
}

console.log(`🚀 Servidor iniciado en http://localhost:${PORT}`);

serve({
  port: PORT,
  fetch: handleRequest,
});
