# The morning test run on Stark (Matthew's always-on Windows laptop), every day at 5:00 AM ET, no AI. Gets the latest main into its own
# folder, so the working copy is never touched, runs tools/morning-tests.mjs and publishes the result for Vesper's server.
#   powershell -ExecutionPolicy Bypass -File tools\morning-tests.ps1 -Setup          sets up the daily run (safe to repeat)
#   powershell -ExecutionPolicy Bypass -File tools\morning-tests.ps1 -Ref <branch>   tries a branch; the result goes in morning-tests-try.json
param([switch]$Setup, [string]$Ref = "main", [string]$Only = "")
$dir = Join-Path $env:USERPROFILE "code\mileset-morning"; $log = Join-Path $env:USERPROFILE "code\mileset-morning.log"
$repo = "https://github.com/matthewbaconn/hybrid.git"; $me = Join-Path $env:USERPROFILE "code\mileset-morning.ps1"
if ($Setup) {
  Copy-Item $PSCommandPath $me -Force
  $do = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$me`""
  $set = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName "Mileset morning tests" -Action $do -Trigger (New-ScheduledTaskTrigger -Daily -At 5:00am) -Settings $set -Force | Out-Null
  "daily run set for 5:00 AM"; exit 0
}
"start $(Get-Date -Format s) $Ref" | Set-Content $log -Encoding utf8
function Say($t) { $t | Add-Content $log -Encoding utf8 }
if (-not (Test-Path "$dir\.git")) { git clone --quiet $repo $dir 2>&1 | ForEach-Object { Say "$_" } }
Set-Location $dir
git fetch --quiet origin $Ref 2>&1 | ForEach-Object { Say "$_" }
if ($LASTEXITCODE -ne 0) { Say "couldn't get the latest code"; exit 4 }
git checkout --quiet --force --detach FETCH_HEAD 2>&1 | ForEach-Object { Say "$_" }
New-Item -ItemType Directory -Force "C:\tmp" | Out-Null
# the tools the tests need, kept between runs
# (Playwright 1.56's browser download never finishes on this laptop's Node, so it uses the version whose browsers are already here)
$pw = "1.65.2"
if (-not (Test-Path "node_modules\playwright\package.json") -or (Get-Content "node_modules\playwright\package.json" -Raw | ConvertFrom-Json).version -ne $pw) { npm install --no-save --no-audit --no-fund "playwright@$pw" 2>&1 | Out-Null }
if (-not (Test-Path "$env:LOCALAPPDATA\ms-playwright\chromium_headless_shell-1255\INSTALLATION_COMPLETE")) {
  $j = Start-Job { Set-Location $using:dir; npx playwright install chromium 2>&1 | Out-Null }; if (-not (Wait-Job $j -Timeout 300)) { Say "the test browser didn't install" }; Remove-Job $j -Force }
if (-not (Test-Path "api\node_modules\wrangler")) { Push-Location api; npm install --no-audit --no-fund 2>&1 | Out-Null; npm install --no-save --no-audit --no-fund wrangler@4 2>&1 | Out-Null; Pop-Location }
$a = @("tools/morning-tests.mjs", "--out", "$dir-result.json"); if ($Only) { $a += @("--only", $Only) }
if ($Ref -eq "main" -and -not $Only) { $a += "--publish" } else { $a += "--publish-try" }
& node $a 2>&1 | ForEach-Object { Say "$_" }
$code = $LASTEXITCODE
Get-ChildItem $env:TEMP, "C:\tmp" -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(morning|rn|said|ahc|onep|wa|dev)-' -and $_.LastWriteTime -lt (Get-Date).AddDays(-2) } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
Say "end $(Get-Date -Format s) code $code"; exit $code
