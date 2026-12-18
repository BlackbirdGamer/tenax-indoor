// Campo TENAX: pantalla propia que se adapta al hueco que le des.
//  - pequeño:  potencia de 3 s con el color de su zona y la marca TENAX con el punto del directo;
//  - mediano:  franja TENAX, potencia y zona, y una línea que va rotando (ruta, carrera, subida, rivales, ánimos);
//  - grande:   además vuelta o bloque del entreno, y el perfil de lo que viene (carrera) o el dibujo del recorrido.
import Toybox.Activity;
import Toybox.Application;
import Toybox.Attention;
import Toybox.Communications;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.Position;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

class TenaxField extends WatchUi.DataField {
    // Colores TENAX en la paleta de 64 colores de los relojes MIP
    const OLIVE = 0x555500;
    const ORANGE = 0xFF5500;
    const ZONE_COLORS = [0x555555, 0x00AAFF, 0x00AA00, 0xFFAA00, 0xFF5500, 0xFF0000, 0xAA00FF] as Array<Number>;
    const ZONE_TOPS = [0.55, 0.75, 0.90, 1.05, 1.20, 1.50] as Array<Float>;

    // Potencia
    private var _p3 as Array<Number> = [0, 0, 0] as Array<Number>;
    private var _pi as Number = 0;
    private var _pow as Number = -1;
    private var _hr as Number = -1;
    private var _cad as Number = -1;
    private var _dist as Float = 0.0;
    private var _ascent as Number = 0;
    private var _avgPow as Number = 0;
    private var _alt as Number = -9999;
    private var _grade as Float = 0.0;               // pendiente: altura y distancia de los últimos ~50 m
    private var _gAlt as Float = 0.0;
    private var _gDist as Float = -1.0;
    // Vuelta o bloque del entreno
    private var _lapN as Number = 1;
    private var _lapT0 as Number = 0;       // timerTime (ms) al empezar la vuelta
    private var _lapSum as Number = 0;
    private var _lapCnt as Number = 0;
    private var _lapPow as Number = 0;
    private var _lapSec as Number = 0;
    private var _workout as Boolean = false;
    private var _timer as Number = 0;
    // Ruta cargada en el reloj
    private var _toDest as Float = -1.0;
    private var _etaS as Float = -1.0;                // segundos que faltan, suavizados (la llegada no salta en cada repecho)
    private var _speed as Float = 0.0;
    private var _avgSpeed as Float = 0.0;
    // Directo
    private var _live as Dictionary or Null = null;   // última respuesta de TENAX Live
    private var _liveAt as Number = 0;                // Time.now().value() de esa respuesta
    private var _liveCode as Number = 0;
    private var _liveDist as Float = 0.0;
    // Perfil COMPLETO de la ruta (de TENAX, una sola vez): altitudes cada _ps metros, _pt = longitud total.
    // Garmin no deja a un campo leer la ruta cargada en el Edge; nos situamos en él con distanceToDestination.
    private var _pa as Array<Number> or Null = null;
    private var _ps as Number = 250;
    private var _pt as Number = 0;
    private var _aheadStep as Number = 250;           // metros entre puntos del perfil que se está pintando             // km del aparato cuando llegó esa respuesta (para avanzar entre envíos)
    private var _cheerSeen as Number = -1;
    private var _cheerUntil as Number = 0;
    private var _cheerName as String = "";
    private var _cheerK as Number = 0;
    private var _cheerCount as Number = 1;
    private var _cq as Array<Array> = [] as Array<Array>; // mensajes en cola, ya agrupados: [tipo, cuántos, primer nombre]
    private var _lastVibe as Number = 0;
    // Mensajes cortos de los espectadores (misma lista y orden que la web de TENAX Live)
    private const CHEERS = ["¡ÁNIMO!", "¡SUERTE!", "¡YA LO TIENES!", "¡QUÉ ANIMAL!", "¡INCREÍBLE!", "¡TIEMPAZO!", "¡VAS BIEN!", "¡VAMOS!", "¡A TOPE!", "¡DISFRUTA!"];
    private var _rot as Number = 0;                   // segundos para ir rotando la línea de información
    private var _posSaved as Number = 0;
    // Envío directo (solo relojes con Connect IQ 5)
    private var _busy as Boolean = false;
    private var _lastSend as Number = 0;
    // Dibujo del recorrido
    private var _lat as Array<Float> = [] as Array<Float>;
    private var _lon as Array<Float> = [] as Array<Float>;
    private var _gap as Float = 40.0;
    // Perfil de lo que llevas: altitud cada 100 m (se reduce a la mitad al llegar a 80 puntos)
    private var _alts as Array<Number> = [] as Array<Number>;
    private var _altStep as Float = 100.0;
    private var _altNext as Float = 0.0;

    // Ajustes del usuario, leídos fuera del dibujo (leerlos dentro de onUpdate desbordaba la pila del Edge 530)
    private var _url as String = "";
    private var _ftp as Number = 220;
    private var _big as Number = 15;
    private var _slots as Array<Number> = [3, 1, 2, 11, 7, 8] as Array<Number>;

    function initialize() {
        DataField.initialize();
        loadSettings();
        var pr = Application.Storage.getValue("prof");
        if (pr instanceof Dictionary) { setProf(pr as Dictionary); }
    }
    function loadSettings() as Void {
        var u = Application.Properties.getValue("pushUrl");
        _url = u instanceof String ? u as String : "";
        var f = Application.Properties.getValue("ftp");
        _ftp = (f instanceof Number && (f as Number) >= 50) ? f as Number : 220;
        var b = Application.Properties.getValue("big");
        _big = b instanceof Number ? b as Number : 15;
        for (var i = 0; i < 6; i++) {
            var v = Application.Properties.getValue("slot" + (i + 1).toString());
            _slots[i] = v instanceof Number ? v as Number : SLOT_DEFAULTS[i];
        }
    }

    // ---------- Datos, una vez por segundo ----------
    function compute(info as Activity.Info) as Void {
        _rot += 1;
        if (_rot % 5 == 0) { loadSettings(); } // así los cambios desde Garmin Connect se ven en unos segundos
        var p = info.currentPower;
        if (p != null) { _p3[_pi % 3] = p as Number; _pi += 1; _pow = (_p3[0] + _p3[1] + _p3[2]) / 3; } else { _pow = -1; }
        _hr = info.currentHeartRate != null ? info.currentHeartRate as Number : -1;
        _cad = info.currentCadence != null ? info.currentCadence as Number : -1;
        _speed = info.currentSpeed != null ? (info.currentSpeed as Float) : 0.0;
        _avgSpeed = info.averageSpeed != null ? (info.averageSpeed as Float) : 0.0;
        _dist = info.elapsedDistance != null ? (info.elapsedDistance as Float) : 0.0;
        _ascent = info.totalAscent != null ? (info.totalAscent as Numeric).toNumber() : 0; // en algunos equipos llega como decimal
        _avgPow = info.averagePower != null ? (info.averagePower as Numeric).toNumber() : 0;
        if (info.altitude != null) {
            var al = info.altitude as Float;
            _alt = al.toNumber();
            if (_dist >= _altNext) {
                _alts.add(_alt); _altNext = _dist + _altStep;
                if (_alts.size() >= 80) {
                    var a = [] as Array<Number>;
                    for (var i = 0; i < _alts.size(); i += 2) { a.add(_alts[i]); }
                    _alts = a; _altStep = _altStep * 2.0;
                }
            }
            if (_gDist < 0 || _dist < _gDist) { _gDist = _dist; _gAlt = al; }
            else if (_dist - _gDist >= 50.0) { // cada 50 m, suavizada
                var g = (al - _gAlt) / (_dist - _gDist) * 100.0;
                if (g > -30.0 && g < 30.0) { _grade = _grade * 0.4 + g * 0.6; }
                _gDist = _dist; _gAlt = al;
            }
        }
        _toDest = info.distanceToDestination != null ? (info.distanceToDestination as Float) : -1.0;
        if (_pa != null && _toDest > 0.0 && _dist > 1000.0) {
            var diff = (_dist + _toDest) - _pt; if (diff < 0) { diff = -diff; }
            if (diff > _pt * 0.2) { _pa = null; Application.Storage.deleteValue("prof"); }
        }
        _timer = info.timerTime != null ? info.timerTime as Number : 0;
        var running = info.timerState == Activity.TIMER_STATE_ON;
        if (running && p != null) { _lapSum += p as Number; _lapCnt += 1; }
        _lapPow = _lapCnt > 0 ? _lapSum / _lapCnt : 0;
        _lapSec = (_timer - _lapT0) / 1000;
        nextCheer();
        // Llegada: con la media de la salida y suavizada (~1 min) para que no salte con cada cambio de ritmo
        var lft = _toDest > 0.0 ? _toDest : liveRem().toFloat();
        if (lft > 0.0 && _avgSpeed > 1.0) {
            var raw = lft / _avgSpeed;
            _etaS = _etaS < 0.0 ? raw : _etaS * 0.98 + (raw - 1.0) * 0.02;
        } else if (lft <= 0.0) { _etaS = -1.0; }

        // Lo que llegó del segundo plano
        var st = Application.Storage.getValue("live");
        if (st instanceof Dictionary) { takeLive(st as Dictionary); }

        if (!running) { return; }
        var loc = info.currentLocation;
        if (loc != null) { addPoint(loc as Position.Location); }
        // Posición para TENAX Live: se guarda cada 20 s (el segundo plano la manda cada 5 min)
        var now = Time.now().value();
        if (loc != null && now - _posSaved >= (TenaxApp.fastLink() ? 15 : 20)) {
            _posSaved = now;
            var body = makeBody(info, loc as Position.Location);
            Application.Storage.setValue("pos", body);
            if (_pa == null) { Application.Storage.setValue("needpa", true); }
            sendNow(body);
        }
    }

