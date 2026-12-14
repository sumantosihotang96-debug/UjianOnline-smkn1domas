import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { readSessionCookie } from "@/lib/auth";
import { getStudentExamAccess } from "@/lib/student-exam";
import { db } from "@/lib/turso";
import { questionOptions, questions, studentAnswers } from "@/lib/schema";

function parseExamId(value: string) { const id = Number(value); return Number.isSafeInteger(id) && id > 0 ? id : null; }

export async function GET(_request: Request, context: { params: { id: string } }) {
  const session = readSessionCookie(cookies().get("exam_session")?.value);
  if (!session || session.role !== "siswa") return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  const id = parseExamId(context.params.id);
  if (!id) return NextResponse.json({ message: "ID ujian tidak valid." }, { status: 400 });
  const access = await getStudentExamAccess(session, id);
  if (!access.ok) return NextResponse.json({ message: access.error }, { status: access.status });
  const { participant } = access;
  const result: Record<string, unknown> = {
    exam: {
      id: participant.examId,
      title: participant.title,
      durationMinutes: participant.durationMinutes,
      startTime: participant.startTime,
      endTime: participant.endTime,
      maxViolations: participant.maxViolations,
      isGpsRequired: participant.isGpsRequired,
      gpsLocationName: participant.gpsLocationName,
      gpsRadiusMeters: participant.gpsRadiusMeters,
      status: participant.examStatus,
    },
    participant: {
      status: participant.participantStatus,
      startedAt: participant.startedAt,
      violationCount: participant.violationCount,
      accessUntil: participant.accessUntil,
      gpsExemptUntil: participant.gpsExemptUntil,
    },
  };
  if (participant.participantStatus === "started" && db) {
    try {
      const questionRows = await db.select().from(questions).where(eq(questions.examId, id)).orderBy(questions.orderIndex);
      const optionRows = questionRows.length ? await db.select({ id: questionOptions.id, questionId: questionOptions.questionId, label: questionOptions.label, text: questionOptions.text, imageUrl: questionOptions.imageUrl }).from(questionOptions) : [];
      const answerRows = await db.select({ questionId: studentAnswers.questionId, selectedAnswer: studentAnswers.selectedAnswer }).from(studentAnswers)
        .where(and(eq(studentAnswers.examId, id), eq(studentAnswers.studentId, participant.studentId)));
      result.questions = questionRows.map((question) => ({
        id: question.id,
        questionText: question.questionText,
        imageUrl: question.imageUrl,
        points: question.points,
        options: optionRows.filter((option) => option.questionId === question.id),
        selectedOptionId: answerRows.find((answer) => answer.questionId === question.id && answer.selectedAnswer)?.selectedAnswer ?? null,
      }));
    } catch (error) {
      console.error("student exam questions failed", error);
      return NextResponse.json({ message: "Gagal memuat soal ujian." }, { status: 500 });
    }
  }
  return NextResponse.json(result);
}
