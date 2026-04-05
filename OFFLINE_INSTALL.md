# Offline Installation Guide

This application has been designed to run with **zero external dependencies**. This means you do not need `npm`, `yarn`, or internet access to install libraries. You can simply copy the files and run them.

## Prerequisites

1.  **Node.js**: The target machine must have Node.js installed.
    *   If the target machine is offline, download the **Node.js Binary** or **Installer** (.msi for Windows, .tar.gz for Linux) on a connected machine.
    *   Download link: [https://nodejs.org/en/download/prebuilt-binaries](https://nodejs.org/en/download/prebuilt-binaries)
    *   Transfer and install it on the target machine.

## Steps to Deploy

### 1. Prepare the Files
On your source machine, create a zip archive or copy the following files/folders:
*   `server.js` (The main application logic)
*   `public/` (The folder containing `index.html`)

> **Note**: You do **NOT** need the `node_modules` folder or `package.json`.

### 2. Transfer to Target Machine
Copy the files to the target machine (e.g., `C:\Apps\DockerDownloader`).

### 3. Run the Application
Open a terminal (Command Prompt or PowerShell) on the target machine and navigate to the folder:

```powershell
cd C:\Apps\DockerDownloader
node server.js
```

### 4. Access the App
Open a web browser on the target machine and go to:
[http://localhost:3000](http://localhost:3000)

## Troubleshooting Offline Usage

Since this is a "Downloader" app, it naturally requires network access to Docker Hub to fetch images. If the machine is **completely air-gapped** (no network at all), this app cannot download images from the internet.

However, if the machine has **restricted internet** (e.g., corporate proxy, no npm allowed):
1.  The app will try to use the system's default network settings.
2.  If you need to configure a proxy for the *download* traffic, you might need to set standard environment variables before running:

    **Windows (PowerShell):**
    ```powershell
    $env:HTTP_PROXY="http://your-proxy:8080"
    $env:HTTPS_PROXY="http://your-proxy:8080"
    node server.js
    ```

    **Linux/Mac:**
    ```bash
    export HTTP_PROXY="http://your-proxy:8080"
    export HTTPS_PROXY="http://your-proxy:8080"
    node server.js
    ```
