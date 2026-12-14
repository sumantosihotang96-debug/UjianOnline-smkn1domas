import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { readSessionCookie } from "@/lib/auth";
import { getStudentExamAccess, isExamOpen } from "@/lib/student-exam";
import { db } from "@/lib/turso";
import { examParticipants } from "@/lib/schema";

export async function POST(_request: Request, context: { params: { id: string } }) {
  const session = readSessionCookie(cookies().get("exam_session")?.value);
  if (!session || session.role !== "siswa") return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  const examId = Number(context.params.id);
  if (!Number.isSafeInteger(examId) || examId < 1) return NextResponse.json({ message: "ID ujian tidak valid." }, { status: 400 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  const access = await getStudentExamAccess(session, examId);
  if (!access.ok) return NextResponse.json({ message: access.error }, { status: access.status });
  const { participant } = access;
  if (!["published", "running"].includes(participant.examStatus ?? "")) return NextResponse.json({ message: "Ujian belum dibuka." }, { status: 409 });
  if (!isExamOpen(participant.startTime, participant.endTime)) return NextResponse.json({ message: "Ujian belum dimulai atau jadwalnya sudah berakhir." }, { status: 409 });
  if (participant.participantStatus === "started") return NextResponse.json({ ok: true, startedAt: participant.startedAt });
  if (participant.participantStatus !== "pending") return NextResponse.json({ message: "Percobaan ujian ini sudah dikumpulkan." }, { status: 409 });
  const startedAt = new Date().toISOString();
  const updated = await db.update(examParticipants).set({ status: "started", startedAt })
    .where(and(eq(examParticipants.id, participant.participantId), eq(examParticipants.status, "pending")))
    .returning({ startedAt: examParticipants.startedAt });
  if (!updated[0]) return NextResponse.json({ message: "Ujian sudah dimulai dari sesi lain." }, { status: 409 });
  return NextResponse.json({ ok: true, startedAt: updated[0].startedAt });
}
