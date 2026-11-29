import { useEffect, useMemo, useState } from "react"
import GradeClassManager from "../components/GradeClassManager"
import AcademicYearManager from "../components/AcademicYearManager"
import {
  fetchCloudDashboardStats,
  fetchAbsencesByDate,
  fetchReliefAssignmentsByDate,
} from "../services/api"
import type { CloudDashboardStats } from "../services/api"
import type { Absence, ReliefAssignment } from "../types"
import { useSchoolData } from "../context/SchoolDataContext"
import {
  getActiveDeactivationForTeacherOnDate,
  isReliefConflict,
  isValidIsoDate,
} from "../utils/reliefEngine"

function getToday(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function Dashboard() {
  const {
    teachers,
    timetables,
    unavailabilities,
    deactivations,
    loading,
    connected,
    error: loadError,
    refreshCoreData,
  } = useSchoolData()

  const [date, setDate] = useState(getToday)
  const [dailyStats, setDailyStats] = useState<CloudDashboardStats | null>(null)
  const [dailyAbsences, setDailyAbsences] = useState<Absence[]>([])
  const [dailyReliefs, setDailyReliefs] = useState<ReliefAssignment[]>([])
  const [dailyLoading, setDailyLoading] = useState(true)
  const [dailyError, setDailyError] = useState("")
  const [refreshTick, setRefreshTick] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function loadDailyData() {
      if (!isValidIsoDate(date)) {
        setDailyStats(null)
        setDailyAbsences([])
        setDailyReliefs([])
        setDailyError("Please select a valid date.")
        setDailyLoading(false)
        return
      }

      setDailyLoading(true)
      setDailyError("")

      try {
        const [stats, absences, reliefs] = await Promise.all([
          fetchCloudDashboardStats(date),
          fetchAbsencesByDate(date),
          fetchReliefAssignmentsByDate(date),
        ])
        if (cancelled) return
        setDailyStats(stats)
        setDailyAbsences(absences)
        setDailyReliefs(reliefs)
      } catch (error) {
        if (cancelled) return
        console.error("Daily dashboard load failed:", error)
        setDailyStats(null)
        setDailyAbsences([])
        setDailyReliefs([])
        setDailyError(
          error instanceof Error
            ? error.message
            : "Could not load daily records."
        )
      } finally {
        if (!cancelled) setDailyLoading(false)
      }
    }

    void loadDailyData()
    return () => {
      cancelled = true
    }
  }, [date, refreshTick])

  const totalTeachers = teachers.length
  const activeTeachers = useMemo(
    () => teachers.filter((t) => t.active).length,
    [teachers]
  )
  const inactiveTeachers = totalTeachers - activeTeachers

  const teacherNames = useMemo(
    () => new Map(teachers.map((t) => [t.id, t.name])),
    [teachers]
  )

  function getTeacherName(id: string): string {
    return teacherNames.get(id) ?? "Unknown Teacher"
  }

  const dailyConflictIds = useMemo(() => {
    if (!connected || !isValidIsoDate(date)) return new Set<string>()
    return new Set(
      dailyReliefs
        .filter((relief) =>
          isReliefConflict(
            relief.reliefTeacherId,
            date,
            relief.period,
            timetables,
            dailyAbsences,
            dailyReliefs,
            relief.id,
            unavailabilities,
            teachers,
            deactivations
          )
        )
        .map((relief) => relief.id)
    )
  }, [
    connected,
    date,
    dailyReliefs,
    timetables,
    dailyAbsences,
    unavailabilities,
    teachers,
    deactivations,
  ])

  const activeCustomDeactivations = useMemo(() => {
    if (!isValidIsoDate(date)) return []
    return teachers
      .map((teacher) => {
        const deactivation = getActiveDeactivationForTeacherOnDate(
          teacher.id,
          date,
          deactivations
        )
        return deactivation ? { teacher, deactivation } : null
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
  }, [date, teachers, deactivations])

  const backendStatus = loading
    ? "checking"
    : connected
      ? "connected"
      : "disconnected"

  const summaryCards = [
    {
      title: "Active Teachers",
      value: connected ? String(activeTeachers) : "—",
      color: "text-cyan-400",
      available: connected,
    },
    {
      title: "Absent Teachers",
      value: dailyStats ? String(dailyStats.absentTeachers) : "—",
      color: "text-red-400",
      available: Boolean(dailyStats),
    },
    {
      title: "Relief Assigned",
      value: dailyStats ? String(dailyStats.reliefAssigned) : "—",
      color: "text-green-400",
      available: Boolean(dailyStats),
    },
    {
      title: "Pending Relief",
      value: dailyStats ? String(dailyStats.pendingRelief) : "—",
      color: "text-amber-400",
      available: Boolean(dailyStats),
    },
  ]

  function handleManualRefresh() {
    void refreshCoreData(true)
    setRefreshTick((value) => value + 1)
  }

  return (
    <section className="w-full min-w-0 space-y-6">
      {/* Dashboard Header */}
      <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-cyan-400">
            Dashboard Overview
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Monitor daily teacher availability and relief coverage.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div
            role="status"
            className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
              connected
                ? "border-green-800 bg-green-950/40 text-green-400"
                : backendStatus === "disconnected"
                  ? "border-red-800 bg-red-950/40 text-red-400"
                  : "border-slate-700 bg-slate-800 text-slate-400"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connected
                  ? "bg-green-400"
                  : backendStatus === "disconnected"
                    ? "bg-red-400"
                    : "bg-amber-400"
              }`}
            />
            <span>
              {connected
                ? "Teacher Cloud Connected"
                : backendStatus === "disconnected"
                  ? "Cloud Connection Failed"
                  : "Checking Cloud Connection..."}
            </span>
          </div>

          <div>
            <label
              htmlFor="dashboard-date"
              className="mb-1 block text-xs text-slate-400"
            >
              Select Date
            </label>
            <input
              id="dashboard-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-cyan-500"
            />
          </div>

          <button
            type="button"
            disabled={loading || dailyLoading}
            onClick={handleManualRefresh}
            className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-sm text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            Refresh
          </button>
        </div>
      </div>

      {loadError && (
        <p
          role="alert"
          className="rounded-lg border border-red-800 bg-red-950 p-4 text-red-300"
        >
          {loadError}
        </p>
      )}
      {dailyError && (
        <p
          role="alert"
          className="rounded-lg border border-red-800 bg-red-950 p-4 text-red-300"
        >
          Daily records: {dailyError}
        </p>
      )}
      {dailyConflictIds.size > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-red-700 bg-red-950/30 p-4 text-sm text-red-200"
        >
          <strong>Replacement Alert:</strong> {dailyConflictIds.size} relief
          assignment(s) on {date} have an absent, unavailable, inactive, or
          conflicted substitute teacher. Open Relief Assignments to confirm
          replacements.
        </div>
      )}

      {activeCustomDeactivations.length > 0 && (
        <div className="rounded-xl border border-amber-700/50 bg-amber-950/20 p-4 text-sm text-amber-200">
          <strong>Custom-Period Deactivations Active ({date}):</strong>{" "}
          {activeCustomDeactivations
            .map(
              ({ teacher, deactivation }) =>
                `${teacher.name} (${deactivation.startDate} to ${deactivation.endDate}, ${deactivation.overrides.filter((o) => o.active).length} period cover(s))`
            )
            .join(" · ")}
        </div>
      )}

      {/* Dashboard Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => (
          <div
            key={card.title}
            className="rounded-xl border border-slate-700 bg-slate-800 p-5"
          >
            <p className="text-sm text-slate-400">{card.title}</p>
            <p className={`mt-3 text-3xl font-bold ${card.color}`}>
              {(card.title === "Active Teachers" ? loading : dailyLoading)
                ? "..."
                : card.value}
            </p>
            {!card.available && !loading && !dailyLoading && (
              <p className="mt-2 text-xs text-amber-400">
                Data unavailable
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Teacher Overview */}
      <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
        <h2 className="text-lg font-semibold text-white">
          Teacher Overview
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          Teacher records from your school&apos;s Supabase database.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {[
            { title: "Total Teachers", count: totalTeachers, color: "text-white" },
            {
              title: "Active Teachers",
              count: activeTeachers,
              color: "text-green-400",
            },
            {
              title: "Inactive / Deactivated",
              count: inactiveTeachers,
              color: "text-amber-400",
            },
          ].map((item) => (
            <div key={item.title} className="rounded-lg bg-slate-700 p-4">
              <p className="text-sm text-slate-300">{item.title}</p>
              <p className={`mt-2 text-2xl font-bold ${item.color}`}>
                {connected ? item.count : "—"}
              </p>
            </div>
          ))}
        </div>
      </div>

      <GradeClassManager />
      <AcademicYearManager
        onRolloverComplete={() => {
          void refreshCoreData(true)
          setRefreshTick((value) => value + 1)
        }}
      />

      {/* Daily Absences and Relief Assignments */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
          <h2 className="mb-4 text-lg font-semibold text-white">
            Absent Teachers — {date || "No date selected"}
          </h2>
          {dailyLoading ? (
            <p className="text-sm text-slate-400">Loading absences...</p>
          ) : dailyError ? (
            <p className="text-sm text-red-300">Unable to load absences.</p>
          ) : dailyAbsences.length === 0 ? (
            <p className="text-sm text-slate-400">
              No teacher absences recorded for this date.
            </p>
          ) : (
            <div className="space-y-3">
              {dailyAbsences.map((absence) => (
                <div
                  key={absence.id}
                  className="rounded-lg border border-slate-600 bg-slate-700 p-3"
                >
                  <p className="font-semibold text-white">
                    {getTeacherName(absence.teacherId)}
                  </p>
                  <p className="mt-1 text-xs text-cyan-300">
                    Absent periods: {absence.absentPeriods.join(", ")}
                  </p>
                  <p className="mt-1 text-sm text-slate-300">
                    Reason: {absence.reason || "Not specified"}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
          <h2 className="mb-4 text-lg font-semibold text-white">
            Relief Assignments — {date || "No date selected"}
          </h2>
          {dailyLoading ? (
            <p className="text-sm text-slate-400">Loading assignments...</p>
          ) : dailyError ? (
            <p className="text-sm text-red-300">Unable to load assignments.</p>
          ) : dailyReliefs.length === 0 ? (
            <p className="text-sm text-slate-400">
              No relief assignments recorded for this date.
            </p>
          ) : (
            <div className="space-y-3">
              {dailyReliefs.map((relief) => {
                const conflicted = dailyConflictIds.has(relief.id)
                return (
                  <div
                    key={relief.id}
                    className={`rounded-lg border p-3 ${
                      conflicted
                        ? "border-red-700 bg-red-950/40"
                        : "border-slate-600 bg-slate-700"
                    }`}
                  >
                    <p className="font-semibold text-white">
                      {relief.className} — Period {relief.period}
                    </p>
                    <p
                      className={`mt-1 text-sm ${
                        conflicted ? "text-red-300" : "text-slate-300"
                      }`}
                    >
                      Relief Teacher: {getTeacherName(relief.reliefTeacherId)}
                      {conflicted ? " (Conflict)" : ""}
                    </p>
                    <p className="text-sm text-slate-400">
                      Absent: {getTeacherName(relief.absentTeacherId)}
                    </p>
                    <p className="text-sm text-slate-400">
                      Subject: {relief.subject}
                    </p>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Lessons Needing Relief */}
      <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
        <h2 className="mb-4 text-lg font-semibold text-white">
          Lessons Needing Relief — {date || "No date selected"}
        </h2>
        {dailyLoading ? (
          <p className="text-sm text-slate-400">
            Calculating daily relief coverage...
          </p>
        ) : dailyError || !dailyStats ? (
          <p className="text-sm text-red-300">
            Relief coverage information is unavailable.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg bg-slate-700 p-4">
              <p className="text-sm text-slate-300">Assigned Lessons</p>
              <p className="mt-2 text-2xl font-bold text-green-400">
                {dailyStats.reliefAssigned}
              </p>
            </div>
            <div className="rounded-lg bg-slate-700 p-4">
              <p className="text-sm text-slate-300">Pending Lessons</p>
              <p className="mt-2 text-2xl font-bold text-amber-400">
                {dailyStats.pendingRelief}
              </p>
            </div>
            <div className="rounded-lg bg-slate-700 p-4">
              <p className="text-sm text-slate-300">
                Total Lessons Requiring Relief
              </p>
              <p className="mt-2 text-2xl font-bold text-cyan-400">
                {dailyStats.reliefAssigned + dailyStats.pendingRelief}
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

export default Dashboard