import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { cookies } from "next/headers";
import { readSessionCookie } from "@/lib/auth";
import { resolveStudent } from "@/lib/student";
import { db } from "@/lib/turso";
import { examParticipants, exams, subjects } from "@/lib/schema";

export async function GET() {
  const session = readSessionCookie(cookies().get("exam_session")?.value);
  if (!session || session.role !== "siswa") return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  const student = await resolveStudent(session);
  if (!student) return NextResponse.json({ message: "Akun siswa belum terhubung ke data siswa." }, { status: 403 });
  try {
    const rows = await db.select({
      id: exams.id,
      title: exams.title,
      subjectName: subjects.name,
      durationMinutes: exams.durationMinutes,
      startTime: exams.startTime,
      endTime: exams.endTime,
      examStatus: exams.status,
      participantStatus: examParticipants.status,
      accessUntil: examParticipants.accessUntil,
      gpsExemptUntil: examParticipants.gpsExemptUntil,
    }).from(examParticipants)
      .innerJoin(exams, eq(examParticipants.examId, exams.id))
      .leftJoin(subjects, eq(exams.subjectId, subjects.id))
      .where(and(
        eq(examParticipants.studentId, student.id),
        inArray(examParticipants.status, ["pending", "started"]),
        inArray(exams.status, ["published", "running"]),
      ));
    return NextResponse.json(rows);
  } catch (error) {
    console.error("student exam list failed", error);
    return NextResponse.json({ message: "Gagal memuat daftar ujian." }, { status: 500 });
  }
}
