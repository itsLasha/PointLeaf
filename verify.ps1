$ErrorActionPreference='Stop'
$known=@{}
foreach ($line in Get-Content -LiteralPath (Join-Path $PSScriptRoot 'SHA256SUMS.txt')) {
    if ($line -notmatch '^([0-9a-fA-F]{64})  ([A-Za-z0-9_./-]+)$') {throw 'Invalid manifest'}
    $name=$Matches[2]
    $hash=$Matches[1]
    if ($name -match '\.\.|^/') {throw 'Invalid path'}
    $known[$name]=$true
    $actual=(Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $PSScriptRoot $name)).Hash
    if ($actual -ne $hash) {throw "File mismatch: $name"}
}
foreach ($file in Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'extension') -File -Recurse -Force) {
    $relative=$file.FullName.Substring($PSScriptRoot.Length+1).Replace('\','/')
    if (!$known.ContainsKey($relative)) {throw "Unexpected file: $relative"}
}
Write-Output "OK: $($known.Count) verified files"
