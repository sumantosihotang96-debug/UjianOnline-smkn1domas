import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { randomBytes } from "crypto";
import { readSessionCookie } from "@/lib/auth";
import { resolveTeacher } from "@/lib/teacher";
import { db } from "@/lib/turso";
import { exams, subjects, teacherSubjects } from "@/lib/schema";

function session() { return readSessionCookie(cookies().get("exam_session")?.value); }

export async function GET() {
  const current = session();
  if (!current || current.role !== "guru") return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  const teacher = await resolveTeacher(current);
  if (!teacher) return NextResponse.json({ message: "Akun guru belum terhubung ke data guru." }, { status: 403 });
  try {
    const assignments = await db.select({ id: subjects.id, name: subjects.name }).from(teacherSubjects).innerJoin(subjects, eq(teacherSubjects.subjectId, subjects.id)).where(eq(teacherSubjects.teacherId, teacher.id));
    const rows = await db.select({ id: exams.id, title: exams.title, subjectId: exams.subjectId, subjectName: subjects.name, durationMinutes: exams.durationMinutes, status: exams.status, token: exams.token }).from(exams).leftJoin(subjects, eq(exams.subjectId, subjects.id)).where(eq(exams.teacherId, teacher.id));
    return NextResponse.json({ assignments, exams: rows });
  } catch (error) {
    console.error("guru exam list failed", error);
    return NextResponse.json({ message: "Gagal membaca ujian guru." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const current = session();
  if (!current || current.role !== "guru") return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  const teacher = await resolveTeacher(current);
  if (!teacher) return NextResponse.json({ message: "Akun guru belum terhubung ke data guru." }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "Data tidak valid." }, { status: 400 }); }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const subjectId = Number(body.subjectId);
  const durationMinutes = Number(body.durationMinutes);
  if (title.length < 3 || title.length > 200) return NextResponse.json({ message: "Judul harus 3-200 karakter." }, { status: 400 });
  if (!Number.isSafeInteger(subjectId) || subjectId < 1) return NextResponse.json({ message: "Pilih mata pelajaran." }, { status: 400 });
  if (!Number.isSafeInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) return NextResponse.json({ message: "Durasi harus 1-600 menit." }, { status: 400 });
  try {
    const assignment = await db.select({ id: teacherSubjects.id }).from(teacherSubjects).where(and(eq(teacherSubjects.teacherId, teacher.id), eq(teacherSubjects.subjectId, subjectId))).limit(1);
    if (!assignment[0]) return NextResponse.json({ message: "Mata pelajaran tersebut tidak ditugaskan kepada Anda." }, { status: 403 });
    const token = randomBytes(4).toString("hex").toUpperCase();
    const created = await db.insert(exams).values({ title, subjectId, teacherId: teacher.id, durationMinutes, token, status: "draft" }).returning({ id: exams.id, title: exams.title, token: exams.token, status: exams.status });
    return NextResponse.json(created[0], { status: 201 });
  } catch (error) {
    console.error("guru exam create failed", error);
    return NextResponse.json({ message: "Gagal membuat ujian." }, { status: 500 });
  }
}
