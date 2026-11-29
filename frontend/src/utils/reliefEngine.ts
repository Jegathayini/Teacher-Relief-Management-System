import type {
  Absence,
  ReliefAssignment,
  Teacher,
  TeacherDeactivation,
  TeacherDeactivationOverride,
  TeacherUnavailability,
  TimetableEntry,
} from "../types"

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const

const SCHOOL_WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
] as const

export type ReliefSuggestion = {
  teacher: Teacher
  reliefCount: number
  totalReliefCount: number
  subjectMatch: boolean
}

type ReliefRequest = {
  date: string
  period: number
  absentTeacherId: string
  subject: string
}

export function normalizeSlotText(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase()
}

export function isValidIsoDate(date: string): boolean {
  const cleanDate = date.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return false
  const [year, month, day] = cleanDate.split("-").map(Number)
  const parsed = new Date(year, month - 1, day)
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  )
}

export function getDayName(date: string): string {
  const cleanDate = date.trim()
  if (!isValidIsoDate(cleanDate)) return ""
  const [year, month, day] = cleanDate.split("-").map(Number)
  return WEEKDAY_NAMES[new Date(year, month - 1, day).getDay()] ?? ""
}

export function doDateRangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  const aStart = startA.trim()
  const aEnd = endA.trim()
  const bStart = startB.trim()
  const bEnd = endB.trim()
  if (!aStart || !aEnd || !bStart || !bEnd) return false
  return aStart <= bEnd && bStart <= aEnd
}

export function isDateWithinRange(
  date: string,
  startDate: string,
  endDate: string
): boolean {
  const clean = date.trim()
  if (!isValidIsoDate(clean)) return false
  return clean >= startDate.trim() && clean <= endDate.trim()
}

export function getWeekdaysInRange(
  startDate: string,
  endDate: string
): string[] {
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) return []
  if (startDate > endDate) return []

  const [sy, sm, sd] = startDate.split("-").map(Number)
  const [ey, em, ed] = endDate.split("-").map(Number)
  const cursor = new Date(sy, sm - 1, sd)
  const end = new Date(ey, em - 1, ed)

  const found = new Set<string>()
  let safety = 0
  while (cursor <= end && safety < 400) {
    const day = WEEKDAY_NAMES[cursor.getDay()]
    if (SCHOOL_WEEKDAYS.includes(day as (typeof SCHOOL_WEEKDAYS)[number])) {
      found.add(day)
    }
    if (found.size === SCHOOL_WEEKDAYS.length) break
    cursor.setDate(cursor.getDate() + 1)
    safety += 1
  }

  return SCHOOL_WEEKDAYS.filter((day) => found.has(day))
}

export function getActiveDeactivationForTeacherOnDate(
  teacherId: string,
  date: string,
  deactivations: TeacherDeactivation[] = []
): TeacherDeactivation | undefined {
  return deactivations.find(
    (item) =>
      item.active &&
      item.teacherId === teacherId &&
      isDateWithinRange(date, item.startDate, item.endDate)
  )
}

export function getActiveDeactivationOverride(
  timetableEntryId: string,
  date: string,
  deactivations: TeacherDeactivation[] = []
):
  | {
      deactivation: TeacherDeactivation
      override: TeacherDeactivationOverride
    }
  | undefined {
  for (const deactivation of deactivations) {
    if (!deactivation.active) continue
    if (!isDateWithinRange(date, deactivation.startDate, deactivation.endDate)) {
      continue
    }
    const override = deactivation.overrides.find(
      (item) => item.active && item.timetableEntryId === timetableEntryId
    )
    if (override) {
      return { deactivation, override }
    }
  }
  return undefined
}

export function isTeacherCoveringOverrideOnDate(
  teacherId: string,
  day: string,
  period: number,
  date: string,
  deactivations: TeacherDeactivation[] = []
): boolean {
  const normalizedDay = normalizeSlotText(day)
  if (!normalizedDay) return false
  return deactivations.some(
    (deactivation) =>
      deactivation.active &&
      isDateWithinRange(date, deactivation.startDate, deactivation.endDate) &&
      deactivation.overrides.some(
        (override) =>
          override.active &&
          override.substituteTeacherId === teacherId &&
          normalizeSlotText(override.day) === normalizedDay &&
          override.period === period
      )
  )
}

export function isTeacherAbsentDuringPeriod(
  teacherId: string,
  date: string,
  period: number,
  absences: Absence[]
): boolean {
  const cleanDate = date.trim()
  if (!cleanDate) return false
  return absences.some(
    (absence) =>
      absence.teacherId === teacherId &&
      absence.date.trim() === cleanDate &&
      absence.absentPeriods.includes(period)
  )
}

export function isTeacherUnavailableDuringPeriod(
  teacherId: string,
  date: string,
  period: number,
  unavailabilities: TeacherUnavailability[]
): boolean {
  const cleanDate = date.trim()
  const dayName = getDayName(cleanDate)
  if (!dayName) return false
  const normalizedDay = normalizeSlotText(dayName)
  return unavailabilities.some(
    (item) =>
      item.teacherId === teacherId &&
      item.periods.includes(period) &&
      ((item.scope === "date" && (item.date ?? "").trim() === cleanDate) ||
        (item.scope === "weekly" &&
          normalizeSlotText(item.day) === normalizedDay))
  )
}

