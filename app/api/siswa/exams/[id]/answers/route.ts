import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { readSessionCookie } from "@/lib/auth";
import { getStudentExamAccess, isWithinAttempt } from "@/lib/student-exam";
import { db } from "@/lib/turso";
import { questionOptions, questions, studentAnswers } from "@/lib/schema";
import { submitAttempt } from "@/lib/attempt";

export async function POST(request: Request, context: { params: { id: string } }) {
  const session = readSessionCookie(cookies().get("exam_session")?.value);
  if (!session || session.role !== "siswa") return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  const examId = Number(context.params.id);
  if (!Number.isSafeInteger(examId) || examId < 1) return NextResponse.json({ message: "ID ujian tidak valid." }, { status: 400 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  const access = await getStudentExamAccess(session, examId);
  if (!access.ok) return NextResponse.json({ message: access.error }, { status: access.status });
  const { participant } = access;
  if (participant.participantStatus !== "started") return NextResponse.json({ message: "Percobaan ujian tidak aktif." }, { status: 409 });
  if (!isWithinAttempt(participant.startedAt, participant.durationMinutes, participant.endTime)) {
    await submitAttempt(participant.participantId, participant.studentId, examId);
    return NextResponse.json({ message: "Waktu ujian habis; jawaban yang tersimpan telah dikumpulkan.", submitted: true }, { status: 409 });
  }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "Data jawaban tidak valid." }, { status: 400 }); }
  const questionId = Number(body.questionId);
  const optionId = Number(body.optionId);
  if (!Number.isSafeInteger(questionId) || !Number.isSafeInteger(optionId)) return NextResponse.json({ message: "Soal atau pilihan tidak valid." }, { status: 400 });
  try {
    const question = await db.select({ id: questions.id, points: questions.points }).from(questions)
      .where(and(eq(questions.id, questionId), eq(questions.examId, examId))).limit(1);
    if (!question[0]) return NextResponse.json({ message: "Soal tidak ditemukan pada ujian ini." }, { status: 404 });
    const option = await db.select({ id: questionOptions.id, isCorrect: questionOptions.isCorrect })
      .from(questionOptions).where(and(eq(questionOptions.id, optionId), eq(questionOptions.questionId, questionId))).limit(1);
    if (!option[0]) return NextResponse.json({ message: "Pilihan jawaban tidak valid." }, { status: 400 });
    const existing = await db.select({ id: studentAnswers.id }).from(studentAnswers).where(and(
      eq(studentAnswers.examId, examId),
      eq(studentAnswers.studentId, participant.studentId),
      eq(studentAnswers.questionId, questionId),
    )).limit(1);
    const values = {
      selectedAnswer: String(optionId),
      isCorrect: Boolean(option[0].isCorrect),
      scoreEarned: option[0].isCorrect ? question[0].points ?? 1 : 0,
      answeredAt: new Date().toISOString(),
    };
    if (existing[0]) {
      await db.update(studentAnswers).set(values).where(eq(studentAnswers.id, existing[0].id));
    } else {
      await db.insert(studentAnswers).values({ examId, studentId: participant.studentId, questionId, ...values });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("student answer save failed", error);
    return NextResponse.json({ message: "Gagal menyimpan jawaban." }, { status: 500 });
  }
}
