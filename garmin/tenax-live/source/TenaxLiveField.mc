import Toybox.Activity;
import Toybox.Application;
import Toybox.Communications;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.Position;
import Toybox.System;
import Toybox.WatchUi;

// TENAX Live · campo de datos (pantalla propia, se adapta al hueco que le des):
//  - hueco pequeño: estado del directo y cuántas personas te ven;
//  - hueco mediano: además velocidad media, vatios y pulso;
//  - hueco grande (media pantalla o pantalla entera): además el dibujo del recorrido que llevas
//    y, en una carrera de TENAX Live, los km que te quedan.
// Envía cada pocos segundos posición, altitud, distancia, tiempo, pulso, potencia y cadencia al enlace del canal.
class TenaxLiveField extends WatchUi.DataField {
    private var _busy as Boolean = false;      // una petición en vuelo cada vez
    private var _lastSend as Number = 0;       // System.getTimer() del último envío (ms)
    private var _state as String = "LISTO";
    private var _live as Boolean = false;
    private var _viewers as Number = 0;
    private var _fails as Number = 0;
    private var _rem as Number = -1;           // metros que quedan (solo en carrera)
    private var _avg as Float = 0.0;
    private var _pow as Number = -1;
    private var _hr as Number = -1;
    // Recorrido para el dibujo: hasta 160 puntos (cada ~40 m; si se llena, se queda uno de cada dos)
    private var _lat as Array<Float> = [] as Array<Float>;
    private var _lon as Array<Float> = [] as Array<Float>;
    private var _gap as Float = 40.0;

    function initialize() {
        DataField.initialize();
    }

    // Una vez por segundo con la actividad en marcha
    function compute(info as Activity.Info) as Void {
        _avg = info.averageSpeed != null ? (info.averageSpeed as Float) * 3.6 : 0.0;
        _pow = info.currentPower != null ? info.currentPower as Number : -1;
        _hr = info.currentHeartRate != null ? info.currentHeartRate as Number : -1;
        var url = Application.Properties.getValue("pushUrl");
        if (url == null || !(url instanceof String) || (url as String).find("/live/push/") == null) {
            _state = "PON TU ENLACE"; _live = false;
            return;
        }
        if (info.timerState != Activity.TIMER_STATE_ON) {
            if (!_live) { _state = "LISTO"; }
            return;
        }
        if (info.currentLocation != null) { addPoint(info.currentLocation as Position.Location); }
        var every = Application.Properties.getValue("every");
        var ms = (every instanceof Number && every >= 3) ? (every as Number) * 1000 : 5000;
        var now = System.getTimer();
        if (!_busy && (now - _lastSend >= ms || _lastSend == 0)) {
            send(url as String, info);
            _lastSend = now;
        }
    }

    private function addPoint(loc as Position.Location) as Void {
        var d = loc.toDegrees();
        var la = d[0].toFloat(), lo = d[1].toFloat();
        var n = _lat.size();
        if (n > 0) {
            var k = Math.cos(la * Math.PI / 180.0);
            var dx = (lo - _lon[n - 1]) * 111320.0 * k, dy = (la - _lat[n - 1]) * 110540.0;
            if (dx * dx + dy * dy < _gap * _gap) { return; }
        }
        _lat.add(la); _lon.add(lo);
        if (_lat.size() >= 160) { // se adelgaza: uno de cada dos, y los siguientes más separados
            var a = [] as Array<Float>, b = [] as Array<Float>;
            for (var i = 0; i < _lat.size(); i += 2) { a.add(_lat[i]); b.add(_lon[i]); }
            _lat = a; _lon = b; _gap = _gap * 2.0;
        }
    }

