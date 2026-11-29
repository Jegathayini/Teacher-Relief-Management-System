import { useCallback, useEffect, useRef, useState } from "react"
import {
  fetchCloudAcademicYear,
  rolloverAcademicYear,
} from "../services/api"
import type { AcademicYearStatus } from "../services/api"

type AcademicYearManagerProps = {
  onRolloverComplete?: () => void
}

export default function AcademicYearManager({
  onRolloverComplete,
}: AcademicYearManagerProps) {
  const [status, setStatus] = useState<AcademicYearStatus | null>(null)
  const [newYearInput, setNewYearInput] = useState("2027")
  const [startDate, setStartDate] = useState("2027-01-01")
  const [confirmation, setConfirmation] = useState("")
  const [loading, setLoading] = useState(true)
  const [resetting, setResetting] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const mountedRef = useRef(true)

  const loadAcademicYear = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const value = await fetchCloudAcademicYear()
      if (!mountedRef.current) return
      const nextYear = value.year + 1
      setStatus(value)
      setNewYearInput(String(nextYear))
      setStartDate(`${nextYear}-01-01`)
      setConfirmation("")
    } catch (err) {
      if (!mountedRef.current) return
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load academic year."
      )
    } finally {
      if (mountedRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    void loadAcademicYear()
    return () => {
      mountedRef.current = false
    }
  }, [loadAcademicYear])

  const parsedNewYear = Number.parseInt(newYearInput.trim(), 10)
  const validYear =
    status !== null &&
    /^\d{4}$/.test(newYearInput.trim()) &&
    Number.isInteger(parsedNewYear) &&
    parsedNewYear === status.year + 1
  const expectedConfirmation = validYear
    ? `RESET ${parsedNewYear}`
    : status
      ? `RESET ${status.year + 1}`
      : "RESET YYYY"
  const validStartDate = validYear && startDate === `${parsedNewYear}-01-01`
  const canReset =
    !loading &&
    !resetting &&
    validYear &&
    validStartDate &&
    confirmation.trim() === expectedConfirmation

  async function handleReset() {
    if (!canReset || !status) return
    const approved = window.confirm(
      `Archive academic year ${status.year} and start ${parsedNewYear}?\n\n` +
        "Current timetable and free-period records will be archived " +
        "and cleared from the active timetable.\n\n" +
        "Only proceed after verifying a database backup and " +
        "testing the rollover on disposable school data."
    )
    if (!approved) return

    setResetting(true)
    setError("")
    setSuccess("")
    try {
      await rolloverAcademicYear(
        parsedNewYear,
        startDate,
        confirmation.trim()
      )
      const updated = await fetchCloudAcademicYear()
      if (!mountedRef.current) return
      const nextYear = updated.year + 1
      setStatus(updated)
      setNewYearInput(String(nextYear))
      setStartDate(`${nextYear}-01-01`)
      setConfirmation("")
      setSuccess(
        `Academic year successfully changed to ${updated.year}. ` +
          "Previous timetable records have been archived."
      )
      onRolloverComplete?.()
    } catch (err) {
      if (!mountedRef.current) return
      setError(
        err instanceof Error
          ? err.message
          : "Academic year rollover failed."
      )
    } finally {
      if (mountedRef.current) setResetting(false)
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-700 bg-slate-800 p-5">
      <div>
        <h2 className="text-lg font-semibold text-white">
          Academic Year Management
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          Archive current timetables and begin a new academic year while
          preserving teachers, grades, absences, and relief history.
        </p>
      </div>

      {loading && (
        <p className="text-sm text-slate-400">
          Loading academic year from Supabase...
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-800 bg-red-950/30 p-3 text-sm text-red-300"
        >
          {error}
        </p>
      )}
      {success && (
        <p
          role="status"
          className="rounded-lg border border-green-800 bg-green-950/30 p-3 text-sm text-green-300"
        >
          {success}
        </p>
      )}

      {status && (
        <div className="rounded-lg border border-slate-700 bg-slate-900 p-4">
          <h3 className="mb-3 font-semibold text-cyan-400">
            Current Academic Year
          </h3>
          <div className="grid gap-3 text-sm text-slate-300 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <p className="text-slate-400">Academic Year</p>
              <p className="mt-1 text-lg font-bold text-white">
                {status.year}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Start Date</p>
              <p className="mt-1 font-semibold text-white">
                {status.startDate}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Timetable Lessons</p>
              <p className="mt-1 text-lg font-bold text-green-400">
                {status.timetableCount}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Free Period Records</p>
              <p className="mt-1 text-lg font-bold text-amber-400">
                {status.progressCount}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Archived Years</p>
              <p className="mt-1 text-lg font-bold text-cyan-400">
                {status.archivedYears}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-amber-800 bg-amber-950/20 p-4">
        <h3 className="text-sm font-semibold text-amber-300">
          Academic Year Rollover
        </h3>
        <p className="mt-2 text-sm text-slate-300">
          This operation archives the current timetable and free-period records
          before starting the next year. It must be tested and backed up before
          use on school data.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <label className="text-sm text-slate-300">
          New Year
          <input
            type="number"
            min={2000}
            max={2200}
            value={newYearInput}
            onChange={(event) => {
              setNewYearInput(event.target.value)
              setError("")
            }}
            disabled={loading || resetting}
            className="mt-1 block w-28 rounded-lg border border-slate-600 bg-slate-900 p-2 text-white disabled:opacity-50"
          />
        </label>
        <label className="text-sm text-slate-300">
          New Year Starts
          <input
            type="date"
            value={startDate}
            onChange={(event) => {
              setStartDate(event.target.value)
              setError("")
            }}
            disabled={loading || resetting}
            className="mt-1 block rounded-lg border border-slate-600 bg-slate-900 p-2 text-white disabled:opacity-50"
          />
        </label>
        <label className="text-sm text-slate-300">
          Type {expectedConfirmation}
          <input
            type="text"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            placeholder={expectedConfirmation}
            disabled={loading || resetting}
            className="mt-1 block rounded-lg border border-slate-600 bg-slate-900 p-2 text-white disabled:opacity-50"
          />
        </label>
      </div>

      {status && (!validYear || !validStartDate) && (
        <p className="text-xs text-amber-300">
          {!validYear
            ? `New Year must be ${status.year + 1}.`
            : `Start Date must be ${parsedNewYear}-01-01.`}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void handleReset()}
          disabled={!canReset}
          className="rounded-lg border border-red-600 px-4 py-2 text-red-300 hover:bg-red-950/30 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {resetting
            ? "Archiving Academic Year..."
            : "Archive & Start New Academic Year"}
        </button>
        <button
          type="button"
          onClick={() => void loadAcademicYear()}
          disabled={loading || resetting}
          className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-700 disabled:opacity-50"
        >
          Refresh Status
        </button>
      </div>

      <p className="text-xs text-slate-400">
        Confirmation must match exactly. The new academic year must be the
        following year and begin on January 1.
      </p>
    </section>
  )
}