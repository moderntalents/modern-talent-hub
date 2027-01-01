import type { ResourceKind } from "@/lib/activities/resources";

const LABEL: Record<ResourceKind, string> = { video: "Video", word: "Word", pdf: "PDF" };
const COLOUR: Record<ResourceKind, string> = { video: "#6D28D9", word: "#185ABD", pdf: "#B3261E" };

/** One icon for each kind of file attached. Nothing at all when there is none. */
export function ResourceIcons({ kinds }: { kinds: ResourceKind[] }) {
  if (kinds.length === 0) return null;
  return (
    <ul aria-label="Attached to this activity" className="mt-2 flex flex-wrap gap-1.5">
      {kinds.map((kind) => (
        <li
          key={kind}
          className="keep-words inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-ink-soft"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 shrink-0">
            {kind === "video" ? (
              <>
                <rect x="1" y="3.5" width="18" height="13" rx="3" fill={COLOUR.video} />
                <path d="M8 7v6l5-3z" fill="#fff" />
              </>
            ) : (
              <>
                <path d="M4 1h8l5 5v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z" fill={COLOUR[kind]} />
                <path d="M12 1v5h5z" fill="#fff" fillOpacity=".55" />
                {kind === "word" ? (
                  <path d="M5 9l1.6 6L9.5 10l2.9 5L14 9" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                ) : (
                  <path d="M6.5 16V9h3.2a2.1 2.1 0 0 1 0 4.2H6.5" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                )}
              </>
            )}
          </svg>
          {LABEL[kind]}
        </li>
      ))}
    </ul>
  );
}
