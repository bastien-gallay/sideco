#!/usr/bin/env bash
# The image as the demo's host runs it (T496, T502): read-only rootfs, its data
# in a volume, its port published on the host's loopback, served as the demo
# (SIDECO_DEMO_HOST). The seed it carries resets it; what the reset laid is still
# there once the container is replaced by another on the same volume.
#
#   scripts/image-smoke.sh IMAGE
set -euo pipefail

image="${1:?usage: scripts/image-smoke.sh IMAGE}"
port=4848
name="sideco-smoke-$$"
run() {
  docker run -d --name "$name" --platform linux/amd64 --read-only \
    -p "127.0.0.1:$port:4747" -e SIDECO_DEMO_HOST=demo.example.org -v "$name:/data" "$image" >/dev/null
}
# The companion answers on the port the host published.
answers() {
  if curl -fsS --retry 60 --retry-delay 1 --retry-all-errors "http://127.0.0.1:$port/health" >/dev/null; then
    return 0
  fi
  docker logs "$name" >&2
  echo "the companion did not answer on $port" >&2
  return 1
}
sideco() {
  docker exec "$name" /usr/local/bin/sideco "$@"
}
# A board of the space, by its id, as `sideco boards` starts its line.
has() {
  grep -q "^$1 " <<<"$2"
}
cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker volume rm "$name" >/dev/null 2>&1 || true
}
trap cleanup EXIT

run
answers
sideco board new "Smoke" --format kanban --id smoke >/dev/null
sideco reset /app/demo/seed.sideco >/dev/null
boards="$(sideco boards)"
has coffee-events "$boards" || { echo "the reset did not lay the seed's first board, coffee-events" >&2; exit 1; }
if has smoke "$boards"; then
  echo "the reset left a board the seed does not have" >&2
  exit 1
fi
docker rm -f "$name" >/dev/null
run
answers
has coffee-events "$(sideco boards)" || { echo "the seed's boards were not kept in the volume" >&2; exit 1; }
echo "image $image: the demo on $port, read-only, reset from its seed, kept in the volume"
