"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Participant = {
  participantId: number;
  studentId: number;
  name: string;
  nisn: string;
  className: string | null;
  status: string | null;
  accessUntil: string | null;
  gpsExemptUntil: string | null;
};
type PageData = {
  exam: { id: number; title: string; startTime: string | null; endTime: string | null; status: string | null };
  participants: Participant[];
};

function toLocalInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export default function ExamParticipantsPage({ params }: { params: { id: string } }) {
  const [data, setData] = useState<PageData | null>(null);
  const [values, setValues] = useState<Record<number, string>>({});
  const [gpsValues, setGpsValues] = useState<Record<number, string>>({});
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    const response = await fetch(`/api/admin/exams/${params.id}/participants`, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Gagal memuat peserta.");
    setData(result);
    setValues(Object.fromEntries(result.participants.map((participant: Participant) => [participant.participantId, toLocalInput(participant.accessUntil)])));
    setGpsValues(Object.fromEntries(result.participants.map((participant: Participant) => [participant.participantId, toLocalInput(participant.gpsExemptUntil)])));
  }, [params.id]);

  useEffect(() => { void load().catch((error) => setMessage(error.message)); }, [load]);

  async function save(participant: Participant) {
    setBusyId(participant.participantId);
    setMessage("");
    try {
      const localValue = values[participant.participantId] ?? "";
      const response = await fetch(`/api/admin/exams/${params.id}/participants`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participantId: participant.participantId,
          accessUntil: localValue ? new Date(localValue).toISOString() : null,
          gpsExemptUntil: gpsValues[participant.participantId] ? new Date(gpsValues[participant.participantId]).toISOString() : null,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Gagal menyimpan izin.");
      const lateAccessMessage = localValue
        ? `Izin terlambat sampai ${new Date(result.accessUntil).toLocaleString("id-ID")}`
        : "Izin terlambat dicabut";
      const gpsValue = gpsValues[participant.participantId] ?? "";
      const gpsMessage = gpsValue
        ? `Pengecualian GPS sampai ${new Date(result.gpsExemptUntil).toLocaleString("id-ID")}`
        : "Pengecualian GPS dicabut";
      setMessage(`${lateAccessMessage}; ${gpsMessage} untuk ${participant.name}.`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gagal mengubah izin.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <Link href="/admin/ujian" className="text-sm text-sky-400 hover:underline">← Kembali ke ujian</Link>
        <p className="mt-4 text-sm uppercase tracking-widest text-sky-400">Izin khusus peserta</p>
        <h1 className="mt-2 text-3xl font-bold">{data?.exam.title ?? "Memuat ujian..."}</h1>
        <p className="mt-2 text-slate-400">Atur izin terlambat dan/atau pengecualian GPS per peserta. Pengecualian GPS hanya melewati pemeriksaan radius hingga waktu kedaluwarsa; durasi ujian tetap dihitung sejak siswa mulai.</p>
      </header>
      {message && <p role="status" className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100">{message}</p>}
      <section className="space-y-3">
        {data?.participants.map((participant) => (
          <article key={participant.participantId} className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 md:grid-cols-[1fr_240px_240px_auto] md:items-end">
            <div>
              <h2 className="font-semibold">{participant.name}</h2>
              <p className="mt-1 text-sm text-slate-400">NISN {participant.nisn}{participant.className ? ` · ${participant.className}` : ""} · Status: {participant.status}</p>
              {participant.accessUntil && <p className="mt-1 text-xs text-amber-300">Izin berlaku sampai {new Date(participant.accessUntil).toLocaleString("id-ID")}</p>}
              {participant.gpsExemptUntil && <p className="mt-1 text-xs text-sky-300">Pengecualian GPS sampai {new Date(participant.gpsExemptUntil).toLocaleString("id-ID")}</p>}
            </div>
            <label className="text-sm text-slate-300">Boleh mulai sampai
              <input disabled={participant.status !== "pending"} type="datetime-local" value={values[participant.participantId] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [participant.participantId]: event.target.value }))} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 disabled:opacity-50" />
            </label>
            <label className="text-sm text-slate-300">Lewati GPS sampai
              <input disabled={participant.status !== "pending"} type="datetime-local" value={gpsValues[participant.participantId] ?? ""} onChange={(event) => setGpsValues((current) => ({ ...current, [participant.participantId]: event.target.value }))} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 disabled:opacity-50" />
            </label>
            <button disabled={busyId === participant.participantId || participant.status !== "pending"} onClick={() => void save(participant)} className="rounded-lg bg-sky-600 px-4 py-2.5 font-semibold disabled:opacity-50">{busyId === participant.participantId ? "Menyimpan..." : "Simpan izin"}</button>
          </article>
        ))}
        {data?.participants.length === 0 && <p className="rounded-xl border border-slate-800 p-6 text-center text-slate-400">Belum ada peserta pada ujian ini.</p>}
      </section>
    </div>
  );
}
