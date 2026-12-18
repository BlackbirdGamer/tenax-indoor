// Segundo plano (cada 5 minutos en los equipos sin Connect IQ 5): manda a TENAX Live la última posición
// que guardó el campo y trae el estado del directo (quién te ve, carrera, rivales, próxima subida, ánimos).
import Toybox.Application;
import Toybox.Background;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;

(:background)
class TenaxBackground extends System.ServiceDelegate {
    function initialize() { ServiceDelegate.initialize(); }

    function onTemporalEvent() as Void {
        var url = Application.Properties.getValue("pushUrl");
        var pos = Application.Storage.getValue("pos");
        if (!(url instanceof String) || (url as String).find("/live/push/") == null || !(pos instanceof Dictionary)) {
            Background.exit(null);
            return;
        }
        // Solo si la posición es reciente (actividad en marcha en los últimos 6 minutos)
        var t = (pos as Dictionary)["t"];
        if (!(t instanceof Number) || Time.now().value() - (t as Number) > 360) {
            Background.exit(null);
            return;
        }
        var np = Application.Storage.getValue("needpa"); // el campo aún no tiene el perfil completo de la ruta
        Communications.makeWebRequest((url as String) + "?speedunit=ms&w=1&every=300" + (np == true ? "&pa=1" : ""), pos as Dictionary<Object, Object>, {
            :method => Communications.HTTP_REQUEST_METHOD_POST,
            :headers => { "Content-Type" => Communications.REQUEST_CONTENT_TYPE_JSON },
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, method(:onReply));
    }

    function onReply(code as Number, data as Dictionary or String or Null) as Void {
        var out = { "c" => code, "t" => Time.now().value() } as Dictionary<String, Application.PropertyValueType>;
        if (code == 200 && data instanceof Dictionary) {
            out["d"] = data as Dictionary<Application.PropertyKeyType, Application.PropertyValueType>;
        }
        Background.exit(out);
    }
}
