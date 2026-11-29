import { useMemo, useState } from "react"
import type { FormEvent } from "react"
import type { Teacher } from "../types"
import type { DemoState } from "./demoSeed"
import {
  addDemoReliefAssignment,
  addDemoTeacher,
  addDemoTimetableEntry,
  addDemoUnavailability,
  deactivateDemoTeacherWithOverrides,
  deleteDemoAbsence,
  deleteDemoReliefAssignment,
  deleteDemoTimetableEntry,
  deleteDemoUnavailability,
  reactivateDemoTeacherWithRestore,
  replaceDemoReliefAssignment,
  resetDemoSession,
  upsertDemoAbsence,
} from "./demoStorage"
import {
  ALL_PERIODS,
  WEEKDAYS,
  getActiveDeactivationForTeacherOnDate,
  getActiveDeactivationOverride,
  getDayName,
  getDemoReliefSuggestions,
  getTodayIso,
  isDemoReliefConflict,
  isTeacherAbsentDuringPeriod,
  isValidIsoDate,
  normalizeSlotText,
} from "./demoHelpers"
import type {
  ReliefAssignment,
} from "../types";
import DemoDeactivationModal from "./DemoDeactivationModal"
import { downloadDailyReliefPdf } from "../utils/dailyReliefPdf"
import { printTeacherReport } from "../utils/printTeacherReport"

type DemoPageId =
  | "dashboard"
  | "teachers"
  | "timetables"
  | "absences"
  | "relief"
  | "unplanned"
  | "summary"

const DEMO_NAV: { id: DemoPageId; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "teachers", label: "Teachers" },
  { id: "timetables", label: "Timetables" },
  { id: "absences", label: "Absences" },
  { id: "relief", label: "Relief Assignments" },
  { id: "unplanned", label: "Unplanned Relief" },
  { id: "summary", label: "Full Summary" },
]

