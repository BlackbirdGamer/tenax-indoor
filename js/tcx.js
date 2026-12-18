// Exporta la sesión en TCX (Strava y Garmin Connect lo aceptan, con potencia y cadencia).

export function buildTcx(samples, { name = 'TENAX Indoor', startTime }) {
  const start = new Date(startTime ?? samples[0]?.t ?? Date.now());
  const last = samples[samples.length - 1];
  const total = last ? (last.t - start.getTime()) / 1000 : 0;
  const pts = samples
    .map((s) => {
      const hr = s.hr > 0 ? `<HeartRateBpm><Value>${Math.round(s.hr)}</Value></HeartRateBpm>` : '';
      const cad = s.cadence > 0 ? `<Cadence>${Math.round(s.cadence)}</Cadence>` : '';
      const pos = Number.isFinite(s.lat) && Number.isFinite(s.lon) ? `<Position><LatitudeDegrees>${s.lat.toFixed(7)}</LatitudeDegrees><LongitudeDegrees>${s.lon.toFixed(7)}</LongitudeDegrees></Position>` : '';
      return `<Trackpoint><Time>${new Date(s.t).toISOString()}</Time>${pos}<AltitudeMeters>${s.ele.toFixed(1)}</AltitudeMeters><DistanceMeters>${s.distance.toFixed(1)}</DistanceMeters>${hr}${cad}<Extensions><ns3:TPX><ns3:Speed>${s.speed.toFixed(2)}</ns3:Speed><ns3:Watts>${Math.round(s.power)}</ns3:Watts></ns3:TPX></Extensions></Trackpoint>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2">
<Activities><Activity Sport="Biking"><Id>${start.toISOString()}</Id>
<Lap StartTime="${start.toISOString()}"><TotalTimeSeconds>${total.toFixed(0)}</TotalTimeSeconds><DistanceMeters>${(last?.distance ?? 0).toFixed(1)}</DistanceMeters><Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod>
<Track>
${pts}
</Track></Lap><Notes>${name.replace(/[<&>]/g, '')}</Notes></Activity></Activities>
</TrainingCenterDatabase>`;
}

export function download(filename, text, mime = 'application/xml') {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
