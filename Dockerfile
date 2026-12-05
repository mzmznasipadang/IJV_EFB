FROM node:22-alpine AS frontend
WORKDIR /build
COPY ui/package*.json ./
RUN npm ci --no-audit --no-fund
COPY ui/ ./
RUN npm test
RUN npm run build

FROM php:8.4-apache

COPY docker/efb.conf /etc/apache2/sites-available/000-default.conf
COPY docker/efb.ini /usr/local/etc/php/conf.d/efb.ini
COPY ops/vamsys.php /var/www/html/ops/

# Sessions live on a volume so redeploys do not sign every pilot out
RUN mkdir -p /var/lib/php/sessions && chown www-data:www-data /var/lib/php/sessions && chmod 700 /var/lib/php/sessions
COPY index.php image_0.png image_1.png og-image.jpg /var/www/html/
COPY login-bg/ /var/www/html/login-bg/
COPY charts/ /var/www/html/charts/
COPY checklists/ /var/www/html/checklists/
COPY ops/index.php ops/generate_pdf.php ops/hoppie.php /var/www/html/ops/
COPY ops/tests/acars_test.php /tmp/acars_test.php
RUN php /tmp/acars_test.php /var/www/html/ops && rm /tmp/acars_test.php
RUN mkdir -p /var/lib/ijv-acars && chown www-data:www-data /var/lib/ijv-acars
COPY --from=frontend /build/dist/ /var/www/html/ops/ui/
