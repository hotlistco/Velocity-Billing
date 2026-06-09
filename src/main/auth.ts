import { app, shell } from 'electron'
import { google } from 'googleapis'
import type { OAuth2Client } from 'google-auth-library'
import { is } from '@electron-toolkit/utils'
import * as http from 'http'
import * as fs from 'fs'
import * as path from 'path'

const SCOPES = [
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/gmail.send',
]
const TOKEN_PATH = path.join(app.getPath('userData'), 'google-token.json')

// ---------------------------------------------------------------------------
// Credentials
// ---------------------------------------------------------------------------

function getCredentialsPath(): string {
  if (is.dev) return path.join(app.getAppPath(), 'credentials.json')
  return path.join(process.resourcesPath, 'credentials.json')
}

function loadCredentials(): { client_id: string; client_secret: string } {
  const p = getCredentialsPath()
  if (!fs.existsSync(p)) throw new Error(`credentials.json not found at ${p}`)
  const raw = JSON.parse(fs.readFileSync(p, 'utf-8'))
  return raw.installed ?? raw.web
}

// ---------------------------------------------------------------------------
// Token storage
// ---------------------------------------------------------------------------

interface StoredToken {
  access_token?: string
  refresh_token?: string
  scope?: string
  token_type?: string
  expiry_date?: number
}

function loadToken(): StoredToken | null {
  if (!fs.existsSync(TOKEN_PATH)) return null
  try {
    return JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf-8'))
  } catch {
    return null
  }
}

function saveToken(token: StoredToken): void {
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(token, null, 2))
}

export function deleteToken(): void {
  if (fs.existsSync(TOKEN_PATH)) fs.unlinkSync(TOKEN_PATH)
}

// ---------------------------------------------------------------------------
// OAuth2 client
// ---------------------------------------------------------------------------

export function getAuthClient(redirectUri = 'http://localhost'): OAuth2Client {
  const creds = loadCredentials()
  const client = new google.auth.OAuth2(creds.client_id, creds.client_secret, redirectUri)
  const token = loadToken()
  if (token) {
    client.setCredentials(token)
    client.on('tokens', (fresh) => {
      saveToken({ ...(loadToken() ?? {}), ...fresh })
    })
  }
  return client
}

export function isAuthenticated(): boolean {
  const token = loadToken()
  return !!(token?.access_token || token?.refresh_token)
}

export function needsGmailReauth(): boolean {
  const token = loadToken()
  if (!token?.refresh_token && !token?.access_token) return false // not authenticated at all
  const scope = typeof token.scope === 'string' ? token.scope : ''
  return !scope.includes('gmail.send')
}

// ---------------------------------------------------------------------------
// OAuth flow — loopback server
// ---------------------------------------------------------------------------

function getAvailablePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = http.createServer()
    srv.listen(0, '127.0.0.1', () => {
      const port = (srv.address() as { port: number }).port
      srv.close(() => resolve(port))
    })
    srv.on('error', reject)
  })
}

export async function startOAuthFlow(): Promise<void> {
  const creds = loadCredentials()
  const port = await getAvailablePort()
  const redirectUri = `http://localhost:${port}`

  const client = new google.auth.OAuth2(creds.client_id, creds.client_secret, redirectUri)

  const authUrl = client.generateAuthUrl({
    access_type: 'offline',
    scope: SCOPES,
    prompt: 'consent' // ensures a refresh_token is always returned
  })

  return new Promise((resolve, reject) => {
    const SUCCESS_HTML =
      '<html><body style="font-family:sans-serif;padding:40px">' +
      '<h2>Connected! ✓</h2><p>You can close this tab and return to the app.</p></body></html>'
    const ERROR_HTML = (msg: string): string =>
      `<html><body style="font-family:sans-serif;padding:40px"><h2>Error</h2><p>${msg}</p></body></html>`

    const server = http.createServer(async (req, res) => {
      if (!req.url) return

      const params = new URL(req.url, `http://localhost:${port}`).searchParams
      const code = params.get('code')
      const error = params.get('error')

      if (error) {
        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end(ERROR_HTML(`Google returned: ${error}`))
        server.close()
        reject(new Error(`OAuth error: ${error}`))
        return
      }

      if (!code) return // ignore requests without a code (e.g. favicon)

      try {
        const { tokens } = await client.getToken(code)
        saveToken(tokens as StoredToken)
        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end(SUCCESS_HTML)
      } catch (err) {
        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end(ERROR_HTML('Token exchange failed.'))
        server.close()
        reject(err)
        return
      }

      server.close()
      resolve()
    })

    server.listen(port, '127.0.0.1', () => {
      shell.openExternal(authUrl)
    })

    server.on('error', reject)

    // Abort if the user never completes the flow
    setTimeout(
      () => {
        server.close()
        reject(new Error('OAuth timed out after 5 minutes'))
      },
      5 * 60 * 1000
    )
  })
}
