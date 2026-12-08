import { useMemo, useState, type ReactNode } from "react";
import { policyTypeLabel, readJson, relLabel, vroStatus, type Ledger, type LedgerObject, type Kind } from "../../lib/ledger";
import { itemKinds, pageInfo, type PageId } from "../../lib/sections";
import { ItemIcon } from "./Catalog";
import { aa, cciSummary, conditionStatus, metaOf, specOf } from "../../lib/allapps";

/**
 * VCF Automation style list pages (Clarity datagrid): one per left-nav entry.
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
  render?: (o: LedgerObject, j: J) => ReactNode;
  width?: string;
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
/** On / Off switch drawn like the portal's (read-only). */
const toggle = (on: boolean) => (
  <span className={`vl-toggle ${on ? "on" : ""}`} aria-label={on ? "On" : "Off"}>
    <span className="vl-toggle-track"><span className="vl-toggle-dot" /></span> {on ? "On" : "Off"}
  </span>
);
const truthy = (v: unknown): boolean => v === true || (typeof v === "string" && /^(true|on|enabled?)$/i.test(v)) || (!!v && typeof v === "object" && truthy((v as J).enabled ?? (v as J).enable));
const isDefaultProfile = (j: J) => truthy(pickSpec(j, /^(is)?default$/i)) || /default/i.test(str((metaOf(j).labels as J | undefined)?.["nsx.vmware.com/default"] ?? ""));
/** VPCs a security profile is applied to: attachments that name the profile. */
const attachedVpcs = (profile: string, l: Ledger | null) => {
  if (!l) return 0;
  return l.objects.filter((x) => x.type === "security-profile-attachment" && JSON.stringify(readJson(l, x.path) ?? {}).includes(`"${profile}"`)).length;
};

/** Names of the objects that link to this one with a given relation (e.g. namespaces using a VPC). */
const linked = (o: LedgerObject, l: Ledger | null, rel: string) =>
  l ? o.in.filter((r) => r.rel === rel).map((r) => l.byKey.get(r.key)?.name ?? "").filter(Boolean).sort() : [];
