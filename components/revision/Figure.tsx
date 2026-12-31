import { IMAGE_BUCKET, describeFigure, isFigure, type Drawing, type Figure as FigureData, type ObjectName, type Shape } from "@/lib/revision/figures";

// Draws the diagram, table or picture that goes with a question. Colours come from the brand tokens, so
// drawings work in light and dark mode.

const line = { fill: "none", stroke: "var(--ink)", strokeWidth: 2 } as const;
const shade = "var(--cyan)";

function Label({ x, y, children, anchor = "middle" }: { x: number; y: number; children: React.ReactNode; anchor?: "start" | "middle" | "end" }) {
  return <text x={x} y={y} textAnchor={anchor} fontSize="13" fontWeight="600" fill="var(--ink)">{children}</text>;
}

function Svg({ w, h, title, children }: { w: number; h: number; title: string; children: React.ReactNode }) {
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={title} className="h-auto w-full" style={{ maxWidth: w * 1.25 }}>
      {children}
    </svg>
  );
}

/** The parts of each scientific drawing: letter, name, and where the label goes. */
const PARTS: Record<Drawing, { name: string; from: [number, number]; to: [number, number] }[]> = {
  plant: [
    { name: "Flower", from: [120, 38], to: [190, 38] },
    { name: "Leaf", from: [150, 98], to: [190, 90] },
    { name: "Stem", from: [103, 130], to: [190, 130] },
    { name: "Roots", from: [128, 185], to: [190, 185] },
  ],
  circuit: [
    { name: "Cell", from: [130, 150], to: [130, 178] },
    { name: "Switch", from: [40, 95], to: [40, 60] },
    { name: "Bulb", from: [130, 30], to: [130, 12] },
    { name: "Wire", from: [220, 95], to: [238, 95] },
  ],
  lever: [
    { name: "Load", from: [45, 45], to: [45, 22] },
    { name: "Fulcrum", from: [110, 115], to: [110, 138] },
    { name: "Effort", from: [235, 45], to: [235, 22] },
  ],
  cell: [
    { name: "Cell wall", from: [170, 35], to: [208, 30] },
    { name: "Nucleus", from: [72, 75], to: [208, 72] },
    { name: "Chloroplast", from: [160, 118], to: [208, 114] },
    { name: "Vacuole", from: [125, 140], to: [208, 156] },
  ],
};

function Artwork({ name }: { name: Drawing }) {
  switch (name) {
    case "plant":
      return (
        <>
          <line x1="20" x2="180" y1="160" y2="160" stroke="var(--orange-deep)" strokeWidth="3" />
          <path d="M100 160 V52" stroke="var(--success)" strokeWidth="6" fill="none" />
          <path d="M100 120 q30 -34 56 -20 q-20 30 -56 20 Z M100 135 q-30 -34 -56 -20 q20 30 56 20 Z" fill="var(--success)" />
          {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="100" cy="24" rx="8" ry="14" fill="var(--red)" transform={`rotate(${a} 100 38)`} />)}
          <circle cx="100" cy="38" r="7" fill="var(--orange)" />
          <path d="M100 160 v36 M100 166 q-20 8 -32 28 M100 166 q20 8 32 28 M100 178 q-10 6 -14 20 M100 178 q10 6 14 20" stroke="var(--orange-deep)" strokeWidth="3" fill="none" />
        </>
      );
    case "circuit":
      return (
        <>
          <path d="M112 150 H40 V108 M40 82 V45 H115 M145 45 H220 V150 H140" {...line} />
          <path d="M40 108 L40 84" {...line} strokeWidth={4} />
          <circle cx="40" cy="108" r="4" fill="var(--ink)" /><circle cx="40" cy="82" r="4" fill="var(--ink)" />
          <circle cx="130" cy="45" r="15" fill="var(--selected)" stroke="var(--ink)" strokeWidth="2" />
          <path d="M120 35 L140 55 M140 35 L120 55" {...line} stroke="var(--on-selected)" />
          <path d="M112 134 V166 M118 142 V158 M118 150 H134 M134 134 V166 M140 142 V158" {...line} />
        </>
      );
    case "lever":
      return (
        <>
          <line x1="20" x2="260" y1="82" y2="82" stroke="var(--ink)" strokeWidth="6" strokeLinecap="round" />
          <path d="M110 85 L92 116 H128 Z" fill="var(--orange)" stroke="var(--ink)" strokeWidth="2" />
          <rect x="27" y="45" width="36" height="34" fill="var(--blue)" stroke="var(--ink)" strokeWidth="2" />
          <path d="M235 45 V74 M228 66 L235 76 L242 66" stroke="var(--red)" strokeWidth="4" fill="none" />
        </>
      );
    case "cell":
      return (
        <>
          <rect x="12" y="16" width="170" height="156" rx="10" fill="var(--success-tint)" stroke="var(--success)" strokeWidth="6" />
          <rect x="19" y="23" width="156" height="142" rx="7" fill="none" stroke="var(--ink)" strokeWidth="1.5" />
          <ellipse cx="98" cy="128" rx="46" ry="24" fill="var(--info-tint)" stroke="var(--blue)" strokeWidth="2" />
          <circle cx="58" cy="70" r="20" fill="var(--orange)" stroke="var(--ink)" strokeWidth="2" /><circle cx="58" cy="70" r="6" fill="var(--ink)" />
          {[[118, 45], [158, 118], [148, 78], [34, 122], [108, 84]].map(([x, y]) => <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="12" ry="7" fill="var(--success)" stroke="var(--ink)" />)}
        </>
      );
  }
}

