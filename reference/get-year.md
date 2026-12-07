# Get a year timetable

Source: https://api.azantimes.in/reference/get-year (AzanTimes API documentation). Every page in one file: https://api.azantimes.in/llms-full.txt

`GET /v2/locations/{id}/timetables/{year}.json`

Returns every day of one calendar year, 1 January to 31 December. Dates are ISO 8601 and times are 24-hour. A year file does not change from day to day, so you can cache it.

## Path parameters

- `id` (string, required): Timetable id from List timetables, for example `kuttiady-assembly-constituency`.
- `year` (integer, required): Calendar year from 2020 to 2031. A new year is added each January.

## Returns

A timetable object with `location`, `timeZone`, `utcOffset`, `attribution`, `year`, `links` and `days`, with 365 entries or 366 in a leap year.

JSON, 43 KB

[Every field is described in Response format](https://api.azantimes.in/guides/response-format)

## Example request

```sh
curl https://api.azantimes.in/v2/locations/kuttiady-assembly-constituency/timetables/2026.json
```

## Example response

The `days` array is shortened here to the first 2 of its 365 entries.

```json
{
  "location": {
    "id": "kuttiady-assembly-constituency",
    "name": "Kuttiady",
    "type": "assembly-constituency",
    "district": "Kozhikode",
    "school": "shafii",
    "source": "Dr. Musthafa Darimi Nizami Karippur"
  },
  "timeZone": "Asia/Kolkata",
  "utcOffset": "+05:30",
  "attribution": "Prayer times: AzanTimes (azantimes.in). Timetable: Dr. Musthafa Darimi Nizami Karippur.",
  "year": 2026,
  "links": {
    "self": "/v2/locations/kuttiady-assembly-constituency/timetables/2026.json",
    "location": "/v2/locations/kuttiady-assembly-constituency.json",
    "previous": "/v2/locations/kuttiady-assembly-constituency/timetables/2025.json",
    "next": "/v2/locations/kuttiady-assembly-constituency/timetables/2027.json"
  },
  "days": [
    {
      "date": "2026-01-01",
      "fajr": "05:23",
      "sunrise": "06:47",
      "dhuhr": "12:34",
      "asr": "15:50",
      "maghrib": "18:18",
      "isha": "19:32"
    },
    {
      "date": "2026-01-02",
      "fajr": "05:24",
      "sunrise": "06:47",
      "dhuhr": "12:34",
      "asr": "15:51",
      "maghrib": "18:18",
      "isha": "19:32"
    }
  ]
}
```
