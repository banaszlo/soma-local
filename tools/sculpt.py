"""Generate original stylized adult mannequin, in a simple normalized coordinate system.
Dimensions and forms are hand drawn. No external files or image inputs."""
from pathlib import Path
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter as blur,map_coordinates
from skimage.measure import marching_cubes
import fast_simplification as fs, trimesh,struct
import time
out=Path(__file__).resolve().parents[1]/'src'/'mannequin.bin'
start=time.time()
res=[]
class Form:
 def __init__(self,x0,x1,y0,y1,z0,z1,h):
  self.origin=np.array([x0,y0,z0]);self.h=h
  self.ax=[np.arange(a,b+h/2,h,dtype=np.float32) for a,b in [(x0,x1),(y0,y1),(z0,z1)]]
  self.a=np.full(tuple(map(len,self.ax)),100,dtype='f')
 def region(self,x0,x1,y0,y1,z0,z1,func,s=5,neg=False):
  sub=tuple(slice(*np.searchsorted(ax,[a,b])) for ax,a,b in zip(self.ax,[x0,y0,z0],[x1,y1,z1]))
  x,y,z=np.ix_(*(ax[k] for ax,k in zip(self.ax,sub)))
  d=func(x,y,z); a=self.a[sub]; b=-a if neg else a
  u=np.minimum(b,d)
  if s>0:u-=np.maximum(s-np.abs(b-d),0)**2/(4*s)
  a[:]=-u if neg else u
 def ell(self,c,r,s=5,neg=False,shear=(0,0,0),deform=None):
  x,y,z=c;rx,ry,rz=r
  sx,sz,sy=shear
  b=s+4;bx=rx+b+abs(sx)*(ry+b);bz=rz+b+abs(sz)*(ry+b)+abs(sy)*(rx+b)
  def f(X,Y,Z):
   v=Y-y;u=X-x-sx*v;w=Z-z-sz*v-sy*u
   t=np.sqrt((u/rx)**2+(v/ry)**2+(w/rz)**2)-1
   return t*min(r)+(deform(X,Y,Z) if deform else 0)
  self.region(x-bx,x+bx,y-ry-b,y+ry+b,z-bz,z+bz,f,s,neg)
 def loft(self,rows,side=1,p=2,s=8,deform=None):
  rows=np.array(sorted(rows))
  curve=PchipInterpolator(rows[:,0],rows[:,1:],axis=0)
  y0,y1=rows[[0,-1],0]
  def f(X,Y,Z):
   x,z,w,d=curve(np.clip(Y[0,:,0],y0,y1)).astype('f').T[:,:,None]
   u=abs(X*side-x); v=abs(Z-z)
   a=(((u/w)**p+(v/d)**p)**(1/p)-1)*np.minimum(w,d)
   if deform:a+=deform(X,Y,Z)
   return np.maximum(a,np.maximum(y0-Y,Y-y1))
  xx=rows[:,1]*side;zz=rows[:,2];w=rows[:,3];d=rows[:,4]
  b=s+20
  self.region(min(xx-w)-b,max(xx+w)+b,y0-b,y1+b,min(zz-d)-b,max(zz+d)+b,f,s)
 def tube(self,a,b,r,t=None,s=5,neg=False):
  t=t or r;v=np.array(b)-np.array(a);l=float(v@v)
  def f(x,y,z):
   dx=x-a[0];dy=y-a[1];dz=z-a[2]
   f=np.clip((dx*v[0]+dy*v[1]+dz*v[2])/l,0,1)
   return np.sqrt((dx-v[0]*f)**2+(dy-v[1]*f)**2+(dz-v[2]*f)**2)-(r+(t-r)*f)
  q=max(r,t)+s+5
  self.region(*[u for x,y in zip(a,b) for u in (min(x,y)-q,max(x,y)+q)],f,s,neg)
 def finish(self,id,target,smooth=1.2):
  print(id,round(time.time()-start,1),'marching',self.a.shape,flush=True)
  d=blur(self.a,smooth/self.h)
  v,f,n,k=marching_cubes(d,0,spacing=(self.h,)*3,allow_degenerate=False)
  v+=self.origin
  if len(f)>target:v,f=fs.simplify(v,f,target_count=target,agg=5)
  mesh=trimesh.Trimesh(v,f,process=False)
  if mesh.volume<0:f=f[:,::-1]
  print(id,len(v),len(f),mesh.is_watertight,'bounds',np.round(mesh.bounds,1).tolist(),round(time.time()-start,2),flush=True)
  assert len(v)<65535 and mesh.is_watertight
  res.append(struct.pack('<III',id,len(v),len(f))+np.rint(v*16).astype('<i2').tobytes()+f.astype('<u2').tobytes())
