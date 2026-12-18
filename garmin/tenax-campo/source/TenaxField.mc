// TENAX Live en tu Garmin (campo de datos de Connect IQ, gratis).
// Decisión del CEO (18-dic): SOLO lo del directo. Todo lo demás (vatios, zonas, km, perfil, ClimbPro…) lo ponen
// los campos de Garmin. Este recuadro:
//  - manda a TENAX Live tu posición, pulso, potencia, cadencia y distancia (cada 15 s en equipos con Connect IQ 5;
//    cada 5 min en segundo plano en Edge 530, Fenix 6 y anteriores, que es lo que permite Garmin);
//  - dice el estado real del directo: «EN DIRECTO (N)» con quién te ve, o por qué no lo estás;
//  - enseña los ánimos de quien te sigue con su nombre («LAURA: ¡ÁNIMO!»), agrupados, 6 s cada uno, con un pitido
//    (Edge) o vibración (reloj) como mucho una vez por minuto.
import Toybox.Activity;
import Toybox.Application;
import Toybox.Attention;
import Toybox.Communications;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Position;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

class TenaxField extends WatchUi.DataField {
    const OLIVE = 0x555500;
    const ORANGE = 0xFF5500;
    private const CHEERS = ["¡ÁNIMO!", "¡SUERTE!", "¡YA LO TIENES!", "¡QUÉ ANIMAL!", "¡INCREÍBLE!", "¡TIEMPAZO!", "¡VAS BIEN!", "¡VAMOS!", "¡A TOPE!", "¡DISFRUTA!"];

    private var _url as String = "";
    private var _p3 as Array<Number> = [0, 0, 0] as Array<Number>;
    private var _pi as Number = 0;
    private var _pow as Number = -1;
    private var _hr as Number = -1;
    private var _timer as Number = 0;
    private var _speed as Float = 0.0;
    private var _rot as Number = 0;
    // Directo
    private var _live as Dictionary or Null = null;
    private var _liveAt as Number = 0;
    private var _liveCode as Number = 0;
    private var _posSaved as Number = 0;
    private var _busy as Boolean = false;
    private var _lastSend as Number = 0;
    // Ánimos
    private var _cheerSeen as Number = -1;
    private var _cheerUntil as Number = 0;
    private var _cheerName as String = "";
    private var _cheerK as Number = 0;
    private var _cheerCount as Number = 1;
    private var _cq as Array<Array> = [] as Array<Array>;
    private var _lastVibe as Number = 0;

    function initialize() {
        DataField.initialize();
        loadSettings();
    }
    function loadSettings() as Void {
        var u = Application.Properties.getValue("pushUrl");
        _url = u instanceof String ? u as String : "";
    }

