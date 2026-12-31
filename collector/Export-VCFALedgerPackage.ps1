<#
.SYNOPSIS
    VCFA Ledger collector - exports the customer-customisable content of one
    VCF Automation 9.x organization (VM Apps or All Apps) into a .vcfapkg package.

.DESCRIPTION
    Logs into one organization, works out whether it is a VM Apps or an All Apps
    organization (override with -OrgType), and captures, read-only (GET calls only; with
    -IncludeUtilization on an All Apps org, also four read-only metrics requests):
      - Cloud templates (current content + every version)
      - Catalog content sources, catalog items and their custom request forms
      - Policies (approval, lease, day-2 actions, content sharing, quota, limits ...)
      - Extensibility subscriptions (topic, condition, blocking, priority, runnable)
        plus the event topics they use
      - ABX actions and action flows (with source code / flow definition)
      - Property groups
      - Custom resource types and resource (day-2) actions
      - Projects (reference only, so scopes can be resolved by name)
      - VM Apps: cloud accounts, zones, image / flavor mappings, network and
        storage profiles, tags
      - All Apps (no ABX there): regions, zones, namespaces, namespace classes,
        VM and storage classes, content libraries and their items, VPCs,
        connectivity profiles, transit gateways, IP blocks and quotas, projects,
        users, groups, roles and service accounts. Secrets, tokens and identity
        provider settings are never read.

    Output is a folder of readable JSON / YAML / source files (ideal for git) plus
    a zipped copy of the same folder with the .vcfapkg extension, which is what
    the VCFA Ledger viewer opens.

    VM Apps packages go to "VM Apps - <org>", All Apps packages to "All Apps - <org>".

    Use -Select to pick objects (a checkbox list on Windows, console menu elsewhere).
    Related objects are pulled in automatically, e.g. the ABX action behind a
    selected subscription or the cloud template behind a selected catalog item.

    Use -Items to pick objects on the command line instead of in the selection window:
    a comma-separated list of type:name pairs, e.g.
        -Items 'template:Ubuntu VM,abx-action:Set Hostname,catalog-item:Linux*'
    The type is the object kind (template, catalog-item, abx-action, subscription,
    property-group, policy, namespace, vpc, ... ; the error message lists the types the
    organization has) or * for any type. The name is matched without regard to case,
    also against the object's id, and may use the * and ? wildcards. Write \, for a comma
    inside a name. -Items implies -Select; dependencies are still added automatically.

    -IncludeUtilization (All Apps only) records the organization's resource utilization at
    export time (CPU, memory, storage per organization, project and supervisor namespace), the
    numbers the portal shows on the Projects page. The Cloud Consumption Interface serves them
    as a UtilizationMetricsRequest, which is a POST: the request is computed and answered, nothing
    is created or changed (the portal sends the same request on every page load). It also sends a
    SupervisorNamespaceMetricsRequest for the used CPU, memory and storage of each supervisor
    namespace, the figures the portal's Namespaces page shows.

    Runs on Windows PowerShell 5.1 (also works on PowerShell 7).

.EXAMPLE
    .\Export-VCFALedgerPackage.ps1
    Prompts for FQDN, organization and credentials, exports everything.

.EXAMPLE
    .\Export-VCFALedgerPackage.ps1 -Fqdn auto.vmw.lab -Organization lab -SkipCertificateCheck -Select

.EXAMPLE
    .\Export-VCFALedgerPackage.ps1 -Fqdn auto.vmw.lab -Organization lab -Items 'template:Ubuntu VM,subscription:Set Hostname'
    Exports one template and one subscription (plus what they depend on) without the selection window.

.EXAMPLE
    .\Export-VCFALedgerPackage.ps1 -Fqdn auto.vmw.lab -Organization lab -UseApiToken

.EXAMPLE
    .\Export-VCFALedgerPackage.ps1 -Fqdn auto.vmw.lab -Organization allapps-org-01 -OrgType AllApps
    Skips the organization type detection.

.EXAMPLE
    .\Export-VCFALedgerPackage.ps1 -Fqdn auto.vmw.lab -Organization allapps-org-01 -IncludeUtilization
    All Apps export plus utilization at export time.
#>
[CmdletBinding()]
param(
    [string]$Fqdn,
    [string]$Organization,
    [System.Management.Automation.PSCredential]$Credential,
    [switch]$UseApiToken,
    [switch]$SkipCertificateCheck,
    [switch]$Select,
    # pick objects without the selection window: 'type:name,type:name' (implies -Select)
    # (stored as $ItemList: PowerShell variables ignore case, and a typed $Items parameter would
    #  force the script's own $items catalog list into strings)
    [Alias('Items', 'SelectItems')]
    [string[]]$ItemList,
    [switch]$SkipTemplateVersions,
    [switch]$IncludeSystemSubscriptions,
    [switch]$NoArchive,
    [string]$OutputPath,
    [ValidateSet('Auto', 'VMApps', 'AllApps')]
    [string]$OrgType = 'Auto',
    # All Apps: also record utilization at export time (one read-only metrics request per scope, a POST)
    [switch]$IncludeUtilization,
    # seconds before a single REST call is given up (no answer from the appliance or a proxy)
    [ValidateRange(5, 3600)]
    [int]$TimeoutSec = 60,
    # ask for credentials in the Windows dialog (Get-Credential) instead of in the console
    [switch]$CredentialDialog
)

$ErrorActionPreference = 'Stop'
$ItemSpec = @($ItemList | Where-Object { "$_".Trim() })
$ToolName    = 'VCFA Ledger Collector'
$ToolVersion = '2026.11.3'
$FormatVersion = '1.0'

# =====================================================================================
#  Optional preset - fill in to skip prompts on repeat runs (leave empty to be asked)
# =====================================================================================
$Preset = @{
    Fqdn                 = ''      # e.g. 'auto.vmw.lab'
    Organization         = ''      # organization name (VM Apps or All Apps)
    SkipCertificateCheck = $false
    Username             = ''      # without @org is fine
    Password             = ''      # plain text, or leave empty and use PasswordFile
    PasswordFile         = ''      # file made with: Read-Host -AsSecureString | ConvertFrom-SecureString | Set-Content pw.txt
}

# =====================================================================================
#  Helpers - general
# =====================================================================================

function Write-Step([string]$Text) { Write-Host ''; Write-Host "== $Text" -ForegroundColor Cyan }

function Get-P($Obj, [string[]]$Names) {
    if ($null -eq $Obj) { return $null }
    foreach ($n in $Names) {
        $p = $Obj.PSObject.Properties[$n]
        if ($p -and $null -ne $p.Value -and "$($p.Value)" -ne '') { return $p.Value }
    }
    return $null
}

function Get-StatusCode($Err) {
    try {
        $r = $Err.Exception.Response
        if ($r) { return [int]$r.StatusCode }
    } catch { }
    return 0
}

function Get-ErrMsg($Err) {
    $code = Get-StatusCode $Err
    $msg = $Err.Exception.Message
    if ($Err.ErrorDetails -and $Err.ErrorDetails.Message) {
        $d = $Err.ErrorDetails.Message
        try {
            $j = $d | ConvertFrom-Json
            $m = Get-P $j @('message', 'serverMessage', 'error_description', 'error')
            if ($m) { $d = "$m" }
        } catch { }
        if ($d.Length -gt 300) { $d = $d.Substring(0, 300) + '...' }
        $msg = $d
    }
    if ($code) { return "HTTP $code - $msg" }
    return $msg
}

function ConvertTo-SafeName([string]$Name, [string]$Fallback = 'unnamed') {
    if (-not $Name) { $Name = $Fallback }
    $invalid = [IO.Path]::GetInvalidFileNameChars() + [char[]]'/\:*?"<>|'
    $sb = New-Object System.Text.StringBuilder
    foreach ($ch in $Name.ToCharArray()) {
        if ($invalid -contains $ch) { [void]$sb.Append('_') } else { [void]$sb.Append($ch) }
    }
    $s = ($sb.ToString() -replace '\s+', ' ').Trim().TrimEnd('.')
    if ($s.Length -gt 80) { $s = $s.Substring(0, 80).Trim() }
    if (-not $s) { $s = $Fallback }
    return $s
}

$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Save-Text([string]$RelPath, [string]$Text) {
    $full = Join-Path $script:PkgDir ($RelPath -replace '/', [IO.Path]::DirectorySeparatorChar)
    $dir = Split-Path $full -Parent
    if (-not (Test-Path $dir)) { [void](New-Item -ItemType Directory -Path $dir -Force) }
    if ($null -eq $Text) { $Text = '' }
    [IO.File]::WriteAllText($full, $Text, $Utf8NoBom)
}

function ConvertTo-PrettyJson($Obj) {
    $j = ConvertTo-Json -InputObject $Obj -Depth 100
    # Windows PowerShell 5.1 escapes these characters; unescape for readability (still valid JSON)
    $j = $j -replace '\\u003c', '<' -replace '\\u003e', '>' -replace '\\u0026', '&' -replace '\\u0027', "'"
    return $j
}

function Save-Json([string]$RelPath, $Obj) { Save-Text $RelPath (ConvertTo-PrettyJson $Obj) }

# Unique relative path per object type (two objects with the same name get an id suffix)
function Get-ObjPath([string]$Folder, [string]$Name, [string]$Id, [string]$Ext) {
    $base = ConvertTo-SafeName $Name $Id
    $key = "$Folder/$base".ToLowerInvariant()
    if ($script:UsedPaths.ContainsKey($key)) {
        $short = if ($Id -and $Id.Length -ge 8) { $Id.Substring(0, 8) } else { "$($script:UsedPaths.Count)" }
        $base = "$base ($short)"
        $key = "$Folder/$base".ToLowerInvariant()
    }
    $script:UsedPaths[$key] = $true
    if ($Ext) { return "$Folder/$base$Ext" }
    return "$Folder/$base"
}

# =====================================================================================
#  Helpers - REST
# =====================================================================================

function Initialize-Tls {
    Write-Host '  Setting up TLS (TLS 1.2 enabled' -NoNewline -ForegroundColor Gray
    if ($script:Conn.Skip) { Write-Host ', certificate check skipped' -NoNewline -ForegroundColor Gray }
    Write-Host ')' -ForegroundColor Gray
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    } catch { }
    if ($script:Conn.Skip -and $PSVersionTable.PSVersion.Major -lt 6) {
        if (-not ('LedgerTrustAll' -as [type])) {
            # Add-Type compiles C# with csc.exe; antivirus can hold that for a while on a locked-down host
            Write-Host '  Compiling the trust-all certificate helper (Add-Type) ...' -ForegroundColor Gray
            Add-Type -TypeDefinition @"
using System.Net;
using System.Security.Cryptography.X509Certificates;
public class LedgerTrustAll : ICertificatePolicy {
    public bool CheckValidationResult(ServicePoint sp, X509Certificate cert, WebRequest req, int problem) { return true; }
}
"@
        }
        [Net.ServicePointManager]::CertificatePolicy = New-Object LedgerTrustAll
    }
}

function Get-WebOpts {
    $o = @{ UseBasicParsing = $true; TimeoutSec = $TimeoutSec }
    if ($script:Conn.Skip -and $PSVersionTable.PSVersion.Major -ge 6) { $o.SkipCertificateCheck = $true }
    return $o
}

# Fails fast (instead of hanging) when the name does not resolve or nothing answers on the port.
# When the system proxy handles this host, the proxy is tested instead (the host may not resolve locally).
function Test-VcfaReachable([string]$HostName, [int]$Port = 443, [int]$TimeoutMs = 10000) {
    $proxy = $null
    try {
        $u = New-Object Uri("https://${HostName}:$Port/")
        $p = [Net.WebRequest]::DefaultWebProxy
        if ($p -and -not $p.IsBypassed($u)) { $proxy = $p.GetProxy($u) }
        if ($proxy -and $proxy.Authority -eq $u.Authority) { $proxy = $null }
    } catch { }
    if ($proxy) {
        Write-Host "  System proxy settings send HTTPS for this host through $proxy" -ForegroundColor Yellow
        $HostName = $proxy.Host; $Port = $proxy.Port
    }
    Write-Host "  Resolving $HostName ..." -ForegroundColor Gray
    try { $addrs = @([Net.Dns]::GetHostAddresses($HostName)) }
    catch {
        $m = if ($_.Exception.InnerException) { $_.Exception.InnerException.Message } else { $_.Exception.Message }
        throw "Cannot resolve '$HostName' (DNS): $m"
    }
    Write-Host "  $HostName = $(($addrs | ForEach-Object { $_.IPAddressToString }) -join ', ')" -ForegroundColor Gray
    $secs = [int]($TimeoutMs / 1000)
    Write-Host "  Connecting to ${HostName}:$Port (timeout $secs s) ..." -ForegroundColor Gray
    $client = New-Object Net.Sockets.TcpClient
    try {
        $ar = $client.BeginConnect($HostName, $Port, $null, $null)
        if (-not $ar.AsyncWaitHandle.WaitOne($TimeoutMs, $false)) {
            throw "No answer from ${HostName}:$Port within $secs s (firewall, wrong FQDN, or this host needs a proxy)."
        }
        try { $client.EndConnect($ar) }
        catch {
            $m = if ($_.Exception.InnerException) { $_.Exception.InnerException.Message } else { $_.Exception.Message }
            throw "Cannot connect to ${HostName}:${Port}: $m"
        }
    }
    finally { $client.Close() }
    Write-Host '  OK - port reachable' -ForegroundColor Green
}

function Get-Header($Resp, [string]$Name) {
    foreach ($k in $Resp.Headers.Keys) {
        if ($k -ieq $Name) { return (@($Resp.Headers[$k]) | Select-Object -First 1) }
    }
    return $null
}

function Get-PlainText([Security.SecureString]$Sec) {
    $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Sec)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

function Connect-Vcfa {
    $base = $script:Conn.Base
    $wo = Get-WebOpts
    if ($UseApiToken) {
        if (-not $script:ApiTokenPlain) {
            $sec = Read-Host -AsSecureString "API token for organization '$Organization'"
            $script:ApiTokenPlain = Get-PlainText $sec
        }
        $r = Invoke-RestMethod @wo -Method Post -Uri "$base/oauth/tenant/$Organization/token" `
            -Body @{ grant_type = 'refresh_token'; refresh_token = $script:ApiTokenPlain } `
            -ContentType 'application/x-www-form-urlencoded' -Headers @{ Accept = 'application/json' }
        $script:AuthInfo = 'API token (/oauth/tenant)'
        return $r.access_token
    }
    $user = $Credential.UserName
    if ($user -notmatch "@$([regex]::Escape($Organization))$") { $user = "$user@$Organization" }
    $pass = $Credential.GetNetworkCredential().Password
    $basic = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("${user}:$pass"))
    $lastErr = $null
    $versions = @('40.0', '41.0', '39.1', '39.0')
    if ($script:Conn.CloudApiVersion) { $versions = @($script:Conn.CloudApiVersion) + $versions }
    foreach ($ver in $versions) {
        try {
            $resp = Invoke-WebRequest @wo -Method Post -Uri "$base/cloudapi/1.0.0/sessions" `
                -Headers @{ Accept = "application/json;version=$ver"; Authorization = "Basic $basic" }
            $tok = Get-Header $resp 'x-vmware-vcloud-access-token'
            if ($tok) {
                $script:AuthInfo = "cloudapi session (API version $ver) as $user"
                $script:Conn.CloudApiVersion = $ver
                return $tok
            }
        }
        catch {
            $lastErr = $_
            # 401: wrong credentials; 0: no HTTP answer at all (timeout, DNS, TLS) - other API versions will not help
            $sc = Get-StatusCode $_
            if ($sc -eq 401 -or $sc -eq 0) { break }
        }
    }
    if ($lastErr) { throw "Login failed: $(Get-ErrMsg $lastErr)" }
    throw 'Login failed: no access token returned.'
}

function Invoke-Vcfa([string]$Path) {
    $wo = Get-WebOpts
    $uri = "$($script:Conn.Base)$Path"
    # /cloudapi wants a versioned Accept header (only All Apps sections call it)
    $accept = 'application/json'
    if ($Path.StartsWith('/cloudapi/')) {
        $cv = if ($script:Conn.CloudApiVersion) { $script:Conn.CloudApiVersion } else { '40.0' }
        $accept = "application/json;version=$cv"
    }
    elseif ($Path.StartsWith('/api/')) {
        $cv = if ($script:Conn.CloudApiVersion) { $script:Conn.CloudApiVersion } else { '40.0' }
        $accept = "application/*+json;version=$cv"
    }
    for ($attempt = 0; $attempt -lt 2; $attempt++) {
        try {
            return Invoke-RestMethod @wo -Method Get -Uri $uri `
                -Headers @{ Authorization = "Bearer $($script:Conn.Token)"; Accept = $accept }
        }
        catch {
            if ($attempt -eq 0 -and (Get-StatusCode $_) -eq 401) {
                Write-Verbose 'Token expired - logging in again'
                $script:Conn.Token = Connect-Vcfa
                continue
            }
            throw
        }
    }
}

