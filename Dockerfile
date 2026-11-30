FROM oven/bun:1.4.5-slim

WORKDIR /app
ENV NODE_ENV=production

COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile --production

COPY tsconfig.json bun-env.d.ts ./
COPY src ./src

ENV HOST=0.0.0.0 PORT=8080
EXPOSE 8080
USER bun
CMD ["bun", "src/index.ts"]
