"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Option = { id: number; label: string; text: string; imageUrl: string | null };
type Question = { id: number; questionText: string; imageUrl: string | null; points: number | null; options: Option[]; selectedOptionId: string | null };
type ExamData = {
  exam: { id: number; title: string; durationMinutes: number | null; startTime: string | null; endTime: string | null; maxViolations: number; isGpsRequired: boolean | null; gpsLocationName: string | null; gpsRadiusMeters: number | null; status: string | null };
  participant: { status: string | null; startedAt: string | null; violationCount: number | null; accessUntil: string | null; gpsExemptUntil: string | null };
  questions?: Question[];
};
type WakeLock = { release: () => Promise<void>; addEventListener: (type: "release", listener: () => void) => void };
type NavigatorWithWakeLock = Navigator & { wakeLock?: { request: (type: "screen") => Promise<WakeLock> } };

export default function StudentExamPage({ params }: { params: { id: string } }) {
  const [data, setData] = useState<ExamData | null>(null);
  const [message, setMessage] = useState("");
  const [current, setCurrent] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const [savingQuestion, setSavingQuestion] = useState<number | null>(null);
  const [screenAwake, setScreenAwake] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const wakeLockRef = useRef<WakeLock | null>(null);
  const hiddenReportedRef = useRef(false);
  const fullscreenReportedRef = useRef(false);
  const reportingRef = useRef(false);

  const load = useCallback(async () => {
    const response = await fetch(`/api/siswa/exams/${params.id}`, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Gagal membuka ujian.");
    setData(result);
  }, [params.id]);

  useEffect(() => { void load().catch((error) => setMessage(error.message)); }, [load]);

  const questions = data?.questions ?? [];
  const selectedQuestion = questions[current];
  const isStarted = data?.participant.status === "started";
  const isSubmitted = ["submitted", "completed"].includes(data?.participant.status ?? "");

  const reportViolation = useCallback(async (type: "tab_hidden" | "fullscreen_exit") => {
    if (reportingRef.current || !isStarted || isSubmitted) return;
    reportingRef.current = true;
    try {
      const response = await fetch(`/api/siswa/exams/${params.id}/violations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
        keepalive: true,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Tidak dapat mencatat pelanggaran.");
      if (result.submitted) {
        setData((currentData) => currentData ? { ...currentData, participant: { ...currentData.participant, status: "submitted", violationCount: result.violationCount ?? currentData.participant.violationCount } } : currentData);
        setMessage(result.message || "Ujian dikumpulkan otomatis karena batas pelanggaran terlampaui.");
        await wakeLockRef.current?.release().catch(() => undefined);
        wakeLockRef.current = null;
        setScreenAwake(false);
      } else {
        setData((currentData) => currentData ? { ...currentData, participant: { ...currentData.participant, violationCount: result.violationCount } } : currentData);
        setMessage(`Pelanggaran dicatat (${result.violationCount}/${result.maxViolations} diizinkan).`);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Pelanggaran tidak dapat dicatat karena koneksi.");
    } finally {
      reportingRef.current = false;
    }
  }, [isStarted, isSubmitted, params.id]);

  const requestWakeLock = useCallback(async () => {
    if (wakeLockRef.current) return;
    const wakeLockApi = (navigator as NavigatorWithWakeLock).wakeLock;
    if (!wakeLockApi) {
      setScreenAwake(false);
      return;
    }
    try {
      const lock = await wakeLockApi.request("screen");
      wakeLockRef.current = lock;
      setScreenAwake(true);
      lock.addEventListener("release", () => {
        if (wakeLockRef.current === lock) {
          wakeLockRef.current = null;
          setScreenAwake(false);
        }
      });
    } catch {
      setScreenAwake(false);
    }
  }, []);

  const enterFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      setFullscreen(Boolean(document.fullscreenElement));
    } catch {
      setFullscreen(false);
      setMessage("Browser/perangkat tidak mengizinkan mode layar penuh. Anda tetap dapat melanjutkan, tetapi kejadian keluar layar tidak dapat dipantau sepenuhnya.");
    }
    await requestWakeLock();
  }, [requestWakeLock]);

  const submitExam = useCallback(async (automatic = false) => {
    if (!automatic && !window.confirm("Kumpulkan ujian sekarang? Jawaban yang belum dijawab akan tetap kosong.")) return;
    try {
      const response = await fetch(`/api/siswa/exams/${params.id}/submit`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Gagal mengumpulkan ujian.");
      setData((currentData) => currentData ? { ...currentData, participant: { ...currentData.participant, status: "submitted" } } : currentData);
      setMessage(automatic ? "Waktu ujian habis. Jawaban telah dikumpulkan." : "Ujian berhasil dikumpulkan.");
      await wakeLockRef.current?.release().catch(() => undefined);
      wakeLockRef.current = null;
      setScreenAwake(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gagal mengumpulkan ujian.");
    }
  }, [params.id]);

  async function startExam() {
    try {
      setMessage("");
      const examData = data;
      if (!examData) return;
      let location: { latitude: number; longitude: number; accuracy: number } | null = null;
      const gpsExemptUntil = examData.participant.gpsExemptUntil ? Date.parse(examData.participant.gpsExemptUntil) : null;
      const gpsExemptionActive = gpsExemptUntil !== null && Date.now() <= gpsExemptUntil;
      if (Boolean(examData.exam.isGpsRequired) && !gpsExemptionActive) {
        if (!navigator.geolocation) {
          setMessage("Perangkat atau browser ini tidak mendukung GPS. Minta bantuan pengawas.");
          return;
        }
        try {
          const position = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
          });
          location = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          };
        } catch (error) {
          const geoError = error as GeolocationPositionError;
          const reason = geoError.code === geoError.PERMISSION_DENIED
            ? "Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini lalu coba lagi."
            : geoError.code === geoError.TIMEOUT
              ? "Lokasi belum terbaca. Coba lagi di area yang lebih terbuka."
              : "Lokasi tidak tersedia. Periksa GPS perangkat dan coba lagi.";
          setMessage(`${reason} Jika masalah berlanjut, minta bantuan pengawas.`);
          return;
        }
      }
      await enterFullscreen();
      const response = await fetch(`/api/siswa/exams/${params.id}/start`, {
        method: "POST",
        headers: location ? { "Content-Type": "application/json" } : undefined,
        body: location ? JSON.stringify(location) : undefined,
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.message || "Ujian belum dapat dimulai.");
        return;
      }
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Ujian gagal dimulai. Periksa koneksi internet.");
    }
  }

  useEffect(() => {
    if (!isStarted || isSubmitted) return;
    const onVisibilityChange = () => {
      if (document.hidden) {
        if (!hiddenReportedRef.current) {
          hiddenReportedRef.current = true;
          void reportViolation("tab_hidden");
        }
        void wakeLockRef.current?.release().catch(() => undefined);
        wakeLockRef.current = null;
        setScreenAwake(false);
      } else {
        hiddenReportedRef.current = false;
        void requestWakeLock();
      }
    };
    const onFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setFullscreen(active);
      if (active) {
        fullscreenReportedRef.current = false;
      } else if (!document.hidden && !fullscreenReportedRef.current) {
        fullscreenReportedRef.current = true;
        void reportViolation("fullscreen_exit");
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    if (document.fullscreenElement) setFullscreen(true);
    void requestWakeLock();
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, [isStarted, isSubmitted, reportViolation, requestWakeLock]);

  useEffect(() => {
    if (!isStarted || !data?.participant.startedAt || !data.exam.durationMinutes || isSubmitted) return;
    const updateRemaining = () => {
      const durationDeadline = Date.parse(data.participant.startedAt!) + data.exam.durationMinutes! * 60_000;
      const startedAfterSchedule = Boolean(data.exam.endTime && Date.parse(data.participant.startedAt!) > Date.parse(data.exam.endTime));
      const scheduleDeadline = !startedAfterSchedule && data.exam.endTime ? Date.parse(data.exam.endTime) : Number.POSITIVE_INFINITY;
      const deadline = Math.min(durationDeadline, scheduleDeadline);
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemainingSeconds(seconds);
      if (seconds === 0) void submitExam(true);
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [data?.participant.startedAt, data?.exam.durationMinutes, data?.exam.endTime, isStarted, isSubmitted, submitExam]);

  async function selectOption(question: Question, option: Option) {
    setSavingQuestion(question.id);
    setMessage("");
    try {
      const response = await fetch(`/api/siswa/exams/${params.id}/answers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: question.id, optionId: option.id }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.submitted) setData((currentData) => currentData ? { ...currentData, participant: { ...currentData.participant, status: "submitted" } } : currentData);
        throw new Error(result.message || "Gagal menyimpan jawaban.");
      }
      setData((currentData) => currentData ? {
        ...currentData,
        questions: currentData.questions?.map((item) => item.id === question.id ? { ...item, selectedOptionId: String(option.id) } : item),
      } : currentData);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gagal menyimpan jawaban.");
    } finally {
      setSavingQuestion(null);
    }
  }

  const clockLabel = useMemo(() => {
    if (remainingSeconds === null) return "";
    const minutes = Math.floor(remainingSeconds / 60).toString().padStart(2, "0");
    const seconds = (remainingSeconds % 60).toString().padStart(2, "0");
    return `${minutes}:${seconds}`;
  }, [remainingSeconds]);

  if (!data) return <main className="min-h-screen bg-slate-950 p-6 text-white">{message || "Memuat ujian..."}</main>;
  const exam = data.exam;
  const gpsExemptUntil = data.participant.gpsExemptUntil ? Date.parse(data.participant.gpsExemptUntil) : null;
  const gpsExemptionActive = gpsExemptUntil !== null && Date.now() <= gpsExemptUntil;
  const examGpsRequired = Boolean(exam.isGpsRequired) && !gpsExemptionActive;

  if (!isStarted && !isSubmitted) {
    const start = exam.startTime ? Date.parse(exam.startTime) : null;
    const end = exam.endTime ? Date.parse(exam.endTime) : null;
    const overrideUntil = data.participant.accessUntil ? Date.parse(data.participant.accessUntil) : null;
    const now = Date.now();
    const scheduleStarted = start === null || now >= start;
    const canStartBySchedule = scheduleStarted && (end === null || now <= end);
    const canStartByPermission = scheduleStarted && overrideUntil !== null && now <= overrideUntil;
    const canStart = ["published", "running"].includes(exam.status ?? "") && (canStartBySchedule || canStartByPermission);
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 p-5 text-white">
        <section className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <p className="text-sm uppercase tracking-widest text-emerald-400">Persiapan ujian</p>
          <h1 className="mt-2 text-2xl font-bold">{exam.title}</h1>
          <p className="mt-3 text-slate-300">Durasi {exam.durationMinutes} menit · Maksimal {exam.maxViolations} pelanggaran yang diizinkan.</p>
          {examGpsRequired && <p className="mt-2 rounded-lg bg-slate-800 p-3 text-sm text-slate-200">Pemeriksaan lokasi wajib diaktifkan: {exam.gpsLocationName} (radius {exam.gpsRadiusMeters} meter). Izinkan akses lokasi saat diminta.</p>}
          {gpsExemptionActive && <p className="mt-2 rounded-lg bg-sky-500/10 p-3 text-sm text-sky-100">Admin memberi pengecualian GPS sampai {new Date(gpsExemptUntil!).toLocaleString("id-ID")}. Anda dapat mulai tanpa pemeriksaan radius.</p>}
          {data.participant.accessUntil && <p className="mt-2 rounded-lg bg-sky-500/10 p-3 text-sm text-sky-100">Admin memberi izin khusus untuk mulai sampai {new Date(data.participant.accessUntil).toLocaleString("id-ID")}.</p>}
          {message && <p role="status" className="mt-4 rounded-lg bg-amber-500/10 p-3 text-sm text-amber-100">{message}</p>}
          {!canStart && <p className="mt-4 rounded-lg bg-slate-800 p-3 text-sm text-slate-300">Ujian belum dibuka atau jadwalnya sudah berakhir.</p>}
          <button disabled={!canStart} onClick={() => void startExam()} className="mt-6 w-full rounded-lg bg-emerald-600 px-4 py-3 font-semibold disabled:cursor-not-allowed disabled:opacity-50">Mulai ujian dalam layar penuh</button>
          <p className="mt-3 text-xs text-slate-500">Mode layar penuh dan pencegah layar tidur bergantung pada dukungan browser/perangkat. Perpindahan tab dan keluar dari fullscreen akan dicatat.</p>
        </section>
      </main>
    );
  }

  if (isSubmitted) {
    return <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-white"><section className="max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center"><h1 className="text-2xl font-bold">Ujian telah dikumpulkan</h1><p className="mt-3 text-slate-300">{message || "Jawaban Anda sudah tersimpan."}</p><a href="/siswa" className="mt-6 inline-block rounded-lg bg-emerald-600 px-4 py-2">Kembali ke dashboard</a></section></main>;
  }

  return (
    <main className="min-h-screen bg-slate-950 p-3 pb-24 text-white sm:p-6">
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/95 py-3 backdrop-blur">
          <div className="min-w-0"><p className="truncate text-sm text-emerald-400">Ujian berlangsung</p><h1 className="truncate font-semibold">{exam.title}</h1></div>
          <div className="shrink-0 rounded-lg bg-slate-800 px-3 py-2 font-mono text-lg" aria-label="Sisa waktu">{clockLabel}</div>
        </header>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className={`rounded-full px-3 py-1 ${fullscreen ? "bg-emerald-900 text-emerald-200" : "bg-amber-900 text-amber-200"}`}>{fullscreen ? "Layar penuh aktif" : "Layar penuh tidak aktif"}</span>
          <span className={`rounded-full px-3 py-1 ${screenAwake ? "bg-emerald-900 text-emerald-200" : "bg-amber-900 text-amber-200"}`}>{screenAwake ? "Layar dijaga tetap aktif" : "Pencegah layar tidur tidak tersedia"}</span>
          <span className="rounded-full bg-slate-800 px-3 py-1">Pelanggaran {data.participant.violationCount ?? 0}/{exam.maxViolations}</span>
        </div>
        {!fullscreen && <button onClick={() => void enterFullscreen()} className="w-full rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-left text-sm text-amber-100">Ketuk untuk kembali ke layar penuh. Keluar dari fullscreen akan dicatat.</button>}
        {!screenAwake && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">Browser tidak dapat mengunci layar tetap aktif saat ini. Atur waktu mati layar pada perangkat jika ujian berlangsung lama.</p>}
        {message && <p role="status" className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100">{message}</p>}
        {selectedQuestion ? (
          <article className="min-h-[55vh] rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-8">
            <p className="text-sm text-slate-400">Soal {current + 1} dari {questions.length} · {selectedQuestion.points ?? 1} poin</p>
            <h2 className="mt-4 whitespace-pre-wrap text-lg font-semibold sm:text-xl">{selectedQuestion.questionText}</h2>
            {selectedQuestion.imageUrl && <img src={selectedQuestion.imageUrl} alt="Gambar soal" className="mt-4 max-h-72 rounded-lg object-contain" />}
            <div className="mt-6 space-y-3">
              {selectedQuestion.options.map((option) => (
                <button key={option.id} disabled={savingQuestion === selectedQuestion.id} onClick={() => void selectOption(selectedQuestion, option)} className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left ${selectedQuestion.selectedOptionId === String(option.id) ? "border-emerald-500 bg-emerald-500/10" : "border-slate-700 hover:border-slate-500"}`}>
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-800 text-sm font-bold">{option.label}</span>
                  <span>{option.text}{option.imageUrl && <img src={option.imageUrl} alt={`Gambar pilihan ${option.label}`} className="mt-2 max-h-40 rounded object-contain" />}</span>
                </button>
              ))}
            </div>
          </article>
        ) : <p className="rounded-xl border border-slate-800 bg-slate-900 p-6">Ujian ini belum memiliki soal. Hubungi pengawas.</p>}
        <div className="flex items-center justify-between gap-3">
          <button disabled={current === 0} onClick={() => setCurrent((value) => Math.max(0, value - 1))} className="rounded-lg bg-slate-800 px-4 py-2 disabled:opacity-40">Sebelumnya</button>
          <span className="text-sm text-slate-400">{questions.filter((question) => question.selectedOptionId).length}/{questions.length} dijawab</span>
          <button disabled={current >= questions.length - 1} onClick={() => setCurrent((value) => Math.min(questions.length - 1, value + 1))} className="rounded-lg bg-slate-800 px-4 py-2 disabled:opacity-40">Berikutnya</button>
        </div>
        <button onClick={() => void submitExam()} className="w-full rounded-lg bg-rose-700 px-4 py-3 font-semibold hover:bg-rose-600">Kumpulkan ujian</button>
      </div>
      <button onClick={() => setPanelOpen((open) => !open)} aria-label="Tampilkan nomor soal" className="fixed bottom-5 right-5 z-20 grid h-14 w-14 place-items-center rounded-full bg-emerald-600 text-lg font-bold shadow-xl">{panelOpen ? "×" : "☷"}</button>
      {panelOpen && <div className="fixed bottom-24 right-5 z-20 grid max-h-[50vh] w-64 grid-cols-5 gap-2 overflow-auto rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">{questions.map((question, index) => <button key={question.id} onClick={() => { setCurrent(index); setPanelOpen(false); }} className={`h-10 rounded-full border text-sm ${index === current ? "border-emerald-400 bg-emerald-600" : question.selectedOptionId ? "border-emerald-700 bg-emerald-950" : "border-slate-700 bg-slate-800"}`}>{index + 1}</button>)}</div>}
    </main>
  );
}
