import type { Metadata } from "next";
import { ChessPractice } from "@/components/games/ChessPractice";
import { GamesTop } from "@/components/games/GamesTop";

export const metadata: Metadata = { title: "Chess practice — Modern Talent Hub" };

export default function PracticePage() {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <GamesTop title="🤖 Chess against the computer" text="Take your time: there is no clock, and you can take moves back. These games aren't counted." />
      <ChessPractice />
    </div>
  );
}
