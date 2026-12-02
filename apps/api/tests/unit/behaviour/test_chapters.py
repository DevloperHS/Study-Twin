"""The chapter table matches the real notes books and the web quiz banks."""

import re
from pathlib import Path

from behaviour.chapters import BOOK_CHAPTER, CHAPTER_BOOKS

WEB = Path(__file__).resolve().parents[5] / "apps" / "web"


def test_every_book_has_the_pages_the_table_says():
    for chapter, (book, pages) in CHAPTER_BOOKS.items():
        html = (WEB / "public" / "notes" / f"{book}.html").read_text(encoding="utf-8")
        found = [int(n) for n in re.findall(r'<section class="page" id="p(\d+)"', html)]
        assert found == list(range(1, pages + 1)), chapter


def test_every_quiz_bank_has_a_chapter_here():
    banks = (WEB / "src" / "data" / "quiz" / "index.ts").read_text(encoding="utf-8")
    slugs = set(re.findall(r'^\s+"?([a-z0-9-]+)"?(?::|,)', banks.split("QUIZ_BANKS")[1].split("};")[0], re.MULTILINE))
    assert slugs == set(CHAPTER_BOOKS)


def test_book_lookup_is_the_reverse():
    assert BOOK_CHAPTER["newton-laws"] == "newtons-laws-of-motion"
    assert len(BOOK_CHAPTER) == len(CHAPTER_BOOKS)
