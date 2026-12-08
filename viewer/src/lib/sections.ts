import type { Kind } from "./ledger";

export type SectionId = "home" | "consume" | "design" | "infrastructure" | "content" | "extensibility" | "orchestrator" | "build-deploy" | "manage-govern" | "administer";

export type PageId =
  | "catalog"
  | "templates"
  | "custom-resources"
  | "custom-actions"
  | "property-groups"
  | "content-sources"
  | "content"
  | "policy-definitions"
  | "subscriptions"
  | "event-topics"
  | "actions"
  | "workflows"
  | "orch-workflows"
  | "cloud-accounts"
  | "cloud-zones"
  | "flavor-mappings"
  | "image-mappings"
  | "network-profiles"
  | "storage-profiles"
  | "tags"
  // All Apps
  | "aa-catalog"
  | "aa-blueprints"
  | "aa-property-groups"
  | "aa-vm-images"
  | "aa-content-libraries"
  | "aa-vm-classes"
  | "aa-storage-classes"
  | "aa-projects"
  | "aa-policies"
  | "aa-k8s-policies"
  | "aa-regions"
  | "aa-zones"
  | "aa-namespaces"
  | "aa-namespace-classes"
  | "aa-subnets"
  | "aa-subnet-sets"
  | "aa-vpcs"
  | "aa-connectivity-profiles"
  | "aa-service-profiles"
  | "aa-transit-gateways"
  | "aa-gateway-connections"
  | "aa-static-routes"
  | "aa-nat-rules"
  | "aa-ip-blocks"
  | "aa-ip-quotas"
  | "aa-limits"
  | "aa-dfw"
  | "aa-gfw"
  | "aa-security-profiles"
  | "aa-security-groups"
  | "aa-users"
  | "aa-groups"
  | "aa-roles"
  | "aa-service-accounts"
  | "aa-project-roles"
  | "aa-project-role-bindings"
  | "aa-integrations"
  | "aa-identity-providers"
  | "aa-secrets";

export interface NavTab {
  label: string;
  kind: Kind;
  /** hidden when the package has none (tabs the portal doesn't have, kept so nothing is lost) */
  optional?: boolean;
}
export interface NavItem {
  page: PageId;
  label: string;
  /** objects shown on this page */
  kind?: Kind;
  /** a page with sub-tabs, one object type per tab (e.g. Access Control: Users, Groups, Roles, Service Accounts) */
  tabs?: NavTab[];
}

/** Object types shown by a nav item: its tabs, or its single kind. */
export const itemKinds = (it: NavItem): Kind[] => (it.tabs ? it.tabs.map((t) => t.kind) : it.kind ? [it.kind] : []);
export interface NavGroup {
  label: string;
  icon: string;
  items: NavItem[];
}

export interface Section {
  id: SectionId;
  label: string;
  nav: NavGroup[];
}

// Clarity-style outline icon paths for the left navigation
const I = {
  catalog: "M4 4h4v16H4zM10 4h4v16h-4zM16 5l4 1-3 14-4-1z",
  template: "M5 3h14v18H5zM9 8h2v2H9zM13 13h2v2h-2zM10 10l4 3",
  custom: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  props: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4",
  source: "M4 5h16v4H4zM4 11h16v4H4zM4 17h16v2H4z",
  content: "M12 3 21 8v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8",
  policy: "M7 3h10v18H7zM10 7h4M10 11h4M10 15h2",
  sub: "M13 2 4 14h7l-1 8 9-12h-7z",
  library: "M4 4h5v16H4zM11 4h3v16h-3zM16 5l4 1-3 14-4-1z",
  topic: "M12 12h0M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8",
  workflow: "M3 3h6v5H3zM15 16h6v5h-6zM6 8v5h12v3",
  connections: "M8 12h8M5 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  region: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  namespace: "M4 4h16v16H4zM4 9h16M9 9v11",
  nsclass: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  project: "M3 7h7l2 2h9v11H3zM3 7V5h6l2 2",
  network: "M12 3v6M5 21v-4h14v4M12 9a3 3 0 1 0 0 .01M12 12v5M5 17h14",
  firewall: "M3 6h18v12H3zM3 10h18M3 14h18M9 6v4M15 10v4M9 14v4",
  access: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  services: "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",
  connect: "M8 12h8M5 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  key: "M14 10a4 4 0 1 0-3.9 4.9L8 17v3h3v-2h2v-2l1.1-1.1A4 4 0 0 0 14 10zM15.5 8.5h.01",
  configure: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1",
};

