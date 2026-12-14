import fitz
import pytest
from models.schemas import PdfProcessRequest
from services.pdf_engine import build_pdf_document
from services.pdf_ops import MM_TO_PT as M

@pytest.mark.parametrize("trim,expected",[
    (dict(left=2,right=2,top=2,bottom=2),(182,257)),
    (dict(left=1,right=3,top=2,bottom=4),(182,255)),
])
def test_source_trim_dimensions_fold_and_vector_content(trim,expected):
    with fitz.open() as source:
        for i in range(4):
            page=source.new_page(width=186*M,height=261*M)
            page.draw_rect(page.rect,fill=(1,0,0),color=None)
            page.insert_text((25*M,30*M),"VECTOR",fontsize=16)
        job=PdfProcessRequest.model_validate(dict(pages=[dict(file_index=0,page_index=i) for i in range(4)],paper=dict(width_mm=400,height_mm=280),nup_default=2,booklet=True,booklet_spine_align=True,booklet_source_size=True,booklet_source_trim_mm=trim,margin_h_mm=0,margin_v_mm=0,add_border=False))
        with build_pdf_document([source],job) as result:
            assert result.page_count==2
            w,h=expected
            face=result[0]
            assert "VECTOR" in face.get_text()
            assert not face.get_images()
            pix=face.get_pixmap(alpha=False)
            def pixel(x,y):return pix.pixel(round(x*M),round(y*M))
            for x in (200-w-1,200+w+1):
                assert min(pixel(x,140))>235
            for x in (200-w+1,199,201,200+w-1):
                assert pixel(x,140)[0]>230 and pixel(x,140)[1]<30
            top=(280-h)/2
            assert min(pixel(199,top-1))>235
            assert pixel(199,top+1)[1]<30

def test_invalid_trim_mode_and_oversized_crop():
    data=dict(pages=[dict(file_index=0,page_index=0)],paper=dict(width_mm=400,height_mm=280),nup_default=2,booklet=True,booklet_spine_align=True,booklet_source_size=True,booklet_source_trim_mm=dict(left=80,right=80))
    with pytest.raises(ValueError):
        PdfProcessRequest.model_validate({**data,"booklet_bleed_inner_mm":2})
    with fitz.open() as source:
        source.new_page(width=100*M,height=100*M)
        with pytest.raises(ValueError,match="원본 페이지 크기"):
            build_pdf_document([source],PdfProcessRequest.model_validate(data))
