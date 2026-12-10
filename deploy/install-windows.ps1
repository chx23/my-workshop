param(
  [Parameter(Mandatory=$true)][string]$Archive,
  [Parameter(Mandatory=$true)][string]$Sha256,
  [string]$Root = "E:\CHX's Mac\chx-workshop",
  [string]$BindAddress = '10.254.83.2',
  [int]$Port = 19480,
  [string]$RelayAddress = '10.254.83.1'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$taskName = 'CHXWorkshop-Web'
$node = (Get-Command node.exe -ErrorAction Stop).Source
if ((Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash.ToLower() -ne $Sha256.ToLower()) {
  throw 'Archive SHA256 mismatch; existing service has not been changed.'
}
if (!(Get-NetIPAddress -IPAddress $BindAddress -ErrorAction SilentlyContinue)) {
  throw 'The configured encrypted origin interface is not present.'
}
$existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existing -and !($existing.Actions.Arguments -like "*$Root\launch.mjs*")) {
  throw 'Task name belongs to another service; refusing to replace it.'
}
if (!$existing -and (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)) {
  throw 'Origin port is already in use by another service.'
}
foreach ($dir in @('releases','logs','backups')) {
  New-Item -ItemType Directory -Path (Join-Path $Root $dir) -Force | Out-Null
}
$name = [IO.Path]::GetFileNameWithoutExtension($Archive)
$release = Join-Path (Join-Path $Root 'releases') $name
if (Test-Path -LiteralPath $release) { throw 'Release already exists; do not overwrite immutable releases.' }
Expand-Archive -LiteralPath $Archive -DestinationPath $release
$manifest = Get-Content -LiteralPath (Join-Path $release 'release-manifest.json') -Raw | ConvertFrom-Json
if ($manifest.build -ne $name) { throw 'Archive folder and manifest build disagree.' }
foreach ($file in $manifest.files.PSObject.Properties) {
  $asset = Join-Path (Join-Path $release 'dist') $file.Name
  if ((Get-FileHash -LiteralPath $asset -Algorithm SHA256).Hash.ToLower() -ne $file.Value.sha256) {
    throw "Extracted asset integrity mismatch: $($file.Name)"
  }
}
$configPath = Join-Path $Root 'current.json'
$previous = $null
$previousLauncher = $null
$oldTaskXml = if ($existing) { Export-ScheduledTask -TaskName $taskName } else { $null }
$wasRunning = $existing -and $existing.State -eq 'Running'
$launcher = Join-Path $Root 'launch.mjs'
if (Test-Path -LiteralPath $launcher) { $previousLauncher = [IO.File]::ReadAllBytes($launcher) }
$oldRules = @()
foreach ($ruleName in @('CHXWorkshop-Origin-Allow','CHXWorkshop-Origin-DenyOtherIPv4')) {
  $rule = Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue
  if ($rule) {
    $a = $rule | Get-NetFirewallAddressFilter
    $p = $rule | Get-NetFirewallPortFilter
    $app = $rule | Get-NetFirewallApplicationFilter
    $oldRules += @{Name=$rule.Name;DisplayName=$rule.DisplayName;Direction=$rule.Direction;
      Action=$rule.Action;Enabled=$rule.Enabled;Profile=$rule.Profile;Protocol=$p.Protocol;
      LocalAddress=$a.LocalAddress;RemoteAddress=$a.RemoteAddress;LocalPort=$p.LocalPort;Program=$app.Program}
  }
}
if (Test-Path -LiteralPath $configPath) {
  $previous = Get-Content -LiteralPath $configPath -Raw
  [IO.File]::WriteAllText((Join-Path $Root "backups\current-$name.json"), $previous)
}
$config = @{release=$release;host=$BindAddress;port=$Port;allowedPeers=@($RelayAddress,$BindAddress)}
# LocalService can read public deployment files and write only its log directory.
& icacls.exe $Root /grant '*S-1-5-19:(OI)(CI)RX' /T /Q | Out-Null
if ($LASTEXITCODE) { throw 'Cannot grant LocalService read access.' }
& icacls.exe (Join-Path $Root 'logs') /grant '*S-1-5-19:(OI)(CI)M' /T /Q | Out-Null
if ($LASTEXITCODE) { throw 'Cannot grant LocalService log access.' }
try {
if ($existing) { Stop-ScheduledTask -TaskName $taskName }
[IO.File]::WriteAllText($configPath, ($config | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
Copy-Item -LiteralPath (Join-Path $release 'launch.mjs') -Destination $launcher -Force
foreach ($rule in @('CHXWorkshop-Origin-Allow','CHXWorkshop-Origin-DenyOtherIPv4')) {
  Remove-NetFirewallRule -Name $rule -ErrorAction SilentlyContinue
}
New-NetFirewallRule -Name 'CHXWorkshop-Origin-Allow' -DisplayName 'CHX Workshop: encrypted relay only' `
  -Direction Inbound -Action Allow -Protocol TCP -LocalAddress $BindAddress -LocalPort $Port `
  -RemoteAddress $RelayAddress -Program $node -Profile Any | Out-Null
# An existing broad Node firewall allowance cannot widen this origin port.
function IPv4Number([string]$Address) {
  $bytes = [Net.IPAddress]::Parse($Address).GetAddressBytes()
  if ($bytes.Length -ne 4) { throw 'This origin accepts IPv4 addresses only.' }
  return [uint64]$bytes[0]*16777216 + [uint64]$bytes[1]*65536 + [uint64]$bytes[2]*256 + $bytes[3]
}
function IPv4Text([uint64]$Number) {
  return "$([math]::Floor($Number/16777216)%256).$([math]::Floor($Number/65536)%256).$([math]::Floor($Number/256)%256).$($Number%256)"
}
$allowed = @((IPv4Number $RelayAddress),(IPv4Number $BindAddress)) | Sort-Object -Unique
$blocked = New-Object 'System.Collections.Generic.List[string]'
[uint64]$cursor = 0
foreach ($address in $allowed) {
  if ($cursor -lt $address) { $blocked.Add("$(IPv4Text $cursor)-$(IPv4Text ($address-1))") }
  $cursor = $address + 1
}
if ($cursor -le 4294967295) { $blocked.Add("$(IPv4Text $cursor)-255.255.255.255") }
New-NetFirewallRule -Name 'CHXWorkshop-Origin-DenyOtherIPv4' -DisplayName 'CHX Workshop: reject other IPv4 peers' `
  -Direction Inbound -Action Block -Protocol TCP -LocalAddress $BindAddress -LocalPort $Port `
  -RemoteAddress $blocked -Profile Any | Out-Null
$action = New-ScheduledTaskAction -Execute $node -Argument "`"$Root\launch.mjs`" `"$configPath`"" -WorkingDirectory $Root
$trigger = New-ScheduledTaskTrigger -AtStartup
$trigger.Delay = 'PT30S'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId 'S-1-5-19' -LogonType ServiceAccount -RunLevel Limited
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
  -Principal $principal -Description 'CS Workshop static production origin; encrypted relay only.' -Force | Out-Null
Start-ScheduledTask -TaskName $taskName
$health = $null
foreach ($attempt in 1..15) {
  try {
    $health = Invoke-RestMethod -Uri "http://${BindAddress}:$Port/healthz" -TimeoutSec 2 -Proxy $null
    if ($health.ok -and $health.build -eq $name) { break }
  } catch { Start-Sleep -Seconds 1 }
}
if (!$health.ok -or $health.build -ne $name) {
  Get-Content -LiteralPath (Join-Path $Root 'logs\server.log') -Tail 15 -ErrorAction SilentlyContinue
  throw 'The scheduled task exists but the actual origin is not healthy.'
}
[pscustomobject]@{ok=$true;build=$name;source=$manifest.source;root=$Root;task=$taskName;
  principal='LocalService';listener="${BindAddress}:$Port";health=$health;
  assets=@($manifest.files.PSObject.Properties).Count} | ConvertTo-Json -Depth 4 -Compress

} catch {
  $failure = $_
  try {
    $activeTask = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($activeTask) { Stop-ScheduledTask -TaskName $taskName }
    if ($null -ne $previous) {
      [IO.File]::WriteAllText($configPath, $previous, (New-Object Text.UTF8Encoding($false)))
    } elseif (Test-Path -LiteralPath $configPath) { Remove-Item -LiteralPath $configPath }
    if ($null -ne $previousLauncher) { [IO.File]::WriteAllBytes($launcher, $previousLauncher) }
    elseif (Test-Path -LiteralPath $launcher) { Remove-Item -LiteralPath $launcher }
    foreach ($ruleName in @('CHXWorkshop-Origin-Allow','CHXWorkshop-Origin-DenyOtherIPv4')) {
      Remove-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue
    }
    foreach ($saved in $oldRules) { New-NetFirewallRule @saved | Out-Null }
    if ($oldTaskXml) {
      Register-ScheduledTask -TaskName $taskName -Xml $oldTaskXml -Force | Out-Null
      if ($wasRunning) {
        Start-ScheduledTask -TaskName $taskName
        $oldConfig = $previous | ConvertFrom-Json
        $oldManifest = Get-Content -LiteralPath (Join-Path $oldConfig.release 'release-manifest.json') -Raw | ConvertFrom-Json
        $restored = $false
        foreach ($attempt in 1..15) {
          try {
            $oldHealth = Invoke-RestMethod -Uri "http://$($oldConfig.host):$($oldConfig.port)/healthz" -TimeoutSec 2 -Proxy $null
            if ($oldHealth.ok -and $oldHealth.build -eq $oldManifest.build) { $restored=$true; break }
          } catch { Start-Sleep -Seconds 1 }
        }
        if (!$restored) { throw 'Old task was restored but its actual health check failed.' }
      }
    } elseif ($activeTask) { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false }
  } catch {
    throw "Deployment failed: $($failure.Exception.Message); ROLLBACK FAILED: $($_.Exception.Message)"
  }
  throw "Deployment failed; previous service/configuration restored: $($failure.Exception.Message)"
}
