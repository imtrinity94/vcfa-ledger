import { Fragment, useMemo, useState, type ReactNode } from "react";
import { policyTypeLabel, readJson, relLabel, vroStatus, type Ledger, type LedgerObject, type Kind } from "../../lib/ledger";
import { itemKinds, pageInfo, type PageId } from "../../lib/sections";
import { ItemIcon } from "./Catalog";
import { aa, cciSummary, classSizing, conditionStatus, detailRows, fmtCost, fmtCpu, fmtGb, metaOf, readUtilization, specOf } from "../../lib/allapps";

/**
 * List pages, one per left-nav entry, with the columns VCF Automation shows.
 * Read-only; every row opens the full object page.
 */

type J = Record<string, unknown>;
const str = (v: unknown) => (v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
const fmt = (v: unknown) => {
  const s = str(v);
  if (!s) return "";
  const d = new Date(s);
  return /^\d{4}-\d\d-\d\dT/.test(s) && !isNaN(+d) ? d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : s;
};

interface Col {
  label: string;
  get: (o: LedgerObject, j: J, l?: Ledger) => string;
  render?: (o: LedgerObject, j: J, l?: Ledger) => ReactNode;
  width?: string;
  /** hide the column for the whole package (e.g. data this collector version did not export) */
  hideWhen?: (l: Ledger | null) => boolean;
}

const SOURCE_TYPES: Record<string, string> = {
  "com.vmw.blueprint": "VCF Automation Templates",
  "com.vmw.vro.workflow": "VCF Operations Orchestrator Workflow",
  "com.vmw.abx.actions": "Extensibility actions",
  "com.vmw.mp.content": "Marketplace VM Templates",
  "com.github.blueprint": "GitHub",
  "com.gitlab.blueprint": "GitLab",
};

const statusChip = (s: string) => (s ? <span className={`vl-status ${/released|on|enabled|active|ready|realized/i.test(s) ? "ok" : /draft/i.test(s) ? "info" : ""}`}>{s}</span> : null);
const updated = (j: J) => fmt(j.updatedAt ?? j.lastUpdatedAt ?? j.createdAt);
const updatedBy = (j: J) => str(j.updatedBy ?? j.lastUpdatedBy ?? j.createdBy);

const acctRegion = (o: LedgerObject) => [str(o.meta.cloudAccountName), str(o.meta.regionName)].filter(Boolean).join(" / ");
const tagList = (o: LedgerObject) => ((o.meta.tags as string[] | undefined) ?? []).join(", ");
const tagChips = (o: LedgerObject) => {
  const t = (o.meta.tags as string[] | undefined) ?? [];
  return t.length ? (
    <span className="vx-tags">
      {t.map((x) => (
        <span key={x} className="vx-tag">
          {x}
        </span>
      ))}
    </span>
  ) : null;
};
const ACCOUNT_TYPES: Record<string, string> = { vsphere: "vCenter", nsxt: "NSX", nsxv: "NSX-V", vmc: "VMware Cloud on AWS", aws: "AWS", azure: "Azure", gcp: "GCP", vcf: "VCF" };

// ---- All Apps (collector 2026.5.0+)
/**
 * Shown when the package does not hold a value at all (never fetched or not returned by the API),
 * so it is not mistaken for an empty value in the real system. A dash means the API returned it empty.
 */
export const NC = "Not captured";
/** value or "Not captured" when the field is absent */
const orNC = (v: unknown, f: (v: unknown) => string = (x) => str(x)) => (v === undefined || v === null ? NC : f(v) || "-");
/** On / Off switch drawn like the portal's (read-only). */
const toggle = (on: boolean) => (
  <span className={`vl-toggle ${on ? "on" : ""}`} aria-label={on ? "On" : "Off"}>
    <span className="vl-toggle-track"><span className="vl-toggle-dot" /></span> {on ? "On" : "Off"}
  </span>
);
const truthy = (v: unknown): boolean => v === true || (typeof v === "string" && /^(true|on|enabled?)$/i.test(v)) || (!!v && typeof v === "object" && truthy((v as J).enabled ?? (v as J).enable));
/** north-south (gateway) firewall of a security profile */
const gwFirewall = (j: J) => truthy(pickSpec(j, /northsouth|gateway.?firewall|firewall.?(enabled|activation|enable)/i));
const isDefaultProfile = (j: J) => truthy(pickSpec(j, /^(is)?default$/i)) || truthy((metaOf(j).labels as J | undefined)?.["nsx.vmware.com/default"]);
/** VPCs a security profile is applied to: attachments that name the profile. */
const attachedVpcs = (profile: string, l: Ledger | null) => {
  if (!l) return 0;
  return l.objects.filter((x) => x.type === "security-profile-attachment" && JSON.stringify(readJson(l, x.path) ?? {}).includes(`"${profile}"`)).length;
};

// All Apps cells: an empty string means the package has no value for the field
const ncCell = (v: string, aaKind = false) => (v === NC || (aaKind && v === "") ? <span className="vl-nc" title="The package holds no value for this field (not fetched or not returned)">{NC}</span> : v);

/** Names of the objects that link to this one with a given relation (e.g. namespaces using a VPC). */
const linked = (o: LedgerObject, l: Ledger | null, rel: string) =>
  l ? o.in.filter((r) => r.rel === rel).map((r) => l.byKey.get(r.key)?.name ?? "").filter(Boolean).sort() : [];
/** A VPC's transit gateway, only through the connectivity profile the VPC names. Nothing is inferred. */
const vpcTransitGateway = (o: LedgerObject, _j: J, l: Ledger | null): string => {
  if (!l) return "";
  for (const r of o.out) if (r.rel === "uses-connectivity-profile") {
    const cp = l.byKey.get(r.key);
    const t = cp?.out.find((x) => x.rel === "uses-transit-gateway");
    if (t) return l.byKey.get(t.key)?.name ?? "";
  }
  return "";
};
/**
 * VPCs that name this connectivity profile. When any VPC in the package names no profile, the list
 * cannot be complete, so the result is undefined ("Not captured") rather than a guess.
 */
const profileVpcs = (o: LedgerObject, l: Ledger | null): string[] | undefined => {
  if (!l) return undefined;
  const vpcs = l.objects.filter((x) => x.type === "vpc").map((x) => {
    const sp = specOf((readJson(l, x.path) ?? {}) as J);
    return { name: x.name, cp: str(sp.vpcConnectivityProfileName ?? sp.connectivityProfileName) };
  });
  if (vpcs.some((v) => !v.cp)) return undefined;
  return vpcs.filter((v) => v.cp === o.name).map((v) => v.name).sort();
};

/** External / Private - VPC / Private - Transit Gateway, as the portal names IP block visibility. */
const blockVisibility = (o: LedgerObject, j: J, l: Ledger | null): string => {
  const v = str(specOf(j).visibility);
  if (!v) return NC;
  if (!/private/i.test(v)) return v;
  // only an explicit reference in a connectivity profile makes it "Private - Transit Gateway"; otherwise the API's own value
  return blockRefs(o, l, "connectivity-profile", /privateTGWIPBlockNames/).length ? "Private - Transit Gateway" : v;
};
/** Objects of a type whose spec lists this IP block under a matching key. */
const blockRefs = (o: LedgerObject, l: Ledger | null, type: string, keyRe: RegExp): string[] => {
  if (!l) return [];
  const out: string[] = [];
  for (const x of l.objects) {
    if (x.type !== type) continue;
    const j = (readJson(l, x.path) ?? {}) as J;
    const hit = (obj: unknown): boolean => {
      if (!obj || typeof obj !== "object") return false;
      for (const [k, v] of Object.entries(obj as J)) {
        if (keyRe.test(k) && Array.isArray(v) && v.map(str).includes(o.name)) return true;
        if (v && typeof v === "object" && !Array.isArray(v) && hit(v)) return true;
      }
      return false;
    };
    if (hit(specOf(j))) out.push(x.name);
  }
  return out.sort();
};
/** Usage bar like the portal's "Overall Usage" column. */
const usageBar = (pct: unknown) => {
  if (pct === undefined || pct === null || pct === "") return ncCell(NC);
  const n = Math.max(0, Math.min(100, Number(pct)));
  return (
    <span className="aa-usage">
      <span className="aa-usage-track"><span className="aa-usage-fill" style={{ width: `${Math.max(n, n > 0 ? 2 : 0)}%` }} /></span>
      {n.toFixed(2)}%
    </span>
  );
};

/** "1 External (:external-ip-block-01)", plus "Private" when private networks are advertised. */
const advertised = (j: J): string => {
  const a = specOf(j).advertiseOutboundNetworks as J | undefined;
  if (!a) return NC;
  const ext = (a.allowExternalBlockNames as unknown[] | undefined) ?? [];
  const parts = [ext.length ? `${ext.length} External (${aa.join(ext)})` : "", truthy(a.allowPrivate) ? "Private" : ""].filter(Boolean);
  return parts.join(", ") || "-";
};

/** True when the package holds no namespace class configs (collector before 2026.9.0): the sizing columns are hidden. */
const noClassConfigs = (l: Ledger | null) => !!l && !l.objects.some((x) => x.type === "namespace-class-config");
/** A namespace class's sizing from its class config, when the package has one. */
const sizing = (o: LedgerObject, l?: Ledger | null) => {
  const r = l ? o.out.find((x) => x.rel === "sized-by") : undefined;
  const c = r && l ? l.byKey.get(r.key) : undefined;
  return c && l ? classSizing((readJson(l, c.path) ?? null) as J | null) : undefined;
};

/** A namespace's limit for CPU, memory or storage, summed over its zones / storage classes (status, else spec overrides). */
const nsLimit = (j: J, what: "cpu" | "memory" | "storage"): string | undefined => {
  const st = (j.status ?? {}) as J;
  const ov = (specOf(j).classConfigOverrides ?? {}) as J;
  if (what === "storage") {
    const sc = (Array.isArray(st.storageClasses) ? st.storageClasses : ov.storageClasses) as J[] | undefined;
    if (!Array.isArray(sc) || !sc.length) return undefined;
    const gb = sc.reduce((n, x) => n + qtyGiB(x.limit), 0);
    return isNaN(gb) ? undefined : `${gb.toFixed(2)} GB`;
  }
  const zs = (Array.isArray(st.zones) ? st.zones : ov.zones) as J[] | undefined;
  if (!Array.isArray(zs) || !zs.length) return undefined;
  if (what === "cpu") {
    const mhz = zs.reduce((n, z) => n + qtyMHz(z.cpuLimit), 0);
    return isNaN(mhz) ? undefined : `${Math.round((mhz / 1000) * 100) / 100} GHz`;
  }
  const gb = zs.reduce((n, z) => n + qtyGiB(z.memoryLimit), 0);
  return isNaN(gb) ? undefined : `${gb.toFixed(2)} GB`;
};
const qtyMHz = (v: unknown): number => {
  const m = /^([\d.]+)\s*(M|MHz|G|GHz)?$/.exec(str(v).trim());
  return m ? Number(m[1]) * (/^G/.test(m[2] ?? "") ? 1000 : 1) : NaN;
};
const qtyGiB = (v: unknown): number => {
  const m = /^([\d.]+)\s*(Ki|Mi|Gi|Ti)?$/.exec(str(v).trim());
  if (!m) return NaN;
  const mult: Record<string, number> = { Ki: 1 / 1048576, Mi: 1 / 1024, Gi: 1, Ti: 1024 };
  return Number(m[1]) * (m[2] ? mult[m[2]] : 1 / 1073741824);
};
/** A namespace's used amount at export (SupervisorNamespaceMetricsRequest), in the unit its limit uses. */
const nsUsed = (o: LedgerObject, j: J, l: Ledger | null | undefined, what: "cpu" | "memory" | "storage"): string | undefined => {
  const m = l ? readUtilization(l.files.get("utilization.json"))?.nsMetrics?.find((x) => x.name === o.name && (!x.project || x.project === str(metaOf(j).namespace))) : undefined;
  const v = what === "cpu" ? m?.cpuMHz : what === "memory" ? m?.memoryGiB : m?.storageGiB;
  if (v === undefined) return undefined;
  return what === "cpu" ? String(Math.round((v / 1000) * 100) / 100) : (Math.round(v * 100) / 100).toFixed(2);
};
/** As the portal writes it: "0.12 / 40 GHz"; the used part is "Not captured" when the package has no metrics. */
const nsUse = (o: LedgerObject, j: J, l: Ledger | null | undefined, what: "cpu" | "memory" | "storage") => {
  const lim = nsLimit(j, what);
  const used = nsUsed(o, j, l, what);
  if (!lim) return NC;
  const [n, unit] = lim.split(" ");
  return used !== undefined ? `${used} / ${n} ${unit}` : `${NC} / ${lim}`;
};
const nsUseCell = (o: LedgerObject, j: J, l: Ledger | null | undefined, what: "cpu" | "memory" | "storage") => {
  const lim = nsLimit(j, what);
  if (!lim) return ncCell(NC);
  const used = nsUsed(o, j, l, what);
  const [n, unit] = lim.split(" ");
  if (used === undefined)
    return (
      <span>
        <span className="vl-nc" title="Run the collector 2026.10.0+ with -IncludeUtilization to record the used amount">used {NC.toLowerCase()}</span> / {lim}
      </span>
    );
  const pct = Number(n) > 0 ? Math.min(100, (Number(used) / Number(n)) * 100) : 0;
  return (
    <span className="aa-ubar" title="Used at export / limit">
      <span className="aa-usage-track wide"><span className={`aa-usage-fill ${what === "memory" ? "mem" : "cpu"}`} style={{ width: `${pct > 0 ? Math.max(pct, 2) : 0}%` }} /></span>
      <b>{used} / {n} {unit}</b>
    </span>
  );
};

/**
 * A security group's members as its record lists them (IPs, criteria, member lists). System groups
 * often carry no member data (NSX resolves them at run time), so that is "Not captured", not "none".
 */
const groupMembers = (j: J): string => {
  const sp = specOf(j);
  const parts: string[] = [];
  for (const [k, v] of Object.entries(sp)) {
    if (!/member|criteri|expression|ipaddress|macaddress|vmnames?$|segment|subnet|tags?$|selector/i.test(k)) continue;
    if (Array.isArray(v) && v.length) parts.push(`${aa.label(k)}: ${v.map((x) => (x && typeof x === "object" ? str((x as J).name ?? x) : str(x))).join(", ")}`);
    else if (v && typeof v === "object" && Object.keys(v as J).length) parts.push(`${aa.label(k)}: ${str(v)}`);
    else if (typeof v === "string" && v) parts.push(`${aa.label(k)}: ${v}`);
  }
  return parts.length ? parts.join(" · ") : NC;
};

/** Default SNAT IP of a VPC from its IP address allocation (collector 2026.8.4+), when the package has one. */
const vpcSnatIp = (o: LedgerObject, l: Ledger | null): string | undefined => {
  if (!l) return undefined;
  for (const x of l.objects) {
    if (x.type !== "vpc-ip-allocation") continue;
    const j = (readJson(l, x.path) ?? {}) as J;
    const owners = ((metaOf(j).ownerReferences as J[] | undefined) ?? []).filter((r) => /vpc/i.test(str(r.kind))).map((r) => str(r.name));
    if (str(specOf(j).vpcName) !== o.name && !owners.includes(o.name)) continue;
    const st = (j.status ?? {}) as J;
    const ip = st.allocationIPs ?? st.allocatedIPs ?? st.ipAddresses ?? st.cidr ?? st.cidrs ?? st.ip;
    if (ip !== undefined) return aa.join(ip).replace(/\/32$/, "");
  }
  return undefined;
};

/** First value in a CCI object's status whose key matches. */
const pickStatus = (j: J, re: RegExp): unknown => {
  const st = (j.status ?? {}) as J;
  for (const [k, v] of Object.entries(st)) if (re.test(k)) return v;
  return undefined;
};

/** First value in a CCI object's spec (searched two levels deep) whose key matches. */
const pickSpec = (j: J, re: RegExp): unknown => {
  const sp = specOf(j);
  for (const [k, v] of Object.entries(sp)) if (re.test(k)) return v;
  for (const v of Object.values(sp)) if (v && typeof v === "object" && !Array.isArray(v)) for (const [k2, v2] of Object.entries(v as J)) if (re.test(k2)) return v2;
  return undefined;
};
/** Role names of a user or service account (roleEntityRefs on users, roles on service accounts, role on older ones). */
const roleNames = (j: J): string[] => {
  const list = ((j.roles ?? j.roleEntityRefs) as J[] | undefined) ?? (j.role ? [j.role as J] : []);
  return list.map((r) => str(r?.name ?? r?.id)).filter(Boolean);
};
/** Every role on its own line, as the portal shows them in full on the detail pane. */
const roleList = (names: string[]) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
    {names.map((n) => (
      <span key={n}>{n}</span>
    ))}
  </div>
);
/** Effective roles of a user (own and inherited from groups), falling back to its own roles. */
const effRoles = (j: J): string[] => {
  const list = (j.effectiveRoleEntityRefs as J[] | undefined) ?? [];
  return list.length ? list.map((r) => str(r?.name ?? r?.id)).filter(Boolean) : roleNames(j);
};
const titleCase = (v: string) => (v && v === v.toUpperCase() ? v.charAt(0) + v.slice(1).toLowerCase() : v);
const yn = (v: unknown) => (v === true ? "Yes" : v === false ? "No" : "");
const cciCreated = (_o: LedgerObject, j: J) => fmt(metaOf(j).creationTimestamp);
/** Columns for Kubernetes-style objects from the Cloud Consumption Interface. */
const cciCols = (kind: Kind, summary: string): Col[] => [
  { label: "Name", get: (o) => o.name },
  { label: "Project", get: (_o, j) => str(metaOf(j).namespace) },
  { label: "Region", get: (_o, j) => str(specOf(j).regionName) },
  { label: summary, get: (_o, j) => cciSummary(kind, j) },
  { label: "Status", get: (_o, j) => conditionStatus(j), render: (_o, j) => statusChip(conditionStatus(j)) },
  { label: "Created", get: cciCreated },
];
const AA_COLS: Partial<Record<Kind, Col[]>> = {
  project: [
    { label: "Name", get: (o) => o.name },
    { label: "Users and Groups", get: (_o, j) => String(["administrators", "users", "auditors", "advancedUsers", "members", "viewers"].reduce((n, k) => n + (((j[k] as unknown[] | undefined) ?? []).length), 0)) },
    { label: "Namespaces", get: (o, _j, l) => String(l ? l.objects.filter((x) => x.type === "namespace" && (str((readJson(l, x.path) as J | null)?.metadata && metaOf(readJson(l, x.path) as J).namespace) === o.name || o.in.some((r) => r.key === x.key))).length : 0) },
    { label: "Description", get: (_o, j) => str(j.description) },
  ],
  region: [
    { label: "Name", get: (o) => o.name },
  ],
  zone: [
    { label: "Name", get: (o) => o.name },
    { label: "Region", get: (_o, j) => str((j.region as J | undefined)?.name) },
    { label: "CPU Limit", get: (_o, j) => aa.ghz(j.cpuLimitMHz) },
    { label: "CPU Used", get: (_o, j) => aa.ghz(j.cpuUsedMHz) },
    { label: "Memory Limit", get: (_o, j) => aa.gib(j.memoryLimitMiB) },
    { label: "Memory Used", get: (_o, j) => aa.gib(j.memoryUsedMiB) },
  ],
  "vm-class": [
    { label: "Name", get: (o) => o.name },
    { label: "CPU", get: (_o, j) => (j.cpuCount !== undefined ? `${str(j.cpuCount)} vCPU` : "") },
    { label: "Memory", get: (_o, j) => aa.gib(j.memoryMiB) },
    { label: "Reservation", get: (_o, j) => (j.reserved ? "Guaranteed" : "Best effort") },
    { label: "Region", get: (_o, j) => str((j.region as J | undefined)?.name) },
  ],
  "storage-class": [
    { label: "Name", get: (o) => o.name },
    { label: "Region", get: (_o, j) => str((j.region as J | undefined)?.name) },
    { label: "Zones", get: (_o, j) => aa.names(j.zones) },
    { label: "Capacity", get: (_o, j) => aa.gib(j.storageCapacityMiB) },
    { label: "Consumed", get: (_o, j) => aa.gib(j.storageConsumedMiB) },
  ],
  "content-library": [
    { label: "Name", get: (o) => o.name },
    { label: "Type", get: (_o, j) => str(j.libraryType) },
    { label: "Storage Classes", get: (_o, j) => aa.names(j.storageClasses) },
    { label: "Subscribed", get: (_o, j) => yn(j.isSubscribed) },
    { label: "Status", get: (_o, j) => str(j.status), render: (_o, j) => statusChip(str(j.status)) },
  ],
  "content-library-item": [
    { label: "Name", get: (o) => o.name },
    { label: "Type", get: (_o, j) => str(j.itemType) },
    { label: "Content Library", get: (_o, j) => str((j.contentLibrary as J | undefined)?.name) },
    { label: "Size", get: (_o, j) => (j.sizeBytes ? `${Math.round((Number(j.sizeBytes) / 1073741824) * 10) / 10} GB` : "") },
    { label: "Image ID", get: (_o, j) => str(j.imageIdentifier) },
    { label: "Status", get: (_o, j) => str(j.status), render: (_o, j) => statusChip(str(j.status)) },
  ],
  // the portal's Namespaces columns. The namespace record holds limits but not the used amounts,
  // so "used" is Not captured (the utilization API's per-namespace figures do not match the portal).
  namespace: [
    { label: "Name", get: (o) => o.name },
    { label: "Project", get: (_o, j) => orNC(metaOf(j).namespace) },
    { label: "Status", get: (_o, j) => conditionStatus(j) || NC, render: (_o, j) => (conditionStatus(j) ? statusChip(conditionStatus(j)) : ncCell(NC)) },
    { label: "Region", get: (_o, j) => orNC(specOf(j).regionName) },
    { label: "VPC", get: (_o, j) => orNC(specOf(j).vpcName) },
    { label: "CPU Utilization", get: (o, j, l) => nsUse(o, j, l, "cpu"), render: (o, j, l) => nsUseCell(o, j, l, "cpu") },
    { label: "Memory Utilization", get: (o, j, l) => nsUse(o, j, l, "memory"), render: (o, j, l) => nsUseCell(o, j, l, "memory") },
    { label: "Storage", get: (o, j, l) => nsUse(o, j, l, "storage"), render: (o, j, l) => nsUseCell(o, j, l, "storage") },
  ],
  // the portal's Namespace Class columns; sizing comes from the class config (collector 2026.9.0+)
  "namespace-class": [
    { label: "Name", get: (o) => o.name },
    { label: "Description", get: (_o, j) => str(specOf(j).description ?? j.description) },
    { label: "Zones", get: (o, _j, l) => sizing(o, l)?.zones ?? NC, hideWhen: noClassConfigs },
    { label: "CPU Limit", get: (o, _j, l) => sizing(o, l)?.cpuLimit ?? NC, hideWhen: noClassConfigs },
    { label: "CPU Reservation", get: (o, _j, l) => sizing(o, l)?.cpuReservation ?? NC, hideWhen: noClassConfigs },
    { label: "Memory Limit", get: (o, _j, l) => sizing(o, l)?.memoryLimit ?? NC, hideWhen: noClassConfigs },
    { label: "Memory Reservation", get: (o, _j, l) => sizing(o, l)?.memoryReservation ?? NC, hideWhen: noClassConfigs },
    { label: "Storage Classes", get: (o, _j, l) => orNC(sizing(o, l)?.storageClasses), hideWhen: noClassConfigs },
    { label: "VM Classes", get: (o, _j, l) => orNC(sizing(o, l)?.vmClasses), hideWhen: noClassConfigs },
  ],
  // the portal's Virtual Private Clouds > VPCs columns
  vpc: [
    { label: "Name", get: (o) => o.name },
    { label: "Region", get: (_o, j) => orNC(specOf(j).regionName) },
    { label: "Transit gateway", get: (o, j, l) => vpcTransitGateway(o, j, l ?? null) || NC },
    { label: "'Private - VPC' IPv4 CIDRs", get: (_o, j) => aa.join(specOf(j).privateIPs) },
    { label: "Default SNAT IP", get: (o, j, l) => orNC(pickStatus(j, /snat/i) ?? vpcSnatIp(o, l ?? null)) },
    // a dash only when the package holds namespaces and none uses this VPC
    { label: "Namespaces", get: (o, _j, l) => (l && l.objects.some((x) => x.type === "namespace") ? linked(o, l, "uses-vpc").join(", ") || "-" : NC) },
    { label: "Status", get: (_o, j) => conditionStatus(j), render: (_o, j) => statusChip(conditionStatus(j)) },
  ],
  // the portal's Virtual Private Clouds > Connectivity Profiles columns
  "connectivity-profile": [
    { label: "Name", get: (o) => o.name, render: (o, j) => (
      <>
        {o.name}
        {truthy(specOf(j).isDefault) && <span className="vl-chip-default">Default</span>}
      </>
    ) },
    { label: "Region", get: (_o, j) => orNC(specOf(j).regionName) },
    { label: "Transit gateway", get: (_o, j) => orNC(specOf(j).transitGatewayName) },
    { label: "External IPv4 blocks", get: (_o, j) => orNC(specOf(j).externalIPBlockNames, (v) => aa.join(v)) },
    { label: "'Private - TGW' IPv4 blocks", get: (_o, j) => orNC(specOf(j).privateTGWIPBlockNames, (v) => aa.join(v)) },
    { label: "VPCs", get: (o, _j, l) => { const v = profileVpcs(o, l ?? null); return v === undefined ? NC : v.join(", ") || "-"; } },
  ],
  "transit-gateway": cciCols("transit-gateway", "Transit Subnets"),
  // the portal's IP Management > IP Address Blocks columns (IP blocks are organization-wide, so no project)
  "ip-block": [
    { label: "Name", get: (o) => o.name },
    { label: "Region", get: (_o, j) => orNC(specOf(j).regionName) },
    { label: "CIDRs/Ranges", get: (_o, j) => orNC(specOf(j).cidrs ?? specOf(j).cidr, (v) => aa.join(v)) },
    { label: "Visibility", get: (o, j, l) => blockVisibility(o, j, l ?? null) },
    { label: "Applicable quotas", get: (o, j, l) => (blockVisibility(o, j, l ?? null) === "Private - VPC" ? "Not Applicable" : blockRefs(o, l ?? null, "ip-quota", /ipBlockNames/).join(", ") || "--") },
    { label: "Connectivity Profiles", get: (o, j, l) => (blockVisibility(o, j, l ?? null) === "Private - VPC" ? "Not Applicable" : blockRefs(o, l ?? null, "connectivity-profile", /externalIPBlockNames|privateTGWIPBlockNames/).join(", ") || "--") },
    { label: "Overall Usage", get: (_o, j) => orNC(((j.status ?? {}) as J).usagePercentage, (v) => `${Number(v).toFixed(2)}%`), render: (_o, j) => usageBar(((j.status ?? {}) as J).usagePercentage) },
  ],
  // the portal's IP Management > IP Quotas columns; the CCI Limit spec is read by field name pattern
  "ip-quota": [
    { label: "Name", get: (o) => o.name },
    { label: "Region", get: (_o, j) => orNC(specOf(j).regionName ?? pickSpec(j, /^region/i)) },
    { label: "Visibility", get: (_o, j) => orNC(pickSpec(j, /visibility/i)) },
    { label: "IP blocks", get: (_o, j) => orNC(pickSpec(j, /ip.?blocks?(names?|refs?)?$/i), (v) => aa.join(v)) },
    { label: "Number of single IPs", get: (_o, j) => orNC(pickSpec(j, /single.?ip/i)) },
    { label: "Number of CIDRs", get: (_o, j) => orNC(((pickSpec(j, /^otherCIDRs$/i) ?? {}) as J).totalCount ?? pickSpec(j, /numberofcidrs|cidrcount/i)) },
    { label: "Max size of subnet", get: (_o, j) => orNC(((pickSpec(j, /^otherCIDRs$/i) ?? {}) as J).mask ?? pickSpec(j, /max.*(subnet|cidr|prefix)|prefixlength/i), (v) => (/^\d+$/.test(str(v)) ? `/${str(v)}` : str(v))) },
    { label: "Associated with", get: (_o, j) => orNC(pickSpec(j, /associat|appliedto|targets?/i), (v) => aa.join(v)) },
  ],
  subnet: cciCols("subnet", "Addresses"),
  "subnet-set": cciCols("subnet-set", "Addresses"),
  "nat-rule": cciCols("nat-rule", "Rule"),
  "static-route": cciCols("static-route", "Route"),
  // the portal's Transit Gateways > External Connections (Centralized Connections) columns
  "gateway-connection": [
    { label: "Name", get: (o) => o.name },
    { label: "Region", get: (_o, j) => orNC(specOf(j).regionName) },
    { label: "Remote Networks", get: (_o, j) => orNC(pickSpec(j, /remote.?networks?|remote.?cidrs?/i), (v) => aa.join(v)) },
    { label: "Advertised IP Blocks", get: (_o, j) => advertised(j) },
    { label: "Connected Transit Gateways", get: (_o, j) => orNC(pickSpec(j, /transit.?gateways?(names?)?$/i), (v) => aa.join(v)) },
    { label: "SNAT", get: (_o, j) => orNC(((specOf(j).natConfig ?? undefined) as J | undefined)?.enableSNAT, (v) => (truthy(v) ? "Enabled" : "Disabled")) },
    { label: "Status", get: (_o, j) => conditionStatus(j), render: (_o, j) => statusChip(conditionStatus(j)) },
  ],
  // the portal's Virtual Private Clouds > DHCP Settings
  "vpc-service-profile": [
    { label: "Name", get: (o) => o.name, render: (o, j) => (
      <>
        {o.name}
        {truthy(specOf(j).isDefault) && <span className="vl-chip-default">Default</span>}
      </>
    ) },
    { label: "Region", get: (_o, j) => str(specOf(j).regionName) },
    { label: "DHCP", get: (_o, j) => { if (specOf(j).dhcpConfig === undefined) return NC; const d = (specOf(j).dhcpConfig ?? {}) as J; return d.dhcpServerConfig ? (truthy(((d.dhcpServerConfig as J).advancedConfig as J | undefined)?.isDistributedDHCP) ? "Distributed DHCP server" : "DHCP server") : d.dhcpRelayConfig ? "DHCP relay" : "-"; } },
    { label: "Lease Time", get: (_o, j) => { if (specOf(j).dhcpConfig === undefined) return NC; const t = Number(((specOf(j).dhcpConfig as J | undefined)?.dhcpServerConfig as J | undefined)?.leaseTime); return t ? `${t} s${t % 3600 === 0 ? ` (${t / 3600} h)` : ""}` : "-"; } },
  ],
  "network-limit": cciCols("network-limit", "Limits"),
  "firewall-policy": [
    { label: "Name", get: (o) => o.name, render: (o, j) => (
      <>
        {o.name}
        {truthy(specOf(j).isDefault) && <span className="vl-chip-default">Default</span>}
      </>
    ) },
    { label: "Category", get: (_o, j) => orNC(specOf(j).category) },
    { label: "Applied To", get: (_o, j) => orNC(((specOf(j).appliedTo ?? {}) as J).groupNames, (v) => aa.join(v)) },
    { label: "Rules", get: (_o, j) => orNC(((j.status ?? {}) as J).ruleCount ?? (specOf(j).rules as unknown[] | undefined)?.length) },
    { label: "Priority", get: (_o, j) => orNC(specOf(j).priority) },
    { label: "Stateful", get: (_o, j) => orNC(specOf(j).stateful, (v) => (v === false ? "No" : "Yes")) },
  ],
  "gateway-firewall-policy": cciCols("gateway-firewall-policy", "Rules"),
  // the portal's Firewall > Security Profiles columns; the CCI spec is read by field name pattern
  "security-profile": [
    { label: "Name", get: (o) => o.name, render: (o, j) => (
      <>
        {o.name}
        {isDefaultProfile(j) && <span className="vl-chip-default">Default</span>}
      </>
    ) },
    { label: "Security Strategy", get: (_o, j) => orNC(pickSpec(j, /strateg/i), (v) => aa.join(v)) },
    { label: "Gateway Firewall Activation", get: (_o, j) => (pickSpec(j, /northsouth|gateway.?firewall|firewall.?(enabled|activation|enable)/i) === undefined ? NC : gwFirewall(j) ? "On" : "Off"), render: (_o, j) => (pickSpec(j, /northsouth|gateway.?firewall|firewall.?(enabled|activation|enable)/i) === undefined ? ncCell(NC) : toggle(gwFirewall(j))) },
    { label: "VPC Applied To", get: (o, _j, l) => String(attachedVpcs(o.name, l ?? null)) },
  ],
  // the portal's Firewall > Groups columns. Compute Members are resolved by NSX at run time (the
  // portal's "View Members" link); the record holds them only when it lists IPs or criteria.
  "security-group": [
    { label: "Name", get: (o) => o.name, render: (o, j) => (
      <>
        {o.name}
        {truthy(specOf(j).systemOwned) && <span className="vl-chip-default">System</span>}
      </>
    ) },
    { label: "Region", get: (_o, j) => orNC(specOf(j).regionName) },
    { label: "Compute Members", get: (_o, j) => groupMembers(j) },
    { label: "Status", get: (_o, j) => conditionStatus(j) || NC, render: (_o, j) => (conditionStatus(j) ? statusChip(conditionStatus(j)) : ncCell(NC)) },
  ],
  "vpc-security-group": [
    { label: "Name", get: (o) => o.name },
    { label: "VPC", get: (_o, j) => str(specOf(j).vpcName) },
    { label: "Region", get: (_o, j) => str(specOf(j).regionName) },
    { label: "System Owned", get: (_o, j) => (truthy(specOf(j).systemOwned) ? "Yes" : "No") },
    { label: "Members", get: (_o, j) => groupMembers(j) },
  ],
  "k8s-policy": cciCols("k8s-policy", "Configuration"),
  "project-role": cciCols("project-role", "Configuration"),
  "project-role-binding": cciCols("project-role-binding", "Binding"),
  user: [
    { label: "User Name", get: (o) => o.name },
    { label: "Full Name", get: (_o, j) => str(j.fullName) || "-" },
    { label: "Email", get: (_o, j) => str(j.email) || "-" },
    { label: "State", get: (_o, j) => (j.enabled === false ? "Disabled" : "Enabled") },
    { label: "Locked", get: (_o, j) => (j.locked ? "Locked" : "Unlocked") },
    { label: "Effective Roles", get: (_o, j) => effRoles(j).join(", "), render: (_o, j) => roleList(effRoles(j)) },
    { label: "Provider Type", get: (_o, j) => titleCase(str(j.providerType)) },
    { label: "Stranded", get: (_o, j) => (j.stranded ? "Yes" : "No") },
  ],
  group: [
    { label: "Name", get: (o) => o.name },
    { label: "Provider", get: (_o, j) => str(j.providerType) },
    { label: "Description", get: (_o, j) => str(j.description) },
  ],
  role: [
    { label: "Name", get: (o) => o.name },
    { label: "Description", get: (_o, j) => str(j.description) },
    { label: "Read Only", get: (_o, j) => yn(j.readOnly) },
  ],
  integration: [
    { label: "Name", get: (o) => o.name },
    { label: "Type", get: (_o, j) => str(j.integrationType) },
    { label: "Endpoint", get: (o) => o.meta?.detail ? String(o.meta.detail).split(" / ").slice(1).join(" / ") : "" },
    { label: "Description", get: (_o, j) => str(j.description) },
  ],
  "identity-provider": [
    { label: "Protocol", get: (o) => o.name },
    { label: "Status", get: (_o, j) => (j.enabled ? "Enabled" : "Not configured"), render: (_o, j) => statusChip(j.enabled ? "Enabled" : "Not configured") },
    { label: "Issuer / Server", get: (_o, j) => {
      const st = (j.settings ?? {}) as J;
      const ldap = (st.customOrgLdapSettings ?? {}) as J;
      return str(st.issuerId ?? st.samlSPEntityId ?? ldap.hostName ?? st.orgLdapMode);
    } },
    { label: "Client / Bind User", get: (_o, j) => {
      const st = (j.settings ?? {}) as J;
      return str(st.clientId ?? ((st.customOrgLdapSettings ?? {}) as J).userName);
    } },
  ],
  secret: [
    { label: "Name", get: (o) => o.name },
    { label: "Scope", get: (o) => String(o.meta?.detail ?? "") },
    { label: "Description", get: (_o, j) => str(j.description) },
    { label: "Created", get: (_o, j) => fmt(j.createdAt) },
    { label: "Updated", get: (_o, j) => fmt(j.updatedAt) },
  ],
  "service-account": [
    { label: "Name", get: (o) => o.name },
    { label: "Role", get: (_o, j) => roleNames(j).join(", "), render: (_o, j) => roleList(roleNames(j)) },
    { label: "Status", get: (_o, j) => titleCase(str(j.status)), render: (_o, j) => statusChip(titleCase(str(j.status))) },
    { label: "Software ID", get: (_o, j) => str(j.softwareId) },
    { label: "Client URI", get: (_o, j) => str(j.uri) },
    { label: "Software Version", get: (_o, j) => str(j.softwareVersion) },
  ],
};

