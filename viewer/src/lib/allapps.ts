/**
 * Helpers for All Apps organization objects (collector 2026.5.0+).
 * Two shapes come in: tenant API objects (/cloudapi: flat JSON with id / name) and
 * Cloud Consumption Interface objects (Kubernetes style: kind, metadata, spec, status).
 */

type J = Record<string, unknown>;

const str = (v: unknown) => (v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

export const isK8s = (j: J | null | undefined): j is J => !!j && typeof j.metadata === "object" && j.metadata !== null && ("spec" in j || "kind" in j);
export const specOf = (j: J | null | undefined): J => (isK8s(j) && typeof j.spec === "object" && j.spec ? (j.spec as J) : {});
export const metaOf = (j: J | null | undefined): J => (isK8s(j) ? (j.metadata as J) : {});

/** "Realized" / "Ready" condition, or the first one. */
export function conditionStatus(j: J | null | undefined): string {
  const conds = (((j?.status as J | undefined)?.conditions as J[] | undefined) ?? []).filter(Boolean);
  if (!conds.length) return typeof (j?.status) === "string" ? str(j?.status) : "";
  const c = conds.find((x) => /realized|ready/i.test(str(x.type))) ?? conds[0];
  const ok = str(c.status).toLowerCase() === "true";
  return `${str(c.type)}${ok ? "" : `: ${str(c.status)}`}`;
}
export const conditions = (j: J | null | undefined): J[] => (((j?.status as J | undefined)?.conditions as J[] | undefined) ?? []).filter(Boolean);

const label = (k: string) =>
  k
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/\bIp\b/g, "IP")
    .replace(/\bIps\b/g, "IPs")
    .replace(/\bVpc\b/g, "VPC")
    .replace(/\bTgw\b/g, "TGW")
    .replace(/\bVm\b/g, "VM")
    .replace(/\bMi B\b/g, "MiB")
    .replace(/\bM Hz\b/g, "MHz")
    .replace(/\bCidr(s?)\b/g, "CIDR$1")
    .replace(/\bNat\b/g, "NAT")
    .replace(/\bSnat\b/g, "SNAT")
    .replace(/\bLb\b/g, "LB")
    .replace(/\bUri\b/g, "URI")
    .replace(/\bUrn\b/g, "URN");

const SKIP = new Set(["link", "otherAttributes", "vCloudExtension", "managedFields", "resourceVersion", "generation", "selfLink", "ownerReferences", "finalizers", "uid", "creationTimestamp", "annotations"]);

/**
 * Nested object as readable key / value rows: "Class Config Overrides › Zones › mgmt-zone-01 › CPU Limit".
 * Arrays of plain values are joined; arrays of objects use each item's name (or its position).
 */
export function flatten(obj: unknown, prefix = "", depth = 0, out: [string, string][] = []): [string, string][] {
  if (obj === null || obj === undefined || depth > 6) return out;
  if (typeof obj !== "object") {
    if (str(obj) !== "") out.push([prefix || "Value", str(obj)]);
    return out;
  }
  if (Array.isArray(obj)) {
    if (!obj.length) return out;
    if (obj.every((x) => x === null || typeof x !== "object")) {
      out.push([prefix || "Values", obj.map(str).join(", ")]);
      return out;
    }
    obj.forEach((x, i) => {
      const n = x && typeof x === "object" ? str((x as J).name ?? (x as J).key ?? (x as J).id) : "";
      flatten(x, `${prefix}${prefix ? " › " : ""}${n || `#${i + 1}`}`, depth + 1, out);
    });
    return out;
  }
  for (const [k, v] of Object.entries(obj as J)) {
    if (SKIP.has(k)) continue;
    if (v === null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v as J).length)) continue;
    // a reference like { name, id }: show the name
    if (v && typeof v === "object" && !Array.isArray(v) && "name" in (v as J) && Object.keys(v as J).every((x) => x === "name" || x === "id")) {
      out.push([`${prefix}${prefix ? " › " : ""}${label(k)}`, str((v as J).name) || str((v as J).id)]);
      continue;
    }
    flatten(v, `${prefix}${prefix ? " › " : ""}${label(k)}`, depth + 1, out);
  }
  return out;
}

