# @ottawamcp/server

An MCP server for Ottawa transit. It answers from OC Transpo and STO timetables, OC Transpo's live feeds, the City of Ottawa's road events and Park & Ride lots, and the NCC's Park and Cycle lots.

## Run it

Add it to an MCP client that runs local servers, such as Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "ottawa": { "command": "npx", "args": ["-y", "@ottawamcp/server"] }
  }
}
```

Or with Claude Code:

```sh
claude mcp add ottawa -- npx -y @ottawamcp/server
```

It needs Node 24 or newer. On its first run it downloads the OC Transpo and STO timetables and builds them into `~/.local/share/ottawamcp` (`$XDG_DATA_HOME/ottawamcp` if set). That took 20 seconds on a laptop with a fast connection. Transit tools say so until it is done. It checks for a newer timetable once a day after that.

## Settings

| Variable | What it does |
| --- | --- |
| `OTTAWA_GTFS_DB` | Where the timetable file lives. |
| `OTTAWA_GTFS_AUTO_REFRESH=0` | Do not download or refresh the timetable. |
| `OC_TRANSPO_API_KEY` | OC Transpo's live feed key. Without it, OC Transpo times come from the timetable. |
| `STO_PUBLIC_KEY` | STO's public GTFS-realtime key. Both STO keys are required for live STO times. |
| `STO_PRIVATE_KEY` | STO's private key. It signs each download and is not sent. |
| `OTTAWA_RELIABILITY_URL` | Hosted delay history URL when no local history exists (default `https://ottawatransportmcp.xyz`). Set `off` or `0` to turn it off. |

When no local delay history has been recorded, `reliability` sends its query (`route`, and optional `stop_code`, `hour`, `time` and `day_type`) to `https://ottawatransportmcp.xyz`; `OTTAWA_RELIABILITY_URL=off` turns that off, and the hosted server counts only calls and errors per tool name, not what was asked or who made them.

Address search and street-level walking or biking need a street file that takes about 1.3 GB of memory to build, so the npx install skips them. Walks and bike legs are estimated and `find_place` says it needs the street file. The repository has `bun run build:streets` for it.

The tools, a hosted copy and the source are at https://github.com/henrylee746/ottawamcp.

The MCP Registry listing is `server.json` in this directory. Its name, `io.github.henrylee746/ottawamcp`, matches `mcpName` above. Publish this package first, then publish the listing with `npx mcp-publisher publish` after `npx mcp-publisher login github`. The hosted endpoint in that file is `https://ottawatransportmcp.xyz/mcp`.
