FROM node:24.21.0-bookworm-slim

WORKDIR /usr/src/app

COPY package*.json ./

RUN npm install
RUN npm ci --only=production

COPY . .
RUN chmod +x src/bin/stockfish_11_linux src/bin/stockfish_11_mac

# Verify the bundled Linux engine can initialize inside the image.
RUN set -e; \
    output="$(printf 'uci\nisready\nquit\n' | timeout 15s ./src/bin/stockfish_11_linux)"; \
    printf '%s\n' "$output" | grep -qx 'uciok'; \
    printf '%s\n' "$output" | grep -qx 'readyok'


EXPOSE 8080
CMD [ "node", "src/index.js" ]
