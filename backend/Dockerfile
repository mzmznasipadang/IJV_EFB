FROM golang:1.27-alpine3.23 AS source
WORKDIR /src
COPY go.mod ./
COPY cmd/ ./cmd/
COPY internal/ ./internal/

FROM source AS weather-build
RUN CGO_ENABLED=0 go build -trimpath -o /weather-service ./cmd/weather-service

FROM source AS poller-build
RUN CGO_ENABLED=0 go build -trimpath -o /hoppie-poller ./cmd/hoppie-poller

FROM alpine:3.23 AS runtime
COPY --from=source /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/

FROM runtime AS weather-service
COPY --from=weather-build /weather-service /usr/local/bin/weather-service
USER 65534:65534
ENTRYPOINT ["/usr/local/bin/weather-service"]

FROM runtime AS hoppie-poller
COPY --from=poller-build /hoppie-poller /usr/local/bin/hoppie-poller
# The PHP web service also writes to this volume as UID and GID 33.
RUN mkdir -p /var/lib/ijv-acars && chown 33:33 /var/lib/ijv-acars
USER 33:33
ENTRYPOINT ["/usr/local/bin/hoppie-poller"]
