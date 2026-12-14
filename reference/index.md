# API reference

Source: https://api.azantimes.in/reference/ (AzanTimes API documentation). Every page in one file: https://api.azantimes.in/llms-full.txt

All endpoints use `GET` and return JSON from `https://api.azantimes.in`. Ids are lower case with hyphens. Each endpoint has its own page with a Try it panel.

| Endpoint | Description | Size |
| --- | --- | --- |
| [`GET /v2/locations.json`](https://api.azantimes.in/reference/list-timetables) List timetables | Every timetable with its district, school and coordinates | `156 KB` |
| [`GET /v2/nearest`](https://api.azantimes.in/reference/find-nearest) Find nearest timetables | The timetables nearest a latitude and longitude | `6 KB` |
| [`GET /v2/locations/{id}.json`](https://api.azantimes.in/reference/get-timetable) Get a timetable | One timetable, with the years available | `1 KB` |
| [`GET /v2/locations/{id}/timetables/{year}.json`](https://api.azantimes.in/reference/get-year) Get a year timetable (Most used) | Every day of one calendar year | `43 KB` |
| [`GET /v2/locations/{id}/timetables/perpetual.json`](https://api.azantimes.in/reference/get-perpetual) Get the perpetual timetable | The 366-day table, valid for any year | `42 KB` |
| [`GET /v2/index.json`](https://api.azantimes.in/reference/get-api-information) Get API information | Prayer keys, years, links and dataVersion | `1 KB` |

## How the files fit together

Every file carries links to the next, so you can start at the index and follow them.

- `api.azantimes.in/v2/`
  - `index.json`: About the API
  - `locations.json`: 191 timetables
  - `nearest?lat=&lng=`: Nearest timetables
  - `openapi.json`: OpenAPI 3.1
  - `locations/`
    - `{id}.json`: One timetable
    - `{id}/timetables/`
      - `{year}.json`: One year
      - `perpetual.json`: Any year

## Path parameters

- `id` (string, required): Timetable id from List timetables, for example `kuttiady-assembly-constituency`.
- `year` (integer, required): Calendar year from 2020 to 2031. A new year is added each January.

[Download the OpenAPI 3.1 description](https://api.azantimes.in/v2/openapi.json)
