import { expect, test } from 'vitest'
import { daysBetween, summarise, todayIso, type DatedEvent, type EventType } from './status'

const TODAY = '2030-03-01'
const QUIET = 30

/** Builds events from "type date" pairs; ids follow the order given. */
const events = (...rows: [EventType, string][]): DatedEvent[] =>
  rows.map(([type, occurred_on], i) => ({ id: i + 1, type, occurred_on }))

const status = (...rows: [EventType, string][]) => summarise(events(...rows), TODAY, QUIET).status

test('no events means the application is only saved', () => {
  expect(summarise([], TODAY, QUIET)).toEqual({
    status: 'saved',
    stage: null,
    appliedOn: null,
    lastActivityOn: null,
  })
})

test('status is the furthest stage reached', () => {
  expect(status(['applied', '2030-02-10'], ['screen', '2030-02-20'])).toBe('screen')
})

test('a stage can be skipped', () => {
  expect(status(['applied', '2030-02-10'], ['interview', '2030-02-20'])).toBe('interview')
})

test('a response after an interview does not move the application backwards', () => {
  expect(
    status(['applied', '2030-02-01'], ['interview', '2030-02-15'], ['response', '2030-02-20']),
  ).toBe('interview')
})

test('a terminal event decides the status', () => {
  expect(status(['applied', '2030-02-01'], ['rejected', '2030-02-10'])).toBe('rejected')
  expect(
    status(['applied', '2030-01-05'], ['offer', '2030-02-01'], ['withdrawn', '2030-02-03']),
  ).toBe('withdrawn')
  expect(
    status(['applied', '2030-01-05'], ['offer', '2030-02-01'], ['accepted', '2030-02-03']),
  ).toBe('accepted')
})

test('a response after a rejection leaves it rejected', () => {
  expect(
    status(['applied', '2030-02-01'], ['rejected', '2030-02-10'], ['response', '2030-02-12']),
  ).toBe('rejected')
})

test('a company that comes back after a rejection reopens the application', () => {
  const summary = summarise(
    events(['applied', '2030-01-10'], ['rejected', '2030-01-20'], ['interview', '2030-02-25']),
    TODAY,
    QUIET,
  )
  expect(summary.status).toBe('interview')
})

test('events on the same day are ordered by when they were entered', () => {
  expect(status(['interview', '2030-02-20'], ['rejected', '2030-02-20'])).toBe('rejected')
  expect(status(['rejected', '2030-02-20'], ['interview', '2030-02-20'])).toBe('interview')
})

test('events are ordered by date even when entered out of order', () => {
  expect(status(['rejected', '2030-02-20'], ['applied', '2030-02-01'])).toBe('rejected')
})

test('silence after applying becomes "no reply" once the threshold passes', () => {
  expect(status(['applied', '2030-01-30'])).toBe('applied') // exactly 30 days: not yet
  expect(status(['applied', '2030-01-29'])).toBe('no_reply')
})

test('silence after any later contact becomes "went quiet"', () => {
  expect(status(['applied', '2030-01-01'], ['interview', '2030-01-15'])).toBe('went_quiet')
  expect(status(['applied', '2030-01-01'], ['response', '2030-01-15'])).toBe('went_quiet')
})

test('a response restarts the quiet clock', () => {
  expect(status(['applied', '2030-01-01'], ['response', '2030-02-20'])).toBe('applied')
})

test('a finished application never goes quiet', () => {
  expect(status(['applied', '2029-01-01'], ['rejected', '2029-01-10'])).toBe('rejected')
})

test('the summary reports stage, applied date and last activity', () => {
  expect(
    summarise(
      events(['applied', '2030-02-01'], ['screen', '2030-02-10'], ['rejected', '2030-02-12']),
      TODAY,
      QUIET,
    ),
  ).toEqual({
    status: 'rejected',
    stage: 'screen',
    appliedOn: '2030-02-01',
    lastActivityOn: '2030-02-12',
  })
})

test('daysBetween counts whole days across a month boundary', () => {
  expect(daysBetween('2030-01-30', '2030-03-01')).toBe(30)
})

test('todayIso uses the local calendar date', () => {
  expect(todayIso(new Date(2030, 0, 5, 23, 59))).toBe('2030-01-05')
})
