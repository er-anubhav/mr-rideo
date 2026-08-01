FROM node:20-alpine
RUN apk add --no-cache openssl libc6-compat
WORKDIR /app

# Copy package files and prisma schema
COPY package*.json ./
COPY prisma ./prisma/
RUN npm ci

# Copy source code & compile
COPY src ./src/
COPY tsconfig.json ./
RUN npx tsc
RUN npx prisma generate

# Copy prebuilt Go matching engine binary
COPY matching-engine/matching-engine ./matching-engine/matching-engine
RUN chmod +x ./matching-engine/matching-engine

# Set production environment variables
ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

# Run Prisma database push & start Fastify server
CMD ["sh", "-c", "npx prisma db push --accept-data-loss --skip-generate && npm start"]
