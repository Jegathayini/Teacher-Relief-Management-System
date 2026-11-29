import { useEffect, useMemo, useState } from "react"
import {
  fetchAbsences,
  fetchReliefAssignments,
  createAbsence,
  createReliefAssignment,
  replaceReliefAssignment,
} from "../services/api"
import { useSchoolData } from "../context/SchoolDataContext"
import {
  normalizeSlotText,
  getDayName,
  isValidIsoDate,
  getReliefSuggestions,
  isTeacherUnavailableDuringPeriod,
  isReliefConflict,
} from "../utils/reliefEngine"
import type { Absence, ReliefAssignment } from "../types"

const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8]
type PeriodPreset = "full" | "first" | "second"
type SaveStatusType = "success" | "warning" | "error" | ""

function getLocalDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export default function UnplannedReliefs() {
  const {
    teachers,
    timetables,
    unavailabilities,
    deactivations,
    lifetimeCounts,
    loading: coreLoading,
    error: coreError,
    refreshCoreData,
  } = useSchoolData()

  const [absences, setAbsences] = useState<Absence[]>([])
  const [assignments, setAssignments] = useState<ReliefAssignment[]>([])
  const [chosenTeachers, setChosenTeachers] = useState<Record<string, string>>(
    {}
  )
  const [dailyLoading, setDailyLoading] = useState(true)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState("")
  const [saveStatusType, setSaveStatusType] = useState<SaveStatusType>("")
  const [selectedTeacherId, setSelectedTeacherId] = useState("")
  const [selectedDate, setSelectedDate] = useState(getLocalDate)
  const [selectedPeriods, setSelectedPeriods] = useState<number[]>([
    ...PERIODS,
  ])
  const [reason, setReason] = useState("")

  useEffect(() => {
    let active = true

    async function loadData() {
      setDailyLoading(true)
      try {
        const [absenceData, assignmentData] = await Promise.all([
          fetchAbsences(),
          fetchReliefAssignments(),
        ])
        if (!active) return
        setAbsences(absenceData)
        setAssignments(assignmentData)
        setError("")
      } catch (err) {
        if (!active) return
        setError(
          err instanceof Error ? err.message : "Failed to load school data."
        )
      } finally {
        if (active) setDailyLoading(false)
      }
    }

    void loadData()
    return () => {
      active = false
    }
  }, [])

  function clearSelectionFeedback() {
    setChosenTeachers({})
    setSaveMessage("")
    setSaveStatusType("")
  }

  function togglePeriod(period: number) {
    clearSelectionFeedback()
    setSelectedPeriods((current) =>
      current.includes(period)
        ? current.filter((value) => value !== period)
        : [...current, period].sort((a, b) => a - b)
    )
  }

  function selectPeriodPreset(preset: PeriodPreset) {
    clearSelectionFeedback()
    switch (preset) {
      case "full":
        setSelectedPeriods([...PERIODS])
        break
      case "first":
        setSelectedPeriods([1, 2, 3, 4])
        break
      case "second":
        setSelectedPeriods([5, 6, 7, 8])
        break
    }
  }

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

  const selectedTeacher = teacherMap.get(selectedTeacherId)
  const validDate = isValidIsoDate(selectedDate)
  const selectedDay = validDate ? getDayName(selectedDate) : ""
  const normalizedSelectedDay = normalizeSlotText(selectedDay)
  const cleanSelectedDate = selectedDate.trim()

  const overlappingUnavailPeriods = useMemo(
    () =>
      selectedTeacherId && validDate
        ? selectedPeriods.filter((period) =>
            isTeacherUnavailableDuringPeriod(
              selectedTeacherId,
              selectedDate,
              period,
              unavailabilities
            )
          )
        : [],
    [selectedTeacherId, validDate, selectedPeriods, selectedDate, unavailabilities]
  )

  const affectedLessons = useMemo(() => {
    if (!selectedTeacherId || !normalizedSelectedDay) return []
    return timetables
      .filter(
        (entry) =>
          entry.teacherId === selectedTeacherId &&
          normalizeSlotText(entry.day) === normalizedSelectedDay &&
          selectedPeriods.includes(entry.period)
      )
      .sort(
        (a, b) =>
          a.period - b.period ||
          a.className.localeCompare(b.className, undefined, {
            numeric: true,
          })
      )
  }, [selectedTeacherId, normalizedSelectedDay, timetables, selectedPeriods])

  const affectedReliefDuties = useMemo(() => {
    if (!selectedTeacherId || !validDate) return []
    return assignments
      .filter(
        (assignment) =>
          assignment.reliefTeacherId === selectedTeacherId &&
          assignment.date.trim() === cleanSelectedDate &&
          selectedPeriods.includes(assignment.period)
      )
      .sort(
        (a, b) =>
          a.period - b.period ||
          a.className.localeCompare(b.className, undefined, {
            numeric: true,
          })
      )
  }, [
    selectedTeacherId,
    validDate,
    assignments,
    cleanSelectedDate,
    selectedPeriods,
  ])

  const existingAssignments = useMemo(() => {
    if (!selectedTeacherId || !validDate) return []
    return assignments
      .filter(
        (assignment) =>
          assignment.absentTeacherId === selectedTeacherId &&
          assignment.date.trim() === cleanSelectedDate &&
          selectedPeriods.includes(assignment.period)
      )
      .sort(
        (a, b) =>
          a.period - b.period ||
          a.className.localeCompare(b.className, undefined, {
            numeric: true,
          })
      )
  }, [
    selectedTeacherId,
    validDate,
    assignments,
    cleanSelectedDate,
    selectedPeriods,
  ])

  const lessonsNeedingRelief = useMemo(
    () =>
      affectedLessons.filter((lesson) => {
        const normalizedClass = normalizeSlotText(lesson.className)
        return !existingAssignments.some(
          (assignment) =>
            assignment.period === lesson.period &&
            normalizeSlotText(assignment.className) === normalizedClass &&
            assignment.absentTeacherId === selectedTeacherId
        )
      }),
    [affectedLessons, existingAssignments, selectedTeacherId]
  )

  const splitSlotKeys = useMemo(() => {
    const counts = new Map<string, number>()
    if (!normalizedSelectedDay) return new Set<string>()
    for (const entry of timetables) {
      if (normalizeSlotText(entry.day) !== normalizedSelectedDay) continue
      const key = `${entry.period}:${normalizeSlotText(entry.className)}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    const split = new Set<string>()
    counts.forEach((count, key) => {
      if (count > 1) split.add(key)
    })
    return split
  }, [timetables, normalizedSelectedDay])

  function isSplitPeriodSlot(className: string, period: number): boolean {
    return splitSlotKeys.has(`${period}:${normalizeSlotText(className)}`)
  }

  const previewAbsences: Absence[] = useMemo(
    () =>
      selectedTeacherId && validDate
        ? [
            ...absences,
            {
              id: "preview-unplanned-absence",
              teacherId: selectedTeacherId,
              date: selectedDate,
              reason,
              absentPeriods: selectedPeriods,
            },
          ]
        : absences,
    [selectedTeacherId, validDate, absences, selectedDate, reason, selectedPeriods]
  )

  function suggestionOptions(
    key: string,
    period: number,
    subject: string,
    absentTeacherId: string,
    excludeAssignmentId?: string
  ) {
    if (!validDate) return []
    const otherAssignments = excludeAssignmentId
      ? assignments.filter(
          (assignment) => assignment.id !== excludeAssignmentId
        )
      : assignments

    const plannedAssignments: ReliefAssignment[] = Object.entries(
      chosenTeachers
    )
      .filter(
        ([selectionKey, chosenId]) =>
          selectionKey !== key && Boolean(chosenId)
      )
      .flatMap(([selectionKey, chosenId]) => {
        const lesson = lessonsNeedingRelief.find(
          (item) => `lesson:${item.id}` === selectionKey
        )
        const duty = affectedReliefDuties.find(
          (item) => `replacement:${item.id}` === selectionKey
        )
        if (!lesson && !duty) return []
        return [
          {
            id: `preview:${selectionKey}`,
            date: selectedDate,
            period: lesson?.period ?? duty!.period,
            className: lesson?.className ?? duty!.className,
            subject: lesson?.subject ?? duty!.subject,
            absentTeacherId: lesson?.teacherId ?? duty!.absentTeacherId,
            reliefTeacherId: chosenId,
          },
        ]
      })

    return getReliefSuggestions(
      { date: selectedDate, period, subject, absentTeacherId },
      teachers,
      timetables,
      previewAbsences,
      [...otherAssignments, ...plannedAssignments],
      lifetimeCounts,
      unavailabilities,
      deactivations
    ).filter((option) => option.teacher.id !== selectedTeacherId)
  }

  async function refreshSchoolData() {
    const [coreSnapshot, absenceData, assignmentData] = await Promise.all([
      refreshCoreData(true),
      fetchAbsences(),
      fetchReliefAssignments(),
    ])
    setAbsences(absenceData)
    setAssignments(assignmentData)
    return {
      teacherData: coreSnapshot.teachers,
      timetableData: coreSnapshot.timetables,
      absenceData,
      assignmentData,
      countsData: coreSnapshot.lifetimeCounts,
      unavailabilityData: coreSnapshot.unavailabilities,
      deactivationData: coreSnapshot.deactivations,
    }
  }

  async function confirmAndSave() {
    if (saving) return
    setSaveMessage("")
    setSaveStatusType("")
    setError("")
    if (!selectedTeacherId || !validDate || selectedPeriods.length === 0) {
      setSaveStatusType("error")
      setSaveMessage(
        "Select a teacher, valid date, and at least one absent period."
      )
      return
    }

    const plannedLessons = lessonsNeedingRelief
      .filter((lesson) => Boolean(chosenTeachers[`lesson:${lesson.id}`]))
      .map((lesson) => ({
        key: `lesson:${lesson.id}`,
        date: selectedDate,
        period: lesson.period,
        className: lesson.className,
        subject: lesson.subject,
        absentTeacherId: lesson.teacherId,
        reliefTeacherId: chosenTeachers[`lesson:${lesson.id}`],
      }))

    const plannedReplacements = affectedReliefDuties
      .filter((assignment) =>
        Boolean(chosenTeachers[`replacement:${assignment.id}`])
      )
      .map((assignment) => ({
        key: `replacement:${assignment.id}`,
        assignment,
        newTeacherId: chosenTeachers[`replacement:${assignment.id}`],
      }))

    const unassignedCount =
      lessonsNeedingRelief.length +
      affectedReliefDuties.length -
      plannedLessons.length -
      plannedReplacements.length

    const confirmMessage =
      `Record the absence for ${selectedTeacher?.name ?? "this teacher"} on ${selectedDate} ` +
      `(periods ${selectedPeriods.join(", ")})?\n\n` +
      `New relief assignments: ${plannedLessons.length}\n` +
      `Relief replacements: ${plannedReplacements.length}\n` +
      `Duties still without a selected substitute: ${unassignedCount}\n\n` +
      `Only selected substitutes will be assigned. Continue?`

    if (!window.confirm(confirmMessage)) return

    setSaving(true)
    let absenceSaved = false
    let successfulAssignments = 0
    let successfulReplacements = 0
    const succeededKeys = new Set<string>()

    try {
      const fresh = await refreshSchoolData()
      const currentTeacher = fresh.teacherData.find(
        (t) => t.id === selectedTeacherId
      )
      if (!currentTeacher?.active) {
        throw new Error("The absent teacher is no longer active.")
      }

      const day = getDayName(selectedDate)
      const normalizedDay = normalizeSlotText(day)
      const liveLessons = fresh.timetableData.filter(
        (entry) =>
          entry.teacherId === selectedTeacherId &&
          normalizeSlotText(entry.day) === normalizedDay &&
          selectedPeriods.includes(entry.period)
      )
      const liveDuties = fresh.assignmentData.filter(
        (assignment) =>
          assignment.reliefTeacherId === selectedTeacherId &&
          assignment.date.trim() === cleanSelectedDate &&
          selectedPeriods.includes(assignment.period)
      )

      const preview: Absence[] = [
        ...fresh.absenceData,
        {
          id: "preview-current-absence",
          teacherId: selectedTeacherId,
          date: selectedDate,
          reason,
          absentPeriods: selectedPeriods,
        },
      ]

      const reserved: ReliefAssignment[] = []

      for (const item of plannedLessons) {
        const normalizedClass = normalizeSlotText(item.className)
        const stillScheduled = liveLessons.some(
          (lesson) =>
            lesson.period === item.period &&
            normalizeSlotText(lesson.className) === normalizedClass &&
            normalizeSlotText(lesson.subject) === normalizeSlotText(item.subject)
        )
        const alreadyAssigned = fresh.assignmentData.some(
          (a) =>
            a.date.trim() === cleanSelectedDate &&
            a.period === item.period &&
            normalizeSlotText(a.className) === normalizedClass &&
            a.absentTeacherId === item.absentTeacherId
        )
        if (!stillScheduled || alreadyAssigned) {
          throw new Error(
            `The timetable or assignment for ${item.className}, period ${item.period} changed. Review selections.`
          )
        }
      }

      for (const item of plannedReplacements) {
        const current = liveDuties.find((a) => a.id === item.assignment.id)
        if (!current || current.reliefTeacherId !== selectedTeacherId) {
          throw new Error(
            `Relief duty for ${item.assignment.className}, period ${item.assignment.period} changed. Review selections.`
          )
        }
      }

      for (const item of plannedLessons) {
        const eligible = getReliefSuggestions(
          {
            date: selectedDate,
            period: item.period,
            subject: item.subject,
            absentTeacherId: item.absentTeacherId,
          },
          fresh.teacherData,
          fresh.timetableData,
          preview,
          [...fresh.assignmentData, ...reserved],
          fresh.countsData,
          fresh.unavailabilityData,
          fresh.deactivationData
        ).some((candidate) => candidate.teacher.id === item.reliefTeacherId)
        if (!eligible) {
          throw new Error(
            `Selected substitute is unavailable for ${item.className}, period ${item.period}.`
          )
        }
        reserved.push({ id: `planned:${item.key}`, ...item })
      }

      for (const item of plannedReplacements) {
        const a = item.assignment
        const eligible = getReliefSuggestions(
          {
            date: selectedDate,
            period: a.period,
            subject: a.subject,
            absentTeacherId: a.absentTeacherId,
          },
          fresh.teacherData,
          fresh.timetableData,
          preview,
          [
            ...fresh.assignmentData.filter((other) => other.id !== a.id),
            ...reserved,
          ],
          fresh.countsData,
          fresh.unavailabilityData,
          fresh.deactivationData
        ).some((candidate) => candidate.teacher.id === item.newTeacherId)
        if (!eligible) {
          throw new Error(
            `Selected replacement is unavailable for ${a.className}, period ${a.period}.`
          )
        }
        reserved.push({
          ...a,
          id: `planned:${item.key}`,
          reliefTeacherId: item.newTeacherId,
        })
      }

      await createAbsence({
        teacherId: selectedTeacherId,
        date: selectedDate,
        reason: reason.trim(),
        absentPeriods: [...selectedPeriods].sort((a, b) => a - b),
      })
      absenceSaved = true

      for (const item of plannedLessons) {
        await createReliefAssignment({
          date: item.date,
          period: item.period,
          className: item.className,
          subject: item.subject,
          absentTeacherId: item.absentTeacherId,
          reliefTeacherId: item.reliefTeacherId,
        })
        succeededKeys.add(item.key)
        successfulAssignments += 1
      }

      for (const item of plannedReplacements) {
        await replaceReliefAssignment(item.assignment.id, item.newTeacherId)
        succeededKeys.add(item.key)
        successfulReplacements += 1
      }

      setChosenTeachers({})
      setSaveStatusType(unassignedCount > 0 ? "warning" : "success")
      setSaveMessage(
        `Saved absence successfully. Created ${successfulAssignments} relief assignment(s) ` +
          `and confirmed ${successfulReplacements} replacement(s). ` +
          (unassignedCount > 0
            ? `${unassignedCount} duty/duties still need substitutes.`
            : "All identified duties have been addressed.")
      )
    } catch (err) {
      if (succeededKeys.size > 0) {
        setChosenTeachers((current) => {
          const next = { ...current }
          for (const key of succeededKeys) {
            delete next[key]
          }
          return next
        })
      }
      const detail = err instanceof Error ? err.message : "Unknown error"
      setSaveStatusType(absenceSaved ? "warning" : "error")
      setSaveMessage(
        `${absenceSaved ? "PARTIAL SAVE: The absence was saved." : "Nothing was saved by this attempt."} ` +
          `Created ${successfulAssignments} assignment(s) and completed ${successfulReplacements} replacement(s). ` +
          `${detail} Review the refreshed records before trying again.`
      )
    } finally {
      try {
        await refreshSchoolData()
      } catch (refreshError) {
        setError(
          `Could not refresh school data: ${refreshError instanceof Error ? refreshError.message : "Unknown error"}. Reload the page before making further changes.`
        )
      }
      setSaving(false)
    }
  }

  function teacherSelector(
    key: string,
    period: number,
    subject: string,
    absentTeacherId: string,
    excludeAssignmentId?: string
  ) {
    const options = suggestionOptions(
      key,
      period,
      subject,
      absentTeacherId,
      excludeAssignmentId
    )
    const selected = chosenTeachers[key] ?? ""

    return (
      <div className="mt-3">
        <label className="block text-sm text-slate-300" htmlFor={key}>
          Suggested available teacher ({options.length})
        </label>
        <select
          id={key}
          disabled={saving}
          value={
            options.some((option) => option.teacher.id === selected)
              ? selected
              : ""
          }
          onChange={(event) => {
            setChosenTeachers((current) => ({
              ...current,
              [key]: event.target.value,
            }))
            setSaveMessage("")
            setSaveStatusType("")
          }}
          className="mt-2 w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-white"
        >
          <option value="">Select a substitute</option>
          {options.map((option) => (
            <option key={option.teacher.id} value={option.teacher.id}>
              {option.teacher.name} —{" "}
              {option.subjectMatch ? "Subject match" : "Other subject"}
              {` · Today: ${option.reliefCount} · Total: ${option.totalReliefCount}`}
            </option>
          ))}
        </select>
        {options.length === 0 && (
          <p className="mt-2 text-xs text-amber-300">
            No eligible substitute found for this period.
          </p>
        )}
      </div>
    )
  }

  const loading = coreLoading || dailyLoading
  const combinedError = error || coreError

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-cyan-400">
          Unplanned Absences &amp; Relief
        </h1>
        <p className="mt-2 text-slate-400">
          Record unexpected teacher absences and arrange suitable relief
          assignments from one place.
        </p>
      </div>

      {combinedError && (
        <div
          role="alert"
          className="rounded-xl border border-red-800 bg-red-950/40 p-4 text-sm text-red-300"
        >
          {combinedError}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-400">Loading school data...</p>
      ) : (
        <>
          <div className="grid gap-4 rounded-xl border border-slate-700 bg-slate-800 p-6 md:grid-cols-2">
            <div>
              <label
                htmlFor="unplanned-teacher"
                className="block text-sm font-medium text-slate-300"
              >
                Teacher
              </label>
              <select
                id="unplanned-teacher"
                value={selectedTeacherId}
                disabled={saving}
                onChange={(event) => {
                  clearSelectionFeedback()
                  setSelectedTeacherId(event.target.value)
                }}
                className="mt-2 w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-white"
              >
                <option value="">Select an active teacher</option>
                {sortedActiveTeachers.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>
                    {teacher.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="unplanned-date"
                className="block text-sm font-medium text-slate-300"
              >
                Absence Date {selectedDay ? `(${selectedDay})` : ""}
              </label>
              <input
                id="unplanned-date"
                type="date"
                value={selectedDate}
                disabled={saving}
                onChange={(event) => {
                  clearSelectionFeedback()
                  setSelectedDate(event.target.value)
                }}
                className="mt-2 w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-white"
              />
            </div>

            <div className="md:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-300">
                  Absent Periods
                </span>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: "full", label: "Full Day (1–8)" },
                    { id: "first", label: "First Half (1–4)" },
                    { id: "second", label: "Second Half (5–8)" },
                  ].map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        selectPeriodPreset(preset.id as PeriodPreset)
                      }
                      className="rounded-lg border border-slate-600 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
                {PERIODS.map((period) => {
                  const selected = selectedPeriods.includes(period)
                  return (
                    <button
                      key={period}
                      type="button"
                      disabled={saving}
                      aria-pressed={selected}
                      onClick={() => togglePeriod(period)}
                      className={`rounded-lg border py-2.5 text-sm font-semibold transition-colors ${
                        selected
                          ? "border-cyan-400 bg-cyan-500 text-slate-950"
                          : "border-slate-600 bg-slate-900 text-slate-300 hover:bg-slate-700"
                      }`}
                    >
                      P{period}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="unplanned-reason"
                className="block text-sm font-medium text-slate-300"
              >
                Reason (Optional)
              </label>
              <input
                id="unplanned-reason"
                type="text"
                value={reason}
                disabled={saving}
                onChange={(event) => {
                  setReason(event.target.value)
                  setSaveMessage("")
                  setSaveStatusType("")
                }}
                placeholder="Urgent personal leave, official duty..."
                className="mt-2 w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-white"
              />
            </div>
          </div>

          {overlappingUnavailPeriods.length > 0 && (
            <div className="rounded-xl border border-amber-700 bg-amber-950/20 p-4 text-sm text-amber-200">
              This teacher already has period unavailability recorded for P
              {overlappingUnavailPeriods.join(", P")} on {selectedDate}. Recording
              this absence will generate relief needs for any scheduled lessons
              in those periods.
            </div>
          )}

          {selectedTeacherId && validDate && (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-3">
                {[
                  {
                    label: "Scheduled Lessons Needing Relief",
                    value: lessonsNeedingRelief.length,
                    color: "text-amber-300",
                  },
                  {
                    label: "Existing Relief Duties to Replace",
                    value: affectedReliefDuties.length,
                    color: "text-red-300",
                  },
                  {
                    label: "Lessons Already Covered",
                    value: existingAssignments.length,
                    color: "text-cyan-300",
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-slate-700 bg-slate-800 p-5"
                  >
                    <p className="text-sm text-slate-400">{stat.label}</p>
                    <p className={`mt-2 text-2xl font-bold ${stat.color}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
                <h3 className="text-lg font-semibold text-white">
                  Scheduled Lessons Needing Relief
                </h3>
                {lessonsNeedingRelief.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-400">
                    No unassigned scheduled lessons found for the selected
                    periods.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {lessonsNeedingRelief.map((lesson) => (
                      <div
                        key={lesson.id}
                        className="rounded-lg border border-slate-700 bg-slate-900 p-4"
                      >
                        <p className="font-medium text-white">
                          {lesson.className}
                          {isSplitPeriodSlot(lesson.className, lesson.period) && (
                            <span className="ml-2 rounded bg-cyan-950 px-2 py-0.5 text-xs text-cyan-300">
                              Split Period
                            </span>
                          )}
                        </p>
                        <p className="mt-1 text-sm text-slate-400">
                          Period {lesson.period} • {lesson.subject}
                        </p>
                        <p className="mt-2 text-xs text-amber-300">
                          Relief teacher required
                        </p>
                        {teacherSelector(
                          `lesson:${lesson.id}`,
                          lesson.period,
                          lesson.subject,
                          lesson.teacherId
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
                <h3 className="text-lg font-semibold text-white">
                  Existing Relief Duties Requiring Replacement
                </h3>
                {affectedReliefDuties.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-400">
                    This teacher has no existing relief duties during the
                    selected periods.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {affectedReliefDuties.map((assignment) => (
                      <div
                        key={assignment.id}
                        className="rounded-lg border border-red-900 bg-slate-900 p-4"
                      >
                        <p className="font-medium text-white">
                          {assignment.className}
                        </p>
                        <p className="mt-1 text-sm text-slate-400">
                          Period {assignment.period} • {assignment.subject}
                        </p>
                        <p className="mt-2 text-xs text-red-300">
                          Replacement teacher required
                        </p>
                        {teacherSelector(
                          `replacement:${assignment.id}`,
                          assignment.period,
                          assignment.subject,
                          assignment.absentTeacherId,
                          assignment.id
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
                <h3 className="text-lg font-semibold text-white">
                  Lessons With Existing Relief Assignments
                </h3>
                {existingAssignments.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-400">
                    No existing assignments found.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {existingAssignments.map((assignment) => {
                      const reliefTeacher = teacherMap.get(
                        assignment.reliefTeacherId
                      )
                      const conflicted = isReliefConflict(
                        assignment.reliefTeacherId,
                        selectedDate,
                        assignment.period,
                        timetables,
                        previewAbsences,
                        assignments,
                        assignment.id,
                        unavailabilities,
                        teachers,
                        deactivations
                      )
                      return (
                        <div
                          key={assignment.id}
                          className={`rounded-lg border p-4 ${
                            conflicted
                              ? "border-red-800 bg-red-950/30"
                              : "border-slate-700 bg-slate-900"
                          }`}
                        >
                          <p className="font-medium text-white">
                            {assignment.className}
                            {isSplitPeriodSlot(
                              assignment.className,
                              assignment.period
                            ) && (
                              <span className="ml-2 rounded bg-cyan-950 px-2 py-0.5 text-xs text-cyan-300">
                                Split Period
                              </span>
                            )}
                          </p>
                          <p className="mt-1 text-sm text-slate-400">
                            Period {assignment.period} • {assignment.subject}
                          </p>
                          <p
                            className={`mt-2 text-sm ${
                              conflicted ? "text-red-300" : "text-cyan-300"
                            }`}
                          >
                            Assigned to:{" "}
                            {reliefTeacher?.name ?? "Unknown teacher"}
                            {conflicted
                              ? " (Conflict — replace on Relief Assignments page)"
                              : ""}
                          </p>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-cyan-900 bg-slate-800 p-6">
            <h2 className="text-lg font-semibold text-white">
              Confirm Unplanned Absence &amp; Relief
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              The absence will be recorded even when some lessons have no
              selected substitute. Only selected substitutes will receive
              assignments. Other duties remain pending.
            </p>
            <button
              type="button"
              disabled={
                saving ||
                !selectedTeacherId ||
                !validDate ||
                selectedPeriods.length === 0
              }
              onClick={() => {
                void confirmAndSave()
              }}
              className="mt-4 rounded-lg bg-cyan-500 px-5 py-3 font-semibold text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Saving and verifying..." : "Confirm & Save"}
            </button>

            {saveMessage && (
              <p
                role={saveStatusType === "error" ? "alert" : "status"}
                className={`mt-4 whitespace-pre-line rounded-lg border p-3 text-sm ${
                  saveStatusType === "success"
                    ? "border-green-800 bg-green-950/40 text-green-300"
                    : saveStatusType === "error"
                      ? "border-red-800 bg-red-950/40 text-red-300"
                      : "border-amber-700 bg-amber-950/40 text-amber-200"
                }`}
              >
                {saveMessage}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  )
}