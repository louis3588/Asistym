import pathlib
import subprocess
import unittest
from unittest.mock import patch

import server


class ConverterTests(unittest.TestCase):
    def test_rejects_non_word_data_before_starting_converter(self):
        with patch.object(server.subprocess, "Popen") as start:
            with self.assertRaises(ValueError):
                server.convert(b"not a word document")
            start.assert_not_called()

    def test_converts_in_a_private_temporary_directory_and_removes_it(self):
        used_directories = []

        def start(arguments, **kwargs):
            directory = pathlib.Path(arguments[arguments.index("--outdir") + 1])
            used_directories.append(directory)
            self.assertTrue((directory / "document.doc").read_bytes().startswith(server.OLE_SIGNATURE))
            self.assertTrue(kwargs["start_new_session"])
            (directory / "document.txt").write_text("Private text", encoding="utf-8")
            return FakeProcess(0)

        with patch.object(server.subprocess, "Popen", side_effect=start):
            self.assertEqual(b"Private text", server.convert(server.OLE_SIGNATURE + b"contents"))
        self.assertFalse(used_directories[0].exists())

    def test_rejects_missing_or_oversized_output(self):
        def missing(*args, **kwargs):
            return FakeProcess(0)

        with patch.object(server.subprocess, "Popen", side_effect=missing):
            with self.assertRaises(ValueError):
                server.convert(server.OLE_SIGNATURE)

        def oversized(arguments, **kwargs):
            directory = pathlib.Path(arguments[arguments.index("--outdir") + 1])
            (directory / "document.txt").write_bytes(b"x" * (server.MAX_PREVIEW + 1))
            return FakeProcess(0)

        with patch.object(server.subprocess, "Popen", side_effect=oversized):
            with self.assertRaises(ValueError):
                server.convert(server.OLE_SIGNATURE)


class FakeProcess:
    def __init__(self, return_code):
        self.return_code = return_code

    def wait(self, timeout=None):
        return self.return_code


if __name__ == "__main__":
    unittest.main()
