FROM node:22-alpine AS frontend
WORKDIR /build
COPY ui/package.json ui/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY ui/vite.config.js ui/jsconfig.json ./
COPY ui/src/ ./src/
RUN npm test
RUN npm run build

FROM golang:1.27-alpine3.23 AS backend
WORKDIR /src
COPY backend/go.mod ./
COPY backend/cmd/ ./cmd/
COPY backend/internal/ ./internal/
RUN --mount=type=cache,target=/root/.cache/go-build go test ./...
RUN --mount=type=cache,target=/root/.cache/go-build CGO_ENABLED=0 go build -trimpath -o /efb-web ./cmd/web

FROM alpine:3.23
COPY --from=backend /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/

# Sessions live on a volume so redeploys do not sign every pilot out; UID 33 owns the existing volumes.
RUN install -d -o 33 -g 33 -m 0700 /var/lib/efb/sessions /var/lib/efb/taxi \
    && install -d -o 33 -g 33 -m 0755 /var/lib/ijv-acars

COPY --link image_0.png og-image.jpg /srv/efb/
COPY --link login-bg/ /srv/efb/login-bg/
COPY --link charts/ /srv/efb/charts/
COPY --link checklists/ /srv/efb/checklists/
COPY --link --from=frontend /build/dist/ /srv/efb/ops/ui/
COPY --link --from=backend /efb-web /usr/local/bin/efb-web

# Linked copies replace the web root's directory metadata; the app only reads it, so keep it from writing there.
RUN chown root:root /srv/efb && chmod 0755 /srv/efb

USER 33:33
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/efb-web"]
