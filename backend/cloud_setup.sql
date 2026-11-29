-- Run once in Supabase SQL Editor after reviewing school records.
-- Safe and idempotent: creates missing academic year defaults,
-- teacher_unavailability schema + RLS, and school-scoped indexes.

-- 1. Initialize missing academic year state for existing schools (2026).
-- Does not overwrite existing academic year data.
INSERT INTO public.academic_year_state (school_id, year, start_date)
SELECT s.id, 2026, '2026-01-01'
FROM public.schools AS s
WHERE NOT EXISTS (
  SELECT 1 FROM public.academic_year_state AS a WHERE a.school_id = s.id
);

-- 2. Period-level teacher unavailability table (date-specific or weekly recurring).
CREATE TABLE IF NOT EXISTS public.teacher_unavailability (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  teacher_id text NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('date', 'weekly')),
  date date NULL,
  day text NULL CHECK (day IS NULL OR day IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday')),
  periods integer[] NOT NULL CHECK (
    cardinality(periods) > 0
    AND periods <@ ARRAY[1, 2, 3, 4, 5, 6, 7, 8]
  ),
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teacher_unavailability_scope_fields_check CHECK (
    (scope = 'date' AND date IS NOT NULL AND day IS NULL)
    OR
    (scope = 'weekly' AND day IS NOT NULL AND date IS NULL)
  )
);

ALTER TABLE public.teacher_unavailability ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "School admins manage teacher unavailability" ON public.teacher_unavailability;
CREATE POLICY "School admins manage teacher unavailability"
ON public.teacher_unavailability
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.school_admins AS sa
    WHERE sa.school_id = teacher_unavailability.school_id
      AND sa.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.school_admins AS sa
    WHERE sa.school_id = teacher_unavailability.school_id
      AND sa.user_id = auth.uid()
  )
);

-- 3. Required school-scoped lookup indexes (idempotent).
CREATE INDEX IF NOT EXISTS idx_reliefms_timetable_school_day
  ON public.timetables(school_id, day, period);

CREATE INDEX IF NOT EXISTS idx_reliefms_absences_school_date
  ON public.absences(school_id, date);

CREATE INDEX IF NOT EXISTS idx_reliefms_relief_school_date
  ON public.relief_assignments(school_id, date, period);

CREATE INDEX IF NOT EXISTS idx_reliefms_progress_school_teacher
  ON public.timetable_progress(school_id, teacher_id);

CREATE INDEX IF NOT EXISTS idx_reliefms_unavailability_school_teacher
  ON public.teacher_unavailability(school_id, teacher_id);

-- 4. Prevent concurrent double-booking of the same relief teacher in the same period.
-- Note: If existing test data contains duplicate relief assignments for the same
-- (school_id, date, period, relief_teacher_id), clean those duplicates before running this index.
CREATE UNIQUE INDEX IF NOT EXISTS idx_reliefms_unique_relief_teacher_slot
  ON public.relief_assignments(school_id, date, period, relief_teacher_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reliefms_unique_relief_lesson_slot
  ON public.relief_assignments(school_id, date, period, class_name, absent_teacher_id);