import type {
  Absence,
  DeactivationPeriodType,
  ReliefAssignment,
  Teacher,
  TeacherDeactivation,
  TeacherDeactivationOverride,
  TeacherUnavailability,
  TimetableEntry,
} from "../types"
import { createInitialDemoState } from "./demoSeed"
import type { DemoState } from "./demoSeed"

export const DEMO_SESSION_KEY = "reliefms_demo_session_v1"

function cloneState(state: DemoState): DemoState {
  return JSON.parse(JSON.stringify(state)) as DemoState
}

export function writeDemoState(state: DemoState): DemoState {
  const snapshot = cloneState(state)
  try {
    sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(snapshot))
  } catch {
    /* Ignore sessionStorage quota errors in restricted tabs. */
  }
  return snapshot
}

export function resetDemoSession(): DemoState {
  const fresh = createInitialDemoState()
  return writeDemoState(fresh)
}

export function readDemoState(): DemoState {
  try {
    const raw = sessionStorage.getItem(DEMO_SESSION_KEY)
    if (!raw) return resetDemoSession()
    return JSON.parse(raw) as DemoState
  } catch {
    return resetDemoSession()
  }
}

export function generateDemoId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

export function addDemoTeacher(
  state: DemoState,
  input: { name: string; subjects: string[] }
): DemoState {
  const teacher: Teacher = {
    id: generateDemoId("t"),
    name: input.name.trim(),
    subjects: input.subjects,
    active: true,
  }
  return writeDemoState({
    ...state,
    teachers: [...state.teachers, teacher],
    lifetimeCounts: {
      ...state.lifetimeCounts,
      [teacher.id]: 0,
    },
  })
}

export function deactivateDemoTeacherWithOverrides(
  state: DemoState,
  input: {
    teacherId: string
    periodType: DeactivationPeriodType
    startDate: string
    endDate: string
    monthLabel: string
    reason: string
    slotAssignments: Record<string, string>
  }
): DemoState {
  const deactivationId = generateDemoId("deact")
  const teacherEntries = state.timetables.filter(
    (entry) => entry.teacherId === input.teacherId
  )

  const overrides: TeacherDeactivationOverride[] = Object.entries(
    input.slotAssignments
  )
    .map(([timetableEntryId, substituteTeacherId]) => {
      const entry = teacherEntries.find((item) => item.id === timetableEntryId)
      if (!entry || !substituteTeacherId) return null
      return {
        id: generateDemoId("ovr"),
        deactivationId,
        timetableEntryId: entry.id,
        absentTeacherId: input.teacherId,
        substituteTeacherId,
        day: entry.day,
        period: entry.period,
        className: entry.className,
        subject: entry.subject,
        startDate: input.startDate,
        endDate: input.endDate,
        active: true,
      }
    })
    .filter((item): item is TeacherDeactivationOverride => item !== null)

  const newDeactivation: TeacherDeactivation = {
    id: deactivationId,
    teacherId: input.teacherId,
    periodType: input.periodType,
    startDate: input.startDate,
    endDate: input.endDate,
    monthLabel: input.monthLabel,
    reason: input.reason.trim(),
    active: true,
    createdAt: new Date().toISOString(),
    reactivatedAt: null,
    overrides,
  }

  return writeDemoState({
    ...state,
    teachers: state.teachers.map((teacher) =>
      teacher.id === input.teacherId ? { ...teacher, active: false } : teacher
    ),
    deactivations: [
      ...state.deactivations.map((item) =>
        item.teacherId === input.teacherId && item.active
          ? {
              ...item,
              active: false,
              reactivatedAt: new Date().toISOString(),
              overrides: item.overrides.map((ovr) => ({
                ...ovr,
                active: false,
              })),
            }
          : item
      ),
      newDeactivation,
    ],
  })
}

export function reactivateDemoTeacherWithRestore(
  state: DemoState,
  teacherId: string
): DemoState {
  const nowIso = new Date().toISOString()
  return writeDemoState({
    ...state,
    teachers: state.teachers.map((teacher) =>
      teacher.id === teacherId ? { ...teacher, active: true } : teacher
    ),
    deactivations: state.deactivations.map((item) =>
      item.teacherId === teacherId && item.active
        ? {
            ...item,
            active: false,
            reactivatedAt: nowIso,
            overrides: item.overrides.map((ovr) => ({
              ...ovr,
              active: false,
            })),
          }
        : item
    ),
  })
}

