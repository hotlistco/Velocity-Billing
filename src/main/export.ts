import { app, dialog } from 'electron'
import { join } from 'path'
import { mkdirSync, existsSync, rmSync, writeFileSync, readFileSync } from 'fs'
import { execSync } from 'child_process'
import { getDb } from './db'

// ── HTML instruction page ─────────────────────────────────────────────────────

function buildInstallHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Velocity Billing — Setup Guide</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      background: #f5f5f5;
      color: #1a1a1a;
      padding: 40px 20px 60px;
      line-height: 1.6;
    }
    .wrap { max-width: 640px; margin: 0 auto; }
    .brand {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.15em;
      text-transform: uppercase;
      color: #c0845a;
      margin-bottom: 6px;
    }
    h1 {
      font-size: 28px;
      font-weight: 700;
      color: #2e2e2e;
      margin-bottom: 28px;
    }
    .alert {
      background: #fff8f0;
      border: 1.5px solid #f59e0b;
      border-radius: 12px;
      padding: 16px 20px;
      margin-bottom: 32px;
    }
    .alert-title {
      font-size: 14px;
      font-weight: 700;
      color: #92400e;
      margin-bottom: 6px;
    }
    .alert p { font-size: 14px; color: #78350f; }
    .steps { display: flex; flex-direction: column; gap: 16px; margin-bottom: 32px; }
    .step {
      background: #fff;
      border: 1px solid #e5e7eb;
      border-radius: 14px;
      padding: 20px;
      display: flex;
      gap: 16px;
      align-items: flex-start;
    }
    .num {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: #2e2e2e;
      color: #fff;
      font-size: 15px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
    }
    .step-body h3 { font-size: 16px; font-weight: 700; color: #2e2e2e; margin-bottom: 4px; }
    .step-body p  { font-size: 14px; color: #4b5563; }
    .step-body strong { color: #2e2e2e; }
    .step-body code {
      background: #f3f4f6;
      border: 1px solid #e5e7eb;
      border-radius: 4px;
      padding: 1px 5px;
      font-family: monospace;
      font-size: 13px;
      color: #374151;
    }
    .tip {
      background: #f0f9ff;
      border: 1.5px solid #7dd3fc;
      border-radius: 12px;
      padding: 16px 20px;
    }
    .tip-title { font-size: 14px; font-weight: 700; color: #0369a1; margin-bottom: 6px; }
    .tip p { font-size: 14px; color: #075985; }
    .footer {
      margin-top: 40px;
      text-align: center;
      font-size: 12px;
      color: #9ca3af;
    }
  </style>
</head>
<body>
<div class="wrap">
  <div class="brand">⚡ Velocity Billing</div>
  <h1>Setup Guide</h1>

  <div class="alert">
    <div class="alert-title">⚠️ macOS Security Warning — Read This First</div>
    <p>
      This app isn't from the App Store, so macOS will warn you it can't be verified.
      You <strong>must</strong> right-click → <strong>Open</strong> the first time you launch it —
      do <em>not</em> just double-click. After the first time it opens normally.
      The same applies to the <strong>Install Data.command</strong> file in Step 4.
    </p>
  </div>

  <div class="steps">

    <div class="step">
      <div class="num">1</div>
      <div class="step-body">
        <h3>Get the app from your friend</h3>
        <p>
          Ask them to share the file called <code>Velocity-Billing-Setup.dmg</code>
          via AirDrop, Google Drive, Dropbox, or a USB drive.
          It's around 180 MB — too large to email.
        </p>
      </div>
    </div>

    <div class="step">
      <div class="num">2</div>
      <div class="step-body">
        <h3>Install the app</h3>
        <p>
          Open the DMG file. Drag <strong>Velocity Billing</strong> into your
          <strong>Applications</strong> folder. Then eject the DMG.
        </p>
      </div>
    </div>

    <div class="step">
      <div class="num">3</div>
      <div class="step-body">
        <h3>Launch the app for the first time</h3>
        <p>
          Open your <strong>Applications</strong> folder.
          <strong>Right-click</strong> Velocity Billing and choose <strong>Open</strong>.
          When macOS asks "Are you sure?", click <strong>Open</strong>.
          You only need to do this once — after that you can double-click normally.
        </p>
      </div>
    </div>

    <div class="step">
      <div class="num">4</div>
      <div class="step-body">
        <h3>Quit the app</h3>
        <p>
          Once you see the Velocity Billing screen, quit the app
          using <code>⌘ Q</code> or the menu bar.
        </p>
      </div>
    </div>

    <div class="step">
      <div class="num">5</div>
      <div class="step-body">
        <h3>Install the data</h3>
        <p>
          Find the file called <strong>Install Data.command</strong> in the same
          folder as this guide. <strong>Right-click</strong> it and choose <strong>Open</strong>.
          Click <strong>Open</strong> if macOS warns you. A Terminal window will
          appear, run for a few seconds, and confirm when it's done.
        </p>
      </div>
    </div>

    <div class="step">
      <div class="num">6</div>
      <div class="step-body">
        <h3>Open Velocity Billing</h3>
        <p>
          Launch Velocity Billing from your Applications folder (double-click works now).
          All districts, clients, invoices, and settings will be there.
        </p>
      </div>
    </div>

  </div>

  <div class="tip">
    <div class="tip-title">📧 Gmail &amp; Google Calendar</div>
    <p>
      Your Google account connection is <strong>not</strong> included in this package —
      it's tied to your friend's account. To connect your own Google account,
      open the app and go to <strong>Calendar Sync</strong> → <strong>Connect Google Account</strong>.
    </p>
  </div>

  <div class="footer">
    Velocity Billing · Setup package generated automatically
  </div>
</div>
</body>
</html>`
}

// ── Shell installer script ────────────────────────────────────────────────────

function buildInstallScript(): string {
  return `#!/bin/bash
# Velocity Billing — Data Installer
# Double-click this file to install your data.

DEST="$HOME/Library/Application Support/Velocity Billing"
SCRIPT_DIR="$(cd "$(dirname "$0")"; pwd)"
DATA="$SCRIPT_DIR/data"

echo ""
echo "⚡ Velocity Billing — Data Installer"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

# Verify data folder is present
if [ ! -d "$DATA" ]; then
  echo "❌ Error: 'data' folder not found next to this script."
  echo "   Make sure you extracted the full zip before running this."
  echo ""
  read -rp "Press Enter to close..."
  exit 1
fi

# Quit the app if it is currently running
echo "→ Stopping Velocity Billing if it is running..."
osascript -e 'tell application "Velocity Billing" to quit' 2>/dev/null || true
sleep 1

# Create the data directory
echo "→ Preparing data folder..."
mkdir -p "$DEST"

# Copy database
if [ -f "$DATA/billing.db" ]; then
  echo "→ Installing database..."
  cp "$DATA/billing.db" "$DEST/billing.db"
fi

# Copy preferences
if [ -f "$DATA/prefs.json" ]; then
  echo "→ Installing preferences..."
  cp "$DATA/prefs.json" "$DEST/prefs.json"
fi

# Copy assets (logo, header image)
if [ -d "$DATA/assets" ]; then
  echo "→ Installing images..."
  cp -r "$DATA/assets" "$DEST/"
fi

echo ""
echo "✅ Done! Your data has been installed."
echo "   Open Velocity Billing from your Applications folder."
echo ""
read -rp "Press Enter to close..."
`
}

// ── Main export function ──────────────────────────────────────────────────────

export async function exportDataPackage(): Promise<string | null> {
  const result = await dialog.showSaveDialog({
    title: 'Save Setup Package',
    defaultPath: 'Velocity Billing Setup.zip',
    filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
  })

  if (result.canceled || !result.filePath) return null

  const outputPath = result.filePath
  const userData   = app.getPath('userData')
  const tempBase   = app.getPath('temp')
  const tempDir    = join(tempBase, `vb-export-${Date.now()}`)
  const packageDir = join(tempDir, 'Velocity Billing Setup')
  const dataDir    = join(packageDir, 'data')

  try {
    mkdirSync(dataDir, { recursive: true })

    // ── Database backup (uses better-sqlite3 online backup API —
    //    safe to run while the DB is open and in WAL mode) ──────────────────
    await getDb().backup(join(dataDir, 'billing.db'))

    // ── Preferences (strip last_reminder_date so reminders fire fresh) ──────
    const prefsPath = join(userData, 'prefs.json')
    if (existsSync(prefsPath)) {
      const prefs = JSON.parse(readFileSync(prefsPath, 'utf-8')) as Record<string, unknown>
      delete prefs.last_reminder_date
      writeFileSync(join(dataDir, 'prefs.json'), JSON.stringify(prefs, null, 2))
    }

    // ── Assets (logo, header image) ──────────────────────────────────────────
    const assetsPath = join(userData, 'assets')
    if (existsSync(assetsPath)) {
      execSync(`cp -r "${assetsPath}" "${dataDir}/"`)
    }

    // ── Install script (double-clickable .command file) ───────────────────────
    const scriptPath = join(packageDir, 'Install Data.command')
    writeFileSync(scriptPath, buildInstallScript(), { mode: 0o755 })

    // ── HTML instructions ────────────────────────────────────────────────────
    writeFileSync(join(packageDir, 'INSTALL — Open This First.html'), buildInstallHtml())

    // ── Zip everything ────────────────────────────────────────────────────────
    // Remove existing file at output path so zip doesn't prompt to update it
    if (existsSync(outputPath)) rmSync(outputPath)
    execSync(`cd "${tempDir}" && zip -r "${outputPath}" "Velocity Billing Setup/"`)

    return outputPath
  } finally {
    // Always clean up temp directory
    try { rmSync(tempDir, { recursive: true, force: true }) } catch {}
  }
}
