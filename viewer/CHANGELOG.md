# Viewer changelog

Year-based versions (YEAR.MINOR.PATCH), single source in `package.json`.

## 2026.23.4 - 2026-12-25

- Catalog item: a custom form whose status is OFF shows as "saved, disabled" in grey (it was a green "yes · OFF"), and the request preview uses the default form, as requesters see it. Same wording in the report
- vRO workflows linked from workflow catalog items (`externalId`) and vRO content sources (`config.workflows`), also for packages made by older collectors

## 2026.23.3 - 2026-12-24

- "How do I get a .vcfapkg?": optional last Windows step that puts the PowerShell window back on the computer's own execution policy after the run

## 2026.23.2 - 2026-12-24

- "How do I get a .vcfapkg?": the Windows steps now start with `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force`, so the collector runs on machines where scripts are disabled. It applies to that PowerShell window only

## 2026.23.0 - 2026-12-13

- Home page: "Export everything" card with a Download .zip button, as in vRO Peekage. One click builds the documentation zip (HTML report, Word LLD, Markdown, inventory, diagrams, sources) with progress shown on the card; "Hide host and user names first" opens the Export dialog with the redaction option

## 2026.22.5 - 2026-12-13

- Start page subtitle: "No VCF Automation needed."

## 2026.22.4 - 2026-12-13

- Start page: "Ready for your AI assistant" line under the intro, as in vRO Peekage: export the package as plain-text files, point your assistant at the folder, and ask it about your templates, catalog forms, policies and subscriptions

## 2026.22.3 - 2026-12-13

- Start page: the typed line now works exactly like vRO Peekage's: a fixed "Your VCFA" followed by a typed role in green (point-in-time record, catalog form viewer, solution link map, template YAML reader, Git-friendly snapshot, policy and sharing viewer, Word LLD generator, handover document), with Peekage's timing and size, cycling like Peekage does

## 2026.22.2 - 2026-12-13

- Start page, following vRO Peekage: a short static subtitle under the headline ("No VCF Automation login needed."), and the typed highlights moved below it as a smaller green sub-header with shorter lines (point-in-time record, catalog forms, links to code, Git diffs, Word LLD). One pass takes about 17 seconds instead of 25, then it rests on the first line

## 2026.22.1 - 2026-12-13

- Start page: "Choose a .vcfapkg file" and "Try the sample" sit together again, with "or drop it anywhere on this page" after them, as in vRO Peekage

## 2026.22.0 - 2026-12-13

- Start page: the line under the headline types out what the Ledger gives you (a point-in-time record of the org, catalog forms drawn the way users see them, links from catalog item to template, subscription and code, a Git-friendly history, a handover report and Word LLD). It goes through the list once and comes to rest on the first line; with reduced motion on, it shows that line straight away
- Start page and "How do I get a .vcfapkg?": same wording as vRO Peekage ("Choose a .vcfapkg file", "or drop it anywhere on this page", "Opened in this tab. Files you choose are never uploaded."), and a clearer intro paragraph

## 2026.21.1 - 2026-12-13

- Start page: "Ledger" in the headline uses the green accent instead of amber

## 2026.21.0 - 2026-12-13