    private function makeBody(info as Activity.Info, loc as Position.Location) as Dictionary {
        var deg = loc.toDegrees();
        var b = { "src" => "garmin", "lat" => deg[0], "lon" => deg[1], "t" => Time.now().value() } as Dictionary;
        if (info.altitude != null) { b["alt"] = (info.altitude as Float).toNumber(); }
        if (_hr >= 0) { b["hr"] = _hr; }
        if (_pow >= 0) { b["p"] = _pow; }
        if (info.currentCadence != null) { b["cad"] = info.currentCadence; }
        if (info.elapsedDistance != null) { b["dist"] = (info.elapsedDistance as Float).toNumber(); }
        b["el"] = _timer / 1000;
        b["speed"] = _speed;
        return b;
    }

    // Relojes con Connect IQ 5: el propio campo manda la posición cada pocos segundos
    private function sendNow(body as Dictionary) as Void {
        if (!TenaxApp.fastLink()) { return; }
        if (!linked() || _busy) { return; }
        var ms = System.getTimer();
        if (_lastSend != 0 && ms - _lastSend < 15000) { return; }
        _lastSend = ms; _busy = true;
        Communications.makeWebRequest(_url + "?speedunit=ms&w=1&every=15" + (_pa == null ? "&pa=1" : ""), body, {
            :method => Communications.HTTP_REQUEST_METHOD_POST,
            :headers => { "Content-Type" => Communications.REQUEST_CONTENT_TYPE_JSON },
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, method(:onReply));
    }
    function onReply(code as Number, data as Dictionary or String or Null) as Void {
        _busy = false;
        System.println("TENAX Live -> " + code.toString());
        var out = { "c" => code, "t" => Time.now().value() } as Dictionary;
        if (code == 200 && data instanceof Dictionary) { out["d"] = data; }
        takeLive(out);
        WatchUi.requestUpdate();
    }

    private function setProf(d as Dictionary) as Boolean {
        var a = d["pa"], st = d["ps"], t = d["pt"];
        if (!(a instanceof Array) || (a as Array).size() < 3 || !(st instanceof Number) || !(t instanceof Number)) { return false; }
        _pa = a as Array<Number>; _ps = st as Number; _pt = t as Number;
        return true;
    }
    // Dónde estás en la ruta (m desde la salida): con la ruta cargada en el Edge, al segundo; si no, con lo que dice TENAX Live
    private function along() as Number {
        if (_pa == null) { return -1; }
        if (_toDest > 0.0) { return _pt - _toDest.toNumber(); }
        var r = liveRem();
        return r >= 0 ? _pt - r : -1;
    }
    private function takeLive(st as Dictionary) as Void {
        var t = st["t"];
        if (!(t instanceof Number) || (t as Number) == _liveAt) { return; }
        _liveAt = t as Number;
        _liveCode = st["c"] instanceof Number ? st["c"] as Number : 0;
        _liveDist = _dist;
        var d = st["d"];
        if (d instanceof Dictionary) {
            _live = d as Dictionary;
            if (_pa == null && setProf(d as Dictionary)) {
                Application.Storage.setValue("prof", { "pa" => _pa, "ps" => _ps, "pt" => _pt });
                Application.Storage.setValue("needpa", false);
            }
            var ch = (d as Dictionary)["ch"];
            if (ch instanceof Dictionary) {
                var n = (ch as Dictionary)["n"];
                if (n instanceof Number) {
                    // El contador volvió a empezar (salida nueva en TENAX Live): se cuentan desde cero
                    if (_cheerSeen > 0 && (n as Number) < _cheerSeen) { _cheerSeen = 0; }
                    if (_cheerSeen >= 0 && (n as Number) > _cheerSeen) { queueCheers(ch as Dictionary, (n as Number) - _cheerSeen); }
                    _cheerSeen = n as Number;
                }
            } else if (_cheerSeen < 0) { _cheerSeen = 0; }
        }
    }

    // ---------- Mensajes del directo, sin agobiar ----------
    // Llegan juntos (cada 15 s, o cada 5 min en los relojes antiguos). Se agrupan por tipo («¡ÁNIMO! ×5»),
    // se enseñan de uno en uno 6 s cada uno, la cola no pasa de 4 grupos y el reloj vibra como mucho una vez por minuto.
    // Salen siempre al llegar, aunque vayas a tope o subiendo (decisión del CEO, 18-dic).
    private function queueCheers(ch as Dictionary, fresh as Number) as Void {
        var q = ch["q"];
        var groups = {} as Dictionary<Number, Array>;
        var order = [] as Array<Number>;
        var got = 0;
        if (q instanceof Array) {
            for (var i = 0; i < (q as Array).size(); i++) {
                var e = (q as Array)[i];
                if (!(e instanceof Array) || (e as Array).size() < 3 || !((e as Array)[0] instanceof Number)) { continue; }
                if (((e as Array)[0] as Number) <= _cheerSeen) { continue; }
                var k = (e as Array)[1] instanceof Number ? (e as Array)[1] as Number : 0;
                if (k < 0 || k >= CHEERS.size()) { k = 0; }
                var nm = (e as Array)[2] instanceof String ? ((e as Array)[2] as String).toUpper() : "";
                var g = groups[k];
                if (g == null) { groups[k] = [k, 1, nm]; order.add(k); }
                else { g[1] = (g[1] as Number) + 1; if ((g[2] as String).length() == 0) { g[2] = nm; } }
                got += 1;
            }
        }
        if (order.size() == 0) { groups[0] = [0, 0, ""]; order.add(0); }
        // Los que no caben en la lista que manda TENAX Live se suman al grupo más numeroso
        if (fresh > got) { var g0 = groups[order[0]] as Array; g0[1] = (g0[1] as Number) + fresh - got; }
        for (var i = 0; i < order.size(); i++) {
            var g = groups[order[i]] as Array;
            var merged = false;
            for (var j = 0; j < _cq.size(); j++) { // mismo tipo ya en cola: se suma
                if ((_cq[j][0] as Number) == (g[0] as Number)) { _cq[j][1] = (_cq[j][1] as Number) + (g[1] as Number); merged = true; break; }
            }
            if (merged) { continue; }
            if (_cq.size() >= 4) { _cq[3][1] = (_cq[3][1] as Number) + (g[1] as Number); } else { _cq.add(g); }
        }
    }
    private function pendingCheers() as Number {
        var n = 0;
        for (var i = 0; i < _cq.size(); i++) { n += _cq[i][1] as Number; }
        return n;
    }
    private function nextCheer() as Void {
        var now = Time.now().value();
        if (now < _cheerUntil || _cq.size() == 0) { return; } // salen siempre al llegar, también subiendo (pedido del CEO)
        var g = _cq[0];
        _cq = _cq.slice(1, null);
        _cheerK = g[0] as Number; _cheerCount = g[1] as Number; _cheerName = g[2] as String;
        _cheerUntil = now + 6;
        // Aviso suave, como mucho uno por minuto: vibración en relojes; pitido corto en los Edge (no tienen vibración).
        // Respeta los ajustes del aparato (si el usuario tiene apagados tonos o vibración, no suena ni vibra).
        if (now - _lastVibe >= 60) {
            _lastVibe = now;
            var ds = System.getDeviceSettings();
            if (Attention has :vibrate && ds.vibrateOn) { Attention.vibrate([new Attention.VibeProfile(60, 300)]); }
            else if (Attention has :playTone && ds.tonesOn) { Attention.playTone(Attention.TONE_MSG); }
        }
    }
    private function cheerText() as String {
        return CHEERS[_cheerK] + (_cheerCount > 1 ? " ×" + _cheerCount.toString() : "");
    }
    // Lo que se lee: primero el nombre corto que eligió quien te anima en TENAX Live (pedido del CEO), luego el mensaje.
    // «LAURA: ¡ÁNIMO!», agrupados «LAURA +2: ¡ÁNIMO!»; sin nombre, «¡ÁNIMO! ×3».
    private function cheerLine() as String {
        var nm = _cheerName.length() > 12 ? _cheerName.substring(0, 12) : _cheerName;
        if (nm.length() == 0) { return cheerText(); }
        return nm + (_cheerCount > 1 ? " +" + (_cheerCount - 1).toString() : "") + ": " + CHEERS[_cheerK];
    }

    // ---------- Vueltas y bloques del entreno ----------
    function onTimerLap() as Void { newLap(); }
    function onWorkoutStarted() as Void { _workout = true; _lapN = 0; newLap(); }
    function onWorkoutStepComplete() as Void { _workout = true; }
    function onTimerReset() as Void {
        _lapN = 1; _lapT0 = 0; _lapSum = 0; _lapCnt = 0; _workout = false;
        _cq = [] as Array<Array>; _cheerUntil = 0;
        _lat = [] as Array<Float>; _lon = [] as Array<Float>; _gap = 40.0;
        _alts = [] as Array<Number>; _altStep = 100.0; _altNext = 0.0;
        Application.Storage.deleteValue("live"); _live = null; _cheerSeen = -1;
    }
    private function newLap() as Void { _lapN += 1; _lapT0 = _timer; _lapSum = 0; _lapCnt = 0; }

    // ---------- Recorrido para el dibujo ----------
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
        if (_lat.size() >= 120) {
            var a = [] as Array<Float>, b = [] as Array<Float>;
            for (var i = 0; i < _lat.size(); i += 2) { a.add(_lat[i]); b.add(_lon[i]); }
            _lat = a; _lon = b; _gap = _gap * 2.0;
        }
    }

