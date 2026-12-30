"""Nur synthetische Eingänge, eigener PDF-Vergleich über Poppler und Pillow."""
from pathlib import Path
import subprocess
import sys
import hashlib
from zipfile import ZipFile
from io import BytesIO
from PIL import Image,ImageChops
from reportlab.pdfgen.canvas import Canvas

base=Path(__file__).resolve().parents[1]
folder=base/".work"
report=folder/"Bericht.pdf"
if len(sys.argv)==1:
    c=Canvas(str(report),pagesize=(720,480),invariant=True)
    for n in range(3):
        c.setFillColorRGB(.18,.28,.58)
        c.rect(35,400,40,40,stroke=0,fill=1)
        c.setFillColorRGB(0,0,0)
        c.drawString(116,411,"Jahresbericht")
        c.drawString(36,367,"Nora Waldhain")
        c.drawString(400,367,"Lieferung abgeschlossen")
        for i in range(8):
            c.line(36,322-i*32,680,322-i*32)
            c.drawString(48,300-i*32,"Material")
            c.drawString(400,300-i*32,"Position")
        c.line(310,98,310,322)
        c.bezier(35,55,120,88,36,22,148,45)
        c.showPage()
    c.save()
    for name in ['Spalten','Kopf','Schrift']:
        c=Canvas(str(folder/(name+'.pdf')),pagesize=(612,792),invariant=True)
        if name=='Kopf':
            from reportlab.lib.utils import ImageReader
            c.drawImage(ImageReader(str(base.parents[1]/'public/brand/icon-512.png')),30,680,80,80,mask='auto')
        if name=='Schrift': c.setFont('Helvetica-Bold',18)
        c.drawString(140,712,'Lieferung')
        c.setFont('Helvetica',12)
        c.drawString(40,635,'Nora Waldhain')
        c.setStrokeColorRGB(.2,.3,.6)
        c.setLineWidth(1.5)
        c.line(302,70,302,650)
        for column in [40,326]:
            for i in range(18):
                c.drawString(column,600-24*i,'Weitere Hinweise zur Lieferung')
        c.showPage()
        c.save()
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.pdfbase import pdfmetrics
    import reportlab
    pdfmetrics.registerFont(TTFont('VeraTest', str(Path(reportlab.__file__).parent/'fonts/Vera.ttf')))
    for name in ['A4','Satz','Grenze','Farbverlauf','Sonderschrift']:
        c=Canvas(str(folder/(name+'.pdf')),pagesize=A4 if name!='Grenze' else (480,620),invariant=True)
        for page in range(30 if name=='Grenze' else 1):
            if name=='Sonderschrift':
                c.setFont('VeraTest',13)
            if name=='A4':
                c.drawImage(ImageReader(str(base.parents[1]/'public/brand/icon-512.png')),30,680,80,80,mask='auto')
            if name=='Farbverlauf':
                from reportlab.lib import colors
                c.saveState()
                p=c.beginPath()
                p.rect(25,650,510,120)
                c.clipPath(p,stroke=0)
                c.linearGradient(25,675,535,675,(colors.darkblue,colors.magenta))
                c.restoreState()
            if name=='Satz':
                for i,font in enumerate(['Times-Roman','Times-Bold','Times-Italic','Times-BoldItalic','Courier-BoldOblique','Helvetica-Oblique']):
                    c.setFont(font,12)
                    c.setFillColorRGB(.25,.36,.83)
                    c.drawString(40,455-i*18,'Spalte '+str(i)+' mit Lieferung')
                c.setFillColorRGB(0,0,0)
                c.setFont('Helvetica',12)
                c.setDash(4,2)
                c.line(20,490,450,490)
            c.drawString(30,550,'Nora Waldhain')
            c.drawString(30,510,'Lieferung '+str(page+1))
            c.showPage()
        c.save()
    c=Canvas(str(folder/'Unterlegt.pdf'),pagesize=(400,320),invariant=True)
    c.setFillColorRGB(.9,.2,.3)
    c.rect(42,220,10,9,stroke=0,fill=1)
    c.setFillColorRGB(0,0,0)
    c.drawString(40,220,'Nora Waldhain')
    c.drawString(40,175,'Lieferung')
    c.showPage();c.save()
    c=Canvas(str(folder/'Kontrast.pdf'),pagesize=(400,320),invariant=True)
    c.setFillColorRGB(.05,.2,.3)
    c.rect(18,199,362,49,stroke=0,fill=1)
    c.setFillColorRGB(1,1,1)
    c.drawString(40,220,'Nora Waldhain')
    c.setFillColorRGB(0,0,0)
    c.drawString(40,175,'Lieferung')
    c.showPage();c.save()
    c=Canvas(str(folder/'Gekippt.pdf'),pagesize=(720,480),invariant=True)
    c.translate(25,210)
    c.rotate(0.49)
    c.drawString(0,0,"Lieferung "*8+"Kontakt Nora Waldhain")
    c.showPage();c.save()
    c=Canvas(str(folder/'Geschert.pdf'),pagesize=(720,480),invariant=True)
    c.translate(25,210)
    c.skew(9,0)
    c.drawString(0,0,"Lieferung Kontakt Nora Waldhain")
    c.showPage();c.save()
    c=Canvas(str(folder/'Scan.pdf'),pagesize=(300,340),invariant=True)
    c.rect(20,30,150,100,stroke=1,fill=1);c.showPage();c.save()
