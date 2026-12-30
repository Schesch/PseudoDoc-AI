"""Synthetische Word-Dateien über einen unabhängigen Writer erzeugen und wieder öffnen."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from docx import Document
from docx.enum.section import WD_SECTION, WD_ORIENT
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_COLOR_INDEX
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
import sys

work=Path(__file__).resolve().parents[1]/'.work'
work.mkdir(exist_ok=True)
if len(sys.argv)>1:
    cases = ['Vertrag','Vorlage','Tabelle','Abschnitte']
    if Path(sys.argv[1]).name.startswith('office-'):
        cases += ['Umbruch','Liste']
    for name in cases:
        path=Path(sys.argv[1])/(name+'.docx')
        doc=Document(path)
        with ZipFile(path) as z:
            xml=b''.join(z.read(k) for k in z.namelist() if k.endswith(('.xml','.rels')))
            assert b'Waldhain' not in xml and b'Lieferung' in xml
            assert b'template.main' not in xml and b'customXml' not in xml
        if name=='Liste':
            assert [p.text for p in doc.paragraphs][-2:]==['████ Lieferung', '2. Lieferung']
            assert b'w:numPr' not in xml
        elif name=='Umbruch':
            assert doc.paragraphs[-1].text=='Kontakt ████\n Ende'
        elif name=='Tabelle':
            assert len(doc.tables[0].rows)==16
            assert doc.tables[0].cell(0,0)._tc is doc.tables[0].cell(2,1)._tc
            assert doc.tables[0].cell(0,0).vertical_alignment==WD_CELL_VERTICAL_ALIGNMENT.CENTER
        elif name=='Abschnitte':
            assert len(doc.sections)==3
            assert doc.sections[1].orientation==WD_ORIENT.LANDSCAPE
            assert b'w:num="2"' in xml and b'w:cols' in xml
        else:
            assert b'<w:u ' in xml and b'<w:highlight' in xml and b'<w:strike' in xml
            assert doc.sections[0].header.paragraphs[0].text=='Pruefbuero'
        print(name,'DOCX geprüft')
    sys.exit()

def sample():
    doc=Document()
    doc.core_properties.author='Nora Waldhain'
    doc.add_heading('Lieferung',1)
    doc.add_paragraph('Kontakt Nora Waldhain')
    return doc

doc=sample()
doc.sections[0].header.paragraphs[0].text='Pruefbuero'
doc.sections[0].footer.paragraphs[0].text='Lieferung 17'
p=doc.add_paragraph()
p.add_run('Stand ').underline=True
p.add_run('Entwurf').font.strike=True
p.add_run(' Endfassung').font.highlight_color=WD_COLOR_INDEX.YELLOW
p.add_run('2').font.superscript=True
doc.add_page_break()
doc.add_paragraph('Lieferung im Dezember')
doc.save(work/'Vertrag.docx')
with ZipFile(work/'Vertrag.docx') as source,ZipFile(work/'Vorlage.dotx','w',ZIP_DEFLATED) as target:
    for key in source.namelist():
        data=source.read(key)
        if key=='[Content_Types].xml':
            data=data.replace(b'wordprocessingml.document.main',b'wordprocessingml.template.main')
        target.writestr(key,data)

doc=sample()
t=doc.add_table(rows=16,cols=6)
cell=t.cell(0,0).merge(t.cell(2,1))
cell.text='Lieferung'
cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
for r in range(3,16):
    for c in range(6):
        t.cell(r,c).text='Nora Waldhain' if c==2 else f'Pos. {r}/{c}'
doc.save(work/'Tabelle.docx')
doc=sample()
sec=doc.add_section(WD_SECTION.NEW_PAGE)
sec.orientation=WD_ORIENT.LANDSCAPE
sec.page_width,sec.page_height=sec.page_height,sec.page_width
sec._sectPr.find(qn('w:cols')).set(qn('w:num'),'2')
doc.add_paragraph('Lieferung im Querformat '*100)
sec=doc.add_section(WD_SECTION.CONTINUOUS)
sec._sectPr.find(qn('w:cols')).set(qn('w:num'),'1')
doc.add_paragraph('Anlage zur Lieferung')
doc.save(work/'Abschnitte.docx')

doc=sample()
p=doc.add_paragraph('Kontakt Nora')
p.add_run().add_break()
p.add_run('Waldhain Ende').bold=True
doc.save(work/'Umbruch.docx')
doc=sample()
doc.add_paragraph('Lieferung', style='List Number')
doc.add_paragraph('Lieferung', style='List Number')
doc.save(work/'Liste.docx')
