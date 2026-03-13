import React, { useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "turnazione-web-app-v2";

const DAYS = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];
const ROTATING_GROUPS = ["G1", "G2", "G3", "G4", "G5", "G6"];
const SPECIAL_GROUPS = ["NOTTE FISSI", "JOLLY 1", "JOLLY 2", "NO FREDDO"];
const TWO_WEEK_SHIFT_PATTERN = ["NOTTE", "POMERIGGIO", "CENTRALE", "NOTTE", "MATTINA", "MATTINA"];
const JOLLY_PLACEHOLDER = "JOLLY";
const JOLLY_ALLOWED_SHIFTS = ["MATTINA", "CENTRALE", "POMERIGGIO"];
const MIN_HOURS_BETWEEN_WEEKS = 16;
const MAX_DAYS_BETWEEN_RESTS = 10;
const DEFAULT_SPESA_PER_OPERATOR = 25;
const DEFAULT_PIECES_PER_SPESA = 49;
const DEFAULT_FORECAST = {
  Dom: 260,
  Lun: 420,
  Mar: 420,
  Mer: 420,
  Gio: 420,
  Ven: 460,
  Sab: 520,
};

const GROUP_OPTIONS = {
  SECCO: [...ROTATING_GROUPS, "NOTTE FISSI", "JOLLY 1", "NO FREDDO"],
  FRESCO: [...ROTATING_GROUPS, "NOTTE FISSI", "JOLLY 2"],
};

const SHIFT_TEMPLATES = {
  40: {
    NOTTE: "00:00 - 06:40",
    CENTRALE: "10:00 - 16:40",
    MATTINA: "06:30 - 13:10",
    POMERIGGIO: "13:00 - 19:40",
  },
  37.5: {
    NOTTE: "00:00 - 06:15",
    CENTRALE: "10:00 - 16:15",
    MATTINA: "06:30 - 12:45",
    POMERIGGIO: "13:00 - 19:15",
  },
  33.3: {
    NOTTE: "00:00 - 06:40",
    CENTRALE: "10:00 - 16:40",
    MATTINA: "06:30 - 13:10",
    POMERIGGIO: "13:00 - 19:40",
  },
  31.3: {
    NOTTE: "00:00 - 06:15",
    CENTRALE: "10:00 - 16:15",
    MATTINA: "06:30 - 12:45",
    POMERIGGIO: "13:00 - 19:15",
  },
  26.4: {
    NOTTE: "00:00 - 06:40",
    CENTRALE: "10:00 - 16:40",
    MATTINA: "06:30 - 13:10",
    POMERIGGIO: "13:00 - 19:40",
  },
};

const NO_FREDDO_VARIANTS = [
  { value: "STANDARD", label: "No Freddo standard" },
  { value: "NOTTE_FISSA", label: "No Freddo fisso notte" },
  { value: "A_ROTATION", label: "No Freddo a rotazione" },
];

const INITIAL_EMPLOYEES = [
  { id: 1, name: "Operatore 1", hours: 40, isPartTime: false, contractRestDays: [], reparto: "SECCO", group: "G1", noFreddoMode: "STANDARD" },
  { id: 2, name: "Operatore 2", hours: 31.3, isPartTime: true, contractRestDays: ["Mar"], reparto: "SECCO", group: "NO FREDDO", noFreddoMode: "A_ROTATION" },
  { id: 3, name: "Operatore 3", hours: 40, isPartTime: false, contractRestDays: [], reparto: "FRESCO", group: "G3", noFreddoMode: "STANDARD" },
  { id: 4, name: "Operatore 4", hours: 26.4, isPartTime: true, contractRestDays: ["Gio", "Sab"], reparto: "FRESCO", group: "JOLLY 2", noFreddoMode: "STANDARD" },
];

function readSavedState() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function getShiftTime(hours, shiftCode) {
  if (shiftCode === "RIPOSO") return "Riposo";
  if (shiftCode === JOLLY_PLACEHOLDER) return "Da assegnare";
  const template = SHIFT_TEMPLATES[Number(hours)] || SHIFT_TEMPLATES[40];
  return template[shiftCode] || "-";
}

function parseTimeToMinutes(value) {
  const [hours, minutes] = String(value).split(":").map(Number);
  return hours * 60 + minutes;
}

function getShiftBounds(hours, shiftCode) {
  if (shiftCode === "RIPOSO" || shiftCode === JOLLY_PLACEHOLDER) return null;
  const timeRange = getShiftTime(hours, shiftCode);
  const [start, end] = String(timeRange).split(" - ");
  if (!start || !end) return null;
  return { start: parseTimeToMinutes(start), end: parseTimeToMinutes(end) };
}

function getHoursBetweenShifts(previousShift, nextShift) {
  if (!previousShift || !nextShift) return null;
  const previousBounds = getShiftBounds(previousShift.hours, previousShift.shiftCode);
  const nextBounds = getShiftBounds(nextShift.hours, nextShift.shiftCode);
  if (!previousBounds || !nextBounds) return null;
  let diffMinutes = 24 * 60 - previousBounds.end + nextBounds.start;
  if (diffMinutes < 0) diffMinutes += 24 * 60;
  return diffMinutes / 60;
}

function addDaysToIsoDate(isoDate, daysToAdd) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day + daysToAdd));
  return utcDate.toISOString().slice(0, 10);
}

function formatIsoDateLabel(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return utcDate.toLocaleDateString("it-IT", { weekday: "short", day: "2-digit", month: "2-digit" });
}

function getIsoWeekNumber(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
}

function getWeekDates(startDate) {
  return DAYS.map((day, index) => {
    const isoDate = addDaysToIsoDate(startDate, index);
    return { day, isoDate, label: formatIsoDateLabel(isoDate) };
  });
}

function getDayKeyFromLabel(label) {
  const raw = String(label).slice(0, 3).toLowerCase();
  const map = { dom: "Dom", lun: "Lun", mar: "Mar", mer: "Mer", gio: "Gio", ven: "Ven", sab: "Sab" };
  return map[raw] || "Dom";
}

function ceilSafe(value) {
  return Math.max(0, Math.ceil(Number(value) || 0));
}

function getOperationalTargets(spese, spesaPerOperator, piecesPerSpesa) {
  const safeSpesaPerOperator = Math.max(1, Number(spesaPerOperator) || 1);
  const safePieces = Math.max(1, Number(piecesPerSpesa) || 1);
  const totalDailyOperators = ceilSafe(spese / safeSpesaPerOperator);
  const nightOperators = ceilSafe((spese * 0.55) / safeSpesaPerOperator);
  const operatorsByNoon = ceilSafe((spese * 0.8) / safeSpesaPerOperator);
  const additionalByNoon = Math.max(0, operatorsByNoon - nightOperators);
  const remainingAfterNoon = Math.max(0, totalDailyOperators - operatorsByNoon);
  const mattinaOperators = ceilSafe(additionalByNoon * 0.7);
  const centraleOperators = Math.max(0, additionalByNoon - mattinaOperators);
  const pomeriggioOperators = remainingAfterNoon;

  return {
    totalDailyOperators,
    nightOperators,
    mattinaOperators,
    centraleOperators,
    pomeriggioOperators,
    targetPiecesNight: Math.round(spese * safePieces * 0.55),
    targetPiecesByNoon: Math.round(spese * safePieces * 0.8),
    targetPiecesBy1530: Math.round(spese * safePieces),
  };
}

function resolveJollyShift(deficits, isSunday) {
  if (deficits.MATTINA > 0) return "MATTINA";
  if (deficits.CENTRALE > 0) return "CENTRALE";
  if (!isSunday && deficits.POMERIGGIO > 0) return "POMERIGGIO";
  return "MATTINA";
}

function getJollyRotationOrder(blockIndex) {
  return JOLLY_ALLOWED_SHIFTS.map((_, index) => JOLLY_ALLOWED_SHIFTS[(index + blockIndex) % JOLLY_ALLOWED_SHIFTS.length]);
}

function getDayEntry(row, dayIndex) {
  return row?.week?.[dayIndex] || null;
}

function getRequiredByShift(targets, isSunday) {
  return {
    NOTTE: targets.nightOperators,
    MATTINA: targets.mattinaOperators,
    CENTRALE: targets.centraleOperators,
    POMERIGGIO: isSunday ? 0 : targets.pomeriggioOperators,
  };
}

