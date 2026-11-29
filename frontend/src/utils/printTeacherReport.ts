import type { Teacher, Absence, ReliefAssignment } from "../types"

export type ReportType = "monthly" | "annual"

export type TeacherReportInput = {
  type: ReportType
  year: number
  month?: number
  schoolName?: string
  teachers: Teacher[]
  absences: Absence[]
  reliefs: ReliefAssignment[]
  lifetimeCounts: Record<string, number>
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }
    return entities[char]
  })
}

export function printTeacherReport(input: TeacherReportInput): void {
  const {
    type,
    year,
    month,
    schoolName = "School Administration",
    teachers,
    absences,
    reliefs,
    lifetimeCounts,
  } = input

  if (!Number.isInteger(year) || year < 2000 || year > 2200) {
    throw new Error("Select a valid report year (2000–2200).")
  }

  if (
    type === "monthly" &&
    (!month || !Number.isInteger(month) || month < 1 || month > 12)
  ) {
    throw new Error("Select a valid report month.")
  }

  const monthName =
    type === "monthly" && month !== undefined
      ? new Date(year, month - 1, 1).toLocaleString("en-US", {
          month: "long",
        })
      : ""

  const periodLabel =
    type === "monthly" ? `${monthName} ${year}` : `Academic Year ${year}`

  function belongsToPeriod(date: string): boolean {
    const cleanDate = date.trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return false
    const dateYear = Number(cleanDate.slice(0, 4))
    const dateMonth = Number(cleanDate.slice(5, 7))
    return dateYear === year && (type === "annual" || dateMonth === month)
  }

  const periodAbsences = absences.filter(
    (a) => belongsToPeriod(a.date) && (a.absentPeriods?.length ?? 0) > 0
  )
  const periodReliefs = reliefs.filter((r) => belongsToPeriod(r.date))

  const knownTeacherIds = new Set(teachers.map((t) => t.id))
  const archivedTeacherIds = new Set<string>()
  for (const absence of periodAbsences) {
    if (!knownTeacherIds.has(absence.teacherId)) {
      archivedTeacherIds.add(absence.teacherId)
    }
  }
  for (const relief of periodReliefs) {
    if (!knownTeacherIds.has(relief.reliefTeacherId)) {
      archivedTeacherIds.add(relief.reliefTeacherId)
    }
  }

  const reportTeachers: Teacher[] = [
    ...[...teachers].sort((a, b) => a.name.localeCompare(b.name)),
    ...[...archivedTeacherIds].map((id) => ({
      id,
      name: "Former / Deleted Teacher",
      subjects: [],
      active: false,
    })),
  ]

  const rows = reportTeachers.map((teacher, index) => {
    const teacherAbsences = periodAbsences.filter(
      (a) => a.teacherId === teacher.id
    )
    const absentDates = new Set(teacherAbsences.map((a) => a.date))
    const absentPeriodsCount = teacherAbsences.reduce(
      (sum, a) => sum + (a.absentPeriods?.length ?? 0),
      0
    )
    const reliefCount = periodReliefs.filter(
      (r) => r.reliefTeacherId === teacher.id
    ).length

    return {
      number: index + 1,
      name: teacher.active ? teacher.name : `${teacher.name} (Inactive)`,
      subjects: teacher.subjects.join(", ") || "—",
      absentDays: absentDates.size,
      absentPeriods: absentPeriodsCount,
      reliefCount,
      lifetime: lifetimeCounts[teacher.id] ?? 0,
    }
  })

  const totalAbsentDays = rows.reduce((sum, row) => sum + row.absentDays, 0)
  const totalAbsentPeriods = rows.reduce(
    (sum, row) => sum + row.absentPeriods,
    0
  )
  const totalTableReliefs = rows.reduce((sum, row) => sum + row.reliefCount, 0)
  const totalLifetime = rows.reduce((sum, row) => sum + row.lifetime, 0)

  const tableRows =
    rows.length === 0
      ? `<tr><td colspan="7" class="number">No teacher records available for this period.</td></tr>`
      : rows
          .map(
            (row) => `
      <tr>
        <td>${row.number}</td>
        <td>${escapeHtml(row.name)}</td>
        <td>${escapeHtml(row.subjects)}</td>
        <td class="number">${row.absentDays}</td>
        <td class="number">${row.absentPeriods}</td>
        <td class="number">${row.reliefCount}</td>
        <td class="number">${row.lifetime}</td>
      </tr>
    `
          )
          .join("")

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>ReliefMS - ${escapeHtml(periodLabel)} Report</title>
  <style>
    @page {
      size: A4 landscape;
      margin: 14mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      font-family: Arial, sans-serif;
      color: #111827;
      font-size: 11px;
      line-height: 1.5;
      margin: 0;
    }
    h1, h2, p {
      margin: 0;
    }
    header {
      text-align: center;
      border-bottom: 2px solid #111827;
      padding-bottom: 14px;
      margin-bottom: 20px;
    }
    header h1 {
      font-size: 20px;
    }
    header h2 {
      font-size: 15px;
      margin-top: 5px;
    }
    header p {
      margin-top: 5px;
      color: #475569;
    }
    .stats {
      display: flex;
      gap: 12px;
      margin-bottom: 20px;
    }
    .stat {
      flex: 1;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 12px;
      text-align: center;
    }
    .stat strong {
      display: block;
      font-size: 22px;
    }
    .stat span {
      color: #475569;
    }
    h3 {
      font-size: 14px;
      margin-bottom: 10px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th, td {
      border: 1px solid #94a3b8;
      padding: 7px 9px;
      text-align: left;
    }
    th {
      background: #e2e8f0;
    }
    .number {
      text-align: center;
    }
    thead {
      display: table-header-group;
    }
    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .signatures {
      display: flex;
      justify-content: space-between;
      gap: 40px;
      margin-top: 56px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .signature {
      width: 42%;
      border-top: 1px solid #111827;
      padding-top: 8px;
    }
    .note {
      margin-top: 15px;
      color: #64748b;
      font-size: 10px;
    }
    @media print {
      body {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
    @media screen {
      body {
        max-width: 1100px;
        margin: 30px auto;
        padding: 20px;
      }
    }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(schoolName)}</h1>
    <h2>
      ${type === "monthly" ? "Monthly" : "Annual"}
      Teacher Relief &amp; Absence Summary
    </h2>
    <p>${escapeHtml(periodLabel)}</p>
  </header>
  <div class="stats">
    <div class="stat">
      <strong>${teachers.length}</strong>
      <span>Teachers</span>
    </div>
    <div class="stat">
      <strong>${totalAbsentDays}</strong>
      <span>Recorded Absence Days</span>
    </div>
    <div class="stat">
      <strong>${totalTableReliefs}</strong>
      <span>Relief Assignments</span>
    </div>
  </div>
  <h3>Teacher-wise Summary</h3>
  <table>
    <thead>
      <tr>
        <th>No.</th>
        <th>Teacher Name</th>
        <th>Subjects</th>
        <th class="number">Absent Days</th>
        <th class="number">Absent Periods</th>
        <th class="number">Reliefs (${escapeHtml(periodLabel)})</th>
        <th class="number">Lifetime Reliefs</th>
      </tr>
    </thead>
    <tbody>
      ${tableRows}
      <tr>
        <th colspan="3">TOTAL</th>
        <th class="number">${totalAbsentDays}</th>
        <th class="number">${totalAbsentPeriods}</th>
        <th class="number">${totalTableReliefs}</th>
        <th class="number">${totalLifetime}</th>
      </tr>
    </tbody>
  </table>
  <p class="note">
    Generated by ReliefMS on
    ${escapeHtml(new Date().toLocaleDateString("en-GB"))}.
    Lifetime relief totals cover all recorded academic years.
  </p>
  <div class="signatures">
    <div class="signature">
      Prepared by<br />
      School Administrator
    </div>
    <div class="signature">
      Certified by<br />
      Principal / Signature &amp; School Seal
    </div>
  </div>
</body>
</html>`

  const existingFrame = document.getElementById("reliefms-print-frame")
  if (existingFrame) {
    existingFrame.remove()
  }

  const iframe = document.createElement("iframe")
  iframe.id = "reliefms-print-frame"
  iframe.setAttribute("aria-hidden", "true")
  iframe.style.position = "fixed"
  iframe.style.right = "0"
  iframe.style.bottom = "0"
  iframe.style.width = "0"
  iframe.style.height = "0"
  iframe.style.border = "0"
  iframe.srcdoc = html

  let cleanedUp = false
  const cleanup = () => {
    if (cleanedUp) return
    cleanedUp = true
    window.setTimeout(() => {
      iframe.remove()
    }, 500)
  }

  let printed = false
  const triggerPrint = () => {
    if (printed) return
    printed = true
    const win = iframe.contentWindow
    if (!win) {
      cleanup()
      return
    }
    win.addEventListener("afterprint", cleanup, { once: true })
    win.focus()
    win.print()
    window.setTimeout(cleanup, 60000)
  }

  iframe.addEventListener("load", triggerPrint, { once: true })
  document.body.appendChild(iframe)
}