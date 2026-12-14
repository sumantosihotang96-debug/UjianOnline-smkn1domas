import { NextResponse } from "next/server";
import { count, eq, inArray } from "drizzle-orm";
import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { readSessionCookie } from "@/lib/auth";
import { db } from "@/lib/turso";
import { examParticipants, exams, students, subjects, violations } from "@/lib/schema";

function isAdmin() { return readSessionCookie(cookies().get("exam_session")?.value)?.role === "admin"; }
export async function GET() {
  if (!isAdmin()) return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  try {
    const rows = await db.select({ id: exams.id, title: exams.title, subjectId: exams.subjectId, subjectName: subjects.name, durationMinutes: exams.durationMinutes, maxViolations: exams.maxViolations, isGpsRequired: exams.isGpsRequired, gpsLocationName: exams.gpsLocationName, gpsRadiusMeters: exams.gpsRadiusMeters, status: exams.status, token: exams.token, startTime: exams.startTime, endTime: exams.endTime }).from(exams).leftJoin(subjects, eq(exams.subjectId, subjects.id));
    const violationCounts = await db.select({ examId: violations.examId, count: count() }).from(violations).groupBy(violations.examId);
    return NextResponse.json(rows.map((exam) => ({
      ...exam,
      violationCount: violationCounts.find((row) => row.examId === exam.id)?.count ?? 0,
    })));
  } catch (error) { console.error("exam list failed", error); return NextResponse.json({ message: "Gagal membaca ujian. Pastikan migrasi sudah dijalankan." }, { status: 500 }); }
}
export async function POST(request: Request) {
  if (!isAdmin()) return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "Data tidak valid." }, { status: 400 }); }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const subjectId = Number(body.subjectId);
  const durationMinutes = Number(body.durationMinutes);
  const maxViolations = Number(body.maxViolations ?? 3);
  const startTime = typeof body.startTime === "string" ? body.startTime : "";
  const endTime = typeof body.endTime === "string" ? body.endTime : "";
  const startTimestamp = Date.parse(startTime);
  const endTimestamp = Date.parse(endTime);
  const studentIds = Array.isArray(body.studentIds) ? [...new Set(body.studentIds.map(Number))] : [];
  const isGpsRequired = body.isGpsRequired === true;
  const gpsLocationName = typeof body.gpsLocationName === "string" ? body.gpsLocationName.trim() : "";
  const gpsLatitude = Number(body.gpsLatitude);
  const gpsLongitude = Number(body.gpsLongitude);
  const gpsRadiusMeters = Number(body.gpsRadiusMeters);
  const gpsFieldsProvided = [body.gpsLatitude, body.gpsLongitude, body.gpsRadiusMeters].every((value) => typeof value === "number" || (typeof value === "string" && value.trim() !== ""));
  if (title.length < 3 || title.length > 200) return NextResponse.json({ message: "Judul harus 3–200 karakter." }, { status: 400 });
  if (!Number.isSafeInteger(subjectId) || subjectId < 1) return NextResponse.json({ message: "Pilih mata pelajaran yang valid." }, { status: 400 });
  if (!Number.isSafeInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) return NextResponse.json({ message: "Durasi harus antara 1 dan 600 menit." }, { status: 400 });
  if (!Number.isSafeInteger(maxViolations) || maxViolations < 0 || maxViolations > 100) return NextResponse.json({ message: "Batas pelanggaran harus antara 0 dan 100." }, { status: 400 });
  if (!Number.isFinite(startTimestamp) || !Number.isFinite(endTimestamp) || endTimestamp <= startTimestamp) return NextResponse.json({ message: "Jadwal mulai dan selesai tidak valid." }, { status: 400 });
  if (!studentIds.length || studentIds.some((id) => !Number.isSafeInteger(id) || id < 1)) return NextResponse.json({ message: "Pilih minimal satu siswa peserta." }, { status: 400 });
  if (isGpsRequired && (!gpsFieldsProvided || !gpsLocationName || gpsLocationName.length > 120 || !Number.isFinite(gpsLatitude) || gpsLatitude < -90 || gpsLatitude > 90 || !Number.isFinite(gpsLongitude) || gpsLongitude < -180 || gpsLongitude > 180 || !Number.isSafeInteger(gpsRadiusMeters) || gpsRadiusMeters < 25 || gpsRadiusMeters > 5000)) {
    return NextResponse.json({ message: "Jika GPS diaktifkan, isi nama lokasi, koordinat yang valid, dan radius 25 sampai 5000 meter." }, { status: 400 });
  }
  try {
    const subject = await db.select({ id: subjects.id }).from(subjects).where(eq(subjects.id, subjectId)).limit(1);
    if (!subject[0]) return NextResponse.json({ message: "Mata pelajaran tidak ditemukan." }, { status: 400 });
    const selectedStudents = await db.select({ id: students.id }).from(students).where(inArray(students.id, studentIds));
    if (selectedStudents.length !== studentIds.length) return NextResponse.json({ message: "Daftar siswa tidak valid. Muat ulang data siswa dan pilih kembali." }, { status: 400 });
    const token = randomBytes(4).toString("hex").toUpperCase();
    const created = await db.insert(exams).values({
      title,
      subjectId,
      durationMinutes,
      maxViolations,
      startTime: new Date(startTimestamp).toISOString(),
      endTime: new Date(endTimestamp).toISOString(),
      isGpsRequired,
      gpsLocationName: isGpsRequired ? gpsLocationName : null,
      gpsLatitude: isGpsRequired ? gpsLatitude : null,
      gpsLongitude: isGpsRequired ? gpsLongitude : null,
      gpsRadiusMeters: isGpsRequired ? gpsRadiusMeters : 0,
      token,
      status: "draft",
    }).returning({ id: exams.id, title: exams.title, subjectId: exams.subjectId, durationMinutes: exams.durationMinutes, maxViolations: exams.maxViolations, token: exams.token, status: exams.status });
    await db.insert(examParticipants).values(studentIds.map((studentId) => ({ examId: created[0].id, studentId })));
    return NextResponse.json(created[0], { status: 201 });
  } catch (error) { console.error("exam create failed", error); return NextResponse.json({ message: "Gagal membuat ujian. Pastikan migrasi sudah dijalankan." }, { status: 500 }); }
}
