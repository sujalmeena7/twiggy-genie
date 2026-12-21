FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && mkdir /storage && chown node:node /storage /app
COPY --chown=node:node src/ src/
COPY --chown=node:node public/ public/
COPY --chown=node:node *.js ./
USER node
RUN npm run build
ENV DB_PATH=/storage/twiggy.sqlite
EXPOSE 3000
CMD ["sh","-c","node seed.js && exec node server.js"]