# All Apps utilization at export time, for one scope (Organization, Project or SupervisorNamespace).
# A UtilizationMetricsRequest is posted and answered with its status.stats; nothing is stored or changed.
function Get-Utilization([string]$ResourceType) {
    $wo = Get-WebOpts
    $body = [ordered]@{
        apiVersion = 'infrastructure.cci.vmware.com/v1alpha1'
        kind       = 'UtilizationMetricsRequest'
        metadata   = [ordered]@{ name = 'vcfa-ledger-utilization' }
        spec       = [ordered]@{ resourceType = $ResourceType; sortOrder = 'DESCENDING' }
    } | ConvertTo-Json -Depth 5 -Compress
    $uri = "$($script:Conn.Base)/cci/kubernetes/apis/infrastructure.cci.vmware.com/v1alpha1/utilizationmetricsrequests"
    for ($attempt = 0; $attempt -lt 2; $attempt++) {
        try {
            $r = Invoke-RestMethod @wo -Method Post -Uri $uri -ContentType 'application/json' -Body $body `
                -Headers @{ Authorization = "Bearer $($script:Conn.Token)"; Accept = 'application/json' }
            return (Get-P (Get-P $r @('status')) @('stats'))
        }
        catch {
            if ($attempt -eq 0 -and (Get-StatusCode $_) -eq 401) { $script:Conn.Token = Connect-Vcfa; continue }
            throw
        }
    }
}

# What the portal's Namespaces page shows as "used": CPU and memory per zone, storage per storage class.
# A metrics request (POST, read-only in effect) for the given supervisor namespaces.
function Get-NamespaceMetrics($Refs) {
    $wo = Get-WebOpts
    $body = [ordered]@{
        apiVersion = 'infrastructure.cci.vmware.com/v1alpha1'
        kind       = 'SupervisorNamespaceMetricsRequest'
        metadata   = [ordered]@{ name = 'vcfa-ledger-namespace-metrics' }
        spec       = [ordered]@{ supervisorNamespaceRefs = @($Refs) }
    } | ConvertTo-Json -Depth 6 -Compress
    $uri = "$($script:Conn.Base)/cci/kubernetes/apis/infrastructure.cci.vmware.com/v1alpha1/supervisornamespacemetricsrequests"
    for ($attempt = 0; $attempt -lt 2; $attempt++) {
        try {
            $r = Invoke-RestMethod @wo -Method Post -Uri $uri -ContentType 'application/json' -Body $body `
                -Headers @{ Authorization = "Bearer $($script:Conn.Token)"; Accept = 'application/json' }
            return , @(Get-P (Get-P $r @('status')) @('items'))
        }
        catch {
            if ($attempt -eq 0 -and (Get-StatusCode $_) -eq 401) { $script:Conn.Token = Connect-Vcfa; continue }
            throw
        }
    }
}

function Get-Items($R) {
    if ($null -eq $R) { return , @() }
    if ($R -is [array]) { return , $R }
    $p = $R.PSObject.Properties['content']
    if ($p) { if ($null -eq $p.Value) { return , @() } else { return , @($p.Value) } }
    # /cloudapi lists (All Apps only) carry their items in 'values'
    if ($R.PSObject.Properties['values'] -and $R.PSObject.Properties['pageCount']) {
        if ($null -eq $R.values) { return , @() } else { return , @($R.values) }
    }
    $p = $R.PSObject.Properties['documents']
    if ($p -and $p.Value) { return , @($p.Value.PSObject.Properties | ForEach-Object { $_.Value }) }
    return , @($R)
}

function Get-All([string]$Path, [int]$PageSize = 200) {
    $sep = if ($Path.Contains('?')) { '&' } else { '?' }
    $all = New-Object System.Collections.Generic.List[object]
    $iaas = $Path.StartsWith('/iaas/')
    # /cloudapi (All Apps only): pages start at 1, at most 128 per page, stop on pageCount
    if ($Path.StartsWith('/cloudapi/')) {
        for ($i = 1; $i -le 500; $i++) {
            try { $r = Invoke-Vcfa "$Path${sep}page=$i&pageSize=128" }
            catch {
                # some lists (e.g. serviceAccounts) reject the paging parameters: read them in one call
                if ($i -eq 1 -and (Get-StatusCode $_) -eq 400) {
                    foreach ($x in (Get-Items (Invoke-Vcfa $Path))) { $all.Add($x) }
                    break
                }
                throw
            }
            $batch = Get-Items $r
            foreach ($x in $batch) { $all.Add($x) }
            $pc = if ($r.PSObject.Properties['pageCount']) { [int]$r.pageCount } else { 0 }
            if ($r -is [array] -or $batch.Count -eq 0 -or $i -ge $pc) { break }
        }
        return , $all.ToArray()
    }
    for ($i = 0; $i -lt 500; $i++) {
        $q = if ($iaas) { "`$top=$PageSize&`$skip=$($i * $PageSize)" } else { "page=$i&size=$PageSize" }
        try { $r = Invoke-Vcfa "$Path$sep$q" }
        catch {
            if ($i -eq 0 -and (Get-StatusCode $_) -eq 400) {
                foreach ($x in (Get-Items (Invoke-Vcfa $Path))) { $all.Add($x) }
                break
            }
            throw
        }
        $batch = Get-Items $r
        foreach ($x in $batch) { $all.Add($x) }
        if ($r -is [array] -or $batch.Count -lt $PageSize) { break }
        if ($r.PSObject.Properties['last'] -and $r.last -eq $true) { break }
        if ($r.PSObject.Properties['totalElements'] -and $all.Count -ge [int]$r.totalElements) { break }
    }
    return , $all.ToArray()
}

function Add-Log($Section, $Endpoint, $Status, $Count, $Message) {
    $script:Log.Add([ordered]@{ section = $Section; endpoint = $Endpoint; status = $Status; count = $Count; message = $Message })
}

# Run a list call; on failure log it and return an empty list (one broken API never stops the export)
function Get-Section([string]$Section, [string]$Endpoint, [scriptblock]$Script) {
    Write-Host ('  {0,-26}' -f $Section) -NoNewline
    try {
        if ($Script) { $res = @(& $Script | ForEach-Object { $_ }) } else { $res = Get-All $Endpoint }
        Write-Host "OK ($(@($res).Count))" -ForegroundColor Green
        Add-Log $Section $Endpoint 'OK' @($res).Count ''
        return , @($res)
    }
    catch {
        $m = Get-ErrMsg $_
        # 404, or a 500 that wraps a 404 (VCFA 9 answers unknown endpoints with "No static resource ...")
        if ((Get-StatusCode $_) -eq 404 -or $m -match 'NOT_FOUND|No static resource') {
            Write-Host 'not available on this server' -ForegroundColor Gray
            Add-Log $Section $Endpoint 'NOT_AVAILABLE' 0 $m
            return , @()
        }
        Write-Host "FAILED  $m" -ForegroundColor Yellow
        Add-Log $Section $Endpoint 'FAILED' 0 $m
        return , @()
    }
}

# Download a catalog / content source icon once into icons/<iconId>.<ext>; returns the package path or $null
$script:IconPaths = @{}
function Save-Icon([string]$IconId) {
    if (-not $IconId) { return $null }
    if ($script:IconPaths.ContainsKey($IconId)) { return $script:IconPaths[$IconId] }
    $script:IconPaths[$IconId] = $null
    $wo = Get-WebOpts
    $uri = "$($script:Conn.Base)/icon/api/icons/$([uri]::EscapeDataString($IconId))"
    for ($attempt = 0; $attempt -lt 2; $attempt++) {
        try {
            $resp = Invoke-WebRequest @wo -Method Get -Uri $uri -Headers @{ Authorization = "Bearer $($script:Conn.Token)"; Accept = 'image/*' }
            $ct = "$(Get-Header $resp 'Content-Type')".ToLowerInvariant()
            $ext = switch -regex ($ct) { 'svg' { '.svg' } 'png' { '.png' } 'jpe?g' { '.jpg' } 'gif' { '.gif' } 'webp' { '.webp' } default { '.img' } }
            $bytes = $resp.RawContentStream.ToArray()
            $rel = "icons/$(ConvertTo-SafeName $IconId)$ext"
            $full = Join-Path $script:PkgDir ($rel -replace '/', [IO.Path]::DirectorySeparatorChar)
            $dir = Split-Path $full -Parent
            if (-not (Test-Path $dir)) { [void](New-Item -ItemType Directory -Path $dir -Force) }
            [IO.File]::WriteAllBytes($full, $bytes)
            $script:IconPaths[$IconId] = $rel
            return $rel
        }
        catch {
            if ($attempt -eq 0 -and (Get-StatusCode $_) -eq 401) { $script:Conn.Token = Connect-Vcfa; continue }
            if ((Get-StatusCode $_) -ne 404) { Add-Log 'Icon' "/icon/api/icons/$IconId" 'FAILED' 0 (Get-ErrMsg $_) }
            return $null
        }
    }
}

# Single GET that never throws; failures are logged against the object
function Get-Safe([string]$Section, [string]$Endpoint, [switch]$Quiet404) {
    try { return Invoke-Vcfa $Endpoint }
    catch {
        $code = Get-StatusCode $_
        if (-not ($Quiet404 -and $code -eq 404)) { Add-Log $Section $Endpoint 'FAILED' 0 (Get-ErrMsg $_) }
        return $null
    }
}

# =====================================================================================
#  Helpers - All Apps organizations (not used for VM Apps)
# =====================================================================================

