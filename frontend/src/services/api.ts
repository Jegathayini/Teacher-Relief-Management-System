import { supabase } from "../lib/supabase"
import type {
  Absence,
  DeactivationPeriodType,
  ReliefAssignment,
  Teacher,
  TeacherDeactivation,
  TeacherDeactivationOverride,
  TeacherUnavailability,
  TimetableEntry,
} from "../types"

// =====================================================
// AUTHENTICATION, SCHOOL SCOPING & PAGINATION HELPERS
// =====================================================

let cachedSchoolAuth: { userId: string; schoolId: string } | null = null
let schoolIdPromise: Promise<{ userId: string; schoolId: string }> | null = null

supabase.auth.onAuthStateChange((event, session) => {
  if (
    event === "SIGNED_OUT" ||
    !session ||
    (cachedSchoolAuth && cachedSchoolAuth.userId !== session.user.id)
  ) {
    cachedSchoolAuth = null
    schoolIdPromise = null
  }
})

async function getAdminSchoolId(): Promise<string> {
  if (cachedSchoolAuth) {
    return cachedSchoolAuth.schoolId
  }

  const { data: sessionData } = await supabase.auth.getSession()
  const sessionUserId = sessionData.session?.user?.id

  if (schoolIdPromise) {
    const resolved = await schoolIdPromise
    if (!sessionUserId || resolved.userId === sessionUserId) {
      return resolved.schoolId
    }
  }

  schoolIdPromise = (async () => {
    let activeUserId = sessionUserId
    if (!activeUserId) {
      const { data: userData, error: authError } = await supabase.auth.getUser()
      if (authError || !userData.user) {
        cachedSchoolAuth = null
        throw new Error("Please sign in to continue.")
      }
      activeUserId = userData.user.id
    }

    const { data, error } = await supabase
      .from("school_admins")
      .select("school_id")
      .eq("user_id", activeUserId)

    if (error) throw new Error(error.message)
    if (!data || data.length !== 1) {
      throw new Error("Your account must be assigned to exactly one school.")
    }

    const result = {
      userId: activeUserId,
      schoolId: data[0].school_id,
    }
    cachedSchoolAuth = result
    return result
  })()

  try {
    const resolved = await schoolIdPromise
    return resolved.schoolId
  } finally {
    schoolIdPromise = null
  }
}

async function fetchAllPages<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{
    data: T[] | null
    error: { message: string; code?: string } | null
  }>,
  pageSize = 1000
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1)
    if (error) {
      const err = new Error(error.message) as Error & { code?: string }
      err.code = error.code
      throw err
    }
    const batch = data ?? []
    rows.push(...batch)
    if (batch.length < pageSize) break
  }
  return rows
}

export async function fetchSchoolName(): Promise<string> {
  try {
    const schoolId = await getAdminSchoolId()
    const { data, error } = await supabase
      .from("schools")
      .select("name")
      .eq("id", schoolId)
      .maybeSingle()
    if (error || !data?.name) return "School Administration"
    return String(data.name).trim() || "School Administration"
  } catch {
    return "School Administration"
  }
}

// =====================================================
// TEACHER MANAGEMENT - SUPABASE
// =====================================================

function normalizeSubjectsInput(subjects: string[]): string[] {
  const seen = new Set<string>()
  const clean: string[] = []
  for (const raw of subjects) {
    for (const part of raw.split(",")) {
      const trimmed = part.trim()
      if (!trimmed) continue
      const key = trimmed.toLowerCase()
      if (!seen.has(key)) {
        seen.add(key)
        clean.push(trimmed)
      }
    }
  }
  return clean
}

function mapCloudTeacher(row: {
  id: string
  name: string
  subjects: string
  active: number | boolean
}): Teacher {
  return {
    id: row.id,
    name: row.name,
    subjects: row.subjects
      ? row.subjects
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    active: row.active === 1 || row.active === true,
  }
}

