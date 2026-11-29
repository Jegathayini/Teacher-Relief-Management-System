import type {
  Absence,
  ReliefAssignment,
  Teacher,
  TeacherDeactivation,
  TeacherUnavailability,
  TimetableEntry,
} from "../types"
import { getTodayIso } from "./demoHelpers"

export type DemoGrade = {
  id: string
  name: string
}

export type DemoSchoolClass = {
  id: string
  gradeId: string
  section: string
  name: string
}

export type DemoState = {
  schoolName: string
  academicYear: number
  grades: DemoGrade[]
  classes: DemoSchoolClass[]
  teachers: Teacher[]
  timetables: TimetableEntry[]
  absences: Absence[]
  assignments: ReliefAssignment[]
  unavailabilities: TeacherUnavailability[]
  deactivations: TeacherDeactivation[]
  lifetimeCounts: Record<string, number>
}

function getMonthBounds(dateIso: string): {
  startDate: string
  endDate: string
  monthLabel: string
} {
  const [y, m] = dateIso.split("-").map(Number)
  const lastDay = new Date(y, m, 0).getDate()
  const monthStr = String(m).padStart(2, "0")
  const monthLabel = new Date(y, m - 1, 1).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
  })
  return {
    startDate: `${y}-${monthStr}-01`,
    endDate: `${y}-${monthStr}-${String(lastDay).padStart(2, "0")}`,
    monthLabel,
  }
}