const COLS: Partial<Record<Kind, Col[]>> = {
  ...AA_COLS,
  "cloud-account": [
    { label: "Name", get: (o) => o.name },
    { label: "Type", get: (_o, j) => ACCOUNT_TYPES[str(j.cloudAccountType)] ?? str(j.cloudAccountType) },
    { label: "Address", get: (_o, j) => str((j.cloudAccountProperties as J)?.hostName ?? (j.cloudAccountProperties as J)?.hostname) },
    { label: "Regions", get: (o) => ((o.meta.regions as string[] | undefined) ?? []).join(", ") },
    { label: "Capability Tags", get: (o) => tagList(o), render: (o) => tagChips(o) },
    { label: "Description", get: (_o, j) => str(j.description) },
  ],
  "cloud-zone": [
    { label: "Name", get: (o) => o.name },
    { label: "Account / Region", get: (o) => acctRegion(o) },
    { label: "Placement Policy", get: (_o, j) => str(j.placementPolicy) },
    { label: "Capability Tags", get: (o) => tagList(o), render: (o) => tagChips(o) },
    { label: "Compute Filter", get: (_o, j) => ((j.tagsToMatch as J[] | undefined) ?? []).map((t) => (t.value ? `${str(t.key)}:${str(t.value)}` : str(t.key))).join(", ") },
    { label: "Description", get: (_o, j) => str(j.description) },
  ],
  "network-profile": [
    { label: "Name", get: (o) => o.name },
    { label: "Account / Region", get: (o) => acctRegion(o) },
    { label: "Networks", get: (o) => String(((o.meta.fabricNetworkIds as string[] | undefined) ?? []).length) },
    { label: "Isolation", get: (_o, j) => str(j.isolationType) },
    { label: "Capability Tags", get: (o) => tagList(o), render: (o) => tagChips(o) },
    { label: "Description", get: (_o, j) => str(j.description) },
  ],
  "storage-profile": [
    { label: "Name", get: (o) => o.name },
    { label: "Account / Region", get: (o) => acctRegion(o) },
    { label: "Default", get: (_o, j) => (j.defaultItem ? "Yes" : "No") },
    { label: "Disk Properties", get: (_o, j) => Object.entries((j.diskProperties as J) ?? {}).map(([k, v]) => `${k}: ${str(v)}`).join(", ") },
    { label: "Capability Tags", get: (o) => tagList(o), render: (o) => tagChips(o) },
  ],
  tag: [
    { label: "Tag", get: (o) => o.name },
    { label: "Key", get: (o) => str(o.meta.key) },
    { label: "Value", get: (o) => str(o.meta.value) },
    { label: "Tagged On", get: (o) => String(o.in.filter((r) => r.rel === "has-tag").length) },
    { label: "Required By", get: (o) => String(o.in.filter((r) => r.rel === "needs-tag").length) },
  ],
  template: [
    { label: "Name", get: (o) => o.name },
    { label: "Status", get: (_o, j) => (j.status === "RELEASED" ? "Released" : j.status === "VERSIONED" ? "Versioned" : j.status ? "Draft" : ""), render: (_o, j) => statusChip(j.status === "RELEASED" ? "Released" : j.status === "VERSIONED" ? "Versioned" : j.status ? "Draft" : "") },
    { label: "Project", get: (o, j) => o.project || str(j.projectName) },
    { label: "Versions", get: (_o, j) => (j.totalVersions !== undefined ? `${str(j.totalVersions)} (${str(j.totalReleasedVersions ?? 0)} released)` : "") },
    { label: "Last Updated", get: (_o, j) => updated(j) },
    { label: "Updated By", get: (_o, j) => updatedBy(j) },
  ],
  "custom-resource": [
    { label: "Name", get: (o) => o.name },
    { label: "Resource Type", get: (_o, j) => str(j.resourceType) },
    { label: "Status", get: (_o, j) => str(j.status), render: (_o, j) => statusChip(str(j.status)) },
    { label: "Project", get: (o) => o.project ?? "" },
    { label: "Last Updated", get: (_o, j) => updated(j) },
  ],
  "resource-action": [
    { label: "Name", get: (o) => o.name },
    { label: "Resource Type", get: (_o, j) => str(j.resourceType) },
    { label: "Runnable", get: (o, j) => o.out.find((r) => r.rel === "runs")?.obj?.name ?? str((j.runnableItem as J)?.name ?? (j.runnableItem as J)?.id) },
    { label: "Status", get: (_o, j) => str(j.status), render: (_o, j) => statusChip(str(j.status)) },
    { label: "Project", get: (o) => o.project ?? "" },
  ],
  "property-group": [
    { label: "Name", get: (o) => o.name },
    { label: "Type", get: (_o, j) => (j.type === "INPUT" ? "Input" : j.type === "CONSTANT" ? "Constant" : str(j.type)) },
    { label: "Properties", get: (_o, j) => String(Object.keys((j.properties as J) ?? {}).length) },
    { label: "Project", get: (o) => o.project ?? "" },
    { label: "Description", get: (_o, j) => str(j.description) },
  ],
  "content-source": [
    { label: "Name", get: (o) => o.name },
    { label: "Type", get: (_o, j) => SOURCE_TYPES[str(j.typeId)] ?? str(j.typeId) },
    { label: "Project", get: (o) => o.project ?? "" },
    { label: "Items", get: (_o, j) => (j.itemsFound !== undefined ? `${str(j.itemsImported ?? 0)} of ${str(j.itemsFound)} imported` : "") },
    { label: "Last Import", get: (_o, j) => fmt(j.lastImportCompletedAt) },
    { label: "Last Updated", get: (_o, j) => updated(j) },
  ],
  "catalog-item": [
    { label: "Name", get: (o) => o.name },
    { label: "Type", get: (o, j) => str((j.type as J)?.name) || str(o.meta.typeName ?? o.meta.type) },
    { label: "Source", get: (o) => o.out.find((r) => r.rel === "from-source")?.obj?.name ?? "" },
    { label: "Projects", get: (o) => ((o.meta.projects as string[] | undefined)?.join(", ") || o.project) ?? "" },
    { label: "Custom Form", get: (o) => (o.meta.hasCustomForm ? "Yes" : "No") },
    { label: "Last Updated", get: (_o, j) => updated(j) },
  ],
  policy: [
    { label: "Name", get: (o) => o.name },
    { label: "Type", get: (_o, j) => policyTypeLabel(j.typeId) },
    { label: "Enforcement", get: (_o, j) => (j.enforcementType === "HARD" ? "Hard" : j.enforcementType === "SOFT" ? "Soft" : str(j.enforcementType)) },
    { label: "Scope", get: (o, j) => (j.projectId ? o.project || str(j.projectId) : "Organization") },
    { label: "Last Updated", get: (_o, j) => updated(j) },
    { label: "Updated By", get: (_o, j) => updatedBy(j) },
  ],
  subscription: [
    { label: "Name", get: (o) => o.name },
    { label: "Event Topic", get: (o, j) => str(o.meta.eventTopicId ?? j.eventTopicId) },
    { label: "Runnable", get: (o, j) => o.out.find((r) => r.rel === "runs")?.obj?.name ?? `${/vro/i.test(str(j.runnableType)) ? "vRO workflow " : ""}${str(j.runnableId)}` },
    { label: "Blocking", get: (_o, j) => (j.blocking ? "Yes" : "No") },
    { label: "Priority", get: (_o, j) => str(j.priority) },
    { label: "Status", get: (_o, j) => (j.disabled ? "Disabled" : "Enabled"), render: (_o, j) => statusChip(j.disabled ? "Disabled" : "Enabled") },
  ],
  "abx-action": [
    { label: "Name", get: (o) => o.name },
    { label: "Type", get: (_o, j) => (j.actionType === "FLOW" ? "Flow" : "Script") },
    { label: "Runtime", get: (_o, j) => str(j.runtime ?? j.runtimeName) + (j.runtimeVersion ? ` ${str(j.runtimeVersion)}` : "") },
    { label: "Project", get: (o) => o.project ?? "" },
    { label: "Provider", get: (_o, j) => str(j.provider) },
    { label: "Last Updated", get: (_o, j) => updated(j) },
  ],
};

