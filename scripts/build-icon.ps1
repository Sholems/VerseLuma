Add-Type -AssemblyName System.Drawing

$size = 512
$bitmap = New-Object System.Drawing.Bitmap($size, $size)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.Clear([System.Drawing.Color]::Transparent)

function Add-RoundedRectangle($path, $x, $y, $width, $height, $radius) {
  $diameter = $radius * 2
  $path.AddArc($x, $y, $diameter, $diameter, 180, 90)
  $path.AddArc($x + $width - $diameter, $y, $diameter, $diameter, 270, 90)
  $path.AddArc($x + $width - $diameter, $y + $height - $diameter, $diameter, $diameter, 0, 90)
  $path.AddArc($x, $y + $height - $diameter, $diameter, $diameter, 90, 90)
  $path.CloseFigure()
}

$tile = New-Object System.Drawing.Drawing2D.GraphicsPath
Add-RoundedRectangle $tile 18 18 476 476 92
$graphics.FillPath((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(7, 24, 48))), $tile)

$liveBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(235, 57, 62))
$graphics.FillEllipse($liveBrush, 104, 104, 304, 304)

$whitePen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 26)
$whitePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$whitePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round

# Microphone capsule and stand.
$capsule = New-Object System.Drawing.Drawing2D.GraphicsPath
Add-RoundedRectangle $capsule 213 157 86 142 43
$graphics.DrawPath($whitePen, $capsule)
$graphics.DrawArc($whitePen, 174, 210, 164, 146, 0, 180)
$graphics.DrawLine($whitePen, 256, 355, 256, 390)
$graphics.DrawLine($whitePen, 211, 390, 301, 390)

# Two restrained sound marks make the live-audio purpose legible at small sizes.
$soundPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(215, 255, 255, 255), 14)
$soundPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$soundPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$graphics.DrawArc($soundPen, 126, 198, 82, 116, 105, 150)
$graphics.DrawArc($soundPen, 304, 198, 82, 116, -75, 150)

$output = Join-Path $PSScriptRoot '..\build\icon.png'
New-Item -ItemType Directory -Force (Split-Path $output) | Out-Null
$bitmap.Save($output, [System.Drawing.Imaging.ImageFormat]::Png)

$soundPen.Dispose()
$whitePen.Dispose()
$liveBrush.Dispose()
$tile.Dispose()
$graphics.Dispose()
$bitmap.Dispose()