function offsetIsoDate(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split("-").map(Number)
  const dt = new Date(y, m - 1, d + deltaDays)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate()
  ).padStart(2, "0")}`
}

export function createInitialDemoState(): DemoState {
  const today = getTodayIso()
  const yesterday = offsetIsoDate(today, -1)
  const monthBounds = getMonthBounds(today)

  const grades: DemoGrade[] = [
    { id: "g-9", name: "Grade 9" },
    { id: "g-10", name: "Grade 10" },
    { id: "g-11", name: "Grade 11" },
  ]

  const classes: DemoSchoolClass[] = [
    { id: "c-9a", gradeId: "g-9", section: "A", name: "Grade 9 A" },
    { id: "c-9b", gradeId: "g-9", section: "B", name: "Grade 9 B" },
    { id: "c-10a", gradeId: "g-10", section: "A", name: "Grade 10 A" },
    { id: "c-10b", gradeId: "g-10", section: "B", name: "Grade 10 B" },
    { id: "c-11s", gradeId: "g-11", section: "Science", name: "Grade 11 Science" },
    { id: "c-11c", gradeId: "g-11", section: "Commerce", name: "Grade 11 Commerce" },
  ]

  const teachers: Teacher[] = [
    {
      id: "t-elena",
      name: "Ms. Elena Brooks",
      subjects: ["Mathematics", "Statistics"],
      active: true,
    },
    {
      id: "t-marcus",
      name: "Mr. Marcus Vance",
      subjects: ["Mathematics", "Physics"],
      active: true,
    },
    {
      id: "t-priya",
      name: "Mrs. Priya Nair",
      subjects: ["English", "Literature"],
      active: true,
    },
    {
      id: "t-daniel",
      name: "Mr. Daniel Okafor",
      subjects: ["Physics", "Science"],
      active: true,
    },
    {
      id: "t-hannah",
      name: "Ms. Hannah Lin",
      subjects: ["Biology", "Chemistry"],
      active: true,
    },
    {
      id: "t-mateo",
      name: "Mr. Mateo Alvarez",
      subjects: ["History", "Geography"],
      active: true,
    },
    {
      id: "t-sophia",
      name: "Ms. Sophia Patel",
      subjects: ["Computer Science", "Mathematics"],
      active: true,
    },
    {
      id: "t-liam",
      name: "Mr. Liam Gallagher",
      subjects: ["Commerce", "Economics"],
      active: true,
    },
    {
      id: "t-nadia",
      name: "Mrs. Nadia Farouk",
      subjects: ["English", "History"],
      active: true,
    },
    {
      id: "t-kenji",
      name: "Dr. Kenji Takahashi",
      subjects: ["Chemistry", "Science"],
      active: false,
    },
  ]

  const timetables: TimetableEntry[] = [
    // Ms. Elena Brooks (t-elena)
    { id: "tt-1", teacherId: "t-elena", className: "Grade 10 A", subject: "Mathematics", day: "Monday", period: 1 },
    { id: "tt-2", teacherId: "t-elena", className: "Grade 11 Science", subject: "Mathematics", day: "Monday", period: 3 },
    { id: "tt-3", teacherId: "t-elena", className: "Grade 9 A", subject: "Mathematics", day: "Tuesday", period: 2 },
    { id: "tt-4", teacherId: "t-elena", className: "Grade 10 B", subject: "Statistics", day: "Wednesday", period: 1 },
    { id: "tt-5", teacherId: "t-elena", className: "Grade 10 A", subject: "Mathematics", day: "Thursday", period: 4 },
    { id: "tt-6", teacherId: "t-elena", className: "Grade 11 Commerce", subject: "Statistics", day: "Friday", period: 2 },

    // Mr. Marcus Vance (t-marcus)
    { id: "tt-7", teacherId: "t-marcus", className: "Grade 9 B", subject: "Mathematics", day: "Monday", period: 2 },
    { id: "tt-8", teacherId: "t-marcus", className: "Grade 11 Science", subject: "Physics", day: "Tuesday", period: 1 },
    { id: "tt-9", teacherId: "t-marcus", className: "Grade 10 A", subject: "Physics", day: "Wednesday", period: 4 },
    { id: "tt-10", teacherId: "t-marcus", className: "Grade 9 A", subject: "Mathematics", day: "Thursday", period: 1 },
    { id: "tt-11", teacherId: "t-marcus", className: "Grade 10 B", subject: "Mathematics", day: "Friday", period: 3 },

    // Mrs. Priya Nair (t-priya)
    { id: "tt-12", teacherId: "t-priya", className: "Grade 9 A", subject: "English", day: "Monday", period: 2 },
    { id: "tt-13", teacherId: "t-priya", className: "Grade 10 A", subject: "English", day: "Tuesday", period: 3 },
    { id: "tt-14", teacherId: "t-priya", className: "Grade 11 Commerce", subject: "Literature", day: "Wednesday", period: 2 },
    { id: "tt-15", teacherId: "t-priya", className: "Grade 9 B", subject: "English", day: "Thursday", period: 2 },
    { id: "tt-16", teacherId: "t-priya", className: "Grade 10 B", subject: "English", day: "Friday", period: 1 },

    // Mr. Daniel Okafor (t-daniel)
    { id: "tt-17", teacherId: "t-daniel", className: "Grade 10 B", subject: "Science", day: "Monday", period: 4 },
    { id: "tt-18", teacherId: "t-daniel", className: "Grade 9 B", subject: "Science", day: "Tuesday", period: 4 },
    { id: "tt-19", teacherId: "t-daniel", className: "Grade 11 Science", subject: "Physics", day: "Wednesday", period: 3 },
    { id: "tt-20", teacherId: "t-daniel", className: "Grade 10 A", subject: "Science", day: "Friday", period: 4 },

    // Ms. Hannah Lin (t-hannah)
    { id: "tt-21", teacherId: "t-hannah", className: "Grade 11 Science", subject: "Biology", day: "Monday", period: 1 },
    { id: "tt-22", teacherId: "t-hannah", className: "Grade 10 A", subject: "Biology", day: "Tuesday", period: 2 },
    { id: "tt-23", teacherId: "t-hannah", className: "Grade 9 A", subject: "Biology", day: "Thursday", period: 3 },
    { id: "tt-24", teacherId: "t-hannah", className: "Grade 11 Science", subject: "Chemistry", day: "Friday", period: 2 },

    // Mr. Mateo Alvarez (t-mateo)
    { id: "tt-25", teacherId: "t-mateo", className: "Grade 9 B", subject: "History", day: "Monday", period: 3 },
    { id: "tt-26", teacherId: "t-mateo", className: "Grade 10 B", subject: "Geography", day: "Tuesday", period: 1 },
    { id: "tt-27", teacherId: "t-mateo", className: "Grade 9 A", subject: "Geography", day: "Wednesday", period: 5 },
    { id: "tt-28", teacherId: "t-mateo", className: "Grade 10 A", subject: "History", day: "Friday", period: 1 },

    // Ms. Sophia Patel (t-sophia)
    { id: "tt-29", teacherId: "t-sophia", className: "Grade 10 B", subject: "Computer Science", day: "Monday", period: 5 },
    { id: "tt-30", teacherId: "t-sophia", className: "Grade 11 Science", subject: "Computer Science", day: "Tuesday", period: 5 },
    { id: "tt-31", teacherId: "t-sophia", className: "Grade 9 A", subject: "Computer Science", day: "Thursday", period: 5 },
    { id: "tt-32", teacherId: "t-sophia", className: "Grade 10 A", subject: "Computer Science", day: "Friday", period: 5 },

    // Mr. Liam Gallagher (t-liam)
    { id: "tt-33", teacherId: "t-liam", className: "Grade 11 Commerce", subject: "Commerce", day: "Monday", period: 4 },
    { id: "tt-34", teacherId: "t-liam", className: "Grade 11 Commerce", subject: "Economics", day: "Tuesday", period: 3 },
    { id: "tt-35", teacherId: "t-liam", className: "Grade 10 B", subject: "Commerce", day: "Thursday", period: 1 },
    { id: "tt-36", teacherId: "t-liam", className: "Grade 11 Commerce", subject: "Economics", day: "Friday", period: 4 },

    // Mrs. Nadia Farouk (t-nadia)
    { id: "tt-37", teacherId: "t-nadia", className: "Grade 10 B", subject: "English", day: "Monday", period: 3 },
    { id: "tt-38", teacherId: "t-nadia", className: "Grade 9 B", subject: "History", day: "Wednesday", period: 1 },
    { id: "tt-39", teacherId: "t-nadia", className: "Grade 9 B", subject: "English", day: "Friday", period: 3 },

    // Dr. Kenji Takahashi (t-kenji) — pre-seeded sample custom-period deactivation overrides
    { id: "tt-40", teacherId: "t-kenji", className: "Grade 11 Science", subject: "Chemistry", day: "Monday", period: 2 },
    { id: "tt-41", teacherId: "t-kenji", className: "Grade 10 A", subject: "Science", day: "Tuesday", period: 1 },
    { id: "tt-42", teacherId: "t-kenji", className: "Grade 9 B", subject: "Science", day: "Wednesday", period: 2 },
    { id: "tt-43", teacherId: "t-kenji", className: "Grade 11 Science", subject: "Chemistry", day: "Thursday", period: 3 },
  ]

  const deactivations: TeacherDeactivation[] = [
    {
      id: "deact-kenji-month",
      teacherId: "t-kenji",
      periodType: "month",
      startDate: monthBounds.startDate,
      endDate: monthBounds.endDate,
      monthLabel: monthBounds.monthLabel,
      reason: "Research Sabbatical Fellowship (Sample Deactivation)",
      active: true,
      createdAt: `${monthBounds.startDate}T08:00:00Z`,
      reactivatedAt: null,
      overrides: [
        {
          id: "ovr-1",
          deactivationId: "deact-kenji-month",
          timetableEntryId: "tt-40",
          absentTeacherId: "t-kenji",
          substituteTeacherId: "t-hannah",
          day: "Monday",
          period: 2,
          className: "Grade 11 Science",
          subject: "Chemistry",
          startDate: monthBounds.startDate,
          endDate: monthBounds.endDate,
          active: true,
        },
        {
          id: "ovr-2",
          deactivationId: "deact-kenji-month",
          timetableEntryId: "tt-41",
          absentTeacherId: "t-kenji",
          substituteTeacherId: "t-daniel",
          day: "Tuesday",
          period: 1,
          className: "Grade 10 A",
          subject: "Science",
          startDate: monthBounds.startDate,
          endDate: monthBounds.endDate,
          active: true,
        },
        {
          id: "ovr-3",
          deactivationId: "deact-kenji-month",
          timetableEntryId: "tt-42",
          absentTeacherId: "t-kenji",
          substituteTeacherId: "t-sophia",
          day: "Wednesday",
          period: 2,
          className: "Grade 9 B",
          subject: "Science",
          startDate: monthBounds.startDate,
          endDate: monthBounds.endDate,
          active: true,
        },
        {
          id: "ovr-4",
          deactivationId: "deact-kenji-month",
          timetableEntryId: "tt-43",
          absentTeacherId: "t-kenji",
          substituteTeacherId: "t-marcus",
          day: "Thursday",
          period: 3,
          className: "Grade 11 Science",
          subject: "Chemistry",
          startDate: monthBounds.startDate,
          endDate: monthBounds.endDate,
          active: true,
        },
      ],
    },
  ]

  const absences: Absence[] = [
    {
      id: "abs-demo-1",
      teacherId: "t-elena",
      date: today,
      reason: "District Mathematics Moderation Workshop",
      absentPeriods: [1, 2, 3, 4, 5, 6, 7, 8],
    },
    {
      id: "abs-demo-2",
      teacherId: "t-priya",
      date: yesterday,
      reason: "Medical Appointment (Half Day)",
      absentPeriods: [1, 2, 3, 4],
    },
  ]

  const assignments: ReliefAssignment[] = [
    {
      id: "rel-demo-1",
      date: yesterday,
      period: 2,
      className: "Grade 9 A",
      absentTeacherId: "t-priya",
      reliefTeacherId: "t-nadia",
      subject: "English",
    },
  ]

  const unavailabilities: TeacherUnavailability[] = [
    {
      id: "unav-demo-1",
      teacherId: "t-mateo",
      scope: "weekly",
      date: null,
      day: "Wednesday",
      periods: [1, 2],
      reason: "Humanities Department Coordination",
    },
  ]

  const lifetimeCounts: Record<string, number> = {
    "t-elena": 4,
    "t-marcus": 6,
    "t-priya": 5,
    "t-daniel": 3,
    "t-hannah": 5,
    "t-mateo": 2,
    "t-sophia": 4,
    "t-liam": 3,
    "t-nadia": 7,
    "t-kenji": 1,
  }

  return {
    schoolName: "Oakridge Valley High School (Sandbox)",
    academicYear: new Date().getFullYear(),
    grades,
    classes,
    teachers,
    timetables,
    absences,
    assignments,
    unavailabilities,
    deactivations,
    lifetimeCounts,
  }
}