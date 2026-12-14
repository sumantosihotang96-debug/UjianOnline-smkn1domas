"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Exam = {
  id: number;
  title: string;
  subjectName: string | null;
  durationMinutes: number | null;
  maxViolations: number;
  violationCount: number;
  isGpsRequired: boolean | null;
  gpsLocationName: string | null;
  gpsRadiusMeters: number | null;
  status: string | null;
  token: string | null;
  startTime: string | null;
  endTime: string | null;
};
type Subject = { id: number; name: string };
type Student = { id: number; nisn: string; name: string; className: string | null };

function localDateTime(value: string | null) {
  if (!value) return "Jadwal belum ditetapkan";
  return new Date(value).toLocaleString("id-ID");
}

export default function ExamsPage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [duration, setDuration] = useState("60");
  const [maxViolations, setMaxViolations] = useState("3");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [studentIds, setStudentIds] = useState<number[]>([]);
  const [isGpsRequired, setIsGpsRequired] = useState(false);
  const [gpsLocationName, setGpsLocationName] = useState("");
  const [gpsLatitude, setGpsLatitude] = useState("");
  const [gpsLongitude, setGpsLongitude] = useState("");
  const [gpsRadiusMeters, setGpsRadiusMeters] = useState("100");
  const [gpsMessage, setGpsMessage] = useState("");
  const [gettingGps, setGettingGps] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [examResponse, subjectResponse, studentResponse] = await Promise.all([
      fetch("/api/admin/exams", { cache: "no-store" }),
      fetch("/api/admin/data/mata-pelajaran", { cache: "no-store" }),
      fetch("/api/admin/data/siswa", { cache: "no-store" }),
    ]);
    const [examData, subjectData, studentData] = await Promise.all([examResponse.json(), subjectResponse.json(), studentResponse.json()]);
    if (!examResponse.ok) throw new Error(examData.message || "Tidak dapat memuat ujian.");
    if (!subjectResponse.ok) throw new Error(subjectData.message || "Tidak dapat memuat mata pelajaran.");
    if (!studentResponse.ok) throw new Error(studentData.message || "Tidak dapat memuat daftar siswa.");
    setExams(examData);
    setSubjects(subjectData);
    setStudents(studentData);
  }, []);

  useEffect(() => { void load().catch((error) => setMessage(error.message)); }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          subjectId,
          durationMinutes: duration,
          maxViolations,
          startTime: startTime ? new Date(startTime).toISOString() : "",
          endTime: endTime ? new Date(endTime).toISOString() : "",
          studentIds,
          isGpsRequired,
          gpsLocationName,
          gpsLatitude,
          gpsLongitude,
          gpsRadiusMeters,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Gagal membuat ujian.");
      setMessage(`Ujian draft dibuat. Token mapel: ${data.token}. Tambahkan soal, lalu publikasikan.`);
      setTitle("");
      setStudentIds([]);
      setStartTime("");
      setEndTime("");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gagal membuat ujian.");
    } finally {
      setBusy(false);
    }
  }

  async function publish(examId: number) {
    if (!window.confirm("Publikasikan ujian ini untuk siswa terpilih sesuai jadwal?")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/exams/${examId}`, { method: "PATCH" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Gagal mempublikasikan ujian.");
      setMessage("Ujian dipublikasikan. Ujian akan muncul di dashboard siswa sesuai jadwal.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gagal mempublikasikan ujian.");
    } finally {
      setBusy(false);
    }
  }

  function toggleStudent(id: number) {
    setStudentIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setGpsMessage("Browser/perangkat tidak mendukung lokasi. Masukkan koordinat secara manual.");
      return;
    }
    setGettingGps(true);
    setGpsMessage("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsLatitude(position.coords.latitude.toFixed(7));
        setGpsLongitude(position.coords.longitude.toFixed(7));
        setGpsMessage(`Titik saat ini terisi. Akurasi perkiraan perangkat ±${Math.round(position.coords.accuracy)} meter.`);
        setGettingGps(false);
      },
      (error) => {
        const reason = error.code === error.PERMISSION_DENIED
          ? "Izin lokasi ditolak. Izinkan akses lokasi di browser lalu coba lagi."
          : error.code === error.TIMEOUT
            ? "Lokasi belum terbaca. Coba lagi di area terbuka."
            : "Lokasi tidak tersedia. Periksa GPS perangkat.";
        setGpsMessage(reason);
        setGettingGps(false);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <p className="text-sm uppercase tracking-widest text-sky-400">Manajemen ujian</p>
        <h1 className="mt-2 text-3xl font-bold">Ujian dan jadwal</h1>
        <p className="mt-2 text-slate-400">Admin menentukan jadwal, peserta, dan batas pelanggaran. Setelah guru menambahkan soal, admin memublikasikan ujian.</p>
      </header>
      {message && <p role="status" className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100">{message}</p>}
      <form onSubmit={create} className="grid gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 md:grid-cols-2">
        <label className="text-sm text-slate-300">Judul ujian
          <input required minLength={3} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
        </label>
        <label className="text-sm text-slate-300">Mata pelajaran
          <select required value={subjectId} onChange={(event) => setSubjectId(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5">
            <option value="">Pilih mata pelajaran</option>
            {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
        </label>
        <label className="text-sm text-slate-300">Waktu mulai
          <input required type="datetime-local" value={startTime} onChange={(event) => setStartTime(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
        </label>
        <label className="text-sm text-slate-300">Waktu selesai
          <input required type="datetime-local" value={endTime} onChange={(event) => setEndTime(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
        </label>
        <label className="text-sm text-slate-300">Durasi pengerjaan (menit)
          <input required type="number" min="1" max="600" value={duration} onChange={(event) => setDuration(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
        </label>
        <label className="text-sm text-slate-300">Batas pelanggaran
          <input required type="number" min="0" max="100" value={maxViolations} onChange={(event) => setMaxViolations(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
          <span className="mt-1 block text-xs text-slate-500">Ujian otomatis terkumpul saat jumlah pelanggaran melewati angka ini.</span>
        </label>
        <fieldset className="rounded-xl border border-slate-700 p-4 md:col-span-2">
          <label className="flex items-center gap-3 font-medium text-slate-200">
            <input type="checkbox" checked={isGpsRequired} onChange={(event) => setIsGpsRequired(event.target.checked)} />
            Wajib berada di lokasi ujian (GPS)
          </label>
          <p className="mt-2 text-xs text-slate-500">GPS diperiksa saat siswa memulai ujian. Lokasi hanya digunakan untuk pemeriksaan ini.</p>
          {isGpsRequired && <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <button type="button" disabled={gettingGps} onClick={useCurrentLocation} className="rounded-lg border border-sky-500/50 px-4 py-2 text-sm text-sky-200 hover:bg-sky-500/10 disabled:opacity-50">
                {gettingGps ? "Mencari lokasi..." : "Gunakan lokasi saya sekarang"}
              </button>
              <p role="status" className="mt-2 text-xs text-slate-400">{gpsMessage || "Tekan tombol ini di lokasi sekolah untuk menjadikannya titik pusat, atau isi koordinat secara manual."}</p>
            </div>
            <label className="text-sm text-slate-300">Nama lokasi
              <input required maxLength={120} value={gpsLocationName} onChange={(event) => setGpsLocationName(event.target.value)} placeholder="Contoh: SMKN 1 Domas" className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
            </label>
            <label className="text-sm text-slate-300">Radius (meter)
              <input required type="number" min="25" max="5000" value={gpsRadiusMeters} onChange={(event) => setGpsRadiusMeters(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
            </label>
            <label className="text-sm text-slate-300">Latitude
              <input required type="number" min="-90" max="90" step="any" value={gpsLatitude} onChange={(event) => setGpsLatitude(event.target.value)} placeholder="-6.200000" className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
            </label>
            <label className="text-sm text-slate-300">Longitude
              <input required type="number" min="-180" max="180" step="any" value={gpsLongitude} onChange={(event) => setGpsLongitude(event.target.value)} placeholder="106.816666" className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
            </label>
            <p className="text-xs text-slate-500 md:col-span-2">Ambil koordinat titik sekolah dari pin Google Maps. Di dalam gedung, akurasi GPS bisa kurang baik; sediakan pengawas untuk membantu jika lokasi gagal terdeteksi.</p>
          </div>}
        </fieldset>
        <fieldset className="rounded-xl border border-slate-700 p-3 md:col-span-2">
          <legend className="px-2 text-sm text-slate-300">Siswa peserta ({studentIds.length} dipilih)</legend>
          <div className="max-h-56 space-y-2 overflow-auto">
            {students.map((student) => (
              <label key={student.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-800">
                <input type="checkbox" checked={studentIds.includes(student.id)} onChange={() => toggleStudent(student.id)} />
                <span>{student.name} · NISN {student.nisn}{student.className ? ` · ${student.className}` : ""}</span>
              </label>
            ))}
            {students.length === 0 && <p className="text-sm text-amber-300">Belum ada data siswa. Tambahkan siswa terlebih dahulu.</p>}
          </div>
        </fieldset>
        <button disabled={busy || subjects.length === 0 || !studentIds.length} className="rounded-lg bg-sky-600 px-4 py-2.5 font-semibold disabled:opacity-50 md:col-span-2">
          {busy ? "Menyimpan..." : "Buat ujian draft"}
        </button>
      </form>
      <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-slate-800"><tr>{["Judul", "Mata pelajaran", "Jadwal", "GPS", "Durasi", "Batas pelanggaran", "Pelanggaran tercatat", "Token", "Status", "Tindakan"].map((heading) => <th key={heading} className="px-4 py-3">{heading}</th>)}</tr></thead>
          <tbody>
            {exams.map((exam) => (
              <tr key={exam.id} className="border-t border-slate-800">
                <td className="px-4 py-3">{exam.title}</td>
                <td className="px-4 py-3">{exam.subjectName ?? "—"}</td>
                <td className="px-4 py-3">{localDateTime(exam.startTime)}<br />s/d {localDateTime(exam.endTime)}</td>
                <td className="px-4 py-3">{exam.isGpsRequired ? `${exam.gpsLocationName ?? "Lokasi"} · ${exam.gpsRadiusMeters} m` : "Nonaktif"}</td>
                <td className="px-4 py-3">{exam.durationMinutes} menit</td>
                <td className="px-4 py-3">{exam.maxViolations}</td>
                <td className="px-4 py-3">{exam.violationCount}</td>
                <td className="px-4 py-3 font-mono">{exam.token ?? "—"}</td>
                <td className="px-4 py-3 capitalize">{exam.status}</td>
                <td className="space-y-2 px-4 py-3">
                  <Link className="block text-sky-400 hover:underline" href={`/admin/ujian/${exam.id}`}>Kelola soal</Link>
                  <Link className="block text-sky-400 hover:underline" href={`/admin/ujian/${exam.id}/peserta`}>Izin peserta</Link>
                  {exam.status === "draft" && <button disabled={busy} onClick={() => void publish(exam.id)} className="text-emerald-400 hover:underline disabled:opacity-50">Publikasikan</button>}
                </td>
              </tr>
            ))}
            {exams.length === 0 && <tr><td colSpan={10} className="px-4 py-8 text-center text-slate-500">Belum ada ujian.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
