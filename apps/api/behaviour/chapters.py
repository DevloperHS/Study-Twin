"""The five chapters that have a notes book and a quiz bank: which book (file name, no .html) and how many pages.

tests/unit/behaviour/test_chapters.py checks these numbers against the books in apps/web/public/notes.
"""

CHAPTER_BOOKS: dict[str, tuple[str, int]] = {
    "electrostatics": ("electrostatics", 6),
    "magnetism": ("magnetism", 15),
    "newtons-laws-of-motion": ("newton-laws", 4),
    "solid-state": ("solid-state", 13),
    "three-dimensional-geometry": ("three-d-geometry", 22),
}

BOOK_CHAPTER = {book: chapter for chapter, (book, _pages) in CHAPTER_BOOKS.items()}