function Grid({ cols, rows, empty }: { cols: { label: string }[]; rows: { key: string; cells: ReactNode[]; onClick?: () => void }[]; empty: string }) {
  return (
    <div className="vl-grid">
      <div className="vl-row vl-head" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
        {cols.map((c) => (
          <span key={c.label}>{c.label}</span>
        ))}
      </div>
      {rows.map((r) => (
        <div
          key={r.key}
          className={`vl-row${r.onClick ? " vl-click" : ""}`}
          style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}
          role={r.onClick ? "button" : undefined}
          tabIndex={r.onClick ? 0 : undefined}
          onClick={r.onClick}
          onKeyDown={(e) => r.onClick && e.key === "Enter" && r.onClick()}
        >
          {r.cells.map((c, i) => (
            <span key={i}>{c}</span>
          ))}
        </div>
      ))}
      {!rows.length && <div className="vl-empty">{empty}</div>}
      <div className="vl-foot">{rows.length ? `1 - ${rows.length} of ${rows.length} items` : "0 items"}</div>
    </div>
  );
}

function Head({ title, count, q, setQ, extra, embedded }: { title: string; count: number; q: string; setQ: (s: string) => void; extra?: ReactNode; embedded?: boolean }) {
  return (
    <div className="vl-headbar">
      {/* inside a tabbed page the tab names the list, as in the portal */}
      {!embedded && (
        <h2 className="vc-title">
          {title} <span className="vc-count">{count}</span>
        </h2>
      )}
      {!embedded && <span className="vc-ro">Read-only</span>}
      {extra}
      <div className="spacer" />
      <label className="vc-search">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" strokeLinecap="round" />
        </svg>
        <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
    </div>
  );
}