export async function fetchTeachers(): Promise<Teacher[]> {
  return fetchCloudTeachers()
}

export async function fetchCloudTeachers(): Promise<Teacher[]> {
  const schoolId = await getAdminSchoolId()
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("teachers")
      .select("id, name, subjects, active")
      .eq("school_id", schoolId)
      .order("name")
      .order("id")
      .range(from, to)
  )
  return rows.map(mapCloudTeacher)
}

export async function createCloudTeacher(
  name: string,
  subjects: string[]
): Promise<Teacher> {
  const schoolId = await getAdminSchoolId()
  if (!name.trim()) {
    throw new Error("Teacher name is required.")
  }
  const cleanSubjects = normalizeSubjectsInput(subjects)
  if (cleanSubjects.length === 0) {
    throw new Error("At least one subject is required.")
  }
  const { data, error } = await supabase
    .from("teachers")
    .insert({
      id: crypto.randomUUID(),
      school_id: schoolId,
      name: name.trim(),
      subjects: cleanSubjects.join(","),
      active: 1,
    })
    .select("id, name, subjects, active")
    .single()
  if (error) throw new Error(error.message)
  return mapCloudTeacher(data)
}

export async function updateCloudTeacher(
  teacherId: string,
  name: string,
  subjects: string[]
): Promise<Teacher> {
  const schoolId = await getAdminSchoolId()
  if (!name.trim()) {
    throw new Error("Teacher name is required.")
  }
  const cleanSubjects = normalizeSubjectsInput(subjects)
  if (cleanSubjects.length === 0) {
    throw new Error("At least one subject is required.")
  }
  const { data, error } = await supabase
    .from("teachers")
    .update({
      name: name.trim(),
      subjects: cleanSubjects.join(","),
    })
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .select("id, name, subjects, active")
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error("Teacher not found or access denied.")
  return mapCloudTeacher(data)
}

export async function updateCloudTeacherStatus(
  teacherId: string,
  active: boolean
): Promise<Teacher> {
  const schoolId = await getAdminSchoolId()
  const { data, error } = await supabase
    .from("teachers")
    .update({ active: active ? 1 : 0 })
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .select("id, name, subjects, active")
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error("Teacher not found or access denied.")
  return mapCloudTeacher(data)
}

export async function deleteCloudTeacher(teacherId: string): Promise<void> {
  const schoolId = await getAdminSchoolId()
  const { data, error } = await supabase
    .from("teachers")
    .delete()
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .select("id")
  if (error) {
    if (error.code === "23503") {
      throw new Error(
        "Cannot delete this teacher because they have timetable, absence, or relief records. Deactivate them instead to preserve history."
      )
    }
    throw new Error(error.message)
  }
  if (!data?.length) {
    throw new Error("Teacher not found or access denied.")
  }
}

// =====================================================
// CUSTOM-PERIOD DEACTIVATION & OVERRIDE WORKFLOW - SUPABASE
// =====================================================

type DeactivationRow = {
  id: string
  teacher_id: string
  period_type: DeactivationPeriodType
  start_date: string
  end_date: string
  month_label: string | null
  reason: string | null
  active: boolean
  created_at: string
  reactivated_at: string | null
}

type DeactivationOverrideRow = {
  id: string
  deactivation_id: string
  timetable_entry_id: string
  absent_teacher_id: string
  substitute_teacher_id: string
  day: string
  period: number
  class_name: string
  subject: string
  start_date: string
  end_date: string
  active: boolean
}

function isMissingDeactivationTableError(error: {
  code?: string
  message: string
}): boolean {
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.message.includes("teacher_deactivations") ||
    error.message.includes("teacher_deactivation_overrides")
  )
}

export async function fetchTeacherDeactivations(): Promise<
  TeacherDeactivation[]
