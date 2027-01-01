# Changelog

## [0.11.2](https://github.com/henrylee746/ottawamcp/compare/server-v0.11.1...server-v0.11.2) (2027-01-01)


### Bug Fixes

* stop saying an O-Train trip is not on the road ([#323](https://github.com/henrylee746/ottawamcp/issues/323)) ([d56f2aa](https://github.com/henrylee746/ottawamcp/commit/d56f2aa363d85007386511fdf2d68af3d12ae9c1))

## [0.11.1](https://github.com/henrylee746/ottawamcp/compare/server-v0.11.0...server-v0.11.1) (2027-01-01)


### Bug Fixes

* answer service_status in French when asked ([#318](https://github.com/henrylee746/ottawamcp/issues/318)) ([2347ae5](https://github.com/henrylee746/ottawamcp/commit/2347ae58d907944f7a90f0a87adad80b7ed18fd2))

## [0.11.0](https://github.com/henrylee746/ottawamcp/compare/server-v0.10.7...server-v0.11.0) (2026-12-31)


### Features

* answer reliability and live_buses in French ([#316](https://github.com/henrylee746/ottawamcp/issues/316)) ([1c0495b](https://github.com/henrylee746/ottawamcp/commit/1c0495bc2049aba4b5a1b250f8026c7f2438c2e0))


### Bug Fixes

* read "Route 7" as route 7 in every tool ([#315](https://github.com/henrylee746/ottawamcp/issues/315)) ([d1f6c16](https://github.com/henrylee746/ottawamcp/commit/d1f6c1637440943abd6098840903f539a6b9d043))

## [0.10.7](https://github.com/henrylee746/ottawamcp/compare/server-v0.10.6...server-v0.10.7) (2026-12-31)


### Bug Fixes

* do not call a late trip live before it starts, and say when the board map has no buses ([#304](https://github.com/henrylee746/ottawamcp/issues/304)) ([739f2a6](https://github.com/henrylee746/ottawamcp/commit/739f2a6ec981b7ad05102f99da9c9e3ce475e064))
* price the STO card fare at $4.10 from 2027-01-01 ([#312](https://github.com/henrylee746/ottawamcp/issues/312)) ([b92cd43](https://github.com/henrylee746/ottawamcp/commit/b92cd43bb0c1902d1aa2ba0233f155b7b9269629))

## [0.10.6](https://github.com/henrylee746/ottawamcp/compare/server-v0.10.5...server-v0.10.6) (2026-12-30)


### Bug Fixes

* print trips and departures dark on white, with every departure ([#296](https://github.com/henrylee746/ottawamcp/issues/296)) ([8a7c912](https://github.com/henrylee746/ottawamcp/commit/8a7c91271c009f9735b46cad85a57bfdd5db524c))
* **server:** keep a reused STO trip id off another route's trip ([#293](https://github.com/henrylee746/ottawamcp/issues/293)) ([4b0a2cd](https://github.com/henrylee746/ottawamcp/commit/4b0a2cd2403a1c8841e562872ff69a566d404ce9))
* **server:** keep the timetable until a new one has service on the running date ([#299](https://github.com/henrylee746/ottawamcp/issues/299)) ([56d4e5d](https://github.com/henrylee746/ottawamcp/commit/56d4e5d6d1300a70a4f74827b1cff668ae3bb192))

## [0.10.5](https://github.com/henrylee746/ottawamcp/compare/server-v0.10.4...server-v0.10.5) (2026-12-24)


### Bug Fixes

* **server:** keep a live trip apart from another route's trip with its id ([#286](https://github.com/henrylee746/ottawamcp/issues/286)) ([8003a9e](https://github.com/henrylee746/ottawamcp/commit/8003a9e5a0672d393be47bc24172f174d9d307e2))
* **server:** read a new live feed on every recorder check ([#283](https://github.com/henrylee746/ottawamcp/issues/283)) ([6b6fb8b](https://github.com/henrylee746/ottawamcp/commit/6b6fb8b61dbfe3366d5d64c30ead4a182a02334c))

## [0.10.4](https://github.com/henrylee746/ottawamcp/compare/server-v0.10.3...server-v0.10.4) (2026-12-24)


### Bug Fixes

* **server:** say a planned ride is due to start until a bus reports it ([#281](https://github.com/henrylee746/ottawamcp/issues/281)) ([5e40866](https://github.com/henrylee746/ottawamcp/commit/5e4086609b2bfcd4ea4fb152e957aa75e8adb788))

## [0.10.3](https://github.com/henrylee746/ottawamcp/compare/server-v0.10.2...server-v0.10.3) (2026-12-23)


### Bug Fixes

* **server:** say a planned ride has not started instead of live, on time ([#278](https://github.com/henrylee746/ottawamcp/issues/278)) ([0ab97c9](https://github.com/henrylee746/ottawamcp/commit/0ab97c9d8c862e0f7da086dc6c3f34dbab4aaf1c))
* **server:** say a trip is due to start until a bus reports it ([#280](https://github.com/henrylee746/ottawamcp/issues/280)) ([a20e257](https://github.com/henrylee746/ottawamcp/commit/a20e2574fdbcaaee25547021697852fbd4afc905))

## [0.10.2](https://github.com/henrylee746/ottawamcp/compare/server-v0.10.1...server-v0.10.2) (2026-12-23)


### Bug Fixes

* **server:** say a trip has not started instead of live, on time ([#276](https://github.com/henrylee746/ottawamcp/issues/276)) ([f570f4c](https://github.com/henrylee746/ottawamcp/commit/f570f4cd826b2eeb28cb0535b5782ce7039380bf))

## [0.10.1](https://github.com/henrylee746/ottawamcp/compare/server-v0.10.0...server-v0.10.1) (2026-12-23)


### Bug Fixes

* **server:** record the STO stops that stay in the feed after the bus passes ([#272](https://github.com/henrylee746/ottawamcp/issues/272)) ([eac7eb3](https://github.com/henrylee746/ottawamcp/commit/eac7eb334646e10df30e886a8e722efa36f546cb))
* **server:** show each version of a route its own buses on the map ([#275](https://github.com/henrylee746/ottawamcp/issues/275)) ([cfb7962](https://github.com/henrylee746/ottawamcp/commit/cfb79622132ad9f35cf739b7d704c9aca447780f))

## [0.10.0](https://github.com/henrylee746/ottawamcp/compare/server-v0.9.0...server-v0.10.0) (2026-12-22)


### Features

* **server:** add drive_then_bike to commute_advice ([#250](https://github.com/henrylee746/ottawamcp/issues/250)) ([666aaa0](https://github.com/henrylee746/ottawamcp/commit/666aaa040fc6b3dd762d763cc8d140d0033548ab))
* **web:** move the planned trip's buses between GPS reports ([#236](https://github.com/henrylee746/ottawamcp/issues/236)) ([884220b](https://github.com/henrylee746/ottawamcp/commit/884220b88a6741da7d8b5052649afa06c526b403))
* **web:** show moving city buses once the map is zoomed in ([#245](https://github.com/henrylee746/ottawamcp/issues/245)) ([08da1b4](https://github.com/henrylee746/ottawamcp/commit/08da1b46a73e61499350e46793749e8e226f0e52))


### Bug Fixes

* **server:** load the reliability grid faster by counting scheduled trips from the route ([#252](https://github.com/henrylee746/ottawamcp/issues/252)) ([7f82eea](https://github.com/henrylee746/ottawamcp/commit/7f82eea974eda27668f11291570b6c2ed34c32d8))
* **web:** match departures board theme and fix reliability tabs ([#266](https://github.com/henrylee746/ottawamcp/issues/266)) ([31bcfec](https://github.com/henrylee746/ottawamcp/commit/31bcfec25dd8837fe2bb9c46f3b837506a101d1a))
* **web:** stop moving buses twitching, snapping forward and loading slowly ([#249](https://github.com/henrylee746/ottawamcp/issues/249)) ([669999e](https://github.com/henrylee746/ottawamcp/commit/669999e861cc80408cb44c95b6c1c172bb159b35))


### Performance Improvements

* **server:** plan trips about twice as fast with identical replies ([#262](https://github.com/henrylee746/ottawamcp/issues/262)) ([83b9d62](https://github.com/henrylee746/ottawamcp/commit/83b9d629e9722d3d66df8b87eb8f733dbd453a9b))
* **web:** load less JavaScript and plan the first trip sooner ([#264](https://github.com/henrylee746/ottawamcp/issues/264)) ([a1bd986](https://github.com/henrylee746/ottawamcp/commit/a1bd9860d6e7f641748852efd3c1ae7556007a43))

## [0.9.0](https://github.com/henrylee746/ottawamcp/compare/server-v0.8.1...server-v0.9.0) (2026-12-22)


### Features

* **server:** flag buses that may be stuck or have not started (bus_notice) ([#231](https://github.com/henrylee746/ottawamcp/issues/231)) ([c643c89](https://github.com/henrylee746/ottawamcp/commit/c643c89ef09fc5ef4c6391c10139e521becd3279))


### Bug Fixes

* **server:** count stuck time from the trip start ([#237](https://github.com/henrylee746/ottawamcp/issues/237)) ([2c691e0](https://github.com/henrylee746/ottawamcp/commit/2c691e0dd3bea5bf190c18b146392dc283bc9377))


### Performance Improvements

* **server:** cache STO bus positions for 15 seconds ([#215](https://github.com/henrylee746/ottawamcp/issues/215)) ([efee5c4](https://github.com/henrylee746/ottawamcp/commit/efee5c4ff923aa7e57273d7084b9951cb12d3aa8))

## [0.8.1](https://github.com/henrylee746/ottawamcp/compare/server-v0.8.0...server-v0.8.1) (2026-12-21)


### Bug Fixes

* **server:** switch hosted URL to ottawatransportmcp.xyz ([#200](https://github.com/henrylee746/ottawamcp/issues/200)) ([91b0bad](https://github.com/henrylee746/ottawamcp/commit/91b0bad98d939b3fb7fbf37eb983c77c494229fb))

## [0.8.0](https://github.com/henrylee746/ottawamcp/compare/server-v0.7.0...server-v0.8.0) (2026-12-20)


### Features

* add bike-to-transit routing and UI ([#191](https://github.com/henrylee746/ottawamcp/issues/191)) ([c26571e](https://github.com/henrylee746/ottawamcp/commit/c26571ec416bda1b5983ab1ed63572ff01fda0e8))
* add travel mode filter and relative walk labels ([#174](https://github.com/henrylee746/ottawamcp/issues/174)) ([6183ee3](https://github.com/henrylee746/ottawamcp/commit/6183ee3c121def1963868d72dd53c5e7eaeee8be))
* **server:** add adult fare estimates to commute_advice ([#187](https://github.com/henrylee746/ottawamcp/issues/187)) ([22a9dd0](https://github.com/henrylee746/ottawamcp/commit/22a9dd01570012c8f1ae31a880442faf9f36faf1))
* **server:** add bike street graph to streets.sqlite ([#189](https://github.com/henrylee746/ottawamcp/issues/189)) ([c756cca](https://github.com/henrylee746/ottawamcp/commit/c756cca73064d35c7a39d9be905a0b7343223479))
* **server:** add route_schedule tool ([#178](https://github.com/henrylee746/ottawamcp/issues/178)) ([a35ffc1](https://github.com/henrylee746/ottawamcp/commit/a35ffc1c91594d45f26205a649d69a42960ffeae))
* **server:** add stop_schedule tool ([#177](https://github.com/henrylee746/ottawamcp/issues/177)) ([7db110a](https://github.com/henrylee746/ottawamcp/commit/7db110a2a05a5f094aea690b5f5bd73309fe2407))
* **server:** include route map data in route_schedule _meta ([#184](https://github.com/henrylee746/ottawamcp/issues/184)) ([b73e69f](https://github.com/henrylee746/ottawamcp/commit/b73e69f0e05e348744e87f6255edfbc276a34fd6))
* **server:** leave out STO, school and special-event routes ([#180](https://github.com/henrylee746/ottawamcp/issues/180)) ([38eae3b](https://github.com/henrylee746/ottawamcp/commit/38eae3bb91e184249a63f58eb213b38227da6af6))
* **server:** match elevator and station alerts ([#186](https://github.com/henrylee746/ottawamcp/issues/186)) ([19fdaf3](https://github.com/henrylee746/ottawamcp/commit/19fdaf3db61fcb17c21474c7ceab0858d71f970c))


### Bug Fixes

* **server:** respect one-way streets in bike graph ([#196](https://github.com/henrylee746/ottawamcp/issues/196)) ([6b87a80](https://github.com/henrylee746/ottawamcp/commit/6b87a80548f96a4f448444d950ec6924e2d35d09))

## [0.7.0](https://github.com/henrylee746/ottawamcp/compare/server-v0.6.2...server-v0.7.0) (2026-12-20)


### Features

* record and show STO bus reliability ([#163](https://github.com/henrylee746/ottawamcp/issues/163)) ([de695cb](https://github.com/henrylee746/ottawamcp/commit/de695cb516baf1c046b3826c27a8ae7d86ebff52))


### Bug Fixes

* **server:** fix STO live matching, reliability recording, and feed edge cases ([#159](https://github.com/henrylee746/ottawamcp/issues/159)) ([7ba5bb9](https://github.com/henrylee746/ottawamcp/commit/7ba5bb937f5da260480edd24addbb7cd969da84c))
* **server:** include safe live feed errors in status reasons ([#170](https://github.com/henrylee746/ottawamcp/issues/170)) ([41878e3](https://github.com/henrylee746/ottawamcp/commit/41878e33c955ae369085546cc46c38a168110d52))

## [0.6.2](https://github.com/henrylee746/ottawamcp/compare/server-v0.6.1...server-v0.6.2) (2026-12-20)


### Performance Improvements

* cache service-set trip counts and share web UI chrome ([#157](https://github.com/henrylee746/ottawamcp/issues/157)) ([9487d38](https://github.com/henrylee746/ottawamcp/commit/9487d3857644407d43340590bcde7001d0c09e9d))

## [0.6.1](https://github.com/henrylee746/ottawamcp/compare/server-v0.6.0...server-v0.6.1) (2026-12-19)


### Bug Fixes

* **server:** count holiday service dates as the day type they run ([#148](https://github.com/henrylee746/ottawamcp/issues/148)) ([6017b05](https://github.com/henrylee746/ottawamcp/commit/6017b05fbc995814a9a7d21c2279b8f6739058dc))
* **server:** handle STO live feeds without start_date or stop_sequence and expose per-agency status ([#152](https://github.com/henrylee746/ottawamcp/issues/152)) ([ccb4005](https://github.com/henrylee746/ottawamcp/commit/ccb4005263ad2f64451f498f7b847419c3e3b237))
* **server:** keep tied departure times together when paging next_departures ([#141](https://github.com/henrylee746/ottawamcp/issues/141)) ([206c808](https://github.com/henrylee746/ottawamcp/commit/206c80831b5b35ea1bd20e877673486af4b28ab4))

## [0.6.0](https://github.com/henrylee746/ottawamcp/compare/server-v0.5.0...server-v0.6.0) (2026-12-19)


### Features

* **server:** filter find_route by mode and add next_at pagination to next_departures ([#127](https://github.com/henrylee746/ottawamcp/issues/127)) ([29719e6](https://github.com/henrylee746/ottawamcp/commit/29719e636f473dc4f4f1219fd794cb62a4155135))
* **server:** make reliability useful for local installs ([#112](https://github.com/henrylee746/ottawamcp/issues/112)) ([6854bfa](https://github.com/henrylee746/ottawamcp/commit/6854bfa9685c8994d2e3b65a637488c1dbf9699a))
* **server:** report cancelled trips in reliability ([#110](https://github.com/henrylee746/ottawamcp/issues/110)) ([1429d72](https://github.com/henrylee746/ottawamcp/commit/1429d72fee5c48a853615fa5ccef15d625e223a0))
* **server:** report free and total disk space in /api/status ([#117](https://github.com/henrylee746/ottawamcp/issues/117)) ([06b0036](https://github.com/henrylee746/ottawamcp/commit/06b00362fc9392b6b1f3feb2bafc1492853d2303))
* **server:** report recorder health and add a delay validation script ([#111](https://github.com/henrylee746/ottawamcp/issues/111)) ([024e6f1](https://github.com/henrylee746/ottawamcp/commit/024e6f1c6052224f315a785e164dc7f28403d5e7))
* **server:** show reliability on each bus leg in commute_advice ([#114](https://github.com/henrylee746/ottawamcp/issues/114)) ([e0809ba](https://github.com/henrylee746/ottawamcp/commit/e0809ba66e4590ccce6382e248e5449640249675))


### Bug Fixes

* **server:** require enough trips and days before reliability gives a figure ([#109](https://github.com/henrylee746/ottawamcp/issues/109)) ([51b6952](https://github.com/henrylee746/ottawamcp/commit/51b695281eb66f62cb71c1ac0c7276475859bdf4))
* **server:** upgrade format 1 reliability history in place ([#118](https://github.com/henrylee746/ottawamcp/issues/118)) ([6aff2e5](https://github.com/henrylee746/ottawamcp/commit/6aff2e54ac4a774fbcd942791e9b1580407f4ca7))

## [0.5.0](https://github.com/henrylee746/ottawamcp/compare/server-v0.4.0...server-v0.5.0) (2026-12-19)


### Features

* **server:** draw the departures board and write next_departures notes and errors in French ([#85](https://github.com/henrylee746/ottawamcp/issues/85)) ([9e6cea9](https://github.com/henrylee746/ottawamcp/commit/9e6cea9754fbaea85c563e409f3a4723ca79c0f0))
* **server:** record bus delays and add a reliability tool ([#91](https://github.com/henrylee746/ottawamcp/issues/91)) ([74d09d1](https://github.com/henrylee746/ottawamcp/commit/74d09d1ddc10737e375419d5e612f9ba6c551121))
* **server:** record bus delays from the live feed and add a reliability tool ([74d09d1](https://github.com/henrylee746/ottawamcp/commit/74d09d1ddc10737e375419d5e612f9ba6c551121))
* **server:** write the next_departures reply text in French when asked ([#95](https://github.com/henrylee746/ottawamcp/issues/95)) ([6359573](https://github.com/henrylee746/ottawamcp/commit/63595737e2618f082c5bac997950d7520bb04408))


### Bug Fixes

* **server:** add an icon to the MCP Registry listing ([#97](https://github.com/henrylee746/ottawamcp/issues/97)) ([5838fae](https://github.com/henrylee746/ottawamcp/commit/5838fae3bd7777c7d6ec554e44d456cf873533b7))

## [0.4.0](https://github.com/henrylee746/ottawamcp/compare/server-v0.3.1...server-v0.4.0) (2026-12-19)


### Features

* **server:** add brief mode to commute_advice and a reply size script ([#76](https://github.com/henrylee746/ottawamcp/issues/76)) ([ed5184a](https://github.com/henrylee746/ottawamcp/commit/ed5184aab99571d4909153c239ed97f8a26edf67))
* **server:** add brief mode to commute_advice and a script that measures tool reply sizes ([ed5184a](https://github.com/henrylee746/ottawamcp/commit/ed5184aab99571d4909153c239ed97f8a26edf67))
* **server:** add service_status tool for live alerts by route ([#75](https://github.com/henrylee746/ottawamcp/issues/75)) ([82d3b6f](https://github.com/henrylee746/ottawamcp/commit/82d3b6f477e88bc0c302aee55742ae0dbdfa6119))
* **server:** count tool calls and errors in /api/status ([#73](https://github.com/henrylee746/ottawamcp/issues/73)) ([8296098](https://github.com/henrylee746/ottawamcp/commit/8296098c4b27724e3085ad62249f6349ecf25abc))


### Bug Fixes

* **server:** mark find_place as closed-world and correct the eval README version ([#71](https://github.com/henrylee746/ottawamcp/issues/71)) ([1862db0](https://github.com/henrylee746/ottawamcp/commit/1862db04f83a0f5e0fd9980eb2909f31c4941d9e))
* **server:** mark find_place as closed-world, it searches a local index ([1862db0](https://github.com/henrylee746/ottawamcp/commit/1862db04f83a0f5e0fd9980eb2909f31c4941d9e))
* **server:** run on Node 24 with a bundled Temporal polyfill ([#74](https://github.com/henrylee746/ottawamcp/issues/74)) ([b6b70f2](https://github.com/henrylee746/ottawamcp/commit/b6b70f20a7e6f339feb3674d10fbeb11c0798ff5))

## [0.3.1](https://github.com/henrylee746/ottawamcp/compare/server-v0.3.0...server-v0.3.1) (2026-12-18)


### Bug Fixes

* **server:** report the released version to clients ([#65](https://github.com/henrylee746/ottawamcp/issues/65)) ([6457a82](https://github.com/henrylee746/ottawamcp/commit/6457a8207c6fc1d388b308e8d3cea684b5da90f9))

## [0.3.0](https://github.com/henrylee746/ottawamcp/compare/server-v0.2.0...server-v0.3.0) (2026-12-18)


### Features

* **server:** name extra buses and credit STO ([2d9219c](https://github.com/henrylee746/ottawamcp/commit/2d9219cac4af99f30bad312ca2a1a3330e72cb6e))

## [0.2.0](https://github.com/henrylee746/ottawamcp/compare/server-v0.1.1...server-v0.2.0) (2026-12-18)


### Features

* draw departures on a street map and suggest stop codes ([0a36b13](https://github.com/henrylee746/ottawamcp/commit/0a36b133419710356b60e93f847596b466fd5520))
* **web:** show the departures board for a stop ([a858f30](https://github.com/henrylee746/ottawamcp/commit/a858f30154af6ece64b4aeee70e5249be0f41eaf))
* **web:** show the departures board for a stop ([97b38d0](https://github.com/henrylee746/ottawamcp/commit/97b38d07ea027dde07a64a634776e50b5152ff17))
