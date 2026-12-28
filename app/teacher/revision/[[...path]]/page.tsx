import { ManageRevision } from "@/components/revision/manage/ManageRevision";
import type { Search } from "@/lib/revision/pages";

export const dynamic = "force-dynamic";
export const metadata = { title: "Revision Centre" };

/** Every page of the Revision Centre's teacher side: see components/revision/manage/ManageRevision.tsx. */
export default async function Page({ params, searchParams }: { params: Promise<{ path?: string[] }>; searchParams: Search }) {
  return <ManageRevision base="/teacher/revision" path={(await params).path ?? []} search={await searchParams} />;
}