> {
  const schoolId = await getAdminSchoolId()
  try {
    const [deactivationRows, overrideRows] = await Promise.all([
      fetchAllPages<DeactivationRow>((from, to) =>
        supabase
          .from("teacher_deactivations")
          .select(
            "id, teacher_id, period_type, start_date, end_date, month_label, reason, active, created_at, reactivated_at"
          )
          .eq("school_id", schoolId)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to)
      ),
      fetchAllPages<DeactivationOverrideRow>((from, to) =>
        supabase
          .from("teacher_deactivation_overrides")
          .select(
            "id, deactivation_id, timetable_entry_id, absent_teacher_id, substitute_teacher_id, day, period, class_name, subject, start_date, end_date, active"
          )
          .eq("school_id", schoolId)
          .order("day")
          .order("period")
          .order("id")
          .range(from, to)
      ),
    ])

    const overridesByDeactivation = new Map<
      string,
      TeacherDeactivationOverride[]
    >()
    for (const row of overrideRows) {
      const mapped: TeacherDeactivationOverride = {
        id: row.id,
        deactivationId: row.deactivation_id,
        timetableEntryId: row.timetable_entry_id,
        absentTeacherId: row.absent_teacher_id,
        substituteTeacherId: row.substitute_teacher_id,
        day: row.day,
        period: row.period,
        className: row.class_name,
        subject: row.subject,
        startDate: row.start_date,
        endDate: row.end_date,
        active: row.active,
      }
      const list = overridesByDeactivation.get(row.deactivation_id) ?? []
      list.push(mapped)
      overridesByDeactivation.set(row.deactivation_id, list)
    }

    return deactivationRows.map((row) => ({
      id: row.id,
      teacherId: row.teacher_id,
      periodType: row.period_type,
      startDate: row.start_date,
      endDate: row.end_date,
      monthLabel: row.month_label ?? "",
      reason: row.reason ?? "",
      active: row.active,
      createdAt: row.created_at,
      reactivatedAt: row.reactivated_at,
      overrides: overridesByDeactivation.get(row.id) ?? [],
    }))
  } catch (err) {
    const typedErr = err as { code?: string; message: string }
    if (isMissingDeactivationTableError(typedErr)) {
      console.warn(
        "teacher_deactivations table not found; run backend/cloud_setup.sql to enable custom-period deactivation overrides."
      )
      return []
    }
    throw new Error(`Failed to load teacher deactivations: ${typedErr.message}`)
  }
}

export async function deactivateTeacherWithOverrides(input: {
  teacherId: string
  periodType: DeactivationPeriodType
  startDate: string
  endDate: string
  monthLabel: string
  reason: string
  overrides: Array<{ timetableEntryId: string; substituteTeacherId: string }>
}): Promise<string> {
  const { data, error } = await supabase.rpc(
    "deactivate_teacher_with_overrides",
    {
      p_teacher_id: input.teacherId,
      p_period_type: input.periodType,
      p_start_date: input.startDate,
      p_end_date: input.endDate,
      p_month_label: input.monthLabel.trim(),
      p_reason: input.reason.trim(),
      p_overrides: input.overrides,
    }
  )
  if (error) {
    throw new Error(`Failed to deactivate teacher: ${error.message}`)
  }
  return String(data)
}

export async function reactivateTeacherWithRestore(
  teacherId: string
): Promise<void> {
  const { error } = await supabase.rpc("reactivate_teacher_with_restore", {
    p_teacher_id: teacherId,
  })
  if (error) {
    throw new Error(`Failed to reactivate teacher: ${error.message}`)
  }
}

// =====================================================
// PERIOD-LEVEL TEACHER UNAVAILABILITY - SUPABASE
// =====================================================

type UnavailabilityRow = {
  id: string
  teacher_id: string
  scope: "date" | "weekly"
  date: string | null
  day: string | null
  periods: number[]
  reason: string | null
}

