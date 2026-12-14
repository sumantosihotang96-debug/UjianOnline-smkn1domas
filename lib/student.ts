import { eq, or } from "drizzle-orm";
import { AppUser } from "./auth";
import { db } from "./turso";
import { students } from "./schema";

export async function resolveStudent(session: AppUser) {
  if (!db) return null;
  const byUserId = await db.select().from(students).where(eq(students.userId, session.id)).limit(1);
  if (byUserId[0]) return byUserId[0];
  const byNisn = await db.select().from(students).where(eq(students.nisn, session.username)).limit(1);
  return byNisn[0] ?? null;
}
