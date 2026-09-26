import { formatMoney } from "@/lib/format";

type Point = { label: string; cents: number; incrementalCents: number };

// Cores validadas (scripts de dataviz): incremental escuro, antecipado claro.
const INCREMENTAL = "#166534";
const ADVANCE = "#22c55e";

function niceMax(v: number) {
  if (v <= 0) return 10000;
  const step = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / step) * step;
}

/** Colunas empilhadas: receita incremental + antecipada por mês. */
export function RecoveredChart({ data }: { data: Point[] }) {
  const max = niceMax(Math.max(...data.map((d) => d.cents)));
  const ticks = [0, max / 2, max];
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: INCREMENTAL }} /> Incremental (clientes sumidos/novos)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: ADVANCE }} /> Antecipada (viriam em breve)
        </span>
      </div>
      <div className="relative h-48 pl-12">
        {ticks.map((t) => (
          <div
            key={t}
            className="absolute right-0 left-12 border-t border-slate-100"
            style={{ bottom: `${(t / max) * 100}%` }}
          >
            <span className="tabular absolute -top-2 -left-12 w-10 text-right text-[10px] text-slate-400">
              {formatMoney(t).replace("R$ ", "")}
            </span>
          </div>
        ))}
        <div className="relative flex h-full items-end justify-around">
          {data.map((d, i) => {
            const advance = d.cents - d.incrementalCents;
            const last = i === data.length - 1;
            return (
              <div key={d.label} className="group relative flex h-full w-12 flex-col items-center justify-end">
                {last && d.cents > 0 && (
                  <span className="tabular mb-1 text-xs font-semibold whitespace-nowrap text-slate-900">{formatMoney(d.cents)}</span>
                )}
                <div className="flex w-6 flex-col gap-[2px]" style={{ height: `${(d.cents / max) * 100}%` }}>
                  {advance > 0 && <div className="rounded-t-[4px]" style={{ flex: advance, background: ADVANCE }} />}
                  {d.incrementalCents > 0 && (
                    <div className={advance > 0 ? "" : "rounded-t-[4px]"} style={{ flex: d.incrementalCents, background: INCREMENTAL }} />
                  )}
                </div>
                {/* Tooltip */}
                <div className="pointer-events-none absolute bottom-full z-10 mb-2 hidden w-44 rounded-lg bg-slate-900 p-2.5 text-xs text-white shadow-lg group-hover:block">
                  <p className="mb-1 font-medium capitalize">{d.label}</p>
                  <p className="tabular flex justify-between"><span>Total</span> {formatMoney(d.cents)}</p>
                  <p className="tabular flex justify-between text-slate-300"><span>Incremental</span> {formatMoney(d.incrementalCents)}</p>
                  <p className="tabular flex justify-between text-slate-300"><span>Antecipada</span> {formatMoney(advance)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex justify-around pl-12">
        {data.map((d) => (
          <span key={d.label} className="w-12 text-center text-xs text-slate-500 capitalize">
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}
