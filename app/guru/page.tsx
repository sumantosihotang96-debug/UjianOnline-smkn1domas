import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { readSessionCookie } from "@/lib/auth";

export default function GuruPage() {
  const session = readSessionCookie(cookies().get("exam_session")?.value);
  if (!session || session.role !== "guru") redirect("/login");
  return (
    <main className="min-h-screen bg-slate-950 p-6 text-white">
      <div className="mx-auto max-w-5xl rounded-2xl border border-slate-800 bg-slate-900 p-8">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm uppercase tracking-widest text-violet-400">Dashboard Guru</p>
            <h1 className="mt-2 text-3xl font-bold">Halo, {session.fullName}</h1>
          </div>
          <form action="/api/logout" method="POST">
            <button className="rounded-lg bg-slate-800 px-4 py-2">Keluar</button>
          </form>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <Link href="/guru/ujian" className="rounded-xl border border-slate-800 p-5 hover:border-violet-500">
            <p className="text-lg font-semibold">Ujian Saya</p>
            <p className="mt-2 text-sm text-slate-400">Buat ujian draft dan kelola soal untuk mata pelajaran yang ditugaskan.</p>
          </Link>
          <div className="rounded-xl border border-slate-800 p-5">
            <p className="text-lg font-semibold">Akses terbatas</p>
            <p className="mt-2 text-sm text-slate-400">Guru hanya dapat mengubah ujian miliknya sendiri.</p>
          </div>
        </div>
      </div>
    </main>
  );
}
