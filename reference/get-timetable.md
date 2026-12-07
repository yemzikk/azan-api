# Get a timetable

Source: https://api.azantimes.in/reference/get-timetable (AzanTimes API documentation). Every page in one file: https://api.azantimes.in/llms-full.txt

`GET /v2/locations/{id}.json`

Returns one timetable with its district, school, source calendar, coordinates and the years available.

## Path parameters

- `id` (string, required): Timetable id from List timetables, for example `kuttiady-assembly-constituency`.

## Returns

A location object, with links to its year files, its perpetual file and its page on the prayer dashboard.

JSON, 1 KB

[Every field is described in Response format](https://api.azantimes.in/guides/response-format)

## Example request

```sh
curl https://api.azantimes.in/v2/locations/kuttiady-assembly-constituency.json
```

## Example response

```json
{
  "id": "kuttiady-assembly-constituency",
  "name": "Kuttiady",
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
    "latitude": 11.659,
    "longitude": 75.757,
    "basis": "calculation-point"
  },
  "legacyId": "Kuttiady_Assembly_Constituency",
  "links": {
    "self": "/v2/locations/kuttiady-assembly-constituency.json",
    "timetable": "/v2/locations/kuttiady-assembly-constituency/timetables/{year}.json",
    "perpetual": "/v2/locations/kuttiady-assembly-constituency/timetables/perpetual.json",
    "dashboard": "https://azantimes.in/kuttiady-assembly-constituency",
    "legacy": "/v1/timesheets/Kuttiady_Assembly_Constituency/year.json"
  },
  "years": {
    "first": 2020,
    "last": 2031
  }
}
```
