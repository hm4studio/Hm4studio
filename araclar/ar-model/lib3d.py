import numpy as np, json, struct, zipfile
class Mesh:
  def __init__(s,mat): s.mat=mat; s.P=[]; s.N=[]; s.U=[]; s.I=[]
  def v(s,p,n,u): s.P.append(p); s.N.append(n); s.U.append(u); return len(s.P)-1
  def tri(s,a,b,c): s.I+= [a,b,c]
  def quad(s,a,b,c,d): s.I+= [a,b,c,a,c,d]
  def arrays(s): return (np.array(s.P,np.float32),np.array(s.N,np.float32),np.array(s.U,np.float32),np.array(s.I,np.uint32))
def nz(v): v=np.asarray(v,float); return v/np.linalg.norm(v)
def fix_winding(m):
  P,N,U,I=m.arrays(); I=I.reshape(-1,3).copy()
  for k,t in enumerate(I):
    c=np.cross(P[t[1]]-P[t[0]],P[t[2]]-P[t[0]])
    if np.dot(c,N[t[0]]+N[t[1]]+N[t[2]])<0: I[k]=t[[0,2,1]]
  m.I=I.reshape(-1).tolist()
def outline(x0,x1,z0,z1,rad,seg=8):
  # rad: dict corner-> r ; corners order: (x1,z1),(x1,z0),(x0,z0),(x0,z1) -> CCW seen from top? we'll compute normals explicitly
  pts=[];nrm=[]
  cs=[((x1,z1),(1,1),rad.get('x1z1',0)),((x1,z0),(1,-1),rad.get('x1z0',0)),((x0,z0),(-1,-1),rad.get('x0z0',0)),((x0,z1),(-1,1),rad.get('x0z1',0))]
  start={0:0,1:-90,2:-180,3:-270}
  for i,((cx,cz),(sx,sz),r) in enumerate(cs):
    a0=np.radians([0,-90,-180,-270][i]+90); 
    if r<=0:
      # two points with different normals (sharp corner)
      n1={0:(0,1),1:(1,0),2:(0,-1),3:(-1,0)}[i]; n2={0:(1,0),1:(0,-1),2:(-1,0),3:(0,1)}[i]
      pts+= [(cx,cz),(cx,cz)]; nrm+=[n1,n2]
    else:
      ccx,ccz=cx-sx*r,cz-sz*r
      for k in range(seg+1):
        a=a0-np.radians(90)*k/seg
        pts.append((ccx+r*np.cos(a),ccz+r*np.sin(a))); nrm.append((np.cos(a),np.sin(a)))
  return np.array(pts),np.array(nrm)
def slab(m_top,m_side,m_bot,x0,x1,z0,z1,y0,y1,rad,bev=0.0008,uvrect=None,side_tile=40,seg=8):
  O,ON=outline(x0,x1,z0,z1,rad,seg); n=len(O)
  if uvrect is None: uvrect=(x0,x1,z0,z1)
  ux0,ux1,uz0,uz1=uvrect
  uvf=lambda x,z:[(x-ux0)/(ux1-ux0),(z-uz0)/(uz1-uz0)]
  # profile: top inset -> bevel -> side -> bottom bevel -> bottom inset
  prof=[(-bev,y1,(0,1)),(0,y1-bev,(0.7071,0.7071)),(0,y0+bev,(0.7071,-0.7071)),(-bev,y0,(0,-1))]
  # top cap
  cx,cz=(x0+x1)/2,(z0+z1)/2
  c=m_top.v([cx,y1,cz],[0,1,0],uvf(cx,cz)); ring=[]
  for (px,pz),(nx,nzz) in zip(O,ON):
    x,z=px+nx*(-bev),pz+nzz*(-bev); ring.append(m_top.v([x,y1,z],[0,1,0],uvf(x,z)))
  for i in range(n): m_top.tri(c,ring[i],ring[(i+1)%n])
  cb=m_bot.v([cx,y0,cz],[0,-1,0],uvf(cx,cz)); rb=[]
  for (px,pz),(nx,nzz) in zip(O,ON):
    x,z=px+nx*(-bev),pz+nzz*(-bev); rb.append(m_bot.v([x,y0,z],[0,-1,0],uvf(x,z)))
  for i in range(n): m_bot.tri(cb,rb[i],rb[(i+1)%n])
  # side strip
  per=np.r_[0,np.cumsum(np.linalg.norm(np.diff(np.vstack([O,O[:1]]),axis=0),axis=1))]
  rows=[]
  for (off,y,(hn,vn)) in prof:
    row=[]
    for k,((px,pz),(nx,nzz)) in enumerate(zip(O,ON)):
      p=[px+nx*off,y,pz+nzz*off]; nn=nz([nx*hn,vn,nzz*hn]) if hn else [0,vn,0]
      row.append(m_side.v(p,nn,[per[k]*side_tile,(y-y0)*side_tile]))
    rows.append(row)
  for r in range(len(rows)-1):
    for i in range(n):
      j=(i+1)%n; m_side.quad(rows[r][i],rows[r+1][i],rows[r+1][j],rows[r][j])