def body():
 m=Form(-415,415,-12,1820,-190,269,2.4)
 def face(x,y,z):
  a=abs(x)
  def bulge(u,v,w,d):return np.exp(-((a-u)/w)**2-((y-v)/d)**2)
  relief=8*bulge(31,1680,20,11)-5.8*bulge(29,1698,23,10)-4*bulge(45,1657,22,18)+2.5*bulge(37,1617,13,16)-3*bulge(2,1619,25,10)+3.2*bulge(0,1617,17,2.8)-2.5*bulge(4,1591,19,10)-4*bulge(0,1683,9,20)
  return relief*np.clip((z-39)/33,0,1)
 m.loft([(1578,0,59,9,10),(1585,0,50,27,42),(1600,0,32,46,63),(1623,0,21,59,77),(1653,0,14,68,88),(1680,0,7,72,93),(1716,0,5,76,96),(1750,0,3,73,87),(1770,0,1,63,75),(1789,0,0,43,51),(1798,0,0,20,25),(1800,0,0,4,5)],p=2.2,s=6,deform=face)
 m.ell((0,1662,103),(10,32,10),5,shear=(0,-.28,0))
 m.ell((0,1647,113),(11,10,9),5)
 m.ell((0,1565,-5),(56,110,60),20,shear=(0,.13,0))
 def torso(x,y,z):
  a=np.abs(x)
  return np.clip((z-24)/60,0,1)*(4*np.exp(-((a)/9)**2-((y-1355)/80)**2)-7*np.exp(-((a-78)/64)**2-((y-1335)/55)**2) + 2.5*np.exp(-((y-1300)/8)**2-((a-87)/48)**2))
 m.loft([(785,0,2,41,38),(810,0,4,105,82),(862,0,4,153,112),(942,0,2,165,116),(992,0,5,154,112),(1083,0,6,137,102),(1150,0,2,140,106),(1250,0,0,160,119),(1330,0,-1,181,125),(1390,0,-3,197,122),(1430,0,-7,203,111),(1465,0,-11,185,93),(1494,0,-10,120,76),(1522,0,-7,66,61),(1543,0,-4,45,43)],p=2.33,s=21,deform=torso)
 for l in [-1,1]:
  m.ell((l*11,1644,105),(7,6,9),4)
  m.ell((l*74,1663,-1),(10,29,16),6,shear=(0,-.2,0))
  m.ell((l*84,1666,0),(6,18,9),2,True)
  m.ell((l*34,1678,78),(16,7.5,14),4)
  m.tube((l*49,1615,15),(l*21,1478,64),7,8,13)
  m.tube((l*13,1444,94),(l*139,1459,57),6,9,13)
  m.loft([(804,303,29,21,26),(875,307,31,29,36),(936,300,17,32,39),(1012,285,-3,41,51),(1085,268,-20,47,54),(1148,255,-27,38,44),(1200,244,-19,42,51),(1312,228,1,51,62),(1375,217,1,58,68),(1417,203,-2,61,64),(1451,190,-6,51,52),(1473,180,-5,24,32),(1479,174,-6,10,13)],side=l,s=26)
  m.ell((l*256,1142,-57),(24,27,20),9)
  m.loft([(767,310,47,13,31),(805,315,47,20,45),(847,309,41,23,43),(893,306,25,24,24)],side=l,s=8)
  for j,(u,d,r) in enumerate([(78,97,9.5),(55,105,9.6),(32,98,8.8),(11,79,8)]):
   a=(l*310,806,u);b=(l*313,806-d*.58,u+1);c=(l*301,806-d+7,u+1)
   m.tube(a,b,r+1,r,4);m.tube(b,c,r,r*.79,3)
  m.tube((l*301,850,62),(l*295,815,93),15,12,8)
  m.tube((l*295,815,93),(l*289,779,110),12,9,5)
  m.loft([(31,110,-6,23,28),(91,110,-11,34,41),(145,110,-8,31,37),(246,110,-12,42,55),(347,105,-19,55,67),(399,103,-13,52,61),(471,102,8,47,54),(510,98,10,54,62),(603,93,13,67,81),(714,88,10,78,94),(819,85,3,82,99),(899,76,-2,79,89),(950,72,-4,51,63)],side=l,s=23)
  m.ell((l*100,482,47),(37,46,30),16)
  m.ell((l*110,48,-15),(38,47,52),12)
  m.ell((l*111,41,61),(41,37,106),16,shear=(0,-.7,0))
  m.tube((l*107,86,8),(l*112,48,96),33,27,9)
  m.ell((l*120,27,141),(53,27,47),10,shear=(0,0,-.3*l))
  for j in range(5):
   m.ell((l*(86+18*j),18-j*1.1,181-j*7),(13-j*.9,16-j*1.2,24-j*2),6)
 m.a[:,m.ax[1]<0,:]=np.maximum(m.a[:,m.ax[1]<0,:],-m.ax[1][m.ax[1]<0][None,:,None])
 m.finish(0,106000,2)