function getWeekArea(reparto, employeeGroup, biWeekPhase) {
  if (employeeGroup === "NO FREDDO") return "NO FRESCO";
  if (biWeekPhase % 2 === 0) return reparto === "SECCO" ? "SECCO" : "FRESCO";
  return reparto === "SECCO" ? "FRESCO" : "SECCO";
}

function getEmployeeBaseShift(employee, rotationPhase) {
  const twoWeekCycleIndex = Math.floor(rotationPhase / 2) % ROTATING_GROUPS.length;
  if (ROTATING_GROUPS.includes(employee.group)) {
    const groupIdx = ROTATING_GROUPS.indexOf(employee.group);
    return TWO_WEEK_SHIFT_PATTERN[(groupIdx + twoWeekCycleIndex) % TWO_WEEK_SHIFT_PATTERN.length];
  }
  if (employee.group === "NOTTE FISSI") return "NOTTE";
  if (employee.group === "NO FREDDO") {
    if (employee.noFreddoMode === "NOTTE_FISSA") return "NOTTE";
    if (employee.noFreddoMode === "A_ROTATION") return TWO_WEEK_SHIFT_PATTERN[twoWeekCycleIndex % TWO_WEEK_SHIFT_PATTERN.length];
    return "MATTINA";
  }
  if (employee.group === "JOLLY 1" || employee.group === "JOLLY 2") return JOLLY_PLACEHOLDER;
  return "MATTINA";
}

function buildBaseRows(employees, startDate, rotationPhase) {
  const twoWeekCycleIndex = Math.floor(rotationPhase / 2) % ROTATING_GROUPS.length;
  const biWeekPhase = rotationPhase % 2;
  const weekDates = getWeekDates(startDate);

  return employees.map((employee) => {
    const baseShift = getEmployeeBaseShift(employee, rotationPhase);
    const assignedArea = getWeekArea(employee.reparto, employee.group, biWeekPhase);
    const week = weekDates.map((dateInfo) => {
      const shiftCode = employee.contractRestDays.includes(dateInfo.day) ? "RIPOSO" : baseShift;
      return {
        day: dateInfo.day,
        isoDate: dateInfo.isoDate,
        label: dateInfo.label,
        shiftCode,
        time: getShiftTime(employee.hours, shiftCode),
      };
    });

    const planningReparto = assignedArea === "NO FRESCO" ? "SECCO" : assignedArea;
    return { ...employee, startDate, baseShift, assignedArea, planningReparto, week, twoWeekCycleIndex, biWeekPhase };
  });
}

function buildJollyBlockAssignments(employees, startDate, rotationPhase, forecastByDay, spesaPerOperator, piecesPerSpesa) {
  const blockStartPhase = rotationPhase % 2 === 0 ? rotationPhase : rotationPhase - 1;
  const blockStartDate = rotationPhase % 2 === 0 ? startDate : addDaysToIsoDate(startDate, -7);
  const blockIndex = Math.floor(blockStartPhase / 2);
  const rotationOrder = getJollyRotationOrder(blockIndex);

  const weekRowsList = [
    buildBaseRows(employees, blockStartDate, blockStartPhase),
    buildBaseRows(employees, addDaysToIsoDate(blockStartDate, 7), blockStartPhase + 1),
  ];

  const deficitsTotal = { MATTINA: 0, CENTRALE: 0, POMERIGGIO: 0 };

  weekRowsList.forEach((weekRows) => {
    (weekRows[0]?.week || []).forEach((dayInfo, dayIndex) => {
      const dayKey = getDayKeyFromLabel(dayInfo.label);
      const forecastSpese = Number(forecastByDay[dayKey] || 0);
      const targets = getOperationalTargets(forecastSpese, spesaPerOperator, piecesPerSpesa);
      const requiredByShift = getRequiredByShift(targets, dayInfo.day === "Dom");

      const nonJollyActiveRows = weekRows.filter((row) => {
        const currentDay = getDayEntry(row, dayIndex);
        const isJolly = row.group === "JOLLY 1" || row.group === "JOLLY 2";
        return currentDay && currentDay.shiftCode !== "RIPOSO" && !isJolly;
      });

      const counts = {
        MATTINA: nonJollyActiveRows.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "MATTINA").length,
        CENTRALE: nonJollyActiveRows.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "CENTRALE").length,
        POMERIGGIO: nonJollyActiveRows.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "POMERIGGIO").length,
      };

      deficitsTotal.MATTINA += Math.max(0, requiredByShift.MATTINA - counts.MATTINA);
      deficitsTotal.CENTRALE += Math.max(0, requiredByShift.CENTRALE - counts.CENTRALE);
      deficitsTotal.POMERIGGIO += Math.max(0, requiredByShift.POMERIGGIO - counts.POMERIGGIO);
    });
  });

  const jollyEmployees = employees
    .filter((row) => row.group === "JOLLY 1" || row.group === "JOLLY 2")
    .sort((a, b) => `${a.group}-${a.name}-${a.id}`.localeCompare(`${b.group}-${b.name}-${b.id}`));

  const assignedCount = { MATTINA: 0, CENTRALE: 0, POMERIGGIO: 0 };
  const assignments = {};

  jollyEmployees.forEach((employee, employeeIndex) => {
    const rankedShifts = [...JOLLY_ALLOWED_SHIFTS].sort((a, b) => {
      const scoreA = deficitsTotal[a] - assignedCount[a];
      const scoreB = deficitsTotal[b] - assignedCount[b];
      if (scoreB !== scoreA) return scoreB - scoreA;
      const rotatedTieBreak = getJollyRotationOrder(blockIndex + employeeIndex);
      return rotatedTieBreak.indexOf(a) - rotatedTieBreak.indexOf(b);
    });

    const chosenShift = rankedShifts[0] || rotationOrder[employeeIndex % rotationOrder.length] || "MATTINA";
    assignments[employee.id] = chosenShift;
    assignedCount[chosenShift] += 1;
  });

  return assignments;
}

function createGapMap(previousSchedule) {
  const gapMap = {};
  previousSchedule.forEach((row) => {
    let gap = 0;
    const week = Array.isArray(row.week) ? row.week : [];
    for (let index = week.length - 1; index >= 0; index -= 1) {
      if (week[index]?.shiftCode === "RIPOSO") break;
      gap += 1;
    }
    gapMap[row.id] = gap;
  });
  return gapMap;
}

function buildDailyDepartmentDemand(rows, dayIndex, forecastSpese, spesaPerOperator, piecesPerSpesa) {
  const activeRows = rows.filter((row) => {
    const day = getDayEntry(row, dayIndex);
    return day && day.shiftCode !== "RIPOSO";
  });

  const repartoCounts = {
    SECCO: activeRows.filter((row) => row.planningReparto === "SECCO").length,
    FRESCO: activeRows.filter((row) => row.planningReparto === "FRESCO").length,
  };

  const totalActive = repartoCounts.SECCO + repartoCounts.FRESCO;
  const seccoShare = totalActive > 0 ? repartoCounts.SECCO / totalActive : 0.5;
  const repartoForecast = {
    SECCO: Math.round(forecastSpese * seccoShare),
    FRESCO: Math.max(0, forecastSpese - Math.round(forecastSpese * seccoShare)),
  };

  return {
    repartoCounts,
    repartoForecast,
    repartoTargets: {
      SECCO: getOperationalTargets(repartoForecast.SECCO, spesaPerOperator, piecesPerSpesa),
      FRESCO: getOperationalTargets(repartoForecast.FRESCO, spesaPerOperator, piecesPerSpesa),
    },
  };
}

function getNeedsSaturdayPreNightRest(row, nextRotationPhase) {
  return getEmployeeBaseShift(row, nextRotationPhase) === "NOTTE";
}

