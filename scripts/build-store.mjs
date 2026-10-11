// Builds the Microsoft Store package (release/VerseLuma-<version>-Store.appx) with Microsoft's official packaging
// tools (makeappx, makepri) from the Microsoft.Windows.SDK.BuildTools NuGet package. The copies bundled with
// electron-builder fail to start on some PCs, so the official ones are fetched once into vendor/sdk-buildtools/.
// The Store signs the package itself, so it is left unsigned here.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const VERSION = '10.0.28000.2705'
const KIT = path.join(ROOT, 'vendor', 'sdk-buildtools', 'bin', '10.0.28000.0', 'x64')
const SOURCE = `https://api.nuget.org/v3-flatcontainer/microsoft.windows.sdk.buildtools/${VERSION}/microsoft.windows.sdk.buildtools.${VERSION}.nupkg`

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: true, cwd: ROOT, ...options })
  if (result.status !== 0) process.exit(result.status || 1)
}

if (!fs.existsSync(path.join(KIT, 'makeappx.exe'))) {
  console.log(`Fetching Microsoft.Windows.SDK.BuildTools ${VERSION} from nuget.org…`)
  const response = await fetch(SOURCE)
  if (!response.ok) throw new Error(`Download failed: ${response.status}`)
  const archive = path.join(os.tmpdir(), `sdk-buildtools-${VERSION}.zip`)
  fs.writeFileSync(archive, Buffer.from(await response.arrayBuffer()))
  const target = path.join(ROOT, 'vendor', 'sdk-buildtools')
  fs.mkdirSync(target, { recursive: true })
  // Only the x64 tools are needed.
  run('powershell', ['-NoProfile', '-Command', `"Add-Type -AssemblyName System.IO.Compression.FileSystem; $zip = [IO.Compression.ZipFile]::OpenRead('${archive}'); foreach ($entry in $zip.Entries) { if ($entry.FullName -like 'bin/10.0.28000.0/x64/*' -and $entry.Name) { $out = Join-Path '${target}' $entry.FullName; New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null; [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $out, $true) } }; $zip.Dispose()"`])
  fs.rmSync(archive, { force: true })
}

run(`"${process.execPath}"`, ['scripts/validate-speech-resources.cjs'])
if (!process.argv.includes('--skip-web-build')) run('npm', ['run', 'build'])
run('npx', ['electron-builder', '--win', 'appx', '--config.npmRebuild=false'], {
  env: { ...process.env, ELECTRON_BUILDER_WINDOWS_KITS_PATH: KIT }
})
