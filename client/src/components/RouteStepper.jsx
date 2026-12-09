import { Check, Truck } from "lucide-react";
import { STAGES as DEFAULT_STAGES } from "../stages";

/**
 * The shipment's journey as a "route line": a dashed line runs between four
 * waypoints, the completed segment is solid navy, and a small truck marker
 * sits on the current stage. This is the one visual signature of the app -
 * it shows up small in tables and large on the tracking page.
 *
 * @param {number} currentStage - 1..4
 * @param {(stage:number)=>void} [onSelectStage] - if given, nodes become
 *   clickable buttons (used by staff to advance/roll back a shipment).
 * @param {Object.<number,string>} [timestamps] - optional stage -> date label
 */
export default function RouteStepper({ currentStage, onSelectStage, timestamps = {}, stages }) {
  // بار برگشتی ۵ مرحله دارد؛ صفحه‌ی رهگیری لیست مرحله‌ها را از سرور می‌گیرد.
  const STAGES = stages && stages.length ? stages : DEFAULT_STAGES;
  const interactive = typeof onSelectStage === "function";

  return (
    <div dir="ltr" className="w-full py-2" aria-label="مراحل باربری">
      <div className="relative flex items-start justify-between">
        {/* base line */}
        <div className="absolute top-4 left-4 right-4 h-[3px] bg-line rounded-full" />
        {/* completed line */}
        <div
          className="absolute top-4 left-4 h-[3px] bg-navy rounded-full transition-all duration-500"
          style={{ width: `${((currentStage - 1) / (STAGES.length - 1)) * 100}%`, maxWidth: "calc(100% - 32px)" }}
        />

        {STAGES.map(({ stage, label }) => {
          const done = stage < currentStage;
          const active = stage === currentStage;
          const Node = interactive ? "button" : "div";

          return (
            <div key={stage} className="relative z-10 flex flex-col items-center gap-2" style={{ width: `${100 / STAGES.length}%` }}>
              <Node
                type={interactive ? "button" : undefined}
                onClick={interactive ? () => onSelectStage(stage) : undefined}
                className={[
                  "flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors",
                  done ? "bg-navy border-navy text-white" : "",
                  active ? "bg-accent border-accent text-navy shadow-card" : "",
                  !done && !active ? "bg-white border-line text-ink-soft" : "",
                  interactive ? "cursor-pointer hover:scale-105" : "",
                ].join(" ")}
                title={interactive ? `تنظیم به «${label}»` : label}
              >
                {done ? <Check size={16} /> : active ? <Truck size={16} /> : stage}
              </Node>
              <div dir="rtl" className="text-center">
                <p className={`text-xs font-semibold ${active ? "text-navy" : "text-ink-soft"}`}>{label}</p>
                {timestamps[stage] && <p className="text-[11px] text-ink-soft/70 mt-0.5">{timestamps[stage]}</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
