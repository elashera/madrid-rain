# Madrid Rain

<!-- impeccable:product-schema 1 -->

## Platform
web

## Product Purpose
Count the days it has rained in Madrid using a real weather API.

## Capabilities and Constraints
The user requests a beautiful Impeccable-designed web app with the simplest practical frontend and backend, no decision questions, and code review without running tests. The existing meteorological atlas is the visual foundation; extend it rather than replace it.

## Implementation Assumptions
- Audience: people looking back at Madrid's rainfall, not seeking a forecast.
- Annual totals use one representative city-centre coordinate. A separate hourly inspector samples actual IFS grid centres across Madrid and surroundings from 2017-01-02; older dates use central ERA5 only. No neighbourhood/street precision is claimed.
- A rainy day means at least 0.1 mm of rain; offer 1 mm as an alternative threshold.
- Use ERA5 historical reanalysis, with a conservative six-day publication buffer. Missing data is not dry weather. Today and future dates never count.
- Local Node server and vanilla browser code, without packages, accounts, keys, or a database. No deployment authorized.
- Interface and technical artifacts use English by default.

## Evidence on Hand
Open-Meteo historical API documentation: https://open-meteo.com/en/docs/historical-weather-api . ERA5 has a five-day delay and supports daily rain_sum. These are modelled historical estimates, not a station's certified observations.

## Hourly and Spatial Detail
User authorized hourly records, more statistics and a Madrid rainfall map. Rainfall intervals use UTC instants converted to Madrid time, not a fixed 24-slot assumption. The annual daily ERA5 series is retained; hourly IFS totals may differ and are labelled separately. Official current municipal geometry is locally vendored and attributed to Ayuntamiento de Madrid (CC BY 4.0). Missing values remain unknown in every view.
