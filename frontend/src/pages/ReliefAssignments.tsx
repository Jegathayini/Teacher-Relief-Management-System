import { useEffect, useMemo, useState } from "react"
import {
  fetchAbsences,
  fetchReliefAssignments,
  fetchSchoolReliefCounts,
  createReliefAssignment,
  deleteReliefAssignment,
  replaceReliefAssignment,
} from "../services/api"
import type { Absence, ReliefAssignment, TimetableEntry } from "../types"
import { useSchoolData } from "../context/SchoolDataContext"
import { downloadDailyReliefPdf } from "../utils/dailyReliefPdf"
import {
  normalizeSlotText,
  getDayName,
  isValidIsoDate,
  getReliefSuggestions,
  isTeacherAbsentDuringPeriod,
  isTeacherUnavailableDuringPeriod,
  isTeacherCoveringOverrideOnDate,
  isReliefConflict,
} from "../utils/reliefEngine"

function getToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`
}

export default function ReliefAssignments() {
  const {
    teachers,
    timetables,
    unavailabilities,
    deactivations,
    lifetimeCounts,
    schoolName,
    connected,
    loading: coreLoading,
    error: coreError,
    setLifetimeCounts,
    refreshCoreData,
  } = useSchoolData()

  const [absences, setAbsences] = useState<Absence[]>([])
  const [assignments, setAssignments] = useState<ReliefAssignment[]>([])
  const [dailyLoading, setDailyLoading] = useState(true)
  const [date, setDate] = useState(getToday)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [busyId, setBusyId] = useState<string | null>(null)
  const [exportingPdf, setExportingPdf] = useState(false)

  async function refreshDailyAndCounts() {
    const [loadedAbsences, loadedAssignments, loadedCounts] =
      await Promise.all([
        fetchAbsences(),
        fetchReliefAssignments(),
        fetchSchoolReliefCounts(),
      ])
    setAbsences(loadedAbsences)
    setAssignments(loadedAssignments)
    setLifetimeCounts(loadedCounts)
  }

  async function refreshAll() {
    await Promise.all([refreshCoreData(true), refreshDailyAndCounts()])
  }

  useEffect(() => {
    let cancelled = false

    async function loadData() {
      setDailyLoading(true)
      try {
        const [loadedAbsences, loadedAssignments, loadedCounts] =
          await Promise.all([
            fetchAbsences(),
            fetchReliefAssignments(),
            fetchSchoolReliefCounts(),
          ])
        if (cancelled) return
        setAbsences(loadedAbsences)
        setAssignments(loadedAssignments)
        setLifetimeCounts(loadedCounts)
        setError("")
      } catch (cause) {
        if (cancelled) return
        console.error("Failed to load relief data:", cause)
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not load relief records."
        )
      } finally {
        if (!cancelled) setDailyLoading(false)
      }
    }

    void loadData()
    return () => {
      cancelled = true
    }
  }, [setLifetimeCounts])

  const databaseStatus =
    coreLoading || dailyLoading
      ? "Loading Supabase data..."
      : connected
        ? "Connected to Supabase"
        : "Supabase connection failed"

  const validDate = isValidIsoDate(date)
  const dayName = validDate ? getDayName(date) : ""
  const normalizedDay = normalizeSlotText(dayName)
  const cleanDate = date.trim()

  const teacherMap = useMemo(
    () => new Map(teachers.map((teacher) => [teacher.id, teacher])),
    [teachers]
  )

  function getTeacherName(id: string): string {
    return teacherMap.get(id)?.name ?? "Unknown Teacher"
  }

  const dailyAssignments = useMemo(
    () =>
      validDate
        ? assignments.filter(
            (assignment) => assignment.date.trim() === cleanDate
          )
        : [],
    [validDate, assignments, cleanDate]
  )

  const conflictingAssignments = useMemo(
    () =>
      dailyAssignments.filter((assignment) =>
        isReliefConflict(
          assignment.reliefTeacherId,
          date,
          assignment.period,
          timetables,
          absences,
          assignments,
          assignment.id,
          unavailabilities,
          teachers,
          deactivations
        )
      ),
    [
      dailyAssignments,
      date,
      timetables,
      absences,
      assignments,
      unavailabilities,
      teachers,
      deactivations,
    ]
  )

  const conflictIdSet = useMemo(
    () => new Set(conflictingAssignments.map((item) => item.id)),
    [conflictingAssignments]
  )

  const assignmentSlotMap = useMemo(() => {
    const map = new Map<string, ReliefAssignment>()
    for (const assignment of dailyAssignments) {
      map.set(
        `${assignment.period}:${normalizeSlotText(assignment.className)}:${assignment.absentTeacherId}`,
        assignment
      )
    }
    return map
  }, [dailyAssignments])

  const splitSlotKeys = useMemo(() => {
    const counts = new Map<string, number>()
    if (!normalizedDay) return new Set<string>()
    for (const entry of timetables) {
      if (normalizeSlotText(entry.day) !== normalizedDay) continue
      const key = `${entry.period}:${normalizeSlotText(entry.className)}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    const split = new Set<string>()
    counts.forEach((count, key) => {
      if (count > 1) split.add(key)
    })
    return split
  }, [timetables, normalizedDay])

  function getConflictReason(assignment: ReliefAssignment): string {
    const teacher = teacherMap.get(assignment.reliefTeacherId)
    if (!teacher) {
      return "Assigned substitute teacher record no longer exists"
    }
    if (!teacher.active) {
      return "Assigned substitute teacher is inactive or deactivated"
    }
    if (
      isTeacherAbsentDuringPeriod(
        assignment.reliefTeacherId,
        date,
        assignment.period,
        absences
      )
    ) {
      return "Absent during assigned period"
    }
    if (
      isTeacherUnavailableDuringPeriod(
        assignment.reliefTeacherId,
        date,
        assignment.period,
        unavailabilities
      )
    ) {
      return "Marked unavailable during assigned period"
    }
    if (
      isTeacherCoveringOverrideOnDate(
        assignment.reliefTeacherId,
        dayName,
        assignment.period,
        date,
        deactivations
      )
    ) {
      return "Covering a custom-period deactivation timetable override during this period"
    }
    const hasRegularClass = timetables.some(
      (entry) =>
        entry.teacherId === assignment.reliefTeacherId &&
        normalizeSlotText(entry.day) === normalizedDay &&
        entry.period === assignment.period
    )
    if (hasRegularClass) {
      return "Scheduled for a regular class during this period"
    }
    return "Double-booked for another relief assignment during this period"
  }

  function findAssignment(entry: TimetableEntry): ReliefAssignment | undefined {
    return assignmentSlotMap.get(
      `${entry.period}:${normalizeSlotText(entry.className)}:${entry.teacherId}`
    )
  }

  function isSplitPeriod(entry: TimetableEntry): boolean {
    return splitSlotKeys.has(
      `${entry.period}:${normalizeSlotText(entry.className)}`
    )
  }

  const affectedLessons = useMemo(() => {
    if (!normalizedDay) return []
    return timetables
      .filter(
        (entry) =>
          normalizeSlotText(entry.day) === normalizedDay &&
          isTeacherAbsentDuringPeriod(
            entry.teacherId,
            date,
            entry.period,
            absences
          )
      )
      .sort(
        (a, b) =>
          a.period - b.period ||
          a.className.localeCompare(b.className, undefined, {
            numeric: true,
          }) ||
          (teacherMap.get(a.teacherId)?.name ?? "").localeCompare(
            teacherMap.get(b.teacherId)?.name ?? ""
          )
      )
  }, [normalizedDay, timetables, date, absences, teacherMap])

  const assignedLessons = useMemo(
    () =>
      affectedLessons.filter((entry) => {
        const assignment = findAssignment(entry)
        return Boolean(assignment && !conflictIdSet.has(assignment.id))
      }),
    [affectedLessons, assignmentSlotMap, conflictIdSet]
  )

  const pendingLessons = useMemo(
    () => affectedLessons.filter((entry) => !findAssignment(entry)),
    [affectedLessons, assignmentSlotMap]
  )

  async function handleAssign(entry: TimetableEntry, reliefTeacherId: string) {
    if (busyId || !connected) return
    setBusyId(entry.id)
    setError("")
    setSuccess("")
    try {
      await createReliefAssignment({
        date,
        period: entry.period,
        className: entry.className,
        absentTeacherId: entry.teacherId,
        reliefTeacherId,
        subject: entry.subject,
      })
      await refreshDailyAndCounts()
      setSuccess(`Assigned ${getTeacherName(reliefTeacherId)} for relief.`)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Failed to save relief assignment."
      )
      try {
        await refreshDailyAndCounts()
      } catch {
        /* Retain last loaded data. */
      }
    } finally {
      setBusyId(null)
    }
  }

  async function handleRemoveAssignment(assignment: ReliefAssignment) {
    if (busyId || !connected) return
    if (
      !window.confirm(
        `Remove the relief assignment for ${assignment.className}, Period ${assignment.period}?`
      )
    ) {
      return
    }
    setBusyId(assignment.id)
    setError("")
    setSuccess("")
    try {
      await deleteReliefAssignment(assignment.id)
      await refreshDailyAndCounts()
      setSuccess("Relief assignment removed.")
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Failed to remove relief assignment."
      )
      try {
        await refreshDailyAndCounts()
      } catch {
        /* Retain last loaded data. */
      }
    } finally {
      setBusyId(null)
    }
  }

  async function handleReplaceAssignment(
    assignment: ReliefAssignment,
    newTeacherId: string
  ) {
    if (busyId || !connected) return
    const newTeacher = teacherMap.get(newTeacherId)
    if (!newTeacher?.active || newTeacherId === assignment.reliefTeacherId) {
      setError("Select a different active replacement teacher.")
      return
    }
    if (
      !window.confirm(
        `Replace ${getTeacherName(assignment.reliefTeacherId)} with ${newTeacher.name}\n` +
          `for ${assignment.className}, Period ${assignment.period} on ${assignment.date}?\n\n` +
          "This will update the assignment and record replacement history."
      )
    ) {
      return
    }
    setBusyId(assignment.id)
    setError("")
    setSuccess("")
    try {
      await replaceReliefAssignment(assignment.id, newTeacherId)
      await refreshDailyAndCounts()
      setSuccess(`Relief teacher replaced with ${newTeacher.name}.`)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Failed to replace relief teacher."
      )
      try {
        await refreshDailyAndCounts()
      } catch {
        /* Retain last loaded data. */
      }
    } finally {
      setBusyId(null)
    }
  }

  async function handleDownloadPdf() {
    if (exportingPdf || !connected || !validDate) return
    setExportingPdf(true)
    setError("")
    try {
      await downloadDailyReliefPdf(date, dailyAssignments, teachers, schoolName)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not generate the PDF."
      )
    } finally {
      setExportingPdf(false)
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-cyan-400">
          Relief Assignment Management
        </h1>
        <p className="mt-1 text-slate-400">
          Find available teachers, assign relief, and resolve substitute
          conflicts.
        </p>
        <p className="mt-2 text-sm text-cyan-400" role="status">
          Database: {databaseStatus}
        </p>
        <p className="mt-1 text-sm text-amber-300">
          Assignments are saved directly to Supabase. Replacements require
          administrator confirmation.
        </p>
      </div>

      {coreError && (
        <p
          role="alert"
          className="rounded-lg border border-red-800 bg-red-950 p-4 text-sm text-red-300"
        >
          {coreError}
        </p>
      )}

      <div className="rounded-xl bg-slate-800 p-5">
        <label
          htmlFor="relief-date"
          className="mb-2 block text-sm text-slate-300"
        >
          Select Date
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <input
            id="relief-date"
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value)
              setError("")
              setSuccess("")
            }}
            className="rounded-lg bg-slate-700 p-3 text-white"
          />
          <span className="text-sm text-slate-400">{dayName}</span>
          <button
            type="button"
            disabled={busyId !== null || exportingPdf || !connected || !validDate}
            onClick={() => {
              void handleDownloadPdf()
            }}
            className="rounded-lg bg-cyan-500 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {exportingPdf ? "Generating PDF..." : "Download Daily PDF"}
          </button>
          <button
            type="button"
            disabled={busyId !== null}
            onClick={() => {
              setError("")
              setSuccess("")
              void refreshAll().catch((cause: unknown) => {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "Could not refresh data."
                )
              })
            }}
            className="rounded-lg bg-slate-700 px-4 py-3 text-sm text-white hover:bg-slate-600 disabled:opacity-40"
          >
            Refresh Data
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        {[
          {
            label: "Affected Lessons",
            count: affectedLessons.length,
            color: "text-white",
          },
          {
            label: "Relief Assigned",
            count: assignedLessons.length,
            color: "text-green-400",
          },
          {
            label: "Pending Relief",
            count: pendingLessons.length,
            color: "text-amber-400",
          },
          {
            label: "Replacement Conflicts",
            count: conflictingAssignments.length,
            color: "text-red-400",
          },
        ].map((item) => (
          <div key={item.label} className="rounded-xl bg-slate-800 p-5">
            <p className="text-sm text-slate-400">{item.label}</p>
            <p className={`mt-2 text-3xl font-bold ${item.color}`}>
              {item.count}
            </p>
          </div>
        ))}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-800 bg-red-950 p-4 text-red-300"
        >
          {error}
        </p>
      )}
      {success && (
        <p
          role="status"
          className="rounded-lg border border-green-800 bg-green-950 p-4 text-green-300"
        >
          {success}
        </p>
      )}

      {conflictingAssignments.length > 0 && (
        <div className="space-y-4 rounded-xl border border-red-700 bg-slate-800 p-6">
          <div>
            <h2 className="text-xl font-semibold text-red-400">
              Relief Assignment Conflicts
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              {conflictingAssignments.length} assignment(s) have a substitute
              teacher who is absent, marked unavailable, inactive, covering a
              long-term deactivation override, or double-booked during the
              assigned period. Confirm a replacement below.
            </p>
          </div>

          {conflictingAssignments.map((assignment) => {
            const suggestions = getReliefSuggestions(
              {
                date: assignment.date,
                period: assignment.period,
                absentTeacherId: assignment.absentTeacherId,
                subject: assignment.subject,
              },
              teachers,
              timetables,
              absences,
              assignments.filter((existing) => existing.id !== assignment.id),
              lifetimeCounts,
              unavailabilities,
              deactivations
            ).filter(
              (suggestion) =>
                suggestion.teacher.id !== assignment.reliefTeacherId
            )

            return (
              <div
                key={assignment.id}
                className="space-y-3 rounded-lg bg-slate-700 p-4"
              >
                <div>
                  <h3 className="font-semibold text-white">
                    {assignment.className} — Period {assignment.period}
                  </h3>
                  <p className="text-sm text-slate-300">
                    Subject: {assignment.subject}
                  </p>
                  <p className="text-sm text-slate-300">
                    Absent Teacher: {getTeacherName(assignment.absentTeacherId)}
                  </p>
                  <p className="mt-1 text-sm text-red-300">
                    Unavailable Relief Teacher:{" "}
                    {getTeacherName(assignment.reliefTeacherId)} —{" "}
                    {getConflictReason(assignment)}
                  </p>
                </div>

                <h4 className="text-sm font-semibold text-cyan-300">
                  Suggested Replacement Teachers
                </h4>
                {suggestions.length === 0 ? (
                  <p className="text-sm text-amber-300">
                    No eligible replacements found for this period.
                  </p>
                ) : (
                  suggestions.map((suggestion) => (
                    <div
                      key={suggestion.teacher.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-800 p-3"
                    >
                      <div>
                        <p className="font-semibold text-white">
                          {suggestion.teacher.name}
                        </p>
                        <p className="text-xs text-slate-400">
                          {suggestion.totalReliefCount} total ·{" "}
                          {suggestion.reliefCount} today
                        </p>
                        {suggestion.subjectMatch && (
                          <span className="text-xs text-green-400">
                            Same Subject
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => {
                          void handleReplaceAssignment(
                            assignment,
                            suggestion.teacher.id
                          )
                        }}
                        className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {busyId === assignment.id
                          ? "Replacing..."
                          : "Confirm Replacement"}
                      </button>
                    </div>
                  ))
                )}
              </div>
            )
          })}
        </div>
      )}

      <div className="space-y-4">
        <h2 className="text-xl font-semibold text-white">
          Lessons Requiring Relief
        </h2>
        {!connected ? (
          <div className="rounded-xl bg-slate-800 p-6 text-slate-300">
            Waiting for Supabase data. Try refreshing the page.
          </div>
        ) : !validDate ? (
          <div className="rounded-xl bg-slate-800 p-6 text-amber-300">
            Select a valid date to view affected lessons.
          </div>
        ) : affectedLessons.length === 0 ? (
          <div className="rounded-xl bg-slate-800 p-6 text-slate-300">
            No affected lessons found for this date. Check the absences and
            weekly timetable.
          </div>
        ) : (
          affectedLessons.map((entry) => {
            const existingAssignment = findAssignment(entry)
            const hasConflict = existingAssignment
              ? conflictIdSet.has(existingAssignment.id)
              : false
            const suggestions = existingAssignment
              ? []
              : getReliefSuggestions(
                  {
                    date,
                    period: entry.period,
                    absentTeacherId: entry.teacherId,
                    subject: entry.subject,
                  },
                  teachers,
                  timetables,
                  absences,
                  assignments,
                  lifetimeCounts,
                  unavailabilities,
                  deactivations
                )
            const split = isSplitPeriod(entry)

            return (
              <div key={entry.id} className="rounded-xl bg-slate-800 p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-semibold text-white">
                      {entry.className} — Period {entry.period}
                      {split && (
                        <span className="ml-2 rounded bg-cyan-950 px-2 py-0.5 text-xs font-medium text-cyan-300">
                          Split Period
                        </span>
                      )}
                    </h3>
                    <p className="mt-1 text-sm text-slate-300">
                      Subject: {entry.subject}
                    </p>
                    <p className="mt-1 text-sm text-slate-400">
                      Absent Teacher: {getTeacherName(entry.teacherId)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs ${
                      hasConflict
                        ? "bg-red-900 text-red-300"
                        : existingAssignment
                          ? "bg-green-900 text-green-300"
                          : "bg-amber-900 text-amber-300"
                    }`}
                  >
                    {hasConflict
                      ? "Conflict"
                      : existingAssignment
                        ? "Relief Assigned"
                        : "Pending Relief"}
                  </span>
                </div>

                {existingAssignment ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-700 p-4">
                    <p className="text-sm text-white">
                      Assigned Relief Teacher:{" "}
                      <strong>
                        {getTeacherName(existingAssignment.reliefTeacherId)}
                      </strong>
                      {hasConflict && (
                        <span className="ml-2 text-red-300">
                          (Conflict — confirm replacement above)
                        </span>
                      )}
                    </p>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => {
                        void handleRemoveAssignment(existingAssignment)
                      }}
                      className="rounded-lg bg-red-600 px-3 py-2 text-sm text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {busyId === existingAssignment.id
                        ? "Removing..."
                        : "Remove Assignment"}
                    </button>
                  </div>
                ) : suggestions.length === 0 ? (
                  <p className="mt-4 rounded-lg bg-slate-700 p-4 text-sm text-amber-300">
                    No eligible relief teachers available for this period.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    <h4 className="text-sm font-semibold text-cyan-300">
                      Suggested Relief Teachers
                    </h4>
                    {suggestions.map((suggestion, index) => (
                      <div
                        key={suggestion.teacher.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-700 p-4"
                      >
                        <div>
                          <p className="font-semibold text-white">
                            {index + 1}. {suggestion.teacher.name}
                          </p>
                          <p className="mt-1 text-xs text-slate-300">
                            {suggestion.totalReliefCount} total ·{" "}
                            {suggestion.reliefCount} today relief assignments
                          </p>
                          {suggestion.subjectMatch && (
                            <span className="mt-1 inline-block text-xs text-green-400">
                              Same Subject
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => {
                            void handleAssign(entry, suggestion.teacher.id)
                          }}
                          className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {busyId === entry.id ? "Saving..." : "Assign Relief"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      <div className="rounded-xl bg-slate-800 p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">
          Daily Relief Assignment Summary
        </h2>
        {dailyAssignments.length === 0 ? (
          <p className="text-sm text-slate-400">
            No relief assignments recorded for this date.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-600 text-slate-300">
                <tr>
                  <th className="p-3">Period</th>
                  <th className="p-3">Class</th>
                  <th className="p-3">Subject</th>
                  <th className="p-3">Absent Teacher</th>
                  <th className="p-3">Relief Teacher</th>
                </tr>
              </thead>
              <tbody>
                {[...dailyAssignments]
                  .sort(
                    (a, b) =>
                      a.period - b.period ||
                      a.className.localeCompare(b.className, undefined, {
                        numeric: true,
                      }) ||
                      getTeacherName(a.absentTeacherId).localeCompare(
                        getTeacherName(b.absentTeacherId)
                      )
                  )
                  .map((assignment) => {
                    const hasConflict = conflictIdSet.has(assignment.id)
                    return (
                      <tr
                        key={assignment.id}
                        className="border-b border-slate-700 text-white"
                      >
                        <td className="p-3">{assignment.period}</td>
                        <td className="p-3">{assignment.className}</td>
                        <td className="p-3">{assignment.subject}</td>
                        <td className="p-3">
                          {getTeacherName(assignment.absentTeacherId)}
                        </td>
                        <td className="p-3">
                          <span
                            className={
                              hasConflict
                                ? "font-semibold text-red-400"
                                : "text-cyan-300"
                            }
                          >
                            {getTeacherName(assignment.reliefTeacherId)}
                            {hasConflict ? " (Conflict)" : ""}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}