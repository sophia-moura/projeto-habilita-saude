FROM node:22-bookworm-slim

WORKDIR /srv

COPY app/package*.json ./app/
RUN cd app && npm ci --omit=dev

RUN cd app && npx playwright install --with-deps chromium

COPY . .

RUN mkdir -p /srv/uploads

ENV PORT=3000
EXPOSE 3000

CMD ["node", "app/server.js"]
