import { and, eq } from "drizzle-orm";
import { db } from "./turso";
import { examParticipants, studentAnswers } from "./schema";

export async function submitAttempt(participantId: number, studentId: number, examId: number) {
  if (!db) throw new Error("Database belum dikonfigurasi.");
  const answers = await db.select({ scoreEarned: studentAnswers.scoreEarned })
    .from(studentAnswers)
    .where(and(eq(studentAnswers.studentId, studentId), eq(studentAnswers.examId, examId)));
  const score = answers.reduce((total, answer) => total + (answer.scoreEarned ?? 0), 0);
  const updated = await db.update(examParticipants)
    .set({ status: "submitted", submittedAt: new Date().toISOString(), score })
    .where(and(eq(examParticipants.id, participantId), eq(examParticipants.status, "started")))
    .returning({ id: examParticipants.id });
  return { score, submitted: updated.length > 0 };
}
