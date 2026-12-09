import { stageLabel, stagesFor } from "../stages";

export default function StageBadge({ stage, isReturnLoad = false }) {
  const total = stagesFor(isReturnLoad).length;
  const isDelivered = stage === total;
  return (
    <span
      className={`badge gap-1.5 ${isDelivered ? "bg-success/10 text-success" : "bg-accent-soft text-navy"}`}
    >
      <span className="font-mono">{stage}/{total}</span>
      {stageLabel(stage, isReturnLoad)}
    </span>
  );
}
