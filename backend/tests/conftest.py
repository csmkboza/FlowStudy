import os

os.environ.setdefault(
    "SECRET_KEY", "test-secret-key-that-is-at-least-32-bytes-long"
)
os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")
