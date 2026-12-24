# VCFA Ledger

**Viewer:** https://vcfa-ledger.vercel.app (best viewed on a computer: it works on a phone, but the tables are wide)

Capture, track and view everything you customise in a **VCF Automation 9.x** organization: cloud templates, catalog, custom forms, policies, subscriptions, ABX actions, property groups and custom resources, plus the infrastructure configuration behind them. For a **VM Apps** org that is cloud accounts, cloud zones, image and flavor mappings, network and storage profiles and tags; for an **All Apps** org (collector 2026.5.0+) it is regions, zones, namespaces, namespace classes, VM and storage classes, content libraries, VPCs, connectivity profiles, transit gateways, IP blocks, projects, users, groups, roles and service accounts.

Think of it as the "vRO package" for the VCF Automation side of a solution. A static IP solution, for example, touches a template, a property group, a subscription (topic + condition) and a workflow. VCFA Ledger captures the VCFA half into one package, and records the links between the pieces.

The project has two parts:

| Part | Status | What it does |
|---|---|---|
| `collector/Export-VCFALedgerPackage.ps1` | 2026.11.2 | PowerShell 5.1 script. Logs into one VM Apps or All Apps org and writes a `.vcfapkg` package (read-only, GET calls only; `-IncludeUtilization` adds three read-only metrics requests on All Apps). |
| `viewer/` | 2026.23.3 | Web app that opens a `.vcfapkg` in the browser and organizes the data the way VCF Automation does (same tabs, menus and columns, so things are where you expect them), in the Ledger's own design. Read-only. |

## Collector

### Requirements

- Windows PowerShell 5.1 (also runs on PowerShell 7)
- No modules to install
- Network access to the VCF Automation FQDN
- An org user who can read the org's content (Organization Administrator for a full export), or an org API token

### Run it

```powershell
# Allow scripts in this PowerShell window only (the computer's own setting does not change)
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
# Unblock the script once, as it came from the internet
Unblock-File .\Export-VCFALedgerPackage.ps1
.\Export-VCFALedgerPackage.ps1
```

Without the first line, Windows may stop with "running scripts is disabled on this system". If your organization sets the execution policy through Group Policy, that setting wins and the first line has no effect; ask your administrator.

Optional, when the script has finished: put the window back on the computer's own execution policy. Closing the window does the same.

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Undefined -Force
```

It asks for the FQDN, organization, TLS check and credentials (in the console), then checks that the appliance answers on port 443 (through the system proxy if one is set) before it logs in, so an unreachable host fails in seconds with a message instead of hanging. Useful switches:

| Switch | Effect |
|---|---|
| `-Fqdn`, `-Organization`, `-Credential` | Skip the prompts |
| `-UseApiToken` | Log in with an org API token (`/oauth/tenant/<org>/token`) instead of username/password |
| `-SkipCertificateCheck` | Lab / self-signed certificates |
| `-Select` | Pick what to export (checkbox list on Windows, numbered menu elsewhere). Related objects are added automatically. |
| `-Items` | Pick what to export on the command line instead of in the selection window: `'type:name,type:name'` (see below). Implies `-Select` |
| `-SkipTemplateVersions` | Only the current content of each template, not every version |
| `-IncludeSystemSubscriptions` | Keep built-in / system subscriptions (left out by default) |
| `-NoArchive` | Write the folder only, no `.vcfapkg` zip |
| `-OutputPath` | Where the `VM Apps - <org>` / `All Apps - <org>` folder goes (default: current folder) |
| `-IncludeUtilization` | All Apps only: also record utilization at export time (CPU, memory, storage per organization, project and namespace) in `utilization.json`. It is a POST of a `UtilizationMetricsRequest` that is only computed and answered, the same request the portal's Projects page sends; without the switch the collector makes GET calls only |
| `-TimeoutSec` | Seconds before one REST call is given up (default 60). Raise it for a slow appliance or proxy |
| `-CredentialDialog` | Ask for credentials in the Windows `Get-Credential` dialog instead of in the console |
| `-OrgType` | `Auto` (default), `VMApps` or `AllApps`. Auto works it out after login; set it only if the detection is wrong |

### Pick objects on the command line (`-Items`)

`-Select` opens a selection window. To skip it (scripted runs, a remote shell, the same selection every time), pass the objects with `-Items` as a comma-separated list of `type:name` pairs:

```powershell
.\Export-VCFALedgerPackage.ps1 -Fqdn auto.vmw.lab -Organization vmapps-org `
    -Items 'template:Ubuntu VM,subscription:Set Hostname,catalog-item:Linux*'
```

- **type** is the object kind. VM Apps: `template`, `content-source`, `catalog-item`, `policy`, `subscription`, `abx-action`, `property-group`, `custom-resource`, `resource-action`, `cloud-account`, `cloud-zone`, `image-profile`, `flavor-profile`, `network-profile`, `storage-profile`, `tag`. All Apps adds `project`, `region`, `zone`, `namespace`, `namespace-class`, `vm-class`, `storage-class`, `content-library`, `content-library-item`, `vpc`, `connectivity-profile`, `transit-gateway`, `ip-block`, `ip-quota`, `user`, `group`, `role`, `service-account` and the other networking kinds. The category name from the selection window (`'Cloud templates:Ubuntu VM'`) works too, and `*` matches any type. A wrong type stops the run with the list of types the organization has.
- **name** is matched without regard to case, against the object's name or id. `*` and `?` are wildcards (`template:Linux*`). Write `\,` for a comma inside a name. A name that matches several objects (for example the same name in two projects) selects all of them.
- Names that are not found are listed as a warning and the rest is exported; if nothing matches, the run stops.
- Dependencies are added automatically, as with the selection window. Without `-Items`, `-Select` still opens the window.