    // ---------- Textos ----------
    private function ftp() as Number {
        return _ftp;
    }
    private function zone(w as Number) as Number {
        var r = w.toFloat() / ftp();
        for (var i = 0; i < 6; i++) { if (r < ZONE_TOPS[i]) { return i; } }
        return 6;
    }
    // Lo que queda según TENAX Live, descontando lo rodado desde la última respuesta (en Edge 530/Fenix 6 llega cada 5 min)
    private function liveRem() as Number {
        if (_live == null || !liveOn()) { return -1; }
        var r = num(_live, "rem");
        if (r < 0) { return -1; }
        r -= (_dist - _liveDist).toNumber();
        return r < 0 ? 0 : r;
    }
    // Km hechos: con ruta (curso en el Edge o carrera en TENAX Live) los de la RUTA, para que hechos + quedan = total;
    // sin ruta, lo que marca el aparato
    private function routeDone() as Float {
        if (_pa != null && _toDest > 0.0) { return (_pt - _toDest).toFloat(); }
        var tot = _live != null && liveOn() ? num(_live, "tot") : -1, r = liveRem();
        if (tot > 0 && r >= 0) { return (tot - r).toFloat(); }
        return _dist;
    }
    private function liveOn() as Boolean {
        return _live != null && _liveCode == 200 && Time.now().value() - _liveAt < 420;
    }
    private function linked() as Boolean {
        return _url.find("/live/push/") != null;
    }
    private function num(d as Dictionary or Null, k as String) as Number {
        if (d == null) { return -1; }
        var v = (d as Dictionary)[k];
        return v instanceof Number ? v as Number : (v instanceof Float ? (v as Float).toNumber() : -1);
    }
    private function sub(k as String) as Dictionary or Null {
        if (_live == null) { return null; }
        var v = (_live as Dictionary)[k];
        return v instanceof Dictionary ? v as Dictionary : null;
    }
    // Para las cifras grandes: las letras de números de Garmin (p. ej. Edge 530) no traen la coma; se usa el punto
    private function kmN(m as Number or Float) as String {
        var k = m.toFloat() / 1000.0;
        if (k >= 100.0) { return k.format("%.0f"); }
        var t = (k * 10.0 + 0.5).toNumber();
        return (t / 10).toString() + "," + (t % 10).toString();
    }
    private function dec1(v as Float) as String {
        var neg = v < 0.0, t = ((neg ? -v : v) * 10.0 + 0.5).toNumber();
        return (neg && t > 0 ? "-" : "") + (t / 10).toString() + "," + (t % 10).toString();
    }
    // Cifra grande centrada. Las letras de números de Garmin (Edge 530…) no traen la coma: si la cifra lleva coma,
    // se pinta la parte entera, una coma dibujada a mano (punto + rabito, del tamaño de la letra) y los decimales.
    private function drawNum(dc as Graphics.Dc, cx as Number, y as Number, f as Graphics.FontDefinition, t as String) as Void {
        var i = t.find(",");
        if (i == null) { dc.drawText(cx, y, f, t, Graphics.TEXT_JUSTIFY_CENTER); return; }
        var a = t.substring(0, i), b = t.substring(i + 1, t.length());
        var fh = dc.getFontHeight(f);
        var base = (Graphics has :getFontAscent) ? y + Graphics.getFontAscent(f) : y + fh * 4 / 5; // línea de apoyo de las cifras
        var r = fh / 14; if (r < 2) { r = 2; }
        var cw = r * 3;
        var wa = dc.getTextWidthInPixels(a, f), wb = dc.getTextWidthInPixels(b, f);
        var x = cx - (wa + cw + wb) / 2;
        dc.drawText(x, y, f, a, Graphics.TEXT_JUSTIFY_LEFT);
        var mx = x + wa + cw / 2;
        dc.fillCircle(mx, base - r, r);
        dc.fillPolygon([[mx, base - r], [mx + r, base - r], [mx - r, base + r * 2]]);
        dc.drawText(x + wa + cw, y, f, b, Graphics.TEXT_JUSTIFY_LEFT);
    }
    private function km(m as Number or Float) as String {
        var k = m.toFloat() / 1000.0;
        if (k >= 100.0) { return k.format("%.0f"); }
        var t = (k * 10.0 + 0.5).toNumber();
        return (t / 10).toString() + "," + (t % 10).toString();
    }
    private function clock(s as Number) as String {
        if (s < 0) { s = -s; }
        var h = s / 3600, m = (s % 3600) / 60, ss = s % 60;
        return h > 0 ? h.toString() + ":" + m.format("%02d") + ":" + ss.format("%02d") : m.toString() + ":" + ss.format("%02d");
    }

