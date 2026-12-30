import { describe, expect, it } from 'vitest'
import { dayFor, lengthOf, readWhen, unsureDay } from './when'

const NOW = new Date('2027-03-03T10:00:00') // a Wednesday
const read = (text, more) => Object.fromEntries(Object.entries(readWhen(text, NOW, more)).filter(([, v]) => v))

describe('Days and times in what was said (Step 270)', () => {
  it.each([
    ['dentist Tuesday at 3', 'dentist', '2027-03-09', '15:00'],
    ['dentist at 3 on Tuesday', 'dentist', '2027-03-09', '15:00'],
    ['dentist on Tuesday, March 9th at 3:30 PM', 'dentist', '2027-03-09', '15:30'],
    ['gym today at 6', 'gym', '2027-03-03', '18:00'],
    ['gym tomorrow at 6 am', 'gym', '2027-03-04', '06:00'],
    ['gym tomorrow morning at 6', 'gym', '2027-03-04', '06:00'],
    ['call mom tonight at 8', 'call mom', '2027-03-03', '20:00'],
    ['standup tomorrow at 9', 'standup', '2027-03-04', '09:00'],
    ['lunch Friday at noon', 'lunch', '2027-03-05', '12:00'],
    ['flight on 3/20 at 13:45', 'flight', '2027-03-20', '13:45'],
    ['tax form on the 15th', 'tax form', '2027-03-15'],
    ['tax form on the 1st', 'tax form', '2027-04-01'],
    ['passport March 9 2028', 'passport', '2028-03-09'],
    ['party on January 5', 'party', '2028-01-05'],
    ['book flights in 2 weeks', 'book flights', '2027-03-17'],
    ['review the day after tomorrow', 'review', '2027-03-05'],
    ['tea at half past 4', 'tea', undefined, '16:30'],
    ['tea at quarter to 5', 'tea', undefined, '16:45'],
    ['read Friday Night Lights tomorrow', 'read Friday Night Lights', '2027-03-04'],
    ['buy 2 x 4 lumber', 'buy 2 x 4 lumber'],
    ['pay Pat $40', 'pay Pat $40'],
    ['read chapter 5', 'read chapter 5'],
    ['watch May', 'watch May'],
  ])('"%s"', (text, rest, day, time) => expect(read(text)).toMatchObject({ rest, ...(day && { day }), ...(time && { time }) }))

  it('takes nothing for a day or a time that isn’t one', () => {
    for (const text of ['buy 2 x 4 lumber', 'pay Pat $40', 'read chapter 5', 'watch May', 'filter size 20', 'dinner on 13/45', 'thing at 25', 'thing at 12:75']) expect(read(text)).toEqual({ rest: text })
  })

  it('how long, and until when', () => {
    expect(read('meeting from 2 to 3:30 tomorrow')).toMatchObject({ rest: 'meeting', time: '14:00', endTime: '15:30' })
    expect(read('class tomorrow 11 to 1 pm')).toMatchObject({ time: '11:00', endTime: '13:00' })
    expect(read('class tomorrow from 9 am to 5 pm')).toMatchObject({ time: '09:00', endTime: '17:00' })
    expect(read('gym at 6 for an hour and a half')).toMatchObject({ rest: 'gym', time: '18:00', minutes: 90 })
    expect(['half an hour', '90 minutes', '2 hours', '1 hour and 15 minutes', 'an hour', '2 and a half hours'].map(lengthOf)).toEqual([30, 90, 120, 75, 60, 150])
    expect(read('check the oven in 20 minutes')).toMatchObject({ rest: 'check the oven', day: '2027-03-03', time: '10:20' })
  })

  it('how often', () => {
    expect(read('trash every Monday night')).toMatchObject({ rest: 'trash', day: '2027-03-08', repeat: { unit: 'week', interval: 1 } })
    expect(read('water the plants every other day').repeat).toEqual({ unit: 'day', interval: 2 })
    const standup = readWhen('standup every weekday at 9', NOW)
    expect(standup).toMatchObject({ time: '09:00', repeat: { unit: 'week', interval: 1, weekdays: [1, 2, 3, 4, 5] } })
    expect(dayFor(standup, NOW)).toBe('2027-03-04')
    expect(dayFor(standup, new Date('2027-03-05T10:00:00'))).toBe('2027-03-08') // Friday, after 9: on Monday
  })

  it('morning or afternoon by what makes sense, or by the time it had', () => {
    expect(read('at 9 today').time).toBe('21:00') // 9 AM has gone by
    expect(read('at 9', { near: '18:00', isToday: false }).time).toBe('21:00')
    expect(read('at 10', { near: '15:00', isToday: false }).time).toBe('10:00')
    expect(read('at 7', { near: '06:30', isToday: false }).time).toBe('07:00')
    expect(dayFor(readWhen('at 6 am', NOW), NOW)).toBe('2027-03-04')
  })

  it('"next Friday" is only unclear when this Friday is still ahead', () => {
    expect(unsureDay('dentist next Friday', NOW)?.days).toEqual(['2027-03-05', '2027-03-12'])
    expect(unsureDay('dentist next Monday', NOW)).toBe(null)
    expect(unsureDay('dentist Friday', NOW)).toBe(null)
    expect(read('dentist next Monday').day).toBe('2027-03-08')
  })
})
