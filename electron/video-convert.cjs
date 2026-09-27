// Converts videos the projector cannot play (WMV, AVI, MPEG, 3GP, TS…) to MP4 with Windows' own video converter
// (Media Foundation's MediaTranscoder), so nothing extra needs installing. Paths travel in environment variables,
// so no file name can break the script. Progress comes back as "PROGRESS <percent>" lines.
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

// Formats the projector plays as they are.
const PLAYABLE_VIDEO_EXTENSIONS = ['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.ogv']
// Formats that are converted to MP4 when they are added.
const CONVERT_VIDEO_EXTENSIONS = ['.wmv', '.asf', '.avi', '.mpg', '.mpeg', '.mpe', '.m2v', '.vob', '.3gp', '.3g2', '.ts', '.mts', '.m2ts', '.flv', '.divx', '.xvid']

const CONVERT_SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
trap {
  $problem = $_.Exception
  while ($problem.InnerException) { $problem = $problem.InnerException }
  [Console]::Out.WriteLine('ERROR 0x' + $problem.HResult.ToString('X8') + ' ' + $problem.Message)
  exit 4
}
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -TypeDefinition @'
public class VerseLumaProgress : System.IProgress<double> {
  public double Value;
  public void Report(double value) { Value = value; }
}
'@
[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.StorageFolder, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Transcoding.MediaTranscoder, Windows.Media.Transcoding, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime] | Out-Null

$methods = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' }
$asTaskResult = $methods | Where-Object { $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
$asTaskProgress = $methods | Where-Object { $_.GetParameters().Count -eq 2 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncActionWithProgress\`1' -and $_.GetParameters()[1].ParameterType.Name -eq 'IProgress\`1' } | Select-Object -First 1
function Wait-Result($operation, [Type]$type) {
  $task = $asTaskResult.MakeGenericMethod($type).Invoke($null, @($operation))
  $task.Wait() | Out-Null
  $task.Result
}

$source = Wait-Result ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:SW_SOURCE)) ([Windows.Storage.StorageFile])
$folder = Wait-Result ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync($env:SW_TARGET_FOLDER)) ([Windows.Storage.StorageFolder])
$target = Wait-Result ($folder.CreateFileAsync($env:SW_TARGET_NAME, [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])

$quality = [Windows.Media.MediaProperties.VideoEncodingQuality]::Auto
if ($env:SW_FORMAT -eq 'wmv') { $profile = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateWmv($quality) }
else { $profile = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp4($quality) }

$transcoder = New-Object Windows.Media.Transcoding.MediaTranscoder
$transcoder.HardwareAccelerationEnabled = $true
$prepared = Wait-Result ($transcoder.PrepareFileTranscodeAsync($source, $target, $profile)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
if (-not $prepared.CanTranscode) {
  [Console]::Out.WriteLine('FAILED ' + $prepared.FailureReason)
  exit 3
}
$progress = [VerseLumaProgress]::new()
[object[]]$arguments = $prepared.TranscodeAsync(), $progress.psobject.BaseObject
$task = $asTaskProgress.MakeGenericMethod([double]).Invoke($null, $arguments)
while (-not $task.Wait(400)) { [Console]::Out.WriteLine('PROGRESS ' + [int]$progress.Value) }
if ($task.IsFaulted) { throw $task.Exception.InnerException }
[Console]::Out.WriteLine('DONE')
`

// What Windows says when it cannot read a video, in words an operator can act on.
function describeFailure(output, fileName) {
  const reason = /FAILED (\w+)/.exec(output)?.[1]
  if (reason === 'CodecNotFound' || reason === 'Unknown' || /0xC00D5212|0xC00D36C4|codec/i.test(output)) {
    return `Windows cannot read ${fileName}. It may be damaged or use an old video format (such as DivX). Convert it to MP4 with a free tool such as HandBrake, then add the MP4.`
  }
  if (reason === 'InvalidProfile') return `${fileName} could not be converted: Windows could not choose MP4 settings for it.`
  if (/0x80070002|FileNotFound/i.test(output)) return `${fileName} could not be found.`
  const error = /ERROR 0x[0-9A-F]{8} ([^\r\n]*)/.exec(output)?.[1]?.trim()
  return `${fileName} could not be converted${error ? `: ${error.slice(0, 200)}` : '.'}`
}

function convertVideo(sourcePath, targetPath, { format = 'mp4', onProgress = () => {}, timeoutMs = 60 * 60_000 } = {}) {
  const fileName = path.basename(sourcePath)
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(CONVERT_SCRIPT, 'utf16le').toString('base64')], {
      env: { ...process.env, SW_SOURCE: path.resolve(sourcePath), SW_TARGET_FOLDER: path.dirname(path.resolve(targetPath)), SW_TARGET_NAME: path.basename(targetPath), SW_FORMAT: format },
      windowsHide: true
    })
    let output = ''
    let lastPercent = -1
    const timer = setTimeout(() => child.kill(), timeoutMs)
    const read = chunk => {
      output += chunk
      for (const match of String(chunk).matchAll(/PROGRESS (\d+)/g)) {
        const percent = Math.min(99, Number(match[1]))
        if (percent !== lastPercent) onProgress((lastPercent = percent))
      }
    }
    child.stdout.on('data', read)
    child.stderr.on('data', read)
    child.on('error', error => { clearTimeout(timer); reject(error) })
    child.on('close', code => {
      clearTimeout(timer)
      const size = fs.existsSync(targetPath) ? fs.statSync(targetPath).size : 0
      if (code === 0 && output.includes('DONE') && size > 0) {
        onProgress(100)
        return resolve(targetPath)
      }
      fs.rmSync(targetPath, { force: true })
      reject(new Error(describeFailure(output, fileName)))
    })
  })
}

module.exports = { convertVideo, describeFailure, PLAYABLE_VIDEO_EXTENSIONS, CONVERT_VIDEO_EXTENSIONS }
