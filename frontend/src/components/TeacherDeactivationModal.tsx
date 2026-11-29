import { useEffect, useMemo, useState } from "react"
import type {
  DeactivationPeriodType,
  ReliefAssignment,
  Teacher,
  TeacherDeactivation,
  TeacherUnavailability,
  TimetableEntry,
} from "../types"
import {
  deactivateTeacherWithOverrides,
  fetchReliefAssignments,
} from "../services/api"
import {
  getDeactivationModalSuggestions,
  getWeekdaysInRange,
  isValidIsoDate,
  normalizeSlotText,
} from "../utils/reliefEngine"

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]

type Props = {
  teacher: Teacher | null
  teachers: Teacher[]
  timetables: TimetableEntry[]
  unavailabilities: TeacherUnavailability[]
  deactivations: TeacherDeactivation[]
  lifetimeCounts: Record<string, number>
  onClose: () => void
  onDeactivated: (message: string) => Promise<void> | void
}

function getTodayIso(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`
}

function getMonthBounds(year: number, month: number): {
  startDate: string
  endDate: string
  label: string
} {
  const m = String(month).padStart(2, "0")
  const lastDay = new Date(year, month, 0).getDate()
  const monthName = new Date(year, month - 1, 1).toLocaleString("en-US", {
    month: "long",
  })
  return {
    startDate: `${year}-${m}-01`,
    endDate: `${year}-${m}-${String(lastDay).padStart(2, "0")}`,
    label: `${monthName} ${year}`,
  }
}

export default function TeacherDeactivationModal({
  teacher,
  teachers,
  timetables,
  unavailabilities,
  deactivations,
  lifetimeCounts,
  onClose,
  onDeactivated,
}: Props) {
  const today = getTodayIso()
  const currentYear = new Date().getFullYear()
  const currentMonth = new Date().getMonth() + 1

  const [periodType, setPeriodType] =
    useState<DeactivationPeriodType>("date_range")
  const [customStart, setCustomStart] = useState(today)
  const [customEnd, setCustomEnd] = useState(today)
  const [selectedMonth, setSelectedMonth] = useState(currentMonth)
  const [selectedYear, setSelectedYear] = useState(currentYear)
  const [reason, setReason] = useState("")
  const [slotAssignments, setSlotAssignments] = useState<
    Record<string, string>
  >({})
  const [assignments, setAssignments] = useState<ReliefAssignment[]>([])
  const [loadingAssignments, setLoadingAssignments] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [modalError, setModalError] = useState("")

  useEffect(() => {
    if (!teacher) return
    setPeriodType("date_range")
    setCustomStart(today)
    setCustomEnd(today)
    setSelectedMonth(currentMonth)
    setSelectedYear(currentYear)
    setReason("")
    setSlotAssignments({})
    setModalError("")

    let active = true
    setLoadingAssignments(true)
    void fetchReliefAssignments()
      .then((rows) => {
        if (!active) return
        setAssignments(rows)
      })
      .catch((err) => {
        if (!active) return
        setModalError(
          err instanceof Error
            ? `Failed to load existing relief assignments: ${err.message}`
            : "Failed to load existing relief assignments."
        )
      })
      .finally(() => {
        if (active) setLoadingAssignments(false)
      })

    return () => {
      active = false
    }
  }, [teacher, today, currentMonth, currentYear])

  const resolvedRange = useMemo(() => {
    if (periodType === "month") {
      return getMonthBounds(selectedYear, selectedMonth)
    }
    if (periodType === "annual") {
      return {
        startDate: `${selectedYear}-01-01`,
        endDate: `${selectedYear}-12-31`,
        label: `Academic Year ${selectedYear}`,
      }
    }
    return {
      startDate: customStart,
      endDate: customEnd,
      label: "",
    }
  }, [periodType, selectedYear, selectedMonth, customStart, customEnd])

  const validRange =
    isValidIsoDate(resolvedRange.startDate) &&
    isValidIsoDate(resolvedRange.endDate) &&
    resolvedRange.startDate <= resolvedRange.endDate

  const affectedWeekdays = useMemo(() => {
    if (!validRange) return []
    return getWeekdaysInRange(resolvedRange.startDate, resolvedRange.endDate)
  }, [validRange, resolvedRange.startDate, resolvedRange.endDate])

  const affectedEntries = useMemo(() => {
    if (!teacher || affectedWeekdays.length === 0) return []
    const allowedDays = new Set(
      affectedWeekdays.map((day) => normalizeSlotText(day))
    )
    return timetables
      .filter(
        (entry) =>
          entry.teacherId === teacher.id &&
          allowedDays.has(normalizeSlotText(entry.day))
      )
      .sort((a, b) => {
        const dayOrder = WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day)
        if (dayOrder !== 0) return dayOrder
        if (a.period !== b.period) return a.period - b.period
        return a.className.localeCompare(b.className, undefined, { numeric: true })
      })
  }, [teacher, affectedWeekdays, timetables])

  const entriesByWeekday = useMemo(() => {
    return affectedWeekdays.map((day) => ({
      day,
      entries: affectedEntries.filter(
        (entry) => normalizeSlotText(entry.day) === normalizeSlotText(day)
      ),
    }))
  }, [affectedWeekdays, affectedEntries])

  const suggestionsByEntryId = useMemo(() => {
    if (!teacher || !validRange) return {}
    const map: Record<
      string,
      ReturnType<typeof getDeactivationModalSuggestions>
    > = {}
    for (const entry of affectedEntries) {
      map[entry.id] = getDeactivationModalSuggestions({
        absentTeacherId: teacher.id,
        entry,
        startDate: resolvedRange.startDate,
        endDate: resolvedRange.endDate,
        teachers,
        timetables,
        assignments,
        unavailabilities,
        deactivations,
        lifetimeCounts,
        pendingSlotSelections: slotAssignments,
      })
    }
    return map
  }, [
    teacher,
    validRange,
    affectedEntries,
    resolvedRange.startDate,
    resolvedRange.endDate,
    teachers,
    timetables,
    assignments,
    unavailabilities,
    deactivations,
    lifetimeCounts,
    slotAssignments,
  ])

  if (!teacher) return null

  const assignedCount = affectedEntries.filter((entry) => {
    const selectedId = slotAssignments[entry.id]
    if (!selectedId) return false
    return (suggestionsByEntryId[entry.id] ?? []).some(
      (candidate) => candidate.teacher.id === selectedId
    )
  }).length

  const allSlotsAssigned =
    validRange &&
    !loadingAssignments &&
    assignedCount === affectedEntries.length

  function handleSlotSelect(entryId: string, substituteId: string) {
    setModalError("")
    setSlotAssignments((previous) => {
      const next = { ...previous }
      if (!substituteId) {
        delete next[entryId]
      } else {
        next[entryId] = substituteId
      }
      return next
    })
  }

  async function handleConfirm() {
    if (!teacher || submitting) return
    if (!validRange) {
      setModalError("Please select a valid deactivation start and end date.")
      return
    }
    if (!allSlotsAssigned) {
      setModalError(
        "Assign an available substitute teacher to every affected timetable period before confirming."
      )
      return
    }

    setSubmitting(true)
    setModalError("")
    try {
      const overrides = affectedEntries.map((entry) => ({
        timetableEntryId: entry.id,
        substituteTeacherId: slotAssignments[entry.id],
      }))

      await deactivateTeacherWithOverrides({
        teacherId: teacher.id,
        periodType,
        startDate: resolvedRange.startDate,
        endDate: resolvedRange.endDate,
        monthLabel: resolvedRange.label,
        reason,
        overrides,
      })

      await onDeactivated(
        `${teacher.name} deactivated (${resolvedRange.startDate} to ${resolvedRange.endDate}) with ${overrides.length} temporary substitute period(s) assigned.`
      )
      onClose()
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : "Failed to deactivate teacher."
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="deact-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div>
            <h2
              id="deact-modal-title"
              className="text-xl font-bold text-cyan-400"
            >
              Deactivate Teacher &amp; Assign Period Substitutes
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Teacher: <strong className="text-white">{teacher.name}</strong> (
              {teacher.subjects.join(", ") || "No subjects"})
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
          >
            Cancel
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="grid gap-4 rounded-xl border border-slate-800 bg-slate-800/70 p-4 md:grid-cols-3">
            <div>
              <label
                htmlFor="deact-period-type"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400"
              >
                Deactivation Period
              </label>
              <select
                id="deact-period-type"
                disabled={submitting}
                value={periodType}
                onChange={(e) => {
                  setPeriodType(e.target.value as DeactivationPeriodType)
                  setSlotAssignments({})
                  setModalError("")
                }}
                className="w-full rounded-lg border border-slate-600 bg-slate-950 p-2.5 text-sm text-white"
              >
                <option value="date_range">Custom Date Range</option>
                <option value="month">Month-wise</option>
                <option value="annual">Annual / Full Year</option>
              </select>
            </div>

            {periodType === "date_range" && (
              <>
                <div>
                  <label
                    htmlFor="deact-start"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400"
                  >
                    Start Date
                  </label>
                  <input
                    id="deact-start"
                    type="date"
                    disabled={submitting}
                    value={customStart}
                    onChange={(e) => {
                      setCustomStart(e.target.value)
                      setSlotAssignments({})
                    }}
                    className="w-full rounded-lg border border-slate-600 bg-slate-950 p-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="deact-end"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400"
                  >
                    End Date
                  </label>
                  <input
                    id="deact-end"
                    type="date"
                    disabled={submitting}
                    value={customEnd}
                    onChange={(e) => {
                      setCustomEnd(e.target.value)
                      setSlotAssignments({})
                    }}
                    className="w-full rounded-lg border border-slate-600 bg-slate-950 p-2.5 text-sm text-white"
                  />
                </div>
              </>
            )}

            {periodType === "month" && (
              <>
                <div>
                  <label
                    htmlFor="deact-month"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400"
                  >
                    Month
                  </label>
                  <select
                    id="deact-month"
                    disabled={submitting}
                    value={selectedMonth}
                    onChange={(e) => {
                      setSelectedMonth(Number(e.target.value))
                      setSlotAssignments({})
                    }}
                    className="w-full rounded-lg border border-slate-600 bg-slate-950 p-2.5 text-sm text-white"
                  >
                    {[
                      "January",
                      "February",
                      "March",
                      "April",
                      "May",
                      "June",
                      "July",
                      "August",
                      "September",
                      "October",
                      "November",
                      "December",
                    ].map((label, idx) => (
                      <option key={label} value={idx + 1}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="deact-month-year"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400"
                  >
                    Year
                  </label>
                  <input
                    id="deact-month-year"
                    type="number"
                    min={2000}
                    max={2200}
                    disabled={submitting}
                    value={selectedYear}
                    onChange={(e) => {
                      setSelectedYear(Number(e.target.value) || currentYear)
                      setSlotAssignments({})
                    }}
                    className="w-full rounded-lg border border-slate-600 bg-slate-950 p-2.5 text-sm text-white"
                  />
                </div>
              </>
            )}

            {periodType === "annual" && (
              <div>
                <label
                  htmlFor="deact-annual-year"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400"
                >
                  Academic Year
                </label>
                <input
                  id="deact-annual-year"
                  type="number"
                  min={2000}
                  max={2200}
                  disabled={submitting}
                  value={selectedYear}
                  onChange={(e) => {
                    setSelectedYear(Number(e.target.value) || currentYear)
                    setSlotAssignments({})
                  }}
                  className="w-full rounded-lg border border-slate-600 bg-slate-950 p-2.5 text-sm text-white"
                />
              </div>
            )}

            <div className="md:col-span-3">
              <label
                htmlFor="deact-reason"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400"
              >
                Deactivation Reason (Optional)
              </label>
              <input
                id="deact-reason"
                type="text"
                disabled={submitting}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Medical leave, maternity leave, study sabbatical..."
                className="w-full rounded-lg border border-slate-600 bg-slate-950 p-2.5 text-sm text-white"
              />
            </div>
          </div>

          {loadingAssignments ? (
            <p className="text-sm text-slate-400">
              Checking existing relief schedules for conflicts...
            </p>
          ) : !validRange ? (
            <p className="rounded-lg border border-red-800 bg-red-950/40 p-3 text-sm text-red-300">
              Select a valid date range where the end date is on or after the
              start date.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-800/50 px-4 py-3 text-xs text-slate-300">
                <span>
                  Effective Period:{" "}
                  <strong className="text-cyan-300">
                    {resolvedRange.startDate} to {resolvedRange.endDate}
                  </strong>
                </span>
                <span>
                  Assigned:{" "}
                  <strong
                    className={
                      allSlotsAssigned ? "text-green-400" : "text-amber-300"
                    }
                  >
                    {assignedCount} / {affectedEntries.length}
                  </strong>{" "}
                  affected timetable period(s)
                </span>
              </div>

              {affectedEntries.length === 0 ? (
                <div className="rounded-xl border border-slate-700 bg-slate-800/60 p-5 text-sm text-slate-300">
                  No regular timetable classes are scheduled for {teacher.name}{" "}
                  on the weekdays within this period. You can confirm
                  deactivation immediately.
                </div>
              ) : (
                entriesByWeekday
                  .filter((group) => group.entries.length > 0)
                  .map((group) => (
                    <div
                      key={group.day}
                      className="rounded-xl border border-slate-700 bg-slate-800/70 p-4"
                    >
                      <h3 className="text-base font-semibold text-cyan-300">
                        {group.day}{" "}
                        <span className="text-xs font-normal text-slate-400">
                          ({group.entries.length} period
                          {group.entries.length === 1 ? "" : "s"})
                        </span>
                      </h3>
                      <div className="mt-3 space-y-3">
                        {group.entries.map((entry) => {
                          const suggestions =
                            suggestionsByEntryId[entry.id] ?? []
                          const selectedId = slotAssignments[entry.id] ?? ""
                          const isValidSelection = suggestions.some(
                            (item) => item.teacher.id === selectedId
                          )

                          return (
                            <div
                              key={entry.id}
                              className="grid gap-3 rounded-lg border border-slate-700 bg-slate-900 p-3 md:grid-cols-2 md:items-center"
                            >
                              <div>
                                <p className="font-semibold text-white">
                                  Period {entry.period} • {entry.className}
                                </p>
                                <p className="text-xs text-slate-400">
                                  Subject: {entry.subject}
                                </p>
                              </div>
                              <div>
                                <label
                                  htmlFor={`deact-sub-${entry.id}`}
                                  className="mb-1 block text-xs text-slate-400"
                                >
                                  Available Free Substitute ({suggestions.length})
                                </label>
                                <select
                                  id={`deact-sub-${entry.id}`}
                                  disabled={submitting}
                                  value={isValidSelection ? selectedId : ""}
                                  onChange={(e) =>
                                    handleSlotSelect(entry.id, e.target.value)
                                  }
                                  className={`w-full rounded-lg border p-2.5 text-sm text-white ${
                                    isValidSelection
                                      ? "border-green-600 bg-slate-950"
                                      : "border-amber-600/70 bg-slate-950"
                                  }`}
                                >
                                  <option value="">
                                    Select free active teacher...
                                  </option>
                                  {suggestions.map((option) => (
                                    <option
                                      key={option.teacher.id}
                                      value={option.teacher.id}
                                    >
                                      {option.teacher.name}
                                      {option.subjectMatch
                                        ? " ★ Subject match"
                                        : ""}
                                      {` (Load: ${option.reliefCount})`}
                                    </option>
                                  ))}
                                </select>
                                {suggestions.length === 0 && (
                                  <p className="mt-1 text-xs text-red-300">
                                    No free active teachers remain for{" "}
                                    {entry.day} Period {entry.period}.
                                  </p>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ))
              )}
            </div>
          )}

          {modalError && (
            <p
              role="alert"
              className="rounded-lg border border-red-800 bg-red-950/40 p-3 text-sm text-red-300"
            >
              {modalError}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-900 px-6 py-4">
          <p className="text-xs text-slate-400">
            Selecting a substitute immediately removes them from suggestions for
            that same weekday &amp; period to prevent double-booking.
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!allSlotsAssigned || submitting}
              onClick={() => {
                void handleConfirm()
              }}
              className="rounded-lg bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting
                ? "Deactivating..."
                : "Confirm Deactivation & Save Substitutes"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}