/** Rows for an object's details: the spec of a CCI object, everything but id / name for a tenant API object. */
export function detailRows(j: J | null | undefined): [string, string][] {
  if (!j) return [];
  if (isK8s(j)) {
    const md = metaOf(j);
    const head: [string, string][] = [];
    if (md.namespace) head.push(["Project", str(md.namespace)]);
    if (j.kind) head.push(["Kind", `${str(j.kind)}${j.apiVersion ? ` (${str(j.apiVersion)})` : ""}`]);
    const labels = md.labels && typeof md.labels === "object" ? Object.entries(md.labels as J).map(([k, v]) => `${k}=${str(v)}`) : [];
    if (labels.length) head.push(["Labels", labels.join(", ")]);
    if (md.creationTimestamp) head.push(["Created", str(md.creationTimestamp)]);
    return [...head, ...flatten(specOf(j))];
  }
  const rest: J = {};
  for (const [k, v] of Object.entries(j)) if (k !== "id" && k !== "name" && k !== "description" && v !== "******") rest[k] = v;
  return flatten(rest);
}

const gib = (mib: unknown) => (mib === undefined || mib === null || mib === "" || Number(mib) < 0 ? "" : `${Math.round((Number(mib) / 1024) * 10) / 10} GiB`);
const ghz = (mhz: unknown) => (mhz === undefined || mhz === null || mhz === "" || Number(mhz) < 0 ? "" : `${Math.round((Number(mhz) / 1000) * 10) / 10} GHz`);
const names = (v: unknown) => ((Array.isArray(v) ? v : []) as J[]).map((x) => (x && typeof x === "object" ? str(x.name ?? x.id) : str(x))).filter(Boolean).join(", ");
const join = (v: unknown) => (Array.isArray(v) ? v.map(str).join(", ") : str(v));

/** One-line summary of a CCI object's spec, per kind. */
export function cciSummary(kind: string, j: J): string {
  const sp = specOf(j);
  switch (kind) {
    case "namespace":
      return [sp.className && `Class ${str(sp.className)}`, sp.vpcName && `VPC ${str(sp.vpcName)}`, names((sp.classConfigOverrides as J | undefined)?.zones) && `Zones ${names((sp.classConfigOverrides as J).zones)}`].filter(Boolean).join(" · ");
    case "vpc":
      return [join(sp.privateIPs), sp.vpcConnectivityProfileName ?? sp.connectivityProfileName].filter(Boolean).map(str).join(" · ");
    case "connectivity-profile":
      return [sp.transitGatewayName && `TGW ${str(sp.transitGatewayName)}`, join(sp.externalIPBlockNames) && `External ${join(sp.externalIPBlockNames)}`, (sp.serviceGateway as J | undefined)?.enable ? "Service gateway" : ""].filter(Boolean).join(" · ");
    case "transit-gateway":
      return [join(sp.transitSubnets), sp.isDefault ? "default" : ""].filter(Boolean).join(" · ");
    case "ip-block":
      return [join(sp.cidrs ?? sp.cidr), str(sp.visibility), (j.status as J | undefined)?.usagePercentage !== undefined ? `${str((j.status as J).usagePercentage)}% used` : ""].filter(Boolean).join(" · ");
    case "subnet":
    case "subnet-set":
      return [join(sp.ipAddresses), str(sp.accessMode), sp.ipv4SubnetSize ? `/${str(sp.ipv4SubnetSize)}` : ""].filter(Boolean).join(" · ");
    case "firewall-policy":
    case "gateway-firewall-policy":
      return `${((sp.rules as unknown[] | undefined) ?? []).length} rule(s)`;
    default: {
      const prims = Object.entries(sp).filter(([, v]) => v !== null && v !== "" && typeof v !== "object").slice(0, 3);
      return prims.map(([k, v]) => `${label(k)}: ${str(v)}`).join(" · ");
    }
  }
}

export const aa = { str, gib, ghz, names, join, label };

// ---- Utilization at export time (collector -IncludeUtilization, utilization.json)

