# Reel Maker (FatStar)
Static site, no build step. Renders the radiator-sludge reel in the browser (Canvas + WebCodecs), nothing uploaded.

Deploy: push this folder to a GitHub repo, then Vercel > Add New Project > import the repo > Framework "Other", no build command, output directory = root. Use a short project name (max 10 characters).

Use Chrome or Edge (AAC audio). Safari/iOS older than 26 falls back to Opus audio.