# True when a GET answers 2xx with a JSON body that has $Field (a UI page answering 200 does not count).
# No re-login, nothing logged: only used to detect the organization type.
function Test-Endpoint([string]$Path, [string]$Field) {
    $wo = Get-WebOpts
    $accept = 'application/json'
    if ($Path.StartsWith('/cloudapi/')) {
        $cv = if ($script:Conn.CloudApiVersion) { $script:Conn.CloudApiVersion } else { '40.0' }
        $accept = "application/json;version=$cv"
    }
    elseif ($Path.StartsWith('/api/')) {
        $cv = if ($script:Conn.CloudApiVersion) { $script:Conn.CloudApiVersion } else { '40.0' }
        $accept = "application/*+json;version=$cv"
    }
    try {
        $r = Invoke-WebRequest @wo -Method Get -Uri "$($script:Conn.Base)$Path" `
            -Headers @{ Authorization = "Bearer $($script:Conn.Token)"; Accept = $accept }
        if ([int]$r.StatusCode -lt 200 -or [int]$r.StatusCode -ge 300) { return $false }
        if ("$(Get-Header $r 'Content-Type')" -notmatch 'json') { return $false }
        $j = $r.Content | ConvertFrom-Json
        return ($null -ne $j -and $null -ne $j.PSObject.Properties[$Field])
    }
    catch { return $false }
}

# VM Apps or All Apps. All Apps organizations publish the Cloud Consumption Interface (/cci/kubernetes)
# and the tenant region API (/cloudapi/v1/regions, /cloudapi/vcf/regions on 9.0); VM Apps organizations don't.
function Get-OrgKind {
    if ($OrgType -ne 'Auto') { return @{ Kind = $OrgType; How = 'set with -OrgType' } }
    # 1. What VCF Automation itself records: a VM Apps org is a classic tenant, an All Apps org is not
    $recKind = $null
    if ($orgRecord -and $orgRecord.PSObject.Properties['isClassicTenant'] -and $orgRecord.isClassicTenant -is [bool]) {
        $recKind = if ($orgRecord.isClassicTenant) { 'VMApps' } else { 'AllApps' }
    }
    # 2. Cross-check with the APIs: only a VM Apps org answers the admin catalog / event broker APIs,
    #    only an All Apps org answers the tenant region API. (The Cloud Consumption Interface proves
    #    nothing: VCF Automation 9.1 publishes it to VM Apps orgs too.)
    $apiKind = $null
    foreach ($p in @('/catalog/api/admin/sources?page=0&size=1', '/event-broker/api/subscriptions?page=0&size=1')) {
        if (-not $apiKind -and (Test-Endpoint $p 'content')) { $apiKind = 'VMApps' }
    }
    if (-not $apiKind) {
        foreach ($p in @('/cloudapi/v1/regions?page=1&pageSize=1', '/cloudapi/vcf/regions?page=1&pageSize=1')) {
            if (-not $apiKind -and (Test-Endpoint $p 'values')) { $apiKind = 'AllApps' }
        }
    }
    if ($recKind -and $apiKind -and $recKind -ne $apiKind) {
        throw "Cannot tell the organization type: the org record says $recKind (isClassicTenant = $($orgRecord.isClassicTenant)) but the APIs answer like $apiKind. Run again with -OrgType VMApps or -OrgType AllApps."
    }
    if ($recKind) { return @{ Kind = $recKind; How = "org record: isClassicTenant = $($orgRecord.isClassicTenant)$(if ($apiKind) { ', APIs agree' })" } }
    if ($apiKind) { return @{ Kind = $apiKind; How = $(if ($apiKind -eq 'VMApps') { 'detected: VM Apps catalog / event broker APIs answer' } else { 'detected: tenant region API answers' }) } }
    throw 'Cannot tell the organization type (no org record and no type-specific API answered; the signed-in user may lack rights). Run again with -OrgType VMApps or -OrgType AllApps.'
}

# VCF Automation 9.1 publishes the All Apps tenant APIs under /cloudapi/v1, 9.0 under /cloudapi/vcf
function Get-CloudList([string]$Name) {
    try { return , (Get-All "/cloudapi/v1/$Name") }
    catch {
        if ((Get-StatusCode $_) -eq 404) { return , (Get-All "/cloudapi/vcf/$Name") }
        throw
    }
}

# Kubernetes-style list (items + metadata.continue)
function Get-K8sList([string]$Path) {
    $all = New-Object System.Collections.Generic.List[object]
    $cont = $null
    for ($i = 0; $i -lt 1000; $i++) {
        $q = 'limit=500'
        if ($cont) { $q += '&continue=' + [uri]::EscapeDataString("$cont") }
        $r = Invoke-Vcfa ('{0}?{1}' -f $Path, $q)
        foreach ($x in @(Get-P $r @('items'))) { if ($null -ne $x) { $all.Add($x) } }
        $cont = Get-P (Get-P $r @('metadata')) @('continue')
        if (-not $cont) { break }
    }
    return , $all.ToArray()
}

# Kubernetes resources never read: credentials, auth reviews, events
$K8sSkip = '(?i)secret|token|credential|kubeconfig|^events$|reviews$|^bindings$'
# Runtime / request objects, not configuration (deployments, requests, write-only and state objects)
$K8sRuntime = '(?i)^instance|requests$|writes$|userevents$|allocationstates$|limitstates$|^clusterpolicyinsights$|^ipaddressallocations$'

# Every VMware resource the organization publishes through the Cloud Consumption Interface.
# Namespaced resources are listed cluster-wide where allowed, otherwise once per project namespace.
function Get-CciResources([string[]]$ProjectNames) {
    $out = New-Object System.Collections.Generic.List[object]
    $groups = Invoke-Vcfa '/cci/kubernetes/apis'
    foreach ($g in @(Get-P $groups @('groups'))) {
        $gname = "$(Get-P $g @('name'))"
        if ($gname -notmatch '(?i)vmware') { continue }
        # Preferred version first, then the others: a resource can live only in an older version
        # (each resource name is read once per group, from the first version that has it)
        $gvs = New-Object System.Collections.Generic.List[string]
        $pv = Get-P (Get-P $g @('preferredVersion')) @('groupVersion')
        if ($pv) { $gvs.Add("$pv") }
        foreach ($v in @(Get-P $g @('versions'))) { $x = "$(Get-P $v @('groupVersion'))"; if ($x -and -not $gvs.Contains($x)) { $gvs.Add($x) } }
        $seen = @{}
        foreach ($gv in $gvs) {
        try { $rl = Invoke-Vcfa "/cci/kubernetes/apis/$gv" }
        catch { Add-Log 'CCI' "/cci/kubernetes/apis/$gv" 'FAILED' 0 (Get-ErrMsg $_); continue }
        foreach ($res in @(Get-P $rl @('resources'))) {
            $rn = "$(Get-P $res @('name'))"
            if (-not $rn -or $rn.Contains('/') -or $rn -match $K8sSkip -or $rn -match $K8sRuntime) { continue }
            if ($seen.ContainsKey($rn)) { continue }
            $seen[$rn] = $true
            if (@(Get-P $res @('verbs')) -notcontains 'list') { continue }
            $kind = "$(Get-P $res @('kind'))"
            $wanted = $rn -match $CciCountOnly
            foreach ($k in $CciKinds) { if ($rn -match $k.Re -or $kind -match $k.Re) { $wanted = $true; break } }
            if (-not $wanted) {
                $out.Add([pscustomobject]@{ groupVersion = $gv; resource = $rn; kind = $kind; namespaced = [bool](Get-P $res @('namespaced')); items = @(); forbidden = $false; skipped = $true })
                continue
            }
            $nsd = [bool](Get-P $res @('namespaced'))
            $items = New-Object System.Collections.Generic.List[object]
            $done = $false
            # 403 here is the CCI's own (Kubernetes) access control: the account's project role does not
            # cover that resource. Not a failure: it is recorded as 'forbidden' in cciSummary.
            $forbidden = $false
            try { foreach ($x in (Get-K8sList "/cci/kubernetes/apis/$gv/$rn")) { $items.Add($x) }; $done = $true }
            catch {
                if ((Get-StatusCode $_) -eq 403) { if (-not $nsd) { $forbidden = $true } }
                elseif (-not $nsd) { Add-Log 'CCI' "/cci/kubernetes/apis/$gv/$rn" 'FAILED' 0 (Get-ErrMsg $_) }
            }
            if (-not $done -and $nsd) {
                foreach ($pn in $ProjectNames) {
                    try { foreach ($x in (Get-K8sList "/cci/kubernetes/apis/$gv/namespaces/$pn/$rn")) { $items.Add($x) } }
                    catch {
                        $sc = Get-StatusCode $_
                        if ($sc -eq 403) { $forbidden = $true }
                        elseif ($sc -ne 404) { Add-Log 'CCI' "/cci/kubernetes/apis/$gv/namespaces/$pn/$rn" 'FAILED' 0 (Get-ErrMsg $_) }
                    }
                }
            }
            $out.Add([pscustomobject]@{ groupVersion = $gv; resource = $rn; kind = $kind; namespaced = $nsd; items = $items.ToArray(); forbidden = ($forbidden -and $items.Count -eq 0) })
        }
        }
    }
    return , $out.ToArray()
}

# Property names never written to a package: credentials, tokens, private keys (endpoints like tokenEndpoint stay)
$SecretPropRe = '(?i)password|passphrase|secret|privatekey|keyandcertificate|^kubeconfig$|^(access|refresh|bearer|api|auth|id)?token$|credentials?$'

# Copy of an object without password / secret / token / private key fields (All Apps access objects)
function Remove-SecretProps($Obj, [int]$Depth = 0) {
    if ($null -eq $Obj -or $Depth -gt 40) { return $Obj }
    if ($Obj -is [string] -or $Obj -is [ValueType]) { return $Obj }
    if ($Obj -is [System.Collections.IEnumerable] -and -not ($Obj -is [System.Management.Automation.PSCustomObject])) {
        return , @($Obj | ForEach-Object { Remove-SecretProps $_ ($Depth + 1) })
    }
    $o = [ordered]@{}
    foreach ($p in $Obj.PSObject.Properties) {
        if ($p.Name -match $SecretPropRe) { continue }
        $o[$p.Name] = Remove-SecretProps $p.Value ($Depth + 1)
    }
    return [pscustomobject]$o
}

# First value under a property whose name matches $KeyRegex, searched depth-first (a name if it is an object)
function Find-Deep($Obj, [string]$KeyRegex, [int]$Depth = 0) {
    if ($null -eq $Obj -or $Depth -gt 8 -or $Obj -is [string] -or $Obj -is [ValueType]) { return $null }
    if ($Obj -is [System.Collections.IEnumerable] -and -not ($Obj -is [System.Management.Automation.PSCustomObject])) {
        foreach ($x in $Obj) { $v = Find-Deep $x $KeyRegex ($Depth + 1); if ($v) { return $v } }
        return $null
    }
    foreach ($p in $Obj.PSObject.Properties) {
        if ($p.Name -match $KeyRegex -and $null -ne $p.Value) {
            if ($p.Value -is [string] -or $p.Value -is [ValueType]) { if ("$($p.Value)") { return "$($p.Value)" } }
            else { $n = Get-P $p.Value @('name', 'id'); if ($n) { return "$n" } }
        }
    }
    foreach ($p in $Obj.PSObject.Properties) { $v = Find-Deep $p.Value $KeyRegex ($Depth + 1); if ($v) { return $v } }
    return $null
}

# =====================================================================================
#  Selection
# =====================================================================================

function ConvertFrom-RangeText([string]$Text, [int]$Max) {
    $set = New-Object System.Collections.Generic.HashSet[int]
    foreach ($part in ($Text -split ',')) {
        $p = $part.Trim()
        if ($p -match '^(\d+)\s*-\s*(\d+)$') {
            for ($n = [int]$Matches[1]; $n -le [int]$Matches[2]; $n++) { if ($n -ge 1 -and $n -le $Max) { [void]$set.Add($n) } }
        }
        elseif ($p -match '^\d+$') { $n = [int]$p; if ($n -ge 1 -and $n -le $Max) { [void]$set.Add($n) } }
    }
    return $set
}

# Windows: a checkbox list (tick what you want, no Ctrl/Shift needed). Returns $null if it can't be shown.
function Show-CheckboxPicker($Inventory) {
    try {
        Add-Type -AssemblyName System.Windows.Forms -ErrorAction Stop
        Add-Type -AssemblyName System.Drawing -ErrorAction Stop
    }
    catch { return $null }
    [System.Windows.Forms.Application]::EnableVisualStyles()

    $state = @{}
    foreach ($i in $Inventory) { $state[$i.Key] = $false }
    $script:pickerBusy = $false

    # buttons size themselves to their text (no clipping at any display scaling)
    $newButton = {
        param([string]$Text)
        $b = New-Object System.Windows.Forms.Button
        $b.Text = $Text
        $b.AutoSize = $true
        $b.AutoSizeMode = 'GrowAndShrink'
        $b.Padding = New-Object System.Windows.Forms.Padding(10, 4, 10, 4)
        $b.Margin = New-Object System.Windows.Forms.Padding(4, 2, 4, 2)
        $b.MinimumSize = New-Object System.Drawing.Size(96, 32)
        return $b
    }

    $form = New-Object System.Windows.Forms.Form
    $form.Text = 'VCFA Ledger - select objects to export'
    $form.AutoScaleMode = 'Dpi'
    $form.Font = New-Object System.Drawing.Font('Segoe UI', 9)
    $form.Size = New-Object System.Drawing.Size(1080, 680)
    $form.MinimumSize = New-Object System.Drawing.Size(760, 440)
    $form.StartPosition = 'CenterScreen'

    # top: hint, then filter + tick buttons
    $hint = New-Object System.Windows.Forms.Label
    $hint.Text = 'Tick what to export (click a row to tick it). Related objects are added automatically.'
    $hint.AutoSize = $true
    $hint.Margin = New-Object System.Windows.Forms.Padding(4, 6, 4, 6)

    $filterLabel = New-Object System.Windows.Forms.Label
    $filterLabel.Text = 'Filter:'
    $filterLabel.AutoSize = $true
    $filterLabel.Margin = New-Object System.Windows.Forms.Padding(4, 10, 2, 4)
    $filter = New-Object System.Windows.Forms.TextBox
    $filter.Width = 320
    $filter.Margin = New-Object System.Windows.Forms.Padding(4, 6, 8, 4)
    $btnAll = & $newButton 'Tick all shown'
    $btnNone = & $newButton 'Untick all shown'

    $top = New-Object System.Windows.Forms.FlowLayoutPanel
    $top.Dock = 'Top'
    $top.AutoSize = $true
    $top.AutoSizeMode = 'GrowAndShrink'
    $top.WrapContents = $true
    $top.Padding = New-Object System.Windows.Forms.Padding(6, 4, 6, 4)
    $top.Controls.Add($hint)
    $top.SetFlowBreak($hint, $true)
    $top.Controls.AddRange(@($filterLabel, $filter, $btnAll, $btnNone))

    # list: one row per object, with its type on the row
    $list = New-Object System.Windows.Forms.ListView
    $list.Dock = 'Fill'
    $list.View = 'Details'
    $list.CheckBoxes = $true
    $list.FullRowSelect = $true
    $list.MultiSelect = $false
    $list.HideSelection = $true
    $list.GridLines = $true
    [void]$list.Columns.Add('Type', 150)
    [void]$list.Columns.Add('Name', 360)
    [void]$list.Columns.Add('Project', 150)
    [void]$list.Columns.Add('Detail', 360)

    # bottom: count on the left, Export / Cancel on the right
    $count = New-Object System.Windows.Forms.Label
    $count.AutoSize = $true
    $count.Margin = New-Object System.Windows.Forms.Padding(8, 12, 4, 4)
    $ok = & $newButton 'Export'
    $ok.DialogResult = 'OK'
    $cancel = & $newButton 'Cancel'
    $cancel.DialogResult = 'Cancel'
    $buttons = New-Object System.Windows.Forms.FlowLayoutPanel
    $buttons.Dock = 'Right'
    $buttons.AutoSize = $true
    $buttons.AutoSizeMode = 'GrowAndShrink'
    $buttons.FlowDirection = 'RightToLeft'
    $buttons.WrapContents = $false
    $buttons.Padding = New-Object System.Windows.Forms.Padding(4, 6, 6, 6)
    $buttons.Controls.AddRange(@($cancel, $ok))
    $bottom = New-Object System.Windows.Forms.Panel
    $bottom.Dock = 'Bottom'
    $bottom.Height = 52
    $bottom.Controls.Add($buttons)
    $bottom.Controls.Add($count)
    $form.AcceptButton = $ok
    $form.CancelButton = $cancel

    $updateCount = {
        $n = @($state.Values | Where-Object { $_ }).Count
        $count.Text = "$n of $($Inventory.Count) selected"
        $ok.Enabled = ($n -gt 0)
    }
    $fill = {
        $script:pickerBusy = $true
        $list.BeginUpdate()
        $list.Items.Clear()
        $f = $filter.Text.Trim()
        foreach ($i in $Inventory) {
            if ($f -and "$($i.Category) $($i.Name) $($i.Project) $($i.Detail)".IndexOf($f, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
            $item = New-Object System.Windows.Forms.ListViewItem([string]$i.Category)
            [void]$item.SubItems.Add([string]$i.Name)
            [void]$item.SubItems.Add([string]$i.Project)
            [void]$item.SubItems.Add([string]$i.Detail)
            $item.Tag = $i.Key
            $item.Checked = [bool]$state[$i.Key]
            [void]$list.Items.Add($item)
        }
        $list.EndUpdate()
        $script:pickerBusy = $false
        & $updateCount
    }

    $list.Add_ItemChecked({ param($s, $e) if (-not $script:pickerBusy) { $state[[string]$e.Item.Tag] = $e.Item.Checked; & $updateCount } })
    # a click anywhere on the row ticks it (the checkbox itself already toggles on its own)
    $list.Add_MouseClick({ param($s, $e)
        $hit = $list.HitTest($e.Location)
        if ($hit.Item -and $hit.Location -ne [System.Windows.Forms.ListViewHitTestLocations]::StateImage) { $hit.Item.Checked = -not $hit.Item.Checked }
    })
    $filter.Add_TextChanged($fill)
    $btnAll.Add_Click({ foreach ($it in $list.Items) { $it.Checked = $true } })
    $btnNone.Add_Click({ foreach ($it in $list.Items) { $it.Checked = $false } })

    # dock order: the Fill control is added first so the Top / Bottom panels keep their space
    $form.Controls.Add($list)
    $form.Controls.Add($top)
    $form.Controls.Add($bottom)
    $form.Add_Shown({ $form.Activate(); $filter.Focus() })
    & $fill

    $result = $form.ShowDialog()
    $form.Dispose()
    $keys = @{}
    if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
        foreach ($k in $state.Keys) { if ($state[$k]) { $keys[$k] = $true } }
    }
    return $keys
}

function Select-Inventory($Inventory) {
    if ($PSVersionTable.PSVersion.Major -lt 6 -or $IsWindows) {
        Write-Host '  Tick the objects to export in the selection window, then click Export.' -ForegroundColor Gray
        $keys = Show-CheckboxPicker $Inventory
        if ($null -ne $keys) { return $keys }
        Write-Host '  The selection window could not be opened - using the console menu.' -ForegroundColor Yellow
    }
    $keys = @{}
    foreach ($grp in ($Inventory | Group-Object Category)) {
        Write-Host ''
        Write-Host "  $($grp.Name) ($($grp.Count))" -ForegroundColor Cyan
        $items = @($grp.Group)
        for ($i = 0; $i -lt $items.Count; $i++) {
            $extra = if ($items[$i].Project) { "  [$($items[$i].Project)]" } else { '' }
            Write-Host ('    {0,3}. {1}{2}' -f ($i + 1), $items[$i].Name, $extra)
        }
        $ans = Read-Host '  Export which? (a = all, blank = none, e.g. 1,3-5)'
        if ($ans -match '^\s*a(ll)?\s*$') { foreach ($it in $items) { $keys[$it.Key] = $true } }
        elseif ($ans.Trim()) {
            foreach ($n in (ConvertFrom-RangeText $ans $items.Count)) { $keys[$items[$n - 1].Key] = $true }
        }
    }
    return $keys
}

# -Items: 'type:name,type:name'. Returns a hashtable of inventory keys; throws on a bad entry.
function ConvertFrom-ItemSpec([string[]]$Spec) {
    $entries = New-Object System.Collections.Generic.List[string]
    foreach ($s in @($Spec)) {
        # split on commas not escaped as \, (names can contain commas)
        foreach ($part in ([regex]::Split("$s", '(?<!\\),'))) {
            $t = $part.Replace('\,', ',').Trim()
            if ($t) { $entries.Add($t) }
        }
    }
    return $entries
}

function Select-InventoryByName($Inventory, [string[]]$Spec) {
    $kinds = @($Inventory | ForEach-Object { $_.Kind } | Sort-Object -Unique)
    $keys = @{}
    $missing = New-Object System.Collections.Generic.List[string]
    $bad = New-Object System.Collections.Generic.List[string]
    foreach ($e in (ConvertFrom-ItemSpec $Spec)) {
        $ix = $e.IndexOf(':')
        if ($ix -lt 1) { $bad.Add("'$e' (expected type:name)"); continue }
        $type = $e.Substring(0, $ix).Trim(); $name = $e.Substring($ix + 1).Trim()
        if (-not $name) { $bad.Add("'$e' (no name after the colon)"); continue }
        if ($type -ne '*' -and $kinds -notcontains $type) {
            # also accept the category shown in the selection window, e.g. 'Cloud templates'
            $byCat = @($Inventory | Where-Object { $_.Category -ieq $type } | Select-Object -First 1)
            if ($byCat.Count) { $type = $byCat[0].Kind }
            else { $bad.Add("'$e' (unknown type '$type')"); continue }
        }
        # * and ? are wildcards; [ and ] are taken literally
        $wild = $name -match '[*?]'
        $pat = $name.Replace('[', '`[').Replace(']', '`]')
        $hits = @($Inventory | Where-Object {
            ($type -eq '*' -or $_.Kind -ieq $type) -and
            $(if ($wild) { $_.Name -like $pat -or $_.Id -like $pat } else { $_.Name -ieq $name -or $_.Id -ieq $name })
        })
        if ($hits.Count -eq 0) { $missing.Add($e); continue }
        foreach ($h in $hits) { $keys[$h.Key] = $true }
        $what = if ($hits.Count -eq 1) { "$($hits[0].Kind): $($hits[0].Name)" + $(if ($hits[0].Project) { "  [$($hits[0].Project)]" } else { '' }) } else { "$($hits.Count) objects" }
        Write-Host "  $e -> $what" -ForegroundColor Gray
    }
    if ($bad.Count) {
        throw ("-Items: could not read $($bad -join ', '). Use type:name, separated by commas. " +
               "Types in this organization: $($kinds -join ', ').")
    }
    if ($missing.Count) {
        Write-Host "  Not found in this organization: $($missing -join ', ')" -ForegroundColor Yellow
    }
    return $keys
}

# =====================================================================================
#  Start
# =====================================================================================

Write-Host ''
Write-Host "  $ToolName $ToolVersion" -ForegroundColor White
Write-Host '  VCF Automation 9.x - VM Apps / All Apps organization export (read-only)' -ForegroundColor Gray

if (-not $Fqdn -and $Preset.Fqdn) { $Fqdn = $Preset.Fqdn }
if (-not $Organization -and $Preset.Organization) { $Organization = $Preset.Organization }
if (-not $SkipCertificateCheck -and $Preset.SkipCertificateCheck) { $SkipCertificateCheck = $true }

if (-not $Fqdn) { $Fqdn = Read-Host 'VCF Automation FQDN (e.g. auto.vmw.lab)' }
$Fqdn = ($Fqdn -replace '^https?://', '').TrimEnd('/')
if (-not $Organization) { $Organization = Read-Host 'Organization name (VM Apps or All Apps)' }
if (-not $Fqdn -or -not $Organization) { throw 'FQDN and organization are required.' }

if (-not $PSBoundParameters.ContainsKey('SkipCertificateCheck') -and -not $Preset.SkipCertificateCheck) {
    $a = Read-Host 'Skip TLS certificate check (lab / self-signed)? [y/N]'
    if ($a -match '^\s*y') { $SkipCertificateCheck = $true }
}

if (-not $UseApiToken -and -not $Credential) {
    if ($Preset.Username -and ($Preset.Password -or $Preset.PasswordFile)) {
        if ($Preset.PasswordFile) { $sec = Get-Content $Preset.PasswordFile | ConvertTo-SecureString }
        else { $sec = ConvertTo-SecureString $Preset.Password -AsPlainText -Force }
        $Credential = New-Object System.Management.Automation.PSCredential($Preset.Username, $sec)
    }
    elseif ($CredentialDialog) {
        Write-Host '  Opening the credential dialog (it can open behind this window) ...' -ForegroundColor Gray
        $Credential = Get-Credential -Message "VCF Automation credentials for organization '$Organization' (user or user@$Organization)"
    }
    else {
        # Console prompts: Windows PowerShell 5.1's Get-Credential opens a dialog that often lands behind
        # the console (RDP, jump hosts, Windows Terminal) and looks like a hang
        Write-Host "  Credentials for organization '$Organization' (user or user@$Organization)" -ForegroundColor Gray
        $u = Read-Host '  Username'
        if (-not "$u".Trim()) { throw 'No username supplied.' }
        $sec = Read-Host -AsSecureString '  Password'
        $Credential = New-Object System.Management.Automation.PSCredential("$u".Trim(), $sec)
    }
    if (-not $Credential) { throw 'No credentials supplied.' }
}

$script:Conn = @{ Base = "https://$Fqdn"; Skip = [bool]$SkipCertificateCheck; Token = $null; CloudApiVersion = $null }
$script:Log = New-Object System.Collections.Generic.List[object]
$script:UsedPaths = @{}
$script:AuthInfo = ''

Write-Step "Checking connection to $Fqdn"
$fqdnHost = $Fqdn; $fqdnPort = 443
if ($Fqdn -match '^(.+):(\d+)$') { $fqdnHost = $Matches[1]; $fqdnPort = [int]$Matches[2] }
try { Test-VcfaReachable $fqdnHost $fqdnPort }
catch { Write-Host "  $($_.Exception.Message)" -ForegroundColor Red; exit 1 }
Initialize-Tls

Write-Step "Logging in to $Fqdn / $Organization"
Write-Host "  POST /cloudapi/1.0.0/sessions (timeout $TimeoutSec s per call) ..." -ForegroundColor Gray
try { $script:Conn.Token = Connect-Vcfa }
catch {
    $m = Get-ErrMsg $_
    if ($m -match '(?i)timed? ?out') { $m += " - the appliance or a proxy did not answer within $TimeoutSec s (try -TimeoutSec 180, or check the system proxy settings)" }
    elseif ($m -match '(?i)trust relationship|SSL/TLS|certificate') { $m += ' - answer y to the certificate question, or run with -SkipCertificateCheck' }
    Write-Host "  $m" -ForegroundColor Red
    exit 1
}
Write-Host "  OK - $($script:AuthInfo)" -ForegroundColor Green

# The organization record as VCF Automation keeps it (kept in the manifest, so the org type it carries is on file)
$orgRecord = $null
try {
    $orgList = Get-All '/cloudapi/1.0.0/orgs'
    foreach ($o in $orgList) { if ($null -ne $o -and "$($o.name)" -eq $Organization) { $orgRecord = $o; break } }
}
catch { Add-Log 'Organization' '/cloudapi/1.0.0/orgs' 'FAILED' 0 (Get-ErrMsg $_) }

try { $ok = Get-OrgKind }
catch { Write-Host "  $($_.Exception.Message)" -ForegroundColor Red; exit 1 }
$OrgKind = $ok.Kind
$IsAllApps = $OrgKind -eq 'AllApps'
$OrgLabel = if ($IsAllApps) { 'All Apps' } else { 'VM Apps' }
Write-Host "  Organization type: $OrgLabel ($($ok.How))" -ForegroundColor Green
if ($OrgType -eq 'Auto') { Write-Host "  (if that is wrong, run again with -OrgType $(if ($IsAllApps) { 'VMApps' } else { 'AllApps' }))" -ForegroundColor Gray }
if ($IncludeUtilization -and -not $IsAllApps) { Write-Host '  -IncludeUtilization applies to All Apps organizations only; ignored' -ForegroundColor Gray }

$about = Get-Safe 'about' '/iaas/api/about'
$apiVersion = Get-P $about @('latestApiVersion')

# =====================================================================================
#  1. Inventory (list calls)
# =====================================================================================

Write-Step 'Reading inventory'
$projects      = Get-Section 'Projects'            '/project-service/api/projects'
if ($projects.Count -eq 0) { $projects = Get-Section 'Projects (iaas)' '/iaas/api/projects' }
$blueprints    = Get-Section 'Cloud templates'     '/blueprint/api/blueprints'
$sources = @(); $subsAll = @(); $topics = @(); $customTypes = @(); $resActions = @()
if ($IsAllApps) {
    # All Apps has no content sources, subscriptions or custom resources (the admin APIs answer 403);
    # the catalog is read through the consumer API
    $items     = Get-Section 'Catalog items'       '/catalog/api/items'
} else {
$sources       = Get-Section 'Content sources'     '/catalog/api/admin/sources'
$items         = Get-Section 'Catalog items'       '/catalog/api/admin/items'
}
$policies      = Get-Section 'Policies'            '/policy/api/policies?expandDefinition=true'
if (-not $IsAllApps) {
$subsAll       = Get-Section 'Subscriptions'       '/event-broker/api/subscriptions'
$topics        = Get-Section 'Event topics'        '/event-broker/api/topics'
}
$abxActions    = @()
if (-not $IsAllApps) {
$abxActions    = Get-Section 'ABX actions'         '/abx/api/resources/actions'
}
$propGroups    = @()
if (-not $IsAllApps) {
# All Apps has no property groups
$propGroups    = Get-Section 'Property groups'     '/properties/api/property-groups'
}
if (-not $IsAllApps) {
$customTypes   = Get-Section 'Custom resources'    '/form-service/api/custom/resource-types'
$resActions    = Get-Section 'Resource actions'    '/form-service/api/custom/resource-actions'
}
$cloudAccounts = @(); $regions = @(); $zones = @(); $imageProfiles = @(); $flavorProfiles = @()
$netProfiles   = @(); $storProfiles = @(); $tagsRaw = @()
$fabricNets    = @()
$ipRanges      = @()
if (-not $IsAllApps) {
$cloudAccounts = Get-Section 'Cloud accounts'      '/iaas/api/cloud-accounts'
$regions       = Get-Section 'Regions'             '/iaas/api/regions'
$zones         = Get-Section 'Cloud zones'         '/iaas/api/zones'
$imageProfiles = Get-Section 'Image mappings'      '/iaas/api/image-profiles'
$flavorProfiles= Get-Section 'Flavor mappings'     '/iaas/api/flavor-profiles'
$netProfiles   = Get-Section 'Network profiles'    '/iaas/api/network-profiles'
$storProfiles  = Get-Section 'Storage profiles'    '/iaas/api/storage-profiles'
$tagsRaw       = Get-Section 'Tags'                '/iaas/api/tags'
if ($netProfiles.Count -gt 0) {
    $fabricNets = Get-Section 'Fabric networks'     '/iaas/api/fabric-networks'
    $ipRanges   = Get-Section 'Network IP ranges'   '/iaas/api/network-ip-ranges'
}
}

# Cloud Consumption Interface resources the Ledger keeps, and the Ledger kind each becomes.
# Only these are read: the CCI publishes many more (network services, policy schemas, VPN
# profiles, copies of blueprints and catalog items...) that the viewer does not use.
$CciKinds = @(
    @{ Re = '(?i)^SupervisorNamespaces?$';                 Kind = 'namespace';            Cat = 'Namespaces' }
    @{ Re = '(?i)NamespaceClass(es)?$';                    Kind = 'namespace-class';      Cat = 'Namespace classes' }
    # a namespace class's sizing (zones, CPU / memory limits and reservations, VM and storage classes)
    @{ Re = '(?i)^supervisornamespaceclassconfigs?$';      Kind = 'namespace-class-config'; Cat = 'Namespace class configs' }
    @{ Re = '(?i)^(vpcs?|virtualprivateclouds?)$';         Kind = 'vpc';                  Cat = 'VPCs' }
    @{ Re = '(?i)connectivityprofiles?$';                  Kind = 'connectivity-profile'; Cat = 'Connectivity profiles' }
    @{ Re = '(?i)transitgateways?$';                       Kind = 'transit-gateway';      Cat = 'Transit gateways' }
    @{ Re = '(?i)^ip(address)?blocks?$';                   Kind = 'ip-block';             Cat = 'IP blocks' }
    # the portal's IP Management > IP Quotas are the CCI's Limit objects (vpc.nsx.vmware.com 'limits')
    @{ Re = '(?i)^ip.*quotas?$|^limits$';                  Kind = 'ip-quota';             Cat = 'IP quotas' }
    @{ Re = '(?i)^subnets$';                               Kind = 'subnet';               Cat = 'Subnets' }
    @{ Re = '(?i)^subnetsets$';                            Kind = 'subnet-set';           Cat = 'Subnet sets' }
    @{ Re = '(?i)^firewallpolicies$';                      Kind = 'firewall-policy';      Cat = 'Distributed firewall' }
    @{ Re = '(?i)^(vpc|tgw)gatewayfirewallpolicies$|^tgwfirewallpolicies$'; Kind = 'gateway-firewall-policy'; Cat = 'Gateway firewall' }
    @{ Re = '(?i)^securityprofiles$';                      Kind = 'security-profile';     Cat = 'Security profiles' }
    # which VPCs a security profile is applied to (the portal's "VPC Applied To")
    @{ Re = '(?i)^securityprofileattachments$';            Kind = 'security-profile-attachment'; Cat = 'Security profile attachments' }
    # org-level groups are the portal's Firewall > Groups; VPC-level groups belong to one VPC (shown on its page)
    @{ Re = '(?i)^networksecuritygroups$';                 Kind = 'security-group';       Cat = 'Security groups' }
    @{ Re = '(?i)^vpcnetworksecuritygroups$';              Kind = 'vpc-security-group';   Cat = 'VPC security groups' }
    # a VPC's default SNAT IP (the portal's "Default SNAT IP" column)
    @{ Re = '(?i)^vpcipaddressallocations$';               Kind = 'vpc-ip-allocation';    Cat = 'VPC IP allocations' }
    @{ Re = '(?i)natrules$';                               Kind = 'nat-rule';             Cat = 'NAT rules' }
    @{ Re = '(?i)staticroutes$';                           Kind = 'static-route';         Cat = 'Static routes' }
    @{ Re = '(?i)^gatewayconnections$';                    Kind = 'gateway-connection';   Cat = 'Gateway connections' }
    @{ Re = '(?i)^vpcserviceprofiles$';                    Kind = 'vpc-service-profile';  Cat = 'VPC service profiles' }
    @{ Re = '(?i)^clusterpolicies$';                       Kind = 'k8s-policy';           Cat = 'Kubernetes policies' }
    @{ Re = '(?i)^projectroles$';                          Kind = 'project-role';         Cat = 'Project roles' }
    @{ Re = '(?i)^projectrolebindings$';                   Kind = 'project-role-binding'; Cat = 'Project role bindings' }
)
# also read for their count only (the Regions page says whether there are infrastructure policies)
$CciCountOnly = '(?i)^regioninfrapolicies$'

# All Apps: regions, namespaces, classes, content libraries, networking (CCI), access
$aaRegions = @(); $aaZones = @(); $aaNsSummaries = @(); $aaVmClasses = @(); $aaStorClasses = @()
$aaLibraries = @(); $aaLibItems = @(); $aaUsers = @(); $aaGroups = @(); $aaRoles = @(); $aaSvcAccts = @()
$aaIntegrations = @(); $aaSecrets = @(); $aaIdps = @()
$aaCci = @(); $aaNsClasses = @(); $aaUtil = $null
if ($IsAllApps) {
    $aaRegions     = Get-Section 'Regions'             '/cloudapi/v1/regions'               { Get-CloudList 'regions' }
    $aaZones       = Get-Section 'Zones'               '/cloudapi/v1/zones'                 { Get-CloudList 'zones' }
    $aaNsSummaries = Get-Section 'Namespaces'          '/cloudapi/v1/namespaceSummaries'    { Get-CloudList 'namespaceSummaries' }
    $aaVmClasses   = Get-Section 'VM classes'          '/cloudapi/v1/virtualMachineClasses' { Get-CloudList 'virtualMachineClasses' }
    $aaStorClasses = Get-Section 'Storage classes'     '/cloudapi/v1/storageClasses'        { Get-CloudList 'storageClasses' }
    $aaLibraries   = Get-Section 'Content libraries'   '/cloudapi/v1/contentLibraries'      { Get-CloudList 'contentLibraries' }
    $aaLibItems    = Get-Section 'Content library items' '/cloudapi/v1/contentLibraryItems' { Get-CloudList 'contentLibraryItems' }
    # Namespace classes: tried on the tenant API (the CCI lists them too, when it publishes them)
    foreach ($nc in @('/cloudapi/v1/supervisorNamespaceClasses', '/cloudapi/vcf/supervisorNamespaceClasses', '/cloudapi/v1/namespaceClasses', '/cloudapi/vcf/namespaceClasses')) {
        if (Test-Endpoint "${nc}?page=1&pageSize=1" 'values') { $aaNsClasses = Get-Section 'Namespace classes' $nc; break }
    }
    $aaUsers       = Get-Section 'Users'               '/cloudapi/1.0.0/users'
    $aaGroups      = Get-Section 'Groups'              '/cloudapi/1.0.0/groups'
    $aaRoles       = Get-Section 'Roles'               '/cloudapi/1.0.0/roles'
    $aaSvcAccts    = Get-Section 'Service accounts'    '/cloudapi/1.0.0/serviceAccounts'
    # All Apps' provisioning service requires the IaaS apiVersion on this call
    $iaasVer = if ($apiVersion) { "$apiVersion" } else { '2021-07-15' }
    $aaIntegrations = Get-Section 'Integrations'       "/iaas/api/integrations?apiVersion=$iaasVer"
    # Secrets: metadata only. The API does not return values, and anything but these fields is dropped.
    $aaSecrets     = Get-Section 'Secrets'             '/platform/api/secrets'
    # Identity providers: OIDC, LDAP and SAML settings of the organization (credentials and keys dropped)
    $aaIdps        = Get-Section 'Identity providers'  '/api/admin/org/{org}/settings/(oauth|ldap|federation)' {
        $orgs = Get-All '/cloudapi/1.0.0/orgs'
        $org = @($orgs | Where-Object { "$($_.name)" -eq $Organization }) | Select-Object -First 1
        if (-not $org) { $org = @($orgs) | Select-Object -First 1 }
        $uuid = if ($org) { ("$($org.id)" -split ':')[-1] } else { $null }
        if (-not $uuid) { throw 'Organization not visible through /cloudapi/1.0.0/orgs' }
        $names = @{ oauth = 'OpenID Connect (OIDC)'; ldap = 'LDAP'; federation = 'SAML' }
        foreach ($k in @('oauth', 'ldap', 'federation')) {
            try { $set = Invoke-Vcfa "/api/admin/org/$uuid/settings/$k" }
            catch { if ((Get-StatusCode $_) -ne 404) { Add-Log 'Identity providers' "/api/admin/org/$uuid/settings/$k" 'FAILED' 0 (Get-ErrMsg $_) }; continue }
            if ($null -eq $set) { continue }
            $enabled = Get-P $set @('enabled')
            if ($k -eq 'ldap') { $enabled = ("$(Get-P $set @('orgLdapMode'))" -notmatch '^(NONE|)$') }
            if ($k -eq 'federation') { $enabled = [bool](Get-P $set @('enabled', 'samlMetadata', 'samlSPEntityId')) -and ("$(Get-P $set @('enabled'))" -ne 'False') }
            [pscustomobject]@{ id = "idp-$k"; name = $names[$k]; protocol = $k; enabled = [bool]$enabled; settings = (Remove-SecretProps $set) }
        }
    }
    $projNamesForCci = @($projects | ForEach-Object { "$($_.name)"; "$($_.name)".ToLowerInvariant() } | Where-Object { $_ } | Select-Object -Unique)
    $aaCci         = Get-Section 'CCI resources'       '/cci/kubernetes/apis'               { Get-CciResources $projNamesForCci }
    if ($IncludeUtilization) {
        $aaUtil = [ordered]@{ capturedAt = (Get-Date).ToUniversalTime().ToString('o'); note = 'Utilization at export time (UtilizationMetricsRequest), not a live value' }
        foreach ($rt in @('Organization', 'Project', 'SupervisorNamespace')) {
            $ep = "/cci/kubernetes/apis/infrastructure.cci.vmware.com/v1alpha1/utilizationmetricsrequests ($rt)"
            Write-Host ('  {0,-25} ' -f "Utilization ($rt)") -NoNewline
            try {
                $aaUtil[$rt] = Get-Utilization $rt
                Add-Log "Utilization ($rt)" $ep 'OK' 1 ''
                Write-Host 'OK' -ForegroundColor Green
            }
            catch {
                Add-Log "Utilization ($rt)" $ep 'FAILED' 0 (Get-ErrMsg $_)
                Write-Host "FAILED  $(Get-ErrMsg $_)" -ForegroundColor Yellow
            }
        }
        # per-namespace used CPU / memory / storage, the figures the portal's Namespaces page shows
        $nsRefs = @(@($aaCci) | Where-Object { $_ -and "$($_.kind)" -eq 'SupervisorNamespace' } | ForEach-Object { @($_.items) } | Where-Object { $_ } | ForEach-Object {
            $md = Get-P $_ @('metadata')
            [ordered]@{ name = "$(Get-P $md @('name'))"; namespace = "$(Get-P $md @('namespace'))" }
        } | Where-Object { $_.name })
        # the same namespace can be listed under two API versions
        $seen = @{}; $nsRefs = @($nsRefs | Where-Object { $k = "$($_.namespace)/$($_.name)"; if ($seen[$k]) { $false } else { $seen[$k] = $true; $true } })
        if ($nsRefs.Count) {
            $ep = '/cci/kubernetes/apis/infrastructure.cci.vmware.com/v1alpha1/supervisornamespacemetricsrequests'
            Write-Host ('  {0,-25} ' -f 'Namespace metrics') -NoNewline
            try {
                $aaUtil['namespaceMetrics'] = Get-NamespaceMetrics $nsRefs
                Add-Log 'Namespace metrics' $ep 'OK' @($aaUtil['namespaceMetrics']).Count ''
                Write-Host 'OK' -ForegroundColor Green
            }
            catch {
                Add-Log 'Namespace metrics' $ep 'FAILED' 0 (Get-ErrMsg $_)
                Write-Host "FAILED  $(Get-ErrMsg $_)" -ForegroundColor Yellow
            }
        }
    }
}

# Regions and accounts by id, so infrastructure objects can be shown as "account / region"
$acctById = @{}
foreach ($a in $cloudAccounts) { if ($a.id) { $acctById["$($a.id)"] = $a } }
$regionById = @{}
foreach ($r in $regions) { if ($r.id) { $regionById["$($r.id)"] = $r } }
function Get-RegionInfo($Obj) {
    $rid = "$(Get-P $Obj @('regionId'))"
    if (-not $rid) {
        $href = "$(Get-P (Get-P (Get-P $Obj @('_links')) @('region')) @('href'))"
        if ($href -match '/regions/([^/?]+)') { $rid = $Matches[1] }
    }
    $r = if ($rid) { $regionById[$rid] } else { $null }
    $aid = "$(Get-P $r @('cloudAccountId'))"
    if (-not $aid) { $aid = "$(Get-P $Obj @('cloudAccountId'))" }
    $a = if ($aid) { $acctById[$aid] } else { $null }
    return [ordered]@{
        regionId = $rid; regionName = "$(Get-P $r @('name', 'externalRegionId'))"; externalRegionId = Get-P $r @('externalRegionId')
        cloudAccountId = $aid; cloudAccountName = "$(Get-P $a @('name'))"; cloudAccountType = Get-P $a @('cloudAccountType')
    }
}
function Get-TagNames($Obj) {
    @(@(Get-P $Obj @('tags')) | Where-Object { $_ } | ForEach-Object {
        $k = "$(Get-P $_ @('key'))"; $v = "$(Get-P $_ @('value'))"
        if ($k) { if ($v) { "${k}:$v" } else { $k } }
    })
}
# Tags: the API has no tag id, so the tag text (key:value) is its id
$tags = @($tagsRaw | ForEach-Object {
    $k = "$(Get-P $_ @('key'))"; $v = "$(Get-P $_ @('value'))"
    $n = if ($v) { "${k}:$v" } else { $k }
    if ($k) { [pscustomobject]@{ id = $n; name = $n; key = $k; value = $v } }
})

$projName = @{}
foreach ($p in $projects) { if ($p.id) { $projName["$($p.id)"] = "$($p.name)" } }
function Get-ProjName($Id) { if ($Id -and $projName.ContainsKey("$Id")) { return $projName["$Id"] } return $null }

$subs = @($subsAll | Where-Object { $IncludeSystemSubscriptions -or -not ($_.system -eq $true -or $_.type -eq 'SUBSCRIBABLE') })
$skippedSys = $subsAll.Count - $subs.Count
if ($skippedSys -gt 0) { Write-Host "  (left out $skippedSys system subscription(s); use -IncludeSystemSubscriptions to keep them)" -ForegroundColor Gray }

# Generic inventory list used for selection and dependency resolution
$inventory = New-Object System.Collections.Generic.List[object]
function Add-Inv($Category, $Kind, $Obj, $Detail) {
    $id = "$(Get-P $Obj @('id', 'name'))"
    $inventory.Add([pscustomobject]@{
        Category = $Category; Kind = $Kind; Id = $id; Name = "$(Get-P $Obj @('name', 'displayName', 'id'))"
        Project = Get-ProjName (Get-P $Obj @('projectId', 'sourceProjectId')); Detail = $Detail; Key = "$Kind|$id"; Obj = $Obj
    })
}
foreach ($o in $blueprints)  { Add-Inv 'Cloud templates'   'template'        $o "$(Get-P $o @('status'))" }
foreach ($o in $sources)     { Add-Inv 'Content sources'   'content-source'  $o "$(Get-P $o @('typeId'))" }
foreach ($o in $items)       { Add-Inv 'Catalog items'     'catalog-item'    $o "$(Get-P $o.type @('name', 'id'))" }
foreach ($o in $policies)    { Add-Inv 'Policies'          'policy'          $o "$(Get-P $o @('typeId'))" }
foreach ($o in $subs)        { Add-Inv 'Subscriptions'     'subscription'    $o "$(Get-P $o @('eventTopicId'))" }
foreach ($o in $abxActions)  { $t = if ((Get-P $o @('actionType')) -eq 'FLOW') { 'flow' } else { "$(Get-P $o @('runtime', 'runtimeName'))" }; Add-Inv 'ABX actions'       'abx-action'      $o $t }
foreach ($o in $propGroups)  { Add-Inv 'Property groups'   'property-group'  $o "$(Get-P $o @('type'))" }
foreach ($o in $customTypes) { Add-Inv 'Custom resources'  'custom-resource' $o "$(Get-P $o @('resourceType'))" }
foreach ($o in $resActions)  { Add-Inv 'Resource actions'  'resource-action' $o "$(Get-P $o @('resourceType'))" }
foreach ($o in $cloudAccounts)  { Add-Inv 'Cloud accounts'    'cloud-account'   $o "$(Get-P $o @('cloudAccountType'))" }
foreach ($o in $zones)          { $ri = Get-RegionInfo $o; Add-Inv 'Cloud zones'      'cloud-zone'      $o "$($ri.cloudAccountName) / $($ri.regionName)" }
foreach ($o in $imageProfiles)  { $ri = Get-RegionInfo $o; Add-Inv 'Image mappings'   'image-profile'   $o "$($ri.cloudAccountName) / $($ri.regionName)" }
foreach ($o in $flavorProfiles) { $ri = Get-RegionInfo $o; Add-Inv 'Flavor mappings'  'flavor-profile'  $o "$($ri.cloudAccountName) / $($ri.regionName)" }
foreach ($o in $netProfiles)    { $ri = Get-RegionInfo $o; Add-Inv 'Network profiles' 'network-profile' $o "$($ri.cloudAccountName) / $($ri.regionName)" }
foreach ($o in $storProfiles)   { $ri = Get-RegionInfo $o; Add-Inv 'Storage profiles' 'storage-profile' $o "$($ri.cloudAccountName) / $($ri.regionName)" }
foreach ($o in $tags)           { Add-Inv 'Tags'             'tag'             $o '' }

# All Apps objects. Kubernetes-style objects (CCI) have no top-level id / name, so they get their own helper.
function Add-InvX($Category, $Kind, $Obj, $Id, $Name, $ProjectName, $Detail) {
    $inventory.Add([pscustomobject]@{
        Category = $Category; Kind = $Kind; Id = "$Id"; Name = "$Name"
        Project = $ProjectName; Detail = "$Detail"; Key = "$Kind|$Id"; Obj = $Obj
    })
}
# CCI kinds kept as package objects; every other CCI kind is only counted (cciSummary in the manifest)
$cciSummary = New-Object System.Collections.Generic.List[object]
if ($IsAllApps) {
    foreach ($o in $projects) { Add-Inv 'Projects' 'project' $o "$(Get-P $o @('description'))" }
    foreach ($o in $aaRegions) { Add-InvX 'Regions' 'region' $o (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $null "$(Get-P $o @('status'))" }
    foreach ($o in $aaZones) {
        $rn = Find-Deep $o '(?i)^region(Ref|Name)?$'
        Add-InvX 'Zones' 'zone' $o (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $null "$rn"
    }
    foreach ($o in $aaVmClasses) {
        $cpu = Find-Deep $o '(?i)^cpu(Count)?$'; $mem = Find-Deep $o '(?i)^mem(ory)?(MB|MiB|GB)?$'
        $d = (@($(if ($cpu) { "$cpu vCPU" }), $(if ($mem) { "$mem memory" })) | Where-Object { $_ }) -join ', '
        Add-InvX 'VM classes' 'vm-class' $o (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $null $d
    }
    foreach ($o in $aaStorClasses) { Add-InvX 'Storage classes' 'storage-class' $o (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $null "$(Find-Deep $o '(?i)^region(Ref|Name)?$')" }
    foreach ($o in $aaLibraries) { Add-InvX 'Content libraries' 'content-library' $o (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $null "$(Get-P $o @('libraryType', 'type'))" }
    foreach ($o in $aaLibItems) {
        $ln = Find-Deep $o '(?i)^contentLibrary(Ref|Name)?$'
        Add-InvX 'VM images' 'content-library-item' $o (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $null (@($ln, (Get-P $o @('itemType', 'type'))) -join ' / ').Trim(' /')
    }
    $cciNsNames = @{}
    foreach ($grp in $aaCci) {
        $map = $null
        foreach ($k in $CciKinds) { if ("$($grp.kind)" -match $k.Re -or "$($grp.resource)" -match $k.Re) { $map = $k; break } }
        if ($grp.PSObject.Properties['skipped'] -and $grp.skipped) {
            # not read: the viewer does not use it (count unknown, so none is given)
            $cciSummary.Add([ordered]@{ groupVersion = $grp.groupVersion; resource = $grp.resource; kind = $grp.kind; count = $null; exported = $false; forbidden = $false; notRead = $true })
            continue
        }
        $cciSummary.Add([ordered]@{ groupVersion = $grp.groupVersion; resource = $grp.resource; kind = $grp.kind; count = @($grp.items).Count; exported = [bool]$map; forbidden = [bool]$grp.forbidden })
        if (-not $map) { continue }
        foreach ($o in @($grp.items)) {
            $md = Get-P $o @('metadata')
            $nm = "$(Get-P $md @('name'))"; $ns = "$(Get-P $md @('namespace'))"
            $id = "$(Get-P $md @('uid'))"; if (-not $id) { $id = if ($ns) { "$ns/$nm" } else { $nm } }
            $d = switch ($map.Kind) {
                'namespace' { (@((Find-Deep $o '(?i)class(Name|Ref)?$'), (Find-Deep $o '(?i)^region(Name|Ref)?$')) | Where-Object { $_ }) -join ' / ' }
                'vpc'       { "$(Find-Deep $o '(?i)connectivityProfile(Name|Ref)?$')" }
                'ip-block'  { "$(Find-Deep $o '(?i)cidrs?$')" }
                default     { "$($grp.kind)" }
            }
            if ($map.Kind -eq 'namespace') { $cciNsNames[$nm] = $true }
            Add-InvX $map.Cat $map.Kind $o $id $nm $(if ($ns) { $ns } else { $null }) $d
        }
    }
    if (-not @($inventory | Where-Object { $_.Kind -eq 'namespace-class' }).Count) {
        foreach ($o in $aaNsClasses) { Add-InvX 'Namespace classes' 'namespace-class' $o (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $null "$(Get-P $o @('description'))" }
    }
    # Namespaces from the tenant API when the CCI did not list any
    foreach ($o in $aaNsSummaries) {
        $nm = "$(Get-P $o @('name'))"
        if ($nm -and -not $cciNsNames.ContainsKey($nm)) {
            Add-InvX 'Namespaces' 'namespace' $o (Get-P $o @('id', 'name')) $nm (Find-Deep $o '(?i)^project(Ref|Name)?$') "$(Find-Deep $o '(?i)^region(Ref|Name)?$')"
        }
    }
    foreach ($o in $aaUsers)    { Add-InvX 'Users' 'user' (Remove-SecretProps $o) (Get-P $o @('id', 'username')) (Get-P $o @('username', 'name', 'id')) $null "$(@(@(Get-P $o @('roleEntityRefs')) | ForEach-Object { Get-P $_ @('name') }) -join ', ')" }
    foreach ($o in $aaGroups)   { Add-InvX 'Groups' 'group' (Remove-SecretProps $o) (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $null "$(Get-P $o @('providerType'))" }
    foreach ($o in $aaRoles)    { Add-InvX 'Roles' 'role' $o (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $null "$(Get-P $o @('description'))" }
    foreach ($o in $aaSvcAccts) { Add-InvX 'Service accounts' 'service-account' (Remove-SecretProps $o) (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $null "$(Get-P $o @('status'))" }
    foreach ($o in $aaIntegrations) {
        $ep = Find-Deep (Get-P $o @('integrationProperties')) '(?i)^(hostName|url|endpoint|address|server)$'
        Add-InvX 'Integrations' 'integration' (Remove-SecretProps $o) (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $null (@((Get-P $o @('integrationType')), $ep) | Where-Object { $_ }) -join ' / '
    }
    foreach ($o in $aaSecrets) {
        $keep = [ordered]@{}
        foreach ($f in @('id', 'name', 'description', 'projectId', 'orgId', 'orgScoped', 'projectIds', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy')) {
            if ($o.PSObject.Properties[$f]) { $keep[$f] = $o.$f }
        }
        $scope = if ((Get-P $o @('orgScoped')) -eq $true) { 'Organization' } else { Get-ProjName (Get-P $o @('projectId')) }
        Add-InvX 'Secrets' 'secret' ([pscustomobject]$keep) (Get-P $o @('id', 'name')) (Get-P $o @('name', 'id')) $(if ((Get-P $o @('orgScoped')) -eq $true) { $null } else { Get-ProjName (Get-P $o @('projectId')) }) "$scope"
    }
    foreach ($o in $aaIdps) { Add-InvX 'Identity providers' 'identity-provider' $o $o.id $o.name $null $(if ($o.enabled) { 'Enabled' } else { 'Not configured' }) }
}

# =====================================================================================
#  2. Selection + dependency resolution
# =====================================================================================

$byKey = @{}
foreach ($i in $inventory) { $byKey[$i.Key] = $i }

if ($ItemSpec.Count) { $Select = $true }
if ($ItemSpec.Count) {
    Write-Step 'Select objects (-Items)'
    try { $selected = Select-InventoryByName $inventory $ItemSpec }
    catch { Write-Host "  $($_.Exception.Message)" -ForegroundColor Red; exit 1 }
    if ($selected.Count -eq 0) { Write-Host '  Nothing matched -Items - exiting.' -ForegroundColor Yellow; return }
}
elseif ($Select) {
    Write-Step 'Select objects'
    $selected = Select-Inventory $inventory
    if ($selected.Count -eq 0) { Write-Host '  Nothing selected - exiting.' -ForegroundColor Yellow; return }
}
else {
    $selected = @{}
    foreach ($i in $inventory) { $selected[$i.Key] = $true }
}
$userPicked = @{}
foreach ($k in $selected.Keys) { $userPicked[$k] = $true }

# Links: from -> to, found by scanning each object's JSON for ids / names of other objects
$links = New-Object System.Collections.Generic.List[object]
$linkSeen = @{}
function Add-Link($From, $To, $Rel) {
    $k = "$From>$To"
    if ($linkSeen.ContainsKey($k)) { return }
    $linkSeen[$k] = $true
    $links.Add([ordered]@{ from = $From; to = $To; rel = $Rel })
}

$idTargets = @($inventory | Where-Object { $_.Kind -in @('abx-action', 'template', 'custom-resource', 'content-source', 'catalog-item') -and $_.Id.Length -ge 8 })
$pgByName = @{}
foreach ($i in ($inventory | Where-Object Kind -eq 'property-group')) { $pgByName[$i.Name] = $i }
$crByType = @{}
foreach ($i in ($inventory | Where-Object Kind -eq 'custom-resource')) { $t = Get-P $i.Obj @('resourceType'); if ($t) { $crByType["$t"] = $i } }
# mapping name -> profiles that define it (one profile per region)
function Get-MappingNames($Obj, [string]$Prop) {
    $m = Get-P (Get-P $Obj @($Prop)) @('mapping')
    if ($m) { return @($m.PSObject.Properties | ForEach-Object { $_.Name }) }
    return @()
}
$imgByName = @{}; $flvByName = @{}
foreach ($i in ($inventory | Where-Object Kind -eq 'image-profile')) { foreach ($n in (Get-MappingNames $i.Obj 'imageMappings')) { if (-not $imgByName.ContainsKey($n)) { $imgByName[$n] = @() }; $imgByName[$n] += $i } }
foreach ($i in ($inventory | Where-Object Kind -eq 'flavor-profile')) { foreach ($n in (Get-MappingNames $i.Obj 'flavorMappings')) { if (-not $flvByName.ContainsKey($n)) { $flvByName[$n] = @() }; $flvByName[$n] += $i } }
$tagByName = @{}
foreach ($i in ($inventory | Where-Object Kind -eq 'tag')) { $tagByName[$i.Name] = $i }

function Resolve-Links($Inv, [string]$Text) {
    foreach ($t in $idTargets) {
        if ($t.Key -ne $Inv.Key -and $Text.Contains($t.Id)) {
            $rel = switch ($t.Kind) { 'template' { 'uses-template' } 'custom-resource' { 'uses-custom-resource' } 'content-source' { 'applies-to' } 'catalog-item' { 'applies-to' } default { 'runs' } }
            Add-Link $Inv.Key $t.Key $rel
        }
    }
    foreach ($m in [regex]::Matches($Text, 'propertyGroups\.([A-Za-z0-9_\-]+)')) {
        $n = $m.Groups[1].Value
        if ($pgByName.ContainsKey($n)) { Add-Link $Inv.Key $pgByName[$n].Key 'uses-property-group' }
    }
    foreach ($m in [regex]::Matches($Text, '(Custom\.[A-Za-z0-9_\.\-]+)')) {
        $n = $m.Groups[1].Value.TrimEnd('.')
        if ($crByType.ContainsKey($n) -and $crByType[$n].Key -ne $Inv.Key) { Add-Link $Inv.Key $crByType[$n].Key 'uses-custom-resource' }
    }
    if ($Inv.Kind -eq 'template') {
        foreach ($m in [regex]::Matches($Text, '(?m)^\s*image:\s*[''"]?([^''"\s#]+)')) {
            $n = $m.Groups[1].Value
            if ($imgByName.ContainsKey($n)) { foreach ($t in $imgByName[$n]) { Add-Link $Inv.Key $t.Key 'uses-image-mapping' } }
        }
        foreach ($m in [regex]::Matches($Text, '(?m)^\s*flavor:\s*[''"]?([^''"\s#]+)')) {
            $n = $m.Groups[1].Value
            if ($flvByName.ContainsKey($n)) { foreach ($t in $flvByName[$n]) { Add-Link $Inv.Key $t.Key 'uses-flavor-mapping' } }
        }
        # tag constraints, e.g.  - tag: 'env:dev'
        foreach ($m in [regex]::Matches($Text, 'tag:\s*[''"]?!?([^''"\s,}\]#]+)')) {
            $n = $m.Groups[1].Value -replace ':(hard|soft)$', ''
            if ($tagByName.ContainsKey($n)) { Add-Link $Inv.Key $tagByName[$n].Key 'needs-tag' }
        }
    }
    if ($IsAllApps -and $Inv.Kind -eq 'template') { Resolve-AllAppsTemplateLinks $Inv $Text }
}

# All Apps: a template names VM classes, storage classes, images and namespace classes by value in its YAML
function Resolve-AllAppsTemplateLinks($Inv, [string]$Text) {
    foreach ($t in $aaNameTargets) {
        if ($t.Name.Length -lt 3) { continue }
        $re = '(?m)(:|-)\s*[''"]?' + [regex]::Escape($t.Name) + '[''"]?\s*(#.*)?$'
        if ([regex]::IsMatch($Text, $re)) {
            $rel = switch ($t.Kind) { 'vm-class' { 'uses-vm-class' } 'storage-class' { 'uses-storage-class' } 'content-library-item' { 'uses-image' } default { 'uses-namespace-class' } }
            Add-Link $Inv.Key $t.Key $rel
        }
    }
}
$aaNameTargets = @($inventory | Where-Object { $_.Kind -in @('vm-class', 'storage-class', 'content-library-item', 'namespace-class') -and $_.Name })

# All Apps infrastructure links
if ($IsAllApps) {
    $aaIndex = @{}
    foreach ($i in $inventory) {
        if ($i.Kind -in @('region', 'zone', 'namespace-class', 'vpc', 'connectivity-profile', 'transit-gateway', 'content-library', 'project', 'vm-class', 'storage-class')) {
            $aaIndex["$($i.Kind)|$($i.Id)"] = $i; $aaIndex["$($i.Kind)|$($i.Name)"] = $i
        }
    }
    function Add-AaLink($Inv, $ToKind, $Value, $Rel) {
        if (-not $Value) { return }
        $t = $aaIndex["$ToKind|$Value"]
        if ($t -and $t.Key -ne $Inv.Key) { Add-Link $Inv.Key $t.Key $Rel }
    }
    foreach ($i in $inventory) {
        switch ($i.Kind) {
            'zone' { Add-AaLink $i 'region' (Find-Deep $i.Obj '(?i)^region(Ref|Name|Id)?$') 'in-region' }
            'storage-class' { Add-AaLink $i 'region' (Find-Deep $i.Obj '(?i)^region(Ref|Name|Id)?$') 'in-region' }
            'content-library-item' { Add-AaLink $i 'content-library' (Find-Deep $i.Obj '(?i)^contentLibrary(Ref|Name|Id)?$') 'in-library' }
            'namespace' {
                Add-AaLink $i 'region' (Find-Deep $i.Obj '(?i)^region(Name|Ref)?$') 'in-region'
                Add-AaLink $i 'namespace-class' (Find-Deep $i.Obj '(?i)class(Name|Ref)?$') 'uses-namespace-class'
                Add-AaLink $i 'vpc' (Find-Deep $i.Obj '(?i)^vpc(Name|Ref)?$') 'uses-vpc'
                $pn = if ($i.Project) { $i.Project } else { Find-Deep $i.Obj '(?i)^project(Ref|Name)?$' }
                Add-AaLink $i 'project' $pn 'in-project'
            }
            'vpc' {
                Add-AaLink $i 'connectivity-profile' (Find-Deep $i.Obj '(?i)connectivityProfile(Name|Ref)?$') 'uses-connectivity-profile'
                Add-AaLink $i 'transit-gateway' (Find-Deep $i.Obj '(?i)^transitGateway(Name|Ref)?$') 'uses-transit-gateway'
                Add-AaLink $i 'region' (Find-Deep $i.Obj '(?i)^region(Name|Ref)?$') 'in-region'
            }
            'vpc-security-group' { Add-AaLink $i 'vpc' (Find-Deep $i.Obj '(?i)^vpc(Name|Ref)?$') 'in-vpc' }
            'namespace-class-config' {
                # the class it sizes: only an explicit class reference or owner (no matching by name)
                $cn = Find-Deep (Get-P $i.Obj @('spec')) '(?i)namespaceClass(Name|Ref)?$'
                if (-not $cn) {
                    $own = @(Get-P (Get-P $i.Obj @('metadata')) @('ownerReferences')) | Where-Object { $_ -and "$(Get-P $_ @('kind'))" -match '(?i)NamespaceClass$' } | Select-Object -First 1
                    if ($own) { $cn = "$(Get-P $own @('name'))" }
                }
                $cls = if ($cn) { $aaIndex["namespace-class|$cn"] } else { $null }
                if ($cls) {
                    Add-Link $cls.Key $i.Key 'sized-by'
                    # VM and storage classes the config offers count for the class too
                    $json = ConvertTo-Json -InputObject $i.Obj -Depth 30 -Compress
                    foreach ($t in @($inventory | Where-Object { $_.Kind -in @('vm-class', 'storage-class', 'content-library') -and $_.Name.Length -ge 2 })) {
                        if ($json.Contains('"' + $t.Name + '"')) {
                            $rel = switch ($t.Kind) { 'vm-class' { 'offers-vm-class' } 'storage-class' { 'offers-storage-class' } default { 'offers-content-library' } }
                            Add-Link $cls.Key $t.Key $rel
                        }
                    }
                }
            }
            'connectivity-profile' { Add-AaLink $i 'transit-gateway' (Find-Deep $i.Obj '(?i)^transitGateway(Name|Ref)?$') 'uses-transit-gateway' }
            'namespace-class' {
                # VM classes, storage classes and content libraries a namespace class offers, by exact name in its JSON
                $json = ConvertTo-Json -InputObject $i.Obj -Depth 30 -Compress
                foreach ($t in @($inventory | Where-Object { $_.Kind -in @('vm-class', 'storage-class', 'content-library') -and $_.Name.Length -ge 2 })) {
                    if ($json.Contains('"' + $t.Name + '"')) {
                        $rel = switch ($t.Kind) { 'vm-class' { 'offers-vm-class' } 'storage-class' { 'offers-storage-class' } default { 'offers-content-library' } }
                        Add-Link $i.Key $t.Key $rel
                    }
                }
            }
        }
    }
}

# Infrastructure: account, tags
foreach ($i in $inventory) {
    if ($i.Kind -in @('cloud-zone', 'image-profile', 'flavor-profile', 'network-profile', 'storage-profile')) {
        $ri = Get-RegionInfo $i.Obj
        if ($ri.cloudAccountId -and $byKey.ContainsKey("cloud-account|$($ri.cloudAccountId)")) { Add-Link $i.Key "cloud-account|$($ri.cloudAccountId)" 'in-account' }
    }
    if ($i.Kind -in @('cloud-account', 'cloud-zone', 'network-profile', 'storage-profile')) {
        foreach ($tn in (Get-TagNames $i.Obj)) { if ($tagByName.ContainsKey($tn)) { Add-Link $i.Key $tagByName[$tn].Key 'has-tag' } }
    }
}

# Catalog item -> template: 9.x items point at the template in externalId (/blueprint/api/blueprints/<id>)
foreach ($i in ($inventory | Where-Object Kind -eq 'catalog-item')) {
    $bpId = $i.Id
    $ext = "$(Get-P $i.Obj @('externalId'))"
    if ($ext -match '/blueprint/api/blueprints/([^/?]+)') { $bpId = $Matches[1] }
    $bpKey = "template|$bpId"
    if ($byKey.ContainsKey($bpKey)) { Add-Link $i.Key $bpKey 'publishes' }
    $srcId = Get-P $i.Obj @('sourceId')
    if ($srcId -and $byKey.ContainsKey("content-source|$srcId")) { Add-Link $i.Key "content-source|$srcId" 'from-source' }
}
# Scan list objects that already carry their full definition
foreach ($i in $inventory) {
    if ($i.Kind -in @('subscription', 'policy', 'resource-action', 'custom-resource', 'catalog-item')) {
        Resolve-Links $i (ConvertTo-Json -InputObject $i.Obj -Depth 30 -Compress)
    }
}

# =====================================================================================
#  3. Detail calls for selected objects (templates need their content before linking)
# =====================================================================================

Write-Step 'Reading details'
$details = @{}
$tplVersions = @{}

# Pull in related objects of the current selection until nothing new is added
function Expand-Selection {
    $changed = $true
    while ($changed) {
        $changed = $false
        foreach ($l in $links.ToArray()) {
            if ($selected.ContainsKey($l.from) -and -not $selected.ContainsKey($l.to) -and $l.rel -notin @('from-source', 'applies-to', 'has-tag', 'needs-tag', 'in-account', 'in-project')) {
                $selected[$l.to] = $true; $changed = $true
            }
        }
    }
}
Expand-Selection

$pass = 0
do {
    $pass++
    $before = $selected.Count
    foreach ($i in @($inventory | Where-Object { $selected.ContainsKey($_.Key) -and -not $details.ContainsKey($_.Key) })) {
        switch ($i.Kind) {
            'template' {
                Write-Host "  template   $($i.Name)"
                $d = Get-Safe 'Cloud template' "/blueprint/api/blueprints/$($i.Id)"
                if (-not $d) { $d = $i.Obj }
                $details[$i.Key] = $d
                $vers = @()
                if (-not $SkipTemplateVersions) {
                    try { $vers = Get-All "/blueprint/api/blueprints/$($i.Id)/versions" } catch { Add-Log 'Template versions' $i.Name 'FAILED' 0 (Get-ErrMsg $_) }
                    $full = New-Object System.Collections.Generic.List[object]
                    foreach ($v in $vers) {
                        $vid = Get-P $v @('version', 'id')
                        $vd = $null
                        if (-not (Get-P $v @('content'))) { $vd = Get-Safe 'Template version' "/blueprint/api/blueprints/$($i.Id)/versions/$([uri]::EscapeDataString("$vid"))" }
                        if ($vd) { $full.Add($vd) } else { $full.Add($v) }
                    }
                    $vers = $full.ToArray()
                }
                $tplVersions[$i.Key] = $vers
                $txt = "$(Get-P $d @('content'))"
                foreach ($v in $vers) { $txt += "`n$(Get-P $v @('content'))" }
                Resolve-Links $i $txt
            }
            'abx-action' {
                Write-Host "  abx        $($i.Name)"
                $pid0 = Get-P $i.Obj @('projectId')
                $q = if ($pid0) { "?projectId=$pid0" } else { '' }
                $d = Get-Safe 'ABX action' "/abx/api/resources/actions/$($i.Id)$q"
                if (-not $d) { $d = $i.Obj }
                $details[$i.Key] = $d
                # Action flows are ABX actions with actionType FLOW; their definition names the actions they run
                if ((Get-P $d @('actionType')) -eq 'FLOW') { Resolve-Links $i (ConvertTo-Json -InputObject $d -Depth 30 -Compress) }
            }
            'catalog-item' {
                Write-Host "  catalog    $($i.Name)"
                $d = Get-Safe 'Catalog item' $(if ($IsAllApps) { "/catalog/api/items/$($i.Id)" } else { "/catalog/api/admin/items/$($i.Id)" })
                if (-not $d) { $d = $i.Obj }
                $typeId = Get-P $d.type @('id')
                $form = $null
                $formId = Get-P $d @('formId')
                if ($formId) { $form = Get-Safe 'Custom form' "/form-service/api/forms/$formId" -Quiet404 }
                if (-not $form -and $typeId) {
                    $form = Get-Safe 'Custom form' ("/form-service/api/forms/fetchBySourceAndType?formType=requestForm&sourceType=$([uri]::EscapeDataString($typeId))&sourceId=$($i.Id)") -Quiet404
                }
                $details[$i.Key] = [pscustomobject]@{ item = $d; form = $form }
            }
            default { $details[$i.Key] = $i.Obj }
        }
    }
    Expand-Selection
} while ($selected.Count -gt $before -and $pass -lt 10)

