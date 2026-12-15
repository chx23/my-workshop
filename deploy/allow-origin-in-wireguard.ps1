param([string]$Root, [ValidateSet(19480,19481)][int]$Port = 19480)
$ErrorActionPreference = 'Stop'
if (!$Root) {
    $site = if ($Port -eq 19481) { 'workshop-ppt' } else { 'chx-workshop' }
    $Root = Join-Path "E:\CHX's Mac" $site
}
$name = 'GovOfficeDemo-WireGuard-OtherTCP'
$rule = Get-NetFirewallRule -Name $name
$filter = $rule | Get-NetFirewallPortFilter
$address = $rule | Get-NetFirewallAddressFilter
if ($rule.Direction -ne 'Inbound' -or $rule.Action -ne 'Block' -or
    $filter.Protocol -ne 'TCP' -or $address.LocalAddress -ne '10.254.83.2') {
    throw 'The existing WireGuard isolation rule changed; refusing to edit it.'
}
$before = @($filter.LocalPort)
$after = [System.Collections.Generic.List[string]]::new()
foreach ($range in $before) {
    if ($range -notmatch '^(\d+)(?:-(\d+))?$') { throw "Unsupported port filter: $range" }
    $first = [int]$Matches[1]
    $last = if ($Matches[2]) { [int]$Matches[2] } else { $first }
    if ($Port -lt $first -or $Port -gt $last) { $after.Add($range); continue }
    if ($first -lt $Port) { $after.Add("$first-$($Port - 1)") }
    if ($last -gt $Port) { $after.Add("$($Port + 1)-$last") }
}
if (($before -join ',') -eq ($after -join ',')) {
    Write-Output 'The origin port is already excluded from the shared block rule.'
    exit 0
}
$backup = Join-Path $Root 'backups\wireguard-port-before.json'
if (Test-Path -LiteralPath $backup) { throw 'A prior firewall backup exists; inspect it before making another change.' }
@{Name=$name;LocalPort=$before;NewLocalPort=@($after)} | ConvertTo-Json |
    Set-Content -LiteralPath $backup -Encoding UTF8
$filter | Set-NetFirewallPortFilter -LocalPort @($after) | Out-Null
$actual = @((Get-NetFirewallRule -Name $name | Get-NetFirewallPortFilter).LocalPort)
if (($actual -join ',') -ne ($after -join ',')) { throw 'Firewall verification failed; inspect the saved backup.' }
@{ok=$true;name=$name;before=$before;after=$actual} | ConvertTo-Json -Depth 4
