"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

type Assignment = { id: number; name: string };
type Exam = { id: number; title: string; subjectName: string | null; durationMinutes: number | null; status: string | null; token: string | null };

export default function GuruExamsPage() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [duration, setDuration] = useState("60");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/guru/exams", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Gagal memuat ujian.");
    setAssignments(data.assignments);
    setExams(data.exams);
  }, []);

  useEffect(() => { void load().catch((error) => setMessage(error.message)); }, [load]);

  async function createExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/guru/exams", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, subjectId, durationMinutes: duration }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Gagal membuat ujian.");
      setTitle("");
      setMessage(`Ujian draft berhasil dibuat. Token: ${data.token}`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gagal membuat ujian.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <p className="text-sm uppercase tracking-widest text-violet-400">Manajemen ujian guru</p>
        <h1 className="mt-2 text-3xl font-bold">Ujian Saya</h1>
      </header>
      {message && <p role="status" className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-3 text-sm text-violet-100">{message}</p>}
      <form onSubmit={createExam} className="grid gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 md:grid-cols-3">
        <label className="text-sm text-slate-300">Judul ujian
          <input required minLength={3} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
        </label>
        <label className="text-sm text-slate-300">Mata pelajaran
          <select required value={subjectId} onChange={(event) => setSubjectId(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5">
            <option value="">Pilih mata pelajaran</option>
            {assignments.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
        </label>
        <label className="text-sm text-slate-300">Durasi (menit)
          <input required type="number" min="1" max="600" value={duration} onChange={(event) => setDuration(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
        </label>
        <button disabled={busy || assignments.length === 0} className="rounded-lg bg-violet-600 px-4 py-2.5 font-semibold disabled:opacity-50 md:col-span-3">{busy ? "Menyimpan..." : "Buat ujian draft"}</button>
      </form>
      <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-slate-800"><tr>{["Judul", "Mapel", "Durasi", "Token", "Status", "Soal"].map((heading) => <th key={heading} className="px-4 py-3">{heading}</th>)}</tr></thead>
          <tbody>
            {exams.map((exam) => (
              <tr key={exam.id} className="border-t border-slate-800">
                <td className="px-4 py-3">{exam.title}</td><td className="px-4 py-3">{exam.subjectName ?? "—"}</td><td className="px-4 py-3">{exam.durationMinutes} menit</td><td className="px-4 py-3 font-mono">{exam.token ?? "—"}</td><td className="px-4 py-3 capitalize">{exam.status}</td><td className="px-4 py-3"><Link className="text-violet-400 hover:underline" href={`/guru/ujian/${exam.id}`}>Kelola soal →</Link></td>
              </tr>
            ))}
            {exams.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Belum ada ujian yang dibuat.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
