-- Run once in Supabase SQL Editor after reviewing school records.
-- Safe and idempotent: creates missing academic year defaults,
-- teacher_unavailability schema + RLS, custom-period deactivation tables + RPCs,
-- and school-scoped indexes.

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

-- 3. Custom-period teacher deactivations and temporary timetable overrides.
CREATE TABLE IF NOT EXISTS public.teacher_deactivations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  teacher_id text NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  period_type text NOT NULL CHECK (period_type IN ('date_range', 'month', 'annual')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  month_label text NOT NULL DEFAULT '',
  reason text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  reactivated_at timestamptz NULL,
  CONSTRAINT teacher_deactivations_date_order_check CHECK (start_date <= end_date)
);

CREATE TABLE IF NOT EXISTS public.teacher_deactivation_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  deactivation_id uuid NOT NULL REFERENCES public.teacher_deactivations(id) ON DELETE CASCADE,
  timetable_entry_id text NOT NULL REFERENCES public.timetables(id) ON DELETE CASCADE,
  absent_teacher_id text NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  substitute_teacher_id text NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  day text NOT NULL CHECK (day IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday')),
  period integer NOT NULL CHECK (period BETWEEN 1 AND 8),
  class_name text NOT NULL,
  subject text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teacher_deactivation_overrides_date_order_check CHECK (start_date <= end_date),
  CONSTRAINT teacher_deactivation_overrides_different_teachers_check CHECK (
    absent_teacher_id <> substitute_teacher_id
  )
);

ALTER TABLE public.teacher_deactivations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_deactivation_overrides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "School admins manage teacher deactivations" ON public.teacher_deactivations;
CREATE POLICY "School admins manage teacher deactivations"
ON public.teacher_deactivations
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.school_admins AS sa
    WHERE sa.school_id = teacher_deactivations.school_id
      AND sa.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.school_admins AS sa
    WHERE sa.school_id = teacher_deactivations.school_id
      AND sa.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "School admins manage teacher deactivation overrides" ON public.teacher_deactivation_overrides;
CREATE POLICY "School admins manage teacher deactivation overrides"
ON public.teacher_deactivation_overrides
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.school_admins AS sa
    WHERE sa.school_id = teacher_deactivation_overrides.school_id
      AND sa.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.school_admins AS sa
    WHERE sa.school_id = teacher_deactivation_overrides.school_id
      AND sa.user_id = auth.uid()
  )
);

