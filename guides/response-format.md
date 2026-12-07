# Response format

Source: https://api.azantimes.in/guides/response-format (AzanTimes API documentation). Every page in one file: https://api.azantimes.in/llms-full.txt

Each timetable file starts with the location, the time zone and a suggested credit line, followed by `days`. Times mark the start of each prayer in 24-hour form, local to Kerala.

## File fields

| Field | Type | Description |
| --- | --- | --- |
| `location` | `object` | id, name, type, district, school and source |
| `timeZone` | `string` | Always `Asia/Kolkata` |
| `utcOffset` | `string` | Always `+05:30` |
| `attribution` | `string` | A suggested credit line |
| `year` | `integer` | The calendar year. Year files only. |
| `links` | `object` | self, location, and the previous and next year |
| `days` | `array` | One entry per day, described below |

## Day fields

| Field | Type | Description | Example |
| --- | --- | --- | --- |
| `date` | `string` | ISO 8601 date. Perpetual files use `month` and `day` instead. | `2026-11-23` |
| `fajr` | `string` | Subh (Fajr) | `05:05` |
| `sunrise` | `string` | Sunrise, when Subh time ends | `06:28` |
| `dhuhr` | `string` | Dhuhr, also called Zuhr or Luhr | `12:17` |
| `asr` | `string` | Asr. Hanafi timetables give a later time. | `15:34` |
| `maghrib` | `string` | Maghrib | `18:03` |
| `isha` | `string` | Isha | `19:16` |

Examples are from the Kuttiady timetable for 23 November 2026.

> **Shafi’i and Hanafi timetables.** Most timetables follow the Shafi’i school; 14 follow the Hanafi school and give a later Asr. On 23 November 2026, the Albusthan Thiruvananthapuram timetables give Asr at **15:34** (Shafi’i) and **16:26** (Hanafi). Read `school` on each location and show it, so people can pick the one their masjid follows.
