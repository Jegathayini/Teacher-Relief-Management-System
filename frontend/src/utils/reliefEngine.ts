import type {
  Teacher,
  TimetableEntry,
  Absence,
  TeacherUnavailability,
  ReliefAssignment,
} from "../types"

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
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    weekday: "long",
  })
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
  unavailabilities: TeacherUnavailability[] = []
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
        !assignedTeacherIds.has(teacher.id)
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
  teachers?: Teacher[]
): boolean {
  const cleanDate = date.trim()
  const dayName = getDayName(cleanDate)
  if (!dayName) return true

  const normalizedDay = normalizeSlotText(dayName)

  const isInactiveOrMissing = teachers
    ? !(teachers.find((teacher) => teacher.id === teacherId)?.active ?? false)
    : false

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

  return (
    isInactiveOrMissing ||
    isAbsent ||
    isUnavailable ||
    hasRegularClass ||
    hasReliefAssignment
  )
}