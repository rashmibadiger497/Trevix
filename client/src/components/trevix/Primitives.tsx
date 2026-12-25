import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Check, CircleAlert, CircleCheck, Clock3, Info, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Severity } from "@/lib/demoData";

export function SignalMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn("signal-mark", compact && "signal-mark--compact")} aria-label="Trevix">
      <span /><span /><span />
    </div>
  );
}

export function LogoLockup() {
  return <div className="logo-lockup"><SignalMark /><span>trevix</span></div>;
}

export function Kicker({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("kicker", className)}>{children}</div>;
}

export function SeverityPill({ severity }: { severity: Severity | "good" | "info" }) {
  const labels = { critical: "Critical", high: "High", medium: "Medium", low: "Low", good: "Healthy", info: "Info" };
  return <span className={cn("severity-pill", `severity-pill--${severity}`)}><span className="severity-dot" />{labels[severity]}</span>;
}

export function StatusPill({ status }: { status: string }) {
  const isGood = ["resolved", "Improved", "applied", "healthy"].includes(status);
  const isWarn = ["investigating", "needs investigation", "Unchanged", "attention"].includes(status);
  return <span className={cn("status-pill", isGood && "status-pill--good", isWarn && "status-pill--warn")}>{status}</span>;
}

export function Trend({ value }: { value: string }) {
  const down = value.startsWith("−") || value.startsWith("-");
  return <span className={cn("trend", down ? "trend--positive" : "trend--negative")}>{down ? <ArrowDownRight /> : <ArrowUpRight />}{value}</span>;
}

export function MetricCard({ label, value, delta, note, icon, accent = "lime" }: { label: string; value: string; delta: string; note: string; icon: ReactNode; accent?: string }) {
  return <div className={cn("metric-card", `metric-card--${accent}`)}>
    <div className="metric-card__top"><span className="metric-label">{label}</span><span className="metric-icon">{icon}</span></div>
    <div className="metric-value">{value}</div>
    <div className="metric-card__bottom"><Trend value={delta} /><span>{note}</span></div>
  </div>;
}

export function SectionHeading({ eyebrow, title, detail, action }: { eyebrow?: string; title: string; detail?: string; action?: ReactNode }) {
  return <div className="section-heading">
    <div>{eyebrow && <Kicker>{eyebrow}</Kicker>}<h2>{title}</h2>{detail && <p>{detail}</p>}</div>
    {action}
  </div>;
}

export function EmptyState({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-state__icon"><Info /></div><strong>{title}</strong><p>{detail}</p>{action}</div>;
}

export function AiBadge() {
  return <span className="ai-badge"><Sparkles /> AI signal</span>;
}

export function LiveDot() {
  return <span className="live-dot"><i />Live telemetry</span>;
}

export function ProgressBar({ value, tone = "lime" }: { value: number; tone?: string }) {
  return <div className={cn("progress-track", `progress-track--${tone}`)}><span style={{ width: `${value}%` }} /></div>;
}

export function ConfirmIcon({ checked = false }: { checked?: boolean }) {
  return checked ? <CircleCheck className="icon-good" /> : <CircleAlert className="icon-warn" />;
}

export function MiniStatus({ label, tone = "neutral", icon }: { label: string; tone?: string; icon?: ReactNode }) {
  return <span className={cn("mini-status", `mini-status--${tone}`)}>{icon ?? <Clock3 />}{label}</span>;
}
