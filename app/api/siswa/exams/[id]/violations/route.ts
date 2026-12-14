import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { readSessionCookie } from "@/lib/auth";
import { submitAttempt } from "@/lib/attempt";
import { getStudentExamAccess, isWithinAttempt } from "@/lib/student-exam";
import { db } from "@/lib/turso";
import { examParticipants, violations } from "@/lib/schema";

const violationTypes = new Set(["tab_hidden", "fullscreen_exit"]);

export async function POST(request: Request, context: { params: { id: string } }) {
  const session = readSessionCookie(cookies().get("exam_session")?.value);
  if (!session || session.role !== "siswa") return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  const examId = Number(context.params.id);
  if (!Number.isSafeInteger(examId) || examId < 1) return NextResponse.json({ message: "ID ujian tidak valid." }, { status: 400 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "Data pelanggaran tidak valid." }, { status: 400 }); }
  const type = typeof body.type === "string" ? body.type : "";
  if (!violationTypes.has(type)) return NextResponse.json({ message: "Jenis pelanggaran tidak dikenali." }, { status: 400 });
  const access = await getStudentExamAccess(session, examId);
  if (!access.ok) return NextResponse.json({ message: access.error }, { status: access.status });
  const participant = access.participant;
  if (participant.participantStatus !== "started") return NextResponse.json({ message: "Percobaan ujian tidak aktif." }, { status: 409 });
  if (!isWithinAttempt(participant.startedAt, participant.durationMinutes, participant.endTime)) {
    await submitAttempt(participant.participantId, participant.studentId, examId);
    return NextResponse.json({ submitted: true, message: "Waktu ujian habis." });
  }
  try {
    const updated = await db.update(examParticipants)
      .set({ violationCount: sql`${examParticipants.violationCount} + 1` })
      .where(and(eq(examParticipants.id, participant.participantId), eq(examParticipants.status, "started")))
      .returning({ violationCount: examParticipants.violationCount });
    if (!updated[0]) return NextResponse.json({ submitted: true, message: "Ujian sudah dikumpulkan." }, { status: 409 });
    const violationCount = updated[0].violationCount ?? 0;
    const autoSubmit = violationCount > participant.maxViolations;
    await db.insert(violations).values({
      examId,
      studentId: participant.studentId,
      type,
      details: type === "tab_hidden" ? "Halaman ujian tidak aktif." : "Mode layar penuh ditinggalkan.",
      status: autoSubmit ? "auto_submit" : "counted",
    });
    if (autoSubmit) {
      await submitAttempt(participant.participantId, participant.studentId, examId);
      return NextResponse.json({ submitted: true, violationCount, message: "Batas pelanggaran terlampaui; ujian dikumpulkan otomatis." });
    }
    return NextResponse.json({ submitted: false, violationCount, maxViolations: participant.maxViolations });
  } catch (error) {
    console.error("student violation logging failed", error);
    return NextResponse.json({ message: "Gagal mencatat pelanggaran." }, { status: 500 });
  }
}
