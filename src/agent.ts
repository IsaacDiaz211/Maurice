import type { SubjectCalculation } from "./attendance";
import type { Holiday } from "./holidays";

type PendingSubject = Partial<SubjectCalculation> & {
  name: string;
  minimumAttendancePercentage?: number;
};

export type AgentState =
  | "idle"
  | "ocr_init"
  | "ocr_upload"
  | "attendance_init"
  | "attendance_select"
  | "attendance_name"
  | "attendance_start"
  | "attendance_finish"
  | "attendance_days"
  | "attendance_percentage"
  | "attendance_exams"
  | "attendance_makeup"
  | "api_key_init";

export interface AgentContext {
  state: AgentState;
  pendingOcrFile?: File;
  pendingSubject?: PendingSubject;
  selectedSubjectId?: number;
}

export interface AgentResponse {
  message: string;
  nextState: AgentState;
  data?: Record<string, unknown>;
}

const DAY_NAME_TO_NUMBER: Record<string, number> = {
  domingo: 0,
  lunes: 1,
  martes: 2,
  miercoles: 3,
  miércoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
};

const DAY_NUMBER_TO_NAME: Record<number, string> = {
  0: "domingo",
  1: "lunes",
  2: "martes",
  3: "miércoles",
  4: "jueves",
  5: "viernes",
  6: "sábado",
};

export function createInitialContext(): AgentContext {
  return { state: "idle" };
}

export async function processMessage(
  message: string,
  context: AgentContext
): Promise<AgentResponse> {
  const normalizedMessage = message.toLowerCase().trim();

  switch (context.state) {
    case "idle":
      return handleIdle(normalizedMessage, context);

    case "ocr_init":
      return handleOcrInit(normalizedMessage, context);

    case "attendance_init":
      return handleAttendanceInit(normalizedMessage, context);

    case "attendance_select":
      return handleAttendanceSelect(normalizedMessage, context);

    case "ocr_upload":
      return handleOcrUpload(normalizedMessage, context);

    case "attendance_name":
      return handleAttendanceName(normalizedMessage, context);

    case "attendance_start":
      return handleAttendanceStart(normalizedMessage, context);

    case "attendance_finish":
      return handleAttendanceFinish(normalizedMessage, context);

    case "attendance_days":
      return handleAttendanceDays(normalizedMessage, context);

    case "attendance_percentage":
      return handleAttendancePercentage(normalizedMessage, context);

    case "attendance_exams":
      return handleAttendanceExams(normalizedMessage, context);

    case "attendance_makeup":
      return handleAttendanceMakeup(normalizedMessage, context);

    case "api_key_init":
      return handleApiKeyInit(normalizedMessage, message, context);

    default:
      return {
        message: "No entendí tu mensaje. Probá con 'hola' para ver las opciones disponibles.",
        nextState: "idle",
      };
  }
}

