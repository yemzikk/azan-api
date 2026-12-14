# Find nearest timetables

Source: https://api.azantimes.in/reference/find-nearest (AzanTimes API documentation). Every page in one file: https://api.azantimes.in/llms-full.txt

`GET /v2/nearest`

Send a latitude and longitude and get the nearest timetables, closest first, with the distance to each. By default it lists up to 8 within 70 km, as Use my location does on the AzanTimes prayer page. Some places have more than one timetable, so show the list and let people choose the one their masjid follows.

## Query parameters

- `lat` (number, required): Latitude in decimal degrees, north positive, for example `11.2588`. Also accepted as `latitude`.
- `lng` (number, required): Longitude in decimal degrees, east positive, for example `75.7804`. Also accepted as `lon`, `long` or `longitude`.
- `limit` (integer, optional): The most timetables to return, 1 to 50. Default 8.
- `radius` (integer, optional): Only timetables within this many kilometres, 1 to 1000. Default 70.
- `school` (string, optional): `shafii` or `hanafi`, to list only that school.
- `type` (string, optional): `assembly-constituency` or `calendar`, to list only that type.

## Returns

An object with `query`, `count`, `dataVersion`, `links` and a `locations` array. Each entry is the same as in List timetables, with `distanceKm` added. You may get fewer than `limit` timetables when only a few are within the radius, and the array is empty when none are.

JSON, 6 KB

[Every field is described in Response format](https://api.azantimes.in/guides/response-format)

> Distances are measured in a straight line to the point each timetable is prepared for. Prayer times change by about one minute for every 27 km east or west, so the nearest timetables give times very close to your own place.

> Unlike the other endpoints, this one is not a static file. If your app works offline, fetch [List timetables](https://api.azantimes.in/reference/list-timetables) once and measure the distances on the device instead.

> A missing, misspelt or out-of-range parameter returns `400 Bad Request` with an `error.message` that says what to change.

## Example request

```sh
curl "https://api.azantimes.in/v2/nearest?lat=11.2588&lng=75.7804"
```

## Example response

The `locations` array is shortened here to the first 2 of its 8 entries.

```json
{
  "query": {
    "latitude": 11.2588,
    "longitude": 75.7804,
    "limit": 8,
    "radius": 70,
    "school": null,
    "type": null
  },
  "count": 8,
  "dataVersion": "0ad2bf97751f",
  "links": {
    "self": "/v2/nearest?lat=11.2588&lng=75.7804",
    "locations": "/v2/locations.json",
    "location": "/v2/locations/{id}.json",
    "documentation": "https://api.azantimes.in/reference/find-nearest"
  },
  "locations": [
    {
      "id": "kozhikode-south-assembly-constituency",
      "name": "Kozhikode South",
      "distanceKm": 0.5,
      "type": "assembly-constituency",
      "district": "Kozhikode",
      "school": "shafii",
      "source": {
        "name": "Dr. Musthafa Darimi Nizami Karippur",
        "description": "Perpetual prayer timetable for each Assembly constituency in Kerala, prepared with the approval of the Samastha Kerala Islam Matha Vidyabhyasa Board.",
        "url": "https://www.musthafadarimikaripur.com",
        "year": null
      },
      "coordinates": {
        "latitude": 11.263,
        "longitude": 75.782,
        "basis": "calculation-point"
      },
      "legacyId": "Kozhikode_South_Assembly_Constituency",
      "links": {
        "self": "/v2/locations/kozhikode-south-assembly-constituency.json",
        "timetable": "/v2/locations/kozhikode-south-assembly-constituency/timetables/{year}.json",
        "perpetual": "/v2/locations/kozhikode-south-assembly-constituency/timetables/perpetual.json",
        "dashboard": "https://azantimes.in/kozhikode-south-assembly-constituency",
        "legacy": "/v1/timesheets/Kozhikode_South_Assembly_Constituency/year.json"
      }
    },
    {
      "id": "chandrika-hanafi",
      "name": "Chandrika Hanafi",
      "distanceKm": 1.6,
      "type": "calendar",
      "district": null,
      "school": "hanafi",
      "source": {
        "name": "Chandrika Hanafi",
        "description": null,
        "url": null,
        "year": null
      },
      "coordinates": {
        "latitude": 11.245,
        "longitude": 75.776,
        "basis": "town"
      },
      "legacyId": "CHANDRIKA_HANAFI",
      "links": {
        "self": "/v2/locations/chandrika-hanafi.json",
        "timetable": "/v2/locations/chandrika-hanafi/timetables/{year}.json",
        "perpetual": "/v2/locations/chandrika-hanafi/timetables/perpetual.json",
        "dashboard": "https://azantimes.in/chandrika-hanafi",
        "legacy": "/v1/timesheets/CHANDRIKA_HANAFI/year.json"
      }
    }
  ]
}
```
