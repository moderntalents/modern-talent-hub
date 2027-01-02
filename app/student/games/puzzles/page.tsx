import type { Metadata } from "next";
import { ChessPuzzles } from "@/components/games/ChessPuzzles";
import { GamesTop } from "@/components/games/GamesTop";

export const metadata: Metadata = { title: "Chess puzzles — Modern Talent Hub" };

export default function PuzzlesPage() {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <GamesTop title="🧩 Chess puzzles" text="Find the move that forces checkmate. Each puzzle has one right answer." />
      <ChessPuzzles />
    </div>
  );
}
