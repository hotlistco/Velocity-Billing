import { google } from 'googleapis'
import { getAuthClient } from './auth'

export interface RawCalendarEvent {
  id: string
  summary: string
  description: string
  location: string
  startDateTime: string
  endDateTime: string
}

export async function fetchCalendarEvents(
  calendarId: string,
  startDate: Date,
  endDate: Date
): Promise<RawCalendarEvent[]> {
  const auth = getAuthClient()
  // OAuth2Client is accepted by googleapis at runtime; the union type in @types/googleapis
  // requires the cast because it doesn't enumerate OAuth2Client explicitly in CalendarOptions.
  const cal = google.calendar({ version: 'v3', auth: auth as Parameters<typeof google.calendar>[0]['auth'] })
  const events: RawCalendarEvent[] = []
  let pageToken: string | undefined

  do {
    const res = await cal.events.list({
      calendarId,
      timeMin: startDate.toISOString(),
      timeMax: endDate.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 250,
      pageToken
    })

    for (const item of res.data.items ?? []) {
      // Skip all-day events and events without a title
      if (!item.id || !item.summary || !item.start?.dateTime || !item.end?.dateTime) continue

      events.push({
        id: item.id,
        summary: item.summary,
        description: item.description ?? '',
        location: item.location ?? '',
        startDateTime: item.start.dateTime,
        endDateTime: item.end.dateTime
      })
    }

    pageToken = res.data.nextPageToken ?? undefined
  } while (pageToken)

  return events
}
