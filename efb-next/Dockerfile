FROM node:22-alpine
WORKDIR /app
COPY server.mjs server.test.mjs worker.mjs ./
COPY home/ home/
COPY gia/ gia/
COPY data/ data/
RUN node --test
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
