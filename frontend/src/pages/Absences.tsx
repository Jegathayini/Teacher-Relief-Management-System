import { useEffect, useMemo, useState } from "react"
import type { FormEvent } from "react"
import {
  fetchAbsences,
  createAbsence,
  fetchReliefAssignments,
  deleteAbsence,
} from "../services/api"
import type { Absence, ReliefAssignment, TimetableEntry } from "../types"
import { useSchoolData } from "../context/SchoolDataContext"
import {
  normalizeSlotText,
  getDayName,
  isValidIsoDate,
  isReliefConflict,
  getActiveDeactivationForTeacherOnDate,
} from "../utils/reliefEngine"

const ALL_PERIODS = [1, 2, 3, 4, 5, 6, 7, 8]

type AbsenceMode = "full" | "first" | "second" | "single" | "custom"

function getToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`
}

function Absences() {
  const {
    teachers,
    timetables,
    unavailabilities,
    deactivations,
    connected,
    loading: coreLoading,
    error: coreError,
    refreshCoreData,
  } = useSchoolData()

  const [absences, setAbsences] = useState<Absence[]>([])
  const [assignments, setAssignments] = useState<ReliefAssignment[]>([])
  const [dailyLoading, setDailyLoading] = useState(true)
  const [date, setDate] = useState(getToday)
  const [teacherId, setTeacherId] = useState("")
  const [reason, setReason] = useState("")
  const [absenceMode, setAbsenceMode] = useState<AbsenceMode>("full")
  const [selectedPeriods, setSelectedPeriods] = useState<number[]>([
    ...ALL_PERIODS,
  ])
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    let mounted = true

    async function loadDailyRecords() {
      setDailyLoading(true)
      try {
        const [loadedAbsences, loadedAssignments] = await Promise.all([
          fetchAbsences(),
          fetchReliefAssignments(),
        ])
        if (!mounted) return
        setAbsences(loadedAbsences)
        setAssignments(loadedAssignments)
        setError("")
      } catch (loadError) {
        console.error("Failed to load absence data:", loadError)
        if (mounted) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Failed to load absence records."
          )
        }
      } finally {
        if (mounted) setDailyLoading(false)
      }
    }

    void loadDailyRecords()
    return () => {
      mounted = false
    }
  }, [])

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

  const sortedActiveTeachers = useMemo(
    () =>
      teachers
        .filter((teacher) => teacher.active)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [teachers]
  )

  const dailyAbsences = useMemo(
    () =>
      validDate
        ? absences.filter((absence) => absence.date.trim() === cleanDate)
        : [],
    [absences, cleanDate, validDate]
  )

  const dailyUnavailabilities = useMemo(
    () =>
      validDate
        ? unavailabilities.filter(
            (item) =>
              (item.scope === "date" &&
                (item.date ?? "").trim() === cleanDate) ||
              (item.scope === "weekly" &&
                normalizeSlotText(item.day) === normalizedDay)
          )
        : [],
    [unavailabilities, validDate, cleanDate, normalizedDay]
  )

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

  const assignmentSlotMap = useMemo(() => {
    const map = new Map<string, ReliefAssignment>()
    if (!validDate) return map
    for (const assignment of assignments) {
      if (assignment.date.trim() !== cleanDate) continue
      const key = `${assignment.absentTeacherId}:${assignment.period}:${normalizeSlotText(
        assignment.className
      )}`
      map.set(key, assignment)
    }
    return map
  }, [assignments, cleanDate, validDate])

  const conflictAssignmentIds = useMemo(() => {
    if (!validDate) return new Set<string>()
    return new Set(
      assignments
        .filter(
          (assignment) =>
            assignment.date.trim() === cleanDate &&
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
        )
        .map((assignment) => assignment.id)
    )
  }, [
    validDate,
    assignments,
    cleanDate,
    date,
    timetables,
    absences,
    unavailabilities,
    teachers,
    deactivations,
  ])

  const conflictingAssignments = useMemo(
    () =>
      validDate
        ? assignments.filter(
            (assignment) =>
              assignment.date.trim() === cleanDate &&
              conflictAssignmentIds.has(assignment.id)
          )
        : [],
    [validDate, assignments, cleanDate, conflictAssignmentIds]
  )

  function getTeacherName(id: string): string {
    return teacherMap.get(id)?.name ?? "Unknown Teacher"
  }

  function handleAbsenceModeChange(mode: AbsenceMode) {
    setAbsenceMode(mode)
    if (mode === "full") setSelectedPeriods([...ALL_PERIODS])
    else if (mode === "first") setSelectedPeriods([1, 2, 3, 4])
    else if (mode === "second") setSelectedPeriods([5, 6, 7, 8])
    else if (mode === "single") setSelectedPeriods([1])
    else setSelectedPeriods([])
  }

  function togglePeriod(period: number) {
    setSelectedPeriods((previous) =>
      previous.includes(period)
        ? previous.filter((value) => value !== period)
        : [...previous, period].sort((a, b) => a - b)
    )
  }

  function getAffectedLessons(absence: Absence): TimetableEntry[] {
    if (!normalizedDay) return []
    return timetables
      .filter(
        (entry) =>
          entry.teacherId === absence.teacherId &&
          normalizeSlotText(entry.day) === normalizedDay &&
          absence.absentPeriods.includes(entry.period)
      )
      .sort(
        (a, b) =>
          a.period - b.period ||
          a.className.localeCompare(b.className, undefined, { numeric: true })
      )
  }

  function isSplitPeriod(entry: TimetableEntry): boolean {
    return splitSlotKeys.has(
      `${entry.period}:${normalizeSlotText(entry.className)}`
    )
  }

  function getAssignment(entry: TimetableEntry): ReliefAssignment | undefined {
    return assignmentSlotMap.get(
      `${entry.teacherId}:${entry.period}:${normalizeSlotText(entry.className)}`
    )
  }

  function isAssignmentConflicted(assignment: ReliefAssignment): boolean {
    return conflictAssignmentIds.has(assignment.id)
  }

  const totalAffectedLessons = useMemo(
    () =>
      dailyAbsences.reduce(
        (total, absence) => total + getAffectedLessons(absence).length,
        0
      ),
    [dailyAbsences, timetables, normalizedDay]
  )

  const pendingLessons = useMemo(
    () =>
      dailyAbsences.reduce(
        (total, absence) =>
          total +
          getAffectedLessons(absence).filter((entry) => {
            const assignment = getAssignment(entry)
            return !assignment || isAssignmentConflicted(assignment)
          }).length,
        0
      ),
    [dailyAbsences, timetables, normalizedDay, assignmentSlotMap, conflictAssignmentIds]
  )

  const selectedTeacherDeactivation =
    teacherId && validDate
      ? getActiveDeactivationForTeacherOnDate(teacherId, date, deactivations)
      : undefined

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSaving) return
    setError("")
    setMessage("")

    if (!connected) {
      setError("Supabase is not connected.")
      return
    }
    if (!validDate) {
      setError("Please select a valid date.")
      return
    }
    const chosenTeacher = teacherMap.get(teacherId)
    if (!teacherId || !chosenTeacher?.active) {
      setError("Please select an active teacher.")
      return
    }
    if (selectedPeriods.length === 0) {
      setError("Please select at least one absent period.")
      return
    }

    setIsSaving(true)
    try {
      const [currentAbsences, currentAssignments] = await Promise.all([
        fetchAbsences(),
        fetchReliefAssignments(),
        refreshCoreData(true),
      ])
      setAbsences(currentAbsences)
      setAssignments(currentAssignments)

      const existing = currentAbsences.find(
        (absence) =>
          absence.teacherId === teacherId && absence.date.trim() === cleanDate
      )
      const additionalPeriods = selectedPeriods.filter(
        (period) => !existing?.absentPeriods.includes(period)
      )
      if (additionalPeriods.length === 0) {
        setError(
          "All selected periods are already recorded for this teacher on this date."
        )
        return
      }

      const impactedAssignments = currentAssignments.filter(
        (assignment) =>
          assignment.date.trim() === cleanDate &&
          assignment.reliefTeacherId === teacherId &&
          additionalPeriods.includes(assignment.period)
      )
      if (impactedAssignments.length > 0) {
        const details = impactedAssignments
          .map((assignment) => `P${assignment.period} (${assignment.className})`)
          .join(", ")
        const confirmed = window.confirm(
          `This absence will conflict with ${impactedAssignments.length} existing relief assignment(s): ${details}.\n\n` +
            "You must arrange and confirm replacement teachers afterwards. " +
            "No replacement will happen automatically.\n\nSave the absence and flag these conflicts?"
        )
        if (!confirmed) return
      }

      await createAbsence({
        teacherId,
        date,
        reason: reason.trim(),
        absentPeriods: selectedPeriods,
      })

      const [updatedAbsences, updatedAssignments] = await Promise.all([
        fetchAbsences(),
        fetchReliefAssignments(),
      ])
      setAbsences(updatedAbsences)
      setAssignments(updatedAssignments)
      setTeacherId("")
      setReason("")
      handleAbsenceModeChange("full")
      setMessage(
        impactedAssignments.length > 0
          ? `Absence saved. ${impactedAssignments.length} conflicting relief assignment(s) require administrator-confirmed replacement.`
          : existing
            ? "Additional absent periods merged successfully."
            : "Teacher absence saved to Supabase successfully."
      )
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Failed to save absence."
      )
      try {
        const [latestAbsences, latestAssignments] = await Promise.all([
          fetchAbsences(),
          fetchReliefAssignments(),
        ])
        setAbsences(latestAbsences)
        setAssignments(latestAssignments)
      } catch {
        /* Keep the error visible. */
      }
    } finally {
      setIsSaving(false)
    }
  }

  async function handleRemove(absence: Absence) {
    if (isDeleting) return
    setError("")
    setMessage("")
    if (
      !window.confirm(
        `Remove the entire absence record for ${getTeacherName(absence.teacherId)} on ${absence.date}?`
      )
    ) {
      return
    }
    setIsDeleting(true)
    try {
      await deleteAbsence(absence.id)
      const [updatedAbsences, updatedAssignments] = await Promise.all([
        fetchAbsences(),
        fetchReliefAssignments(),
      ])
      setAbsences(updatedAbsences)
      setAssignments(updatedAssignments)
      setMessage("Absence record removed from Supabase successfully.")
    } catch (removeError) {
      setError(
        removeError instanceof Error
          ? removeError.message
          : "Failed to remove absence."
      )
      try {
        setAbsences(await fetchAbsences())
      } catch {
        /* Keep current data. */
      }
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-cyan-400">
          Daily Absence Management
        </h1>
        <p className="mt-1 text-slate-400">
          Record full-day or period-based absences and identify lessons needing
          relief.
        </p>
        <p className="mt-2 text-sm text-cyan-400" role="status">
          Database: {databaseStatus}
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

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl bg-slate-800 p-5">
          <p className="text-sm text-slate-400">Absent Teachers</p>
          <p className="mt-2 text-3xl font-bold text-white">
            {dailyAbsences.length}
          </p>
        </div>
        <div className="rounded-xl bg-slate-800 p-5">
          <p className="text-sm text-slate-400">Affected Lessons</p>
          <p className="mt-2 text-3xl font-bold text-white">
            {totalAffectedLessons}
          </p>
        </div>
        <div className="rounded-xl bg-slate-800 p-5">
          <p className="text-sm text-slate-400">Pending Relief</p>
          <p className="mt-2 text-3xl font-bold text-amber-400">
            {pendingLessons}
          </p>
        </div>
      </div>

      <form
        onSubmit={(event) => {
          void handleSubmit(event)
        }}
        className="space-y-4 rounded-xl bg-slate-800 p-6"
      >
        <h2 className="text-lg font-semibold text-white">
          Mark Teacher Absent
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="absence-date"
              className="mb-2 block text-sm text-slate-300"
            >
              Date
            </label>
            <input
              id="absence-date"
              type="date"
              value={date}
              required
              onChange={(event) => {
                setDate(event.target.value)
                setMessage("")
                setError("")
              }}
              className="w-full rounded-lg bg-slate-700 p-3 text-white"
            />
          </div>
          <div>
            <label
              htmlFor="absent-teacher"
              className="mb-2 block text-sm text-slate-300"
            >
              Teacher
            </label>
            <select
              id="absent-teacher"
              value={teacherId}
              required
              onChange={(event) => setTeacherId(event.target.value)}
              className="w-full rounded-lg bg-slate-700 p-3 text-white"
            >
              <option value="">Select teacher</option>
              {sortedActiveTeachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name}
                </option>
              ))}
            </select>
            {selectedTeacherDeactivation && (
              <p className="mt-2 text-xs text-amber-300">
                Note: This teacher has an active deactivation period (
                {selectedTeacherDeactivation.startDate} to{" "}
                {selectedTeacherDeactivation.endDate}).
              </p>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <label
            htmlFor="absence-mode"
            className="block text-sm font-medium text-slate-300"
          >
            Absence Duration
          </label>
          <select
            id="absence-mode"
            value={absenceMode}
            onChange={(event) =>
              handleAbsenceModeChange(event.target.value as AbsenceMode)
            }
            className="w-full rounded-lg bg-slate-700 p-3 text-white"
          >
            <option value="full">Full Day (Periods 1–8)</option>
            <option value="first">First Half (Periods 1–4)</option>
            <option value="second">Second Half (Periods 5–8)</option>
            <option value="single">Single Period</option>
            <option value="custom">Custom Periods</option>
          </select>

          {(absenceMode === "single" || absenceMode === "custom") && (
            <div
              className="grid grid-cols-4 gap-3 sm:grid-cols-8"
              role="group"
              aria-label="Absent periods"
            >
              {ALL_PERIODS.map((period) => {
                const selected = selectedPeriods.includes(period)
                return (
                  <label
                    key={period}
                    className={`flex cursor-pointer items-center justify-center rounded-lg border p-3 text-sm font-semibold focus-within:ring-2 focus-within:ring-cyan-400 ${
                      selected
                        ? "border-cyan-400 bg-cyan-500 text-slate-950"
                        : "border-slate-600 bg-slate-700 text-white"
                    }`}
                  >
                    <input
                      type={absenceMode === "single" ? "radio" : "checkbox"}
                      name={
                        absenceMode === "single"
                          ? "single-absence-period"
                          : undefined
                      }
                      checked={selected}
                      onChange={() => {
                        if (absenceMode === "single") setSelectedPeriods([period])
                        else togglePeriod(period)
                      }}
                      className="sr-only"
                    />
                    P{period}
                  </label>
                )
              })}
            </div>
          )}

          <p className="text-xs text-slate-400">
            Selected periods:{" "}
            {selectedPeriods.length > 0
              ? selectedPeriods.map((period) => `P${period}`).join(", ")
              : "None"}
          </p>
        </div>

        <div>
          <label
            htmlFor="absence-reason"
            className="mb-2 block text-sm text-slate-300"
          >
            Reason (Optional)
          </label>
          <input
            id="absence-reason"
            type="text"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Medical leave, school duty..."
            className="w-full rounded-lg bg-slate-700 p-3 text-white"
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm text-green-400">
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={isSaving || isDeleting || !connected}
          className="rounded-lg bg-cyan-500 px-5 py-3 font-semibold text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isSaving ? "Saving..." : "Mark Absent"}
        </button>
      </form>

      {conflictingAssignments.length > 0 && (
        <div
          className="rounded-xl border border-amber-500/50 bg-slate-800 p-6"
          role="alert"
        >
          <h2 className="text-lg font-semibold text-amber-300">
            Conflicting Relief Assignments ({conflictingAssignments.length})
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            These assigned substitute teachers are absent, unavailable,
            inactive, covering a long-term deactivation override, or
            double-booked during their relief periods. An administrator must
            confirm replacements; no changes are made automatically.
          </p>
          <ul className="mt-3 space-y-2 text-sm text-white">
            {conflictingAssignments.map((assignment) => (
              <li key={assignment.id} className="rounded-lg bg-slate-700 p-3">
                Period {assignment.period} — {assignment.className} —{" "}
                {getTeacherName(assignment.reliefTeacherId)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {dailyUnavailabilities.length > 0 && (
        <div className="rounded-xl border border-amber-700/40 bg-slate-800 p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-amber-300">
              Period-Level Unavailability for {date}
            </h2>
            <span className="text-xs text-slate-400">
              Excluded from relief suggestions
            </span>
          </div>
          <div className="space-y-2">
            {dailyUnavailabilities.map((item) => {
              const scheduledOverlap = timetables.filter(
                (entry) =>
                  entry.teacherId === item.teacherId &&
                  normalizeSlotText(entry.day) === normalizedDay &&
                  item.periods.includes(entry.period)
              )
              return (
                <div
                  key={item.id}
                  className="rounded-lg bg-slate-700 p-3 text-sm"
                >
                  <p className="font-semibold text-white">
                    {getTeacherName(item.teacherId)}{" "}
                    <span className="ml-2 text-xs font-normal text-amber-300">
                      ({item.scope === "date" ? "Date" : `Weekly ${item.day}`})
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-cyan-300">
                    Unavailable periods:{" "}
                    {item.periods.map((p) => `P${p}`).join(", ")}
                    {item.reason ? ` — ${item.reason}` : ""}
                  </p>
                  {scheduledOverlap.length > 0 && (
                    <p className="mt-1 text-xs text-amber-300">
                      Note: Has scheduled class(es) during{" "}
                      {scheduledOverlap
                        .map((e) => `P${e.period} (${e.className})`)
                        .join(", ")}
                      ; record an absence above if relief cover is required.
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="rounded-xl bg-slate-800 p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">
            Absences for {date || "No date selected"}
          </h2>
          <span className="text-sm text-slate-400">{dayName}</span>
        </div>

        {dailyAbsences.length === 0 ? (
          <p className="rounded-lg bg-slate-700 p-5 text-slate-300">
            No absences recorded for this date.
          </p>
        ) : (
          <div className="space-y-4">
            {dailyAbsences.map((absence) => {
              const lessons = getAffectedLessons(absence)
              return (
                <div key={absence.id} className="rounded-lg bg-slate-700 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-white">
                        {getTeacherName(absence.teacherId)}
                      </h3>
                      <p className="mt-1 text-sm text-slate-300">
                        {absence.reason || "No reason specified"}
                      </p>
                      <p className="mt-1 text-sm text-cyan-300">
                        Absent periods: {absence.absentPeriods.join(", ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isDeleting || isSaving || !connected}
                      title="Remove the entire Supabase absence record"
                      onClick={() => {
                        void handleRemove(absence)
                      }}
                      className="rounded-lg bg-red-600 px-3 py-2 text-sm text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {isDeleting ? "Removing..." : "Remove Absence"}
                    </button>
                  </div>

                  <div className="mt-4">
                    <h4 className="mb-2 text-sm font-semibold text-cyan-300">
                      Affected Lessons ({lessons.length})
                    </h4>
                    {lessons.length === 0 ? (
                      <p className="text-sm text-slate-400">
                        No scheduled lessons during the selected absent periods.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {lessons.map((entry) => {
                          const assignment = getAssignment(entry)
                          const conflict = assignment
                            ? isAssignmentConflicted(assignment)
                            : false
                          return (
                            <div
                              key={entry.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-800 p-3 text-sm"
                            >
                              <div>
                                <span className="font-medium text-white">
                                  Period {entry.period} • {entry.className}
                                </span>
                                {isSplitPeriod(entry) && (
                                  <span className="ml-2 rounded bg-cyan-950 px-2 py-0.5 text-xs text-cyan-300">
                                    Split Period
                                  </span>
                                )}
                                <p className="text-xs text-slate-400">
                                  {entry.subject}
                                  {assignment
                                    ? ` · Relief: ${getTeacherName(assignment.reliefTeacherId)}`
                                    : ""}
                                </p>
                              </div>
                              <span
                                className={`font-medium ${
                                  conflict
                                    ? "text-red-400"
                                    : assignment
                                      ? "text-green-400"
                                      : "text-amber-400"
                                }`}
                              >
                                {conflict
                                  ? "Replacement Required"
                                  : assignment
                                    ? "Relief Assigned"
                                    : "Pending Relief"}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}

export default Absences