/** Top tabs and their left navigation, modelled on the VCF Automation VM Apps UI. */
const VM_SECTIONS: Section[] = [
  { id: "home", label: "Home", nav: [] },
  { id: "consume", label: "Consume", nav: [{ label: "Catalog", icon: I.catalog, items: [{ page: "catalog", label: "Catalog", kind: "catalog-item" }] }] },
  {
    id: "design",
    label: "Design",
    nav: [
      { label: "Templates", icon: I.template, items: [{ page: "templates", label: "Templates", kind: "template" }] },
      { label: "Custom Resources", icon: I.custom, items: [{ page: "custom-resources", label: "Custom Resources", kind: "custom-resource" }] },
      { label: "Custom Actions", icon: I.custom, items: [{ page: "custom-actions", label: "Custom Actions", kind: "resource-action" }] },
      { label: "Property Groups", icon: I.props, items: [{ page: "property-groups", label: "Property Groups", kind: "property-group" }] },
    ],
  },
  {
    id: "infrastructure",
    label: "Infrastructure",
    nav: [
      { label: "Connections", icon: I.connections, items: [{ page: "cloud-accounts", label: "Cloud Accounts", kind: "cloud-account" }] },
      {
        label: "Configure",
        icon: I.configure,
        items: [
          { page: "cloud-zones", label: "Cloud Zones", kind: "cloud-zone" },
          { page: "flavor-mappings", label: "Flavor Mappings", kind: "flavor-profile" },
          { page: "image-mappings", label: "Image Mappings", kind: "image-profile" },
          { page: "network-profiles", label: "Network Profiles", kind: "network-profile" },
          { page: "storage-profiles", label: "Storage Profiles", kind: "storage-profile" },
          { page: "tags", label: "Tags", kind: "tag" },
        ],
      },
    ],
  },
  {
    id: "content",
    label: "Content & Policies",
    nav: [
      { label: "Content Sources", icon: I.source, items: [{ page: "content-sources", label: "Content Sources", kind: "content-source" }] },
      { label: "Content", icon: I.content, items: [{ page: "content", label: "Content", kind: "catalog-item" }] },
      { label: "Policies", icon: I.policy, items: [{ page: "policy-definitions", label: "Definitions", kind: "policy" }] },
    ],
  },
  {
    id: "extensibility",
    label: "Extensibility",
    nav: [
      { label: "Subscriptions", icon: I.sub, items: [{ page: "subscriptions", label: "Subscriptions", kind: "subscription" }] },
      { label: "Event Topics", icon: I.topic, items: [{ page: "event-topics", label: "Event Topics" }] },
      {
        label: "Library",
        icon: I.library,
        items: [
          { page: "actions", label: "Actions", kind: "abx-action" },
          { page: "workflows", label: "Workflows", kind: "vro-workflow" },
        ],
      },
    ],
  },
  { id: "orchestrator", label: "Orchestrator", nav: [{ label: "Workflows", icon: I.workflow, items: [{ page: "orch-workflows", label: "Workflows", kind: "vro-workflow" }] }] },
];

/**
 * Top tabs and their left navigation for an All Apps organization, modelled on its portal
 * (Overview, Build & Deploy, Manage & Govern, Administer). Only configuration is shown: deployed
 * instances and per-namespace runtime objects are not part of a package.
 */
