from content_build.env import find_env_file, load_env, load_settings_env, parse_env


def test_parse_env_reads_pairs_and_ignores_comments_and_quotes():
    text = '# comment\nA=1\nB="two words"\n\nexport C=3\nBAD LINE\nD=\n'
    assert parse_env(text) == {"A": "1", "B": "two words", "C": "3", "D": ""}


def test_find_env_file_walks_up_from_a_nested_folder(tmp_path):
    (tmp_path / ".env").write_text("GEMINI_API_KEY=abc\n")
    nested = tmp_path / "a" / "b"
    nested.mkdir(parents=True)
    assert find_env_file(nested) == tmp_path / ".env"


def test_find_env_file_none_when_absent(tmp_path):
    assert find_env_file(tmp_path / "nothing") is None


def test_load_env_returns_values_and_prints_nothing(tmp_path, capsys):
    (tmp_path / ".env").write_text("GEMINI_API_KEY=secret-value-123\n")
    env = load_env(tmp_path)
    assert env["GEMINI_API_KEY"] == "secret-value-123"
    out = capsys.readouterr()
    assert "secret-value-123" not in out.out + out.err


def test_load_env_empty_when_no_file(tmp_path):
    assert load_env(tmp_path / "x") == {}


def test_process_gemini_settings_override_the_env_file(tmp_path):
    (tmp_path / ".env").write_text("GEMINI_API_KEY=file-key\nGEMINI_TIMEOUT_SECONDS=60\nOTHER=1\n", encoding="utf-8")
    env = load_settings_env(tmp_path, {"GEMINI_TIMEOUT_SECONDS": "300", "OTHER": "2", "PATH": "x"})
    assert env["GEMINI_TIMEOUT_SECONDS"] == "300"   # the process value wins for GEMINI_* settings
    assert env["GEMINI_API_KEY"] == "file-key"     # the file still supplies the key
    assert env["OTHER"] == "1"                     # non-GEMINI process values are ignored


def test_settings_env_without_a_file_uses_only_process_gemini_values(tmp_path):
    assert load_settings_env(tmp_path, {"GEMINI_TIMEOUT_SECONDS": "90", "PATH": "x"}) == {"GEMINI_TIMEOUT_SECONDS": "90"}
