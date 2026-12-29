FROM node:22-alpine AS builder
WORKDIR /app
COPY backend/package*.json ./backend/
RUN npm --prefix backend install
COPY backend ./backend
COPY database ./database
RUN npm --prefix backend run build

FROM node:22-alpine
WORKDIR /app
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/backend/node_modules ./backend/node_modules
COPY --from=builder /app/backend/package.json ./backend/package.json
COPY --from=builder /app/database ./database
EXPOSE 5000
CMD ["node", "backend/dist/server.js"]
