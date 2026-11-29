import io, json, tempfile, os
from http.server import BaseHTTPRequestHandler, HTTPServer
from PIL import Image, ImageOps
import pypdfium2 as pdfium
from engine import load

Image.MAX_IMAGE_PIXELS = 25000000
engine = load()
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/health':
            self.send_error(404); return
        self.send_response(200); self.end_headers(); self.wfile.write(b'{"ok":true}')
    def do_POST(self):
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
            lines, scores, boxes = [], [], []
            import numpy as np
            for image in images:
                image.thumbnail((2400, 3200))
                for result in engine.predict(np.array(image)):
                    data = result.json
                    if isinstance(data, str): data = json.loads(data)
                    data = data.get('res', data)
                    lines.extend(data.get('rec_texts', [])); scores.extend(data.get('rec_scores', [])); boxes.extend(data.get('rec_boxes', []))
            payload = json.dumps({'lines': lines, 'scores': scores, 'boxes': boxes}).encode()
            self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(payload))); self.end_headers(); self.wfile.write(payload)
        except Exception as exc:
            print('OCR error:', type(exc).__name__, str(exc)[:160], flush=True)
            self.send_error(422, 'Receipt processing failed')
    def log_message(self, fmt, *args):
        pass

HTTPServer(('0.0.0.0', 8000), Handler).serve_forever()
