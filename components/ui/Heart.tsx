/** The like sign. Decorative: whatever shows it also gives a spoken name. */
export function Heart({ filled }: { filled: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill={filled ? "var(--red)" : "none"} stroke="var(--red)" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 21s-7.5-4.7-9.6-9.2C.9 8.5 2.7 4.8 6.3 4.8c2.3 0 4 1.2 5.7 3.4 1.7-2.2 3.4-3.4 5.7-3.4 3.6 0 5.4 3.7 3.9 7C19.500 16.300 12 21 12 21z" />
    </svg>
  );
}