const AA_SECTIONS: Section[] = [
  { id: "home", label: "Overview", nav: [] },
  {
    id: "build-deploy",
    label: "Build & Deploy",
    nav: [
      { label: "Catalog", icon: I.catalog, items: [{ page: "aa-catalog", label: "Catalog", kind: "catalog-item" }] },
      {
        label: "Content Hub",
        icon: I.library,
        items: [
          { page: "aa-blueprints", label: "Blueprint Design", kind: "template" },
          { page: "aa-vm-images", label: "VM Images", kind: "content-library-item" },
          { page: "aa-content-libraries", label: "Content Libraries", kind: "content-library" },
        ],
      },
      {
        label: "Services",
        icon: I.services,
        items: [
          { page: "aa-vm-classes", label: "VM Classes", kind: "vm-class" },
          { page: "aa-storage-classes", label: "Storage Classes", kind: "storage-class" },
        ],
      },
    ],
  },
  {
    id: "manage-govern",
    label: "Manage & Govern",
    nav: [
      { label: "Projects", icon: I.project, items: [{ page: "aa-projects", label: "Projects", kind: "project" }] },
      {
        label: "Policies",
        icon: I.policy,
        items: [
          {
            page: "aa-policies",
            label: "Policies",
            tabs: [
              { label: "Definitions", kind: "policy" },
              { label: "Kubernetes Policies", kind: "k8s-policy", optional: true },
            ],
          },
        ],
      },
      {
        label: "Regions",
        icon: I.region,
        items: [
          {
            page: "aa-regions",
            label: "Regions",
            tabs: [
              { label: "Regions", kind: "region" },
              { label: "Zones", kind: "zone" },
            ],
          },
        ],
      },
      { label: "Namespaces", icon: I.namespace, items: [{ page: "aa-namespaces", label: "Namespaces", kind: "namespace" }] },
      { label: "Namespace Class", icon: I.nsclass, items: [{ page: "aa-namespace-classes", label: "Namespace Class", kind: "namespace-class" }] },
      {
        label: "Networking",
        icon: I.network,
        items: [
          {
            page: "aa-subnets",
            label: "Subnets",
            tabs: [
              { label: "Subnets", kind: "subnet" },
              { label: "Subnet Sets", kind: "subnet-set", optional: true },
            ],
          },
          {
            page: "aa-vpcs",
            label: "Virtual Private Clouds",
            tabs: [
              { label: "VPCs", kind: "vpc" },
              { label: "Connectivity Profiles", kind: "connectivity-profile" },
              { label: "DHCP Settings", kind: "vpc-service-profile", optional: true },
              { label: "NAT Rules", kind: "nat-rule", optional: true },
            ],
          },
          {
            page: "aa-transit-gateways",
            label: "Transit Gateways",
            tabs: [
              { label: "Transit Gateways", kind: "transit-gateway" },
              { label: "External Connections", kind: "gateway-connection" },
              { label: "Static Routes", kind: "static-route", optional: true },
            ],
          },
          {
            page: "aa-ip-blocks",
            label: "IP Management",
            tabs: [
              { label: "IP Address Blocks", kind: "ip-block" },
              { label: "IP Quotas", kind: "ip-quota" },
              { label: "Limits", kind: "network-limit", optional: true },
            ],
          },
        ],
      },
      {
        label: "Firewall",
        icon: I.firewall,
        items: [
          { page: "aa-dfw", label: "Distributed Firewall", kind: "firewall-policy" },
          { page: "aa-gfw", label: "Gateway Firewall", kind: "gateway-firewall-policy" },
          { page: "aa-security-profiles", label: "Security Profiles", kind: "security-profile" },
          { page: "aa-security-groups", label: "Groups", kind: "security-group" },
        ],
      },
    ],
  },
  {
    id: "administer",
    label: "Administer",
    nav: [
      {
        label: "Access Control",
        icon: I.access,
        items: [
          {
            page: "aa-users",
            label: "Access Control",
            tabs: [
              { label: "Users", kind: "user" },
              { label: "Groups", kind: "group" },
              { label: "Roles", kind: "role" },
              { label: "Service Accounts", kind: "service-account" },
              { label: "Project Roles", kind: "project-role", optional: true },
              { label: "Project Role Bindings", kind: "project-role-binding", optional: true },
            ],
          },
        ],
      },
      {
        label: "Connections",
        icon: I.connect,
        items: [
          {
            page: "aa-integrations",
            label: "Connections",
            tabs: [
              { label: "Integrations", kind: "integration" },
              { label: "Identity Providers", kind: "identity-provider" },
            ],
          },
        ],
      },
      {
        label: "Certificates & Secrets",
        icon: I.key,
        items: [{ page: "aa-secrets", label: "Certificates & Secrets", tabs: [{ label: "Secrets", kind: "secret" }] }],
      },
    ],
  },
];