else:
    def render(path,i):
        return Image.open(BytesIO(subprocess.check_output(['pdftoppm','-f',str(i),'-l',str(i),'-singlefile','-r','144','-png',path]))).convert('RGB')
    for mask in ['keep','masked']:
        result=Path(sys.argv[1])/(mask+'.pdf')
        text=subprocess.check_output(['pdftotext',result,'-'])
        assert text.count(b'Lieferung')==3 and b'Waldhain' not in text
        for i in [1,2,3]:
            a,b=render(report,i),render(result,i)
            assert a.size==b.size==(1440,960)
            logo=(82,92,124,134)
            if mask=='masked' and i==1:
                assert b.crop(logo).getbbox() is None
            else:
                assert a.crop(logo).getpixel((2,2))==b.crop(logo).getpixel((2,2))
            assert b.crop((76,210,210,227)).getbbox() is None
            print(mask,i,ImageChops.difference(a,b).getbbox())
    for i in [1,2,3]:
        a,b=(render(Path(sys.argv[1])/k,i) for k in ('keep.pdf','masked.pdf'))
        changed=ImageChops.difference(a,b).getbbox()
        if i==1:
            # Die Rasterung der Grafik durch PDF.js und Poppler hat unterschiedliche Kantenglättung.
            assert changed and b.crop((82,92,124,134)).getbbox() is None
            a.paste('black',(55,61,170,180))
            b.paste('black',(55,61,170,180))
            assert sum(ImageChops.difference(a,b).convert('L').histogram()[32:]) < 0.02*a.width*a.height
        else:
            assert changed is None
    directory=Path(sys.argv[1])
    for name in ['a4','gradient','typeset','Schrift','Kopf','Spalten']:
        text=subprocess.check_output(['pdftotext',directory/(name+'.pdf'),'-'])
        assert b'Waldhain' not in text and b'Lieferung' in text,name
    assert not subprocess.check_output(['pdftotext',directory/'custom.pdf','-']).strip()
    assert not subprocess.check_output(['pdftotext',directory/'tilt.pdf','-']).strip()
    tilted=render(directory/'tilt.pdf',1)
    assert tilted.width==1440 and tilted.height==960
    assert tilted.crop((50,510,200,542)).getextrema()[0][0]<50
    # Der letzte Name liegt wegen der Drehung einige Pixel über der ursprünglichen Grundlinie.
    assert tilted.crop((1000,516,1142,532)).getbbox() is None
    custom=render(directory/'custom.pdf',1)
    assert custom.crop((64,568,208,584)).getbbox() is None
    offer=subprocess.check_output(['pdftotext',directory/'offer.pdf','-']).decode()
    assert 'Testini' not in offer and 'Faltbogen Werkstatt' not in offer and 'Materialprobe' in offer
    assert b'Waldhain' not in subprocess.check_output(['pdftotext',directory/'layer.pdf','-'])
    assert render(directory/'layer.pdf',1).crop((86,184,102,198)).getbbox() is None
    parts=[]
    for name in ['keep','masked']:
        with ZipFile(Path(sys.argv[1])/(name+'.docx')) as z:
            xml=b''.join(z.read(k) for k in z.namelist() if k.endswith(('.xml','.rels')))
            assert b'Bellini' not in xml
            assert b'<w:tbl' in xml and b'footer' in xml and b'header' in xml and b'TargetMode="External"' not in xml
            parts.append([z.read(k) for k in z.namelist() if k.startswith('word/media/')])
            print(name,[hashlib.sha256(z.read(k)).hexdigest()[:10] for k in z.namelist() if k.startswith('word/media/')])

    assert len(parts[0])==len(parts[1])>=4
    assert parts[0][1]==parts[0][3]
    assert [i for i,(before,after) in enumerate(zip(*parts)) if before!=after]==[1]
    img=Image.open(BytesIO(parts[1][1])).convert('RGB')
    assert img.getpixel((img.width//4,img.height//2))==(0,0,0)
    print('Nur die gewählte Verwendung des Logos wurde verändert.')
