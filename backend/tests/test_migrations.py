from __future__ import annotations

import re
from pathlib import Path

from pglast import parse_sql

MIGRATION_DIR = Path(__file__).resolve().parents[2] / "supabase" / "migrations"


def _migrations() -> list[tuple[str, str]]:
    return [(path.name, path.read_text(encoding="utf-8")) for path in sorted(MIGRATION_DIR.glob("*.sql"))]


def test_all_migrations_parse_as_postgresql() -> None:
    migrations = _migrations()
    assert [name[:4] for name, _ in migrations] == ["0001", "0002", "0003"]
    for name, source in migrations:
        assert parse_sql(source), f"{name} contains no SQL statements"


def test_every_public_table_has_rls_and_owner_policy_or_is_backend_only() -> None:
    source = "\n".join(sql for _, sql in _migrations())
    tables = set(re.findall(r"CREATE TABLE(?: IF NOT EXISTS)? public\.(\w+)", source, re.IGNORECASE))
    rls_tables = set(re.findall(r"ALTER TABLE public\.(\w+) ENABLE ROW LEVEL SECURITY", source, re.IGNORECASE))
    policy_tables = set(re.findall(r"CREATE POLICY .*? ON public\.(\w+)", source, re.IGNORECASE))
    backend_only = {"quiz_question_answers", "worker_heartbeats"}

    assert tables <= rls_tables
    assert tables - backend_only <= policy_tables
    assert "quiz_question_answers" in rls_tables
    assert not re.search(r"CREATE POLICY .*? ON public\.quiz_question_answers", source, re.IGNORECASE)
    assert not re.search(r"CREATE POLICY .*? ON public\.worker_heartbeats", source, re.IGNORECASE)


def test_vector_storage_and_owner_constraints_match_runtime_configuration() -> None:
    source = "\n".join(sql for _, sql in _migrations())
    settings = (Path(__file__).resolve().parents[1] / "app" / "core" / "config.py").read_text(encoding="utf-8")
    assert re.search(r"embedding\s+vector\(1536\)", source, re.IGNORECASE)
    assert "AI_EMBEDDING_DIMENSIONS: int = 1536" in settings
    assert "FOREIGN KEY (user_id, subject_id, document_id)" in source
    assert "FOREIGN KEY (user_id, document_id, topic_id)" in source
    assert "quiz_question_answers" in source
    assert "REFERENCES public.quiz_questions(user_id, quiz_set_id, id)" in source


def test_optional_flashcard_source_is_constrained_to_its_owned_document() -> None:
    source = "\n".join(sql for _, sql in _migrations())
    assert "UNIQUE (user_id, document_id, id)" in source
    assert re.search(
        r"FOREIGN KEY \(user_id, document_id, source_chunk_id\)\s+"
        r"REFERENCES public\.document_chunks\(user_id, document_id, id\)",
        source,
        re.IGNORECASE,
    )


def test_private_storage_policy_is_owner_scoped_and_quiz_keys_are_not_client_readable() -> None:
    storage = (MIGRATION_DIR / "0003_private_storage_policies.sql").read_text(encoding="utf-8")
    initial = (MIGRATION_DIR / "0001_initial_schema.sql").read_text(encoding="utf-8")
    assert re.search(r"'study-materials'\s*,\s*'study-materials'\s*,\s*false", storage, re.IGNORECASE)
    assert "(storage.foldername(name))[1] = auth.uid()::text" in storage
    assert "bucket_id = 'study-materials'" in storage
    assert "quiz_question_answers ENABLE ROW LEVEL SECURITY" in initial
    assert not re.search(r"CREATE POLICY .*? ON public\.quiz_question_answers", initial, re.IGNORECASE)
