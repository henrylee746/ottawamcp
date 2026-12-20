# Changelog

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