function assignOperationalRests(rows, rotationPhase, forecastByDay, spesaPerOperator, piecesPerSpesa, previousSchedule) {
  const workingRows = rows.map((row) => ({
    ...row,
    rotationPhaseBoundary: rotationPhase > 0 && rotationPhase % 2 === 0,
    week: Array.isArray(row.week) ? row.week.map((day) => ({ ...day })) : [],
  }));

  if (workingRows.length === 0) return workingRows;

  const previousGapMap = createGapMap(previousSchedule);
  const gapMap = Object.fromEntries(workingRows.map((row) => [row.id, previousGapMap[row.id] || 0]));
  const nextRotationPhase = rotationPhase + 1;
  const isBoundaryTransition = rotationPhase > 0 && rotationPhase % 2 === 0;

  const getWeeklyRestCount = (row) => (row.week || []).filter((day) => day.shiftCode === "RIPOSO").length;
  const canAssignOperationalRest = (row) => !row.isPartTime && getWeeklyRestCount(row) === 0;

  const getDeptDaySnapshot = (targetReparto, dayIndex, forecastSpese) => {
    const repartoRows = workingRows.filter((row) => row.planningReparto === targetReparto);
    const dailyDemand = buildDailyDepartmentDemand(workingRows, dayIndex, forecastSpese, spesaPerOperator, piecesPerSpesa);
    const repartoTargets = dailyDemand.repartoTargets[targetReparto];
    const requiredByShift = getRequiredByShift(repartoTargets, (workingRows[0]?.week || [])[dayIndex]?.day === "Dom");
    const counts = {
      NOTTE: repartoRows.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "NOTTE").length,
      MATTINA: repartoRows.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "MATTINA").length,
      CENTRALE: repartoRows.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "CENTRALE").length,
      POMERIGGIO: repartoRows.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "POMERIGGIO").length,
    };
    return { repartoRows, requiredByShift, counts };
  };

  const enforceBoundaryBridgeRest = () => {
    if (!isBoundaryTransition) return;
    workingRows.forEach((row) => {
      if (row.isPartTime) return;
      const previousRow = previousSchedule.find((p) => p.id === row.id);
      const previousLast = previousRow?.week?.[6];
      const nextFirst = row.week?.[0];
      if (!previousLast || !nextFirst) return;

      const hoursBetween = getHoursBetweenShifts(
        { hours: previousRow?.hours || row.hours, shiftCode: previousLast.shiftCode },
        { hours: row.hours, shiftCode: nextFirst.shiftCode }
      );

      if (hoursBetween === null || hoursBetween >= MIN_HOURS_BETWEEN_WEEKS) return;

      if (nextFirst.shiftCode !== "RIPOSO") {
        nextFirst.shiftCode = "RIPOSO";
        nextFirst.time = "Riposo";
        nextFirst.restReason = "Riposo ponte cambio blocco";
      }
    });
  };

  enforceBoundaryBridgeRest();

  (workingRows[0]?.week || []).forEach((dayInfo, dayIndex) => {
    const dayKey = getDayKeyFromLabel(dayInfo.label);
    const forecastSpese = Number(forecastByDay[dayKey] || 0);

    ["SECCO", "FRESCO"].forEach((targetReparto) => {
      const { repartoRows, requiredByShift, counts } = getDeptDaySnapshot(targetReparto, dayIndex, forecastSpese);
      const surplus = {
        NOTTE: Math.max(0, counts.NOTTE - requiredByShift.NOTTE),
        MATTINA: Math.max(0, counts.MATTINA - requiredByShift.MATTINA),
        CENTRALE: Math.max(0, counts.CENTRALE - requiredByShift.CENTRALE),
        POMERIGGIO: Math.max(0, counts.POMERIGGIO - requiredByShift.POMERIGGIO),
      };

      const prioritySort = (a, b, shift) => {
        const aGap = gapMap[a.id] || 0;
        const bGap = gapMap[b.id] || 0;
        const aSaturdayBridge = dayInfo.day === "Sab" && shift === "MATTINA" && getNeedsSaturdayPreNightRest(a, nextRotationPhase);
        const bSaturdayBridge = dayInfo.day === "Sab" && shift === "MATTINA" && getNeedsSaturdayPreNightRest(b, nextRotationPhase);
        if (aSaturdayBridge !== bSaturdayBridge) return aSaturdayBridge ? -1 : 1;
        const aNearLimit = aGap >= MAX_DAYS_BETWEEN_RESTS - 1;
        const bNearLimit = bGap >= MAX_DAYS_BETWEEN_RESTS - 1;
        if (aNearLimit !== bNearLimit) return aNearLimit ? -1 : 1;
        return bGap - aGap;
      };

      const assignByShift = (shift, reason) => {
        const candidates = repartoRows
          .filter((row) => getDayEntry(row, dayIndex)?.shiftCode === shift)
          .filter((row) => canAssignOperationalRest(row))
          .sort((a, b) => prioritySort(a, b, shift));

        candidates.forEach((row) => {
          const day = getDayEntry(row, dayIndex);
          if (!day || surplus[shift] <= 0) return;
          day.shiftCode = "RIPOSO";
          day.time = "Riposo";
          day.restReason = `${reason} · ${targetReparto}`;
          surplus[shift] -= 1;
        });
      };

      if (dayInfo.day === "Dom") assignByShift("POMERIGGIO", "Riposo domenicale da surplus pomeriggio");

      if (dayInfo.day === "Sab") {
        const saturdayBridgeCandidates = repartoRows
          .filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "MATTINA")
          .filter((row) => canAssignOperationalRest(row))
          .filter((row) => getNeedsSaturdayPreNightRest(row, nextRotationPhase))
          .sort((a, b) => prioritySort(a, b, "MATTINA"));

        saturdayBridgeCandidates.forEach((row) => {
          const day = getDayEntry(row, dayIndex);
          if (!day || surplus.MATTINA <= 0) return;
          day.shiftCode = "RIPOSO";
          day.time = "Riposo";
          day.restReason = `Riposo sabato pre-notte · ${targetReparto}`;
          surplus.MATTINA -= 1;
        });
      }

      assignByShift("NOTTE", "Riposo da surplus notte");
      assignByShift("MATTINA", "Riposo da surplus mattina");
      assignByShift("CENTRALE", "Riposo da surplus centrale");
      assignByShift("POMERIGGIO", "Riposo da surplus pomeriggio");
    });

    workingRows.forEach((row) => {
      const day = getDayEntry(row, dayIndex);
      if (!day) return;
      gapMap[row.id] = day.shiftCode === "RIPOSO" ? 0 : (gapMap[row.id] || 0) + 1;
    });
  });

  const chooseFallbackRestDay = (row) => {
    const candidates = (row.week || [])
      .map((day, dayIndex) => {
        if (!day || day.shiftCode === "RIPOSO") return null;
        const dayKey = getDayKeyFromLabel(day.label);
        const forecastSpese = Number(forecastByDay[dayKey] || 0);
        const { requiredByShift, counts } = getDeptDaySnapshot(row.planningReparto, dayIndex, forecastSpese);
        const currentShift = day.shiftCode;
        const marginAfterRest = (counts[currentShift] - 1) - requiredByShift[currentShift];
        const isSundayPomeriggio = day.day === "Dom" && currentShift === "POMERIGGIO";
        const isSaturdayBridge = day.day === "Sab" && currentShift === "MATTINA" && getNeedsSaturdayPreNightRest(row, nextRotationPhase);
        return { dayIndex, score: marginAfterRest, isSundayPomeriggio, isSaturdayBridge };
      })
      .filter(Boolean)
      .sort((a, b) => {
        if (a.isSundayPomeriggio !== b.isSundayPomeriggio) return a.isSundayPomeriggio ? -1 : 1;
        if (a.isSaturdayBridge !== b.isSaturdayBridge) return a.isSaturdayBridge ? -1 : 1;
        return b.score - a.score;
      });

    return candidates[0]?.dayIndex ?? null;
  };

  workingRows
    .filter((row) => !row.isPartTime && getWeeklyRestCount(row) === 0)
    .forEach((row) => {
      const fallbackDayIndex = chooseFallbackRestDay(row);
      if (fallbackDayIndex === null) return;
      const day = getDayEntry(row, fallbackDayIndex);
      if (!day || day.shiftCode === "RIPOSO") return;
      day.shiftCode = "RIPOSO";
      day.time = "Riposo";
      day.restReason = `Riposo forzato vincolo 1 riposo · ${row.planningReparto}`;
    });

  return workingRows;
}

function resolveJollyAssignments(rows, startDate, rotationPhase, forecastByDay, spesaPerOperator, piecesPerSpesa) {
  const resolvedRows = rows.map((row) => ({ ...row, week: row.week.map((day) => ({ ...day })) }));
  const jollyAssignments = buildJollyBlockAssignments(resolvedRows, startDate, rotationPhase, forecastByDay, spesaPerOperator, piecesPerSpesa);

  resolvedRows.forEach((row) => {
    const isJolly = row.group === "JOLLY 1" || row.group === "JOLLY 2";
    if (!isJolly) return;
    const assignedShift = jollyAssignments[row.id] || "MATTINA";
    row.week.forEach((day) => {
      if (day.shiftCode === "RIPOSO") return;
      day.shiftCode = assignedShift;
      day.time = getShiftTime(row.hours, assignedShift);
    });
  });

  return resolvedRows;
}

