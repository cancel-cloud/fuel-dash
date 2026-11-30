import subprocess
import unittest
from unittest.mock import patch
from readers import tesseract_lines

class FakeImage:
    def save(self, buffer, format):
        buffer.write(b'private-image-bytes')

class ReaderTests(unittest.TestCase):
    @patch('readers.subprocess.run')
    def test_local_stdin_stdout_and_bounded_timeout(self, run):
        run.return_value = subprocess.CompletedProcess([], 0, b'ARAL\n\n40,00 Liter\n', b'')
        self.assertEqual(tesseract_lines(FakeImage()), ['ARAL', '40,00 Liter'])
        args, kwargs = run.call_args
        self.assertEqual(args[0][:3], ['tesseract', 'stdin', 'stdout'])
        self.assertEqual(kwargs['input'], b'private-image-bytes')
        self.assertEqual(kwargs['timeout'], 20)
        self.assertTrue(kwargs['check'])
        self.assertEqual(kwargs['env']['OMP_THREAD_LIMIT'], '1')

    @patch('readers.subprocess.run', side_effect=subprocess.TimeoutExpired('tesseract', 20))
    def test_reader_failure_is_not_a_successful_empty_read(self, run):
        with self.assertRaises(subprocess.TimeoutExpired):
            tesseract_lines(FakeImage())
