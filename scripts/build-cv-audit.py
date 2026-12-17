"""Create fictional CV fixtures. Requires ReportLab, Arial and Poppler."""
from pathlib import Path
from subprocess import run
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

for name, font in [('R','arial'),('B','arialbd')]:
    pdfmetrics.registerFont(TTFont(name, f'C:/Windows/Fonts/{font}.ttf'))
out = Path('docs/cv-audit')
out.mkdir(exist_ok=True)
tmp = Path('.local/resume-qa')
tmp.mkdir(parents=True,exist_ok=True)
w,h=A4
ink,muted,teal,light='#103348','#435e70','#006d63','#e5f2f1'
def text(x,y,line,size=11,color=ink,font='R'):
    c.setFillColor(color)
    c.setFont(font,size)
    c.drawString(x,h-y,line)
def start(file):
    global c
    c=Canvas(str(out/(file+'.pdf')),pagesize=A4)
    c.setTitle('JobRadius | '+file)
def profile(wrong=False):
    c.setFillColor(ink)
    c.rect(0,h-132,w,132,fill=1,stroke=0)
    text(34,55,'Trần Hoài Linh' if not wrong else 'Trần Minh Anh',28,'#ffffff','B')
    text(35,83,'Chuyên viên phân tích dữ liệu',15,'#9be1d3')
    text(35,110,'Đà Nẵng     /     Ứng viên minh họa',10,'#e3eef2')
    c.setFillColor(light)
    c.rect(0,0,213,h-132,fill=1,stroke=0)
    def head(x,y,label):
        text(x,y,label,12,teal,'B')
    head(25,175,'LIÊN HỆ')
    head(239,175,'GIỚI THIỆU')
    text(25,203,'candidate2@demo.local' if not wrong else 'other@example.org')
    text(239,203,'Tôi xây dựng báo cáo vận hành cho chuỗi bán lẻ.')
    text(25,224,'0900 000 000' if not wrong else '0900 000 001')
    text(239,224,'Tôi quan tâm đến dự báo nhu cầu và quản lý kho.')
    head(25,285,'KỸ NĂNG')
    head(239,285,'KINH NGHIỆM LÀM VIỆC')
    for i,(a,b) in enumerate(zip(['SQL','Power BI','Python','Excel'],['Công ty Hạ Lam   /   2023 – 2026','Chuyên viên phân tích dữ liệu','Tự động hóa 12 báo cáo theo tuần, giảm 30%','thời gian tổng hợp dữ liệu bán hàng.'])):
        text(25,313+i*22,a)
        text(239,313+i*22,b,11,ink,'B' if not i else 'R')
    head(25,446,'NGOẠI NGỮ')
    head(239,446,'DỰ ÁN TIÊU BIỂU')
    text(25,474,'Tiếng Anh B2')
    text(239,474,'Dự báo hàng tồn kho',11,ink,'B')
    text(239,498,'Xây dựng mô hình dự báo theo mùa với Python.')
    head(25,568,'CHỨNG CHỈ')
    head(239,568,'HỌC VẤN')
    text(25,595,'PL-300   /   2025')
    text(239,595,'Đại học Hòa Sơn   /   2019 – 2023',11,ink,'B')
    text(239,618,'Cử nhân hệ thống thông tin')
    head(239,683,'THÀNH TÍCH')
    text(239,712,'Giải nhất cuộc thi phân tích dữ liệu năm 2024.')
    text(239,805,'JobRadius    /    Dữ liệu giả lập    /    01',9,muted)
for file,wrong in [('01-hai-cot',False),('02-khac-chu',True)]:
    start(file)
    profile(wrong)
    c.save()
run(['pdftoppm','-png','-singlefile','-scale-to','1900',str(out/'01-hai-cot.pdf'),str(tmp/'cv-scan')],check=True)
start('03-ban-scan')
c.drawImage(str(tmp/'cv-scan.png'),0,0,w,h)
c.save()
start('04-bang-song-ngu')
text(38,66,'Trần Hoài Linh',24,ink,'B')
for i,(k,v) in enumerate([('Email','candidate2@demo.local'),('Điện thoại','+84 900 000 000'),('Skills','SQL, Power BI, Excel'),('Experience','Công ty Hạ Lam, 2023 – 2026'),('Education','Đại học Hòa Sơn'),('Projects','Dự báo hàng tồn kho'),('Languages','Tiếng Anh B2'),('Certificates','PL-300'),('References','Ngô Minh Huy')]):
    y=148+i*66
    c.setFillColor(light)
    c.rect(38,h-y-18,520,50,fill=1,stroke=0)
    text(52,y,k,12,teal,'B')
    text(202,y,v,12)
text(202,711,'reference@example.org   /   0900 111 111')
text(38,796,'JobRadius    /    Dữ liệu giả lập',9,muted)
c.save()
start('05-thieu-email')
text(46,90,'Trần Hoài Linh',26,ink,'B')
text(46,125,'0900 000 000',13)
text(46,195,'Kỹ năng',14,teal,'B')
text(46,226,'SQL, Power BI, Excel',12)
text(46,290,'Kinh nghiệm',14,teal,'B')
text(46,324,'Công ty Hạ Lam  /  Báo cáo bán hàng và phân tích doanh thu.')
text(46,790,'JobRadius    /    Dữ liệu giả lập',9,muted)
c.save()
