import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { readSessionCookie } from "@/lib/auth";
import { db } from "@/lib/turso";
import { examParticipants, exams, questions } from "@/lib/schema";

export async function PATCH(_request: Request, context: { params: { id: string } }) {
  const session = readSessionCookie(cookies().get("exam_session")?.value);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  const examId = Number(context.params.id);
  if (!Number.isSafeInteger(examId) || examId < 1) return NextResponse.json({ message: "ID ujian tidak valid." }, { status: 400 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  try {
    const exam = await db.select({ status: exams.status, startTime: exams.startTime, endTime: exams.endTime }).from(exams).where(eq(exams.id, examId)).limit(1);
    if (!exam[0]) return NextResponse.json({ message: "Ujian tidak ditemukan." }, { status: 404 });
    if (exam[0].status !== "draft") return NextResponse.json({ message: "Hanya ujian draft yang dapat dipublikasikan." }, { status: 409 });
    if (!exam[0].startTime || !exam[0].endTime || Date.parse(exam[0].endTime) <= Date.parse(exam[0].startTime)) {
      return NextResponse.json({ message: "Jadwal ujian belum lengkap atau tidak valid." }, { status: 409 });
    }
    const [questionRows, participantRows] = await Promise.all([
      db.select({ id: questions.id }).from(questions).where(eq(questions.examId, examId)).limit(1),
      db.select({ id: examParticipants.id }).from(examParticipants).where(eq(examParticipants.examId, examId)).limit(1),
    ]);
    if (!questionRows.length) return NextResponse.json({ message: "Tambahkan minimal satu soal sebelum menerbitkan ujian." }, { status: 409 });
    if (!participantRows.length) return NextResponse.json({ message: "Tetapkan minimal satu siswa peserta sebelum menerbitkan ujian." }, { status: 409 });
    const updated = await db.update(exams).set({ status: "published" }).where(and(eq(exams.id, examId), eq(exams.status, "draft"))).returning({ id: exams.id, status: exams.status });
    if (!updated[0]) return NextResponse.json({ message: "Status ujian berubah. Muat ulang halaman." }, { status: 409 });
    return NextResponse.json(updated[0]);
  } catch (error) {
    console.error("exam publish failed", error);
    return NextResponse.json({ message: "Gagal menerbitkan ujian." }, { status: 500 });
  }
}
