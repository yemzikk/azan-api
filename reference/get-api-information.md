# Get API information

Source: https://api.azantimes.in/reference/get-api-information (AzanTimes API documentation). Every page in one file: https://api.azantimes.in/llms-full.txt

`GET /v2/index.json`

Returns the prayer keys, available years, links and a `dataVersion` that changes whenever a timetable is corrected or added. Check it to know when to refresh cached files.

## Path parameters

This endpoint takes no parameters.

## Returns

An API information object.

JSON, 1 KB

[Every field is described in Response format](https://api.azantimes.in/guides/response-format)

## Example request

```sh
curl https://api.azantimes.in/v2/index.json
```

## Example response

```json
{
  "name": "AzanTimes prayer times API",
  "version": "2",
  "dataVersion": "0ad2bf97751f",
  "timeZone": "Asia/Kolkata",
  "utcOffset": "+05:30",
  "years": {
    "first": 2020,
    "last": 2031
  },
  "locationCount": 191,
  "prayers": [
    {
      "key": "fajr",
      "name": "Fajr",
      "alsoKnownAs": [
        "Subh"
      ],
      "v1": "subh",
      "kind": "prayer"
    },
    {
      "key": "sunrise",
      "name": "Sunrise",
      "alsoKnownAs": [
        "Shuruq"
      ],
      "v1": "sunrise",
      "kind": "sun"
    },
    {
      "key": "dhuhr",
      "name": "Dhuhr",
      "alsoKnownAs": [
        "Zuhr",
        "Luhr"
      ],
      "v1": "duhr",
      "kind": "prayer"
    },
    {
      "key": "asr",
      "name": "Asr",
      "alsoKnownAs": [
        "Asar"
      ],
      "v1": "asar",
      "kind": "prayer"
    },
    {
      "key": "maghrib",
      "name": "Maghrib",
      "alsoKnownAs": [],
      "v1": "maghrib",
      "kind": "prayer"
    },
    {
      "key": "isha",
      "name": "Isha",
      "alsoKnownAs": [],
      "v1": "isha",
      "kind": "prayer"
    }
  ],
  "links": {
    "locations": "/v2/locations.json",
    "nearest": "/v2/nearest?lat={latitude}&lng={longitude}",
    "location": "/v2/locations/{id}.json",
    "timetable": "/v2/locations/{id}/timetables/{year}.json",
    "perpetual": "/v2/locations/{id}/timetables/perpetual.json",
    "openapi": "/v2/openapi.json",
    "documentation": "https://api.azantimes.in/",
    "legacy": "/v1/timesheets/index.json"
  },
  "licence": {
    "name": "CC0 1.0",
    "url": "https://creativecommons.org/publicdomain/zero/1.0/",
    "attribution": "Prayer times: AzanTimes (azantimes.in)"
  }
}
```
