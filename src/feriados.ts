export interface Feriado {
  fecha: string;
  tipo: "inamovible" | "trasladable" | "puente";
  nombre: string;
}

export async function fetchFeriados(anio: number): Promise<Feriado[]> {
  const res = await fetch(`https://api.argentinadatos.com/v1/feriados/${anio}`);
  if (!res.ok) throw new Error(`Error fetching feriados: ${res.status}`);
  return res.json() as Promise<Feriado[]>;
}

export function esFeriado(fecha: string, feriados: Feriado[]): boolean {
  return feriados.some((f) => f.fecha === fecha);
}

export function getFeriadosPorRango(inicio: string, fin: string, feriados: Feriado[]): Feriado[] {
  const start = new Date(inicio);
  const end = new Date(fin);
  return feriados.filter((f) => {
    const fecha = new Date(f.fecha);
    return fecha >= start && fecha <= end;
  });
}