export function getReliefSuggestions(
  request: ReliefRequest,
  teachers: Teacher[],
  timetables: TimetableEntry[],
  absences: Absence[],
  assignments: ReliefAssignment[],
  lifetimeCounts: Record<string, number> = {},
  unavailabilities: TeacherUnavailability[] = [],
  deactivations: TeacherDeactivation[] = []
): ReliefSuggestion[] {
  const cleanDate = request.date.trim()
  const dayName = getDayName(cleanDate)
  if (!dayName) return []
  const normalizedDay = normalizeSlotText(dayName)
  const requestedSubject = normalizeSlotText(request.subject)

  const busyTeacherIds = new Set(
    timetables
      .filter(
        (entry) =>
          normalizeSlotText(entry.day) === normalizedDay &&
          entry.period === request.period
      )
      .map((entry) => entry.teacherId)
  )

  const assignedTeacherIds = new Set(
    assignments
      .filter(
        (assignment) =>
          assignment.date.trim() === cleanDate &&
          assignment.period === request.period
      )
      .map((assignment) => assignment.reliefTeacherId)
  )

  const hasLifetimeMap = Object.keys(lifetimeCounts).length > 0

  return teachers
    .filter(
      (teacher) =>
        teacher.active &&
        teacher.id !== request.absentTeacherId &&
        !getActiveDeactivationForTeacherOnDate(
          teacher.id,
          cleanDate,
          deactivations
        ) &&
        !isTeacherAbsentDuringPeriod(
          teacher.id,
          cleanDate,
          request.period,
          absences
        ) &&
        !isTeacherUnavailableDuringPeriod(
          teacher.id,
          cleanDate,
          request.period,
          unavailabilities
        ) &&
        !busyTeacherIds.has(teacher.id) &&
        !assignedTeacherIds.has(teacher.id) &&
        !isTeacherCoveringOverrideOnDate(
          teacher.id,
          dayName,
          request.period,
          cleanDate,
          deactivations
        )
    )
    .map((teacher) => {
      const reliefCount = assignments.filter(
        (assignment) =>
          assignment.date.trim() === cleanDate &&
          assignment.reliefTeacherId === teacher.id
      ).length
      const pendingPreviewCount = assignments.filter(
        (assignment) =>
          assignment.reliefTeacherId === teacher.id &&
          (assignment.id.startsWith("preview:") ||
            assignment.id.startsWith("planned:"))
      ).length
      const totalReliefCount = hasLifetimeMap
        ? (lifetimeCounts[teacher.id] ?? 0) + pendingPreviewCount
        : assignments.filter(
            (assignment) => assignment.reliefTeacherId === teacher.id
          ).length
      const subjectMatch =
        Boolean(requestedSubject) &&
        teacher.subjects.some(
          (subject) => normalizeSlotText(subject) === requestedSubject
        )
      return {
        teacher,
        reliefCount,
        totalReliefCount,
        subjectMatch,
      }
    })
    .sort((a, b) => {
      if (a.reliefCount !== b.reliefCount) {
        return a.reliefCount - b.reliefCount
      }
      if (a.totalReliefCount !== b.totalReliefCount) {
        return a.totalReliefCount - b.totalReliefCount
      }
      if (a.subjectMatch !== b.subjectMatch) {
        return a.subjectMatch ? -1 : 1
      }
      return a.teacher.name.localeCompare(b.teacher.name)
    })
}

export function isReliefConflict(
  teacherId: string,
  date: string,
  period: number,
  timetables: TimetableEntry[],
  absences: Absence[],
  assignments: ReliefAssignment[],
  excludeAssignmentId?: string,
  unavailabilities: TeacherUnavailability[] = [],
  teachers?: Teacher[],
  deactivations: TeacherDeactivation[] = []
): boolean {
  const cleanDate = date.trim()
  const dayName = getDayName(cleanDate)
  if (!dayName) return true
  const normalizedDay = normalizeSlotText(dayName)

  const isInactiveOrMissing = teachers
    ? !(teachers.find((teacher) => teacher.id === teacherId)?.active ?? false)
    : false
  const isDeactivatedOnDate = Boolean(
    getActiveDeactivationForTeacherOnDate(teacherId, cleanDate, deactivations)
  )
  const isAbsent = isTeacherAbsentDuringPeriod(
    teacherId,
    cleanDate,
    period,
    absences
  )
  const isUnavailable = isTeacherUnavailableDuringPeriod(
    teacherId,
    cleanDate,
    period,
    unavailabilities
  )
  const hasRegularClass = timetables.some(
    (entry) =>
      entry.teacherId === teacherId &&
      normalizeSlotText(entry.day) === normalizedDay &&
      entry.period === period
  )
  const hasReliefAssignment = assignments.some(
    (assignment) =>
      assignment.reliefTeacherId === teacherId &&
      assignment.date.trim() === cleanDate &&
      assignment.period === period &&
      assignment.id !== excludeAssignmentId
  )
  const isCoveringOverride = isTeacherCoveringOverrideOnDate(
    teacherId,
    dayName,
    period,
    cleanDate,
    deactivations
  )

  return (
    isInactiveOrMissing ||
    isDeactivatedOnDate ||
    isAbsent ||
    isUnavailable ||
    hasRegularClass ||
    hasReliefAssignment ||
    isCoveringOverride
  )
}