# =====================================================================================
#  4. Write package folder
# =====================================================================================

$stamp = Get-Date -Format 'yyyyMMdd'
if (-not $OutputPath) { $OutputPath = (Get-Location).Path }
# Resolve to a full path: .NET file calls in Windows PowerShell do not follow the PowerShell location
$OutputPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputPath)
$orgDir = Join-Path $OutputPath "$OrgLabel - $(ConvertTo-SafeName $Organization)"
if (-not (Test-Path $orgDir)) { [void](New-Item -ItemType Directory -Path $orgDir -Force) }
$baseName = "$(ConvertTo-SafeName $Organization)_$stamp"
$name = $baseName; $n = 1
while ((Test-Path (Join-Path $orgDir $name)) -or (Test-Path (Join-Path $orgDir "$name.vcfapkg"))) { $n++; $name = "${baseName}_$n" }
$script:PkgDir = Join-Path $orgDir $name
[void](New-Item -ItemType Directory -Path $script:PkgDir -Force)

Write-Step "Writing package $name"
$objects = New-Object System.Collections.Generic.List[object]
$pathByKey = @{}
$script:UsedFabricNets = @{}

$abxExt = @{ python = '.py'; nodejs = '.js'; powershell = '.ps1' }
$AllAppsFolders = @{
    'project' = 'projects'; 'region' = 'infrastructure/regions'; 'zone' = 'infrastructure/zones'
    'vm-class' = 'infrastructure/vm-classes'; 'storage-class' = 'infrastructure/storage-classes'
    'content-library' = 'content-libraries'; 'content-library-item' = 'content-libraries/items'
    'namespace' = 'namespaces'; 'namespace-class' = 'namespace-classes'; 'namespace-class-config' = 'namespace-classes/configs'
    'vpc' = 'networking/vpcs'; 'connectivity-profile' = 'networking/connectivity-profiles'
    'transit-gateway' = 'networking/transit-gateways'; 'ip-block' = 'networking/ip-blocks'; 'ip-quota' = 'networking/ip-quotas'
    'user' = 'access/users'; 'group' = 'access/groups'; 'role' = 'access/roles'; 'service-account' = 'access/service-accounts'
    'subnet' = 'networking/subnets'; 'subnet-set' = 'networking/subnet-sets'
    'firewall-policy' = 'firewall/distributed'; 'gateway-firewall-policy' = 'firewall/gateway'
    'security-profile' = 'firewall/security-profiles'; 'security-group' = 'firewall/groups'
    'security-profile-attachment' = 'firewall/security-profile-attachments'; 'vpc-security-group' = 'firewall/vpc-groups'; 'vpc-ip-allocation' = 'networking/vpc-ip-allocations'
    'nat-rule' = 'networking/nat-rules'; 'static-route' = 'networking/static-routes'
    'gateway-connection' = 'networking/gateway-connections'; 'vpc-service-profile' = 'networking/vpc-service-profiles'
    'network-limit' = 'networking/limits'; 'k8s-policy' = 'policies/kubernetes'
    'project-role' = 'access/project-roles'; 'project-role-binding' = 'access/project-role-bindings'
    'integration' = 'connections/integrations'; 'identity-provider' = 'connections/identity-providers'; 'secret' = 'secrets'
}
$runtimeKeyFn = { param($r) $x = "$r".ToLowerInvariant(); foreach ($k in $abxExt.Keys) { if ($x.StartsWith($k)) { return $k } }; return $null }

