"""Structured application logging configuration."""

import logging
import sys


def configure_logging(debug: bool = False) -> None:
    """Configure root logger for PATHOSCOPE backend."""
    level = logging.DEBUG if debug else logging.INFO
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
        stream=sys.stdout,
        force=True,
    )


def get_logger(name: str) -> logging.Logger:
    """Return module logger."""
    return logging.getLogger(name)
