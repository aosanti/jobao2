# Debian image: the OCR engine (onnxruntime) has no Alpine build.
FROM node:20-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
# Ensure uploads directory exists
RUN mkdir -p uploads
EXPOSE 5000
CMD ["node", "index.js"]
