# Changelog

## 2026.11.3 - 2026-12-16

- vRO workflows are now linked from catalog items and content sources. A workflow catalog item (`com.vmw.vro.workflow`) names its workflow in `externalId` (`runs`); a vRO content source lists its workflows under `config.workflows[].id` (`imports`). Before, a workflow was only picked up through a subscription or a resource action, so a workflow-only catalog item showed no workflow. The linked workflows are looked up and exported like the others
- Catalog items record the custom form's status in `meta.formStatus` (`ON` / `OFF`)

## 2026.11.2 - 2026-12-14

- Fix: on Windows PowerShell 5.1 the collector seemed to hang right after the TLS question. The next step was `Get-Credential`, which on 5.1 opens a Windows dialog that often lands behind the console (RDP, jump hosts, Windows Terminal), with nothing printed in the console. Username and password are now asked in the console; `-CredentialDialog` brings the dialog back
- Before logging in, the collector resolves the FQDN and opens a TCP connection to port 443 (10 s timeout; the proxy is tested instead when the system proxy handles the host), so a wrong FQDN, a firewall or a missing proxy fails in seconds with a clear message
- Every REST call has a timeout: `-TimeoutSec` (default 60). Before, a call that got no answer could wait indefinitely
- Login stops at the first error with no HTTP answer (timeout, TLS, DNS) instead of retrying it once per API version, and prints a hint for timeouts and certificate errors
- Status lines for each start-up step (TLS setup, compiling the certificate helper on 5.1, the login call)

## 2026.11.1 - 2026-12-13

- All Apps: faster export. The Cloud Consumption Interface walk now reads only the resource types the Ledger uses (namespaces, namespace classes and configs, VPCs and networking, firewall, project roles, plus the infrastructure policy count). Before, it listed every type the CCI publishes (about 70 in the lab, many once per project) and kept only about 20; the rest (network services, policy schemas and templates, VPN profiles, copies of blueprints and catalog items) were fetched and thrown away
- Types not read are still listed in `manifest.json` `cciSummary`, marked `notRead` with no count
- Package content unchanged (same objects on both mocks); VM Apps unaffected

## 2026.11.0 - 2026-12-13

- `-Items 'type:name,type:name'` picks the objects to export on the command line instead of in the selection window (implies `-Select`). Type is the object kind (`template`, `abx-action`, ...), the selection window's category name or `*`; names match case-insensitively against name or id, with `*` / `?` wildcards and `\,` for a comma in a name. Unknown types stop the run with the list of valid ones; names not found are reported. Dependencies are still added automatically
- Without `-Items`, `-Select` still opens the selection window

## 2026.10.1 - 2026-12-13

- Fix: a VM Apps organization was detected as All Apps. Detection treated an answer from the Cloud Consumption Interface (`/cci/kubernetes/apis`) as proof of All Apps, but VCF Automation 9.1 publishes it to VM Apps orgs too, so a VM Apps export went down the All Apps path (regions, zones, namespaces 403; no subscriptions, ABX or infrastructure)
- The org type now comes from the organization record VCF Automation keeps (`/cloudapi/1.0.0/orgs`, `isClassicTenant`: true = VM Apps, false = All Apps), cross-checked against the APIs (only VM Apps answers the admin catalog and event broker APIs; only All Apps answers the tenant region API). If the two disagree, or neither can tell, the collector stops and asks for `-OrgType` instead of guessing
- The organization record is saved in `manifest.json` (`orgRecord`)
- `-OrgType VMApps` / `-OrgType AllApps` still overrides detection
- VM Apps output otherwise unchanged (mock regression diff, mocks now answer the CCI on VM Apps like the real appliance)

## 2026.10.0 - 2026-12-09

- -IncludeUtilization also sends a SupervisorNamespaceMetricsRequest (POST, read-only in effect) for every supervisor namespace and saves the used CPU, memory (per zone) and storage (per storage class) to `utilization.json` as `namespaceMetrics`: the figures the portal's Namespaces page shows
- VM Apps output unchanged (mock regression diff)

## 2026.9.1 - 2026-12-08

- A namespace class config is linked to its class only by an explicit class reference or owner reference; no matching by name

## 2026.9.0 - 2026-12-08

- All Apps: exports namespace class configs (SupervisorNamespaceClassConfig: zones, CPU / memory limits and reservations, VM and storage classes) to `namespace-classes/configs/` and links each to its class by explicit reference, owner, or exact same name ("sized-by")
- VM Apps output unchanged (mock regression diff)

