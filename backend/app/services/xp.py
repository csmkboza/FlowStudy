from dataclasses import dataclass

from app.models.user import User


@dataclass(frozen=True)
class XPState:
    level: int
    xp: int
    title: str


def get_rank_title(level: int) -> str:
    if level < 5:
        return "Novice"
    if level < 10:
        return "Scholar"
    if level < 20:
        return "Architect"
    if level < 35:
        return "Grand Master"
    return "Void Walker"


def apply_xp(user: User, amount: int) -> XPState:
    if amount < 0:
        raise ValueError("XP awards cannot be negative")

    level = int(getattr(user, "level", 1) or 1)
    xp = int(getattr(user, "xp", 0) or 0) + amount

    while xp >= level * 100:
        xp -= level * 100
        level += 1

    setattr(user, "level", level)  # noqa: B010 - legacy SQLAlchemy model typing
    setattr(user, "xp", xp)  # noqa: B010 - legacy SQLAlchemy model typing
    return XPState(level=level, xp=xp, title=get_rank_title(level))