export default function DemoApp({
  initialState,
}: {
  initialState: DemoState
}) {
  const [state, setState] = useState<DemoState>(initialState)
  const [page, setPage] = useState<DemoPageId>("dashboard")
  const [selectedDate, setSelectedDate] = useState(getTodayIso)
  const [bannerNote, setBannerNote] = useState("")

  // Teachers tab state
  const [newTeacherName, setNewTeacherName] = useState("")
  const [newTeacherSubjects, setNewTeacherSubjects] = useState("")
  const [deactivatingTeacher, setDeactivatingTeacher] =
    useState<Teacher | null>(null)

  // Unavailability form state
  const [unavailTeacherId, setUnavailTeacherId] = useState("")
  const [unavailDay, setUnavailDay] = useState("Wednesday")
  const [unavailPeriods, setUnavailPeriods] = useState<number[]>([1])
  const [unavailReason, setUnavailReason] = useState("")

  // Timetables tab state
  const [ttEffectiveDate, setTtEffectiveDate] = useState(getTodayIso)
  const [ttFilterDay, setTtFilterDay] = useState("All")
  const [ttFilterTeacherId, setTtFilterTeacherId] = useState("All")
  const [newTtTeacherId, setNewTtTeacherId] = useState("")
  const [newTtDay, setNewTtDay] = useState("Monday")
  const [newTtPeriod, setNewTtPeriod] = useState(1)
  const [newTtClass, setNewTtClass] = useState("Grade 9 A")
  const [newTtSubject, setNewTtSubject] = useState("")

  // Absences tab state
  const [absTeacherId, setAbsTeacherId] = useState("")
  const [absPeriods, setAbsPeriods] = useState<number[]>([...ALL_PERIODS])
  const [absReason, setAbsReason] = useState("")

  // Unplanned tab state
  const [unplannedTeacherId, setUnplannedTeacherId] = useState("")
  const [unplannedDate, setUnplannedDate] = useState(getTodayIso)
  const [unplannedPeriods, setUnplannedPeriods] = useState<number[]>([
    ...ALL_PERIODS,
  ])
  const [unplannedReason, setUnplannedReason] = useState("")
  const [unplannedChoices, setUnplannedChoices] = useState<
    Record<string, string>
  >({})

  // Summary tab state
  const [summaryQuery, setSummaryQuery] = useState("")
  const [reportError, setReportError] = useState("")

  const teacherMap = useMemo(
    () => new Map(state.teachers.map((t) => [t.id, t])),
    [state.teachers]
  )

  function getTeacherName(id: string): string {
    return teacherMap.get(id)?.name ?? "Unknown Teacher"
  }

  const validDate = isValidIsoDate(selectedDate)
  const dayName = validDate ? getDayName(selectedDate) : ""
  const normalizedDay = normalizeSlotText(dayName)
  const cleanDate = selectedDate.trim()

  const activeTeachers = useMemo(
    () => state.teachers.filter((t) => t.active),
    [state.teachers]
  )

  const dailyAbsences = useMemo(
    () =>
      validDate
        ? state.absences.filter((a) => a.date.trim() === cleanDate)
        : [],
    [state.absences, cleanDate, validDate]
  )

  const dailyAssignments = useMemo(
    () =>
      validDate
        ? state.assignments.filter((a) => a.date.trim() === cleanDate)
        : [],
    [state.assignments, cleanDate, validDate]
  )

  const dailyAffectedLessons = useMemo(() => {
    if (!normalizedDay) return []
    return state.timetables
      .filter(
        (entry) =>
          normalizeSlotText(entry.day) === normalizedDay &&
          isTeacherAbsentDuringPeriod(
            entry.teacherId,
            selectedDate,
            entry.period,
            state.absences
          )
      )
      .sort((a, b) => a.period - b.period)
  }, [normalizedDay, state.timetables, selectedDate, state.absences])

  const dailyConflicts = useMemo(
    () =>
      dailyAssignments.filter((assignment) =>
        isDemoReliefConflict(
          assignment.reliefTeacherId,
          selectedDate,
          assignment.period,
          state.timetables,
          state.absences,
          state.assignments,
          assignment.id,
          state.unavailabilities,
          state.teachers,
          state.deactivations
        )
      ),
    [dailyAssignments, selectedDate, state]
  )

  const dailyConflictIdSet = useMemo(
    () => new Set(dailyConflicts.map((c) => c.id)),
    [dailyConflicts]
  )

  const assignedLessonsCount = useMemo(
    () =>
      dailyAffectedLessons.filter((lesson) => {
        const found = dailyAssignments.find(
          (a) =>
            a.period === lesson.period &&
            normalizeSlotText(a.className) === normalizeSlotText(lesson.className) &&
            a.absentTeacherId === lesson.teacherId
        )
        return Boolean(found && !dailyConflictIdSet.has(found.id))
      }).length,
    [dailyAffectedLessons, dailyAssignments, dailyConflictIdSet]
  )

  const pendingLessonsCount = Math.max(
    0,
    dailyAffectedLessons.length - assignedLessonsCount
  )

  const activeDeactivationsList = useMemo(
    () => state.deactivations.filter((d) => d.active),
    [state.deactivations]
  )

  function handleResetSampleData() {
    const fresh = resetDemoSession()
    setState(fresh)
    setUnplannedChoices({})
    setBannerNote(
      "Demo sessionStorage reset back to initial fictional Oakridge Valley High School data."
    )
  }

  function handleCreateTeacher(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!newTeacherName.trim()) return
    const subjects = newTeacherSubjects
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
    const next = addDemoTeacher(state, {
      name: newTeacherName,
      subjects,
    })
    setState(next)
    setNewTeacherName("")
    setNewTeacherSubjects("")
    setBannerNote(`Added ${newTeacherName.trim()} to demo sessionStorage.`)
  }

  function handleReactivateTeacher(teacher: Teacher) {
    const next = reactivateDemoTeacherWithRestore(state, teacher.id)
    setState(next)
    setBannerNote(
      `${teacher.name} reactivated. All temporary deactivation overrides have been cleared and timetable periods automatically restored.`
    )
  }

  function handleAddTimetable(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!newTtTeacherId || !newTtSubject.trim()) return
    const next = addDemoTimetableEntry(state, {
      teacherId: newTtTeacherId,
      day: newTtDay,
      period: newTtPeriod,
      className: newTtClass,
      subject: newTtSubject.trim(),
    })
    setState(next)
    setNewTtSubject("")
    setBannerNote("Added timetable lesson to demo sessionStorage.")
  }

  function handleAddUnavailability(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!unavailTeacherId || unavailPeriods.length === 0) return
    const next = addDemoUnavailability(state, {
      teacherId: unavailTeacherId,
      scope: "weekly",
      date: null,
      day: unavailDay,
      periods: [...unavailPeriods].sort((a, b) => a - b),
      reason: unavailReason.trim(),
    })
    setState(next)
    setUnavailReason("")
    setBannerNote("Saved weekly unavailability rule to demo sessionStorage.")
  }

  function handleAddAbsence(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!absTeacherId || !validDate || absPeriods.length === 0) return
    const next = upsertDemoAbsence(state, {
      teacherId: absTeacherId,
      date: selectedDate,
      reason: absReason.trim(),
      absentPeriods: [...absPeriods].sort((a, b) => a - b),
    })
    setState(next)
    setAbsTeacherId("")
    setAbsReason("")
    setBannerNote("Saved absence record to demo sessionStorage.")
  }

  // Timetable filtered entries
  const visibleTimetableEntries = useMemo(() => {
    return [...state.timetables]
      .filter((entry) => {
        if (
          ttFilterDay !== "All" &&
          normalizeSlotText(entry.day) !== normalizeSlotText(ttFilterDay)
        ) {
          return false
        }
        if (
          ttFilterTeacherId !== "All" &&
          entry.teacherId !== ttFilterTeacherId
        ) {
          const overrideInfo = getActiveDeactivationOverride(
            entry.id,
            ttEffectiveDate,
            state.deactivations
          )
          if (overrideInfo?.override.substituteTeacherId !== ttFilterTeacherId) {
            return false
          }
        }
        return true
      })
      .sort((a, b) => {
        const d =
          WEEKDAYS.indexOf(a.day as (typeof WEEKDAYS)[number]) -
          WEEKDAYS.indexOf(b.day as (typeof WEEKDAYS)[number])
        if (d !== 0) return d
        if (a.period !== b.period) return a.period - b.period
        return a.className.localeCompare(b.className, undefined, { numeric: true })
      })
  }, [state.timetables, state.deactivations, ttFilterDay, ttFilterTeacherId, ttEffectiveDate])

  // Unplanned tab calculations
  const unplannedDayName = isValidIsoDate(unplannedDate)
    ? getDayName(unplannedDate)
    : ""
  const unplannedNormDay = normalizeSlotText(unplannedDayName)

  const unplannedLessons = useMemo(() => {
    if (!unplannedTeacherId || !unplannedNormDay) return []
    return state.timetables
      .filter(
        (entry) =>
          entry.teacherId === unplannedTeacherId &&
          normalizeSlotText(entry.day) === unplannedNormDay &&
          unplannedPeriods.includes(entry.period) &&
          !state.assignments.some(
            (a) =>
              a.date.trim() === unplannedDate.trim() &&
              a.period === entry.period &&
              normalizeSlotText(a.className) === normalizeSlotText(entry.className) &&
              a.absentTeacherId === unplannedTeacherId
          )
      )
      .sort((a, b) => a.period - b.period)
  }, [
    unplannedTeacherId,
    unplannedNormDay,
    state.timetables,
    state.assignments,
    unplannedPeriods,
    unplannedDate,
  ])

  function handleSaveUnplanned() {
    if (!unplannedTeacherId || !isValidIsoDate(unplannedDate)) return
    let next = upsertDemoAbsence(state, {
      teacherId: unplannedTeacherId,
      date: unplannedDate,
      reason: unplannedReason.trim(),
      absentPeriods: [...unplannedPeriods].sort((a, b) => a - b),
    })

    let createdCount = 0
    for (const lesson of unplannedLessons) {
      const subId = unplannedChoices[lesson.id]
      if (!subId) continue
      next = addDemoReliefAssignment(next, {
        date: unplannedDate,
        period: lesson.period,
        className: lesson.className,
        absentTeacherId: lesson.teacherId,
        reliefTeacherId: subId,
        subject: lesson.subject,
      })
      createdCount += 1
    }

    setState(next)
    setUnplannedChoices({})
    setUnplannedReason("")
    setBannerNote(
      `Saved unplanned absence and created ${createdCount} relief assignment(s) in sessionStorage.`
    )
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="border-b border-amber-700/50 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <span>
            <strong>Interactive Sandbox Demo</strong> — Fictional data (
            {state.schoolName}). Edits persist in{" "}
            <code className="rounded bg-slate-900 px-1.5 py-0.5 text-cyan-300">
              sessionStorage
            </code>{" "}
            during this tab session and automatically reset when you reload the
            page.
          </span>
          <button
            type="button"
            onClick={handleResetSampleData}
            className="rounded-md border border-amber-500/60 bg-amber-500/15 px-3 py-1 font-semibold text-amber-200 hover:bg-amber-500/25"
          >
            Reset Sample Data
          </button>
        </div>
      </div>

      <div className="mx-auto flex max-w-7xl flex-col lg:flex-row">
        <aside className="border-b border-slate-800 bg-slate-900 lg:min-h-[calc(100vh-42px)] lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
          <div className="border-b border-slate-800 p-5">
            <h1 className="text-xl font-bold text-cyan-400">
              ReliefMS Demo
            </h1>
            <p className="mt-1 text-xs text-slate-400">{state.schoolName}</p>
          </div>
          <nav className="flex flex-wrap gap-1.5 p-3 lg:flex-col">
            {DEMO_NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                className={`rounded-xl px-4 py-2.5 text-left text-sm font-medium transition-colors ${
                  page === item.id
                    ? "bg-cyan-500 text-slate-950"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 space-y-6 p-4 sm:p-6 lg:p-8">
          {bannerNote && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-xl border border-cyan-800 bg-cyan-950/40 px-4 py-3 text-sm text-cyan-200"
            >
              <span>{bannerNote}</span>
              <button
                type="button"
                onClick={() => setBannerNote("")}
                className="text-xs text-cyan-400 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {page === "dashboard" && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-cyan-400">
                    Dashboard Overview
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Interactive sandbox metrics for {selectedDate} (
                    {dayName || "Invalid Date"}).
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="demo-dash-date"
                    className="mb-1 block text-xs text-slate-400"
                  >
                    Active Date
                  </label>
                  <input
                    id="demo-dash-date"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  {
                    label: "Active Teachers",
                    value: activeTeachers.length,
                    color: "text-cyan-400",
                  },
                  {
                    label: "Absent Today",
                    value: dailyAbsences.length,
                    color: "text-red-400",
                  },
                  {
                    label: "Relief Assigned",
                    value: assignedLessonsCount,
                    color: "text-green-400",
                  },
                  {
                    label: "Pending Relief",
                    value: pendingLessonsCount,
                    color: "text-amber-400",
                  },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="rounded-xl border border-slate-800 bg-slate-900 p-5"
                  >
                    <p className="text-sm text-slate-400">{card.label}</p>
                    <p className={`mt-2 text-3xl font-bold ${card.color}`}>
                      {card.value}
                    </p>
                  </div>
                ))}
              </div>

              {activeDeactivationsList.length > 0 && (
                <div className="rounded-xl border border-amber-700/50 bg-amber-950/20 p-4 text-sm text-amber-200">
                  <strong>Active Custom-Period Deactivations:</strong>{" "}
                  {activeDeactivationsList
                    .map(
                      (d) =>
                        `${getTeacherName(d.teacherId)} (${d.startDate} to ${d.endDate}, ${d.overrides.filter((o) => o.active).length} substituted periods)`
                    )
                    .join(" · ")}
                </div>
              )}

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                  <h3 className="mb-3 font-semibold text-white">
                    Absent Teachers ({selectedDate})
                  </h3>
                  {dailyAbsences.length === 0 ? (
                    <p className="text-sm text-slate-400">
                      No absences recorded for this date.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {dailyAbsences.map((absence) => (
                        <div
                          key={absence.id}
                          className="rounded-lg bg-slate-800 p-3 text-sm"
                        >
                          <p className="font-semibold text-white">
                            {getTeacherName(absence.teacherId)}
                          </p>
                          <p className="text-xs text-cyan-300">
                            Periods: {absence.absentPeriods.join(", ")}
                          </p>
                          <p className="text-xs text-slate-400">
                            {absence.reason || "No reason specified"}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                  <h3 className="mb-3 font-semibold text-white">
                    Relief Coverage ({selectedDate})
                  </h3>
                  {dailyAssignments.length === 0 ? (
                    <p className="text-sm text-slate-400">
                      No relief assignments recorded yet for this date. Open
                      Relief Assignments to assign teachers.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {dailyAssignments.map((rel) => (
                        <div
                          key={rel.id}
                          className="rounded-lg bg-slate-800 p-3 text-sm"
                        >
                          <p className="font-semibold text-white">
                            P{rel.period} • {rel.className} ({rel.subject})
                          </p>
                          <p className="text-xs text-cyan-300">
                            Relief: {getTeacherName(rel.reliefTeacherId)} (for{" "}
                            {getTeacherName(rel.absentTeacherId)})
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {page === "teachers" && (
            <section className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-cyan-400">
                  Teachers &amp; Custom-Period Deactivation
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Deactivate a teacher for a custom date range, month, or full
                  year to assign weekday substitutes in a popup modal, or
                  reactivate to automatically restore their timetable.
                </p>
              </div>

              <form
                onSubmit={handleCreateTeacher}
                className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900 p-5 md:grid-cols-3"
              >
                <input
                  type="text"
                  value={newTeacherName}
                  onChange={(e) => setNewTeacherName(e.target.value)}
                  placeholder="Teacher full name"
                  required
                  className="rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white"
                />
                <input
                  type="text"
                  value={newTeacherSubjects}
                  onChange={(e) => setNewTeacherSubjects(e.target.value)}
                  placeholder="Subjects (comma-separated)"
                  className="rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-cyan-500 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  Add Demo Teacher
                </button>
              </form>

              <div className="space-y-3">
                {state.teachers.map((teacher) => {
                  const activeDeact = state.deactivations.find(
                    (d) => d.teacherId === teacher.id && d.active
                  )
                  return (
                    <div
                      key={teacher.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-white">
                            {teacher.name}
                          </h3>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              teacher.active
                                ? "bg-green-950 text-green-300"
                                : "bg-amber-950 text-amber-300"
                            }`}
                          >
                            {teacher.active ? "Active" : "Deactivated"}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">
                          Subjects: {teacher.subjects.join(", ") || "None"} ·
                          Lifetime Reliefs:{" "}
                          {state.lifetimeCounts[teacher.id] ?? 0}
                        </p>
                        {activeDeact && (
                          <p className="mt-1.5 text-xs text-amber-300">
                            Period: {activeDeact.startDate} to{" "}
                            {activeDeact.endDate} (
                            {activeDeact.overrides.filter((o) => o.active).length}{" "}
                            substituted timetable periods)
                            {activeDeact.reason
                              ? ` — ${activeDeact.reason}`
                              : ""}
                          </p>
                        )}
                      </div>

                      <div className="flex gap-2">
                        {teacher.active ? (
                          <button
                            type="button"
                            onClick={() => setDeactivatingTeacher(teacher)}
                            className="rounded-lg border border-amber-500/60 bg-amber-500/10 px-4 py-2 text-sm font-medium text-amber-300 hover:bg-amber-500/20"
                          >
                            Deactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleReactivateTeacher(teacher)}
                            className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-500"
                          >
                            Reactivate &amp; Restore Timetable
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
                <h3 className="text-lg font-semibold text-white">
                  Weekly Period Unavailability Rules
                </h3>
                <form
                  onSubmit={handleAddUnavailability}
                  className="grid gap-3 md:grid-cols-4"
                >
                  <select
                    value={unavailTeacherId}
                    onChange={(e) => setUnavailTeacherId(e.target.value)}
                    required
                    className="rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-white"
                  >
                    <option value="">Select teacher</option>
                    {activeTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={unavailDay}
                    onChange={(e) => setUnavailDay(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-white"
                  >
                    {WEEKDAYS.map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={unavailReason}
                    onChange={(e) => setUnavailReason(e.target.value)}
                    placeholder="Reason (optional)"
                    className="rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-white"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
                  >
                    Add Rule
                  </button>
                  <div className="flex flex-wrap gap-2 md:col-span-4">
                    {ALL_PERIODS.map((p) => {
                      const checked = unavailPeriods.includes(p)
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() =>
                            setUnavailPeriods((prev) =>
                              prev.includes(p)
                                ? prev.filter((x) => x !== p)
                                : [...prev, p]
                            )
                          }
                          className={`rounded-md border px-3 py-1 text-xs font-semibold ${
                            checked
                              ? "border-cyan-400 bg-cyan-500 text-slate-950"
                              : "border-slate-700 bg-slate-950 text-slate-300"
                          }`}
                        >
                          P{p}
                        </button>
                      )
                    })}
                  </div>
                </form>

                <div className="space-y-2">
                  {state.unavailabilities.map((u) => (
                    <div
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-800 p-3 text-sm"
                    >
                      <span>
                        <strong>{getTeacherName(u.teacherId)}</strong> — Every{" "}
                        {u.day} (P{u.periods.join(", P")})
                        {u.reason ? ` · ${u.reason}` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setState(deleteDemoUnavailability(state, u.id))
                        }
                        className="text-xs text-red-400 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {page === "timetables" && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-cyan-400">
                    Timetables &amp; Temporary Substitute Display
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Only timetable periods overridden by an active custom-period
                    deactivation for the selected Effective Date display the
                    substitute teacher with distinct styling.
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="demo-tt-effective-date"
                    className="mb-1 block text-xs text-slate-400"
                  >
                    Effective Date
                  </label>
                  <input
                    id="demo-tt-effective-date"
                    type="date"
                    value={ttEffectiveDate}
                    onChange={(e) => setTtEffectiveDate(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <form
                onSubmit={handleAddTimetable}
                className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900 p-5 md:grid-cols-6"
              >
                <select
                  value={newTtTeacherId}
                  onChange={(e) => setNewTtTeacherId(e.target.value)}
                  required
                  className="rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-white"
                >
                  <option value="">Teacher</option>
                  {activeTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newTtDay}
                  onChange={(e) => setNewTtDay(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-white"
                >
                  {WEEKDAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={newTtPeriod}
                  onChange={(e) => setNewTtPeriod(Number(e.target.value))}
                  className="rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-white"
                >
                  {ALL_PERIODS.map((p) => (
                    <option key={p} value={p}>
                      Period {p}
                    </option>
                  ))}
                </select>
                <select
                  value={newTtClass}
                  onChange={(e) => setNewTtClass(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-white"
                >
                  {state.classes.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newTtSubject}
                  onChange={(e) => setNewTtSubject(e.target.value)}
                  placeholder="Subject"
                  required
                  className="rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  Add Lesson
                </button>
              </form>

              <div className="flex flex-wrap gap-3">
                <select
                  value={ttFilterDay}
                  onChange={(e) => setTtFilterDay(e.target.value)}
                  aria-label="Filter timetable by weekday"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                >
                  <option value="All">All Weekdays</option>
                  {WEEKDAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={ttFilterTeacherId}
                  onChange={(e) => setTtFilterTeacherId(e.target.value)}
                  aria-label="Filter timetable by teacher"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                >
                  <option value="All">All Teachers</option>
                  {state.teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-b border-slate-800 bg-slate-800/70 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="p-3.5">Day</th>
                      <th className="p-3.5">Period</th>
                      <th className="p-3.5">Class</th>
                      <th className="p-3.5">Subject</th>
                      <th className="p-3.5">Assigned Teacher</th>
                      <th className="p-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {visibleTimetableEntries.map((entry) => {
                      const activeOverride = getActiveDeactivationOverride(
                        entry.id,
                        ttEffectiveDate,
                        state.deactivations
                      )
                      return (
                        <tr
                          key={entry.id}
                          className={
                            activeOverride
                              ? "bg-amber-950/25 hover:bg-amber-950/35"
                              : "hover:bg-slate-800/40"
                          }
                        >
                          <td className="p-3.5 font-medium text-white">
                            {entry.day}
                          </td>
                          <td className="p-3.5 text-slate-300">
                            Period {entry.period}
                          </td>
                          <td className="p-3.5 text-slate-200">
                            {entry.className}
                          </td>
                          <td className="p-3.5 text-slate-300">
                            {entry.subject}
                          </td>
                          <td className="p-3.5">
                            {activeOverride ? (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-amber-300">
                                    {getTeacherName(
                                      activeOverride.override
                                        .substituteTeacherId
                                    )}
                                  </span>
                                  <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/40">
                                    Temporary Substitute
                                  </span>
                                </div>
                                <p className="text-xs text-slate-400">
                                  Covering for {getTeacherName(entry.teacherId)}{" "}
                                  ({activeOverride.deactivation.startDate} to{" "}
                                  {activeOverride.deactivation.endDate})
                                </p>
                              </div>
                            ) : (
                              <span className="text-slate-200">
                                {getTeacherName(entry.teacherId)}
                              </span>
                            )}
                          </td>
                          <td className="p-3.5 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setState(
                                  deleteDemoTimetableEntry(state, entry.id)
                                )
                              }
                              className="text-xs text-red-400 hover:underline"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {page === "absences" && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-cyan-400">
                    Daily Absence Management
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Record or remove absences in sessionStorage.
                  </p>
                </div>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  aria-label="Absence date"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>

              <form
                onSubmit={handleAddAbsence}
                className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5"
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <select
                    value={absTeacherId}
                    onChange={(e) => setAbsTeacherId(e.target.value)}
                    required
                    className="rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white"
                  >
                    <option value="">Select active teacher</option>
                    {activeTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={absReason}
                    onChange={(e) => setAbsReason(e.target.value)}
                    placeholder="Reason (optional)"
                    className="rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {ALL_PERIODS.map((p) => {
                    const selected = absPeriods.includes(p)
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() =>
                          setAbsPeriods((prev) =>
                            prev.includes(p)
                              ? prev.filter((x) => x !== p)
                              : [...prev, p].sort((a, b) => a - b)
                          )
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                          selected
                            ? "border-cyan-400 bg-cyan-500 text-slate-950"
                            : "border-slate-700 bg-slate-950 text-slate-300"
                        }`}
                      >
                        P{p}
                      </button>
                    )
                  })}
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  Mark Absent
                </button>
              </form>

              <div className="space-y-3">
                {dailyAbsences.map((absence) => (
                  <div
                    key={absence.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4"
                  >
                    <div>
                      <p className="font-semibold text-white">
                        {getTeacherName(absence.teacherId)}
                      </p>
                      <p className="text-xs text-cyan-300">
                        Periods: {absence.absentPeriods.join(", ")}
                      </p>
                      <p className="text-xs text-slate-400">
                        {absence.reason || "No reason specified"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setState(deleteDemoAbsence(state, absence.id))
                      }
                      className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                    >
                      Remove Absence
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {page === "relief" && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-cyan-400">
                    Relief Assignment Management
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Smart suggestions automatically exclude teachers with
                    classes, absences, unavailabilities, or active custom-period
                    deactivation covers.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    aria-label="Relief date"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                  <button
                    type="button"
                    disabled={!validDate}
                    onClick={() => {
                      void downloadDailyReliefPdf(
                        selectedDate,
                        dailyAssignments,
                        state.teachers,
                        state.schoolName
                      )
                    }}
                    className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
                  >
                    Download Daily PDF
                  </button>
                </div>
              </div>

              {dailyConflicts.length > 0 && (
                <div className="space-y-3 rounded-xl border border-red-700 bg-slate-900 p-5">
                  <h3 className="font-semibold text-red-400">
                    Replacement Conflicts ({dailyConflicts.length})
                  </h3>
                  {dailyConflicts.map((conflict) => {
                    const replacements = getDemoReliefSuggestions(
                      {
                        date: conflict.date,
                        period: conflict.period,
                        absentTeacherId: conflict.absentTeacherId,
                        subject: conflict.subject,
                      },
                      state.teachers,
                      state.timetables,
                      state.absences,
                      state.assignments.filter((a) => a.id !== conflict.id),
                      state.lifetimeCounts,
                      state.unavailabilities,
                      state.deactivations
                    )
                    return (
                      <div
                        key={conflict.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-800 p-3 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-white">
                            P{conflict.period} • {conflict.className} (
                            {conflict.subject})
                          </p>
                          <p className="text-xs text-red-300">
                            Conflicted substitute:{" "}
                            {getTeacherName(conflict.reliefTeacherId)}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {replacements.slice(0, 2).map((rep) => (
                            <button
                              key={rep.teacher.id}
                              type="button"
                              onClick={() =>
                                setState(
                                  replaceDemoReliefAssignment(
                                    state,
                                    conflict.id,
                                    rep.teacher.id
                                  )
                                )
                              }
                              className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                            >
                              Replace with {rep.teacher.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {dailyAffectedLessons.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-400">
                  No affected timetable lessons found for {selectedDate}. Try
                  selecting a weekday with an absence (or mark a teacher absent
                  on the Absences tab).
                </div>
              ) : (
                <div className="space-y-4">
                  {dailyAffectedLessons.map((lesson) => {
                    const existing = dailyAssignments.find(
                      (a) =>
                        a.period === lesson.period &&
                        normalizeSlotText(a.className) ===
                          normalizeSlotText(lesson.className) &&
                        a.absentTeacherId === lesson.teacherId
                    )
                    const suggestions = existing
                      ? []
                      : getDemoReliefSuggestions(
                          {
                            date: selectedDate,
                            period: lesson.period,
                            absentTeacherId: lesson.teacherId,
                            subject: lesson.subject,
                          },
                          state.teachers,
                          state.timetables,
                          state.absences,
                          state.assignments,
                          state.lifetimeCounts,
                          state.unavailabilities,
                          state.deactivations
                        )

                    return (
                      <div
                        key={lesson.id}
                        className="rounded-xl border border-slate-800 bg-slate-900 p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="font-semibold text-white">
                              {lesson.className} — Period {lesson.period} (
                              {lesson.subject})
                            </h3>
                            <p className="text-xs text-slate-400">
                              Absent: {getTeacherName(lesson.teacherId)}
                            </p>
                          </div>
                          {existing ? (
                            <div className="flex items-center gap-3">
                              <span className="text-sm text-green-300">
                                Relief:{" "}
                                <strong>
                                  {getTeacherName(existing.reliefTeacherId)}
                                </strong>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setState(
                                    deleteDemoReliefAssignment(
                                      state,
                                      existing.id
                                    )
                                  )
                                }
                                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                              >
                                Remove
                              </button>
                            </div>
                          ) : (
                            <span className="rounded-full bg-amber-950 px-3 py-1 text-xs text-amber-300">
                              Pending Relief
                            </span>
                          )}
                        </div>

                        {!existing && (
                          <div className="mt-4 grid gap-2 sm:grid-cols-2">
                            {suggestions.slice(0, 4).map((s) => (
                              <div
                                key={s.teacher.id}
                                className="flex items-center justify-between gap-2 rounded-lg bg-slate-800 p-3 text-sm"
                              >
                                <div>
                                  <p className="font-medium text-white">
                                    {s.teacher.name}
                                  </p>
                                  <p className="text-xs text-slate-400">
                                    {s.totalReliefCount} total · {s.reliefCount}{" "}
                                    today
                                    {s.subjectMatch ? " · Same Subject" : ""}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setState(
                                      addDemoReliefAssignment(state, {
                                        date: selectedDate,
                                        period: lesson.period,
                                        className: lesson.className,
                                        absentTeacherId: lesson.teacherId,
                                        reliefTeacherId: s.teacher.id,
                                        subject: lesson.subject,
                                      })
                                    )
                                  }
                                  className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                                >
                                  Assign
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {page === "unplanned" && (
            <section className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-cyan-400">
                  Unplanned Absences &amp; Relief
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Batch-select relief substitutes with live conflict exclusion
                  between periods and save directly to sessionStorage.
                </p>
              </div>

              <div className="grid gap-4 rounded-xl border border-slate-800 bg-slate-900 p-5 md:grid-cols-2">
                <select
                  value={unplannedTeacherId}
                  onChange={(e) => {
                    setUnplannedTeacherId(e.target.value)
                    setUnplannedChoices({})
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white"
                >
                  <option value="">Select active teacher</option>
                  {activeTeachers
                    .filter(
                      (t) =>
                        !getActiveDeactivationForTeacherOnDate(
                          t.id,
                          unplannedDate,
                          state.deactivations
                        )
                    )
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
                <input
                  type="date"
                  value={unplannedDate}
                  onChange={(e) => {
                    setUnplannedDate(e.target.value)
                    setUnplannedChoices({})
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white"
                />
                <input
                  type="text"
                  value={unplannedReason}
                  onChange={(e) => setUnplannedReason(e.target.value)}
                  placeholder="Reason (optional)"
                  className="rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white md:col-span-2"
                />
                <div className="flex flex-wrap gap-2 md:col-span-2">
                  {ALL_PERIODS.map((p) => {
                    const active = unplannedPeriods.includes(p)
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() =>
                          setUnplannedPeriods((prev) =>
                            prev.includes(p)
                              ? prev.filter((x) => x !== p)
                              : [...prev, p].sort((a, b) => a - b)
                          )
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                          active
                            ? "border-cyan-400 bg-cyan-500 text-slate-950"
                            : "border-slate-700 bg-slate-950 text-slate-300"
                        }`}
                      >
                        P{p}
                      </button>
                    )
                  })}
                </div>
              </div>

              {unplannedTeacherId && (
                <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-5">
                  <h3 className="font-semibold text-white">
                    Affected Lessons ({unplannedLessons.length})
                  </h3>
                  {unplannedLessons.map((lesson) => {
                    const previewAssigned: ReliefAssignment[] = [
                      ...state.assignments,
                      ...Object.entries(unplannedChoices)
                        .filter(([id, subId]) => id !== lesson.id && Boolean(subId))
                        .map(([id, subId]) => {
                          const match = unplannedLessons.find(
                            (l) => l.id === id
                          )!
                          return {
                            id: `preview:${id}`,
                            date: unplannedDate,
                            period: match.period,
                            className: match.className,
                            absentTeacherId: match.teacherId,
                            reliefTeacherId: subId,
                            subject: match.subject,
                          }
                        }),
                    ]
                    const options = getDemoReliefSuggestions(
                      {
                        date: unplannedDate,
                        period: lesson.period,
                        absentTeacherId: lesson.teacherId,
                        subject: lesson.subject,
                      },
                      state.teachers,
                      state.timetables,
                      [
                        ...state.absences,
                        {
                          id: "preview-abs",
                          teacherId: unplannedTeacherId,
                          date: unplannedDate,
                          reason: unplannedReason,
                          absentPeriods: unplannedPeriods,
                        },
                      ],
                      previewAssigned,
                      state.lifetimeCounts,
                      state.unavailabilities,
                      state.deactivations
                    )
                    return (
                      <div
                        key={lesson.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-800 p-3 text-sm"
                      >
                        <div>
                          <p className="font-medium text-white">
                            Period {lesson.period} • {lesson.className} (
                            {lesson.subject})
                          </p>
                        </div>
                        <select
                          value={unplannedChoices[lesson.id] ?? ""}
                          onChange={(e) =>
                            setUnplannedChoices((prev) => ({
                              ...prev,
                              [lesson.id]: e.target.value,
                            }))
                          }
                          className="rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-white"
                        >
                          <option value="">Leave pending</option>
                          {options.map((opt) => (
                            <option key={opt.teacher.id} value={opt.teacher.id}>
                              {opt.teacher.name}
                              {opt.subjectMatch ? " (Same Subject)" : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    )
                  })}
                  <button
                    type="button"
                    onClick={handleSaveUnplanned}
                    className="rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
                  >
                    Confirm &amp; Save Unplanned Relief
                  </button>
                </div>
              )}
            </section>
          )}

          {page === "summary" && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-cyan-400">
                    Full School Summary &amp; Reports
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Live summary of the current sessionStorage sandbox state.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReportError("")
                    try {
                      printTeacherReport({
                        type: "annual",
                        year: state.academicYear,
                        schoolName: state.schoolName,
                        teachers: state.teachers,
                        absences: state.absences,
                        reliefs: state.assignments,
                        lifetimeCounts: state.lifetimeCounts,
                      })
                    } catch (err) {
                      setReportError(
                        err instanceof Error
                          ? err.message
                          : "Could not open print preview."
                      )
                    }
                  }}
                  className="rounded-lg border border-cyan-500 px-4 py-2 text-sm font-semibold text-cyan-300 hover:bg-cyan-500/10"
                >
                  Print Annual Summary
                </button>
              </div>

              {reportError && (
                <p className="text-sm text-red-400">{reportError}</p>
              )}

              <input
                type="search"
                value={summaryQuery}
                onChange={(e) => setSummaryQuery(e.target.value)}
                placeholder="Filter teachers by name or subject..."
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-white"
              />

              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 bg-slate-800/70 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="p-3.5">Teacher</th>
                      <th className="p-3.5">Subjects</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5">Lifetime Reliefs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {state.teachers
                      .filter((t) =>
                        `${t.name} ${t.subjects.join(" ")}`
                          .toLowerCase()
                          .includes(summaryQuery.trim().toLowerCase())
                      )
                      .map((t) => (
                        <tr key={t.id}>
                          <td className="p-3.5 font-medium text-white">
                            {t.name}
                          </td>
                          <td className="p-3.5 text-slate-300">
                            {t.subjects.join(", ") || "—"}
                          </td>
                          <td className="p-3.5">
                            <span
                              className={
                                t.active ? "text-green-400" : "text-amber-300"
                              }
                            >
                              {t.active ? "Active" : "Deactivated"}
                            </span>
                          </td>
                          <td className="p-3.5 font-bold text-cyan-400">
                            {state.lifetimeCounts[t.id] ?? 0}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>

      <DemoDeactivationModal
        teacher={deactivatingTeacher}
        academicYear={state.academicYear}
        teachers={state.teachers}
        timetables={state.timetables}
        assignments={state.assignments}
        unavailabilities={state.unavailabilities}
        deactivations={state.deactivations}
        lifetimeCounts={state.lifetimeCounts}
        onClose={() => setDeactivatingTeacher(null)}
        onConfirm={(payload) => {
          const next = deactivateDemoTeacherWithOverrides(state, payload)
          setState(next)
          setDeactivatingTeacher(null)
          setBannerNote(
            `Deactivated ${getTeacherName(payload.teacherId)} (${payload.startDate} to ${payload.endDate}) with ${Object.keys(payload.slotAssignments).length} substitute assignment(s). Open Timetables to inspect the distinct substitute styling.`
          )
        }}
      />
    </div>
  )
}