foreach ($i in @($inventory | Where-Object { $selected.ContainsKey($_.Key) })) {
    $d = $details[$i.Key]; if (-not $d) { $d = $i.Obj }
    $files = New-Object System.Collections.Generic.List[string]
    $meta = [ordered]@{}
    switch ($i.Kind) {
        'template' {
            $dir = Get-ObjPath 'templates' $i.Name $i.Id ''
            $content = Get-P $d @('content')
            $copy = $d | Select-Object * -ExcludeProperty content
            Save-Json "$dir/template.json" $copy; $files.Add("$dir/template.json")
            if ($content) { Save-Text "$dir/content.yaml" "$content"; $files.Add("$dir/content.yaml") }
            $vlist = New-Object System.Collections.Generic.List[object]
            foreach ($v in @($tplVersions[$i.Key])) {
                $vid = "$(Get-P $v @('version', 'id'))"
                if (-not $vid) { continue }
                $vn = ConvertTo-SafeName $vid
                $vc = Get-P $v @('content')
                $vmeta = $v | Select-Object * -ExcludeProperty content
                Save-Json "$dir/versions/$vn.json" $vmeta; $files.Add("$dir/versions/$vn.json")
                if ($vc) { Save-Text "$dir/versions/$vn.yaml" "$vc"; $files.Add("$dir/versions/$vn.yaml") }
                $vlist.Add([ordered]@{ version = $vid; status = Get-P $v @('status'); released = (Get-P $v @('status')) -eq 'RELEASED' })
            }
            $meta.versions = $vlist.ToArray()
            $meta.requestScopeOrg = Get-P $d @('requestScopeOrg')
            $mainPath = "$dir/template.json"
        }
        'catalog-item' {
            $mainPath = Get-ObjPath 'catalog/items' $i.Name $i.Id '.json'
            Save-Json $mainPath $d.item; $files.Add($mainPath)
            if ($d.form) {
                $fp = $mainPath -replace '\.json$', '.form.json'
                Save-Json $fp $d.form; $files.Add($fp)
                $meta.hasCustomForm = $true
                # ON = requesters see the custom form; OFF = it is saved but the default form is shown
                $meta.formStatus = Get-P $d.form @('status')
            }
            $meta.type = Get-P $d.item.type @('id')
            $meta.typeName = Get-P $d.item.type @('name')
            # vRO workflow items (com.vmw.vro.workflow) name the workflow they run in externalId
            $ext = "$(Get-P $d.item @('externalId'))"
            if ("$($meta.type)" -match 'vro' -and $ext -and $ext -notmatch '/') { Add-Link $i.Key "vro-workflow|$ext" 'runs' }
            $ip = Save-Icon "$(Get-P $d.item @('iconId'))"
            if ($ip) { $meta.icon = $ip; $files.Add($ip) }
            $meta.projects = @(@(Get-P $d.item @('projectIds', 'sourceProjectId')) | ForEach-Object { Get-ProjName $_ } | Where-Object { $_ })
        }
        'content-source' {
            $mainPath = Get-ObjPath 'catalog/sources' $i.Name $i.Id '.json'
            Save-Json $mainPath $d; $files.Add($mainPath)
            $meta.typeId = Get-P $d @('typeId')
            $ip = Save-Icon "$(Get-P $d @('iconId'))"
            if ($ip) { $meta.icon = $ip; $files.Add($ip) }
            # vRO content sources list the workflows they import under config.workflows[].id
            if ("$($meta.typeId)" -match 'vro') {
                foreach ($w in @(Get-P (Get-P $d @('config')) @('workflows'))) {
                    $wid = "$(Get-P $w @('id'))"
                    if ($wid) { Add-Link $i.Key "vro-workflow|$wid" 'imports' }
                }
            }
        }
        'policy' {
            $t = "$(Get-P $d @('typeId'))" -replace '^com\.vmware\.policy\.', ''
            if (-not $t) { $t = 'other' }
            $mainPath = Get-ObjPath "policies/$(ConvertTo-SafeName $t)" $i.Name $i.Id '.json'
            Save-Json $mainPath $d; $files.Add($mainPath)
            $meta.typeId = Get-P $d @('typeId'); $meta.enforcementType = Get-P $d @('enforcementType')
        }
        'subscription' {
            $mainPath = Get-ObjPath 'subscriptions' $i.Name $i.Id '.json'
            Save-Json $mainPath $d; $files.Add($mainPath)
            $meta.eventTopicId = Get-P $d @('eventTopicId')
            $meta.blocking = Get-P $d @('blocking'); $meta.priority = Get-P $d @('priority'); $meta.timeout = Get-P $d @('timeout')
            $meta.disabled = Get-P $d @('disabled')
            $meta.criteria = Get-P $d @('criteria')
            $meta.runnableType = Get-P $d @('runnableType'); $meta.runnableId = Get-P $d @('runnableId')
            $meta.recoverRunnableType = Get-P $d @('recoverRunnableType'); $meta.recoverRunnableId = Get-P $d @('recoverRunnableId')
            if ($meta.runnableType -match 'vro' -and $meta.runnableId) { Add-Link $i.Key "vro-workflow|$($meta.runnableId)" 'runs' }
            if ($meta.recoverRunnableType -match 'vro' -and $meta.recoverRunnableId) { Add-Link $i.Key "vro-workflow|$($meta.recoverRunnableId)" 'recovers-with' }
            $meta.projects = @(@(Get-P $d @('constraints')) | ForEach-Object { @(Get-P $_ @('projectId')) } | ForEach-Object { Get-ProjName $_ } | Where-Object { $_ })
        }
        'abx-action' {
            $dir = Get-ObjPath 'abx' $i.Name $i.Id ''
            $src = Get-P $d @('source')
            $copy = $d | Select-Object * -ExcludeProperty source
            Save-Json "$dir/action.json" $copy; $files.Add("$dir/action.json")
            $rk = & $runtimeKeyFn (Get-P $d @('runtime', 'runtimeName'))
            if ($src) {
                $ext = if ((Get-P $d @('actionType')) -eq 'FLOW') { '.yaml' } elseif ($rk) { $abxExt[$rk] } else { '.txt' }
                Save-Text "$dir/source$ext" "$src"; $files.Add("$dir/source$ext")
            }
            $meta.runtime = Get-P $d @('runtime', 'runtimeName'); $meta.entrypoint = Get-P $d @('entrypoint')
            $meta.actionType = Get-P $d @('actionType'); $meta.provider = Get-P $d @('provider')
            $mainPath = "$dir/action.json"
        }
        'property-group' {
            $mainPath = Get-ObjPath 'property-groups' $i.Name $i.Id '.json'
            Save-Json $mainPath $d; $files.Add($mainPath)
            $meta.type = Get-P $d @('type')
        }
        'custom-resource' {
            $mainPath = Get-ObjPath 'custom-resources' $i.Name $i.Id '.json'
            Save-Json $mainPath $d; $files.Add($mainPath)
            $meta.resourceType = Get-P $d @('resourceType')
        }
        { $_ -in @('cloud-account', 'cloud-zone', 'image-profile', 'flavor-profile', 'network-profile', 'storage-profile', 'tag') } {
            $folder = switch ($i.Kind) {
                'cloud-account' { 'infrastructure/cloud-accounts' } 'cloud-zone' { 'infrastructure/cloud-zones' }
                'image-profile' { 'infrastructure/image-mappings' } 'flavor-profile' { 'infrastructure/flavor-mappings' }
                'network-profile' { 'infrastructure/network-profiles' } 'storage-profile' { 'infrastructure/storage-profiles' }
                'tag' { 'infrastructure/tags' }
            }
            $mainPath = Get-ObjPath $folder $i.Name $i.Id '.json'
            Save-Json $mainPath $d; $files.Add($mainPath)
            if ($i.Kind -ne 'cloud-account' -and $i.Kind -ne 'tag') { foreach ($kv in (Get-RegionInfo $d).GetEnumerator()) { $meta[$kv.Key] = $kv.Value } }
            if ($i.Kind -eq 'cloud-account') {
                $meta.cloudAccountType = Get-P $d @('cloudAccountType')
                $meta.regions = @(@(Get-P $d @('enabledRegionIds')) | ForEach-Object { $r = $regionById["$_"]; if ($r) { "$(Get-P $r @('name', 'externalRegionId'))" } else { "$_" } } | Where-Object { $_ })
                if (-not $meta.regions.Count) { $meta.regions = @($regions | Where-Object { "$($_.cloudAccountId)" -eq $i.Id } | ForEach-Object { "$(Get-P $_ @('name', 'externalRegionId'))" }) }
            }
            if ($i.Kind -eq 'image-profile') { $meta.mappings = @(Get-MappingNames $d 'imageMappings') }
            if ($i.Kind -eq 'flavor-profile') { $meta.mappings = @(Get-MappingNames $d 'flavorMappings') }
            if ($i.Kind -ne 'tag') { $meta.tags = @(Get-TagNames $d) }
            if ($i.Kind -eq 'tag') { $meta.key = Get-P $d @('key'); $meta.value = Get-P $d @('value') }
            if ($i.Kind -eq 'network-profile') {
                $ids = @(@(Get-P (Get-P (Get-P $d @('_links')) @('fabric-networks')) @('hrefs')) | ForEach-Object { if ("$_" -match '/([^/]+)$') { $Matches[1] } })
                $meta.fabricNetworkIds = $ids
                foreach ($fid in $ids) { $script:UsedFabricNets["$fid"] = $true }
            }
        }
        'resource-action' {
            $mainPath = Get-ObjPath 'resource-actions' $i.Name $i.Id '.json'
            Save-Json $mainPath $d; $files.Add($mainPath)
            $meta.resourceType = Get-P $d @('resourceType'); $meta.runnableType = Get-P $d.runnableItem @('type'); $meta.runnableId = Get-P $d.runnableItem @('id')
            if ($meta.runnableType -match 'vro' -and $meta.runnableId) { Add-Link $i.Key "vro-workflow|$($meta.runnableId)" 'runs' }
        }
        # All Apps objects: one JSON file each, as the API returned it
        { $AllAppsFolders.ContainsKey($_) } {
            $mainPath = Get-ObjPath $AllAppsFolders[$i.Kind] $i.Name $i.Id '.json'
            Save-Json $mainPath $d; $files.Add($mainPath)
            if ($i.Detail) { $meta.detail = $i.Detail }
            if ($i.Obj.PSObject.Properties['kind'] -and $i.Obj.PSObject.Properties['metadata']) {
                $meta.kind = Get-P $i.Obj @('kind'); $meta.apiVersion = Get-P $i.Obj @('apiVersion')
                $meta.namespace = Get-P (Get-P $i.Obj @('metadata')) @('namespace')
            }
        }
    }
    $pathByKey[$i.Key] = $mainPath
    $objects.Add([ordered]@{
        key = $i.Key; type = $i.Kind; id = $i.Id; name = $i.Name; project = $i.Project
        selectedBy = if ($userPicked.ContainsKey($i.Key)) { 'user' } else { 'dependency' }
        path = $mainPath; files = $files.ToArray(); meta = $meta
    })
}

