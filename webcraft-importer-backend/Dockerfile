FROM mcr.microsoft.com/playwright:v1.66.0-noble

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

ENV PORT=4000
EXPOSE 4000

CMD ["npm", "run", "start"]