-- 4. Atomic transactional RPCs for custom-period deactivation & reactivation restore.
CREATE OR REPLACE FUNCTION public.deactivate_teacher_with_overrides(
  p_teacher_id text,
  p_period_type text,
  p_start_date date,
  p_end_date date,
  p_month_label text DEFAULT '',
  p_reason text DEFAULT '',
  p_overrides jsonb DEFAULT '[]'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id uuid;
  v_deactivation_id uuid;
  v_item jsonb;
  v_entry public.timetables%ROWTYPE;
  v_sub_id text;
  v_sub_active integer;
  v_seen_sub_slots text[] := ARRAY[]::text[];
  v_slot_key text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT t.school_id
  INTO v_school_id
  FROM public.teachers AS t
  WHERE t.id = p_teacher_id;

  IF v_school_id IS NULL THEN
    RAISE EXCEPTION 'Teacher not found.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.school_admins AS sa
    WHERE sa.school_id = v_school_id
      AND sa.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Access denied for this school.';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL OR p_start_date > p_end_date THEN
    RAISE EXCEPTION 'Invalid deactivation date range.';
  END IF;

  IF p_period_type NOT IN ('date_range', 'month', 'annual') THEN
    RAISE EXCEPTION 'Invalid deactivation period type.';
  END IF;

  -- Close any stale active deactivation rows for this teacher cleanly.
  UPDATE public.teacher_deactivations
  SET active = false,
      reactivated_at = COALESCE(reactivated_at, now())
  WHERE school_id = v_school_id
    AND teacher_id = p_teacher_id
    AND active = true;

  UPDATE public.teacher_deactivation_overrides
  SET active = false
  WHERE school_id = v_school_id
    AND absent_teacher_id = p_teacher_id
    AND active = true;

  INSERT INTO public.teacher_deactivations (
    school_id,
    teacher_id,
    period_type,
    start_date,
    end_date,
    month_label,
    reason,
    active
  )
  VALUES (
    v_school_id,
    p_teacher_id,
    p_period_type,
    p_start_date,
    p_end_date,
    COALESCE(trim(p_month_label), ''),
    COALESCE(trim(p_reason), ''),
    true
  )
  RETURNING id INTO v_deactivation_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_overrides, '[]'::jsonb))
  LOOP
    SELECT *
    INTO v_entry
    FROM public.timetables
    WHERE id = v_item->>'timetableEntryId'
      AND school_id = v_school_id
      AND teacher_id = p_teacher_id;

    IF v_entry.id IS NULL THEN
      RAISE EXCEPTION 'Invalid timetable entry reference for teacher deactivation.';
    END IF;

    v_sub_id := v_item->>'substituteTeacherId';
    IF v_sub_id IS NULL OR v_sub_id = '' OR v_sub_id = p_teacher_id THEN
      RAISE EXCEPTION 'Each affected period must have a valid active substitute teacher.';
    END IF;

    SELECT t.active
    INTO v_sub_active
    FROM public.teachers AS t
    WHERE t.id = v_sub_id
      AND t.school_id = v_school_id;

    IF COALESCE(v_sub_active, 0) <> 1 THEN
      RAISE EXCEPTION 'Selected substitute teacher must be active in this school.';
    END IF;

    v_slot_key := v_sub_id || ':' || lower(trim(v_entry.day)) || ':' || v_entry.period::text;
    IF v_slot_key = ANY(v_seen_sub_slots) THEN
      RAISE EXCEPTION 'Substitute teacher double-booked for % Period %.', v_entry.day, v_entry.period;
    END IF;
    v_seen_sub_slots := array_append(v_seen_sub_slots, v_slot_key);

    IF EXISTS (
      SELECT 1
      FROM public.timetables AS tt
      WHERE tt.school_id = v_school_id
        AND tt.teacher_id = v_sub_id
        AND lower(trim(tt.day)) = lower(trim(v_entry.day))
        AND tt.period = v_entry.period
    ) THEN
      RAISE EXCEPTION 'Substitute teacher already has a regular class on % Period %.', v_entry.day, v_entry.period;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.teacher_deactivation_overrides AS ovr
      WHERE ovr.school_id = v_school_id
        AND ovr.active = true
        AND ovr.substitute_teacher_id = v_sub_id
        AND lower(trim(ovr.day)) = lower(trim(v_entry.day))
        AND ovr.period = v_entry.period
        AND ovr.start_date <= p_end_date
        AND p_start_date <= ovr.end_date
    ) THEN
      RAISE EXCEPTION 'Substitute teacher already covers another deactivation override on % Period %.', v_entry.day, v_entry.period;
    END IF;

    INSERT INTO public.teacher_deactivation_overrides (
      school_id,
      deactivation_id,
      timetable_entry_id,
      absent_teacher_id,
      substitute_teacher_id,
      day,
      period,
      class_name,
      subject,
      start_date,
      end_date,
      active
    )
    VALUES (
      v_school_id,
      v_deactivation_id,
      v_entry.id,
      p_teacher_id,
      v_sub_id,
      v_entry.day,
      v_entry.period,
      v_entry.class_name,
      v_entry.subject,
      p_start_date,
      p_end_date,
      true
    );
  END LOOP;

  UPDATE public.teachers
  SET active = 0
  WHERE id = p_teacher_id
    AND school_id = v_school_id;

  RETURN v_deactivation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reactivate_teacher_with_restore(
  p_teacher_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT t.school_id
  INTO v_school_id
  FROM public.teachers AS t
  WHERE t.id = p_teacher_id;

  IF v_school_id IS NULL THEN
    RAISE EXCEPTION 'Teacher not found.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.school_admins AS sa
    WHERE sa.school_id = v_school_id
      AND sa.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Access denied for this school.';
  END IF;

  UPDATE public.teachers
  SET active = 1
  WHERE id = p_teacher_id
    AND school_id = v_school_id;

  UPDATE public.teacher_deactivations
  SET active = false,
      reactivated_at = now()
  WHERE school_id = v_school_id
    AND teacher_id = p_teacher_id
    AND active = true;

  UPDATE public.teacher_deactivation_overrides
  SET active = false
  WHERE school_id = v_school_id
    AND absent_teacher_id = p_teacher_id
    AND active = true;
END;
$$;

REVOKE ALL ON FUNCTION public.deactivate_teacher_with_overrides(text, text, date, date, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.deactivate_teacher_with_overrides(text, text, date, date, text, text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.reactivate_teacher_with_restore(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reactivate_teacher_with_restore(text) TO authenticated;

-- 5. Required school-scoped lookup indexes (idempotent).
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

CREATE INDEX IF NOT EXISTS idx_reliefms_deactivations_school_teacher
  ON public.teacher_deactivations(school_id, teacher_id, active);

CREATE INDEX IF NOT EXISTS idx_reliefms_deact_overrides_school_deact
  ON public.teacher_deactivation_overrides(school_id, deactivation_id, active);

-- 6. Prevent concurrent double-booking of the same relief teacher in the same period.
-- Note: If existing test data contains duplicate relief assignments for the same
-- (school_id, date, period, relief_teacher_id), clean those duplicates before running this index.
CREATE UNIQUE INDEX IF NOT EXISTS idx_reliefms_unique_relief_teacher_slot
  ON public.relief_assignments(school_id, date, period, relief_teacher_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reliefms_unique_relief_lesson_slot
  ON public.relief_assignments(school_id, date, period, class_name, absent_teacher_id);