function mapUnavailability(row: UnavailabilityRow): TeacherUnavailability {
  return {
    id: row.id,
    teacherId: row.teacher_id,
    scope: row.scope,
    date: row.date,
    day: row.day,
    periods: Array.isArray(row.periods) ? row.periods : [],
    reason: row.reason ?? "",
  }
}

function isMissingUnavailabilityTableError(error: {
  code?: string
  message: string
}): boolean {
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.message.includes("teacher_unavailability")
  )
}

export async function fetchTeacherUnavailabilities(): Promise<
  TeacherUnavailability[]
> {
  const schoolId = await getAdminSchoolId()
  try {
    const rows = await fetchAllPages<UnavailabilityRow>((from, to) =>
      supabase
        .from("teacher_unavailability")
        .select("id, teacher_id, scope, date, day, periods, reason")
        .eq("school_id", schoolId)
        .order("date", { ascending: false, nullsFirst: false })
        .order("day", { ascending: true, nullsFirst: false })
        .order("id")
        .range(from, to)
    )
    return rows.map(mapUnavailability)
  } catch (err) {
    const typedErr = err as { code?: string; message: string }
    if (isMissingUnavailabilityTableError(typedErr)) {
      console.warn(
        "teacher_unavailability table not found; run the latest SQL migration to enable period-level unavailability."
      )
      return []
    }
    throw new Error(
      `Failed to load teacher unavailability: ${typedErr.message}`
    )
  }
}

export async function createTeacherUnavailability(
  input: Omit<TeacherUnavailability, "id">
): Promise<TeacherUnavailability> {
  const schoolId = await getAdminSchoolId()
  if (!input.teacherId) {
    throw new Error("Please select a teacher.")
  }
  if (input.periods.length === 0) {
    throw new Error("Select at least one period.")
  }
  if (input.scope === "date" && !input.date) {
    throw new Error("Select a date for date-specific unavailability.")
  }
  if (input.scope === "weekly" && !input.day) {
    throw new Error("Select a day for weekly unavailability.")
  }
  const normalizedPeriods = [...new Set(input.periods)].sort((a, b) => a - b)
  const { data, error } = await supabase
    .from("teacher_unavailability")
    .insert({
      id: crypto.randomUUID(),
      school_id: schoolId,
      teacher_id: input.teacherId,
      scope: input.scope,
      date: input.scope === "date" ? input.date : null,
      day: input.scope === "weekly" ? input.day : null,
      periods: normalizedPeriods,
      reason: input.reason.trim(),
    })
    .select("id, teacher_id, scope, date, day, periods, reason")
    .single()
  if (error) {
    if (isMissingUnavailabilityTableError(error)) {
      throw new Error(
        "Database table 'teacher_unavailability' is missing. Apply the SQL migration first."
      )
    }
    throw new Error(`Failed to save unavailability: ${error.message}`)
  }
  return mapUnavailability(data as UnavailabilityRow)
}

export async function deleteTeacherUnavailability(id: string): Promise<void> {
  const schoolId = await getAdminSchoolId()
  const { data, error } = await supabase
    .from("teacher_unavailability")
    .delete()
    .eq("id", id)
    .eq("school_id", schoolId)
    .select("id")
  if (error) {
    throw new Error(`Failed to remove unavailability: ${error.message}`)
  }
  if (!data?.length) {
    throw new Error("Unavailability record not found or access denied.")
  }
}

// =====================================================
// GRADES AND CLASSES - SUPABASE
// =====================================================

export interface CloudGrade {
  id: string
  name: string
}

export interface CloudSchoolClass {
  id: string
  grade_id: string
  section: string
}

export interface CloudSchoolConfiguration {
  grades: CloudGrade[]
  classes: CloudSchoolClass[]
}

export type SchoolGrade = {
  id: string
  name: string
}

export type SchoolClass = {
  id: string
  gradeId: string
  section: string
  name: string
}

export type SchoolConfiguration = {
  grades: SchoolGrade[]
  classes: SchoolClass[]
}

