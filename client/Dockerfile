FROM node:22-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
ARG VITE_YANDEX_API_KEY
ARG VITE_SUPPORT_EMAIL
RUN npm run build

FROM nginx:alpine

COPY --from=build /server/dist/ /usr/share/nginx/html/

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-security-headers.conf /etc/nginx/snippets/security-headers.conf
