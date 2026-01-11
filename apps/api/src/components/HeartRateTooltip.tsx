import { formatTimeTick } from "../utils/format";

export const HeartRateTooltip = (props: {
  active?: boolean;
  label?: number;
  payload?: { value?: number }[];
}) => {
  if (!props.active || !props.payload?.length) {
    return null;
  }
  const value = props.payload[0]?.value ?? 0;
  const label = props.label ? formatTimeTick(props.label) : "";
  return (
    <div className="rounded-xl border border-black/10 bg-white/90 px-3 py-2 text-sm shadow-[0_24px_60px_rgba(15,15,15,0.12)]">
      <p className="font-mono text-xs text-slate-500">{label}</p>
      <p className="font-semibold text-slate-900">{Math.round(value)} bpm</p>
    </div>
  );
};
