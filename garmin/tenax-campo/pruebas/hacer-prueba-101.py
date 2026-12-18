import re,math,json,bisect,time
from fit_tool.fit_file_builder import FitFileBuilder
from fit_tool.profile.messages.file_id_message import FileIdMessage
from fit_tool.profile.messages.record_message import RecordMessage
from fit_tool.profile.messages.event_message import EventMessage
from fit_tool.profile.messages.lap_message import LapMessage
from fit_tool.profile.messages.session_message import SessionMessage
from fit_tool.profile.messages.activity_message import ActivityMessage
from fit_tool.profile.profile_type import FileType, Manufacturer, Sport, Event, EventType
s=open('/home/user/tenax-indoor/samples/la-legion-ronda-2025.gpx').read()
P=[(float(a),float(b),float(e)) for a,b,e in re.findall(r'<trkpt lat="([-\d.]+)" lon="([-\d.]+)"[^>]*>\s*<ele>([-\d.]+)</ele>',s)]
d=[0.0]
for i in range(1,len(P)):
    k=math.cos(math.radians(P[i-1][0])); d.append(d[-1]+math.hypot((P[i][1]-P[i-1][1])*111320*k,(P[i][0]-P[i-1][0])*110540))
def at(x):
    i=bisect.bisect_left(d,x); i=max(1,min(i,len(d)-1)); t=(x-d[i-1])/max(1e-6,d[i]-d[i-1])
    return [P[i-1][j]+t*(P[i][j]-P[i-1][j]) for j in range(3)]
# carrera para TENAX Live: <=4000 puntos
step=d[-1]/3900
pts=[]; x=0.0
while x<d[-1]: la,lo,e=at(x); pts.append([round(la,5),round(lo,5),round(e,1),round(x)]); x+=step
la,lo,e=P[-1]; pts.append([la,lo,e,round(d[-1])])
json.dump({"name":"Sergio","track":"La Legión 101 km (prueba)","event":"Prueba campo Garmin","total":round(d[-1]),"pts":pts},open('carrera-101.json','w'))
# actividad FIT: desde el km 76,8, 1 registro por segundo
t0=int(time.time()*1000); import sys; S0=float(sys.argv[1]) if len(sys.argv)>1 else 76800.0; x=S0; end=S0+(float(sys.argv[2]) if len(sys.argv)>2 else 7700.0); recs=[]; ts=t0; hr=120.0
while x<end:
    la,lo,e=at(x); g=(at(x+50)[2]-at(x-50)[2])/100*100
    v=max(7.0,min(36.0,26-1.3*g))/3.6
    p=80*9.81*v*math.sin(math.atan(g/100))+0.5*0.35*1.2*v**3+0.005*80*9.81*v
    p=max(0,min(420,p)); hr+= (min(178.0, 105+p/4.0)-hr)*0.02
    r=RecordMessage(); r.timestamp=ts; r.position_lat=la; r.position_long=lo; r.altitude=e; r.distance=x-S0; r.speed=v; r.power=int(p); r.heart_rate=int(hr); r.cadence=(84 + int(g>6)*-8) if p>0 else 0
    recs.append(r); x+=v; ts+=1000
b=FitFileBuilder(auto_define=True)
fid=FileIdMessage(); fid.type=FileType.ACTIVITY; fid.manufacturer=Manufacturer.DEVELOPMENT.value; fid.product=0; fid.time_created=t0; fid.serial_number=1234
b.add(fid)
from fit_tool.profile.messages.sport_message import SportMessage
sp=SportMessage(); sp.sport=Sport.CYCLING; sp.sub_sport=0; b.add(sp)
ev=EventMessage(); ev.event=Event.TIMER; ev.event_type=EventType.START; ev.timestamp=t0; b.add(ev)
b.add_all(recs)
ev2=EventMessage(); ev2.event=Event.TIMER; ev2.event_type=EventType.STOP_ALL; ev2.timestamp=ts; b.add(ev2)
lap=LapMessage(); lap.timestamp=ts; lap.start_time=t0; lap.total_elapsed_time=(ts-t0)/1000; lap.total_timer_time=(ts-t0)/1000; b.add(lap)
se=SessionMessage(); se.timestamp=ts; se.start_time=t0; se.total_elapsed_time=(ts-t0)/1000; se.total_timer_time=(ts-t0)/1000; se.sport=Sport.CYCLING; se.first_lap_index=0; se.num_laps=1; b.add(se)
ac=ActivityMessage(); ac.timestamp=ts; ac.num_sessions=1; ac.total_timer_time=(ts-t0)/1000; b.add(ac)
b.build().to_file(sys.argv[3] if len(sys.argv)>3 else 'legion101-km77.fit')
print(len(recs),'s', len(pts),'pts')
