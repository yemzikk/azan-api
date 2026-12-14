# List timetables

Source: https://api.azantimes.in/reference/list-timetables (AzanTimes API documentation). Every page in one file: https://api.azantimes.in/llms-full.txt

`GET /v2/locations.json`

Returns every timetable, sorted by name, with its district, school (Shafi’i or Hanafi), source calendar and coordinates. Fetch it once and use the coordinates to suggest the nearest timetable, or let [Find nearest timetables](https://api.azantimes.in/reference/find-nearest) do it for you.

## Path parameters

This endpoint takes no parameters.

## Returns

An object with `count`, `dataVersion`, `links` and a `locations` array of 191 entries.

JSON, 156 KB

[Every field is described in Response format](https://api.azantimes.in/guides/response-format)

## Example request

```sh
curl https://api.azantimes.in/v2/locations.json
```

## Example response

The `locations` array is shortened here to the first 2 of its 191 entries.

```json
{
  "count": 191,
  "dataVersion": "0ad2bf97751f",
  "links": {
    "self": "/v2/locations.json",
    "location": "/v2/locations/{id}.json"
  },
  "locations": [
    {
      "id": "adoor-assembly-constituency",
      "name": "Adoor",
      "type": "assembly-constituency",
      "district": "Pathanamthitta",
      "school": "shafii",
      "source": {
        "name": "Dr. Musthafa Darimi Nizami Karippur",
        "description": "Perpetual prayer timetable for each Assembly constituency in Kerala, prepared with the approval of the Samastha Kerala Islam Matha Vidyabhyasa Board.",
        "url": "https://www.musthafadarimikaripur.com",
        "year": null
      },
      "coordinates": {
        "latitude": 9.151,
        "longitude": 76.737,
        "basis": "calculation-point"
      },
      "legacyId": "Adoor_Assembly_Constituency",
      "links": {
        "self": "/v2/locations/adoor-assembly-constituency.json",
        "timetable": "/v2/locations/adoor-assembly-constituency/timetables/{year}.json",
        "perpetual": "/v2/locations/adoor-assembly-constituency/timetables/perpetual.json",
        "dashboard": "https://azantimes.in/adoor-assembly-constituency",
        "legacy": "/v1/timesheets/Adoor_Assembly_Constituency/year.json"
      }
    },
    {
      "id": "alappuzha-assembly-constituency",
      "name": "Alappuzha",
      "type": "assembly-constituency",
      "district": "Alappuzha",
      "school": "shafii",
      "source": {
        "name": "Dr. Musthafa Darimi Nizami Karippur",
        "description": "Perpetual prayer timetable for each Assembly constituency in Kerala, prepared with the approval of the Samastha Kerala Islam Matha Vidyabhyasa Board.",
        "url": "https://www.musthafadarimikaripur.com",
        "year": null
      },
      "coordinates": {
        "latitude": 9.501,
        "longitude": 76.341,
        "basis": "calculation-point"
      },
      "legacyId": "Alappuzha_Assembly_Constituency",
      "links": {
        "self": "/v2/locations/alappuzha-assembly-constituency.json",
        "timetable": "/v2/locations/alappuzha-assembly-constituency/timetables/{year}.json",
        "perpetual": "/v2/locations/alappuzha-assembly-constituency/timetables/perpetual.json",
        "dashboard": "https://azantimes.in/alappuzha-assembly-constituency",
        "legacy": "/v1/timesheets/Alappuzha_Assembly_Constituency/year.json"
      }
    }
  ]
}
```
