# Madrid Rain

<!-- impeccable:product-schema 1 -->

## Platform
web

## Product Purpose
Count the days it has rained in Madrid using a real weather API.

## Capabilities and Constraints
The user requests a beautiful Impeccable-designed web app with the simplest practical frontend and backend, no decision questions, and code review without running tests. No existing application or visual assets exist.

## Implementation Assumptions
- Audience: people looking back at Madrid's rainfall, not seeking a forecast.
- One representative city-centre coordinate, not all neighbourhoods.
- A rainy day means at least 0.1 mm of rain; offer 1 mm as an alternative threshold.
- Use ERA5 historical reanalysis, with a conservative six-day publication buffer. Missing data is not dry weather. Today and future dates never count.
- Local Node server and vanilla browser code, without packages, accounts, keys, or a database. No deployment authorized.
- Interface and technical artifacts use English by default.

## Evidence on Hand
Open-Meteo historical API documentation: https://open-meteo.com/en/docs/historical-weather-api . ERA5 has a five-day delay and supports daily rain_sum. These are modelled historical estimates, not a station's certified observations.
