import { fetchHolidays, type Holiday } from "./holidays";

const DAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

export interface SubjectCalculation {
  start: string;
  end: string;
  weekdays: number[];
  exams: string[];
  makeupExams: string[];
  minimumPercentage: number;
}

export interface AttendanceResult {
  totalClasses: number;
  absences: number;
  presentCount: number;
  percentage: number;
  minimumRequired: number;
  status: "approved" | "at_risk" | "failed";
  detail: string;
}

export function calculateClassDays(
  start: string,
  end: string,
  weekdays: number[],
  holidays: Holiday[],
  exams: string[],
  makeupExams: string[]
): { total: number; days: { date: string; day: number; name: string }[] } {
  const startDate = new Date(start + "T00:00:00");
  const endDate = new Date(end + "T00:00:00");
  const holidayDates = new Set(holidays.filter(h => h.type === "inamovible").map(h => h.date));
  const examSet = new Set(exams);
  const makeupExamSet = new Set(makeupExams);

  const days: { date: string; day: number; name: string }[] = [];
  const current = new Date(startDate);

  while (current <= endDate) {
    const dayOfWeek = current.getDay();
    const dateStr = current.toISOString().slice(0, 10) as string;

    if (
      weekdays.includes(dayOfWeek) &&
      !holidayDates.has(dateStr) &&
      !examSet.has(dateStr) &&
      !makeupExamSet.has(dateStr)
    ) {
      days.push({
        date: dateStr,
        day: dayOfWeek,
        name: DAY_NAMES[dayOfWeek]!,
      });
    }

    current.setDate(current.getDate() + 1);
  }

  return { total: days.length, days };
}

export function calculateAttendancePercentage(
  totalClasses: number,
  absences: number,
  minimumPercentage: number
): AttendanceResult {
  const safeAbsences = Math.min(absences, totalClasses);
  const presentCount = totalClasses - safeAbsences;
  const percentage = totalClasses > 0 ? (presentCount / totalClasses) * 100 : 0;
  const minimumRequired = Math.ceil(totalClasses * (minimumPercentage / 100));
  const maxAbsences = totalClasses - minimumRequired;

  let status: "approved" | "at_risk" | "failed";
  if (absences > maxAbsences) {
    status = "failed";
  } else if (absences === maxAbsences) {
    status = "at_risk";
  } else {
    status = "approved";
  }

  return {
    totalClasses,
    absences: safeAbsences,
    presentCount,
    percentage: Math.round(percentage * 100) / 100,
    minimumRequired,
    status,
    detail: `Asististe a ${presentCount} de ${totalClasses} clases (${percentage.toFixed(1)}%). Necesitás asistir al menos a ${minimumRequired} clases (${minimumPercentage}%). Te quedan ${maxAbsences - absences} faltas disponibles.`,
  };
}

export function isClassDay(date: string, weekdays: number[]): boolean {
  const d = new Date(date + "T00:00:00");
  return weekdays.includes(d.getDay());
}
