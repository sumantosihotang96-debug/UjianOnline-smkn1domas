import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { readSessionCookie } from "@/lib/auth";
import { getStudentExamAccess, isExamOpen } from "@/lib/student-exam";
import { db } from "@/lib/turso";
import { examParticipants } from "@/lib/schema";

function distanceMeters(latitudeA: number, longitudeA: number, latitudeB: number, longitudeB: number) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(latitudeB - latitudeA);
  const longitudeDelta = radians(longitudeB - longitudeA);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(latitudeA)) * Math.cos(radians(latitudeB)) * Math.sin(longitudeDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export async function POST(request: Request, context: { params: { id: string } }) {
  const session = readSessionCookie(cookies().get("exam_session")?.value);
  if (!session || session.role !== "siswa") return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  const examId = Number(context.params.id);
  if (!Number.isSafeInteger(examId) || examId < 1) return NextResponse.json({ message: "ID ujian tidak valid." }, { status: 400 });
  if (!db) return NextResponse.json({ message: "Database belum dikonfigurasi." }, { status: 503 });
  const access = await getStudentExamAccess(session, examId);
  if (!access.ok) return NextResponse.json({ message: access.error }, { status: access.status });
  const { participant } = access;
  if (!["published", "running"].includes(participant.examStatus ?? "")) return NextResponse.json({ message: "Ujian belum dibuka." }, { status: 409 });
  const now = Date.now();
  const startsAt = participant.startTime ? Date.parse(participant.startTime) : null;
  const scheduleStarted = startsAt === null || (Number.isFinite(startsAt) && now >= startsAt);
  const scheduleOpen = isExamOpen(participant.startTime, participant.endTime, now);
  const permissionUntil = participant.accessUntil ? Date.parse(participant.accessUntil) : null;
  const hasLatePermission = scheduleStarted && permissionUntil !== null && Number.isFinite(permissionUntil) && now <= permissionUntil;
  if (!scheduleOpen && !hasLatePermission) return NextResponse.json({ message: "Ujian belum dimulai atau jadwalnya sudah berakhir. Minta admin memberi izin khusus jika diperlukan." }, { status: 409 });
  if (participant.participantStatus === "started") return NextResponse.json({ ok: true, startedAt: participant.startedAt });
  if (participant.participantStatus !== "pending") return NextResponse.json({ message: "Percobaan ujian ini sudah dikumpulkan." }, { status: 409 });
  let location: { latitude?: unknown; longitude?: unknown; accuracy?: unknown } = {};
  try {
    const body = await request.json();
    if (body && typeof body === "object") location = body;
  } catch {
    if (participant.isGpsRequired) return NextResponse.json({ message: "Lokasi GPS wajib dikirim untuk ujian ini." }, { status: 400 });
  }
  const gpsExemptionUntil = participant.gpsExemptUntil ? Date.parse(participant.gpsExemptUntil) : null;
  const hasGpsExemption = gpsExemptionUntil !== null && Number.isFinite(gpsExemptionUntil) && now <= gpsExemptionUntil;
  if (participant.isGpsRequired && !hasGpsExemption) {
    const latitude = Number(location.latitude);
    const longitude = Number(location.longitude);
    const accuracy = Number(location.accuracy);
    const radius = participant.gpsRadiusMeters ?? 0;
    if (
      !Number.isFinite(latitude) || latitude < -90 || latitude > 90
      || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
      || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > Math.max(radius * 2, 100)
      || participant.gpsLatitude === null || participant.gpsLongitude === null || radius < 25
    ) {
      return NextResponse.json({ message: "Lokasi tidak terbaca dengan cukup akurat. Periksa izin GPS dan coba lagi di area terbuka." }, { status: 422 });
    }
    const distance = distanceMeters(latitude, longitude, participant.gpsLatitude, participant.gpsLongitude);
    if (distance > radius) {
      return NextResponse.json({ message: `Lokasi Anda terdeteksi sekitar ${Math.round(distance)} meter dari ${participant.gpsLocationName || "lokasi ujian"}, di luar radius ${radius} meter.` }, { status: 403 });
    }
  }
  const startedAt = new Date().toISOString();
  const updated = await db.update(examParticipants).set({ status: "started", startedAt })
    .where(and(eq(examParticipants.id, participant.participantId), eq(examParticipants.status, "pending")))
    .returning({ startedAt: examParticipants.startedAt });
  if (!updated[0]) return NextResponse.json({ message: "Ujian sudah dimulai dari sesi lain." }, { status: 409 });
  return NextResponse.json({ ok: true, startedAt: updated[0].startedAt });
}
