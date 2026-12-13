import type { ReactNode } from "react";
import { readJson, relLabel, type Ledger, type LedgerObject } from "../../lib/ledger";
import { KindIcon } from "../Icons";

/** vRO workflow summary page: folder, version, inputs / outputs and the step outline. No scripts. */

type J = Record<string, unknown>;
const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));

// workflow item type -> Ledger step glyph and readable label
const STEP: Record<string, { icon: string; label: string }> = {
  task: { icon: "scriptable-task", label: "Scriptable task" },
  "custom-condition": { icon: "decision-activity", label: "Decision" },
  condition: { icon: "condition", label: "Decision" },
  "decision-activity": { icon: "decision-activity", label: "Decision activity" },
  switch: { icon: "switch", label: "Switch" },
  link: { icon: "workflow", label: "Workflow element" },
  "workflow-async": { icon: "workflow-async", label: "Asynchronous workflow" },
  "workflow-schedule": { icon: "workflow-schedule", label: "Scheduled workflow" },
  foreach: { icon: "foreach", label: "Foreach" },
  multiple: { icon: "multiple", label: "Nested workflows" },
  input: { icon: "input", label: "User interaction" },
  "waiting-timer": { icon: "waiting-timer", label: "Wait timer" },
  "waiting-event": { icon: "waiting-event", label: "Wait event" },
  "waiting-condition": { icon: "waiting-event", label: "Wait condition" },
  throw: { icon: "exception", label: "Throw exception" },
  "error-handler": { icon: "error-handler", label: "Error handler" },
  "action-call": { icon: "action", label: "Action element" },
  action: { icon: "action", label: "Action element" },
  end: { icon: "end", label: "End" },
  start: { icon: "start", label: "Start" },
};

// The Ledger's own step glyphs (24px, stroked). Shape tells the kind of step at a glance.
const GLYPH: Record<string, string> = {
  start: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM10 9l5 3-5 3z",
  end: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9 9h6v6H9z",
  "scriptable-task": "M4 6h16v12H4zM7.5 10l2 2-2 2M11.5 14h4",
  action: "M4 6h16v12H4zM9 9.5l-2 2.5 2 2.5M15 9.5l2 2.5-2 2.5",
  condition: "M12 3l9 9-9 9-9-9zM12 9v3.5M12 15.5h.01",
  "decision-activity": "M12 3l9 9-9 9-9-9zM9 12h6M12 9v6",
  switch: "M12 3l9 9-9 9-9-9zM8.5 12h7M12 8.5v7M9.5 9.5l5 5",
  workflow: "M4 5h7v6H4zM13 13h7v6h-7zM7.5 11v5H13",
  "workflow-async": "M4 5h7v6H4zM13 13h7v6h-7zM7.5 11v5H13M16 5h4M18 3v4",
  "workflow-schedule": "M4 5h7v6H4zM17 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM17 15.5V17l1 .8M7.5 11v5H13",
  foreach: "M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4",
  multiple: "M4 4h9v7H4zM7 7h9v7H7zM10 10h10v10H10z",
  input: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM5 20a7 7 0 0 1 14 0",
  "waiting-timer": "M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9v4l2.5 2M10 2h4",
  "waiting-event": "M6 10a6 6 0 0 1 12 0v4l2 3H4l2-3zM10 20h4",
  exception: "M12 3 2.5 20h19zM12 10v4.5M12 17.5h.01",
  "error-handler": "M12 3l8 3v6c0 4.4-3.4 8-8 9-4.6-1-8-4.6-8-9V6zM12 8.5v4M12 15.5h.01",
};

function StepIcon({ type }: { type: string }) {
  const key = STEP[type]?.icon;
  const d = key ? GLYPH[key] : undefined;
  if (!d) return <span className="wf-step-dot" aria-hidden />;
  return (
    <svg className="wf-step-ico" width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function Params({ list }: { list: J[] }) {
  if (!list.length) return <p className="muted small" style={{ margin: 0 }}>None</p>;
  return (
    <div className="vl-grid">
      <div className="vl-row vl-head" style={{ gridTemplateColumns: "minmax(150px,1.3fr) minmax(90px,0.8fr) minmax(0,2fr)" }}>
        <span>Name</span>
        <span>Type</span>
        <span>Description</span>
      </div>
      {list.map((p, i) => (
        <div key={i} className="vl-row" style={{ gridTemplateColumns: "minmax(150px,1.3fr) minmax(90px,0.8fr) minmax(0,2fr)" }}>
          <span className="mono">{str(p.name)}</span>
          <span className="type">{str(p.type)}</span>
          <span className="muted small">{str(p.description)}</span>
        </div>
      ))}
    </div>
  );
}

function Card({ title, extra, children }: { title: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="card">
      <div className="card-head">
        <h3>{title}</h3>
        {extra}
      </div>
      {children}
    </div>
  );
}

export function WorkflowView({ o, ledger, onNav }: { o: LedgerObject; ledger: Ledger; onNav: (k: string) => void }) {
  const w = (readJson(ledger, o.path) ?? {}) as J;
  const inputs = (w.inputs as J[]) ?? [];
  const outputs = (w.outputs as J[]) ?? [];
  const steps = (w.steps as J[]) ?? [];
  const users = o.in.filter((r) => r.obj);
  return (
    <>
      <Card title="Workflow">
        <dl className="kv">
          <dt>Folder</dt>
          <dd>{str(w.path) || "—"}</dd>
          <dt>Version</dt>
          <dd>{str(w.version) || "—"}</dd>
          <dt>Workflow ID</dt>
          <dd className="mono small">{o.id}</dd>
        </dl>
        <p className="vl-note" style={{ margin: "12px 0 0" }}>
          Summary only: scripts, attributes and nested workflows are not exported. Open the vRO package in vRO Peekage for the full workflow.
        </p>
      </Card>
      {users.length > 0 && (
        <Card title="Run by" extra={<span className="count">{users.length}</span>}>
          <ul className="ref-list">
            {users.map((r, i) => (
              <li key={i}>
                <button className="ref-row" onClick={() => onNav(r.obj!.key)}>
                  <KindIcon kind={r.obj!.type} /> <span className="ellipsis">{r.obj!.name}</span>
                  <span className="ref-rel">{relLabel(r.rel, "out")}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="grid2">
        <Card title="Inputs" extra={<span className="count">{inputs.length}</span>}>
          <Params list={inputs} />
        </Card>
        <Card title="Outputs" extra={<span className="count">{outputs.length}</span>}>
          <Params list={outputs} />
        </Card>
      </div>
      <Card title="Steps" extra={<span className="count">{steps.filter((s) => s.type !== "end").length}</span>}>
        {steps.length ? (
          <ol className="wf-steps">
            {steps.map((s, i) => {
              const t = str(s.type);
              return (
                <li key={i} className={`wf-step${t === "end" ? " end" : ""}`}>
                  <StepIcon type={t} />
                  <span className="wf-step-name">{str(s.displayName) || STEP[t]?.label || str(s.name)}</span>
                  <span className="wf-step-type">{STEP[t]?.label ?? t}</span>
                  {str(s.description) && <span className="wf-step-desc">{str(s.description)}</span>}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="muted small" style={{ margin: 0 }}>No step outline in this package.</p>
        )}
      </Card>
    </>
  );
}