const SIZE: Record<Drawing, [number, number]> = { plant: [270, 205], circuit: [290, 190], lever: [285, 145], cell: [300, 185] };

/** One thing to count, in a 30 by 30 square. */
function Thing({ item }: { item: ObjectName }) {
  const edge = { stroke: "var(--ink)", strokeWidth: 1.5 } as const;
  switch (item) {
    case "mango": return <><path d="M15 6 q-1 -4 3 -5" fill="none" {...edge} /><path d="M15 6 C25 4 28 14 24 21 C20 28 9 28 5 21 C2 14 6 6 15 6 Z" fill="var(--orange)" {...edge} /><path d="M16 5 q7 -5 10 0 q-5 4 -10 0 Z" fill="var(--success)" /></>;
    case "ball": return <><circle cx="15" cy="15" r="12" fill="var(--cyan)" {...edge} /><path d="M3 15 H27 M15 3 q-9 12 0 24 M15 3 q9 12 0 24" fill="none" {...edge} /></>;
    case "egg": return <path d="M15 3 C22 3 26 13 26 18 C26 24 21 28 15 28 C9 28 4 24 4 18 C4 13 8 3 15 3 Z" fill="var(--warning-tint)" {...edge} />;
    case "star": return <path d="M15 2 L18.8 11 L28 11.6 L21 17.8 L23.2 27 L15 22 L6.8 27 L9 17.8 L2 11.6 L11.2 11 Z" fill="var(--selected)" {...edge} />;
    case "stick": return <rect x="12" y="2" width="6" height="26" rx="3" fill="var(--orange-deep)" {...edge} />;
  }
}

/** One flat shape, in a 60 by 60 square. */
function FlatShape({ shape }: { shape: Shape }) {
  const look = { fill: "var(--info-tint)", stroke: "var(--ink)", strokeWidth: 2.5 } as const;
  switch (shape) {
    case "circle": return <circle cx="30" cy="30" r="24" {...look} />;
    case "square": return <rect x="8" y="8" width="44" height="44" {...look} />;
    case "rectangle": return <rect x="3" y="15" width="54" height="30" {...look} />;
    case "triangle": return <path d="M30 6 L55 52 H5 Z" {...look} />;
    case "oval": return <ellipse cx="30" cy="30" rx="27" ry="16" {...look} />;
  }
}