- The Ledger's own design, so it no longer looks like the VCF Automation portal. Pages, tabs, left menus and columns stay exactly where they were; only the look changed:
  - IBM Plex Sans and Plex Mono instead of the Clarity City font
  - warm paper background with an ink-green accent, in light and dark, instead of the portal blue and navy header
  - light header with a rule, section tabs as pills, left menu items as rounded inset rows
  - open tables without column rules, rounded corners, boxed and rounded form fields
  - catalog cards with the icon beside the name and a "View details →" footer
  - own glyphs for vRO workflow steps (the Orchestrator client's icons are gone) and for content sources
  - usage bars and project cards in the Ledger's series colours
  - sentence case filters ("All projects", "All types") and read-only marks
- Not-affiliated note on the start page, at the foot of every package view, and in the HTML report and Word export: "not affiliated with, endorsed by or supported by Broadcom; VCF Automation and VMware Cloud Foundation are trademarks of Broadcom"
- Exported reports use the same font and accent
- Fixed: the region panel stayed white in dark mode

## 2026.20.1 - 2026-12-13

- How do I get a .vcfapkg?: lists the collector's new `-Items` option (pick objects as type:name on the command line)

## 2026.20.0 - 2026-12-09

- Namespaces: CPU, memory and storage "used" come from the namespace metrics the collector records (2026.10.0+ with -IncludeUtilization), shown as the portal does ("0.18 / 40 GHz") with a usage bar; older packages still show "used not captured / limit"
- Namespace Class: when the package has no class configs (collector before 2026.9.0), the sizing columns are hidden and a note says which collector exports them, instead of a row of "Not captured" cells

## 2026.19.0 - 2026-12-09

- "Best viewed on a computer" note on the start page, and a dismissible hint at the top of an open package on small screens
- Projects cards closer to the portal: icons for CPU, memory, storage and cost; the three utilization figures on one row; Summary labels no longer overlap
- The export time sits on the Utilization and Cost cards ("at export · Dec 8, 9:24 PM"), with a note that CPU and memory are live usage that moves on after the export

## 2026.18.3 - 2026-12-08

- Firewall > Groups columns as in the portal: Name, Region, Compute Members, Status (the Project column is gone). Compute Members shows "Not captured" unless the record lists members, since NSX resolves them at run time

## 2026.18.2 - 2026-12-08

- Blueprint (cloud template) page shows the YAML first, then the Solution diagram and links, as the catalog item page does with its form

## 2026.18.1 - 2026-12-08

- Firewall > Groups and VPC groups: Members lists what the group record holds (IP addresses, criteria, member lists); a group with no member data, such as a system group NSX resolves at run time, shows "Not captured" instead of a dash

## 2026.18.0 - 2026-12-08

- All Apps Regions page redrawn after the portal:
  - Columns: Name, Zones, Namespaces, Utilization (Used / Available) with CPU, Memory and Storage bars
  - An expand button on each region opens the portal's panel: Resource usage; VM classes (paged); Storage classes with used / available; Infrastructure Policies; and one tab per zone with CPU limit / reserve and Memory limit / reserve
  - Figures come from the zone and storage class records. The region record itself is masked for tenants, so its columns are gone
  - Zones are shown inside the region panel; the separate Zones tab is removed, as in the portal
- Namespaces columns as in the portal: Name, Project, Status, Region, VPC, CPU Utilization, Memory Utilization, Storage. The limits come from the namespace record; the used amounts are not in it and show "used not captured"

## 2026.17.1 - 2026-12-08

- Nothing inferred: a value the package does not state explicitly shows "Not captured" (a dash only when the API returned it empty)
  - VPCs > Transit gateway: only through the connectivity profile the VPC names; no region-default lookup
  - Connectivity Profiles > VPCs: only VPCs that name the profile; "Not captured" when any VPC names no profile
  - IP Address Blocks > Visibility: the API's value, refined to "Private - Transit Gateway" only by an explicit profile reference (no assumed "Private - VPC")
  - VPCs > Namespaces: "Not captured" when the package holds no namespaces
  - VPC Service Profiles > DHCP and Lease Time: "Not captured" when the profile has no DHCP configuration in the data
  - Namespace Class > Zones: the zone names the config lists, else "Not captured" (no assumed "All zones")

## 2026.17.0 - 2026-12-08

- Namespace Class page has the portal's sizing columns: Zones, CPU Limit, CPU Reservation, Memory Limit, Memory Reservation, Storage Classes, VM Classes. They come from the class config (collector 2026.9.0+); older packages show "Not captured"
- Namespace class page has a Sizing card with the same values
- No guessed relations:
  - A VPC's transit gateway or a profile's VPCs that come from the NSX region-default rule (no explicit reference in the data) are marked "(region default)"
  - The "only transit gateway in the region" fallback is removed
  - Default SNAT IP is taken only from an IP allocation that names the VPC
  - IP block visibility says "profiles not captured" instead of assuming "Private - VPC" when the package has no connectivity profiles

## 2026.16.3 - 2026-12-08

- Namespace page no longer shows a Utilization card: the per-namespace figures from the utilization API did not match the portal's namespace capacity. Project utilization is unchanged

## 2026.16.2 - 2026-12-08

- Catalog item page shows the request form first, then the Solution (relationship) diagram and links

## 2026.16.1 - 2026-12-08

- All Apps, Administer: Connections and Certificates & Secrets are left-nav groups with their pages under them, as in the portal (Connections > Integrations, Identity Providers; Certificates & Secrets > Secrets), instead of pages with sub-tabs
- Identity Providers page has the portal's protocol tabs (OIDC, LDAP, SAML), each with its settings, or a note when it is not configured

## 2026.16.0 - 2026-12-08

- All Apps pages redrawn after the portal, from real data:
  - Virtual Private Clouds > Connectivity Profiles: Name (Default chip), Region, Transit gateway, External IPv4 blocks, 'Private - TGW' IPv4 blocks, VPCs
  - Virtual Private Clouds > DHCP Settings: region selector and the region's DHCP configuration card (server, DNS, lease time, NTP, relay), as in the portal
  - Transit Gateways > External Connections: "Centralized Connections" heading and description; Name, Region, Remote Networks, Advertised IP Blocks, Connected Transit Gateways, SNAT, Status
  - IP Management > IP Address Blocks: Name, Region, CIDRs/Ranges, Visibility (External / Private - VPC / Private - Transit Gateway), Applicable quotas, Connectivity Profiles, Overall Usage bar
  - Firewall > Distributed Firewall: category ribbon (Environment, Application ...) and the category's policies. The region's system default section is not listed, as in the portal, and is behind a "Show system default sections" switch; the nav badge counts only listed policies
- Default chips no longer wrap in narrow columns

## 2026.15.0 - 2026-12-08

- All Apps, Projects page: the portal's Utilization (total CPU, memory, storage), Cost (to date this month) and Summary (projects, namespaces, policies, users) cards above the list, from `utilization.json` (collector `-IncludeUtilization`), labelled as recorded at export, not live. Project and namespace pages show their own utilization. Projects list uses the portal's columns: Name, Users and Groups, Namespaces, Description
- Values the package does not hold (never fetched, or not returned by the API) show "Not captured" instead of a blank or a dash, so they are not read as "no value" in the real system; a dash still means the API returned an empty value
- Columns built from real All Apps data: Security Profiles (strategy from the east-west firewall, gateway firewall from the north-south firewall), IP Quotas (single IPs, CIDR count and size from the quota), Distributed Firewall (Default chip, category, applied to, rules, priority, stateful), Groups (System chip), VPC Groups, DHCP Settings and External Connections
- Identity provider pages drop the API's link and extension noise

## 2026.14.4 - 2026-12-08

- All Apps, Firewall > Groups lists only the organization's groups, as the portal does. VPC-level groups are their own type (VPC Groups) and show on their VPC's page and diagram; packages from collector 2026.6.0-2026.8.2, which counted them as groups, are sorted the same way
- Left-nav badge of a tabbed page counts its main tab only (Virtual Private Clouds 1 = one VPC, not VPCs plus connectivity profiles)
- Virtual Private Clouds > VPCs uses the portal's columns: Name, Region, Transit gateway (through the connectivity profile, else the region's default transit gateway), 'Private - VPC' IPv4 CIDRs, Default SNAT IP (when the package has it), Namespaces, Status

