import type { RecordingStatus, SessionStatus } from "@/lib/dto";
import { Icon } from "./Icon";

export function SessionStatusBadge({ status }: { status: SessionStatus }) {
  if (status === "live")
    return (
      <span className="badge badge-live">
        <span className="dot dot-live" /> Live
      </span>
    );
  if (status === "scheduled")
    return (
      <span className="badge badge-scheduled">
        <span className="dot dot-away" /> Waiting
      </span>
    );
  return (
    <span className="badge badge-ended">
      <span className="dot" /> Ended
    </span>
  );
}

export function RecordingBadge({ status }: { status: RecordingStatus }) {
  const map: Record<RecordingStatus, { cls: string; label: string; icon: string }> = {
    recording: { cls: "badge-recording", label: "Recording", icon: "record" },
    processing: { cls: "badge-processing", label: "Processing", icon: "clock" },
    ready: { cls: "badge-ready", label: "Recording ready", icon: "check" },
    failed: { cls: "badge-ended", label: "Recording failed", icon: "alert" },
  };
  const m = map[status];
  return (
    <span className={`badge ${m.cls}`}>
      {status === "recording" ? <span className="dot dot-live" /> : <Icon name={m.icon} size={12} />}
      {m.label}
    </span>
  );
}
