/** Shown the moment a link is tapped, while the page itself is still on its way. Used by the loading.tsx files. */
export default function PageLoading() {
  return (
    <div role="status" className="flex flex-col gap-5">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="flex animate-pulse flex-col gap-5 motion-reduce:animate-none">
        <div className="h-7 w-1/2 rounded-full bg-line" />
        <div className="h-28 rounded-2xl bg-line" />
        <div className="h-20 rounded-2xl bg-line" />
        <div className="h-20 rounded-2xl bg-line" />
      </div>
    </div>
  );
}
