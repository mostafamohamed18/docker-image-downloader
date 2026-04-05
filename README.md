# Docker Image Downloader

A modern web application to download Docker images directly from Docker Hub without needing Docker installed. The app downloads the image as a `.tar` file compatible with `docker load`.

## Prerequisites

- Node.js (v14 or higher)

## Installation

1. Install the package:
   ```bash
   npm i @mostafamohamed18/docker-image-downloader
   ```

## Usage

1. Run the package:
   ```bash
   node -e "require('@mostafamohamed18/docker-image-downloader')"
   ```
2. Open your browser and go to:
   [http://localhost:3000](http://localhost:3000)

3. Choose a registry (**Docker Hub** or **Chainguard (cgr.dev)**).
4. Enter an image name and click **Check Tags**.
   - Docker Hub examples: `nginx`, `redis`, `library/ubuntu`
   - cgr.dev examples: `chainguard/tomcat` or `cgr.dev/chainguard/tomcat`
5. Select a version from the dropdown.
6. Click **Download Image**.
7. Once downloaded, you can load the image on any machine with Docker:
   ```bash
   docker load -i <filename>.tar
   ```

## Troubleshooting

- **Large Images**: Downloading very large images (>2GB) might be slow or hit timeout limits depending on your connection.
- **Rate Limits**: Docker Hub has rate limits for anonymous pulls. If you encounter errors, retry later.
