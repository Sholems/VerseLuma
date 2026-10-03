// Updates through the Microsoft Store, for the Store copy of VerseLuma. Windows' StoreContext can download an update
// quietly while the app keeps running, and install it when the operator chooses (VerseLuma then closes and Windows
// reopens the new version). It is reached through Windows PowerShell, which runs inside the app's package and so speaks
// for VerseLuma. Copies installed from the zip are not Store packages: they open the Store page instead.
const { execFile } = require('node:child_process')

const STORE_PRODUCT_ID = '9NXCSGKCRZJT'
const STORE_PAGE = `ms-windows-store://pdp/?productid=${STORE_PRODUCT_ID}`

// Waits for Windows Runtime operations from PowerShell 5.1, then runs one step: check, download or install.
const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$methods = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$asTask1 = $methods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation${'`'}1' } | Select-Object -First 1
$asTask2 = $methods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperationWithProgress${'`'}2' } | Select-Object -First 1
function Await1($operation, [Type]$result) { $task = $asTask1.MakeGenericMethod($result).Invoke($null, @($operation)); $task.Wait(-1) | Out-Null; $task.Result }
function Await2($operation, [Type]$result, [Type]$progress) { $task = $asTask2.MakeGenericMethod($result, $progress).Invoke($null, @($operation)); $task.Wait(-1) | Out-Null; $task.Result }
[Windows.Services.Store.StoreContext, Windows.Services.Store, ContentType = WindowsRuntime] | Out-Null
$context = [Windows.Services.Store.StoreContext]::GetDefault()
$listType = [System.Collections.Generic.IReadOnlyList[Windows.Services.Store.StorePackageUpdate]]
$updates = Await1 ($context.GetAppAndOptionalStorePackageUpdatesAsync()) $listType
if ($updates.Count -eq 0) { 'none'; exit }
if ($env:VL_STEP -eq 'check') { 'available'; exit }
if (-not $context.CanSilentlyDownloadStorePackageUpdates) { 'not-allowed'; exit }
$resultType = [Windows.Services.Store.StorePackageUpdateResult]
$progressType = [Windows.Services.Store.StorePackageUpdateStatus]
if ($env:VL_STEP -eq 'install') { $operation = $context.TrySilentDownloadAndInstallStorePackageUpdatesAsync($updates) }
else { $operation = $context.TrySilentDownloadStorePackageUpdatesAsync($updates) }
$result = Await2 $operation $resultType $progressType
[string]$result.OverallState
`

// process.windowsStore is true when Electron runs from a Store (MSIX) package.
function isStorePackage() {
  return process.platform === 'win32' && process.windowsStore === true
}

// step: 'check' | 'download' | 'install'. Resolves to 'none', 'available', 'not-allowed', or the Store's overall
// state ('Completed', 'Canceled', 'OtherError', …).
function runStoreStep(step, { timeoutMs = 30 * 60 * 1000 } = {}) {
  if (!isStorePackage()) return Promise.reject(new Error('This copy of VerseLuma was not installed from the Microsoft Store.'))
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], {
      env: { ...process.env, VL_STEP: step },
      timeout: timeoutMs,
      windowsHide: true
    }, (error, stdout, stderr) => {
      if (error) return reject(new Error((stderr || error.message).trim().split(/\r?\n/)[0] || 'The Microsoft Store did not answer.'))
      resolve(String(stdout).trim().split(/\r?\n/).pop() || 'OtherError')
    })
  })
}

module.exports = { STORE_PAGE, STORE_PRODUCT_ID, isStorePackage, runStoreStep }
