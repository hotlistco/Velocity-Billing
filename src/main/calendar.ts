import { google } from 'googleapis'
import { getAuthClient } from './auth'

type CalAuth = Parameters<typeof google.calendar>[0]['auth']

export async function patchCalendarEventAbsent(
  calendarId: string,
  googleEventId: string,
  absent: boolean
): Promise<void> {
  const auth = getAuthClient()
  const cal = google.calendar({ version: 'v3', auth: auth as CalAuth })

  const { data } = await cal.events.get({ calendarId, eventId: googleEventId })
  const current = data.summary ?? ''

  const newSummary = absent
    ? /\s*-\s*ABSENT\s*$/i.test(current) ? current : `${current} - ABSENT`
    : current.replace(/\s*-\s*ABSENT\s*$/i, '').trim()

  if (newSummary === current) return

  await cal.events.patch({ calendarId, eventId: googleEventId, requestBody: { summary: newSummary } })
}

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

      // Skip events the user was invited to but has not accepted.
      // Events with no attendee list (self-created, no invite) are always included.
      // The self:true attendee entry is Google's marker for the calendar owner.
      const selfAttendee = item.attendees?.find(a => a.self === true)
      if (selfAttendee && selfAttendee.responseStatus !== 'accepted') continue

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
