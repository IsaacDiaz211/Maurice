import type { AsignaturaCalculo, ResultadoAsistencia } from "./asistencia";
import { calcularDiasClase, calcularPorcentajeAsistencia, esDiaDeClase } from "./asistencia";
import { fetchFeriados } from "./feriados";
import type { Feriado } from "./feriados";

export type AgentState = "idle" | "ocr_init" | "ocr_upload" | "asistencia_init" | "asistencia_crear" | "asistencia_seleccionar" | "asistencia_nombre" | "asistencia_inicio" | "asistencia_fin" | "asistencia_dias" | "asistencia_porcentaje" | "asistencia_examenes" | "asistencia_recuperatorios" | "api_key_init" | "api_key_input";

export interface AgentContext {
  state: AgentState;
  pendingOCRFile?: File;
  pendingAsignatura?: Partial<AsignaturaCalculo> & { nombre: string; porcentaje_asistencia_min?: number };
  selectedAsignaturaId?: number;
  feriadosCache?: Record<number, Feriado[]>;
}

export interface AgentResponse {
  message: string;
  nextState: AgentState;
  data?: Record<string, unknown>;
}

const DIA_MAP: Record<string, number> = {
  lunes: 1,
  martes: 2,
  miercoles: 3,
  miércoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
  sábado: 6,
  domingo: 0,
};

const DIA_MAP_INVERSO: Record<number, string> = {
  0: "domingo",
  1: "lunes",
  2: "martes",
  3: "miércoles",
  4: "jueves",
  5: "viernes",
  6: "sábado",
};

export function crearContextoInicial(): AgentContext {
  return { state: "idle" };
}

export async function procesarMensaje(
  mensaje: string,
  contexto: AgentContext
): Promise<AgentResponse> {
  const lower = mensaje.toLowerCase().trim();

  switch (contexto.state) {
    case "idle":
      return manejarIdle(lower, contexto);

    case "ocr_init":
      return manejarOCRInit(lower, contexto);

    case "asistencia_init":
      return manejarAsistenciaInit(lower, contexto);

    case "asistencia_crear":
      return manejarAsistenciaCrear(lower, contexto);

    case "asistencia_nombre":
      return manejarAsistenciaNombre(lower, contexto);

    case "asistencia_inicio":
      return manejarAsistenciaInicio(lower, contexto);

    case "asistencia_fin":
      return manejarAsistenciaFin(lower, contexto);

    case "asistencia_dias":
      return manejarAsistenciaDias(lower, contexto);

    case "asistencia_porcentaje":
      return manejarAsistenciaPorcentaje(lower, contexto);

    case "asistencia_examenes":
      return manejarAsistenciaExamenes(lower, contexto);

    case "asistencia_recuperatorios":
      return manejarAsistenciaRecuperatorios(lower, contexto);

    case "api_key_init":
      return manejarAPIKeyInit(lower, contexto);

    default:
      return {
        message: "No entendí tu mensaje. Probá con 'hola' para ver las opciones disponibles.",
        nextState: "idle",
      };
  }
}

function manejarIdle(lower: string, contexto: AgentContext): AgentResponse {
  if (lower.includes("hola") || lower.includes("ayuda") || lower.includes("menu")) {
    return {
      message: "¡Hola! Soy Maurice un Agente Inteligente Basado en Reglas. Puedo ayudarte con:\n\n1. **OCR de PDFs** - Convertí archivos PDF escaneados a Markdown usando IA. Escribí 'ocr' o 'pdf' para empezar.\n2. **Control de Asistencia** - Calculá tu porcentaje de asistencia a materias. Escribí 'asistencia' para empezar.\n3. **Configurar API Key** - Configurá tu clave de Mistral para usar el OCR. Escribí 'configurar api key'.\n\n¿En qué puedo ayudarte?",
      nextState: "idle",
    };
  }

  if (lower.includes("ocr") || lower.includes("pdf") || lower.includes("archivo") || lower.includes("escaneado")) {
    return {
      message: "Para procesar un PDF con OCR necesito tu API Key de Mistral. ¿Ya la tenés configurada? Respondé 'sí' o 'no'.",
      nextState: "ocr_init",
    };
  }

  if (lower.includes("asistencia") || lower.includes("falta") || lower.includes("controlar")) {
    return {
      message: "¿Querés consultar la asistencia de una materia existente o crear una nueva? Respondé 'existente' o 'nueva'.",
      nextState: "asistencia_init",
    };
  }

  if (lower.includes("configurar") && lower.includes("api") || lower.includes("api key")) {
    return {
      message: "Para configurar o cambiar tu API Key de Mistral, respondé con la nueva clave. Si querés cancelar, escribí 'cancelar'.",
      nextState: "api_key_init",
    };
  }

  if (lower.includes("hoy falté") || lower.includes("hoy falte") || lower.includes("registrar falta")) {
    return {
      message: "Para registrar una falta necesito que primero selecciones una materia. Escribí 'asistencia' para comenzar.",
      nextState: "idle",
    };
  }

  return {
    message: "No entendí tu mensaje. Escribí 'hola' para ver las opciones disponibles.",
    nextState: "idle",
  };
}

