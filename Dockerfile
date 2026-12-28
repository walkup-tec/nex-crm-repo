# Imagem da VPS (EasyPanel). O build da Lovable ignora NITRO_PRESET e continua no Cloudflare.
FROM oven/bun:1.4.2 AS build
WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile

COPY . .

ENV NITRO_PRESET=node-server
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PROJECT_ID
ARG VITE_SUPABASE_PUBLISHABLE_KEY
RUN bun nex-config.mjs --build && bun run build

FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends libreoffice-writer \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    NITRO_HOST=0.0.0.0 \
    PORT=3000
COPY --from=build /app/.output ./.output
COPY --from=build /app/assets/minuta-nex.pdf /app/assets/minuta-nex.pdf
COPY --from=build /app/assets/minuta-nex.docx /app/assets/minuta-nex.docx
COPY --from=build /app/assets/nex-apresentacao.pdf /app/assets/nex-apresentacao.pdf
COPY --from=build /app/assets/curriculo-marcelo-mozart.pdf /app/assets/curriculo-marcelo-mozart.pdf
COPY --from=build /app/assets/curriculo-marcelo-mozart-email.pdf /app/assets/curriculo-marcelo-mozart-email.pdf
COPY --from=build /app/artes_exemplo /app/artes
COPY --from=build /app/nex-public.sha256 ./
COPY nex-config.mjs docker-entrypoint.mjs ./
EXPOSE 3000
CMD ["node", "--import", "./docker-entrypoint.mjs", ".output/server/index.mjs"]
