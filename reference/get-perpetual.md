# Get the perpetual timetable

Source: https://api.azantimes.in/reference/get-perpetual (AzanTimes API documentation). Every page in one file: https://api.azantimes.in/llms-full.txt

`GET /v2/locations/{id}/timetables/perpetual.json`

Returns the 366-day table the timetable is based on, including 29 February. It is valid for any year; skip 29 February outside leap years.

## Path parameters

- `id` (string, required): Timetable id from List timetables, for example `kuttiady-assembly-constituency`.

## Returns

A timetable object whose `days` use `month` and `day` instead of `date`.

JSON, 42 KB

[Every field is described in Response format](https://api.azantimes.in/guides/response-format)

## Example request

```sh
curl https://api.azantimes.in/v2/locations/kuttiady-assembly-constituency/timetables/perpetual.json
```

## Example response

The `days` array is shortened here to the first 2 of its 366 entries.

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
  "links": {
    "self": "/v2/locations/kuttiady-assembly-constituency/timetables/perpetual.json",
    "location": "/v2/locations/kuttiady-assembly-constituency.json"
  },
  "days": [
    {
      "month": 1,
      "day": 1,
      "fajr": "05:23",
      "sunrise": "06:47",
      "dhuhr": "12:34",
      "asr": "15:50",
      "maghrib": "18:18",
      "isha": "19:32"
    },
    {
      "month": 1,
      "day": 2,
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