## 2026.14.3 - 2026-12-08

- All Apps, Firewall > Security Profiles: the portal's columns, Name with a Default chip, Security Strategy, Gateway Firewall Activation (read-only On / Off switch) and VPC Applied To (from security profile attachments, collector 2026.8.2+)

## 2026.14.2 - 2026-12-08

- All Apps, IP Management: two tabs as in the portal, IP Address Blocks and IP Quotas. The CCI's Limit objects are the portal's IP Quotas, so packages from collector 2026.6.0-2026.8.0 that listed them as "Network Limits" now show them under IP Quotas; the separate Limits tab is gone
- IP Quotas list uses the portal's columns: Name, Region, Visibility, IP blocks, Number of single IPs, Number of CIDRs, Max size of subnet, Associated with

## 2026.14.1 - 2026-12-08

- All Apps: gateway connections are called External Connections everywhere (object pages, overview tile, exported documentation), as in the portal

## 2026.14.0 - 2026-12-08

- All Apps pages use the portal's sub-tabs instead of one left-nav entry per object type: Access Control (Users, Groups, Roles, Service Accounts), Connections (Integrations, Identity Providers), Certificates & Secrets (Secrets), Policies, Regions (Regions, Zones), Virtual Private Clouds (VPCs, Connectivity Profiles), Transit Gateways (Transit Gateways, External Connections) and IP Management (IP Address Blocks, IP Quotas). Extra types the portal has no tab for (project roles, NAT rules, static routes, limits ...) get a tab only when the package has some
- The last tab used is remembered, and the back link from an object returns to its tab
- Users list uses the portal's columns: User Name, Full Name, Email, State, Locked, Effective Roles, Provider Type, Stranded
- Exported documentation keeps one chapter per tab

