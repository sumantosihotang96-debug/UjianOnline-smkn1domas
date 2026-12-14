"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Exam = {
  id: number;
  title: string;
  subjectName: string | null;
  durationMinutes: number | null;
  startTime: string | null;
  endTime: string | null;
  examStatus: string | null;
  participantStatus: string | null;
  accessUntil: string | null;
  gpsExemptUntil: string | null;
};

function scheduleLabel(exam: Exam) {
  const now = Date.now();
  const start = exam.startTime ? Date.parse(exam.startTime) : null;
  const end = exam.endTime ? Date.parse(exam.endTime) : null;
  if (exam.participantStatus === "started") return "Sedang dikerjakan";
  const accessUntil = exam.accessUntil ? Date.parse(exam.accessUntil) : null;
  if (accessUntil !== null && now <= accessUntil) return `Izin khusus berlaku sampai ${new Date(accessUntil).toLocaleString("id-ID")}`;
  const gpsExemptUntil = exam.gpsExemptUntil ? Date.parse(exam.gpsExemptUntil) : null;
  if (gpsExemptUntil !== null && now <= gpsExemptUntil) return `Pengecualian GPS berlaku sampai ${new Date(gpsExemptUntil).toLocaleString("id-ID")}`;
  if (start !== null && now < start) return `Dimulai ${new Date(start).toLocaleString("id-ID")}`;
  if (end !== null && now > end) return "Jadwal berakhir";
  return "Siap dikerjakan";
}

export default function StudentExams() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/siswa/exams", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Gagal memuat ujian.");
    setExams(data);
  }, []);

  useEffect(() => { void load().catch((error) => setMessage(error.message)); }, [load]);

  return (
    <section className="mt-8 space-y-3">
      <h2 className="text-xl font-semibold">Ujian Anda</h2>
      {message && <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-100">{message}</p>}
      {exams.map((exam) => (
        <article key={exam.id} className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 p-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-semibold">{exam.title}</h3>
            <p className="mt-1 text-sm text-slate-400">{exam.subjectName ?? "Mata pelajaran"} · {exam.durationMinutes} menit</p>
            <p className="mt-1 text-sm text-slate-400">{scheduleLabel(exam)}</p>
          </div>
          <Link href={`/siswa/ujian/${exam.id}`} className="rounded-lg bg-emerald-600 px-4 py-2 text-center font-medium hover:bg-emerald-500">Buka ujian</Link>
        </article>
      ))}
      {!message && exams.length === 0 && <p className="rounded-xl border border-slate-800 p-5 text-slate-400">Belum ada ujian yang dijadwalkan untuk Anda.</p>}
    </section>
  );
}