function draw(f: FigureData) {
  const title = describeFigure(f);
  switch (f.type) {
    case "table":
      return (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            {f.caption && <caption className="pb-2 text-left text-xs font-semibold text-ink-soft">{f.caption}</caption>}
            <thead><tr>{f.headers.map((h, i) => <th key={i} scope="col" className="border border-line bg-surface-2 px-3 py-2 text-left">{h}</th>)}</tr></thead>
            <tbody>{f.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border border-line px-3 py-2">{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    case "bars": {
      const max = Math.max(...f.values);
      const w = f.labels.length * 58 + 20;
      return (
        <>
          {f.caption && <p className="mb-1 text-xs font-semibold text-ink-soft">{f.caption}{f.unit ? ` (${f.unit})` : ""}</p>}
          <Svg w={w} h={180} title={title}>
            {f.values.map((v, i) => {
              const h = (v / max) * 120;
              return (
                <g key={i}>
                  <rect x={i * 58 + 22} y={150 - h} width="34" height={h} rx="3" fill={shade} />
                  <Label x={i * 58 + 39} y={144 - h}>{v}</Label>
                  <Label x={i * 58 + 39} y={168}>{f.labels[i]}</Label>
                </g>
              );
            })}
            <line x1="8" x2={w - 8} y1="150" y2="150" stroke="var(--ink)" strokeWidth="2" />
          </Svg>
        </>
      );
    }
    case "fraction":
      return (
        <Svg w={280} h={60} title={title}>
          {Array.from({ length: f.parts }, (_, i) => (
            <rect key={i} x={10 + (i * 260) / f.parts} y="10" width={260 / f.parts} height="40" fill={i < f.shaded ? shade : "var(--surface)"} stroke="var(--ink)" strokeWidth="2" />
          ))}
        </Svg>
      );
    case "number_line": {
      const at = (n: number) => 20 + ((n - f.from) / (f.to - f.from)) * 280;
      const ticks = Array.from({ length: Math.floor((f.to - f.from) / f.step + 1e-9) + 1 }, (_, i) => Number((f.from + i * f.step).toFixed(6)));
      return (
        <Svg w={320} h={70} title={title}>
          <line x1="8" x2="312" y1="40" y2="40" stroke="var(--ink)" strokeWidth="2" />
          {ticks.map((n) => <g key={n}><line x1={at(n)} x2={at(n)} y1="34" y2="46" stroke="var(--ink)" strokeWidth="2" /><Label x={at(n)} y={62}>{n}</Label></g>)}
          {f.mark !== undefined && <path d={`M${at(f.mark)} 8 V28 M${at(f.mark) - 5} 21 L${at(f.mark)} 30 L${at(f.mark) + 5} 21`} stroke="var(--red)" strokeWidth="3" fill="none" />}
        </Svg>
      );
    }
    case "rectangle":
      return <Svg w={240} h={140} title={title}><rect x="20" y="15" width="150" height="95" {...line} fill="var(--info-tint)" /><Label x={95} y={130}>{f.width}</Label><Label x={178} y={67} anchor="start">{f.height}</Label></Svg>;
    case "triangle":
      return (
        <Svg w={260} h={160} title={title}>
          <path d={f.right ? "M60 20 V125 H200 Z" : "M110 20 L30 125 H210 Z"} {...line} fill="var(--info-tint)" />
          {f.right ? <path d="M60 111 H74 V125" {...line} /> : f.height && <path d="M110 20 V125" {...line} strokeDasharray="5 4" />}
          <Label x={125} y={146}>{f.base}</Label>
          {f.height && <Label x={f.right ? 52 : 118} y={80} anchor={f.right ? "end" : "start"}>{f.height}</Label>}
          {f.side && <Label x={f.right ? 142 : 172} y={64} anchor="start">{f.side}</Label>}
        </Svg>
      );
    case "circle":
      return (
        <Svg w={180} h={160} title={title}>
          <circle cx="90" cy="80" r="65" {...line} fill="var(--info-tint)" /><circle cx="90" cy="80" r="3" fill="var(--ink)" />
          <line x1={f.radius ? 90 : 25} x2="155" y1="80" y2="80" stroke="var(--ink)" strokeWidth="2" /><Label x={f.radius ? 122 : 90} y={72}>{f.radius ?? f.diameter}</Label>
        </Svg>
      );
    case "angle": {
      const rad = (f.degrees * Math.PI) / 180;
      const p = (r: number, a: number) => `${(110 + r * Math.cos(a)).toFixed(1)} ${(100 - r * Math.sin(a)).toFixed(1)}`;
      return (
        <Svg w={220} h={f.degrees > 180 ? 200 : 125} title={title}>
          <path d={`M${p(95, 0)} L110 100 L${p(90, rad)}`} {...line} />
          <path d={`M${p(26, 0)} A26 26 0 ${f.degrees > 180 ? 1 : 0} 0 ${p(26, rad)}`} {...line} stroke="var(--red)" />
          <Label x={110 + 50 * Math.cos(rad / 2)} y={104 - 50 * Math.sin(rad / 2)}>{f.label ?? `${f.degrees}°`}</Label>
        </Svg>
      );
    }
    case "flow":
      return (
        <ol className="flex flex-wrap items-center gap-2 text-sm font-semibold" aria-label={title}>
          {f.steps.map((s, i) => (
            <li key={i} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden="true">→</span>}
              <span className="rounded-xl border border-line bg-surface-2 px-3 py-2">{s}</span>
              {f.loop && i === f.steps.length - 1 && <span aria-hidden="true">↺</span>}
            </li>
          ))}
        </ol>
      );
    case "drawing": {
      const [w, h] = SIZE[f.name];
      return (
        <Svg w={w} h={h} title={title}>
          <Artwork name={f.name} />
          {PARTS[f.name].map((p, i) => {
            const side = p.to[0] - p.from[0] > 15;
            const above = p.to[1] < p.from[1];
            return (
              <g key={p.name}>
                <line x1={p.from[0]} y1={p.from[1]} x2={p.to[0]} y2={p.to[1]} stroke="var(--ink)" strokeWidth="1" />
                <Label x={p.to[0] + (side ? 4 : 0)} y={p.to[1] + (side ? 4 : above ? -3 : 12)} anchor={side ? "start" : "middle"}>{f.letters ? "ABCD"[i] : p.name}</Label>
              </g>
            );
          })}
        </Svg>
      );
    }
    case "objects": {
      // Up to five in a row, so children can count easily; each group has its own box.
      const total = f.groups.reduce((a, b) => a + b, 0);
      const before = f.groups.map((_, i) => f.groups.slice(0, i).reduce((a, b) => a + b, 0));
      return (
        <div role="img" aria-label={title} className="flex flex-wrap gap-3">
          {f.groups.map((n, g) => {
            const across = Math.min(n, 5), down = Math.ceil(n / 5);
            return (
              <svg key={g} viewBox={`0 0 ${across * 38 + 8} ${down * 38 + 8}`} aria-hidden="true" className="h-auto max-w-full rounded-xl border border-line bg-surface-2" style={{ width: across * 48 + 10 }}>
                {Array.from({ length: n }, (_, i) => (
                  <g key={i} transform={`translate(${(i % 5) * 38 + 8} ${Math.floor(i / 5) * 38 + 8})`}>
                    <Thing item={f.item} />
                    {before[g] + i >= total - (f.crossed ?? 0) && <path d="M0 0 L30 30 M30 0 L0 30" stroke="var(--red)" strokeWidth="3.5" strokeLinecap="round" />}
                  </g>
                ))}
              </svg>
            );
          })}
        </div>
      );
    }
    case "shapes":
      return (
        <Svg w={f.shapes.length * 70 + 4} h={64} title={title}>
          {f.shapes.map((s, i) => <g key={i} transform={`translate(${i * 70 + 4} 2)`}><FlatShape shape={s} /></g>)}
        </Svg>
      );
    case "clock": {
      const tip = (turn: number, r: number) => ({ x2: (90 + r * Math.sin(turn * 2 * Math.PI)).toFixed(1), y2: (90 - r * Math.cos(turn * 2 * Math.PI)).toFixed(1) });
      return (
        <Svg w={180} h={180} title={title}>
          <circle cx="90" cy="90" r="84" fill="var(--surface)" stroke="var(--ink)" strokeWidth="4" />
          {Array.from({ length: 60 }, (_, i) => {
            const a = (i / 60) * 2 * Math.PI, inner = i % 5 === 0 ? 74 : 78;
            return <line key={i} x1={(90 + inner * Math.sin(a)).toFixed(1)} y1={(90 - inner * Math.cos(a)).toFixed(1)} {...tip(i / 60, 81)} stroke="var(--ink)" strokeWidth={i % 5 === 0 ? 2.5 : 1} />;
          })}
          {Array.from({ length: 12 }, (_, i) => {
            const a = ((i + 1) / 12) * 2 * Math.PI;
            return <text key={i} x={(90 + 62 * Math.sin(a)).toFixed(1)} y={(96 - 62 * Math.cos(a)).toFixed(1)} textAnchor="middle" fontSize="17" fontWeight="700" fill="var(--ink)">{i + 1}</text>;
          })}
          <line x1="90" y1="90" {...tip(((f.hour % 12) + f.minute / 60) / 12, 36)} stroke="var(--red)" strokeWidth="7" strokeLinecap="round" />
          <line x1="90" y1="90" {...tip(f.minute / 60, 68)} stroke="var(--ink)" strokeWidth="4" strokeLinecap="round" />
          <circle cx="90" cy="90" r="5" fill="var(--ink)" />
        </Svg>
      );
    }
    case "money":
      return (
        <div role="img" aria-label={title} className="flex flex-wrap items-center gap-3">
          {f.amounts.map((n, i) => n < 50 ? (
            <span key={i} aria-hidden="true" className="flex h-16 w-16 flex-col items-center justify-center rounded-full border-4 border-double border-ink bg-warning-tint text-[var(--warning-text)]"><b className="text-xl leading-none">{n}</b><span className="text-[0.65rem] leading-tight">{n === 1 ? "shilling" : "shillings"}</span></span>
          ) : (
            <span key={i} aria-hidden="true" className="flex h-16 w-28 flex-col items-center justify-center rounded-md border-2 border-ink bg-success-tint text-[var(--success-text)]"><b className="text-xl leading-none">{n}</b><span className="text-[0.65rem] leading-tight">shillings</span></span>
          ))}
        </div>
      );
    case "image":
      // eslint-disable-next-line @next/next/no-img-element -- already small; checked and stored by us
      return <img src={`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${IMAGE_BUCKET}/${f.path}`} alt={f.alt} loading="lazy" className="max-h-80 max-w-full rounded-xl" />;
  }
}

export function Figure({ figure }: { figure: FigureData | null | undefined }) {
  if (!isFigure(figure)) return null;
  return <div className="rounded-xl border border-line bg-surface p-3">{draw(figure)}</div>;
}