## 2026.13.1 - 2026-12-08

- All Apps: Service Accounts list shows every role (one per line), plus Client URI and Software Version, like the portal; Users list shows every role the same way, and an Email column

## 2026.13.0 - 2026-12-08

- All Apps, Administer: Connections (Integrations, Identity Providers) and Certificates & Secrets (Secrets) pages, from collector 2026.7.0. Secret pages say plainly that values are never exported

## 2026.12.1 - 2026-12-08

- All Apps layout: Property Groups removed from Build & Deploy > Content Hub (All Apps has none)

## 2026.12.0 - 2026-12-08

- **All Apps organizations.** A package from an All Apps org (collector 2026.5.0+) opens in the All Apps portal layout: Overview, Build & Deploy (Catalog; Content Hub: Blueprint Design, VM Images, Content Libraries; Services: VM Classes, Storage Classes), Manage & Govern (Projects, Policies, Regions and Zones, Namespaces, Namespace Class, Networking, Firewall) and Administer (Access Control: users, groups, roles, service accounts, project roles). VM Apps packages keep their layout
- List pages with the portal's columns (namespace class / VPC / zones of a namespace, VM class CPU and memory, zone and storage capacity, IP block CIDR and usage, user roles...), and object pages showing the specification as readable rows plus status conditions
- Solution diagrams and references for namespace → VPC / namespace class / region / project, VPC → connectivity profile → transit gateway, image → content library, template → VM class / storage class / image
- Overview tiles follow the organization type; nav entries the package has nothing for are hidden (All Apps)
- Exported documentation (HTML, Word, Markdown) follows the All Apps tabs and includes the specification of each object

## 2026.11.2 - 2026-12-08

- Overview: the heading names the organization type from the package (VM Apps or All Apps) instead of always "VM Apps". All Apps packages from collector 2026.5.0 open with their design content; pages for regions, namespaces, networking and access come next

## 2026.11.1 - 2026-11-20

- Request form preview: bound defaults are shown readably (`"lab-" + vmName` instead of raw JSON)

## 2026.11.0 - 2026-11-03

- **Export documentation** (Export button in the top bar): one zip, built in the browser, with
  - `report.html`: the whole package as one self-contained page (fonts, styles and diagrams inline), organised like the VCF Automation tabs, with a contents list; prints to PDF
  - `<org> - LLD.docx`: the same content as a Word low level design (cover page, contents, page numbers)
  - `report.md`: the same content as Markdown, for a wiki or git
  - `inventory.csv` / `inventory.md`: one row per object with its links
  - `diagrams/`: every solution diagram as SVG and PNG
  - `sources/`: every file of the package (template YAML of all versions, ABX code, custom forms, raw JSON)
