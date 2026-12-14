import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { readSessionCookie } from "@/lib/auth";
import { resolveTeacher } from "@/lib/teacher";
import { db } from "@/lib/turso";
import { exams, questionOptions, questions } from "@/lib/schema";

function session() { return readSessionCookie(cookies().get("exam_session")?.value); }
function examId(value: string) { const id = Number(value); return Number.isSafeInteger(id) && id > 0 ? id : null; }

async function authorizeExam(id: number) {
  const current = session();
  if (!current || current.role !== "guru" || !db) return { current, teacher: null, exam: null, error: !current ? "Akses ditolak." : "Database belum dikonfigurasi.", status: 403 };
  const teacher = await resolveTeacher(current);
  if (!teacher) return { current, teacher: null, exam: null, error: "Akun guru belum terhubung ke data guru.", status: 403 };
  const exam = await db.select({ id: exams.id, title: exams.title, status: exams.status, teacherId: exams.teacherId }).from(exams).where(eq(exams.id, id)).limit(1);
  if (!exam[0]) return { current, teacher, exam: null, error: "Ujian tidak ditemukan.", status: 404 };
  if (exam[0].teacherId !== teacher.id) return { current, teacher, exam: null, error: "Ujian ini bukan milik Anda.", status: 403 };
  return { current, teacher, exam: exam[0], error: null, status: 200 };
}

export async function GET(_request: Request, context: { params: { id: string } }) {
  const id = examId(context.params.id);
  if (!id) return NextResponse.json({ message: "ID ujian tidak valid." }, { status: 400 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  const authorized = await authorizeExam(id);
  if (authorized.error) return NextResponse.json({ message: authorized.error }, { status: authorized.status });
  try {
    const rows = await db.select().from(questions).where(eq(questions.examId, id)).orderBy(questions.orderIndex);
    const options = rows.length ? await db.select().from(questionOptions) : [];
    return NextResponse.json({ exam: authorized.exam, questions: rows.map((question) => ({ ...question, options: options.filter((option) => option.questionId === question.id) })) });
  } catch (error) {
    console.error("guru question list failed", error);
    return NextResponse.json({ message: "Gagal membaca soal." }, { status: 500 });
  }
}

export async function POST(request: Request, context: { params: { id: string } }) {
  const id = examId(context.params.id);
  if (!id) return NextResponse.json({ message: "ID ujian tidak valid." }, { status: 400 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  const authorized = await authorizeExam(id);
  if (authorized.error) return NextResponse.json({ message: authorized.error }, { status: authorized.status });
  if (authorized.exam?.status !== "draft") return NextResponse.json({ message: "Soal hanya bisa diubah saat ujian berstatus draft." }, { status: 409 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "Format data tidak valid." }, { status: 400 }); }
  const questionText = typeof body.questionText === "string" ? body.questionText.trim() : "";
  const points = Number(body.points ?? 1);
  const options = Array.isArray(body.options) ? body.options : [];
  if (!questionText || questionText.length > 5000) return NextResponse.json({ message: "Isi soal wajib diisi (maksimal 5000 karakter)." }, { status: 400 });
  if (!Number.isSafeInteger(points) || points < 1 || points > 100) return NextResponse.json({ message: "Poin harus antara 1 dan 100." }, { status: 400 });
  if (options.length < 2 || options.length > 6) return NextResponse.json({ message: "Masukkan 2 sampai 6 pilihan jawaban." }, { status: 400 });
  const normalized = options.map((option, index) => {
    const value = option && typeof option === "object" ? option as Record<string, unknown> : {};
    return { label: String.fromCharCode(65 + index), text: typeof value.text === "string" ? value.text.trim() : "", isCorrect: value.isCorrect === true };
  });
  if (normalized.some((option) => !option.text || option.text.length > 1000)) return NextResponse.json({ message: "Semua pilihan jawaban wajib diisi (maksimal 1000 karakter)." }, { status: 400 });
  if (normalized.filter((option) => option.isCorrect).length !== 1) return NextResponse.json({ message: "Pilih tepat satu jawaban yang benar." }, { status: 400 });
  try {
    const existing = await db.select({ id: questions.id }).from(questions).where(eq(questions.examId, id));
    const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() : null;
    const inserted = await db.insert(questions).values({ examId: id, questionText, imageUrl, points, orderIndex: existing.length }).returning({ id: questions.id });
    await db.insert(questionOptions).values(normalized.map((option) => ({ questionId: inserted[0].id, ...option })));
    return NextResponse.json({ id: inserted[0].id }, { status: 201 });
  } catch (error) {
    console.error("guru question create failed", error);
    return NextResponse.json({ message: "Gagal menyimpan soal." }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: { id: string } }) {
  const id = examId(context.params.id);
  const questionId = Number(new URL(request.url).searchParams.get("questionId"));
  if (!id || !Number.isSafeInteger(questionId) || questionId < 1) return NextResponse.json({ message: "ID tidak valid." }, { status: 400 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  const authorized = await authorizeExam(id);
  if (authorized.error) return NextResponse.json({ message: authorized.error }, { status: authorized.status });
  if (authorized.exam?.status !== "draft") return NextResponse.json({ message: "Soal hanya bisa dihapus saat ujian berstatus draft." }, { status: 409 });
  try {
    const found = await db.select({ id: questions.id }).from(questions).where(and(eq(questions.id, questionId), eq(questions.examId, id))).limit(1);
    if (!found[0]) return NextResponse.json({ message: "Soal tidak ditemukan." }, { status: 404 });
    await db.delete(questionOptions).where(eq(questionOptions.questionId, questionId));
    await db.delete(questions).where(eq(questions.id, questionId));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("guru question delete failed", error);
    return NextResponse.json({ message: "Gagal menghapus soal." }, { status: 500 });
  }
}