From `cmd.exe` or a scheduled task, quote the whole list: `powershell -File Export-VCFALedgerPackage.ps1 ... -Items "template:Ubuntu VM,abx-action:Set Hostname"`.

There is also a `$Preset` block at the top of the script to pre-fill FQDN, org and credentials for repeat runs.

### VM Apps or All Apps

After login the collector checks which kind of organization it is talking to. An All Apps org publishes the Cloud Consumption Interface (`/cci/kubernetes/apis`) and the tenant region API (`/cloudapi/v1/regions`, `/cloudapi/vcf/regions` on 9.0); a VM Apps org does not. Only a JSON answer counts, so a UI page answering 200 can't fool it. The VM Apps export itself is unchanged.

For an All Apps org it skips the APIs All Apps doesn't have (ABX, content sources, subscriptions, custom resources, property groups, the VM Apps infrastructure), reads the catalog through the consumer API, and adds:

- regions, zones, namespaces, VM classes, storage classes, content libraries and their items (`/cloudapi/v1`, falling back to `/cloudapi/vcf`)
- namespace classes, VPCs, connectivity profiles, transit gateways, IP blocks and quotas, subnets, firewall policies, security profiles and groups, NAT rules, static routes, gateway connections, network limits, Kubernetes policies and project roles from the Cloud Consumption Interface (every API version is read; runtime objects such as instances and requests are skipped; other kinds are only counted, in `cciSummary`)
- projects (full definition), users, groups, roles and service accounts (`/cloudapi/1.0.0`)
- integrations, identity providers (OIDC, LDAP, SAML) and secrets: secret values are never read, and credentials, tokens and private keys are dropped

Secrets, tokens, kubeconfigs and identity provider settings are never read, and password / secret / token fields are dropped from the access objects. Links found: zone / storage class / namespace / VPC → region, namespace → namespace class, VPC and project, VPC → connectivity profile → transit gateway, image → content library, namespace class → the VM classes, storage classes and libraries it offers, template → the VM classes, storage classes, images and namespace classes it names.

### Output

```
VM Apps - <org>\
  <org>_<yyyymmdd>\          folder - commit this to git to track changes
  <org>_<yyyymmdd>.vcfapkg   the same folder zipped - open this in the viewer
```

All Apps packages go to `All Apps - <org>\` the same way. A second run on the same day gets `_2`, `_3` and so on. Nothing is overwritten.

### Login

Same order as the config workbook collector: `POST /cloudapi/1.0.0/sessions` with basic auth (`user@org`), trying API versions 40.0, 41.0, 39.1 and 39.0, and the session token is then used as a bearer token for every API. If the token expires mid-run, it logs in again once.

### Dependencies picked up automatically

When you use `-Select` or `-Items`, these are added for you:

- catalog item → the cloud template it publishes (from its `externalId`)
- template → property groups (`propertyGroups.<name>`) and custom resource types (`Custom.*`) it uses
- subscription, resource action, custom resource → the ABX action it runs
- ABX action flow → the actions inside it
- template → the image and flavor mappings it uses

vRO workflows the package runs are looked up in the built-in Orchestrator and saved as a summary (name, folder, version, description, inputs / outputs, step outline). Their scripts are not exported; they belong in the vRO package.

## Viewer

```bash
cd viewer
npm install
npm run dev        # local, http://localhost:5173
npm run build      # static build in dist/ (Vercel-ready, vercel.json included)
npm run build:single   # one self-contained HTML file in dist-single/
```

### Hosting

The repo deploys to Vercel as is: the root `vercel.json` installs and builds the `viewer` folder and serves `viewer/dist`. Import the repo in Vercel with the default settings; every push to `main` redeploys.

A package can also be opened from a link (`/?url=<link to a .vcfapkg>`), and such packages get a Share button. Downloads go straight from the browser when the hosting site allows it (CORS); otherwise the small `api/fetch-package` function on Vercel fetches it (public https/http addresses only, 4.4 MB max, zip only, nothing stored).

The site also serves the collector script at `/collector/Export-VCFALedgerPackage.ps1` (copied from `collector/` at build time) and explains how to run it under **How do I get a .vcfapkg?**.

### Export documentation

**Export** in the top bar downloads one zip, built in the browser: `report.html` (self-contained, prints to PDF), `<org> - LLD.docx` (Word low level design), `report.md`, `inventory.csv` / `.md`, `diagrams/` (SVG and PNG) and `sources/` (every file of the package). Tick **Hide host names and user names** to replace FQDNs, endpoints, names in the DNS domain, created by / updated by, owners and e-mail addresses with placeholders before sharing.

The package is read in the browser only; nothing is uploaded. **Try the sample** on the front page loads `public/sample.vcfapkg`, made from test data.

## Package format

See [docs/vcfapkg-format.md](docs/vcfapkg-format.md).

## Versioning

Year-based `YEAR.MINOR.PATCH`, kept separately for the collector and the viewer:

- **MINOR** goes up with every new feature (and resets each new year)
- **PATCH** goes up for fixes and small tweaks

Collector changes are in [CHANGELOG.md](CHANGELOG.md), viewer changes in [viewer/CHANGELOG.md](viewer/CHANGELOG.md).

## Trademarks

VCFA Ledger is an independent, community-made tool. It is not affiliated with, endorsed by or supported by Broadcom. VCF Automation, VMware Cloud Foundation and VCF Operations Orchestrator are trademarks of Broadcom Inc. or its subsidiaries; they are named here only to say what the tool works with.