export function addDemoTimetableEntry(
  state: DemoState,
  entry: Omit<TimetableEntry, "id">
): DemoState {
  return writeDemoState({
    ...state,
    timetables: [
      ...state.timetables,
      { ...entry, id: generateDemoId("tt") },
    ],
  })
}

export function deleteDemoTimetableEntry(
  state: DemoState,
  entryId: string
): DemoState {
  return writeDemoState({
    ...state,
    timetables: state.timetables.filter((entry) => entry.id !== entryId),
    deactivations: state.deactivations.map((deact) => ({
      ...deact,
      overrides: deact.overrides.filter(
        (ovr) => ovr.timetableEntryId !== entryId
      ),
    })),
  })
}

export function addDemoUnavailability(
  state: DemoState,
  record: Omit<TeacherUnavailability, "id">
): DemoState {
  return writeDemoState({
    ...state,
    unavailabilities: [
      ...state.unavailabilities,
      { ...record, id: generateDemoId("unav") },
    ],
  })
}

export function deleteDemoUnavailability(
  state: DemoState,
  id: string
): DemoState {
  return writeDemoState({
    ...state,
    unavailabilities: state.unavailabilities.filter((item) => item.id !== id),
  })
}

export function upsertDemoAbsence(
  state: DemoState,
  input: Omit<Absence, "id">
): DemoState {
  const existing = state.absences.find(
    (item) =>
      item.teacherId === input.teacherId &&
      item.date.trim() === input.date.trim()
  )
  let nextAbsences: Absence[]
  if (existing) {
    const mergedPeriods = Array.from(
      new Set([...existing.absentPeriods, ...input.absentPeriods])
    ).sort((a, b) => a - b)
    nextAbsences = state.absences.map((item) =>
      item.id === existing.id
        ? {
            ...item,
            absentPeriods: mergedPeriods,
            reason: input.reason.trim() || item.reason,
          }
        : item
    )
  } else {
    nextAbsences = [
      ...state.absences,
      { ...input, id: generateDemoId("abs") },
    ]
  }
  return writeDemoState({ ...state, absences: nextAbsences })
}

export function deleteDemoAbsence(state: DemoState, id: string): DemoState {
  return writeDemoState({
    ...state,
    absences: state.absences.filter((item) => item.id !== id),
  })
}

export function addDemoReliefAssignment(
  state: DemoState,
  assignment: Omit<ReliefAssignment, "id">
): DemoState {
  const created: ReliefAssignment = {
    ...assignment,
    id: generateDemoId("rel"),
  }
  return writeDemoState({
    ...state,
    assignments: [...state.assignments, created],
    lifetimeCounts: {
      ...state.lifetimeCounts,
      [created.reliefTeacherId]:
        (state.lifetimeCounts[created.reliefTeacherId] ?? 0) + 1,
    },
  })
}

export function deleteDemoReliefAssignment(
  state: DemoState,
  assignmentId: string
): DemoState {
  const target = state.assignments.find((item) => item.id === assignmentId)
  if (!target) return state
  return writeDemoState({
    ...state,
    assignments: state.assignments.filter((item) => item.id !== assignmentId),
    lifetimeCounts: {
      ...state.lifetimeCounts,
      [target.reliefTeacherId]: Math.max(
        0,
        (state.lifetimeCounts[target.reliefTeacherId] ?? 0) - 1
      ),
    },
  })
}

export function replaceDemoReliefAssignment(
  state: DemoState,
  assignmentId: string,
  newTeacherId: string
): DemoState {
  const target = state.assignments.find((item) => item.id === assignmentId)
  if (!target) return state
  const oldId = target.reliefTeacherId
  return writeDemoState({
    ...state,
    assignments: state.assignments.map((item) =>
      item.id === assignmentId
        ? { ...item, reliefTeacherId: newTeacherId }
        : item
    ),
    lifetimeCounts: {
      ...state.lifetimeCounts,
      [oldId]: Math.max(0, (state.lifetimeCounts[oldId] ?? 0) - 1),
      [newTeacherId]: (state.lifetimeCounts[newTeacherId] ?? 0) + 1,
    },
  })
}