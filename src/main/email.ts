import { google } from 'googleapis'
import { readFileSync } from 'fs'
import { basename } from 'path'
import { getAuthClient } from './auth'
import { classifyError } from './errors'

export interface SendResult {
  success: true
  messageId: string
}

export interface SendError {
  success: false
  error: string
}

export async function sendReminderEmail(
  to: string,
  subject: string,
  body: string
): Promise<SendResult | SendError> {
  try {
    const auth = getAuthClient()
    const gmail = google.gmail({ version: 'v1', auth })

    const encodedSubject = /[^\x00-\x7F]/.test(subject)
      ? `=?UTF-8?B?${Buffer.from(subject, 'utf-8').toString('base64')}?=`
      : subject

    const mime = [
      'From: me',
      `To: ${to}`,
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      body,
    ].join('\r\n')

    const res = await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw: Buffer.from(mime).toString('base64url') }
    })

    return { success: true, messageId: res.data.id ?? '' }
  } catch (err) {
    const { message } = classifyError(err)
    return { success: false, error: message }
  }
}

export async function sendInvoiceEmail(
  to: string,
  subject: string,
  body: string,
  pdfPath: string
): Promise<SendResult | SendError> {
  try {
    const auth = getAuthClient()
    const gmail = google.gmail({ version: 'v1', auth })

    const pdfData = readFileSync(pdfPath)
    const pdfBase64 = pdfData.toString('base64')
    const filename = basename(pdfPath)

    const boundary = 'velocity_billing_mime_boundary'
    const encodedSubject = /[^\x00-\x7F]/.test(subject)
      ? `=?UTF-8?B?${Buffer.from(subject, 'utf-8').toString('base64')}?=`
      : subject
    const mime = [
      'From: me',
      `To: ${to}`,
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      body,
      '',
      `--${boundary}`,
      `Content-Type: application/pdf; name="${filename}"`,
      `Content-Disposition: attachment; filename="${filename}"`,
      'Content-Transfer-Encoding: base64',
      '',
      pdfBase64,
      `--${boundary}--`
    ].join('\r\n')

    const encoded = Buffer.from(mime).toString('base64url')

    const res = await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw: encoded }
    })

    return { success: true, messageId: res.data.id ?? '' }
  } catch (err) {
    const { message } = classifyError(err)
    return { success: false, error: message }
  }
}
