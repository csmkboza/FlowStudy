import os

DEFAULT_TRUSTED_ORIGINS = {
    "http://localhost:3000",
    "https://flowstudy.co.uk",
    "https://www.flowstudy.co.uk",
}

TRUSTED_ORIGINS = {
    origin.strip().rstrip("/")
    for origin in os.getenv("TRUSTED_ORIGINS", "").split(",")
    if origin.strip()
} or DEFAULT_TRUSTED_ORIGINS
