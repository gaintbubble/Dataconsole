export type OffCountStatus = "match" | "less" | "more";

export interface OffCountTarget {
  total: number;
  sundays: number;
  holidays: number;
  overlap: number;
}

export interface EmployeeOffCount {
  wo: number;
  rd: number;
  ph: number;
  total: number;
  target: number;
  diff: number;
  status: OffCountStatus;
}

export function formatRosterDateKey(day: Date): string {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(
    day.getDate()
  ).padStart(2, "0")}`;
}

export function isOffShiftName(shiftName: string): boolean {
  const upper = String(shiftName || "").trim().toUpperCase();
  if (!upper) return false;
  if (upper === "W/O" || upper === "WO" || upper === "OFF" || upper === "RD" || upper === "PH") {
    return true;
  }
  if (upper.includes("W/O") || upper.includes("WEEKLY OFF")) return true;
  return /\b(WO|OFF|RD|PH)\b/.test(upper);
}

export function computeTargetOffCount(
  days: Date[],
  getHolidayForDay: (dateKey: string) => unknown
): OffCountTarget {
  let sundays = 0;
  let holidays = 0;
  let overlap = 0;
  let total = 0;

  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    const dateKey = formatRosterDateKey(day);
    const isSunday = day.getDay() === 0;
    const isHoliday = Boolean(getHolidayForDay(dateKey));

    if (isSunday) sundays++;
    if (isHoliday) holidays++;
    if (isSunday && isHoliday) overlap++;
    if (isSunday || isHoliday) total++;
  }

  return { total, sundays, holidays, overlap };
}

export function computeEmployeeOffCount(params: {
  empId: string;
  days: Date[];
  departmentShifts: Array<{ name: string }>;
  assignments: Record<string, string[]>;
  getHolidayForDay: (dateKey: string) => unknown;
  target: number;
}): EmployeeOffCount {
  const { empId, days, departmentShifts, assignments, getHolidayForDay, target } = params;
  let wo = 0;
  let rd = 0;
  let ph = 0;

  for (let i = 0; i < days.length; i++) {
    const dateKey = formatRosterDateKey(days[i]);
    let assignedShift = "";

    for (let j = 0; j < departmentShifts.length; j++) {
      const shift = departmentShifts[j];
      const list = assignments[`${dateKey}_${shift.name}`];
      if (!list) continue;
      if (list.includes(`RD:${empId}`)) {
        assignedShift = "RD";
        break;
      }
      if (list.includes(empId)) {
        assignedShift = shift.name;
        break;
      }
    }

    const upper = String(assignedShift || "").trim().toUpperCase();
    const isHoliday = Boolean(getHolidayForDay(dateKey));

    if (isHoliday && (!upper || isOffShiftName(upper))) {
      ph++;
    } else if (upper === "RD") {
      rd++;
    } else if (upper === "PH") {
      ph++;
    } else if (isOffShiftName(upper)) {
      wo++;
    }
  }

  const total = wo + rd + ph;
  const diff = total - target;
  const status: OffCountStatus = diff < 0 ? "less" : diff > 0 ? "more" : "match";

  return { wo, rd, ph, total, target, diff, status };
}

export function getOffCountCellStyle(status: OffCountStatus): {
  bg: string;
  color: string;
  label: string;
} {
  if (status === "match") {
    return { bg: "#dcfce7", color: "#15803d", label: "Match" };
  }
  if (status === "more") {
    return { bg: "#ffedd5", color: "#c2410c", label: "More" };
  }
  return { bg: "#fee2e2", color: "#dc2626", label: "Less" };
}
