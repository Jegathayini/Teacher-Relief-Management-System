import { supabase } from "../lib/supabase";
import type { TimetableEntry } from "../types";

type UpdateTimetablePeriodRequest = {
  teacherId: string;
  day: string;
  period: number;
  status: "FREE" | "LESSON";
  className?: string;
  subject?: string;
};

type UpdateTimetablePeriodResponse = {
  message?: string;
  status: "FREE" | "LESSON";
  entry?: TimetableEntry;
};

function normalizeEntry(
  raw: Record<string, unknown> | undefined,
  fallback: UpdateTimetablePeriodRequest
): TimetableEntry | undefined {
  if (!raw || raw.id === undefined || raw.id === null) {
    return undefined;
  }

  return {
    id: String(raw.id),
    teacherId: String(raw.teacherId ?? raw.teacher_id ?? fallback.teacherId),
    className: String(
      raw.className ?? raw.class_name ?? fallback.className ?? ""
    ),
    subject: String(raw.subject ?? fallback.subject ?? ""),
    day: String(raw.day ?? fallback.day),
    period: Number(raw.period ?? fallback.period),
  };
}

export async function updateTimetablePeriod(
  data: UpdateTimetablePeriodRequest
): Promise<UpdateTimetablePeriodResponse> {
  const cleanClassName =
    data.status === "LESSON" ? (data.className?.trim() || null) : null;
  const cleanSubject =
    data.status === "LESSON" ? (data.subject?.trim() || null) : null;

  const { data: result, error } = await supabase.rpc(
    "update_school_timetable_period",
    {
      p_teacher_id: data.teacherId,
      p_day: data.day,
      p_period: data.period,
      p_status: data.status,
      p_class_name: cleanClassName,
      p_subject: cleanSubject,
    }
  );

  if (error) {
    throw new Error(
      `Failed to update timetable period: ${error.message}`
    );
  }
  if (!result) {
    throw new Error(
      "Supabase did not return a timetable update result."
    );
  }

  const raw = result as {
    message?: string;
    status: "FREE" | "LESSON";
    entry?: Record<string, unknown>;
  };

  return {
    message: raw.message,
    status: raw.status,
    entry: normalizeEntry(raw.entry, data),
  };
}