function generateSchedule(employees, startDate, rotationPhase, forecastByDay, spesaPerOperator, piecesPerSpesa, previousSchedule = []) {
  const baseRows = buildBaseRows(employees, startDate, rotationPhase);
  const withJolly = resolveJollyAssignments(baseRows, startDate, rotationPhase, forecastByDay, spesaPerOperator, piecesPerSpesa);
  return assignOperationalRests(withJolly, rotationPhase, forecastByDay, spesaPerOperator, piecesPerSpesa, previousSchedule);
}

function buildPlanningAlerts(schedule, previousSchedule) {
  const notes = [];
  const previousMap = new Map(previousSchedule.map((row) => [row.id, row]));
  schedule.forEach((row) => {
    const previousRow = previousMap.get(row.id);
    const previousWeek = previousRow?.week || [];
    let previousTrailingGap = 0;
    for (let index = previousWeek.length - 1; index >= 0; index -= 1) {
      if (previousWeek[index].shiftCode === "RIPOSO") break;
      previousTrailingGap += 1;
    }

    const weeklyRestCount = row.week.filter((day) => day.shiftCode === "RIPOSO").length;
    if (!row.isPartTime && weeklyRestCount !== 1) {
      notes.push(`${row.name}: il full-time deve avere esattamente 1 riposo settimanale (attuali: ${weeklyRestCount}).`);
    }

    const trailing = previousTrailingGap + row.week.findIndex((day) => day.shiftCode === "RIPOSO");
    const { maxGap } = getLongestGapBetweenRests(row.week, previousTrailingGap);
    if (maxGap > MAX_DAYS_BETWEEN_RESTS) {
      notes.push(`${row.name}: superato il limite di ${MAX_DAYS_BETWEEN_RESTS} giorni tra un riposo e l'altro.`);
    }

    if (previousRow) {
      const previousLastDay = previousRow.week[6];
      const nextFirstDay = row.week[0];
      const isBoundaryTransition = row.rotationPhaseBoundary === true;
      const hoursBetweenWeeks = getHoursBetweenShifts(
        previousLastDay ? { hours: previousRow.hours, shiftCode: previousLastDay.shiftCode } : null,
        nextFirstDay ? { hours: row.hours, shiftCode: nextFirstDay.shiftCode } : null
      );
      if (isBoundaryTransition && hoursBetweenWeeks !== null && hoursBetweenWeeks < MIN_HOURS_BETWEEN_WEEKS) {
        notes.push(`${row.name}: stacco insufficiente nel cambio blocco (${hoursBetweenWeeks.toFixed(1)}h).`);
      }
    }
  });
  return notes;
}

function buildOperationalSummary(schedule, forecastByDay, spesaPerOperator, piecesPerSpesa) {
  const weekDates = schedule[0]?.week || [];
  return weekDates.map((dayInfo, dayIndex) => {
    const dayKey = getDayKeyFromLabel(dayInfo.label);
    const forecastSpese = Number(forecastByDay[dayKey] || 0);
    const dailyDemand = buildDailyDepartmentDemand(schedule, dayIndex, forecastSpese, spesaPerOperator, piecesPerSpesa);
    const totalTargets = getOperationalTargets(forecastSpese, spesaPerOperator, piecesPerSpesa);
    const requiredByShift = getRequiredByShift(totalTargets, dayInfo.day === "Dom");

    const scheduledCounts = {
      NOTTE: schedule.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "NOTTE").length,
      MATTINA: schedule.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "MATTINA").length,
      CENTRALE: schedule.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "CENTRALE").length,
      POMERIGGIO: schedule.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "POMERIGGIO").length,
      RIPOSO: schedule.filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "RIPOSO").length,
    };

    const restsAssigned = schedule
      .filter((row) => getDayEntry(row, dayIndex)?.shiftCode === "RIPOSO" && getDayEntry(row, dayIndex)?.restReason)
      .map((row) => ({ name: row.name, reason: getDayEntry(row, dayIndex)?.restReason || "" }));

    const baseCoverageBeforeOperationalRests = {
      NOTTE: scheduledCounts.NOTTE + restsAssigned.filter((item) => item.reason.toLowerCase().includes("notte")).length,
      MATTINA: scheduledCounts.MATTINA + restsAssigned.filter((item) => item.reason.toLowerCase().includes("mattina")).length,
      CENTRALE: scheduledCounts.CENTRALE + restsAssigned.filter((item) => item.reason.toLowerCase().includes("centrale")).length,
      POMERIGGIO: scheduledCounts.POMERIGGIO + restsAssigned.filter((item) => item.reason.toLowerCase().includes("pomeriggio") || item.reason.toLowerCase().includes("domenicale")).length,
    };

    return {
      dayInfo,
      forecastSpese,
      requiredByShift,
      scheduledCounts,
      baseCoverageBeforeOperationalRests,
      restsAssigned,
      repartoDemand: dailyDemand,
      pieces: {
        total: forecastSpese * Number(piecesPerSpesa || 0),
        nightTarget: totalTargets.targetPiecesNight,
        byNoonTarget: totalTargets.targetPiecesByNoon,
        by1530Target: totalTargets.targetPiecesBy1530,
      },
      gaps: {
        NOTTE: scheduledCounts.NOTTE - requiredByShift.NOTTE,
        MATTINA: scheduledCounts.MATTINA - requiredByShift.MATTINA,
        CENTRALE: scheduledCounts.CENTRALE - requiredByShift.CENTRALE,
        POMERIGGIO: scheduledCounts.POMERIGGIO - requiredByShift.POMERIGGIO,
      },
    };
  });
}

function Card({ title, children, right }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 16, boxShadow: "0 1px 2px rgba(0,0,0,0.04)" }}>
      {title ? (
        <div style={{ padding: 16, borderBottom: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
          <strong>{title}</strong>
          {right}
        </div>
      ) : null}
      <div style={{ padding: 16 }}>{children}</div>
    </div>
  );
}

function Btn({ children, onClick, disabled = false, primary = false, type = "button" }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: "10px 14px",
        borderRadius: 10,
        border: primary ? "1px solid #0f172a" : "1px solid #cbd5e1",
        background: disabled ? "#f8fafc" : primary ? "#0f172a" : "#fff",
        color: disabled ? "#94a3b8" : primary ? "#fff" : "#0f172a",
        cursor: disabled ? "not-allowed" : "pointer",
      }}
    >
      {children}
    </button>
  );
}

function Field({ label, children }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <label style={{ fontSize: 14, fontWeight: 600 }}>{label}</label>
      {children}
    </div>
  );
}

function TextInput(props) {
  return <input {...props} style={{ width: "100%", border: "1px solid #cbd5e1", borderRadius: 10, padding: "10px 12px", ...props.style }} />;
}

