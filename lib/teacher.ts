import { eq, or } from "drizzle-orm";
import { AppUser } from "./auth";
import { db } from "./turso";
import { teachers } from "./schema";

export async function resolveTeacher(session: AppUser) {
  if (!db) return null;
  const byUserId = await db.select().from(teachers).where(eq(teachers.userId, session.id)).limit(1);
  if (byUserId[0]) return byUserId[0];
  const demoOrName = await db.select().from(teachers).where(or(eq(teachers.fullName, session.fullName), eq(teachers.nip, session.username))).limit(1);
  return demoOrName[0] ?? null;
}