export async function fetchCloudConfiguration(): Promise<CloudSchoolConfiguration> {
  const schoolId = await getAdminSchoolId()
  const [grades, classes] = await Promise.all([
    fetchAllPages<CloudGrade>((from, to) =>
      supabase
        .from("grades")
        .select("id, name")
        .eq("school_id", schoolId)
        .order("name")
        .order("id")
        .range(from, to)
    ),
    fetchAllPages<CloudSchoolClass>((from, to) =>
      supabase
        .from("school_classes")
        .select("id, grade_id, section")
        .eq("school_id", schoolId)
        .order("section")
        .order("id")
        .range(from, to)
    ),
  ])
  return { grades, classes }
}

export async function fetchSchoolConfiguration(): Promise<SchoolConfiguration> {
  const configuration = await fetchCloudConfiguration()
  return {
    grades: configuration.grades,
    classes: configuration.classes.map((c) => ({
      id: c.id,
      gradeId: c.grade_id,
      section: c.section,
      name: `${
        configuration.grades.find((g) => g.id === c.grade_id)?.name ?? "Grade"
      } ${c.section}`,
    })),
  }
}

export async function createCloudGrade(name: string): Promise<CloudGrade> {
  const schoolId = await getAdminSchoolId()
  if (!name.trim()) {
    throw new Error("Grade name is required.")
  }
  const { data, error } = await supabase
    .from("grades")
    .insert({
      id: crypto.randomUUID(),
      school_id: schoolId,
      name: name.trim(),
    })
    .select("id, name")
    .single()
  if (error) throw new Error(error.message)
  return data
}

export const createGrade = createCloudGrade

export async function createCloudClass(
  gradeId: string,
  section: string
): Promise<CloudSchoolClass> {
  const schoolId = await getAdminSchoolId()
  if (!section.trim()) {
    throw new Error("Class section is required.")
  }
  const { data: grade, error: gradeError } = await supabase
    .from("grades")
    .select("id")
    .eq("id", gradeId)
    .eq("school_id", schoolId)
    .maybeSingle()
  if (gradeError) throw new Error(gradeError.message)
  if (!grade) {
    throw new Error("Grade not found in your school.")
  }
  const { data, error } = await supabase
    .from("school_classes")
    .insert({
      id: crypto.randomUUID(),
      school_id: schoolId,
      grade_id: gradeId,
      section: section.trim(),
    })
    .select("id, grade_id, section")
    .single()
  if (error) throw new Error(error.message)
  return data
}

export async function createSchoolClass(
  gradeId: string,
  section: string
): Promise<SchoolClass> {
  const result = await createCloudClass(gradeId, section)
  const configuration = await fetchCloudConfiguration()
  const gradeName =
    configuration.grades.find((g) => g.id === gradeId)?.name ?? "Grade"
  return {
    id: result.id,
    gradeId: result.grade_id,
    section: result.section,
    name: `${gradeName} ${result.section}`,
  }
}

export async function deleteCloudClass(
  classId: string
): Promise<{ message: string }> {
  const schoolId = await getAdminSchoolId()
  const { data, error } = await supabase
    .from("school_classes")
    .delete()
    .eq("id", classId)
    .eq("school_id", schoolId)
    .select("id")
  if (error) throw new Error(error.message)
  if (!data?.length) {
    throw new Error("Class not found or access denied.")
  }
  return { message: "Class deleted successfully." }
}

export const deleteSchoolClass = deleteCloudClass

export async function deleteCloudGrade(
  gradeId: string
): Promise<{ message: string }> {
  const schoolId = await getAdminSchoolId()
  const { count, error: countError } = await supabase
    .from("school_classes")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .eq("grade_id", gradeId)
  if (countError) throw new Error(countError.message)
  if ((count ?? 0) > 0) {
    throw new Error("Cannot delete this grade while it contains classes.")
  }
  const { data, error } = await supabase
    .from("grades")
    .delete()
    .eq("id", gradeId)
    .eq("school_id", schoolId)
    .select("id")
  if (error) throw new Error(error.message)
  if (!data?.length) {
    throw new Error("Grade not found or access denied.")
  }
  return { message: "Grade deleted successfully." }
}

