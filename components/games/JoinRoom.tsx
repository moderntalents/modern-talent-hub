"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { post } from "@/components/games/useRoom";
import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/EmptyState";

/** Uses an invitation and goes straight to its room. A page that is only opened in advance, or by a robot, joins nothing. */
export function JoinRoom({ token }: { token: string }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void post("/api/games", { type: "join", token }).then((a) => {
      if (a.ok && a.room) router.replace(`/student/games/room/${a.room}`);
      else setProblem(a.message ?? "This invitation can't be used.");
    });
  }, [router, token]);
  return (
    <Card className="flex flex-col items-center gap-3 py-10 text-center">
      {problem ? (
        <>
          <h1 className="font-head text-xl font-extrabold">You can&apos;t join this room</h1>
          <p role="alert" className="text-sm text-ink-soft">{problem}</p>
          <LinkButton href="/student/games">Go to Games</LinkButton>
        </>
      ) : <><Spinner /><p role="status" className="text-sm font-semibold">Taking you to the room…</p></>}
    </Card>
  );
}
