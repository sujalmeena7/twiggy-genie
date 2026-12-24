FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund && mkdir /storage && chown node:node /storage /app
COPY --chown=node:node src/ src/
COPY --chown=node:node public/ public/
COPY --chown=node:node *.js ./
USER node
RUN npm run build
ENV DB_PATH=/storage/twiggy.sqlite
EXPOSE 3000
HEALTHCHECK --interval=20s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh","-c","node seed.js && exec node server.js"]
