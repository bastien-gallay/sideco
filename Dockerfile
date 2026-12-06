# Sideco's companion as an image, from the Linux binary a release ships (T496, S457).
#
#   bun scripts/build-binaries.ts --out dist bun-linux-x64
#   docker build --platform linux/amd64 .
#   scripts/image-smoke.sh IMAGE
#
# It listens on every address of the container: publish its port on the host's
# loopback, `-p 127.0.0.1:4747:4747`, behind a tunnel or a proxy on that host.
# SIDECO_DEMO_HOST=<host> serves it as the demo (T497); the seed it carries
# resets it: `sideco reset /app/demo/seed.sideco` (T498, T502).
# Everything it writes is under /data, a volume: the rootfs can be read-only.

# glibc and libstdc++, which a Bun binary needs, and nothing else; no root.
FROM gcr.io/distroless/cc-debian12:nonroot
COPY --chmod=0755 dist/sideco-linux-x64 /usr/local/bin/sideco
COPY demo/seed.sideco /app/demo/seed.sideco
# The port is SIDECO_PORT, 4747 unless set; the companion stays when no page is open.
ENV SIDECO_HOME=/data/home \
    SIDECO_HOST=0.0.0.0 \
    SIDECO_IDLE_MS=off
EXPOSE 4747
# Made by WORKDIR, /data and /data/space belong to the user it runs as, nonroot: so does a new volume on /data.
WORKDIR /data/space
VOLUME /data
ENTRYPOINT ["/usr/local/bin/sideco", "serve", "--root", "/data/space"]