function ObjectList({ kind, title, ledger, onNav, embedded }: { kind: Kind; title: string; ledger: Ledger; onNav: (k: string) => void; embedded?: boolean }) {
  const allCols: Col[] = COLS[kind] ?? [{ label: "Name", get: (o: LedgerObject) => o.name }];
  const cols = allCols.filter((c) => !c.hideWhen?.(ledger));
  const hidden = allCols.length - cols.length;
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ i: number; dir: 1 | -1 }>({ i: 0, dir: 1 });
  const [ptype, setPtype] = useState("");
  const all = useMemo(() => ledger.objects.filter((o) => o.type === kind).map((o) => ({ o, j: (readJson(ledger, o.path) ?? {}) as J })), [ledger, kind]);
  const ptypes = kind === "policy" ? [...new Set(all.map((x) => policyTypeLabel(x.j.typeId)))].sort() : [];
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all
      .filter((x) => (!ptype || policyTypeLabel(x.j.typeId) === ptype) && (!s || cols.some((c) => c.get(x.o, x.j, ledger).toLowerCase().includes(s))))
      .sort((a, b) => cols[sort.i].get(a.o, a.j, ledger).localeCompare(cols[sort.i].get(b.o, b.j, ledger), undefined, { numeric: true }) * sort.dir);
  }, [all, q, sort, ptype, cols, ledger]);

  return (
    <div className="vl">
      <Head
        embedded={embedded}
        title={title}
        count={all.length}
        q={q}
        setQ={setQ}
        extra={
          ptypes.length > 1 ? (
            <label className="vc-filter">
              <select value={ptype} onChange={(e) => setPtype(e.target.value)} aria-label="Filter by policy type">
                <option value="">All types</option>
                {ptypes.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          ) : undefined
        }
      />
      {hidden > 0 && kind === "namespace-class" && (
        <div className="callout aa-missing" role="note">
          Zones, CPU and memory limits and reservations, and the storage and VM classes of each namespace class are not in this package. They are exported by
          collector 2026.9.0 or later; export again with the latest <code>Export-VCFALedgerPackage.ps1</code> to see them here.
        </div>
      )}
      <div className="vl-grid">
        <div className="vl-row vl-head" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
          {cols.map((c, i) => (
            <button key={c.label} className="vl-sort" onClick={() => setSort({ i, dir: sort.i === i ? (-sort.dir as 1 | -1) : 1 })}>
              {c.label}
              {sort.i === i && <span aria-hidden>{sort.dir === 1 ? " ▲" : " ▼"}</span>}
            </button>
          ))}
        </div>
        {rows.map(({ o, j }) => (
          <div
            key={o.key}
            className="vl-row vl-click"
            style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}
            role="button"
            tabIndex={0}
            onClick={() => onNav(o.key)}
            onKeyDown={(e) => e.key === "Enter" && onNav(o.key)}
          >
            {cols.map((c, i) => (
              <span key={c.label} className={i === 0 ? "vl-name" : undefined} title={c.get(o, j, ledger)}>
                {i === 0 && kind === "catalog-item" && <ItemIcon o={o} l={ledger} size={18} />}
                {c.render ? c.render(o, j, ledger) : ncCell(c.get(o, j, ledger), kind in AA_COLS)}
                {i === 0 && o.selectedBy === "dependency" && <span className="tag" title="Added to the export as a dependency">dep</span>}
              </span>
            ))}
          </div>
        ))}
        {!rows.length && <div className="vl-empty">{all.length ? "No items match." : `This export has no ${title.toLowerCase()}.`}</div>}
        <div className="vl-foot">{rows.length ? `1 - ${rows.length} of ${rows.length} items` : "0 items"}</div>
      </div>
    </div>
  );
}

