import { useEffect, useMemo, useState } from "react"
import type { Absence, ReliefAssignment } from "../types"
import {
  fetchAbsences,
  fetchReliefAssignments,
  fetchAcademicYear,
} from "../services/api"
import { useSchoolData } from "../context/SchoolDataContext"
import { printTeacherReport } from "../utils/printTeacherReport"

type Tab = "teachers" | "absences" | "reliefs" | "unavailability" | "counts"

const tabs: { id: Tab; label: string }[] = [
  { id: "teachers", label: "Teachers" },
  { id: "absences", label: "Absence Records" },
  { id: "reliefs", label: "Relief Records" },
  { id: "unavailability", label: "Period Unavailability" },
  { id: "counts", label: "Relief Counts" },
]

function SummaryCard({ title, value }: { title: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-700 bg-slate-900 p-5">
      <p className="text-sm text-slate-400">{title}</p>
      <p className="mt-3 text-3xl font-bold text-cyan-400">
        {value.toLocaleString()}
      </p>
    </div>
  )
}

export default function FullSummary() {
  const {
    teachers,
    unavailabilities,
    lifetimeCounts,
    schoolName,
    loading: coreLoading,
    error: coreError,
    refreshCoreData,
  } = useSchoolData()

  const [absences, setAbsences] = useState<Absence[]>([])
  const [reliefs, setReliefs] = useState<ReliefAssignment[]>([])
  const [academicYear, setAcademicYear] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [reportError, setReportError] = useState("")
  const [tab, setTab] = useState<Tab>("teachers")
  const [search, setSearch] = useState("")
  const [refreshKey, setRefreshKey] = useState(0)
  const [reportYearInput, setReportYearInput] = useState(() =>
    String(new Date().getFullYear())
  )
  const [reportMonth, setReportMonth] = useState(() => {
    const month = new Date().getMonth()
    return month === 0 ? 12 : month
  })

  useEffect(() => {
    let active = true

    async function loadSummary() {
      setLoading(true)
      try {
        const [loadedAbsences, loadedReliefs, loadedAcademicYear] =
          await Promise.all([
            fetchAbsences(),
            fetchReliefAssignments(),
            fetchAcademicYear(),
          ])
        if (!active) return
        setAbsences(loadedAbsences)
        setReliefs(loadedReliefs)
        setAcademicYear(loadedAcademicYear.year)
        setError("")
      } catch (err) {
        if (!active) return
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load school summary."
        )
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadSummary()
    return () => {
      active = false
    }
  }, [refreshKey])

  const teacherNames = useMemo(() => {
    const names = new Map<string, string>()
    for (const teacher of teachers) {
      names.set(teacher.id, teacher.name)
    }
    return names
  }, [teachers])

  function teacherName(id: string) {
    return teacherNames.get(id) ?? "Unknown teacher"
  }

  const lifetimeTotal = useMemo(
    () =>
      Object.values(lifetimeCounts).reduce((sum, count) => sum + count, 0),
    [lifetimeCounts]
  )

  const query = search.trim().toLowerCase()

  const filteredTeachers = useMemo(
    () =>
      teachers.filter((teacher) =>
        `${teacher.name} ${teacher.subjects.join(" ")}`
          .toLowerCase()
          .includes(query)
      ),
    [teachers, query]
  )

  const filteredAbsences = useMemo(
    () =>
      absences.filter((absence) =>
        `${teacherNames.get(absence.teacherId) ?? "Unknown teacher"} ${absence.date} ${absence.reason} ${absence.absentPeriods.join(" ")}`
          .toLowerCase()
          .includes(query)
      ),
    [absences, teacherNames, query]
  )

  const filteredReliefs = useMemo(
    () =>
      reliefs.filter((relief) =>
        `${relief.date} ${relief.className} ${relief.subject} ${teacherNames.get(relief.absentTeacherId) ?? "Unknown teacher"} ${teacherNames.get(relief.reliefTeacherId) ?? "Unknown teacher"}`
          .toLowerCase()
          .includes(query)
      ),
    [reliefs, teacherNames, query]
  )

  const filteredUnavailabilities = useMemo(
    () =>
      unavailabilities.filter((record) =>
        `${teacherNames.get(record.teacherId) ?? "Unknown teacher"} ${record.scope} ${record.date ?? ""} ${record.day ?? ""} ${record.reason} ${record.periods.join(" ")}`
          .toLowerCase()
          .includes(query)
      ),
    [unavailabilities, teacherNames, query]
  )

  const filteredCounts = useMemo(
    () =>
      [...teachers]
        .filter((teacher) => teacher.name.toLowerCase().includes(query))
        .sort(
          (a, b) =>
            (lifetimeCounts[b.id] ?? 0) - (lifetimeCounts[a.id] ?? 0)
        ),
    [teachers, query, lifetimeCounts]
  )

  const cellClass = "px-4 py-3 text-sm text-slate-300"
  const headClass =
    "px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-400"

  function handleRefresh() {
    setError("")
    setReportError("")
    void refreshCoreData(true)
    setRefreshKey((value) => value + 1)
  }

  function handlePrintReport(type: "monthly" | "annual") {
    if (academicYear === null) return
    setReportError("")
    const parsedYear = Number.parseInt(reportYearInput.trim(), 10)
    try {
      printTeacherReport({
        type,
        year: parsedYear,
        month: reportMonth,
        schoolName,
        teachers,
        absences,
        reliefs,
        lifetimeCounts,
      })
    } catch (printError) {
      setReportError(
        printError instanceof Error
          ? printError.message
          : "Could not open print report."
      )
    }
  }

  const maxReportYear = Math.max(academicYear ?? 2200, 2200)
  const emptyColSpan =
    tab === "reliefs"
      ? 6
      : tab === "teachers" || tab === "absences" || tab === "unavailability"
        ? 4
        : 3

  const currentRowCount =
    tab === "teachers"
      ? filteredTeachers.length
      : tab === "absences"
        ? filteredAbsences.length
        : tab === "reliefs"
          ? filteredReliefs.length
          : tab === "unavailability"
            ? filteredUnavailabilities.length
            : filteredCounts.length

  const isLoading = loading || coreLoading
  const combinedError = error || coreError

  return (
    <div className="space-y-6">
      {/* Heading */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">
            Full School Summary
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Teacher records, absence history, relief assignments,
            period-level unavailability, and lifetime relief statistics.
          </p>
          {academicYear !== null && (
            <p className="mt-2 text-xs text-cyan-400">
              Current Academic Year: {academicYear}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={isLoading}
          className="rounded-lg border border-cyan-500/50 px-4 py-2 text-sm font-medium text-cyan-300 hover:bg-cyan-500/10 disabled:opacity-50"
        >
          Refresh Data
        </button>
      </div>

      {combinedError && (
        <div
          role="alert"
          className="rounded-xl border border-red-800 bg-red-950/40 p-4 text-sm text-red-300"
        >
          {combinedError}
        </div>
      )}

      {isLoading && (
        <p className="text-sm text-slate-400">Loading school records...</p>
      )}

      {!isLoading && academicYear !== null && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard title="Total Teachers" value={teachers.length} />
            <SummaryCard title="Total Absences" value={absences.length} />
            <SummaryCard
              title="Total Relief Assignments"
              value={reliefs.length}
            />
            <SummaryCard title="Lifetime Reliefs" value={lifetimeTotal} />
          </div>

          <section className="rounded-xl border border-slate-700 bg-slate-900 p-5">
            <h2 className="text-lg font-semibold text-white">
              Printable Teacher Summary Reports
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Generate monthly or annual teacher-wise absence and relief reports
              for administration review.
            </p>

            <div className="mt-4 flex flex-wrap items-end gap-4">
              <div>
                <label
                  htmlFor="report-year"
                  className="mb-1 block text-xs text-slate-400"
                >
                  Year
                </label>
                <input
                  id="report-year"
                  type="number"
                  min={2000}
                  max={maxReportYear}
                  value={reportYearInput}
                  onChange={(e) => setReportYearInput(e.target.value)}
                  className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="report-month"
                  className="mb-1 block text-xs text-slate-400"
                >
                  Month (for Monthly Report)
                </label>
                <select
                  id="report-month"
                  value={reportMonth}
                  onChange={(e) => setReportMonth(Number(e.target.value))}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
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
                  ].map((month, index) => (
                    <option key={month} value={index + 1}>
                      {month}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => handlePrintReport("monthly")}
                className="rounded-lg bg-cyan-500 px-5 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Print Monthly Report
              </button>
              <button
                type="button"
                onClick={() => handlePrintReport("annual")}
                className="rounded-lg border border-cyan-500 px-5 py-2 font-semibold text-cyan-300 hover:bg-cyan-500/10"
              >
                Print Annual Report
              </button>
            </div>

            {reportError && (
              <p role="alert" className="mt-3 text-sm text-red-400">
                {reportError}
              </p>
            )}
          </section>

          {/* Detailed School Records */}
          <section className="rounded-xl border border-slate-700 bg-slate-900">
            <div className="border-b border-slate-700 p-5">
              <h2 className="text-lg font-semibold text-white">
                Detailed School Records
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Read-only information from your school database.
              </p>

              <div
                role="tablist"
                aria-label="School record categories"
                className="mt-5 flex flex-wrap gap-2"
              >
                {tabs.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === item.id}
                    onClick={() => {
                      setTab(item.id)
                      setSearch("")
                    }}
                    className={`rounded-lg px-3 py-2 text-sm transition-colors ${
                      tab === item.id
                        ? "bg-cyan-500 font-semibold text-slate-950"
                        : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search records..."
                aria-label="Search school records"
                className="mt-5 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-cyan-400"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse">
                <thead className="bg-slate-800/70">
                  <tr>
                    {tab === "teachers" && (
                      <>
                        <th className={headClass}>Teacher</th>
                        <th className={headClass}>Subjects</th>
                        <th className={headClass}>Status</th>
                        <th className={headClass}>Lifetime Reliefs</th>
                      </>
                    )}
                    {tab === "absences" && (
                      <>
                        <th className={headClass}>Date</th>
                        <th className={headClass}>Absent Teacher</th>
                        <th className={headClass}>Absent Periods</th>
                        <th className={headClass}>Reason</th>
                      </>
                    )}
                    {tab === "reliefs" && (
                      <>
                        <th className={headClass}>Date</th>
                        <th className={headClass}>Period</th>
                        <th className={headClass}>Class</th>
                        <th className={headClass}>Absent Teacher</th>
                        <th className={headClass}>Relief Teacher</th>
                        <th className={headClass}>Subject</th>
                      </>
                    )}
                    {tab === "unavailability" && (
                      <>
                        <th className={headClass}>Teacher</th>
                        <th className={headClass}>Schedule</th>
                        <th className={headClass}>Periods</th>
                        <th className={headClass}>Reason</th>
                      </>
                    )}
                    {tab === "counts" && (
                      <>
                        <th className={headClass}>Teacher</th>
                        <th className={headClass}>Status</th>
                        <th className={headClass}>Lifetime Relief Count</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {currentRowCount === 0 && (
                    <tr>
                      <td
                        colSpan={emptyColSpan}
                        className="px-4 py-8 text-center text-sm text-slate-400"
                      >
                        No matching records found.
                      </td>
                    </tr>
                  )}
                  {tab === "teachers" &&
                    filteredTeachers.map((teacher) => (
                      <tr key={teacher.id} className="hover:bg-slate-800/40">
                        <td className={cellClass}>{teacher.name}</td>
                        <td className={cellClass}>
                          {teacher.subjects.join(", ") || "—"}
                        </td>
                        <td className={cellClass}>
                          {teacher.active ? "Active" : "Inactive"}
                        </td>
                        <td className={cellClass}>
                          {lifetimeCounts[teacher.id] ?? 0}
                        </td>
                      </tr>
                    ))}
                  {tab === "absences" &&
                    filteredAbsences.map((absence) => (
                      <tr key={absence.id} className="hover:bg-slate-800/40">
                        <td className={cellClass}>{absence.date}</td>
                        <td className={cellClass}>
                          {teacherName(absence.teacherId)}
                        </td>
                        <td className={cellClass}>
                          {absence.absentPeriods.join(", ")}
                        </td>
                        <td className={cellClass}>{absence.reason || "—"}</td>
                      </tr>
                    ))}
                  {tab === "reliefs" &&
                    filteredReliefs.map((relief) => (
                      <tr key={relief.id} className="hover:bg-slate-800/40">
                        <td className={cellClass}>{relief.date}</td>
                        <td className={cellClass}>{relief.period}</td>
                        <td className={cellClass}>{relief.className}</td>
                        <td className={cellClass}>
                          {teacherName(relief.absentTeacherId)}
                        </td>
                        <td className={cellClass}>
                          {teacherName(relief.reliefTeacherId)}
                        </td>
                        <td className={cellClass}>{relief.subject}</td>
                      </tr>
                    ))}
                  {tab === "unavailability" &&
                    filteredUnavailabilities.map((record) => (
                      <tr key={record.id} className="hover:bg-slate-800/40">
                        <td className={cellClass}>
                          {teacherName(record.teacherId)}
                        </td>
                        <td className={cellClass}>
                          {record.scope === "date"
                            ? `Date: ${record.date ?? "—"}`
                            : `Every ${record.day ?? "—"}`}
                        </td>
                        <td className={cellClass}>
                          {record.periods.map((p) => `P${p}`).join(", ")}
                        </td>
                        <td className={cellClass}>{record.reason || "—"}</td>
                      </tr>
                    ))}
                  {tab === "counts" &&
                    filteredCounts.map((teacher) => (
                      <tr key={teacher.id} className="hover:bg-slate-800/40">
                        <td className={cellClass}>{teacher.name}</td>
                        <td className={cellClass}>
                          {teacher.active ? "Active" : "Inactive"}
                        </td>
                        <td className={cellClass}>
                          <span className="font-bold text-cyan-400">
                            {lifetimeCounts[teacher.id] ?? 0}
                          </span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            <div className="border-t border-slate-700 px-5 py-4 text-xs text-slate-400">
              {tab === "teachers" &&
                `${filteredTeachers.length} teacher records`}
              {tab === "absences" &&
                `${filteredAbsences.length} absence records`}
              {tab === "reliefs" && `${filteredReliefs.length} relief records`}
              {tab === "unavailability" &&
                `${filteredUnavailabilities.length} unavailability records`}
              {tab === "counts" && `${filteredCounts.length} teachers`}
            </div>
          </section>

          <p className="text-xs leading-5 text-slate-500">
            Lifetime relief counts are retrieved separately from the
            academic-year records and are intended to remain cumulative across
            academic-year rollovers.
          </p>
        </>
      )}
    </div>
  )
}