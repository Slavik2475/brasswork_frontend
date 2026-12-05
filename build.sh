#!/usr/bin/env bash
# Static build step. This repository publishes frontend/ as-is: the browser
# resolves the review API from frontend/config.js at runtime (local development
# -> 127.0.0.1:8000, deployed site -> the Render API service), and any page can
# be pointed elsewhere with ?api=http://host:port.
set -euo pipefail

test -f frontend/config.js
echo "static site ready: serving frontend/"
