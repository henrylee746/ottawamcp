#!/usr/bin/env bash
# Lists packages/server/server.json in the MCP Registry, unless that version is already there.
# Needs mcp-publisher on the PATH and a job with id-token: write. DRY_RUN=1 stops before signing in.
set -euo pipefail

cd "$(dirname "$0")/../../packages/server"
read -r name version < <(node -p '
  const { name, version } = JSON.parse(require("fs").readFileSync("server.json", "utf8"));
  `${name} ${version}`')

url="https://registry.modelcontextprotocol.io/v0.1/servers/${name/\//%2F}/versions/$version"
case $(curl --silent --show-error --max-time 20 --output /dev/null --write-out '%{http_code}' "$url") in
  200) echo "$name $version is already in the MCP Registry."; exit 0 ;;
  404) ;;
  *) echo "Could not read the MCP Registry." >&2; exit 1 ;;
esac

# The registry checks the npm package, and npm takes a few minutes to serve a new version.
mcp-publisher wait-for-npm

if [ "${DRY_RUN:-}" = 1 ]; then
  echo "Would list $name $version."
  exit 0
fi
mcp-publisher login github-oidc
mcp-publisher publish
