#!/bin/sh
# Builds the timetable on the volume on first boot. Later boots download it again only when OC Transpo or STO
# published a new one or this version reads another format. A failed download keeps the timetable already there.
node packages/server/src/schedule/build-gtfs.ts || [ -f "$OTTAWA_GTFS_DB" ] || exit 1
cd packages/web
exec node node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 3000
