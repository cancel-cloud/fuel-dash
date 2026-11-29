import os
os.environ['PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK'] = 'True'
os.environ['PADDLE_PDX_MODEL_SOURCE'] = 'BOS'
os.environ['OMP_NUM_THREADS'] = '2'
from paddleocr import PaddleOCR

def load():
    return PaddleOCR(text_detection_model_name='PP-OCRv5_mobile_det', text_recognition_model_name='latin_PP-OCRv5_mobile_rec', use_doc_orientation_classify=False, use_doc_unwarping=False, use_textline_orientation=False, device='cpu', cpu_threads=2, enable_mkldnn=False)

if __name__ == '__main__':
    load()
