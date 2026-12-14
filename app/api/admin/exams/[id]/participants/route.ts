import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { readSessionCookie } from "@/lib/auth";
import { db } from "@/lib/turso";
import { classes, examAccessLogs, examGpsExemptionLogs, examParticipants, exams, students } from "@/lib/schema";

function adminSession() {
  const session = readSessionCookie(cookies().get("exam_session")?.value);
  return session?.role === "admin" ? session : null;
}

function parseExamId(value: string) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function GET(_request: Request, context: { params: { id: string } }) {
  if (!adminSession()) return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  const examId = parseExamId(context.params.id);
  if (!examId) return NextResponse.json({ message: "ID ujian tidak valid." }, { status: 400 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  try {
    const exam = await db.select({ id: exams.id, title: exams.title, startTime: exams.startTime, endTime: exams.endTime, status: exams.status, isGpsRequired: exams.isGpsRequired }).from(exams).where(eq(exams.id, examId)).limit(1);
    if (!exam[0]) return NextResponse.json({ message: "Ujian tidak ditemukan." }, { status: 404 });
    const participants = await db.select({
      participantId: examParticipants.id,
      studentId: students.id,
      name: students.fullName,
      nisn: students.nisn,
      className: classes.name,
      status: examParticipants.status,
      accessUntil: examParticipants.accessUntil,
      gpsExemptUntil: examParticipants.gpsExemptUntil,
    }).from(examParticipants)
      .innerJoin(students, eq(examParticipants.studentId, students.id))
      .leftJoin(classes, eq(students.classId, classes.id))
      .where(eq(examParticipants.examId, examId));
    return NextResponse.json({ exam: exam[0], participants });
  } catch (error) {
    console.error("exam participants GET failed", error);
    return NextResponse.json({ message: "Gagal memuat peserta ujian." }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  const admin = adminSession();
  if (!admin) return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  const examId = parseExamId(context.params.id);
  if (!examId) return NextResponse.json({ message: "ID ujian tidak valid." }, { status: 400 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "Data tidak valid." }, { status: 400 }); }
  const participantId = Number(body.participantId);
  if (!Number.isSafeInteger(participantId) || participantId < 1) return NextResponse.json({ message: "Peserta tidak valid." }, { status: 400 });
  let accessUntil: string | null = null;
  if (body.accessUntil !== null && body.accessUntil !== "") {
    if (typeof body.accessUntil !== "string") return NextResponse.json({ message: "Waktu kedaluwarsa tidak valid." }, { status: 400 });
    const timestamp = Date.parse(body.accessUntil);
    if (!Number.isFinite(timestamp) || timestamp <= Date.now()) return NextResponse.json({ message: "Waktu kedaluwarsa harus berada di masa depan." }, { status: 400 });
    accessUntil = new Date(timestamp).toISOString();
  }
  let gpsExemptUntil: string | null = null;
  if (body.gpsExemptUntil !== null && body.gpsExemptUntil !== "") {
    if (typeof body.gpsExemptUntil !== "string") return NextResponse.json({ message: "Waktu pengecualian GPS tidak valid." }, { status: 400 });
    const timestamp = Date.parse(body.gpsExemptUntil);
    if (!Number.isFinite(timestamp) || timestamp <= Date.now()) return NextResponse.json({ message: "Pengecualian GPS harus berakhir pada waktu di masa depan." }, { status: 400 });
    gpsExemptUntil = new Date(timestamp).toISOString();
  }
  try {
    const exam = await db.select({ isGpsRequired: exams.isGpsRequired }).from(exams).where(eq(exams.id, examId)).limit(1);
    if (!exam[0]) return NextResponse.json({ message: "Ujian tidak ditemukan." }, { status: 404 });
    if (!exam[0].isGpsRequired && gpsExemptUntil) return NextResponse.json({ message: "Pengecualian GPS hanya dapat diberikan jika ujian mewajibkan GPS." }, { status: 409 });
    const participant = await db.select({
      id: examParticipants.id,
      studentId: examParticipants.studentId,
      status: examParticipants.status,
      accessUntil: examParticipants.accessUntil,
      gpsExemptUntil: examParticipants.gpsExemptUntil,
    }).from(examParticipants).where(and(eq(examParticipants.id, participantId), eq(examParticipants.examId, examId))).limit(1);
    if (!participant[0]) return NextResponse.json({ message: "Peserta tidak ditemukan pada ujian ini." }, { status: 404 });
    if (participant[0].status !== "pending") return NextResponse.json({ message: "Izin hanya dapat diubah sebelum siswa memulai ujian. Reset percobaan terlebih dahulu jika diperlukan." }, { status: 409 });
    const updated = await db.update(examParticipants).set({ accessUntil, gpsExemptUntil })
      .where(and(eq(examParticipants.id, participantId), eq(examParticipants.examId, examId), eq(examParticipants.status, "pending")))
      .returning({ accessUntil: examParticipants.accessUntil, gpsExemptUntil: examParticipants.gpsExemptUntil });
    if (!updated[0]) return NextResponse.json({ message: "Status peserta berubah. Muat ulang halaman." }, { status: 409 });
    await db.insert(examAccessLogs).values({
      examId,
      studentId: participant[0].studentId,
      adminId: admin.id,
      previousAccessUntil: participant[0].accessUntil,
      newAccessUntil: accessUntil,
    });
    if (participant[0].gpsExemptUntil !== gpsExemptUntil) {
      await db.insert(examGpsExemptionLogs).values({
        examId,
        studentId: participant[0].studentId,
        adminId: admin.id,
        previousExemptUntil: participant[0].gpsExemptUntil,
        newExemptUntil: gpsExemptUntil,
      });
    }
    return NextResponse.json({ ok: true, accessUntil: updated[0].accessUntil, gpsExemptUntil: updated[0].gpsExemptUntil });
  } catch (error) {
    console.error("exam participant access update failed", error);
    return NextResponse.json({ message: "Gagal mengubah izin peserta." }, { status: 500 });
  }
}