export const deleteGrade = deleteCloudGrade

// =====================================================
// TIMETABLES - SUPABASE
// =====================================================

function requireResult<T>(
  data: T | null,
  error: { message: string } | null,
  label: string
): T {
  if (error) throw new Error(`${label}: ${error.message}`)
  if (data === null) throw new Error(`${label}: no data returned.`)
  return data
}

export async function fetchTimetables(): Promise<TimetableEntry[]> {
  const schoolId = await getAdminSchoolId()
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("timetables")
      .select("id, teacher_id, class_name, subject, day, period")
      .eq("school_id", schoolId)
      .order("day")
      .order("period")
      .order("id")
      .range(from, to)
  )
  return rows.map((r) => ({
    id: r.id,
    teacherId: r.teacher_id,
    className: r.class_name,
    subject: r.subject,
    day: r.day,
    period: r.period,
  }))
}

export async function createTimetable(
  entry: Omit<TimetableEntry, "id">
): Promise<TimetableEntry> {
  const { data, error } = await supabase.rpc("create_school_timetable", {
    p_teacher_id: entry.teacherId,
    p_class_name: entry.className.trim(),
    p_subject: entry.subject.trim(),
    p_day: entry.day,
    p_period: entry.period,
  })
  const raw = requireResult<Record<string, unknown>>(
    data as Record<string, unknown> | null,
    error,
    "Failed to create timetable"
  )
  return {
    id: String(raw.id),
    teacherId: String(raw.teacherId ?? raw.teacher_id ?? entry.teacherId),
    className: String(raw.className ?? raw.class_name ?? entry.className),
    subject: String(raw.subject ?? entry.subject),
    day: String(raw.day ?? entry.day),
    period: Number(raw.period ?? entry.period),
  }
}

export async function deleteTimetable(id: string): Promise<void> {
  const { error } = await supabase.rpc("delete_school_timetable", {
    p_timetable_id: id,
  })
  if (error) throw new Error(error.message)
}

// =====================================================
// TIMETABLE PROGRESS - SUPABASE
// =====================================================

export type TimetableProgress = {
  day: string
  period: number
  status: "FREE" | "LESSON"
}

export async function saveFreePeriod(
  teacherId: string,
  day: string,
  period: number
): Promise<unknown> {
  const { data, error } = await supabase.rpc("save_school_free_period", {
    p_teacher_id: teacherId,
    p_day: day,
    p_period: period,
  })
  return requireResult(data, error, "Failed to save free period")
}

export async function fetchTimetableProgress(
  teacherId: string
): Promise<TimetableProgress[]> {
  const schoolId = await getAdminSchoolId()
  const rows = await fetchAllPages<TimetableProgress>((from, to) =>
    supabase
      .from("timetable_progress")
      .select("day, period, status")
      .eq("school_id", schoolId)
      .eq("teacher_id", teacherId)
      .order("day")
      .order("period")
      .range(from, to)
  )
  return rows
}

// =====================================================
// ABSENCES - SUPABASE
// =====================================================

export async function fetchAbsences(): Promise<Absence[]> {
  const schoolId = await getAdminSchoolId()
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("absences")
      .select("id, teacher_id, date, reason, absent_periods")
      .eq("school_id", schoolId)
      .order("date", { ascending: false })
      .order("id")
      .range(from, to)
  )
  return rows.map((row) => ({
    id: row.id,
    teacherId: row.teacher_id,
    date: row.date,
    reason: row.reason ?? "",
    absentPeriods: row.absent_periods ?? [1, 2, 3, 4, 5, 6, 7, 8],
  }))
}

