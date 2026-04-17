import { fetchFeriados, type Feriado } from "./feriados";

const DIA_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

export interface AsignaturaCalculo {
  inicio: string;
  fin: string;
  diasSemana: number[];
  examenes: string[];
  recuperatorios: string[];
  porcentajeMinimo: number;
}

export interface ResultadoAsistencia {
  totalClases: number;
  faltas: number;
  asistencias: number;
  porcentaje: number;
  minimoNecesario: number;
  estado: "aprobado" | "en_riesgo" | "reprobado";
  detalle: string;
}

export function calcularDiasClase(
  inicio: string,
  fin: string,
  diasSemana: number[],
  feriados: Feriado[],
  examenes: string[],
  recuperatorios: string[]
): { total: number; dias: { fecha: string; dia: number; nombre: string }[] } {
  const start = new Date(inicio + "T00:00:00");
  const end = new Date(fin + "T00:00:00");
  const feriadosFechas = new Set(feriados.filter(f => f.tipo === "inamovible").map(f => f.fecha));
  const examenesSet = new Set(examenes);
  const recuperatoriosSet = new Set(recuperatorios);

  const dias: { fecha: string; dia: number; nombre: string }[] = [];
  const current = new Date(start);

  while (current <= end) {
    const dayOfWeek = current.getDay();
    const fechaStr = current.toISOString().slice(0, 10) as string;

    if (
      diasSemana.includes(dayOfWeek) &&
      !feriadosFechas.has(fechaStr) &&
      !examenesSet.has(fechaStr) &&
      !recuperatoriosSet.has(fechaStr)
    ) {
      dias.push({
        fecha: fechaStr,
        dia: dayOfWeek,
        nombre: DIA_NAMES[dayOfWeek]!,
      });
    }

    current.setDate(current.getDate() + 1);
  }

  return { total: dias.length, dias };
}

export function calcularPorcentajeAsistencia(
  totalClases: number,
  faltas: number,
  porcentajeMinimo: number
): ResultadoAsistencia {
  const asistencias = totalClases - faltas;
  const porcentaje = totalClases > 0 ? (asistencias / totalClases) * 100 : 0;
  const minimoNecesario = Math.ceil(totalClases * (porcentajeMinimo / 100));
  const faltasMaximas = totalClases - minimoNecesario;

  let estado: "aprobado" | "en_riesgo" | "reprobado";
  if (faltas > faltasMaximas) {
    estado = "reprobado";
  } else if (faltas === faltasMaximas) {
    estado = "en_riesgo";
  } else {
    estado = "aprobado";
  }

  return {
    totalClases,
    faltas,
    asistencias,
    porcentaje: Math.round(porcentaje * 100) / 100,
    minimoNecesario,
    estado,
    detalle: `Asististe a ${asistencias} de ${totalClases} clases (${porcentaje.toFixed(1)}%). Necesitás asistir al menos a ${minimoNecesario} clases (${porcentajeMinimo}%). Te quedan ${faltasMaximas - faltas} faltas disponibles.`,
  };
}

export function esDiaDeClase(fecha: string, diasSemana: number[]): boolean {
  const date = new Date(fecha + "T00:00:00");
  return diasSemana.includes(date.getDay());
}
