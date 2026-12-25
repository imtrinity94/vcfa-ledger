import JSZip from "jszip";

export type Kind =
  | "template"
  | "catalog-item"
  | "content-source"
  | "policy"
  | "subscription"
  | "abx-action"
  | "property-group"
  | "custom-resource"
  | "resource-action"
  | "cloud-account"
  | "cloud-zone"
  | "image-profile"
  | "flavor-profile"
  | "network-profile"
  | "storage-profile"
  | "tag"
  | "vro-workflow"
  // All Apps organizations (collector 2026.5.0+)
  | "project"
  | "region"
  | "zone"
  | "vm-class"
  | "storage-class"
  | "content-library"
  | "content-library-item"
  | "namespace"
  | "namespace-class"
  | "namespace-class-config"
  | "vpc"
  | "connectivity-profile"
  | "transit-gateway"
  | "ip-block"
  | "ip-quota"
  | "subnet"
  | "subnet-set"
  | "nat-rule"
  | "static-route"
  | "gateway-connection"
  | "vpc-service-profile"
  | "network-limit"
  | "firewall-policy"
  | "gateway-firewall-policy"
  | "security-profile"
  | "security-group"
  | "security-profile-attachment"
  | "vpc-security-group"
  | "vpc-ip-allocation"
  | "k8s-policy"
  | "user"
  | "group"
  | "role"
  | "service-account"
  | "project-role"
  | "project-role-binding"
  | "integration"
  | "identity-provider"
  | "secret";

export const KINDS: { kind: Kind; label: string; single: string }[] = [
  { kind: "template", label: "Cloud Templates", single: "Cloud Template" },
  { kind: "catalog-item", label: "Catalog Items", single: "Catalog Item" },
  { kind: "content-source", label: "Content Sources", single: "Content Source" },
  { kind: "policy", label: "Policies", single: "Policy" },
  { kind: "subscription", label: "Subscriptions", single: "Subscription" },
  { kind: "abx-action", label: "ABX Actions", single: "ABX Action" },
  { kind: "property-group", label: "Property Groups", single: "Property Group" },
  { kind: "custom-resource", label: "Custom Resources", single: "Custom Resource" },
  { kind: "resource-action", label: "Resource Actions", single: "Resource Action" },
  { kind: "cloud-account", label: "Cloud Accounts", single: "Cloud Account" },
  { kind: "cloud-zone", label: "Cloud Zones", single: "Cloud Zone" },
  { kind: "image-profile", label: "Image Mappings", single: "Image Mapping" },
  { kind: "flavor-profile", label: "Flavor Mappings", single: "Flavor Mapping" },
  { kind: "network-profile", label: "Network Profiles", single: "Network Profile" },
  { kind: "storage-profile", label: "Storage Profiles", single: "Storage Profile" },
  { kind: "tag", label: "Tags", single: "Tag" },
  { kind: "vro-workflow", label: "vRO Workflows", single: "vRO Workflow" },
  { kind: "project", label: "Projects", single: "Project" },
  { kind: "region", label: "Regions", single: "Region" },
  { kind: "zone", label: "Zones", single: "Zone" },
  { kind: "namespace", label: "Namespaces", single: "Namespace" },
  { kind: "namespace-class", label: "Namespace Classes", single: "Namespace Class" },
  { kind: "namespace-class-config", label: "Namespace Class Configs", single: "Namespace Class Config" },
  { kind: "vm-class", label: "VM Classes", single: "VM Class" },
  { kind: "storage-class", label: "Storage Classes", single: "Storage Class" },
  { kind: "content-library", label: "Content Libraries", single: "Content Library" },
  { kind: "content-library-item", label: "VM Images", single: "VM Image" },
  { kind: "vpc", label: "Virtual Private Clouds", single: "VPC" },
  { kind: "connectivity-profile", label: "Connectivity Profiles", single: "Connectivity Profile" },
  { kind: "transit-gateway", label: "Transit Gateways", single: "Transit Gateway" },
  { kind: "ip-block", label: "IP Address Blocks", single: "IP Address Block" },
  { kind: "ip-quota", label: "IP Quotas", single: "IP Quota" },
  { kind: "subnet", label: "Subnets", single: "Subnet" },
  { kind: "subnet-set", label: "Subnet Sets", single: "Subnet Set" },
  { kind: "nat-rule", label: "NAT Rules", single: "NAT Rule" },
  { kind: "static-route", label: "Static Routes", single: "Static Route" },
  { kind: "gateway-connection", label: "External Connections", single: "External Connection" },
  { kind: "vpc-service-profile", label: "VPC Service Profiles", single: "VPC Service Profile" },
  { kind: "network-limit", label: "Network Limits", single: "Network Limit" },
  { kind: "firewall-policy", label: "Distributed Firewall", single: "Distributed Firewall Policy" },
  { kind: "gateway-firewall-policy", label: "Gateway Firewall", single: "Gateway Firewall Policy" },
  { kind: "security-profile", label: "Security Profiles", single: "Security Profile" },
  { kind: "security-group", label: "Groups", single: "Group" },
  { kind: "security-profile-attachment", label: "Security Profile Attachments", single: "Security Profile Attachment" },
  { kind: "vpc-security-group", label: "VPC Groups", single: "VPC Group" },
  { kind: "vpc-ip-allocation", label: "VPC IP Allocations", single: "VPC IP Allocation" },
  { kind: "k8s-policy", label: "Kubernetes Policies", single: "Kubernetes Policy" },
  { kind: "user", label: "Users", single: "User" },
  { kind: "group", label: "User Groups", single: "User Group" },
  { kind: "role", label: "Roles", single: "Role" },
  { kind: "service-account", label: "Service Accounts", single: "Service Account" },
  { kind: "project-role", label: "Project Roles", single: "Project Role" },
  { kind: "project-role-binding", label: "Project Role Bindings", single: "Project Role Binding" },
  { kind: "integration", label: "Integrations", single: "Integration" },
  { kind: "identity-provider", label: "Identity Providers", single: "Identity Provider" },
  { kind: "secret", label: "Secrets", single: "Secret" },
];

