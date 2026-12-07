# Version 1

Source: https://api.azantimes.in/version-1 (AzanTimes API documentation). Every page in one file: https://api.azantimes.in/llms-full.txt

Supported

Existing integrations keep working unchanged and receive the same corrections and new timetables as version 2. New projects should use version 2.

## Endpoints

| Endpoint | Returns |
| --- | --- |
| `GET /v1/timesheets/index.json` | Timetable names |
| `GET /v1/timesheets/{location}/today.json` | The day the data was built |
| `GET /v1/timesheets/{location}/month.json` | That month |
| `GET /v1/timesheets/{location}/year.json` | That year |
| `GET /v1/timesheets/{location}/all.json` | All records |

## Moving to version 2

Each location in `locations.json` lists its version 1 name as `legacyId`, so you can map existing settings.

| Version 1 | Version 2 | Change |
| --- | --- | --- |
| `Kollam_Assembly_Constituency` | `kollam-assembly-constituency` | Lower case with hyphens |
| `01-10-2026` | `2026-10-01` | ISO 8601 date |
| `subh, duhr, asar` | `fajr, dhuhr, asr` | Common English keys |
| `4:58 AM` | `04:58` | 24-hour time |
| `year.json` | `2026.json` | Named years that never change meaning |