/** A VPC's transit gateway: through its connectivity profile, else the region's default (or only) transit gateway. */
const vpcTransitGateway = (o: LedgerObject, j: J, l: Ledger | null): string => {
  if (!l) return "";
  for (const r of o.out) if (r.rel === "uses-connectivity-profile") {
    const cp = l.byKey.get(r.key);
    const t = cp?.out.find((x) => x.rel === "uses-transit-gateway");
    if (t) return l.byKey.get(t.key)?.name ?? "";
  }
  const region = str(specOf(j).regionName);
  const tgws = l.objects.filter((x) => x.type === "transit-gateway").map((x) => ({ x, sp: specOf((readJson(l, x.path) ?? {}) as J) }));
  const inRegion = tgws.filter((t) => !region || !t.sp.regionName || str(t.sp.regionName) === region);
  const pick = inRegion.find((t) => t.sp.isDefault === true || t.sp.default === true) ?? (inRegion.length === 1 ? inRegion[0] : undefined);
  return pick?.x.name ?? "";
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
    { label: "Description", get: (_o, j) => str(j.description) },
    { label: "Administrators", get: (_o, j) => aa.names(((j.administrators as J[] | undefined) ?? []).map((x) => ({ name: x.email ?? x.name }))) },
    { label: "Members", get: (_o, j) => String(((j.members as unknown[] | undefined) ?? []).length + ((j.viewers as unknown[] | undefined) ?? []).length + ((j.administrators as unknown[] | undefined) ?? []).length) },
  ],
  region: [
    { label: "Name", get: (o) => o.name },
    { label: "Load Balancer", get: (_o, j) => str(j.loadBalancerType) },
    { label: "Supervisors", get: (_o, j) => aa.names(j.supervisors) },
    { label: "Storage Policies", get: (_o, j) => aa.names(j.storagePolicies) },
    { label: "Status", get: (_o, j) => (str(j.status) === "******" ? "" : str(j.status)), render: (_o, j) => statusChip(str(j.status) === "******" ? "" : str(j.status)) },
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
  namespace: cciCols("namespace", "Configuration"),
  "namespace-class": [
    { label: "Name", get: (o) => o.name },
    { label: "Description", get: (_o, j) => str(specOf(j).description ?? j.description) },
    { label: "Created", get: cciCreated },
  ],
  // the portal's Virtual Private Clouds > VPCs columns
  vpc: [
    { label: "Name", get: (o) => o.name },
    { label: "Region", get: (_o, j) => str(specOf(j).regionName) },
    { label: "Transit gateway", get: (o, j, l) => vpcTransitGateway(o, j, l ?? null) },
    { label: "'Private - VPC' IPv4 CIDRs", get: (_o, j) => aa.join(specOf(j).privateIPs) },
    { label: "Default SNAT IP", get: (_o, j) => str(pickStatus(j, /snat/i)) || "-" },
    { label: "Namespaces", get: (o, _j, l) => linked(o, l ?? null, "uses-vpc").join(", ") || "-" },
    { label: "Status", get: (_o, j) => conditionStatus(j), render: (_o, j) => statusChip(conditionStatus(j)) },
  ],
  "connectivity-profile": cciCols("connectivity-profile", "Configuration"),
  "transit-gateway": cciCols("transit-gateway", "Transit Subnets"),
  "ip-block": cciCols("ip-block", "CIDR"),
  // the portal's IP Management > IP Quotas columns; the CCI Limit spec is read by field name pattern
  "ip-quota": [
    { label: "Name", get: (o) => o.name },
    { label: "Region", get: (_o, j) => str(specOf(j).regionName ?? pickSpec(j, /^region/i)) },
    { label: "Visibility", get: (_o, j) => str(pickSpec(j, /visibility/i)) },
    { label: "IP blocks", get: (_o, j) => aa.join(pickSpec(j, /ip.?blocks?(names?|refs?)?$/i)) || aa.names(pickSpec(j, /ip.?blocks?/i)) },
    { label: "Number of single IPs", get: (_o, j) => str(pickSpec(j, /single.?ips?|ipaddresses|ipcount/i)) },
    { label: "Number of CIDRs", get: (_o, j) => str(pickSpec(j, /cidrs?(count)?$|numberofcidrs|subnetcount/i)) },
    { label: "Max size of subnet", get: (_o, j) => { const v = str(pickSpec(j, /max.*(subnet|cidr|prefix)|prefixlength|subnetsize/i)); return v && /^\d+$/.test(v) ? `/${v}` : v; } },
    { label: "Associated with", get: (_o, j) => aa.join(pickSpec(j, /associat|appliedto|targets?/i)) || "--" },
  ],
  subnet: cciCols("subnet", "Addresses"),
  "subnet-set": cciCols("subnet-set", "Addresses"),
  "nat-rule": cciCols("nat-rule", "Rule"),
  "static-route": cciCols("static-route", "Route"),
  "gateway-connection": cciCols("gateway-connection", "Configuration"),
  "vpc-service-profile": cciCols("vpc-service-profile", "Configuration"),
  "network-limit": cciCols("network-limit", "Limits"),
  "firewall-policy": cciCols("firewall-policy", "Rules"),
  "gateway-firewall-policy": cciCols("gateway-firewall-policy", "Rules"),
  // the portal's Firewall > Security Profiles columns; the CCI spec is read by field name pattern
  "security-profile": [
    { label: "Name", get: (o) => o.name, render: (o, j) => (
      <>
        {o.name}
        {isDefaultProfile(j) && <span className="vl-chip-default">Default</span>}
      </>
    ) },
    { label: "Security Strategy", get: (_o, j) => str(pickSpec(j, /strateg/i) ?? "none") },
    { label: "Gateway Firewall Activation", get: (_o, j) => (truthy(pickSpec(j, /gateway.?firewall|firewall.?(enabled|activation|enable)/i)) ? "On" : "Off"), render: (_o, j) => toggle(truthy(pickSpec(j, /gateway.?firewall|firewall.?(enabled|activation|enable)/i))) },
    { label: "VPC Applied To", get: (o, _j, l) => String(attachedVpcs(o.name, l ?? null)) },
  ],
  "security-group": cciCols("security-group", "Members"),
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
  const cols = COLS[kind] ?? [{ label: "Name", get: (o: LedgerObject) => o.name }];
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
                <option value="">FILTER: ALL TYPES</option>
                {ptypes.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          ) : undefined
        }
      />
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
                {c.render ? c.render(o, j) : c.get(o, j, ledger)}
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
  if (!item.kind) return null;
  return <ObjectList key={page} kind={item.kind} title={item.label === "Definitions" ? "Policy Definitions" : item.label === "IP Management" ? "IP Address Blocks" : item.label} ledger={ledger} onNav={onNav} />;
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
      {cur && <ObjectList key={cur.kind} kind={cur.kind} title={cur.label} ledger={ledger} onNav={onNav} embedded />}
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
  const it = pageInfo(page).item;
  // a tabbed page's badge counts its main (first) tab: "Virtual Private Clouds 1" means one VPC
  const kinds = it.tabs ? [it.tabs[0].kind] : itemKinds(it);
  return kinds.length ? ledger.objects.filter((o) => (kinds as string[]).includes(o.type)).length : undefined;
}