- Per object: details, versions, request inputs, custom form fields, content sharing (who sees what), subscription topic / condition / runnable, ABX runtime and code, property group properties, mappings, networks and IP ranges, workflow inputs / outputs / steps, and links. The HTML, Word and Markdown reports are built from the same content, so they always match
- **Hide host names and user names** option: replaces the VCF Automation FQDN, vCenter / NSX and other endpoints, names in the DNS domain, created by / updated by, owners, user principals and e-mail addresses with placeholders (`host-1.redacted.example`, `user-1`) everywhere, file names included

## 2026.10.0 - 2026-11-03

- **Open from a link**, like vRO Peekage: paste the URL of a `.vcfapkg` on the front page (GitHub, GitLab, Dropbox or any https link; GitHub / GitLab "view" links and Dropbox share links are turned into download links)
- **Shareable links**: a package opened from a link gets a **Share** button that copies `vcfa-ledger.vercel.app/?url=<package link>`; opening that link loads the package straight away, including a page in the URL (`#/p/templates` …). Back / Forward follow the address bar
- The browser downloads the file directly when the site allows it; when a site blocks that (no CORS), a small download helper on the site (`/api/fetch-package`) fetches it instead: public addresses only, 4.4 MB max, zip files only, nothing stored
- Progress bar while downloading; clear messages when a link returns a web page instead of the file, needs a sign-in, or is too large for the helper
- The "How do I get a .vcfapkg?" guide mentions opening and sharing from a link

## 2026.9.1 - 2026-10-30

- Removed the subscription ↔ template "fires for" links added in 2026.9.0 (too complicated); the viewer is back to how 2026.8.0 worked

## 2026.9.0 - 2026-10-30

- Inferred which subscriptions fire for which templates (removed again in 2026.9.1)

## 2026.8.0 - 2026-10-30

- New **How do I get a .vcfapkg?** guide, from a link under Open on the front page and a ? button in the top bar: download the collector, run it on Windows (PowerShell 5.1) or macOS / Linux (PowerShell 7) with copyable commands, what it asks for, useful options, where the package is written, and how to open it here
- The site now serves the collector script itself (`/collector/Export-VCFALedgerPackage.ps1`), copied from the repo at build time, so the download always matches the collector version shown in the guide

## 2026.7.0 - 2026-10-30

- vRO workflows show by name everywhere: subscription cards (with folder), recover runnable, links, solution diagrams and the Orchestrator / Library workflow lists (needs collector 2026.4.0 or later)
- New workflow page: folder, version, description, inputs and outputs, what runs it, and the step outline with the Orchestrator step icons. Scripts are not shown, by design
- Workflow ids the collector could not find in Orchestrator are marked **not found** (deleted, or on an external vRO)

## 2026.6.2 - 2026-10-30

- Live at https://vcfa-ledger.vercel.app (deployed from GitHub on every push to `main`)
- Canonical URL and link-preview metadata for the live site

## 2026.6.1 - 2026-10-29

- Infrastructure pages now say when a package was made with a collector older than 2026.3.0 (which did not capture infrastructure), instead of only showing 0 items

## 2026.6.0 - 2026-10-29

- New **Infrastructure** tab, laid out like VCFA: Connections > Cloud Accounts; Configure > Cloud Zones, Flavor Mappings, Image Mappings, Network Profiles, Storage Profiles, Tags (needs collector 2026.3.0 or later)
- Image and flavor mapping lists show one row per mapping name per account / region, as in VCFA
- Detail pages: cloud accounts (connection properties, regions, everything configured on the account), cloud zones (placement policy, folder, capability tags, compute filter), image / flavor mapping tables with the templates that use them, network profiles with their networks, CIDRs, tags and IP ranges, storage profiles with disk properties, and tags with everything they are on and every template that requires them
- Tags are clickable everywhere they appear
- Template solution diagrams now include the image and flavor mappings the template uses
- Every infrastructure page keeps the full Details list and raw JSON