export async function fetchAbsencesByDate(date: string): Promise<Absence[]> {
  const schoolId = await getAdminSchoolId()
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("absences")
      .select("id, teacher_id, date, reason, absent_periods")
      .eq("school_id", schoolId)
      .eq("date", date)
      .order("id")
      .range(from, to)
  )
  return rows.map((row) => ({
    id: row.id,
    teacherId: row.teacher_id,
    date: row.date,
    reason: row.reason ?? "",
    absentPeriods: row.absent_periods ?? [1, 2, 3, 4, 5, 6, 7, 8],
  }))
}

export async function createAbsence(
  absence: Omit<Absence, "id">
): Promise<Absence> {
  const { data, error } = await supabase.rpc("create_school_absence", {
    p_teacher_id: absence.teacherId,
    p_date: absence.date,
    p_reason: absence.reason ?? "",
    p_absent_periods: absence.absentPeriods,
  })
  if (error) {
    throw new Error(`Failed to create absence: ${error.message}`)
  }
  if (!data) {
    throw new Error("No absence record returned from Supabase.")
  }
  const raw = data as Record<string, unknown>
  return {
    id: String(raw.id),
    teacherId: String(raw.teacherId ?? raw.teacher_id ?? absence.teacherId),
    date: String(raw.date ?? absence.date),
    reason: String(raw.reason ?? ""),
    absentPeriods:
      (raw.absentPeriods as number[] | undefined) ??
      (raw.absent_periods as number[] | undefined) ??
      absence.absentPeriods,
  }
}

export async function deleteAbsence(id: string): Promise<void> {
  const { error } = await supabase.rpc("delete_school_absence", {
    p_absence_id: id,
  })
  if (error) throw new Error(error.message)
}

// =====================================================
// RELIEF ASSIGNMENTS - SUPABASE
// =====================================================

export async function fetchReliefAssignments(): Promise<ReliefAssignment[]> {
  const schoolId = await getAdminSchoolId()
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("relief_assignments")
      .select(
        "id, date, period, class_name, absent_teacher_id, relief_teacher_id, subject"
      )
      .eq("school_id", schoolId)
      .order("date", { ascending: false })
      .order("period")
      .order("class_name")
      .order("id")
      .range(from, to)
  )
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    period: r.period,
    className: r.class_name,
    absentTeacherId: r.absent_teacher_id,
    reliefTeacherId: r.relief_teacher_id,
    subject: r.subject,
  }))
}

export async function fetchReliefAssignmentsByDate(
  date: string
): Promise<ReliefAssignment[]> {
  const schoolId = await getAdminSchoolId()
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("relief_assignments")
      .select(
        "id, date, period, class_name, absent_teacher_id, relief_teacher_id, subject"
      )
      .eq("school_id", schoolId)
      .eq("date", date)
      .order("period")
      .order("class_name")
      .order("id")
      .range(from, to)
  )
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    period: r.period,
    className: r.class_name,
    absentTeacherId: r.absent_teacher_id,
    reliefTeacherId: r.relief_teacher_id,
    subject: r.subject,
  }))
}

export async function createReliefAssignment(
  assignment: Omit<ReliefAssignment, "id">
): Promise<ReliefAssignment> {
  const { data, error } = await supabase.rpc("create_relief_assignment", {
    p_date: assignment.date,
    p_period: assignment.period,
    p_class_name: assignment.className.trim(),
    p_absent_teacher_id: assignment.absentTeacherId,
    p_relief_teacher_id: assignment.reliefTeacherId,
    p_subject: assignment.subject.trim(),
  })
  const raw = requireResult<Record<string, unknown>>(
    data as Record<string, unknown> | null,
    error,
    "Failed to create relief assignment"
  )
  return {
    id: String(raw.id),
    date: String(raw.date ?? assignment.date),
    period: Number(raw.period ?? assignment.period),
    className: String(raw.className ?? raw.class_name ?? assignment.className),
    absentTeacherId: String(
      raw.absentTeacherId ?? raw.absent_teacher_id ?? assignment.absentTeacherId
    ),
    reliefTeacherId: String(
      raw.reliefTeacherId ?? raw.relief_teacher_id ?? assignment.reliefTeacherId
    ),
    subject: String(raw.subject ?? assignment.subject),
  }
}

