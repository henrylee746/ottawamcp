# Tool contracts

Every tool of the ottawamcp server, with its arguments and the structured result it returns. This file is generated from the tool definitions by `bun run build:contracts`, and a test fails when it is out of date. Edit the tool, not this file.

Every tool also returns a short text summary next to the structured result. A failed call sets `isError` and returns text that starts with one of the error codes below.

| Tool | What it does |
| --- | --- |
| [`commute_advice`](#commute_advice) | Plan a transit trip |
| [`find_place`](#find_place) | Find Ottawa address or place |
| [`find_route`](#find_route) | Find OC Transpo or STO route |
| [`find_stop`](#find_stop) | Find OC Transpo stop |
| [`live_buses`](#live_buses) | Live bus positions |
| [`next_departures`](#next_departures) | Next departures |
| [`park_and_ride`](#park_and_ride) | Park & Ride lots |
| [`road_events`](#road_events) | Ottawa road events |

## commute_advice

**Plan a transit trip** (read-only, reads live feeds)

Plan a trip on OC Transpo (bus and O-Train) and STO buses in Gatineau between two places in Ottawa or Gatineau, and list the City of Ottawa road events on the streets its buses use. Use it for "how do I get from A to B", "when should I leave" or "what could affect my commute". Give depart_at (default now) or arrive_by. Each place is a stop_code or a latitude and longitude: call find_stop first for a stop or station name, or find_place for a street address or landmark. Buses in the next few hours run at OC Transpo’s live predicted times, and cancelled ones are left out, when live_check is "checked". The O-Train, STO and later trips use the timetable. Stops and rides say whether they take a wheelchair when the feed publishes it. Set walk_limit_m for a shorter or longer walk, and park_and_ride for one option that drives to a lot first. Each ride lists the OC Transpo alerts that name its route or stops, but trip times do not account for them. A road event on the route does not say whether or how long a bus will be held up.

### Arguments

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `from` | object | yes | Where the trip starts: either stop_code, or latitude and longitude. |
| `from.stop_code` | string | no | A 4-digit OC Transpo stop code (from find_stop). |
| `from.latitude` | number | no | Latitude in degrees. Requires longitude. Range -90 to 90. |
| `from.longitude` | number | no | Longitude in degrees. Requires latitude. Range -180 to 180. |
| `to` | object | yes | Where the trip ends: either stop_code, or latitude and longitude. |
| `to.stop_code` | string | no | A 4-digit OC Transpo stop code (from find_stop). |
| `to.latitude` | number | no | Latitude in degrees. Requires longitude. Range -90 to 90. |
| `to.longitude` | number | no | Longitude in degrees. Requires latitude. Range -180 to 180. |
| `depart_at` | string | no | Leave at or after this time. ISO 8601. With an offset ("2026-12-18T08:00-05:00") it is exact; without one ("2026-12-18T08:00") it is Ottawa local time. Defaults to now. Not with arrive_by. |
| `arrive_by` | string | no | Arrive at or before this time. ISO 8601. With an offset ("2026-12-18T08:00-05:00") it is exact; without one ("2026-12-18T08:00") it is Ottawa local time. Not with depart_at. |
| `language` | `"en"` \| `"fr"` | no | Language of road event and OC Transpo alert text. Default `"en"`. |
| `limit` | integer | no | Maximum number of transit options to return. Default `3`. Range 1 to 5. |
| `walk_limit_m` | integer | no | How far the rider will walk to the first stop and from the last one, in straight-line metres. Default 800. Walks between vehicles scale with it (300 m at the default). Walking speed does not change. Range 100 to 2000. |
| `park_and_ride` | boolean | no | Also return one option that drives to a Park & Ride lot and takes transit from there. The drive is a straight-line distance, not a route, and its time is not counted: that option leaves from the lot. Default `false`. |

### Result

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `from` | object | yes |  |
| `from.latitude` | number | yes |  |
| `from.longitude` | number | yes |  |
| `from.stop_code` | string \| null | yes |  |
| `from.stop_name` | string \| null | yes |  |
| `to` | object | yes |  |
| `to.latitude` | number | yes |  |
| `to.longitude` | number | yes |  |
| `to.stop_code` | string \| null | yes |  |
| `to.stop_name` | string \| null | yes |  |
| `request` | object | yes |  |
| `request.kind` | `"depart_at"` \| `"arrive_by"` | yes |  |
| `request.time` | string | yes |  |
| `request.walk_limit_m` | integer | yes | The straight-line walk to or from a stop that was searched. |
| `request.change_walk_limit_m` | integer | yes | The straight-line walk between vehicles that was searched. |
| `live_check` | object | yes | Whether OC Transpo’s live data was available for this answer. |
| `live_check.status` | `"checked"` | yes |  |
| `live_check.as_of` | string | yes | When OC Transpo made its live data. |
| `alert_check` | object | yes | Whether OC Transpo’s alerts feed was read for this answer. as_of is when it was read. |
| `alert_check.status` | `"checked"` | yes |  |
| `alert_check.as_of` | string | yes | When OC Transpo made its live data. |
| `options` | object[] | yes |  |
| `options[].park_and_ride` | object \| null | yes | The lot this option drives to first, or null for the others. Its leave_at, duration and legs start at the lot. |
| `options[].park_and_ride.lot_id` | integer | yes |  |
| `options[].park_and_ride.name` | string | yes |  |
| `options[].park_and_ride.latitude` | number | yes |  |
| `options[].park_and_ride.longitude` | number | yes |  |
| `options[].park_and_ride.straight_line_m` | integer | yes | From the trip start to the lot in a straight line. Driving is longer, and its time is not known. |
| `options[].park_and_ride.permits_required` | boolean \| null | yes | Whether the City says a permit is required. null when the feed does not say. |
| `options[].park_and_ride.free_parking_available` | boolean \| null | yes | Whether the City says free parking is available. null when the feed does not say. Hours are in notes, when the City publishes them. |
| `options[].park_and_ride.notes` | string \| null | yes | The City’s note for this lot, in the requested language. |
| `options[].leave_at` | string | yes |  |
| `options[].arrive_at` | string | yes |  |
| `options[].duration_minutes` | integer | yes |  |
| `options[].transfers` | integer | yes |  |
| `options[].walk_metres` | integer | yes |  |
| `options[].labels` | `"earliest_arrival"` \| `"latest_departure"` \| `"fewest_transfers"` \| `"no_road_events"`[] | yes | How this option compares with the others returned, leaving out the Park & Ride one, whose drive is not timed. no_road_events: none were found on its bus legs. |
| `options[].legs` | object[] | yes |  |
| `road_check` | object | yes |  |
| `road_check.status` | `"checked"` | yes |  |
| `road_check.events_not_placed` | integer | yes | Active or unreadable City events that have no usable location, so could not be matched. |
| `notes` | string[] | yes |  |

## find_place

**Find Ottawa address or place** (read-only, reads live feeds)

Find an Ottawa or Gatineau street address, landmark or neighbourhood and return its latitude and longitude for commute_advice, road_events or park_and_ride. For OC Transpo stops or stations, use find_stop instead.

### Arguments

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `query` | string | yes | An Ottawa or Gatineau street address, landmark or neighbourhood, e.g. "110 Laurier Ave W" or "Carleton University". Spell it as written on a sign: misspellings and postal codes are not found. |
| `language` | `"en"` \| `"fr"` | no | Language of returned place names and addresses. Default `"en"`. |
| `limit` | integer | no | Maximum number of places to return. Default `5`. Range 1 to 10. |

### Result

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `places` | object[] | yes |  |
| `places[].name` | string | yes |  |
| `places[].address` | string \| null | yes |  |
| `places[].latitude` | number | yes |  |
| `places[].longitude` | number | yes |  |
| `places[].name_en` | string | no |  |
| `places[].name_fr` | string | no |  |

## find_route

**Find OC Transpo or STO route** (read-only, reads the timetable only)

Find OC Transpo and STO routes by number or by words from the route name or a destination. Returns each route's agency, mode, its name as the timetable prints it (for most OC Transpo routes the two ends, such as "Lees <> Bayshore") and the destinations its trips display. Use this to learn where a route runs or which routes go to a place. To find stops, use find_stop. Does not give a route's stops or times. Use next_departures for those.

### Arguments

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `query` | string | yes | A route number such as "7", "97" or "O-Train 1", or words from the route's name or a destination, e.g. "Bayshore" or "Hurdman". |
| `limit` | integer | no | Maximum number of routes to return. Default `10`. Range 1 to 50. |

### Result

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `routes` | object[] | yes |  |
| `routes[].route` | string | yes | The route number riders see. |
| `routes[].agency` | `"oc-transpo"` \| `"sto"` | yes | oc-transpo, or sto for STO buses in Gatineau. Both agencies number routes, so one number can name two routes. |
| `routes[].mode` | `"o-train"` \| `"bus"` \| `"other"` | yes |  |
| `routes[].name` | string | yes | The route name exactly as the timetable prints it. Most OC Transpo names read "A <> B" for the two ends. |
| `routes[].headsigns` | string[] | yes | The destinations the route's trips display, from the current timetable. |

## find_stop

**Find OC Transpo stop** (read-only, reads the timetable only)

Find OC Transpo stops by 4-digit stop code or by name. Returns one entry per rider-facing stop code (a station with several platforms is one entry) with its name, coordinates, the routes scheduled to serve it and whether it takes a wheelchair. Name matching ignores case, accents and word order. Use this first to get the stop_code that commute_advice, next_departures, road_events and park_and_ride accept. Does not know about live vehicle positions or detours.

### Arguments

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `query` | string | yes | A 4-digit stop code, or words from the stop or station name in any order, e.g. "Rideau Bank" or "Tunney's Pasture". |
| `limit` | integer | no | Maximum number of stops to return. Default `5`. Range 1 to 25. |

### Result

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `stops` | object[] | yes |  |
| `stops[].stop_code` | string | yes |  |
| `stops[].name` | string | yes |  |
| `stops[].latitude` | number | yes |  |
| `stops[].longitude` | number | yes |  |
| `stops[].routes` | object[] | yes |  |
| `stops[].routes[].route` | string | yes |  |
| `stops[].routes[].mode` | `"o-train"` \| `"bus"` \| `"other"` | yes |  |
| `stops[].wheelchair_boarding` | `"unknown"` \| `"yes"` \| `"no"` | yes | Whether a wheelchair user can board, as OC Transpo publishes it. For a station, yes or no only when every platform agrees. unknown when it does not say. |

## live_buses

**Live bus positions** (read-only, reads live feeds)

Where OC Transpo buses are right now, from their GPS. Use it for "where is my bus": get the trip_id of a departure from next_departures or of a ride from commute_advice, then ask for that trip. Or give a route for all of its buses. Positions are usually 1 to 2 minutes old, so say when the bus was seen. A trip that has not started often has no bus yet. The O-Train is not included. For when a bus will arrive, use next_departures.

### Arguments

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `trip_ids` | string[] | no | Only the buses running these trips. Use the trip_id of a departure from next_departures or a ride from commute_advice. |
| `route` | string | no | Only this route, e.g. "95". Covers both directions. |
| `limit` | integer | no | Maximum number of buses to return. Default `20`. Range 1 to 2000. |

### Result

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `live_check` | object | yes | Whether OC Transpo’s live data was available for this answer. |
| `live_check.status` | `"checked"` | yes |  |
| `live_check.as_of` | string | yes | When OC Transpo made its live data. |
| `total` | integer | yes | Buses that match, before limit. |
| `buses` | object[] | yes |  |
| `buses[].trip_id` | string | yes |  |
| `buses[].bus_number` | string | yes | The number painted on the bus. |
| `buses[].route` | string | yes |  |
| `buses[].headsign` | string \| null | yes | null for an extra trip that is not in the timetable. |
| `buses[].latitude` | number | yes |  |
| `buses[].longitude` | number | yes |  |
| `buses[].bearing` | integer \| null | yes | Direction of travel in degrees clockwise from north. |
| `buses[].near_stop` | string \| null | yes | The closest stop to the bus, on its route or not. null when none is within 500 m. |
| `buses[].seen_at` | string | yes | When the bus was there. |

## next_departures

**Next departures** (read-only, reads live feeds)

Upcoming OC Transpo departures (bus and O-Train) at a stop code, across all of its platforms. Buses have live predictions and cancellations for the next few hours when live_check is "checked", and extra buses that are not in the timetable; the O-Train and later departures have timetable times. Returns route, headsign, status, departure time with Ottawa offset, minutes away and platform. Times do not reflect detours, but service_alerts lists OC Transpo’s notices for this stop and the routes listed. 

### Arguments

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `stop_code` | string | yes | 4-digit stop code from find_stop, e.g. "3009". Covers every platform with that code. |
| `route` | string | no | Only this route short name, e.g. "1" (O-Train Line 1) or "95". |
| `limit` | integer | no | Maximum number of departures to return. Cancelled ones come on top of it. Default `5`. Range 1 to 20. |
| `at` | string | no | Start time as ISO 8601. With an offset ("2026-12-18T08:00-05:00") it is exact; without one ("2026-12-18T08:00") it is Ottawa local time. Defaults to now. |
| `language` | `"en"` \| `"fr"` | no | Language of OC Transpo alerts. Default `"en"`. |

### Result

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `stop_code` | string | yes |  |
| `stop_name` | string | yes |  |
| `reference_time` | string | yes | The time departures are counted from, ISO 8601 with Ottawa offset. |
| `live_check` | object | yes | Whether OC Transpo’s live data was available for this answer. |
| `live_check.status` | `"checked"` | yes |  |
| `live_check.as_of` | string | yes | When OC Transpo made its live data. |
| `alert_check` | object | yes | Whether OC Transpo’s alerts feed was read for this answer. as_of is when it was read. |
| `alert_check.status` | `"checked"` | yes |  |
| `alert_check.as_of` | string | yes | When OC Transpo made its live data. |
| `service_alerts` | object[] | yes | OC Transpo notices (detours, stop moves, O-Train disruptions) that name this stop or a route listed here. Times above do not account for them. |
| `service_alerts[].id` | string | yes |  |
| `service_alerts[].header` | string | yes |  |
| `service_alerts[].description` | string | yes | The start of OC Transpo’s notice. The full notice, with stop tables and maps, is at url. |
| `service_alerts[].routes` | string[] | yes | Route short names the notice names. |
| `service_alerts[].stops` | string[] | yes | Stop codes the notice names. |
| `service_alerts[].published` | string | yes | When OC Transpo posted it. The notice itself says when the change starts and ends. |
| `service_alerts[].url` | string | yes |  |
| `note` | string | yes |  |
| `departures` | object[] | yes |  |
| `departures[].route` | string | yes |  |
| `departures[].mode` | `"o-train"` \| `"bus"` \| `"other"` | yes |  |
| `departures[].headsign` | string \| null | yes | null for an extra trip, whose destination OC Transpo does not give. |
| `departures[].status` | `"predicted"` \| `"scheduled"` \| `"cancelled"` \| `"extra"` | yes | predicted: OC Transpo expects it at departure_time. scheduled: no prediction, so the timetable time. cancelled: it will not stop here. extra: a bus OC Transpo added that is not in the timetable, expected at departure_time. Give its trip_id to live_buses to see where it is. |
| `departures[].departure_time` | string | yes | The best known departure, ISO 8601 with Ottawa offset. |
| `departures[].scheduled_time` | string \| null | yes | Departure in the timetable. Later than this means the vehicle is late. null for an extra trip. |
| `departures[].minutes_away` | integer | yes |  |
| `departures[].platform` | string \| null | yes |  |
| `departures[].trip_id` | string | yes | Identifies this bus trip on this date. Give it to live_buses to see where the bus is. |

## park_and_ride

**Park & Ride lots** (read-only, reads live feeds)

OC Transpo Park & Ride lots from the City of Ottawa feed: name, location, total capacity, accessible spaces, permit rules and directions. Give a stop_code (from find_stop) or latitude and longitude to sort nearest first. It does NOT know how many spaces are free right now: the feed has no live occupancy, only total capacity.

### Arguments

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `stop_code` | string | no | A 4-digit OC Transpo stop code (from find_stop). |
| `latitude` | number | no | Latitude in degrees. Requires longitude. Range -90 to 90. |
| `longitude` | number | no | Longitude in degrees. Requires latitude. Range -180 to 180. |
| `language` | `"en"` \| `"fr"` | no | Language of details, notes and links. Default `"en"`. |
| `limit` | integer | no | Maximum number of lots to return. Default `5`. Range 1 to 25. |

### Result

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `origin` | object \| null | yes | The point results are measured from, or null when no location was given. |
| `origin.latitude` | number | yes |  |
| `origin.longitude` | number | yes |  |
| `origin.stop_code` | string \| null | yes |  |
| `origin.stop_name` | string \| null | yes |  |
| `occupancy` | `"unknown"` | yes |  |
| `note` | string | yes |  |
| `lots` | object[] | yes |  |
| `lots[].id` | integer | yes |  |
| `lots[].name` | string | yes |  |
| `lots[].latitude` | number | yes |  |
| `lots[].longitude` | number | yes |  |
| `lots[].distance_m` | integer \| null | yes |  |
| `lots[].capacity` | integer \| null | yes | Total spaces, not free spaces. |
| `lots[].accessible_capacity` | integer \| null | yes |  |
| `lots[].permits_required` | boolean \| null | yes |  |
| `lots[].permits_available` | boolean \| null | yes |  |
| `lots[].free_parking_available` | boolean \| null | yes |  |
| `lots[].details` | string \| null | yes |  |
| `lots[].notes` | string \| null | yes |  |
| `lots[].link` | string \| null | yes |  |

## road_events

**Ottawa road events** (read-only, reads live feeds)

Active road events in Ottawa from the City of Ottawa traffic feed: construction, special events and incidents, with headline, message, streets, lane impact and schedule. The City lists some events as active before their scheduled window, so check timing before saying a road is affected right now. Give a stop_code (from find_stop) or latitude and longitude to get events within radius_m, nearest first; without a location, returns city-wide events, highest priority first. Reflects what the City has published (refreshed about every minute); it does not include OC Transpo detours or traffic speed.

### Arguments

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `stop_code` | string | no | A 4-digit OC Transpo stop code (from find_stop). |
| `latitude` | number | no | Latitude in degrees. Requires longitude. Range -90 to 90. |
| `longitude` | number | no | Longitude in degrees. Requires latitude. Range -180 to 180. |
| `radius_m` | integer | no | With a location, only events within this many metres. Ignored without one. Default `2000`. Range 50 to 50000. |
| `type` | `"CONSTRUCTION"` \| `"SPECIAL_EVENT"` \| `"INCIDENT"` | no | Only this kind of event. |
| `language` | `"en"` \| `"fr"` | no | Language of headlines and messages. Default `"en"`. |
| `limit` | integer | no | Maximum number of events to return. Default `10`. Range 1 to 200. |

### Result

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `origin` | object \| null | yes | The point results are measured from, or null when no location was given. |
| `origin.latitude` | number | yes |  |
| `origin.longitude` | number | yes |  |
| `origin.stop_code` | string \| null | yes |  |
| `origin.stop_name` | string \| null | yes |  |
| `radius_m` | number \| null | yes |  |
| `active_total` | integer | yes | Active events in the whole city feed, before filtering. |
| `skipped_malformed` | integer | yes | Feed entries that could not be read and were left out. |
| `events` | object[] | yes |  |
| `events[].id` | integer | yes |  |
| `events[].type` | `"CONSTRUCTION"` \| `"SPECIAL_EVENT"` \| `"INCIDENT"` | yes |  |
| `events[].priority` | `"LOW"` \| `"MEDIUM"` \| `"HIGH"` \| `"UNKNOWN"` | yes |  |
| `events[].headline` | string | yes |  |
| `events[].message` | string | yes |  |
| `events[].main_street` | string \| null | yes |  |
| `events[].cross_streets` | string[] | yes |  |
| `events[].lanes` | string \| null | yes |  |
| `events[].schedule` | object[] | yes |  |
| `events[].schedule[].start` | string | yes |  |
| `events[].schedule[].end` | string \| null | yes |  |
| `events[].timing` | `"in_effect"` \| `"part_time"` \| `"not_in_effect"` \| `"unknown"` | yes | At this moment. in_effect: within its scheduled dates. part_time: within its dates, but the work happens only at certain hours or on and off; the message may say when. not_in_effect: outside its dates. unknown: no schedule published. |
| `events[].latitude` | number \| null | yes |  |
| `events[].longitude` | number \| null | yes |  |
| `events[].distance_m` | integer \| null | yes |  |
| `events[].updated` | string | yes |  |

## Errors

| Code | Meaning |
| --- | --- |
| `NO_DATABASE` | The timetable file has not been built yet. |
| `OUTDATED_DATABASE` | The timetable file was built by another version and needs a rebuild. |
| `UNKNOWN_STOP` | The stop code is not in the timetable. |
| `UNKNOWN_ROUTE` | The route does not serve that stop. |
| `OUT_OF_FEED_RANGE` | The date or time is outside the loaded timetable. |
| `INVALID_INPUT` | The arguments were understood but cannot be used together. |
| `UPSTREAM_UNAVAILABLE` | The City of Ottawa traffic service did not answer. |
| `NO_PLACE_INDEX` | Address search needs the street file, which this server does not have. |