/** Pages that stay in the left navigation even when the package has nothing for them (All Apps hides empty extras). */
const AA_ALWAYS = new Set<PageId>(["aa-catalog", "aa-blueprints", "aa-vm-images", "aa-content-libraries", "aa-vm-classes", "aa-storage-classes", "aa-projects", "aa-policies", "aa-regions", "aa-zones", "aa-namespaces", "aa-namespace-classes", "aa-subnets", "aa-vpcs", "aa-transit-gateways", "aa-ip-blocks", "aa-dfw", "aa-gfw", "aa-security-profiles", "aa-security-groups", "aa-users", "aa-integrations", "aa-secrets"]);

let ACTIVE: Section[] = VM_SECTIONS;
let ALL_APPS = false;

/** Pick the tab layout for a package: All Apps organizations get their own portal layout. */
export function setLayoutFor(orgType: string | undefined) {
  ALL_APPS = /all\s*apps/i.test(orgType ?? "");
  ACTIVE = ALL_APPS ? AA_SECTIONS : VM_SECTIONS;
}
export const isAllAppsLayout = () => ALL_APPS;
/** The tabs of the package that is open (VM Apps layout when none is). */
export const getSections = () => ACTIVE;

/** All Apps: drop nav entries for object types this package has none of (except the portal's main pages). */
export function visibleSections(count: (p: PageId) => number | undefined): Section[] {
  if (!ALL_APPS) return ACTIVE;
  return ACTIVE.map((sec) => ({
    ...sec,
    nav: sec.nav.map((g) => ({ ...g, items: g.items.filter((it) => AA_ALWAYS.has(it.page) || (count(it.page) ?? 0) > 0) })).filter((g) => g.items.length > 0),
  }));
}

export const sectionOf = (id: SectionId) => ACTIVE.find((s) => s.id === id) ?? ACTIVE[0];

/** A nav group with a single item renders as a plain link; with several, as a collapsible group. */
export const isGroup = (g: NavGroup) => g.items.length > 1 || g.items[0].label !== g.label;

export function pageInfo(page: PageId): { section: Section; item: NavItem } {
  for (const s of ACTIVE) for (const g of s.nav) for (const it of g.items) if (it.page === page) return { section: s, item: it };
  throw new Error(`unknown page ${page}`);
}

export const firstPage = (s: Section): PageId | undefined => s.nav[0]?.items[0]?.page;

/** The list page an object of this kind belongs to (keeps the current tab when it has one). */
export function pageForKind(kind: Kind, current?: SectionId): PageId {
  const pick = (s: Section) => s.nav.flatMap((g) => g.items).find((it) => itemKinds(it).includes(kind))?.page;
  if (current) {
    const p = pick(sectionOf(current));
    if (p) return p;
  }
  for (const s of ACTIVE) {
    if (s.id === "consume") continue;
    const p = pick(s);
    if (p) return p;
  }
  return ALL_APPS ? "aa-catalog" : "catalog";
}
