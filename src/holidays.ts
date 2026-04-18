export interface Holiday {
  date: string;
  type: "inamovible" | "trasladable" | "puente";
  name: string;
}

export async function fetchHolidays(year: number): Promise<Holiday[]> {
  const res = await fetch(`https://api.argentinadatos.com/v1/feriados/${year}`);
  if (!res.ok) throw new Error(`Error fetching holidays: ${res.status}`);
  const data = await res.json() as Array<{ fecha: string; tipo: string; nombre: string }>;
  return data.map(item => ({
    date: item.fecha,
    type: item.tipo as Holiday["type"],
    name: item.nombre,
  }));
}

export function isHoliday(date: string, holidays: Holiday[]): boolean {
  return holidays.some((h) => h.date === date);
}

export function getHolidaysByRange(start: string, end: string, holidays: Holiday[]): Holiday[] {
  const startDate = new Date(start);
  const endDate = new Date(end);
  return holidays.filter((h) => {
    const d = new Date(h.date);
    return d >= startDate && d <= endDate;
  });
}