async function manejarOCRInit(lower: string, contexto: AgentContext): Promise<AgentResponse> {
  if (lower.includes("sí") || lower.includes("si") || lower.includes("ok")) {
    return {
      message: "¡Perfecto! Usá el botón de adjuntar archivo (📎) para subir tu PDF. Una vez que lo subas, lo procesaré con OCR y te devolveré el contenido en formato Markdown.",
      nextState: "ocr_upload",
    };
  }

  if (lower.includes("no")) {
    return {
      message: "No hay problema. Para configurar tu API Key de Mistral, escribí 'configurar api key' y seguí las instrucciones.",
      nextState: "idle",
    };
  }

  return {
    message: "Respondé 'sí' si ya tenés la API Key configurada, o 'no' si necesitás configurarla.",
    nextState: "ocr_init",
  };
}

function manejarAsistenciaInit(lower: string, contexto: AgentContext): AgentResponse {
  if (lower.includes("existente")) {
    return {
      message: "Estas son las materias disponibles. Escribí el número o nombre de la que querés consultar:\n\n[LISTA_MATERIAS]",
      nextState: "asistencia_seleccionar",
    };
  }

  if (lower.includes("nueva") || lower.includes("crear")) {
    return {
      message: "¡Vamos a crear una nueva materia! Primero, ¿cómo se llama la asignatura?",
      nextState: "asistencia_nombre",
    };
  }

  return {
    message: "Respondé 'existente' para consultar una materia guardada, o 'nueva' para crear una.",
    nextState: "asistencia_init",
  };
}

function manejarAsistenciaCrear(lower: string, contexto: AgentContext): AgentResponse {
  if (lower.includes("cancelar")) {
    return {
      message: "Operación cancelada. Volvé a escribir 'asistencia' cuando quieras.",
      nextState: "idle",
    };
  }
  return {
    message: "Para cancelar, escribí 'cancelar'.",
    nextState: contexto.state,
  };
}

function manejarAsistenciaNombre(lower: string, contexto: AgentContext): AgentResponse {
  if (lower.length < 2) {
    return {
      message: "El nombre es muy corto. Ingresá un nombre válido para la asignatura.",
      nextState: "asistencia_nombre",
    };
  }

  return {
    message: `Materia: "${lower}". Ahora ingresá la fecha de **inicio** de clases (formato: YYYY-MM-DD, ej: 2026-04-01).`,
    nextState: "asistencia_inicio",
    data: { pendingAsignatura: { ...contexto.pendingAsignatura, nombre: lower } },
  };
}

function manejarAsistenciaInicio(lower: string, contexto: AgentContext): AgentResponse {
  const fechaRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!fechaRegex.test(lower)) {
    return {
      message: "Formato inválido. Usá YYYY-MM-DD (ej: 2026-04-01).",
      nextState: "asistencia_inicio",
    };
  }

  const fecha = new Date(lower);
  if (isNaN(fecha.getTime())) {
    return {
      message: "Fecha inválida. Ingresá una fecha válida.",
      nextState: "asistencia_inicio",
    };
  }

  return {
    message: `Inicio: ${lower}. Ahora ingresá la fecha de **fin** de clases (formato: YYYY-MM-DD).`,
    nextState: "asistencia_fin",
    data: { pendingAsignatura: { ...contexto.pendingAsignatura!, inicio: lower } },
  };
}

function manejarAsistenciaFin(lower: string, contexto: AgentContext): AgentResponse {
  const fechaRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!fechaRegex.test(lower)) {
    return {
      message: "Formato inválido. Usá YYYY-MM-DD.",
      nextState: "asistencia_fin",
    };
  }

  const fecha = new Date(lower);
  if (isNaN(fecha.getTime())) {
    return {
      message: "Fecha inválida.",
      nextState: "asistencia_fin",
    };
  }

  return {
    message: `Fin: ${lower}. Ahora indicame los **días de clase** separados por coma. Ejemplo: 'lunes, jueves' o 'martes y viernes'.`,
    nextState: "asistencia_dias",
    data: { pendingAsignatura: { ...contexto.pendingAsignatura!, fin: lower } },
  };
}