# Event topics used by exported subscriptions
$usedTopics = @{}
foreach ($o in $objects) { if ($o.type -eq 'subscription' -and $o.meta.eventTopicId) { $usedTopics["$($o.meta.eventTopicId)"] = $true } }
$topicFiles = New-Object System.Collections.Generic.List[object]
foreach ($t in $topics) {
    $tid = "$(Get-P $t @('id'))"
    if ($tid -and $usedTopics.ContainsKey($tid)) {
        $p = "event-topics/$(ConvertTo-SafeName $tid).json"
        Save-Json $p $t
        $topicFiles.Add([ordered]@{ id = $tid; name = Get-P $t @('name'); blockable = Get-P $t @('blockable'); path = $p })
    }
}

# vRO workflows the package runs: name, folder, version, description, inputs / outputs and a step outline.
# Deliberately shallow: no scripts, attributes, bindings or nested workflows are read.
$vroLookup = New-Object System.Collections.Generic.List[object]
$wfIds = @($links | Where-Object { $_.to.StartsWith('vro-workflow|') -and $pathByKey.ContainsKey($_.from) } | ForEach-Object { $_.to.Substring(13) } | Sort-Object -Unique)
if ($wfIds.Count -gt 0) {
    Write-Step "Looking up $($wfIds.Count) vRO workflow(s)"
    function ConvertTo-Params($List) {
        @(@($List) | Where-Object { $_ } | ForEach-Object {
            [ordered]@{ name = Get-P $_ @('name'); type = Get-P $_ @('type'); description = Get-P $_ @('description') }
        })
    }
    foreach ($wid in $wfIds) {
        $wf = Get-Safe 'vRO workflow' "/vco/api/workflows/$wid" -Quiet404
        if (-not $wf) {
            Write-Host "  not found  $wid" -ForegroundColor Yellow
            $vroLookup.Add([ordered]@{ id = $wid; status = 'NOT_FOUND' })
            continue
        }
        $wfName = "$(Get-P $wf @('name', 'display-name'))"
        Write-Host "  workflow   $wfName"
        # folder path: from the catalog entry / category, whichever the server gives
        $wfPath = "$(Get-P $wf @('categoryPath', 'category-path'))"
        $catId = "$(Get-P $wf @('categoryId', 'category-id'))"
        if (-not $wfPath -or -not $catId) {
            $cat = Get-Safe 'vRO workflow' "/vco/api/catalog/System/Workflow/$wid" -Quiet404
            foreach ($a in @(Get-P $cat @('attributes'))) {
                if ($a.name -eq 'categoryId' -and -not $catId) { $catId = "$($a.value)" }
                if ($a.name -eq 'categoryName' -and -not $wfPath) { $wfPath = "$($a.value)" }
            }
        }
        if ($catId) {
            $c = Get-Safe 'vRO workflow' "/vco/api/categories/$catId" -Quiet404
            $cp = "$(Get-P $c @('path'))"
            if ($cp) { $wfPath = $cp }
        }
        # step outline from the schema: item names and types only, in flow order from the root item
        $steps = @()
        $content = Get-Safe 'vRO workflow' "/vco/api/workflows/$wid/content" -Quiet404
        if ($content) {
            $items = @(@(Get-P $content @('workflow-item', 'workflowItems', 'items')) | Where-Object { $_ })
            $byName = @{}
            foreach ($it in $items) { $byName["$(Get-P $it @('name'))"] = $it }
            $order = New-Object System.Collections.Generic.List[object]
            $seen = @{}
            # depth-first along the main path (out, then alternative, then catch); end items go last
            $stack = New-Object System.Collections.Generic.Stack[string]
            $root = "$(Get-P $content @('root-name', 'rootName'))"
            if ($root) { $stack.Push($root) }
            while ($stack.Count -gt 0) {
                $n = $stack.Pop()
                if (-not $n -or $seen.ContainsKey($n) -or -not $byName.ContainsKey($n)) { continue }
                $it = $byName[$n]
                if ("$(Get-P $it @('type'))" -eq 'end') { continue }
                $seen[$n] = $true; $order.Add($it)
                $next = New-Object System.Collections.Generic.List[string]
                foreach ($k in @('out-name', 'alt-out-name', 'catch-name')) { $v = "$(Get-P $it @($k))"; if ($v) { $next.Add($v) } }
                foreach ($cond in @(Get-P (Get-P $it @('conditions')) @('condition'))) { $v = "$(Get-P $cond @('label', 'out-name'))"; if ($v) { $next.Add($v) } }
                for ($x = $next.Count - 1; $x -ge 0; $x--) { $stack.Push($next[$x]) }
            }
            foreach ($it in $items) { if ("$(Get-P $it @('type'))" -ne 'end' -and -not $seen.ContainsKey("$(Get-P $it @('name'))")) { $order.Add($it) } }
            foreach ($it in $items) { if ("$(Get-P $it @('type'))" -eq 'end') { $order.Add($it) } }
            $steps = @($order | ForEach-Object {
                [ordered]@{
                    name        = Get-P $_ @('name')
                    displayName = Get-P $_ @('display-name', 'displayName')
                    type        = Get-P $_ @('type')
                    description = Get-P $_ @('description')
                }
            })
        }
        $summary = [ordered]@{
            id = $wid; name = $wfName; path = $wfPath; version = Get-P $wf @('version')
            description = Get-P $wf @('description')
            inputs = @(ConvertTo-Params (Get-P $wf @('input-parameters', 'inputParameters')))
            outputs = @(ConvertTo-Params (Get-P $wf @('output-parameters', 'outputParameters')))
            steps = $steps
        }
        $wp = Get-ObjPath 'orchestrator/workflows' $wfName $wid '.json'
        Save-Json $wp $summary
        $key = "vro-workflow|$wid"
        $pathByKey[$key] = $wp
        $objects.Add([ordered]@{
            key = $key; type = 'vro-workflow'; id = $wid; name = $wfName; project = $null; selectedBy = 'dependency'
            path = $wp; files = @($wp)
            meta = [ordered]@{ path = $wfPath; version = $summary.version; inputs = $summary.inputs.Count; outputs = $summary.outputs.Count; steps = $steps.Count }
        })
        $vroLookup.Add([ordered]@{ id = $wid; status = 'OK'; name = $wfName })
    }
}