function EventTopics({ ledger, onNav }: { ledger: Ledger; onNav: (k: string) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const subs = ledger.objects.filter((o) => o.type === "subscription");
  const topics = [...ledger.topics.values()].filter((t) => {
    const s = q.trim().toLowerCase();
    return !s || str(t.name).toLowerCase().includes(s) || str(t.id).toLowerCase().includes(s);
  });
  return (
    <div className="vl">
      <Head title="Event Topics" count={ledger.topics.size} q={q} setQ={setQ} />
      <p className="vl-note">Only the topics used by subscriptions in this export are captured. Click a row for its payload schema.</p>
      <div className="vl-grid">
        <div className="vl-row vl-head" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
          <span>Name</span>
          <span>Topic ID</span>
          <span>Blockable</span>
          <span>Subscriptions</span>
        </div>
        {topics.map((t) => {
          const id = str(t.id);
          const using = subs.filter((s) => str(s.meta.eventTopicId) === id);
          return (
            <div key={id}>
              <div className="vl-row vl-click" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }} onClick={() => setOpen(open === id ? null : id)} role="button" tabIndex={0} aria-expanded={open === id}>
                <span className="vl-name">
                  <span className="vl-caret">{open === id ? "▾" : "▸"}</span> {str(t.name) || id}
                </span>
                <span>
                  <code>{id}</code>
                </span>
                <span>{t.blockable ? "Yes" : "No"}</span>
                <span className="vl-chips">
                  {using.map((s) => (
                    <button
                      key={s.key}
                      className="vx-link"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNav(s.key);
                      }}
                    >
                      {s.name}
                    </button>
                  ))}
                </span>
              </div>
              {open === id && (
                <div className="vl-expand">
                  {str(t.description) && <p>{str(t.description)}</p>}
                  <pre>{JSON.stringify(t.schema ?? t, null, 2)}</pre>
                </div>
              )}
            </div>
          );
        })}
        {!topics.length && <div className="vl-empty">No event topics in this export.</div>}
        <div className="vl-foot">{topics.length} items</div>
      </div>
    </div>
  );
}

