import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readSessionCookie } from "@/lib/auth";
import { getStudentExamAccess } from "@/lib/student-exam";
import { db } from "@/lib/turso";
import { submitAttempt } from "@/lib/attempt";

export async function POST(_request: Request, context: { params: { id: string } }) {
  const session = readSessionCookie(cookies().get("exam_session")?.value);
  if (!session || session.role !== "siswa") return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  const examId = Number(context.params.id);
  if (!Number.isSafeInteger(examId) || examId < 1) return NextResponse.json({ message: "ID ujian tidak valid." }, { status: 400 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  const access = await getStudentExamAccess(session, examId);
  if (!access.ok) return NextResponse.json({ message: access.error }, { status: access.status });
  if (access.participant.participantStatus !== "started") return NextResponse.json({ message: "Percobaan ujian tidak aktif." }, { status: 409 });
  const result = await submitAttempt(access.participant.participantId, access.participant.studentId, examId);
  if (!result.submitted) return NextResponse.json({ message: "Ujian sudah dikumpulkan." }, { status: 409 });
  return NextResponse.json({ ok: true, score: result.score });
}