function handleIdle(normalizedMessage: string, context: AgentContext): AgentResponse {
  if (
    normalizedMessage.includes("hola")
    || normalizedMessage.includes("ayuda")
    || normalizedMessage.includes("menu")
  ) {
    return {
      message: "¡Hola! Soy Maurice un Agente Inteligente Basado en Reglas. Puedo ayudarte con:\n\n1. **OCR de PDFs** - Convertí archivos PDF escaneados a Markdown usando IA. Escribí 'ocr' o 'pdf' para empezar.\n2. **Control de Asistencia** - Calculá tu porcentaje de asistencia a materias. Escribí 'asistencia' para empezar.\n3. **Configurar API Key** - Configurá tu clave de Mistral para usar el OCR. Escribí 'configurar api key'.\n\n¿En qué puedo ayudarte?",
      nextState: "idle",
    };
  }

  if (
    normalizedMessage.includes("ocr")
    || normalizedMessage.includes("pdf")
    || normalizedMessage.includes("archivo")
    || normalizedMessage.includes("escaneado")
  ) {
    return {
      message: "Para procesar un PDF con OCR necesito tu API Key de Mistral. ¿Ya la tenés configurada? Respondé 'sí' o 'no'.",
      nextState: "ocr_init",
    };
  }

  if (
    normalizedMessage.includes("asistencia")
    || normalizedMessage.includes("falta")
    || normalizedMessage.includes("controlar")
  ) {
    return {
      message: "¿Querés consultar la asistencia de una materia existente o crear una nueva? Respondé 'existente' o 'nueva'.",
      nextState: "attendance_init",
    };
  }

  if (
    (normalizedMessage.includes("configurar") && normalizedMessage.includes("api"))
    || normalizedMessage.includes("api key")
  ) {
    return {
      message: "Para configurar o cambiar tu API Key de Mistral, respondé con la nueva clave. Si querés cancelar, escribí 'cancelar'.",
      nextState: "api_key_init",
    };
  }

  if (
    normalizedMessage.includes("hoy falté")
    || normalizedMessage.includes("hoy falte")
    || normalizedMessage.includes("registrar falta")
  ) {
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

function handleOcrInit(normalizedMessage: string, context: AgentContext): AgentResponse {
  if (
    normalizedMessage.includes("sí")
    || normalizedMessage.includes("si")
    || normalizedMessage.includes("ok")
  ) {
    return {
      message: "¡Perfecto! Usá el botón de adjuntar archivo (📎) para subir tu PDF. Una vez que lo subas, lo procesaré con OCR y te devolveré el contenido en formato Markdown.",
      nextState: "ocr_upload",
    };
  }

  if (normalizedMessage.includes("no")) {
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

function handleAttendanceInit(normalizedMessage: string, context: AgentContext): AgentResponse {
  if (normalizedMessage.includes("existente")) {
    return {
      message: "Estas son las materias disponibles. Escribí el número o nombre de la que querés consultar:\n\n[LISTA_MATERIAS]",
      nextState: "attendance_select",
    };
  }

  if (normalizedMessage.includes("nueva") || normalizedMessage.includes("crear")) {
    return {
      message: "¡Vamos a crear una nueva materia! Primero, ¿cómo se llama la asignatura?",
      nextState: "attendance_name",
    };
  }

  return {
    message: "Respondé 'existente' para consultar una materia guardada, o 'nueva' para crear una.",
    nextState: "attendance_init",
  };
}

function handleAttendanceName(normalizedMessage: string, context: AgentContext): AgentResponse {
  if (normalizedMessage.length < 2) {
    return {
      message: "El nombre es muy corto. Ingresá un nombre válido para la asignatura.",
      nextState: "attendance_name",
    };
  }

  return {
    message: `Materia: "${normalizedMessage}". Ahora ingresá la fecha de **inicio** de clases (formato: YYYY-MM-DD, ej: 2026-04-01).`,
    nextState: "attendance_start",
    data: { pendingSubject: { ...context.pendingSubject, name: normalizedMessage } },
  };
}

function handleAttendanceStart(normalizedMessage: string, context: AgentContext): AgentResponse {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(normalizedMessage)) {
    return {
      message: "Formato inválido. Usá YYYY-MM-DD (ej: 2026-04-01).",
      nextState: "attendance_start",
    };
  }

  const parsedDate = new Date(normalizedMessage);
  if (isNaN(parsedDate.getTime())) {
    return {
      message: "Fecha inválida. Ingresá una fecha válida.",
      nextState: "attendance_start",
    };
  }

  return {
    message: `Inicio: ${normalizedMessage}. Ahora ingresá la fecha de **fin** de clases (formato: YYYY-MM-DD).`,
    nextState: "attendance_finish",
    data: { pendingSubject: { ...context.pendingSubject!, start: normalizedMessage } },
  };
}

function handleAttendanceFinish(normalizedMessage: string, context: AgentContext): AgentResponse {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(normalizedMessage)) {
    return {
      message: "Formato inválido. Usá YYYY-MM-DD.",
      nextState: "attendance_finish",
    };
  }

  const parsedDate = new Date(normalizedMessage);
  if (isNaN(parsedDate.getTime())) {
    return {
      message: "Fecha inválida.",
      nextState: "attendance_finish",
    };
  }

  return {
    message: `Fin: ${normalizedMessage}. Ahora indicame los **días de clase** separados por coma. Ejemplo: 'lunes, jueves' o 'martes y viernes'.`,
    nextState: "attendance_days",
    data: { pendingSubject: { ...context.pendingSubject!, end: normalizedMessage } },
  };
}

function handleAttendanceDays(normalizedMessage: string, context: AgentContext): AgentResponse {
  const dayTokens = normalizedMessage
    .replace(/y/g, ",")
    .split(",")
    .map(day => day.trim().toLowerCase());
  const dayNumbers: number[] = [];

  for (const dayName of dayTokens) {
    if (dayName === "") continue;

    const dayNumber = DAY_NAME_TO_NUMBER[dayName];
    if (dayNumber === undefined) {
      return {
        message: `No reconocí el día "${dayName}". Usá: lunes, martes, miércoles, jueves, viernes, sábado, domingo.`,
        nextState: "attendance_days",
      };
    }

    dayNumbers.push(dayNumber);
  }

  if (dayNumbers.length === 0) {
    return {
      message: "No ingresaste ningún día válido.",
      nextState: "attendance_days",
    };
  }

  const readableDays = dayNumbers.map(dayNumber => DAY_NUMBER_TO_NAME[dayNumber]).join(", ");

  return {
    message: `Días: ${readableDays}. Ahora ingresá el **porcentaje mínimo de asistencia** requerido (ej: 75 para 75%).`,
    nextState: "attendance_percentage",
    data: { pendingSubject: { ...context.pendingSubject!, weekdays: dayNumbers } },
  };
}

function handleAttendancePercentage(normalizedMessage: string, context: AgentContext): AgentResponse {
  const minimumPercentage = parseInt(normalizedMessage, 10);
  if (isNaN(minimumPercentage) || minimumPercentage < 0 || minimumPercentage > 100) {
    return {
      message: "Ingresá un porcentaje válido entre 0 y 100.",
      nextState: "attendance_percentage",
    };
  }

  return {
    message: `Porcentaje mínimo: ${minimumPercentage}%. ¿Hay fechas de **exámenes**? Ingresalas separadas por coma (formato: YYYY-MM-DD) o escribí 'ninguno' si no hay.`,
    nextState: "attendance_exams",
    data: {
      pendingSubject: {
        ...context.pendingSubject!,
        minimumAttendancePercentage: minimumPercentage,
      },
    },
  };
}

function handleAttendanceExams(normalizedMessage: string, context: AgentContext): AgentResponse {
  if (normalizedMessage.includes("ninguno") || normalizedMessage.trim() === "") {
    return {
      message: "¿Hay fechas de **recuperatorios**? Ingresalas separadas por coma (formato: YYYY-MM-DD) o escribí 'ninguno'.",
      nextState: "attendance_makeup",
      data: { pendingSubject: { ...context.pendingSubject!, exams: [] } },
    };
  }

  const examDates = normalizedMessage.split(",").map(date => date.trim());
  const allDatesValid = examDates.every(date => /^\d{4}-\d{2}-\d{2}$/.test(date));

  if (!allDatesValid) {
    return {
      message: "Alguna fecha es inválida. Usá formato YYYY-MM-DD separadas por coma, o escribí 'ninguno'.",
      nextState: "attendance_exams",
    };
  }

  return {
    message: "¿Hay fechas de **recuperatorios**? Ingresalas separadas por coma (formato: YYYY-MM-DD) o escribí 'ninguno'.",
    nextState: "attendance_makeup",
    data: { pendingSubject: { ...context.pendingSubject!, exams: examDates } },
  };
}

function handleAttendanceMakeup(normalizedMessage: string, context: AgentContext): AgentResponse {
  let makeupDates: string[] = [];

  if (!normalizedMessage.includes("ninguno") && normalizedMessage.trim() !== "") {
    const parsedDates = normalizedMessage.split(",").map(date => date.trim());
    const allDatesValid = parsedDates.every(date => /^\d{4}-\d{2}-\d{2}$/.test(date));

    if (!allDatesValid) {
      return {
        message: "Alguna fecha es inválida. Usá formato YYYY-MM-DD o escribí 'ninguno'.",
        nextState: "attendance_makeup",
      };
    }

    makeupDates = parsedDates;
  }

  const pendingSubject = context.pendingSubject!;
  const summary = `
**Resumen de la materia creada:**
- Nombre: ${pendingSubject.name}
- Inicio: ${pendingSubject.start}
- Fin: ${pendingSubject.end}
- Días: ${(pendingSubject.weekdays || []).map(dayNumber => DAY_NUMBER_TO_NAME[dayNumber]).join(", ")}
- Asistencia mínima: ${pendingSubject.minimumAttendancePercentage}%
- Exámenes: ${(pendingSubject.exams || []).length > 0 ? (pendingSubject.exams || []).join(", ") : "Ninguno"}
- Recuperatorios: ${makeupDates.length > 0 ? makeupDates.join(", ") : "Ninguno"}

¡Materia guardada exitosamente! Ahora podés escribir 'asistencia' para consultar o 'hoy falté' para registrar una falta.
`.trim();

  return {
    message: summary,
    nextState: "idle",
    data: {
      pendingSubject,
      makeupDates,
      action: "create_subject",
    },
  };
}

function handleAttendanceSelect(normalizedMessage: string, context: AgentContext): AgentResponse {
  if (normalizedMessage.includes("cancelar")) {
    return {
      message: "Operación cancelada.",
      nextState: "idle",
    };
  }

  return {
    message: "Seleccionado. Para consultar tu asistencia o registrar faltas, usá el panel de materias o el botón 'Hoy falté'.",
    nextState: "idle",
    data: { selectedSubjectName: normalizedMessage },
  };
}

function handleOcrUpload(normalizedMessage: string, context: AgentContext): AgentResponse {
  return {
    message: "Usá el botón de adjuntar archivo (📎) para subir tu PDF. Una vez subido, lo procesaré automáticamente.",
    nextState: "ocr_upload",
  };
}

function handleApiKeyInit(normalizedMessage: string, originalMessage: string, context: AgentContext): AgentResponse {
  if (normalizedMessage.includes("cancelar")) {
    return {
      message: "Operación cancelada.",
      nextState: "idle",
    };
  }

  if (normalizedMessage.length < 10) {
    return {
      message: "La API Key parece muy corta. Verificá que sea correcta o escribí 'cancelar' para salir.",
      nextState: "api_key_init",
    };
  }

  return {
    message: "¡API Key guardada exitosamente! Ahora podés usar la función de OCR. Escribí 'ocr' para empezar.",
    nextState: "idle",
    data: {
      action: "save_api_key",
      apiKey: normalizedMessage.trim(),
    },
  };
}
