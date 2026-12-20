import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, kindOf, parseCsv, parseIcs, parseWearableCsv } from '../src/lib/connectors';

const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'DTSTART:20270105T143000Z', 'SUMMARY:Zone 2 ride', 'LOCATION:Outdoor', 'END:VEVENT',
  'BEGIN:VEVENT', 'DTSTART;TZID=America/New_York:20270106T093000', 'SUMMARY:Follow-up call\\, with Alex', 'END:VEVENT',
  'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20270107', 'SUMMARY:All-day conference', 'END:VEVENT',
  'BEGIN:VEVENT', 'DTSTART:20270108T100000Z', 'SUMMARY:Cancelled visit', 'STATUS:CANCELLED', 'END:VEVENT',
  'BEGIN:VEVENT', 'DTSTART:20270109T100000Z', 'SUMMARY:A very long title that was folded', 'END:VEVENT', 'END:VCALENDAR',
].join('\r\n');

test('connectors — an .ics export yields its timed events, with the day and kind kept', () => {
  const out = parseIcs(ICS);
  assert.equal(out.skipped, 2, 'an all-day event and a cancelled one are skipped');
  assert.deepEqual(out.events.map((e) => [e.title, e.kind]), [['Zone 2 ride', 'training'], ['Follow-up call, with Alex', 'meeting'], ['A very long title that was folded', 'personal']]);
  assert.equal(out.events[0].starts_at, '2027-01-05T14:30:00.000Z');
  assert.equal(out.events[0].location, 'Outdoor');
  // a zoned (wall-clock) time is read as the local time of this device, not shifted
  const local = new Date(out.events[1].starts_at);
  assert.equal(local.getHours(), 9);
  assert.equal(local.getDate(), 6);
});

test('connectors — folded lines are joined and an empty or foreign file imports nothing', () => {
  const folded = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:First part\r\n  continued\r\nDTSTART:20270102T080000Z\r\nEND:VEVENT\r\nEND:VCALENDAR';
  assert.equal(parseIcs(folded).events[0].title, 'First part continued', 'only the one folding space is removed');
  assert.deepEqual(parseIcs(''), { events: [], skipped: 0 });
  assert.equal(parseIcs('name,value\na,1\n').events.length, 0);
});

test('connectors — the plan can be exported as a file that parses back', () => {
  const file = buildIcs([{ title: 'Team sync; planning', starts_at: '2027-02-01T15:00:00.000Z', location: 'Room 1' }], 'My plan');
  assert.match(file, /X-WR-CALNAME:My plan/);
  assert.match(file, /SUMMARY:Team sync\\; planning/);
  assert.match(file, /DTEND:20270201T153000Z/);
  assert.equal(parseIcs(file).events[0].title, 'Team sync; planning');
});

test('connectors — a wearable export gives the latest sleep, HRV and resting heart rate', () => {
  const whoop = 'Date,Sleep duration (min),Heart rate variability (ms),Resting heart rate (bpm)\n2027-01-01,410,48,54\n2027-01-03,455,61,51\n2027-01-02,380,55,53\n';
  const w = parseWearableCsv(whoop);
  assert.deepEqual([w?.sleep_hours, w?.hrv_ms, w?.rhr, w?.rows, w?.source], [7.6, 61, 51, 3, 'WHOOP']);
  assert.equal(w?.recorded_at, new Date('2027-01-03').toISOString());
  const oura = 'day;rmssd_5min;average_hr;total_sleep_duration\n2027-01-02;44;58;28800\n';
  const o = parseWearableCsv(oura);
  assert.deepEqual([o?.sleep_hours, o?.hrv_ms, o?.rhr, o?.source], [8, 44, 58, 'Oura']);
});

test('connectors — values that cannot be a person\'s readings are ignored', () => {
  const bad = 'Date,Heart rate variability (ms),Resting heart rate (bpm),Total sleep duration (min)\n2027-01-01,9000,12,5\n';
  assert.equal(parseWearableCsv(bad), null, 'a file whose only row is impossible is not treated as a reading');
  assert.equal(parseWearableCsv('a,b\n1,2\n'), null, 'a file with no recognised column is not a wearable export');
});

test('connectors — CSV reading handles quoted fields and picks the delimiter', () => {
  const t = parseCsv('"Name; with separators";"HRV"\n"Alex ""A"" Rivera";48\n')!;
  assert.deepEqual(t.headers, ['name; with separators', 'hrv']);
  assert.deepEqual(t.rows, [['Alex "A" Rivera', '48']]);
  assert.equal(kindOf('Dentist appointment'), 'appointment');
  assert.equal(kindOf('Swim session'), 'training');
  assert.equal(kindOf('Buy milk'), 'personal');
});
