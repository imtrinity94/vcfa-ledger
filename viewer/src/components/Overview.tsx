import { useMemo, useState } from "react";
import { KINDS, solutions, type Ledger } from "../lib/ledger";
import { KindIcon } from "./Icons";
import { getSections, isAllAppsLayout, itemKinds } from "../lib/sections";

function fmtDate(s?: string) {
  if (!s) return "";
  const d = new Date(s);
  return isNaN(+d) ? s : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** All Apps tiles shown even when empty */
const CORE_AA = new Set<string>(["template", "catalog-item", "project", "region", "namespace", "namespace-class", "vm-class", "storage-class", "content-library", "vpc"]);

export function Overview({ ledger, onNav, onCatalog, onExport }: { ledger: Ledger; onNav: (key: string) => void; onCatalog: () => void; onExport: () => void }) {
  const m = ledger.manifest;
  // tiles for the object types of this organization type (VM Apps or All Apps)
  const layoutKinds = useMemo(() => new Set<string>(getSections().flatMap((sec) => sec.nav.flatMap((g) => g.items.flatMap((it) => itemKinds(it) as string[])))), [ledger]);
  const sols = useMemo(() => solutions(ledger), [ledger]);
  const deps = ledger.objects.filter((o) => o.selectedBy === "dependency").length;
  const log = m.log ?? [];
  const bad = log.filter((l) => l.status !== "OK");

  return (
    <div className="stack">
      <div className="el-head">
        <div className="el-kind">{m.source.orgType || "VM Apps"} organization export</div>
        <h1>{m.source.organization || ledger.fileName}</h1>
        <div className="chips">
          {m.source.fqdn && <span className="chip mono">{m.source.fqdn}</span>}
          <span className="chip accent">{m.source.product || "VCF Automation"} · {m.source.orgType || "VM Apps"}</span>
          <span className="chip">{m.selection === "user-selected" ? "Selected objects" : "Full export"}</span>
          {bad.length > 0 && <span className="chip warn">{bad.length} API note{bad.length === 1 ? "" : "s"}</span>}
        </div>
      </div>

      <div className="facts">
        <div className="fact">
          <div className="fact-k">Exported</div>
          <div className="fact-v">{fmtDate(m.exportedAt) || "—"}</div>
        </div>
        <div className="fact">
          <div className="fact-k">By</div>
          <div className="fact-v">{m.exportedBy || "—"}</div>
        </div>
        <div className="fact">
          <div className="fact-k">Objects</div>
          <div className="fact-v">
            {ledger.objects.length}
            {deps > 0 && <span className="muted small"> · {deps} as dependencies</span>}
          </div>
        </div>
        <div className="fact">
          <div className="fact-k">Collector</div>
          <div className="fact-v">{m.tool?.version ?? "—"}</div>
        </div>
      </div>

      <div className="tiles">
        {KINDS.filter((k) => layoutKinds.has(k.kind) && (!isAllAppsLayout() || CORE_AA.has(k.kind) || ledger.objects.some((o) => o.type === k.kind))).map((k) => {
          const items = ledger.objects.filter((o) => o.type === k.kind);
          return (
            <button
              key={k.kind}
              className="tile"
              style={{ textAlign: "left", cursor: items.length ? "pointer" : "default", opacity: items.length ? 1 : 0.55 }}
              onClick={() => (k.kind === "catalog-item" && items.length ? onCatalog() : items[0] && onNav([...items].sort((a, b) => a.name.localeCompare(b.name))[0].key))}
              disabled={!items.length}
            >
              <div className="tile-top">
                <KindIcon kind={k.kind} /> {k.label}
              </div>
              <div className="tile-num">{items.length}</div>
            </button>
          );
        })}
      </div>

      <ExportCard ledger={ledger} onExport={onExport} />

      <div className="card">
        <div className="card-head">
          <h3>Solutions</h3>
          <span className="muted small">objects that are linked together</span>
        </div>
        {sols.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>
            No linked objects in this export. Solutions show up when, say, a subscription runs an ABX action, or a catalog item publishes a template that uses a property group.
          </p>
        ) : (
          <div className="sol-list">
            {sols.map((s) => (
              <div className="sol" key={s[0].key}>
                {s.map((o, i) => (
                  <span key={o.key} style={{ display: "contents" }}>
                    {i > 0 && <span className="sol-sep">·</span>}
                    <button className="chip clickable" onClick={() => onNav(o.key)} title={o.name}>
                      <KindIcon kind={o.type} /> {o.name}
                    </button>
                  </span>
                ))}
                {s.some((o) => o.out.some((r) => !r.obj)) && (
                  <span className="chip" title="Runs vRO workflows: those live in the vRO package">
                    <KindIcon kind="vro-workflow" /> + vRO
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <h3>Source</h3>
        </div>
        <dl className="kv">
          <dt>VCF Automation</dt>
          <dd className="mono">{m.source.fqdn || "—"}</dd>
          <dt>Organization</dt>
          <dd>{m.source.organization || "—"}</dd>
          <dt>IaaS API version</dt>
          <dd className="mono">{m.source.apiVersion || "—"}</dd>
          <dt>Cloud API version</dt>
          <dd className="mono">{m.source.cloudApiVersion || "—"}</dd>
          <dt>Login</dt>
          <dd>{m.source.auth || "—"}</dd>
          <dt>Projects</dt>
          <dd>
            <div className="chips">
              {ledger.projects.map((p) => (
                <span className="chip" key={p.id} title={p.id}>
                  {p.name}
                </span>
              ))}
              {!ledger.projects.length && "—"}
            </div>
          </dd>
          <dt>Package format</dt>
          <dd className="mono">
            {m.format} {m.formatVersion}
          </dd>
        </dl>
      </div>

      {log.length > 0 && (
        <div className="card">
          <div className="card-head">
            <h3>API calls</h3>
            <span className="muted small">what the collector read</span>
          </div>
          <div className="table-wrap">
            <table className="no-resize">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Endpoint</th>
                  <th>Status</th>
                  <th className="num">Count</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                {log.map((l, i) => (
                  <tr key={i}>
                    <td className="nowrap">{l.section}</td>
                    <td>
                      <code className="wrapcode">{l.endpoint}</code>
                    </td>
                    <td>
                      <span className={`chip state ${l.status === "OK" ? "ok" : l.status === "FAILED" ? "bad" : "muted-chip"}`}>
                        {l.status.toLowerCase().replace("_", " ")}
                      </span>
                    </td>
                    <td className="num">{l.count ?? ""}</td>
                    <td className="desc">{l.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/** One-click documentation zip, like vRO Peekage's "Export everything" card. */
function ExportCard({ ledger, onExport }: { ledger: Ledger; onExport: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async () => {
    setMsg(null);
    setBusy("Starting");
    try {
      const { exportDocumentation, download } = await import("../lib/exporter");
      const { blob, name } = await exportDocumentation(ledger, { redact: false, onProgress: setBusy });
      download(blob, name);
      setMsg({ ok: true, text: `Saved ${name}` });
    } catch (e) {
      setMsg({ ok: false, text: `Export failed: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="card export-card">
      <div className="export-copy">
        <h3>Export everything</h3>
        <p className="muted small">
          One zip with a full report you can open offline or save as PDF, a Word LLD, the same content as Markdown, an inventory of every object with its links, every
          solution diagram as SVG and PNG, and all source files: template YAML of every version, custom forms, ABX code and the raw JSON. Secret values are never in the
          package.{" "}
          <button className="link" onClick={onExport} disabled={!!busy}>
            Hide host and user names first
          </button>
        </p>
        {busy && (
          <div className="export-progress">
            <progress />
            <span className="muted small">{busy}…</span>
          </div>
        )}
        {msg && <p className={`small ${msg.ok ? "export-ok" : "export-err"}`}>{msg.text}</p>}
      </div>
      <button className="btn primary lp-btn" onClick={run} disabled={!!busy}>
        {busy ? "Building…" : "Download .zip"}
      </button>
    </div>
  );
}