# Infrastructure references: regions, and the fabric networks / IP ranges behind exported network profiles
if ($regions.Count) { Save-Json 'infrastructure/regions.json' @($regions) }
if ($script:UsedFabricNets.Count) {
    Save-Json 'infrastructure/fabric-networks.json' @($fabricNets | Where-Object { $script:UsedFabricNets.ContainsKey("$($_.id)") })
    $usedRanges = @($ipRanges | Where-Object {
        $fid = "$(Get-P $_ @('fabricNetworkId'))"
        if (-not $fid) { $h = "$(Get-P (Get-P (Get-P $_ @('_links')) @('fabric-network')) @('href'))"; if ($h -match '/([^/]+)$') { $fid = $Matches[1] } }
        $fid -and $script:UsedFabricNets.ContainsKey($fid)
    })
    Save-Json 'infrastructure/network-ip-ranges.json' $usedRanges
}

# Projects (reference)
$projRef = @($projects | ForEach-Object { [ordered]@{ id = $_.id; name = $_.name; description = Get-P $_ @('description') } })
Save-Json 'projects.json' $projRef

# Only keep links whose both ends are in the package (vRO workflows are external by design)
$finalLinks = @($links | Where-Object {
    $pathByKey.ContainsKey($_.from) -and ($pathByKey.ContainsKey($_.to) -or $_.to.StartsWith('vro-workflow|'))
})