    // Líneas de información disponibles ahora mismo (la del centro va rotando entre ellas cada 6 s)
    // Todo sale de tu propio aparato o del track de la carrera: no hay clasificación oficial ni dorsales ajenos.
    private function lines() as Array<String> {
        var out = [] as Array<String>;
        var rem = liveRem();
        var left = _toDest > 0.0 ? _toDest : rem.toFloat();
        if (left > 0) {
            var eta = "";
            if (_avgSpeed > 1.0) {
                var t = System.getClockTime();
                var mins = t.hour * 60 + t.min + (left / _avgSpeed / 60.0).toNumber();
                eta = "  LLEGAS " + ((mins / 60) % 24).toString() + ":" + (mins % 60).format("%02d");
            }
            out.add("QUEDAN " + km(left) + " KM" + eta);
        }
        var cl = liveOn() ? sub("cl") : null;
        if (cl != null && num(cl, "l") > 0) {
            var g = num(cl, "g");
            out.add((num(cl, "i") < 100 ? "SUBIDA " : "SUBIDA EN " + km(num(cl, "i")) + ": ") + km(num(cl, "l")) + " KM AL " + (g / 10).toString() + "," + (g % 10).toString() + "%");
        }
        if (_hr > 0 || _cad > 0) {
            out.add((_hr > 0 ? _hr.toString() + " PPM" : "") + (_hr > 0 && _cad > 0 ? "  " : "") + (_cad > 0 ? _cad.toString() + " RPM" : ""));
        }
        return out;
    }
    private function liveText() as String {
        if (!linked()) { return ""; }
        if (liveOn()) {
            var v = num(_live, "viewers"), pc = pendingCheers();
            return "EN DIRECTO (" + (v > 0 ? v : 0).toString() + ")" + (pc > 0 ? " · +" + pc.toString() : ""); // +N = mensajes esperando
        }
        // Estado real de la conexión, para que nunca parezca que hay directo cuando no lo hay
        if (_liveCode == 403) { return "ENLACE MAL"; }
        if (_liveCode == 0) { return _posSaved == 0 ? "SIN GPS TODAVIA" : "CONECTANDO"; }
        if (_liveCode < 0) { return "SIN CONEXION (" + _liveCode.toString() + ")"; }
        if (_liveCode != 200) { return "ERROR " + _liveCode.toString(); }
        return "DIRECTO PARADO";
    }

    // ---------- Dibujo ----------
    function onUpdate(dc as Graphics.Dc) as Void {
        var w = dc.getWidth(), h = dc.getHeight();
        var bg = getBackgroundColor();
        var fg = bg == Graphics.COLOR_BLACK ? Graphics.COLOR_WHITE : Graphics.COLOR_BLACK;
        dc.setColor(fg, bg);
        dc.clear();
        var cheer = Time.now().value() < _cheerUntil;

        if (h < 80) { drawSmall(dc, w, h, fg, cheer); return; }
        if (h >= 170) { drawFull(dc, w, h, fg, bg, cheer); return; }
        drawMedium(dc, w, h, fg, bg, cheer);
    }