def grid_top(m,x0,x1,z0,z1,yfun,nx,nzn,uvfun):
  idx=np.zeros((nx+1,nzn+1),int)
  for i in range(nx+1):
    for j in range(nzn+1):
      x=x0+(x1-x0)*i/nx; z=z0+(z1-z0)*j/nzn; e=1e-4
      y=yfun(x); dy=(yfun(x+e)-yfun(x-e))/(2*e)
      idx[i,j]=m.v([x,y,z],list(nz([-dy,1,0])),uvfun(x,z))
  for i in range(nx):
    for j in range(nzn): m.quad(idx[i,j],idx[i+1,j],idx[i+1,j+1],idx[i,j+1])
  return idx
def box_sides(m,x0,x1,y0,y1,z0,z1,faces,tile=1.0):
  F={'xp':([[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]],[1,0,0]),'xm':([[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]],[-1,0,0]),
     'zp':([[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],[0,0,1]),'zm':([[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],[0,0,-1]),
     'yp':([[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]],[0,1,0]),'ym':([[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]],[0,-1,0])}
  for f in faces:
    p,n=F[f]; L=np.linalg.norm(np.array(p[1])-np.array(p[0])); H=np.linalg.norm(np.array(p[3])-np.array(p[0]))
    ids=[m.v(p[k],n,[[0,0],[L*tile,0],[L*tile,H*tile*60],[0,H*tile*60]][k]) for k in range(4)]
    m.quad(*ids)
# ---------- dışa aktarma
def export_glb(path,meshes,mats,tex_files):
  bin_=bytearray(); views=[]; accs=[]; images=[]; textures=[]; texidx={}
  def view(data,target=None):
    while len(bin_)%4: bin_.append(0)
    o=len(bin_); bin_.extend(data); v={'buffer':0,'byteOffset':o,'byteLength':len(data)}
    if target: v['target']=target
    views.append(v); return len(views)-1
  def acc(a,typ,ct,tg):
    v=view(a.tobytes(),tg); d={'bufferView':v,'componentType':ct,'count':len(a),'type':typ}
    if typ=='VEC3': d['min']=a.min(0).tolist(); d['max']=a.max(0).tolist()
    accs.append(d); return len(accs)-1
  for name,path_ in tex_files.items():
    v=view(open(path_,'rb').read()); images.append({'bufferView':v,'mimeType':'image/png' if path_.endswith('png') else 'image/jpeg'})
    textures.append({'source':len(images)-1,'sampler':0}); texidx[name]=len(textures)-1
  matlist=list(mats.keys()); gm=[]
  for k in matlist:
    m=mats[k]; pbr={'metallicFactor':m.get('metal',0),'roughnessFactor':m.get('rough',0.9),'baseColorTexture':{'index':texidx[m['tex']]}}
    if m.get('mr'): pbr['metallicRoughnessTexture']={'index':texidx[m['mr']]}; pbr['metallicFactor']=1; pbr['roughnessFactor']=1
    gm.append({'name':k,'pbrMetallicRoughness':pbr})
  prims=[]
  for me in meshes:
    fix_winding(me); P,N,U,I=me.arrays(); U2=U.copy(); U2[:,1]=1-U2[:,1]
    prims.append({'attributes':{'POSITION':acc(P,'VEC3',5126,34962),'NORMAL':acc(N,'VEC3',5126,34962),'TEXCOORD_0':acc(U2,'VEC2',5126,34962)},'indices':acc(I,'SCALAR',5125,34963),'material':matlist.index(me.mat)})
  g={'asset':{'version':'2.0','generator':'HM4 Studio'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':'Album'}],'meshes':[{'primitives':prims}],
     'materials':gm,'textures':textures,'images':images,'samplers':[{'wrapS':10497,'wrapT':10497,'magFilter':9729,'minFilter':9987}],'accessors':accs,'bufferViews':views,'buffers':[{'byteLength':0}]}
  while len(bin_)%4: bin_.append(0)
  g['buffers'][0]['byteLength']=len(bin_)
  js=json.dumps(g,separators=(',',':')).encode()
  while len(js)%4: js+=b' '
  open(path,'wb').write(struct.pack('<III',0x46546C67,2,28+len(js)+len(bin_))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(bin_),0x004E4942)+bytes(bin_))
def export_usdz(path,meshes,mats,tex_files):
  A=lambda a,f:'['+', '.join(f(x) for x in a)+']'
  f3=lambda v:'(%.6g, %.6g, %.6g)'%tuple(v); f2=lambda v:'(%.6g, %.6g)'%tuple(v)
  body=''
  for k,me in enumerate(meshes):
    P,N,U,I=me.arrays()
    body+=f'''    def Mesh "m{k}"
    {{
        uniform bool doubleSided = 0
        int[] faceVertexCounts = {A([3]*(len(I)//3),str)}
        int[] faceVertexIndices = {A(I,str)}
        point3f[] points = {A(P,f3)}
        normal3f[] normals = {A(N,f3)} (
            interpolation = "vertex"
        )
        texCoord2f[] primvars:st = {A(U,f2)} (
            interpolation = "vertex"
        )
        uniform token subdivisionScheme = "none"
        rel material:binding = </Album/Mat/{me.mat}>
    }}
'''
  ms=''
  for name,m in mats.items():
    tx=lambda nm,f,out,cs: f'''            def Shader "{nm}"
            {{
                uniform token info:id = "UsdUVTexture"
                asset inputs:file = @{f}@
                float2 inputs:st.connect = </Album/Mat/{name}/ST.outputs:result>
                token inputs:wrapS = "repeat"
                token inputs:wrapT = "repeat"
                token inputs:sourceColorSpace = "{cs}"
                {out}
            }}
'''
    extra=tx('TX',tex_files[m['tex']].split('/')[-1],'float3 outputs:rgb','sRGB')
    if m.get('mr'):
      rline=f'float inputs:roughness.connect = </Album/Mat/{name}/MR.outputs:g>'; mline=f'float inputs:metallic.connect = </Album/Mat/{name}/MR.outputs:b>'
      extra+=tx('MR',tex_files[m['mr']].split('/')[-1],'float outputs:g\n                float outputs:b','raw')
    else:
      rline=f"float inputs:roughness = {m.get('rough',0.9)}"; mline=f"float inputs:metallic = {m.get('metal',0)}"
    ms+=f'''        def Material "{name}"
        {{
            token outputs:surface.connect = </Album/Mat/{name}/PBR.outputs:surface>
            def Shader "PBR"
            {{
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor.connect = </Album/Mat/{name}/TX.outputs:rgb>
                {rline}
                {mline}
                token outputs:surface
            }}
            def Shader "ST"
            {{
                uniform token info:id = "UsdPrimvarReader_float2"
                token inputs:varname = "st"
                float2 outputs:result
            }}
{extra}        }}
'''
  usda=f'''#usda 1.0
(
    defaultPrim = "Album"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Album" (
    kind = "component"
)
{{
{body}    def Scope "Mat"
    {{
{ms}    }}
}}
'''
  files=[('album.usda',usda.encode())]+[(p.split('/')[-1],open(p,'rb').read()) for p in tex_files.values()]
  with open(path,'wb') as fp:
    zf=zipfile.ZipFile(fp,'w',zipfile.ZIP_STORED)
    for name,data in files:
      off=fp.tell()+30+len(name.encode())+4; pad=(64-off%64)%64
      zi=zipfile.ZipInfo(name,(2026,1,1,0,0,0)); zi.extra=struct.pack('<HH',0x1986,pad)+b'\0'*pad
      zf.writestr(zi,data)
    zf.close()
