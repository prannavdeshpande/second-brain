# The API and its background worker. The AI service is in ml.Dockerfile.
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
USER node
EXPOSE 5001
CMD ["node", "server.js"]
