import { useMemo, useRef, useState } from "react"
import type { FormEvent } from "react"
import {
  createTimetable,
  deleteTimetable,
  saveFreePeriod,
  fetchTimetableProgress,
} from "../services/api"
import type { TimetableProgress } from "../services/api"
import type { TeacherUnavailability, TimetableEntry } from "../types"
import { useSchoolData } from "../context/SchoolDataContext"
import { updateTimetablePeriod } from "../services/timetableEditing"
import {
  getActiveDeactivationOverride,
  isValidIsoDate,
  normalizeSlotText,
} from "../utils/reliefEngine"

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8]

function getTodayIso(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`
}

function Timetables() {
  const {
    teachers,
    timetables: databaseEntries,
    schoolConfig,
    unavailabilities,
    deactivations,
    loading,
    connected,
    error: coreError,
    setTimetables: setDatabaseEntries,
    refreshCoreData,
  } = useSchoolData()

  // Selected teacher
  const [teacherId, setTeacherId] = useState("")

  // Wizard state
  const [currentStep, setCurrentStep] = useState(0)
  const [savedProgress, setSavedProgress] = useState<TimetableProgress[]>([])
  const [isLoadingProgress, setIsLoadingProgress] = useState(false)
  const progressRequestId = useRef(0)
  const [showLessonForm, setShowLessonForm] = useState(false)
  const [isEditingLesson, setIsEditingLesson] = useState(false)
  const [wizardClass, setWizardClass] = useState("")
  const [wizardSubject, setWizardSubject] = useState("")
  const [wizardError, setWizardError] = useState("")
  const [wizardSuccess, setWizardSuccess] = useState("")

  // Manual entry form
  const [className, setClassName] = useState("")
  const [subject, setSubject] = useState("")
  const [day, setDay] = useState("Monday")
  const [period, setPeriod] = useState(1)
  const [manualError, setManualError] = useState("")
  const [manualSuccess, setManualSuccess] = useState("")

  // Table state
  const [filterDay, setFilterDay] = useState("All")
  const [effectiveDate, setEffectiveDate] = useState(getTodayIso)
  const [tableError, setTableError] = useState("")
  const [tableSuccess, setTableSuccess] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const databaseStatus = loading
    ? "Checking cloud database..."
    : connected
      ? "Connected to Supabase"
      : "Cloud connection failed"

  const teacherNameMap = useMemo(
    () => new Map(teachers.map((teacher) => [teacher.id, teacher.name])),
    [teachers]
  )

  const currentDay = DAYS[Math.floor(currentStep / 8)]
  const currentPeriod = PERIODS[currentStep % 8]

  const currentLesson = databaseEntries.find(
    (entry) =>
      entry.teacherId === teacherId &&
      normalizeSlotText(entry.day) === normalizeSlotText(currentDay) &&
      entry.period === currentPeriod
  )

  const completedSlots = new Set<string>()
  for (const entry of databaseEntries) {
    const matchedDay = DAYS.find(
      (d) => normalizeSlotText(d) === normalizeSlotText(entry.day)
    )
    if (
      entry.teacherId === teacherId &&
      matchedDay &&
      PERIODS.includes(entry.period)
    ) {
      completedSlots.add(`${matchedDay}:${entry.period}`)
    }
  }
  for (const item of savedProgress) {
    const matchedDay = DAYS.find(
      (d) => normalizeSlotText(d) === normalizeSlotText(item.day)
    )
    if (matchedDay && PERIODS.includes(item.period)) {
      completedSlots.add(`${matchedDay}:${item.period}`)
    }
  }
  const completedCount = teacherId ? completedSlots.size : 0

  const currentSavedPeriod = currentLesson
    ? { day: currentDay, period: currentPeriod, status: "LESSON" as const }
    : savedProgress.find(
        (item) =>
          normalizeSlotText(item.day) === normalizeSlotText(currentDay) &&
          item.period === currentPeriod
      )

  const availableClassNames = useMemo(
    () =>
      Array.from(
        new Set([
          ...schoolConfig.classes.map((item) => item.name),
          ...databaseEntries.map((item) => item.className),
        ])
      ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [schoolConfig.classes, databaseEntries]
  )

  const activeTeachers = useMemo(
    () => teachers.filter((teacher) => teacher.active),
    [teachers]
  )
  const selectedTeacher = teachers.find((teacher) => teacher.id === teacherId)

  const visibleEntries = useMemo(
    () =>
      [...databaseEntries]
        .filter(
          (entry) =>
            filterDay === "All" ||
            normalizeSlotText(entry.day) === normalizeSlotText(filterDay)
        )
        .sort((a, b) => {
          const dayDifference = DAYS.indexOf(a.day) - DAYS.indexOf(b.day)
          if (dayDifference !== 0) return dayDifference
          if (a.period !== b.period) return a.period - b.period
          return a.className.localeCompare(b.className, undefined, {
            numeric: true,
          })
        }),
    [databaseEntries, filterDay]
  )

  const splitSlotKeys = useMemo(() => {
    const counts = new Map<string, number>()
    for (const entry of databaseEntries) {
      const key = `${normalizeSlotText(entry.day)}:${entry.period}:${normalizeSlotText(
        entry.className
      )}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    const split = new Set<string>()
    counts.forEach((count, key) => {
      if (count > 1) split.add(key)
    })
    return split
  }, [databaseEntries])

  function getTeacherName(id: string) {
    return teacherNameMap.get(id) ?? "Unknown Teacher"
  }

  function findClassPeers(
    targetClassName: string,
    targetDay: string,
    targetPeriod: number,
    excludeTeacherId?: string
  ): TimetableEntry[] {
    const normalizedClass = normalizeSlotText(targetClassName)
    const normalizedDay = normalizeSlotText(targetDay)
    if (!normalizedClass || !normalizedDay) return []
    return databaseEntries.filter(
      (entry) =>
        normalizeSlotText(entry.day) === normalizedDay &&
        entry.period === targetPeriod &&
        normalizeSlotText(entry.className) === normalizedClass &&
        entry.teacherId !== excludeTeacherId
    )
  }

  function findWeeklyUnavailability(
    targetTeacherId: string,
    targetDay: string,
    targetPeriod: number
  ): TeacherUnavailability | undefined {
    if (!targetTeacherId) return undefined
    const normalizedDay = normalizeSlotText(targetDay)
    return unavailabilities.find(
      (item) =>
        item.teacherId === targetTeacherId &&
        item.scope === "weekly" &&
        normalizeSlotText(item.day) === normalizedDay &&
        item.periods.includes(targetPeriod)
    )
  }

  function isSplitPeriodEntry(entry: TimetableEntry): boolean {
    return splitSlotKeys.has(
      `${normalizeSlotText(entry.day)}:${entry.period}:${normalizeSlotText(
        entry.className
      )}`
    )
  }

  const wizardClassPeers = findClassPeers(
    wizardClass,
    currentDay,
    currentPeriod,
    teacherId
  )
  const manualClassPeers = findClassPeers(className, day, period, teacherId)
  const wizardWeeklyUnavail = findWeeklyUnavailability(
    teacherId,
    currentDay,
    currentPeriod
  )
  const manualWeeklyUnavail = findWeeklyUnavailability(teacherId, day, period)

  function clearFeedback() {
    setWizardError("")
    setWizardSuccess("")
    setManualError("")
    setManualSuccess("")
    setTableError("")
    setTableSuccess("")
  }

  // Teacher selection and resume saved progress without redundant fetchTimetables()
  async function handleTeacherChange(id: string) {
    const requestId = ++progressRequestId.current
    const teacher = teachers.find((item) => item.id === id)
    setTeacherId(id)
    setCurrentStep(0)
    setShowLessonForm(false)
    setIsEditingLesson(false)
    setWizardClass("")
    setWizardSubject(
      teacher && teacher.subjects.length === 1 ? teacher.subjects[0] : ""
    )
    setSubject(
      teacher && teacher.subjects.length === 1 ? teacher.subjects[0] : ""
    )
    setSavedProgress([])
    clearFeedback()

    if (!id) {
      setIsLoadingProgress(false)
      return
    }

    setIsLoadingProgress(true)
    try {
      const progress = await fetchTimetableProgress(id)
      if (requestId !== progressRequestId.current) return
      setSavedProgress(progress)

      const occupiedSlots = new Set<string>()
      for (const entry of databaseEntries) {
        const matchedDay = DAYS.find(
          (d) => normalizeSlotText(d) === normalizeSlotText(entry.day)
        )
        if (entry.teacherId === id && matchedDay) {
          occupiedSlots.add(`${matchedDay}:${entry.period}`)
        }
      }
      for (const item of progress) {
        const matchedDay = DAYS.find(
          (d) => normalizeSlotText(d) === normalizeSlotText(item.day)
        )
        if (matchedDay) {
          occupiedSlots.add(`${matchedDay}:${item.period}`)
        }
      }

      const firstIncomplete = Array.from({ length: 40 }, (_, index) => {
        const slotDay = DAYS[Math.floor(index / 8)]
        const slotPeriod = PERIODS[index % 8]
        return occupiedSlots.has(`${slotDay}:${slotPeriod}`)
      }).findIndex((completed) => !completed)

      setCurrentStep(firstIncomplete === -1 ? 39 : firstIncomplete)
    } catch (err) {
      if (requestId !== progressRequestId.current) return
      setWizardError(
        err instanceof Error ? err.message : "Failed to load teacher progress."
      )
    } finally {
      if (requestId === progressRequestId.current) {
        setIsLoadingProgress(false)
      }
    }
  }

  function handleNext() {
    setCurrentStep((previous) => Math.min(previous + 1, 39))
    setShowLessonForm(false)
    setIsEditingLesson(false)
    setWizardClass("")
    setWizardError("")
    setWizardSuccess("")
  }

  function handlePrevious() {
    setCurrentStep((previous) => Math.max(previous - 1, 0))
    setShowLessonForm(false)
    setIsEditingLesson(false)
    setWizardClass("")
    setWizardError("")
    setWizardSuccess("")
  }

  function handleEditLesson() {
    if (!currentLesson) return
    setWizardSubject(currentLesson.subject)
    setWizardClass(currentLesson.className)
    setIsEditingLesson(true)
    setShowLessonForm(true)
    setWizardError("")
    setWizardSuccess("")
  }

  async function handleFreePeriod() {
    if (!teacherId || isSaving) return
    if (!connected) {
      setWizardError("Connect to Supabase before saving.")
      return
    }
    if (!selectedTeacher || !selectedTeacher.active) {
      setWizardError("Select an active teacher before saving.")
      return
    }

    setWizardError("")
    setWizardSuccess("")
    setIsSaving(true)
    try {
      if (currentLesson) {
        await updateTimetablePeriod({
          teacherId,
          day: currentDay,
          period: currentPeriod,
          status: "FREE",
        })
        setDatabaseEntries((previous) =>
          previous.filter((item) => item.id !== currentLesson.id)
        )
      } else {
        await saveFreePeriod(teacherId, currentDay, currentPeriod)
      }

      setSavedProgress((previous) => [
        ...previous.filter(
          (item) =>
            !(
              normalizeSlotText(item.day) === normalizeSlotText(currentDay) &&
              item.period === currentPeriod
            )
        ),
        {
          day: currentDay,
          period: currentPeriod,
          status: "FREE",
        },
      ])
      setShowLessonForm(false)
      setIsEditingLesson(false)
      setWizardClass("")
      setWizardSuccess(`${currentDay} Period ${currentPeriod} saved as Free.`)
      setCurrentStep((previous) => Math.min(previous + 1, 39))
    } catch (saveError) {
      setWizardError(
        saveError instanceof Error
          ? saveError.message
          : "Failed to save free period."
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function handleSaveLesson() {
    if (!teacherId || isSaving) return
    if (!connected) {
      setWizardError("Connect to Supabase before saving.")
      return
    }
    const cleanWizardClass = wizardClass.trim()
    const cleanWizardSubject = wizardSubject.trim()
    if (!cleanWizardSubject || !cleanWizardClass) {
      setWizardError("Please select both a subject and a class.")
      return
    }
    if (
      !selectedTeacher ||
      !selectedTeacher.active ||
      !selectedTeacher.subjects.includes(cleanWizardSubject)
    ) {
      setWizardError("Please select a valid subject for this active teacher.")
      return
    }

    setWizardError("")
    setWizardSuccess("")
    setIsSaving(true)
    try {
      const savedEntry =
        isEditingLesson || currentLesson
          ? (
              await updateTimetablePeriod({
                teacherId,
                className: cleanWizardClass,
                subject: cleanWizardSubject,
                day: currentDay,
                period: currentPeriod,
                status: "LESSON",
              })
            ).entry
          : await createTimetable({
              teacherId,
              className: cleanWizardClass,
              subject: cleanWizardSubject,
              day: currentDay,
              period: currentPeriod,
            })

      setSavedProgress((previous) => [
        ...previous.filter(
          (item) =>
            !(
              normalizeSlotText(item.day) === normalizeSlotText(currentDay) &&
              item.period === currentPeriod
            )
        ),
        {
          day: currentDay,
          period: currentPeriod,
          status: "LESSON",
        },
      ])
      if (savedEntry) {
        setDatabaseEntries((previous) => [
          ...previous.filter((item) => item.id !== savedEntry.id),
          savedEntry,
        ])
      }
      setShowLessonForm(false)
      setIsEditingLesson(false)
      setWizardClass("")
      setWizardSuccess(
        `${currentDay} Period ${currentPeriod} saved successfully.`
      )
      setCurrentStep((previous) => Math.min(previous + 1, 39))
    } catch (saveError) {
      setWizardError(
        saveError instanceof Error ? saveError.message : "Failed to save lesson."
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSaving) return
    setManualError("")
    setManualSuccess("")
    const cleanClass = className.trim()
    const cleanSubject = subject.trim()
    if (!connected) {
      setManualError("Connect to Supabase before adding a timetable entry.")
      return
    }
    if (!teacherId || !cleanClass || !cleanSubject) {
      setManualError("Please complete all timetable fields.")
      return
    }
    if (!selectedTeacher || !selectedTeacher.active) {
      setManualError("Please select an active teacher.")
      return
    }
    if (!selectedTeacher.subjects.includes(cleanSubject)) {
      setManualError("The selected teacher does not teach this subject.")
      return
    }

    const exactDuplicate = databaseEntries.some(
      (entry) =>
        normalizeSlotText(entry.day) === normalizeSlotText(day) &&
        entry.period === period &&
        entry.teacherId === teacherId &&
        normalizeSlotText(entry.className) === normalizeSlotText(cleanClass) &&
        normalizeSlotText(entry.subject) === normalizeSlotText(cleanSubject)
    )
    if (exactDuplicate) {
      setManualError("This exact timetable entry already exists.")
      return
    }

    const teacherConflict = databaseEntries.some(
      (entry) =>
        normalizeSlotText(entry.day) === normalizeSlotText(day) &&
        entry.period === period &&
        entry.teacherId === teacherId
    )
    if (teacherConflict) {
      setManualError("This teacher already has a class during that period.")
      return
    }

    setIsSaving(true)
    try {
      const savedEntry = await createTimetable({
        teacherId,
        className: cleanClass,
        subject: cleanSubject,
        day,
        period,
      })
      setDatabaseEntries((previous) => [...previous, savedEntry])
      setClassName("")
      if (savedEntry.teacherId === teacherId) {
        setSavedProgress((previous) => [
          ...previous.filter(
            (item) =>
              !(
                normalizeSlotText(item.day) === normalizeSlotText(day) &&
                item.period === period
              )
          ),
          { day, period, status: "LESSON" },
        ])
      }
      setManualSuccess("Timetable entry saved to Supabase successfully.")
    } catch (saveError) {
      setManualError(
        saveError instanceof Error
          ? saveError.message
          : "Failed to save timetable entry."
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function handleDelete(id: string) {
    if (deletingId !== null) return
    const entry = databaseEntries.find((item) => item.id === id)
    if (!entry) return
    if (
      !window.confirm(
        `Delete ${entry.className}, ${entry.day}, Period ${entry.period}?`
      )
    ) {
      return
    }

    setTableError("")
    setTableSuccess("")
    setDeletingId(id)
    try {
      await deleteTimetable(id)
      setDatabaseEntries((previous) =>
        previous.filter((item) => item.id !== id)
      )
      if (entry.teacherId === teacherId) {
        setSavedProgress((previous) =>
          previous.filter(
            (item) =>
              !(
                normalizeSlotText(item.day) === normalizeSlotText(entry.day) &&
                item.period === entry.period
              )
          )
        )
      }
      setTableSuccess("Timetable entry removed from Supabase successfully.")
      await refreshCoreData(true)
    } catch (deleteError) {
      setTableError(
        deleteError instanceof Error
          ? deleteError.message
          : "Failed to delete timetable entry."
      )
    } finally {
      setDeletingId(null)
    }
  }

  const validEffectiveDate = isValidIsoDate(effectiveDate)

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-cyan-400">
            Timetable Management
          </h1>
          <p className="mt-1 text-slate-400">
            Configure weekly teacher schedules and inspect temporary custom-period
            substitute assignments.
          </p>
          <p className="mt-2 text-sm text-cyan-400" role="status">
            Database: {databaseStatus}
          </p>
        </div>
        <button
          type="button"
          disabled={loading || isSaving}
          onClick={() => {
            void refreshCoreData(true)
          }}
          className="rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 text-sm text-slate-200 hover:bg-slate-700 disabled:opacity-50"
        >
          Refresh Data
        </button>
      </div>

      {coreError && (
        <p
          role="alert"
          className="rounded-lg border border-red-800 bg-red-950 p-4 text-sm text-red-300"
        >
          {coreError}
        </p>
      )}

      {/* Teacher Cards Selector */}
      <div className="rounded-xl bg-slate-800 p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">
          Select Active Teacher for Timetable Setup
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeTeachers.map((teacher) => (
            <button
              key={teacher.id}
              type="button"
              onClick={() => {
                void handleTeacherChange(teacher.id)
              }}
              className={`rounded-xl border p-4 text-left transition-colors ${
                teacherId === teacher.id
                  ? "border-cyan-400 bg-cyan-950 text-cyan-300"
                  : "border-slate-700 bg-slate-900 text-white hover:border-cyan-500"
              }`}
            >
              <p className="font-semibold">{teacher.name}</p>
              <p className="mt-2 text-xs text-slate-400">
                {teacher.subjects.join(", ")}
              </p>
            </button>
          ))}
        </div>

        {selectedTeacher && (
          <div className="mt-5 rounded-lg border border-cyan-700 bg-slate-900 p-4">
            <p className="text-sm text-slate-400">Selected Teacher</p>
            <p className="mt-1 font-semibold text-cyan-400">
              {selectedTeacher.name}
            </p>
            <p className="mt-1 text-sm text-slate-300">
              Subjects: {selectedTeacher.subjects.join(", ")}
            </p>
          </div>
        )}
      </div>

      {/* Teacher Timetable Wizard */}
      {selectedTeacher && (
        <div className="rounded-xl bg-slate-800 p-6">
          <h2 className="text-xl font-bold text-cyan-400">
            {selectedTeacher.name}&apos;s Timetable
          </h2>
          <p className="mt-3 text-lg text-white">
            {currentDay} — Period {currentPeriod}
          </p>

          {wizardWeeklyUnavail && (
            <p className="mt-2 rounded-lg border border-amber-600/50 bg-amber-950/50 p-3 text-sm text-amber-300">
              Weekly Unavailability: {selectedTeacher.name} is marked
              unavailable on {currentDay} Period {currentPeriod}
              {wizardWeeklyUnavail.reason
                ? ` (${wizardWeeklyUnavail.reason})`
                : ""}
              . Consider saving this slot as a Free Period.
            </p>
          )}

          {currentSavedPeriod && (
            <p className="mt-2 text-sm font-medium text-green-400">
              Already saved:{" "}
              {currentSavedPeriod.status === "FREE" ? "Free Period" : "Lesson"}
            </p>
          )}

          {currentLesson && (
            <div className="mt-3 rounded-lg border border-slate-600 bg-slate-900 p-4">
              <p className="font-semibold text-cyan-400">
                Saved Lesson Details
              </p>
              <p className="mt-2 text-sm text-white">
                Subject: {currentLesson.subject}
              </p>
              <p className="mt-1 text-sm text-white">
                Class: {currentLesson.className}
              </p>
              <button
                type="button"
                onClick={handleEditLesson}
                disabled={isSaving || isLoadingProgress}
                className="mt-3 rounded-lg bg-amber-500 px-5 py-2.5 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                Edit Lesson
              </button>
            </div>
          )}

          <p className="mt-2 text-sm text-slate-400">
            Step {currentStep + 1} of 40
          </p>
          <p className="mt-1 text-sm text-green-400">
            Completed: {completedCount} / 40 periods
          </p>

          <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-700">
            <div
              className="h-full bg-green-400 transition-all duration-300"
              style={{
                width: `${(completedCount / 40) * 100}%`,
              }}
            />
          </div>
          <p className="mt-2 text-right text-sm text-slate-400">
            {Math.round((completedCount / 40) * 100)}% completed
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                void handleFreePeriod()
              }}
              disabled={isSaving || isLoadingProgress || !connected}
              className="rounded-lg border border-slate-600 bg-slate-700 p-4 font-semibold text-white hover:bg-slate-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving ? "Saving..." : "Free Period"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (currentLesson) {
                  handleEditLesson()
                  return
                }
                setShowLessonForm(true)
                setIsEditingLesson(false)
                setWizardClass("")
                setWizardError("")
                setWizardSuccess("")
                setWizardSubject(
                  selectedTeacher.subjects.length === 1
                    ? selectedTeacher.subjects[0]
                    : ""
                )
              }}
              disabled={isSaving || isLoadingProgress}
              className="rounded-lg bg-cyan-500 p-4 font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              {currentLesson ? "Edit Saved Lesson" : "Add Subject"}
            </button>
          </div>

          {showLessonForm && (
            <div className="mt-5 space-y-4 rounded-lg bg-slate-900 p-4">
              <h3 className="font-semibold text-white">
                {isEditingLesson ? "Edit Existing Lesson" : "Add New Lesson"}
              </h3>

              {selectedTeacher.subjects.length > 1 ? (
                <div>
                  <label
                    htmlFor="wizard-subject"
                    className="mb-2 block text-sm text-slate-300"
                  >
                    Select Subject
                  </label>
                  <select
                    id="wizard-subject"
                    value={wizardSubject}
                    onChange={(event) => setWizardSubject(event.target.value)}
                    className="w-full rounded-lg bg-slate-700 p-3 text-white"
                  >
                    <option value="">Choose a subject</option>
                    {selectedTeacher.subjects.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <p className="text-sm text-cyan-400">
                  Subject: {selectedTeacher.subjects[0]}
                </p>
              )}

              <div>
                <label
                  htmlFor="wizard-class"
                  className="mb-2 block text-sm text-slate-300"
                >
                  Class
                </label>
                <select
                  id="wizard-class"
                  value={wizardClass}
                  onChange={(event) => setWizardClass(event.target.value)}
                  className="w-full rounded-lg bg-slate-700 p-3 text-white"
                >
                  <option value="">Choose a class</option>
                  {availableClassNames.map((itemName) => (
                    <option key={itemName} value={itemName}>
                      {itemName}
                    </option>
                  ))}
                </select>
              </div>

              {wizardClassPeers.length > 0 && (
                <p className="rounded-lg border border-cyan-700/60 bg-cyan-950/40 p-3 text-xs text-cyan-200">
                  Split Period Notice: {wizardClass} already has{" "}
                  {wizardClassPeers
                    .map(
                      (peer) =>
                        `${peer.subject} (${getTeacherName(peer.teacherId)})`
                    )
                    .join(", ")}{" "}
                  on {currentDay} Period {currentPeriod}. Saving creates a
                  multi-teacher split period.
                </p>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    void handleSaveLesson()
                  }}
                  disabled={isSaving || isLoadingProgress || !connected}
                  className="rounded-lg bg-cyan-600 px-5 py-3 font-semibold text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSaving
                    ? "Saving..."
                    : isEditingLesson
                      ? "Save Changes"
                      : "Save Lesson"}
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    setShowLessonForm(false)
                    setIsEditingLesson(false)
                  }}
                  className="rounded-lg bg-slate-700 px-5 py-3 text-sm text-slate-200 hover:bg-slate-600 disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {wizardError && (
            <p role="alert" className="mt-4 text-sm text-red-400">
              {wizardError}
            </p>
          )}
          {wizardSuccess && (
            <p role="status" className="mt-4 text-sm text-green-400">
              {wizardSuccess}
            </p>
          )}

          <div className="mt-6 flex justify-between gap-3">
            <button
              type="button"
              onClick={handlePrevious}
              disabled={currentStep === 0 || isSaving}
              className="rounded-lg border border-slate-600 bg-slate-700 px-4 py-2 text-sm text-white hover:bg-slate-600 disabled:opacity-40"
            >
              ← Previous Period
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={currentStep === 39 || isSaving}
              className="rounded-lg border border-slate-600 bg-slate-700 px-4 py-2 text-sm text-white hover:bg-slate-600 disabled:opacity-40"
            >
              Next Period →
            </button>
          </div>
        </div>
      )}

      {/* Manual Timetable Entry */}
      <form
        onSubmit={(event) => {
          void handleSubmit(event)
        }}
        className="space-y-4 rounded-xl bg-slate-800 p-6"
      >
        <h2 className="text-lg font-semibold text-white">
          Manual Timetable Entry
        </h2>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="manual-teacher"
              className="mb-2 block text-sm text-slate-300"
            >
              Teacher
            </label>
            <select
              id="manual-teacher"
              disabled={isSaving || isLoadingProgress}
              value={teacherId}
              onChange={(event) => {
                void handleTeacherChange(event.target.value)
              }}
              className="w-full rounded-lg bg-slate-700 p-3 text-white disabled:opacity-50"
            >
              <option value="">Select teacher</option>
              {activeTeachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-class"
              className="mb-2 block text-sm text-slate-300"
            >
              Class
            </label>
            <select
              id="manual-class"
              disabled={isSaving}
              value={className}
              onChange={(event) => setClassName(event.target.value)}
              className="w-full rounded-lg bg-slate-700 p-3 text-white disabled:opacity-50"
            >
              <option value="">Choose a class</option>
              {availableClassNames.map((itemName) => (
                <option key={itemName} value={itemName}>
                  {itemName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-subject"
              className="mb-2 block text-sm text-slate-300"
            >
              Subject
            </label>
            <select
              id="manual-subject"
              disabled={isSaving}
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              className="w-full rounded-lg bg-slate-700 p-3 text-white disabled:opacity-50"
            >
              <option value="">Select subject</option>
              {selectedTeacher?.subjects.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-day"
              className="mb-2 block text-sm text-slate-300"
            >
              Day
            </label>
            <select
              id="manual-day"
              disabled={isSaving}
              value={day}
              onChange={(event) => setDay(event.target.value)}
              className="w-full rounded-lg bg-slate-700 p-3 text-white disabled:opacity-50"
            >
              {DAYS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-period"
              className="mb-2 block text-sm text-slate-300"
            >
              Period
            </label>
            <select
              id="manual-period"
              disabled={isSaving}
              value={period}
              onChange={(event) => setPeriod(Number(event.target.value))}
              className="w-full rounded-lg bg-slate-700 p-3 text-white disabled:opacity-50"
            >
              {PERIODS.map((item) => (
                <option key={item} value={item}>
                  Period {item}
                </option>
              ))}
            </select>
          </div>
        </div>

        {manualWeeklyUnavail && (
          <p className="rounded-lg border border-amber-600/50 bg-amber-950/50 p-3 text-sm text-amber-300">
            Weekly Unavailability: {getTeacherName(teacherId)} is marked
            unavailable on {day} Period {period}
            {manualWeeklyUnavail.reason
              ? ` (${manualWeeklyUnavail.reason})`
              : ""}
            .
          </p>
        )}

        {manualClassPeers.length > 0 && (
          <p className="rounded-lg border border-cyan-700/60 bg-cyan-950/40 p-3 text-sm text-cyan-200">
            Split Period Notice: {className} already has{" "}
            {manualClassPeers
              .map(
                (peer) => `${peer.subject} (${getTeacherName(peer.teacherId)})`
              )
              .join(", ")}{" "}
            on {day} Period {period}. Adding another teacher/subject creates a
            split period.
          </p>
        )}

        {manualError && (
          <p role="alert" className="text-sm text-red-400">
            {manualError}
          </p>
        )}
        {manualSuccess && (
          <p role="status" className="text-sm text-green-400">
            {manualSuccess}
          </p>
        )}

        <button
          type="submit"
          disabled={isSaving || !connected}
          className="rounded-lg bg-cyan-500 px-5 py-3 font-semibold text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSaving ? "Saving..." : "Add Timetable Entry"}
        </button>
      </form>

      {/* Weekly Timetable Table */}
      <div className="rounded-xl bg-slate-800 p-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Weekly Timetable</h2>
            <p className="mt-1 text-xs text-slate-400">
              Periods temporarily covered due to an active custom-period
              deactivation on the selected Effective Date display the assigned
              substitute with distinct styling.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="timetable-effective-date"
                className="mb-1 block text-xs text-slate-400"
              >
                Effective Date
              </label>
              <input
                id="timetable-effective-date"
                type="date"
                value={effectiveDate}
                onChange={(event) => setEffectiveDate(event.target.value)}
                className="rounded-lg bg-slate-700 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label
                htmlFor="timetable-filter-day"
                className="mb-1 block text-xs text-slate-400"
              >
                Filter Day
              </label>
              <select
                id="timetable-filter-day"
                aria-label="Filter timetable by day"
                value={filterDay}
                onChange={(event) => setFilterDay(event.target.value)}
                className="rounded-lg bg-slate-700 p-2 text-sm text-white"
              >
                <option value="All">All Days</option>
                {DAYS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {tableError && (
          <p role="alert" className="mb-4 text-sm text-red-400">
            {tableError}
          </p>
        )}
        {tableSuccess && (
          <p role="status" className="mb-4 text-sm text-green-400">
            {tableSuccess}
          </p>
        )}

        {visibleEntries.length === 0 ? (
          <p className="rounded-lg bg-slate-700 p-5 text-slate-300">
            No timetable entries found.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-600 text-slate-300">
                <tr>
                  <th className="p-3">Day</th>
                  <th className="p-3">Period</th>
                  <th className="p-3">Class</th>
                  <th className="p-3">Subject</th>
                  <th className="p-3">Teacher</th>
                  <th className="p-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleEntries.map((entry) => {
                  const split = isSplitPeriodEntry(entry)
                  const activeOverride = validEffectiveDate
                    ? getActiveDeactivationOverride(
                        entry.id,
                        effectiveDate,
                        deactivations
                      )
                    : undefined

                  return (
                    <tr
                      key={entry.id}
                      className={`border-b border-slate-700 text-white ${
                        activeOverride ? "bg-amber-950/25" : ""
                      }`}
                    >
                      <td className="p-3">{entry.day}</td>
                      <td className="p-3">{entry.period}</td>
                      <td className="p-3">
                        <span>{entry.className}</span>
                        {split && (
                          <span className="ml-2 rounded bg-cyan-950 px-2 py-0.5 text-xs text-cyan-300">
                            Split
                          </span>
                        )}
                      </td>
                      <td className="p-3">{entry.subject}</td>
                      <td className="p-3">
                        {activeOverride ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-amber-300">
                                {getTeacherName(
                                  activeOverride.override.substituteTeacherId
                                )}
                              </span>
                              <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/40">
                                Temporary Substitute
                              </span>
                            </div>
                            <p className="text-xs text-slate-400">
                              Covering for {getTeacherName(entry.teacherId)} (
                              {activeOverride.deactivation.startDate} to{" "}
                              {activeOverride.deactivation.endDate})
                            </p>
                          </div>
                        ) : (
                          <span>{getTeacherName(entry.teacherId)}</span>
                        )}
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => {
                            void handleDelete(entry.id)
                          }}
                          disabled={deletingId !== null || isSaving || !connected}
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {deletingId === entry.id ? "Removing..." : "Delete"}
                        </button>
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

export default Timetables