export async function deleteReliefAssignment(
  assignmentId: string
): Promise<void> {
  const { error } = await supabase.rpc("delete_relief_assignment", {
    p_assignment_id: assignmentId,
  })
  if (error) throw new Error(error.message)
}

// =====================================================
// ACADEMIC YEAR - SUPABASE
// =====================================================

export type AcademicYearStatus = {
  year: number
  startDate: string
  timetableCount: number
  progressCount: number
  archivedYears: number
}

export async function fetchAcademicYear(): Promise<AcademicYearStatus> {
  return fetchCloudAcademicYear()
}

export async function fetchCloudAcademicYear(): Promise<AcademicYearStatus> {
  const schoolId = await getAdminSchoolId()
  const { data, error } = await supabase.rpc("get_school_academic_year")
  const status = requireResult(
    data as Omit<AcademicYearStatus, "archivedYears"> | null,
    error,
    "Failed to load academic year"
  )
  const archivedYears = new Set<number>()
  const pageSize = 500
  for (let from = 0; ; from += pageSize) {
    const { data: archives, error: archiveError } = await supabase
      .from("timetable_archives")
      .select("academic_year")
      .eq("school_id", schoolId)
      .order("academic_year")
      .range(from, from + pageSize - 1)
    if (archiveError) throw new Error(archiveError.message)
    for (const item of archives ?? []) archivedYears.add(item.academic_year)
    if ((archives?.length ?? 0) < pageSize) break
  }
  return { ...status, archivedYears: archivedYears.size }
}

export async function rolloverAcademicYear(
  newYear: number,
  startDate: string,
  confirmation: string
): Promise<void> {
  const { error } = await supabase.rpc("rollover_school_academic_year", {
    p_new_year: newYear,
    p_start_date: startDate,
    p_confirmation: confirmation,
  })
  if (error) throw new Error(error.message)
}

// =====================================================
// DASHBOARD & COUNTS - SUPABASE
// =====================================================

export type CloudDashboardStats = {
  absentTeachers: number
  reliefAssigned: number
  pendingRelief: number
}

export async function fetchCloudDashboardStats(
  date: string
): Promise<CloudDashboardStats> {
  const { data, error } = await supabase.rpc("get_school_dashboard", {
    p_date: date,
  })
  return requireResult(
    data as CloudDashboardStats | null,
    error,
    "Could not load daily statistics"
  )
}

export async function fetchSchoolReliefCounts(): Promise<
  Record<string, number>
> {
  const { data, error } = await supabase.rpc("get_school_relief_counts")
  if (error) throw new Error(error.message)
  const counts: Record<string, number> = {}
  for (const row of (data ?? []) as Array<{
    teacherId?: string
    teacher_id?: string
    totalReliefs?: number
    total_reliefs?: number
  }>) {
    const id = row.teacherId ?? row.teacher_id
    const total = row.totalReliefs ?? row.total_reliefs ?? 0
    if (id) {
      counts[id] = Number(total)
    }
  }
  return counts
}

export async function replaceReliefAssignment(
  assignmentId: string,
  newReliefTeacherId: string
): Promise<void> {
  const { data, error } = await supabase.rpc("replace_relief_assignment", {
    p_assignment_id: assignmentId,
    p_new_relief_teacher_id: newReliefTeacherId,
  })
  if (error) {
    throw new Error(`Failed to replace relief teacher: ${error.message}`)
  }
  if (data === null || data === undefined) {
    throw new Error("Supabase did not confirm the relief replacement.")
  }
}