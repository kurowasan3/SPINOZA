# SPINOZA のアプリのアイコン（v0.17.9〜）を描く：紺の地に太い「S」、原子の軌道と電子（橙の点）。
#   python3 tools/icon/draw_icon.py   → icons/ の 4 枚（512・192・apple-touch 180・maskable 512）を書き直す
#   必要：pip install cairocffi（フォントは Inter ExtraBold。SIL OFL）。maskable は中央 80% の安全域に収めるため 0.78 倍で描く
import cairocffi as cairo, math, sys, os
NAVY=(0x16/255,0x3f/255,0x39/255); DEEP=(0x0b/255,0x2e/255,0x29/255); PRIMARY=(0x0b/255,0x75/255,0x65/255)
MINT=(0x4f/255,0xcf/255,0xb9/255); ORANGE=(1.0,0.66,0.33)

def draw(size, scale=1.0, out=None):
    s=cairo.ImageSurface(cairo.FORMAT_RGB24,size,size); c=cairo.Context(s)
    # 地：紺から濃い緑への斜めのグラデーション（アプリの上部バーと同じ色の系統）
    g=cairo.LinearGradient(0,0,size,size); g.add_color_stop_rgb(0,*NAVY); g.add_color_stop_rgb(1,*DEEP)
    c.set_source(g); c.paint()
    c.translate(size/2,size/2); c.scale(size*scale/512,size*scale/512)   # 512 の座標で描く
    # 原子の軌道（傾けた楕円）。S の後ろを通る
    def orbit(alpha, a0=0, a1=2*math.pi):
        c.save(); c.rotate(math.radians(-28)); c.scale(1,0.36)
        c.new_path(); c.arc(0,0,205,a0,a1); c.restore()
        c.set_source_rgba(*MINT,alpha); c.set_line_width(15); c.set_line_cap(cairo.LINE_CAP_ROUND); c.stroke()
    orbit(0.9)
    # 太い S（Inter ExtraBold）
    c.select_font_face('Inter ExtraBold', cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    c.set_font_size(330)
    xb,yb,w,h,_,_=c.text_extents('S')
    c.new_path(); c.move_to(-w/2-xb, -h/2-yb); c.text_path('S')
    c.set_source_rgb(*NAVY); c.set_line_width(26); c.set_line_join(cairo.LINE_JOIN_ROUND); c.stroke_preserve()   # 軌道と離すふち
    c.set_source_rgb(1,1,1); c.fill()
    # 軌道の手前側の一部（S の前を通って見える立体感）
    orbit(0.95, math.radians(200), math.radians(250))
    # 電子（軌道の上の点）
    c.save(); c.rotate(math.radians(-28)); ex,ey=205*math.cos(math.radians(330)),205*0.36*math.sin(math.radians(330)); c.restore()
    r=math.radians(-28); px,py=ex*math.cos(r)-ey*math.sin(r), ex*math.sin(r)+ey*math.cos(r)
    c.new_path(); c.arc(px,py,24,0,2*math.pi); c.set_source_rgb(*ORANGE); c.fill()
    s.write_to_png(out)

d=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'icons') + os.sep
draw(512,1.0,d+'icon-512.png'); draw(192,1.0,d+'icon-192.png'); draw(180,1.0,d+'apple-touch-icon.png')
draw(512,0.78,d+'icon-maskable.png')   # 安全域（中央 80% の円）に収める
print('ok')