export interface UtilRow {
  name: string;
  id?: string;
  parent?: string;
  /** GHz */
  cpu?: number;
  /** GB */
  memory?: number;
  /** GB */
  storage?: number;
  /** month-to-date price */
  cost?: number;
  currency?: string;
}
export interface Utilization {
  capturedAt?: string;
  org?: UtilRow;
  projects: UtilRow[];
  namespaces: UtilRow[];
  /** used CPU / memory / storage per supervisor namespace (SupervisorNamespaceMetricsRequest, collector 2026.10.0+) */
  nsMetrics?: NsMetric[];
}
export interface NsMetric {
  name: string;
  project: string;
  /** MHz, summed over zones; undefined when a zone gave no figure */
  cpuMHz?: number;
  /** GiB */
  memoryGiB?: number;
  /** GiB, summed over storage classes */
  storageGiB?: number;
}
/** A Kubernetes quantity: CPU in MHz ("180M") or memory / storage in GiB ("430Mi"). NaN when unreadable. */
export function qty(v: unknown, as: "MHz" | "GiB"): number {
  const m = /^([\d.]+)\s*([a-zA-Z]*)$/.exec(str(v).trim());
  if (!m) return NaN;
  const n = Number(m[1]);
  const u = m[2];
  if (as === "MHz") return u === "" || u === "M" || u === "MHz" ? n : u === "G" || u === "GHz" ? n * 1000 : u === "k" || u === "K" ? n / 1000 : NaN;
  const bin: Record<string, number> = { "": 1 / 1073741824, Ki: 1 / 1048576, Mi: 1 / 1024, Gi: 1, Ti: 1024, K: 1e3 / 1073741824, M: 1e6 / 1073741824, G: 1e9 / 1073741824, T: 1e12 / 1073741824 };
  return u in bin ? n * bin[u] : NaN;
}
function nsMetrics(v: unknown): NsMetric[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const sum = (list: unknown, k: string, as: "MHz" | "GiB") => {
    const a = (Array.isArray(list) ? list : []) as J[];
    if (!a.length) return undefined;
    const n = a.reduce((s, x) => s + qty(x[k], as), 0);
    return isNaN(n) ? undefined : n;
  };
  return (v as J[]).map((x) => ({
    name: str(x.name),
    project: str(x.namespace),
    cpuMHz: sum(x.zones, "cpuUsed", "MHz"),
    memoryGiB: sum(x.zones, "memoryUsed", "GiB"),
    storageGiB: sum(x.storageClasses, "storageUsed", "GiB"),
  }));
}

/** One scope of a UtilizationMetricsRequest answer: cpuStats / memoryStats / storageStats / mtdPriceStats merged by resource. */
function scopeRows(stats: unknown): UtilRow[] {
  if (!stats || typeof stats !== "object") return [];
  const rows = new Map<string, UtilRow>();
  const add = (list: unknown, set: (r: UtilRow, v: J) => void) => {
    for (const v of (Array.isArray(list) ? list : []) as J[]) {
      const name = str(v.resourceName) || "(organization)";
      const r = rows.get(name) ?? { name, id: str(v.resourceId) || undefined, parent: str(v.parentResourceName) || undefined };
      set(r, v);
      rows.set(name, r);
    }
  };
  const s = stats as J;
  add(s.cpuStats, (r, v) => (r.cpu = Number(v.value)));
  add(s.memoryStats, (r, v) => (r.memory = Number(v.value)));
  add(s.storageStats, (r, v) => (r.storage = Number(v.value)));
  add(s.mtdPriceStats, (r, v) => {
    r.cost = Number(v.value);
    r.currency = str((v.metadata as J | undefined)?.currency) || undefined;
  });
  return [...rows.values()];
}