function SelectInput({ value, onChange, options }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} style={{ width: "100%", border: "1px solid #cbd5e1", borderRadius: 10, padding: "10px 12px", background: "#fff" }}>
      {options.map((opt) => (
        <option key={String(opt.value)} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

function Badge({ children }) {
  return <span style={{ display: "inline-block", padding: "4px 8px", borderRadius: 999, background: "#f1f5f9", border: "1px solid #e2e8f0", fontSize: 12 }}>{children}</span>;
}

function Notice({ children }) {
  return <div style={{ border: "1px solid #cbd5e1", background: "#f8fafc", borderRadius: 12, padding: 12, fontSize: 14 }}>{children}</div>;
}

function DayCheckboxGroup({ selectedDays, onChange, single = false }) {
  const toggleDay = (day) => {
    if (selectedDays.includes(day)) onChange(selectedDays.filter((d) => d !== day));
    else onChange(single ? [day] : [...selectedDays, day]);
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(90px, 1fr))", gap: 8 }}>
      {DAYS.map((day) => (
        <label key={day} style={{ display: "flex", gap: 8, alignItems: "center", border: "1px solid #e2e8f0", borderRadius: 10, padding: 8 }}>
          <input type="checkbox" checked={selectedDays.includes(day)} onChange={() => toggleDay(day)} />
          <span style={{ fontSize: 14 }}>{day}</span>
        </label>
      ))}
    </div>
  );
}

export default function TurnazioneWebApp() {
  const fileInputId = "import-turnazione-json";
  const [activeTab, setActiveTab] = useState("anagrafica");
  const [employees, setEmployees] = useState(INITIAL_EMPLOYEES);
  const [name, setName] = useState("");
  const [hours, setHours] = useState("40");
  const [isPartTime, setIsPartTime] = useState(false);
  const [contractRestDays, setContractRestDays] = useState([]);
  const [reparto, setReparto] = useState("SECCO");
  const [group, setGroup] = useState("G1");
  const [noFreddoMode, setNoFreddoMode] = useState("STANDARD");
  const [editingEmployeeId, setEditingEmployeeId] = useState(null);
  const [startDate, setStartDate] = useState("2026-03-15");
  const [rotationPhase, setRotationPhase] = useState(0);
  const [spesaPerOperator, setSpesaPerOperator] = useState(String(DEFAULT_SPESA_PER_OPERATOR));
  const [piecesPerSpesa, setPiecesPerSpesa] = useState(String(DEFAULT_PIECES_PER_SPESA));
  const [forecastByDay, setForecastByDay] = useState({ ...DEFAULT_FORECAST });
  const [isLoaded, setIsLoaded] = useState(false);
  const [backupJson, setBackupJson] = useState("");
  const [backupMessage, setBackupMessage] = useState("");
  const [weekExportText, setWeekExportText] = useState("");

  useEffect(() => {
    const saved = readSavedState();
    if (saved) {
      const normalizedEmployees = (saved.employees || INITIAL_EMPLOYEES).map((employee) => ({
        ...employee,
        contractRestDays: employee.isPartTime ? (employee.contractRestDays || []) : [],
        noFreddoMode: employee.noFreddoMode || "STANDARD",
      }));
      setEmployees(normalizedEmployees);
      setStartDate(saved.startDate || "2026-03-15");
      setRotationPhase(saved.rotationPhase || 0);
      setSpesaPerOperator(String(saved.spesaPerOperator || DEFAULT_SPESA_PER_OPERATOR));
      setPiecesPerSpesa(String(saved.piecesPerSpesa || DEFAULT_PIECES_PER_SPESA));
      setForecastByDay(saved.forecastByDay || DEFAULT_FORECAST);
    }
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    if (!isLoaded || typeof window === "undefined") return;
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        employees,
        startDate,
        rotationPhase,
        spesaPerOperator: Number(spesaPerOperator || 0),
        piecesPerSpesa: Number(piecesPerSpesa || 0),
        forecastByDay,
      })
    );
  }, [employees, startDate, rotationPhase, spesaPerOperator, piecesPerSpesa, forecastByDay, isLoaded]);

  const availableGroups = useMemo(() => GROUP_OPTIONS[reparto] || [], [reparto]);

  const previousSchedule = useMemo(() => {
    const previousStartDate = addDaysToIsoDate(startDate, -7);
    const previousRotationPhase = Math.max(0, rotationPhase - 1);
    return generateSchedule(
      employees,
      previousStartDate,
      previousRotationPhase,
      forecastByDay,
      Number(spesaPerOperator || 0),
      Number(piecesPerSpesa || 0),
      []
    );
  }, [employees, startDate, rotationPhase, forecastByDay, spesaPerOperator, piecesPerSpesa]);

  const schedule = useMemo(() => {
    return generateSchedule(
      employees,
      startDate,
      rotationPhase,
      forecastByDay,
      Number(spesaPerOperator || 0),
      Number(piecesPerSpesa || 0),
      previousSchedule
    );
  }, [employees, startDate, rotationPhase, forecastByDay, spesaPerOperator, piecesPerSpesa, previousSchedule]);

  const alerts = useMemo(() => {
    const notes = [];
    if (employees.filter((e) => e.reparto === "SECCO" && ROTATING_GROUPS.includes(e.group)).length < 6) notes.push("Nel reparto Secco i 6 gruppi ruotanti non sono ancora coperti completamente.");
    if (employees.filter((e) => e.reparto === "FRESCO" && ROTATING_GROUPS.includes(e.group)).length < 6) notes.push("Nel reparto Fresco i 6 gruppi ruotanti non sono ancora coperti completamente.");
    if (employees.some((e) => e.isPartTime && e.contractRestDays.length === 0)) notes.push("Ci sono part-time senza riposi contrattuali impostati.");
    if (employees.some((e) => e.reparto === "FRESCO" && e.group === "NO FREDDO")) notes.push("Il gruppo NO FREDDO non è previsto nel reparto Fresco.");
    return notes;
  }, [employees]);

  const planningAlerts = useMemo(() => buildPlanningAlerts(schedule, previousSchedule), [schedule, previousSchedule]);
  const operationalSummary = useMemo(
    () => buildOperationalSummary(schedule, forecastByDay, Number(spesaPerOperator || 0), Number(piecesPerSpesa || 0)),
    [schedule, forecastByDay, spesaPerOperator, piecesPerSpesa]
  );

  const handleRepartoChange = (value) => {
    setReparto(value);
    setGroup(GROUP_OPTIONS[value][0]);
  };

  const handlePartTimeChange = (checked) => {
    const value = Boolean(checked);
    setIsPartTime(value);
    if (!value) {
      setContractRestDays([]);
      setHours("40");
    } else if (hours === "40") {
      setHours("31.3");
    }
  };

  const resetForm = () => {
    setName("");
    setHours("40");
    setIsPartTime(false);
    setContractRestDays([]);
    setReparto("SECCO");
    setGroup("G1");
    setNoFreddoMode("STANDARD");
    setEditingEmployeeId(null);
  };

  const addEmployee = () => {
    if (!name.trim()) return;
    const employeePayload = {
      name: name.trim(),
      hours: Number(hours),
      isPartTime,
      contractRestDays: isPartTime ? contractRestDays : [],
      reparto,
      group,
      noFreddoMode,
    };

    if (editingEmployeeId !== null) {
      setEmployees((prev) => prev.map((employee) => employee.id === editingEmployeeId ? { ...employee, ...employeePayload } : employee));
      resetForm();
      return;
    }

    setEmployees((prev) => [...prev, { id: Date.now(), ...employeePayload }]);
    resetForm();
  };

  const editEmployee = (employee) => {
    setEditingEmployeeId(employee.id);
    setName(employee.name);
    setHours(String(employee.hours));
    setIsPartTime(Boolean(employee.isPartTime));
    setContractRestDays(employee.contractRestDays || []);
    setReparto(employee.reparto);
    setGroup(employee.group);
    setNoFreddoMode(employee.noFreddoMode || "STANDARD");
  };

  const goPreviousWeek = () => {
    setRotationPhase((v) => Math.max(0, v - 1));
    setStartDate((prev) => addDaysToIsoDate(prev, -7));
  };

  const goNextWeek = () => {
    setRotationPhase((v) => v + 1);
    setStartDate((prev) => addDaysToIsoDate(prev, 7));
  };

  const updateForecast = (day, value) => setForecastByDay((prev) => ({ ...prev, [day]: Number(value || 0) }));
  const removeEmployee = (id) => {
    setEmployees((prev) => prev.filter((e) => e.id !== id));
    if (editingEmployeeId === id) resetForm();
  };

  const buildWeeklyCsv = () => {
    const headers = ["Dipendente", "Reparto settimana", ...((schedule[0]?.week || []).map((d) => d.label))];
    const rows = schedule.map((row) => [
      row.name,
      row.planningReparto,
      ...row.week.map((d) => (d.shiftCode === "RIPOSO" ? "R" : d.time)),
    ]);

    const escapeCsv = (value) => {
      const text = String(value ?? "");
      if (text.includes(";") || text.includes('"') || text.includes(String.fromCharCode(10))) {
        return `"${text.replace(/"/g, '""')}"`;
      }
      return text;
    };

    return [headers, ...rows].map((row) => row.map(escapeCsv).join(";")).join(String.fromCharCode(10));
  };

  const exportPlanningCsv = () => {
    try {
      const csv = buildWeeklyCsv();
      setWeekExportText(csv);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `turnazione-settimanale-${startDate.replaceAll("-", "")}.csv`;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        link.remove();
        URL.revokeObjectURL(url);
      }, 100);
      setBackupMessage("Export CSV settimanale completato.");
    } catch (error) {
      console.error("Errore export CSV", error);
      setBackupMessage("Esportazione CSV non riuscita. Usa il riquadro di testo sotto.");
    }
  };

  const exportOperationalExcel = () => {
    try {
      const rows = operationalSummary.map((r) => ({
        Data: r.dayInfo.label,
        Spese: r.forecastSpese,
        "Target Notte": r.requiredByShift.NOTTE,
        "Target Mattina": r.requiredByShift.MATTINA,
        "Target Centrale": r.requiredByShift.CENTRALE,
        "Target Pomeriggio": r.requiredByShift.POMERIGGIO,
        "Schedulati Notte": r.scheduledCounts.NOTTE,
        "Schedulati Mattina": r.scheduledCounts.MATTINA,
        "Schedulati Centrale": r.scheduledCounts.CENTRALE,
        "Schedulati Pomeriggio": r.scheduledCounts.POMERIGGIO,
        Riposi: r.scheduledCounts.RIPOSO,
        "Gap Notte": r.gaps.NOTTE,
        "Gap Mattina": r.gaps.MATTINA,
        "Gap Centrale": r.gaps.CENTRALE,
        "Gap Pomeriggio": r.gaps.POMERIGGIO,
        "Target pezzi notte": r.pieces.nightTarget,
        "Target pezzi 12": r.pieces.byNoonTarget,
        "Target pezzi 15:30": r.pieces.by1530Target,
      }));
      const workbookXml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles><Style ss:ID="Header"><Font ss:Bold="1"/></Style></Styles>
 ${makeWorksheetXml("Panoramica", rows)}
</Workbook>`;
      const blob = new Blob([workbookXml], { type: "application/vnd.ms-excel;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `panoramica-operativa-${startDate.replaceAll("-", "")}.xls`;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        link.remove();
        URL.revokeObjectURL(url);
      }, 100);
      setBackupMessage("Export panoramica operativa completato.");
    } catch (error) {
      console.error("Errore export panoramica", error);
      setBackupMessage("Export panoramica non riuscito.");
    }
  };

  const makeWorksheetXml = (sheetName, rows) => {
    const escapeXml = (value) => String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");

    const safeRows = rows.length ? rows : [{ Messaggio: `Nessun dato disponibile per ${sheetName}` }];
    const headers = Array.from(
      safeRows.reduce((set, row) => {
        Object.keys(row).forEach((key) => set.add(key));
        return set;
      }, new Set())
    );

    const headerXml = headers.map((header) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(header)}</Data></Cell>`).join("");
    const rowsXml = safeRows.map((row) => `<Row>${headers.map((header) => `<Cell><Data ss:Type="String">${escapeXml(row[header] ?? "")}</Data></Cell>`).join("")}</Row>`).join("");
    return `<Worksheet ss:Name="${escapeXml(sheetName)}"><Table><Row>${headerXml}</Row>${rowsXml}</Table></Worksheet>`;
  };

  const exportJson = async () => {
    try {
      const data = {
        employees,
        startDate,
        rotationPhase,
        forecastByDay,
        spesaPerOperator: Number(spesaPerOperator || 0),
        piecesPerSpesa: Number(piecesPerSpesa || 0),
        schedule,
      };
      const json = JSON.stringify(data, null, 2);
      setBackupJson(json);
      const blob = new Blob([json], { type: "application/json" });
      const fileName = "turnazione-backup.json";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        link.remove();
        URL.revokeObjectURL(url);
      }, 100);
      setBackupMessage("Tentativo di download eseguito.");
    } catch (err) {
      console.error("Errore export", err);
      setBackupMessage("Download non riuscito. Usa Copia backup JSON qui sotto.");
    }
  };

  const copyBackupJson = async () => {
    try {
      const json = backupJson || JSON.stringify({ employees, startDate, rotationPhase, forecastByDay, spesaPerOperator: Number(spesaPerOperator || 0), piecesPerSpesa: Number(piecesPerSpesa || 0), schedule }, null, 2);
      setBackupJson(json);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
        setBackupMessage("Backup JSON copiato negli appunti.");
      } else {
        setBackupMessage("Clipboard non disponibile. Copia il testo manualmente dal riquadro.");
      }
    } catch {
      setBackupMessage("Copia non riuscita. Seleziona il testo del backup e copialo manualmente.");
    }
  };

  const importJson = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (Array.isArray(data.employees)) {
        setEmployees(data.employees.map((employee) => ({
          ...employee,
          contractRestDays: employee.isPartTime ? (employee.contractRestDays || []) : [],
          noFreddoMode: employee.noFreddoMode || "STANDARD",
        })));
      }
      if (typeof data.startDate === "string") setStartDate(data.startDate);
      if (typeof data.rotationPhase === "number") setRotationPhase(data.rotationPhase);
      if (data.forecastByDay && typeof data.forecastByDay === "object") setForecastByDay({ ...DEFAULT_FORECAST, ...data.forecastByDay });
      if (data.spesaPerOperator !== undefined) setSpesaPerOperator(String(data.spesaPerOperator));
      if (data.piecesPerSpesa !== undefined) setPiecesPerSpesa(String(data.piecesPerSpesa));
      setBackupMessage("Importazione completata.");
    } catch (error) {
      console.error("Errore durante l'importazione dati", error);
      setBackupMessage("Importazione non riuscita: file JSON non valido.");
    } finally {
      event.target.value = "";
    }
  };

  const seccoEmployees = employees.filter((e) => e.reparto === "SECCO");
  const frescoEmployees = employees.filter((e) => e.reparto === "FRESCO");
  const dateRangeLabel = schedule[0]?.week?.length ? `${schedule[0].week[0].label} → ${schedule[0].week[schedule[0].week.length - 1].label}` : "";
  const activeCalendarWeek = getIsoWeekNumber(startDate);

  const planningDailySummary = useMemo(() => {
    if (!schedule || schedule.length === 0 || !schedule[0]?.week) return { SECCO: {}, FRESCO: {} };
    const days = schedule[0].week.map((d) => d.day);
    const initDay = () => ({ NOTTE: 0, MATTINA: 0, CENTRALE: 0, POMERIGGIO: 0, RIPOSO: 0 });
    const summary = { SECCO: {}, FRESCO: {} };
    days.forEach((d) => {
      summary.SECCO[d] = initDay();
      summary.FRESCO[d] = initDay();
    });
    schedule.forEach((row) => {
      const reparto = row.planningReparto === "FRESCO" ? "FRESCO" : "SECCO";
      (row.week || []).forEach((day) => {
        if (summary[reparto] && summary[reparto][day.day] && summary[reparto][day.day][day.shiftCode] !== undefined) {
          summary[reparto][day.day][day.shiftCode] += 1;
        }
      });
    });
    return summary;
  }, [schedule]);

  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", padding: 24, color: "#0f172a", fontFamily: "Arial, sans-serif" }}>
      <div style={{ maxWidth: 1280, margin: "0 auto", display: "grid", gap: 24 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 32 }}>Gestione Turnazione Dipendenti</h1>
            <p style={{ margin: "6px 0 0 0", color: "#475569" }}>Progetto React pronto per Vercel / GitHub.</p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Btn onClick={goPreviousWeek}>Indietro di 1 settimana</Btn>
            <Btn onClick={goNextWeek}>Avanza settimana</Btn>
            <Btn disabled>Salvataggio automatico</Btn>
            <input id={fileInputId} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={importJson} />
            <Btn onClick={() => document.getElementById(fileInputId)?.click()}>Importa dati</Btn>
            <Btn primary onClick={exportJson}>Esporta dati</Btn>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          <Card><div><div style={{ fontSize: 28, fontWeight: 700 }}>{employees.length}</div><div style={{ color: "#475569" }}>Dipendenti</div></div></Card>
          <Card><div><div style={{ fontSize: 28, fontWeight: 700 }}>2</div><div style={{ color: "#475569" }}>Reparti speculari</div></div></Card>
          <Card><div><div style={{ fontSize: 28, fontWeight: 700 }}>W{activeCalendarWeek}</div><div style={{ color: "#475569" }}>Settimana attiva</div><div style={{ fontSize: 12, color: "#64748b" }}>{dateRangeLabel}</div></div></Card>
          <Card><div><div style={{ fontSize: 28, fontWeight: 700 }}>{alerts.length + planningAlerts.length}</div><div style={{ color: "#475569" }}>Controlli</div></div></Card>
        </div>

        <Card title="Navigazione">
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Btn onClick={() => setActiveTab("anagrafica")} primary={activeTab === "anagrafica"}>Anagrafica</Btn>
            <Btn onClick={() => setActiveTab("pianificazione")} primary={activeTab === "pianificazione"}>Pianificazione</Btn>
            <Btn onClick={() => setActiveTab("operativita")} primary={activeTab === "operativita"}>Operatività</Btn>
            <Btn onClick={() => setActiveTab("regole")} primary={activeTab === "regole"}>Regole</Btn>
          </div>
        </Card>

        {activeTab === "anagrafica" && (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(320px, 420px) 1fr", gap: 16 }}>
            <Card title="Aggiungi dipendente">
              <div style={{ display: "grid", gap: 14 }}>
                <Field label="Nome"><TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Es. Mario Rossi" /></Field>
                <Field label="Reparto"><SelectInput value={reparto} onChange={handleRepartoChange} options={[{ value: "SECCO", label: "Secco" }, { value: "FRESCO", label: "Fresco" }]} /></Field>
                <label style={{ display: "flex", gap: 8, alignItems: "center", border: "1px solid #e2e8f0", borderRadius: 10, padding: 10 }}><input type="checkbox" checked={isPartTime} onChange={(e) => handlePartTimeChange(e.target.checked)} />Dipendente part-time</label>
                <Field label="Monte ore">
                  <SelectInput
                    value={hours}
                    onChange={setHours}
                    options={[
                      ...(!isPartTime ? [{ value: "40", label: "40" }] : []),
                      { value: "37.5", label: "37,5" },
                      { value: "33.3", label: "33,3" },
                      { value: "31.3", label: "31,3" },
                      { value: "26.4", label: "26,4" },
                    ]}
                  />
                </Field>
                {isPartTime ? <Field label="Riposi da contratto"><DayCheckboxGroup selectedDays={contractRestDays} onChange={setContractRestDays} /></Field> : null}
                <Field label="Gruppo di appartenenza"><SelectInput value={group} onChange={setGroup} options={availableGroups.map((g) => ({ value: g, label: g }))} /></Field>
                {group === "NO FREDDO" ? <Field label="Particolarità No Freddo"><SelectInput value={noFreddoMode} onChange={setNoFreddoMode} options={NO_FREDDO_VARIANTS} /></Field> : null}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Btn primary onClick={addEmployee}>{editingEmployeeId !== null ? "Salva modifica" : "Inserisci"}</Btn>
                  {editingEmployeeId !== null ? <Btn onClick={resetForm}>Annulla modifica</Btn> : null}
                </div>
              </div>
            </Card>

            <div style={{ display: "grid", gap: 16 }}>
              <Card title="Riepilogo reparti">
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
                  <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 12 }}><strong>Reparto Secco</strong><div style={{ marginTop: 8, color: "#475569" }}>6 gruppi ruotanti + Notte Fissi + Jolly 1 + No Freddo</div><div style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>{GROUP_OPTIONS.SECCO.map((g) => <Badge key={g}>{g}</Badge>)}</div></div>
                  <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 12 }}><strong>Reparto Fresco</strong><div style={{ marginTop: 8, color: "#475569" }}>6 gruppi ruotanti + Notte Fissi + Jolly 2</div><div style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>{GROUP_OPTIONS.FRESCO.map((g) => <Badge key={g}>{g}</Badge>)}</div></div>
                </div>
              </Card>

              <Card title="Elenco dipendenti">
                <div style={{ display: "grid", gap: 18 }}>
                  <div>
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>Secco ({seccoEmployees.length})</div>
                    <div style={{ display: "grid", gap: 8 }}>
                      {seccoEmployees.length === 0 ? <Notice>Nessun dipendente inserito.</Notice> : seccoEmployees.map((employee) => (
                        <div key={employee.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", border: "1px solid #e2e8f0", borderRadius: 12, padding: 12 }}>
                          <div>
                            <div style={{ fontWeight: 700 }}>{employee.name}</div>
                            <div style={{ color: "#475569", fontSize: 14 }}>{employee.hours} ore · {employee.isPartTime ? "Part-time" : "Full-time"}</div>
                            {employee.isPartTime && employee.contractRestDays.length > 0 ? <div style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>Riposi contratto: {employee.contractRestDays.join(", ")}</div> : null}
                          </div>
                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <Badge>{employee.group}{employee.group === "NO FREDDO" ? ` · ${employee.noFreddoMode || "STANDARD"}` : ""}</Badge>
                            <Btn onClick={() => editEmployee(employee)}>Modifica</Btn>
                            <Btn onClick={() => removeEmployee(employee.id)}>Elimina</Btn>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>Fresco ({frescoEmployees.length})</div>
                    <div style={{ display: "grid", gap: 8 }}>
                      {frescoEmployees.length === 0 ? <Notice>Nessun dipendente inserito.</Notice> : frescoEmployees.map((employee) => (
                        <div key={employee.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", border: "1px solid #e2e8f0", borderRadius: 12, padding: 12 }}>
                          <div>
                            <div style={{ fontWeight: 700 }}>{employee.name}</div>
                            <div style={{ color: "#475569", fontSize: 14 }}>{employee.hours} ore · {employee.isPartTime ? "Part-time" : "Full-time"}</div>
                            {employee.isPartTime && employee.contractRestDays.length > 0 ? <div style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>Riposi contratto: {employee.contractRestDays.join(", ")}</div> : null}
                          </div>
                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <Badge>{employee.group}{employee.group === "NO FREDDO" ? ` · ${employee.noFreddoMode || "STANDARD"}` : ""}</Badge>
                            <Btn onClick={() => editEmployee(employee)}>Modifica</Btn>
                            <Btn onClick={() => removeEmployee(employee.id)}>Elimina</Btn>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        )}

        {activeTab === "pianificazione" && (
          <Card title="Pianificazione settimanale" right={<Btn onClick={exportPlanningCsv}>Esporta CSV</Btn>}>
            <div style={{ display: "grid", gap: 16 }}>
              <div style={{ maxWidth: 260 }}><Field label="Data inizio settimana"><TextInput type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field></div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
                {[
                  { key: "SECCO", label: "Riepilogo Secco" },
                  { key: "FRESCO", label: "Riepilogo Fresco" },
                ].map((item) => (
                  <Card key={item.key} title={item.label}>
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse", tableLayout: "fixed" }}>
                        <thead>
                          <tr>
                            <th style={{ textAlign: "left", padding: "6px 8px" }}>Giorno</th>
                            <th style={{ textAlign: "center", padding: "6px 8px" }}>Notte</th>
                            <th style={{ textAlign: "center", padding: "6px 8px" }}>Mattina</th>
                            <th style={{ textAlign: "center", padding: "6px 8px" }}>Centrale</th>
                            <th style={{ textAlign: "center", padding: "6px 8px" }}>Pomeriggio</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(planningDailySummary[item.key] || {}).map(([day, v]) => (
                            <tr key={day}>
                              <td style={{ padding: "6px 8px" }}>{day}</td>
                              <td style={{ textAlign: "center", padding: "6px 8px", fontWeight: 600 }}>{v.NOTTE}</td>
                              <td style={{ textAlign: "center", padding: "6px 8px", fontWeight: 600 }}>{v.MATTINA}</td>
                              <td style={{ textAlign: "center", padding: "6px 8px", fontWeight: 600 }}>{v.CENTRALE}</td>
                              <td style={{ textAlign: "center", padding: "6px 8px", fontWeight: 600 }}>{v.POMERIGGIO}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                ))}
              </div>

              <div style={{ overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: 12 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                  <thead style={{ background: "#f1f5f9" }}>
                    <tr>
                      <th style={thStyle}>Dipendente</th>
                      <th style={thStyle}>Reparto settimana</th>
                      {schedule[0]?.week.map((dayInfo) => <th key={dayInfo.isoDate} style={thStyle}>{dayInfo.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {schedule.map((row) => (
                      <tr key={row.id}>
                        <td style={tdStyleStrong}>{row.name}</td>
                        <td style={tdStyle}>{row.planningReparto}</td>
                        {row.week.map((d) => <td key={`${row.id}-${d.isoDate}`} style={tdStyle}>{d.shiftCode === "RIPOSO" ? "R" : d.time}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Card title="Export settimana in testo">
                <div style={{ display: "grid", gap: 12 }}>
                  <Notice>Se il download non parte, premi Esporta CSV e copia questo contenuto in un file con estensione .csv. Excel lo apre normalmente.</Notice>
                  <textarea
                    style={{ minHeight: 220, width: "100%", border: "1px solid #cbd5e1", borderRadius: 12, padding: 12, fontSize: 12, fontFamily: "monospace" }}
                    value={weekExportText}
                    onChange={(e) => setWeekExportText(e.target.value)}
                    placeholder="Premi 'Esporta CSV' per generare il contenuto della settimana."
                  />
                </div>
              </Card>
            </div>
          </Card>
        )}

        {activeTab === "operativita" && (
          <div style={{ display: "grid", gap: 16 }}>
            <Card title="Parametri operativi">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                <Field label="Spese medie per operatore"><TextInput type="number" value={spesaPerOperator} onChange={(e) => setSpesaPerOperator(e.target.value)} /></Field>
                <Field label="Pezzi medi per spesa"><TextInput type="number" value={piecesPerSpesa} onChange={(e) => setPiecesPerSpesa(e.target.value)} /></Field>
              </div>
            </Card>

            <Card title="Previsione spese per giorno">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
                {DAYS.map((day) => <Field key={day} label={day}><TextInput type="number" value={forecastByDay[day] ?? 0} onChange={(e) => updateForecast(day, e.target.value)} /></Field>)}
              </div>
            </Card>

            <Card title="Cruscotto produttività" right={<Btn onClick={exportOperationalExcel}>Esporta panoramica Excel</Btn>}>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                  <thead style={{ background: "#f1f5f9" }}>
                    <tr>
                      <th style={thStyle}>Data</th>
                      <th style={thStyle}>Spese</th>
                      <th style={thStyle}>Target turni</th>
                      <th style={thStyle}>Base prima riposi</th>
                      <th style={thStyle}>Riposi assegnati</th>
                      <th style={thStyle}>Schedulati finali</th>
                      <th style={thStyle}>Gap / Extra</th>
                      <th style={thStyle}>Milestone pezzi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {operationalSummary.map((row) => (
                      <tr key={row.dayInfo.isoDate}>
                        <td style={tdStyleStrong}>{row.dayInfo.label}</td>
                        <td style={tdStyle}>{row.forecastSpese}</td>
                        <td style={tdStyle}>N {row.requiredByShift.NOTTE} · M {row.requiredByShift.MATTINA} · C {row.requiredByShift.CENTRALE} · P {row.requiredByShift.POMERIGGIO}</td>
                        <td style={tdStyle}>N {row.baseCoverageBeforeOperationalRests.NOTTE} · M {row.baseCoverageBeforeOperationalRests.MATTINA} · C {row.baseCoverageBeforeOperationalRests.CENTRALE} · P {row.baseCoverageBeforeOperationalRests.POMERIGGIO}</td>
                        <td style={tdStyle}>{row.restsAssigned.length === 0 ? "-" : `${row.restsAssigned.length} riposi`}</td>
                        <td style={tdStyle}>N {row.scheduledCounts.NOTTE} · M {row.scheduledCounts.MATTINA} · C {row.scheduledCounts.CENTRALE} · P {row.scheduledCounts.POMERIGGIO} · R {row.scheduledCounts.RIPOSO}</td>
                        <td style={tdStyle}>N {fmtGap(row.gaps.NOTTE)} · M {fmtGap(row.gaps.MATTINA)} · C {fmtGap(row.gaps.CENTRALE)} · P {fmtGap(row.gaps.POMERIGGIO)}</td>
                        <td style={tdStyle}>55% notte: {row.pieces.nightTarget}<br />80% entro 12:00: {row.pieces.byNoonTarget}<br />100% entro 15:30: {row.pieces.by1530Target}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Notice>Il cruscotto legge la previsione spese del giorno, calcola il fabbisogno per fascia con i parametri operativi e da lì elabora i riposi assegnabili sui surplus. La durata turno segue questa regola: 6:40 per 40, 33,3 e 26,4; 6:15 per 37,5 e 31,3.</Notice>

            <Card title="Backup dati">
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Btn primary onClick={exportJson}>Scarica backup</Btn>
                  <Btn onClick={copyBackupJson}>Copia backup JSON</Btn>
                </div>
                {backupMessage ? <div style={{ color: "#475569", fontSize: 14 }}>{backupMessage}</div> : null}
                <textarea
                  style={{ minHeight: 220, width: "100%", border: "1px solid #cbd5e1", borderRadius: 12, padding: 12, fontSize: 12, fontFamily: "monospace" }}
                  value={backupJson}
                  onChange={(e) => setBackupJson(e.target.value)}
                  placeholder="Premi 'Scarica backup' o 'Copia backup JSON' per generare il contenuto del backup."
                />
              </div>
            </Card>
          </div>
        )}

        {activeTab === "regole" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
            <Card title="Regole attive nella demo">
              <div style={{ display: "grid", gap: 8, fontSize: 14, color: "#334155" }}>
                <div>• Ogni reparto ha 6 gruppi ruotanti.</div>
                <div>• Il reparto Secco ha: Notte Fissi, Jolly 1 e No Freddo.</div>
                <div>• Il reparto Fresco ha: Notte Fissi e Jolly 2.</div>
                <div>• Se un dipendente è part-time, si richiedono i riposi da contratto.</div>
                <div>• I part-time possono avere più riposi; i full-time devono avere un solo riposo settimanale.</div>
                <div>• L’anagrafica e i parametri vengono salvati automaticamente nel browser.</div>
                <div>• I 6 gruppi ruotano con questo ordine: Notte → Pomeriggio → Centrale → Notte → Mattina → Mattina.</div>
                <div>• Ogni turno resta bloccato per 2 settimane consecutive prima di scalare.</div>
                <div>• Nella prima settimana del blocco il reparto lavora nella propria area; nella seconda settimana si inverte Secco/Fresco.</div>
                <div>• Il gruppo No Freddo mantiene lo stesso orario per 2 settimane ma non cambia reparto.</div>
                <div>• I No Freddo possono essere configurati come standard, fissi notte o a rotazione.</div>
                <div>• I Notte Fissi restano sempre assegnati al turno di notte.</div>
                <div>• I gruppi Jolly 1 e Jolly 2 non possono mai essere assegnati alla notte.</div>
                <div>• I Jolly possono avere fasce diverse tra loro per coprire i difetti, ma mantengono la stessa fascia per entrambe le settimane del blocco.</div>
                <div>• La rotazione dei Jolly avviene solo su Mattina, Centrale e Pomeriggio.</div>
                <div>• La previsione spese influenza i presenti e i riposi sui surplus.</div>
                <div>• Il fabbisogno per fascia viene calcolato direttamente dalle percentuali operative.</div>
                <div>• La domenica non viene previsto il turno Pomeriggio.</div>
                <div>• Il sabato viene favorito il riposo del gruppo Mattina che passerà alla Notte la settimana successiva, per rafforzare la prima domenica della settimana successiva.</div>
                <div>• I controlli segnalano se passano più di 10 giorni tra due riposi.</div>
                <div>• I controlli segnalano se tra la fine di un blocco di 2 settimane e l'inizio del blocco successivo ci sono meno di 16 ore di stacco.</div>
                <div>• La durata del turno segue questa regola: 6:40 per 40, 33,3 e 26,4; 6:15 per 37,5 e 31,3.</div>
              </div>
            </Card>

            <Card title="Controlli attuali">
              <div style={{ display: "grid", gap: 10 }}>
                {alerts.length === 0 ? <Notice>Nessuna anomalia anagrafica rilevata.</Notice> : alerts.map((note, index) => <Notice key={index}>{note}</Notice>)}
                {planningAlerts.length > 0 ? planningAlerts.map((note, index) => <Notice key={`planning-${index}`}>{note}</Notice>) : <Notice>Nessuna anomalia di pianificazione rilevata nella settimana corrente.</Notice>}
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

const thStyle = {
  padding: 12,
  textAlign: "left",
  borderBottom: "1px solid #e2e8f0",
  whiteSpace: "nowrap",
};

const tdStyle = {
  padding: 12,
  borderBottom: "1px solid #e2e8f0",
  verticalAlign: "top",
};

const tdStyleStrong = {
  ...tdStyle,
  fontWeight: 700,
};

function fmtGap(value) {
  return value >= 0 ? `+${value}` : `${value}`;
}
