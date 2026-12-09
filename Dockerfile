FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi

COPY server.js ./
COPY lib ./lib
COPY data ./data
COPY public ./public

RUN mkdir -p /app/data-app /app/shared-docs/CV-Pelamar /app/shared-docs/Hasil-Wawancara \
  && chown -R node:node /app

USER node

ENV NODE_ENV=production \
    PORT=5003 \
    HR_PORT=5003 \
    HR_HOST=0.0.0.0 \
    DATA_DIR=/app/data-app \
    DOCS_DIR=/app/shared-docs \
    FOLDER_1=CV-Pelamar \
    FOLDER_2=Hasil-Wawancara

EXPOSE 5003

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||process.env.HR_PORT||5003)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npm", "start"]