export function readUtilization(text: string | undefined): Utilization | null {
  if (!text) return null;
  let j: J;
  try {
    j = JSON.parse(text.replace(/^﻿/, "")) as J;
  } catch {
    return null;
  }
  const projects = scopeRows(j.Project);
  const org = scopeRows(j.Organization)[0];
  // the organization answer has no month-to-date price; the projects' prices add up to it
  if (org && org.cost === undefined && projects.some((p) => p.cost !== undefined)) {
    org.cost = projects.reduce((a, p) => a + (p.cost ?? 0), 0);
    org.currency = projects.find((p) => p.currency)?.currency;
  }
  return { capturedAt: str(j.capturedAt) || undefined, org, projects, namespaces: scopeRows(j.SupervisorNamespace), nsMetrics: nsMetrics(j.namespaceMetrics) };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/** As the portal writes them: "156 MHz" / "2.4 GHz", "5.02 GB", "$0.00". */
export const fmtCpu = (ghz?: number) => (ghz === undefined || isNaN(ghz) ? "-" : ghz < 1 ? `${Math.round(ghz * 1000)} MHz` : `${r2(ghz)} GHz`);
export const fmtGb = (gb?: number) => (gb === undefined || isNaN(gb) ? "-" : `${r2(gb).toFixed(2)} GB`);
export const fmtCost = (v?: number, cur?: string) => (v === undefined || isNaN(v) ? "-" : `${!cur || cur === "USD" ? "$" : cur + " "}${v.toFixed(2)}`);

// ---- Namespace class sizing (SupervisorNamespaceClassConfig, collector 2026.9.0+)
/** CPU quantity as the portal writes it: "40000M" (MHz) -> "40 GHz"; zero or empty -> "-". */
export function fmtCpuQty(v: unknown): string {
  const s = str(v).trim();
  if (!s) return "-";
  const m = /^([\d.]+)\s*(M|MHz|G|GHz|k|K)?$/.exec(s);
  if (!m) return s;
  let mhz = Number(m[1]);
  if (/^G/.test(m[2] ?? "")) mhz *= 1000;
  if (/^k/i.test(m[2] ?? "")) mhz /= 1000;
  if (!mhz) return "-";
  return mhz >= 1000 ? `${r2(mhz / 1000)} GHz` : `${r2(mhz)} MHz`;
}
/** Memory / storage quantity as the portal writes it: "40000Mi" -> "39.06 GB" (binary); zero or empty -> "-". */
export function fmtMemQty(v: unknown): string {
  const s = str(v).trim();
  if (!s) return "-";
  const m = /^([\d.]+)\s*(Ki|Mi|Gi|Ti|K|M|G|T)?$/.exec(s);
  if (!m) return s;
  const mult: Record<string, number> = { Ki: 1 / 1048576, Mi: 1 / 1024, Gi: 1, Ti: 1024, K: 1e3 / 1073741824, M: 1e6 / 1073741824, G: 1e9 / 1073741824, T: 1e12 / 1073741824 };
  const n = Number(m[1]);
  // a bare number is bytes
  const gb = m[2] ? n * mult[m[2]] : n / 1073741824;
  return gb ? `${r2(gb).toFixed(2)} GB` : "-";
}
export interface ClassSizing {
  zones: string;
  cpuLimit: string;
  cpuReservation: string;
  memoryLimit: string;
  memoryReservation: string;
  storageClasses?: number;
  vmClasses?: number;
}
/**
 * The portal's Namespace Class columns from a class config. Undefined when the config does not
 * hold the sizing in a shape we know, so the caller shows "Not captured" rather than a dash.
 */
export function classSizing(cfg: J | null | undefined): ClassSizing | undefined {
  if (!cfg) return undefined;
  const sp = specOf(cfg);
  const zones = (Array.isArray(sp.zones) ? sp.zones : []) as J[];
  // the limits sit on each zone entry, or on the spec itself
  const src: J[] = zones.length ? zones : [sp];
  const known = src.some((z) => ["cpuLimit", "cpuReservation", "memoryLimit", "memoryReservation"].some((k) => k in z));
  if (!known && !Array.isArray(sp.vmClasses) && !Array.isArray(sp.storageClasses)) return undefined;
  const per = (k: string, f: (v: unknown) => string) => {
    if (!known) return NC_TEXT;
    const vals = [...new Set(src.map((z) => f(z[k])))];
    return vals.length === 1 ? vals[0] : src.map((z) => `${str(z.name) || "zone"}: ${f(z[k])}`).join(", ");
  };
  const zoneNames = zones.map((z) => str(z.name)).filter(Boolean);
  return {
    // zone names as the config lists them; anything else is not stated in the data
    zones: zoneNames.length && zoneNames.length === zones.length ? zoneNames.join(", ") : NC_TEXT,
    cpuLimit: per("cpuLimit", fmtCpuQty),
    cpuReservation: per("cpuReservation", fmtCpuQty),
    memoryLimit: per("memoryLimit", fmtMemQty),
    memoryReservation: per("memoryReservation", fmtMemQty),
    storageClasses: Array.isArray(sp.storageClasses) ? sp.storageClasses.length : undefined,
    vmClasses: Array.isArray(sp.vmClasses) ? sp.vmClasses.length : undefined,
  };
}
const NC_TEXT = "Not captured";
