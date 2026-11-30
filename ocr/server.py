import io, json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from PIL import Image, ImageOps
import pypdfium2 as pdfium
from engine import load
from readers import tesseract_lines
from threading import Lock

Image.MAX_IMAGE_PIXELS = 25000000
try:
    engine = load()
except Exception as exc:
    engine = None
    print('Primary OCR unavailable:', type(exc).__name__, flush=True)
ocr_lock = Lock()
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/health':
            self.send_error(404); return
        self.send_response(200); self.end_headers(); self.wfile.write(b'{"ok":true}')
    def do_POST(self):
        with ocr_lock:
            self.process_receipt()
    def process_receipt(self):
        if self.path != '/ocr': self.send_error(404); return
        size = int(self.headers.get('Content-Length', '0'))
        if not 0 < size <= 20 * 1024 * 1024: self.send_error(413); return
        try:
            raw = self.rfile.read(size)
            images = []
            if raw.startswith(b'%PDF-'):
                doc = pdfium.PdfDocument(raw)
                if not 0 < len(doc) <= 5: raise ValueError('PDF page limit')
                for page in doc:
                    width, height = page.get_size()
                    if width * height * 4 > 25000000: raise ValueError('Page too large')
                    images.append(page.render(scale=2).to_pil().convert('RGB'))
            else:
                image = Image.open(io.BytesIO(raw))
                if image.width * image.height > 25000000: raise ValueError('Image too large')
                images = [ImageOps.exif_transpose(image).convert('RGB')]
            lines, scores, boxes, fallback = [], [], [], []
            primary_error = fallback_error = False
            import numpy as np
            for image in images:
                image.thumbnail((2400, 3200))
                try:
                    for result in engine.predict(np.array(image)):
                        data = result.json
                        if isinstance(data, str): data = json.loads(data)
                        data = data.get('res', data)
                        lines.extend(data.get('rec_texts', [])); scores.extend(data.get('rec_scores', [])); boxes.extend(data.get('rec_boxes', []))
                except Exception:
                    primary_error = True
                try:
                    fallback.extend(tesseract_lines(image))
                except Exception:
                    fallback_error = True
            # Never treat a partial multi-page read as a complete document.
            if primary_error: lines, scores, boxes = [], [], []
            if fallback_error: fallback = []
            if not lines and not fallback: raise ValueError('No complete text read')
            payload = json.dumps({'lines': lines, 'scores': scores, 'boxes': boxes,
                                  'alternatives': [{'engine': 'tesseract', 'lines': fallback}],
                                  'fallbackError': fallback_error}).encode()
            self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(payload))); self.end_headers(); self.wfile.write(payload)
        except Exception as exc:
            print('OCR error:', type(exc).__name__, flush=True)
            self.send_error(422, 'Receipt processing failed')
    def log_message(self, fmt, *args):
        pass

ThreadingHTTPServer(('0.0.0.0', 8000), Handler).serve_forever()
