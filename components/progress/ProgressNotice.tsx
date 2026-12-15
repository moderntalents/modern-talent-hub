import { cookies } from "next/headers";
import { noticeCookieName, PROGRESS_NOTICE, type NoticeRole } from "@/lib/progress/notice";
import { DismissibleNotice } from "@/components/progress/DismissibleNotice";

/** Shown until the person closes it on this device. Read on the server, so it never flashes up once closed. */
export async function ProgressNotice({ role, userId }: { role: NoticeRole; userId: string }) {
  const cookieName = noticeCookieName(userId);
  if ((await cookies()).has(cookieName)) return null;
  return <DismissibleNotice {...PROGRESS_NOTICE[role]} cookieName={cookieName} />;
}