body()
def organs():
 m=Form(-100,100,1654,1806,-102,108,1.3)
 rng=np.random.default_rng(42)
 def folds(x,y,z):
  dims=tuple(len(a) for a in (x[:,0,0],y[0,:,0],z[0,0,:]))
  n=blur(rng.normal(size=dims).astype('f'),3.6)
  return 5.9*np.exp(-np.square(n/(n.std()*.33)))+16*np.exp(-np.square(x/4))
 m.ell((0,1734,-1),(68,57,84),16,deform=folds)
 m.ell((0,1695,-48),(49,25,31),4)
 m.finish(1,38000,1.36)
 m=Form(-190,190,1180,1510,-120,124,1.9)
 for l in (-1,1):
  m.loft([(1228,105,-47,10,8),(1247,98,-29,46,48),(1280,88,-12,64,78),(1327,88,-7,68,93),(1375,85,-10,62,86),(1423,75,-17,48,59),(1452,69,-22,27,34),(1463,66,-16,4,8)],side=l,p=2.2,s=6)
  m.ell((l*60,1199,19),(99,74,108),8,True)
  m.tube((0,1410,2),(l*55,1355,6),17,14,10,True)
 m.ell((20,1314,61),(67,62,66),9,True,shear=(-.31,0,0))
 m.finish(2,28000,2)
 m=Form(-110,130,1190,1440,-40,130,1.5)
 m.ell((19,1309,51),(49,62,50),11,shear=(-.46,0,0))
 m.ell((-15,1344,48),(27,27,30),12)
 m.ell((40,1344,29),(25,33,26),10)
 m.ell((21,1319,76),(26,60,28),12,shear=(-.49,0,0))
 m.finish(3,11000,2)
 m=Form(-175,148,1087,1329,-117,143,1.5)
 m.loft([(1122,-115,32,8,12),(1155,-90,26,34,41),(1187,-67,22,56,66),(1219,-42,19,87,76),(1247,-31,17,100,74),(1269,-50,13,72,61),(1280,-76,11,45,38),(1288,-77,14,9,10)],p=2.55,s=7)
 m.ell((2,1222,59),(81,32,37),14,shear=(0,0,0))
 m.ell((-53,1170,-51),(39,64,64),15,True)
 m.ell((-61,1179,78),(20,34,25),7,True,shear=(.16,0,0))
 m.finish(4,17000,2.1)
 m=Form(-118,-5,1100,1270,-40,120,1.25)
 m.loft([(1158,-71,75,3,3),(1173,-68,74,15,16),(1188,-64,70,15,17),(1207,-58,61,11,11),(1215,-51,53,8,9),(1217,-46,42,4,5)],s=4)
 m.tube((-49,1213,48),(-36,1203,18),4,3)
 m.finish(5,4000,1.1)
 m=Form(-155,155,982,1220,-130,79,1.9)
 for l in [-1,1]:
  y=1101+l*13
  m.ell((l*63,y,-38),(33,58,32),7,shear=(-l*.17,.08,0))
  m.ell((l*25,y,-35),(20,20,22),8,True)
 m.finish(6,14000,1.8)
 m=Form(-162,162,730,1150,-84,157,2)
 def bowel(points,r=13):
  for j,(a,b) in enumerate(zip(points,points[1:])):
   rr=r+np.sin(j*3.1)
   m.tube(a,b,rr,rr+1.4,6)
 bowel([(-45,1058,44),(-25,1030,61),(-37,1002,48),(-5,981,53),(41,985,28),(58,1018,49),(48,1045,72),(20,1055,68),(-7,1040,52),(3,1024,65),(29,1009,75),(54,998,75),(61,973,73),(45,953,67),(13,963,65),(-18,993,75),(-52,1006,68),(-62,1028,39)])
 bowel([(-32,951,59),(-48,970,70),(-42,983,75),(-7,970,82),(0,946,75),(-41,922,73),(-49,905,74),(-26,892,73),(-2,917,83),(26,929,80),(48,918,75),(36,898,65),(8,888,58),(14,874,53),(41,874,32),(47,881,5)])
 bowel([(-71,931,50),(-84,975,50),(-95,1008,45),(-92,1053,50),(-87,1097,53),(-56,1108,56),(-24,1092,70),(21,1080,73),(61,1093,55),(93,1107,43),(90,1064,36),(83,1034,29),(87,998,30),(91,962,35),(84,918,35),(65,889,42),(57,852,49),(28,846,50)],19)
 m.ell((-3,966,25),(79,105,46),4)
 m.finish(7,24000,2)
 m=Form(-20,156,1040,1290,-104,120,2)
 m.ell((86,1174,25),(41,66,54),8,shear=(.19,0,0))
 m.ell((52,1142,33),(40,32,37),13)
 m.finish(8,9000,2.8)
 m=Form(-94,105,1545,1700,10,121,1.5)
 for l in [-1,1]:
  m.ell((l*33,1650,65),(11,14,16),6,shear=(.24*l,0,0))
  m.ell((l*11,1666,71),(5,11,18),4)
 m.finish(9,6500,1)
 m=Form(-217,217,704,1040,-130,119,2)
 for l in [-1,1]:
  m.ell((l*80,931,-29),(63,74,42),18,shear=(l*.35,0,0))
  m.ell((l*86,982,1),(55,68,44),11,True,shear=(l*.32,0,0))
  m.tube((l*83,901,-18),(l*72,844,6),31,27,11)
  m.tube((l*66,864,7),(l*10,851,64),19,15,8)
  m.tube((l*10,849,64),(l*49,804,9),16,14,6)
  m.tube((l*49,804,9),(l*69,857,4),16,24,7)
  m.ell((l*86,852,2),(25,25,25),5,True)
 m.ell((0,938,-71),(50,59,23),19,shear=(0,-.2,0))
 m.finish(10,21000,2)
organs()
out.write_bytes(b''.join(res))
