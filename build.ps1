param([string]$Rustc = 'rustc')
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    & $Rustc --edition=2021 --target wasm32-unknown-unknown --crate-type=cdylib -C opt-level=z -C panic=abort -C strip=symbols -C link-arg=-zstack-size=16384 src/core.rs -o extension/core.wasm
    if ($LASTEXITCODE) { throw 'Rust build failed' }
    node --test tests/core.test.cjs
    if ($LASTEXITCODE) { throw 'Core tests failed' }
} finally { Pop-Location }