export function getDeactivationModalSuggestions(params: {
  absentTeacherId: string
  entry: TimetableEntry
  startDate: string
  endDate: string
  teachers: Teacher[]
  timetables: TimetableEntry[]
  assignments: ReliefAssignment[]
  unavailabilities: TeacherUnavailability[]
  deactivations: TeacherDeactivation[]
  lifetimeCounts?: Record<string, number>
  pendingSlotSelections: Record<string, string>
}): ReliefSuggestion[] {
  const {
    absentTeacherId,
    entry,
    startDate,
    endDate,
    teachers,
    timetables,
    assignments,
    unavailabilities,
    deactivations,
    lifetimeCounts = {},
    pendingSlotSelections,
  } = params

  const normalizedDay = normalizeSlotText(entry.day)
  const requestedSubject = normalizeSlotText(entry.subject)

  const regularBusyIds = new Set(
    timetables
      .filter(
        (item) =>
          normalizeSlotText(item.day) === normalizedDay &&
          item.period === entry.period
      )
      .map((item) => item.teacherId)
  )

  const existingReliefOverlapIds = new Set(
    assignments
      .filter(
        (assignment) =>
          assignment.period === entry.period &&
          isDateWithinRange(assignment.date, startDate, endDate) &&
          normalizeSlotText(getDayName(assignment.date)) === normalizedDay
      )
      .map((assignment) => assignment.reliefTeacherId)
  )

  const existingOverrideOverlapIds = new Set<string>()
  for (const deactivation of deactivations) {
    if (!deactivation.active) continue
    if (
      !doDateRangesOverlap(
        deactivation.startDate,
        deactivation.endDate,
        startDate,
        endDate
      )
    ) {
      continue
    }
    for (const override of deactivation.overrides) {
      if (
        override.active &&
        normalizeSlotText(override.day) === normalizedDay &&
        override.period === entry.period
      ) {
        existingOverrideOverlapIds.add(override.substituteTeacherId)
      }
    }
  }

  // Immediate exclusion if already selected for the same (weekday, period) inside the modal.
  const modalSameSlotChosenIds = new Set<string>()
  for (const [selectionKey, chosenTeacherId] of Object.entries(
    pendingSlotSelections
  )) {
    if (!chosenTeacherId || selectionKey === entry.id) continue
    const matchingEntry = timetables.find((t) => t.id === selectionKey)
    if (
      matchingEntry &&
      normalizeSlotText(matchingEntry.day) === normalizedDay &&
      matchingEntry.period === entry.period
    ) {
      modalSameSlotChosenIds.add(chosenTeacherId)
    }
  }

  const weeklyUnavailableIds = new Set(
    unavailabilities
      .filter(
        (item) =>
          item.scope === "weekly" &&
          normalizeSlotText(item.day) === normalizedDay &&
          item.periods.includes(entry.period)
      )
      .map((item) => item.teacherId)
  )

  return teachers
    .filter(
      (teacher) =>
        teacher.active &&
        teacher.id !== absentTeacherId &&
        !getActiveDeactivationForTeacherOnDate(
          teacher.id,
          startDate,
          deactivations
        ) &&
        !regularBusyIds.has(teacher.id) &&
        !existingReliefOverlapIds.has(teacher.id) &&
        !existingOverrideOverlapIds.has(teacher.id) &&
        !modalSameSlotChosenIds.has(teacher.id) &&
        !weeklyUnavailableIds.has(teacher.id)
    )
    .map((teacher) => {
      const modalAssignedCount = Object.values(pendingSlotSelections).filter(
        (id) => id === teacher.id
      ).length
      const subjectMatch =
        Boolean(requestedSubject) &&
        teacher.subjects.some(
          (subject) => normalizeSlotText(subject) === requestedSubject
        )
      return {
        teacher,
        reliefCount: modalAssignedCount,
        totalReliefCount: (lifetimeCounts[teacher.id] ?? 0) + modalAssignedCount,
        subjectMatch,
      }
    })
    .sort((a, b) => {
      if (a.reliefCount !== b.reliefCount) {
        return a.reliefCount - b.reliefCount
      }
      if (a.subjectMatch !== b.subjectMatch) {
        return a.subjectMatch ? -1 : 1
      }
      if (a.totalReliefCount !== b.totalReliefCount) {
        return a.totalReliefCount - b.totalReliefCount
      }
      return a.teacher.name.localeCompare(b.teacher.name)
    })
}