## 2026.8.4 - 2026-12-08

- All Apps: VPC IP address allocations are exported (`networking/vpc-ip-allocations`), for the VPC's default SNAT IP

## 2026.8.3 - 2026-12-08

- All Apps: VPC-level security groups (`vpcnetworksecuritygroups`) are a type of their own, linked to their VPC, instead of being counted with the organization's groups (`networksecuritygroups`), which are what the portal shows under Firewall > Groups

## 2026.8.2 - 2026-12-08

- All Apps: security profile attachments are exported (`firewall/security-profile-attachments`), so the viewer can show which VPCs each security profile is applied to

## 2026.8.1 - 2026-12-08

- All Apps: the CCI's `Limit` objects are exported as IP quotas (`networking/ip-quotas`), which is what the portal shows under IP Management > IP Quotas; they were "network limits" before

## 2026.8.0 - 2026-12-08

- `-IncludeUtilization` (All Apps): records the organization's resource utilization at export time, per organization, project and supervisor namespace, in `utilization.json` (the numbers the portal shows on the Projects page). The Cloud Consumption Interface serves them as a `UtilizationMetricsRequest`, which is a POST that is only computed and answered; nothing is created or changed. Without the switch the collector stays GET-only

## 2026.7.1 - 2026-12-08

- All Apps: integrations are read with the IaaS `apiVersion` (the org's latest, or 2021-07-15), which All Apps requires (it answered 400 without it)

## 2026.7.0 - 2026-12-08

- All Apps, Administer: integrations (`/iaas/api/integrations`), identity providers (OIDC, LDAP and SAML settings of the organization, `/api/admin/org/<org>/settings/oauth|ldap|federation`) and secrets (`/platform/api/secrets`)
- Secrets are metadata only (name, scope / project, description, dates); values are never read. Passwords, client secrets, bind passwords, tokens and private keys are dropped from integrations and identity providers; endpoints such as `tokenEndpoint` stay

## 2026.6.2 - 2026-12-08

- All Apps: property groups are no longer read (All Apps has none)

## 2026.6.1 - 2026-12-08

- All Apps: a 403 from the Cloud Consumption Interface (its own Kubernetes access control, e.g. `catalogitemversions` not listable with the account's project role) is no longer reported as a failed call; the resource is marked `forbidden` in `cciSummary` instead

## 2026.6.0 - 2026-12-08

- All Apps, based on the first lab run: the VM Apps-only design APIs (content sources, admin catalog, subscriptions, event topics, custom resources, resource actions) are no longer called for an All Apps org, where they answer 403; catalog items come from the consumer catalog API
- Cloud Consumption Interface: every version of each API group is read, not only the preferred one, so resources that only live in an older version (e.g. namespace classes) are found; runtime objects (instances, requests, write-only and state objects, policy insights) are skipped instead of failing with 403
- More All Apps objects: subnets, subnet sets, distributed and gateway firewall policies, security profiles, security groups, NAT rules, static routes, gateway connections, VPC service profiles, network limits, Kubernetes policies, project roles and role bindings; namespace classes are also looked up on the tenant API

## 2026.5.2 - 2026-12-08

- All Apps: a `/cloudapi` list that rejects the paging parameters with 400 (seen on `/cloudapi/1.0.0/serviceAccounts`) is read again in one call without them

## 2026.5.1 - 2026-12-08

- All Apps: when the account has no catalog admin rights (403 on `/catalog/api/admin/items`), catalog items are read from the consumer API (`/catalog/api/items`, the items the account is entitled to) instead of being skipped

## 2026.5.0 - 2026-12-08

- **All Apps organizations.** After login the collector works out whether the org is VM Apps or All Apps (`-OrgType Auto|VMApps|AllApps` to override). The VM Apps export is unchanged
- All Apps packages capture the same design content as VM Apps (templates with versions, catalog and forms, policies, subscriptions with their vRO workflows, property groups, custom resources and resource actions; no ABX, which All Apps doesn't have), plus regions, zones, namespaces, namespace classes, VM and storage classes, content libraries and items, VPCs, connectivity profiles, transit gateways, IP blocks and quotas (via the Cloud Consumption Interface), projects, users, groups, roles and service accounts
- Secrets, tokens, kubeconfigs and identity provider settings are never read; password / secret / token fields are dropped from access objects
- Links between All Apps objects (namespace → class / VPC / region / project, VPC → connectivity profile → transit gateway, template → VM class / storage class / image ...), so `-Select` pulls in what a selected object needs
- Output goes to `All Apps - <org>`; the manifest records `orgType` and how it was detected, and `cciSummary` counts every CCI resource kind found

## 2026.4.2 - 2026-12-01

- `-Select` window: each row shows its type again (Type column, like the old grid) instead of group headers
- Buttons size themselves to their text, so labels are no longer cut off on scaled displays; the window scales with Windows display settings

## 2026.4.1 - 2026-12-01

- `-Select` on Windows now opens a checkbox list instead of the Out-GridView grid: tick what you want (a click anywhere on a row ticks it), no Ctrl/Shift multi-select needed. Objects are grouped by type, with a filter box, Tick all / Untick all for the shown rows and a running count. If the window can't be opened, the console menu is used

## 2026.4.0 - 2026-10-30

- vRO workflows the package runs (subscriptions, recover workflows, resource actions, custom resources) are now looked up in the built-in Orchestrator (`/vco/api/workflows/{id}`), so they show by name instead of id
- Saved per workflow, in `orchestrator/workflows/<name>.json`: name, folder path, version, description, input and output parameters, and a step outline (each step's name and type, in flow order)
- Deliberately shallow: no scripts, attributes, bindings or nested workflows are read
- `manifest.json` gets `vroWorkflows`, the lookup result per id; ids that are not in the built-in Orchestrator (deleted, or on an external vRO) are marked `NOT_FOUND`

## 2026.3.0 - 2026-10-29

- Infrastructure configuration is now captured: **cloud accounts, cloud zones, image mappings, flavor mappings, network profiles, storage profiles and tags**, under `infrastructure/`
- Regions are saved as a reference (`infrastructure/regions.json`), and every zone and profile records its cloud account and region by name
- Network profiles also save the fabric networks they use and those networks' IP ranges (`infrastructure/fabric-networks.json`, `infrastructure/network-ip-ranges.json`)
- New links: template → image / flavor mapping it uses (`image:` / `flavor:` in the YAML), template → tags in its constraints (`needs-tag`), zone / profile / account → its capability tags (`has-tag`), zone / profile → cloud account (`in-account`)
- With `-Select`, picking a template also pulls in the image and flavor mappings it uses; tag and account links never pull objects in on their own

## 2026.2.0 - 2026-10-29

- Catalog item and content source icons are downloaded from `/icon/api/icons/<iconId>` into `icons/`, so the viewer can show the real catalog icons
- Catalog items record their type name (`meta.typeName`)

## 2026.1.3 - 2026-10-29

Fixes from the first real VCFA 9 export (vmapps-org):

- Catalog item → template link now read from the item's `externalId`; on 9.x the item and template ids differ
- Catalog item project read from `sourceProjectId`
- New `applies-to` link: a policy that names a content source or catalog item (e.g. content sharing) now links to it. These links never pull objects in on their own with `-Select`

## 2026.1.2 - 2026-10-29

- ABX action flows now come from the ABX actions list (they are actions with `actionType` FLOW); the separate `/abx/api/resources/action-flows` call is removed, it was never a real endpoint
- Flow definitions are saved as `abx/<name>/source.yaml`, and the actions a flow runs are linked and pulled in with `-Select`

## 2026.1.1 - 2026-10-29

- An endpoint the server does not have is now reported as "not available" instead of "FAILED", including VCFA 9's 500 "No static resource" reply (seen for ABX action flows)

## 2026.1.0 - 2026-10-29

First version of the collector.

- `Export-VCFALedgerPackage.ps1` for VCF Automation 9.x VM Apps, Windows PowerShell 5.1
- Exports cloud templates (all versions), content sources, catalog items and custom forms, policies, subscriptions with their event topics, ABX actions with source, ABX action flows, property groups, custom resource types, resource actions and projects
- Login through `/cloudapi/1.0.0/sessions` (same as the config workbook collector), or an org API token with `-UseApiToken`
- `-Select` to pick objects, with related objects added automatically
- Links between objects recorded in `manifest.json`
- Output: `VM Apps - <org>\<org>_<yyyymmdd>` folder plus `.vcfapkg` zip, with an index suffix when a same-day export exists
- `.vcfapkg` format 1.0 documented in `docs/vcfapkg-format.md`