    private function send(url as String, info as Activity.Info) as Void {
        var loc = info.currentLocation;
        if (loc == null) { _state = "SIN GPS"; return; }
        var deg = loc.toDegrees();
        var body = { "src" => "garmin", "lat" => deg[0], "lon" => deg[1] } as Dictionary<Object, Object>;
        if (info.altitude != null) { body["alt"] = info.altitude; }
        if (info.currentHeartRate != null) { body["hr"] = info.currentHeartRate; }
        if (info.currentPower != null) { body["p"] = info.currentPower; }
        if (info.currentCadence != null) { body["cad"] = info.currentCadence; }
        if (info.elapsedDistance != null) { body["dist"] = info.elapsedDistance; }
        if (info.timerTime != null) { body["el"] = (info.timerTime as Number) / 1000; }
        if (info.currentSpeed != null) { body["speed"] = info.currentSpeed; }
        _busy = true;
        Communications.makeWebRequest(url + "?speedunit=ms", body, {
            :method => Communications.HTTP_REQUEST_METHOD_POST,
            :headers => { "Content-Type" => Communications.REQUEST_CONTENT_TYPE_JSON },
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, method(:onReply));
    }

    function onReply(code as Number, data as Dictionary or String or Null) as Void {
        _busy = false;
        if (code == 200) {
            _fails = 0; _live = true; _state = "EN DIRECTO";
            if (data instanceof Dictionary) {
                var v = (data as Dictionary)["viewers"];
                if (v instanceof Number) { _viewers = v as Number; }
                var r = (data as Dictionary)["rem"];
                _rem = r instanceof Number ? r as Number : -1;
            }
        } else if (code == 403) {
            _state = "ENLACE MAL"; _live = false;
        } else {
            _fails += 1;
            if (_fails > 2) { _state = "SIN CONEXION"; _live = false; }
        }
        WatchUi.requestUpdate();
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        var w = dc.getWidth(), h = dc.getHeight();
        var bg = getBackgroundColor();
        var fg = bg == Graphics.COLOR_BLACK ? Graphics.COLOR_WHITE : Graphics.COLOR_BLACK;
        dc.setColor(fg, bg);
        dc.clear();
        // Cabecera: punto rojo (en directo) o gris, estado y cuántos te ven
        var head = _state + (_live && _viewers > 0 ? " - " + _viewers.toString() + (_viewers == 1 ? " te ve" : " te ven") : "");
        var hf = Graphics.FONT_XTINY;
        var hh = dc.getFontHeight(hf);
        var top = h < 70 ? (h - hh) / 2 : 2;
        var tw = dc.getTextWidthInPixels(head, hf) + hh;
        var x0 = (w - tw) / 2;
        dc.setColor(_live ? Graphics.COLOR_RED : Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(x0 + hh / 3, top + hh / 2, hh / 4);
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x0 + hh * 3 / 4, top, hf, head, Graphics.TEXT_JUSTIFY_LEFT);
        if (h < 70) { return; }

        // Fila de datos: media, vatios, pulso (y km que quedan si es una carrera)
        var vals = [fmt1(_avg), _pow >= 0 ? _pow.toString() : "--", _hr >= 0 ? _hr.toString() : "--"] as Array<String>;
        var labs = ["MEDIA", "VATIOS", "PULSO"] as Array<String>;
        if (_rem >= 0) { vals.add(fmt1(_rem / 1000.0)); labs.add("QUEDAN"); }
        var big = h >= 150;
        var vf = big ? Graphics.FONT_NUMBER_MILD : Graphics.FONT_SMALL;
        var vh = dc.getFontHeight(vf), lh = dc.getFontHeight(Graphics.FONT_XTINY);
        var rowY = big ? h - vh - lh - 4 : top + hh + (h - top - hh - vh - lh) / 2;
        var n = vals.size(), cw = w / n;
        for (var i = 0; i < n; i++) {
            var cx = cw * i + cw / 2;
            dc.setColor(i == 2 ? Graphics.COLOR_RED : fg, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx, rowY, vf, vals[i], Graphics.TEXT_JUSTIFY_CENTER);
            dc.setColor(Graphics.COLOR_DK_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx, rowY + vh, Graphics.FONT_XTINY, labs[i], Graphics.TEXT_JUSTIFY_CENTER);
        }
        if (!big) { return; }

        // Dibujo del recorrido entre la cabecera y la fila de datos (norte arriba)
        var my = top + hh + 4, mh = rowY - my - 6, mw = w - 20;
        if (mh > 30 && _lat.size() > 1) { drawTrack(dc, 10, my, mw, mh); }
    }

    private function drawTrack(dc as Graphics.Dc, bx as Number, by as Number, bw as Number, bh as Number) as Void {
        var n = _lat.size();
        var la0 = _lat[0], la1 = _lat[0], lo0 = _lon[0], lo1 = _lon[0];
        for (var i = 1; i < n; i++) {
            if (_lat[i] < la0) { la0 = _lat[i]; } if (_lat[i] > la1) { la1 = _lat[i]; }
            if (_lon[i] < lo0) { lo0 = _lon[i]; } if (_lon[i] > lo1) { lo1 = _lon[i]; }
        }
        var k = Math.cos((la0 + la1) / 2.0 * Math.PI / 180.0);
        var sx = (lo1 - lo0) * k, sy = la1 - la0;
        var span = sx > sy ? sx : sy;
        if (span < 0.0005) { span = 0.0005; }
        var sc = (bw < bh ? bw : bh) / span;
        var ox = bx + (bw - sx * sc) / 2, oy = by + (bh - sy * sc) / 2;
        dc.setPenWidth(3);
        dc.setColor(0xFF6A13, Graphics.COLOR_TRANSPARENT); // naranja TENAX
        var px = ox + (_lon[0] - lo0) * k * sc, py = oy + (la1 - _lat[0]) * sc;
        for (var i = 1; i < n; i++) {
            var qx = ox + (_lon[i] - lo0) * k * sc, qy = oy + (la1 - _lat[i]) * sc;
            dc.drawLine(px.toNumber(), py.toNumber(), qx.toNumber(), qy.toNumber());
            px = qx; py = qy;
        }
        dc.setPenWidth(1);
        dc.setColor(0x4B5320, Graphics.COLOR_TRANSPARENT); // verde TENAX: dónde estás
        dc.fillCircle(px.toNumber(), py.toNumber(), 6);
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(px.toNumber(), py.toNumber(), 2);
    }

    private function fmt1(v as Float or Number) as String {
        return v.toFloat().format("%.1f");
    }
}
