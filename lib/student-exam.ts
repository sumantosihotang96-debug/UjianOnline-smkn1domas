import { and, eq } from "drizzle-orm";
import { AppUser } from "./auth";
import { db } from "./turso";
import { examParticipants, exams } from "./schema";
import { resolveStudent } from "./student";

export async function getStudentExamAccess(session: AppUser, examId: number) {
  if (!db) return { ok: false as const, error: "Database belum dikonfigurasi.", status: 503 as const };
  const student = await resolveStudent(session);
  if (!student) return { ok: false as const, error: "Akun siswa belum terhubung ke data siswa.", status: 403 as const };
  const rows = await db.select({
    participantId: examParticipants.id,
    studentId: examParticipants.studentId,
    participantStatus: examParticipants.status,
    startedAt: examParticipants.startedAt,
    violationCount: examParticipants.violationCount,
    accessUntil: examParticipants.accessUntil,
    gpsExemptUntil: examParticipants.gpsExemptUntil,
    examId: exams.id,
    title: exams.title,
    subjectId: exams.subjectId,
    durationMinutes: exams.durationMinutes,
    startTime: exams.startTime,
    endTime: exams.endTime,
    maxViolations: exams.maxViolations,
    isGpsRequired: exams.isGpsRequired,
    gpsLocationName: exams.gpsLocationName,
    gpsRadiusMeters: exams.gpsRadiusMeters,
    gpsLatitude: exams.gpsLatitude,
    gpsLongitude: exams.gpsLongitude,
    examStatus: exams.status,
  }).from(examParticipants)
    .innerJoin(exams, eq(examParticipants.examId, exams.id))
    .where(and(eq(examParticipants.studentId, student.id), eq(examParticipants.examId, examId)))
    .limit(1);
  if (!rows[0]) return { ok: false as const, error: "Ujian ini tidak ditugaskan kepada akun Anda.", status: 404 as const };
  const studentId = rows[0].studentId;
  if (studentId === null) return { ok: false as const, error: "Data peserta ujian tidak terhubung ke siswa.", status: 409 as const };
  return { ok: true as const, student, participant: { ...rows[0], studentId }, error: null, status: 200 as const };
}

export function isExamOpen(startTime: string | null, endTime: string | null, now = Date.now()) {
  const startsAt = startTime ? Date.parse(startTime) : null;
  const endsAt = endTime ? Date.parse(endTime) : null;
  if (startsAt !== null && (!Number.isFinite(startsAt) || now < startsAt)) return false;
  if (endsAt !== null && (!Number.isFinite(endsAt) || now > endsAt)) return false;
  return true;
}

export function isWithinAttempt(startedAt: string | null, durationMinutes: number | null, endTime: string | null, now = Date.now()) {
  if (!startedAt || !durationMinutes) return false;
  const start = Date.parse(startedAt);
  const parsedEnd = endTime ? Date.parse(endTime) : Number.POSITIVE_INFINITY;
  const startedAfterSchedule = Number.isFinite(parsedEnd) && start > parsedEnd;
  const deadline = startedAfterSchedule ? start + durationMinutes * 60_000 : Math.min(start + durationMinutes * 60_000, parsedEnd);
  return Number.isFinite(start) && (Number.isFinite(parsedEnd) || parsedEnd === Number.POSITIVE_INFINITY) && now <= deadline;
}