$counts = [ordered]@{}
foreach ($g in ($objects | Group-Object { $_.type })) { $counts[$g.Name] = $g.Count }

$manifest = [ordered]@{
    format        = 'vcfapkg'
    formatVersion = $FormatVersion
    tool          = [ordered]@{ name = $ToolName; version = $ToolVersion }
    source        = [ordered]@{
        product      = 'VCF Automation'
        orgType      = $OrgLabel
        orgTypeDetection = $ok.How
        fqdn         = $Fqdn
        organization = $Organization
        apiVersion   = $apiVersion
        cloudApiVersion = $script:Conn.CloudApiVersion
        auth         = $script:AuthInfo
    }
    exportedAt    = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    exportedBy    = if ($UseApiToken) { 'api-token' } else { $Credential.UserName }
    selection     = if ($Select) { 'user-selected' } else { 'all' }
    counts        = $counts
    objects       = $objects.ToArray()
    links         = $finalLinks
    eventTopics   = $topicFiles.ToArray()
    vroWorkflows  = $vroLookup.ToArray()
    log           = $script:Log.ToArray()
}
if ($IsAllApps) { $manifest.cciSummary = $cciSummary.ToArray() }
if ($orgRecord) { $manifest.orgRecord = $orgRecord }
if ($aaUtil) {
    Save-Json 'utilization.json' $aaUtil
    $manifest.utilization = [ordered]@{ file = 'utilization.json'; capturedAt = $aaUtil.capturedAt }
}
Save-Json 'manifest.json' $manifest

# =====================================================================================
#  5. Archive
# =====================================================================================

$pkgFile = $null
if (-not $NoArchive) {
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $pkgFile = Join-Path $orgDir "$name.vcfapkg"
    $fs = [IO.File]::Open($pkgFile, [IO.FileMode]::CreateNew)
    try {
        $zip = New-Object System.IO.Compression.ZipArchive($fs, [IO.Compression.ZipArchiveMode]::Create)
        try {
            $rootLen = $script:PkgDir.TrimEnd([IO.Path]::DirectorySeparatorChar).Length + 1
            foreach ($f in (Get-ChildItem -Path $script:PkgDir -Recurse -File)) {
                $entryName = $f.FullName.Substring($rootLen) -replace '\\', '/'
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $entryName, [IO.Compression.CompressionLevel]::Optimal)
            }
        }
        finally { $zip.Dispose() }
    }
    finally { $fs.Dispose() }
}

# =====================================================================================
#  Summary
# =====================================================================================

Write-Step 'Done'
foreach ($k in $counts.Keys) { Write-Host ('  {0,-18} {1}' -f $k, $counts[$k]) }
$dep = @($objects | Where-Object { $_.selectedBy -eq 'dependency' }).Count
if ($Select -and $dep -gt 0) { Write-Host "  ($dep added automatically as dependencies)" -ForegroundColor Gray }
$fails = @($script:Log | Where-Object { $_.status -eq 'FAILED' })
if ($fails.Count -gt 0) { Write-Host "  $($fails.Count) call(s) failed - see 'log' in manifest.json" -ForegroundColor Yellow }
Write-Host ''
Write-Host "  Folder : $($script:PkgDir)" -ForegroundColor Green
if ($pkgFile) { Write-Host "  Package: $pkgFile" -ForegroundColor Green }
Write-Host ''
