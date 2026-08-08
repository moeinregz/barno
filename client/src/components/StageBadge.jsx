import { stageLabel, STAGES } from "../stages";

export default function StageBadge({ stage }) {
  const isDelivered = stage === STAGES.length;
  return (
    <span
      className={`badge gap-1.5 ${isDelivered ? "bg-success/10 text-success" : "bg-accent-soft text-navy"}`}
    >
      <span className="font-mono">{stage}/{STAGES.length}</span>
      {stageLabel(stage)}
    </span>
  );
}
