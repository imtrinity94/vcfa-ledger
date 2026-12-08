import type { Kind } from "../lib/ledger";

type IconKind = Kind | "vro-workflow" | "topic";

const paths: Partial<Record<IconKind, string>> = {
  // blueprint sheet with a node graph
  template: "M5 3h14v18H5zM9 8h2v2H9zM13 13h2v2h-2zM10 10l4 3",
  // shop tag
  "catalog-item": "M3 12 12 3h8v8l-9 9zM16 7.5h0",
  // stacked trays
  "content-source": "M4 5h16v4H4zM4 11h16v4H4zM4 17h16v2H4z",
  // shield with check
  policy: "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM9 12l2 2 4-4",
  // lightning
  subscription: "M13 2 4 14h7l-1 8 9-12h-7z",
  // brackets with play
  "abx-action": "M7 4 3 12l4 8M17 4l4 8-4 8M10 9v6l5-3z",
  // sliders
  "property-group": "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4",
  // puzzle-ish cube
  "custom-resource": "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  // cursor click
  "resource-action": "M9 9l11 4-5 2-2 5zM4 4l2 2M9 3v3M3 9h3",
  // cloud
  "cloud-account": "M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 9.2 4.5 4.5 0 0 0 7 18z",
  // map pin area
  "cloud-zone": "M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14",
  // picture
  "image-profile": "M4 5h16v14H4zM8 10a1.5 1.5 0 1 0 0-.01M20 16l-5-5-8 8",
  // cpu chip
  "flavor-profile": "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",
  // network
  "network-profile": "M12 3v6M5 21v-4h14v4M12 9a3 3 0 1 0 0 .01M12 12v5M5 17h14",
  // cylinder
  "storage-profile": "M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3",
  // tag
  tag: "M3 12V4h8l10 10-8 8zM7.5 7.5h0",
  // flow chart (vRO)
  "vro-workflow": "M3 3h6v5H3zM15 16h6v5h-6zM6 8v5h12v3",
  // All Apps
  project: "M3 7h7l2 2h9v11H3zM3 7V5h6l2 2",
  region: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  zone: "M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14",
  namespace: "M4 4h16v16H4zM4 9h16M9 9v11",
  "namespace-class": "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  "vm-class": "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",
  "storage-class": "M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6",
  "content-library": "M4 4h5v16H4zM11 4h3v16h-3zM16 5l4 1-3 14-4-1z",
  "content-library-item": "M4 5h16v14H4zM8 10a1.5 1.5 0 1 0 0-.01M20 16l-5-5-8 8",
  vpc: "M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 9.2 4.5 4.5 0 0 0 7 18zM10 14h4",
  "connectivity-profile": "M8 12h8M5 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  "transit-gateway": "M3 12h18M12 3v18M7 7l10 10M17 7 7 17",
  "ip-block": "M4 6h16M4 12h16M4 18h10",
  subnet: "M12 3v6M5 21v-4h14v4M12 9a3 3 0 1 0 0 .01M12 12v5",
  "firewall-policy": "M3 6h18v12H3zM3 10h18M3 14h18M9 6v4M15 10v4M9 14v4",
  "gateway-firewall-policy": "M3 6h18v12H3zM3 10h18M3 14h18M9 6v4M15 10v4M9 14v4",
  "security-profile": "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z",
  "security-group": "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20a6 6 0 0 1 12 0M10 20a6 6 0 0 1 12 0",
  "k8s-policy": "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM9 12l2 2 4-4",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  group: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20a6 6 0 0 1 12 0M10 20a6 6 0 0 1 12 0",
  role: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
  integration: "M8 12h8M5 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  "identity-provider": "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8.5 16a3.5 3.5 0 0 1 7 0",
  secret: "M14 10a4 4 0 1 0-3.9 4.9L8 17v3h3v-2h2v-2l1.1-1.1A4 4 0 0 0 14 10zM15.5 8.5h.01",
  "service-account": "M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 9.2 4.5 4.5 0 0 0 7 18zM12 11v4",
  // broadcast
  topic: "M12 12h0M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8",
};

export function KindIcon({ kind, size = 14 }: { kind: IconKind; size?: number }) {
  return (
    <svg className={`kicon k-${kind}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[kind] ?? "M4 4h16v16H4z"} />
    </svg>
  );
}

/** Ledger mark: a closed book with an amber bookmark ribbon. */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden>
      <rect x="12" y="8" width="40" height="48" rx="5" fill="var(--brand-fg)" />
      <path d="M12 46h40" stroke="var(--bg)" strokeWidth="2.5" opacity=".35" />
      <path d="M20 8v4" stroke="var(--bg)" strokeWidth="2.5" opacity=".35" />
      <path d="M38 8h8v22l-4-3.5-4 3.5z" fill="var(--brand-amber)" />
      <path d="M20 22h12M20 29h10M20 36h14" stroke="var(--bg)" strokeWidth="3" strokeLinecap="round" opacity=".55" />
    </svg>
  );
}