function VroWorkflows({ ledger, onNav, title }: { ledger: Ledger; onNav: (k: string) => void; title: string }) {
  const [q, setQ] = useState("");
  type Row = { key: string; id: string; obj?: LedgerObject; uses: { o: LedgerObject; rel: string }[] };
  const map = new Map<string, Row>();
  for (const o of ledger.objects) {
    if (o.type === "vro-workflow" && !map.has(o.key)) map.set(o.key, { key: o.key, id: o.id, obj: o, uses: [] });
    for (const r of o.out)
      if (r.key.startsWith("vro-workflow|")) {
        if (!map.has(r.key)) map.set(r.key, { key: r.key, id: r.key.slice("vro-workflow|".length), obj: r.obj, uses: [] });
        map.get(r.key)!.uses.push({ o, rel: r.rel });
      }
  }
  const s = q.trim().toLowerCase();
  const rows = [...map.values()]
    .filter((w) => !s || w.id.includes(s) || (w.obj?.name ?? "").toLowerCase().includes(s) || str(w.obj?.meta.path).toLowerCase().includes(s) || w.uses.some((u) => u.o.name.toLowerCase().includes(s)))
    .sort((a, b) => (a.obj?.name ?? "~" + a.id).localeCompare(b.obj?.name ?? "~" + b.id));
  const missing = rows.filter((w) => !w.obj).length;
  return (
    <div className="vl">
      <Head title={title} count={map.size} q={q} setQ={setQ} />
      <p className="vl-note">
        vRO workflows that objects in this export run, with their folder, version, inputs, outputs and step outline. Their scripts are not exported: open the vRO package in
        vRO Peekage for those.
      </p>
      {missing > 0 && !ledger.manifest.vroWorkflows && (
        <div className="callout warn vl-old">
          This package was made with collector <strong>{ledger.manifest.tool?.version ?? "?"}</strong>, which did not look up workflow names. Re-run collector 2026.4.0 or later to see
          them.
        </div>
      )}
      <Grid
        cols={[{ label: "Name" }, { label: "Folder" }, { label: "Version" }, { label: "Used By" }, { label: "As" }]}
        rows={rows.map((w) => {
          const st = vroStatus(ledger, w.id);
          return {
            key: w.key,
            onClick: w.obj ? () => onNav(w.obj!.key) : undefined,
            cells: [
              w.obj ? (
                <span key="n" className="vl-name">
                  {w.obj.name}
                </span>
              ) : (
                <span key="n">
                  <code>{w.id}</code>{" "}
                  {st === "NOT_FOUND" ? (
                    <span className="vl-status bad" title="No workflow with this id in the built-in Orchestrator: deleted, or on an external vRO">
                      not found
                    </span>
                  ) : null}
                </span>
              ),
              <span key="f" className="small">
                {str(w.obj?.meta.path)}
              </span>,
              str(w.obj?.meta.version),
              <span key="u" className="vl-chips">
                {w.uses.map((u, i) => (
                  <button
                    key={i}
                    className="vx-link"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNav(u.o.key);
                    }}
                  >
                    {u.o.name}
                  </button>
                ))}
              </span>,
              <span key="r">{[...new Set(w.uses.map((u) => relLabel(u.rel, "out")))].join(", ")}</span>,
            ],
          };
        })}
        empty="No vRO workflows are referenced in this export."
      />
    </div>
  );
}

/** Image / flavor mappings: one row per mapping name per region, like VCFA. */
function MappingList({ kind, title, ledger, onNav }: { kind: "image-profile" | "flavor-profile"; title: string; ledger: Ledger; onNav: (k: string) => void }) {
  const [q, setQ] = useState("");
  const prop = kind === "image-profile" ? "imageMappings" : "flavorMappings";
  const rows = useMemo(() => {
    const out: { key: string; o: LedgerObject; name: string; value: string; detail: string }[] = [];
    for (const o of ledger.objects.filter((x) => x.type === kind)) {
      const j = (readJson(ledger, o.path) ?? {}) as J;
      const mapping = (((j[prop] as J)?.mapping as Record<string, J>) ?? {}) as Record<string, J>;
      for (const [name, m] of Object.entries(mapping)) {
        const value =
          kind === "image-profile"
            ? str(m.name ?? m.externalId ?? m.id)
            : m.cpuCount !== undefined
              ? `${str(m.cpuCount)} vCPU, ${m.memoryInMB !== undefined ? `${Math.round(Number(m.memoryInMB) / 1024 * 10) / 10} GB` : "?"} memory`
              : str(m.name ?? m.id);
        const detail = kind === "image-profile" ? [str(m.osFamily), m.cloudConfig ? "cloud config" : "", (m.constraints as J[] | undefined)?.length ? "constraints" : ""].filter(Boolean).join(" · ") : str(m.name ?? "");
        out.push({ key: `${o.key}|${name}`, o, name, value, detail });
      }
    }
    const s = q.trim().toLowerCase();
    return out
      .filter((r) => !s || r.name.toLowerCase().includes(s) || r.value.toLowerCase().includes(s) || acctRegion(r.o).toLowerCase().includes(s))
      .sort((a, b) => a.name.localeCompare(b.name) || acctRegion(a.o).localeCompare(acctRegion(b.o)));
  }, [ledger, kind, prop, q]);
  const names = new Set(rows.map((r) => r.name));
  return (
    <div className="vl">
      <Head title={title} count={names.size} q={q} setQ={setQ} />
      <Grid
        cols={[{ label: kind === "image-profile" ? "Image Mapping" : "Flavor Mapping" }, { label: "Account / Region" }, { label: kind === "image-profile" ? "Image" : "Value" }, { label: kind === "image-profile" ? "Details" : "Instance Type" }, { label: "Profile" }]}
        rows={rows.map((r) => ({
          key: r.key,
          onClick: () => onNav(r.o.key),
          cells: [<span key="n" className="vl-name">{r.name}</span>, acctRegion(r.o), r.value, r.detail, r.o.name],
        }))}
        empty={`This export has no ${title.toLowerCase()}.`}
      />
    </div>
  );
}

/** Collector version that first captured each kind of object. */
const SINCE: Partial<Record<string, string>> = {
  "cloud-account": "2026.3.0",
  "cloud-zone": "2026.3.0",
  "image-profile": "2026.3.0",
  "flavor-profile": "2026.3.0",
  "network-profile": "2026.3.0",
  "storage-profile": "2026.3.0",
  tag: "2026.3.0",
};
const older = (a: string, b: string) => {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
  return false;
};

export function ListPage({ page, ledger, onNav }: { page: PageId; ledger: Ledger; onNav: (k: string) => void }) {
  const { item } = pageInfo(page);
  const since = item.kind ? SINCE[item.kind] : undefined;
  const made = ledger.manifest.tool?.version ?? "";
  if (since && made && older(made, since)) {
    return (
      <>
        <div className="callout warn vl-old">
          This package was made with collector <strong>{made}</strong>, which did not capture {item.label.toLowerCase()} yet. Re-run{" "}
          <code>Export-VCFALedgerPackage.ps1</code> {since} or later on this organization to see them here.
        </div>
        <ListPageInner page={page} ledger={ledger} onNav={onNav} />
      </>
    );
  }
  return <ListPageInner page={page} ledger={ledger} onNav={onNav} />;
}

function ListPageInner({ page, ledger, onNav }: { page: PageId; ledger: Ledger; onNav: (k: string) => void }) {
  const { item } = pageInfo(page);
  if (page === "aa-blueprints") return <ObjectList key={page} kind="template" title="Blueprints" ledger={ledger} onNav={onNav} />;
  if (page === "image-mappings") return <MappingList kind="image-profile" title="Image Mappings" ledger={ledger} onNav={onNav} />;
  if (page === "flavor-mappings") return <MappingList kind="flavor-profile" title="Flavor Mappings" ledger={ledger} onNav={onNav} />;
  if (page === "event-topics") return <EventTopics ledger={ledger} onNav={onNav} />;
  if (page === "workflows" || page === "orch-workflows") return <VroWorkflows ledger={ledger} onNav={onNav} title="Workflows" />;
  if (item.tabs) return <TabbedList key={page} page={page} ledger={ledger} onNav={onNav} />;
  if (page === "aa-projects") return <AaProjects ledger={ledger} onNav={onNav} />;
  if (page === "aa-dfw") return <DfwPage ledger={ledger} onNav={onNav} />;
  if (page === "aa-regions") return <RegionsPage ledger={ledger} onNav={onNav} />;
  if (page === "aa-identity-providers") return <IdentityProviders ledger={ledger} onNav={onNav} />;
  if (!item.kind) return null;
  return <ObjectList key={page} kind={item.kind} title={item.label === "Definitions" ? "Policy Definitions" : item.label === "IP Management" ? "IP Address Blocks" : item.label} ledger={ledger} onNav={onNav} />;
}

