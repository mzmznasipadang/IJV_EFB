FROM node:22-alpine
WORKDIR /app
COPY server.mjs server.test.mjs worker.mjs learn.mjs ./
COPY home/ home/
COPY gia/ gia/
COPY data/ data/
RUN node --test
RUN mkdir -p /var/lib/ijv-efb-next && chown node:node /var/lib/ijv-efb-next
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