function manejarAsistenciaDias(lower: string, contexto: AgentContext): AgentResponse {
  const diasTexto = lower.replace(/y/g, ",").split(",").map(d => d.trim().toLowerCase());
  const diasNumeros: number[] = [];

  for (const dia of diasTexto) {
    if (dia === "") continue;
    const num = DIA_MAP[dia];
    if (num === undefined) {
      return {
        message: `No reconocí el día "${dia}". Usá: lunes, martes, miércoles, jueves, viernes, sábado, domingo.`,
        nextState: "asistencia_dias",
      };
    }
    diasNumeros.push(num);
  }

  if (diasNumeros.length === 0) {
    return {
      message: "No ingresaste ningún día válido.",
      nextState: "asistencia_dias",
    };
  }

  const diasLegibles = diasNumeros.map(d => DIA_MAP_INVERSO[d]).join(", ");

  return {
    message: `Días: ${diasLegibles}. Ahora ingresá el **porcentaje mínimo de asistencia** requerido (ej: 75 para 75%).`,
    nextState: "asistencia_porcentaje",
    data: { pendingAsignatura: { ...contexto.pendingAsignatura!, diasSemana: diasNumeros } },
  };
}

function manejarAsistenciaPorcentaje(lower: string, contexto: AgentContext): AgentResponse {
  const porcentaje = parseInt(lower, 10);
  if (isNaN(porcentaje) || porcentaje < 0 || porcentaje > 100) {
    return {
      message: "Ingresá un porcentaje válido entre 0 y 100.",
      nextState: "asistencia_porcentaje",
    };
  }

  return {
    message: `Porcentaje mínimo: ${porcentaje}%. ¿Hay fechas de **exámenes**? Ingresalas separadas por coma (formato: YYYY-MM-DD) o escribí 'ninguno' si no hay.`,
    nextState: "asistencia_examenes",
    data: { pendingAsignatura: { ...contexto.pendingAsignatura!, porcentaje_asistencia_min: porcentaje } },
  };
}

function manejarAsistenciaExamenes(lower: string, contexto: AgentContext): AgentResponse {
  if (lower.includes("ninguno") || lower.trim() === "") {
    return {
      message: "¿Hay fechas de **recuperatorios**? Ingresalas separadas por coma (formato: YYYY-MM-DD) o escribí 'ninguno'.",
      nextState: "asistencia_recuperatorios",
      data: { pendingAsignatura: { ...contexto.pendingAsignatura!, examenes: [] } },
    };
  }

  const fechas = lower.split(",").map(f => f.trim());
  const validas = fechas.every(f => /^\d{4}-\d{2}-\d{2}$/.test(f));

  if (!validas) {
    return {
      message: "Alguna fecha es inválida. Usá formato YYYY-MM-DD separadas por coma, o escribí 'ninguno'.",
      nextState: "asistencia_examenes",
    };
  }

  return {
    message: "¿Hay fechas de **recuperatorios**? Ingresalas separadas por coma (formato: YYYY-MM-DD) o escribí 'ninguno'.",
    nextState: "asistencia_recuperatorios",
    data: { pendingAsignatura: { ...contexto.pendingAsignatura!, examenes: fechas } },
  };
}

function manejarAsistenciaRecuperatorios(lower: string, contexto: AgentContext): AgentResponse {
  let recuperatorios: string[] = [];

  if (!lower.includes("ninguno") && lower.trim() !== "") {
    const fechas = lower.split(",").map(f => f.trim());
    const validas = fechas.every(f => /^\d{4}-\d{2}-\d{2}$/.test(f));

    if (!validas) {
      return {
        message: "Alguna fecha es inválida. Usá formato YYYY-MM-DD o escribí 'ninguno'.",
        nextState: "asistencia_recuperatorios",
      };
    }
    recuperatorios = fechas;
  }

  const pendiente = contexto.pendingAsignatura!;
  const resumen = `
**Resumen de la materia creada:**
- Nombre: ${pendiente.nombre}
- Inicio: ${pendiente.inicio}
- Fin: ${pendiente.fin}
- Días: ${(pendiente.diasSemana || []).map(d => DIA_MAP_INVERSO[d]).join(", ")}
- Asistencia mínima: ${pendiente.porcentaje_asistencia_min}%
- Exámenes: ${(pendiente.examenes || []).length > 0 ? (pendiente.examenes || []).join(", ") : "Ninguno"}
- Recuperatorios: ${recuperatorios.length > 0 ? recuperatorios.join(", ") : "Ninguno"}

¡Materia guardada exitosamente! Ahora podés escribir 'asistencia' para consultar o 'hoy falté' para registrar una falta.
`.trim();

  return {
    message: resumen,
    nextState: "idle",
    data: {
      pendiente,
      recuperatorios,
      accion: "crear_asignatura",
    },
  };
}

function manejarAPIKeyInit(lower: string, contexto: AgentContext): AgentResponse {
  if (lower.includes("cancelar")) {
    return {
      message: "Operación cancelada.",
      nextState: "idle",
    };
  }

  if (lower.length < 10) {
    return {
      message: "La API Key parece muy corta. Verificá que sea correcta o escribí 'cancelar' para salir.",
      nextState: "api_key_init",
    };
  }

  return {
    message: "¡API Key guardada exitosamente! Ahora podés usar la función de OCR. Escribí 'ocr' para empezar.",
    nextState: "idle",
    data: {
      accion: "guardar_api_key",
      apiKey: lower.trim(),
    },
  };
}