## 2026.5.0 - 2026-10-29

- VCF Automation style top tabs: **Home, Consume, Design, Content & Policies, Extensibility, Orchestrator**
- Each tab has its own VCFA left navigation, and each entry opens its own list page (Clarity datagrid with search, sortable columns and item count) instead of one combined tree:
  - Consume: Catalog
  - Design: Templates, Custom Resources, Custom Actions, Property Groups
  - Content & Policies: Content Sources, Content, Policies > Definitions (with a policy type filter)
  - Extensibility: Subscriptions, Event Topics (expand a row for its payload schema), Library > Actions, Library > Workflows
  - Orchestrator: Workflows, listing every vRO workflow the package runs and what uses it
- Opening an object keeps its tab and left-nav entry selected, with a back link to its list
- Home shows the package overview full width, without a left nav, as in VCFA
- The combined object tree from earlier versions is removed

## 2026.4.0 - 2026-10-29

- Catalog items now open with a live **New Request** preview laid out like VCF Automation: project, deployment name and every input, in a page you can click through and type into. Nothing is ever submitted
- Built from the custom form when the item has one: pages as tabs, labels, required markers, signposts, defaults, static value lists, read-only fields, data grids (add / remove rows) and visibility rules, which update live as you change values
- Without a custom form it is built from the item's request schema (types, enums, min / max, defaults)
- Nothing is lost: values or defaults that come from a vRO action or a binding show which action feeds them; conditional and read-only fields are tagged; each signpost also lists the field id, type, pattern and limits; fields hidden by a rule are listed under the form; and "Request inputs as they would be sent" shows the current values as JSON
- The custom form JSON, request inputs table and raw JSON stay on the page below the preview

## 2026.3.0 - 2026-10-29

- New **Catalog** page (top bar, or the Catalog Items tile) laid out like VCF Automation Service Broker > Consume > Catalog: item count, project filter, search, sort, card and list views, read-only
- Cards show the real catalog icon when the package has it (collector 2026.1.4 and later), otherwise VCFA's default icon for the item type
- Nothing is hidden: long descriptions expand in place, and every card also shows type, content source, the template it publishes and whether it has a custom form; the list view has all of these as columns
- Clicking a card opens the full catalog item page, which now shows its icon and description too

## 2026.2.0 - 2026-10-29

- Content sharing policies now open as a read-only replica of the VCF Automation Service Broker policy page: Type, Name, Description, Scope (Organization / Multiple Projects or Project), Content sharing grid (items shared and their content source), Entitlement type (User / Role based) and Users
- Shared items in the grid link to the content source or catalog item in the package

## 2026.1.0 - 2026-10-29

First version.

- Opens `.vcfapkg` packages (format 1.0) in the browser, by file picker or drag and drop; nothing is uploaded
- Shares the vRO Peekage design: Clarity City font, navy top bar, grey side panel, cards, tiles, code blocks, light / dark / system theme
- Sidebar by object type, grouped by project, policy type or event topic; filter box
- Overview: export facts, counts per type, solutions (linked objects), source details, every API call the collector made
- Cloud templates: YAML for the current draft and every version, released versions marked, version description and change log
- Catalog items: type, request inputs, custom form
- Policies: friendly type (Approval, Lease, Day 2 Actions, Content Sharing, Quota, Limits), enforcement, scope, criteria, definition
- Subscriptions: event topic, condition and runnable laid out left to right, plus blocking, priority, timeout, projects and recover runnable
- ABX actions and action flows: runtime, entry point, memory, timeout, source code, default inputs, dependencies
- Property groups: properties table
- Solution diagram on every linked object, and Uses / Used by lists; vRO workflows show as external boxes
- Works with packages from collector 2026.1.0-2026.1.2 too: fills in catalog item projects and catalog item -> template links that those versions missed
- Sample package on the front page
