#!/usr/bin/env bash
# The image as a host runs it (T496): read-only rootfs, its data in a volume,
# the host's network, the port from SIDECO_PORT. A board made in it is still
# there once the container is replaced by another on the same volume.
#
#   scripts/image-smoke.sh IMAGE
set -euo pipefail

image="${1:?usage: scripts/image-smoke.sh IMAGE}"
port=4848
volume="sideco-smoke-$$"
run() {
  docker run -d --name "$volume" --platform linux/amd64 --read-only --network host \
    -e SIDECO_PORT="$port" -v "$volume:/data" "$image" >/dev/null
}
# The companion answers on the host's loopback: `sideco status` in it, on that network, asks it there.
answers() {
  for _ in $(seq 60); do
    if grep -q "^server  *http://127.0.0.1:$port/" <<<"$(docker exec "$volume" /usr/local/bin/sideco status 2>/dev/null)"; then
      return 0
    fi
    sleep 1
  done
  docker logs "$volume" >&2
  echo "the companion did not answer on $port" >&2
  return 1
}
cleanup() {
  docker rm -f "$volume" >/dev/null 2>&1 || true
  docker volume rm "$volume" >/dev/null 2>&1 || true
}
trap cleanup EXIT

run
answers
docker exec "$volume" /usr/local/bin/sideco board new "Smoke" --format kanban --id smoke >/dev/null
docker rm -f "$volume" >/dev/null
run
answers
grep -q smoke <<<"$(docker exec "$volume" /usr/local/bin/sideco boards)"
echo "image $image: serves on $port, read-only, its boards kept in the volume"
