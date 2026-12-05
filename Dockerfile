FROM node:22-alpine AS frontend
WORKDIR /build
COPY ui/package.json ui/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY ui/vite.config.js ui/jsconfig.json ./
COPY ui/src/ ./src/
RUN npm test
RUN npm run build

FROM php:8.4-apache

COPY ops/vamsys.php /var/www/html/ops/

# Sessions live on a volume so redeploys do not sign every pilot out
RUN install -d -o www-data -g www-data -m 0700 /var/lib/php/sessions \
    && install -d -o www-data -g www-data -m 0755 /var/lib/ijv-acars

COPY --link docker/efb.conf /etc/apache2/sites-available/000-default.conf
COPY --link docker/efb.ini /usr/local/etc/php/conf.d/efb.ini
COPY --link image_0.png image_1.png og-image.jpg /var/www/html/
COPY --link login-bg/ /var/www/html/login-bg/
COPY --link charts/ /var/www/html/charts/
COPY --link checklists/ /var/www/html/checklists/
COPY --link index.php /var/www/html/
COPY --link ops/index.php ops/generate_pdf.php ops/hoppie.php /var/www/html/ops/
COPY ops/tests/acars_test.php /tmp/acars_test.php
RUN php /tmp/acars_test.php /var/www/html/ops && rm /tmp/acars_test.php
COPY --link --from=frontend /build/dist/ /var/www/html/ops/ui/

# Linked copies replace the document root's directory metadata; Apache only reads it, so keep PHP from writing there.
RUN chown root:root /var/www/html && chmod 0755 /var/www/html
