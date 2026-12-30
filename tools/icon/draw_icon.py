# SPINOZA のアプリのアイコン（v0.17.10〜）を描く：深い緑の地に、2 本の腕をもつ渦巻銀河（ミントの星の集まり、中心は金色）。
#   python3 tools/icon/draw_icon.py   → icons/ の 4 枚（512・192・apple-touch 180・maskable 512）を書き直す
#   必要：pip install cairocffi。星の並びは乱数の種 7 で決まるので、何度描いても同じ絵になる
#   腕は対数らせん r = r0·e^{bθ}（b = 0.24）を傾けて見たもの。外へ行くほど太く・薄くする
#   maskable は中央 80% の安全域に収めるため 0.8 倍で描く
import cairocffi as cairo, math, random, os

def draw(size, scale=1.0, out='x.png'):
    s=cairo.ImageSurface(cairo.FORMAT_RGB24,size,size); c=cairo.Context(s)
    S=size/512.0; cx=cy=size/2
    g=cairo.RadialGradient(cx,cy,0,cx,cy,size*0.75)
    g.add_color_stop_rgb(0,0x16/255,0x3f/255,0x39/255); g.add_color_stop_rgb(1,0x06/255,0x1c/255,0x19/255)
    c.set_source(g); c.paint()
    rnd=random.Random(7)
    # 背景の星
    for _ in range(70):
        x,y=rnd.uniform(0,size),rnd.uniform(0,size)
        if math.hypot(x-cx,y-cy)<size*0.38*scale: continue
        c.set_source_rgba(1,1,1,rnd.uniform(.25,.7)); c.arc(x,y,rnd.uniform(.6,1.4)*S,0,2*math.pi); c.fill()
    R=315*S*scale; tilt=0.62; rot=-0.45
    def P(r,th):
        x,y=r*math.cos(th), r*math.sin(th)*tilt
        return cx+x*math.cos(rot)-y*math.sin(rot), cy+x*math.sin(rot)+y*math.cos(rot)
    # 腕：対数らせん r = r0·e^{bθ}。外へ行くほど太く・薄く
    b_=0.24; r0=R*0.16; thmax=math.log(1/0.16)/b_
    for arm in range(2):
        n=900
        for i in range(n):
            t=i/(n-1); th=t*thmax; r=r0*math.exp(b_*th)
            x,y=P(r,th+arm*math.pi)
            w=(10+26*t)*S*scale; a=0.06*(1-t)**1.4
            gg=cairo.RadialGradient(x,y,0,x,y,w)
            gg.add_color_stop_rgba(0,0x6f/255,0xe0/255,0xc8/255,a); gg.add_color_stop_rgba(1,0x4f/255,0xcf/255,0xb9/255,0)
            c.set_source(gg); c.arc(x,y,w,0,2*math.pi); c.fill()
        for _ in range(int(520*scale*scale)+80):
            t=rnd.random()**1.2; th=t*thmax; r=r0*math.exp(b_*th)
            x,y=P(r*(1+rnd.gauss(0,0.07+0.05*t)),th+arm*math.pi+rnd.gauss(0,0.05))
            c.set_source_rgba(0.88,1,0.97,rnd.uniform(.3,.9)*(1-0.6*t))
            c.arc(x,y,rnd.uniform(.4,1.5)*S*scale,0,2*math.pi); c.fill()
        # 腕にある若い星の集まり（少しだけ）
        for _ in range(5):
            t=rnd.uniform(.25,.75); th=t*thmax; r=r0*math.exp(b_*th); x,y=P(r,th+arm*math.pi)
            c.set_source_rgba(0.85,0.95,1,0.8); c.arc(x,y,2.0*S*scale,0,2*math.pi); c.fill()
    # 中心のバルジ
    b=cairo.RadialGradient(cx,cy,0,cx,cy,82*S*scale)
    b.add_color_stop_rgba(0,1,0.97,0.88,1); b.add_color_stop_rgba(0.18,1,0.88,0.62,0.9)
    b.add_color_stop_rgba(0.5,0.95,0.70,0.40,0.35); b.add_color_stop_rgba(1,0.95,0.6,0.3,0)
    c.set_source(b); c.arc(cx,cy,82*S*scale,0,2*math.pi); c.fill()
    s.write_to_png(out)
d=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'icons') + os.sep
draw(512,1.0,d+'icon-512.png'); draw(192,1.0,d+'icon-192.png'); draw(180,1.0,d+'apple-touch-icon.png')
draw(512,0.8,d+'icon-maskable.png')   # 安全域（中央 80% の円）に収める
print('ok')