/** All Apps Projects page: the portal's Utilization / Cost / Summary cards above the list. */
/** Small line icons for the Projects cards, after the portal's. */
const icon = (d: ReactNode) => (
  <svg className="aa-stat-ico" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
const STAT_ICON = {
  cpu: icon(<><rect x="6" y="6" width="12" height="12" rx="1.5" /><rect x="9.5" y="9.5" width="5" height="5" /><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" /></>),
  memory: icon(<><rect x="3" y="7" width="18" height="9" rx="1" /><path d="M7 10v3M11 10v3M15 10v3M6 16v3M18 16v3" /></>),
  storage: icon(<><ellipse cx="12" cy="6" rx="7" ry="2.5" /><path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" /></>),
  cost: icon(<><path d="M5 20h14l-2-9H7z" /><path d="M9 11V8a3 3 0 0 1 6 0v3" /></>),
};

function AaProjects({ ledger, onNav }: { ledger: Ledger; onNav: (k: string) => void }) {
  const u = useMemo(() => readUtilization(ledger.files.get("utilization.json")), [ledger]);
  const count = (...kinds: string[]) => ledger.objects.filter((o) => kinds.includes(o.type)).length;
  const asOf = u?.capturedAt ? new Date(u.capturedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  return (
    <>
      <div className="vl-headbar">
        <h2 className="vc-title">Projects</h2>
        <span className="vc-ro">Read-only</span>
      </div>
      <div className="aa-cards">
        <section className="aa-card">
          <h3>Utilization{asOf && <small className="aa-asof-tag" title="Recorded when the package was exported; the portal shows live values">at export · {asOf}</small>}</h3>
          {u?.org ? (
            <div className="aa-stats">
              <div className="aa-stat c1">{STAT_ICON.cpu}<b>{fmtCpu(u.org.cpu)}</b><span>Total CPU</span></div>
              <div className="aa-stat c2">{STAT_ICON.memory}<b>{fmtGb(u.org.memory)}</b><span>Total Memory</span></div>
              <div className="aa-stat c3">{STAT_ICON.storage}<b>{fmtGb(u.org.storage)}</b><span>Total Storage</span></div>
            </div>
          ) : (
            <p className="muted small">Not in this package. Run the collector with <code>-IncludeUtilization</code> to record it.</p>
          )}
        </section>
        <section className="aa-card">
          <h3>Cost{asOf && <small className="aa-asof-tag">at export</small>}</h3>
          {u?.org?.cost !== undefined ? (
            <div className="aa-stats">
              <div className="aa-stat c4">{STAT_ICON.cost}<b>{fmtCost(u.org.cost, u.org.currency)}</b><span>Cost to date this month</span></div>
            </div>
          ) : (
            <p className="muted small">{u ? "No price data." : "Not in this package."}</p>
          )}
        </section>
        <section className="aa-card">
          <h3>Summary</h3>
          <div className="aa-stats plain">
            <div className="aa-stat"><b>{count("project")}</b><span>Projects</span></div>
            <div className="aa-stat"><b>{count("namespace")}</b><span>Namespaces</span></div>
            <div className="aa-stat"><b>{count("policy", "k8s-policy")}</b><span>Policies</span></div>
            <div className="aa-stat"><b>{count("user")}</b><span>Users</span></div>
          </div>
        </section>
      </div>
      {u?.capturedAt && <p className="muted small aa-asof">CPU and memory are live usage, so the portal's figures move on after the export; storage and cost change slowly.</p>}
      <ObjectList kind="project" title="Projects" ledger={ledger} onNav={onNav} embedded />
    </>
  );
}

/** Virtual Private Clouds > DHCP Settings, as the portal draws it: a region selector and the region's DHCP configuration. */
function DhcpSettings({ ledger, onNav }: { ledger: Ledger; onNav: (k: string) => void }) {
  const profiles = useMemo(
    () => ledger.objects.filter((o) => o.type === "vpc-service-profile").map((o) => ({ o, j: (readJson(ledger, o.path) ?? {}) as J })).sort((a, b) => Number(truthy(specOf(b.j).isDefault)) - Number(truthy(specOf(a.j).isDefault))),
    [ledger],
  );
  const regions = [...new Set(profiles.map((p) => str(specOf(p.j).regionName) || "-"))].sort();
  const [region, setRegion] = useState(regions[0] ?? "");
  if (!profiles.length) return <div className="vl-empty">This export has no DHCP settings.</div>;
  const shown = profiles.filter((p) => (str(specOf(p.j).regionName) || "-") === region);
  const yn = (on: boolean) => <span className={`aa-dot ${on ? "on" : "off"}`}>{on ? "Yes" : "No"}</span>;
  const ips = (v: unknown) => (Array.isArray(v) && v.length ? aa.join(v) : "--");
  return (
    <>
      <label className="aa-region">
        <b>Select region</b>
        <select value={region} onChange={(e) => setRegion(e.target.value)}>
          {regions.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      {shown.map(({ o, j }) => {
        const d = (specOf(j).dhcpConfig ?? {}) as J;
        const srv = d.dhcpServerConfig as J | undefined;
        const relay = d.dhcpRelayConfig as J | undefined;
        return (
          <section key={o.key} className="aa-card aa-dhcp">
            <h3>
              {region}
              {shown.length > 1 && <span className="muted small"> · {o.name}</span>}
              <button className="vx-link small" onClick={() => onNav(o.key)}>Details</button>
            </h3>
            <table className="aa-kv">
              <tbody>
                <tr><th>Enable DHCP Server Config</th><td>{yn(!!srv)}</td></tr>
                <tr><th>DNS Server IPs</th><td>{ips((srv?.dnsClientConfig as J | undefined)?.dnsServerIPs ?? srv?.dnsServerIPs ?? (d.dnsClientConfig as J | undefined)?.dnsServerIPs)}</td></tr>
                <tr><th>Lease Time (Seconds)</th><td>{srv?.leaseTime !== undefined ? str(srv.leaseTime) : "--"}</td></tr>
                <tr><th>NTP Server IPs</th><td>{ips(srv?.ntpServers ?? srv?.ntpServerIPs)}</td></tr>
                <tr><th>Enable DHCP Relay Config</th><td>{yn(!!relay)}</td></tr>
                {relay && <tr><th>DHCP Relay Server IPs</th><td>{ips(relay.dhcpServerAddresses ?? relay.serverAddresses)}</td></tr>}
                {srv && <tr><th>Distributed DHCP</th><td>{yn(truthy((srv.advancedConfig as J | undefined)?.isDistributedDHCP))}</td></tr>}
              </tbody>
            </table>
          </section>
        );
      })}
    </>
  );
}

/** A firewall section the system creates (the region's default layer-3 section); the portal does not list it. */
const isDefaultSection = (j: J) => truthy(specOf(j).isDefault) || truthy(specOf(j).systemOwned);

/** Firewall > Distributed Firewall as the portal draws it: category ribbon, then the policies of the selected category. */
function DfwPage({ ledger, onNav }: { ledger: Ledger; onNav: (k: string) => void }) {
  const all = useMemo(() => ledger.objects.filter((o) => o.type === "firewall-policy").map((o) => ({ o, j: (readJson(ledger, o.path) ?? {}) as J })), [ledger]);
  const [showDefault, setShowDefault] = useState(false);
  const list = all.filter((x) => showDefault || !isDefaultSection(x.j));
  const hidden = all.filter((x) => isDefaultSection(x.j));
  const cats = [...new Set(["Environment", ...list.map((x) => str(specOf(x.j).category) || "Application")])];
  const [cat, setCat] = useState("Environment");
  const cur = cats.includes(cat) ? cat : cats[0];
  const rows = list.filter((x) => (str(specOf(x.j).category) || "Application") === cur).sort((a, b) => Number(specOf(a.j).priority ?? 0) - Number(specOf(b.j).priority ?? 0));
  const cols = COLS["firewall-policy"]!;
  return (
    <>
      <div className="vl-headbar">
        <h2 className="vc-title">Distributed Firewall</h2>
        <span className="vc-ro">Read-only</span>
      </div>
      <div className="aa-ribbon">
        {cats.map((c) => (
          <button key={c} className={c === cur ? "on" : ""} onClick={() => setCat(c)}>
            {c.toUpperCase()} ({list.filter((x) => (str(specOf(x.j).category) || "Application") === c).length})
          </button>
        ))}
      </div>
      {hidden.length > 0 && (
        <label className="aa-showdef">
          <input type="checkbox" checked={showDefault} onChange={(e) => setShowDefault(e.target.checked)} /> Show system default sections ({hidden.length}), which the portal does not list
        </label>
      )}
      <div className="vl-grid">
        <div className="vl-row vl-head" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
          {cols.map((c) => <span key={c.label} className="vl-sort">{c.label}</span>)}
        </div>
        {rows.map(({ o, j }) => (
          <div key={o.key} className="vl-row vl-click" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }} role="button" tabIndex={0} onClick={() => onNav(o.key)} onKeyDown={(e) => e.key === "Enter" && onNav(o.key)}>
            {cols.map((c, i) => (
              <span key={c.label} className={i === 0 ? "vl-name" : undefined}>{c.render ? c.render(o, j) : ncCell(c.get(o, j, ledger), true)}</span>
            ))}
          </div>
        ))}
        {!rows.length && <div className="vl-empty">No policies in this category.</div>}
        <div className="vl-foot">{rows.length} {rows.length === 1 ? "policy" : "policies"}</div>
      </div>
    </>
  );
}

/** Regions as the portal draws them: Name, Zones, Namespaces, Utilization (used / available), and an expand panel per region. */
const num = (v: unknown) => (v === undefined || v === null || v === "" || isNaN(Number(v)) || Number(v) < 0 ? undefined : Number(v));
const r2n = (n: number) => Math.round(n * 100) / 100;
const fGHz = (mhz: number) => `${r2n(mhz / 1000)} GHz`;
const fGB = (mib: number) => `${r2n(mib / 1024).toFixed(2)} GB`;
const fTB = (mib: number) => `${r2n(mib / 1048576).toFixed(2)} TB`;
/** Used / available bar, as the portal draws it; "Not captured" when either side is missing. */
function UseBar({ label, used, avail, fmt, tone }: { label: string; used?: number; avail?: number; fmt: (n: number) => string; tone: string }) {
  if (used === undefined || avail === undefined) return <span className="aa-ubar">{label}: <span className="vl-nc">{NC}</span></span>;
  const pct = avail > 0 ? Math.min(100, (used / avail) * 100) : 0;
  const unit = fmt(avail).split(" ")[1];
  return (
    <span className="aa-ubar">
      <span className="aa-usage-track wide"><span className={`aa-usage-fill ${tone}`} style={{ width: `${Math.max(pct, pct > 0 ? 2 : 0)}%` }} /></span>
      <b>{label}: {fmt(used).split(" ")[0]} / {fmt(avail).split(" ")[0]} {unit}</b>
    </span>
  );
}
function RegionsPage({ ledger, onNav }: { ledger: Ledger; onNav: (k: string) => void }) {
  const rows = useMemo(() => {
    const all = (type: string) => ledger.objects.filter((x) => x.type === type).map((x) => ({ x, j: (readJson(ledger, x.path) ?? {}) as J }));
    const zones = all("zone"), scs = all("storage-class"), vmcs = all("vm-class"), nss = all("namespace");
    const regionOf = (j: J) => str((j.region as J | undefined)?.name ?? specOf(j).regionName ?? j.regionName);
    const cci = ((ledger.manifest as unknown as J).cciSummary ?? []) as J[];
    const pol = cci.find((c) => str(c.resource) === "regioninfrapolicies");
    return ledger.objects
      .filter((o) => o.type === "region")
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((o) => {
        const z = zones.filter((x) => regionOf(x.j) === o.name);
        const sc = scs.filter((x) => regionOf(x.j) === o.name);
        const sum = (list: { j: J }[], k: string) => {
          const v = list.map((x) => num(x.j[k]));
          return list.length && v.every((n) => n !== undefined) ? v.reduce((a, b) => a! + b!, 0) : undefined;
        };
        return {
          o,
          zones: z,
          storage: sc,
          vmClasses: vmcs.filter((x) => regionOf(x.j) === o.name).map((x) => x.x).sort((a, b) => a.name.localeCompare(b.name)),
          namespaces: ledger.objects.some((x) => x.type === "namespace") ? nss.filter((x) => regionOf(x.j) === o.name).length : undefined,
          cpu: [sum(z, "cpuUsedMHz"), sum(z, "cpuLimitMHz")] as const,
          mem: [sum(z, "memoryUsedMiB"), sum(z, "memoryLimitMiB")] as const,
          sto: [sum(sc, "storageConsumedMiB"), sum(sc, "storageCapacityMiB")] as const,
          // infrastructure policies are only counted by the collector: 0 listed (and allowed) means none
          policies: pol && !pol.forbidden ? Number(pol.count) : undefined,
        };
      });
  }, [ledger]);
  const [open, setOpen] = useState<string | null>(null);
  const [zoneTab, setZoneTab] = useState(0);
  const [vmPage, setVmPage] = useState(0);
  const PER = 5;
  return (
    <>
      <div className="vl-headbar">
        <h2 className="vc-title">Regions</h2>
        <span className="vc-ro">Read-only</span>
      </div>
      <div className="vl-grid">
        <div className="vl-row vl-head aa-reg-row">
          <span /><span className="vl-sort">Name</span><span>Zones</span><span>Namespaces</span><span>Utilization (Used / Available)</span>
        </div>
        {rows.map((r) => (
          <Fragment key={r.o.key}>
            <div className="vl-row aa-reg-row">
              <button className="aa-expand" aria-expanded={open === r.o.key} title={open === r.o.key ? "Collapse" : "Expand"} onClick={() => { setOpen(open === r.o.key ? null : r.o.key); setZoneTab(0); setVmPage(0); }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ transform: `rotate(${open === r.o.key ? 90 : 0}deg)`, transition: "transform .15s" }}><path d="m9 6 6 6-6 6" /></svg>
              </button>
              <span className="vl-name"><a role="button" tabIndex={0} onClick={() => onNav(r.o.key)} onKeyDown={(e) => e.key === "Enter" && onNav(r.o.key)}>{r.o.name}</a></span>
              <span>{r.zones.length}</span>
              <span>{r.namespaces === undefined ? ncCell(NC) : r.namespaces}</span>
              <span className="aa-reg-use">
                <UseBar label="CPU" used={r.cpu[0]} avail={r.cpu[1]} fmt={fGHz} tone="cpu" />
                <UseBar label="Memory" used={r.mem[0]} avail={r.mem[1]} fmt={fGB} tone="mem" />
                <UseBar label="Storage" used={r.sto[0]} avail={r.sto[1]} fmt={fTB} tone="sto" />
              </span>
            </div>
            {open === r.o.key && (
              <div className="aa-reg-panel">
                <h3>{r.o.name}</h3>
                <h4>Resource usage</h4>
                <div className="aa-reg-use">
                  <UseBar label="CPU" used={r.cpu[0]} avail={r.cpu[1]} fmt={fGHz} tone="cpu" />
                  <UseBar label="Memory" used={r.mem[0]} avail={r.mem[1]} fmt={fGB} tone="mem" />
                  <UseBar label="Storage" used={r.sto[0]} avail={r.sto[1]} fmt={fTB} tone="sto" />
                </div>
                <div className="aa-reg-two">
                  <div>
                    <h4>VM classes</h4>
                    <div className="vl-grid">
                      <div className="vl-row vl-head" style={{ gridTemplateColumns: "1fr" }}><span>Name</span></div>
                      {r.vmClasses.slice(vmPage * PER, vmPage * PER + PER).map((v) => (
                        <div key={v.key} className="vl-row vl-click" style={{ gridTemplateColumns: "1fr" }} role="button" tabIndex={0} onClick={() => onNav(v.key)} onKeyDown={(e) => e.key === "Enter" && onNav(v.key)}><span>{v.name}</span></div>
                      ))}
                      {!r.vmClasses.length && <div className="vl-empty"><span className="vl-nc">{NC}</span></div>}
                      <div className="vl-foot aa-pager">
                        <button disabled={vmPage === 0} onClick={() => setVmPage(vmPage - 1)} aria-label="Previous page">‹</button>
                        <span>{vmPage + 1} / {Math.max(1, Math.ceil(r.vmClasses.length / PER))}</span>
                        <button disabled={(vmPage + 1) * PER >= r.vmClasses.length} onClick={() => setVmPage(vmPage + 1)} aria-label="Next page">›</button>
                        <span className="muted">{r.vmClasses.length} VM classes</span>
                      </div>
                    </div>
                  </div>
                  <div>
                    <h4>Storage classes</h4>
                    <div className="vl-grid">
                      <div className="vl-row vl-head" style={{ gridTemplateColumns: "1fr 1fr" }}><span>Name</span><span>Utilization (Used / Available)</span></div>
                      {r.storage.map(({ x, j }) => {
                        const u = num(j.storageConsumedMiB), c = num(j.storageCapacityMiB);
                        return (
                          <div key={x.key} className="vl-row vl-click" style={{ gridTemplateColumns: "1fr 1fr" }} role="button" tabIndex={0} onClick={() => onNav(x.key)} onKeyDown={(e) => e.key === "Enter" && onNav(x.key)}>
                            <span>{x.name}</span>
                            <span>{u === undefined || c === undefined ? <span className="vl-nc">{NC}</span> : `${fGB(u)}/${fTB(c)}`}</span>
                          </div>
                        );
                      })}
                      {!r.storage.length && <div className="vl-empty"><span className="vl-nc">{NC}</span></div>}
                    </div>
                  </div>
                </div>
                <h4>Infrastructure Policies</h4>
                <div className="vl-grid">
                  <div className="vl-row vl-head" style={{ gridTemplateColumns: "1fr 1fr" }}><span>Name</span><span>Description</span></div>
                  <div className="vl-empty">{r.policies === undefined ? <span className="vl-nc">{NC}</span> : r.policies === 0 ? "No Infrastructure Policies found" : `${r.policies} infrastructure policies (counted, not exported)`}</div>
                </div>
                {r.zones.length > 0 && (
                  <>
                    <div className="rq-tabs" role="tablist">
                      {r.zones.map((z, i) => (
                        <button key={z.x.key} role="tab" aria-selected={i === zoneTab} className={`rq-tab ${i === zoneTab ? "on" : ""}`} onClick={() => setZoneTab(i)}>{z.x.name}</button>
                      ))}
                    </div>
                    {(() => {
                      const zj = r.zones[Math.min(zoneTab, r.zones.length - 1)].j;
                      const cell = (v: number | undefined, f: (n: number) => string, zero: string) => (v === undefined ? <span className="vl-nc">{NC}</span> : v === 0 ? zero : f(v));
                      return (
                        <div className="aa-reg-zone">
                          <div><span>CPU limit</span><b>{cell(num(zj.cpuLimitMHz), fGHz, "0 Hz")}</b></div>
                          <div><span>CPU reserve</span><b>{cell(num(zj.cpuReservationMHz), fGHz, "0 Hz")}</b></div>
                          <div><span>Memory limit</span><b>{cell(num(zj.memoryLimitMiB), fGB, "0 MB")}</b></div>
                          <div><span>Memory reserve</span><b>{cell(num(zj.memoryReservationMiB), fGB, "0 MB")}</b></div>
                        </div>
                      );
                    })()}
                  </>
                )}
              </div>
            )}
          </Fragment>
        ))}
        {!rows.length && <div className="vl-empty">No regions in this package.</div>}
        <div className="vl-foot">{rows.length} {rows.length === 1 ? "region" : "regions"}</div>
      </div>
    </>
  );
}

/** Connections > Identity Providers as the portal draws it: one tab per protocol (OIDC, LDAP, SAML) with its settings. */
function IdentityProviders({ ledger, onNav }: { ledger: Ledger; onNav: (k: string) => void }) {
  const tabs = [
    { id: "oauth", label: "OIDC", title: "OpenID Connect" },
    { id: "ldap", label: "LDAP", title: "LDAP" },
    { id: "federation", label: "SAML", title: "SAML" },
  ];
  const [tab, setTab] = useState("oauth");
  const idps = ledger.objects.filter((o) => o.type === "identity-provider").map((o) => ({ o, j: (readJson(ledger, o.path) ?? {}) as J }));
  const cur = tabs.find((t) => t.id === tab)!;
  const hit = idps.find((x) => str(x.j.protocol) === cur.id);
  const rows = hit ? detailRows((hit.j.settings ?? {}) as J).filter(([, v]) => v !== "") : [];
  return (
    <>
      <div className="vl-headbar">
        <h2 className="vc-title">Identity Providers</h2>
        <span className="vc-ro">Read-only</span>
      </div>
      <div className="rq-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={t.id === tab} className={`rq-tab ${t.id === tab ? "on" : ""}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {!hit ? (
        <div className="vl-empty">{idps.length ? `${cur.title}: ` : ""}<span className="vl-nc">{NC}</span> (collector 2026.7.0+ records identity providers)</div>
      ) : !hit.j.enabled ? (
        <section className="aa-card aa-dhcp">
          <h3>
            {cur.title}
            <button className="vx-link small" onClick={() => onNav(hit.o.key)}>Details</button>
          </h3>
          <p className="muted">{cur.title} is not configured for this organization.</p>
        </section>
      ) : (
        <section className="aa-card aa-dhcp">
          <h3>
            {cur.title} <span className="aa-dot on">Enabled</span>
            <button className="vx-link small" onClick={() => onNav(hit.o.key)}>Details</button>
          </h3>
          <table className="aa-kv">
            <tbody>
              {rows.map(([k, v], i) => (
                <tr key={`${k}-${i}`}><th>{k}</th><td>{v}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">Client secrets, bind passwords and private keys are never exported.</p>
        </section>
      )}
    </>
  );
}

const tabKey = (page: PageId) => `vcfa-ledger-tab-${page}`;

/** A portal page with sub-tabs (Access Control: Users, Groups, Roles, Service Accounts ...), one object type per tab. */
function TabbedList({ page, ledger, onNav }: { page: PageId; ledger: Ledger; onNav: (k: string) => void }) {
  const { item } = pageInfo(page);
  const tabs = (item.tabs ?? []).filter((t) => !t.optional || ledger.objects.some((o) => o.type === t.kind));
  const [tab, setTabState] = useState(() => {
    let saved = "";
    try {
      saved = sessionStorage.getItem(tabKey(page)) ?? "";
    } catch {
      /* storage blocked: start on the first tab */
    }
    return tabs.some((t) => t.kind === saved) ? saved : tabs[0]?.kind ?? "";
  });
  const setTab = (k: string) => {
    setTabState(k);
    try {
      sessionStorage.setItem(tabKey(page), k);
    } catch {
      /* not remembered */
    }
  };
  const cur = tabs.find((t) => t.kind === tab) ?? tabs[0];
  return (
    <>
      <div className="vl-headbar">
        <h2 className="vc-title">{item.label}</h2>
        <span className="vc-ro">Read-only</span>
      </div>
      <div className="rq-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.kind} role="tab" aria-selected={t.kind === cur?.kind} className={`rq-tab ${t.kind === cur?.kind ? "on" : ""}`} onClick={() => setTab(t.kind)}>
            {t.label}
          </button>
        ))}
      </div>
      {cur?.kind === "gateway-connection" && (
        <div className="aa-intro">
          <h3>Centralized Connections</h3>
          <p className="muted">A Centralized Connection allows attaching multiple Transit Gateways. It provides connectivity to specified Remote Networks (or default gateway if 0.0.0.0/0) and advertises Subnets and IPs from Advertised IP Blocks.</p>
        </div>
      )}
      {cur && cur.kind === "vpc-service-profile" ? (
        <DhcpSettings ledger={ledger} onNav={onNav} />
      ) : (
        cur && <ObjectList key={cur.kind} kind={cur.kind} title={cur.label} ledger={ledger} onNav={onNav} embedded />
      )}
    </>
  );
}

/** Opening an object from elsewhere and coming back lands on its tab. */
export function rememberTab(page: PageId, kind: string) {
  try {
    sessionStorage.setItem(tabKey(page), kind);
  } catch {
    /* not remembered */
  }
}

/** Counts for the left nav badges. */
export function pageCount(page: PageId, ledger: Ledger): number | undefined {
  if (page === "event-topics") return ledger.topics.size;
  if (page === "workflows" || page === "orch-workflows") {
    const s = new Set<string>();
    for (const o of ledger.objects) {
      if (o.type === "vro-workflow") s.add(o.key);
      for (const r of o.out) if (r.key.startsWith("vro-workflow|")) s.add(r.key);
    }
    return s.size;
  }
  if (page === "aa-dfw") return ledger.objects.filter((o) => o.type === "firewall-policy" && !isDefaultSection((readJson(ledger, o.path) ?? {}) as J)).length;
  const it = pageInfo(page).item;
  // a tabbed page's badge counts its main (first) tab: "Virtual Private Clouds 1" means one VPC
  const kinds = it.tabs ? [it.tabs[0].kind] : itemKinds(it);
  return kinds.length ? ledger.objects.filter((o) => (kinds as string[]).includes(o.type)).length : undefined;
}
