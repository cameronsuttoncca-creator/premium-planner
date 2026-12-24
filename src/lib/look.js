// Which colours to show right now (Settings → Look). 'wealth' is the light look and 'navy' the dark one;
// 'device' follows the phone's or computer's own setting, and 'schedule' is dark between two times (Step 209).

export const LOOKS = ['wealth', 'navy', 'device', 'schedule']
export const DEFAULT_LOOK = 'wealth'
export const DARK_FROM = '20:00'
export const DARK_UNTIL = '07:00'

/** A saved clock time ("20:00"), or the given one if it isn't a time. */
export const clockTime = (value, fallback) => (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback)

/** Is it dark time? The hours can run past midnight; two equal times mean never. */
export function inDarkHours(now, from, until) {
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return from <= until ? time >= from && time < until : time >= from || time < until
}

/** The look to show: 'wealth' or 'navy'. */
export function lookNow(settings, now, deviceIsDark) {
  const { look } = settings
  if (look === 'device') return deviceIsDark ? 'navy' : 'wealth'
  if (look === 'schedule') return inDarkHours(now, settings.darkFrom, settings.darkUntil) ? 'navy' : 'wealth'
  return look === 'navy' ? 'navy' : 'wealth'
}