    function compute(info as Activity.Info) as Void {
        _rot += 1;
        if (_rot % 5 == 0) { loadSettings(); }
        var p = info.currentPower;
        if (p != null) { _p3[_pi % 3] = p as Number; _pi += 1; _pow = (_p3[0] + _p3[1] + _p3[2]) / 3; } else { _pow = -1; }
        _hr = info.currentHeartRate != null ? info.currentHeartRate as Number : -1;
        _speed = info.currentSpeed != null ? (info.currentSpeed as Float) : 0.0;
        _timer = info.timerTime != null ? info.timerTime as Number : 0;
        nextCheer();
        var st = Application.Storage.getValue("live"); // lo que trajo el segundo plano
        if (st instanceof Dictionary) { takeLive(st as Dictionary); }
        if (info.timerState != Activity.TIMER_STATE_ON) { return; }
        var loc = info.currentLocation;
        var now = Time.now().value();
        if (loc != null && now - _posSaved >= (TenaxApp.fastLink() ? 15 : 20)) {
            _posSaved = now;
            var body = makeBody(info, loc as Position.Location);
            Application.Storage.setValue("pos", body);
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

    // Connect IQ 5 o más: el propio campo manda cada 15 s (los anteriores, en segundo plano cada 5 min)
    private function sendNow(body as Dictionary) as Void {
        if (!TenaxApp.fastLink() || !linked() || _busy) { return; }
        var ms = System.getTimer();
        if (_lastSend != 0 && ms - _lastSend < 15000) { return; }
        _lastSend = ms; _busy = true;
        Communications.makeWebRequest(_url + "?speedunit=ms&w=1&every=15", body, {
            :method => Communications.HTTP_REQUEST_METHOD_POST,
            :headers => { "Content-Type" => Communications.REQUEST_CONTENT_TYPE_JSON },
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, method(:onReply));
    }
    function onReply(code as Number, data as Dictionary or String or Null) as Void {
        _busy = false;
        var out = { "c" => code, "t" => Time.now().value() } as Dictionary;
        if (code == 200 && data instanceof Dictionary) { out["d"] = data; }
        takeLive(out);
        WatchUi.requestUpdate();
    }
    private function takeLive(st as Dictionary) as Void {
        var t = st["t"];
        if (!(t instanceof Number) || (t as Number) == _liveAt) { return; }
        _liveAt = t as Number;
        _liveCode = st["c"] instanceof Number ? st["c"] as Number : 0;
        var d = st["d"];
        if (d instanceof Dictionary) {
            _live = d as Dictionary;
            var ch = (d as Dictionary)["ch"];
            if (ch instanceof Dictionary) {
                var n = (ch as Dictionary)["n"];
                if (n instanceof Number) {
                    if (_cheerSeen > 0 && (n as Number) < _cheerSeen) { _cheerSeen = 0; } // salida nueva: contador desde cero
                    if (_cheerSeen >= 0 && (n as Number) > _cheerSeen) { queueCheers(ch as Dictionary, (n as Number) - _cheerSeen); }
                    _cheerSeen = n as Number;
                }
            } else if (_cheerSeen < 0) { _cheerSeen = 0; }
        }
    }

    // ---------- Ánimos: agrupados por tipo, 6 s cada uno, cola de 4, aviso como mucho 1 por minuto ----------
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
    private function cheerLine() as String {
        var nm = _cheerName.length() > 12 ? _cheerName.substring(0, 12) : _cheerName;
        if (nm.length() == 0) { return cheerText(); }
        return nm + (_cheerCount > 1 ? " +" + (_cheerCount - 1).toString() : "") + ": " + CHEERS[_cheerK];
    }
    private function num(d as Dictionary or Null, k as String) as Number {
        if (d == null) { return -1; }
        var v = (d as Dictionary)[k];
        return v instanceof Number ? v as Number : (v instanceof Float ? (v as Float).toNumber() : -1);
    }

    function onTimerReset() as Void {
        _cq = [] as Array<Array>; _cheerUntil = 0;
        Application.Storage.deleteValue("live"); _live = null; _cheerSeen = -1;
    }

    private function liveOn() as Boolean {
        return _live != null && _liveCode == 200 && Time.now().value() - _liveAt < 420;
    }
    private function linked() as Boolean { return _url.find("/live/push/") != null; }

    // Estado real, para que nunca parezca que hay directo cuando no lo hay
    private function liveText() as String {
        if (!linked()) { return "SIN ENLACE"; }
        if (liveOn()) {
            var v = num(_live, "viewers"), pc = pendingCheers();
            return "EN DIRECTO (" + (v > 0 ? v : 0).toString() + ")" + (pc > 0 ? " +" + pc.toString() : "");
        }
        if (_liveCode == 403) { return "ENLACE MAL"; }
        if (_liveCode == 0) { return _posSaved == 0 ? "SIN GPS TODAVIA" : "CONECTANDO"; }
        if (_liveCode < 0) { return "SIN CONEXION"; }
        if (_liveCode != 200) { return "ERROR " + _liveCode.toString(); }
        return "DIRECTO PARADO";
    }

    // ---------- Dibujo: un solo recuadro, vale para cualquier tamaño de hueco ----------
    function onUpdate(dc as Graphics.Dc) as Void {
        var w = dc.getWidth(), h = dc.getHeight();
        var cheer = Time.now().value() < _cheerUntil;
        dc.setColor(Graphics.COLOR_WHITE, cheer ? ORANGE : OLIVE);
        dc.clear();
        var big = cheer ? cheerLine() : liveText();
        var bf = fitFont(dc, big, w - 6, h);
        var bh = dc.getFontHeight(bf), sh = dc.getFontHeight(Graphics.FONT_XTINY);
        var two = h >= bh + sh + 2;              // si cabe, arriba en pequeño «TENAX» y el estado
        var y = two ? (h - bh - sh) / 2 : (h - bh) / 2;
        if (two) {
            var top = cheer ? "TENAX · " + liveText() : "TENAX";
            dc.drawText(w / 2, y, Graphics.FONT_XTINY, top, Graphics.TEXT_JUSTIFY_CENTER);
            y += sh;
        }
        if (!cheer && liveOn()) { // punto rojo del directo delante del texto
            var tw = dc.getTextWidthInPixels(big, bf);
            dc.setColor(Graphics.COLOR_RED, Graphics.COLOR_TRANSPARENT);
            dc.fillCircle(w / 2 - tw / 2 - 8, y + bh / 2, 4);
            dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        }
        dc.drawText(w / 2, y, bf, big, Graphics.TEXT_JUSTIFY_CENTER);
    }
    // La letra más grande en la que cabe el texto
    private function fitFont(dc as Graphics.Dc, t as String, w as Number, h as Number) as Graphics.FontDefinition {
        var fs = [Graphics.FONT_LARGE, Graphics.FONT_MEDIUM, Graphics.FONT_SMALL, Graphics.FONT_TINY] as Array<Graphics.FontDefinition>;
        for (var i = 0; i < fs.size(); i++) {
            if (dc.getTextWidthInPixels(t, fs[i]) <= w && dc.getFontHeight(fs[i]) <= h) { return fs[i]; }
        }
        return Graphics.FONT_XTINY;
    }
}
