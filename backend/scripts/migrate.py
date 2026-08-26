"""Apply the single reviewed Alembic migration branch to the current database."""

from __future__ import annotations

import sys
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory

BACKEND_ROOT = Path(__file__).resolve().parents[1]


def alembic_config() -> Config:
    config = Config(BACKEND_ROOT / "alembic.ini")
    config.set_main_option("script_location", str(BACKEND_ROOT / "migrations"))
    return config


def main() -> None:
    sys.path.insert(0, str(BACKEND_ROOT))
    config = alembic_config()
    heads = ScriptDirectory.from_config(config).get_heads()
    if len(heads) != 1:
        raise RuntimeError(
            f"Refusing to migrate: expected one Alembic head, found {heads!r}"
        )
    command.upgrade(config, "head")


if __name__ == "__main__":
    main()
