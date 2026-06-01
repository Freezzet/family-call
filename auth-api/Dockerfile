FROM node:20-alpine
WORKDIR /app
COPY package.json .
RUN npm install --production
COPY index.js .
RUN echo '{}' > /app/tokens.json
RUN echo '{}' > /app/pushSubscriptions.json
EXPOSE 5050
CMD ["node", "index.js"]
