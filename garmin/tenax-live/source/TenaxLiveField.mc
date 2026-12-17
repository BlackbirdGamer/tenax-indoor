import Toybox.Activity;
import Toybox.Application;
import Toybox.Communications;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Position;
import Toybox.System;
import Toybox.WatchUi;

// Muestra el estado del directo («EN DIRECTO · 3 te ven», «Sin enlace», «Sin conexión»…) y envía los datos.
class TenaxLiveField extends WatchUi.SimpleDataField {
    private var _busy as Boolean = false;      // una petición en vuelo cada vez
    private var _lastSend as Number = 0;       // System.getTimer() del último envío (ms)
    private var _state as String = "Esperando";
    private var _viewers as Number = 0;
    private var _fails as Number = 0;

    function initialize() {
        SimpleDataField.initialize();
        label = "TENAX LIVE";
    }

    // Se llama una vez por segundo con la actividad en marcha
    function compute(info as Activity.Info) as Numeric or Duration or String or Null {
        var url = Application.Properties.getValue("pushUrl");
        if (url == null || !(url instanceof String) || (url as String).find("/live/push/") == null) {
            return "Pon tu enlace";
        }
        if (info.timerState != Activity.TIMER_STATE_ON) {
            return "Listo";
        }
        var every = Application.Properties.getValue("every");
        var ms = (every instanceof Number && every >= 3) ? (every as Number) * 1000 : 5000;
        var now = System.getTimer();
        if (!_busy && (now - _lastSend >= ms || _lastSend == 0)) {
            send(url as String, info);
            _lastSend = now;
        }
        return _state;
    }

    private function send(url as String, info as Activity.Info) as Void {
        var loc = info.currentLocation;
        if (loc == null) {
            _state = "Sin GPS";
            return;
        }
        var deg = loc.toDegrees();
        var body = {
            "src" => "garmin",
            "lat" => deg[0],
            "lon" => deg[1]
        } as Dictionary<String, Object>;
        if (info.altitude != null) { body["alt"] = info.altitude; }
        if (info.currentHeartRate != null) { body["hr"] = info.currentHeartRate; }
        if (info.currentPower != null) { body["p"] = info.currentPower; }
        if (info.currentCadence != null) { body["cad"] = info.currentCadence; }
        if (info.elapsedDistance != null) { body["dist"] = info.elapsedDistance; }
        if (info.timerTime != null) { body["el"] = (info.timerTime as Number) / 1000; }
        if (info.currentSpeed != null) { body["speed"] = info.currentSpeed; }
        _busy = true;
        Communications.makeWebRequest(
            url + "?speedunit=ms",
            body,
            {
                :method => Communications.HTTP_REQUEST_METHOD_POST,
                :headers => { "Content-Type" => Communications.REQUEST_CONTENT_TYPE_JSON },
                :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
            },
            method(:onReply)
        );
    }

    function onReply(code as Number, data as Dictionary or String or Null) as Void {
        _busy = false;
        if (code == 200) {
            _fails = 0;
            if (data instanceof Dictionary && (data as Dictionary)["viewers"] instanceof Number) {
                _viewers = (data as Dictionary)["viewers"] as Number;
            }
            _state = _viewers > 0 ? "EN DIRECTO " + _viewers.toString() : "EN DIRECTO";
        } else if (code == 403) {
            _state = "Enlace mal";
        } else {
            _fails += 1;
            _state = _fails > 2 ? "Sin conexion" : _state;
        }
    }
}
