"""Second local reader. Images and stdout stay in memory; no receipt files/logs."""
import io
import os
import subprocess


def tesseract_lines(image):
    buffer = io.BytesIO()
    image.save(buffer, format='PNG')
    result = subprocess.run(
        ['tesseract', 'stdin', 'stdout', '-l', 'eng', '--psm', '6'],
        input=buffer.getvalue(), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        timeout=20, check=True, env={**os.environ, 'OMP_THREAD_LIMIT': '1'},
    )
    return [line.strip() for line in result.stdout.decode('utf-8').splitlines() if line.strip()]
