import Link from "next/link";
import { Dices } from "lucide-react";
import type { ReactNode } from "react";

export function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2 font-display text-lg font-bold">
      <span className="grid size-8 place-items-center rounded-lg bg-accent">
        <Dices className="size-5 text-white" aria-hidden />
      </span>
      Party Gamer
    </Link>
  );
}

export function Page({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 py-6">
      <header>
        <Brand />
      </header>
      <main className="flex flex-col gap-4">
        {title && <h1 className="text-2xl font-bold">{title}</h1>}
        {children}
      </main>
    </div>
  );
}

export const ROOM_COLORS = ["#7c5cff", "#3b9dff", "#3ecf8e", "#f5b84b", "#ff6b7a", "#e879f9", "#22d3ee", "#a3e635"];

export function Avatar({ name, color, size = 36 }: { name: string; color?: number; size?: number }) {
  const hue = color ?? [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded-full font-display font-bold text-bg"
      style={{ width: size, height: size, background: ROOM_COLORS[hue % ROOM_COLORS.length], fontSize: size * 0.42 }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
