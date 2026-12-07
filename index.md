# AzanTimes API

Source: https://api.azantimes.in/ (AzanTimes API documentation). Every page in one file: https://api.azantimes.in/llms-full.txt

A read-only JSON API for Kerala prayer timetables. It covers all 140 Assembly constituencies and 51 regional calendars that masjids follow, for every year from 2020 to 2031. No API key or sign-up is needed.

- Base URL: `https://api.azantimes.in`
- Format: JSON over HTTPS, GET only
- Authentication: None required
- Data licence: CC0 1.0, public domain
- Timetables: 191
- Assembly constituencies: 140
- Regional calendars: 51
- Districts: 14
- Years: 2020 to 2031

## Authentication

None. Every endpoint is public and read-only, with no API key, token or sign-up. Responses carry these headers:

| Header | What it means for you |
| --- | --- |
| `Access-Control-Allow-Origin: *` | Call the API directly from a web page on any site. |
| `Access-Control-Allow-Methods: GET, HEAD, OPTIONS` | Requests are read-only. |
| `Content-Type: application/json` | Check it before parsing. A missing file can return an HTML page. |

## Explore the documentation

- [Quick start](https://api.azantimes.in/quick-start): Show today’s prayer times in a few lines of code.
- [API reference](https://api.azantimes.in/reference/): Five endpoints, each with its own Try it panel.
- [Response format](https://api.azantimes.in/guides/response-format): Every field in a timetable file.
- [Best practices](https://api.azantimes.in/guides/best-practices): Choosing a timetable, caching and errors.
