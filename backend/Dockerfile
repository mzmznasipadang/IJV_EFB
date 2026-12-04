FROM golang:1.27-alpine3.23 AS build
WORKDIR /src
COPY go.mod ./
COPY cmd/ ./cmd/
COPY internal/ ./internal/
RUN CGO_ENABLED=0 go build -trimpath -o /hoppie-poller ./cmd/hoppie-poller

FROM alpine:3.23
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /hoppie-poller /usr/local/bin/hoppie-poller
# The PHP web service also writes to this volume as UID and GID 33.
RUN mkdir -p /var/lib/ijv-acars && chown 33:33 /var/lib/ijv-acars
USER 33:33
ENTRYPOINT ["/usr/local/bin/hoppie-poller"]