export const kindLabel = (k: string) => KINDS.find((x) => x.kind === k)?.single ?? k;

export interface ManifestObject {
  key: string;
  type: Kind;
  id: string;
  name: string;
  project?: string | null;
  selectedBy: "user" | "dependency";
  path: string;
  files: string[];
  meta: Record<string, unknown>;
}

export interface Link {
  from: string;
  to: string;
  rel: string;
}

export interface Manifest {
  format: string;
  formatVersion: string;
  tool: { name: string; version: string };
  source: { product?: string; orgType?: string; fqdn?: string; organization?: string; apiVersion?: string; cloudApiVersion?: string; auth?: string };
  exportedAt?: string;
  exportedBy?: string;
  selection?: string;
  counts?: Record<string, number>;
  objects: ManifestObject[];
  links: Link[];
  eventTopics?: { id: string; name?: string; blockable?: boolean; path: string }[];
  /** result of looking up each referenced vRO workflow (collector 2026.4.0+) */
  vroWorkflows?: { id: string; status: "OK" | "NOT_FOUND" | string; name?: string }[];
  log?: { section: string; endpoint: string; status: string; count?: number; message?: string }[];
}

export interface Ref {
  rel: string;
  /** object in this package, or undefined for external (vRO workflow) */
  obj?: LedgerObject;
  key: string;
}

export interface LedgerObject extends ManifestObject {
  /** sidebar folder path */
  folder: string[];
  out: Ref[];
  in: Ref[];
}

export interface Ledger {
  fileName: string;
  manifest: Manifest;
  objects: LedgerObject[];
  byKey: Map<string, LedgerObject>;
  /** text of every file, by path inside the package */
  files: Map<string, string>;
  /** images (icons/), as data: URLs, by path inside the package */
  images: Map<string, string>;
  topics: Map<string, Record<string, unknown>>;
  projects: { id: string; name: string; description?: string }[];
  /** infrastructure reference data (regions, fabric networks and IP ranges behind network profiles) */
  infra: { regions: Record<string, unknown>[]; fabricNetworks: Record<string, unknown>[]; ipRanges: Record<string, unknown>[] };
}