    // Tamaño mediano (y el antiguo grande), en su propia función para no gastar pila en onUpdate
    private function drawMedium(dc as Graphics.Dc, w as Number, h as Number, fg as Number, bg as Number, cheer as Boolean) as Void {
        // Franja TENAX (verde militar) con el punto del directo y quién te ve
        var bandH = h >= 170 ? (h / 6 < 48 ? h / 6 : 48) : 22;
        var full = h >= 170;
        var round = System.getDeviceSettings().screenShape == System.SCREEN_SHAPE_ROUND;
        var yTop = full && round ? h / 14 : 0; // en pantalla completa redonda se baja un poco
        var dim = bg == Graphics.COLOR_BLACK ? Graphics.COLOR_LT_GRAY : Graphics.COLOR_DK_GRAY; // texto secundario legible de día y de noche
        dc.setColor(cheer ? ORANGE : OLIVE, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(0, 0, w, yTop + bandH);
        drawBrand(dc, w, yTop + bandH / 2, cheer);

        // Potencia de 3 s y su zona
        var y = yTop + bandH + 2;
        var z = _pow >= 0 ? zone(_pow) : -1;
        var pf = full ? Graphics.FONT_NUMBER_HOT : Graphics.FONT_NUMBER_MEDIUM;
        var ph = dc.getFontHeight(pf);
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
        dc.drawText(w / 2 - 8, y, pf, _pow >= 0 ? _pow.toString() : "--", Graphics.TEXT_JUSTIFY_RIGHT);
        dc.setColor(z >= 0 ? ZONE_COLORS[z] : Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
        var zf = full ? Graphics.FONT_MEDIUM : Graphics.FONT_SMALL;
        var zh = dc.getFontHeight(zf);
        dc.fillRoundedRectangle(w / 2, y + (ph - zh) / 2, dc.getTextWidthInPixels("Z7", zf) + 12, zh, 6);
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        dc.drawText(w / 2 + 6, y + (ph - zh) / 2, zf, z >= 0 ? "Z" + (z + 1).toString() : "--", Graphics.TEXT_JUSTIFY_LEFT);
        // Barra de zona: dónde estás respecto a tu FTP (marca blanca = 100 %)
        y += ph;
        var bx = w / 6, bw = w * 2 / 3, bh2 = full ? 6 : 4;
        dc.setColor(Graphics.COLOR_DK_GRAY, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(bx, y, bw, bh2);
        if (_pow > 0) {
            var r = _pow.toFloat() / ftp() / 1.6; if (r > 1.0) { r = 1.0; }
            dc.setColor(ZONE_COLORS[z], Graphics.COLOR_TRANSPARENT);
            dc.fillRectangle(bx, y, (bw * r).toNumber(), bh2);
        }
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(bx + (bw / 1.6).toNumber(), y - 2, 2, bh2 + 4);
        y += bh2 + 4;

        var xf = Graphics.FONT_XTINY, xh = dc.getFontHeight(xf);
        // Vuelta o bloque (solo en grande)
        if (full) {
            dc.setColor(dim, Graphics.COLOR_TRANSPARENT);
            var lapTxt = (_workout ? "BLOQUE " : "VUELTA ") + _lapN.toString() + "  " + clock(_lapSec) + "  " + _lapPow.toString() + " W";
            dc.drawText(w / 2, y, xf, lapTxt, Graphics.TEXT_JUSTIFY_CENTER);
            y += xh;
        }

        // Línea de información (ánimo > ruta/carrera > subida > rivales), rotando cada 6 s
        var ls = lines();
        var nLines = full ? (h >= 280 ? 3 : 2) : 1; // Edge de pantalla alta: una línea más
        if (cheer) {
            dc.setColor(ORANGE, Graphics.COLOR_TRANSPARENT);
            var cf = dc.getTextWidthInPixels(cheerLine(), Graphics.FONT_SMALL) <= w - 8 ? Graphics.FONT_SMALL : xf;
            dc.drawText(w / 2, y, cf, cheerLine(), Graphics.TEXT_JUSTIFY_CENTER);
            y += dc.getFontHeight(cf);
            nLines -= 1;
        }
        if (ls.size() > 0) {
            var start = (_rot / 6) % ls.size();
            for (var i = 0; i < nLines && i < ls.size(); i++) {
                dc.setColor(i == 0 ? fg : dim, Graphics.COLOR_TRANSPARENT);
                dc.drawText(w / 2, y, xf, ls[(start + i) % ls.size()], Graphics.TEXT_JUSTIFY_CENTER);
                y += xh;
            }
        } else if (full && _hr > 0) {
            dc.setColor(Graphics.COLOR_RED, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, y, xf, _hr.toString() + " PPM", Graphics.TEXT_JUSTIFY_CENTER);
            y += xh;
        }

        // Abajo, en grande: perfil de lo que viene (carrera) o el dibujo del recorrido
        if (!full) { return; }
        var gy = y + 4, gh = h - gy - h / 10, gx = w / 5, gw = w * 3 / 5;
        if (gh < 24) { return; }
        var pfArr = liveOn() && _live != null ? (_live as Dictionary)["pf"] : null;
        if (pfArr instanceof Array && (pfArr as Array).size() > 2) { drawProfile(dc, pfArr as Array, gx, gy, gw, gh, fg, 0); }
        else if (_lat.size() > 1) { drawTrack(dc, gx, gy, gw, gh); }
    }

    // ---------- Pantalla completa: arco de zonas, vatios grandes, cuadrícula de datos y perfil abajo ----------
    // ---------- Pantalla completa: arco de zonas, vatios grandes, cuadrícula de datos y perfil abajo ----------
    // Repartida en funciones pequeñas: el campo de datos del Edge 530 tiene muy poca pila.
    private function drawFull(dc as Graphics.Dc, w as Number, h as Number, fg as Number, bg as Number, cheer as Boolean) as Void {
        var round = System.getDeviceSettings().screenShape == System.SCREEN_SHAPE_ROUND;
        // 1. Zonas (arco en reloj redondo, barra en Edge) con la marca de tus vatios
        var y = round ? drawZonesRound(dc, w, h, fg, cheer) : drawZonesBar(dc, w, fg, cheer);
        y = drawBigGrid(dc, w, h, y, fg, bg, round);
        drawBottom(dc, w, h, y, fg, round);
    }
    private function powR() as Float {
        var r = _pow > 0 ? _pow.toFloat() / ftp() / 1.8 : 0.0;
        return r > 1.0 ? 1.0 : r;
    }
    private function drawZonesRound(dc as Graphics.Dc, w as Number, h as Number, fg as Number, cheer as Boolean) as Number {
        var z = _pow >= 0 ? zone(_pow) : -1, r = powR();
        var xh = dc.getFontHeight(Graphics.FONT_XTINY);
        var y = 0;
        var cx = w / 2, rr = w / 2 - 6;
        dc.setPenWidth(8);
        var prev = 0.0;
        for (var i = 0; i < 7; i++) {
            var top = i < 6 ? ZONE_TOPS[i] / 1.8 : 1.0;
            dc.setColor(ZONE_COLORS[i], Graphics.COLOR_TRANSPARENT);
            dc.drawArc(cx, cx, rr, Graphics.ARC_CLOCKWISE, (150 - prev * 120).toNumber(), (150 - top * 120).toNumber() + (i < 6 ? 1 : 0));
            prev = top;
        }
        dc.setPenWidth(1);
        if (_pow > 0) {
            var a = Math.toRadians(150 - r * 120);
            var mx = cx + (rr * Math.cos(a)).toNumber(), my = cx - (rr * Math.sin(a)).toNumber();
            dc.setColor(fg, Graphics.COLOR_TRANSPARENT); dc.fillCircle(mx, my, 8);
            dc.setColor(z >= 0 ? ZONE_COLORS[z] : OLIVE, Graphics.COLOR_TRANSPARENT); dc.fillCircle(mx, my, 5);
        }
        y = h / 9;
        drawTag(dc, w / 2, y, cheer, fg);
        y += xh;
        return y;
    }
    private function drawZonesBar(dc as Graphics.Dc, w as Number, fg as Number, cheer as Boolean) as Number {
        var r = powR();
        var xh = dc.getFontHeight(Graphics.FONT_XTINY);
        var y = 0;
        var bandH = xh + 6;
        dc.setColor(cheer ? ORANGE : OLIVE, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(0, 0, w, bandH);
        drawTag(dc, w / 2, 3, cheer, Graphics.COLOR_WHITE);
        y = bandH + 3;
        var bx = 6, bw = w - 12, prev = 0.0;
        for (var i = 0; i < 7; i++) {
            var top = i < 6 ? ZONE_TOPS[i] / 1.8 : 1.0;
            dc.setColor(ZONE_COLORS[i], Graphics.COLOR_TRANSPARENT);
            dc.fillRectangle(bx + (bw * prev).toNumber(), y, (bw * (top - prev)).toNumber() - 1, 7);
            prev = top;
        }
        if (_pow > 0) { // marca de tus vatios: raya gruesa que cruza la barra (no baja hasta el número)
            var mx = bx + (bw * r).toNumber();
            dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
            dc.fillRectangle(mx - 2, y - 3, 4, 13);
        }
        y += 14;
        return y;
    }
    private function drawBigGrid(dc as Graphics.Dc, w as Number, h as Number, y as Number, fg as Number, bg as Number, round as Boolean) as Number {
        var dim = bg == Graphics.COLOR_BLACK ? Graphics.COLOR_LT_GRAY : Graphics.COLOR_DK_GRAY;
        var xf = Graphics.FONT_XTINY, xh = dc.getFontHeight(xf);
        // 2. El dato grande (lo elige el usuario; por defecto, vatios de 3 s con su zona)
        var bigK = _big;
        // Reparto del alto: que siempre quepa el perfil (mín. 36 px en reloj, 50 en Edge). Si no cabe, primero el número
        // grande baja un tamaño y, si aun así no cabe, se quita una fila de recuadros.
        var cells = gridCells();
        var maxRows = h >= 280 ? 3 : 2;            // como mucho 4-6 recuadros: el perfil nunca queda pequeño
        var rows = (cells.size() + 1) / 2; if (rows > maxRows) { rows = maxRows; }
        var vf = Graphics.FONT_NUMBER_MILD, vh = dc.getFontHeight(vf);
        var rowH = vh + xh + 2;
        var room = h - y - (round ? h / 12 : 4) - xh - (round ? 36 : 50);
        var pf = Graphics.FONT_NUMBER_HOT, ph = dc.getFontHeight(pf);
        if (ph * 11 / 12 + rows * rowH > room) { pf = Graphics.FONT_NUMBER_MEDIUM; ph = dc.getFontHeight(pf); }
        while (rows > 1 && ph * 11 / 12 + rows * rowH > room) { rows -= 1; }
        var bv = _pow >= 0 ? _pow.toString() : "--", bl = "W";
        if (bigK != 15) { var c0 = cell(bigK); bv = c0[0] as String; bl = c0[1] as String; }
        if (bigK == 15) { drawBigPower(dc, w, y, pf, ph, fg, round); }
        else {
            dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
            drawNum(dc, w / 2, y - ph / 12, pf, bv);
            dc.setColor(dim, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, y + ph - ph / 4, xf, bl, Graphics.TEXT_JUSTIFY_CENTER);
            y += xh / 2;
        }
        y += ph - ph / 12;

        // 3. Cuadrícula de datos (2 columnas; 2 filas en reloj, 3 en Edge alto). El mensaje del directo nunca la tapa: sale en la franja TENAX.
        drawGrid(dc, w, y, rows, rowH, cells, fg, round);
        return y + rows * rowH + 2;
    }
    // Vatios grandes (pedido del CEO, por experiencia al sol): todo el recuadro del número se pinta del color de la zona
    // y el número, la zona («Z3», a la izquierda) y la «W» van en blanco, que resalta sobre cualquier color.
    private function drawBigPower(dc as Graphics.Dc, w as Number, y as Number, pf as Graphics.FontDefinition, ph as Number, fg as Number, round as Boolean) as Void {
        var z = _pow >= 0 ? zone(_pow) : -1;
        var bv = _pow >= 0 ? _pow.toString() : "--";
        var bh = ph - ph / 12 - 2, top = y - 2;
        var zf = Graphics.FONT_MEDIUM, uf = Graphics.FONT_XTINY;
        var zt = z >= 0 ? "Z" + (z + 1).toString() : "";
        var pw = dc.getTextWidthInPixels(bv, pf), zw = z >= 0 ? dc.getTextWidthInPixels(zt, zf) + 8 : 0, uw = dc.getTextWidthInPixels("W", uf) + 4;
        var x0 = w / 2 - (zw + pw + uw) / 2; // grupo centrado: Z · número · W
        var txt = fg;
        if (z >= 0) {
            dc.setColor(ZONE_COLORS[z], Graphics.COLOR_TRANSPARENT);
            if (round) { dc.fillRoundedRectangle(w / 10, top, w - w / 5, bh, 8); } else { dc.fillRectangle(0, top, w, bh); }
            txt = Graphics.COLOR_WHITE;
        }
        dc.setColor(txt, Graphics.COLOR_TRANSPARENT);
        if (z >= 0) { dc.drawText(x0, top + bh / 2, zf, zt, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER); }
        dc.drawText(x0 + zw, top + bh / 2, pf, bv, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        dc.drawText(x0 + zw + pw + 4, top + bh / 2 + 2, uf, "W", Graphics.TEXT_JUSTIFY_LEFT);
    }
    private function drawGrid(dc as Graphics.Dc, w as Number, gTop as Number, rows as Number, rowH as Number, cells as Array<Array>, fg as Number, round as Boolean) as Void {
        var vf = Graphics.FONT_NUMBER_MILD, xf = Graphics.FONT_XTINY, vh = dc.getFontHeight(vf);
        var dark = fg == Graphics.COLOR_WHITE; // fondo negro
        var dim = dark ? Graphics.COLOR_LT_GRAY : Graphics.COLOR_DK_GRAY, line = dark ? Graphics.COLOR_DK_GRAY : Graphics.COLOR_LT_GRAY;
        dc.setColor(line, Graphics.COLOR_TRANSPARENT);
        dc.drawLine(round ? w / 6 : 4, gTop, round ? w * 5 / 6 : w - 4, gTop);
        var ci = 0;
        for (var row = 0; row < rows; row++) {
            var ry = gTop + row * rowH;
            for (var col = 0; col < 2; col++) {
                if (ci >= cells.size()) { break; }
                var c = cells[ci]; ci += 1;
                var cx2 = col == 0 ? w / 4 + (round ? w / 24 : 0) : w * 3 / 4 - (round ? w / 24 : 0);
                dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
                drawNum(dc, cx2, ry, vf, c[0] as String);
                dc.setColor(dim, Graphics.COLOR_TRANSPARENT);
                dc.drawText(cx2, ry + vh - 3, xf, c[1] as String, Graphics.TEXT_JUSTIFY_CENTER);
            }
            dc.setColor(line, Graphics.COLOR_TRANSPARENT);
            dc.drawLine(w / 2, ry + 4, w / 2, ry + rowH - 4);
            dc.drawLine(round ? w / 8 : 4, ry + rowH, round ? w * 7 / 8 : w - 4, ry + rowH);
        }
    }
    private function drawBottom(dc as Graphics.Dc, w as Number, h as Number, y as Number, fg as Number, round as Boolean) as Void {
        // 4. Abajo, como ClimbPro: perfil coloreado por pendiente y debajo una franja con la pendiente y lo que queda.
        //    Con TENAX Live y carrera: lo que viene. Sin directo: lo que llevas hecho (altitud real del aparato).
        var xh = dc.getFontHeight(Graphics.FONT_XTINY);
        var gx = round ? w / 4 : 6, gw = round ? w / 2 : w - 12, gh = h - y - (round ? h / 12 : 3) - (xh + 4);
        if (gh < 24) { return; }
        var pfArr = liveOn() && _live != null ? (_live as Dictionary)["pf"] : null;
        var ahead = aheadArr();
        if (ahead != null) { drawProfile(dc, ahead, gx, y + 2, gw, gh - 2, fg, 2); }
        else if (pfArr instanceof Array && (pfArr as Array).size() > 2) { drawProfile(dc, pfArr as Array, gx, y + 2, gw, gh - 2, fg, 0); }
        else if (_alts.size() > 2) { drawProfile(dc, _alts, gx, y + 2, gw, gh - 2, fg, 1); }
        else {
            dc.setColor(fg == Graphics.COLOR_WHITE ? Graphics.COLOR_LT_GRAY : Graphics.COLOR_DK_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, y + gh / 2 - xh / 2, Graphics.FONT_XTINY, "PERFIL AL RODAR 300 M", Graphics.TEXT_JUSTIFY_CENTER);
        }
        drawGradeStrip(dc, gx, y + gh + 2, gw, xh + 2);
    }
    private function paAt(d as Float) as Float {
        var pa = _pa as Array<Number>;
        var f = d / _ps; if (f < 0.0) { f = 0.0; }
        var i = f.toNumber(); if (i >= pa.size() - 1) { return pa[pa.size() - 1].toFloat(); }
        return pa[i] + (pa[i + 1] - pa[i]) * (f - i);
    }
    // Lo que viene (lo que se pinta abajo). Primero el detalle fino de TENAX Live (cada 100 m, próximos 6 km), que se va
    // recortando con lo que ruedas; cuando quedan menos de 2 km de ese detalle (Edge 530: llega cada 5 min), se usa el
    // perfil completo guardado (cada 250 m, 10 km por delante).
    private function aheadArr() as Array<Number> or Null {
        var pn = liveOn() && _live != null ? (_live as Dictionary)["pn"] : null;
        if (pn instanceof Array && (pn as Array).size() > 2) {
            var arr = pn as Array, f = (_dist - _liveDist) / 100.0; if (f < 0.0) { f = 0.0; }
            var i0 = f.toNumber();
            if (arr.size() - 1 - i0 >= 20) {
                var out = [] as Array<Number>, t = f - i0;
                out.add(((arr[i0] as Number) + ((arr[i0 + 1] as Number) - (arr[i0] as Number)) * t).toNumber());
                for (var i = i0 + 1; i < arr.size(); i++) { out.add(arr[i] as Number); }
                _aheadStep = 100;
                return out;
            }
        }
        if (_pa == null) { return null; }
        var a = along();
        if (a < 0 || a >= _pt - _ps) { return null; }
        var out2 = [] as Array<Number>;
        for (var d = a.toFloat(); d <= _pt && d <= a + 10000.0 && out2.size() < 41; d += _ps) { out2.add(paAt(d).toNumber()); }
        _aheadStep = _ps;
        return out2.size() > 2 ? out2 : null;
    }
    // Lo que queda por subir en toda la ruta (suma de las subidas del perfil desde donde estás)
    private function ascentLeft() as Number {
        var a = along(); if (a < 0) { return -1; }
        var pa = _pa as Array<Number>, up = 0.0, prev = paAt(a.toFloat());
        for (var i = a / _ps + 1; i < pa.size(); i++) { if (pa[i] > prev) { up += pa[i] - prev; } prev = pa[i].toFloat(); }
        return up.toNumber();
    }
    // Pendiente de ahora ×10: la del track en los próximos 100 m (misma que los colores del perfil y que la web);
    // sin track, la que mide el propio aparato con su altímetro
    private function gradeNow10() as Number {
        var pn = liveOn() && _live != null ? (_live as Dictionary)["pn"] : null;
        if (pn instanceof Array) {
            var arr = pn as Array, i0 = ((_dist - _liveDist) / 100.0).toNumber();
            if (i0 >= 0 && i0 + 1 < arr.size()) { return ((arr[i0 + 1] as Number) - (arr[i0] as Number)) * 10; }
        }
        return (_grade * 10.0).toNumber();
    }
    // Franja de pendiente bajo el perfil (color de la pendiente, como en ClimbPro)
    private function drawGradeStrip(dc as Graphics.Dc, x as Number, y as Number, w as Number, h as Number) as Void {
        var cl = liveOn() ? sub("cl") : null;
        var txt, g10;
        if (cl != null && num(cl, "l") > 0) {
            // pendiente de ahora (la mide el propio aparato) y, de la subida, lo que queda y su media
            g10 = num(cl, "i") < 100 ? gradeNow10() : num(cl, "g");
            var m10 = num(cl, "g"), ag0 = g10 < 0 ? -g10 : g10;
            var ms = (m10 / 10).toString() + "," + (m10 % 10).toString() + " %";
            txt = num(cl, "i") < 100 ? (g10 < 0 ? "-" : "") + (ag0 / 10).toString() + "," + (ag0 % 10).toString() + " % · CIMA EN " + km(num(cl, "l")) + " KM (MEDIA " + ms + ")"
                                    : "SUBIDA EN " + km(num(cl, "i")) + " KM · " + km(num(cl, "l")) + " KM AL " + ms;
        } else {
            g10 = gradeNow10();
            var ag = g10 < 0 ? -g10 : g10;
            var al = ascentLeft();
            txt = "PENDIENTE " + (g10 < 0 ? "-" : "") + (ag / 10).toString() + "," + (ag % 10).toString() + " % · " + (al >= 0 ? "QUEDAN +" + al.toString() : "+" + _ascent.toString()) + " M";
        }
        if (dc.getTextWidthInPixels(txt, Graphics.FONT_XTINY) > w - 4) { // pantalla estrecha (reloj redondo): versión corta
            var ag2 = g10 < 0 ? -g10 : g10;
            txt = (g10 < 0 ? "-" : "") + (ag2 / 10).toString() + "," + (ag2 % 10).toString() + " %" + (cl != null && num(cl, "l") > 0 ? " · " + km(num(cl, "l")) + " KM" : " · +" + _ascent.toString() + " M");
        }
        var c = gradeColor(g10 / 10);
        dc.setColor(c, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(x, y, w, h);
        dc.setColor(c == 0xFFFF00 || c == 0xFFAA00 ? Graphics.COLOR_BLACK : Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x + w / 2, y + 1, Graphics.FONT_XTINY, txt, Graphics.TEXT_JUSTIFY_CENTER);
    }
    // Colores de pendiente (pedido del CEO): verde = poca pendiente (< 3 %, también bajadas), amarillo 3-6, naranja 6-9,
    // rojo 9-12, morado 12-15 y negro desde 15 %
    private function gradeColor(g as Number) as Number {
        if (g < 3) { return 0x00AA00; }
        if (g < 6) { return 0xFFFF00; }
        if (g < 9) { return 0xFFAA00; }
        if (g < 12) { return 0xFF0000; }
        if (g < 15) { return 0xAA00FF; }
        return 0x000000;
    }

    // Etiqueta TENAX con el punto del directo, quién te ve y los mensajes esperando
    private function drawTag(dc as Graphics.Dc, cx as Number, y as Number, cheer as Boolean, col as Number) as Void {
        var f = Graphics.FONT_XTINY;
        if (cheer) { // unos segundos, la franja TENAX se cambia por el mensaje (no tapa ningún dato)
            var ln = cheerLine();
            if (dc.getTextWidthInPixels(ln, f) > cx * 2 - 8) { ln = CHEERS[_cheerK]; } // reloj estrecho: solo el mensaje
            dc.setColor(col == Graphics.COLOR_WHITE ? col : ORANGE, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx, y, f, ln, Graphics.TEXT_JUSTIFY_CENTER);
            return;
        }
        var lt = liveText();
        var tw = dc.getTextWidthInPixels("TENAX", f), ew = lt.length() > 0 ? dc.getTextWidthInPixels(lt, f) + 14 : 0;
        var x = cx - (tw + ew) / 2;
        dc.setColor(col == Graphics.COLOR_WHITE ? col : OLIVE, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, y, f, "TENAX", Graphics.TEXT_JUSTIFY_LEFT);
        if (ew > 0) {
            var fh = dc.getFontHeight(f);
            dc.setColor(liveOn() ? (cheer ? ORANGE : Graphics.COLOR_RED) : Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.fillCircle(x + tw + 7, y + fh / 2, 4);
            dc.setColor(col, Graphics.COLOR_TRANSPARENT);
            dc.drawText(x + tw + 14, y, f, lt, Graphics.TEXT_JUSTIFY_LEFT);
        }
    }

    // Datos de la cuadrícula, en este orden: lo que falta y la llegada, la vuelta o bloque, pulso y cadencia
    // Recuadros que elige el usuario (ajustes del campo en Garmin Connect / Connect IQ): hasta 6.
    // 0 nada · 1 km que quedan · 2 hora de llegada · 3 km hechos · 4 tiempo · 5 velocidad · 6 velocidad media
    // 7 pulso · 8 cadencia · 9 pendiente · 10 desnivel acumulado · 11 tiempo de vuelta/bloque · 12 vatios de la vuelta
    // 13 vatios medios · 14 altitud · 15 vatios (3 s). Y un dato grande arriba (por defecto 15, con su zona).
    const SLOT_DEFAULTS = [3, 1, 2, 11, 7, 8] as Array<Number>;
    private function gridCells() as Array<Array> {
        var out = [] as Array<Array>;
        for (var i = 0; i < 6; i++) {
            if (_slots[i] > 0) { out.add(cell(_slots[i])); }
        }
        return out;
    }
    private function cell(k as Number) as Array {
        if (k == 1 || k == 2) {
            var rem = liveRem();
            var left = _toDest > 0.0 ? _toDest : rem.toFloat();
            if (k == 1) { return [left > 0 ? kmN(left) : "--", "KM QUEDAN"]; }
            if (left <= 0 || _etaS < 0.0) { return ["--", "LLEGADA"]; }
            var t = System.getClockTime();
            var mins = t.hour * 60 + t.min + (_etaS / 60.0).toNumber();
            return [((mins / 60) % 24).toString() + ":" + (mins % 60).format("%02d"), "LLEGADA"];
        }
        if (k == 3) { return [kmN(routeDone()), "KM HECHOS"]; }
        if (k == 4) { return [clock(_timer / 1000), "TIEMPO"]; }
        if (k == 5) { return [dec1(_speed * 3.6), "KM/H"]; }
        if (k == 6) { return [dec1(_avgSpeed * 3.6), "KM/H MEDIA"]; }
        if (k == 7) { return [_hr > 0 ? _hr.toString() : "--", "PULSO"]; }
        if (k == 8) { return [_cad > 0 ? _cad.toString() : "--", "CADENCIA"]; }
        if (k == 9) { return [dec1(_grade), "% PENDIENTE"]; }
        if (k == 10) { return [_ascent.toString(), "M ACUMULADOS"]; }
        if (k == 11) { return [clock(_lapSec), (_workout ? "BLOQUE " : "VUELTA ") + _lapN.toString()]; }
        if (k == 12) { return [_lapPow.toString(), "W VUELTA"]; }
        if (k == 13) { return [_avgPow.toString(), "W MEDIOS"]; }
        if (k == 15) { return [_pow >= 0 ? _pow.toString() : "--", "W 3 S"]; }
        return [_alt > -999 ? _alt.toString() : "--", "ALTITUD"];
    }

    private function drawBrand(dc as Graphics.Dc, w as Number, cy as Number, cheer as Boolean) as Void {
        var f = Graphics.FONT_SMALL;
        var lt = liveText();
        var tw = dc.getTextWidthInPixels("TENAX", f);
        var extra = lt.length() > 0 ? dc.getTextWidthInPixels(lt, Graphics.FONT_XTINY) + 16 : 0;
        var x0 = (w - tw - extra) / 2;
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x0, cy, f, "TENAX", Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        if (extra > 0) {
            var dx = x0 + tw + 8;
            dc.setColor(liveOn() ? (cheer ? Graphics.COLOR_WHITE : Graphics.COLOR_RED) : Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.fillCircle(dx + 3, cy, 4);
            dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
            dc.drawText(dx + 10, cy, Graphics.FONT_XTINY, lt, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        }
    }

    // Hueco pequeño: tira de color de la zona, potencia y TENAX con el punto del directo (o el ánimo)
    private function drawSmall(dc as Graphics.Dc, w as Number, h as Number, fg as Number, cheer as Boolean) as Void {
        var z = _pow >= 0 ? zone(_pow) : -1;
        dc.setColor(cheer ? ORANGE : (z >= 0 ? ZONE_COLORS[z] : OLIVE), Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(0, 0, 8, h);
        var lf = Graphics.FONT_XTINY, lh = dc.getFontHeight(lf);
        var vf = h >= 50 ? Graphics.FONT_NUMBER_MILD : Graphics.FONT_SMALL;
        var vh = dc.getFontHeight(vf);
        var y = (h - lh - vh) / 2;
        dc.setColor(cheer ? ORANGE : OLIVE, Graphics.COLOR_TRANSPARENT);
        var lab = cheer ? CHEERS[_cheerK] : "TENAX" + (z >= 0 ? " Z" + (z + 1).toString() : "");
        dc.drawText(w / 2, y, lf, lab, Graphics.TEXT_JUSTIFY_CENTER);
        if (liveOn()) {
            dc.setColor(Graphics.COLOR_RED, Graphics.COLOR_TRANSPARENT);
            dc.fillCircle(w / 2 + dc.getTextWidthInPixels(lab, lf) / 2 + 7, y + lh / 2, 3);
        }
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
        dc.drawText(w / 2, y + lh, vf, _pow >= 0 ? _pow.toString() : "--", Graphics.TEXT_JUSTIFY_CENTER);
    }

    // Perfil de los próximos km (llega de TENAX Live en carrera): relleno verde, el punto naranja = tú
    // done = false: lo que viene (perfil del directo, punto al principio); true: lo que llevas (punto al final).
    // Cada tramo se pinta con el color de su pendiente real (altura entre puntos / distancia entre puntos).
    private function drawProfile(dc as Graphics.Dc, pf as Array, x as Number, y as Number, w as Number, h as Number, fg as Number, mode as Number) as Void {
        var done = mode == 1;
        var n = pf.size();
        var lo = 99999, hi = -99999;
        for (var i = 0; i < n; i++) {
            var v = pf[i] instanceof Number ? pf[i] as Number : 0;
            if (v < lo) { lo = v; } if (v > hi) { hi = v; }
        }
        var span = hi - lo; if (span < 40) { span = 40; }
        // Fila de arriba reservada para las etiquetas (el perfil y tu punto nunca las tapan) y margen a la izquierda para el punto
        var ph2 = h - dc.getFontHeight(Graphics.FONT_XTINY) - 2;
        var px0 = x + 6, pw2 = w - 6;
        var pd = num(_live, "pd");
        var step = done ? _altStep : (mode == 2 ? _aheadStep.toFloat() : (pd > 0 ? pd.toFloat() : 400.0));
        var light = fg == Graphics.COLOR_WHITE ? Graphics.COLOR_DK_GRAY : Graphics.COLOR_LT_GRAY;
        // Cuadrícula fina
        dc.setColor(light, Graphics.COLOR_TRANSPARENT);
        for (var k = 1; k < 4; k++) { dc.drawLine(x + w * k / 4, y, x + w * k / 4, y + h); }
        dc.drawLine(x, y + h / 2, x + w, y + h / 2);
        dc.drawRectangle(x, y, w, h + 1);
        // Tramos coloreados por pendiente
        var x0 = px0, y0 = y + h - 1 - ((pf[0] as Number) - lo) * (ph2 - 4) / span;
        for (var i = 1; i < n; i++) {
            var v = pf[i] as Number;
            var x1 = px0 + pw2 * i / (n - 1), y1 = y + h - 1 - (v - lo) * (ph2 - 4) / span;
            // color con la pendiente media de ~300 m alrededor del tramo (como ClimbPro: sin rayas por cada bache del track)
            var ia = i - 2 < 0 ? 0 : i - 2, ib = i + 1 < n ? i + 1 : n - 1;
            dc.setColor(gradeColor((((pf[ib] as Number) - (pf[ia] as Number)) * 100 / (step * (ib - ia))).toNumber()), Graphics.COLOR_TRANSPARENT);
            dc.fillPolygon([[x0, y0], [x1, y1], [x1, y + h], [x0, y + h]]);
            dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
            dc.setPenWidth(2); dc.drawLine(x0, y0, x1, y1); dc.setPenWidth(1);
            x0 = x1; y0 = y1;
        }
        // Dónde estás
        var cx = done ? x + w : px0, cy = 0;
        if (done) { cy = y + h - 1 - ((pf[n - 1] as Number) - lo) * (ph2 - 4) / span; }
        else { // lo que viene: el punto avanza con lo rodado desde que llegó el perfil (no espera al siguiente envío)
            var f = mode == 2 ? 0.0 : (_dist - _liveDist) / step; if (f < 0.0) { f = 0.0; } if (f > (n - 1).toFloat()) { f = (n - 1).toFloat(); }
            var i0 = f.toNumber(); var i1 = i0 + 1 < n ? i0 + 1 : i0; var t = f - i0;
            var ev = (pf[i0] as Number) + ((pf[i1] as Number) - (pf[i0] as Number)) * t;
            cx = px0 + (pw2 * f / (n - 1)).toNumber(); cy = (y + h - 1 - (ev - lo) * (ph2 - 4) / span).toNumber();
        }
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT); dc.fillCircle(cx, cy, 6);
        dc.setColor(ORANGE, Graphics.COLOR_TRANSPARENT); dc.fillCircle(cx, cy, 4);
        // Etiquetas dentro del recuadro: qué es y cuánto sube
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
        var tot = done ? _dist.toNumber() : (mode == 2 ? _aheadStep * (n - 1) : (pd > 0 ? pd * (n - 1) : 0));
        var lab = (done ? "HECHO" : "LO QUE VIENE") + (tot > 0 ? " " + km(tot) + " KM" : "");
        var bgc = fg == Graphics.COLOR_WHITE ? Graphics.COLOR_BLACK : Graphics.COLOR_WHITE, lh = dc.getFontHeight(Graphics.FONT_XTINY);
        var rt = (hi - lo).toString() + " M", lw = dc.getTextWidthInPixels(lab, Graphics.FONT_XTINY), rw = dc.getTextWidthInPixels(rt, Graphics.FONT_XTINY);
        dc.setColor(bgc, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(x + 1, y + 1, lw + 4, lh); dc.fillRectangle(x + w - rw - 5, y + 1, rw + 4, lh);
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x + 3, y + 1, Graphics.FONT_XTINY, lab, Graphics.TEXT_JUSTIFY_LEFT);
        dc.drawText(x + w - 3, y + 1, Graphics.FONT_XTINY, rt, Graphics.TEXT_JUSTIFY_RIGHT);
    }

    // Dibujo del recorrido hecho (norte arriba), línea naranja y punto verde TENAX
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
        dc.setColor(ORANGE, Graphics.COLOR_TRANSPARENT);
        var px = ox + (_lon[0] - lo0) * k * sc, py = oy + (la1 - _lat[0]) * sc;
        for (var i = 1; i < n; i++) {
            var qx = ox + (_lon[i] - lo0) * k * sc, qy = oy + (la1 - _lat[i]) * sc;
            dc.drawLine(px.toNumber(), py.toNumber(), qx.toNumber(), qy.toNumber());
            px = qx; py = qy;
        }
        dc.setPenWidth(1);
        dc.setColor(OLIVE, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(px.toNumber(), py.toNumber(), 6);
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(px.toNumber(), py.toNumber(), 2);
    }
}