const POLICY_TYPES: Record<string, string> = {
  "com.vmware.policy.approval": "Approval",
  "com.vmware.policy.deployment.lease": "Lease",
  "com.vmware.policy.deployment.action": "Day 2 Actions",
  "com.vmware.policy.catalog.entitlement": "Content Sharing",
  "com.vmware.policy.resource.quota": "IaaS Resource Quota",
  "com.vmware.policy.deployment.limit": "Deployment Limit",
  "com.vmware.policy.resource.limit": "Resource Limit",
};
export const policyTypeLabel = (t?: unknown) => (t ? POLICY_TYPES[String(t)] ?? String(t).replace(/^com\.vmware\.policy\./, "") : "Policy");

function folderFor(o: ManifestObject): string[] {
  if (o.type === "policy") return [policyTypeLabel(o.meta?.typeId)];
  if (o.type === "subscription" && o.meta?.eventTopicId) return [String(o.meta.eventTopicId)];
  if (o.project) return [o.project];
  return [];
}

export async function parseLedger(buf: ArrayBuffer, fileName: string): Promise<Ledger> {
  const zip = await JSZip.loadAsync(buf);
  // a package zipped with its folder at the top: find manifest.json wherever it sits
  const mfEntry = Object.values(zip.files).find((f) => !f.dir && /(^|\/)manifest\.json$/.test(f.name) && f.name.split("/").length <= 2);
  if (!mfEntry) throw new Error("This doesn't look like a VCFA Ledger package (no manifest.json found).");
  const prefix = mfEntry.name.slice(0, mfEntry.name.length - "manifest.json".length);
  const files = new Map<string, string>();
  const images = new Map<string, string>();
  const MIME: Record<string, string> = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
  await Promise.all(
    Object.values(zip.files)
      .filter((f) => !f.dir && f.name.startsWith(prefix))
      .map(async (f) => {
        const rel = f.name.slice(prefix.length);
        const ext = (/\.([a-z0-9]+)$/i.exec(rel)?.[1] ?? "").toLowerCase();
        if (rel.startsWith("icons/")) images.set(rel, `data:${MIME[ext] ?? "application/octet-stream"};base64,${await f.async("base64")}`);
        else files.set(rel, await f.async("string"));
      }),
  );
  const manifest = JSON.parse(stripBom(files.get("manifest.json")!)) as Manifest;
  if (manifest.format !== "vcfapkg") throw new Error("manifest.json is not a .vcfapkg manifest.");
  manifest.objects ??= [];
  manifest.links ??= [];

  let projects: Ledger["projects"] = [];
  try {
    const p = files.get("projects.json");
    if (p) projects = [].concat(JSON.parse(stripBom(p)));
  } catch {
    /* optional */
  }
  const projName = new Map(projects.map((p) => [p.id, p.name]));
  const fileJson = (path: string) => {
    try {
      const t = files.get(path);
      return t ? (JSON.parse(stripBom(t)) as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };

  // Fill gaps left by older collectors (before 2026.1.3): project from sourceProjectId, catalog item -> template from externalId
  for (const o of manifest.objects) {
    if (!o.project) {
      const j = fileJson(o.path);
      const pid = j && String(j.projectId ?? j.sourceProjectId ?? "");
      if (pid && projName.has(pid)) o.project = projName.get(pid);
    }
    if (o.type === "catalog-item" && !manifest.links.some((l) => l.from === o.key && l.rel === "publishes")) {
      const ext = String(fileJson(o.path)?.externalId ?? "");
      const m = /\/blueprint\/api\/blueprints\/([^/?]+)/.exec(ext);
      if (m && manifest.objects.some((x) => x.key === `template|${m[1]}`)) manifest.links.push({ from: o.key, to: `template|${m[1]}`, rel: "publishes" });
    }
  }
  // Collectors before 2026.11.3 did not link vRO workflows from catalog items (externalId) or vRO content sources (config.workflows[].id)
  const addLink = (from: string, to: string, rel: string) => {
    if (!manifest.links.some((l) => l.from === from && l.to === to)) manifest.links.push({ from, to, rel });
  };
  for (const o of manifest.objects) {
    if (o.type === "catalog-item" && /vro/i.test(String(o.meta?.type ?? ""))) {
      const ext = String(fileJson(o.path)?.externalId ?? "");
      if (ext && !ext.includes("/")) addLink(o.key, `vro-workflow|${ext}`, "runs");
    }
    if (o.type === "content-source" && /vro/i.test(String(o.meta?.typeId ?? ""))) {
      const wfs = (fileJson(o.path)?.config as { workflows?: { id?: string }[] } | undefined)?.workflows;
      for (const w of Array.isArray(wfs) ? wfs : []) if (w?.id) addLink(o.key, `vro-workflow|${w.id}`, "imports");
    }
  }

  // collector 2026.6.0-2026.8.0 called the CCI's Limit objects "network-limit"; they are the portal's IP Quotas
  for (const o of manifest.objects) if (o.type === ("network-limit" as Kind)) o.type = "ip-quota";
  // collector 2026.6.0-2026.8.2 counted VPC-level groups with the organization's groups
  for (const o of manifest.objects) if (o.type === "security-group" && /^VPCNetworkSecurityGroup$/i.test(String(o.meta?.kind ?? ""))) o.type = "vpc-security-group";
  for (const r of manifest.links ?? []) {
    if (r.from.startsWith("network-limit|")) r.from = "ip-quota|" + r.from.slice(14);
    if (r.to.startsWith("network-limit|")) r.to = "ip-quota|" + r.to.slice(14);
  }
  const fixKey = (k: string, t: string) => (k.startsWith("network-limit|") ? "ip-quota|" + k.slice(14) : t === "vpc-security-group" && k.startsWith("security-group|") ? "vpc-security-group|" + k.slice(15) : k);
  const objects: LedgerObject[] = manifest.objects.map((o) => ({ ...o, key: fixKey(o.key, o.type), meta: o.meta ?? {}, folder: folderFor(o), out: [], in: [] }));
  const byKey = new Map(objects.map((o) => [o.key, o]));
  for (const l of manifest.links) {
    const from = byKey.get(l.from);
    if (!from) continue;
    const to = byKey.get(l.to);
    from.out.push({ rel: l.rel, obj: to, key: l.to });
    if (to) to.in.push({ rel: l.rel, obj: from, key: l.from });
  }

  const topics = new Map<string, Record<string, unknown>>();
  for (const t of manifest.eventTopics ?? []) {
    const txt = files.get(t.path);
    try {
      topics.set(t.id, txt ? JSON.parse(stripBom(txt)) : { id: t.id, name: t.name });
    } catch {
      topics.set(t.id, { id: t.id, name: t.name });
    }
  }
  const arr = (path: string) => {
    const j = fileJson(path) as unknown;
    return Array.isArray(j) ? (j as Record<string, unknown>[]) : j ? [j as Record<string, unknown>] : [];
  };
  const infra = { regions: arr("infrastructure/regions.json"), fabricNetworks: arr("infrastructure/fabric-networks.json"), ipRanges: arr("infrastructure/network-ip-ranges.json") };
  return { fileName, manifest, objects, byKey, files, images, topics, projects, infra };
}

function stripBom(s: string) {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

export function readJson(l: Ledger, path?: string): Record<string, unknown> | null {
  if (!path) return null;
  const t = l.files.get(path);
  if (!t) return null;
  try {
    return JSON.parse(stripBom(t));
  } catch {
    return null;
  }
}

export function langFor(path: string): string {
  if (/\.ya?ml$/i.test(path)) return "yaml";
  if (/\.py$/i.test(path)) return "python";
  if (/\.ps1$/i.test(path)) return "powershell";
  if (/\.js$/i.test(path)) return "javascript";
  if (/\.json$/i.test(path)) return "json";
  return "plaintext";
}

export const REL_LABEL: Record<string, [string, string]> = {
  // [outgoing, incoming]
  publishes: ["Publishes template", "Published by catalog item"],
  "from-source": ["From content source", "Catalog items from this source"],
  "uses-property-group": ["Uses property group", "Used by template"],
  "uses-custom-resource": ["Uses custom resource", "Used by template"],
  "uses-template": ["Uses template", "Used by"],
  runs: ["Runs", "Run by"],
  imports: ["Imports workflow", "In content source"],
  "recovers-with": ["Recovers with", "Recover runnable of"],
  "applies-to": ["Applies to", "Policies that apply"],
  "uses-image-mapping": ["Uses image mapping", "Used by template"],
  "uses-flavor-mapping": ["Uses flavor mapping", "Used by template"],
  "needs-tag": ["Constrained to tag", "Required by template"],
  "has-tag": ["Tagged", "Tagged on"],
  "in-account": ["In cloud account", "Contains"],
  // All Apps
  "in-region": ["In region", "In this region"],
  "in-project": ["In project", "Namespaces"],
  "in-library": ["In content library", "VM images"],
  "uses-namespace-class": ["Uses namespace class", "Used by"],
  "uses-vpc": ["Uses VPC", "Used by namespace"],
  "uses-connectivity-profile": ["Uses connectivity profile", "Used by VPC"],
  "in-vpc": ["In VPC", "VPC groups"],
  "uses-transit-gateway": ["Uses transit gateway", "Used by"],
  "uses-vm-class": ["Uses VM class", "Used by template"],
  "uses-storage-class": ["Uses storage class", "Used by template"],
  "uses-image": ["Uses VM image", "Used by template"],
  "offers-vm-class": ["Offers VM class", "Offered by namespace class"],
  "sized-by": ["Sized by class config", "Sizes namespace class"],
  "offers-storage-class": ["Offers storage class", "Offered by namespace class"],
  "offers-content-library": ["Offers content library", "Offered by namespace class"],
};

/** Links that tie a whole organization together (shared regions, projects, classes); solutions don't walk through them. */
const SHARED_RELS = new Set(["from-source", "applies-to", "has-tag", "needs-tag", "in-account", "in-region", "in-project", "in-library", "offers-vm-class", "offers-storage-class", "offers-content-library", "uses-vm-class", "uses-storage-class"]);

export function relLabel(rel: string, dir: "out" | "in") {
  const l = REL_LABEL[rel];
  return l ? (dir === "out" ? l[0] : l[1]) : rel;
}

/** All objects connected to `start` by links in either direction (a "solution"). */
export function component(start: LedgerObject): LedgerObject[] {
  const seen = new Set<string>([start.key]);
  const out: LedgerObject[] = [start];
  for (let i = 0; i < out.length; i++) {
    for (const r of [...out[i].out, ...out[i].in]) {
      // content sources and the policies on them tie everything together; don't walk through them
      if (SHARED_RELS.has(r.rel)) continue;
      if (r.obj && !seen.has(r.obj.key)) {
        seen.add(r.obj.key);
        out.push(r.obj);
      }
    }
  }
  return out;
}

/** Groups of linked objects with more than one member, biggest first. */
export function solutions(l: Ledger): LedgerObject[][] {
  const seen = new Set<string>();
  const res: LedgerObject[][] = [];
  for (const o of l.objects) {
    if (seen.has(o.key)) continue;
    const c = component(o);
    c.forEach((x) => seen.add(x.key));
    const ext = c.some((x) => x.out.some((r) => !r.obj));
    if (c.length > 1 || ext) res.push(c);
  }
  return res.sort((a, b) => b.length - a.length);
}

/** Lookup status of a referenced vRO workflow id: "OK", "NOT_FOUND", or undefined when the collector did not look it up. */
export function vroStatus(l: Ledger, id: string): string | undefined {
  return l.manifest.vroWorkflows?.find((w) => w.id === id)?.status;
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function shortId(id: string) {
  return id.length > 13 ? id.slice(0, 8) + "…" : id;
}
